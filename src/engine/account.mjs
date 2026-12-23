// @ts-check
// Conta do FramesUI, opcional: entrar com o email e um código de 6 números, sem senha para guardar nem vazar. O servidor é um Supabase
// (código aberto, Apache-2.0; o projeto pode ficar no plano grátis deles ou num servidor próprio) falado por HTTP puro, sem a SDK.
// O app inteiro funciona sem conta, e a conta não recebe nada do que a pessoa cria: só o email. O que o banco guarda e quem pode ler
// está em docs/conta/schema.sql. Sem ACCOUNT preenchido, nada disso aparece na tela.
// A chave de ACCOUNT é a publicável (sb_publishable_...): é feita para ir no app, e quem protege os dados é o RLS do banco. A secreta
// (service_role ou sb_secret_) nunca entra aqui; o teste acusa.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { tr } from '../i18n.mjs'

/** Preenchido quando o dono criar o projeto (docs/conta/README.md). */
export const ACCOUNT = { url: '', key: '' }

/**
 * @typedef {{ access: string, refresh: string, until: number, email: string }} Session
 * @typedef {{ ready: boolean, email: string | null, kept: boolean }} AccountState
 */
/** @param {{ url: string, key: string }} c */
export const isReady = c => !!c.key && (/^https:\/\/[\w.-]+$/.test(c.url) || /^http:\/\/127\.0\.0\.1:\d+$/.test(c.url))
/** @param {unknown} v @returns {string | null} */
export function readEmail(v) {
  const email = String(v ?? '').trim().toLowerCase()
  return email.length <= 254 && /^[^\s@"<>]+@[^\s@"<>]+\.[^\s@"<>.]{2,}$/.test(email) ? email : null
}

/** @param {number} status @param {any} body */
function why(status, body) {
  const code = String(body?.error_code ?? body?.code ?? '')
  if (status === 429) return tr('Too many tries. Wait a minute and try again.')
  if (code === 'otp_expired' || code === 'otp_disabled') return tr('This code is wrong or has expired. Ask for a new one.')
  if (code === 'email_address_invalid' || code === 'validation_failed') return tr('Write a valid email.')
  return tr('The account server answered with an error ({0}).', String(status))
}

/**
 * @param {{ config: { url: string, key: string }, folder: string, seal: import('./cloudhost.mjs').Seal | null, onChange: (s: AccountState) => void, fetcher?: typeof fetch, now?: () => number }} o
 */
export function createAccount(o) {
  const file = path.join(o.folder, 'account.bin')
  const ready = isReady(o.config)
  const now = o.now ?? Date.now
  const fetcher = o.fetcher ?? fetch
  /** undefined: ainda não lida. @type {Session | null | undefined} */
  let session
  let kept = false
  /** Renovar gasta o token de renovação: dois pedidos juntos usam a mesma troca. @type {Promise<string> | null} */
  let renewing = null

  const read = () => {
    if (session !== undefined) return session
    session = null
    try {
      if (ready && o.seal && existsSync(file)) {
        const s = JSON.parse(o.seal.open(readFileSync(file)))
        if (['access', 'refresh', 'email'].every(k => typeof s?.[k] === 'string' && s[k]) && typeof s.until === 'number') (session = s), (kept = true)
      }
    } catch {
      // Estragada ou cifrada por outra conta do sistema: entra de novo.
    }
    return session
  }
  /** @param {Session | null} s */
  const keep = s => {
    session = s
    kept = false
    if (!s) rmSync(file, { force: true })
    else if (o.seal) {
      mkdirSync(o.folder, { recursive: true })
      writeFileSync(file, o.seal.lock(JSON.stringify(s)), { mode: 0o600 })
      kept = true
    }
    o.onChange(state())
  }
  /** @returns {AccountState} */
  const state = () => ({ ready, email: read()?.email ?? null, kept })

  /** @param {string} at @param {unknown} body @param {string} [token] */
  const post = async (at, body, token) => {
    if (!ready) throw new Error(tr('Accounts are not available in this version.'))
    let res
    try {
      res = await fetcher(o.config.url + at, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(20_000),
        headers: { apikey: o.config.key, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      })
    } catch (err) {
      throw new Error(tr('Could not reach the account server. Check your internet connection.'), { cause: err })
    }
    const got = /** @type {any} */ (await res.json().catch(() => null))
    if (!res.ok) throw Object.assign(new Error(why(res.status, got)), { status: res.status })
    return got
  }
  /** @param {any} got @param {string} [email] @returns {Session} */
  const sessionOf = (got, email) => {
    const mail = readEmail(got?.user?.email) ?? email
    if (typeof got?.access_token !== 'string' || typeof got.refresh_token !== 'string' || !mail) throw new Error(tr('The account server answered with something the app does not understand.'))
    return { access: got.access_token, refresh: got.refresh_token, until: now() + (Number(got.expires_in) || 3600) * 1000, email: mail }
  }
  /** Token que ainda vale, renovado se preciso. Sem rede a pessoa continua dentro; recusado pelo servidor, sai. */
  const token = async () => {
    const s = read()
    if (!s) throw new Error(tr('Sign in first.'))
    if (s.until - now() > 60_000) return s.access
    renewing ??= post('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh })
      .then(
        got => {
          const next = sessionOf(got, s.email)
          // Saiu enquanto renovava: não volta sozinha.
          if (session === s) keep(next)
          return next.access
        },
        err => {
          if ((err.status === 400 || err.status === 401 || err.status === 403) && session === s) {
            keep(null)
            throw new Error(tr('Your session ended. Sign in again.'))
          }
          throw err
        },
      )
      .finally(() => (renewing = null))
    return renewing
  }

  return {
    state,
    token,
    /** @param {unknown} email */
    async askCode(email) {
      const to = readEmail(email)
      if (!to) throw new Error(tr('Write a valid email.'))
      await post('/auth/v1/otp', { email: to, create_user: true })
    },
    /** @param {unknown} email @param {unknown} code */
    async enter(email, code) {
      const to = readEmail(email)
      const digits = String(code ?? '').replace(/\s/g, '')
      if (!to) throw new Error(tr('Write a valid email.'))
      if (!/^\d{6,10}$/.test(digits)) throw new Error(tr('The code has only numbers. Copy it from the email.'))
      keep(sessionOf(await post('/auth/v1/verify', { type: 'email', email: to, token: digits }), to))
      return state()
    },
    /** Sai deste PC mesmo sem rede; o servidor é avisado se der. */
    async leave() {
      const s = read()
      const waiting = renewing
      keep(null)
      // Com o token vencido o servidor recusa a saída, e a sessão continuaria viva lá: renova antes, só para encerrar.
      const access = async () => (waiting ? waiting : s && s.until <= now() ? sessionOf(await post('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh }), s.email).access : s?.access)
      if (s) await access().then(a => post('/auth/v1/logout?scope=local', {}, a)).catch(() => {})
      return state()
    },
    /** Apaga a conta no servidor. Só sai daqui depois de ele confirmar. */
    async remove() {
      await post('/rest/v1/rpc/delete_account', {}, await token())
      keep(null)
      return state()
    },
  }
}

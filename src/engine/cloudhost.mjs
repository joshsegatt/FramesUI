// @ts-check
// Lado do app dos modelos pagos (cloud.mjs): guarda a chave cifrada pelo sistema, liga a conta pelo navegador e acompanha os vídeos,
// que demoram e já foram cobrados. Sem Electron aqui dentro (seal, openPage), para os testes rodarem o de verdade.
// A chave fica em <userData>/cloud-key.bin, fora do FRAMES_HOME: não entra no backup. Sem cifra do sistema, vale só até fechar.
import { createServer } from 'node:http'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { tr } from '../i18n.mjs'
import { cloudClient, connectRequest, looksLikeKey } from './cloud.mjs'
import { readSaved, writeWhole } from './history.mjs'

/**
 * @typedef {{ lock: (text: string) => Buffer, open: (sealed: Buffer) => string }} Seal
 * @typedef {{ prompt: string, english?: string, model: string, name: string, seconds?: number, size?: string, ratio?: string, startImage?: string | null, film?: string, shot?: number, order?: string, sent?: boolean }} Asked film, shot, order: o plano do Studio que pediu
 * @typedef {{ id: string, poll: string, at: number, asked: Asked }} VideoJob
 * @typedef {{ id: string, name: string, prompt: string, kind: 'image' | 'video', at: number, pct: number | null, paused: string | null, order?: string, sending?: boolean, loose?: boolean }} JobView sending: vídeo ainda sem a resposta do OpenRouter; loose: aceito, e o disco ainda não gravou
 * @typedef {{ connected: boolean, kept: boolean, connecting: boolean, jobs: JobView[] }} CloudState
 */
const WAIT_MS = 5 * 60_000
/** Vídeo anotado há mais tempo que isso, e que o OpenRouter diz não ter, sai da lista. Rede fora ou conta recusada nunca tira um. */
const STALE_MS = 48 * 60 * 60_000
const HOUR = 60 * 60_000
/** Quanto tempo o OpenRouter reconhece a chave de não repetir, contado do primeiro envio. Depois disso, o mesmo pedido é outro vídeo pago. */
const ONCE_MS = 24 * HOUR

/**
 * @param {{ base: string, folder: string, seal: Seal | null, openPage: (url: string) => unknown, onChange: (s: CloudState) => void,
 *   onVideo: (bytes: Buffer, asked: Asked, cost: number | null, took: number) => void, onFail: (asked: Asked, why: string, cost: number | null, note?: string) => void,
 *   fetcher?: typeof fetch, everyMs?: number, away?: boolean }} o
 * away: a pasta de dados da pessoa não está lá (disco desligado) e o app abriu noutra. O vídeo pago guardado nessa outra sumiria quando a dela
 * voltasse, e o filme mandaria pagar de novo: nada é buscado nem pedido até o app abrir com ela.
 */
export function createCloud(o) {
  const keyFile = path.join(o.folder, 'cloud-key.bin')
  const jobsFile = path.join(o.folder, 'cloud-jobs.json')
  // Pedido de vídeo cuja resposta se perdeu: só o resumo dele e a chave de não repetir, para o mesmo pedido sair com a mesma chave.
  const doubtFile = path.join(o.folder, 'cloud-doubt.json')
  const every = o.everyMs ?? 6000
  /** undefined: ainda não lida. @type {string | null | undefined} */
  let key
  let kept = false
  /** @type {{ stop: (why: string) => void } | null} */
  let connecting = null
  /** @type {{ at: number, list: import('./cloud.mjs').CloudModel[] } | null} */
  let models = null
  /** @type {Map<string, import('./cloud.mjs').Price>} */
  const prices = new Map()
  /** @type {VideoJob[]} */
  let videos = []
  /** @type {Map<string, { pct: number | null, paused: string | null }>} */
  const looks = new Map()
  /** Imagens pedidas e vídeos ainda sendo enviados. @type {Map<string, { view: JobView, ctrl: AbortController }>} */
  const images = new Map()
  /** @type {NodeJS.Timeout | undefined} */
  let timer
  let polling = false
  let misses = 0

  const read = () => {
    if (key !== undefined) return key
    key = null
    try {
      if (o.seal && existsSync(keyFile)) {
        const got = o.seal.open(readFileSync(keyFile))
        if (looksLikeKey(got)) (key = got), (kept = true)
      }
    } catch {
      // Cifrada por outra conta do sistema ou estragada: não serve mais, e a pessoa liga de novo.
    }
    return key
  }
  /** @param {string} value */
  const keep = value => {
    // A chave de não repetir só vale na conta que a mandou: noutra, o pedido em dúvida não tem mais como voltar sem outra cobrança.
    if (value !== read()) saveDoubts(Object.fromEntries(Object.entries(readDoubts()).map(([sum, d]) => [sum, { ...d, at: 0 }])))
    key = value
    kept = false
    if (o.seal) {
      mkdirSync(o.folder, { recursive: true })
      writeFileSync(keyFile, o.seal.lock(value), { mode: 0o600 })
      kept = true
    }
    misses = 0
    watch()
    changed()
  }
  const client = () => {
    const k = read()
    if (!k) throw new Error(tr('Connect your OpenRouter account first.'))
    return cloudClient(o.base, k, o.fetcher)
  }
  const open = () => cloudClient(o.base, null, o.fetcher)
  /** Para o que custa. */
  const paying = () => {
    if (o.away) throw new Error(tr('The folder with your images and films is not there now. Connect its drive and open FramesUI again before paying for anything.'))
    return client()
  }
  /** @returns {CloudState} */
  const state = () => ({
    connected: !!read(),
    kept,
    connecting: !!connecting,
    jobs: [...[...images.values()].map(i => i.view), ...videos.map(v => ({ id: v.id, name: v.asked.name, prompt: v.asked.prompt, kind: /** @type {const} */ ('video'), at: v.at, pct: looks.get(v.id)?.pct ?? null, paused: looks.get(v.id)?.paused ?? null, ...(loose.has(v.id) ? { loose: true } : {}), ...(v.asked.order ? { order: v.asked.order } : {}) }))],
  })
  const changed = () => o.onChange(state())

  /** Vídeos aceitos que só estão na memória: fechar agora os perderia. @type {Set<string>} */
  const loose = new Set()
  const saveJobs = () => {
    if (videos.length) writeWhole(jobsFile, JSON.stringify(videos))
    else rmSync(jobsFile, { force: true })
    loose.clear()
  }
  /** @param {string} id */
  const drop = id => {
    videos = videos.filter(v => v.id !== id)
    looks.delete(id)
    saveJobs()
  }
  const old = readSaved(jobsFile)
  videos = (Array.isArray(old) ? old : []).filter(v => typeof v?.id === 'string' && typeof v.poll === 'string' && typeof v.asked?.prompt === 'string')

  /** @returns {Record<string, { once: string, at: number }>} */
  const readDoubts = () => Object.fromEntries(Object.entries(readSaved(doubtFile) ?? {}).filter(([, d]) => typeof d?.once === 'string'))
  /** @param {Record<string, { once: string, at: number }>} all */
  const saveDoubts = all => (Object.keys(all).length ? writeWhole(doubtFile, JSON.stringify(all)) : rmSync(doubtFile, { force: true }))
  const settle = (/** @type {string} */ sum) => {
    const { [sum]: _, ...rest } = readDoubts()
    saveDoubts(rest)
  }
  /** Pedidos aceitos cuja lista o disco ainda não gravou. @type {Set<string>} */
  const unsaved = new Set()
  /** A chave de não repetir só sai com a lista no disco: sem as duas, o app fechado agora perderia o vídeo, e pedir de novo cobraria outra vez. */
  const record = () => {
    if (!unsaved.size) return
    try {
      saveJobs()
      for (const sum of unsaved) (settle(sum), unsaved.delete(sum))
    } catch { /* disco ocupado: a próxima consulta tenta */ }
    changed()
  }

  /** Pergunta por cada vídeo. Rede fora ou conta desligada não perde nenhum: ele já foi pago e continua anotado. */
  async function look() {
    if (o.away || polling || !read()) return
    polling = true
    let failed = false
    record()
    try {
      for (const job of [...videos]) {
        try {
          const now = await client().look(job.poll)
          if (now.state === 'making') looks.set(job.id, { pct: now.pct, paused: null })
          else if (now.state === 'failed') {
            drop(job.id)
            o.onFail(job.asked, now.why ? tr('The video failed at the provider: {0}', now.why) : tr('The video failed at the provider.'), now.cost, now.cost === null ? tr('OpenRouter did not say whether it was charged: check the activity of your account. In a film, it still counts toward the spending limit.') : '')
          } else {
            const bytes = await client().fetchVideo(now.file)
            // Sai da lista só depois de guardado no disco.
            o.onVideo(bytes, job.asked, now.cost, Math.round((Date.now() - job.at) / 1000))
            drop(job.id)
          }
        } catch (err) {
          failed = true
          const why = err instanceof Error ? err.message : String(err)
          const { status, final } = /** @type {{ status?: number, final?: boolean }} */ (err ?? {})
          // Só sai sem o vídeo quando não há mais o que esperar: arquivo que não serve, ou velho e o servidor diz que não tem.
          if (final || ((status === 404 || status === 410) && Date.now() - job.at > STALE_MS)) {
            drop(job.id)
            o.onFail(job.asked, final ? why : tr('OpenRouter no longer has this video.'), null)
          } else looks.set(job.id, { pct: looks.get(job.id)?.pct ?? null, paused: why })
        }
        changed()
      }
    } finally {
      record()
      polling = false
      misses = failed ? misses + 1 : 0
      watch()
    }
  }
  function watch() {
    clearTimeout(timer)
    if (o.away || !videos.length || !read()) return
    timer = setTimeout(() => void look(), Math.min(60_000, every * 2 ** Math.min(misses, 4)))
    timer.unref?.()
  }
  watch()

  return {
    state,
    /** Liga pelo navegador: a página do OpenRouter devolve um código a este computador, que só serve com o verificador guardado aqui. */
    connect() {
      connecting?.stop(tr('Connection canceled.'))
      return new Promise((/** @type {(v: CloudState) => void} */ ok, fail) => {
        /** @type {ReturnType<typeof connectRequest>} */
        let ask
        let over = false
        const server = createServer((req, res) => {
          const url = new URL(req.url ?? '/', 'http://localhost')
          const page = (/** @type {number} */ status, /** @type {string} */ text) => {
            res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'Referrer-Policy': 'no-referrer', Connection: 'close' })
            res.end(`<!doctype html><meta charset="utf-8"><title>FramesUI</title><body style="background:#101114;color:#f5f5f7;font:16px system-ui;display:grid;place-items:center;min-height:90vh"><p>${text}</p>`)
          }
          if (req.method !== 'GET' || url.pathname !== '/callback') return page(404, 'Not found')
          const [code, state_] = [url.searchParams.get('code'), url.searchParams.get('state')]
          // Recusar no OpenRouter volta sem código e sem estado. Um pedido forjado assim só cancelaria a tentativa.
          const refused = !code && state_ === null
          if (over || (!refused && state_ !== ask.state)) return page(400, tr('This link is not valid. Go back to FramesUI and connect again.'))
          if (!code) {
            page(200, tr('Not connected. You can close this page.'))
            return end(tr('The connection was not authorized.'))
          }
          over = true // o código vale uma vez
          open()
            .trade(code, ask.verifier)
            .then(
              value => {
                // Cancelou enquanto o código era trocado: a chave não fica.
                if (connecting !== me) return page(200, tr('Not connected. You can close this page.'))
                try {
                  keep(value)
                } catch (err) {
                  key = null
                  page(200, tr('Not connected. You can close this page.'))
                  return end(err instanceof Error ? err.message : String(err))
                }
                page(200, tr('Connected. You can close this page and go back to FramesUI.'))
                end(null)
                ok(state())
              },
              err => {
                page(200, tr('Not connected. You can close this page.'))
                end(err.message)
              },
            )
        })
        const end = (/** @type {string | null} */ why) => {
          clearTimeout(late)
          server.close()
          if (connecting === me) connecting = null
          if (why) fail(new Error(why))
          changed()
        }
        const me = { stop: end }
        connecting = me
        const late = setTimeout(() => end(tr('The connection was not finished in 5 minutes. Try again.')), WAIT_MS)
        server.on('error', err => end(err.message))
        server.listen(0, '127.0.0.1', () => {
          ask = connectRequest(o.base, `http://localhost:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/callback`)
          Promise.resolve(o.openPage(ask.url)).catch(err => end(String(err?.message ?? err)))
        })
        changed()
      })
    },
    stopConnecting: () => connecting?.stop(tr('Connection canceled.')),
    /** Chave colada pela pessoa: só fica depois de o OpenRouter aceitar. @param {unknown} value */
    async useKey(value) {
      const text = String(value ?? '').trim()
      if (!looksLikeKey(text)) throw new Error(tr('This is not an OpenRouter key: it starts with sk-or-.'))
      await cloudClient(o.base, text, o.fetcher).account()
      keep(text)
      return state()
    },
    disconnect() {
      key = null
      kept = false
      rmSync(keyFile, { force: true })
      clearTimeout(timer)
      changed()
      return state()
    },
    account: () => client().account(),
    async models() {
      if (models && Date.now() - models.at < HOUR) return models.list
      const [a, b] = await Promise.all([open().images(), open().videos()])
      models = { at: Date.now(), list: [...a, ...b] }
      prices.clear()
      return models.list
    },
    /** @param {string} id */
    async find(id) {
      const m = (await this.models()).find(x => x.id === id)
      if (!m) throw new Error(tr('That model is no longer offered.'))
      return m
    },
    /** @param {string} id */
    async price(id) {
      const m = await this.find(id)
      if (m.kind === 'video') return m.price
      if (!prices.has(id)) prices.set(id, await open().price(id))
      return prices.get(id) ?? null
    },
    /** @param {string} run @param {ReturnType<typeof import('./cloud.mjs').imageBody>} body @param {Asked} asked */
    async image(run, body, asked) {
      const c = paying()
      if (images.has(run)) throw new Error(tr('Invalid request.'))
      const ctrl = new AbortController()
      images.set(run, { ctrl, view: { id: run, name: asked.name, prompt: asked.prompt, kind: 'image', at: Date.now(), pct: null, paused: null } })
      changed()
      try {
        return await c.image(body, ctrl.signal)
      } finally {
        images.delete(run)
        changed()
      }
    },
    /**
     * Aparece na lista desde o envio, para ninguém pedir de novo achando que não saiu. hold: a conta do filme (filmcost.mjs), que recebe a chave de não repetir.
     * @param {string} run @param {ReturnType<typeof import('./cloud.mjs').videoBody>} body @param {Asked} asked @param {{ take: (once: string) => void, free: (once: string) => void }} [hold]
     */
    async video(run, body, asked, hold) {
      const c = paying()
      const sum = createHash('sha256').update(JSON.stringify(body)).digest('hex')
      if (images.has(run)) throw new Error(tr('Invalid request.'))
      const doubts = readDoubts()
      const before = doubts[sum]
      if (before && Date.now() - before.at > ONCE_MS) {
        settle(sum)
        throw new Error(tr('This same video was already requested and the answer never came, so it may have been charged. Check the activity of your OpenRouter account. If it is not there, ask again.'))
      }
      const once = before?.once ?? randomUUID()
      hold?.take(once)
      try {
        // Anotado antes de sair: se o app cair no meio, o mesmo pedido volta com a mesma chave.
        saveDoubts({ ...doubts, [sum]: before ?? { once, at: Date.now() } })
      } catch (err) {
        if (!before) hold?.free(once) // nada saiu: o teto do filme volta a ter este valor
        throw err
      }
      images.set(run, { ctrl: new AbortController(), view: { id: run, name: asked.name, prompt: asked.prompt, kind: 'video', sending: true, at: Date.now(), pct: null, paused: null, ...(asked.order ? { order: asked.order } : {}) } })
      changed()
      try {
        const job = await c.video(body, once)
        if (!videos.some(v => v.id === job.id)) {
          videos.push({ ...job, at: Date.now(), asked })
          loose.add(job.id)
        }
        // Aceito é aceito: disco ocupado agora não vira "falhou", que faria a pessoa pedir e pagar de novo.
        unsaved.add(sum)
        record()
        watch()
        return job.id
      } catch (err) {
        // Recusado de verdade: não há dúvida nenhuma. A recusa de uma segunda tentativa não diz nada da primeira, que pode ter sido aceita.
        const { unsure, status } = /** @type {{ unsure?: boolean, status?: number }} */ (err ?? {})
        if (!before && !unsure && status !== 409 && !(Number(status) >= 500)) {
          settle(sum)
          hold?.free(once)
        }
        if (status === 409 || (before && status === 503)) throw Object.assign(new Error(tr('OpenRouter has not confirmed the first request yet. Wait a few minutes and ask for the same video again: it is not charged twice.')), { unsure: true, status })
        throw err
      } finally {
        images.delete(run)
        changed()
      }
    },
    /** Só imagem: vídeo aceito já foi cobrado e o OpenRouter não tem como cancelar. @param {string} run */
    cancel: run => images.get(run)?.ctrl.abort(),
    look,
    close() {
      clearTimeout(timer)
      connecting?.stop(tr('Connection canceled.'))
    },
  }
}

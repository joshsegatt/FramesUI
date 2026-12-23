import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { ACCOUNT, createAccount, isReady, readEmail } from '../src/engine/account.mjs'

const seal = { lock: t => Buffer.from([...Buffer.from(t)].map(b => b ^ 90)), open: b => String(Buffer.from([...b].map(x => x ^ 90))) }
/** Um servidor de contas de mentira: código, troca do token de renovação (que vale uma vez) e apagar. */
function setup(more = {}) {
  const folder = more.folder ?? mkdtempSync(path.join(os.tmpdir(), 'frames-account-'))
  const s = { asked: [], n: 1, refresh: 'r1', down: false, clock: 1_000_000, states: [], slow: 0 }
  const json = (status, body) => new Response(JSON.stringify(body), { status })
  const give = () => ((s.refresh = `r${++s.n}`), json(200, { access_token: `a${s.n}`, refresh_token: s.refresh, expires_in: 3600, user: { email: 'ana@exemplo.pt' } }))
  const fetcher = async (url, o) => {
    if (s.down) throw new TypeError('fetch failed')
    if (s.slow) await new Promise(r => setTimeout(r, s.slow))
    const u = new URL(url), body = JSON.parse(o.body)
    s.asked.push({ at: u.pathname + u.search, body, auth: o.headers.Authorization, apikey: o.headers.apikey })
    if (u.pathname === '/auth/v1/otp') return body.email === 'muito@exemplo.pt' ? json(429, {}) : json(200, {})
    if (u.pathname === '/auth/v1/verify') return body.token === '123456' ? give() : json(403, { error_code: 'otp_expired', msg: 'Token has expired or is invalid' })
    if (u.pathname === '/auth/v1/token') return body.refresh_token === s.refresh ? give() : json(400, { error_code: 'refresh_token_not_found' })
    if (u.pathname === '/auth/v1/logout') return new Response(null, { status: 204 })
    if (u.pathname === '/rest/v1/rpc/delete_account') return o.headers.Authorization === `Bearer a${s.n}` ? new Response(null, { status: 204 }) : json(401, {})
    return json(404, {})
  }
  const account = createAccount({ config: { url: 'https://conta.exemplo', key: 'pub' }, folder, seal, fetcher, now: () => s.clock, onChange: x => s.states.push(x), ...more })
  return { account, s, folder, file: path.join(folder, 'account.bin') }
}

test('sem projeto configurado, a conta não existe para a tela nem fala com a internet', async () => {
  const { account, s } = setup({ config: { url: '', key: '' } })
  assert.deepEqual(account.state(), { ready: false, email: null, kept: false })
  await assert.rejects(account.askCode('ana@exemplo.pt'))
  assert.equal(s.asked.length, 0)
  for (const url of ['http://conta.exemplo', 'https://x.com/caminho', 'javascript:1', 'http://127.0.0.1.evil.com:1']) assert.equal(isReady({ url, key: 'k' }), false, url)
})
test('a chave que vai no app nunca é a secreta', () => {
  assert.ok(!/^sb_secret_/.test(ACCOUNT.key))
  if (ACCOUNT.key.startsWith('ey')) assert.notEqual(JSON.parse(String(Buffer.from(ACCOUNT.key.split('.')[1], 'base64url'))).role, 'service_role')
  assert.ok(ACCOUNT.url === '' || isReady(ACCOUNT))
})
test('email: aceita os comuns e recusa os tortos', () => {
  assert.equal(readEmail('  Ana.Silva+app@Exemplo.PT '), 'ana.silva+app@exemplo.pt')
  for (const bad of ['', 'ana', 'ana@', '@x.pt', 'a b@x.pt', 'ana@x', 'a@b@c.pt', '<a@x.pt>', `${'a'.repeat(250)}@x.pt`, null, {}]) assert.equal(readEmail(bad), null, String(bad))
})
test('entrar: código errado não entra, o certo guarda a sessão cifrada e volta ao reabrir', async () => {
  const { account, s, folder, file } = setup()
  try {
    await account.askCode('Ana@exemplo.pt')
    assert.deepEqual(s.asked[0].body, { email: 'ana@exemplo.pt', create_user: true })
    await assert.rejects(account.enter('ana@exemplo.pt', 'abc'))
    await assert.rejects(account.enter('ana@exemplo.pt', '000000'))
    assert.equal(existsSync(file), false)
    assert.deepEqual(await account.enter('ana@exemplo.pt', '123 456'), { ready: true, email: 'ana@exemplo.pt', kept: true })
    const disk = String(readFileSync(file))
    assert.ok(!disk.includes('ana@') && !disk.includes('"r2"'))
    assert.ok(!JSON.stringify(s.states).includes('a2'), 'a tela não recebe o token')
    assert.equal(setup({ folder }).account.state().email, 'ana@exemplo.pt')
    await assert.rejects(account.askCode('muito@exemplo.pt'), /minute|minuto/)
  } finally {
    rmSync(folder, { recursive: true })
  }
})
test('renovar: dois pedidos juntos gastam uma troca só, sem rede continua dentro, recusado sai', async () => {
  const { account, s, folder, file } = setup()
  try {
    await account.enter('ana@exemplo.pt', '123456')
    assert.equal(await account.token(), 'a2')
    s.clock += 3600_000
    s.slow = 20
    assert.deepEqual(await Promise.all([account.token(), account.token()]), ['a3', 'a3'])
    assert.equal(s.asked.filter(a => a.at.includes('refresh_token')).length, 1)
    s.clock += 3600_000
    s.down = true
    await assert.rejects(account.token())
    assert.equal(account.state().email, 'ana@exemplo.pt')
    s.down = false
    s.refresh = 'trocado em outro lugar'
    await assert.rejects(account.token())
    assert.deepEqual([account.state().email, existsSync(file)], [null, false])
  } finally {
    rmSync(folder, { recursive: true })
  }
})
test('sair no meio de uma renovação não traz a sessão de volta', async () => {
  const { account, s, folder, file } = setup()
  try {
    await account.enter('ana@exemplo.pt', '123456')
    s.clock += 3600_000
    s.slow = 30
    const renewing = account.token().catch(() => {})
    await account.leave()
    await renewing
    assert.deepEqual([account.state().email, existsSync(file)], [null, false])
  } finally {
    rmSync(folder, { recursive: true })
  }
})
test('sair funciona sem rede; apagar só tira daqui depois de o servidor confirmar', async () => {
  const { account, s, folder, file } = setup()
  try {
    await account.enter('ana@exemplo.pt', '123456')
    s.down = true
    await assert.rejects(account.remove())
    assert.equal(existsSync(file), true)
    s.down = false
    assert.equal((await account.remove()).email, null)
    assert.equal(s.asked.at(-1).at, '/rest/v1/rpc/delete_account')
    await account.enter('ana@exemplo.pt', '123456')
    s.down = true
    assert.equal((await account.leave()).email, null)
    assert.deepEqual(readdirSync(folder), [])
  } finally {
    rmSync(folder, { recursive: true })
  }
})
test('sem cifra do sistema a sessão fica só na memória; arquivo estragado não trava', async () => {
  const { account, folder } = setup({ seal: null })
  assert.equal((await account.enter('ana@exemplo.pt', '123456')).kept, false)
  assert.deepEqual(readdirSync(folder), [])
  writeFileSync(path.join(folder, 'account.bin'), 'lixo')
  assert.equal(setup({ folder }).account.state().email, null)
  rmSync(folder, { recursive: true })
})
test('banco: toda tabela tem RLS, e as funções com mais poder não ficam abertas', () => {
  const sql = readFileSync(new URL('../docs/conta/schema.sql', import.meta.url), 'utf8')
  for (const [, t] of sql.matchAll(/create table if not exists (\S+)/g)) assert.ok(sql.includes(`alter table ${t} enable row level security`), t)
  for (const [, f, body] of sql.matchAll(/create or replace function (\S+\(\))([\s\S]*?)\$\$;/g)) {
    assert.match(body, /security definer set search_path = ''/, f)
    assert.match(sql, new RegExp(`revoke all on function ${f.replace(/[().]/g, '\\$&')} from public`), f)
  }
  assert.ok(!/grant (insert|update|delete|all)[^;]*to (anon|authenticated)/.test(sql))
})

test('sair com o token vencido, ou no meio de uma renovação, encerra a sessão que vale no servidor', async () => {
  for (const middle of [false, true]) {
    const { account, s, folder, file } = setup()
    try {
      await account.enter('ana@exemplo.pt', '123456')
      s.clock += 3700_000
      s.slow = middle ? 20 : 0
      const waiting = middle ? account.token().catch(() => {}) : null
      await account.leave()
      await waiting
      assert.equal(s.asked.filter(a => a.at.startsWith('/auth/v1/logout')).at(-1)?.auth, 'Bearer a3', String(middle))
      assert.deepEqual([account.state().email, existsSync(file)], [null, false])
    } finally {
      rmSync(folder, { recursive: true })
    }
  }
})

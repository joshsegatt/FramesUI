// Prova da conta (Ajustes > Geral > Conta) no app real, com um servidor de contas de mentira neste PC (FRAMES_TEST_ACCOUNT). Confere: sem
// servidor configurado a conta não aparece; código errado, sessão cifrada, volta ao reabrir, sair, apagar com a pergunta, e os 8 idiomas.
// Numa pasta à parte (<FRAMES_HOME>-account, apagada no fim): trocar de idioma muda os ajustes da pasta de dados. Uso: npm run verify:account
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
mkdirSync('.verify', { recursive: true })
const real = framesHome()
const home = `${real}-account`
const kind = engineKind(process.env, real)
const { data, engine: engineLink } = enginePaths(home, kind)
const clean = () => {
  if (existsSync(engineLink)) unlinkSync(engineLink) // só o atalho: o motor de verdade fica
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
clean()
mkdirSync(data, { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind })
const file = path.resolve('.verify', 'perfil', 'account.bin')
rmSync(file, { force: true })
/** @type {{ at: string, body: any, auth?: string }[]} */
const asked = []
const server = createServer(async (req, res) => {
  let text = ''
  for await (const c of req) text += c
  const at = String(req.url), body = JSON.parse(text)
  asked.push({ at, body, auth: req.headers.authorization })
  const out = (/** @type {number} */ status, /** @type {any} */ b) => (res.writeHead(status, { 'content-type': 'application/json' }), res.end(b ? JSON.stringify(b) : ''))
  if (at === '/auth/v1/otp') return out(200, {})
  if (at === '/auth/v1/verify') return body.token === '123456' ? out(200, { access_token: 'TOKEN-A', refresh_token: 'TOKEN-R', expires_in: 3600, user: { email: body.email } }) : out(403, { error_code: 'otp_expired' })
  out(204, null)
})
await new Promise(r => server.listen(0, '127.0.0.1', () => r(null)))
const url = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`

/** @type {any} */
let app
try {
  for (const on of [false, true]) {
    process.env.FRAMES_TEST_ACCOUNT = on ? url : ''
    process.env.FRAMES_LANG = on ? '' : 'pt-BR'
    app = await launch()
    if (on) break
    await app.waitFor('app aberto', `!!document.querySelector('.nav-item:has([data-icon=settings])')`, 300)
    await app.js(`document.querySelector('.nav-item:has([data-icon=settings])').click()`)
    await app.waitFor('Ajustes', `!!document.querySelector('.set-section')`, 30)
    await sleep(800)
    fail(!(await app.js(`!!document.querySelector('[data-account]')`)), 'Sem servidor, a conta não deveria aparecer.')
    app.close()
    await sleep(4000)
  }
  let { cdp, js, shot, waitFor } = app
  const settings = async () => {
    await waitFor('app aberto', `!!document.querySelector('.nav-item:has([data-icon=settings])')`, 300)
    await js(`document.querySelector('.nav-item:has([data-icon=settings])').click()`)
    await waitFor('cartão da conta', `!!document.querySelector('[data-account]')`, 30)
    await js(`document.querySelector('[data-account]').scrollIntoView({ block: 'center' })`)
    await sleep(300)
  }
  const setLang = async (/** @type {string} */ lang) => {
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await waitFor('app de volta', `document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
    await settings()
  }
  const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Botão sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Botão desligado'); e.click() })()`)
  const type = (/** @type {string} */ sel, /** @type {string} */ value) =>
    js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Campo sumiu: ' + ${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${JSON.stringify(value)}); e.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  const is = (/** @type {string} */ s) => waitFor(`conta: ${s}`, `document.querySelector('[data-account]')?.dataset.account === '${s}'`, 15)
  const tight = async (/** @type {string} */ what) => {
    const bad = await js(`[...document.querySelectorAll('[data-account] .btn, [data-account] .link')].filter(e => e.getBoundingClientRect().height > 46 || e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > document.querySelector('[data-account]').getBoundingClientRect().right).map(e => e.innerText)`)
    fail(!bad.length, `${what}: apertado: ${bad}`)
  }
  await waitFor('app aberto', `!!document.querySelector('.nav-item:has([data-icon=settings])')`, 300)
  await setLang('pt-BR')
  fail(!asked.length, 'O app falou com o servidor de contas sem a pessoa pedir.')
  await shot('170-conta-fora')
  await type('[data-account-email]', 'ana.silva@exemplo.pt')
  await sleep(100)
  await click('[data-account-go]')
  await is('code')
  await type('[data-account-code]', '999999')
  await sleep(100)
  await click('[data-account-go]')
  await waitFor('código errado', `/errado ou venceu/.test(document.querySelector('[data-account] [role=alert]')?.innerText ?? '')`, 10)
  await shot('171-conta-codigo')
  await type('[data-account-code]', '123 456')
  await sleep(100)
  await click('[data-account-go]')
  await is('in')
  await shot('172-conta-dentro')
  const disk = String(readFileSync(file))
  fail(!disk.includes('TOKEN') && !disk.includes('ana.silva'), 'A sessão está em claro no disco.')
  fail(!(await js(`(async () => document.documentElement.outerHTML + JSON.stringify([await window.api.accountState(), { ...localStorage }]))()`)).includes('TOKEN'), 'O token chegou à tela.')
  app.close()
  await sleep(4000)
  app = await launch()
  ;({ cdp, js, shot, waitFor } = app)
  await settings()
  await is('in')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1120, height: 700, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await is('in')
    await tight(`${lang}, dentro`)
  }
  await setLang('pt-BR')
  // Apagar pergunta antes; cancelar não apaga.
  await click('[data-account-delete]')
  await waitFor('pergunta', `!!document.querySelector('dialog[open]')`, 10)
  await sleep(300)
  await shot('173-conta-apagar')
  await js(`document.activeElement.click()`) // o foco começa em Cancelar
  await sleep(500)
  fail(!asked.some(a => a.at.includes('delete_account')), 'Cancelar apagou a conta.')
  await click('[data-account-delete]')
  await waitFor('pergunta', `!!document.querySelector('dialog[open]')`, 10)
  await js(`[...document.querySelectorAll('dialog[open] button')].find(b => b.innerText === 'Apagar conta').click()`)
  await is('out')
  fail(asked.find(a => a.at.includes('delete_account'))?.auth === 'Bearer TOKEN-A' && !existsSync(file), 'A conta não foi apagada.')
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await tight(`${lang}, fora`)
    await type('[data-account-email]', 'um.email.bem.comprido.de.verdade@exemplo-de-empresa.com')
    await sleep(100)
    await click('[data-account-go]')
    await is('code')
    await tight(`${lang}, código`)
    if (lang === 'de') await shot('174-conta-de')
  }
  console.log('APROVADO: conta.')
} catch (err) {
  await app?.shot('179-conta-falhou').catch(() => {})
  throw err
} finally {
  app?.close()
  server.close()
  rmSync(file, { force: true })
  await sleep(3000)
  clean()
}

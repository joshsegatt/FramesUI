// Prova da atualização no app real, sem placa: motor de mentira (fake-home.mjs) e as versões do GitHub de mentira neste PC. Confere: só
// avisa, baixar no clique, o download que falha e pode ser tentado de novo, pular a versão, voltar à anterior (a pergunta, o arquivo certo,
// os ajustes depois), sozinho quando ligado, e os 8 idiomas na janela mínima. Instalar de verdade só no app instalado: não é provado aqui.
// Uso: npm run verify:update.
import { createHash } from 'node:crypto'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'
import { fakeHome } from './fake-home.mjs'
import { SCAN, SETTLE } from './overlap.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const { home, data, clean } = fakeHome()
const settingsFile = path.join(data, 'frames-settings.json')
const settings = () => JSON.parse(readFileSync(settingsFile, 'utf8'))
const cache = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), '.cache'), 'framesui-proof')
rmSync(cache, { recursive: true, force: true })

const s = { latest: '99.1.0', broken: false, releases: true, /** @type {string[]} */ got: [], /** @type {Promise<void> | null} */ hold: null }
const setupOf = (/** @type {string} */ version) => Buffer.alloc(300_000, `instalador de mentira ${version} `)
const server = createServer(async (req, res) => {
  const [, from, file] = new URL(req.url ?? '/', 'http://x').pathname.split('/')
  if (from === 'releases') return s.releases ? res.end(JSON.stringify(['99.1.0', '0.32.0', '0.31.0'].map(v => ({ tag_name: `v${v}`, draft: false, prerelease: false })))) : (res.writeHead(500), res.end())
  const version = from === 'latest' ? s.latest : from
  if (from !== 'latest') await s.hold
  const setup = setupOf(version)
  const sha512 = createHash('sha512').update(setup).digest('base64')
  if (file?.endsWith('.yml')) return res.end(`version: ${version}\nfiles:\n  - url: FramesUI-Setup-${version}.exe\n    sha512: ${sha512}\n    size: ${setup.length}\npath: FramesUI-Setup-${version}.exe\nsha512: ${sha512}\nreleaseDate: '2026-12-29T00:00:00.000Z'\n`)
  if (!file?.endsWith('.exe') || s.broken) return (res.writeHead(404), res.end())
  s.got.push(file)
  res.writeHead(200, { 'content-length': setup.length })
  res.end(req.method === 'HEAD' ? undefined : setup)
})
await new Promise(r => server.listen(0, '127.0.0.1', () => r(null)))
const base = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados'), FRAMES_TEST_UPDATES: base })
writeFileSync(settingsFile, JSON.stringify({ lang: 'pt-BR' }))

/** @type {any} */
let app
const open = async () => {
  app = await launch()
  await app.waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
}
const close = async () => {
  app?.close()
  app = null
  await sleep(1500)
}
/** @param {string} words */
const click = words => app.js(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.checkVisibility() && b.textContent.trim() === ${JSON.stringify(words)}); if (!b) throw new Error('Sem o botão: ' + ${JSON.stringify(words)}); if (b.disabled) throw new Error('Desligado: ' + ${JSON.stringify(words)}); b.click() })()`)
/** @param {string} words */
const sees = (words, secs = 15) => app.waitFor(words, `document.body.innerText.includes(${JSON.stringify(words)})`, secs)
const has = (/** @type {string} */ words) => app.js(`document.body.innerText.includes(${JSON.stringify(words)})`)

try {
  await open()
  await sees('Saiu a versão 99.1.0')
  await sleep(1500)
  fail(!s.got.length, 'baixou sem ninguém pedir')
  await click('Saiu a versão 99.1.0')
  await app.waitFor('Ajustes com a versão', '!!document.querySelector("[data-update]")', 15)
  await app.shot('atualizar-aviso')

  // Falhou: a mensagem aparece, e o aviso fica para tentar de novo.
  s.broken = true
  await click('Atualizar')
  await app.waitFor('erro do download', '!!document.querySelector(".settings [role=alert], .settings .error")', 30)
  await app.waitFor('o aviso de volta', '!!document.querySelector("[data-update]")', 30)
  s.broken = false
  await click('Atualizar')
  await sees('Reiniciar e atualizar para 99.1.0', 30)
  fail(s.got.at(-1) === 'FramesUI-Setup-99.1.0.exe', `baixou ${s.got.at(-1)}`)

  // Voltar: sem a lista, avisa; com ela, pergunta, e Cancelar não baixa nada.
  s.releases = false
  await click('Voltar')
  await sees('Não consegui ler a lista de versões')
  s.releases = true
  await click('Voltar')
  await sees('Voltar à versão 0.32.0?')
  await app.shot('atualizar-voltar')
  await click('Cancelar')
  const before = s.got.length
  await sleep(500)
  fail(s.got.length === before, 'Cancelar baixou')
  await click('Voltar')
  await app.waitFor('a pergunta', '!!document.querySelector(".confirm-box[open]")', 15)
  // Com a 99.1.0 já pronta e a internet demorando: nada mais a instala.
  let answer = () => {}
  s.hold = new Promise(r => (answer = r))
  await app.js('document.querySelector(".confirm-box footer .primary").click()')
  await app.waitFor('a volta a caminho', 'window.api.updateState().then(u => u?.state === "downloading" && u.version === "0.32.0")', 10)
  const refused = await app.js('window.api.updateInstall().then(() => false, () => true)')
  answer()
  fail(refused, 'instalaria a nova no meio da volta')
  await sees('Reiniciar e voltar para 0.32.0', 30)
  fail(s.got.at(-1) === 'FramesUI-Setup-0.32.0.exe', `baixou ${s.got.at(-1)}`)
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version
  await sleep(300)
  fail(settings().skipUpdate === version && settings().autoUpdate === false, 'a versão que não serviu voltaria sozinha')
  await close()

  // Voltar que falha no meio: o aviso da nova continua, e Atualizar baixa a nova, não a antiga.
  rmSync(cache, { recursive: true, force: true }) // a 0.32.0 já baixada valeria sem internet
  await open()
  await sees('Saiu a versão 99.1.0')
  await click('Saiu a versão 99.1.0')
  await app.js('window.api.updatePrevious()')
  s.broken = true
  fail(await app.js("window.api.updateBack('0.32.0').then(() => false, () => true)"), 'a volta com o download quebrado disse que deu certo')
  s.broken = false
  await sees('Saiu a versão 99.1.0')
  await app.waitFor('o cartão', '!!document.querySelector("[data-update]")', 15)
  await click('Atualizar')
  await sees('Reiniciar e atualizar para 99.1.0', 30)
  fail(settings().skipUpdate !== '99.1.0', 'pulou sem ninguém pedir')
  await close()

  // Pular: some, não volta ao reabrir, e a seguinte avisa.
  await open()
  await sees('Saiu a versão 99.1.0')
  await click('Saiu a versão 99.1.0')
  await app.waitFor('o cartão', '!!document.querySelector("[data-update]")', 15)
  await click('Pular esta versão')
  await sleep(500)
  fail(!(await has('Saiu a versão')), 'o aviso ficou depois de pular')
  await close()
  await open()
  await sleep(3000)
  fail(!(await has('Saiu a versão')), 'a versão pulada voltou')
  await close()
  s.latest = '99.2.0'
  await open()
  await sees('Saiu a versão 99.2.0')

  // Os 8 idiomas, na janela mínima, com o aviso à vista.
  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
  await click('Saiu a versão 99.2.0')
  const hits = []
  for (const lang of Object.keys(LANGS)) {
    await app.js(`window.api.setLang(${JSON.stringify(lang)})`)
    await app.cdp('Page.reload')
    await app.waitFor('a janela de volta', '!!document.querySelector(".foot .ready") || !!document.querySelector(".top .update")', 60)
    await app.waitFor('o aviso', '!!document.querySelector(".top .update")', 30)
    await app.js('document.querySelector(".top .update").click()')
    await app.waitFor('o cartão', '!!document.querySelector("[data-update]")', 15)
    await app.js('document.querySelector("[data-back]").scrollIntoView({ block: "center" })')
    await app.js(SETTLE)
    hits.push(...(await app.js(SCAN)).map((/** @type {string} */ h) => `${lang}: ${h}`))
    await app.js('document.querySelector("[data-update]").scrollIntoView({ block: "center" })')
    await app.js(SETTLE)
    hits.push(...(await app.js(SCAN)).map((/** @type {string} */ h) => `${lang}: ${h}`))
    if (['de', 'ru'].includes(lang)) await app.shot(`atualizar-${lang}`)
  }
  fail(!hits.length, `se batem:\n${hits.join('\n')}`)
  await app.js("window.api.setLang('pt-BR')")

  // Sozinho: ligar com o aviso à vista já baixa, e nada é perguntado.
  await app.js('window.api.setAutoUpdate(true)')
  await app.waitFor('baixada sozinha', 'window.api.updateState().then(u => u?.state === "ready" && u.version === "99.2.0")', 30)
  console.log('verify:update: ok')
} catch (err) {
  console.error(readFileSync(path.join(data, 'logs', 'frames.log'), 'utf8').slice(-1500))
  console.error('verify:update: FALHOU -', err)
  process.exitCode = 1
} finally {
  await close()
  server.close()
  rmSync(cache, { recursive: true, force: true })
  clean()
}

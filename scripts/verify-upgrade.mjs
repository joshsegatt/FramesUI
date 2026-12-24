// Prova da atualização do motor (de uma versão do Frames Engine para a que o app pede) no app de verdade, numa pasta de dados à parte
// (<FRAMES_HOME>-upgrade): é o caminho de quem já usa o app. Parte de uma cópia inteira do motor anterior deste PC, com o Python dele, as
// extensões, os ajustes e parte do Histórico; só os modelos e o cache do uv entram por atalho. O motor de verdade nunca é mexido.
//   1. o app cai no meio da atualização: o motor anterior continua inteiro;
//   2. a abertura seguinte atualiza, com o Histórico, os ajustes e os nós das extensões de antes, e gera; reabrir não reinstala;
//   3. o motor novo não liga: volta sozinho ao anterior e gera, e reabrir não tenta a mesma versão de novo;
//   4. tirada a marca da falha, atualiza de novo.
// Uso: npm run verify:upgrade [-- --keep]   (--keep deixa a pasta com o motor novo, para outra prova usar por FRAMES_HOME)
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { ENGINES, enginePaths, engineVersion, framesHome } from '../src/engine/install.mjs'
import { launch, PORT, sleep } from './cdp.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const keep = process.argv.includes('--keep')
const real = framesHome()
const from = enginePaths(real, 'frames')
const home = `${real}-upgrade`
const { data, engine, marker } = enginePaths(home, 'frames')
const TAG = ENGINES.frames.tag
const logFile = path.join(data, 'logs', 'frames.log')
const failedFile = `${engine}.failed-version`
const links = [path.join(data, 'models'), path.join(home, 'cache')]

const clean = () => {
  // Os atalhos primeiro: os modelos e o cache de verdade ficam.
  for (const link of links) {
    if (!existsSync(link)) continue
    fail(lstatSync(link).isSymbolicLink(), `${link} deveria ser um atalho; a pasta à parte fica para conferir à mão.`)
    unlinkSync(link)
  }
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
}
const logText = () => (existsSync(logFile) ? readFileSync(logFile, 'utf8') : '')
const versionOf = (/** @type {string} */ dir) => engineVersion(dir, 'frames')

// O motor de antes: o instalado, ou o que a última atualização dele guardou.
const old = [from.engine, `${from.engine}.old`].find(d => versionOf(d) && versionOf(d) !== TAG && existsSync(path.join(d, '.venv')))
if (!old) throw new Error(`A prova precisa de uma versão do Frames Engine anterior à ${TAG} em ${from.engine} ou ${from.engine}.old.`)
const OLD = /** @type {string} */ (versionOf(old))
clean()
delete process.env.FRAMES_ENGINE
process.env.FRAMES_HOME = home
for (const d of ['output', 'input', 'logs']) mkdirSync(path.join(data, d), { recursive: true })
console.log(`copiando o motor ${OLD} com o Python dele`)
cpSync(old, engine, { recursive: true })
writeFileSync(marker, OLD)
symlinkSync(path.join(real, 'data', 'models'), links[0], 'junction')
mkdirSync(path.join(real, 'cache'), { recursive: true })
symlinkSync(path.join(real, 'cache'), links[1], 'junction')
for (const d of ['custom_nodes', ENGINES.frames.extensions]) if (existsSync(path.join(real, 'data', d))) cpSync(path.join(real, 'data', d), path.join(data, d), { recursive: true })
for (const f of ['frames-extensions.json', 'frames-settings.json']) if (existsSync(path.join(real, 'data', f))) copyFileSync(path.join(real, 'data', f), path.join(data, f))
const settingsFile = path.join(data, 'frames-settings.json')
const settings = JSON.parse(readFileSync(settingsFile, 'utf8'))
const seeded = JSON.parse(readFileSync(path.join(real, 'data', 'frames-history.json'), 'utf8'))
  .filter((/** @type {any} */ e) => e.kind !== 'video' && !e.tool && e.file && existsSync(path.join(real, 'data', 'output', e.file)))
  .slice(0, 5)
fail(seeded.length >= 3, 'A prova precisa de 3 imagens no Histórico deste PC.')
for (const e of seeded) copyFileSync(path.join(real, 'data', 'output', e.file), path.join(data, 'output', e.file))
writeFileSync(path.join(data, 'frames-history.json'), JSON.stringify(seeded))

const TEXTS = ['pt-BR', 'es', 'fr', 'de', 'ru', 'zh-CN', 'ja'].map(l => JSON.parse(readFileSync(`src/locales/${l}.json`, 'utf8'))).map(t => [t['Updating the engine'], t['Your images, settings and models stay as they are. It can be a download of a few GB.']])

/** @type {any} */
let app
/** Abre o app, espera o motor e devolve o que o log ganhou. @param {string} what */
const open = async what => {
  const mark = logText().length
  const t = Date.now()
  app = await launch()
  await app.waitFor(`motor ligado (${what})`, '!!document.querySelector(".foot .ready")', 1800)
  console.log(`  aberto em ${Math.round((Date.now() - t) / 1000)} s (${what})`)
  return logText().slice(mark)
}
/**
 * Derruba o app e o que ele abriu. O taskkill dá erro quando um filho (o uv dura um instante) já saiu sozinho: o que vale é não sobrar nada.
 * @param {number} pid
 */
const killTree = pid => {
  let said = ''
  try {
    execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'pipe' })
  } catch (err) {
    said = String(/** @type {any} */ (err).stderr).trim()
    console.log(`  taskkill: ${said}`)
  }
  const left = execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and ($_.ProcessId -eq ${pid} -or $_.CommandLine -like '*${path.basename(home)}*engine-frames*') } | ForEach-Object { "$($_.ProcessId) $($_.Name)" }`], { encoding: 'utf8' }).trim()
  fail(!left, `Sobrou processo do app derrubado: ${left}. ${said}`)
}
const portOpen = () => fetch(`http://127.0.0.1:${PORT}/json`).then(() => true, () => false)
const close = async () => {
  await app.js('window.close()').catch(() => {})
  for (let i = 0; i < 60 && (await portOpen()); i++) await sleep(500)
  app.close()
  fail(!(await portOpen()), 'O app não fechou pela janela.')
  app = undefined
  await sleep(2500)
}
/** Gera uma imagem pela tela e confere o motor gravado nela. @param {string} prompt @param {string} version */
const generate = async (prompt, version) => {
  const before = await app.js('document.querySelector(".result img")?.src ?? ""')
  await app.js(`(() => { const t = document.querySelector('.composer textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(prompt)}); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await sleep(300)
  await app.js('document.querySelector(".btn.primary").click()')
  await app.waitFor(`imagem: ${prompt}`, `!!document.querySelector(".stage .error") || !!document.querySelector(".result img")?.complete && document.querySelector(".result img").src !== ${JSON.stringify(before)}`, 600)
  fail(!(await app.js('!!document.querySelector(".stage .error")')), `Gerar falhou: ${await app.js('document.querySelector(".stage .error")?.innerText')}`)
  const [e] = await app.js('window.api.history()')
  fail(e?.prompt === prompt && e.engine === `frames-${version}`, `A imagem deveria guardar frames-${version}: ${JSON.stringify({ prompt: e?.prompt, engine: e?.engine })}`)
}
/** O que era da pessoa continua. @param {string} when */
const kept = async when => {
  const have = new Set((await app.js('window.api.history()')).map((/** @type {any} */ e) => e.file))
  for (const e of seeded) fail(have.has(e.file), `${when}: o Histórico perdeu ${e.file}.`)
  const now = JSON.parse(readFileSync(settingsFile, 'utf8'))
  for (const [k, v] of Object.entries(settings)) fail(JSON.stringify(now[k]) === JSON.stringify(v), `${when}: o ajuste ${k} mudou de ${JSON.stringify(v)} para ${JSON.stringify(now[k])}.`)
}
const EXTRA = /** @type {Record<string, string>} */ ({ 'ComfyUI-KJNodes': 'ColorMatch', 'ComfyUI-GGUF': 'UnetLoaderGGUF' })
const extFile = path.join(data, 'frames-extensions.json')
const on = existsSync(extFile) ? Object.entries(JSON.parse(readFileSync(extFile, 'utf8')).installed).filter(([, x]) => /** @type {any} */ (x).enabled).map(([id]) => id) : []
/** Os nós que o motor ligado oferece: os da montagem só no novo, os das extensões sempre. @param {string} when @param {boolean} montage */
const nodes = async (when, montage) => {
  const have = new Set(await app.js('window.api.catalog().then(c => Object.keys(c))'))
  for (const n of ['FramesMeasureShots', 'FramesEditFilm']) fail(have.has(n) === montage, `${when}: o nó ${n} ${montage ? 'não apareceu' : 'não deveria existir'}.`)
  fail(have.has('FramesSaveGIF'), `${when}: sumiu o nó do GIF.`)
  for (const id of on) if (EXTRA[id]) fail(have.has(EXTRA[id]), `${when}: a extensão ${id} perdeu os nós.`)
}

try {
  // 1. O app cai no meio: a versão nova fica pela metade ao lado, e a de antes inteira.
  const mark = logText().length
  app = await launch()
  for (let i = 0; !existsSync(path.join(`${engine}.next`, '.venv')); i++) {
    fail(i < 600, `A atualização não começou. Log: ${logText().slice(mark).slice(-600)}`)
    await sleep(200)
  }
  const screen = await app.js('document.body.innerText')
  fail(/Atualizando o motor/.test(screen) && /continuam como estão/.test(screen) && !/Instalando o motor|primeira vez/.test(screen), `A tela deveria dizer que atualiza o motor: ${screen.slice(-400)}`)
  fail(/Passo \d de 4/.test(screen), 'A tela da atualização não mostra o passo.')
  await app.shot('195-atualizando-motor')
  // O texto nos 7 idiomas traduzidos, na janela mínima: nada cortado nem para fora.
  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
  const wide = await app.js(`(() => { const h = [...document.querySelectorAll('h1')].find(e => /Atualizando/.test(e.innerText)); const p = h.nextElementSibling; const bad = []; for (const [t, s] of ${JSON.stringify(TEXTS)}) { h.textContent = t; p.textContent = s; for (const e of [h, p]) { const r = e.getBoundingClientRect(); if (e.scrollWidth > e.clientWidth + 1 || r.left < 0 || r.right > innerWidth) bad.push(e.innerText) } } h.textContent = ${JSON.stringify(TEXTS[0][0])}; return bad })()`)
  fail(!wide.length, `Texto cortado: ${wide.join(' | ')}`)
  await app.cdp('Emulation.clearDeviceMetricsOverride')
  killTree(app.pid)
  app.close()
  app = undefined
  await sleep(3000)
  fail(versionOf(engine) === OLD && readFileSync(marker, 'utf8') === OLD, 'A queda no meio estragou o motor de antes.')
  fail(!existsSync(path.join(`${engine}.next`, '.frames-installed')), 'A prova derrubou o app tarde demais: a versão nova já estava pronta.')
  console.log(`1. app derrubado no meio da atualização: o motor ${OLD} continua inteiro`)

  // 2. Atualiza.
  let log = await open('atualizando')
  fail(log.includes(`Updating Frames Engine from ${OLD} to ${TAG}`), 'O log não diz que atualizou.')
  fail(versionOf(engine) === TAG && readFileSync(marker, 'utf8') === TAG && versionOf(`${engine}.old`) === OLD, 'A versão nova não ficou no lugar, com a anterior guardada.')
  fail(!/did not start|were not reinstalled/.test(log), `A atualização teve falha: ${/.*(?:did not start|were not reinstalled).*/.exec(log)?.[0]}`)
  await kept('Depois de atualizar')
  await nodes('Depois de atualizar', true)
  await generate('a red kite over green hills, on the new engine', TAG)
  await close()
  console.log(`2. atualizou para ${TAG}: ${seeded.length} imagens e ${Object.keys(settings).length} ajustes de antes, os nós da montagem e os de ${on.length} extensões, e gerou`)
  log = await open('já atualizado')
  fail(!/Updating Frames Engine|Installing PyTorch|reinstalling the libraries/.test(log), 'Reabrir instalou tudo de novo.')
  await close()

  // 3. O motor novo não liga: volta ao de antes, uma vez só.
  const main = path.join(engine, 'main.py')
  renameSync(main, `${main}.off`)
  writeFileSync(main, 'raise SystemExit("quebrado pela prova")\n')
  log = await open('motor novo quebrado')
  fail(/going back to the previous one/.test(log), 'O log não diz que voltou ao motor de antes.')
  fail(versionOf(engine) === OLD && existsSync(failedFile) && readFileSync(failedFile, 'utf8') === TAG, 'A volta não deixou o motor de antes no lugar com a falha marcada.')
  await kept('Depois da volta')
  await nodes('Depois da volta', false)
  await generate('a blue kite over green hills, back on the previous engine', OLD)
  await close()
  log = await open('de novo no motor de antes')
  fail(!/Updating Frames Engine/.test(log) && versionOf(engine) === OLD, 'Com a falha marcada, o app tentou a mesma versão de novo.')
  await nodes('Reaberto depois da volta', false)
  await close()
  console.log(`3. motor novo sem ligar: voltou sozinho ao ${OLD}, gerou, e reabrir não tenta de novo`)

  // 4. Sem a marca, atualiza de novo.
  rmSync(failedFile)
  await open('atualizando de novo')
  fail(versionOf(engine) === TAG, 'Sem a marca da falha o app deveria atualizar.')
  await kept('Depois da segunda atualização')
  await nodes('Depois da segunda atualização', true)
  await close()
  console.log('4. sem a marca da falha: atualizou de novo')
  console.log('verify:upgrade: APROVADO')
} catch (err) {
  console.error('verify:upgrade: FALHOU -', /** @type {Error} */ (err).message)
  console.error(logText().slice(-1500))
  if (app) await Promise.race([app.shot('falha-upgrade').catch(() => {}), sleep(15_000)])
  process.exitCode = 1
} finally {
  app?.close()
  await sleep(3000)
  if (keep && !process.exitCode) console.log(`pasta guardada: ${home}`)
  else clean()
  process.exit()
}

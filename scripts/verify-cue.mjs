// Prova do Cue e do carregamento em que ele vira a barra, no app real, numa pasta de dados à parte e sem modelos (a do usuário não é
// tocada). Os avisos de download e de instalação chegam pelo canal de verdade, mandados daqui: assim a internet cai, volta e o download
// acaba na hora certa, sem baixar nada.
// 1. abrindo pela primeira vez: ele é a barra da instalação, no passo certo, e pousa quando o motor liga;
// 2. Agente: aparece, olha o mouse, pula no clique, come a foto solta na conversa (que entra uma vez só) e volta ao normal;
// 3. download num painel e no palco: a medida é a do aviso, ele só anda para a frente, fica triste sem internet, e no fim a barra se recolhe;
// 4. cancelar e recomeçar, movimento reduzido, os 8 idiomas na janela mínima, e nenhum erro no console.
// Uso: npm run verify:cue
import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { connect, launch, sleep } from './cdp.mjs'

const real = framesHome()
const home = `${real}-cue`
const kind = engineKind(process.env, real)
const { data, engine: engineLink } = enginePaths(home, kind)
const historyFile = path.join(data, 'frames-history.json')
const clean = () => {
  for (const link of [engineLink, `${engineLink}.old`]) if (lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(link)
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
/** @param {unknown} ok @param {string} text @param {string} [more] */
const check = (ok, text, more = '') => {
  if (!ok) throw new Error(`${text} ${more}`)
  console.log(`ok: ${text} ${more}`)
}
const LANGS = ['en', 'pt-BR', 'es', 'fr', 'de', 'ru', 'zh-CN', 'ja']
const VIDEO = 'video_wan2_2_5B_ti2v'
const INSPECT = 9334

mkdirSync('.verify', { recursive: true })
clean()
for (const d of ['output', 'input', 'models']) mkdirSync(path.join(data, d), { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
writeFileSync(historyFile, '[]')
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind, FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })

/** @type {any} */
let app
/** @type {any} */
let host
const js = (/** @type {string} */ code) => app.js(code)
const waitFor = (/** @type {string} */ what, /** @type {string} */ code, /** @type {number} */ s) => app.waitFor(what, code, s)
/** Um aviso do processo principal para a janela, pelo canal de verdade. */
const send = (/** @type {string} */ channel, /** @type {unknown} */ value) =>
  host.js(`(() => { const { BrowserWindow } = process.getBuiltinModule('module').createRequire(process.cwd() + '/x.js')('electron'); for (const w of BrowserWindow.getAllWindows()) w.webContents.send(${JSON.stringify(channel)}, ${JSON.stringify(value)}) })()`)
const pace = (/** @type {string} */ template, /** @type {number} */ share, speed = 48e6) => send('frames:download', { template, file: 'modelo.safetensors', index: 1, count: 2, received: Math.round(share * 8e9), total: 8e9, speed })
const nav = (/** @type {string} */ icon) => js(`(() => { const b = document.querySelector('.nav-item:has([data-icon=${icon}])'); if (!b) throw new Error('Lateral sem ${icon}'); b.click() })()`)
const mouse = (/** @type {number} */ x, /** @type {number} */ y) => app.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
/** Imagem, Vídeo, Fluxo, Studio. */
const tab = (/** @type {number} */ n) => js(`(() => { const b = document.querySelectorAll('.top [role=tablist] [role=tab]')[${n}]; if (!b) throw new Error('Sem a pílula do topo'); b.click() })()`)
/** O lugar dele: o meio da tela dele, em px da janela. */
const cueBox = (/** @type {string} */ sel) => js(`(() => { const b = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null })()`)
/** Os pontos de um pedaço da janela, lidos do print (o canvas dele não deixa ler de volta). */
async function pixels(/** @type {{ x: number, y: number, w: number, h: number }} */ b) {
  const { data: png } = await app.cdp('Page.captureScreenshot', { format: 'png', clip: { x: b.x, y: b.y, width: b.w, height: b.h, scale: 1 } })
  return js(`(async () => {
    const i = new Image(); i.src = 'data:image/png;base64,${png}'; await i.decode()
    const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0)
    const d = g.getImageData(0, 0, c.width, c.height).data; let orange = 0, cream = 0, dark = 0, darkX = 0
    for (let k = 0; k < d.length; k += 4) { const [r, v, a] = [d[k], d[k + 1], d[k + 2]]; if (r > 190 && v > 40 && v < 140 && a < 70) orange++; if (r > 215 && v > 200 && a > 170) cream++; if (r < 60 && v < 40 && a < 36 && r > a) { dark++; darkX += (k / 4) % c.width } }
    const n = d.length / 4; return { orange: orange / n, cream: cream / n, dark: dark / n, darkX: darkX / Math.max(1, dark) / c.width }
  })()`)
}
async function open() {
  app = await launch([`--inspect=${INSPECT}`])
  await app.js(LISTEN)
  const target = (await (await fetch(`http://127.0.0.1:${INSPECT}/json`)).json())[0]
  host = await connect(target)
}
const LISTEN = `window.falhas = []; addEventListener('error', e => falhas.push(e.message)); addEventListener('unhandledrejection', e => falhas.push(String(e.reason))); (e => (console.error = (...a) => { falhas.push(a.map(String).join(' ')); e(...a) }))(console.error)`
/** Troca o idioma como Ajustes troca: guarda e recarrega a janela. */
async function language(/** @type {string} */ lang) {
  await js(`window.api.setLang(${JSON.stringify(lang)}).then(() => setTimeout(() => location.reload(), 50))`)
  await sleep(2500)
  await waitFor(`idioma ${lang}`, `document.documentElement.lang.startsWith(${JSON.stringify(lang.slice(0, 2))}) || !!document.querySelector('.nav-item')`, 40)
  await js(LISTEN)
}
const boxed = `(() => { const t = document.documentElement; return t.scrollWidth <= t.clientWidth + 1 })()`
/** Texto cortado ou botão quebrado em duas linhas, no que está à vista. */
const cut = (/** @type {string} */ sel) =>
  js(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => e.offsetParent && (e.scrollWidth > e.clientWidth + 1 || (e.tagName === 'BUTTON' && e.getClientRects().length > 1))).map(e => e.textContent.trim().slice(0, 60))`)

try {
  // ---- 1. a instalação
  await open()
  await waitFor('tela de espera', `!!document.querySelector('.notice') || !!document.querySelector('.nav-item')`, 30)
  if (await js(`!!document.querySelector('.notice')`)) {
    check(await js(`!!document.querySelector('.notice .cue canvas')`), 'ligando o motor: ele pensa')
    await send('frames:phase', 'installing')
    await send('frames:install-step', { n: 2, total: 4, label: 'PyTorch' })
    await waitFor('barra da instalação', `document.querySelector('.notice .cue-run')?.dataset.phase === 'run'`, 8)
    check((await js(`document.querySelector('.install-step')?.getAttribute('aria-valuenow')`)) === '1', 'instalando: ele é a barra, no passo de verdade')
    await sleep(700)
    await app.shot('cue-instalando')
    if (await js(`!!document.querySelector('.notice .cue-run')`)) {
      await send('frames:phase', 'starting')
      const ended = await js(`new Promise(ok => { const seen = new Set(), t = setInterval(() => { const p = document.querySelector('.notice .cue-run')?.dataset.phase; p && seen.add(p); if (!p || p === 'stand') { clearInterval(t); ok([...seen]) } }, 15); setTimeout(() => { clearInterval(t); ok([...seen]) }, 6000) })`)
      console.log(`fases do fim da instalação: ${ended.join(', ')}`)
    }
  } else console.log('aviso: o motor ligou antes da tela de espera; a instalação não foi provada')
  await waitFor('app aberto', `!!document.querySelector('.nav-item:has([data-icon=agent])')`, 180)

  // ---- 2. o Agente
  await language('pt-BR')
  await waitFor('app aberto', `!!document.querySelector('.nav-item:has([data-icon=agent])')`, 60)
  await nav('agent')
  await waitFor('Cue na tela', `document.querySelector('.agent-empty .cue canvas')?.dataset.ready !== undefined`, 15)
  await waitFor('ele acena e descansa', `document.querySelector('.agent-empty .cue canvas').dataset.act === 'parado'`, 12)
  const at = await cueBox('.agent-empty .cue')
  const face = { x: at.x + at.w * 0.3, y: at.y + at.h * 0.08, w: at.w * 0.4, h: at.h * 0.6 }
  const looks = []
  for (const x of [20, 1400]) {
    await mouse(x, at.y + at.h * 0.4)
    await sleep(900)
    looks.push(await pixels(face))
  }
  await app.shot('cue-agente')
  check(looks[0].orange > 0.05 && looks[0].cream > 0.12, 'ele está desenhado, com a tela clara', JSON.stringify(looks[0]))
  check(looks[1].darkX - looks[0].darkX > 0.03, 'os olhos vão atrás do mouse', `${looks[0].darkX.toFixed(3)} para ${looks[1].darkX.toFixed(3)}`)
  await js(`document.querySelector('.agent-empty .cue').click()`)
  await waitFor('clique: ele pula', `document.querySelector('.agent-empty .cue canvas').dataset.act === 'feliz'`, 3)
  await waitFor('e volta', `document.querySelector('.agent-empty .cue canvas').dataset.act === 'parado'`, 8)
  const photo = readFileSync('src/renderer/assets/styles/casa.jpg').toString('base64')
  await js(`(() => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob('${photo}'), c => c.charCodeAt(0))], 'casa.jpg', { type: 'image/jpeg' })); window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true })) })()`)
  await waitFor('foto na conversa: ele a pega', `!!document.querySelector('.cue-bite')`, 6)
  await sleep(950)
  await app.shot('cue-come')
  await waitFor('comeu', `!document.querySelector('.cue-bite')`, 6)
  await waitFor('foto no Histórico', `true`, 1)
  await sleep(3000)
  check(JSON.parse(readFileSync(historyFile, 'utf8')).length === 1, 'a foto entrou uma vez só')
  check((await js(`document.querySelector('.agent-empty .cue canvas')?.dataset.act`)) === 'parado' && !(await js(`document.querySelector('.cue-crumb')`)), 'e não sobrou nada na tela')

  // Sair e voltar, com a mesma foto aberta: ele não come de novo.
  await nav('home')
  await sleep(500)
  await nav('agent')
  await sleep(1600)
  check(!(await js(`!!document.querySelector('.cue-bite')`)), 'voltando à conversa, ele não come a foto outra vez')

  // ---- 3. os downloads
  await nav('home')
  await waitFor('cartão da primeira imagem', `!!document.querySelector('.starter')`, 20)
  const names = (await js(`window.api.imageModels()`)).map((/** @type {any} */ m) => m.name)
  for (const n of names) await pace(n, 0.02)
  await waitFor('linha de download', `document.querySelector('.starter .dl .cue-run')?.dataset.phase === 'run'`, 8)
  await js(`window.trilha = []; (function f() { const c = document.querySelector('.starter .dl .cue-run-cue'); if (c) trilha.push(new DOMMatrix(getComputedStyle(c).transform).e); requestAnimationFrame(f) })()`)
  for (const s of [0.1, 0.35, 0.6]) {
    for (const n of names) await pace(n, s)
    await sleep(700)
  }
  const line = await js(`(() => { const d = document.querySelector('.starter .dl'); return { now: d.getAttribute('aria-valuenow'), text: d.textContent } })()`)
  check(line.now === '60' && line.text.includes('60%') && line.text.includes('48'), 'a medida e a velocidade são as do aviso', line.text)
  await app.shot('cue-linha')
  for (const n of names) await pace(n, 0.6, 0)
  await waitFor('internet parada', `document.querySelector('.starter .dl .cue-run').hasAttribute('data-waiting')`, 3)
  await sleep(1200)
  await app.shot('cue-sem-internet')
  for (const n of names) await pace(n, 0.85)
  await sleep(900)
  const trail = await js('trilha')
  const back = trail.reduce((/** @type {number} */ m, /** @type {number} */ x, /** @type {number} */ i) => (i ? Math.max(m, trail[i - 1] - x) : m), 0)
  check(!(await js(`document.querySelector('.starter .dl .cue-run').hasAttribute('data-waiting')`)) && back < 0.6 && trail.at(-1) > trail[0] + 40, 'a internet volta, e ele só anda para a frente', `${(trail.at(-1) - trail[0]).toFixed(0)} px, recuo ${back.toFixed(2)}`)
  for (const n of names) await send('frames:download', { template: n, error: 'cancelado' })
  await waitFor('cancelado: a linha sai', `!document.querySelector('.starter .dl')`, 5)

  // ---- o palco
  await tab(1)
  await waitFor('tela do modelo de vídeo', `!!document.querySelector('.notice .btn.primary')`, 20)
  for (const s of [0, 0.2, 0.55]) {
    await pace(VIDEO, s)
    await sleep(900)
  }
  check((await js(`document.querySelector('.notice .cue-run')?.dataset.phase`)) === 'run', 'no palco, ele é a barra')
  await app.shot('cue-video')
  // O trecho que repete não acumula trabalho: a janela recebe um aviso por quadro do vídeo (30 por segundo), não importa quantas voltas.
  await sleep(11_000)
  await js(`window.avisos = 0; (f => (HTMLVideoElement.prototype.requestVideoFrameCallback = function (...a) { avisos++; return f.apply(this, a) }))(HTMLVideoElement.prototype.requestVideoFrameCallback)`)
  await sleep(3000)
  const rate = (await js('avisos')) / 3
  check(rate > 20 && rate < 36, 'depois de várias voltas, um aviso por quadro', `${rate.toFixed(0)} por segundo`)
  await pace(VIDEO, 0.97)
  await sleep(700)
  await js(`window.fases = []; window.vigia = setInterval(() => { const p = document.querySelector('.notice .cue-run')?.dataset.phase ?? 'saiu'; if (fases.at(-1) !== p) fases.push(p) }, 8)`)
  await send('frames:download', { template: VIDEO, done: true })
  await waitFor('pronto', `!!document.querySelector('.notice h1[role=status]')`, 4)
  await waitFor('o brilho', `fases.includes('shine')`, 6)
  await waitFor('ele pousa', `fases.includes('land')`, 6)
  await sleep(350)
  await app.shot('cue-pousa')
  await waitFor('o visto e a tela seguinte', `fases.at(-1) === 'saiu'`, 12)
  check((await js('fases.join()')) === 'run,shine,gather,land,stand,saiu', 'o fim inteiro, na ordem', await js('fases.join()'))
  await js('clearInterval(vigia)')
  // Cancelar no meio da transformação e recomeçar: nada fica para trás.
  await pace(VIDEO, 0.3)
  await sleep(250)
  await send('frames:download', { template: VIDEO, error: 'parado' })
  await waitFor('volta à tela de baixar', `!document.querySelector('.notice .cue-run') && !!document.querySelector('.notice .btn.primary')`, 5)
  await pace(VIDEO, 0.3)
  await waitFor('recomeça', `document.querySelector('.notice .cue-run')?.dataset.phase === 'run'`, 6)
  check((await js(`document.querySelectorAll('.notice .cue-run canvas').length`)) === 2, 'recomeça com um Cue só')

  // ---- 4. os 8 idiomas na janela mínima
  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 1120, height: 700, deviceScaleFactor: 1, mobile: false })
  for (const lang of LANGS) {
    await language(lang)
    await waitFor('app aberto', `!!document.querySelector('.nav-item:has([data-icon=agent])')`, 40)
    await tab(1)
    await waitFor('palco', `!!document.querySelector('.notice')`, 20)
    await pace(VIDEO, 0.42)
    await sleep(1300)
    const bad = await cut('.notice h1, .notice p:not(.log), .notice span, .notice button')
    check((await js(boxed)) && !bad.length && (await js(`document.querySelector('.notice .cue-run')?.dataset.phase`)) === 'run', `${lang}: nada cortado no palco`, bad.join(' | '))
    if (lang === 'de' || lang === 'ja') await app.shot(`cue-video-${lang}`)
    await nav('agent')
    await waitFor('Cue', `document.querySelector('.agent-empty .cue canvas')?.dataset.ready !== undefined`, 15)
    const worse = await cut('.agent-empty h2, .agent-empty > p, .agent-empty button')
    await sleep(700)
    const whole = await js(`(() => { const c = document.querySelector('.agent-empty .cue').getBoundingClientRect(), l = document.querySelector('.agent-log').getBoundingClientRect(); return { above: Math.round(c.top - l.top), rolled: document.querySelector('.agent-log').scrollTop } })()`)
    check((await js(boxed)) && !worse.length && whole.above >= 0 && !whole.rolled, `${lang}: nada cortado no Agente, e o Cue inteiro`, worse.join(' | ') + JSON.stringify(whole))
  }
  await language('pt-BR')

  // ---- movimento reduzido
  await app.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await nav('agent')
  await sleep(1200)
  const calm = await cueBox('.agent-empty .cue')
  const part = { x: calm.x + calm.w * 0.3, y: calm.y + calm.h * 0.08, w: calm.w * 0.4, h: calm.h * 0.6 }
  await mouse(20, 300)
  await sleep(500)
  await app.shot('cue-calmo')
  const [one, two] = [await pixels(part), (await mouse(1100, 300), await sleep(700), await pixels(part))]
  check(one.cream > 0.12 && Math.abs(one.darkX - two.darkX) < 0.004, 'movimento reduzido: ele aparece e fica quieto', JSON.stringify([one, two]))
  check((await js('falhas')).length === 0, 'nenhum erro na janela', JSON.stringify(await js('falhas')))
  console.log('verify:cue: ok')
} finally {
  app?.close()
  await sleep(2500)
  clean()
  if (existsSync(home)) console.log(`aviso: ${home} não saiu inteira`)
}

// Prova do Último quadro e do Estender no app real, numa pasta à parte (<FRAMES_HOME>-extend, apagada no fim, com os modelos por link):
// 1. O último quadro de um vídeo vira imagem do Histórico, igual ao quadro que o navegador mostra no fim, e vira o primeiro quadro na aba Vídeo.
// 2. Estender: o vídeo da vitrine (24 ou 25 quadros por segundo, outro modelo) e o próprio resultado, de novo. Confere tamanho, duração, que
//    o original não mudou, que só o vídeo junto entrou no Histórico e que a emenda não pula mais do que um movimento comum.
// 3. Movimento mais fluido: o vídeo do Histórico abre dentro do fluxo pronto. Com o modelo dele no PC, gera e confere quadros, duração e som.
//    `-- --smooth` faz só esta parte; sem o modelo, só a tela, sem usar a placa.
// As folhas com os quadros em volta de cada emenda ficam em .verify/extend-*.png: olhar. Uso: npm run verify:extend (precisa do Wan 2.2 5B)
import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { engineKind, enginePaths, engineVersion, ENGINES, framesHome } from '../src/engine/install.mjs'
import { mp4Info } from '../src/engine/mp4.mjs'
import { launch, sleep } from './cdp.mjs'
import { stripes } from './stripes.mjs'

const real = framesHome()
const home = `${real}-extend`
const kind = engineKind(process.env, real)
const { data, engine } = enginePaths(home, kind)
const models = path.join(enginePaths(real, kind).data, 'models')
const out = path.join(data, 'output')
const only = process.argv.includes('--smooth')
const FILM = path.join('frame_interpolation', 'film_net_fp16.safetensors')
const historyFile = path.join(data, 'frames-history.json')
const clean = () => {
  if (existsSync(engine)) unlinkSync(engine) // só o atalho: o motor de verdade fica
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}

mkdirSync('.verify', { recursive: true })
// Outra versão faria o app atualizar o motor de verdade por dentro do atalho.
const has = engineVersion(enginePaths(real, kind).engine, kind)
fail(has === ENGINES[kind].tag, `O motor (${ENGINES[kind].name}) deste PC é ${has}, e o app pede ${ENGINES[kind].tag}.`)
clean()
for (const d of [out, path.join(data, 'input'), ...['vae', 'text_encoders', 'diffusion_models'].map(d => path.join(data, 'models', d))]) mkdirSync(d, { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engine, 'junction')
for (const d of ['vae', 'text_encoders', 'diffusion_models'])
  for (const f of readdirSync(path.join(models, d))) if (/^(wan2\.2_ti2v_5B|wan2\.2_vae|umt5_xxl).*\.safetensors$/i.test(f)) linkSync(path.join(models, d, f), path.join(data, 'models', d, f))
if (existsSync(path.join(models, FILM))) {
  mkdirSync(path.join(data, 'models', 'frame_interpolation'), { recursive: true })
  linkSync(path.join(models, FILM), path.join(data, 'models', FILM))
}
const FIRST = 'Frames_prova_1.mp4'
copyFileSync('src/renderer/assets/vitrine/chuva.mp4', path.join(out, FIRST))
const original = readFileSync(path.join(out, FIRST))
const MOVIE = 'Frames_prova_filme.mp4'
copyFileSync(path.join(out, FIRST), path.join(out, MOVIE))
const head = /** @type {NonNullable<ReturnType<typeof mp4Info>>} */ (mp4Info(original))
const entry = { kind: 'video', prompt: 'mulher na chuva', seed: 1, steps: 0, cfg: 0, width: head.width, height: head.height, duration: head.seconds, model: 'LTX-2.3', seconds: 5, at: Date.now() }
writeFileSync(historyFile, JSON.stringify([{ ...entry, file: FIRST }, { ...entry, file: MOVIE, director: 'prova' }]))
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind })
const history = () => JSON.parse(readFileSync(historyFile, 'utf8'))

/** @type {any} */
let app
try {
  app = await launch()
  const { js, waitFor, shot } = app
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 300)
  const open = async (/** @type {string} */ file) => {
    await js(`document.querySelector('.nav-item:has([data-icon=history])').click()`)
    await waitFor('Histórico', `[...document.querySelectorAll('.tiles li')].some(l => l.innerHTML.includes('${file}'))`, 10)
    await js(`[...document.querySelectorAll('.tiles li')].find(l => l.innerHTML.includes('${file}')).querySelector('button').click()`)
    await waitFor('resultado aberto', `document.querySelector('.result')?.innerHTML.includes('${file}')`, 10)
  }
  const more = (/** @type {string} */ label) =>
    js(`(() => { document.querySelector('[popovertarget="result-more"]').click(); const b = [...document.querySelectorAll('#result-more button')].find(b => b.innerText.trim() === '${label}'); if (!b) throw new Error('Ação sumiu: ${label}'); b.click() })()`)
  // Lê quadros de um vídeo no navegador: a diferença média entre vizinhos em volta de um instante, e uma folha para olhar.
  await js(`window.__frames = async (file, times) => {
    const v = document.createElement('video'); v.muted = true
    v.src = URL.createObjectURL(await (await fetch('frames://output/' + file)).blob())
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('vídeo não abre: ' + file)) })
    const w = 320, h = Math.round(320 * v.videoHeight / v.videoWidth), sheet = new OffscreenCanvas(w * times.length, h).getContext('2d'), px = []
    for (const [i, t] of times.entries()) {
      v.currentTime = t; await new Promise(r => (v.onseeked = r))
      sheet.drawImage(v, i * w, 0, w, h); px.push(sheet.getImageData(i * w, 0, w, h).data)
    }
    const diff = px.slice(1).map((a, i) => { let s = 0; for (let k = 0; k < a.length; k++) if (k % 4 < 3) s += Math.abs(a[k] - px[i][k]); return +(s / (a.length * 0.75)).toFixed(2) })
    const url = await new Promise(async r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(await sheet.canvas.convertToBlob()) })
    return { diff, url }
  }`)

  // Listras finas (stripes.mjs), no tamanho inteiro do vídeo: o maior valor entre os instantes.
  await js(`window.__stripes = async (file, times) => {
    const stripes = ${stripes}
    const v = document.createElement('video'); v.muted = true
    v.src = URL.createObjectURL(await (await fetch('frames://output/' + file)).blob())
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('vídeo não abre: ' + file)) })
    const w = v.videoWidth, h = v.videoHeight, c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }), all = []
    for (const t of times) { v.currentTime = t; await new Promise(r => (v.onseeked = r)); c.drawImage(v, 0, 0); all.push(stripes(c.getImageData(0, 0, w, h).data, w, h)) }
    return Math.max(...all)
  }`)

  // ---- 1. Estender, duas vezes, num vídeo que o motor ainda não abriu: a prévia dele vem antes do quadro
  let from = { file: FIRST, seconds: head.seconds }
  if (!only) {
  for (const [n, text] of ['ela abre os olhos e olha para a câmera', 'ela sorri devagar'].entries()) {
    const total = history().length
    await open(from.file)
    await more('Estender')
    await waitFor('menu do Estender', `document.getElementById('extend')?.matches(':popover-open')`, 5)
    await js(`(() => { const t = document.querySelector('#extend input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(t, ${JSON.stringify(text)}); t.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#extend [role=group] button').click() })()`)
    await sleep(300)
    if (!n) await shot('extend-menu')
    const t0 = Date.now()
    await js(`document.querySelector('#extend form').requestSubmit()`)
    for (let i = 0; i < 1200 && history().length === total; i++) {
      await sleep(500)
      const error = await js(`document.querySelector('.stage .error')?.innerText`)
      if (error) throw new Error(`Estender falhou: ${error}`)
    }
    const made = history()[0]
    fail(history().length === total + 1 && made.tool === 'extend' && made.parent === from.file, 'Só o vídeo junto deveria entrar no Histórico.')
    const info = /** @type {NonNullable<ReturnType<typeof mp4Info>>} */ (mp4Info(readFileSync(path.join(out, made.file))))
    fail(info.width === head.width && info.height === head.height, `Tamanho do original: ${info.width}x${info.height}`)
    fail(Math.abs(info.seconds - from.seconds - 2) < 0.2, `Deveria ter 2 s a mais: ${from.seconds} e ${info.seconds}`)
    fail(!readdirSync(out).some(f => /^Frames_video/.test(f)), 'A parte nova solta deveria sair da pasta.')
    // Quadros em volta da emenda: ela não pode pular muito mais que o maior movimento comum em volta.
    const step = 0.08
    const { diff, url } = await js(`__frames('${made.file}', ${JSON.stringify([-4, -3, -2, -1, 0, 1, 2, 3, 4].map(k => +(from.seconds + (k + 0.5) * step).toFixed(3)))})`)
    writeFileSync(`.verify/extend-${n + 1}.png`, Buffer.from(url.split(',')[1], 'base64'))
    copyFileSync(path.join(out, made.file), `.verify/extend-${n + 1}.mp4`)
    // A pasta da prova some no fim: a seed e o pedido ficam, para repetir um resultado ruim.
    writeFileSync(`.verify/extend-${n + 1}.json`, JSON.stringify({ seed: made.seed, graph: made.graph }, null, 1))
    console.log(`estendido ${n + 1}: ${info.width}x${info.height}, ${from.seconds.toFixed(2)} -> ${info.seconds.toFixed(2)} s, em ${Math.round((Date.now() - t0) / 1000)} s | mudança entre quadros ${diff.join(' ')} (a emenda é a 4ª) | seed ${made.seed}`)
    const around = Math.max(...diff.filter((/** @type {number} */ _, /** @type {number} */ i) => i !== 3 && i !== 4))
    fail(Math.max(diff[3], diff[4]) < Math.max(around * 2.5, 8), 'A emenda pula: olhar .verify/extend-*.png')
    // O modelo às vezes enche o fundo de linhas finas logo depois da emenda, e a emenda em si não pula.
    const lines = await js(`Promise.all([__stripes('${FIRST}', [0.5, 2, 3.5, 5]), __stripes('${made.file}', ${JSON.stringify([0.2, 0.5, 0.8, 1.1, 1.4, 1.8].map(t => +(from.seconds + t).toFixed(2)))})])`)
    console.log(`listras: ${lines.map((/** @type {number} */ x) => `${Math.round(x * 100)}%`).join(' no original, ')} no trecho novo`)
    fail(lines[1] < lines[0] + 0.25, `O trecho novo tem listras: olhar .verify/extend-${n + 1}.mp4 (seed ${made.seed})`)
    from = { file: made.file, seconds: info.seconds }
  }
  fail(readFileSync(path.join(out, FIRST)).equals(original), 'O original mudou.')
  await waitFor('estendido no palco', `/estendido/.test(document.querySelector('.caption-meta')?.innerText ?? '')`, 10)
  await shot('extend-pronto')

  // ---- 2. Último quadro
  await open(FIRST)
  await more('Salvar último quadro')
  await waitFor('último quadro no palco', `/Frames_frame/.test(document.querySelector('.result > img')?.src ?? '')`, 60)
  const still = history()[0]
  fail(still.tool === 'frame' && still.width === head.width && still.height === head.height, `Último quadro no tamanho do vídeo: ${JSON.stringify(still)}`)
  await sleep(500)
  await more('Usar como primeiro quadro')
  await waitFor('primeiro quadro nos ajustes', `document.querySelector('.start-img img')?.naturalWidth === ${head.width}`, 10)

  }

  // ---- 3. Movimento mais fluido
  await open(FIRST)
  await more('Movimento mais fluido')
  await waitFor('vídeo dentro do fluxo pronto', `document.querySelector('.start-img video')?.videoWidth === ${head.width}`, 20)
  await sleep(500)
  await shot('smooth-aberto')
  const film = existsSync(path.join(data, 'models', FILM))
  const missing = await js(`!!document.querySelector('.app-missing')`)
  fail(missing === !film, 'O aviso de baixar deveria aparecer só sem o modelo.')
  if (film) {
    const total = history().length
    await js(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.innerText.trim() === 'Gerar vídeo' && b.offsetParent); if (!b || b.disabled) throw new Error('sem o botão Gerar vídeo'); b.click() })()`)
    for (let i = 0; i < 600 && history().length === total; i++) {
      await sleep(500)
      const error = await js(`document.querySelector('.stage .error')?.innerText`)
      if (error) throw new Error(`Movimento mais fluido falhou: ${error}`)
    }
    const made = history()[0]
    const info = /** @type {NonNullable<ReturnType<typeof mp4Info>>} */ (mp4Info(readFileSync(path.join(out, made.file))))
    fail(history().length === total + 1 && info.width === head.width && info.height === head.height, 'O vídeo fluido deveria ser um item novo, no tamanho do original.')
    fail(info.frames === head.frames * 2 - 1, `Um quadro novo entre cada dois: ${head.frames} e ${info.frames}`)
    fail(Math.abs(info.picture - head.picture) < 0.1 && !!info.audio === !!head.audio, `A duração ou o som mudou: ${head.picture} e ${info.picture}`)
    copyFileSync(path.join(out, made.file), '.verify/smooth.mp4')
    await sleep(500)
    await shot('smooth-pronto')
    console.log(`fluido: ${head.frames} -> ${info.frames} quadros, ${info.picture.toFixed(2)} s`)
  }
  fail(readFileSync(path.join(out, FIRST)).equals(original), 'O original mudou.')

  // O filme montado do Studio tem cortes: sem o atalho, e o menu continua com o resto.
  await open(MOVIE)
  const items = await js(`[...document.querySelectorAll('#result-more button')].map(b => b.textContent.trim())`)
  fail(items.includes('Salvar último quadro') && !items.includes('Movimento mais fluido'), `O filme montado não deveria ter o atalho: ${items}`)

  console.log(`APROVADO: ${only ? '' : 'último quadro, Estender e '}Movimento mais fluido${film ? '' : ' (só a tela: sem o modelo, nada foi gerado)'}.${only ? '' : ' Olhar as folhas .verify/extend-1.png e extend-2.png.'}`)
} finally {
  app?.close()
  await sleep(2500)
  clean()
}

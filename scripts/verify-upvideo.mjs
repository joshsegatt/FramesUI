// Prova do Ampliar vídeo no app real, numa pasta à parte (<FRAMES_HOME>-upvideo, apagada no fim, com os modelos por link): um vídeo de
// 4,5 s com som, pelo botão, com os dois modelos e no 1440p exato. Confere tamanho, quantos quadros, som, duração, que as partes sumiram, e a emenda: a
// diferença para o original não pode pular onde uma parte acaba e a outra começa. As folhas (original em cima, ampliado embaixo, em volta
// da primeira emenda) e os vídeos ficam em .verify/upvideo-*: olhar. Uso: npm run verify:upvideo [-- --ui: só o menu, sem gerar] (ffmpeg, SeedVR2 3B e Real-ESRGAN)
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { engineKind, enginePaths, engineVersion, ENGINES, framesHome } from '../src/engine/install.mjs'
import { mp4Info } from '../src/engine/mp4.mjs'
import { videoParts } from '../src/engine/upscale.mjs'
import { launch, sleep } from './cdp.mjs'

const real = framesHome()
const home = `${real}-upvideo`
const kind = engineKind(process.env, real)
const { data, engine } = enginePaths(home, kind)
const models = path.join(enginePaths(real, kind).data, 'models')
const out = path.join(data, 'output')
const historyFile = path.join(data, 'frames-history.json')
const clean = () => {
  if (existsSync(engine)) unlinkSync(engine) // só o atalho: o motor de verdade fica
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const has = engineVersion(enginePaths(real, kind).engine, kind)
fail(has === ENGINES[kind].tag, `O motor (${ENGINES[kind].name}) deste PC é ${has}, e o app pede ${ENGINES[kind].tag}.`)

mkdirSync('.verify', { recursive: true })
clean()
const dirs = ['vae', 'diffusion_models', 'upscale_models']
for (const d of [out, path.join(data, 'input'), ...dirs.map(d => path.join(data, 'models', d))]) mkdirSync(d, { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engine, 'junction')
for (const d of dirs)
  if (existsSync(path.join(models, d))) for (const f of readdirSync(path.join(models, d))) if (/^(seedvr2_|RealESRGAN_x4plus)/i.test(f)) linkSync(path.join(models, d, f), path.join(data, 'models', d, f))
const FIRST = 'Frames_prova_1.mp4'
const at = (/** @type {string} */ f) => path.join(out, f)
const ff = (/** @type {string[]} */ ...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { maxBuffer: 2 ** 29 })
ff('-i', 'src/renderer/assets/vitrine/chuva.mp4', '-f', 'lavfi', '-i', 'sine=d=6', '-map', '0:v', '-map', '1:a', '-t', '4.5', '-vf', 'scale=832:480', '-pix_fmt', 'yuv420p', at(FIRST))
const info = (/** @type {string} */ f) => /** @type {NonNullable<ReturnType<typeof mp4Info>>} */ (mp4Info(readFileSync(at(f))))
const head = info(FIRST)
/** Todo quadro em cinza, 208 de largura. @param {string} f @param {string} [first] um filtro antes, como o corte do 1440p */
const gray = (f, first = '') => {
  const raw = ff('-i', at(f), '-vf', `${first}scale=208:120:flags=area`, '-pix_fmt', 'gray', '-f', 'rawvideo', '-')
  return Array.from({ length: raw.length / (208 * 120) }, (_, i) => raw.subarray(i * 208 * 120, (i + 1) * 208 * 120))
}
writeFileSync(historyFile, JSON.stringify([{ kind: 'video', file: FIRST, prompt: 'mulher na chuva', seed: 1, steps: 0, cfg: 0, width: 832, height: 480, duration: 4.5, model: 'LTX-2.3', seconds: 5, at: Date.now() }]))
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind })
const history = () => JSON.parse(readFileSync(historyFile, 'utf8'))

/** @type {any} */
let app
try {
  app = await launch()
  const { js, waitFor, shot } = app
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 300)
  for (const [n, name] of (process.argv.includes('--ui') ? ['seedvr2'] : ['gan', 'seedvr2', '1440p']).entries()) {
    const exact = name === '1440p'
    const before = gray(FIRST, exact ? 'crop=iw:iw*9/16,' : '')
    await js(`document.querySelector('.nav-item:has([data-icon=history])').click()`)
    await waitFor('Histórico', `[...document.querySelectorAll('.tiles li')].some(l => l.innerHTML.includes('${FIRST}'))`, 10)
    await js(`[...document.querySelectorAll('.tiles li')].find(l => l.innerHTML.includes('${FIRST}')).querySelector('button').click()`)
    await waitFor('vídeo aberto', `document.querySelector('.result')?.innerHTML.includes('${FIRST}')`, 10)
    await js(`(() => { document.querySelector('[popovertarget=upscale]').click(); document.querySelectorAll('.upscale-engine button')[${name === 'seedvr2' ? 0 : 1}].click() })()`)
    await sleep(400)
    if (!n) await shot('upvideo-menu')
    fail(await js(`/2560×1440/.test(document.querySelector('#upscale').innerText)`), 'O menu não oferece o 1440p.')
    if (process.argv.includes('--ui')) break
    const t0 = Date.now()
    await js(`(() => { const b = [...document.querySelectorAll('#upscale > button')].find(b => b.innerText.includes('${exact ? '1440p' : '2x'}')); if (!b) throw new Error('Falta o modelo neste PC'); b.click() })()`)
    for (let i = 0; i < 1200 && history().length === n + 1; i++) {
      await sleep(500)
      const error = await js(`document.querySelector('.stage .error')?.innerText`)
      if (error) throw new Error(`Ampliar falhou: ${error}`)
    }
    const took = Math.round((Date.now() - t0) / 1000)
    const made = history()[0]
    fail(made.tool === 'upscale' && made.kind === 'video' && made.parent === FIRST, `Entrada do Histórico: ${JSON.stringify({ ...made, graph: 0 })}`)
    copyFileSync(at(made.file), `.verify/upvideo-${name}.mp4`)
    const now = info(made.file)
    fail(exact ? now.width === 2560 && now.height === 1440 && made.width === 2560 && made.height === 1440 : now.width === 1664 && now.height === 960, `Tamanho: ${now.width}x${now.height}`)
    fail(now.audio && Math.abs(now.seconds - head.picture) < 0.1, `Som e duração: ${JSON.stringify(now)}`)
    await sleep(1000)
    fail(!readdirSync(out).some(f => /^Frames_part/.test(f)), 'As partes deveriam sair da pasta.')
    const after = gray(made.file)
    fail(after.length === before.length, `Quadros: ${before.length} e ${after.length}`)
    // O que o modelo mudou em cada quadro, e quanto isso muda de um quadro para o outro: na emenda não pode ser muito mais.
    const change = after.map((a, i) => a.map((v, k) => 128 + v - before[i][k]))
    const jump = change.slice(1).map((a, i) => a.reduce((s, v, k) => s + Math.abs(v - change[i][k]), 0) / a.length)
    const fps = before.length / head.picture
    const seams = videoParts({ width: 832, height: 480, seconds: head.picture, factor: 2, gan: name !== 'seedvr2' }).slice(1).map(p => Math.round(p.start * fps) - 1)
    const common = jump.filter((_, i) => !seams.includes(i)).sort((a, b) => a - b)[Math.floor(jump.length * 0.9)]
    const worst = Math.max(...seams.map(i => jump[i] ?? 0))
    const first = seams[0] + 1
    for (const [k, f] of [FIRST, made.file].entries()) ff('-i', at(f), '-vf', `select='between(n,${first - 2},${first + 1})',crop=iw/3:ih/2:iw/3:ih/4,scale=480:-2,tile=4x1`, '-frames:v', '1', at(`folha${k}.png`))
    ff('-i', at('folha0.png'), '-i', at('folha1.png'), '-filter_complex', 'vstack', `.verify/upvideo-${name}.png`)
    console.log(`${name}: ${now.width}x${now.height}, ${after.length} quadros, ${took} s | salto comum (90%) ${common.toFixed(2)}, na pior das ${seams.length} emendas ${worst.toFixed(2)}`)
    fail(worst < Math.max(common * 2.5, 1.5), `A emenda aparece: olhar .verify/upvideo-${name}.png`)
  }
  if (process.argv.includes('--ui')) console.log('APROVADO: só o menu do Ampliar vídeo, sem gerar. Olhar .verify/upvideo-menu.png.')
  else console.log('APROVADO: Ampliar vídeo. Olhar .verify/upvideo-gan.png e upvideo-seedvr2.png (original em cima) e os vídeos.')
} finally {
  app?.close()
  await sleep(2500)
  clean()
}

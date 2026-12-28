// @ts-check
// A câmera do Cinema acompanha para o lado certo? Cinco cenas em que alguém vai para a esquerda, cada uma com a folha, o lugar, o primeiro
// quadro (Klein) e o vídeo no FastPAN2, com o texto de antes (câmera para a direita) e o de agora, nas mesmas seeds. O lado vem da conta:
// o fundo que anda para a direita é câmera indo para a esquerda (drift). A página em .verify/eval-side/<rodada> é para olhar tudo: a conta
// não diz se a pessoa virou, sumiu ou andou de costas.
// Uso: npm run eval:side [-- --n 1] [--seeds 2]   |   -- --frames 4: só o primeiro quadro, com o texto de antes e o de agora, em 4 seeds por
// cena: a pessoa tem de estar virada para a esquerda (olhar a página)   |   -- --test: confere a conta em vídeos sintéticos, sem a placa
// |   -- --again <pasta da rodada>: refaz a conta dos vídeos guardados, sem a placa. Precisa do ffmpeg.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { cinemaCaption, cinemaPrompt } from '../src/engine/cinema.mjs'
import { options, runGraph } from '../src/engine/client.mjs'
import { castText, filmSize, frameText, placeText, SHEET_SIZE, stillPrompt } from '../src/engine/director.mjs'
import { EDIT_ENCODERS } from '../src/engine/edit.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'

const GOAL = 0.8
const args = process.argv.slice(2)
const arg = (/** @type {string} */ name) => (args.includes(name) ? Number(args[args.indexOf(name) + 1]) : undefined)

const [W, H, MOST] = [320, 176, 40]
// De 3 em 3 quadros (4 por segundo): com um passo de cada vez, câmera lenta andava menos de 1 pixel e a conta dava zero (2026-12-28).
const HOP = 3
/**
 * Quanto o fundo andou, em larguras da tela: positivo, para a direita. Duas faixas em que quase nunca há gente, a de cima (o longe) e o
 * rodapé (o perto): vale a que andou mais. @param {string} file
 */
function drift(file) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=12,scale=${W}:${H},format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 2 ** 28 })
  const count = Math.floor(raw.length / (W * H))
  const band = (/** @type {number} */ from, /** @type {number} */ to) => {
    let sum = 0
    for (let f = HOP; f < count; f += HOP) {
      let best = { dx: 0, off: Infinity }
      for (const dx of Array.from({ length: 2 * MOST + 1 }, (_, i) => (i % 2 ? (i + 1) / 2 : -i / 2))) {
        let off = 0
        for (let y = Math.round(H * from); y < H * to; y += 3) for (let x = MOST; x < W - MOST; x += 2) off += Math.abs(raw[f * W * H + y * W + x] - raw[(f - HOP) * W * H + y * W + x - dx])
        if (off < best.off) best = { dx, off }
      }
      sum += best.dx
    }
    return Math.round((sum / W) * 100) / 100
  }
  const [far, near] = [band(0.04, 0.4), band(0.86, 0.98)]
  return Math.abs(near) > Math.abs(far) ? near : far
}
const sideOf = (/** @type {number} */ d) => (d > 0.1 ? 'left' : d < -0.1 ? 'right' : 'still')

if (args.includes('--test')) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'side-'))
  try {
    const noise = path.join(dir, 'n.png')
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'nullsrc=s=240x88,geq=random(1)*255:128:128,gblur=2,scale=1920:704', '-frames:v', '1', noise])
    for (const [want, x, pace = ''] of [['left', '(iw-ow)*(1-t/3)'], ['right', '(iw-ow)*t/3'], ['still', '(iw-ow)/2'], ['left', '(iw-ow)/2-t*64', 'slow']]) {
      const out = path.join(dir, `${want}${pace}.mp4`)
      execFileSync('ffmpeg', ['-v', 'error', '-loop', '1', '-i', noise, '-t', '3', '-r', '24', '-vf', `crop=1280:704:${x}:0`, '-pix_fmt', 'yuv420p', out])
      const d = drift(out)
      console.log(`${want} ${pace}: ${d} -> ${sideOf(d)}`)
      if (sideOf(d) !== want) process.exitCode = 1
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  process.exit()
}
if (args.includes('--again')) {
  const dir = args[args.indexOf('--again') + 1]
  for (const r of JSON.parse(readFileSync(path.join(dir, 'result.json'), 'utf8'))) {
    const d = drift(path.join(dir, r.clip))
    console.log(`${r.name} seed ${r.seed} ${r.variant.padEnd(6)} camera ${sideOf(d)} (${d}), before ${r.side} (${r.drift})`)
  }
  process.exit()
}
const onlyFrames = args.includes('--frames')

/** @type {[string, string, string, string, string, string][]} nome, ficha: rosto, cabelo, roupa; lugar; ação */
const SCENES = [
  ['Lara', 'oval face, light brown skin', 'dark ponytail', 'gray hoodie, black leggings, white sneakers', 'a wet city street at night with lit shop windows and parked cars', 'Lara runs to the left along the sidewalk, splashing through puddles'],
  ['Tomas', 'square face, short beard', 'short gray hair', 'long brown coat, black boots', 'a wide wheat field at golden hour with a wooden fence and distant trees', 'Tomas walks to the left beside the fence, his coat moving in the wind'],
  ['Mina', 'round face, freckles', 'red bob', 'yellow raincoat, blue jeans', 'a seaside promenade in the morning with lamp posts, benches and the sea behind', 'Mina rides her bicycle to the left past the lamp posts'],
  ['Idris', 'long face, dark skin', 'shaved head', 'navy suit, brown shoes', 'a long train station hall with tall columns and warm lamps', 'Idris hurries from right to left past the columns, checking nothing, holding a briefcase'],
  ['Yuki', 'heart-shaped face', 'long black hair', 'white winter jacket, black trousers, boots', 'a snowy forest path with tall dark pines', 'Yuki runs toward the left between the pines, kicking up snow'],
]
const home = framesHome()
const { data } = enginePaths(home)
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')
const runDir = path.join(import.meta.dirname, '..', '.verify', 'eval-side', stamp)
mkdirSync(runDir, { recursive: true })
const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** @type {any[]} */
const rows = []
try {
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  const encoder = EDIT_ENCODERS.map(e => have.find(f => path.basename(f) === e)).find(Boolean)
  if (!encoder) throw new Error('No FLUX.2 Klein text encoder.')
  /** O arquivo sai da pasta de resultados e vai para a rodada; devolve o nome. @param {Record<string, any>} graph @param {RegExp} [kind] */
  const make = async (graph, kind = /\.png$/i) => {
    const out = (await runGraph(engine.url, graph)).find(o => o.type === 'output' && !o.subfolder && kind.test(o.filename))
    if (!out) throw new Error('The engine returned nothing.')
    made.push(out.filename)
    copyFileSync(path.join(data, 'output', out.filename), path.join(runDir, out.filename))
    return out.filename
  }
  /** @type {string[]} */
  const made = []
  try {
    const [w, h] = filmSize('16:9')
    let seed = 6100
    for (const [name, face, hair, outfit, look, action] of SCENES.slice(0, arg('--n') ?? SCENES.length)) {
      const shot = { seconds: 4, size: 'wide', camera: 'tracking', place: 'p1', cast: ['c1'], action: `${action}.`, after: 'cut' }
      const plan = /** @type {any} */ ({ look: 'Cinematic film still, natural colors, soft film grain.', cast: [{ id: 'c1', name, look: `${face}, ${hair}, ${outfit}`, traits: { face, hair, outfit } }], places: [{ id: 'p1', name: 'Place', look: `${look}.` }], shots: [shot] })
      const sheet = await make(stillPrompt({ text: castText(plan.cast[0], plan.look), encoder, seed: seed++, width: SHEET_SIZE[0], height: SHEET_SIZE[1], refs: [] }))
      const place = await make(stillPrompt({ text: placeText(plan.places[0], plan.look), encoder, seed: seed++, width: w, height: h, refs: [] }))
      const now = cinemaCaption(plan, plan.shots[0])
      const before = now.replace('The camera travels to the left with the subject', 'The camera travels with the subject').replace('"track_left"', '"track_right"')
      if (before === now || before.includes('track_left')) throw new Error('The caption changed: update the text of before.')
      const refs = [{ image: `${sheet} [output]`, width: SHEET_SIZE[0], height: SHEET_SIZE[1], kind: /** @type {const} */ ('character') }, { image: `${place} [output]`, width: w, height: h, kind: /** @type {const} */ ('style') }]
      const text = frameText(plan, plan.shots[0], true)
      for (let k = 0; onlyFrames && k < (arg('--frames') || 4); k++) {
        const s = seed++
        const old = text.replace(/ \S+ is seen from the side in left profile:[^.]*\./, '')
        if (old === text) throw new Error('The frame text changed: update the text of before.')
        for (const [variant, t] of [['before', old], ['now', text]]) {
          const strip = await make(stillPrompt({ text: t, encoder, seed: s, width: w, height: h, refs }))
          rows.push({ name, action, seed: s, variant, clip: strip, strip, drift: 0, side: 'look at it' })
          console.log(`${name} seed ${s} ${variant} ${strip}`)
        }
      }
      for (let k = 0; !onlyFrames && k < (arg('--seeds') ?? 2); k++) {
        const s = seed++
        const frame = await make(stillPrompt({ text, encoder, seed: s, width: w, height: h, refs }))
        for (const [variant, caption] of [['before', before], ['now', now]]) {
          const t = Date.now()
          const clip = await make(cinemaPrompt({ frame: `${frame} [output]`, caption, format: '16:9', seconds: shot.seconds, seed: s }).prompt, /\.mp4$/i)
          const d = drift(path.join(runDir, clip))
          const strip = clip.replace(/\.mp4$/i, '.jpg')
          execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(runDir, clip), '-vf', 'fps=1.5,scale=320:-1,tile=6x1', '-frames:v', '1', path.join(runDir, strip)])
          rows.push({ name, action, seed: s, variant, clip, strip, drift: d, side: sideOf(d) })
          console.log(`${name} seed ${s} ${variant.padEnd(6)} camera ${sideOf(d)} (${d}) ${((Date.now() - t) / 1000).toFixed(0)} s`)
        }
      }
    }
  } finally {
    for (const f of made) rmSync(path.join(data, 'output', f), { force: true })
  }
  if (!onlyFrames) {
    const score = (/** @type {string} */ v) => rows.filter(r => r.variant === v && r.side === 'left').length
    const of = rows.filter(r => r.variant === 'now').length
    console.log(`camera to the left: before ${score('before')}/${of}, now ${score('now')}/${of} (goal ${GOAL * 100}%)`)
    if (score('now') < of * GOAL) process.exitCode = 1
  }
} finally {
  writeFileSync(path.join(runDir, 'result.json'), JSON.stringify(rows, null, 1))
  writeFileSync(path.join(runDir, 'index.html'), `<!doctype html><meta charset="utf-8"><title>eval:side ${stamp}</title><style>body{font:14px system-ui;background:#111;color:#eee;margin:24px}img{display:block;max-width:100%}</style>${rows.map(r => `<p>${r.name}, seed ${r.seed}, <b>${r.variant}</b>: camera ${r.side} (${r.drift}). ${r.action} <a style="color:#f93" href="${r.clip}">video</a></p><img src="${r.strip}">`).join('')}`)
  await engine.stop()
  console.log(`result: ${path.relative(process.cwd(), runDir)}`)
}

// @ts-check
// Mede o Expandir: cada foto passa por vários jeitos de gerar a borda (WAYS), nas mesmas seeds, e a foto volta por cima como no app. Diz,
// por imagem, o degrau de cor na emenda, o detalhe que some nela (fumaça) e quanto da área nova é cópia da foto. O número só aponta (em
// 2026-12-26 o jeito de melhor degrau era o pior ao olho): olhar as folhas, em .verify/eval-expand/<rodada>/.
// Precisa do ffmpeg, da placa livre, do FramesUI fechado e do Editar baixado. As fotos são as do próprio app.
// Uso: node scripts/eval-expand.mjs [--cases casa,rua] [--ways app,texto] [--seeds 1,2] [--format more] [--again <pasta da rodada>]
// --again refaz só a colagem e as medidas, sem o motor e sem a placa.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { runGraph } from '../src/engine/client.mjs'
import { EDIT_ENCODERS } from '../src/engine/edit.mjs'
import { expandPlan, expandPrompt } from '../src/engine/expand.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'

const arg = (/** @type {string} */ n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined)
const pick = (/** @type {string[]} */ all, /** @type {string} */ n) => all.filter(v => !arg(n) || String(arg(n)).split(',').includes(v))
const seeds = String(arg('--seeds') ?? '1,2').split(',').map(Number)
const format = /** @type {import('../src/engine/expand.mjs').ExpandFormat} */ (arg('--format') ?? 'more')
/** Céu com galhos e pedras, mar, estrada com carro, rua cheia de coisas e fundo liso com a pessoa cortada. @type {Record<string, string>} */
const PHOTOS = { casa: 'styles/casa.jpg', falesia: 'vitrine/falesia.jpg', estrada: 'vitrine/estrada.jpg', rua: 'styles/analogico.jpg', retrato: 'styles/editorial.jpg' }
const cases = pick(Object.keys(PHOTOS), '--cases')

/** @typedef {import('../src/engine/edit.mjs').Pixels} Pixels */
/** @typedef {ReturnType<typeof expandPlan>} Plan */
const ffmpeg = (/** @type {string[]} */ args, /** @type {Uint8Array} */ input) => execFileSync('ffmpeg', ['-v', 'error', ...args], { input, maxBuffer: 2 ** 30 })
/** @param {Uint8Array} file @param {[number, number]} size @param {string} [filter] @returns {Pixels} */
const open = (file, [width, height], filter = 'null') => ({ width, height, data: ffmpeg(['-i', '-', '-vf', filter, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], file) })
const png = (/** @type {Pixels} */ p) => ffmpeg(['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${p.width}x${p.height}`, '-i', '-', '-frames:v', '1', '-pix_fmt', 'rgb24', '-c:v', 'png', '-f', 'image2pipe', '-'], p.data)
const luma = (/** @type {Pixels} */ p) => Float32Array.from({ length: p.width * p.height }, (_, i) => 0.299 * p.data[i * 4] + 0.587 * p.data[i * 4 + 1] + 0.114 * p.data[i * 4 + 2])
/** Distância até a emenda: negativa dentro da foto. O lado que não cresceu não conta. @param {Plan} plan @param {number} x @param {number} y */
function away({ width, height, box }, x, y) {
  const sides = []
  if (box.x) sides.push(box.x - x)
  if (box.y) sides.push(box.y - y)
  if (box.x + box.width < width) sides.push(x - box.x - box.width + 1)
  if (box.y + box.height < height) sides.push(y - box.y - box.height + 1)
  return Math.max(...sides)
}

/** Jeitos de gerar: cada um muda o pedido do app. @type {Record<string, (g: Record<string, any>, plan: Plan) => void>} */
const WAYS = {
  app: () => {},
  // Contra o modelo repetir na área nova o que está na foto: dizer que nada se repete,
  texto: g => {
    g.text.inputs.text = g.text.inputs.text.replace(' Keep the content', ' The new areas show other parts of the same place: every person, object, sign and light source of image 1 appears only once in the whole picture. Keep the content')
  },
  // dar uma referência pequena (o lugar e as cores, sem o desenho),
  menor: (g, { box }) => {
    const k = Math.sqrt(262_144 / (box.width * box.height))
    g.little = { class_type: 'ImageScale', inputs: { image: ['fit', 0], upscale_method: 'area', width: Math.round((box.width * k) / 16) * 16, height: Math.round((box.height * k) / 16) * 16, crop: 'disabled' } }
    g.photoLatent.inputs.pixels = ['little', 0]
  },
  // ou só depois do primeiro passo, que é o que decide onde fica cada coisa.
  tarde: g => {
    const range = (/** @type {string} */ from, /** @type {number} */ start, /** @type {number} */ end) => ({ class_type: 'ConditioningSetTimestepRange', inputs: { conditioning: [from, 0], start, end } })
    g.first = range('text', 0, 0.1)
    g.rest = range('photoYes', 0.1, 1)
    g.both = { class_type: 'ConditioningCombine', inputs: { conditioning_1: ['first', 0], conditioning_2: ['rest', 0] } }
    g.guide.inputs.positive = ['both', 0]
  },
}
const ways = pick(Object.keys(WAYS), '--ways')

/** A foto por cima, sumindo em `band` pontos para dentro. @param {Pixels} raw @param {Pixels} photo @param {Plan} plan @param {number} band @returns {Pixels} */
function over(raw, photo, plan, band) {
  const data = new Uint8Array(raw.data)
  const { box, width } = plan
  for (let y = 0; y < box.height; y++) for (let x = 0; x < box.width; x++) {
    const [to, from] = [((y + box.y) * width + x + box.x) * 4, (y * box.width + x) * 4]
    const k = Math.min(1, Math.max(0, (0.5 - away(plan, x + box.x, y + box.y)) / band))
    for (let c = 0; c < 3; c++) data[to + c] = Math.round(raw.data[to + c] * (1 - k) + photo.data[from + c] * k)
  }
  return { ...raw, data }
}
/** step: o degrau de cor na emenda sobre o que a cena já varia ali perto (1: igual); haze: o detalhe na emenda sobre o dos dois lados
 * (abaixo de 1: some). @param {Pixels} p @param {Plan} plan */
function seam(p, plan) {
  const { width, height } = p
  const l = luma(p)
  const [fine, count] = [new Float64Array(16), new Float64Array(16)]
  /** @type {Map<string, Float64Array>} */
  const strips = new Map()
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const d = away(plan, x, y)
    if (d < -64 || d >= 64) continue
    const i = y * width + x
    const ring = Math.floor((d + 64) / 8)
    fine[ring] += Math.abs(4 * l[i] - l[i - 1] - l[i + 1] - l[i - width] - l[i + width])
    count[ring]++
    // De que lado é, e em que pedaço de 64 pontos ao longo dele.
    const side = [[plan.box.x - x, 'l', y], [plan.box.y - y, 't', x], [x - plan.box.x - plan.box.width + 1, 'r', y], [y - plan.box.y - plan.box.height + 1, 'b', x]].find(s => s[0] === d)
    if (!side) continue
    const key = `${side[1]}${Math.floor(Number(side[2]) / 64)}`
    const s = strips.get(key) ?? strips.set(key, new Float64Array(16 * 4)).get(key)
    if (!s) continue
    for (let c = 0; c < 3; c++) s[ring * 4 + c] += p.data[i * 4 + c]
    s[ring * 4 + 3]++
  }
  const f = fine.map((v, i) => v / count[i])
  const mean = (/** @type {number[]} */ v) => v.reduce((a, b) => a + b, 0) / v.length
  const haze = Math.min(mean([f[4], f[5]]), mean([f[6], f[7]]), mean([f[8], f[9]])) / mean([f[0], f[1], f[2], f[13], f[14], f[15]])
  let [at, near] = [0, 0]
  for (const s of strips.values()) {
    const jump = (/** @type {number} */ r) => (s[r * 4 + 3] && s[(r + 2) * 4 + 3] ? Math.hypot(...[0, 1, 2].map(c => s[r * 4 + c] / s[r * 4 + 3] - s[(r + 2) * 4 + c] / s[(r + 2) * 4 + 3])) : 0)
    at += Math.max(jump(6), jump(7))
    near += (jump(0) + jump(1) + jump(2) + jump(11) + jump(12) + jump(13)) / 6
  }
  return { step: +(at / near).toFixed(2), haze: +haze.toFixed(2) }
}
/** Quanto da área nova com textura é cópia de um pedaço da foto (quadros de 96 pontos, a semelhança do desenho). @param {Pixels} p @param {Plan} plan */
function copied(p, plan) {
  const S = 8
  const [w, h, P] = [Math.floor(p.width / S), Math.floor(p.height / S), 12]
  const small = new Float32Array(w * h)
  const l = luma(p)
  for (let y = 0; y < h * S; y++) for (let x = 0; x < w * S; x++) small[Math.floor(y / S) * w + Math.floor(x / S)] += l[y * p.width + x] / S ** 2
  const patch = (/** @type {number} */ x, /** @type {number} */ y) => {
    const v = new Float32Array(P * P)
    let [m, q] = [0, 0]
    for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) m += v[j * P + i] = small[(y + j) * w + x + i]
    m /= P * P
    for (let i = 0; i < v.length; i++) q += (v[i] -= m) ** 2
    q = Math.sqrt(q)
    for (let i = 0; i < v.length; i++) v[i] /= q || 1
    return { v, dev: q / P }
  }
  const inside = (/** @type {number} */ x, /** @type {number} */ y) => Math.max(away(plan, x * S, y * S), away(plan, (x + P) * S - 1, (y + P) * S - 1)) <= 0
  const outside = (/** @type {number} */ x, /** @type {number} */ y) => {
    const b = plan.box
    return (x + P) * S <= b.x || x * S >= b.x + b.width || (y + P) * S <= b.y || y * S >= b.y + b.height
  }
  const photo = []
  for (let y = 0; y + P <= h; y++) for (let x = 0; x + P <= w; x++) if (inside(x, y)) photo.push(patch(x, y).v)
  let [same, all] = [0, 0]
  for (let y = 0; y + P <= h; y += 6) for (let x = 0; x + P <= w; x += 6) {
    if (!outside(x, y)) continue
    const { v, dev } = patch(x, y)
    if (dev < 10) continue
    all++
    if (photo.some(q => { let s = 0; for (let i = 0; i < 144; i++) s += v[i] * q[i]; return s > 0.85 })) same++
  }
  return all ? +(same / all).toFixed(2) : 0
}

const again = arg('--again')
const out = again ?? path.join('.verify', 'eval-expand', new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-'))
mkdirSync(out, { recursive: true })
const { data } = enginePaths(framesHome())
/** A foto no tamanho em que entra no modelo, e a tela dela. @type {Map<string, { photo: Pixels, plan: Plan }>} */
const work = new Map()
for (const id of cases) {
  const plan = expandPlan(2400, 1600, format)
  const file = readFileSync(path.join('src/renderer/assets', PHOTOS[id]))
  work.set(id, { plan, photo: open(file, [plan.box.width, plan.box.height], `scale=${plan.box.width}:${plan.box.height}:force_original_aspect_ratio=increase:flags=lanczos,crop=${plan.box.width}:${plan.box.height}`) })
}
if (!again) {
  const settings = JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8'))
  const vram = Number(settings.vramGb) || 0
  const encoder = EDIT_ENCODERS.find(f => existsSync(path.join(data, 'models', 'text_encoders', f))) ?? EDIT_ENCODERS[0]
  /** @type {string[]} */
  const inputs = []
  const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
  try {
    for (const [id, { photo, plan }] of work) {
      const image = `frames_eval_emenda_${id}.png`
      writeFileSync(path.join(data, 'input', image), png(photo))
      inputs.push(image)
      for (const way of ways) for (const seed of seeds) {
        const g = /** @type {Record<string, any>} */ (expandPrompt({ image, encoder, text: '', seed, plan: { ...plan, full: null } }))
        WAYS[way](g, plan)
        for (const n of ['solid', 'soft', 'paste', 'save']) delete g[n]
        g.raw = { class_type: 'PreviewImage', inputs: { images: ['decode', 0] } }
        const t = Date.now()
        const made = (await runGraph(engine.url, g)).find(o => o.node === 'raw')
        if (!made) throw new Error('No image')
        writeFileSync(path.join(out, `${id}-${way}-${seed}-cru.png`), made.bytes)
        console.log(`${id} ${way} ${seed}: ${((Date.now() - t) / 1000).toFixed(1)} s`)
      }
    }
  } finally {
    await engine.stop()
    for (const f of inputs) rmSync(path.join(data, 'input', f), { force: true })
  }
}
const rows = []
for (const [id, { photo, plan }] of work) {
  /** Um pedaço da emenda de cima no tamanho real, e a imagem inteira a um terço: em cada linha uma seed, em cada coluna um jeito. */
  const [cw, ch, w3, h3] = [600, 360, Math.floor(plan.width / 3), Math.floor(plan.height / 3)]
  const near = { width: cw * ways.length, height: ch * seeds.length, data: new Uint8Array(cw * ways.length * ch * seeds.length * 4) }
  const whole = { width: w3 * ways.length, height: h3 * seeds.length, data: new Uint8Array(w3 * ways.length * h3 * seeds.length * 4) }
  const [x0, y0] = [plan.box.x ? plan.box.x - 120 : 0, Math.max(0, Math.floor((plan.box.y || plan.height / 2) - ch / 2))]
  for (const [col, way] of ways.entries()) for (const [line, seed] of seeds.entries()) {
    const file = path.join(out, `${id}-${way}-${seed}-cru.png`)
    if (!existsSync(file)) continue
    const raw = open(readFileSync(file), [plan.width, plan.height])
    const p = over(raw, photo, plan, 32)
    const row = { case: id, way, seed, ...seam(p, plan), copy: copied(raw, plan) }
    rows.push(row)
    console.log(JSON.stringify(row))
    writeFileSync(path.join(out, `${id}-${way}-${seed}.png`), png(p))
    for (let y = 0; y < ch; y++) near.data.set(p.data.subarray(((y0 + y) * p.width + x0) * 4, ((y0 + y) * p.width + x0 + cw) * 4), ((line * ch + y) * near.width + col * cw) * 4)
    for (let y = 0; y < h3; y++) for (let x = 0; x < w3; x++) {
      const [to, from] = [((line * h3 + y) * whole.width + col * w3 + x) * 4, (y * 3 * p.width + x * 3) * 4]
      for (let c = 0; c < 4; c++) {
        let sum = 0
        for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) sum += p.data[from + (j * p.width + i) * 4 + c]
        whole.data[to + c] = sum / 9
      }
    }
  }
  writeFileSync(path.join(out, `emenda-${id}.png`), png(near))
  writeFileSync(path.join(out, `inteira-${id}.png`), png(whole))
}
console.log('média das fotos:')
for (const way of ways) {
  const r = rows.filter(v => v.way === way)
  const mean = (/** @type {'step' | 'haze' | 'copy'} */ k) => (r.reduce((s, v) => s + v[k], 0) / r.length).toFixed(2)
  if (r.length) console.log(`${way}: degrau ${mean('step')}, detalhe ${mean('haze')}, cópia ${mean('copy')}`)
}
writeFileSync(path.join(out, 'medidas.json'), JSON.stringify(rows, null, 1))
console.log(out)

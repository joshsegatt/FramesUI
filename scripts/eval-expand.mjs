// @ts-check
// Mede a emenda do Expandir: cada foto passa por vários jeitos de gerar a borda (WAYS), na mesma seed, e cada resultado cru por vários jeitos
// de colar a foto de volta (JOINS). Diz, por par: o degrau de cor na emenda, o detalhe que some nela (fumaça) e quanto da área nova é
// cópia da foto. O número só aponta: olhar as folhas, em .verify/eval-expand/<rodada>/.
// Precisa do ffmpeg, da placa livre, do FramesUI fechado e do Editar baixado. As fotos são as do próprio app.
// Uso: node scripts/eval-expand.mjs [--cases casa,rua] [--ways hoje,espelho] [--seed 1] [--format more] [--again <pasta da rodada>]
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
const seed = Number(arg('--seed') ?? 1)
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

/** A foto espelhada para fora, no lugar da borda cinza. @param {Pixels} photo @param {Plan} plan @returns {Pixels} */
function mirrored(photo, { width, height, box }) {
  const data = new Uint8Array(width * height * 4)
  const back = (/** @type {number} */ v, /** @type {number} */ n) => ((v = ((v % (2 * n)) + 2 * n) % (2 * n)), v < n ? v : 2 * n - 1 - v)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = (back(y - box.y, box.height) * box.width + back(x - box.x, box.width)) * 4
    data.set(photo.data.subarray(from, from + 4), (y * width + x) * 4)
  }
  return { width, height, data }
}

/** Jeitos de gerar: recebem o pedido do app e o mudam. mirror e soft: imagens feitas aqui, já na pasta de entrada.
 * @type {Record<string, (g: Record<string, any>, files: { mirror: string, soft: string }) => void>} */
const WAYS = {
  hoje: () => {},
  // A borda entra espelhada (o cinza não toca nos pontos presos da foto) e a sobra redesenhada cai de 48 para 8: só o ponto do modelo que a foto não enche.
  espelho: (g, f) => {
    g.mirror = { class_type: 'LoadImage', inputs: { image: f.mirror } }
    g.padLatent.inputs.pixels = ['mirror', 0]
    g.room.inputs.expand = 8
  },
  // Igual, com a faixa de dentro solta aos poucos: quanto mais perto da foto, mais tarde o modelo mexe.
  gradual: (g, f) => {
    WAYS.espelho(g, f)
    g.softImage = { class_type: 'LoadImage', inputs: { image: f.soft } }
    g.softMask = { class_type: 'ImageToMask', inputs: { image: ['softImage', 0], channel: 'red' } }
    g.start.inputs.mask = ['softMask', 0]
    g.slow = { class_type: 'DifferentialDiffusion', inputs: { model: ['model', 0], strength: 1 } }
    g.guide.inputs.model = ['slow', 0]
  },
  // Sem a foto como referência: ela já está presa no meio da tela, e a referência pode ser o que o modelo copia.
  semref: (g, f) => {
    WAYS.espelho(g, f)
    g.guide.inputs.positive = ['text', 0]
    g.guide.inputs.negative = ['none', 0]
    g.text.inputs.text = g.text.inputs.text.replace('image 1', 'the picture').replaceAll('image 1', 'the picture')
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
/** A área nova com a cor acertada: a diferença entre a foto e o que o modelo fez logo dentro dela, levada para fora e sumindo em `reach`
 * pontos. @param {Pixels} raw @param {Pixels} photo @param {Plan} plan @param {number} reach @returns {Pixels} */
function toned(raw, photo, plan, reach) {
  const { box, width, height } = plan
  const S = 16
  const [w, h] = [Math.ceil(width / S), Math.ceil(height / S)]
  const [sum, n] = [new Float64Array(w * h * 3), new Float64Array(w * h)]
  for (let y = 0; y < box.height; y++) for (let x = 0; x < box.width; x++) {
    const d = away(plan, x + box.x, y + box.y)
    if (d <= -S * 2) continue
    const to = Math.floor((y + box.y) / S) * w + Math.floor((x + box.x) / S)
    n[to]++
    for (let c = 0; c < 3; c++) sum[to * 3 + c] += photo.data[(y * box.width + x) * 4 + c] - raw.data[((y + box.y) * width + x + box.x) * 4 + c]
  }
  const known = [...n.keys()].filter(i => n[i] > S)
  const shift = new Float32Array(w * h * 3)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let all = 0
    const add = [0, 0, 0]
    for (const i of known) {
      const k = 1 / (((i % w) - x) ** 2 + (Math.floor(i / w) - y) ** 2 + 1) ** 1.5
      all += k
      for (let c = 0; c < 3; c++) add[c] += (k * sum[i * 3 + c]) / n[i]
    }
    for (let c = 0; c < 3; c++) shift[(y * w + x) * 3 + c] = add[c] / all
  }
  const data = new Uint8Array(raw.data)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const fade = Math.max(0, 1 - Math.max(0, away(plan, x, y)) / reach)
    if (!fade) continue
    const [fx, fy] = [Math.min(w - 1, Math.max(0, (x + 0.5) / S - 0.5)), Math.min(h - 1, Math.max(0, (y + 0.5) / S - 0.5))]
    const [x0, y0] = [Math.floor(fx), Math.floor(fy)]
    const [x1, y1, tx, ty] = [Math.min(w - 1, x0 + 1), Math.min(h - 1, y0 + 1), fx - x0, fy - y0]
    for (let c = 0; c < 3; c++) {
      const at = (/** @type {number} */ px, /** @type {number} */ py) => shift[(py * w + px) * 3 + c]
      const v = (at(x0, y0) * (1 - tx) + at(x1, y0) * tx) * (1 - ty) + (at(x0, y1) * (1 - tx) + at(x1, y1) * tx) * ty
      const i = (y * width + x) * 4 + c
      data[i] = Math.min(255, Math.max(0, Math.round(raw.data[i] + v * fade)))
    }
  }
  return { ...raw, data }
}
/** @type {Record<string, (raw: Pixels, photo: Pixels, plan: Plan) => Pixels>} */
const JOINS = {
  larga: (raw, photo, plan) => over(raw, photo, plan, 32),
  curta: (raw, photo, plan) => over(raw, photo, plan, 8),
  cor: (raw, photo, plan) => over(toned(raw, photo, plan, 160), photo, plan, 8),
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
      const upload = (/** @type {string} */ name, /** @type {Pixels} */ p) => {
        const file = `frames_eval_emenda_${id}_${name}.png`
        writeFileSync(path.join(data, 'input', file), png(p))
        inputs.push(file)
        return file
      }
      const soft = new Uint8Array(plan.width * plan.height * 4)
      for (let y = 0, i = 0; y < plan.height; y++) for (let x = 0; x < plan.width; x++, i += 4) soft.fill(Math.round(255 * Math.min(1, Math.max(0, 1 + (away(plan, x, y) + 8) / 96))), i, i + 3), (soft[i + 3] = 255)
      const image = upload('foto', photo)
      const files = { mirror: upload('espelho', mirrored(photo, plan)), soft: upload('mascara', { width: plan.width, height: plan.height, data: soft }) }
      for (const way of ways) {
        const g = /** @type {Record<string, any>} */ (expandPrompt({ image, encoder, text: '', seed, plan: { ...plan, full: null } }))
        WAYS[way](g, files)
        for (const n of ['solid', 'soft', 'paste', 'save']) delete g[n]
        g.raw = { class_type: 'PreviewImage', inputs: { images: ['decode', 0] } }
        const t = Date.now()
        const made = (await runGraph(engine.url, g)).find(o => o.node === 'raw')
        if (!made) throw new Error('No image')
        writeFileSync(path.join(out, `${id}-${way}-cru.png`), made.bytes)
        console.log(`${id} ${way}: ${((Date.now() - t) / 1000).toFixed(1)} s`)
      }
    }
  } finally {
    await engine.stop()
    for (const f of inputs) rmSync(path.join(data, 'input', f), { force: true })
  }
}
const rows = []
for (const [id, { photo, plan }] of work) {
  /** @type {{ name: string, p: Pixels }[]} */
  const made = []
  for (const way of ways) {
    const file = path.join(out, `${id}-${way}-cru.png`)
    if (!existsSync(file)) continue
    const raw = open(readFileSync(file), [plan.width, plan.height])
    const copy = copied(raw, plan)
    for (const [join, how] of Object.entries(JOINS)) {
      const p = how(raw, photo, plan)
      const row = { case: id, way, join, ...seam(p, plan), copy }
      rows.push(row)
      console.log(JSON.stringify(row))
      writeFileSync(path.join(out, `${id}-${way}-${join}.png`), png(p))
      made.push({ name: `${way}-${join}`, p })
    }
  }
  // A folha de cada foto: em cada linha, um jeito de gerar; em cada coluna, um de colar. Um pedaço da emenda de cima, no tamanho real.
  const [cw, ch] = [600, 360]
  const cols = Object.keys(JOINS).length
  const lines = Math.ceil(made.length / cols)
  const sheet = new Uint8Array(cw * cols * ch * lines * 4)
  const [x0, y0] = [plan.box.x ? plan.box.x - 120 : 0, Math.max(0, (plan.box.y || plan.height / 2) - ch / 2)]
  made.forEach(({ p }, k) => {
    for (let y = 0; y < ch; y++) sheet.set(p.data.subarray(((Math.floor(y0) + y) * p.width + x0) * 4, ((Math.floor(y0) + y) * p.width + x0 + cw) * 4), ((Math.floor(k / cols) * ch + y) * cw * cols + (k % cols) * cw) * 4)
  })
  if (made.length) writeFileSync(path.join(out, `folha-${id}.png`), png({ width: cw * cols, height: ch * lines, data: sheet }))
}
console.log('média das fotos:')
for (const way of ways) for (const join of Object.keys(JOINS)) {
  const r = rows.filter(v => v.way === way && v.join === join)
  const mean = (/** @type {'step' | 'haze' | 'copy'} */ k) => (r.reduce((s, v) => s + v[k], 0) / r.length).toFixed(2)
  if (r.length) console.log(`${way} + ${join}: degrau ${mean('step')}, detalhe ${mean('haze')}, cópia ${mean('copy')}`)
}
writeFileSync(path.join(out, 'medidas.json'), JSON.stringify(rows, null, 1))
console.log(out)

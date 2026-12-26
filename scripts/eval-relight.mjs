// Mede no motor de verdade a troca de luz no tamanho da foto (carryLight, src/engine/relight.mjs): cenas feitas na hora e ampliadas,
// cada uma em várias luzes. Para cada par diz se a luz é a do modelo (diferença de cor ao diminuir de volta, em níveis de 0 a 255),
// quanto do detalhe da original voltou (contra o que a imagem esticada tem; kept: onde o modelo manteve a cena; relief: onde ele a escondeu
// com névoa ou sombra lisa, e aí o certo é voltar pouco) e quanto o modelo tirou as coisas do lugar, que é o que
// faria contorno duplo. As folhas (original, esticada e nova, em tamanho real) vão para .verify/eval-relight/<rodada>/.
// Precisa do ffmpeg, da placa livre, do FramesUI fechado e do Z-Image Turbo, do Editar e do Ampliar baixados.
// Uso: node scripts/eval-relight.mjs [--cases rosto,rua] [--lights night,neon] [--seed 1] [--edits] [--again <pasta da rodada>]
// --edits mede o Editar sem pintura no lugar da luz: edições que mudam a imagem toda (EDITS). O detalhe não pode aparecer por cima do que o
// modelo redesenhou (o anime, a aquarela): olhar as folhas.
// --again refaz a conta sobre as imagens de uma rodada, sem o motor e sem a placa (mudou só carryLight).
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { runGraph } from '../src/engine/client.mjs'
import { EDIT_ENCODERS, editPlan, editPrompt, findEdit } from '../src/engine/edit.mjs'
import { cardKinds, cardSwaps, imagePrompt, readyTemplate, swapFiles } from '../src/engine/image.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { carryLight, LIGHT_NAMES, relightPrompt, sameDrawing } from '../src/engine/relight.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { UPSCALE_TEMPLATE, upscalePrompt } from '../src/engine/upscale.mjs'

const arg = (/** @type {string} */ n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined)
const seed = Number(arg('--seed') ?? 1)
/** @type {{ id: string, size: [number, number], factor: 2 | 4, photo: string }[]} */
const ALL = [
  { id: 'rosto', size: [896, 1152], factor: 2, photo: 'close portrait photo of an old fisherman with a grey beard, wrinkles and a wool hat, daylight' },
  { id: 'rua', size: [1344, 768], factor: 2, photo: 'photo of a narrow european street with shops, signs, cobblestones and parked bicycles, daylight' },
  { id: 'gato', size: [1024, 1024], factor: 2, photo: 'photo of a long-haired cat on a knitted blanket near a window' },
  { id: 'vale', size: [1344, 768], factor: 4, photo: 'landscape photo of a pine forest valley with a river and rocky mountains, daylight' },
]
const cases = ALL.filter(c => !arg('--cases') || String(arg('--cases')).split(',').includes(c.id))
const edits = process.argv.includes('--edits')
/** @type {Record<string, string>} */
const EDITS = {
  neve: 'make it winter, everything covered in snow',
  outono: 'make it autumn with orange and red leaves and warm colors',
  chuva: 'make it a rainy night with wet surfaces',
  anime: 'turn it into an anime drawing with flat colors and clean lines',
  aquarela: 'turn it into a watercolor painting on paper',
  pb: 'turn it into a black and white photo',
}
const lights = (edits ? Object.keys(EDITS) : [...LIGHT_NAMES]).filter(l => !arg('--lights') || String(arg('--lights')).split(',').includes(l))

/** @typedef {import('../src/engine/edit.mjs').Pixels} Pixels */
const ffmpeg = (/** @type {string[]} */ args, /** @type {Uint8Array} */ input) => execFileSync('ffmpeg', ['-v', 'error', ...args], { input, maxBuffer: 2 ** 30 })
/** @param {Uint8Array} png @param {[number, number]} [to] esticada para este tamanho @returns {Pixels} */
function open(png, to) {
  const b = Buffer.from(png)
  const [width, height] = to ?? [b.readUInt32BE(16), b.readUInt32BE(20)]
  return { width, height, data: ffmpeg(['-f', 'png_pipe', '-i', '-', ...(to ? ['-vf', `scale=${width}:${height}:flags=bicubic`] : []), '-f', 'rawvideo', '-pix_fmt', 'bgra', '-'], b) }
}
const save = (/** @type {Pixels} */ p, /** @type {string} */ file) => ffmpeg(['-y', '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', `${p.width}x${p.height}`, '-i', '-', '-frames:v', '1', '-update', '1', file], p.data)
const luma = (/** @type {Pixels} */ p) => Float32Array.from({ length: p.width * p.height }, (_, i) => 0.114 * p.data[i * 4] + 0.587 * p.data[i * 4 + 1] + 0.299 * p.data[i * 4 + 2])
/** Diminuída pela média. @param {Pixels} p @param {number} w @param {number} h @returns {Pixels} */
function shrink(p, w, h) {
  const [sum, n] = [new Float64Array(w * h * 3), new Float64Array(w * h)]
  for (let y = 0, i = 0; y < p.height; y++) for (let x = 0; x < p.width; x++, i += 4) {
    const to = Math.floor((y * h) / p.height) * w + Math.floor((x * w) / p.width)
    n[to]++
    for (let c = 0; c < 3; c++) sum[to * 3 + c] += p.data[i + c]
  }
  return { width: w, height: h, data: Uint8Array.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? 255 : Math.round(sum[(i >> 2) * 3 + (i % 4)] / n[i >> 2]))) }
}
const apart = (/** @type {Pixels} */ a, /** @type {Pixels} */ b) => a.data.reduce((s, v, i) => s + (i % 4 === 3 ? 0 : Math.abs(v - b.data[i])), 0) / (a.width * a.height * 3)
/** Detalhe fino: quanto cada pixel difere dos vizinhos, em relação ao brilho dali (a luz nova não conta como detalhe). @param {Pixels} p */
function detail(p) {
  const l = luma(p)
  let sum = 0
  for (let y = 1; y < p.height - 1; y++) for (let x = 1; x < p.width - 1; x++) {
    const i = y * p.width + x
    sum += Math.abs(4 * l[i] - l[i - 1] - l[i + 1] - l[i - p.width] - l[i + p.width]) / (l[i] + 16)
  }
  return sum / (p.width * p.height)
}
/** O detalhe que voltou, em relação ao da original e à luz dali, em quadros de 16 do resultado: onde o modelo manteve o desenho da cena e
 * onde ele o escondeu (o contraste caiu para menos de 35% do que a luz explica). @param {Pixels} photo @param {Pixels} made @param {Pixels} small @param {Pixels} lit */
function returned(photo, made, small, lit) {
  const [P, M, s, l] = [photo, made, small, lit].map(luma)
  const [W, w, S] = [photo.width, lit.width, 16]
  const spread = (/** @type {Float32Array} */ v, /** @type {number} */ bx, /** @type {number} */ by) => {
    let [a, b] = [0, 0]
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) (a += v[(by + y) * w + bx + x]), (b += v[(by + y) * w + bx + x] ** 2)
    return { mean: a / S ** 2, dev: Math.sqrt(Math.max(0, b / S ** 2 - (a / S ** 2) ** 2)) }
  }
  const sums = { kept: [0, 0], relief: [0, 0] }
  for (let by = 0; by + S <= lit.height; by += S) for (let bx = 0; bx + S <= w; bx += S) {
    const [a, b] = [spread(s, bx, by), spread(l, bx, by)]
    if (a.dev < 6) continue
    const light = (b.mean + 8) / (a.mean + 8)
    const left = b.dev / a.dev / light
    if (left > 0.35 && left < 0.8) continue
    const to = sums[left <= 0.35 ? 'relief' : 'kept']
    for (let y = Math.ceil((by * photo.height) / lit.height) + 1; y < Math.floor(((by + S) * photo.height) / lit.height) - 1; y++) for (let x = Math.ceil((bx * W) / w) + 1; x < Math.floor(((bx + S) * W) / w) - 1; x++) {
      const i = y * W + x
      const fine = (/** @type {Float32Array} */ v) => Math.abs(4 * v[i] - v[i - 1] - v[i + 1] - v[i - W] - v[i + W])
      to[0] += fine(M) / light
      to[1] += fine(P)
    }
  }
  const share = (/** @type {number[]} */ [a, b]) => (b ? +(a / b).toFixed(2) : null)
  return { kept: share(sums.kept), relief: share(sums.relief) }
}
/** Quanto o modelo tirou as coisas do lugar: em quadros de 32 com contorno, o deslocamento que mais casa (até 3 pixels do resultado). @param {Pixels} a @param {Pixels} b */
function moved(a, b) {
  const { width: w, height: h } = a
  const edges = (/** @type {Pixels} */ p) => {
    const l = luma(p)
    return l.map((v, i) => (i % w && i >= w ? Math.log((v + 16) / (l[i - 1] + 16)) ** 2 + Math.log((v + 16) / (l[i - w] + 16)) ** 2 : 0)).map(Math.sqrt)
  }
  const [p, q] = [edges(a), edges(b)]
  /** @type {{ far: number, x: number, y: number }[]} */
  const list = []
  for (let by = 4; by + 36 <= h; by += 32) for (let bx = 4; bx + 36 <= w; bx += 32) {
    let [best, far, power] = [-1, 0, 0]
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) power += p[(by + y) * w + bx + x]
    if (power / 1024 < 0.05) continue
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      let [pq, qq] = [0, 1e-9]
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const v = q[(by + y + dy) * w + bx + x + dx]
        pq += p[(by + y) * w + bx + x] * v
        qq += v * v
      }
      const score = pq / Math.sqrt(qq)
      if (score > best) [best, far] = [score, Math.hypot(dx, dy)]
    }
    list.push({ far, x: bx + 16, y: by + 16 })
  }
  list.sort((m, n) => n.far - m.far)
  return { share: list.filter(m => m.far > 1).length / (list.length || 1), worst: list[Math.floor(list.length * 0.02)] ?? { far: 0, x: w / 2, y: h / 2 } }
}

const home = framesHome()
const { data, engine: dir } = enginePaths(home)
const settings = JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8'))
const has = (/** @type {string} */ folder, /** @type {string} */ file) => existsSync(path.join(data, 'models', folder, file))
const vram = Number(settings.vramGb) || 0
const kinds = cardKinds(settings.gpu ?? '', vram)
const name = 'image_z_image_turbo_int8'
const template = readyTemplate(name, JSON.parse(readFileSync(path.join(dir, '.venv/Lib/site-packages/comfyui_workflow_templates_json/templates', `${name}.json`), 'utf8')), has, kinds)
const encoder = EDIT_ENCODERS.find(f => has('text_encoders', f)) ?? EDIT_ENCODERS[0]
const out = path.join('.verify', 'eval-relight', new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-'))
mkdirSync(out, { recursive: true })
const again = arg('--again')
const engine = again ? null : await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** @type {string[]} */
const inputs = []
/** @type {Record<string, unknown>[]} */
const rows = []
try {
  const known = engine && (await (await fetch(`${engine.url}/object_info`)).json())
  const shoot = async (/** @type {import('../src/renderer/flow/graph.mjs').Prompt} */ graph) => {
    const got = (await runGraph(/** @type {any} */ (engine).url, graph)).find(o => (o.type === 'output' || o.node === 'after') && /\.png$/i.test(o.filename))
    if (!got) throw new Error('No image')
    if (got.type === 'output') rmSync(path.join(data, 'output', got.filename), { force: true, maxRetries: 10, retryDelay: 200 })
    return got.bytes
  }
  const upload = (/** @type {Uint8Array} */ bytes, /** @type {string} */ file) => {
    writeFileSync(path.join(data, 'input', file), bytes)
    inputs.push(file)
    return file
  }
  // Tudo de um modelo antes do seguinte: trocar de modelo a cada imagem custa mais que gerar.
  const firsts = []
  for (const c of again ? [] : cases) firsts.push(upload(await shoot(imagePrompt(structuredClone(template), known, { prompt: c.photo, width: c.size[0], height: c.size[1], batch: 1, seed }).prompt), `frames_eval_luz_${c.id}.png`))
  const photos = []
  for (const [i, c] of cases.entries()) photos.push(again ? readFileSync(path.join(again, `${c.id}.png`)) : await shoot(swapFiles(upscalePrompt({ image: firsts[i], factor: c.factor, seed }), cardSwaps(kinds, has, UPSCALE_TEMPLATE))))
  for (const [i, c] of cases.entries()) {
    const photo = open(photos[i])
    writeFileSync(path.join(out, `${c.id}.png`), photos[i])
    const image = again ? '' : upload(photos[i], `frames_eval_luz_${c.id}_grande.png`)
    const whole = detail(photo)
    for (const light of lights) {
      const png = again ? readFileSync(path.join(again, `${c.id}-${light}-modelo.png`)) : await shoot(edits ? editPrompt({ image, mask: null, room: null, encoder, text: EDITS[light], seed, plan: editPlan(photo.width, photo.height, null) }) : relightPrompt({ image, encoder, light, text: '', seed, width: photo.width, height: photo.height }))
      const lit = open(png)
      // No app, só a edição que muda a imagem toda passa por aqui; a de um lugar só já fica com os pixels da foto.
      if (edits && !findEdit(shrink(photo, lit.width, lit.height), lit, null)?.whole) console.log(JSON.stringify({ case: c.id, light, whole: false }))
      const stretched = open(png, [photo.width, photo.height])
      const t = Date.now()
      const made = carryLight(photo, lit, edits) ?? stretched
      const ms = Date.now() - t
      const small = shrink(photo, lit.width, lit.height)
      const shift = moved(small, lit)
      writeFileSync(path.join(out, `${c.id}-${light}-modelo.png`), png)
      save(made, path.join(out, `${c.id}-${light}.png`))
      // A folha mostra o pior lugar (onde mais saiu do lugar), nos três, em tamanho real.
      const [x, y] = [[shift.worst.x, lit.width, photo.width], [shift.worst.y, lit.height, photo.height]].map(([v, from, to]) => Math.round(Math.min(to - 600, Math.max(0, (v * to) / from - 300))))
      const cuts = [photo, stretched, made].map(p => Buffer.concat(Array.from({ length: 600 }, (_, r) => Buffer.from(p.data.buffer, p.data.byteOffset + ((y + r) * p.width + x) * 4, 2400))))
      const sheet = Buffer.concat(Array.from({ length: 600 }, (_, r) => cuts.map(k => k.subarray(r * 2400, (r + 1) * 2400))).flat())
      save({ width: 1800, height: 600, data: sheet }, path.join(out, `folha-${c.id}-${light}.png`))
      const row = { case: c.id, light, ...(edits ? { same: +sameDrawing(luma(small), luma(lit), lit.width, lit.height).toFixed(2) } : {}), size: `${photo.width}x${photo.height}`, color: +apart(shrink(made, lit.width, lit.height), lit).toFixed(2), detailBefore: +(detail(stretched) / whole).toFixed(2), detailNow: +(detail(made) / whole).toFixed(2), ...returned(photo, made, small, lit), moved: `${Math.round(shift.share * 100)}%`, ms }
      rows.push(row)
      console.log(JSON.stringify(row))
    }
  }
} finally {
  await engine?.stop()
  for (const f of inputs) rmSync(path.join(data, 'input', f), { force: true })
  writeFileSync(path.join(out, 'medidas.json'), JSON.stringify(rows, null, 1))
  console.log(out)
}

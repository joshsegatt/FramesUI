// Mede no motor de verdade o Guiar por uma foto (src/engine/control.mjs): fotos feitas na hora (pessoas, cômodo, casa, produto,
// bicho), cada uma com um pedido de outra coisa no mesmo desenho, nas três guias e em várias forças, sempre com a mesma seed. A
// imagem nova é lida de volta pela mesma guia e comparada com o mapa da foto; a mesma seed sem guia é o controle. Tudo vai para
// .verify/eval-control/<rodada>/, com folhas para olhar. Precisa da placa livre e do FramesUI fechado.
// Uso: npm run eval:control [-- --strengths 0.6,0.8,1@0.7] (força@fim: a guia solta a imagem antes do último passo) [--seed 1] [--cases dança,casa]
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { deflateSync, inflateSync } from 'node:zlib'
import { runGraph } from '../src/engine/client.mjs'
import { addGuide, controlSize, guideNodes } from '../src/engine/control.mjs'
import { cardKinds, imagePrompt, readyTemplate } from '../src/engine/image.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { existsSync } from 'node:fs'

const arg = (/** @type {string} */ n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined)
const seed = Number(arg('--seed') ?? 1)
const strengths = (arg('--strengths') ?? '0.6,0.8,1').split(',')
/** @type {{ id: string, size: [number, number], photo: string, ask: string, kinds: import('../src/engine/control.mjs').ControlKind[] }[]} */
const ALL = [
  { id: 'dança', size: [896, 1152], photo: 'full body photo of a ballet dancer mid-leap on an empty stage, arms spread wide, legs split', ask: 'a photo of an astronaut in a white spacesuit leaping on the surface of the moon, black sky with stars', kinds: ['edges', 'depth', 'pose'] },
  { id: 'mesa', size: [1152, 896], photo: 'a man in a t-shirt sitting at a wooden desk, chin resting on one hand, the other hand holding a pencil, front view', ask: 'an oil painting of a medieval knight in shining armor sitting at a table in a castle', kinds: ['edges', 'depth', 'pose'] },
  { id: 'dupla', size: [1344, 768], photo: 'two women standing side by side in a park, one waving with her right hand raised, the other with arms crossed, full body', ask: 'two friendly robots standing in a futuristic city street at night, neon lights', kinds: ['edges', 'depth', 'pose'] },
  { id: 'sala', size: [1344, 768], photo: 'interior photo of a modern living room with a sofa, a coffee table, a floor lamp and a large window', ask: 'a cozy log cabin room in winter, fire light, wool blankets, snow outside the window', kinds: ['edges', 'depth'] },
  { id: 'casa', size: [1024, 1024], photo: 'photo of a two-story suburban house with a front porch and a driveway, daylight', ask: 'a gingerbread house covered in icing and candy, soft studio light', kinds: ['edges', 'depth'] },
  { id: 'frasco', size: [896, 1152], photo: 'product photo of a rectangular perfume bottle with a round cap on a plain surface', ask: 'a bottle carved from clear blue ice on a frozen lake, cold morning light', kinds: ['edges', 'depth'] },
  { id: 'gato', size: [1024, 1024], photo: 'photo of a cat sitting on a wooden floor looking at the camera', ask: 'a red fox sitting on moss in a forest, soft morning light', kinds: ['edges', 'depth'] },
]
const cases = ALL.filter(c => !arg('--cases') || String(arg('--cases')).split(',').includes(c.id))

/** PNG de 8 bits (o que o motor grava) em cinza, com as cores guardadas. @param {Uint8Array} bytes */
function readPng(bytes) {
  const b = Buffer.from(bytes)
  const [w, h, kind] = [b.readUInt32BE(16), b.readUInt32BE(20), b[25]]
  const n = /** @type {Record<number, number>} */ ({ 0: 1, 2: 3, 6: 4 })[kind]
  const parts = []
  for (let at = 8; at < b.length; at += 12 + b.readUInt32BE(at)) if (b.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(b.subarray(at + 8, at + 8 + b.readUInt32BE(at)))
  const raw = inflateSync(Buffer.concat(parts))
  const out = Buffer.alloc(w * h * n)
  const line = w * n
  for (let y = 0; y < h; y++)
    for (let x = 0; x < line; x++) {
      const left = x >= n ? out[y * line + x - n] : 0
      const up = y ? out[(y - 1) * line + x] : 0
      const both = y && x >= n ? out[(y - 1) * line + x - n] : 0
      const p = left + up - both
      const near = Math.abs(p - left) <= Math.abs(p - up) && Math.abs(p - left) <= Math.abs(p - both) ? left : Math.abs(p - up) <= Math.abs(p - both) ? up : both
      out[y * line + x] = raw[y * (line + 1) + 1 + x] + [0, left, up, (left + up) >> 1, near][raw[y * (line + 1)]]
    }
  const rgb = (/** @type {number} */ x, /** @type {number} */ y) => [0, 1, 2].map(c => out[(Math.floor(y) * w + Math.floor(x)) * n + (n > 2 ? c : 0)])
  return { w, h, rgb }
}
/** @typedef {ReturnType<typeof readPng>} Pic */
/** Folha: uma fileira por guia. @param {Pic[][]} rows @param {string} file */
function sheet(rows, file) {
  const cell = 300
  const [W, H] = [Math.max(...rows.map(r => r.length)) * cell, rows.length * cell]
  const raw = Buffer.alloc((W * 3 + 1) * H, 24)
  for (let y = 0; y < H; y++) raw[y * (W * 3 + 1)] = 0
  rows.forEach((r, j) =>
    r.forEach((p, i) => {
      const s = (cell - 6) / Math.max(p.w, p.h)
      for (let y = 0; y < Math.floor(p.h * s); y++) for (let x = 0; x < Math.floor(p.w * s); x++) p.rgb(x / s, y / s).forEach((v, c) => (raw[(j * cell + y) * (W * 3 + 1) + 1 + (i * cell + x) * 3 + c] = v))
    }),
  )
  const crc = (/** @type {Buffer} */ b) => {
    let c = -1
    for (const v of b) {
      c ^= v
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
    }
    return ~c >>> 0
  }
  const chunk = (/** @type {string} */ t, /** @type {Buffer} */ d) => {
    const body = Buffer.concat([Buffer.from(t, 'latin1'), d])
    const [len, sum] = [Buffer.alloc(4), Buffer.alloc(4)]
    len.writeUInt32BE(d.length)
    sum.writeUInt32BE(crc(body))
    return Buffer.concat([len, body, sum])
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(W, 0)
  head.writeUInt32BE(H, 4)
  head.set([8, 2, 0, 0, 0], 8)
  writeFileSync(file, Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]))
}
/** Quanto dois mapas se parecem (correlação em quadros de 1/64 do lado; 1 é igual, perto de 0 não tem relação). @param {Pic} a @param {Pic} b */
function alike(a, b) {
  const grid = (/** @type {Pic} */ p) => {
    const g = new Float64Array(64 * 64)
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) g[(y >> 2) * 64 + (x >> 2)] += p.rgb((x / 256) * p.w, (y / 256) * p.h).reduce((s, v) => s + v, 0)
    return g
  }
  const [p, q] = [grid(a), grid(b)]
  const mean = (/** @type {Float64Array} */ g) => g.reduce((s, v) => s + v, 0) / g.length
  const [mp, mq] = [mean(p), mean(q)]
  let [pq, pp, qq] = [0, 0, 0]
  p.forEach((v, i) => ((pq += (v - mp) * (q[i] - mq)), (pp += (v - mp) ** 2), (qq += (q[i] - mq) ** 2)))
  return pp && qq ? pq / Math.sqrt(pp * qq) : 0
}

const home = framesHome()
const { data, engine: dir } = enginePaths(home)
const settings = JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8'))
const has = (/** @type {string} */ folder, /** @type {string} */ file) => existsSync(path.join(data, 'models', folder, file))
const name = 'image_z_image_turbo_int8'
const template = readyTemplate(name, JSON.parse(readFileSync(path.join(dir, '.venv/Lib/site-packages/comfyui_workflow_templates_json/templates', `${name}.json`), 'utf8')), has, cardKinds(settings.gpu ?? '', settings.vramGb ?? 0))
const out = path.join('.verify', 'eval-control', new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-'))
mkdirSync(out, { recursive: true })
const vram = Number(settings.vramGb) || 0
const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** @type {string[]} */
const inputs = []
try {
  const known = await (await fetch(`${engine.url}/object_info`)).json()
  const make = (/** @type {string} */ prompt, /** @type {number} */ width, /** @type {number} */ height, /** @type {number} */ s) => imagePrompt(structuredClone(template), known, { prompt, width, height, batch: 1, seed: s }).prompt
  /** Roda, guarda e devolve a imagem, com os segundos. @param {import('../src/renderer/flow/graph.mjs').Prompt} graph @param {string} file */
  const shoot = async (graph, file) => {
    const t = Date.now()
    const got = (await runGraph(engine.url, graph)).find(o => /\.png$/i.test(o.filename))
    if (!got) throw new Error(`No image: ${file}`)
    writeFileSync(path.join(out, file), got.bytes)
    rmSync(path.join(data, 'output', got.filename), { force: true, recursive: true, maxRetries: 10, retryDelay: 200 })
    return { pic: readPng(got.bytes), bytes: got.bytes, seconds: (Date.now() - t) / 1000 }
  }
  const upload = async (/** @type {Uint8Array} */ bytes, /** @type {string} */ file) => {
    writeFileSync(path.join(data, 'input', file), bytes)
    inputs.push(file)
    return file
  }
  /** @type {Record<string, number[]>} */
  const scores = {}
  for (const c of cases) {
    const photo = await shoot(make(c.photo, ...c.size, seed + 100), `${c.id}-foto.png`)
    const image = await upload(photo.bytes, `frames_eval_${c.id}.png`)
    const { width, height } = controlSize(...c.size)
    const free = await shoot(make(c.ask, width, height, seed), `${c.id}-sem.png`)
    const freeName = await upload(free.bytes, `frames_eval_${c.id}_sem.png`)
    const map = (/** @type {import('../src/engine/control.mjs').ControlKind} */ kind, /** @type {string} */ img, /** @type {string} */ file) =>
      shoot({ ...guideNodes(kind, img, width, height), save: { class_type: 'SaveImage', inputs: { images: ['guide_map', 0], filename_prefix: 'Frames_map' } } }, file)
    const rows = []
    for (const kind of c.kinds) {
      const want = await map(kind, image, `${c.id}-${kind}-mapa.png`)
      const none = alike(want.pic, (await map(kind, freeName, `${c.id}-${kind}-sem-mapa.png`)).pic)
      ;(scores[`${kind} sem guia`] ??= []).push(none)
      const row = [photo.pic, want.pic, free.pic]
      const said = []
      for (const way of strengths) {
        const [strength, end = 1] = way.split('@').map(Number)
        const graph = make(c.ask, width, height, seed)
        if (!addGuide(graph, { kind, image, width, height, strength, end })) throw new Error('No guide.')
        const got = await shoot(graph, `${c.id}-${kind}-${way}.png`)
        const back = await map(kind, await upload(got.bytes, `frames_eval_${c.id}_${kind}_${way}.png`), `${c.id}-${kind}-${way}-mapa.png`)
        const score = alike(want.pic, back.pic)
        ;(scores[`${kind} ${way}`] ??= []).push(score)
        said.push(`${way}: ${score.toFixed(2)} (${got.seconds.toFixed(1)} s)`)
        row.push(got.pic)
      }
      rows.push(row)
      console.log(`${c.id} ${kind} | sem guia ${none.toFixed(2)} | ${said.join(' | ')} | mapa ${want.seconds.toFixed(1)} s, sem guia ${free.seconds.toFixed(1)} s`)
    }
    sheet(rows, path.join(out, `folha-${c.id}.png`))
  }
  console.log('\nmédias')
  for (const [k, v] of Object.entries(scores)) console.log(`${k}: ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)}`)
  writeFileSync(path.join(out, 'result.json'), JSON.stringify({ seed, strengths, scores }, null, 2))
  console.log(out)
} finally {
  for (const f of inputs) rmSync(path.join(data, 'input', f), { force: true, recursive: true, maxRetries: 10, retryDelay: 200 })
  await engine.stop()
}

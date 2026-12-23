// Mede no motor o produto nos quadros do Anúncio: um só, igual ao da foto. Cada plano com o produto sai em várias seeds, com o
// texto de antes e o de agora, e o modelo que vê confere cada quadro contra a foto. As folhas ficam em .verify/eval-product para
// olhar: a conferência é medida contra o que se vê nelas.
//
//   npm run eval:product [-- --n 6] [--film .verify/studios/ad.json] [--photo .verify/studios/produto.png]
//
// Precisa do app fechado, do FLUX.2 Klein e do modelo que vê.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { brainGraph, EYES } from '../src/engine/agent.mjs'
import { options, runGraph } from '../src/engine/client.mjs'
import { checkProductPrompt, checkProductSystem, filmSize, frameText, placeText, readProductCheck, stillPrompt } from '../src/engine/director.mjs'
import { EDIT_ENCODERS } from '../src/engine/edit.mjs'
import { imageSize } from '../src/engine/batch.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { pickBrain } from '../src/engine/textmodels.mjs'

const arg = (/** @type {string} */ k, /** @type {string} */ d) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d)
const n = Number(arg('--n', '6'))
const { plan } = JSON.parse(readFileSync(arg('--film', '.verify/studios/ad.json'), 'utf8'))
const photo = arg('--photo', '.verify/studios/produto.png')
const { data } = enginePaths(framesHome())
const settings = JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8'))
const vram = Number(settings.vramGb) || 0
const dir = path.join('.verify', 'eval-product')
mkdirSync(dir, { recursive: true })
const name = 'eval-product.png'
copyFileSync(photo, path.join(data, 'input', name))
const size = imageSize(readFileSync(photo))
if (!size) throw new Error('Not a picture.')
const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
const made = [path.join(data, 'input', name)]
try {
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  const encoder = EDIT_ENCODERS.map(e => have.find((/** @type {string} */ f) => path.basename(f) === e)).find(Boolean)
  const eyes = pickBrain(EYES, have, vram)
  if (!encoder || !eyes) throw new Error('FLUX.2 Klein or the vision model is missing.')
  const make = async (/** @type {any} */ graph, /** @type {string} */ to) => {
    const out = (await runGraph(engine.url, graph)).find((/** @type {any} */ o) => o.type === 'output')
    if (!out) throw new Error('The engine returned nothing.')
    made.push(path.join(data, 'output', out.filename))
    copyFileSync(path.join(data, 'output', out.filename), path.join(dir, to))
    return out.filename
  }
  const [width, height] = filmSize('9:16')
  const texts = { before: (/** @type {string} */ t) => t.replace(/ There is exactly one product[^.]*\./, ''), now: (/** @type {string} */ t) => t }
  /** @type {any[]} */
  const rows = []
  const place = plan.places[0]
  const sheet = await make(stillPrompt({ text: placeText(place, plan.look), encoder, seed: 7000, width, height, refs: [] }), 'place.png')
  const refs = [{ image: name, ...size, kind: /** @type {const} */ ('product') }, { image: `${sheet} [output]`, width, height, kind: /** @type {const} */ ('style') }]
  for (const [i, shot] of plan.shots.entries()) {
    if (!shot.product) continue
    for (const [kind, change] of Object.entries(texts))
      for (let k = 0; k < n; k++) rows.push({ kind, shot: i, k, file: await make(stillPrompt({ text: change(frameText(plan, shot, false, true)), encoder, seed: 9000 + k, width, height, refs }), `${kind}-${i}-${k}.png`) })
  }
  // Controle: um só, mas outro produto. A conferência tem de reprovar todos.
  const others = ['a tall clear glass bottle with a silver flat cap and a blue label that says "NORA"', 'an amber glass bottle with a flat gold screw cap and a white label that says "LUMA"', 'a round white cream jar with a wooden lid']
  const last = plan.shots.findLastIndex((/** @type {any} */ x) => x.product)
  for (const [k, product] of others.entries()) rows.push({ kind: 'other', shot: last, k, file: await make(stillPrompt({ text: frameText({ ...plan, product }, { ...plan.shots[last], action: 'The product stands alone on the table' }, false, true), encoder, seed: 9100 + k, width, height, refs: refs.slice(1) }), `other-${last}-${k}.png`) })
  for (const r of rows) {
    /** @type {unknown} */
    let answer
    const images = [{ file: name, folder: /** @type {const} */ ('input'), mp: 0.5 }, { file: r.file, mp: 0.5 }]
    await runGraph(engine.url, brainGraph(eyes.name, eyes.type, checkProductSystem, checkProductPrompt, { images, max: 120 }), undefined, undefined, undefined, undefined, { onOutputs: (/** @type {any} */ o) => (answer = o.out?.text?.[0]) })
    r.read = readProductCheck(answer)
    console.log(`${r.kind} ${r.shot}-${r.k}: ${r.read ? (r.read.ok ? 'ok' : `off, ${r.read.why}`) : `unread ${answer}`}`)
  }
  for (const kind of [...Object.keys(texts), 'other']) console.log(`${kind}: ${rows.filter(r => r.kind === kind && r.read?.ok).length}/${rows.filter(r => r.kind === kind).length} accepted by the check`)
  writeFileSync(path.join(dir, 'result.json'), JSON.stringify(rows, null, 1))
} finally {
  await engine.stop()
  for (const f of made) rmSync(f, { force: true })
}

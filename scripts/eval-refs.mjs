// @ts-check
// A quarta foto das Referências estraga as outras três? Quatro pedidos, cada um com as três primeiras fotos e com as quatro, nas mesmas
// seeds. As fotos são feitas na hora no próprio Klein. Quem conta é quem olha a página em .verify/eval-refs/<rodada>: em cada imagem,
// cada foto cumprida (a mesma pessoa, o mesmo produto, o mesmo estilo), rostos trocados ou misturados entre si, e o tempo.
// Metas para entrar: 80% das fotos cumpridas com quatro, no máximo 10 pontos abaixo de com três, e nenhum rosto misturado a mais.
// Uso: npm run eval:refs [-- --seeds 3] [--n 4]. Precisa do app fechado e do Klein.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { options, runGraph } from '../src/engine/client.mjs'
import { stillPrompt } from '../src/engine/director.mjs'
import { EDIT_ENCODERS } from '../src/engine/edit.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { referencePrompt } from '../src/engine/reference.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'

const arg = (/** @type {string} */ k, /** @type {number} */ or) => (process.argv.includes(k) ? Number(process.argv[process.argv.indexOf(k) + 1]) : or)
const portrait = (/** @type {string} */ who) => `Casual phone photo of ${who}, head and shoulders, looking at the camera, daylight, plain wall behind.`
const item = (/** @type {string} */ what) => `Product photo of ${what}, whole, sharp, centered on a plain light gray background.`
/** @type {Record<string, [import('../src/engine/reference.mjs').RefKind, string]>} */
const PHOTOS = {
  man: ['character', portrait('a man in his fifties with a gray mustache, round glasses and a green sweater')],
  woman: ['character', portrait('a woman in her twenties with curly red hair, freckles and a denim jacket')],
  boy: ['character', portrait('a teenage boy with dark brown skin, short twists and an orange hoodie')],
  mug: ['product', item('a square matte black mug with a thick copper handle')],
  bag: ['product', item('a small yellow leather backpack with two round silver buckles')],
  lamp: ['product', item('a mushroom-shaped glass table lamp, milky white with a red base')],
  night: ['style', 'A rainy neon-lit city street at night, pink and teal reflections, heavy film grain, cinematic.'],
  paper: ['style', 'A quiet village painted in soft watercolor on rough paper, pale washes, visible brush edges.'],
}
/** Três fotos e a quarta. @type {[string, string[]][]} */
const CASES = [
  ['the man and the woman sit at a cafe table and the black mug stands between them', ['man', 'woman', 'mug', 'night']],
  ['the woman walks through a train station with the yellow backpack on her shoulder, and the teenage boy walks beside her', ['woman', 'bag', 'night', 'boy']],
  ['the man, the woman and the teenage boy laugh together on a park bench, and the yellow backpack is on the grass in front of them', ['man', 'woman', 'boy', 'bag']],
  ['the teenage boy reads at a wooden desk with the mushroom lamp switched on and the black mug next to it', ['boy', 'lamp', 'mug', 'paper']],
]
const home = framesHome()
const { data } = enginePaths(home)
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const run = path.join('.verify', 'eval-refs', new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-'))
mkdirSync(run, { recursive: true })
const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** @type {string[]} */
const made = []
/** @type {any[]} */
const rows = []
const page = []
try {
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  const encoder = EDIT_ENCODERS.map(e => have.find((/** @type {string} */ f) => path.basename(f) === e)).find(Boolean)
  if (!encoder) throw new Error('No FLUX.2 Klein text encoder.')
  const draw = async (/** @type {any} */ graph, /** @type {string} */ to) => {
    const t = Date.now()
    const out = (await runGraph(engine.url, graph)).find(o => o.type === 'output' && !o.subfolder)
    if (!out) throw new Error('The engine returned nothing.')
    const seconds = (Date.now() - t) / 1000
    made.push(path.join(data, 'output', out.filename))
    copyFileSync(path.join(data, 'output', out.filename), path.join(run, to))
    return { image: `${out.filename} [output]`, seconds }
  }
  const cases = CASES.slice(0, arg('--n', CASES.length))
  /** @type {Record<string, any>} */
  const refs = {}
  for (const [i, name] of [...new Set(cases.flatMap(c => c[1]))].entries()) {
    const [kind, text] = PHOTOS[name]
    refs[name] = { image: (await draw(stillPrompt({ text, encoder, seed: 8800 + i, width: 1024, height: 1024, refs: [] }), `photo-${name}.png`)).image, kind, width: 1024, height: 1024 }
  }
  for (const [n, [ask, names]] of cases.entries())
    for (let seed = 1; seed <= arg('--seeds', 3); seed++) {
      const files = []
      for (const count of [3, 4]) {
        const to = `${n}-s${seed}-${count}.png`
        const { seconds } = await draw(referencePrompt({ refs: names.slice(0, count).map(k => refs[k]), encoder, text: ask, seed: 900 + n * 10 + seed, width: 1216, height: 832 }), to)
        files.push([to, seconds])
        rows.push({ ask, refs: names.slice(0, count), seed, file: to, seconds })
        console.log(`${to} ${seconds.toFixed(1)} s`)
      }
      page.push(`<h3>${ask}, seed ${seed}</h3><div>${names.map(k => `<figure><img class="small" src="photo-${k}.png"><figcaption>${k}</figcaption></figure>`).join('')}</div><div>${files.map(([f, s]) => `<figure><img src="${f}"><figcaption>${f}, ${Number(s).toFixed(1)} s</figcaption></figure>`).join('')}</div>`)
    }
} finally {
  writeFileSync(path.join(run, 'result.json'), JSON.stringify(rows, null, 1))
  writeFileSync(path.join(run, 'index.html'), `<!doctype html><meta charset="utf-8"><title>eval:refs</title><style>body{font:14px system-ui;background:#111;color:#eee;margin:24px}div{display:flex;gap:8px}figure{margin:0}img{height:460px}img.small{height:160px}</style>${page.join('')}`)
  await engine.stop()
  for (const f of made) rmSync(f, { force: true })
  console.log(`result: ${run}`)
}

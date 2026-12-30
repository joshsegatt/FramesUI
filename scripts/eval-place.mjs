// @ts-check
// Trocar o lugar de um vídeo (src/engine/place.mjs, Bernini-R) com o pedido que o app manda, que não sabe o que há na cena? Três vídeos feitos
// aqui (Klein e Wan 2.2 5B), um em pé e dois deitados, cada um levado a outro lugar em duas seeds. Quem conta é quem olha a página em
// .verify/eval-place/<rodada>, com o vídeo de antes ao lado.
// Metas, decididas antes de ver: nos mesmos 5 de 6, o lugar pedido; a mesma pessoa, a roupa, o que ela segura e o movimento; nada derretido, em
// dobro nem piscando. E até 300 s por vídeo, fora o primeiro, que abre o modelo.
// Com --preview <rodada>: uma prévia mostra o que o vídeo inteiro vai ser? Dois jeitos (PREVIEWS), com os vídeos de antes, os lugares e as seeds
// daquela rodada, e o vídeo inteiro dela ao lado. Metas de cada jeito, decididas antes de ver: em 5 de 6 a prévia mostra o mesmo lugar do vídeo
// inteiro e bastaria para decidir; e até 90 s, fora a primeira, que abre o modelo. Passando os dois, fica o mais rápido.
// Uso: npm run eval:place [-- --n 3] [--seeds 2]. Precisa do app fechado, do Klein, do Wan 2.2 5B e dos arquivos do Bernini-R (39 GB, em Modelos).
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { options, runGraph } from '../src/engine/client.mjs'
import { stillPrompt } from '../src/engine/director.mjs'
import { EDIT_ENCODERS } from '../src/engine/edit.mjs'
import { cardKinds, readyTemplate } from '../src/engine/image.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { mp4Info } from '../src/engine/mp4.mjs'
import { PLACE_TEMPLATE, placePrompt } from '../src/engine/place.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { VIDEO_TEMPLATE, videoPrompt } from '../src/engine/video.mjs'

const arg = (/** @type {string} */ k, /** @type {number} */ or) => (process.argv.includes(k) ? Number(process.argv[process.argv.indexOf(k) + 1]) : or)
/** O vídeo de antes e o lugar novo, escrito como uma pessoa escreveria. @type {{ name: string, wide: boolean, scene: string, move: string, place: string }[]} */
const CASES = [
  { name: 'rua', wide: false, scene: 'a young woman with a short brown bob, a plain gray hoodie and blue jeans, holding a white paper coffee cup in her right hand, on a sidewalk of a quiet city street in daylight, seen from the knees up', move: 'The woman walks slowly toward the camera, smiles and takes a sip from the cup.', place: 'a snowy pine forest at dusk, snow on the ground' },
  { name: 'violao', wide: true, scene: 'a man of about thirty-five with curly black hair and a red checked shirt, sitting on a wooden chair and holding an acoustic guitar, in a bedroom with a window in daylight, whole body in the picture', move: 'The man plays the guitar, nods to the rhythm and looks up.', place: 'an old train station platform on a sunny morning' },
  { name: 'parque', wide: true, scene: 'a woman of about fifty with a gray ponytail, a yellow windbreaker and black leggings, standing on a path of a green park in daylight, seen from the waist up', move: 'The woman stretches both arms above her head and lowers them again.', place: 'the top of a mountain above the clouds' },
]
/** As prévias: menos quadros no tamanho inteiro, ou todos na metade do tamanho. @type {{ name: string, frames: number, size?: [number, number] }[]} */
const PREVIEWS = [
  { name: 'curta', frames: 17 },
  { name: 'pequena', frames: Infinity, size: [432, 240] },
]
const from = process.argv.includes('--preview') ? path.join('.verify', 'eval-place', path.basename(process.argv[process.argv.indexOf('--preview') + 1])) : null
const home = framesHome()
const { data, engine: dir } = enginePaths(home)
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const has = (/** @type {string} */ folder, /** @type {string} */ file) => existsSync(path.join(data, 'models', folder, file))
const ready = (/** @type {string} */ name) => readyTemplate(name, JSON.parse(readFileSync(path.join(dir, '.venv', 'Lib', 'site-packages', 'comfyui_workflow_templates_json', 'templates', `${name}.json`), 'utf8')), has, cardKinds(settings.gpu ?? '', vram))
const run = path.join('.verify', from ? 'eval-place-preview' : 'eval-place', new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-'))
const cases = CASES.slice(0, arg('--n', CASES.length))
const seeds = Array.from({ length: arg('--seeds', 2) }, (_, i) => i + 1)
const missing = from ? cases.flatMap(c => [`${c.name}-antes.mp4`, ...seeds.map(s => `${c.name}-s${s}.mp4`)]).filter(f => !existsSync(path.join(from, f))) : []
if (missing.length) throw new Error(`${from}: no ${missing.join(', ')}`)
mkdirSync(run, { recursive: true })
const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** @type {string[]} */
const made = []
/** @type {any[]} */
const rows = []
/** @type {string[]} */
const page = []
try {
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  const encoder = EDIT_ENCODERS.map(e => have.find((/** @type {string} */ f) => path.basename(f) === e)).find(Boolean)
  if (!encoder && !from) throw new Error('No FLUX.2 Klein text encoder.')
  const info = await (await fetch(`${engine.url}/object_info`)).json()
  const make = async (/** @type {any} */ graph, /** @type {string} */ to) => {
    const t = Date.now()
    const out = (await runGraph(engine.url, graph)).find(o => o.type === 'output' && !o.subfolder)
    if (!out) throw new Error('The engine returned nothing.')
    made.push(path.join(data, 'output', out.filename))
    copyFileSync(path.join(data, 'output', out.filename), path.join(run, to))
    const seconds = (Date.now() - t) / 1000
    console.log(`${to} ${seconds.toFixed(0)} s`)
    return { file: `${out.filename} [output]`, seconds }
  }
  // Todas as fotos, depois os vídeos de antes, depois as trocas: um modelo carregado por vez.
  /** @type {Record<string, string>} */
  const at = {}
  if (from) {
    const change = ready(PLACE_TEMPLATE)
    for (const c of cases) {
      at[c.name] = `eval_place_${process.pid}_${c.name}.mp4`
      made.push(path.join(data, 'input', at[c.name]))
      copyFileSync(path.join(from, `${c.name}-antes.mp4`), path.join(data, 'input', at[c.name]))
      for (const s of seeds) copyFileSync(path.join(from, `${c.name}-s${s}.mp4`), path.join(run, `${c.name}-s${s}-inteiro.mp4`))
    }
    for (const p of PREVIEWS)
      for (const [i, c] of cases.entries()) {
        const before = mp4Info(readFileSync(path.join(data, 'input', at[c.name])))
        if (!before?.frames) throw new Error(`${c.name}: no frames in the first video.`)
        for (const s of seeds) {
          const { prompt } = placePrompt(change, info, { video: at[c.name], wide: c.wide, frames: Math.min(before.frames, p.frames), rate: before.frames / before.picture, text: c.place, seed: 7300 + i * 10 + s })
          const guide = Object.values(prompt).find(n => n.class_type === 'BerniniConditioning')
          if (p.size) [guide.inputs.width, guide.inputs.height] = c.wide ? p.size : [p.size[1], p.size[0]]
          const to = `${c.name}-s${s}-${p.name}.mp4`
          rows.push({ case: c.name, seed: s, preview: p.name, file: to, seconds: (await make(prompt, to)).seconds })
        }
      }
    for (const c of cases) for (const s of seeds) page.push(`<h3>${c.name} ${s}: ${c.place}</h3><div>${[...PREVIEWS.map(p => p.name), 'inteiro'].map(n => `<figure><video src="${c.name}-s${s}-${n}.mp4" muted loop autoplay controls></video><figcaption>${n}</figcaption></figure>`).join('')}</div>`)
  } else {
    for (const [i, c] of cases.entries()) at[c.name] = (await make(stillPrompt({ text: `Photo of ${c.scene}. Exactly one person in the picture. Natural light, realistic.`, encoder: /** @type {string} */ (encoder), seed: 7100 + i, width: c.wide ? 1280 : 704, height: c.wide ? 704 : 1280, refs: [] }), `${c.name}.png`)).file
    const film = ready(VIDEO_TEMPLATE)
    for (const [i, c] of cases.entries()) at[c.name] = (await make(videoPrompt(film, info, { prompt: `${c.move} The camera does not move.`, format: c.wide ? '16:9' : '9:16', quality: 'full', seconds: 3, seed: 7200 + i, image: at[c.name] }).prompt, `${c.name}-antes.mp4`)).file
    const change = ready(PLACE_TEMPLATE)
    for (const [i, c] of cases.entries()) {
      const before = mp4Info(readFileSync(path.join(run, `${c.name}-antes.mp4`)))
      if (!before?.frames) throw new Error(`${c.name}: no frames in the first video.`)
      const files = [`${c.name}-antes.mp4`]
      for (const s of seeds) {
        const to = `${c.name}-s${s}.mp4`
        const { seconds } = await make(placePrompt(change, info, { video: at[c.name], wide: c.wide, frames: before.frames, rate: before.frames / before.picture, text: c.place, seed: 7300 + i * 10 + s }).prompt, to)
        files.push(to)
        rows.push({ case: c.name, seed: s, file: to, seconds })
      }
      page.push(`<h3>${c.name}: ${c.place}</h3><div>${files.map(f => `<figure><video src="${f}" muted loop autoplay controls></video><figcaption>${f}</figcaption></figure>`).join('')}</div>`)
    }
  }
} finally {
  writeFileSync(path.join(run, 'result.json'), JSON.stringify(rows, null, 1))
  writeFileSync(path.join(run, 'index.html'), `<!doctype html><meta charset="utf-8"><title>eval:place</title><style>body{font:14px system-ui;background:#111;color:#eee;margin:24px}div{display:flex;gap:12px;flex-wrap:wrap}figure{margin:0}video{height:420px;max-width:100%}</style>${page.join('\n')}`)
  await engine.stop()
  for (const f of made) rmSync(f, { force: true })
  console.log(`result: ${run}`)
}

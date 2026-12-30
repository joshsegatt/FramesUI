// @ts-check
// Mudar uma coisa num vídeo e guardar o resto: a roupa (com a foto dela), o lugar (só escrito) e um objeto (com a foto dele). Modelo: o
// Bernini-R (ByteDance, Apache-2.0), pelo fluxo pronto do motor. Três vídeos feitos aqui (Klein e Wan 2.2 5B), as três mudanças em cada um, em
// duas seeds: 18 vídeos. Quem conta é quem olha a página em .verify/eval-remake/<rodada>, com o vídeo de antes ao lado.
// Regras, decididas antes de ver qualquer resultado, para cada mudança sozinha (6 vídeos). Entra a que tiver, nos mesmos 5 de 6:
//   1. a mudança pedida, e igual à foto quando há foto; 2. o resto como era: o mesmo rosto, o mesmo movimento e, se a mudança não é o lugar,
//   o mesmo lugar; 3. nada derretido, em dobro nem piscando. E no máximo 300 s por vídeo de 3 s, sem falta de memória.
// Uso: node scripts/eval-remake.mjs [--only roupa,lugar,objeto] [--seeds 2] [--n 3]. Precisa do app fechado, do Klein, do Wan 2.2 5B e dos arquivos
// do Bernini-R (nenhum entra sozinho: a falta aparece no começo). Com --dry, só monta os pedidos num motor sem placa.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { options, runGraph } from '../src/engine/client.mjs'
import { stillPrompt } from '../src/engine/director.mjs'
import { EDIT_ENCODERS } from '../src/engine/edit.mjs'
import { cardKinds, prune, readyTemplate } from '../src/engine/image.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { mp4Info } from '../src/engine/mp4.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { VIDEO_TEMPLATE, videoPrompt } from '../src/engine/video.mjs'
import { importFlow } from '../src/renderer/flow/import.mjs'
import { parseCatalog, toPrompt } from '../src/renderer/flow/graph.mjs'

const TEMPLATE = 'video_bernini_r_video_editing'
/** A frase de cada tarefa, a que o modelo aprendeu (as do fluxo pronto). */
const TASK = { photo: 'You are a helpful assistant specialized in video editing with reference.', text: 'You are a helpful assistant specialized in video editing.' }
const KEEP = 'Keep the same person, the same face and hair, the same movement and the same camera.'

/** O vídeo de antes, e as três mudanças. ref: o que a foto mostra, sozinho num fundo liso. */
const CASES = [
  {
    name: 'rua',
    scene: 'a young woman with a short brown bob, a plain gray hoodie and blue jeans, holding a white paper coffee cup in her right hand, on a sidewalk of a quiet city street in daylight, seen from the knees up',
    move: 'The woman walks slowly toward the camera, smiles and takes a sip from the cup.',
    roupa: { ref: 'a mustard yellow leather jacket with black buttons and a wide collar', text: 'Replace the gray hoodie of the woman with the mustard yellow leather jacket of the reference image. Keep the cup and the street unchanged.' },
    lugar: { text: 'Replace the city street around the woman with a snowy pine forest at dusk, snow on the ground and soft blue light. Keep her clothes and the cup unchanged.' },
    objeto: { ref: 'a red enamel camping mug with a white rim', text: 'Replace the white paper cup in the hand of the woman with the red enamel mug of the reference image. Keep her clothes and the street unchanged.' },
  },
  {
    name: 'oficina',
    scene: 'a bearded man of about forty in a white t-shirt and a brown apron, holding a wooden hammer in both hands, behind a workbench in a carpentry workshop, seen from the waist up',
    move: 'The man lifts the hammer, looks at it from both sides and lowers it onto the workbench.',
    roupa: { ref: 'a green and black checked flannel shirt with long sleeves', text: 'Replace the white t-shirt and the apron of the man with the green and black checked flannel shirt of the reference image. Keep the hammer and the workshop unchanged.' },
    lugar: { text: 'Replace the carpentry workshop around the man with a bright greenhouse full of tropical plants. Keep his clothes, the hammer and the workbench unchanged.' },
    objeto: { ref: 'a blue ceramic teapot with a curved spout', text: 'Replace the wooden hammer in the hands of the man with the blue ceramic teapot of the reference image. Keep his clothes and the workshop unchanged.' },
  },
  {
    name: 'sala',
    scene: 'an old woman with long white hair and a dark blue dress, sitting on a beige sofa with a closed green book on her lap, in a living room with a lamp, whole body in the picture',
    move: 'The woman opens the book, turns a page and raises her head.',
    roupa: { ref: 'a long bright red wool coat with gold buttons', text: 'Replace the dark blue dress of the woman with the long bright red wool coat of the reference image. Keep the book, the sofa and the room unchanged.' },
    lugar: { text: 'Replace the living room behind the sofa with a sandy beach at sunset with the sea behind. Keep the woman, her dress, the book and the sofa unchanged.' },
    objeto: { ref: 'a small brown teddy bear with a striped scarf', text: 'Replace the green book in the hands of the woman with the brown teddy bear of the reference image. Keep her dress, the sofa and the room unchanged.' },
  },
]
const CHANGES = /** @type {const} */ (['roupa', 'lugar', 'objeto'])

/**
 * O pedido ao motor: o fluxo pronto com o vídeo, a foto (se há), o texto e a seed desta vez.
 * @param {any} template @param {Record<string, any>} info
 * @param {{ video: string, ref?: string, text: string, seed: number, frames: number, width: number, height: number }} p
 */
function remakePrompt(template, info, p) {
  const catalog = parseCatalog(info)
  const { nodes, edges } = importFlow(template, catalog)
  const { prompt, errors } = toPrompt(nodes, edges, catalog)
  if (Object.keys(errors).length) throw new Error(`The workflow changed: ${JSON.stringify(errors)}`)
  const all = (/** @type {string} */ type) => Object.entries(prompt).filter(([, n]) => n.class_type === type)
  const [, guide] = all('BerniniConditioning')[0]
  for (const k of Object.keys(guide.inputs)) if (/^reference_/.test(k)) delete guide.inputs[k]
  Object.assign(guide.inputs, { width: p.width, height: p.height, length: p.frames })
  if (p.ref) {
    prompt.ref = { class_type: 'LoadImage', inputs: { image: p.ref } }
    guide.inputs['reference_images.reference_image_0'] = ['ref', 0]
  }
  prompt[/** @type {[string, number]} */ (guide.inputs.positive)[0]].inputs.text = `${p.ref ? TASK.photo : TASK.text} ${p.text} ${KEEP}`
  all('LoadVideo')[0][1].inputs.file = p.video
  // O primeiro amostrador é o que põe o ruído.
  const noisy = all('SamplerCustom').find(([, n]) => n.inputs.add_noise)
  if (!noisy) throw new Error('No sampler adds the noise.')
  noisy[1].inputs.noise_seed = p.seed
  const save = all('SaveVideo')[0]
  save[1].inputs.filename_prefix = 'Frames_remake'
  return prune(prompt, [save[0]])
}

const arg = (/** @type {string} */ k, /** @type {string} */ or) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : or)
const dry = process.argv.includes('--dry')
const only = arg('--only', CHANGES.join()).split(',')
const home = framesHome()
const { data, engine: dir } = enginePaths(home)
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const has = (/** @type {string} */ folder, /** @type {string} */ file) => existsSync(path.join(data, 'models', folder, file))
const ready = (/** @type {string} */ name) => readyTemplate(name, JSON.parse(readFileSync(path.join(dir, '.venv', 'Lib', 'site-packages', 'comfyui_workflow_templates_json', 'templates', `${name}.json`), 'utf8')), has, cardKinds(settings.gpu ?? '', vram))
const run = path.join('.verify', 'eval-remake', new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-'))
mkdirSync(run, { recursive: true })
const engine = await startEngine({ log: () => {}, extraArgs: dry ? ['--cpu'] : memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** @type {string[]} */
const made = []
/** @type {any[]} */
const rows = []
/** @type {string[]} */
const page = []
try {
  const info = await (await fetch(`${engine.url}/object_info`)).json()
  const remake = ready(TEMPLATE)
  if (dry) {
    for (const ref of ['foto.png', undefined]) console.log(JSON.stringify(remakePrompt(remake, info, { video: 'v.mp4', ref, text: 'Change it.', seed: 1, frames: 73, width: 480, height: 864 }), null, 1))
  } else {
    const encoder = (await options(engine.url, 'CLIPLoader', 'clip_name')).find((/** @type {string} */ f) => EDIT_ENCODERS.includes(path.basename(f)))
    if (!encoder) throw new Error('No FLUX.2 Klein text encoder.')
    const film = ready(VIDEO_TEMPLATE)
    const sample = remakePrompt(remake, info, { video: 'v.mp4', text: 'x', seed: 1, frames: 73, width: 480, height: 864 })
    const files = Object.values(sample).flatMap(n => /** @type {[string, string][]} */ ([['UNETLoader', 'unet_name'], ['CLIPLoader', 'clip_name'], ['VAELoader', 'vae_name'], ['LoraLoaderModelOnly', 'lora_name']]).filter(([t]) => t === n.class_type).map(([t, k]) => [t, k, String(n.inputs[k])]))
    const missing = []
    for (const [t, k, f] of files) if (!(await options(engine.url, t, k)).some((/** @type {string} */ x) => path.basename(x) === path.basename(f))) missing.push(f)
    if (missing.length) throw new Error(`Missing: ${[...new Set(missing)].join(', ')}`)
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
    const cases = CASES.slice(0, Number(arg('--n', '3')))
    // Todas as imagens, depois os vídeos de antes, depois as mudanças: um modelo carregado por vez.
    /** @type {Record<string, string>} */
    const at = {}
    for (const [i, c] of cases.entries()) {
      at[c.name] = (await make(stillPrompt({ text: `Photo of ${c.scene}. Exactly one person in the picture. Natural light, realistic.`, encoder, seed: 7100 + i, width: 704, height: 1280, refs: [] }), `${c.name}.png`)).file
      for (const k of /** @type {const} */ (['roupa', 'objeto'])) at[`${c.name}-${k}`] = (await make(stillPrompt({ text: `Product photo of ${c[k].ref}, alone on a plain light gray background, whole object in the picture, soft light. No person.`, encoder, seed: 7150 + i, width: 832, height: 832, refs: [] }), `${c.name}-${k}.png`)).file
    }
    for (const [i, c] of cases.entries()) at[`${c.name}-video`] = (await make(videoPrompt(film, info, { prompt: `${c.move} The camera does not move.`, format: '9:16', quality: 'full', seconds: 3, seed: 7200 + i, image: at[c.name] }).prompt, `${c.name}-antes.mp4`)).file
    for (const [i, c] of cases.entries())
      for (const k of CHANGES.filter(k => only.includes(k))) {
        const shown = []
        for (let s = 1; s <= Number(arg('--seeds', '2')); s++) {
          const frames = Math.min(81, Math.floor(((mp4Info(readFileSync(path.join(run, `${c.name}-antes.mp4`)))?.frames ?? 73) - 1) / 4) * 4 + 1)
          const to = `${c.name}-${k}-s${s}.mp4`
          const { seconds } = await make(remakePrompt(remake, info, { video: at[`${c.name}-video`], ref: at[`${c.name}-${k}`], text: c[k].text, seed: 7300 + i * 10 + s, frames, width: 480, height: 864 }), to)
          shown.push(to)
          rows.push({ case: c.name, change: k, seed: s, file: to, seconds })
        }
        page.push(`<h3>${c.name}, ${k}</h3><p>${c[k].text}</p><div>${k === 'lugar' ? '' : `<img src="${c.name}-${k}.png">`}${[`${c.name}-antes.mp4`, ...shown].map(f => `<figure><video src="${f}" muted loop autoplay controls></video><figcaption>${f}</figcaption></figure>`).join('')}</div>`)
      }
  }
} finally {
  writeFileSync(path.join(run, 'result.json'), JSON.stringify(rows, null, 1))
  writeFileSync(path.join(run, 'index.html'), `<!doctype html><meta charset="utf-8"><title>eval-remake</title><style>body{font:14px system-ui;background:#111;color:#eee;margin:24px}div{display:flex;gap:12px;flex-wrap:wrap}figure{margin:0}video,img{height:420px}</style>${page.join('\n')}`)
  await engine.stop()
  for (const f of made) rmSync(f, { force: true })
  console.log(`result: ${run}`)
}

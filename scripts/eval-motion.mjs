// @ts-check
// A pessoa da foto copia o movimento de um vídeo (src/engine/motion.mjs, Wan Animate 2 destilado)? Quatro movimentos, cada um filmado aqui
// com uma pessoa (Klein e Wan 2.2 5B), copiados por outra, de outra foto, em duas seeds. Quem conta é quem olha a página em
// .verify/eval-motion/<rodada>, o vídeo de origem ao lado de cada cópia: os mesmos gestos na mesma hora; a pessoa e a roupa da foto, e não
// as do vídeo; corpo inteiro sem braço ou mão a mais. O tempo e a memória saem no registro.
// Metas para entrar: 80% com o movimento certo e 80% com a pessoa certa. Abaixo de 60% numa delas, fica fora.
// Cada cópia sai com o texto que o app manda (curto: quem e onde) e com o do fluxo pronto (completo: também o que se faz no vídeo).
// Uso: npm run eval:motion [-- --n 4] [--seeds 2]. Precisa do app fechado, do Klein, do Wan 2.2 5B e dos arquivos do Wan Animate 2 (25 GB, em
// Modelos, pelo fluxo pronto "Wan Animate 2").
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { options, runGraph } from '../src/engine/client.mjs'
import { stillPrompt } from '../src/engine/director.mjs'
import { EDIT_ENCODERS } from '../src/engine/edit.mjs'
import { cardKinds, readyTemplate } from '../src/engine/image.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { MOTION_FRAMES, MOTION_TEMPLATE, motionPrompt } from '../src/engine/motion.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { VIDEO_TEMPLATE, videoPrompt } from '../src/engine/video.mjs'

const arg = (/** @type {string} */ k, /** @type {number} */ or) => (process.argv.includes(k) ? Number(process.argv[process.argv.indexOf(k) + 1]) : or)
const full = (/** @type {string} */ who, /** @type {string} */ place) => `Photo of ${who}, whole body from head to feet, standing and facing the camera, arms relaxed, in ${place}. Exactly one person in the picture.`
/** Quem se move no vídeo, o movimento, e quem o copia e onde. @type {{ name: string, from: string, move: string, who: string, place: string }[]} */
const CASES = [
  { name: 'aceno', from: 'a man in a gray tracksuit', move: 'raises the right arm high and waves it from side to side, then lowers it', who: 'an old woman with short white hair, a purple knitted sweater and a long black skirt', place: 'a sunny garden with rose bushes' },
  { name: 'danca', from: 'a woman in a black t-shirt and blue jeans', move: 'dances, swinging the hips and both arms from left to right', who: 'a bearded man in an orange raincoat and yellow rubber boots', place: 'a wooden pier by a gray sea' },
  { name: 'agacha', from: 'a man in a white t-shirt and black shorts', move: 'bends the knees into a deep squat and stands up again', who: 'a young woman with long red braids, a green dress and brown leather boots', place: 'a stone courtyard of a castle' },
  { name: 'soco', from: 'a woman in a red sports top and black leggings', move: 'throws two quick boxing punches at the air, left and then right', who: 'a robot with a round white head, blue glass eyes and copper joints', place: 'a neon-lit workshop at night' },
]
const home = framesHome()
const { data, engine: dir } = enginePaths(home)
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const has = (/** @type {string} */ folder, /** @type {string} */ file) => existsSync(path.join(data, 'models', folder, file))
const ready = (/** @type {string} */ name) => readyTemplate(name, JSON.parse(readFileSync(path.join(dir, '.venv', 'Lib', 'site-packages', 'comfyui_workflow_templates_json', 'templates', `${name}.json`), 'utf8')), has, cardKinds(settings.gpu ?? '', vram))
const run = path.join('.verify', 'eval-motion', new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-'))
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
  const info = await (await fetch(`${engine.url}/object_info`)).json()
  const film = ready(VIDEO_TEMPLATE)
  const copy = ready(MOTION_TEMPLATE)
  const make = async (/** @type {any} */ graph, /** @type {string} */ to) => {
    const t = Date.now()
    const out = (await runGraph(engine.url, graph)).find(o => o.type === 'output' && !o.subfolder)
    if (!out) throw new Error('The engine returned nothing.')
    made.push(path.join(data, 'output', out.filename))
    copyFileSync(path.join(data, 'output', out.filename), path.join(run, to))
    console.log(`${to} ${((Date.now() - t) / 1000).toFixed(0)} s`)
    return { file: `${out.filename} [output]`, seconds: (Date.now() - t) / 1000 }
  }
  const cases = CASES.slice(0, arg('--n', CASES.length))
  // Todas as fotos, depois todos os vídeos de origem, depois as cópias: um modelo carregado por vez.
  /** @type {Record<string, string>} */
  const at = {}
  for (const [i, c] of cases.entries())
    for (const [part, who, place] of [['from', c.from, 'an empty gym with a plain gray wall'], ['who', c.who, c.place]])
      at[`${c.name}-${part}`] = (await make(stillPrompt({ text: full(who, place), encoder, seed: 6100 + i * 10 + part.length, width: 704, height: 1280, refs: [] }), `${c.name}-${part}.png`)).file
  for (const [i, c] of cases.entries())
    at[`${c.name}-video`] = (await make(videoPrompt(film, info, { prompt: `The person ${c.move}. The whole body stays in the picture. The camera does not move.`, format: '9:16', quality: 'full', seconds: 4, seed: 6200 + i, image: at[`${c.name}-from`] }).prompt, `${c.name}-video.mp4`)).file
  for (const [i, c] of cases.entries()) {
    const files = []
    for (let k = 1; k <= arg('--seeds', 2); k++) for (const mode of ['curto', 'completo']) {
      const words = mode === 'curto' ? { text: `${c.who}, in ${c.place}` } : { text: `Character appearance description: ${c.who}\nBackground description: ${c.place}`, movement: `A person ${c.move}.` }
      const { prompt } = motionPrompt(copy, info, { image: at[`${c.name}-who`], video: at[`${c.name}-video`], frames: MOTION_FRAMES, rate: 24, ...words, seed: 6300 + i * 10 + k })
      const to = `${c.name}-s${k}-${mode}.mp4`
      const { seconds } = await make(prompt, to)
      files.push(to)
      rows.push({ ...c, seed: k, mode, file: to, seconds })
    }
    page.push(`<h3>${c.name}: ${c.move}</h3><div><img src="${c.name}-who.png">${[`${c.name}-video.mp4`, ...files].map(f => `<figure><video src="${f}" muted loop controls></video><figcaption>${f}</figcaption></figure>`).join('')}</div>`)
  }
} finally {
  writeFileSync(path.join(run, 'result.json'), JSON.stringify(rows, null, 1))
  writeFileSync(path.join(run, 'index.html'), `<!doctype html><meta charset="utf-8"><title>eval:motion</title><style>body{font:14px system-ui;background:#111;color:#eee;margin:24px}div{display:flex;gap:8px}figure{margin:0}img,video{height:460px}</style><p><button onclick="document.querySelectorAll('video').forEach(v=>{v.currentTime=0;v.play()})">Tocar todos juntos</button></p>${page.join('')}`)
  await engine.stop()
  for (const f of made) rmSync(f, { force: true })
  console.log(`result: ${run}`)
}

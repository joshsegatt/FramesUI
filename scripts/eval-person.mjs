// @ts-check
// A pessoa da foto continua sendo ela na folha e no filme (src/engine/person.mjs)? Doze retratos variados, feitos no Z-Image Turbo (outro modelo
// que não o dos filmes), ou as fotos de uma pasta, de quem autorizou. Para cada um: o modelo que vê escreve a ficha; a folha sai em duas seeds;
// e, com cada folha, um plano médio e um fechado do filme. --modes: só com a folha (sheet), com a foto inteira (both) ou com a cabeça
// recortada dela (face, o padrão). Em 2026-12-28, pessoa e roupa certas nos fechados: sheet 7 e 20 de 24, both 22 e 5 de 24.
// Quem diz se é a mesma pessoa é quem olha a página em .verify/eval-person/<rodada>. Meta: 85% dos quadros; abaixo de 70%, não entra.
// Uso: npm run eval:person [-- --photos <pasta>] [--n 12] [--seeds 2] [--read, só as fichas]. Precisa do app fechado, do Klein, do modelo que vê e do Z-Image Turbo.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { brainGraph, EYES } from '../src/engine/agent.mjs'
import { imageSize } from '../src/engine/batch.mjs'
import { options, runGraph } from '../src/engine/client.mjs'
import { castText, filmSize, frameText, SHEET_SIZE, stillPrompt } from '../src/engine/director.mjs'
import { EDIT_ENCODERS } from '../src/engine/edit.mjs'
import { cardKinds, imagePrompt, readyTemplate } from '../src/engine/image.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { FACE_PROMPT, faceSystem, HEAD_PROMPT, headSystem, personPrompt, personSystem, readFace, readHead, readPerson, readWorn, withWorn, WORN_PROMPT, wornSystem } from '../src/engine/person.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { pickBrain } from '../src/engine/textmodels.mjs'

const arg = (/** @type {string} */ k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : undefined)
const PEOPLE = [
  'a Brazilian man in his thirties with curly dark hair and a short beard', 'a Nigerian woman in her twenties with long braids', 'a Japanese man in his sixties with gray hair and glasses',
  'a Swedish woman in her forties with straight blond hair and freckles', 'an Indian woman in her fifties with black hair in a bun', 'a bald Black man in his forties with a gray goatee',
  'a Korean woman in her thirties with a short black bob', 'an Irish man in his twenties with red hair and freckles', 'an Italian woman in her seventies with short white curls',
  'a Mexican man in his fifties with a thick mustache', 'a Turkish man in his thirties with a long nose and a shaved head', 'a French woman in her twenties with a round face and wavy brown hair',
]
const home = framesHome()
const { data, engine: engineDir } = enginePaths(home)
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const run = path.join('.verify', 'eval-person', new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-'))
mkdirSync(run, { recursive: true })
const n = Number(arg('--n') ?? PEOPLE.length)
const folder = arg('--photos')
const modes = (arg('--modes') ?? 'face').split(',')
const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** @type {string[]} */
const made = []
/** @type {any[]} */
const rows = []
try {
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  const encoder = EDIT_ENCODERS.map(e => have.find((/** @type {string} */ f) => path.basename(f) === e)).find(Boolean)
  const eyes = pickBrain(EYES, have, vram)
  if (!encoder || !eyes) throw new Error('FLUX.2 Klein or the model that sees is missing.')
  /** O arquivo sai da pasta de resultados e vai para a rodada. @param {any} graph @param {string} to */
  const draw = async (graph, to) => {
    const out = (await runGraph(engine.url, graph)).find((/** @type {any} */ o) => o.type === 'output' && !o.subfolder)
    if (!out) throw new Error('The engine returned nothing.')
    made.push(path.join(data, 'output', out.filename))
    copyFileSync(path.join(data, 'output', out.filename), path.join(run, to))
    return `${out.filename} [output]`
  }
  /** @type {string[]} */
  let photos
  if (folder) photos = readdirSync(folder).filter(f => /\.(png|jpe?g|webp)$/i.test(f)).slice(0, n).map((f, i) => (copyFileSync(path.join(folder, f), path.join(run, `${i}-photo${path.extname(f)}`)), `${i}-photo${path.extname(f)}`))
  else {
    // A versão do modelo que este PC tem, como o app escolhe: a compacta nas placas de até 16 GB.
    const TEMPLATE = (await options(engine.url, 'UNETLoader', 'unet_name')).some((/** @type {string} */ f) => /z_image_turbo_(int8|nvfp4)/.test(f)) ? 'image_z_image_turbo_int8' : 'image_z_image_turbo'
    const file = path.join(engineDir, '.venv', process.platform === 'win32' ? 'Lib' : 'lib/python3.13', 'site-packages', 'comfyui_workflow_templates_json', 'templates', `${TEMPLATE}.json`)
    const template = readyTemplate(TEMPLATE, JSON.parse(readFileSync(file, 'utf8')), (dir, f) => existsSync(path.join(data, 'models', dir, f)), cardKinds(settings.gpu ?? '', vram))
    const info = await (await fetch(`${engine.url}/object_info`)).json()
    photos = []
    for (const [i, who] of PEOPLE.slice(0, n).entries()) {
      await draw(imagePrompt(template, info, { prompt: `Casual phone photo of ${who}, head and shoulders, looking at the camera, daylight, plain street behind.`, width: 896, height: 1152, batch: 1, seed: 40 + i }).prompt, `${i}-photo.png`)
      photos.push(`${i}-photo.png`)
    }
  }
  const input = photos.map((f, i) => {
    const name = `eval-person-${i}${path.extname(f)}`
    copyFileSync(path.join(run, f), path.join(data, 'input', name))
    made.push(path.join(data, 'input', name))
    return name
  })
  // Todas as fichas antes dos desenhos: um modelo carregado por vez.
  const reads = []
  for (const name of input) {
    /** @type {unknown} */
    let answer
    await runGraph(engine.url, brainGraph(eyes.name, eyes.type, personSystem, personPrompt({ look: 'a lighthouse keeper' }), { images: [{ file: name, folder: 'input', mp: 1 }], max: 400 }), undefined, undefined, undefined, undefined, { onOutputs: o => (answer = o.out?.text?.[0]) })
    const read = readPerson(answer)
    if (read?.traits) {
      await runGraph(engine.url, brainGraph(eyes.name, eyes.type, faceSystem, FACE_PROMPT, { images: [{ file: name, folder: 'input', mp: 1 }], max: 80 }), undefined, undefined, undefined, undefined, { onOutputs: o => (answer = o.out?.text?.[0]) })
      console.log(`face ${name}: ${readFace(answer) ?? 'ok'} ${answer}`)
      await runGraph(engine.url, brainGraph(eyes.name, eyes.type, wornSystem, WORN_PROMPT, { images: [{ file: name, folder: 'input', mp: 1 }], max: 80 }), undefined, undefined, undefined, undefined, { onOutputs: o => (answer = o.out?.text?.[0]) })
      console.log(`worn ${name}: ${answer}`)
      read.traits = withWorn(read.traits, readWorn(answer))
    }
    console.log(`${name}: ${JSON.stringify(read) ?? 'unread'} ${read ? '' : answer}`)
    reads.push(read)
  }
  /** @type {ReturnType<typeof readHead>[]} */
  const heads = []
  for (const [i, name] of input.entries()) {
    const size = imageSize(readFileSync(path.join(run, photos[i])))
    /** @type {unknown} */
    let answer
    await runGraph(engine.url, brainGraph(eyes.name, eyes.type, headSystem, HEAD_PROMPT, { images: [{ file: name, folder: 'input', mp: 1 }], max: 80 }), undefined, undefined, undefined, undefined, { onOutputs: o => (answer = o.out?.text?.[0]) })
    const head = size && readHead(answer, size)
    console.log(`head ${name}: ${JSON.stringify(head)} ${head ? '' : answer}`)
    heads.push(head)
  }
  console.log(`read with ${path.basename(eyes.name)}: ${reads.filter(r => r && r.people === undefined).length}/${reads.length}`)
  const [w, h] = SHEET_SIZE
  const [width, height] = filmSize('9:16')
  const page = []
  for (const [i, read] of (process.argv.includes('--read') ? [] : reads).entries()) {
    if (!read || read.people !== undefined) {
      rows.push({ i, read })
      continue
    }
    const size = imageSize(readFileSync(path.join(run, photos[i])))
    if (!size) throw new Error(`Not a picture: ${photos[i]}`)
    const photo = { image: input[i], ...size, kind: /** @type {const} */ ('character') }
    const plan = /** @type {any} */ ({
      look: 'Cinematic film still, natural colors, soft film grain.',
      cast: [{ id: 'c1', name: 'Sam', look: read.look, traits: { ...read.traits, outfit: 'a yellow raincoat over a navy wool sweater', feet: 'black rubber boots' } }],
      places: [{ id: 'p1', name: 'Lighthouse', look: 'the gallery of an old white lighthouse above a gray sea, overcast afternoon' }],
      shots: [['medium', 'Sam grips the railing and looks out at the sea'], ['close', 'Sam turns toward the light and squints']].map(([s, action]) => ({ seconds: 4, size: s, camera: 'static', place: 'p1', cast: ['c1'], action, beat: '', after: 'cut', line: null })),
    })
    for (let seed = 1; seed <= Number(arg('--seeds') ?? 2); seed++) {
      const sheetFile = `${i}-s${seed}-sheet.png`
      const sheet = { image: await draw(stillPrompt({ text: castText(plan.cast[0], plan.look), encoder, seed: seed * 1000 + i, width: w, height: h, refs: [photo] }), sheetFile), width: w, height: h, kind: /** @type {const} */ ('character') }
      const files = [sheetFile]
      for (const [mode, refs] of /** @type {const} */ ([['sheet', [sheet]], ['both', [sheet, photo]], ['face', heads[i] ? [sheet, { ...photo, crop: heads[i] }] : []]]))
        for (const [k, shot] of modes.includes(mode) && refs.length ? plan.shots.entries() : []) {
          const to = `${i}-s${seed}-${mode}-${shot.size}.png`
          await draw(stillPrompt({ text: frameText(plan, shot, true), encoder, seed: seed * 100 + k, width, height, refs: [...refs] }), to)
          files.push(to)
        }
      rows.push({ i, seed, read, files })
      page.push(`<h3>${i}, seed ${seed}: ${read.look}</h3><div><img src="${photos[i]}">${files.map(f => `<figure><img src="${f}"><figcaption>${f}</figcaption></figure>`).join('')}</div>`)
      console.log(`${i} seed ${seed}`)
    }
  }
  writeFileSync(path.join(run, 'index.html'), `<!doctype html><meta charset="utf-8"><title>eval:person</title><style>body{font:14px system-ui;background:#111;color:#eee;margin:24px}div{display:flex;gap:6px;align-items:flex-start}img{height:300px}figure{margin:0}</style>${page.join('\n')}`)
} finally {
  writeFileSync(path.join(run, 'result.json'), JSON.stringify(rows, null, 1))
  await engine.stop()
  for (const f of made) rmSync(f, { force: true })
  console.log(`result: ${run}`)
}

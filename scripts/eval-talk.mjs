// Mede as falas do Drama curto no motor, sem o app (feche o FramesUI antes: a placa fica com este script). Cada fala de um filme vira o
// plano dela pelo mesmo pedido do app (soundText, LTX-2.3), e o vídeo é conferido em três coisas: a fala ouvida de volta pelo Gemma 4
// E4B (com a fala de outro plano de controle), letra queimada na imagem (o LTX às vezes põe uma legenda sem sentido), lida pelo modelo
// que vê em dois quadros, e o volume. Uma página de quadros por plano fica junto, para olhar.
// Uso: npm run eval:talk [-- --film .verify/studios/drama.json] [--seeds 1,2] [--shots 0,1] [--text now,before,loose,plain]
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { brainGraph, EYES } from '../src/engine/agent.mjs'
import { appPrompt, appSpec } from '../src/engine/app.mjs'
import { CAROUSEL_VIDEO } from '../src/engine/carousel.mjs'
import { options, runGraph } from '../src/engine/client.mjs'
import { soundText } from '../src/engine/director.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { heardShare } from '../src/engine/lips.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { pickBrain } from '../src/engine/textmodels.mjs'

const args = process.argv.slice(2)
const arg = (/** @type {string} */ k, /** @type {string} */ d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const filmFile = arg('--film', '.verify/studios/drama.json')
const film = JSON.parse(readFileSync(filmFile, 'utf8'))
const folder = path.dirname(filmFile)
const frameOf = (/** @type {number} */ i) => [path.join(folder, film.frames[i]), path.join(folder, `drama-${i}.png`)].find(f => existsSync(f)) ?? ''
const seeds = arg('--seeds', '1,2').split(',').map(Number)
const shots = args.includes('--shots') ? arg('--shots', '').split(',').map(Number) : film.plan.shots.map((/** @type {any} */ s, /** @type {number} */ i) => (s.line ? i : -1)).filter((/** @type {number} */ i) => i >= 0)
/** Redações para comparar: a do app (now) e as candidatas. @type {Record<string, (t: string) => string>} */
const TEXTS = {
  now: t => t,
  // O controle: a frase que saiu do pedido em 2026-12-23. Num fluxo sem pedido negativo, dizer "sem legenda" chama a legenda.
  before: t => `${t} No subtitles, captions or text on screen.`,
  // O controle da frase que segura o ator em cena.
  loose: t => t.replace(/ [^.]+ stays? in the same spot and in full view until the very last frame\./, ''),
  // Sem o jeito de andar da ficha, com e sem a frase que segura.
  still: t => t.replace(/; movement [^.;]+/g, ''),
  bare: t => TEXTS.loose(TEXTS.still(t)),
  // Sem aspas em volta da fala.
  plain: t => t.replace(/"([^"]+)"/, '$1'),
}
const texts = arg('--text', 'now').split(',')

const { data, engine: dir } = enginePaths(framesHome())
const listener = 'gemma4_e4b_it_int8_convrot.safetensors'
const template = JSON.parse(readFileSync(path.join(dir, '.venv/Lib/site-packages/comfyui_workflow_templates_json/templates', `${CAROUSEL_VIDEO}.json`), 'utf8'))
const settings = JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8'))
const vram = Number(settings.vramGb) || 0
const out = path.join('.verify/eval-talk', new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15))
mkdirSync(out, { recursive: true })
/** @type {string[]} */
const used = []
const input = (/** @type {string} */ f) => (used.push(path.join(data, 'input', f)), path.join(data, 'input', f))
const ffmpeg = (/** @type {string[]} */ a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a])
const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** @type {any[]} */
const rows = []
try {
  const info = await (await fetch(`${engine.url}/object_info`)).json()
  const eyes = pickBrain(EYES, await options(engine.url, 'CLIPLoader', 'clip_name'), vram)
  const ask = async (/** @type {any} */ brain, /** @type {string} */ system, /** @type {string} */ prompt, /** @type {any} */ more) => {
    let text = ''
    await runGraph(engine.url, brainGraph(brain.name, brain.type, system, prompt, more), undefined, undefined, undefined, undefined, { onOutputs: o => (text = String(o.out?.text?.[0] ?? '')) })
    return text.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
  }
  for (const i of shots) {
    copyFileSync(frameOf(i), input(`frames_eval_fala_${i}.png`))
    for (const how of texts)
      for (const seed of seeds) {
        const spec = appSpec(template, info)
        const picture = /** @type {any} */ (spec.controls.find(c => c.kind === 'image'))
        const text = TEXTS[how](soundText(film.plan, film.plan.shots[i], arg('--lang', 'pt-BR')))
        const built = appPrompt(spec, { text, images: { [picture.id]: `frames_eval_fala_${i}.png` }, format: film.format, seconds: film.plan.shots[i].seconds, seed })
        for (const n of /** @type {any[]} */ (Object.values(built.prompt))) if (n.class_type === 'SaveVideo') n.inputs.filename_prefix = 'Frames_eval_fala'
        const t = Date.now()
        const v = (await runGraph(engine.url, built.prompt)).find(o => o.type === 'output' && /\.mp4$/.test(o.filename))
        if (!v) throw new Error('O motor não devolveu o vídeo.')
        const file = path.join(out, `${i}-${how}-${seed}.mp4`)
        writeFileSync(file, readFileSync(path.join(data, 'output', v.subfolder ?? '', v.filename)))
        rmSync(path.join(data, 'output', v.subfolder ?? '', v.filename), { force: true })
        ffmpeg(['-i', file, '-vf', 'fps=2,scale=200:-1,tile=8x1', '-frames:v', '1', file.replace('.mp4', '.jpg')])
        rows.push({ i, how, seed, file, text, secs: (Date.now() - t) / 1000, line: film.plan.shots[i].line?.text ?? '' })
        console.log(`plano ${i} ${how} ${seed}: ${rows.at(-1).secs.toFixed(0)} s`)
      }
  }
  for (const [k, r] of rows.entries()) {
    const wav = `frames_eval_fala_${k}.wav`
    ffmpeg(['-i', r.file, '-ac', '1', '-ar', '16000', input(wav)])
    r.heard = await ask({ name: listener, type: 'stable_diffusion' }, 'You write down the words said in a recording, in the language they are said in. Answer only with the words, nothing else. If nobody speaks, answer NONE.', 'Write down the words said in the attached audio.', { audios: [wav], max: 200 })
    r.right = r.line ? heardShare(r.line, r.heard) : null
    const other = film.plan.shots.find((/** @type {any} */ s) => s.line && s.line.text !== r.line)?.line.text
    r.wrong = other ? heardShare(other, r.heard) : null
  }
  if (eyes)
    for (const [k, r] of rows.entries()) {
      r.letters = []
      for (const at of [0.5, 0.85]) {
        const png = `frames_eval_fala_q${k}_${at}.png`
        ffmpeg(['-ss', String(film.plan.shots[r.i].seconds * at), '-i', r.file, '-frames:v', '1', input(png)])
        const said = await ask(eyes, 'You look at one frame of a film. Answer only with the subtitle or caption text printed over the picture, exactly as it is written. If there is no subtitle or caption, answer NONE.', 'Is there a subtitle or caption printed over this picture?', { images: [{ file: png, folder: 'input', mp: 1 }], max: 60 })
        if (!/^\W*none\b/i.test(said)) r.letters.push(said.slice(0, 80))
      }
    }
  const pct = (/** @type {number | null} */ v) => (v === null ? '-' : `${Math.round(v * 100)}%`)
  for (const r of rows) console.log(`plano ${r.i} ${r.how} ${r.seed}: ouvida ${pct(r.right)} (outra ${pct(r.wrong)}) "${r.heard}" · legenda: ${r.letters?.join(' / ') || 'não'}`)
  for (const how of texts) {
    const l = rows.filter(r => r.how === how)
    const said = l.filter(r => r.right !== null)
    console.log(`${how}: fala ouvida ${pct(said.reduce((n, r) => n + r.right, 0) / Math.max(1, said.length))}, com legenda ${l.filter(r => r.letters?.length).length} de ${l.length} · ${out}`)
  }
  writeFileSync(path.join(out, 'result.json'), JSON.stringify(rows, null, 1))
} finally {
  await engine.stop()
  for (const f of used) rmSync(f, { force: true })
}

// Mede no motor se a boca acompanha o áudio (src/engine/speak.mjs). Um rosto feito na hora fala cada áudio .wav da pasta; o vídeo é
// lido de volta quadro a quadro pelo leitor de pose (pontos da boca) e a abertura é comparada com o volume do áudio. Os controles são
// o mesmo vídeo contra o áudio de outra fala e contra o próprio áudio fora do lugar: sem sincronia, as três contas saem iguais.
// Uso: npm run eval:lips -- --voices <pasta com .wav mono de 16 bits> [--seed 1] [--quality draft|full] [--format 9:16] [--delays 0,0.125]
//      npm run eval:lips -- --clips <pasta com .mp4>: não filma nada; dá a nota de cada plano já filmado contra o próprio som, no lugar e fora dele, e
//      diz se a conta separa os dois. É o que decide se a nota pode entrar na conferência do Drama. Precisa do ffmpeg.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { runGraph } from '../src/engine/client.mjs'
import { controlFiles } from '../src/engine/control.mjs'
import { cardKinds, imagePrompt, readyTemplate } from '../src/engine/image.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { SPEAK_DELAY, SPEAK_FPS, SPEAK_TEMPLATE, speakPrompt } from '../src/engine/speak.mjs'
import { loudness, lipScore } from '../src/engine/lips.mjs'

const arg = (/** @type {string} */ n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined)
const seed = Number(arg('--seed') ?? 1)
const format = arg('--format') ?? '9:16'
const clips = String(arg('--clips') ?? '')
const voices = String(arg('--voices') ?? '')
if (!voices && !clips) throw new Error('Diga a pasta das vozes (--voices <pasta>) ou dos vídeos prontos (--clips <pasta>).')
const wavs = clips ? [] : readdirSync(voices).filter(f => f.endsWith('.wav')).sort()
if (!clips && wavs.length < 2) throw new Error('Precisa de pelo menos duas vozes: uma é o controle da outra.')
const PEOPLE = [
  'a woman with short dark hair looking at the camera, head and shoulders, neutral expression, mouth closed, plain studio background, photo',
  'a clean-shaven man looking at the camera, head and shoulders, neutral expression, mouth closed, city street at dusk behind him, photo',
  'anime style girl with silver hair looking at the viewer, head and shoulders, mouth closed, school corridor',
]
const { data, engine: dir } = enginePaths(framesHome())
const out = path.join('.verify/eval-lips', new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15))
mkdirSync(out, { recursive: true })
const settings = JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8'))
const vram = Number(settings.vramGb) || 0
const has = (/** @type {string} */ folder, /** @type {string} */ file) => existsSync(path.join(data, 'models', folder, file))
const template = (/** @type {string} */ n) => readyTemplate(n, JSON.parse(readFileSync(path.join(dir, '.venv/Lib/site-packages/comfyui_workflow_templates_json/templates', `${n}.json`), 'utf8')), has, cardKinds(settings.gpu ?? '', vram))
const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
const used = /** @type {string[]} */ ([])
const input = (/** @type {string} */ name, /** @type {string | Uint8Array} */ from) => {
  const f = `frames_eval_${name}`
  if (typeof from === 'string') copyFileSync(from, path.join(data, 'input', f))
  else writeFileSync(path.join(data, 'input', f), from)
  used.push(f)
  return f
}
try {
  const info = await (await fetch(`${engine.url}/object_info`)).json()
  const speak = template(SPEAK_TEMPLATE)
  const image = template('image_z_image_turbo_int8')
  const pose = controlFiles('pose')
  const loud = Object.fromEntries(wavs.map(w => [w, loudness(readFileSync(path.join(voices, w)), SPEAK_FPS)]))
  // O leitor de pose e o LTX juntos transbordam a placa (62 s viravam mais de 8 minutos): um sai antes de o outro entrar.
  const free = () => fetch(`${engine.url}/free`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ unload_models: true, free_memory: true }) })
  /** Os pontos do rosto em cada quadro. @param {string} name @param {Uint8Array} bytes o vídeo */
  const poseOf = async (name, bytes) => {
    let text = ''
    await free()
    await runGraph(
      engine.url,
      {
        v: { class_type: 'LoadVideo', inputs: { file: input(`${name}.mp4`, bytes) } },
        f: { class_type: 'GetVideoComponents', inputs: { video: ['v', 0] } },
        c: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: pose.find(f => f.directory === 'checkpoints')?.name } },
        k: { class_type: 'SDPoseKeypointExtractor', inputs: { model: ['c', 0], vae: ['c', 2], image: ['f', 0], batch_size: 8 } },
        t: { class_type: 'PreviewAny', inputs: { source: ['k', 0] } },
      },
      undefined, undefined, undefined, undefined,
      { kinds: [], onOutputs: o => (text = String(o.t?.text?.[0] ?? '')) },
    )
    writeFileSync(path.join(out, `${name}.pose.json`), text)
    return JSON.parse(text)
  }
  if (clips) {
    const rows = []
    for (const f of readdirSync(clips).filter(f => f.endsWith('.mp4')).sort()) {
      const file = path.join(clips, f)
      const name = path.basename(f, '.mp4')
      const wav = path.join(out, `${name}.wav`)
      const fps = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim().split('/').map(Number)
      try {
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-c:a', 'pcm_s16le', '-bitexact', wav])
      } catch {
        console.log(`${name}: sem som, fica fora`)
        continue
      }
      const s = lipScore(await poseOf(name, readFileSync(file)), loudness(readFileSync(wav), fps[0] / (fps[1] || 1)))
      rows.push({ name, ...s })
      console.log(`${name}: no lugar ${s.match.toFixed(2)} (atraso ${s.lag}), fora ${s.shifted.toFixed(2)}, rosto em ${Math.round(s.faces * 100)}%; boca falando ${s.talking.toFixed(3)}, em silêncio ${s.silent.toFixed(3)}`)
    }
    writeFileSync(path.join(out, 'notas.json'), JSON.stringify(rows, null, 1))
    const seen = rows.filter(r => r.faces > 0.5)
    console.log(`${seen.filter(r => r.match > r.shifted + 0.15).length} de ${seen.length} planos com rosto separam o som no lugar do som fora dele · ${out}`)
  }
  const delays = String(arg('--delays') ?? SPEAK_DELAY).split(',').map(Number)
  const rows = []
  for (const [i, who] of clips ? [] : PEOPLE.entries()) {
    const [width, height] = format === '9:16' ? [768, 1344] : format === '1:1' ? [1024, 1024] : [1344, 768]
    const [pic] = await runGraph(engine.url, imagePrompt(structuredClone(image), info, { prompt: who, width, height, batch: 1, seed: 50 + i }).prompt)
    writeFileSync(path.join(out, `rosto-${i}.png`), pic.bytes)
    rmSync(path.join(data, 'output', pic.filename), { force: true, maxRetries: 10, retryDelay: 300 })
    const face = input(`rosto${i}.png`, pic.bytes)
    for (const w of wavs) for (const delay of delays) {
      const audio = input(`voz_${w}`, path.join(voices, w))
      await free()
      const t = Date.now()
      const req = speakPrompt(speak, info, { prompt: 'The person speaks to the camera with natural lip movement and small head movements, static camera.', image: face, audio, seconds: loud[w].length / SPEAK_FPS, format, quality: /** @type {any} */ (arg('--quality') ?? 'draft'), seed, delay })
      const clip = (await runGraph(engine.url, req.prompt, undefined, undefined, undefined, undefined, { kinds: ['images', 'videos', 'video'] })).find(o => /\.mp4$/.test(o.filename))
      if (!clip) throw new Error('O motor não devolveu vídeo.')
      const secs = (Date.now() - t) / 1000
      const name = `${i}-${path.basename(w, '.wav')}-${delay}`
      writeFileSync(path.join(out, `${name}.mp4`), clip.bytes)
      rmSync(path.join(data, 'output', clip.subfolder, clip.filename), { force: true, maxRetries: 10, retryDelay: 300 })
      const frames = await poseOf(name, clip.bytes)
      const other = wavs.find(x => x !== w) ?? w
      const s = lipScore(frames, loud[w])
      const wrong = lipScore(frames, loud[other])
      rows.push({ name, delay, secs, ...s, wrong: wrong.match })
      console.log(`${name}: sincronia ${s.match.toFixed(2)} (atraso ${s.lag} quadros), fora do lugar ${s.shifted.toFixed(2)}, outra fala ${wrong.match.toFixed(2)}; boca falando ${s.talking.toFixed(3)}, em silêncio ${s.silent.toFixed(3)}; ${secs.toFixed(0)} s`)
    }
  }
  if (!clips) writeFileSync(path.join(out, 'notas.json'), JSON.stringify(rows, null, 1))
  for (const d of clips ? [] : delays) {
    const some = rows.filter(r => r.delay === d)
    const mean = (/** @type {(r: any) => number} */ f) => some.reduce((n, r) => n + f(r), 0) / some.length
    console.log(`atraso ${d}: a boca ${mean(r => r.lag).toFixed(1)} quadros depois do som; ${mean(r => r.match).toFixed(2)} certa, ${mean(r => r.shifted).toFixed(2)} fora do lugar, ${mean(r => r.wrong).toFixed(2)} outra fala · ${out}`)
  }
} finally {
  await engine.stop()
  for (const f of used) rmSync(path.join(data, 'input', f), { force: true, maxRetries: 10, retryDelay: 300 })
}

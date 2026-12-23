// Mede no motor a música da página Som (src/engine/music.mjs): tempo, se há som do começo ao fim, se estoura, e quanto da letra
// pedida é ouvido de volta pelo Gemma 4 E4B (o único modelo local que ouve). O controle é a mesma transcrição contra a letra de outra
// música da mesma rodada: canto que ninguém entende e transcrição inventada dão a mesma nota nas duas.
// Uso: npm run eval:music [-- --templates audio_ace_step_1_5_split,audio_ace_step1_5_xl_turbo] [--seed 1] [--only bossa,rock]
// Precisa do ffmpeg no PC (só esta medida; o app não usa).
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { brainGraph } from '../src/engine/agent.mjs'
import { runGraph } from '../src/engine/client.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { heardShare } from '../src/engine/lips.mjs'
import { MUSIC_TEMPLATE, musicPrompt } from '../src/engine/music.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'

const arg = (/** @type {string} */ n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined)
const seed = Number(arg('--seed') ?? 1)
const templates = String(arg('--templates') ?? MUSIC_TEMPLATE).split(',')
const SECONDS = 45
const PIECE = 25 // o Gemma ouve até 30 s por vez
const SONGS = [
  { id: 'bossa', language: 'pt', style: 'calm bossa nova, nylon guitar, soft brushed drums, warm female voice', lyrics: '[Verse]\nA cidade acorda devagar\nO café esfria na janela\nEu escuto o vento caminhar\nPelas ruas velhas e amarelas\n\n[Chorus]\nFica mais um pouco aqui comigo\nQue a manhã ainda não chegou' },
  { id: 'rock', language: 'en', style: 'energetic indie rock, electric guitars, live drums, male singer', lyrics: '[Verse]\nWe drove all night across the state\nThe radio was singing low\nYou said that we were running late\nI said there is nowhere to go\n\n[Chorus]\nTurn the lights on, let them shine\nEvery road is yours and mine' },
  { id: 'balada', language: 'es', style: 'slow piano ballad, strings, emotional female voice', lyrics: '[Verse]\nGuardo tu carta en un cajón\nCon una flor de aquel verano\nTodavía suena la canción\nQue bailamos de la mano\n\n[Chorus]\nVuelve a casa, vuelve ya\nQue la noche es larga sin tu voz' },
  { id: 'pop', language: 'ja', style: 'bright japanese city pop, synthesizer, funky bass, female voice', lyrics: '[Verse]\n夜の街を歩いて\n君の声を探してる\n雨が静かに降って\n窓の明かりが揺れる\n\n[Chorus]\nもう一度だけ会いたい\n星が消える前に' },
  { id: 'lofi', language: 'unknown', style: 'lo-fi hip hop, mellow electric piano, vinyl crackle, relaxed beat', lyrics: '' },
].filter(s => !arg('--only') || String(arg('--only')).split(',').includes(s.id))

const { data, engine: dir } = enginePaths(framesHome())
const listener = 'gemma4_e4b_it_int8_convrot.safetensors'
if (!existsSync(path.join(data, 'models/text_encoders', listener))) throw new Error('Falta o Gemma 4 E4B, que ouve a música.')
const out = path.join('.verify/eval-music', new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15))
mkdirSync(out, { recursive: true })
const settings = JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8'))
const vram = Number(settings.vramGb) || 0
const read = (/** @type {string} */ n) => JSON.parse(readFileSync(path.join(dir, '.venv/Lib/site-packages/comfyui_workflow_templates_json/templates', `${n}.json`), 'utf8'))
const ffmpeg = (/** @type {string[]} */ a) => spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...a], { encoding: 'utf8' }).stderr
const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** @type {string[]} */
const used = []
const free = () => fetch(`${engine.url}/free`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ unload_models: true, free_memory: true }) })
/** @type {any[]} */
const rows = []
try {
  const info = await (await fetch(`${engine.url}/object_info`)).json()
  // Gera tudo e depois ouve tudo: um modelo carregado por vez.
  for (const name of templates) {
    await free()
    for (const s of SONGS) {
      const t = Date.now()
      const built = musicPrompt(read(name), info, { ...s, seconds: SECONDS, seed })
      const clip = (await runGraph(engine.url, built.prompt, undefined, undefined, undefined, undefined, { kinds: ['audio'] })).find(o => /\.(mp3|flac|wav|opus)$/.test(o.filename))
      if (!clip) throw new Error('O motor não devolveu áudio.')
      const secs = (Date.now() - t) / 1000
      const file = path.join(out, `${name}-${s.id}${path.extname(clip.filename)}`)
      writeFileSync(file, clip.bytes)
      rmSync(path.join(data, 'output', clip.subfolder ?? '', clip.filename), { force: true, maxRetries: 10, retryDelay: 300 })
      const log = ffmpeg(['-i', file, '-af', 'volumedetect,silencedetect=noise=-45dB:d=2', '-f', 'null', '-'])
      const num = (/** @type {RegExp} */ re) => Number(re.exec(log)?.[1] ?? NaN)
      const silence = [...log.matchAll(/silence_duration: ([\d.]+)/g)].reduce((n, m) => n + Number(m[1]), 0)
      const [h, m, sec] = (/Duration: (\d+):(\d+):([\d.]+)/.exec(log) ?? []).slice(1).map(Number)
      rows.push({ name, song: s, file, secs, length: h * 3600 + m * 60 + sec, mean: num(/mean_volume: (-?[\d.]+)/), peak: num(/max_volume: (-?[\d.]+)/), silence, heard: '' })
      console.log(`${name} ${s.id}: ${secs.toFixed(1)} s`)
    }
  }
  await free()
  for (const r of rows) {
    for (let at = 0; at < SECONDS; at += PIECE) {
      const piece = `frames_eval_musica_${at}.wav`
      ffmpeg(['-y', '-ss', String(at), '-t', String(PIECE), '-i', r.file, '-ac', '1', '-ar', '16000', path.join(data, 'input', piece)])
      used.push(piece)
      let text = ''
      await runGraph(engine.url, brainGraph(listener, 'stable_diffusion', 'You write down the words sung in a song, in the language they are sung in. Answer only with the words, nothing else. If nobody sings, answer NONE.', 'Write down the words sung in the attached audio.', { audios: [piece], max: 300 }), undefined, undefined, undefined, undefined, { onOutputs: o => (text = String(o.out?.text?.[0] ?? '')) })
      r.heard += ` ${text.replace(/<think>[\s\S]*?<\/think>/g, '')}`
    }
    r.heard = r.heard.replace(/\s+/g, ' ').trim()
  }
  for (const r of rows) {
    const other = SONGS.find(s => s.lyrics && s.id !== r.song.id)
    r.right = r.song.lyrics ? heardShare(r.song.lyrics, r.heard) : null
    r.wrong = r.song.lyrics && other ? heardShare(other.lyrics, r.heard) : null
    const pct = (/** @type {number | null} */ v) => (v === null ? '-' : `${Math.round(v * 100)}%`)
    console.log(`${r.name} ${r.song.id}: ${r.secs.toFixed(1)} s; ${r.length.toFixed(1)} s de som, média ${r.mean} dB, pico ${r.peak} dB, silêncio ${r.silence.toFixed(1)} s; letra ouvida ${pct(r.right)} (outra letra ${pct(r.wrong)})\n   ouvido: ${r.heard.slice(0, 260)}`)
  }
  writeFileSync(path.join(out, 'result.json'), JSON.stringify(rows, null, 1))
} finally {
  await engine.stop()
  for (const f of used) rmSync(path.join(data, 'input', f), { force: true })
}

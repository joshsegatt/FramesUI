// @ts-check
// O som do Anime (filmsound.mjs) serve para o Cinema, que sai mudo? Três filmes curtos com cenas do próprio app (src/renderer/assets/vitrine),
// cada um com o som rápido e o detalhado, com a música feita para ele e sem. Nada é filmado. Quem decide é quem ouve os vídeos de
// .verify/eval-cinema-sound/<rodada>; a conta só pega o que é defeito certo: mudo, estourado, ou tamanho diferente do filme.
// Uso: npm run eval:cinema-sound [-- --only acao,mar,calma] [--ways fast,best]. Precisa do app fechado, do ffmpeg e dos modelos de som.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { runGraph } from '../src/engine/client.mjs'
import { filmSound, heardText, wholeEdit } from '../src/engine/filmsound.mjs'
import { decodeFlac } from '../src/engine/flac.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { editSeconds, measurePrompt, readFacts } from '../src/engine/montage.mjs'
import { MUSIC_TEMPLATE, musicPrompt } from '../src/engine/music.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { loudness, peakOf, wavBytes } from '../src/engine/soundmix.mjs'

const arg = (/** @type {string} */ k, /** @type {string} */ or) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : or).split(',')
/** Gênero, visual e cada plano: a cena, o lugar e o que acontece. @type {Record<string, { genre: string, look: string, shots: [string, string, string][] }>} */
const FILMS = {
  acao: { genre: 'action', look: 'epic action film', shots: [
    ['rali', 'a snowy pine forest road at night', 'A rally car leaps over a snowy crest and lands hard, the engine roaring, snow bursting on both sides'],
    ['lava', 'an ocean of molten lava under a black volcanic sky', 'A surfer carves down a gigantic wave of lava, one hand dragging through the glowing crust and throwing sparks'],
    ['xadrez', 'a marble chessboard as wide as a battlefield', 'A colossal stone horse gallops and smashes through a white stone tower, marble blocks crashing down'],
  ] },
  mar: { genre: 'thriller', look: 'cinematic drama film', shots: [
    ['falesia', 'a sea cliff with a lone lighthouse', 'Turquoise waves crash on the black rocks below the cliff'],
    ['chuva', 'a neon-lit city street at night in heavy rain', 'A woman stands still in the rain, water running down her face, and slowly lifts her eyes'],
    ['linha9', 'a dark subway car', 'A woman breathes against the window of the moving train, her breath fogging the glass'],
  ] },
  calma: { genre: 'romance', look: 'elegant fashion film', shots: [
    ['seda', 'a field of tall golden grass at sunset', 'The wind lifts the long silk gown of a woman, the fabric ripples and the grass sways'],
    ['ouro', 'a pure black studio', 'Thick liquid gold pours slowly over the forehead of a woman, one drop stretching from her chin'],
  ] },
}
const home = framesHome()
const { data, engine: dir } = enginePaths(home)
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const run = path.join('.verify', 'eval-cinema-sound', new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-'))
mkdirSync(run, { recursive: true })
const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** @type {string[]} */
const lent = []
/** @type {any[]} */
const rows = []
try {
  const info = await (await fetch(`${engine.url}/object_info`)).json()
  const template = JSON.parse(readFileSync(path.join(dir, '.venv/Lib/site-packages/comfyui_workflow_templates_json/templates', `${MUSIC_TEMPLATE}.json`), 'utf8'))
  const hear = async (/** @type {Record<string, any>} */ graph) => {
    const [out] = await runGraph(engine.url, graph, undefined, undefined, undefined, undefined, { kinds: ['audio'] })
    if (!out) throw new Error('The engine returned no sound.')
    return decodeFlac(out.bytes)
  }
  for (const name of arg('--only', Object.keys(FILMS).join())) {
    const film = FILMS[name]
    const files = film.shots.map(([clip]) => `prova_som_${clip}.mp4`)
    files.forEach((f, i) => {
      lent.push(path.join(data, 'output', f))
      copyFileSync(path.join('src/renderer/assets/vitrine', `${film.shots[i][0]}.mp4`), lent[lent.length - 1])
    })
    const plan = /** @type {any} */ ({ studio: 'cinema', genre: film.genre, look: film.look, logline: '', cast: [], places: film.shots.map(([, look], i) => ({ id: `p${i}`, look })), shots: film.shots.map(([, , action], i) => ({ place: `p${i}`, action, cast: [] })) })
    let text = ''
    await runGraph(engine.url, measurePrompt(files), undefined, undefined, undefined, undefined, { onOutputs: o => (text = String(o.out?.text?.[0] ?? '')) })
    const facts = readFacts(text, files.length)
    if (!facts) throw new Error('The engine did not measure the shots.')
    const edit = wholeEdit(facts, 7)
    const seconds = editSeconds(edit)
    // O filme mudo, no tamanho do primeiro plano, só para ouvir vendo.
    const { width, height } = edit
    const silent = path.join(run, `${name}-mudo.mp4`)
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...files.flatMap(f => ['-i', path.join(data, 'output', f)]), '-filter_complex', `${files.map((_, i) => `[${i}:v]fps=24,scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1[v${i}]`).join(';')};${files.map((_, i) => `[v${i}]`).join('')}concat=n=${files.length}[v]`, '-map', '[v]', '-pix_fmt', 'yuv420p', silent])
    console.log(`${name}: ${seconds} s | ${heardText(plan, film.shots.map((_, i) => i))}`)
    for (const way of /** @type {('fast' | 'best')[]} */ (arg('--ways', 'fast,best')))
      for (const music of [true, false]) {
        const t = Date.now()
        const pcm = await filmSound({
          plan, edit, files, way, music, seed: 7, make: hear,
          compose: async o => {
            const { prompt } = musicPrompt(template, info, o)
            for (const n of Object.values(prompt)) if (n.class_type === 'SaveAudioAdvanced') Object.assign(n, { class_type: 'PreviewAudio', inputs: { audio: n.inputs.audio } })
            return hear(prompt)
          },
        })
        const base = path.join(run, `${name}-${way}${music ? '-musica' : ''}`)
        writeFileSync(`${base}.wav`, wavBytes(pcm))
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', silent, '-i', `${base}.wav`, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', `${base}.mp4`])
        rmSync(`${base}.wav`)
        const row = { name, way, music, loud: Math.round(loudness(pcm) * 10) / 10, peak: Math.round(peakOf(pcm) * 100) / 100, seconds: Math.round((pcm.channels[0].length / pcm.rate) * 100) / 100, took: Math.round((Date.now() - t) / 1000) }
        const bad = !Number.isFinite(row.loud) || row.loud < -30 || row.peak > 1 || Math.abs(row.seconds - seconds) > 0.1
        if (bad) process.exitCode = 1
        rows.push(row)
        console.log(`  ${path.basename(base)}: ${row.loud} LUFS, peak ${row.peak}, ${row.seconds} s, took ${row.took} s${bad ? '  BAD' : ''}`)
      }
  }
} finally {
  writeFileSync(path.join(run, 'result.json'), JSON.stringify(rows, null, 1))
  await engine.stop()
  for (const f of lent) rmSync(f, { force: true })
  console.log(`result: ${run}`)
}

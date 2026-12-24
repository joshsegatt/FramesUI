// Recursos do Studio feitos no próprio motor, pelo mesmo caminho do Modo Diretor (feche o FramesUI antes: a placa fica com este
// script). A mesma cena (uma mulher numa ponte de pedra) em:
// - looks: o quadro de cada visual pronto (LOOKS), no Klein;
// - studio-looks: o quadro de cada visual do Anime e do Anúncio (STUDIO_LOOKS), no Klein;
// - sizes: o quadro de cada enquadramento (SIZES), no Klein, no visual golden;
// - set e angles: o quadro de cada câmera, lente e luz (SET) e de cada ângulo (ANGLES), no Klein: a mesma pessoa num café à noite, na
//   mesma seed, com um quadro sem nenhum ajuste para comparar;
// - cameras: o vídeo de cada movimento de câmera (CAMERAS), no Wan 2.2 5B, a partir do quadro geral. É o que o nosso modelo faz de
//   verdade com cada frase de CAMERA_WORDS (confira os quadros antes de aceitar: movimento errado não entra);
// - cards: o vídeo dos cartões Anime e Drama curto, a partir da imagem que eles já tinham (assets/studio/*.jpg).
// Tudo sai reduzido pelo ffmpeg em src/renderer/assets/studio, sem som, com a origem em origem.json; nada entra no Histórico.
// Uso: node scripts/studio-media.mjs [looks] [studio-looks] [sizes] [set] [angles] [cameras] [cards] [--only <chave>] [--seed-add <n>]
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { options, runGraph } from '../src/engine/client.mjs'
import { CAMERAS, filmSize, frameText, LOOK_KEYS, LOOKS, motionText, SIZES, stillPrompt } from '../src/engine/director.mjs'
import { EDIT_ENCODERS } from '../src/engine/edit.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { ANGLE_KEYS, SET, SET_PARTS } from '../src/engine/set.mjs'
import { STUDIO_LOOKS } from '../src/engine/studios.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { VIDEO_TEMPLATE, videoPrompt } from '../src/engine/video.mjs'

const args = process.argv.slice(2)
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : undefined
// Outra tentativa de um recurso que saiu errado (o movimento não aparece): soma ao seed de todos.
const seedAdd = args.includes('--seed-add') ? Number(args[args.indexOf('--seed-add') + 1]) || 0 : 0
const parts = ['looks', 'studio-looks', 'sizes', 'set', 'angles', 'cameras', 'cards'].filter(p => args.includes(p))
if (!parts.length) parts.push('looks', 'studio-looks', 'sizes', 'set', 'angles', 'cameras', 'cards')

const home = framesHome()
const { data, engine: engineDir } = enginePaths(home)
const outputDir = path.join(data, 'output')
const assets = path.join(import.meta.dirname, '..', 'src', 'renderer', 'assets', 'studio')
const originFile = path.join(assets, 'origem.json')
const origin = JSON.parse(readFileSync(originFile, 'utf8'))
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const today = new Date().toISOString().slice(0, 10)
const templatesDir = path.join(engineDir, '.venv', 'Lib', 'site-packages', 'comfyui_workflow_templates_json', 'templates')

/** A cena de todos os recursos: um personagem com a ficha inteira e um lugar, como um roteiro do Diretor. */
const plan = {
  title: 'Studio',
  logline: '',
  genre: 'drama',
  look: LOOKS.golden,
  cast: [
    {
      id: 'c1',
      name: 'Ines',
      look: 'a calm woman in her thirties',
      traits: {
        face: 'oval face, high cheekbones, a thoughtful expression',
        skin: 'warm light olive skin',
        eyes: 'dark brown almond eyes',
        hair: 'long dark brown hair, loose, moving in the wind',
        body: 'tall and slim',
        hands: 'slender bare hands',
        outfit: 'long dark charcoal wool coat over a cream knit sweater',
        feet: 'black leather ankle boots',
        movement: 'moves slowly and calmly',
      },
    },
  ],
  places: [{ id: 'p1', name: 'Bridge', look: 'an old stone bridge over a wide calm river in a European city, iron lamp posts along the railing, old buildings on the far bank' }],
  shots: [],
}
const shotOf = (/** @type {any} */ s) => ({ seconds: 3, size: 'medium', camera: 'static', place: 'p1', cast: ['c1'], action: 'Ines leans on the stone railing of the bridge and looks out over the river', beat: '', after: 'cut', ...s })

const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** Arquivos deixados na pasta do motor: saem no fim. */
const made = new Set()
const ffmpeg = (/** @type {string[]} */ a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a])
try {
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  const encoder = EDIT_ENCODERS.map(e => have.find(f => path.basename(f) === e)).find(Boolean)
  if (!encoder) throw new Error('No FLUX.2 Klein text encoder.')
  /** @param {Record<string, any>} graph @param {RegExp} [kind] */
  const make = async (graph, kind = /\.png$/i) => {
    const out = (await runGraph(engine.url, graph)).find(o => o.type === 'output' && !o.subfolder && kind.test(o.filename))
    if (!out) throw new Error('The engine returned nothing.')
    made.add(out.filename)
    return out.filename
  }
  const [w, h] = filmSize('16:9')
  /** Quadro no Klein, reduzido para o seletor. @param {string} key @param {any} p @param {any} shot @param {number} seed @param {string} note */
  const still = async (key, p, shot, seed, note, product = false) => {
    const text = frameText(p, shot, false, product)
    const file = await make(stillPrompt({ text, encoder, seed, width: w, height: h, refs: [] }))
    ffmpeg(['-i', path.join(outputDir, file), '-vf', 'scale=640:-2', '-q:v', '4', path.join(assets, `${key}.jpg`)])
    origin[key] = { origin: `Gerada pelo motor do FramesUI em ${today} (scripts/studio-media.mjs): FLUX.2 Klein 4B, ${w}×${h}, seed ${seed}; reduzida para 640 px de largura. ${note}`, prompt: text }
    console.log(`${key} <- ${file}`)
    return file
  }

  if (parts.includes('looks'))
    for (const [k, key] of LOOK_KEYS.entries()) {
      if (only && only !== `look-${key}`) continue
      await still(`look-${key}`, { ...plan, look: LOOKS[key] }, shotOf({}), 500 + k + seedAdd, `Look "${key}" do Studio (LOOKS em director.mjs).`)
    }

  // Os visuais do Anime e do Anúncio (studios.mjs), pelas palavras do studio deles: a mesma ponte desenhada, e um frasco.
  if (parts.includes('studio-looks')) {
    const perfume = {
      ...plan,
      studio: /** @type {const} */ ('ad'),
      product: 'a short rectangular clear glass perfume bottle with amber liquid and a round matte black cap, with no label',
      cast: [],
      places: [{ id: 'p1', name: 'Set', look: 'a simple advertising set that follows the look' }],
    }
    for (const [k, [key, look]] of Object.entries(STUDIO_LOOKS.anime).entries()) if (!only || only === `look-${key}`) await still(`look-${key}`, { ...plan, studio: 'anime', look }, shotOf({}), 540 + k + seedAdd, `Visual "${key}" do studio Anime (STUDIO_LOOKS em studios.mjs).`)
    for (const [k, [key, look]] of Object.entries(STUDIO_LOOKS.ad).entries()) if (!only || only === `look-${key}`) await still(`look-${key}`, { ...perfume, look }, shotOf({ cast: [], action: 'The perfume bottle stands alone in the center', product: true }), 560 + k + seedAdd, `Visual "${key}" do studio Anúncio (STUDIO_LOOKS em studios.mjs).`, true)
  }

  if (parts.includes('sizes'))
    for (const [k, size] of SIZES.entries()) {
      if (only && only !== `size-${size}`) continue
      await still(`size-${size}`, plan, shotOf({ size }), 600 + k + seedAdd, `Enquadramento "${size}" do Studio (SIZES em director.mjs).`)
    }

  // O café à noite tem lâmpada, janela e parede: câmera, lente e luz aparecem mais que na ponte ao sol.
  const cafe = { ...plan, look: 'cinematic drama, muted warm and teal palette, evening, intimate mood', places: [{ id: 'p1', name: 'Cafe', look: 'a small old cafe in the evening, wooden tables, a brass table lamp, a large window with the city lights behind it' }] }
  const sits = shotOf({ action: 'Ines sits at a wooden table beside the window and looks up' })
  if (parts.includes('set')) {
    if (!only || only === 'set-none') await still('set-none', cafe, sits, 11 + seedAdd, 'O quadro sem nenhum ajuste, a comparação dos outros.')
    for (const p of SET_PARTS) for (const k of Object.keys(SET[p])) if (!only || only === `set-${p}-${k}`) await still(`set-${p}-${k}`, { ...cafe, set: { [p]: k } }, sits, 11 + seedAdd, `"${k}" de ${p} do Studio (SET em set.mjs).`)
  }
  if (parts.includes('angles')) for (const k of ANGLE_KEYS) if (!only || only === `angle-${k}`) await still(`angle-${k}`, cafe, { ...sits, angle: k }, 11 + seedAdd, `Ângulo "${k}" do Studio (ANGLES em set.mjs).`)

  if (parts.includes('cameras') || parts.includes('cards')) {
    const template = JSON.parse(readFileSync(path.join(templatesDir, `${VIDEO_TEMPLATE}.json`), 'utf8'))
    const objectInfo = await (await fetch(`${engine.url}/object_info`)).json()
    /** Vídeo no Wan 2.2 5B a partir de um quadro da pasta do motor, reduzido. @param {string} key @param {string} frame @param {string} text @param {number} seconds @param {number} seed @param {number} width @param {string} crf @param {string} note */
    const clip = async (key, frame, text, seconds, seed, width, crf, note, poster = true) => {
      const built = videoPrompt(template, objectInfo, { prompt: text, format: '16:9', quality: 'full', seconds, seed, image: `${frame} [output]` })
      const file = await make(built.prompt, /\.(mp4|webm)$/i)
      const to = path.join(assets, `${key}.mp4`)
      ffmpeg(['-i', path.join(outputDir, file), '-vf', `scale=${width}:-2`, '-c:v', 'libx264', '-preset', 'slow', '-crf', crf, '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', to])
      // O pôster: o primeiro quadro do vídeo reduzido (os cartões já têm a imagem de que o vídeo saiu).
      if (poster) ffmpeg(['-i', to, '-frames:v', '1', '-q:v', '4', path.join(assets, `${key}.jpg`)])
      origin[key] = { ...(origin[key] ?? {}), [poster ? 'origin' : 'video']: `Gerada pelo motor do FramesUI em ${today} (scripts/studio-media.mjs): Wan 2.2 TI2V 5B (Apache-2.0), imagem para vídeo, 1280×704, ${seconds} s a 24 quadros, seed ${seed}; reduzida para ${width} px de largura, sem som. ${note}`, motion: text }
      console.log(`${key} <- ${file}`)
    }

    if (parts.includes('cameras')) {
      const base = await still('camera-base', plan, shotOf({ size: 'wide', action: 'Ines stands on the bridge looking out over the river, her hair and coat moving in the wind' }), 700, 'Quadro de partida dos vídeos de câmera.')
      for (const [k, camera] of CAMERAS.entries()) {
        if (only && only !== `camera-${camera}`) continue
        const shot = shotOf({ size: 'wide', camera, action: 'Ines stands on the bridge looking out over the river, her hair and coat moving in the wind' })
        await clip(`camera-${camera}`, base, motionText(plan, shot), 3, 800 + k + seedAdd, 480, '27', `Movimento "${camera}" do Studio (CAMERA_WORDS em director.mjs).`)
      }
      rmSync(path.join(assets, 'camera-base.jpg'), { force: true })
    }

    if (parts.includes('cards')) {
      const cards = {
        anime: 'Her red scarf and short silver hair blow hard in the wind, clouds drift across the orange sunset sky, the city lights twinkle far below, the camera slowly pushes in. Hand-painted anime film, cel shading, vibrant colors.',
        drama: 'Raindrops run down the window glass, she slowly lowers the letter and closes her eyes, the warm lamp light flickers softly on her face. Static camera, shallow depth of field, cinematic romantic drama.',
      }
      for (const [k, [key, text]] of Object.entries(cards).entries()) {
        if (only && only !== key) continue
        const name = `Frames_studio_${key}.png`
        // A imagem do cartão entra na pasta do motor só para o pedido (o Wan lê de lá) e sai no fim.
        ffmpeg(['-i', path.join(assets, `${key}.jpg`), '-vf', 'scale=1280:704:force_original_aspect_ratio=increase,crop=1280:704', path.join(outputDir, name)])
        made.add(name)
        await clip(key, name, text, 5, 900 + k + seedAdd, 960, '26', `Vídeo do cartão ${key} do Studio, a partir da imagem dele (ampliada e cortada para 1280×704).`, false)
      }
    }
  }
} finally {
  writeFileSync(originFile, `${JSON.stringify(origin, null, 2)}\n`)
  for (const file of made) rmSync(path.join(outputDir, file), { force: true })
  await engine.stop()
}

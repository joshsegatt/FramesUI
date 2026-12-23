// As cenas dos cartões do Studio, feitas no próprio motor (feche o FramesUI antes: a placa fica com este script), em duas etapas:
// 1. stills: cada cena em várias seeds no Z-Image Turbo (Apache-2.0), pelo mesmo fluxo pronto da aba Imagem (readyTemplate), em
//    .verify/studio-scenes/ com uma página para escolher olhando.
// 2. animate <chave>=<seed> ...: a escolhida vira vídeo no LTX-2.3 de imagem para vídeo, pelo mesmo caminho do Modo App (appSpec e
//    appPrompt, o fluxo do slide em vídeo do Carrossel), 5 s, sem som; sai reduzido pelo ffmpeg em src/renderer/assets/studio como
//    card-<chave>.mp4 e .jpg, com a origem em origem.json. Nada entra no Histórico.
// Uso: node scripts/studio-scenes.mjs stills [--seeds 4] [--only <chave>] | node scripts/studio-scenes.mjs animate cinema=3 anime=1
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { appPrompt, appSpec } from '../src/engine/app.mjs'
import { runGraph } from '../src/engine/client.mjs'
import { cardKinds, imagePrompt, readyTemplate } from '../src/engine/image.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'

const STILL = 'image_z_image_turbo_int8'
const VIDEO = 'video_ltx2_3_i2v'
const [W, H] = [1344, 768]

/** Cada cena: a imagem parada (still) e o movimento (motion), em inglês, sem letra nenhuma. */
const SCENES = {
  cinema: {
    note: 'Cartão do studio Cinema.',
    still:
      'Anamorphic widescreen film still: a lone rider on a dark horse stands at the edge of a vast flooded salt flat at blue hour, a distant storm front glowing with silent lightning on the horizon, the rider’s long coat and the horse’s mane lifted by the wind, the wet ground mirroring the sky, deep teal and warm amber palette, volumetric haze, 35mm film grain, epic and quiet mood, no text',
    motion:
      'The rider’s long coat and the horse’s mane ripple in the wind, the horse shifts its weight and breathes, lightning flickers inside the distant storm clouds and its glow ripples across the wet salt flat. The camera slowly pushes in. Cinematic and quiet, one continuous shot, no cuts. No text, letters or logos appear.',
  },
  anime: {
    note: 'Cartão do studio Anime.',
    still:
      'Anime film still, hand-painted background, cel shading: a girl with short silver hair and a long red scarf stands on a mossy stone torii gate above a sea of clouds at sunrise, a giant white fox spirit with glowing blue eyes curled beside her, cherry blossom petals swirling in golden light rays, vibrant colors, sweeping cinematic composition, no text',
    motion:
      'The girl’s red scarf and silver hair flutter in the wind, cherry blossom petals swirl past, the white fox spirit slowly raises its head and its tail sways, the clouds below drift. The camera slowly rises and pushes in. Anime style, smooth and calm, one continuous shot, no cuts. No text, letters or logos appear.',
  },
  drama: {
    note: 'Cartão do studio Drama curto.',
    still:
      'Moody cinematic film still: a young woman in a red wool coat stands under a flickering streetlight on a rain-soaked night street, looking back over her shoulder, a man with a black umbrella blurred in the distance, neon reflections in the puddles, falling rain lit from behind, shallow depth of field, anamorphic bokeh, tense romantic mood, no text, no signs',
    motion:
      'Rain falls steadily and splashes in the puddles, the woman slowly turns her head to look back, her breath visible in the cold air, the neon reflections shimmer in the water, the man in the distance takes one step closer. The camera slowly pushes in toward her face. Cinematic, one continuous shot, no cuts. No text, letters or logos appear.',
  },
  ad: {
    note: 'Cartão do studio Anúncio.',
    still:
      'Luxury commercial product shot: a faceted crystal perfume bottle with amber liquid stands on black volcanic rock, a crown of water splashing around it frozen in mid-air, golden rim light, soft smoke drifting, deep black background, high contrast, macro lens, premium advertising photography, the bottle is plain with no label, no text, no logo',
    motion:
      'Water splashes around the perfume bottle in slow motion, droplets catch the golden light, soft smoke drifts across the black rock. The camera slowly orbits around the bottle. Premium commercial, smooth slow motion, one continuous shot, no cuts. No text, letters or logos appear.',
  },
  clip: {
    note: 'Cartão do studio Clipe.',
    still:
      'Anamorphic music video still: a young woman singer with wavy black hair and a silver sequin jacket sings into a vintage chrome microphone on a flooded stage, eyes half closed, warm amber backlight and deep blue haze, light beams through the smoke, reflections on the black water around her, shallow depth of field, rich contrast, fine film grain. No text, no letters, no logos.',
    motion:
      'The singer sways gently and sings with feeling, her silver jacket glitters, smoke drifts slowly through the light beams, ripples spread on the black water and the reflections shimmer. The camera slowly pushes in. Cinematic music video, one continuous shot, no cuts. No text, no letters.',
  },
}

const args = process.argv.slice(2)
const stage = args[0]
if (stage !== 'stills' && stage !== 'animate') throw new Error('Usage: node scripts/studio-scenes.mjs stills [--seeds 4] [--only <key>] | animate <key>=<seed> ...')
const arg = (/** @type {string} */ name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const ffmpeg = (/** @type {string[]} */ a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a])

const home = framesHome()
const { data, engine: engineDir } = enginePaths(home)
const outputDir = path.join(data, 'output')
const inputDir = path.join(data, 'input')
const templatesDir = path.join(engineDir, '.venv', 'Lib', 'site-packages', 'comfyui_workflow_templates_json', 'templates')
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const has = (/** @type {string} */ folder, /** @type {string} */ file) => existsSync(path.join(data, 'models', folder, file))
const ready = (/** @type {string} */ name) => readyTemplate(name, JSON.parse(readFileSync(path.join(templatesDir, `${name}.json`), 'utf8')), has, cardKinds(settings.gpu ?? '', vram))
const scenesDir = path.join(import.meta.dirname, '..', '.verify', 'studio-scenes')
const assets = path.join(import.meta.dirname, '..', 'src', 'renderer', 'assets', 'studio')
const originFile = path.join(assets, 'origem.json')
const today = new Date().toISOString().slice(0, 10)
mkdirSync(scenesDir, { recursive: true })

const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** Arquivos que o script deixou na pasta do motor: saem no fim. */
const made = new Set()
let failed = false
try {
  const objectInfo = await (await fetch(`${engine.url}/object_info`)).json()
  /** @param {Record<string, any>} graph @param {RegExp} kind */
  const make = async (graph, kind) => {
    const out = (await runGraph(engine.url, graph)).find(o => o.type === 'output' && !o.subfolder && kind.test(o.filename))
    if (!out) throw new Error('The engine returned nothing.')
    made.add(out.filename)
    return out.filename
  }

  if (stage === 'stills') {
    const seeds = Number(arg('--seeds')) || 4
    const template = ready(STILL)
    const keys = Object.keys(SCENES).filter(k => !arg('--only') || k === arg('--only'))
    const rows = []
    for (const key of keys) {
      const scene = SCENES[/** @type {keyof typeof SCENES} */ (key)]
      for (let s = 1; s <= seeds; s++) {
        const seed = 4100 + s
        const { prompt } = imagePrompt(template, objectInfo, { prompt: scene.still, width: W, height: H, batch: 1, seed })
        const file = await make(prompt, /\.png$/i)
        copyFileSync(path.join(outputDir, file), path.join(scenesDir, `${key}-${seed}.png`))
        rows.push({ key, seed })
        console.log(`${key} seed ${seed}`)
      }
    }
    writeFileSync(
      path.join(scenesDir, 'index.html'),
      `<!doctype html><meta charset="utf-8"><title>studio scenes</title><style>body{font:14px system-ui;background:#111;color:#eee;margin:24px}div{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:30px}figure{margin:0;width:420px}img{width:100%}</style>${keys.map(k => `<h2>${k}</h2><div>${rows.filter(r => r.key === k).map(r => `<figure><img src="${r.key}-${r.seed}.png"><figcaption>${r.key}=${r.seed}</figcaption></figure>`).join('')}</div>`).join('')}`,
    )
  } else {
    const picks = args.slice(1).filter(a => /^\w+=\d+$/.test(a)).map(a => a.split('=')).map(([key, seed]) => ({ key, seed: Number(seed) }))
    if (!picks.length || picks.some(p => !(p.key in SCENES))) throw new Error(`Pick scenes as key=seed, keys: ${Object.keys(SCENES).join(', ')}`)
    const spec = appSpec(ready(VIDEO), objectInfo)
    const picture = spec.controls.find(c => c.kind === 'image')
    if (!picture) throw new Error('The LTX workflow has no image input.')
    const origin = JSON.parse(readFileSync(originFile, 'utf8'))
    for (const { key, seed } of picks) {
      const scene = SCENES[/** @type {keyof typeof SCENES} */ (key)]
      const still = path.join(scenesDir, `${key}-${seed}.png`)
      if (!existsSync(still)) throw new Error(`No still ${path.basename(still)}: run "stills" first.`)
      const name = `studio-scene-${key}.png`
      copyFileSync(still, path.join(inputDir, name))
      const videoSeed = 5200 + seed
      const { prompt, size } = appPrompt(spec, { text: scene.motion, images: { [picture.id]: name }, format: '16:9', seconds: 5, seed: videoSeed })
      // Sem som: o do LTX é aleatório para um cartão (como no slide em vídeo do Carrossel).
      for (const n of Object.values(prompt)) if (n.class_type === 'CreateVideo') delete n.inputs.audio
      const t = Date.now()
      const file = await make(prompt, /\.(mp4|webm)$/i)
      rmSync(path.join(inputDir, name), { force: true })
      const to = path.join(assets, `card-${key}.mp4`)
      ffmpeg(['-i', path.join(outputDir, file), '-vf', 'scale=960:-2', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', to])
      ffmpeg(['-i', to, '-frames:v', '1', '-q:v', '3', path.join(assets, `card-${key}.jpg`)])
      const [w, h] = size ?? [0, 0]
      origin[`card-${key}`] = {
        origin: `Gerada pelo motor do FramesUI em ${today} (scripts/studio-scenes.mjs): a imagem no Z-Image Turbo (Apache-2.0), ${W}×${H}, seed ${seed}; o vídeo no LTX-2.3 22B de imagem para vídeo (LTX-2 Community License, a mesma do slide em vídeo do Carrossel), ${w}×${h}, 5 s, seed ${videoSeed}; reduzido para 960 px de largura, sem som. ${scene.note}`,
        prompt: scene.still,
        motion: scene.motion,
      }
      console.log(`${key}: ${path.relative(process.cwd(), to)} in ${Math.round((Date.now() - t) / 1000)} s`)
    }
    writeFileSync(originFile, `${JSON.stringify(origin, null, 2)}\n`)
  }
} catch (err) {
  console.error('studio-scenes:', /** @type {Error} */ (err).message)
  failed = true
} finally {
  for (const file of made) rmSync(path.join(outputDir, file), { force: true })
  await engine.stop()
  if (failed) process.exitCode = 1
}

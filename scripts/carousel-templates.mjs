// As imagens das prévias dos modelos do Carrossel (src/engine/carousel-templates.mjs), feitas no próprio motor pelo mesmo caminho do
// Carrossel: o FLUX.2 Klein (Apache-2.0) com o visual (look) do modelo e a cena da capa do exemplo (slidePrompt); no Panorama, a
// faixa inteira cortada nos slides (panoramaPrompt). Feche o FramesUI antes: a placa fica com este script. Duas etapas:
// 1. make [--seeds 2] [--only <id>]: cada modelo em várias seeds, em .verify/carousel-templates/ com uma página para escolher olhando.
// 2. keep <id>=<seed> ...: a escolhida vai, reduzida, para src/renderer/assets/carousel (<id>.jpg; no Panorama, <id>-1..3.jpg), com
//    a origem em origem.json. O texto dos slides não está na imagem: a galeria desenha na hora, no idioma da pessoa. Nada entra no
//    Histórico.
// Uso: node scripts/carousel-templates.mjs make | node scripts/carousel-templates.mjs keep luxe=2 poster=1 ...
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { CAROUSEL_TEMPLATES } from '../src/engine/carousel-templates.mjs'
import { panoramaPrompt, slidePrompt } from '../src/engine/carousel.mjs'
import { runGraph } from '../src/engine/client.mjs'
import { EDIT_ENCODERS } from '../src/engine/edit.mjs'
import { framesNodes, withFramesCrop } from '../src/engine/framesnodes.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'

const FORMAT = '4:5'
const args = process.argv.slice(2)
const stage = args[0]
if (stage !== 'make' && stage !== 'keep') throw new Error('Usage: node scripts/carousel-templates.mjs make [--seeds 2] [--only <id>] | keep <id>=<seed> ...')
const arg = (/** @type {string} */ name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const ffmpeg = (/** @type {string[]} */ a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a])

const home = framesHome()
const { data } = enginePaths(home)
const outputDir = path.join(data, 'output')
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const has = (/** @type {string} */ folder, /** @type {string} */ file) => existsSync(path.join(data, 'models', folder, file))
const shots = path.join(import.meta.dirname, '..', '.verify', 'carousel-templates')
const assets = path.join(import.meta.dirname, '..', 'src', 'renderer', 'assets', 'carousel')
const originFile = path.join(assets, 'origem.json')
const today = new Date().toISOString().slice(0, 10)
mkdirSync(shots, { recursive: true })
mkdirSync(assets, { recursive: true })
const encoder = EDIT_ENCODERS.find(f => has('text_encoders', f))
if (!encoder) throw new Error('FLUX.2 Klein text encoder is not on this computer.')
const gan = has('upscale_models', 'RealESRGAN_x4plus.safetensors') ? 'RealESRGAN_x4plus.safetensors' : null
/** O nome de cada imagem do modelo: uma só, ou uma por slide no Panorama. */
const names = (/** @type {(typeof CAROUSEL_TEMPLATES)[number]} */ t, /** @type {number} */ seed) => (t.panorama ? t.demo.map((_, i) => `${t.id}-${seed}-${i + 1}.png`) : [`${t.id}-${seed}.png`])

if (stage === 'keep') {
  const picks = args.slice(1).filter(a => /^[\w-]+=\d+$/.test(a)).map(a => a.split('=')).map(([id, seed]) => ({ t: CAROUSEL_TEMPLATES.find(x => x.id === id), seed: Number(seed) }))
  if (!picks.length || picks.some(p => !p.t)) throw new Error(`Pick as id=seed, ids: ${CAROUSEL_TEMPLATES.map(t => t.id).join(', ')}`)
  const origin = existsSync(originFile) ? JSON.parse(readFileSync(originFile, 'utf8')) : {}
  for (const { t, seed } of picks) {
    if (!t) continue
    names(t, seed).forEach((name, i) => {
      const from = path.join(shots, name)
      if (!existsSync(from)) throw new Error(`No ${name}: run "make" first.`)
      const to = path.join(assets, t.panorama ? `${t.id}-${i + 1}.jpg` : `${t.id}.jpg`)
      // Metade do tamanho do slide (540 px de largura): a galeria mostra pequeno, e o app fica leve.
      ffmpeg(['-i', from, '-vf', 'scale=540:-2', '-q:v', '4', to])
    })
    origin[t.id] = {
      origin: `Gerada pelo motor do FramesUI em ${today} (scripts/carousel-templates.mjs): FLUX.2 Klein 4B (Apache-2.0), formato ${FORMAT}, seed ${seed}${t.panorama ? ', uma faixa só cortada nos 3 slides (panoramaPrompt)' : ''}; reduzida para 540 px de largura. O texto é desenhado pela galeria na hora.`,
      look: t.look,
      scenes: t.demo.filter(s => s.scene).map(s => s.scene),
    }
    console.log(`${t.id}: kept seed ${seed}`)
  }
  writeFileSync(originFile, `${JSON.stringify(origin, null, 2)}\n`)
} else {
  const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
  /** Arquivos que o script deixou na pasta do motor: saem no fim. */
  const made = new Set()
  let failed = false
  try {
    const known = await (await fetch(`${engine.url}/object_info`)).json()
    const seeds = Number(arg('--seeds')) || 2
    const list = CAROUSEL_TEMPLATES.filter(t => !arg('--only') || t.id === arg('--only'))
    const rows = []
    for (const t of list) {
      for (let s = 1; s <= seeds; s++) {
        const seed = 7300 + s
        const at = Date.now()
        const graph = t.panorama
          ? withFramesCrop(panoramaPrompt({ scenes: t.demo.map(d => String(d.scene)), look: t.look, encoder, seed, format: FORMAT, gan }), framesNodes(known))
          : slidePrompt({ scene: String(t.demo[0].scene), look: t.look, place: t.style.coverPlace ?? 'bottom', n: 1, total: t.demo.length, encoder, seed, format: FORMAT, refs: [], open: t.style.frame !== 'card' })
        const outputs = await runGraph(engine.url, graph)
        const files = t.panorama ? t.demo.map((_, i) => outputs.find(o => o.node === `slide${i}` && o.type === 'output')) : [outputs.find(o => o.type === 'output' && !o.subfolder)]
        if (files.some(f => !f)) throw new Error(`${t.id}: the engine returned nothing.`)
        names(t, seed).forEach((name, i) => {
          const f = /** @type {{ filename: string }} */ (files[i])
          made.add(f.filename)
          copyFileSync(path.join(outputDir, f.filename), path.join(shots, name))
        })
        rows.push({ t, seed })
        console.log(`${t.id} seed ${seed} in ${Math.round((Date.now() - at) / 1000)} s`)
      }
    }
    writeFileSync(
      path.join(shots, 'index.html'),
      `<!doctype html><meta charset="utf-8"><title>carousel templates</title><style>body{font:14px system-ui;background:#111;color:#eee;margin:24px}div{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:30px}figure{margin:0;width:260px}img{width:100%}</style>${list.map(t => `<h2>${t.id}</h2><div>${rows.filter(r => r.t === t).flatMap(r => names(t, r.seed).map(n => `<figure><img src="${n}"><figcaption>${t.id}=${r.seed}</figcaption></figure>`)).join('')}</div>`).join('')}`,
    )
  } catch (err) {
    console.error('carousel-templates:', /** @type {Error} */ (err).message)
    failed = true
  } finally {
    for (const file of made) rmSync(path.join(outputDir, file), { force: true })
    await engine.stop()
    if (failed) process.exitCode = 1
  }
}

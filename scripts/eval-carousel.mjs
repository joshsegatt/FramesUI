// Mede o Carrossel no motor, sem o app (feche o FramesUI antes: a placa fica com este script).
// 1. Planos: o modelo de texto local (o primeiro de BRAINS que cabe na placa, como no app) planeja temas em vários idiomas, de 6 a
//    20 slides, com e sem panorama; conta quantos saem certos em até 3 respostas (como o app tenta), o tempo, os layouts usados
//    e as figuras dos slides "number" (para conferir à mão que não inventou estatística). Meta: PLAN_GOAL.
// 2. --check: a conferência de consistência. Gabarito montado no próprio motor a partir dos carrosséis do Histórico: para cada um,
//    a capa escolhida contra um slide novo feito como o app faz (a capa como referência de estilo: deve passar) e contra dois
//    slides da mesma cena com outro visual, sem a capa (outra técnica e outra paleta: devem ser pegos). Meta: CHECK_CAUGHT dos
//    destoantes pegos e CHECK_ACCEPTED dos certos aceitos.
// Resultado e imagens em .verify/eval-carousel/<rodada>/ (as imagens saem da pasta do motor e nunca entram no Histórico).
// Uso: npm run eval:carousel [-- --check] [--only plans|check] [--n <temas>]
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { BRAIN_INFO, BRAINS, brainGraph, EYES } from '../src/engine/agent.mjs'
import { carouselPrompt, carouselSystem, checkPrompt, checkSystem, readCarousel, readCheck, slidePrompt } from '../src/engine/carousel.mjs'
import { options, runGraph } from '../src/engine/client.mjs'
import { EDIT_ENCODERS } from '../src/engine/edit.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'

const PLAN_GOAL = 0.85
const CHECK_CAUGHT = 0.7
const CHECK_ACCEPTED = 0.9

const args = process.argv.slice(2)
const arg = (/** @type {string} */ name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const only = arg('--only') ?? (args.includes('--check') ? 'all' : 'plans')
const n = Number(arg('--n')) || Infinity

/** Temas: idioma da resposta, quantos slides, panorama. Sem pedido do banco do eval:image. */
const BRIEFS = [
  { lang: 'Brazilian Portuguese', brief: '5 dicas para regar plantas no verão, para uma loja de jardinagem', slides: 6 },
  { lang: 'Brazilian Portuguese', brief: 'como fazer pão caseiro sem sova, passo a passo', slides: 7 },
  { lang: 'Brazilian Portuguese', brief: 'café ou chá à tarde: qual escolher para dormir bem', slides: 5 },
  { lang: 'Brazilian Portuguese', brief: '20 lugares para conhecer em Portugal numa primeira viagem', slides: 20 },
  { lang: 'English', brief: 'why our bakery uses only stone-ground flour, for a small family bakery', slides: 6 },
  { lang: 'English', brief: 'a sunrise walk along a quiet beach, from the dunes to the pier', slides: 5, panorama: true },
  { lang: 'English', brief: '12 desk stretches for people who work from home', slides: 12 },
  { lang: 'Spanish', brief: 'errores comunes al empezar a correr y cómo evitarlos', slides: 8 },
  { lang: 'Spanish', brief: 'recorrido por un valle de montaña al atardecer', slides: 4, panorama: true },
  { lang: 'German', brief: 'Fahrrad oder Auto in der Stadt: ein Vergleich für Pendler', slides: 6 },
  { lang: 'French', brief: '10 idées de goûters sains pour le bureau', slides: 10 },
  { lang: 'Japanese', brief: '初心者向けの観葉植物の育て方', slides: 6 },
].slice(0, n)

const home = framesHome()
const { data } = enginePaths(home)
const outputDir = path.join(data, 'output')
const inputDir = path.join(data, 'input')
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')
const runDir = path.join(import.meta.dirname, '..', '.verify', 'eval-carousel', stamp)
mkdirSync(runDir, { recursive: true })

const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** @type {Record<string, unknown>} */
const result = { stamp }
let failed = false
try {
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  /** @param {[string, string][]} list */
  const pick = list => {
    const found = list.map(([file, type]) => ({ name: have.find(f => path.basename(f) === file), type, info: /** @type {any} */ (BRAIN_INFO)[file] })).filter(b => b.name)
    return found.find(b => !b.info?.minVram || !vram || vram >= b.info.minVram) ?? found[0]
  }
  /** @param {{ name?: string, type: string }} brain @param {string} system @param {string} prompt @param {number} max @param {any[]} [images] */
  const ask = async (brain, system, prompt, max, images = []) => {
    /** @type {unknown} */
    let answer
    await runGraph(engine.url, brainGraph(/** @type {string} */ (brain.name), brain.type, system, prompt, { images, max }), undefined, undefined, undefined, undefined, { onOutputs: o => (answer = o.out?.text?.[0]) })
    return String(answer ?? '')
  }

  if (only === 'plans' || only === 'all') {
    const brain = pick(BRAINS)
    if (!brain?.name) throw new Error('No local text model (BRAINS in src/engine/agent.mjs).')
    console.log(`plans with ${path.basename(brain.name)}`)
    const plans = []
    for (const b of BRIEFS) {
      const system = carouselSystem({ lang: b.lang, slides: b.slides, anchors: [], panorama: !!b.panorama })
      let prompt = carouselPrompt(b.brief, '4:5', b.slides)
      const t = Date.now()
      /** @type {any} */
      let read = null
      let tries = 0
      const answers = []
      for (tries = 1; tries <= 3; tries++) {
        const answer = await ask(brain, system, prompt, Math.max(1600, 300 + 130 * b.slides))
        answers.push(answer)
        read = readCarousel(answer, { slides: b.slides, panorama: !!b.panorama, brief: b.brief })
        if (read.plan || read.refused) break
        prompt = `${carouselPrompt(b.brief, '4:5', b.slides)}\nYour last answer had these problems, fix them: ${read.errors.join(' ')}`
      }
      const seconds = (Date.now() - t) / 1000
      const plan = read?.plan
      const roles = plan ? plan.slides.map((/** @type {any} */ s) => s.role) : []
      const stats = plan ? plan.slides.filter((/** @type {any} */ s) => s.role === 'number').map((/** @type {any} */ s) => `${s.stat} ${s.headline}`) : []
      plans.push({ ...b, ok: !!plan, tries: Math.min(tries, 3), seconds, roles, type: plan?.type, stats, errors: plan ? [] : (read?.errors ?? [read?.refused]), plan, answers })
      console.log(`${plan ? 'ok ' : 'FAIL'} ${b.slides}${b.panorama ? 'p' : ' '} ${String(Math.min(tries, 3))}x ${seconds.toFixed(1)}s ${plan?.type ?? '-'} [${roles.join(' ')}] ${stats.join(' | ')}${plan ? '' : ` ${(read?.errors ?? []).slice(0, 2).join(' ')}`}`)
    }
    const ok = plans.filter(p => p.ok).length / plans.length
    const mix = Object.fromEntries([...new Set(plans.flatMap(p => p.roles))].map(r => [r, plans.flatMap(p => p.roles).filter(x => x === r).length]))
    console.log(`plans: ${(ok * 100).toFixed(0)}% ok (goal ${PLAN_GOAL * 100}%), ${(plans.reduce((s, p) => s + p.tries, 0) / plans.length).toFixed(2)} answers per plan, layouts ${JSON.stringify(mix)}`)
    result.plans = { model: path.basename(brain.name), ok, mix, cases: plans }
    if (ok < PLAN_GOAL) failed = true
  }

  if (only === 'check' || only === 'all') {
    const eyes = pick(EYES)
    if (!eyes?.name) throw new Error('No local vision model (EYES in src/engine/agent.mjs).')
    const encoder = EDIT_ENCODERS.map(e => have.find(f => path.basename(f) === e)).find(Boolean)
    if (!encoder) throw new Error('No FLUX.2 Klein text encoder.')
    // O gabarito. Seis visuais feitos aqui (capa do texto, dois slides com a capa de referência, como o app faz), cada um com dois
    // destoantes: outra técnica e, na mesma técnica, outra paleta e luz (o destoante sutil). Mais os carrosséis do Histórico com a
    // capa escolhida ainda na pasta de entrada (só fotos de jardim, da prova: um slide novo certo e dois destoantes cada).
    /** @type {{ look: string, cover: string, scenes: string[], medium: string, palette: string }[]} */
    const SETS = [
      { look: 'soft watercolor illustration, pastel pink and mint palette, gentle morning light, dreamy mood', cover: 'a small cottage garden with a wooden bench', scenes: ['a cat sleeping on a windowsill between flower pots', 'close-up of a teacup and an open book on a garden table'], medium: 'realistic photo, natural daylight, true-to-life colors', palette: 'watercolor illustration in a dark palette of navy blue and black, stormy night light, gloomy mood' },
      { look: '3D clay render, bright primary colors, soft studio lighting, playful mood', cover: 'a tiny toy city street with a red bus', scenes: ['a small bakery shop with loaves of bread in the window', 'a little character riding a bicycle through a park'], medium: 'pencil sketch on white paper, monochrome graphite lines', palette: '3D clay render, muted brown and grey palette, dim gloomy light, sad mood' },
      { look: 'warm film photography, golden hour, amber and teal tones, nostalgic mood', cover: 'a surfer walking along a beach carrying a surfboard', scenes: ['close-up of sandy feet near the waterline', 'a beach kiosk with colorful towels hanging'], medium: 'flat vector illustration, bold saturated colors, thick outlines, cartoon style', palette: 'film photography, cold blue winter light, desaturated grey tones, overcast sky' },
      { look: 'flat vector illustration, pastel lilac and yellow palette, clean simple shapes, friendly mood', cover: 'a person working on a laptop at a home desk', scenes: ['a potted plant and a coffee mug on a desk', 'a person stretching their arms next to a window'], medium: 'realistic photo, soft window light, true-to-life colors', palette: 'flat vector illustration, dark red and black palette, harsh aggressive mood' },
      { look: 'black and white documentary photography, high contrast, film grain, serious mood', cover: 'an old fisherman mending a net on a pier', scenes: ['small fishing boats tied in a harbor', 'close-up of weathered hands holding a rope'], medium: 'colorful anime illustration, cel shading, vivid colors', palette: 'documentary photography in vivid saturated colors, bright sunny midday light' },
      { look: 'neon cyberpunk digital art, magenta and cyan glow, rainy night, intense mood', cover: 'a street food stall in a futuristic city', scenes: ['a robot cat sitting on a rooftop', 'close-up of a steaming bowl of noodles'], medium: 'pencil sketch on paper, monochrome graphite', palette: 'digital art in soft daylight, beige and white palette, calm peaceful mood' },
    ]
    /** @type {Map<string, { cover: string, folder: 'input' | 'output', look: string, same: string[], medium: string, palette: string, scene: string }>} */
    const sets = new Map()
    let seed = 1000
    const make = async (/** @type {any} */ graph) => {
      graph.save.inputs.filename_prefix = 'FramesEvalCarousel'
      const out = (await runGraph(engine.url, graph)).find(o => o.type === 'output' && !o.subfolder)
      if (!out) throw new Error('The engine returned no image.')
      return out.filename
    }
    for (const [i, s] of SETS.entries()) {
      const cover = await make(slidePrompt({ scene: s.cover, look: s.look, place: 'bottom', n: 1, total: 3, encoder, seed: seed++, format: '4:5', refs: [] }))
      sets.set(`look${i + 1}`, { cover, folder: 'output', look: s.look, same: s.scenes, medium: s.medium, palette: s.palette, scene: s.scenes[0] })
    }
    const history = JSON.parse(readFileSync(path.join(data, 'frames-history.json'), 'utf8'))
    for (const e of history) {
      if (!e.carousel || !(e.slide > 0) || sets.has(e.carousel)) continue
      const cover = Object.values(e.graph ?? {}).find((/** @type {any} */ x) => x.class_type === 'LoadImage' && /^frames_carrossel/.test(x.inputs?.image))
      const text = String(Object.values(e.graph ?? {}).find((/** @type {any} */ x) => x.class_type === 'CLIPTextEncode')?.inputs?.text ?? '')
      const look = /Look: (.*?)\. Use:/.exec(text)?.[1] ?? ''
      const file = /** @type {any} */ (cover)?.inputs?.image
      const scene = `${String(e.prompt).replace(/[.\s]+$/, '')}, seen from another angle`
      if (file && look && existsSync(path.join(inputDir, file)))
        sets.set(e.carousel, { cover: file, folder: 'input', look, same: [scene], scene, medium: 'flat vector illustration, bold saturated primary colors, thick black outlines, cartoon style', palette: 'photograph at night, dark moody scene lit by neon magenta and deep blue lights, high contrast' })
    }
    console.log(`check: ${sets.size} carousels, judge ${path.basename(eyes.name)}`)
    /** @type {{ set: string, kind: 'same' | 'medium' | 'palette', look: string, file: string, verdict?: any }[]} */
    const pairs = []
    for (const [id, s] of sets) {
      // Como o app faz: a capa escolhida como referência de estilo, o mesmo visual, cada slide uma cena.
      const ref = { image: s.folder === 'output' ? `${s.cover} [output]` : s.cover, kind: /** @type {const} */ ('style'), width: 1024, height: 1280 }
      for (const scene of s.same) pairs.push({ set: id, kind: 'same', look: s.look, file: await make(slidePrompt({ scene, look: s.look, place: 'top', n: 2, total: 3, encoder, seed: seed++, format: '4:5', refs: [ref] })) })
      // Outra técnica, e outra paleta e luz na mesma técnica: o que o Klein às vezes faz quando o slide se afasta da capa.
      pairs.push({ set: id, kind: 'medium', look: s.look, file: await make(slidePrompt({ scene: s.scene, look: s.medium, place: 'top', n: 2, total: 3, encoder, seed: seed++, format: '4:5', refs: [] })) })
      pairs.push({ set: id, kind: 'palette', look: s.look, file: await make(slidePrompt({ scene: s.scene, look: s.palette, place: 'top', n: 2, total: 3, encoder, seed: seed++, format: '4:5', refs: [] })) })
      process.stdout.write(`\rmade ${pairs.length}`)
    }
    process.stdout.write('\n')
    const times = []
    for (const p of pairs) {
      const s = /** @type {{ cover: string, folder: 'input' | 'output' }} */ (sets.get(p.set))
      const t = Date.now()
      const answer = await ask(eyes, checkSystem, checkPrompt(p.look), 120, [{ file: s.cover, folder: s.folder, mp: 0.5 }, { file: p.file, mp: 0.5 }])
      times.push((Date.now() - t) / 1000)
      p.verdict = { ...readCheck(answer), raw: answer }
      console.log(`${p.set.slice(0, 8).padEnd(8)} ${p.kind.padEnd(7)} ${p.verdict.same === undefined ? '??' : p.verdict.same ? 'same' : 'DIFF'} ${p.verdict.why ?? answer.slice(0, 80)}`)
    }
    const right = pairs.filter(p => p.kind === 'same')
    const wrong = pairs.filter(p => p.kind !== 'same')
    const accepted = right.filter(p => p.verdict.same === true).length / right.length
    const caught = wrong.filter(p => p.verdict.same === false).length / wrong.length
    const byKind = Object.fromEntries(['medium', 'palette'].map(k => [k, `${wrong.filter(p => p.kind === k && p.verdict.same === false).length}/${wrong.filter(p => p.kind === k).length}`]))
    const unread = pairs.filter(p => p.verdict.same === undefined).length
    times.sort((a, b) => a - b)
    console.log(`check: caught ${(caught * 100).toFixed(0)}% (${JSON.stringify(byKind)}, goal ${CHECK_CAUGHT * 100}%), accepted ${(accepted * 100).toFixed(0)}% (goal ${CHECK_ACCEPTED * 100}%), ${unread} out of format, ${times[times.length >> 1].toFixed(1)} s each`)
    result.check = { judge: path.basename(eyes.name), caught, accepted, byKind, unread, pairs }
    if (caught < CHECK_CAUGHT || accepted < CHECK_ACCEPTED) failed = true
    // As imagens saem da pasta do motor para a rodada (nunca ficam no Histórico nem na pasta de resultados).
    for (const file of [...pairs.map(p => p.file), ...[...sets.values()].filter(s => s.folder === 'output').map(s => s.cover)]) {
      const from = path.join(outputDir, file)
      if (existsSync(from)) {
        copyFileSync(from, path.join(runDir, file))
        rmSync(from)
      }
    }
  }
} catch (err) {
  console.error('eval:carousel:', /** @type {Error} */ (err).message)
  failed = true
} finally {
  writeFileSync(path.join(runDir, 'result.json'), JSON.stringify(result, null, 1))
  await engine.stop()
  console.log(`result: ${path.relative(process.cwd(), runDir)}`)
  if (failed) process.exitCode = 1
}

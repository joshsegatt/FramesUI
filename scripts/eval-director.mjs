// Mede o Modo Diretor no motor, sem o app (feche o FramesUI antes: a placa fica com este script).
// 1. Roteiros: o modelo de texto local (o primeiro de BRAINS que cabe na placa, como no app) escreve o roteiro de ideias em vários
//    idiomas, gêneros, formatos e durações; conta quantos saem certos em até 3 respostas (como o app tenta), o tempo, os planos, a
//    soma dos segundos e quantos itens da ficha de cada personagem vieram; a última ideia usa um personagem salvo (Elementos), que
//    tem de estar no filme. Meta: PLAN_GOAL.
// 2. --film: um filme inteiro pelo mesmo caminho do app, a partir do roteiro da primeira ideia (ou de --idea): folha de cada
//    personagem e de cada lugar no Klein, o primeiro quadro de cada plano com as folhas de referência (ou o último quadro do plano
//    anterior, quando ele continua), a conferência de cada quadro pelo modelo que vê (refeito uma vez quando reprova), um vídeo
//    por plano no Wan 2.2 5B e a montagem no motor. Mede o tempo de cada etapa e quantos quadros passaram de primeira.
// Resultado, imagens e vídeos em .verify/eval-director/<rodada>/ (saem da pasta do motor e nunca entram no Histórico).
// Uso: npm run eval:director [-- --film] [--only plans|film] [--n <ideias>] [--idea "<texto>"] [--seconds 15] [--format 9:16]
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { BRAIN_INFO, BRAINS, brainGraph, EYES } from '../src/engine/agent.mjs'
import { options, runGraph } from '../src/engine/client.mjs'
import { castText, checkShotPrompt, checkShotSystem, directorPrompt, directorSystem, filmSize, frameText, joinPrompt, keepSaved, lastFramePrompt, motionText, placeText, readDirector, readShotCheck, SHEET_SIZE, stillPrompt, TRAITS } from '../src/engine/director.mjs'
import { EDIT_ENCODERS } from '../src/engine/edit.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { VIDEO_TEMPLATE, videoPrompt } from '../src/engine/video.mjs'

const PLAN_GOAL = 0.85

const args = process.argv.slice(2)
const arg = (/** @type {string} */ name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const only = arg('--only') ?? (args.includes('--film') ? 'all' : 'plans')
const n = Number(arg('--n')) || Infinity

/** Ideias: idioma da resposta, duração e formato. Sem pedido do banco do eval:image. */
const IDEAS = [
  { lang: 'English', idea: 'a lone astronaut finds a glowing door in the desert and steps through it, cinematic and mysterious', seconds: 15, format: '9:16' },
  { lang: 'Brazilian Portuguese', idea: 'um pescador velho volta ao mar numa manhã de neblina e encontra algo brilhando na rede', seconds: 20, format: '16:9' },
  { lang: 'Brazilian Portuguese', idea: 'comercial de 15 segundos de um café artesanal, da torra à xícara, clima aconchegante', seconds: 15, format: '9:16' },
  { lang: 'Brazilian Portuguese', idea: 'uma menina corre na chuva para pegar o último ônibus da noite, suspense e alívio no fim', seconds: 30, format: '9:16' },
  { lang: 'English', idea: 'a chef plates a dessert in a busy restaurant kitchen, fast cuts, energetic', seconds: 12, format: '16:9' },
  { lang: 'English', idea: 'two old friends meet again on a train platform after many years, warm and emotional', seconds: 25, format: '16:9' },
  { lang: 'Spanish', idea: 'un ciclista sube una montaña al amanecer y llega a la cima justo cuando sale el sol', seconds: 20, format: '9:16' },
  { lang: 'Spanish', idea: 'una casa abandonada en el bosque, alguien entra con una linterna, terror', seconds: 15, format: '16:9' },
  { lang: 'French', idea: 'une fleuriste ouvre sa boutique un matin de printemps à Paris', seconds: 15, format: '9:16' },
  { lang: 'German', idea: 'ein Roboter repariert nachts eine alte Straßenlaterne in einer leeren Stadt', seconds: 20, format: '16:9' },
  { lang: 'Japanese', idea: '雪の降る夜、小さなラーメン屋に最後の客がやって来る', seconds: 15, format: '9:16' },
  { lang: 'Simplified Chinese', idea: '一只小狐狸在秋天的森林里寻找回家的路', seconds: 20, format: '16:9' },
  // Com um personagem salvo (Elementos, chamado com @ na ideia): ele tem de estar no filme, com a ficha salva.
  {
    lang: 'Brazilian Portuguese',
    idea: '@Mara volta ao deserto à noite e encontra a porta de luz apagada',
    seconds: 15,
    format: '9:16',
    saved: [{ kind: 'cast', name: 'Mara', look: 'a determined woman astronaut in her thirties', traits: { face: 'oval face, small scar on the left eyebrow', skin: 'warm light olive skin', eyes: 'dark brown almond eyes', hair: 'short black chin-length bob', outfit: 'worn white spacesuit with orange stripes, no helmet', feet: 'heavy white space boots' } }],
  },
].slice(0, n)

const home = framesHome()
const { data, engine: engineDir } = enginePaths(home)
const outputDir = path.join(data, 'output')
const templatesDir = path.join(engineDir, '.venv', 'Lib', 'site-packages', 'comfyui_workflow_templates_json', 'templates')
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')
const runDir = path.join(import.meta.dirname, '..', '.verify', 'eval-director', stamp)
mkdirSync(runDir, { recursive: true })

const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** @type {Record<string, any>} */
const result = { stamp }
/** Arquivos que o script deixou na pasta do motor: vão para a rodada no fim. */
const made = new Set()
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
  const brain = pick(BRAINS)
  if (!brain?.name) throw new Error('No local text model (BRAINS in src/engine/agent.mjs).')
  /** Roteiro como o app faz: até 3 respostas, com os problemas de volta. @param {{ lang: string, idea: string, seconds: number, format: any, saved?: any[] }} b */
  const planOf = async b => {
    const system = directorSystem({ lang: b.lang })
    const first = () => directorPrompt(b.idea, b.format, b.seconds, b.saved ?? [])
    let prompt = first()
    /** @type {any} */
    let read = null
    let tries = 0
    const answers = []
    for (tries = 1; tries <= 3; tries++) {
      const answer = await ask(brain, system, prompt, 3600)
      answers.push(answer)
      read = readDirector(answer, { seconds: b.seconds })
      if (read.plan || read.refused) break
      prompt = `${first()}\nYour last answer had these problems, fix them: ${read.errors.join(' ')}`
    }
    if (read?.plan && b.saved?.length) read = { ...read, plan: keepSaved(read.plan, b.saved) }
    return { read, tries: Math.min(tries, 3), answers }
  }

  if (only === 'plans' || only === 'all') {
    console.log(`plans with ${path.basename(brain.name)}`)
    const plans = []
    for (const b of IDEAS) {
      const t = Date.now()
      let { read, tries, answers } = await planOf(b)
      const seconds = (Date.now() - t) / 1000
      // O personagem salvo tem de estar no filme (o nome é o que liga a ficha salva).
      const lost = (b.saved ?? []).filter((/** @type {any} */ e) => !read?.plan?.[e.kind].some((/** @type {any} */ m) => m.name.toLowerCase() === e.name.toLowerCase())).map((/** @type {any} */ e) => e.name)
      const plan = lost.length ? null : read?.plan
      if (lost.length) read = { errors: [`saved element not in the film: ${lost.join(', ')}`] }
      // Quantos itens da ficha o modelo preencheu, de 9 por personagem.
      const traits = plan?.cast.length ? plan.cast.reduce((/** @type {number} */ s, /** @type {any} */ c) => s + Object.keys(c.traits ?? {}).length, 0) / plan.cast.length : 0
      const total = plan ? plan.shots.reduce((/** @type {number} */ s, /** @type {any} */ x) => s + x.seconds, 0) : 0
      const sizes = plan ? plan.shots.map((/** @type {any} */ s) => `${s.size}/${s.camera}${s.after === 'continue' ? '+' : ''}`) : []
      plans.push({ ...b, ok: !!plan, tries, seconds, total, sizes, traits, errors: plan ? [] : (read?.errors ?? [read?.refused]), plan, answers })
      console.log(`${plan ? 'ok ' : 'FAIL'} ${b.lang.slice(0, 10).padEnd(10)} ${b.seconds}s->${total}s ${tries}x ${seconds.toFixed(1)}s ${plan ? `${plan.genre} cast ${plan.cast.length} (${traits.toFixed(1)}/${TRAITS.length} traits) places ${plan.places.length} [${sizes.join(' ')}]` : (read?.errors ?? [read?.refused]).slice(0, 2).join(' ')}`)
    }
    const ok = plans.filter(p => p.ok).length / plans.length
    console.log(`plans: ${(ok * 100).toFixed(0)}% ok (goal ${PLAN_GOAL * 100}%), ${(plans.reduce((s, p) => s + p.tries, 0) / plans.length).toFixed(2)} answers per plan, ${(plans.reduce((s, p) => s + p.seconds, 0) / plans.length).toFixed(1)} s per plan`)
    result.plans = { model: path.basename(brain.name), ok, cases: plans }
    if (ok < PLAN_GOAL) failed = true
  }

  if (only === 'film' || only === 'all') {
    const b = { ...IDEAS[0], ...(arg('--idea') ? { idea: String(arg('--idea')), lang: 'English' } : {}), ...(arg('--seconds') ? { seconds: Number(arg('--seconds')) } : {}), ...(arg('--format') ? { format: String(arg('--format')) } : {}) }
    const encoder = EDIT_ENCODERS.map(e => have.find(f => path.basename(f) === e)).find(Boolean)
    if (!encoder) throw new Error('No FLUX.2 Klein text encoder.')
    const eyes = pick(EYES)
    const t0 = Date.now()
    const { read } = await planOf(b)
    if (!read?.plan) throw new Error(`No film plan: ${JSON.stringify(read?.errors ?? read?.refused)}`)
    /** @type {import('../src/engine/director.mjs').FilmPlan} */
    const plan = read.plan
    const times = { plan: (Date.now() - t0) / 1000, sheets: 0, frames: 0, checks: 0, clips: 0, join: 0 }
    console.log(`film "${plan.title}" ${plan.genre}, ${plan.shots.length} shots, look: ${plan.look}`)
    let seed = 7000
    /** @param {Record<string, any>} graph @param {RegExp} kind */
    const make = async (graph, kind = /\.png$/i) => {
      const out = (await runGraph(engine.url, graph)).find(o => o.type === 'output' && !o.subfolder && kind.test(o.filename))
      if (!out) throw new Error('The engine returned nothing.')
      made.add(out.filename)
      return out.filename
    }
    const [w, h] = filmSize(/** @type {any} */ (b.format))
    // Elenco: folha de cada personagem e imagem de cada lugar.
    let t = Date.now()
    /** @type {Record<string, string>} */
    const sheets = {}
    for (const c of plan.cast) sheets[c.id] = await make(stillPrompt({ text: castText(c, plan.look), encoder, seed: seed++, width: SHEET_SIZE[0], height: SHEET_SIZE[1], refs: [] }))
    for (const p of plan.places) sheets[p.id] = await make(stillPrompt({ text: placeText(p, plan.look), encoder, seed: seed++, width: w, height: h, refs: [] }))
    times.sheets = (Date.now() - t) / 1000
    console.log(`cast and places: ${Object.keys(sheets).length} in ${times.sheets.toFixed(0)} s`)
    // Storyboard, conferência e vídeo, plano a plano (o "continue" precisa do vídeo do plano anterior).
    const template = JSON.parse(readFileSync(path.join(templatesDir, `${VIDEO_TEMPLATE}.json`), 'utf8'))
    const objectInfo = await (await fetch(`${engine.url}/object_info`)).json()
    /** @type {{ frame: string, clip: string, check: any, redone: boolean, from: 'refs' | 'last' }[]} */
    const shots = []
    for (const [i, shot] of plan.shots.entries()) {
      const prev = shots[i - 1]
      t = Date.now()
      /** @type {string} */
      let frame
      let from = /** @type {'refs' | 'last'} */ ('refs')
      const refs = [
        ...shot.cast.map(id => ({ image: `${sheets[id]} [output]`, width: SHEET_SIZE[0], height: SHEET_SIZE[1], kind: /** @type {const} */ ('character') })),
        ...(sheets[shot.place] ? [{ image: `${sheets[shot.place]} [output]`, width: w, height: h, kind: /** @type {const} */ ('style') }] : []),
      ].slice(0, 3)
      const newFrame = () => make(stillPrompt({ text: frameText(plan, shot, shot.cast.length > 0), encoder, seed: seed++, width: w, height: h, refs }))
      if (prev && plan.shots[i - 1].after === 'continue') {
        frame = await make(lastFramePrompt(prev.clip, plan.shots[i - 1].seconds))
        from = 'last'
      } else frame = await newFrame()
      times.frames += (Date.now() - t) / 1000
      // Conferência contra as folhas (só com personagem e com o modelo que vê); reprovado, refaz uma vez.
      let check = null
      let redone = false
      if (eyes?.name && shot.cast.length && from === 'refs') {
        t = Date.now()
        const see = () => ask(eyes, checkShotSystem, checkShotPrompt(plan, shot), 120, [...shot.cast.map(id => ({ file: sheets[id], mp: 0.5 })), { file: frame, mp: 0.5 }])
        check = { ...readShotCheck(await see()) }
        if (check.ok === false) {
          frame = await newFrame()
          redone = true
          check = { first: check, ...readShotCheck(await see()) }
        }
        times.checks += (Date.now() - t) / 1000
      }
      t = Date.now()
      const built = videoPrompt(template, objectInfo, { prompt: motionText(plan, shot), format: b.format, quality: 'full', seconds: shot.seconds, seed: seed++, image: `${frame} [output]` })
      const clip = await make(built.prompt, /\.(mp4|webm)$/i)
      times.clips += (Date.now() - t) / 1000
      shots.push({ frame, clip, check, redone, from })
      console.log(`shot ${i + 1} ${shot.size}/${shot.camera} ${shot.seconds}s from ${from}${check ? ` check ${check.ok}${redone ? ` (redone: ${check.first?.why})` : ''}` : ''} -> ${clip}`)
    }
    t = Date.now()
    const film = await make(joinPrompt(shots.map(s => s.clip)), /\.(mp4|webm)$/i)
    times.join = (Date.now() - t) / 1000
    const checked = shots.filter(s => s.check)
    console.log(`film: ${film}; first-pass ok ${checked.filter(s => !s.redone).length}/${checked.length}; times ${JSON.stringify(Object.fromEntries(Object.entries(times).map(([k, v]) => [k, Math.round(v)])))} s, total ${Math.round((Date.now() - t0) / 1000)} s`)
    result.film = { idea: b, plan, sheets, shots, film, times }
  }
} catch (err) {
  console.error('eval:director:', /** @type {Error} */ (err).message)
  failed = true
} finally {
  writeFileSync(path.join(runDir, 'result.json'), JSON.stringify(result, null, 1))
  for (const file of made) {
    const from = path.join(outputDir, file)
    if (existsSync(from)) {
      copyFileSync(from, path.join(runDir, file))
      rmSync(from)
    }
  }
  await engine.stop()
  console.log(`result: ${path.relative(process.cwd(), runDir)}`)
  if (failed) process.exitCode = 1
}

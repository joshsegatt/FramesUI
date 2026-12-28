// Mede a conferência de sentido (src/engine/sense.mjs) no motor.
//   --only list: o que o modelo de texto diz que cada plano precisa, contra test/sense-evals/cases.json (com armadilhas: sereia, mago, carro
//   vazio de propósito, momentos comuns, em que a lista tem de vir vazia).
//   --only gold: o modelo que vê contra test/sense-evals/gold.json (quadros rotulados olhando).
//   --only frames: os quadros de test/sense-evals/frames.json no Klein, sem a lista e com ela, nas mesmas seeds; o modelo que vê diz o que
//   falta em cada um. As imagens ficam em .verify/eval-sense/<rodada>, para olhar.
// Uso: npm run eval:sense -- [--only list|gold|frames] [--title diver] [--seeds 2] [--model <arquivo> --type <tipo>]
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { brainGraph } from '../src/engine/agent.mjs'
import { options, runGraph } from '../src/engine/client.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { castText, filmSize, frameText, leftToRight, SHEET_SIZE, stillPrompt } from '../src/engine/director.mjs'
import { EDIT_ENCODERS } from '../src/engine/edit.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { checkSensePrompt, checkSenseSystem, readSense, readSenseCheck, sensePrompt, senseSystem } from '../src/engine/sense.mjs'
import { brainsFor, FILM_EYES, pickBrain } from '../src/engine/textmodels.mjs'

const arg = (/** @type {string} */ k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : undefined)
const CATCH_GOAL = 0.85
const QUIET_GOAL = 0.9
const { data } = enginePaths(framesHome())
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const cases = JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'test', 'sense-evals', `${arg('--set') ?? 'cases'}.json`), 'utf8'))
const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
const only = arg('--only') ?? 'list'
let failed = false
/** @param {{ name?: string, type: string }} brain @param {string} system @param {string} prompt @param {any} o */
const ask = async (brain, system, prompt, o) => {
  /** @type {unknown} */
  let answer
  await runGraph(engine.url, brainGraph(/** @type {string} */ (brain.name), brain.type, system, prompt, o), undefined, undefined, undefined, undefined, { onOutputs: x => (answer = x.out?.text?.[0]) })
  return String(answer ?? '')
}
try {
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  const wanted = arg('--model')
  const brain = pickBrain(wanted ? [brainsFor('director').find(([f]) => f === wanted) ?? [wanted, arg('--type') ?? 'stable_diffusion']] : brainsFor('director'), have, vram)
  if (!brain?.name) throw new Error('No local text model.')
  if (only === 'gold') failed = await gold(pickBrain(arg('--eyes') ? FILM_EYES.filter(([f]) => f === arg('--eyes')) : FILM_EYES, have, vram))
  else if (only === 'frames') await frames(brain, pickBrain(FILM_EYES, have, vram), EDIT_ENCODERS.find(f => have.includes(f)) ?? EDIT_ENCODERS[0])
  else {
  let [need, got, quiet, still, secs] = [0, 0, 0, 0, 0]
  for (const c of cases) {
    const plan = { cast: c.cast.map((/** @type {string[]} */ m, /** @type {number} */ i) => ({ id: `c${i + 1}`, name: m[0], look: m[1], traits: { outfit: m[2] } })), places: [{ id: 'p1', look: c.place }], shots: c.shots.map((/** @type {any} */ s) => ({ action: s.action, place: 'p1', cast: s.cast ?? ['c1'] })) }
    const t = Date.now()
    const answer = await ask(brain, senseSystem, sensePrompt(plan), { max: 900 })
    secs += (Date.now() - t) / 1000
    const read = readSense(answer, plan)
    c.shots.forEach((/** @type {any} */ s, /** @type {number} */ i) => {
      const said = (read?.[i] ?? []).join(' / ')
      const ok = s.need ? new RegExp(s.need, 'i').test(said) : !said
      if (s.need) (need++, (got += Number(ok)))
      else (quiet++, (still += Number(ok)))
      console.log(`${ok ? 'ok   ' : 'WRONG'} ${c.name} ${i + 1} ${s.need ? `[${s.need}]` : '[nothing]'}: ${read ? said || '-' : `unread: ${String(answer).slice(0, 200)}`}`)
    })
  }
  console.log(`list with ${path.basename(brain.name)}: ${got}/${need} needs said (goal ${CATCH_GOAL * 100}%), ${still}/${quiet} shots left alone (goal ${QUIET_GOAL * 100}%), ${(secs / cases.length).toFixed(1)} s per film`)
  failed = got / need < CATCH_GOAL || still / quiet < QUIET_GOAL
  }
} finally {
  await engine.stop()
}
/** @param {any} eyes */
async function gold(eyes) {
  const dir = path.join(import.meta.dirname, '..', 'test', 'sense-evals')
  const rows = JSON.parse(readFileSync(path.join(dir, 'gold.json'), 'utf8')).cases
  const count = { bad: 0, caught: 0, good: 0, kept: 0 }
  for (const r of rows) {
    const f = `eval-sense-${r.picture}`
    copyFileSync(path.join(dir, 'gold', r.picture), path.join(data, 'input', f))
    try {
      const answer = await ask(eyes, checkSenseSystem, checkSensePrompt(r.needs), { images: [{ file: f, folder: 'input', mp: 1 }], max: 160 })
      const missing = readSenseCheck(answer, r.needs)
      const right = !!missing && !missing.length === r.ok
      if (r.ok) (count.good++, (count.kept += Number(right)))
      else (count.bad++, (count.caught += Number(right)))
      console.log(`${right ? 'ok   ' : 'WRONG'} ${r.ok ? 'fine   ' : 'missing'} ${r.picture} <- ${answer.replace(/\s+/g, ' ').slice(0, 120)}`)
    } finally {
      rmSync(path.join(data, 'input', f), { force: true })
    }
  }
  console.log(`sense check with ${path.basename(eyes.name)}: caught ${count.caught}/${count.bad} (goal 85%), accepted ${count.kept}/${count.good} (goal 90%)`)
  return count.caught / count.bad < 0.85 || count.kept / count.good < 0.9
}
/** @param {any} brain @param {any} eyes @param {string} encoder */
async function frames(brain, eyes, encoder) {
  const run = path.join(import.meta.dirname, '..', '.verify', 'eval-sense', new Date().toISOString().slice(0, 19).replace(/[-:T]/g, ''))
  mkdirSync(run, { recursive: true })
  const plans = JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'test', 'sense-evals', 'frames.json'), 'utf8')).filter((/** @type {any} */ p) => !arg('--title') || p.title === arg('--title'))
  const rows = []
  /** @param {any} graph */
  const draw = async graph => (await runGraph(engine.url, graph)).find((/** @type {any} */ o) => o.type === 'output').filename
  for (const plan of plans) {
    const read = readSense(await ask(brain, senseSystem, sensePrompt(plan), { max: 900 }), plan)
    const [w, h] = filmSize(plan.format)
    /** @type {Record<string, string>} */
    const sheets = {}
    for (const c of plan.cast) sheets[c.id] = await draw(stillPrompt({ text: castText(c, plan.look), encoder, seed: 7, width: SHEET_SIZE[0], height: SHEET_SIZE[1], refs: [] }))
    for (const [i, shot] of plan.shots.entries())
      for (let seed = 1; seed <= Number(arg('--seeds') ?? 2); seed++)
        for (const mode of ['before', 'now']) {
          const s = { ...shot, ...(mode === 'now' ? { needs: read?.[i] ?? [] } : {}) }
          const refs = leftToRight(plan, shot).map((/** @type {string} */ id) => ({ image: `${sheets[id]} [output]`, width: SHEET_SIZE[0], height: SHEET_SIZE[1], kind: /** @type {const} */ ('character') }))
          const file = await draw(stillPrompt({ text: frameText({ ...plan, shots: plan.shots.map((/** @type {any} */ x) => (x === shot ? s : x)) }, s, refs.length > 0), encoder, seed: seed * 100 + i, width: w, height: h, refs }))
          const name = `${plan.title}-${i + 1}-s${seed}-${mode}.png`
          writeFileSync(path.join(run, name), readFileSync(path.join(data, 'output', file)))
          rows.push({ name, mode, needs: read?.[i] ?? [], file })
        }
  }
  for (const r of /** @type {any[]} */ (rows)) {
    const answer = r.needs.length ? await ask(eyes, checkSenseSystem, checkSensePrompt(r.needs), { images: [{ file: r.file, mp: 1 }], max: 160 }) : ''
    r.missing = r.needs.length ? readSenseCheck(answer, r.needs) : []
    r.answer = answer
    console.log(`${r.name}: ${r.missing ? (r.missing.length ? `MISSING ${r.missing.join(' / ')}` : 'ok') : 'unread'}  <- ${answer.replace(/\s+/g, ' ').slice(0, 140)}`)
  }
  writeFileSync(path.join(run, 'rows.json'), JSON.stringify(rows, null, 1))
  console.log(`eyes: ${path.basename(eyes.name)}; pictures in ${run}`)
}
process.exit(failed ? 1 : 0)

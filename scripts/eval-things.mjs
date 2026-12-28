// @ts-check
// O objeto que volta é o mesmo em todos os planos (src/engine/things.mjs)? Os casos ficam em test/things-evals/cases.json: seis histórias com
// um objeto em quatro planos e quatro em que nada serve (bicho, comida, porta, trilha).
//   1. O modelo de texto escolhe o objeto certo, ou nenhum, e o descreve.
//   2. Os quadros no Klein, sem a descrição (before) e com ela (now), nas mesmas seeds. Quem diz se o objeto é o mesmo é quem olha a página
//      em .verify/eval-things/<rodada>: cada linha é um filme. Meta: o mesmo em 85% dos quadros e 20 pontos acima de before, sem piorar
//      rosto, roupa nem a ação.
// Uso: npm run eval:things [-- --only list] [--case bus] [--seeds 2] [--model <arquivo>]
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { brainGraph } from '../src/engine/agent.mjs'
import { options, runGraph } from '../src/engine/client.mjs'
import { castText, filmSize, frameText, placeText, SHEET_SIZE, stillPrompt } from '../src/engine/director.mjs'
import { EDIT_ENCODERS } from '../src/engine/edit.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { brainsFor, pickBrain } from '../src/engine/textmodels.mjs'
import { findThing } from '../src/engine/things.mjs'

const arg = (/** @type {string} */ k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : undefined)
const { data } = enginePaths(framesHome())
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
/** @type {any[]} */
const cases = JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'test', 'things-evals', 'cases.json'), 'utf8')).filter((/** @type {any} */ c) => !arg('--case') || c.name === arg('--case'))
const run = path.join(import.meta.dirname, '..', '.verify', 'eval-things', new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-'))
mkdirSync(run, { recursive: true })
const plans = cases.map(c => ({
  name: c.name,
  want: c.want,
  plan: /** @type {any} */ ({
    look: 'Cinematic film still, natural colors, soft film grain.',
    cast: [{ id: 'c1', name: c.cast[0], look: c.cast[1], traits: { outfit: c.cast[2] } }],
    places: [{ id: 'p1', name: 'Place', look: c.place }],
    shots: c.shots.map((/** @type {string[]} */ [size, action]) => ({ seconds: 4, size, camera: 'static', place: 'p1', cast: action.includes(c.cast[0]) || /\bhis\b|\bher\b/i.test(action) ? ['c1'] : [], action, beat: '', after: 'cut', needs: [] })),
  }),
}))
const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** @type {any[]} */
const rows = []
/** @type {string[]} */
const made = []
try {
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  const brain = pickBrain(brainsFor('director').filter(([f]) => !arg('--model') || f === arg('--model')), have, vram)
  const encoder = EDIT_ENCODERS.map(e => have.find((/** @type {string} */ f) => path.basename(f) === e)).find(Boolean)
  if (!brain?.name || !encoder) throw new Error('The text model of the script or FLUX.2 Klein is missing.')
  let right = 0
  for (const p of plans) {
    /** Todas as respostas do modelo: mais de uma quando a primeira voltou com problema. @type {unknown[]} */
    const answers = []
    const t = Date.now()
    const thing = await findThing(p.plan, async (system, prompt) => {
      /** @type {unknown} */
      let answer = ''
      await runGraph(engine.url, brainGraph(brain.name, brain.type, system, prompt, { max: 200 }), undefined, undefined, undefined, undefined, { onOutputs: x => (answer = x.out?.text?.[0]) })
      answers.push(answer)
      return answer
    })
    p.plan.thing = thing
    const ok = (thing?.name ?? null) === p.want
    right += Number(ok)
    rows.push({ name: p.name, thing, ok, answers })
    console.log(`${ok ? 'ok   ' : 'WRONG'} ${p.name} (${answers.length} answers) ${thing ? thing.look : `nothing <- ${String(answers.at(-1) ?? '').replace(/\s+/g, ' ').slice(0, 160)}`} ${((Date.now() - t) / 1000).toFixed(1)} s`)
  }
  console.log(`object with ${path.basename(brain.name)}: ${right}/${plans.length} right (goal 90%)`)
  if (right / plans.length < 0.9) process.exitCode = 1
  if (arg('--only') !== 'list') {
    /** O arquivo sai da pasta de resultados e vai para a rodada. @param {any} graph @param {string} to */
    const draw = async (graph, to) => {
      const out = (await runGraph(engine.url, graph)).find((/** @type {any} */ o) => o.type === 'output' && !o.subfolder)
      if (!out) throw new Error('The engine returned nothing.')
      made.push(out.filename)
      copyFileSync(path.join(data, 'output', out.filename), path.join(run, to))
      return `${out.filename} [output]`
    }
    const [width, height] = filmSize('16:9')
    const [w, h] = SHEET_SIZE
    /** @type {string[]} */
    const page = []
    // Só os que ganharam descrição: nos outros o pedido é o de antes, letra por letra.
    for (const [n, { name, plan }] of plans.filter(p => p.plan.thing).entries()) {
      const sheet = await draw(stillPrompt({ text: castText(plan.cast[0], plan.look), encoder, seed: 500 + n, width: w, height: h, refs: [] }), `${name}-sheet.png`)
      const place = await draw(stillPrompt({ text: placeText(plan.places[0], plan.look), encoder, seed: 600 + n, width, height, refs: [] }), `${name}-place.png`)
      for (let seed = 1; seed <= Number(arg('--seeds') ?? 2); seed++)
        for (const mode of ['before', 'now']) {
          const film = mode === 'now' ? plan : { ...plan, thing: null }
          const files = []
          for (const [i, shot] of plan.shots.entries()) {
            const refs = [...(shot.cast.length ? [{ image: sheet, width: w, height: h, kind: /** @type {const} */ ('character') }] : []), { image: place, width, height, kind: /** @type {const} */ ('style') }]
            files.push(`${name}-s${seed}-${mode}-${i + 1}.png`)
            await draw(stillPrompt({ text: frameText(film, shot, shot.cast.length > 0), encoder, seed: seed * 100 + i, width, height, refs }), files[i])
          }
          page.push(`<h3>${name}, seed ${seed}, ${mode}${mode === 'now' ? `: ${plan.thing.look}` : ''}</h3><div>${files.map(f => `<img src="${f}">`).join('')}</div>`)
          console.log(`${name} seed ${seed} ${mode}`)
        }
    }
    writeFileSync(path.join(run, 'index.html'), `<!doctype html><meta charset="utf-8"><title>eval:things</title><style>body{font:14px system-ui;background:#111;color:#eee;margin:24px}div{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}img{width:100%}</style>${page.join('')}`)
  }
} finally {
  writeFileSync(path.join(run, 'result.json'), JSON.stringify(rows, null, 1))
  await engine.stop()
  for (const f of made) rmSync(path.join(data, 'output', f), { force: true })
  console.log(`result: ${path.relative(process.cwd(), run)}`)
}

// Avaliação do FramesUI Agent no motor de verdade: cada caso de test/agent-evals/cases.json vira um plano com o modelo de texto local
// e é conferido contra o esperado. Precisa de placa de vídeo. Uso: npm run eval:agent [-- --model <arquivo> [--type <tipo>]] [-- --only <trecho do pedido>]
// Rodar a cada mudança no prompt (src/engine/agent.mjs) ou no modelo. Sai com erro abaixo da meta.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { answerPrompt, answerSystem, BRAINS, brainGraph, looksForeign, makePlan, needsAnswer, readAnswer, scorePlan } from '../src/engine/agent.mjs'
import { options, runGraph } from '../src/engine/client.mjs'
import { startEngine } from '../src/engine/run.mjs'

/** Meta: planos certos de ponta a ponta (passos, ordem e campos). */
const GOAL = 0.85
/** Tempo médio por pedido, no máximo (s): o agente pensa enquanto a pessoa espera. */
const MAX_SECONDS = 1.5
const arg = (/** @type {string} */ name) => {
  const i = process.argv.indexOf(name)
  return i > 0 ? process.argv[i + 1] : undefined
}
const root = path.join(import.meta.dirname, '..')
const { open, cases } = JSON.parse(readFileSync(path.join(root, 'test', 'agent-evals', 'cases.json'), 'utf8'))
const only = arg('--only')
const list = cases.filter((/** @type {any} */ c) => !only || c.request.includes(only))

/** O nome de cada coisa na tela: na prova, os do app em inglês. */
const NAMES = { edit: 'Edit', upscale: 'Upscale', cutout: 'Remove background', expand: 'Expand', relight: 'Relight', history: 'History', settings: 'Settings', carousel: 'Carousel', studio: 'Studio', sound: 'Sound', video: 'Video', attach: 'Attach', pins: 'Pins', paid: 'Paid models', lights: 'golden hour, overcast, studio, night, neon, spotlight' }

const engine = await startEngine({ log: () => {} })
let failed = false
try {
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  const wanted = arg('--model')
  // --model de fora de BRAINS (um candidato, como o Gemma 4): mede com o tipo de --type (o motor reconhece pelo arquivo com stable_diffusion).
  const listed = BRAINS.some(([file]) => file === wanted)
  const pool = wanted && !listed ? [[wanted, arg('--type') ?? 'stable_diffusion']] : BRAINS
  const brains = pool.map(([file, type]) => ({ name: have.find(f => path.basename(f) === file), type })).filter(b => b.name && (!wanted || path.basename(b.name) === wanted))
  if (!brains.length) throw new Error('No local text model to evaluate.')
  /** @type {Record<string, unknown>[]} */
  const report = []
  for (const brain of brains) {
    const complete = async (/** @type {string} */ system, /** @type {string} */ prompt) => {
      /** @type {unknown} */
      let answer
      await runGraph(engine.url, brainGraph(/** @type {string} */ (brain.name), brain.type, system, prompt), undefined, undefined, undefined, undefined, { onOutputs: o => (answer = o.out?.text?.[0]) })
      return String(answer ?? '')
    }
    let right = 0
    let repaired = 0
    let lookups = 0
    const started = Date.now()
    for (const c of list) {
      // history: a conversa antes do pedido; recent: o que mostram os resultados do pedido anterior; klein: false sem o Klein.
      // open: "video" abre um vídeo (o GIF parte dele); memory: o que a pessoa pediu para lembrar; pins: pinos na imagem aberta.
      const s = { lang: c.lang, open: c.open === 'video' ? { title: 'waves crashing on rocks at sunset', width: 1280, height: 720, kind: 'video' } : c.open ? open : null, video: !!c.video, history: c.history ?? [], web: !!c.web, klein: c.klein !== false, recent: c.recent ?? [], tags: !!c.tags, memory: c.memory ?? [], pins: c.pins ?? [] }
      const t0 = Date.now()
      let misses
      /** @type {any} */
      let plan = null
      try {
        // Wikipédia de mentira e fixa: o resultado não depende da internet nem do dia.
        const made = await makePlan(c.request, s, complete, { lookup: async q => ({ title: q, extract: ` is a famous real place. It looks like this in photos: a detailed, recognizable landmark.`, url: 'https://en.wikipedia.org/wiki/X' }) })
        lookups += made.facts.length
        plan = made.plan
        if (made.tries > 1) repaired++
        misses = scorePlan(plan, c.expect)
        // ask: o certo é perguntar (sem passos, com opções ou uma pergunta na resposta).
        if (c.ask && !misses.length && !(plan.ask?.length || /\?|？/.test(plan.reply))) misses.push('should ask the person, but did not')
        // answer: pergunta que pede uma resposta de verdade, com pelo menos tantas letras, no idioma dela e sem nada de dentro do app.
        if (c.answer && !misses.length) {
          plan.answer = needsAnswer(plan, c.request) ? readAnswer(await complete(answerSystem({ lang: s.lang, open: s.open, names: NAMES }), answerPrompt(c.request, s.history, s.lang, s.memory))) : plan.reply
          if (plan.answer.length < c.answer) misses.push(`the answer is too short (${plan.answer.length}): ${plan.answer}`)
          if (/\b(JSON|parameters?|"?from"?:|"steps")/i.test(plan.answer)) misses.push(`the answer shows the inside of the app: ${plan.answer}`)
          if (c.lang !== 'English' && plan.answer.length > 40 && !looksForeign(plan.answer) && !/[\u00c0-\u024f\u3040-\u9fff\u0400-\u04ff]/.test(plan.answer)) misses.push(`the answer is not in ${c.lang}: ${plan.answer}`)
          if (c['answer~'] && !new RegExp(c['answer~'], 'i').test(plan.answer)) misses.push(`the answer should match /${c['answer~']}/: ${plan.answer}`)
        }
        if (c.lack && made.lack !== c.lack) misses.push(`should say that it lacks ${c.lack}, got ${made.lack ?? 'nothing'}`)
        // remember~: o plano guarda uma preferência que bate com a expressão.
        if (c['remember~'] && !new RegExp(c['remember~'], 'i').test(plan.remember ?? '')) misses.push(`should remember /${c['remember~']}/, got ${JSON.stringify(plan.remember ?? null)}`)
      } catch (err) {
        misses = [/** @type {Error} */ (err).message]
      }
      const ms = Date.now() - t0
      if (!misses.length) right++
      else console.log(`  x [${c.lang}] ${c.request}${c.open ? ' (open)' : ''}: ${misses.join('; ')}`)
      report.push({ brain: path.basename(/** @type {string} */ (brain.name)), request: c.request, lang: c.lang, ok: !misses.length, misses, ms, plan })
    }
    const rate = right / list.length
    // Tempo típico por pedido: a mediana (a primeira carga do modelo não pesa como se fosse de todo pedido).
    const times = report.filter(r => r.brain === path.basename(/** @type {string} */ (brain.name))).map(r => Number(r.ms)).sort((x, y) => x - y)
    const per = Math.round((times[Math.floor(times.length / 2)] ?? 0) / 100) / 10
    void started
    console.log(`${path.basename(/** @type {string} */ (brain.name))}: ${right}/${list.length} (${Math.round(rate * 100)}%), ${repaired} repaired, ${lookups} lookups, ${per}s per request`)
    if (rate < GOAL) failed = true
    // O tempo vale para o modelo que planeja de fato (o primeiro da lista que está no PC); os de reserva só precisam acertar.
    if (per > MAX_SECONDS && brain === brains[0] && !only && !wanted) {
      console.log(`  too slow: ${per}s per request (at most ${MAX_SECONDS}s)`)
      failed = true
    }
  }
  mkdirSync(path.join(root, '.verify'), { recursive: true })
  writeFileSync(path.join(root, '.verify', 'agent-eval.json'), JSON.stringify(report, null, 2))
} finally {
  await engine.stop()
}
if (failed) {
  console.log(`eval:agent: below the goal (${GOAL * 100}%)`)
  process.exit(1)
}
console.log('eval:agent: ok')

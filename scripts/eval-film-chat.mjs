// Mede no motor o começo de um filme pela conversa com o Cue (src/engine/filmchat.mjs), sem o app (feche o FramesUI antes):
// 1. o caminho: 80 pedidos em 8 idiomas (test/agent-evals/film-cases.json), metade filmes e metade que só parecem. Os que não são filme
//    contam mais: um pedido comum levado ao filme é pior que um filme que a pessoa pede de novo. Metas: ROUTE_GOAL e MAX_WRONG;
// 2. o que a pessoa disse (tipo, formato, duração, o que "isso" quer dizer) e as perguntas: no idioma dela e com respostas diferentes;
// 3. --changes: o roteiro reescrito com uma mudança em palavras. Sai válido? A história é a mesma e a mudança está lá? (olhar o
//    arquivo: quem julga a história é quem lê).
// Uso: npm run eval:film-chat [-- --model <arquivo>] [-- --changes] [-- --only <trecho>]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { BRAINS, brainGraph, looksForeign } from '../src/engine/agent.mjs'
import { options, runGraph } from '../src/engine/client.mjs'
import { directorPrompt, directorSystem, readDirector } from '../src/engine/director.mjs'
import { changedIdea, filmAsk, filmIdea, filmSystem, foreignStory, maybeFilm, readFilmStart, storyPrompt, storySystem, withStory } from '../src/engine/filmchat.mjs'
import { startEngine } from '../src/engine/run.mjs'
import { brainsFor } from '../src/engine/textmodels.mjs'

/** Pedidos no caminho certo, e quantos pedidos comuns podem virar filme por engano (de cada 40). */
const ROUTE_GOAL = 0.95
const MAX_WRONG = 1
/** O que a pessoa disse, lido certo. */
const READ_GOAL = 0.85
const arg = (/** @type {string} */ name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined)
const root = path.join(import.meta.dirname, '..')
const all = JSON.parse(readFileSync(path.join(root, 'test', 'agent-evals', 'film-cases.json'), 'utf8')).cases
const only = arg('--only')
const cases = all.filter((/** @type {any} */ c) => !only || c.request.includes(only))

/** Mudanças de roteiro: a ideia, o pedido e uma palavra que o roteiro novo precisa ter. */
const CHANGES = [
  { lang: 'Brazilian Portuguese', idea: 'uma avó rouba um banco e foge de bicicleta', change: 'troca a bicicleta por um cavalo', has: /horse|cavalo/i, not: /bicycle|\bbike/i },
  { lang: 'Brazilian Portuguese', idea: 'um faroleiro vê uma luz responder do mar', change: 'deixa tudo de dia, com sol forte', has: /sun|daylight|midday|noon/i, not: /moonlit|midnight/i },
  { lang: 'English', idea: 'a haunted vending machine in an empty subway station', change: 'make the ending funny: it only wanted a hug', has: /hug|embrac/i },
  { lang: 'English', idea: 'an old boxer comes back for one last fight', change: 'the boxer should be a woman', has: /woman|female/i },
  { lang: 'Spanish', idea: 'un cartero entrega cartas a los muertos', change: 'añade un perro que lo acompaña', has: /\bdog\b/i },
  { lang: 'Japanese', idea: '宇宙で最後のラーメン屋に客が来る', change: '客をロボットにして', has: /robot|android/i },
]

const engine = await startEngine({ log: () => {} })
let failed = false
try {
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  const wanted = arg('--model')
  const find = (/** @type {[string, string][]} */ list) => list.map(([file, type]) => ({ file, type, name: have.find(f => path.basename(f) === file) })).filter(b => b.name)
  const ask = async (/** @type {any} */ brain, /** @type {string} */ system, /** @type {string} */ prompt, max = 700) => {
    /** @type {unknown} */
    let answer
    await runGraph(engine.url, brainGraph(brain.name, brain.type, system, prompt, { max }), undefined, undefined, undefined, undefined, { onOutputs: o => (answer = o.out?.text?.[0]) })
    return String(answer ?? '')
  }
  /** @type {any} */
  const report = { route: [], changes: [] }
  // Os dois que planejam de fato: o da placa grande e o da pequena.
  const brains = find(BRAINS).filter(b => (wanted ? b.file === wanted : true)).slice(0, wanted ? 1 : 2)
  if (!brains.length) throw new Error('No local text model to evaluate.')
  for (const brain of process.argv.includes('--changes') ? [] : brains) {
    let [right, wrong, missed, read, asked, foreign] = [0, 0, 0, 0, 0, 0]
    const times = []
    const films = cases.filter((/** @type {any} */ c) => c.film)
    for (const c of cases) {
      const t0 = Date.now()
      // O mesmo caminho do app: sem uma palavra de filme, o modelo nem é perguntado.
      let start = maybeFilm(c.request) ? null : /** @type {any} */ ({ film: false })
      for (let tries = 0; tries < 2 && !start; tries++) start = readFilmStart(await ask(brain, filmSystem({ lang: c.lang }), filmAsk(c.request, c.history ?? [], c.lang)), { talked: !!c.history })
      start ??= { film: false }
      times.push(Date.now() - t0)
      /** @type {string[]} */
      const misses = []
      if (start.film === c.film) right++
      else {
        misses.push(c.film ? 'should be a film' : 'should NOT be a film')
        if (c.film) missed++
        else wrong++
      }
      if (c.film && start.film) {
        const off = []
        for (const k of ['kind', 'format', 'seconds', 'long']) if (c[k] !== undefined && start[k] !== c[k]) off.push(`${k} should be ${c[k]}, got ${start[k]}`)
        if (c.about && !new RegExp(c.about, 'i').test(start.about)) off.push(`about should match /${c.about}/, got "${start.about}"`)
        if (!c.about && !c.history && start.about) off.push(`about should be empty, got "${start.about}"`)
        if (!off.length) read++
        misses.push(...off)
        if (start.questions.length) asked++
        // Pergunta em inglês para quem não escreve em inglês.
        const words = start.questions.flatMap((/** @type {any} */ q) => [q.ask, ...q.options]).join(' ')
        const local = /[\u00c0-\u024f\u3040-\u9fff\u0400-\u04ff]/.test(words) || looksForeign(words)
        if (words && c.lang !== 'English' && !local) {
          foreign++
          misses.push(`the questions are not in ${c.lang}: ${words}`)
        }
      }
      if (misses.length) console.log(`  x [${c.lang}] ${c.request}: ${misses.join('; ')}`)
      report.route.push({ brain: brain.file, ...c, misses, start })
    }
    times.sort((a, b) => a - b)
    const rate = right / cases.length
    const reads = films.length ? read / films.length : 1
    console.log(`${brain.file}: ${right}/${cases.length} on the right path (${Math.round(rate * 100)}%), ${wrong} ordinary requests taken as films, ${missed} films missed; ${read}/${films.length} read right; ${asked} asked, ${foreign} in the wrong language; ${times[times.length >> 1]} ms`)
    if (rate < ROUTE_GOAL || wrong > MAX_WRONG || reads < READ_GOAL) failed = true
  }
  if (process.argv.includes('--changes')) {
    const writer = find(brainsFor('director')).find(b => !wanted || b.file === wanted)
    if (!writer) throw new Error('No local text model writes scripts.')
    const write = async (/** @type {string} */ idea, /** @type {string} */ lang) => {
      const system = directorSystem({ lang })
      let prompt = directorPrompt(idea, '9:16', 15)
      for (let tries = 1; tries <= 3; tries++) {
        const got = readDirector(await ask(writer, system, prompt, 3600), { seconds: 15, ...(tries < 3 ? {} : { lenient: true }) })
        if (got.plan) return foreignStory(got.plan, lang) ? withStory(await ask(writer, storySystem(lang), storyPrompt(got.plan, lang)), got.plan, lang) : got.plan
        problems.push(...(got.errors ?? [got.refused]))
        prompt = `${directorPrompt(idea, '9:16', 15)}\nYour last answer had these problems, fix them: ${(got.errors ?? [got.refused]).join(' ')}`
      }
      return null
    }
    let right = 0
    let foreign = 0
    /** @type {(string | undefined)[]} */
    const problems = []
    for (const c of CHANGES) {
      const idea = filmIdea(c.idea, '', [])
      const before = await write(idea, c.lang)
      const after = before && (await write(changedIdea(idea, before, c.change), c.lang))
      const text = after ? JSON.stringify([after.look, after.cast, after.places, after.shots.map(s => s.action)]) : ''
      if ([before, after].some(p => p && foreignStory(p, c.lang))) foreign++
      const ok = !!after && c.has.test(text) && !(c.not && c.not.test(text))
      if (ok) right++
      else console.log(`  x [${c.lang}] ${c.idea} + ${c.change}: ${after ? 'the change is not there' : 'no valid script'}`)
      report.changes.push({ ...c, ok, before, after })
    }
    console.log(`${writer.file}: ${right}/${CHANGES.length} scripts rewritten with the change, ${foreign} stories in the wrong language; problems: ${[...new Set(problems)].slice(0, 6).join(' | ')}`)
    if (right / CHANGES.length < 0.8) failed = true
  }
  mkdirSync(path.join(root, '.verify'), { recursive: true })
  writeFileSync(path.join(root, '.verify', process.argv.includes('--changes') ? 'film-chat-changes.json' : 'film-chat-eval.json'), JSON.stringify(report, null, 2))
} finally {
  await engine.stop()
}
if (failed) {
  console.log('eval:film-chat: below the goal')
  process.exit(1)
}
console.log('eval:film-chat: ok')

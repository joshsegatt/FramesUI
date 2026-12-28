// Mede no motor a mudança de uma peça do filme em palavras (src/engine/filmchange.mjs), sem o app (feche o FramesUI antes): os campos que a
// pessoa pediu mudaram, e nenhum outro? Pedido vago vira pergunta? Casos em 8 idiomas: test/agent-evals/change-cases.json. Os do
// filme inteiro (piece "film") contam à parte: a meta vale para os dois grupos.
// Uso: npm run eval:film-change [-- --model <arquivo> --type <tipo>] [-- --only <trecho>]
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { brainGraph } from '../src/engine/agent.mjs'
import { options, runGraph } from '../src/engine/client.mjs'
import { changePrompt, changeSystem, readChange } from '../src/engine/filmchange.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { brainsFor, pickBrain } from '../src/engine/textmodels.mjs'

const GOAL = 0.85
const arg = (/** @type {string} */ k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : undefined)
const { films, cases } = JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'test', 'agent-evals', 'change-cases.json'), 'utf8'))
const { data } = enginePaths(framesHome())
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
let failed = true
/** O valor de um campo contra o esperado: lista de aceitos, "!palavra" que não pode ter, ou um trecho. @param {any} want @param {any} got */
const fits = (want, got) => {
  if (want === null) return got === null || got === undefined
  if (Array.isArray(want)) return want.some(w => JSON.stringify(w) === JSON.stringify(got))
  if (typeof want === 'number') return got === want
  const text = typeof got === 'string' ? got : (got?.text ?? Object.values(got ?? {})[0] ?? '')
  return want.startsWith('!') ? !!text && !new RegExp(want.slice(1), 'i').test(text) : new RegExp(want, 'i').test(String(text))
}
try {
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  const wanted = arg('--model')
  const brain = pickBrain(wanted ? [brainsFor('director').find(([f]) => f === wanted) ?? [wanted, arg('--type') ?? 'stable_diffusion']] : brainsFor('director'), have, vram)
  if (!brain?.name) throw new Error('No local text model.')
  let [right, vague, asked, ms, tried] = [0, 0, 0, 0, 0]
  /** @type {Record<string, [number, number]>} */
  const byLang = {}
  /** @type {Record<string, [number, number]>} */
  const byKind = {}
  const list = cases.filter((/** @type {any} */ c) => !arg('--only') || JSON.stringify(c).includes(String(arg('--only'))))
  for (const c of list) {
    const plan = films[c.film]
    const piece = c.piece === 'film' ? { kind: 'film' } : typeof c.piece === 'number' ? { kind: 'shot', shot: c.piece } : { kind: c.piece[0] === 'c' ? 'cast' : 'places', id: c.piece }
    const t = Date.now()
    let prompt = changePrompt(plan, /** @type {any} */ (piece), c.words)
    /** @type {any} */
    let read
    for (let tries = 1; tries <= 3; tries++) {
      tried++
      /** @type {unknown} */
      let answer
      await runGraph(engine.url, brainGraph(brain.name, brain.type, changeSystem({ lang: c.lang, plan, piece: /** @type {any} */ (piece) }), prompt, { max: 500 }), undefined, undefined, undefined, undefined, { onOutputs: o => (answer = o.out?.text?.[0]) })
      read = readChange(answer, plan, /** @type {any} */ (piece), c.lang, c.words)
      if (!read.errors) break
      prompt = `${changePrompt(plan, /** @type {any} */ (piece), c.words)}\nYour last answer had these problems, fix them: ${read.errors.join(' ')}`
    }
    ms += Date.now() - t
    // O que mudou, num mapa só: a ficha do personagem conta campo a campo.
    const was = piece.kind === 'shot' || piece.kind === 'film' ? null : plan[piece.kind].find((/** @type {any} */ m) => m.id === c.piece)
    const film = read.film && { ...read.film.set, ...read.film, ...(read.film.places ? { places: Object.values(read.film.places).join(' | ') } : {}), ...(read.film.set ? { set: Object.values(read.film.set).join(' ') } : {}) }
    const got = read.shot ?? film ?? { ...(read.member?.look ? { look: read.member.look } : {}), ...Object.fromEntries(Object.entries(read.member?.traits ?? {}).filter(([k, v]) => v !== was?.traits?.[k])) }
    const { ask, other, ...want } = c.want
    const extra = Object.keys(got).filter(k => !(k in want) && !(c.may ?? []).includes(k) && k !== 'beat' && !(film && (k === 'set' || k in (plan.set ?? {}) || ('set' in want && ['camera', 'lens', 'light'].includes(k)))))
    const ok = ask ? !!read.ask : other ? !!read.other : read.said !== undefined && !extra.length && Object.entries(want).every(([k, v]) => (k in got || v === null) && (v !== null || k in got) && fits(v, got[k]))
    if (ask) (vague++, (asked += Number(ok)))
    right += Number(ok)
    const group = (byKind[piece.kind === 'film' ? 'film' : 'piece'] ??= [0, 0])
    group[0] += Number(ok)
    group[1]++
    const row = (byLang[c.lang] ??= [0, 0])
    row[0] += Number(ok)
    row[1]++
    if (!ok || process.argv.includes('--all')) console.log(`${ok ? 'ok   ' : 'WRONG'} [${c.lang.slice(0, 4)} ${c.piece}] ${c.words} -> ${read.ask ? `ask: ${read.ask}` : read.other ? 'other' : (read.errors ?? [`${JSON.stringify(got)} | ${read.said}`]).join(' ')}${extra.length ? ` (also changed ${extra.join(', ')})` : ''}`)
  }
  console.log(`${path.basename(brain.name)}: ${right}/${list.length} right (${Math.round((right / list.length) * 100)}%, goal ${GOAL * 100}%), ${asked}/${vague} vague requests asked back, ${(ms / list.length / 1000).toFixed(1)} s and ${(tried / list.length).toFixed(2)} answers each; ${Object.entries(byLang).map(([l, [a, b]]) => `${l.slice(0, 4)} ${a}/${b}`).join(', ')}`)
  for (const [k, [a, b]] of Object.entries(byKind)) console.log(`${k === 'film' ? 'whole film' : 'one piece'}: ${a}/${b} (${Math.round((a / b) * 100)}%)`)
  failed = Object.values(byKind).some(([a, b]) => a / b < GOAL)
} finally {
  await engine.stop()
}
process.exit(failed ? 1 : 0)

// @ts-check
// O juiz de imagem: o modelo de visão local (EYES) confere, item por item, o que o pedido pede, e dá nota a rostos e mãos e à
// qualidade. A lista de itens vem pronta (test/image-evals/prompts.json), escrita sem ver a imagem: o modelo só diz sim ou não a
// cada um, o que é mais firme que pedir uma nota geral a um modelo pequeno. O texto pedido entre aspas é lido de volta da imagem
// (readText em lettering.mjs) e comparado letra a letra: número medido, não opinião.
// Usado pelo eval:image (scripts/eval-image.mjs); o modo "Melhor resultado" vai usar o mesmo juiz para escolher entre opções.
import { textScore } from './lettering.mjs'
import { firstObject } from './agent.mjs'

/** Nota máxima de cada eixo. */
export const TOP = 5

/** Regras do juiz. */
export const judgeSystem = `You grade one image that was generated from a request. Be strict and honest: judge what is really in the image, not what was asked.
Answer with one JSON object and nothing else:
{"checks": [true or false for each item, in the same order], "people": <0 to 5, or null when no person is visible>, "look": <0 to 5>, "why": "<one short sentence: the biggest problem in the image, or \\"no problems\\">"}
Rules:
- checks: true only when the item is clearly in the image as described. Counts must be exact. Left and right are from the viewer's side.
- people: faces and hands. 5: natural. 3: small flaws (an odd finger, a slightly off face). 1: broken (extra or fused fingers, melted face).
- look: image quality. 5: clean, sharp, well composed. 3: usable, with visible flaws. 1: broken (artifacts, noise, garbled shapes).`

/**
 * O pedido ao juiz: o pedido original e os itens a conferir, numerados.
 * @param {string} request @param {string[]} checks
 */
export const judgePrompt = (request, checks) =>
  `Request: ${JSON.stringify(request.slice(0, 2000))}
Items to check:
${checks.map((c, i) => `${i + 1}. ${c}`).join('\n')}
Answer with the JSON object only.`

/** Nota de 0 a TOP, ou null quando não é número. @param {unknown} v */
const grade = v => (typeof v === 'number' && Number.isFinite(v) ? Math.min(TOP, Math.max(0, v)) : null)

/**
 * Lê a resposta do juiz. Fora do formato, ou com menos respostas que itens: null (o caso conta como não julgado, e o eval avisa).
 * @param {unknown} answer @param {number} count quantos itens foram pedidos
 * @returns {{ checks: boolean[], people: number | null, look: number, why: string } | null}
 */
export function readScore(answer, count) {
  const raw = firstObject(String(answer ?? '').replace(/<think>[\s\S]*?<\/think>/g, ''))
  if (!raw) return null
  try {
    const data = JSON.parse(raw)
    if (!Array.isArray(data?.checks) || data.checks.length < count) return null
    const checks = data.checks.slice(0, count).map((/** @type {unknown} */ c) => c === true || c === 'true' || c === 'yes')
    const look = grade(data.look)
    if (look === null) return null
    const why = typeof data.why === 'string' ? data.why.replace(/\s+/g, ' ').trim().slice(0, 300) : ''
    return { checks, people: grade(data.people), look, why }
  } catch {
    return null
  }
}

/**
 * @typedef {{ id: number, tag: string, prompt: string, checks: string[], text?: string[], people?: boolean }} EvalCase
 * @typedef {{ match: number, text?: number, people?: number, look: number, total: number }} Score
 */

/**
 * A nota de um caso, de 0 a 5 em cada eixo que vale para ele, e o total (a média deles).
 * - match: parte dos itens que o juiz confirmou;
 * - text: só com texto pedido: cada trecho lido de volta, letra a letra (o trecho que falta inteiro vale 0);
 * - people: só em caso com gente, e só se o juiz viu alguém (sem ninguém, o que falta já pesa em match);
 * - look: a qualidade.
 * @param {EvalCase} c @param {{ checks: boolean[], people: number | null, look: number }} judged @param {string | null} [read] o texto lido
 * @returns {Score}
 */
export function caseScore(c, judged, read) {
  const round = (/** @type {number} */ n) => Math.round(n * 100) / 100
  const match = round((TOP * judged.checks.filter(Boolean).length) / Math.max(1, judged.checks.length))
  /** @type {Score} */
  const s = { match, look: judged.look, total: 0 }
  if (c.text?.length) s.text = round((TOP * c.text.reduce((sum, want) => sum + textScore(want, read ?? ''), 0)) / c.text.length)
  if (c.people && judged.people !== null) s.people = judged.people
  const parts = [s.match, s.text, s.people, s.look].filter(v => v !== undefined)
  s.total = round(parts.reduce((a, b) => a + b, 0) / parts.length)
  return s
}

/** @param {number[]} list */
const mean = list => (list.length ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 100) / 100 : null)

/**
 * A média de cada eixo (só dos casos em que ele vale) e do total, no geral e por tipo de pedido.
 * @param {{ tag: string, score: Score | null }[]} results
 */
export function summarize(results) {
  const judged = results.filter(r => r.score)
  const axis = (/** @type {keyof Score} */ k, list = judged) => mean(list.flatMap(r => (r.score?.[k] === undefined ? [] : [Number(r.score[k])])))
  /** @type {Record<string, number | null>} */
  const byTag = {}
  for (const tag of [...new Set(judged.map(r => r.tag))].sort()) byTag[tag] = axis('total', judged.filter(r => r.tag === tag))
  return { cases: results.length, judged: judged.length, total: axis('total'), match: axis('match'), text: axis('text'), people: axis('people'), look: axis('look'), byTag }
}

/** Queda máxima aceita no total (o juiz não sorteia, mas o motor pode mudar um pixel entre placas). */
export const MAX_DROP = 0.1
/** Queda máxima aceita em um eixo. */
export const MAX_AXIS_DROP = 0.25

/**
 * Compara uma rodada com outra (a mesma lista de pedidos e a mesma seed): o que caiu, eixo a eixo e caso a caso.
 * worse: a nota caiu mais que o aceito; a mudança não entra.
 * @param {{ summary: ReturnType<typeof summarize>, results: { id: number, score: Score | null }[] }} before
 * @param {{ summary: ReturnType<typeof summarize>, results: { id: number, score: Score | null }[] }} after
 */
export function compareRuns(before, after) {
  /** @type {Record<string, number>} */
  const delta = {}
  let worse = false
  for (const k of /** @type {const} */ (['total', 'match', 'text', 'people', 'look'])) {
    const a = before.summary[k]
    const b = after.summary[k]
    if (a === null || b === null) continue
    delta[k] = Math.round((b - a) * 100) / 100
    if (a - b > (k === 'total' ? MAX_DROP : MAX_AXIS_DROP)) worse = true
  }
  // Caso que o juiz não conseguiu ler sai da média; imagem quebrada costuma ser o motivo, então julgado a menos também é queda.
  delta.judged = after.summary.judged - before.summary.judged
  if (delta.judged < 0) worse = true
  const was = new Map(before.results.map(r => [r.id, r.score?.total]))
  const changed = after.results
    .map(r => ({ id: r.id, before: was.get(r.id), after: r.score?.total }))
    .filter(r => typeof r.before === 'number' && typeof r.after === 'number' && r.before !== r.after)
    .sort((x, y) => Number(x.after) - Number(x.before) - (Number(y.after) - Number(y.before)))
  return { delta, worse, changed }
}

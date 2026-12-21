// @ts-check
// O juiz de imagem: o modelo de visão local (EYES) confere, item por item, o que o pedido pede. A lista de itens vem pronta
// (test/image-evals/prompts.json), escrita sem ver a imagem: o modelo só diz sim ou não a cada um, o que é mais firme que pedir
// uma nota geral a um modelo pequeno. O texto pedido entre aspas é lido de volta da imagem (readText em lettering.mjs) e comparado
// letra a letra: número medido, não opinião. A nota de um caso é a média dos dois.
// O que ficou de fora, medido contra o gabarito (test/image-evals/judge-gold.json) em 2026-12-18 com o Qwen3-VL 8B:
// - nota de qualidade de 0 a 5: 5 nas 120 imagens da primeira rodada, inclusive num relógio com os números trocados;
// - lista de defeitos no lugar dela: viu 0 dos 2 defeitos reais e inventou 7 em imagens limpas;
// - escrever o que vê em cada item antes do sim ou não: pegou 8 dos 15 itens errados, contra 11 só com sim ou não.
// Rostos e mãos (people) seguem na rodada, à parte do total: ainda sem gabarito.
// Usado pelo eval:image (scripts/eval-image.mjs); o modo "Melhor resultado" vai usar o mesmo juiz para escolher entre opções.
import { textScore } from './lettering.mjs'
import { firstObject } from './agent.mjs'

/** Nota máxima de cada eixo. */
export const TOP = 5

/** Regras do juiz. */
export const judgeSystem = `You grade one image that was generated from a request. Be strict and honest: judge what is really in the image, not what was asked.
Answer with one JSON object and nothing else:
{"checks": [true or false for each item, in the same order], "people": <0 to 5, or null when no person is visible>, "why": "<one short sentence: the biggest problem in the image, or \\"no problems\\">"}
Rules:
- checks: true only when the item is clearly in the image as described. Left and right are from the viewer's side.
- For an item with a number, count the objects one by one; true only when the count is exact.
- people: faces and hands. 5: natural. 3: small flaws (an odd finger, a slightly off face). 1: broken (extra or fused fingers, melted face).`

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
 * @returns {{ checks: boolean[], people: number | null, why: string } | null}
 */
export function readScore(answer, count) {
  const raw = firstObject(String(answer ?? '').replace(/<think>[\s\S]*?<\/think>/g, ''))
  if (!raw) return null
  try {
    const data = JSON.parse(raw)
    if (!Array.isArray(data?.checks) || data.checks.length < count) return null
    const checks = data.checks.slice(0, count).map((/** @type {unknown} */ c) => c === true || c === 'true' || c === 'yes')
    const why = typeof data.why === 'string' ? data.why.replace(/\s+/g, ' ').trim().slice(0, 300) : ''
    return { checks, people: grade(data.people), why }
  } catch {
    return null
  }
}

/**
 * @typedef {{ id: number, tag: string, prompt: string, checks: string[], text?: string[], people?: boolean }} EvalCase
 * @typedef {{ match: number, text?: number, people?: number, total: number }} Score
 */

/**
 * A nota de um caso, de 0 a 5:
 * - match: parte dos itens que o juiz confirmou;
 * - text: só com texto pedido: cada trecho lido de volta, letra a letra (o trecho que falta inteiro vale 0);
 * - total: a média de match e text (os dois conferidos contra o gabarito ou medidos);
 * - people: só em caso com gente e só se o juiz viu alguém; fica fora do total.
 * @param {EvalCase} c @param {{ checks: boolean[], people: number | null }} judged @param {string | null} [read] o texto lido
 * @returns {Score}
 */
export function caseScore(c, judged, read) {
  const round = (/** @type {number} */ n) => Math.round(n * 100) / 100
  const match = round((TOP * judged.checks.filter(Boolean).length) / Math.max(1, judged.checks.length))
  /** @type {Score} */
  const s = { match, total: match }
  if (c.text?.length) {
    s.text = round((TOP * c.text.reduce((sum, want) => sum + textScore(want, read ?? ''), 0)) / c.text.length)
    s.total = round((match + s.text) / 2)
  }
  if (c.people && judged.people !== null) s.people = judged.people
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
  return { cases: results.length, judged: judged.length, total: axis('total'), match: axis('match'), text: axis('text'), people: axis('people'), byTag }
}

/** Queda máxima aceita no total (o juiz não sorteia, mas o motor pode mudar um pixel entre placas). */
export const MAX_DROP = 0.1
/** Queda máxima aceita em um eixo. */
export const MAX_AXIS_DROP = 0.25

/**
 * Compara uma rodada com outra (a mesma lista de pedidos e a mesma seed): o que caiu, eixo a eixo e caso a caso.
 * worse: a nota caiu mais que o aceito; a mudança não entra. people é só informação (sem gabarito, não barra nada).
 * @param {{ summary: ReturnType<typeof summarize>, results: { id: number, score: Score | null }[] }} before
 * @param {{ summary: ReturnType<typeof summarize>, results: { id: number, score: Score | null }[] }} after
 */
export function compareRuns(before, after) {
  /** @type {Record<string, number>} */
  const delta = {}
  let worse = false
  for (const k of /** @type {const} */ (['total', 'match', 'text', 'people'])) {
    const a = before.summary[k]
    const b = after.summary[k]
    if (a === null || b === null) continue
    delta[k] = Math.round((b - a) * 100) / 100
    if (k !== 'people' && a - b > (k === 'total' ? MAX_DROP : MAX_AXIS_DROP)) worse = true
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

/**
 * Os casos do gabarito cuja imagem não é a que foi rotulada (outra placa, outro arquivo do modelo, outra versão do código: com a
 * mesma seed sai outra imagem). @param {{ id: number, sha256?: string }[]} gold @param {Record<number, string | null | undefined>} hashes
 * @returns {number[]}
 */
export const goldMismatch = (gold, hashes) => gold.filter(g => !g.sha256 || hashes[g.id] !== g.sha256).map(g => g.id)

/** Meta do juiz contra o gabarito: pegar ao menos esta parte dos itens errados na imagem... */
export const GOLD_CAUGHT = 0.7
/** ...e aceitar ao menos esta parte dos certos. */
export const GOLD_ACCEPTED = 0.97

/**
 * O juiz contra o gabarito (test/image-evals/judge-gold.json, rotulado olhando as imagens): quantos itens errados na imagem ele
 * pega (o que importa: quase tudo sai certo, e um juiz que sempre diz sim acertaria 93% dos itens) e quantos certos ele aceita.
 * Item que o gabarito deixa em null não conta. Caso do gabarito sem resultado (rodada parcial) conta em `missing` e reprova: a meta é
 * sobre o gabarito inteiro.
 * @param {{ id: number, checks: (boolean | null)[] }[]} gold
 * @param {{ id: number, judged?: { checks: boolean[] } | null }[]} results
 */
export function goldAgreement(gold, results) {
  const misses = /** @type {string[]} */ ([])
  const out = { caught: 0, wrong: 0, accepted: 0, right: 0, unjudged: 0, missing: 0, ok: false, misses }
  for (const g of gold) {
    const r = results.find(x => x.id === g.id)
    if (!r) {
      out.missing++
      continue
    }
    if (!r.judged) {
      out.unjudged++
      continue
    }
    const judged = r.judged
    g.checks.forEach((want, i) => {
      if (want === null) return
      const got = judged.checks[i]
      if (want) out.right++
      else out.wrong++
      if (got === want) want ? out.accepted++ : out.caught++
      else out.misses.push(`#${g.id} item ${i + 1}: should be ${want ? 'yes' : 'no'}`)
    })
  }
  out.ok = !out.unjudged && !out.missing && out.caught >= GOLD_CAUGHT * out.wrong && out.accepted >= GOLD_ACCEPTED * out.right
  return out
}

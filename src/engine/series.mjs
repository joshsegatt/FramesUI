// @ts-check
// A série do Drama curto: o episódio seguinte continua do anterior, com os mesmos rostos, lugares, visual e vozes. O modelo local lê o
// que já aconteceu e escreve só o que vem depois; quem garante que ninguém muda é o app, que troca as fichas pelas de antes. Puro.
import { keepSaved, sameAction } from './director.mjs'
import { shows } from './things.mjs'

/** @typedef {import('./director.mjs').FilmPlan} FilmPlan */
/** O que já aconteceu, um item por episódio, do primeiro ao último. @typedef {{ title: string, story: string }} Past */
/** @typedef {{ n: number, past: Past[] }} Episode n: o número deste; past: os de antes */

/** Quantos episódios de antes vão no pedido: os primeiros já couberam no resumo dos outros, e o modelo pequeno se perde num texto longo. */
export const MAX_PAST = 6
const line = (/** @type {unknown} */ v, /** @type {number} */ max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** @param {unknown} raw @returns {Past[]} */
export const readPast = raw => (Array.isArray(raw) ? raw : []).flatMap(p => (line(p?.story, 400) ? [{ title: line(p?.title, 80), story: line(p.story, 400) }] : [])).slice(-MAX_PAST)

/** O episódio que vem depois deste filme. @param {{ plan: FilmPlan, episode?: Episode }} doc @returns {Episode} */
export const nextEpisode = doc => ({ n: (doc.episode?.n ?? 1) + 1, past: readPast([...(doc.episode?.past ?? []), { title: doc.plan.title, story: doc.plan.logline || doc.plan.shots.map(s => s.beat).join(' ') }]) })

/** Quem e onde, no formato dos elementos salvos. @param {FilmPlan} plan @returns {Parameters<typeof keepSaved>[1]} */
export const membersOf = plan => /** @type {any} */ ([...plan.cast.map(m => ({ ...m, kind: 'cast' })), ...plan.places.map(m => ({ ...m, kind: 'places' }))])

/** O que entra no pedido do roteiro. @param {FilmPlan} before o episódio anterior @param {Episode} episode este */
export function episodeText(before, episode) {
  const name = (/** @type {string} */ id) => before.cast.find(c => c.id === id)?.name ?? 'someone'
  const moments = before.shots.map(s => `- ${s.beat || s.action}${s.line ? ` (${name(s.line.who)}: ${JSON.stringify(s.line.text)})` : ''}`)
  return `This is episode ${episode.n} of a series. What already happened:\n${episode.past.map((p, i) => `Episode ${episode.n - episode.past.length + i}, ${JSON.stringify(p.title)}: ${p.story}`).join('\n')}\nThe last episode, moment by moment:\n${moments.join('\n')}\nWrite only what happens next. The first shot answers how the last episode ended. Never show or say again what already happened. The story moves to a new problem and ends on a new hook. Use the saved characters and places this episode needs, with their exact names; not all of them have to appear.`
}

/** Só um gesto ("Helena looks up sharply, her expression hardening"): com uma fala nova, é outro momento. @param {string} action */
const isGesture = action => (action.match(/\p{L}{4,}/gu) ?? []).length <= 6

/**
 * O que o episódio novo repete do anterior, dito ao modelo para ele escrever de novo. again: ele já ouviu isto uma vez. O modelo responde
 * sempre igual ao mesmo pedido, então repetir a frase trazia de volta o mesmo roteiro (2 de 2, 2026-12-28).
 * O momento é citado pelo resumo, no idioma da pessoa: citada a ação, ele a copiava.
 * @param {FilmPlan} plan @param {FilmPlan} before @param {boolean} [again]
 */
export const retold = (plan, before, again = false) =>
  plan.shots.flatMap((s, i) => {
    const said = s.line?.text.toLowerCase()
    const same = before.shots.find(x => (said ? x.line?.text.toLowerCase() === said : false) || (sameAction(x.action, s.action) && !(said && isGesture(s.action))))
    if (!same) return []
    const moment = JSON.stringify(same.beat || same.action)
    return again
      ? [`Shot ${i + 1} is still the old moment (${moment}). Throw that shot away: in its place, hours later, someone does something else, with other words.`]
      : [`Shot ${i + 1} repeats a moment of the last episode (${moment}): write what happens after it.`]
  })

/** O roteiro novo com o que não pode mudar de um episódio para o outro. @param {FilmPlan} plan @param {FilmPlan} before @returns {FilmPlan} */
export function asEpisode(plan, before) {
  const kept = keepSaved(plan, membersOf(before))
  const thing = before.thing
  // A câmera e a luz escolhidas para este episódio vencem as de antes.
  const set = plan.set ?? before.set
  return {
    ...kept,
    look: before.look,
    ...(set ? { set } : {}),
    ...(thing && kept.shots.some(s => shows(thing, s.action)) ? { thing } : {}),
  }
}

/** A folha de cada um que veio do episódio de antes, pelo id novo. @param {FilmPlan} plan @param {{ plan: FilmPlan, sheets: Record<string, string>, elements?: Record<string, string> }} doc */
export function carried(plan, doc) {
  /** @type {{ sheets: Record<string, string>, elements: Record<string, string> }} */
  const out = { sheets: {}, elements: {} }
  for (const kind of /** @type {const} */ (['cast', 'places']))
    for (const m of plan[kind]) {
      const old = doc.plan[kind].find(x => x.name.trim().toLowerCase() === m.name.trim().toLowerCase())
      if (!old) continue
      if (doc.sheets[old.id]) out.sheets[m.id] = doc.sheets[old.id]
      if (doc.elements?.[old.id]) out.elements[m.id] = doc.elements[old.id]
    }
  return out
}

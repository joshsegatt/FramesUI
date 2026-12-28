// O objeto que volta em vários planos ("the bus" em quatro deles) saía diferente a cada quadro: personagem e lugar têm ficha, ele não, e
// cada plano o desenhava do zero (2026-12-28: em pelo menos 11 de 39 roteiros há um assim). O app acha a palavra que se repete e, só
// então, o modelo de texto diz qual é o objeto e como ele é, uma vez por filme; a descrição vai igual em todo quadro em que ele aparece.
// Um só por filme: texto a mais esconde a ação. Puro e testado; medida: eval:things.
import { firstObject, looksForeign } from './agent.mjs'
import { unsafeScene } from './carousel.mjs'

/** @typedef {{ name: string, look: string }} Thing name: a palavra da ação, no singular ("bus"); look: como ele é, em inglês */
/** @typedef {{ cast: { name: string, look: string, traits?: Partial<Record<string, string>> }[], places: { look: string }[], shots: { action: string }[], thing?: Thing | null }} ThingPlan */

/** O que vem depois do artigo: "the old city bus stops" dá old, city, bus e stops; o que não é objeto o modelo deixa de fora. Sem consumir: em "a bench with
 * the suitcase" há dois. */
const NAMED = /\b(?:the|an?|his|her|their|its)\s+(?=((?:[a-z-]+\s+){0,3}[a-z-]+))/gi
/** Aqui acaba o nome. */
const ENDS = /\b(?:at|in|on|of|to|from|with|without|and|or|but|as|by|into|onto|over|under|towards?|behind|through|across|while|for|against|beside|near|above|below|between|around|is|are|that|which|who|then|up|down|off|out|away|past|along|before|after|like|an?|the|his|her|their|its)\b.*/i
/** O que se repete e nunca é o objeto: gente, corpo, luz e lugar. */
const NEVER = new Set('hand finger arm leg foot feet face eye head hair mouth lip shoulder back body knee palm breath tear smile gaze look voice man woman boy girl child person people crowd owner figure silhouette shadow light glow sun moon sky rain snow wind fog smoke mist water sea wave night day morning street road stop city town room floor wall ground forest mountain field beach place side edge distance background foreground frame camera screen shot moment time way air dark darkness silence sound close other same left right top bottom end'.split(' '))
/** @param {string} w */
const single = w => (/(?:ss|us|is)$/.test(w) ? w : /(?:ch|sh|ss|us|x)es$/.test(w) ? w.slice(0, -2) : w.replace(/s$/, ''))

/** As palavras que voltam em dois planos ou mais e podem ser um objeto. @param {ThingPlan} plan @returns {string[]} */
export function comesBack(plan) {
  const names = new Set(plan.cast.flatMap(c => c.name.toLowerCase().split(/\s+/)))
  /** @type {Map<string, number>} */
  const seen = new Map()
  for (const s of plan.shots) {
    const words = [...s.action.matchAll(NAMED)].flatMap(m => m[1].replace(ENDS, '').toLowerCase().split(/\s+/)).map(single)
    for (const w of new Set(words)) if (w.length > 2 && !NEVER.has(w) && !names.has(w)) seen.set(w, (seen.get(w) ?? 0) + 1)
  }
  const often = (/** @type {string} */ name) => plan.shots.filter(s => shows({ name, look: '' }, s.action)).length > 1
  return [...seen].filter(([w, n]) => n > 1 && often(w)).sort((a, b) => b[1] - a[1]).map(([w]) => w).slice(0, 8)
}

/** A palavra é o próprio objeto: o ponto de ônibus não é o ônibus. No singular o que também é verbo: "the bus stops" é o ônibus. */
const PART = '(?![- ](?:stop|stations?|tickets?|shelters?|routes?|lanes?|tracks|park|shops?|stores?|case|racks?)\\b)'
/**
 * O objeto está à vista neste plano: a ação o cita, e não para dizer que ele falta, que é esperado ou que a câmera está dentro dele.
 * @param {Thing} thing @param {string} action
 */
export function shows(thing, action) {
  const word = `${thing.name.replace(/[^a-z-]/gi, '')}(?:e?s)?\\b${PART}`
  const gone = new RegExp(`\\b(?:no|without|inside|aboard|on board|waits? for|waiting for|sounds? of|where)\\s+(?:(?:the|an?|his|her|their|any)\\s+)?(?:[a-z-]+\\s+)?${word}`, 'gi')
  return new RegExp(`\\b${word}`, 'i').test(action.replace(gone, ''))
}

export const thingSystem = `You are the props master of a film. You keep ONE object looking the same in every shot.
You get the shots of the film and some words that come back in them. Pick the one that is an object the story keeps showing: a vehicle, a tool, a bag, a box, a letter, a cup, an instrument, a weapon, a toy.
Answer with ONE JSON object and nothing else: {"thing": "<one of the words>" or null, "look": "<how it looks, in English, 8 to 25 words>"}.
"look" says only what never changes: the kind, the size, the shape, the material, the exact colors and one mark that makes it easy to recognize. Keep every detail the story already gives. Nothing about where it is, what happens to it, who holds it, or whether it is open, full, broken or lit. No writing, no brand and no number on it.
"thing" is null when none of the words is one single object: a person, an animal, a part of the body, clothes, food that gets eaten, light, weather, a place, a part of a building (a door, a window), or many different objects with the same name. null is a good answer.`

/** @param {ThingPlan} plan @param {string[]} words */
export const thingPrompt = (plan, words) =>
  `Places: ${plan.places.map(p => p.look).join(' / ')}\nCharacters: ${plan.cast.map(c => `${c.name}, ${c.traits?.outfit ?? c.look}`).join(' / ') || 'none'}\n${plan.shots.map((s, i) => `Shot ${i + 1}: ${s.action}`).join('\n')}\nWords that come back: ${words.join(', ')}.\nJSON only.`

const tidy = (/** @type {unknown} */ v, /** @type {number} */ most) => (typeof v === 'string' ? v.replace(/["“”«»]/g, '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '').slice(0, most) : '')

/** O objeto guardado no filme, lido de volta: null, já perguntado e não há; undefined, ainda não perguntado. @param {any} raw @returns {Thing | null | undefined} */
export function cleanThing(raw) {
  if (raw === null) return null
  const [name, look] = [tidy(raw?.name, 40).toLowerCase(), tidy(raw?.look, 240)]
  return /^[a-z][a-z-]{2,}$/.test(name) && look && !unsafeScene(look) ? { name, look } : undefined
}

/**
 * O que o modelo respondeu, ou null quando nada serve: o quadro sai como antes.
 * @param {unknown} answer @param {string[]} words @param {ThingPlan} plan @returns {Thing | null}
 */
export function readThing(answer, words, plan) {
  try {
    const j = JSON.parse(firstObject(String(answer ?? '').replace(/<think>[\s\S]*?<\/think>/g, '')) ?? '')
    const thing = cleanThing({ name: single(String(j?.thing ?? '').trim().toLowerCase()), look: j?.look })
    if (!thing || thing.look.length < 10 || !words.includes(thing.name) || looksForeign(thing.look) || /\b(?:text|words?|letters?|logo|numbers?|sign that)\b/i.test(thing.look)) return null
    return plan.shots.filter(s => shows(thing, s.action)).length > 1 ? thing : null
  } catch {
    return null
  }
}

const COLOR = /\b(?:red|blue|green|yellow|orange|purple|pink|black|white|gr[ae]y|brown|gold(?:en)?|silver)\b/gi
/** A ação dá ao objeto uma cor que a descrição não tem: a pessoa mudou este plano, e vale o que ela escreveu. @param {Thing} thing @param {string} action */
const recolored = (thing, action) => {
  // Só o que está entre o artigo e o objeto: a cor da porta ao lado não é a dele.
  const before = (new RegExp(`((?:[a-z-]+\\s+){1,3})${thing.name}`, 'i').exec(action)?.[1] ?? '').split(/\b(?:the|an?|his|her|their|its|and|with)\b/i).at(-1) ?? ''
  return (before.match(COLOR) ?? []).some(c => !new RegExp(`\\b${c}\\b`, 'i').test(thing.look))
}

/** A frase no pedido do quadro, só no plano em que ele aparece. @param {ThingPlan} plan @param {string} action */
export const thingText = (plan, action) => (plan.thing?.look && shows(plan.thing, action) && !recolored(plan.thing, action) ? `The ${plan.thing.name}, the same one in every shot of the film: ${plan.thing.look}.` : '')

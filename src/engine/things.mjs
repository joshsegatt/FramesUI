// O objeto que volta em vários planos ("the bus" em quatro deles) saía diferente a cada quadro: personagem e lugar têm ficha, ele não, e
// cada plano o desenhava do zero (2026-12-28: em pelo menos 11 de 39 roteiros há um assim). O app acha a palavra que se repete e, só
// então, o modelo de texto diz qual é o objeto e como ele é, uma vez por filme; a descrição vai igual em todo quadro em que ele aparece.
// Ele responde tipo, cor e uma marca, e o app escreve a frase: em texto livre vinha "a standard bicycle", sem cor nenhuma, e o objeto era o
// mesmo em só 36 de 48 quadros (29 sem a descrição); a boca do violão descrita o tirava das costas de quem o levava.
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
Answer with ONE JSON object and nothing else: {"thing": "<one of the words>", "kind": "<what it is, in English, 1 to 5 words: size or age, material, type>", "color": "<its main color, in English, 1 to 3 words>", "mark": "<the one thing that tells it apart, in English, 3 to 8 words>"} or {"thing": null}.
You decide how it looks when the story does not say, and keep every detail the story gives.
"kind" is one exact type, never "standard", "simple" or "typical".
"color" is one plain color name, such as "dark red" or "cream". Choose one that stands out from the place and from the clothes of the characters.
"mark" is a big part in a second color, or a big stain, patch or strap, that can be seen from the front, the back and the sides. No small details, no writing, no brand and no number.
None of them says where the object is, what happens to it, who holds it, or whether it is open, full, wet, broken or lit.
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

const COLOR = /\b(?:red|blue|green|yellow|orange|purple|pink|black|white|gr[ae]y|brown|gold(?:en)?|silver)\b/gi
/** Cores que o modelo também usa para um objeto, além das de cima. */
const SHADE = /\b(?:cream|beige|ivory|tan|teal|turquoise|navy|maroon|burgundy|crimson|scarlet|copper|bronze|brass|amber|honey|mustard|olive|mint|lilac|violet|coral|rust|charcoal)\b/i
/** Não dizem que objeto é, e cada quadro inventa um. */
const VAGUE = /\b(?:standard|simple|typical|generic|regular|ordinary|normal|common|basic|unadorned)\b/i
/** Como ele está, e não como ele é: muda de um plano para o outro. */
const STATE = /\b(?:open(?:ed)?|closed|shut|empty|lit|unlit|glow(?:s|ing)?|burning|parked|moving|driving|standing|leaning|hanging|held|wet|snowy|visible)\b/i
/** As cores que vêm logo antes do objeto: "the old red bus". A da porta ao lado não é a dele. @param {Thing} thing @param {string} action */
const colorsOf = (thing, action) =>
  ((new RegExp(`((?:[a-z-]+\\s+){1,3})${thing.name}`, 'i').exec(action)?.[1] ?? '').split(/\b(?:the|an?|his|her|their|its|and|with)\b/i).at(-1) ?? '').match(COLOR) ?? []

/**
 * O que o modelo respondeu: o objeto, null quando não há nenhum, ou o que tem de mudar na resposta.
 * @param {unknown} answer @param {string[]} words @param {ThingPlan} plan @returns {{ thing: Thing | null, errors?: undefined } | { errors: string[], thing?: undefined }}
 */
export function readThing(answer, words, plan) {
  /** @type {any} */
  let j
  try {
    j = JSON.parse(firstObject(String(answer ?? '').replace(/<think>[\s\S]*?<\/think>/g, '')) ?? '')
  } catch {
    return { errors: ['Answer with one JSON object.'] }
  }
  if (j?.thing === null) return { thing: null }
  const name = single(String(j?.thing ?? '').trim().toLowerCase())
  if (!words.includes(name)) return { errors: [`"thing" must be one of: ${words.join(', ')}, or null.`] }
  const clean = (/** @type {unknown} */ v) => tidy(v, 90).replace(/^(?:an?|the|with)\s+/i, '')
  const [kind, color, mark] = [clean(j.kind), clean(j.color), clean(j.mark)]
  /** @type {string[]} */
  const errors = []
  if (!color.match(COLOR) && !SHADE.test(color)) errors.push('"color" must be one plain color name, such as "dark red".')
  if (mark.split(' ').length < 2) errors.push('"mark" must be one big thing that tells it apart, in 3 to 8 words.')
  for (const [key, v] of Object.entries({ kind, color, mark })) {
    if (looksForeign(v)) errors.push(`"${key}" must be in English.`)
    if (VAGUE.test(v)) errors.push(`"${key}": "${VAGUE.exec(v)?.[0]}" does not say how it looks; be exact.`)
    if (STATE.test(v)) errors.push(`"${key}": "${STATE.exec(v)?.[0]}" changes from shot to shot; say only what never changes.`)
    if (/\b(?:text|words?|letters?|lettering|logo|numbers?|sign that)\b/i.test(v)) errors.push(`"${key}": no writing, logo or number.`)
  }
  // A cor que a história já dá fica: com outra, o plano que a diz ficaria sem a descrição (thingText).
  const told = [...new Set(plan.shots.flatMap(s => colorsOf({ name, look: '' }, s.action)).map(c => c.toLowerCase()))]
  if (told.length && !told.some(c => color.toLowerCase().includes(c))) errors.push(`"color" must be ${told[0]}: the story says so.`)
  if (errors.length) return { errors }
  // O tipo sem o nome ("two-wheeler") ou só o nome: vale o nome.
  const what = new RegExp(`\\b${name}\\b`, 'i').test(kind) ? kind : [kind, name].filter(Boolean).join(' ')
  const thing = cleanThing({ name, look: `${/^[aeiou]/i.test(color) ? 'an' : 'a'} ${color} ${what} with ${/s$/.test(mark) || /^(?:one|two|its)\b/i.test(mark) ? '' : /^[aeiou]/i.test(mark) ? 'an ' : 'a '}${mark}` })
  if (!thing) return { errors: ['The description must be safe to publish.'] }
  return { thing: plan.shots.filter(s => shows(thing, s.action)).length > 1 ? thing : null }
}

/** Vezes que o modelo pode acertar a descrição; depois disso, o quadro sai como antes. */
const TRIES = 3
/**
 * O objeto que volta neste roteiro, com os problemas da resposta de volta ao modelo. null: não há, ou nenhuma resposta serviu.
 * @param {ThingPlan} plan @param {(system: string, prompt: string) => Promise<unknown>} ask
 */
export async function findThing(plan, ask) {
  const words = comesBack(plan)
  let prompt = thingPrompt(plan, words)
  for (let tries = 1; words.length && tries <= TRIES; tries++) {
    const read = readThing(await ask(thingSystem, prompt), words, plan)
    if (!read.errors) return read.thing
    prompt = `${thingPrompt(plan, words)}\nYour last answer had these problems, fix them: ${read.errors.join(' ')}`
  }
  return null
}
/** A ação dá ao objeto uma cor que a descrição não tem: a pessoa mudou este plano, e vale o que ela escreveu. @param {Thing} thing @param {string} action */
const recolored = (thing, action) => colorsOf(thing, action).some(c => !new RegExp(`\\b${c}\\b`, 'i').test(thing.look))

/** Nas costas de alguém só se vê o lado de trás: a marca ("a light cream pickguard") punha o violão na frente do corpo (4 de 4 quadros). */
const ON_BACK = /\b(?:on|over|across) (?:his|her|their|its|the) back\b/i
/** @param {Thing} thing @param {string} action */
const seen = (thing, action) => (ON_BACK.test(action) ? thing.look.split(' with ')[0] : thing.look)

/** A frase no pedido do quadro, só no plano em que ele aparece. @param {ThingPlan} plan @param {string} action */
export const thingText = (plan, action) => (plan.thing?.look && shows(plan.thing, action) && !recolored(plan.thing, action) ? `The ${plan.thing.name}, the same one in every shot of the film: ${seen(plan.thing, action)}.` : '')

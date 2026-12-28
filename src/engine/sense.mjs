// A cena faz sentido no mundo real? (2026-12-25.) Os quadros eram conferidos contra a ficha, o lugar e os erros de desenho, e mesmo assim
// saíam um carro de rali sem ninguém ao volante e um mergulhador de rosto limpo no fundo do mar. A causa vem antes do desenho: a folha do
// personagem mostra o rosto sem nada, e o pedido do plano fechado deixa a roupa de fora. Então, depois do roteiro, o modelo de texto diz o
// que cada plano precisa mostrar para ser possível (`needs`), numa pergunta à parte: mais uma regra no pedido do roteiro o piora. A lista
// é escrita sem ver imagem nenhuma, vai no pedido do quadro, e o modelo que vê responde item a item. Puro e testado; medida: eval:sense.
import { firstObject, looksForeign } from './agent.mjs'

/** O máximo por plano: mais que isso, o modelo de imagem esquece a ação. */
export const MAX_NEEDS = 2

/** @typedef {{ name: string, look: string, traits?: Partial<Record<string, string>> }} SensePerson */
/** @typedef {{ cast: (SensePerson & { id: string })[], places: { id: string, look: string }[], shots: { action: string, place: string, cast: string[], needs?: string[] }[] }} SensePlan */

/**
 * Perguntas fechadas, e quem escreve a frase é o app: escrevendo livre, o modelo de 4B repetia a ação do plano, e o de 27B deixava o carro
 * de rali vazio (eval:sense, 2026-12-25).
 */
export const senseSystem = `You are the script supervisor of a film. For each shot you answer four questions about what is physically going on, so the artist does not draw something impossible.
Answer with ONE JSON object and nothing else: {"shots": [{"shot": 1, "air": "normal|water|space|smoke", "vehicle": "<...>" or null, "driver": "<...>" or null, "gear": "<...>" or null}]}. One entry per shot, in order.

"air": what surrounds the people of this shot. "water" only when their head is under water (not rain, not a boat, not swimming on the surface); "space" on the moon, on a planet without air or outside a spaceship (inside a spaceship or a space station the air is normal); "smoke" inside a building full of smoke; otherwise "normal". It is "normal" when they do not breathe like people: mermaids, fish, robots, ghosts, gods.
"vehicle": a car, bus, truck, tractor, rover, motorcycle, bicycle, boat, plane or train that is MOVING in this shot, in a few words ("the rally car"). null when no vehicle moves in it.
"driver": who drives that vehicle: the name of a character when the story says so, otherwise a plain description ("a bus driver in a uniform", "a rally driver in a helmet"). Every moving vehicle has a driver, even when the action does not mention one. "nobody" only when the story says the vehicle is empty, haunted, a drone or drives itself. null when "vehicle" is null.
"gear": the one or two pieces of safety gear that this exact action cannot be done without: "a welding mask" to weld, "surgical gloves and a surgical mask" to operate, "a climbing harness and a rope" on a cliff or outside a tall building, "a beekeeper veil and gloves" with a beehive, "a parachute pack on the back" to skydive. null for everything else, and null is the usual answer: walking, running, fighting, riding, cooking, dancing, rain, cold, magic and flying by magic need nothing.`

/** @param {SensePlan} plan */
export const sensePrompt = plan =>
  `${plan.cast.map(c => `${c.name}: ${c.look}${c.traits?.outfit ? `; wears ${c.traits.outfit}` : ''}.`).join('\n')}\n${plan.shots
    .map((s, i) => `Shot ${i + 1}. Place: ${plan.places.find(p => p.id === s.place)?.look ?? ''}. Seen: ${s.cast.map(id => plan.cast.find(c => c.id === id)?.name).filter(Boolean).join(' and ') || 'nobody from the cast'}. Action: ${s.action}`)
    .join('\n')}\nAnswer for ${plan.shots.length} shots. JSON only.`

/** O modelo de 27B às vezes para sem fechar a última chave: a resposta está inteira. @param {string} answer */
const closed = answer => {
  const s = answer.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
  return firstObject(s) ?? firstObject(`${s}}`) ?? firstObject(`${s}]}`) ?? ''
}
const short = (/** @type {unknown} */ v) => {
  const t = typeof v === 'string' ? v.replace(/["“”«»]/g, '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '') : ''
  return /^(?:null|none|nobody|no|n\/a)?$/i.test(t) || t.length > 60 || looksForeign(t) || /\b(text|words?|letters?|logo|captions?|subtitles?)\b/i.test(t) ? '' : t
}
/** Quem não respira como gente, dito na ficha: o modelo pequeno punha máscara na sereia. */
const NO_LUNGS = /\b(mermaids?|mermen|merman|fish|sharks?|whales?|dolphins?|octopus|robots?|androids?|ghosts?|spirits?|skeletons?|statues?|gods?|goddess|turtles?|creatures?|monsters?|dragons?|aliens?|cats?|dogs?|animals?)\b/i
const BREATHES = {
  water: 'a diving mask over the eyes and bites a black scuba regulator that covers the whole mouth, its hose going over the shoulder',
  space: 'a closed space helmet with a clear visor over the whole head',
  smoke: 'a full-face breathing mask',
}
const RIDDEN = /\b(motor(?:cycle|bike)s?|bikes?|bicycles?|scooters?|mopeds?)\b/i
const MOUNT = /\b(horses?|pon(?:y|ies)|camels?|donkeys?|mules?|elephants?)\b/i
const BOAT = /\b(\w*boats?|ships?|yachts?|canoes?|kayaks?|rafts?|dinghy|trawler)\b/i
/** Ninguém dirige, dito na ação. */
const DRIVERLESS = /\b(empty|haunted|driverless|abandoned|parked|remote.controlled|drones?|toy|by itself|on its own|nobody|no one|self.driving|autonomous|runaway)\b/i
/** Quem pilota não se vê de fora: pedir o piloto punha uma cabine no meio da cena. */
const FAR = /\b(planes?|airplanes?|aircraft|jets?|trains?|subways?|helicopters?|rockets?|spaceships?|ships?|ferry|submarines?)\b/i
const the = (/** @type {string} */ v) => (/^(?:the|an?|her|his|their)\s/i.test(v) ? v.replace(/^an?\s/i, 'the ') : `the ${v}`)

/**
 * O que cada plano precisa mostrar, ou null fora do formato (o filme segue sem a lista).
 * @param {unknown} answer @param {SensePlan} plan @returns {string[][] | null}
 */
export function readSense(answer, plan) {
  try {
    const j = JSON.parse(closed(String(answer ?? '')))
    if (!Array.isArray(j?.shots) || j.shots.length !== plan.shots.length) return null
    return plan.shots.map((shot, i) => {
      const said = j.shots[i] ?? {}
      const cast = shot.cast.flatMap(id => plan.cast.find(c => c.id === id) ?? [])
      const people = cast.filter(c => !NO_LUNGS.test(c.look))
      const names = people.map(c => c.name).join(' and ')
      const wear = people.length > 1 ? 'both wear' : 'wears'
      /** @type {string[]} */
      const needs = []
      const breathes = Object.hasOwn(BREATHES, String(said.air)) ? BREATHES[/** @type {keyof typeof BREATHES} */ (said.air)] : ''
      if (breathes && people.length) needs.push(`${names} ${wear} ${breathes}`)
      const vehicle = short(said.vehicle)
      // Alguém dirige, a não ser que a ação diga que não: o modelo respondia "nobody" só porque a história não falava dele (trator, barco).
      const driver = DRIVERLESS.test(shot.action) ? '' : short(said.driver) || (BOAT.test(vehicle) ? 'a sailor' : 'a driver')
      if (vehicle && driver && !(FAR.test(vehicle) && !cast.some(c => c.name === driver)))
        needs.push(
          RIDDEN.test(vehicle)
            ? `${driver} sits on ${the(vehicle)} with both hands on the handlebars`
            : MOUNT.test(vehicle)
              ? `${driver} sits in the saddle of ${the(vehicle)} and holds the reins`
              : BOAT.test(vehicle)
                ? `${driver} is on board ${the(vehicle)}, steering it`
                : `${driver} is clearly visible inside ${the(vehicle)}, in the driver's seat, with both hands on the steering wheel`,
        )
      const gear = short(said.gear)
      if (gear && !breathes && people.length) needs.push(`${names} ${wear} ${gear}`)
      return needs.slice(0, MAX_NEEDS)
    })
  } catch {
    return null
  }
}

/** A lista guardada no filme, lida de volta. @param {unknown} list @returns {string[]} */
export const cleanNeeds = list =>
  (Array.isArray(list) ? list : [])
    .map(n => (typeof n === 'string' ? n.replace(/["“”«»]/g, '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '') : ''))
    .filter(n => n.length >= 8 && n.length <= 240)
    .slice(0, MAX_NEEDS)

/** @type {[RegExp, 'welding' | 'harness' | 'surgery' | 'bees' | 'parachute' | 'helmet'][]} */
const GEAR = [[/welding/i, 'welding'], [/harness/i, 'harness'], [/surgical/i, 'surgery'], [/beekeeper/i, 'bees'], [/parachute/i, 'parachute'], [/helmet/i, 'helmet']]
/**
 * O que um item pede, para a tela dizer no idioma da pessoa. who: os do elenco; quem dirige sem ser do elenco fica de fora.
 * @param {string} need @param {string[]} names @returns {{ what: 'driver' | keyof typeof BREATHES | (typeof GEAR)[number][1] | 'gear', who: string[] }}
 */
export function readNeed(need, names) {
  const wears = / (?:both wear|wears) /.exec(need)
  // As frases de quem dirige, como readSense as escreve; a descrição do motorista pode ter "wears" no meio.
  if (!wears || / (?:is clearly visible inside|is on board|sits on|sits in the saddle of) /.test(need)) return { what: 'driver', who: names.filter(n => need.startsWith(`${n} `)).sort((a, b) => b.length - a.length).slice(0, 1) }
  const item = need.slice(wears.index + wears[0].length)
  const air = /** @type {(keyof typeof BREATHES)[]} */ (Object.keys(BREATHES)).find(k => item === BREATHES[k])
  return { what: air ?? GEAR.find(([re]) => re.test(item))?.[1] ?? 'gear', who: need.slice(0, wears.index).split(' and ') }
}

/** Alguém fora do elenco do plano entra por causa da lista (quem dirige): a conta de gente do quadro deixa de valer. @param {string[] | undefined} needs @param {string[]} names */
export const addsPeople = (needs, names) => (needs ?? []).some(n => !names.some(name => n.startsWith(name)))

/** A boca desta pessoa está ocupada ou coberta. @param {string[] | undefined} needs @param {string} name */
export const coversMouth = (needs, name) => (needs ?? []).some(n => n.split(/ (?:both )?wears? /)[0].split(' and ').includes(name) && /\b(regulator|breathing mask|surgical mask|welding mask)\b/i.test(n))

/** A lista no pedido do quadro. @param {string[] | undefined} needs */
export const needsText = needs => (needs?.length ? `Essential, clearly visible: ${needs.join('. ')}.` : '')

/** A conferência: a lista foi escrita antes, e o modelo que vê só procura cada item. */
export const checkSenseSystem = `You check if some things are in a picture. Look carefully at the picture before answering each item.
Answer with one JSON object and nothing else: {"items": ["yes" | "no" | "outside", ...], "why": "<a few words in English>"}
One answer for each item, in order. "yes": it is there, even if small, dark or partly hidden. "no": the picture shows the place where it should be, and it is not there (the bare face without the mask, the empty driver's seat, the empty saddle). "outside": that part of the scene is cut by the edges of the picture or hidden behind something, or too small to tell. A mask on a face that is not in the picture is "outside".
In "why", say what is missing, empty when nothing is.`
/**
 * O item como é perguntado: só o que decide. Com as mãos e o volante na pergunta, quem vê reprovava motorista que estava lá. @param {string} need
 */
const asked = need =>
  need
    .replace(/^(.*) is clearly visible inside (.*), in the driver's seat.*$/, 'A person is inside $2, even if only a dark shape behind the glass')
    .replace(/ and bites a black scuba regulator.*$/, '')
    .replace(/ sits in the saddle of (.*) and holds the reins$/, ' rides $1')
    .replace(/ with both hands on the handlebars$/, '')
/** @param {string[]} needs */
export const checkSensePrompt = needs => `${needs.map((n, i) => `${i + 1}. ${asked(n)}.`).join('\n')}\nIs each one of these ${needs.length} in the picture? JSON only.`

/** O que falta no quadro, ou null fora do formato. @param {unknown} answer @param {string[]} needs @returns {string[] | null} */
export function readSenseCheck(answer, needs) {
  try {
    const j = JSON.parse(closed(String(answer ?? '')))
    // O Gemma 4 12B escreve "Items" e às vezes parte um item em dois (a máscara e o respirador).
    const items = j?.items ?? j?.Items
    if (!Array.isArray(items) || !(items.length === needs.length || (needs.length === 1 && items.length))) return null
    const no = items.map(x => String(x).toLowerCase() === 'no')
    return needs.length === 1 ? (no.some(Boolean) ? needs : []) : needs.filter((_, i) => no[i])
  } catch {
    return null
  }
}

// "Acompanhar" pedia sempre a câmera para a direita, mesmo com a pessoa correndo para a esquerda. Só muda quando a ação diz que alguém vai
// para lá: olhar para a esquerda, a mão esquerda, sair ("left the room") ou outra coisa que passa ("as a taxi drives to the left") não contam.
const GOES = 'runs?|running|sprint|rac(?:es?|ing)|rush|dash|walk|strid|march|jog|mov(?:es?|ing)|head(?:s|ing)|go(?:es|ing)|rid(?:es?|ing)|driv(?:es?|ing)|gallop|charg|cross|fl(?:y|ies)|swim|slid(?:es?|ing)|skid|speed|travel|flee|skat|sail|stroll|creep|crawl|hurr|bolt|stagger|limp|leap|jump|glid|cycl|pedal|chas'
const LOOKS = /\b(?:look|glanc|gaz|star(?:es?|ing)\b|peer|point|aim|gestur|nod|turn\w* (?:his|her|their|its|the) head)/i
/** Alguém vai para este lado da tela. @param {string[]} parts @param {string} side @param {string} other */
const heads = (parts, side, other) => {
  const to = '\\bto(?:wards?)? (?:the |screen[- ]|the screen[- ])' + side + '\\b(?! (?:hand|arm|leg|foot|shoulder|of (?!the (?:frame|screen|picture|image))))'
  const re = new RegExp('\\b(?:' + GOES + ')\\w*\\b.*(?:' + to + '|\\b' + side + 'wards?\\b|\\bscreen[- ]' + side + '\\b|\\b' + other + '[- ]to[- ]' + side + '\\b|\\bfrom the ' + other + '\\b(?! (?:hand|arm|leg|foot|shoulder)))|\\b(?:' + GOES + ')\\w* ' + side + '\\b(?=[^\\w\\s]|$| (?:across|along|down|past|toward))', 'i')
  return parts.some(p => re.test(p))
}
const OWN = new RegExp('^\\s+(?:\\w+ly\\s+)?(?:' + GOES + ')\\w*\\b(?!.*\\b(?:' + GOES + ')\\w*\\b.*\\bleft)', 'i')
/** É esta pessoa que anda, e não outra coisa que ela vê passar ("Lara watches a car race to the left"). @param {string} action @param {string} name */
export const isGoer = (action, name) => action.trim().startsWith(name) && OWN.test(action.trim().slice(name.length))
/** A ação vai para a esquerda, e só para ela. @param {string} action */
export function goesLeft(action) {
  const parts = action.split(/[.,;]|\band\b|(?=\b(?:as|while|when)\b)/i).map(p => p.trim()).filter(p => !/^(?:as|while|when)\b/i.test(p) && !LOOKS.test(p))
  return heads(parts, 'left', 'right') && !heads(parts, 'right', 'left')
}

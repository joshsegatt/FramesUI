// @ts-check
// Mudar uma peça de um filme em palavras, pelo quadro ao vivo do Agente: "mais de perto, com medo" no plano 2, "ela tem cabelo curto" na
// Lia. O modelo de texto só diz que campos daquela peça mudam; o app confere cada um com as mesmas regras do roteiro e refaz só o que
// depende deles (editShot). O filme inteiro ("todos os planos mais escuros") muda pelo visual, pelo set e pelos lugares (refilm), e a tela
// pergunta antes, porque quase tudo é feito de novo. Qual peça é, quem sabe é o app: a escolhida no quadro, ou a que a pessoa disse (pieceIn). Medida: eval:film-change.
import { firstObject, looksForeign } from './agent.mjs'
import { unsafeScene } from './carousel.mjs'
import { CAMERAS, MAX_IN_SHOT, MIN_SHOT, readDirector, SIZES, TRAITS } from './director.mjs'
import { ANGLE_KEYS, FEEL_KEYS, readSet, SET, SET_PARTS } from './set.mjs'
import { studioKind, studioOf, wrongTongue } from './studios.mjs'

/**
 * @typedef {import('./director.mjs').FilmPlan} FilmPlan
 * @typedef {import('./director.mjs').Shot} Shot
 * @typedef {import('./director.mjs').Member} Member
 * @typedef {{ kind: 'shot', shot: number } | { kind: 'cast' | 'places', id: string } | { kind: 'film' }} Piece
 * @typedef {{ said: string, shot?: Partial<Shot>, member?: Pick<Partial<Member>, 'look' | 'traits'>, film?: import('./director.mjs').FilmChange, ask?: undefined, other?: undefined, errors?: undefined } | { ask: string, said?: undefined, other?: undefined, errors?: undefined } | { other: true, ask?: undefined, said?: undefined, errors?: undefined } | { errors: string[], ask?: undefined, said?: undefined, other?: undefined }} Change
 */

/** "Plano 2", "shot two", "a cena 3", "o segundo plano", nos 8 idiomas. */
const NOUN = 'planos?|cenas?|quadros?|shots?|scenes?|frames?|tomas?|escenas?|plans?|sc[eè]nes?|einstellung(?:en)?|szenen?|aufnahmen?|план[а-я]*|сцен[а-я]*|кадр[а-я]*'
const ORDINALS = [
  /(?<!\p{L})(?:primeir[oa]|first|primer[oa]?|premi[eè]re?|erste[nrms]?|перв[а-я]+)(?!\p{L})/iu,
  /(?<!\p{L})(?:segund[oa]|second|deuxi[eè]me|zweite[nrms]?|втор[а-я]+)(?!\p{L})/iu,
  /(?<!\p{L})(?:terceir[oa]|third|tercer[oa]?|troisi[eè]me|dritte[nrms]?|трет[а-я]+)(?!\p{L})/iu,
  /(?<!\p{L})(?:quart[oa]|fourth|cuart[oa]|quatri[eè]me|vierte[nrms]?|четв[её]рт[а-я]+)(?!\p{L})/iu,
  /(?<!\p{L})(?:quint[oa]|fifth|cinqui[eè]me|f[uü]nfte[nrms]?|пят[а-я]+)(?!\p{L})/iu,
  /(?<!\p{L})(?:sext[oa]|sixth|sixi[eè]me|sechste[nrms]?|шест[а-я]+)(?!\p{L})/iu,
  /(?<!\p{L})(?:s[eé]tim[oa]|seventh|s[eé]ptim[oa]|septi[eè]me|siebte[nrms]?|седьм[а-я]+)(?!\p{L})/iu,
  /(?<!\p{L})(?:oitav[oa]|eighth|octav[oa]|huiti[eè]me|achte[nrms]?|восьм[а-я]+)(?!\p{L})/iu,
]
const LAST = new RegExp(`(?<!\\p{L})(?:[uú]ltim[oa]|last|final|derni[eè]re?|letzte[nrms]?|последн[а-я]+)\\s+(?:${NOUN})(?!\\p{L})|(?<!\\p{L})(?:${NOUN})\\s+(?:final|dernier)(?!\\p{L})|最後の?(?:カット|シーン|ショット)|最后(?:一个)?(?:镜头|场景)`, 'iu')

/** "Todos os planos", "the whole film", "deixa o filme…", nos 8 idiomas. */
const WHOLE = new RegExp(
  [
    `(?<!\\p{L})(?:tod[oa]s\\s+[oa]s|cada|all(?:\\s+of)?(?:\\s+the)?|every|each|todas?\\s+las|todos\\s+los|tou(?:te)?s\\s+les|chaque|alle|jede[nrms]?|все(?:х|м)?|кажд[а-я]+)\\s+(?:${NOUN})(?!\\p{L})`,
    '(?<!\\p{L})(?:filme|pel[ií]cula|film)\\s+(?:inteir[oa]|tod[oa]|enter[oa]|complet[oa]?|entier)(?!\\p{L})|(?<!\\p{L})(?:todo\\s+o\\s+filme|toda\\s+la\\s+pel[ií]cula|tout\\s+le\\s+film|(?:whole|entire)\\s+(?:film|movie)|(?:ganze[nrms]?|gesamte[nrms]?)\\s+film|(?:весь|всего|всём|всем)\\s+фильм[а-я]*)(?!\\p{L})',
    '(?<!\\p{L})(?:(?:deix[ae]|bot[ae]|p[oõ]e|coloc[ao]|coloque|mud[ae]|troc[ao])\\s+o\\s+filme|(?:make|turn|change|keep)\\s+the\\s+(?:film|movie)|(?:haz|pon|deja|cambia)\\s+la\\s+pel[ií]cula|(?:rends?|mets|passe|change)\\s+le\\s+film|(?:mach|mache|ändere)\\s+den\\s+film)(?!\\p{L})',
    '(?:所有|全部|每个|每個)的?(?:镜头|场景|画面)|整部(?:影片|电影|片子|片)|整个(?:影片|电影|片子|片)|全片|(?:すべて|全て|全部)の?(?:カット|シーン|ショット)|(?:全|各)(?:カット|シーン|ショット)|(?:映画|作品|フィルム)(?:の)?全体',
  ].join('|'),
  'iu',
)
/** Uma imagem sobre o filme, e não o filme: "um cartaz do filme inteiro". */
const ABOUT_FILM = /(?<!\p{L})(?:cartaz|p[oôó]ster|capa|cover|thumbnail|affiche|filmplakat|plakat|cartel|portada|постер|афиш[а-я]*|обложк[а-я]*|(?:uma|an?|una|une|ein)\s+(?:imagem|image|picture|imagen|bild))(?!\p{L})|海报|封面|ポスター|サムネイル/iu
/** Outro filme, e não este: "um filme com todas as cenas à noite". */
const NEW_FILM = /(?<!\p{L})(?:(?:um|outro|novo|an?|another|new|una|otra|nueva|un|nouveau|ein(?:en)?|neue[nrms]?|новый|другой)\s+(?:\p{L}+\s+){0,2}?(?:filmes?|curta|v[ií]deo|movie|film|pel[ií]cula|corto|court[- ]m[ée]trage|kurzfilm|фильм|ролик)|filme\s+novo|(?:сними|снять|создай)\s+фильм)(?!\p{L})|(?:一部|一个|一個|另一部|新)(?:的)?(?:电影|影片|短片|片子)|(?:別の|新しい)(?:映画|作品|動画|ショートフィルム)|(?:映画|ショートフィルム|動画)を(?:作|つく)/iu
/** O pedido é sobre o filme inteiro. @param {string} request */
export const wholeFilm = request => WHOLE.test(request) && !ABOUT_FILM.test(request) && !NEW_FILM.test(request)

/**
 * A peça que o pedido aponta, quando nenhuma foi escolhida no quadro, ou null: aí é um pedido comum. `missing`: disse um plano que o filme
 * não tem. @param {string} request @param {FilmPlan} plan @returns {Piece | { missing: number } | null}
 */
export function pieceIn(request, plan) {
  if (wholeFilm(request)) return { kind: 'film' }
  const n = plan.shots.length
  const shot = (/** @type {number} */ k) => (k >= 1 && k <= n ? /** @type {Piece} */ ({ kind: 'shot', shot: k - 1 }) : { missing: k })
  const said = new RegExp(`(?<!\\p{L})(?:${NOUN})\\s*(?:n[ºo°.]?\\s*|#|№\\s*)?(\\d{1,2})(?!\\d)`, 'iu').exec(request) ?? /(?:第\s*)?(\d{1,2})\s*(?:つ目|番目)?の?(?:カット|シーン|ショット)|(?:カット|シーン|ショット)\s*(\d{1,2})|第\s*(\d{1,2})\s*(?:个|個)?\s*(?:镜头|场景|镜)|镜头\s*(\d{1,2})/u.exec(request)
  if (said) return shot(Number(said.slice(1).find(Boolean)))
  if (LAST.test(request)) return shot(n)
  // O ordinal só vale ao lado de "plano": "a primeira vez que ela sorri" não é o plano 1.
  for (const [k, re] of ORDINALS.entries())
    if (new RegExp(`${re.source}\\s+(?:${NOUN})(?!\\p{L})`, 'iu').test(request)) return shot(k + 1)
  const cjk = /第([一二三四五六七八])(?:个|個)?(?:镜头|场景|镜)|([一二三四五六七八])(?:つ目|番目)の?(?:カット|シーン|ショット)/u.exec(request)
  if (cjk) return shot('一二三四五六七八'.indexOf(cjk[1] ?? cjk[2]) + 1)
  return null
}

const SHOT_KEYS = ['action', 'size', 'camera', 'angle', 'feel', 'seconds', 'place', 'cast']

/** @param {{ lang: string, plan: FilmPlan, piece: Piece }} s */
export function changeSystem({ lang, plan, piece }) {
  const kind = studioKind(plan.studio)
  if (piece.kind === 'film')
    return `You change how a WHOLE short film looks, exactly as the person asks. Answer with ONE JSON object and nothing else:
{"said": "<what changes in the film, in ${lang}, one short sentence>", "change": {<only the fields that change>}}
The fields:
- "look": in English, 8 to 30 words: the medium, the colors, how bright or dark it is, the light, the era and the mood. Write it whole again, keeping what the person did not ask to change.
${SET_PARTS.map(p => `- "${p}": ${Object.entries(SET[p]).map(([k, v]) => `"${k}" (${v.split(',')[0]})`).join(', ')} or null.`).join('\n')}
- "places": {"<place id>": "<in English, 10 to 40 words: the setting, its key objects, time of day and weather>"}: only the places that change.
Rules:
- Brighter, darker, warmer, other colors, another style, era or mood: change "look". Change "camera", "lens" or "light" only when the person asks for one of those effects, and write null to take one away.
- Another time of day, season or weather: change "look" and every place that says something else. Keep the objects of each place.
- Leave out every field that stays the same. "look" and "places" are always in English, even when the person writes in another language. Only "said" is in ${lang}.
- If the person asks for something these fields cannot do (the story, a character, clothes, what someone does, how close the camera is, how it moves, the length, the order, the words, the sound), answer {"other": true}.
- If the person does not say what to change ("I don't like it", "make it better", "redo it"), answer {"ask": "<one short question in ${lang} about what should change>"}.`
  if (piece.kind !== 'shot')
    return `You change ONE ${piece.kind === 'cast' ? 'character' : 'place'} of a short film, exactly as the person asks. Answer with ONE JSON object and nothing else:
{"said": "<what changes, in ${lang}, one short sentence>", "change": {<only the fields that change>}}
The fields: "look" (in English, ${piece.kind === 'cast' ? '5 to 15 words: age, gender and who they are' : '15 to 40 words: the setting, its key objects, time of day and weather'})${piece.kind === 'cast' ? `, ${TRAITS.map(t => `"${t}"`).join(', ')} (each in English, 3 to 15 words, exact and visual)` : ''}.
- Write a changed field whole, keeping every detail the person did not ask to change. Leave out the fields that stay the same.
- Every field is in English, even when the person writes in another language. Only "said" is in ${lang}.
- If the person does not say what to change ("I don't like it", "make it better"), answer {"ask": "<one short question in ${lang} about what should change>"}.`
  return `You change ONE shot of a short film, exactly as the person asks. Answer with ONE JSON object and nothing else:
{"said": "<what changes in the shot, in ${lang}, one short sentence>", "beat": "<what we see in the shot now, in ${lang}, at most 8 words>", "change": {<only the fields that change>}}
The fields:
- "action": in English, 10 to 40 words, what we see happen, one continuous action. Write it whole again, keeping what the person did not ask to change. Light, weather, objects and what is in the background go here.
- "size": ${SIZES.map(s => `"${s}"`).join(', ')}: how close the camera is. "over_shoulder" is from behind one person toward another.
- "camera": ${CAMERAS.map(s => `"${s}"`).join(', ')}: how the camera moves. "handheld" is shaky.
- "angle": ${ANGLE_KEYS.map(s => `"${s}"`).join(', ')}: "low" is seen from below, "high" from above, "dutch" is tilted.
- "feel": ${FEEL_KEYS.map(s => `"${s}"`).join(', ')} or null: what the main face feels.
- "seconds": ${MIN_SHOT} to ${studioOf(kind).max}.
- "place": a place id. "cast": the list of the character ids seen in the shot, at most ${MAX_IN_SHOT}.${kind === 'drama' ? `\n- "line": {"who": "<character id>", "text": "<the words, in the language of the line now>"} or null: what is said.` : ''}
Rules:
- Change only what the person asks for. "Closer" is only "size". "More tense" may change "feel" and "camera". Leave out every field that stays the same.
- "action" is always in English, even when the person writes in another language, and names each character as in the list. Never put the camera or the size in it. Only "said" and "beat" are in ${lang}.
- When someone leaves the shot, take them out of "cast" and out of "action". When someone comes in, put them in both.
- If the person does not say what to change ("I don't like it", "make it better", "redo this"), answer {"ask": "<one short question in ${lang} about what should change>"}.`
}

/** @param {FilmPlan} plan @param {Piece} piece @param {string} words */
export function changePrompt(plan, piece, words) {
  const want = `The person asks: ${JSON.stringify(words.replace(/\s+/g, ' ').trim().slice(0, 600))}\nAnswer with the JSON object only.`
  if (piece.kind === 'film') return `The film now: ${JSON.stringify({ look: plan.look, ...Object.fromEntries(SET_PARTS.map(p => [p, plan.set?.[p] ?? null])), places: Object.fromEntries(plan.places.map(p => [p.id, p.look])) })}\n${want}`
  if (piece.kind !== 'shot') {
    const m = plan[piece.kind].find(x => x.id === piece.id)
    return `The ${piece.kind === 'cast' ? 'character' : 'place'} now: ${JSON.stringify({ name: m?.name, look: m?.look, ...(m?.traits ?? {}) })}\n${want}`
  }
  const s = /** @type {any} */ (plan.shots[piece.shot])
  const now = Object.fromEntries([...SHOT_KEYS, 'line'].flatMap(k => (s[k] === undefined && k !== 'angle' && k !== 'feel' ? [] : [[k, k === 'angle' ? (s.angle ?? 'eye') : k === 'feel' ? (Object.values(s.feel ?? {})[0] ?? null) : s[k]]])))
  return `Characters: ${plan.cast.map(c => `${c.id} = ${c.name} (${c.look})`).join('; ') || 'none'}.\nPlaces: ${plan.places.map(p => `${p.id} = ${p.name} (${p.look})`).join('; ')}.\nThe shot now: ${JSON.stringify(now)}\n${want}`
}

const line = (/** @type {unknown} */ v, /** @type {number} */ max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
/** Uma frase curta ("Lia corre com o violino") escapa do looksForeign sozinho. @param {string} v */
const foreign = v => looksForeign(v) || wrongTongue(v, 'English')
const same = (/** @type {unknown} */ a, /** @type {unknown} */ b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/**
 * O que muda, conferido com as regras do roteiro. Só volta o campo que ficou mesmo diferente. @param {unknown} answer @param {FilmPlan} plan
 * @param {Piece} piece @param {string} lang como em SPOKEN @param {string} [words] o pedido: repetido em "said", não diz nada, e sai
 * @returns {Change}
 */
export function readChange(answer, plan, piece, lang, words = '') {
  /** @type {any} */
  let j = null
  try {
    j = JSON.parse(firstObject(String(answer ?? '').replace(/<think>[\s\S]*?<\/think>/g, '')) ?? '')
  } catch {
    // Cai no erro de baixo.
  }
  if (!j || typeof j !== 'object') return { errors: ['Answer with one JSON object: {"said": "...", "change": {...}}.'] }
  if (piece.kind === 'film' && j.other === true) return { other: true }
  const raw = j.change && typeof j.change === 'object' && !Array.isArray(j.change) ? j.change : {}
  if (!Object.keys(raw).length) {
    const ask = line(j.ask, 200)
    return ask ? { ask } : { errors: [`"change" is empty. Write the fields that change${piece.kind === 'film' ? ', {"other": true} if none of the fields can do what the person asks,' : ','} or {"ask": "..."} if the person did not say what to change.`] }
  }
  let said = line(j.said, 240)
  if (!said || wrongTongue(said, lang)) return { errors: [`"said" is required, in ${lang}.`] }
  const plain = (/** @type {string} */ t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  // O modelo de 4B copia o pedido: aí quem diz é o app.
  if (plain(said) === plain(words)) said = ''
  if (piece.kind === 'film') {
    /** @type {string[]} */
    const bad = []
    const text = (/** @type {string} */ key, /** @type {unknown} */ v) => {
      const t = line(v, 400)
      if (t && foreign(t)) bad.push(`"${key}" must be in English.`)
      else if (t && unsafeScene(t)) bad.push(`"${key}" must stay safe to publish.`)
      return t
    }
    const look = text('look', raw.look)
    for (const p of SET_PARTS) if (raw[p] != null && !Object.hasOwn(SET[p], String(raw[p]))) bad.push(`"${p}" must be one of ${Object.keys(SET[p]).join(', ')}, or null.`)
    const set = readSet({ ...plan.set, ...Object.fromEntries(SET_PARTS.filter(p => p in raw).map(p => [p, raw[p]])) })
    const places = Object.fromEntries(plan.places.flatMap(p => { const t = text(p.id, raw.places?.[p.id]); return t && t !== p.look ? [[p.id, t]] : [] }))
    if (bad.length) return { errors: bad }
    const film = { ...(look && look !== plan.look ? { look } : {}), ...(same(set, readSet(plan.set)) ? {} : { set }), ...(Object.keys(places).length ? { places } : {}) }
    return Object.keys(film).length ? { said, film } : { errors: ['Nothing changed: the film already is like this. Write the new value of the fields the person asked to change.'] }
  }
  if (piece.kind !== 'shot') {
    const was = plan[piece.kind].find(x => x.id === piece.id)
    if (!was) return { errors: ['Unknown character or place.'] }
    const [look, bad] = [line(raw.look, 400), /** @type {string[]} */ ([])]
    const field = (/** @type {string} */ key, /** @type {string} */ v) => {
      if (foreign(v)) bad.push(`"${key}" must be in English.`)
      else if (unsafeScene(v)) bad.push(`"${key}" must stay safe to publish.`)
      return v
    }
    /** @type {NonNullable<Member['traits']>} */
    const traits = {}
    if (piece.kind === 'cast') for (const t of TRAITS) if (line(raw[t] ?? raw.traits?.[t], 160) && !same(line(raw[t] ?? raw.traits?.[t], 160), was.traits?.[t])) traits[t] = field(t, line(raw[t] ?? raw.traits?.[t], 160))
    const member = { ...(look && look !== was.look ? { look: field('look', look) } : {}), ...(Object.keys(traits).length ? { traits: { ...was.traits, ...traits } } : {}) }
    if (bad.length) return { errors: bad }
    return Object.keys(member).length ? { said, member } : { errors: ['Nothing changed. Write the new value of the fields the person asked to change.'] }
  }
  const was = plan.shots[piece.shot]
  if (!was) return { errors: ['Unknown shot.'] }
  if (typeof raw.action === 'string' && foreign(raw.action)) return { errors: [`Shot ${piece.shot + 1}: "action" must be in English.`] }
  const keys = Object.keys(raw).filter(k => SHOT_KEYS.includes(k) || (k === 'line' && plan.studio === 'drama'))
  /** @type {any} */
  const next = { ...was }
  for (const k of keys) next[k] = raw[k]
  // Quem saiu do plano leva a emoção junto; a nova vale para quem ficou.
  if (keys.includes('feel') && typeof raw.feel !== 'string') delete next.feel
  if (next.angle === 'eye') delete next.angle
  // A mesma leitura do roteiro: ids, tamanhos, segurança, inglês, a fala no idioma dela.
  const read = readDirector(JSON.stringify({ ...plan, shots: plan.shots.map((s, i) => (i === piece.shot ? { ...next, after: s.after } : s)) }), { seconds: 0, studio: studioKind(plan.studio) })
  if (!read.plan) return { errors: (read.errors ?? ['This change is not allowed.']).filter(e => !/^Shot (\d+)/.test(e) || e.startsWith(`Shot ${piece.shot + 1}`)) }
  const clean = /** @type {any} */ (read.plan.shots[piece.shot])
  /** @type {any} */
  const shot = {}
  for (const k of keys) if (!same(clean[k], /** @type {any} */ (was)[k])) shot[k] = clean[k]
  if (!Object.keys(shot).length) return { errors: ['Nothing changed: the shot already is like this. Write the new value of the fields the person asked to change.'] }
  // Quem saiu do elenco não pode continuar na ação: o Klein desenhava a pessoa pelo nome.
  const left = shot.cast ? was.cast.filter(id => !shot.cast.includes(id)).flatMap(id => plan.cast.find(c => c.id === id)?.name ?? []) : []
  const still = left.filter(name => (shot.action ?? was.action).includes(name))
  if (still.length) return { errors: [`"action" still names ${still.join(' and ')}, who left the shot: write "action" again without them.`] }
  // Quem saiu do elenco do plano não sente mais nada nele.
  if (shot.cast && !('feel' in shot) && was.feel) shot.feel = Object.fromEntries(Object.entries(was.feel).filter(([id]) => shot.cast.includes(id)))
  // A frase do cartão acompanha a ação: só quando ela mudou, e no idioma da pessoa.
  const beat = line(j.beat, 120)
  if (('action' in shot || 'cast' in shot) && beat && !wrongTongue(beat, lang)) shot.beat = beat
  return { said, shot }
}

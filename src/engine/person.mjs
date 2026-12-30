// @ts-check
// A foto de uma pessoa vira personagem do filme: a foto guia a folha das três vistas (que continua sendo a referência de todo quadro), e o
// modelo que vê escreve o rosto, a pele, os olhos, o cabelo e o corpo a partir dela, para o texto do roteiro não brigar com a foto. A roupa e o
// papel continuam os do roteiro. A foto só é guardada com a autorização de quem aparece nela (personhost.mjs), e é o nome que o app dá a ela
// que diz isso: nenhum outro arquivo da pasta de entrada serve.
import { firstObject } from './agent.mjs'
import { readElement } from './director.mjs'

/** @typedef {import('./director.mjs').Member} Member */

/** O que a foto decide; o resto da ficha é do roteiro. */
export const PERSON_TRAITS = /** @type {const} */ (['face', 'skin', 'eyes', 'hair', 'body'])
const looksOf = (/** @type {Member['traits']} */ traits) => Object.fromEntries(PERSON_TRAITS.map(t => [t, traits?.[t]]))

/** O que muda no personagem com a foto: o que ela diz, e o texto do roteiro guardado. Outra foto não troca o guardado. @param {Member} m @param {Pick<Member, 'photo' | 'look' | 'traits'>} read */
export const withPhoto = (m, read) => ({ ...read, before: m.photo ? m.before : { look: m.look, traits: looksOf(m.traits) } })
/** Sem a foto, o que ela disse sai e o texto do roteiro volta. Posta antes de ele ser guardado: a ficha fica vazia, para a pessoa escrever. @param {Member} m */
export const withoutPhoto = m => ({ photo: undefined, before: undefined, look: m.before?.look ?? m.look, traits: looksOf(m.before?.traits) })

export const personSystem = `You are the casting director of a film. You look at one photo of a real person and write how they look, so an artist can draw the same person. Answer with one JSON object and nothing else:
{"people": <how many people are clearly in the photo>, "look": "...", "face": "...", "skin": "...", "eyes": "...", "hair": "...", "body": "..."}
- "look": who the character is, 3 to 12 words. Keep the role the script gave them, and use the apparent age and sex of the person in the photo.
- "face": face shape, nose, lips, eyebrows, facial hair, wrinkles, marks and glasses.
- "skin": the exact skin tone.
- "eyes": the color and the shape.
- "hair": the color, the length and the style.
- "body": the build in words, no numbers. If the photo shows only the face, write "average build".
- Only what is in the photo. Never the name of the person, who they may be, the clothes or the background.
- Every value in English, 2 to 20 words, and never empty.`

/** @param {Pick<Member, 'look'>} member o personagem como o roteiro o escreveu */
export const personPrompt = member => `The script says this character is: ${member.look}\nWrite how the person in this photo looks.`

/**
 * A resposta do modelo que vê. people: quantas pessoas ele viu, quando não é uma só; null: não dá para usar.
 * @param {unknown} answer @returns {{ look: string, traits: NonNullable<Member['traits']>, people?: undefined } | { people: number } | null}
 */
export function readPerson(answer) {
  /** @type {any} */
  let raw
  try {
    raw = JSON.parse(firstObject(String(answer ?? '').replace(/<think>[\s\S]*?<\/think>/g, '')) ?? '')
  } catch {
    return null
  }
  if (Number.isInteger(raw.people) && raw.people !== 1) return { people: raw.people }
  const { element } = readElement({ kind: 'cast', name: 'x', look: raw.look, traits: raw })
  if (!element || PERSON_TRAITS.some(t => !element.traits?.[t])) return null
  return { look: element.look, traits: Object.fromEntries(PERSON_TRAITS.map(t => [t, element.traits?.[t]])) }
}

/** O que a foto precisa ter para virar personagem: uma pessoa de verdade com o rosto à vista. Sem isso, o rosto do filme seria inventado. */
export const faceSystem = `You check one photo before it is used to draw a person. Answer with one JSON object and nothing else: {"statue": <true or false>, "face": "<one of: clear, turned away, too dark, covered>"}
- "statue": true only when it is a statue, a bust, a mannequin or a doll, and not a living person.
- "face": "turned away" when the person is seen from behind and the eyes, nose and mouth cannot be seen; "too dark" when the person is only a dark shape against the light; "covered" when a helmet, a mask or sunglasses hide part of it; "clear" for everything else, also from the side, with glasses or a beard, or in soft light.`
export const FACE_PROMPT = 'Is this a living person, and can the face be seen?'

/** Por que a foto não serve; null: serve, ou a resposta não dá para usar. @param {unknown} answer @returns {'statue' | 'hidden' | null} */
export function readFace(answer) {
  try {
    const raw = JSON.parse(firstObject(String(answer ?? '')) ?? '')
    return raw.statue === true ? 'statue' : /^(turned away|too dark)$/i.test(raw.face) ? 'hidden' : null
  } catch {
    return null
  }
}

/**
 * Óculos e careca, numa pergunta à parte: na ficha, o Qwen3-VL 8B escrevia "no glasses" de 4 em 12 pessoas de óculos e dava cabelo a um careca;
 * perguntado só isto, acertou as 12 e as 6 carecas, sem inventar em nenhuma das outras (31 rostos gerados, 2026-12-30). O Gemma 4 12B também
 * acerta, mas foi recusado para a ficha: lia 5 de 17 mulheres como homem.
 */
export const wornSystem = `You look at one photo of one person and answer with one JSON object and nothing else: {"glasses": "<none, or the frame's shape and color in 2 to 6 words>", "bald": <true or false>}. Look closely at the eyes and the bridge of the nose first: thin or rimless frames count as glasses. "bald" is true only when the top of the head has no hair or is shaved.`
export const WORN_PROMPT = 'Does this person wear glasses, and is this person bald?'

/** @param {unknown} answer @returns {{ glasses: string, bald: boolean } | null} glasses vazio: sem óculos; null: não dá para usar */
export function readWorn(answer) {
  try {
    const raw = JSON.parse(firstObject(String(answer ?? '')) ?? '')
    // Às vezes o "none" vem com os sinais do modelo de resposta: "<None>".
    const glasses = typeof raw.glasses === 'string' ? raw.glasses.replace(/[<>.]/g, '').trim().toLowerCase() : null
    if (typeof raw.bald !== 'boolean' || glasses === null || !/^[a-z][a-z ,-]{2,59}$/.test(glasses)) return null
    return { glasses: /^(none|no)\b/.test(glasses) ? '' : glasses, bald: raw.bald }
  } catch {
    return null
  }
}

/**
 * A ficha acertada com o que a pergunta à parte viu. Os óculos vão no começo do rosto: o fim é o que se perde quando o texto passa do limite.
 * @param {NonNullable<Member['traits']>} traits @param {ReturnType<typeof readWorn>} worn
 */
export function withWorn(traits, worn) {
  if (!worn) return traits
  let { face = '', hair = '' } = traits
  if (worn.glasses) {
    face = face
      .replace(/\b(?:and |but )?(?:no|without|not wearing) (?:visible )?(?:eye)?glasses\b( or )?/gi, (_, or) => (or ? 'no ' : ''))
      .replace(/ or (?:visible )?(?:eye)?glasses\b/gi, '')
      .split(/[,;.]/).map(s => s.trim()).filter(Boolean).join(', ')
    if (!/glasses/i.test(face)) face = `wearing ${/glasses/.test(worn.glasses) ? worn.glasses : `glasses, ${worn.glasses}`}, ${face}`.replace(/, $/, '').slice(0, 160)
  }
  if (worn.bald && !/\bbald\b/i.test(hair)) hair = 'bald head'
  const fixed = { ...traits, face, hair }
  // A ficha já passou por esta conferência; o que entrou agora ("frame with a gold logo") faria o filme recusar o personagem depois.
  return readElement({ kind: 'cast', name: 'x', look: 'x', traits: fixed }).error ? traits : fixed
}

export const headSystem = `You find the head of the person in a photo. Answer with one JSON object and nothing else: {"head": [x1, y1, x2, y2]}
The box goes from the top of the hair to the bottom of the chin, and from the left edge to the right edge of the hair or ears. No neck and no clothes. Coordinates from 0 to 1000: x from the left edge of the photo, y from the top.`
export const HEAD_PROMPT = 'Where is the head of this person?'

/** A caixa da cabeça como o modelo a deu, em pontos da imagem. @param {unknown} answer @param {{ width: number, height: number }} photo @returns {[number, number, number, number] | null} */
export function headBox(answer, { width, height }) {
  const box = /\[\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\]/.exec(String(answer ?? ''))?.slice(1).map(v => Number(v) / 1000)
  if (!box || box.some(v => !(v >= 0 && v <= 1))) return null
  const [x1, y1, x2, y2] = box
  const [w, h] = [(x2 - x1) * width, (y2 - y1) * height]
  // Uma cabeça é mais ou menos quadrada, e pequena demais não mostra o rosto.
  if (!(w > 0 && h > 0) || w / h < 0.4 || w / h > 1.8 || Math.min(w, h) < 96) return null
  return [x1 * width, y1 * height, x2 * width, y2 * height]
}

/**
 * O pedaço da foto com a cabeça e quase nada da roupa: a foto inteira segura o rosto, mas o plano fechado copiava a roupa dela.
 * @param {unknown} answer @param {{ width: number, height: number }} photo @returns {import('./reference.mjs').Crop | null} null: não dá para usar
 */
export function readHead(answer, { width, height }) {
  const box = headBox(answer, { width, height })
  if (!box) return null
  const [x1, y1, x2, y2] = box
  const [w, h] = [x2 - x1, y2 - y1]
  // Embaixo, corta dentro da caixa: ela descia até a gola em 9 de 12 fotos, e a roupa da foto voltava no plano fechado (2026-12-28).
  const x = Math.max(0, Math.round(x1 - w * 0.12))
  const y = Math.max(0, Math.round(y1 - h * 0.1))
  return { x, y, width: Math.min(width, Math.round(x2 + w * 0.12)) - x, height: Math.min(height, Math.round(y2 - h * 0.12)) - y }
}

/**
 * O nome da foto guarda onde está a cabeça: assim o recorte vai junto para o filme, o elemento e o backup. @param {string} name @param {import('./reference.mjs').Crop} head
 */
export const withHead = (name, head) => name.replace(/(\.\w+)$/, `_rosto-${head.x}-${head.y}-${head.width}-${head.height}$1`)
/** @param {string} name @param {{ width: number, height: number }} photo @returns {import('./reference.mjs').Crop | null} */
export function headIn(name, photo) {
  const at = /_rosto-(\d+)-(\d+)-(\d+)-(\d+)\.\w+$/.exec(name)?.slice(1).map(Number)
  if (!at) return null
  const [x, y, width, height] = at
  return width && height && x + width <= photo.width && y + height <= photo.height ? { x, y, width, height } : null
}
/**
 * O plano em que a cabeça da foto entra ao lado da folha: uma pessoa só, em plano médio ou fechado, como no eval:person. No Anime ela
 * puxaria o desenho para a fotografia. @param {import('./director.mjs').FilmPlan} plan @param {import('./director.mjs').Shot} shot
 */
export const showsFace = (plan, shot) => plan.studio !== 'anime' && shot.cast.length === 1 && (shot.size === 'medium' || shot.size === 'close')

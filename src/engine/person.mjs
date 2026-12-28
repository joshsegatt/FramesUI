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

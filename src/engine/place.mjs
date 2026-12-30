// @ts-check
// Trocar o lugar de um vídeo: a pessoa, a roupa, o que ela segura, o movimento e o som ficam; o que está em volta vem do texto. Modelo:
// Bernini-R (ByteDance, Apache-2.0), pelo fluxo pronto do motor. Puro.
//
// Só o lugar: em 2026-12-30, na RTX 5070 Ti, os 6 vídeos em que ele mudou saíram certos. A roupa nova foi vestida por cima da antiga e o
// objeto novo ficou com a forma do antigo, então os dois não são oferecidos.
import { tr } from '../i18n.mjs'
import { importFlow } from '../renderer/flow/import.mjs'
import { parseCatalog, toPrompt } from '../renderer/flow/graph.mjs'
import { prune } from './image.mjs'

export const PLACE_TEMPLATE = 'video_bernini_r_video_editing'
/** Quadros por pedido, como nos vídeos medidos (perto de 5 minutos cada um): 3 s a 24 por segundo. */
export const PLACE_FRAMES = 73
const SIZES = /** @type {const} */ ({ tall: [480, 864], wide: [864, 480] })
/** A frase desta tarefa, com que o modelo foi treinado. */
const TASK = 'You are a helpful assistant specialized in video editing.'

/** O pedido inteiro, a partir do lugar que a pessoa escreveu. @param {string} place em inglês */
export const placeText = place =>
  `${TASK} Replace the place around the person with this one: ${place.trim().replace(/[.\s]+$/, '')}. Keep the clothes and everything the person holds, touches or sits on unchanged. Keep the same person, the same face and hair, the same movement and the same camera.`

/** Quantos quadros saem de um vídeo com estes: 4k+1. @param {number} frames */
export const placeLength = frames => Math.max(5, Math.floor((Math.min(PLACE_FRAMES, frames) - 1) / 4) * 4 + 1)

/**
 * @param {any} template o fluxo pronto @param {Record<string, any>} objectInfo
 * @param {{ video: string, wide?: boolean, frames: number, rate: number, text: string, seed: number }} p
 *   video: na pasta de entrada; frames e rate: os quadros dele e quantos por segundo; text: o lugar novo, em inglês.
 */
export function placePrompt(template, objectInfo, p) {
  const catalog = parseCatalog(objectInfo)
  const { nodes, edges } = importFlow(template, catalog)
  const { prompt, errors } = toPrompt(nodes, edges, catalog)
  if (Object.keys(errors).length) throw new Error(tr("The engine's video workflow changed and no longer opens: {0}", Object.values(errors)[0]))
  const one = (/** @type {string} */ type, /** @type {(inputs: Record<string, any>) => unknown} */ is = () => true) => {
    const found = Object.entries(prompt).find(([, n]) => n.class_type === type && is(n.inputs))
    if (!found) throw new Error(tr("The engine's video workflow does not have the node {0}.", type))
    return found
  }
  const [width, height] = SIZES[p.wide ? 'wide' : 'tall']
  const length = placeLength(p.frames)
  const [, guide] = one('BerniniConditioning')
  Object.assign(guide.inputs, { width, height, length })
  prompt[/** @type {[string, number]} */ (guide.inputs.positive)[0]].inputs.text = placeText(p.text)
  // São dois amostradores, um depois do outro: o primeiro é o que põe o ruído.
  one('SamplerCustom', i => i.add_noise)[1].inputs.noise_seed = p.seed
  one('LoadVideo')[1].inputs.file = p.video
  // Só o trecho usado é aberto: o vídeo inteiro encheria a memória, e o som dele passaria do fim da imagem.
  Object.assign(one('Video Slice')[1].inputs, { start_time: 0, duration: (length + 0.5) / p.rate, strict_duration: false })
  const [save, saved] = one('SaveVideo')
  saved.inputs.filename_prefix = 'Frames_place'
  return { prompt: prune(prompt, [save]), width, height, seconds: length / p.rate }
}

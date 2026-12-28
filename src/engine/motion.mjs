// @ts-check
// Copiar o movimento de um vídeo: a pessoa de uma foto faz o que a pessoa de um vídeo faz. Modelo: Wan Animate 2 destilado (Apache-2.0),
// pelo fluxo pronto do motor. O corpo e o rosto vêm do vídeo, quem é vem da foto, e o lugar vem do texto. Puro.
import { tr } from '../i18n.mjs'
import { importFlow } from '../renderer/flow/import.mjs'
import { parseCatalog, toPrompt } from '../renderer/flow/graph.mjs'
import { prune } from './image.mjs'

export const MOTION_TEMPLATE = 'video_wan_animate2_distilled'
/** Quadros por pedido: o que o modelo faz de uma vez. O vídeo sai no ritmo do original, então são 3,4 s a 24 por segundo. */
export const MOTION_FRAMES = 81
/** O tamanho em que ele foi treinado, em pé e deitado. */
const SIZES = /** @type {const} */ ({ tall: [480, 832], wide: [832, 480] })

/**
 * @param {any} template o fluxo pronto @param {Record<string, any>} objectInfo
 * @param {{ image: string, video: string, wide?: boolean, frames: number, who: string, place: string, movement: string, seed: number }} p
 *   image e video: na pasta de entrada, ou "[output]"; frames: quantos quadros o vídeo tem; who: como é a pessoa da foto; place: o fundo;
 *   movement: o que se faz no vídeo. Tudo em inglês.
 */
export function motionPrompt(template, objectInfo, p) {
  const catalog = parseCatalog(objectInfo)
  const { nodes, edges } = importFlow(template, catalog)
  const { prompt, errors } = toPrompt(nodes, edges, catalog)
  if (Object.keys(errors).length) throw new Error(tr("The engine's video workflow changed and no longer opens: {0}", Object.values(errors)[0]))
  const one = (/** @type {string} */ type) => {
    const found = Object.entries(prompt).find(([, n]) => n.class_type === type)
    if (!found) throw new Error(tr("The engine's video workflow does not have the node {0}.", type))
    return found
  }
  const nodeOf = (/** @type {unknown} */ link) => prompt[/** @type {[string, number]} */ (link)[0]]
  const [animateId, animate] = one('WanAnimate2ToVideo')
  const [, sampler] = one('SamplerCustom')
  one('LoadImage')[1].inputs.image = p.image
  one('LoadVideo')[1].inputs.file = p.video
  const [width, height] = SIZES[p.wide ? 'wide' : 'tall']
  // A foto e o vídeo entram no mesmo tamanho; o do fluxo (482 × 854) não é múltiplo de 16, e o motor cortava a sobra.
  for (const n of Object.values(prompt)) if (n.class_type === 'ResizeImageMaskNode' && 'resize_type.width' in n.inputs) Object.assign(n.inputs, { 'resize_type.width': width, 'resize_type.height': height })
  // O modelo faz 4k+1 quadros; pedir mais do que o vídeo tem congelaria o fim.
  const length = Math.max(5, Math.floor((Math.min(MOTION_FRAMES, p.frames) - 1) / 4) * 4 + 1)
  Object.assign(animate.inputs, { width, height, length })
  nodeOf(animate.inputs.positive).inputs.text = `Character appearance description: ${p.who}\nBackground description: ${p.place}`
  nodeOf(animate.inputs.positive_pose).inputs.text = p.movement
  sampler.inputs.noise_seed = p.seed
  // O fluxo salva também os dois vídeos lado a lado: fica só o que vem direto do modelo.
  const reaches = (/** @type {string} */ id) => animateId in prune(prompt, [id])
  const saves = Object.keys(prompt).filter(id => prompt[id].class_type === 'SaveVideo' && reaches(id) && !Object.values(prune(prompt, [id])).some(n => n.class_type === 'ImageStitch'))
  if (saves.length !== 1) throw new Error(tr("The engine's video workflow does not have the node {0}.", 'SaveVideo'))
  prompt[saves[0]].inputs.filename_prefix = 'Frames_motion'
  return { prompt: prune(prompt, saves), width, height, length }
}

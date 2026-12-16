// @ts-check
// Trocar a luz: a mesma foto com outra iluminação. Modelo: FLUX.2 Klein 4B (o do Editar, Apache-2.0), sem download novo.
// Escolhido em 2026-12-15 numa RTX 5070 Ti: 5 luzes x 4 fotos (rua à noite, retrato, café, paisagem) x 2 seeds = 40 de 40 com o mesmo
// rosto, os mesmos objetos e o mesmo enquadramento, mudando só luz, sombra e reflexo. O fluxo pronto do motor para isso é o Qwen Image
// Edit 2509 com LoRA, 31,7 GB.

import { editPlan, editPrompt } from './edit.mjs'

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */

/** Cada luz pronta, como o modelo a recebe. */
export const LIGHTS = {
  golden: 'warm golden hour sunlight coming low from the side, long soft shadows',
  overcast: 'soft diffuse overcast daylight, gentle shadows',
  studio: 'clean soft studio lighting from a large softbox, neutral white balance',
  night: 'cool blue moonlight at night, dim and moody, with warm practical lights glowing',
  neon: 'pink and cyan neon light coming from both sides, dark surroundings',
  spotlight: 'a single hard spotlight from above, deep shadows and high contrast',
}
/** @typedef {keyof typeof LIGHTS} Light */
export const LIGHT_NAMES = /** @type {Light[]} */ (Object.keys(LIGHTS))

/** De onde vem a luz principal (opcional): vai no pedido como uma frase a mais. */
export const LIGHT_FROM = /** @type {const} */ (['left', 'right', 'top', 'front', 'behind'])
/** @typedef {(typeof LIGHT_FROM)[number]} LightFrom */

/**
 * Pedido ao motor: a foto inteira com a luz nova, salva como resultado.
 * @param {{ image: string, encoder: string, light: Light | null, text: string, seed: number, width: number, height: number, from?: LightFrom | null }} p
 *   light: uma luz pronta; text: a luz descrita pela pessoa, em inglês (vale quando não há light); from: de onde vem a luz
 * @returns {Prompt}
 */
export function relightPrompt({ image, encoder, light, text, seed, width, height, from = null }) {
  const how = (light ? LIGHTS[light] : text.trim().replace(/[.\s]+$/, '')) || LIGHTS.studio
  const graph = editPrompt({ image, mask: null, room: null, encoder, text: how, seed, plan: editPlan(width, height, null) })
  graph.text.inputs.text = `Relight this photo with ${how}. Keep everything else identical: the same subjects, faces, poses, objects, materials, composition and camera angle. Change only the lighting, shadows and reflections.${from ? ` The main light comes from ${from === 'behind' ? 'behind the subject' : from === 'front' ? 'the front' : from === 'top' ? 'above' : `the ${from}`}.` : ''}`
  delete graph.before
  graph.after = { class_type: 'SaveImage', inputs: { images: ['decode', 0], filename_prefix: 'Frames_light' } }
  return graph
}

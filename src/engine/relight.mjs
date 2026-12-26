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

/** @typedef {import('./edit.mjs').Pixels} Pixels */

/**
 * A luz nova na foto inteira: o modelo devolve cerca de 1 milhão de pixels, então a cor e a luz vêm dele e o detalhe que só existe na
 * foto original (o que se perde ao diminuir) é somado de volta, mais forte onde a luz nova clareou e mais fraco onde escureceu.
 * @param {Pixels} photo @param {Pixels} lit a mesma foto, menor, com a luz nova; nas duas, a mesma ordem de cores
 * @returns {Pixels} do tamanho da foto, opaca
 */
export function carryLight(photo, lit) {
  const { width: W, height: H, data: from } = photo
  const { width: w, height: h, data: light } = lit
  // A foto do tamanho do resultado: a média dos pixels que caem em cada um.
  const small = new Float32Array(w * h * 3)
  const count = new Float32Array(w * h)
  const col = Uint32Array.from({ length: W }, (_, x) => Math.floor((x * w) / W))
  for (let y = 0, i = 0; y < H; y++) {
    const row = Math.floor((y * h) / H) * w
    for (let x = 0; x < W; x++, i += 4) {
      const to = row + col[x]
      count[to]++
      for (let c = 0; c < 3; c++) small[to * 3 + c] += from[i + c]
    }
  }
  for (let i = 0; i < count.length; i++) for (let c = 0; c < 3; c++) small[i * 3 + c] /= count[i] || 1
  /** Entre quais dois pixels do menor cai cada um do maior, e quanto do segundo. @param {number} big @param {number} size */
  const between = (big, size) => Array.from({ length: big }, (_, i) => {
    const at = Math.min(size - 1, Math.max(0, ((i + 0.5) * size) / big - 0.5))
    const a = Math.floor(at)
    return /** @type {[number, number, number]} */ ([a, Math.min(size - 1, a + 1), at - a])
  })
  const [cols, rows] = [between(W, w), between(H, h)]
  const data = new Uint8ClampedArray(W * H * 4)
  const [was, now] = [[0, 0, 0], [0, 0, 0]]
  for (let y = 0, i = 0; y < H; y++) {
    const [y0, y1, fy] = rows[y]
    for (let x = 0; x < W; x++, i += 4) {
      const [x0, x1, fx] = cols[x]
      const [p, q, r, s] = [y0 * w + x0, y0 * w + x1, y1 * w + x0, y1 * w + x1]
      const [kp, kq, kr, ks] = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy]
      for (let c = 0; c < 3; c++) {
        was[c] = small[p * 3 + c] * kp + small[q * 3 + c] * kq + small[r * 3 + c] * kr + small[s * 3 + c] * ks
        now[c] = light[p * 4 + c] * kp + light[q * 4 + c] * kq + light[r * 4 + c] * kr + light[s * 4 + c] * ks
      }
      const gain = Math.min(2, (now[0] + now[1] + now[2] + 24) / (was[0] + was[1] + was[2] + 24))
      for (let c = 0; c < 3; c++) data[i + c] = now[c] + (from[i + c] - was[c]) * gain
      data[i + 3] = 255
    }
  }
  return { data: Buffer.from(data.buffer), width: W, height: H }
}

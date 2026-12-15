// @ts-check
// Expandir: a imagem ganha mais cena em volta, num formato novo ou só com mais espaço. Modelo: FLUX.2 Klein 4B (o do Editar,
// Apache-2.0), sem download novo. Método escolhido em 2026-12-15 numa RTX 5070 Ti, com paisagem, retrato, produto e farol, 2 seeds cada
// (o fluxo pronto do motor para isso usa o FLUX.1 Fill, de licença não comercial):
// - a imagem com borda cinza como referência e só a borda gerada: o Klein copia a referência e o cinza fica (12 de 12);
// - a tela inteira do zero, com a original como referência e o pedido "zoom out": cena contínua, mas ele escolhe outro enquadramento
//   (a xícara e o astronauta saem menores): a original não cabe de volta no lugar;
// - o que ficou: a original como referência e o miolo da tela preso a ela (SetLatentNoiseMask), só a borda é gerada, com 48 pontos de
//   sobra para dentro, e no fim a original volta por cima com a emenda suave. Cena contínua e sem degrau em 24 de 24, e o texto do
//   que entra na área nova é seguido (a vila ao lado do farol).

import { EDIT_STEPS } from './edit.mjs'

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */
/** @typedef {import('./edit.mjs').Box} Box */

/** Formatos da tela nova; more: o mesmo formato, com mais espaço em volta. */
export const EXPAND_FORMATS = /** @type {const} */ (['more', '1:1', '4:3', '3:4', '16:9', '9:16'])
/** @typedef {typeof EXPAND_FORMATS[number]} ExpandFormat */
const RATIOS = { '1:1': 1, '4:3': 4 / 3, '3:4': 3 / 4, '16:9': 16 / 9, '9:16': 9 / 16 }
/** Quanto cada lado cresce em "mais espaço" (ou quando o formato pedido já é o da imagem). */
const MORE = 1.4
/** Tamanho da tela: até perto de 2 megapixels a original entra no tamanho dela; imagem pequena sobe para 1 megapixel. */
const MAX_PIXELS = 2_100_000
const MIN_PIXELS = 1024 * 1024
/** Quanto a área gerada entra na original (a emenda) e quanto a original some aos poucos por cima dela. */
const OVERLAP = 48
const FEATHER = 32

const by16 = (/** @type {number} */ n) => Math.max(16, Math.round(n / 16) * 16)

/** O formato já é o da imagem (até 4% de diferença): vira mais espaço nesse formato. @param {number} width @param {number} height @param {ExpandFormat} format */
export const sameShape = (width, height, format) => format !== 'more' && Math.abs(Math.log(width / height / RATIOS[format])) < 0.04

/**
 * A tela nova e onde a original fica nela (no meio).
 * @param {number} width @param {number} height @param {ExpandFormat} format
 * @returns {{ width: number, height: number, box: Box }}
 */
export function expandPlan(width, height, format) {
  let [cw, ch] = [width, height]
  if (format === 'more' || sameShape(width, height, format)) [cw, ch] = [width * MORE, height * MORE]
  else {
    const ratio = RATIOS[format]
    ;[cw, ch] = width / height > ratio ? [width, width / ratio] : [height * ratio, height]
  }
  const area = cw * ch
  const scale = area > MAX_PIXELS ? Math.sqrt(MAX_PIXELS / area) : area < MIN_PIXELS ? Math.sqrt(MIN_PIXELS / area) : 1
  const [W, H] = [by16(cw * scale), by16(ch * scale)]
  const [bw, bh] = [Math.min(W, Math.round(width * scale)), Math.min(H, Math.round(height * scale))]
  return { width: W, height: H, box: { x: Math.floor((W - bw) / 2), y: Math.floor((H - bh) / 2), width: bw, height: bh } }
}

/**
 * Pedido ao motor: a original no meio da tela, a borda gerada com ela como referência, e ela de volta por cima.
 * @param {{ image: string, encoder: string, text: string, seed: number, plan: ReturnType<typeof expandPlan> }} p
 *   image: a original na pasta de entrada; text: o que entra na área nova, em inglês, ou vazio
 * @returns {Prompt}
 */
export function expandPrompt({ image, encoder, text, seed, plan }) {
  const add = text.trim().replace(/[.\s]+$/, '')
  const how = `Zoom out: show more of the scene around image 1, continuing it naturally beyond its borders with the same style, light and perspective.${add ? ` In the new areas: ${add}.` : ''} Keep the content of image 1 identical, at the center.`
  const { width, height, box } = plan
  const [left, top] = [box.x, box.y]
  const [right, bottom] = [width - box.width - left, height - box.height - top]
  return {
    in: { class_type: 'LoadImage', inputs: { image } },
    fit: { class_type: 'ImageScale', inputs: { image: ['in', 0], upscale_method: 'lanczos', width: box.width, height: box.height, crop: 'disabled' } },
    pad: { class_type: 'ImagePadForOutpaint', inputs: { image: ['fit', 0], left, top, right, bottom, feathering: 0 } },
    model: { class_type: 'UNETLoader', inputs: { unet_name: 'flux-2-klein-4b-fp8.safetensors', weight_dtype: 'default' } },
    clip: { class_type: 'CLIPLoader', inputs: { clip_name: encoder, type: 'flux2', device: 'default' } },
    vae: { class_type: 'VAELoader', inputs: { vae_name: 'flux2-vae.safetensors' } },
    text: { class_type: 'CLIPTextEncode', inputs: { clip: ['clip', 0], text: how } },
    none: { class_type: 'ConditioningZeroOut', inputs: { conditioning: ['text', 0] } },
    photoLatent: { class_type: 'VAEEncode', inputs: { pixels: ['fit', 0], vae: ['vae', 0] } },
    photoYes: { class_type: 'ReferenceLatent', inputs: { conditioning: ['text', 0], latent: ['photoLatent', 0] } },
    photoNo: { class_type: 'ReferenceLatent', inputs: { conditioning: ['none', 0], latent: ['photoLatent', 0] } },
    // O miolo fica preso à original; só a borda, com a sobra para dentro, é gerada.
    padLatent: { class_type: 'VAEEncode', inputs: { pixels: ['pad', 0], vae: ['vae', 0] } },
    room: { class_type: 'GrowMask', inputs: { mask: ['pad', 1], expand: OVERLAP, tapered_corners: true } },
    start: { class_type: 'SetLatentNoiseMask', inputs: { samples: ['padLatent', 0], mask: ['room', 0] } },
    noise: { class_type: 'RandomNoise', inputs: { noise_seed: seed } },
    sampler: { class_type: 'KSamplerSelect', inputs: { sampler_name: 'euler' } },
    steps: { class_type: 'Flux2Scheduler', inputs: { steps: EDIT_STEPS, width, height } },
    guide: { class_type: 'CFGGuider', inputs: { model: ['model', 0], positive: ['photoYes', 0], negative: ['photoNo', 0], cfg: 1 } },
    run: { class_type: 'SamplerCustomAdvanced', inputs: { noise: ['noise', 0], guider: ['guide', 0], sampler: ['sampler', 0], sigmas: ['steps', 0], latent_image: ['start', 0] } },
    decode: { class_type: 'VAEDecode', inputs: { samples: ['run', 0], vae: ['vae', 0] } },
    // A original volta com os pixels dela, sumindo aos poucos só nos lados que cresceram.
    solid: { class_type: 'SolidMask', inputs: { value: 1, width: box.width, height: box.height } },
    soft: { class_type: 'FeatherMask', inputs: { mask: ['solid', 0], left: left ? FEATHER : 0, top: top ? FEATHER : 0, right: right ? FEATHER : 0, bottom: bottom ? FEATHER : 0 } },
    paste: { class_type: 'ImageCompositeMasked', inputs: { destination: ['decode', 0], source: ['fit', 0], x: left, y: top, resize_source: false, mask: ['soft', 0] } },
    save: { class_type: 'SaveImage', inputs: { images: ['paste', 0], filename_prefix: 'Frames_expand' } },
  }
}

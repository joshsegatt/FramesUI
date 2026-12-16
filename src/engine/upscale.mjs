// @ts-check
// Ampliar imagem com o SeedVR2 3B: recria detalhe ao aumentar, em vez de só esticar. Os arquivos vêm do fluxo pronto do motor.

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */

export const UPSCALE_TEMPLATE = 'utility_seedvr2_3b_int8_upscale_image'
export const UPSCALE_MODEL = 'SeedVR2 3B'
// Maior resultado medido (RX 9070, 16 GB): 8064×6048, 49 milhões de pixels, 2 min 47 s.
export const MAX_PIXELS = 50_000_000

/**
 * Pedido do motor. 4x são dois passos de 2x: direto, ele aceita o borrão da imagem esticada como se fosse detalhe.
 * VAE em blocos de 512: inteiro, 2x já enche uma placa de 16 GB e 4x não termina. A cor volta à da original (lab).
 * @param {{ image: string, factor: 2 | 4, seed: number, alpha?: boolean }} p image: nome na pasta de entrada do motor;
 *   alpha: a imagem tem transparência (recorte), que volta no resultado
 * @returns {Prompt}
 */
export function upscalePrompt({ image, factor, seed, alpha = false }) {
  const blocks = { tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 }
  /** @type {Prompt} */
  const prompt = {
    in: { class_type: 'LoadImage', inputs: { image } },
    vae: { class_type: 'VAELoader', inputs: { vae_name: 'seedvr2_ema_vae_fp16.safetensors' } },
    model: { class_type: 'UNETLoader', inputs: { unet_name: 'seedvr2_3b_int8_convrot.safetensors', weight_dtype: 'default' } },
  }
  let from = 'in'
  for (let i = 1; i <= (factor === 4 ? 2 : 1); i++) {
    Object.assign(prompt, {
      [`big${i}`]: { class_type: 'ResizeImageMaskNode', inputs: { input: [from, 0], resize_type: 'scale by multiplier', 'resize_type.multiplier': 2, scale_method: 'lanczos' } },
      [`ready${i}`]: { class_type: 'SeedVR2Preprocess', inputs: { resized_images: [`big${i}`, 0] } },
      [`latent${i}`]: { class_type: 'VAEEncodeTiled', inputs: { pixels: [`ready${i}`, 0], vae: ['vae', 0], ...blocks } },
      [`cond${i}`]: { class_type: 'SeedVR2Conditioning', inputs: { model: ['model', 0], vae_conditioning: [`latent${i}`, 0] } },
      [`sample${i}`]: {
        class_type: 'KSampler',
        inputs: { model: ['model', 0], seed, steps: 1, cfg: 1, sampler_name: 'euler', scheduler: 'simple', positive: [`cond${i}`, 0], negative: [`cond${i}`, 1], latent_image: [`latent${i}`, 0], denoise: 1 },
      },
      [`decode${i}`]: { class_type: 'VAEDecodeTiled', inputs: { samples: [`sample${i}`, 0], vae: ['vae', 0], ...blocks } },
      [`out${i}`]: { class_type: 'SeedVR2PostProcessing', inputs: { images: [`decode${i}`, 0], original_resized_images: [`big${i}`, 0], color_correction_method: 'lab' } },
    })
    from = `out${i}`
  }
  if (alpha) {
    prompt.cut = { class_type: 'JoinImageWithAlpha', inputs: { image: [from, 0], alpha: ['in', 1] } }
    from = 'cut'
  }
  prompt.save = { class_type: 'SaveImage', inputs: { images: [from, 0], filename_prefix: 'Frames_upscaled' } }
  return prompt
}

// Ampliar leve: Real-ESRGAN x4plus (BSD-3, 67 MB), do fluxo pronto do motor para ampliar com GAN. Não recria detalhe como o SeedVR2
// (estica com nitidez), mas cabe em qualquer placa e leva segundos: o padrão nas placas com menos de LIGHT_VRAM GB.
export const GAN_TEMPLATE = 'utility-gan_upscaler'
export const GAN_MODEL = 'Real-ESRGAN x4plus'
export const GAN_FILE = 'RealESRGAN_x4plus.safetensors'
/** Placas abaixo disto (GB) ampliam com o Real-ESRGAN por padrão. */
export const LIGHT_VRAM = 8

/**
 * Pedido do motor com o Real-ESRGAN: o modelo amplia 4x (em blocos, o nó do motor cuida da memória); 2x é o 4x reduzido à metade.
 * @param {{ image: string, factor: 2 | 4, alpha?: boolean }} p
 * @returns {Prompt}
 */
export function ganPrompt({ image, factor, alpha = false }) {
  /** @type {Prompt} */
  const prompt = {
    in: { class_type: 'LoadImage', inputs: { image } },
    model: { class_type: 'UpscaleModelLoader', inputs: { model_name: GAN_FILE } },
    up: { class_type: 'ImageUpscaleWithModel', inputs: { upscale_model: ['model', 0], image: ['in', 0] } },
  }
  let from = 'up'
  if (factor === 2) {
    prompt.half = { class_type: 'ImageScaleBy', inputs: { image: ['up', 0], upscale_method: 'lanczos', scale_by: 0.5 } }
    from = 'half'
  }
  if (alpha) {
    prompt.cut = { class_type: 'JoinImageWithAlpha', inputs: { image: [from, 0], alpha: ['in', 1] } }
    from = 'cut'
  }
  prompt.save = { class_type: 'SaveImage', inputs: { images: [from, 0], filename_prefix: 'Frames_upscaled' } }
  return prompt
}

/**
 * Qual modelo amplia quando a pessoa (ou o Agente) não escolheu: o leve nas placas pequenas, se estiver no PC; senão o que estiver.
 * @param {{ vramGb?: number | null, seedvr2: boolean, gan: boolean }} s seedvr2 e gan: o modelo está no PC
 * @returns {'seedvr2' | 'gan'}
 */
export function upscalerFor({ vramGb, seedvr2, gan }) {
  if (vramGb && vramGb < LIGHT_VRAM && gan) return 'gan'
  if (seedvr2) return 'seedvr2'
  return gan ? 'gan' : 'seedvr2'
}

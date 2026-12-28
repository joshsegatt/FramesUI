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
/** O índice do motor não diz o tamanho deste: sem ele a tela mostrava 1 MB. */
export const GAN_SIZE = 66_857_836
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

// Ampliar vídeo, com os mesmos dois modelos. O vídeo vai em partes: em 2x, 5 s de 720p são 5 GB por cópia na memória do PC, e o pedido
// guarda várias. As partes são juntadas sem recodificar, com o som original por cima.
/** O maior quadro de vídeo: 4K. */
export const MAX_VIDEO_PIXELS = 3840 * 2176
/** O vídeo mais longo, em segundos. */
export const MAX_VIDEO_SECONDS = 60
const MAX_JOIN = 100

/**
 * O 1440p exato de um vídeo quase 16:9 ou 9:16: os modelos filmam em múltiplos de 32 (704×1280), e o 2x daria 1408×2560, que as redes e a TV
 * esticam. Ampliado e cortado no centro, perde até uns 3% de uma beirada. null: o vídeo é de outra proporção, ou já é grande.
 * @param {number} width @param {number} height @returns {{ factor: 2 | 4, width: number, height: number } | null}
 */
export function exact1440(width, height) {
  const [w, h] = width < height ? [1440, 2560] : [2560, 1440]
  if (!(width > 0 && height > 0) || Math.abs((width * h) / (height * w) - 1) > 0.035) return null
  // Um fio a menos o corte completa esticando: menos de 3%, que não se vê.
  const factor = /** @type {const} */ ([2, 4]).find(f => width * f >= w * 0.97 && height * f >= h * 0.97)
  return factor && width < w && height < h ? { factor, width: w, height: h } : null
}

/**
 * As partes de um vídeo, em segundos. O passo é potência de 2, e a soma dos começos é exata: nenhum quadro se repete nem some na
 * emenda. duration 0: até o fim. A última leva a sobra menor que meio segundo, curta demais para o modelo.
 * @param {{ width: number, height: number, seconds: number, factor: 2 | 4, gan: boolean }} v @returns {{ start: number, duration: number }[]}
 */
export function videoParts({ width, height, seconds, factor, gan }) {
  // O Real-ESRGAN sempre faz 4x, e o 2x é a metade dele.
  const pixels = width * height * (gan ? 16 : factor ** 2)
  const step = [4, 2, 1, 0.5].find(s => pixels * s <= 12_500_000) ?? 0.25
  const count = Math.max(1, Math.ceil((seconds - Math.min(0.5, step)) / step))
  return Array.from({ length: count }, (_, i) => ({ start: i * step, duration: i < count - 1 ? step : 0 }))
}

/**
 * O pedido de imagem (upscalePrompt ou ganPrompt) numa parte de um vídeo. No SeedVR2 o motor divide a parte no que cabe na placa.
 * @param {Prompt} graph @param {string} file na pasta de resultados @param {{ start: number, duration: number }} part
 * @param {string} tag diferente a cada pedido: as partes são apagadas no fim, e o motor devolveria do cache o nome de uma que não existe mais
 * @param {{ width: number, height: number } | null} [size] o tamanho exato do resultado, cortado no centro
 * @returns {Prompt}
 */
export function onVideo(graph, file, { start, duration }, tag, size) {
  /** @type {Prompt} */
  const out = {
    ...structuredClone(graph),
    film: { class_type: 'LoadVideo', inputs: { file: `${file} [output]` } },
    part: { class_type: 'Video Slice', inputs: { video: ['film', 0], start_time: start, duration, strict_duration: false } },
    in: { class_type: 'GetVideoComponents', inputs: { video: ['part', 0] } },
  }
  for (let i = 1; out[`sample${i}`]; i++) {
    out[`split${i}`] = { class_type: 'SeedVR2TemporalChunk', inputs: { latent: [`latent${i}`, 0], temporal_overlap: 1, chunking_mode: 'auto' } }
    out[`cond${i}`].inputs.vae_conditioning = [`split${i}`, 0]
    out[`sample${i}`].inputs.latent_image = [`split${i}`, 0]
    out[`merge${i}`] = { class_type: 'SeedVR2TemporalMerge', inputs: { latents: [`sample${i}`, 0], temporal_overlap: [`split${i}`, 1] } }
    out[`decode${i}`].inputs.samples = [`merge${i}`, 0]
  }
  if (size) out.sized = { class_type: 'ImageScale', inputs: { image: out.save.inputs.images, upscale_method: 'lanczos', width: size.width, height: size.height, crop: 'center' } }
  out.made = { class_type: 'CreateVideo', inputs: { images: size ? ['sized', 0] : out.save.inputs.images, fps: ['in', 2] } }
  out.save = { class_type: 'SaveVideo', inputs: { video: ['made', 0], filename_prefix: `Frames_part_${tag}`, format: 'auto', codec: 'auto' } }
  return out
}

/**
 * O fluxo guardado no Histórico, para abrir nos nós: o vídeo inteiro de uma vez, com o som (o de uma parte daria só o começo).
 * shortcut: sem dividir em partes, um vídeo longo ocupa muita memória se for rodado nos nós.
 * @param {Prompt} graph @param {string} file @param {{ width: number, height: number } | null} [size] @returns {Prompt}
 */
export function wholeVideo(graph, file, size) {
  const out = onVideo(graph, file, { start: 0, duration: 0 }, '', size)
  out.made.inputs.audio = ['in', 1]
  out.save.inputs.filename_prefix = 'Frames_upscaled'
  return out
}

/**
 * As partes juntas, na ordem, com o som do original, cortado no fim da imagem.
 * @param {string[]} parts @param {string | null} sound o vídeo original, quando tem som @param {number} seconds @returns {Prompt}
 */
export function gluePrompt(parts, sound, seconds) {
  /** @type {Prompt} */
  const out = {}
  // O nó junta até 100 vídeos: com mais partes, grupos, e depois os grupos.
  const join = (/** @type {string[]} */ ids) => Object.fromEntries(ids.map((id, i) => [`videos.video${i}`, [id, 0]]))
  parts.forEach((f, i) => (out[`part${i}`] = { class_type: 'LoadVideo', inputs: { file: `${f} [output]` } }))
  let ids = parts.map((_, i) => `part${i}`)
  if (ids.length > MAX_JOIN)
    ids = Array.from({ length: Math.ceil(ids.length / MAX_JOIN) }, (_, g) => {
      out[`group${g}`] = { class_type: 'ConcatenateVideo', inputs: { ...join(ids.slice(g * MAX_JOIN, (g + 1) * MAX_JOIN)), codec: 'auto' } }
      return `group${g}`
    })
  if (sound) {
    out.sound = { class_type: 'LoadAudio', inputs: { audio: `${sound} [output]` } }
    out.cut = { class_type: 'TrimAudioDuration', inputs: { audio: ['sound', 0], start_index: 0, duration: seconds } }
  }
  out.film = { class_type: 'ConcatenateVideo', inputs: { ...join(ids), codec: 'auto', ...(sound ? { complete_audio: ['cut', 0] } : {}) } }
  out.save = { class_type: 'SaveVideo', inputs: { video: ['film', 0], filename_prefix: 'Frames_upscaled', format: 'auto', codec: 'auto' } }
  return out
}

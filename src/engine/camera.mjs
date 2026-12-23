// @ts-check
// A câmera do Anime: o Wan 2.2 14B com o atalho de 4 passos, e o RelayVSR para dobrar o tamanho. Comparado em 2026-12-23 com o Wan 2.2
// 5B, partindo dos mesmos quadros (RTX 5070 Ti, 32 GB de memória), olhando quadro a quadro:
// - o 5B derretia mãos, pernas e o rival em todo golpe, e levava 98 s por plano; este guarda os corpos e leva 25 a 35 s.
// - o golpe é filmado em duas metades. A primeira tem o começo e o fim dados: um desenho do instante antes do golpe e o quadro do
//   storyboard, que é o contato. A segunda sai do contato: o rival é jogado para trás. 9 de 9 golpes limpos (3 lutas, 3 seeds).
//   Antes, o vídeo começava no contato e o modelo não tinha golpe nenhum para fazer; e a montagem parava no quadro mais borrado.
//   Agora o contato é um desenho limpo, num quadro que se sabe qual é (`contact`).
// - AnimeGen (Wan 14B afinado para anime) ficou fora: parado quase o plano todo e depois virando névoa, com 4, 8, 12 e 20 passos.
// - RelayVSR: 4 a 6 s para dobrar 33 a 49 quadros, sem mudar o rosto.
// Ele filma a 16 quadros por segundo: bom para desenho, que anda em quadros segurados; gente de verdade fica com o 5B, que faz 24.
/** @typedef {import('./director.mjs').FilmPlan} FilmPlan */
/** @typedef {import('./director.mjs').Shot} Shot */
/** @typedef {{ name: string, url: string, directory: string, size: number }} CameraFile */

export const CAMERA_DOWNLOAD = 'camera:wan14'
export const CAMERA_LABEL = 'Wan 2.2 14B'
export const CAMERA_FPS = 16
/** Só onde foi medido caber: 16 GB de placa e 32 GB de memória (o Windows mostra um pouco menos). */
export const CAMERA_VRAM = 16
export const CAMERA_RAM = 31
/** Quadros de cada metade do golpe (2 s), e o do contato no vídeo inteiro. */
const HALF = 33
export const CONTACT = HALF - 1

const WAN = 'https://huggingface.co/Comfy-Org/Wan_2.2_ComfyUI_Repackaged/resolve/main/split_files'
const HIGH = 'wan2.2_i2v_high_noise_14B_fp8_scaled.safetensors'
const LOW = 'wan2.2_i2v_low_noise_14B_fp8_scaled.safetensors'
const FAST_HIGH = 'wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise.safetensors'
const FAST_LOW = 'wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise.safetensors'
const VAE = 'wan_2.1_vae.safetensors'
const ENCODER = 'umt5_xxl_fp8_e4m3fn_scaled.safetensors'
const SHARP = 'relayvsr_x2_lightx2v_int8_convrot.safetensors'
const SHARP_VAE = 'relayvsr_flash_vae_x2_fp32.safetensors'
/** Tudo Apache-2.0. @type {CameraFile[]} */
export const CAMERA_FILES = [
  { name: HIGH, url: `${WAN}/diffusion_models/${HIGH}`, directory: 'diffusion_models', size: 14_294_742_832 },
  { name: LOW, url: `${WAN}/diffusion_models/${LOW}`, directory: 'diffusion_models', size: 14_294_742_832 },
  { name: FAST_HIGH, url: `${WAN}/loras/${FAST_HIGH}`, directory: 'loras', size: 1_226_977_424 },
  { name: FAST_LOW, url: `${WAN}/loras/${FAST_LOW}`, directory: 'loras', size: 1_226_977_424 },
  { name: VAE, url: `${WAN}/vae/${VAE}`, directory: 'vae', size: 253_815_318 },
  { name: ENCODER, url: `https://huggingface.co/Comfy-Org/Wan_2.1_ComfyUI_repackaged/resolve/main/split_files/text_encoders/${ENCODER}`, directory: 'text_encoders', size: 6_735_906_897 },
  { name: SHARP, url: `https://huggingface.co/Comfy-Org/RelayVSR/resolve/main/diffusion_models/${SHARP}`, directory: 'diffusion_models', size: 5_163_295_248 },
  { name: SHARP_VAE, url: `https://huggingface.co/Comfy-Org/RelayVSR/resolve/main/vae/${SHARP_VAE}`, directory: 'vae', size: 127_759_464 },
]

const NODES = ['WanImageToVideo', 'WanFirstLastFrameToVideo', 'RelayVSRConditioning', 'VSRDecode']
/** O motor tem os nós (o de reserva, mais antigo, pode não ter). @param {Record<string, unknown>} known */
export const canFilm = known => NODES.every(n => n in known)
/** Esta câmera cabe neste PC. @param {number} vramGb @param {number} ramGb */
export const cameraFits = (vramGb, ramGb) => vramGb >= CAMERA_VRAM && ramGb >= CAMERA_RAM

/** O plano é um golpe, filmado em duas metades. O que continua de outro começa num quadro dado, e não tem instante antes. @param {FilmPlan} plan @param {number} n */
export const isBlow = (plan, n) => ['strike', 'clash'].includes(plan.shots[n]?.fx ?? '') && !(n > 0 && plan.shots[n - 1].after === 'continue')

const end = (/** @type {string} */ s) => String(s ?? '').trim().replace(/[.;,\s]+$/, '')
/** Quem bate é o primeiro nome da ação; o outro recebe. @param {FilmPlan} plan @param {Shot} shot */
function sides(plan, shot) {
  const at = (/** @type {string} */ name) => (shot.action.indexOf(name) + 1 || Infinity)
  const cast = shot.cast.flatMap(id => plan.cast.find(c => c.id === id) ?? []).sort((x, y) => at(x.name) - at(y.name))
  const who = (/** @type {import('./director.mjs').Member | undefined} */ m) => (m ? `${m.name} (${end(m.look)})` : '')
  return { a: who(cast[0]), b: who(cast[1]), hitter: cast[0]?.name ?? '' }
}

/**
 * O pedido do instante antes do golpe, feito sobre o quadro do contato. No choque ninguém é descrito de novo: com a descrição dos dois, o
 * Klein trocava os corpos de lugar (3 de 3 numa luta de monge e dragão); só com "o mesmo lado da imagem 1", 9 de 9 certos.
 * @param {FilmPlan} plan @param {Shot} shot
 */
export function beforeText(plan, shot) {
  const { a, b } = sides(plan, shot)
  const both = shot.fx === 'clash' && b
  return [
    'The same picture as image 1 one instant earlier: the same people, clothes, place, light, camera and drawing style.',
    both
      ? 'Each fighter stays on the same side of the picture as in image 1 and faces the same way. They have not touched yet: both have pulled one step back, the arms drawn back to hit. Empty air between them.'
      : a
        ? `${a} has not hit yet: the arm or the weapon is pulled far back, the whole body coiled like a spring.`
        : 'The blow has not landed yet.',
    both ? '' : b ? `${b} stands away, untouched, on the same side of the picture as in image 1. A wide empty gap between them.` : 'What will be hit is still whole and untouched.',
    'No contact, no sparks, no burst of light, no explosion.',
  ]
    .filter(Boolean)
    .join(' ')
}
/** O movimento até o contato, e o de depois dele. @param {FilmPlan} plan @param {Shot} shot @returns {[string, string]} */
export function blowTexts(plan, shot) {
  const { a, b, hitter } = sides(plan, shot)
  return [
    `${end(shot.action)}. ${shot.fx === 'clash' && b ? 'They rush at each other at full speed and crash together.' : `${a || 'The blow'} moves at full speed and the blow lands.`} It lands in a burst of light and sparks.`,
    `The blow has just landed. ${b || 'What was hit'} is thrown backward by it, sparks and dust flying. ${hitter ? `${hitter} follows through and lands on both feet.` : ''}`.trim(),
  ]
}

const NEGATIVE = '色调艳丽，过曝，静态，细节模糊不清，字幕，整体发灰，最差质量，低质量，JPEG压缩残留，丑陋的，残缺的，多余的手指，画得不好的手部，画得不好的脸部，畸形的，毁容的，形态畸形的肢体，手指融合，静止不动的画面，杂乱的背景，三条腿，背景人很多，倒着走'

/** O tamanho em que filma e o do vídeo pronto. @param {import('./director.mjs').FilmFormat} format @returns {[number, number]} */
const shotSize = format => (format === '16:9' ? [832, 480] : [480, 832])

/**
 * O pedido ao motor. before: o desenho do instante antes, só num golpe; frame é então o contato. Os nomes são como o LoadImage lê.
 * @param {{ frame: string, before?: string, texts: string[], avoid?: string, format: import('./director.mjs').FilmFormat, seconds: number, seed: number }} p
 */
export function cameraPrompt(p) {
  const [width, height] = shotSize(p.format)
  const node = (/** @type {string} */ class_type, /** @type {Record<string, unknown>} */ inputs) => ({ class_type, inputs })
  /** @type {Record<string, { class_type: string, inputs: Record<string, unknown> }>} */
  const g = {
    clip: node('CLIPLoader', { clip_name: ENCODER, type: 'wan', device: 'default' }),
    vae: node('VAELoader', { vae_name: VAE }),
    none: node('CLIPTextEncode', { clip: ['clip', 0], text: [NEGATIVE, p.avoid].filter(Boolean).join('，') }),
  }
  for (const [k, model, lora] of [['high', HIGH, FAST_HIGH], ['low', LOW, FAST_LOW]]) {
    g[k] = node('UNETLoader', { unet_name: model, weight_dtype: 'default' })
    g[`${k}_fast`] = node('LoraLoaderModelOnly', { model: [k, 0], lora_name: lora, strength_model: 1 })
    g[`${k}_shift`] = node('ModelSamplingSD3', { model: [`${k}_fast`, 0], shift: 5 })
  }
  const picture = (/** @type {string} */ id, /** @type {string} */ image) => {
    g[id] = node('LoadImage', { image })
    g[`${id}_fit`] = node('ImageScale', { image: [id, 0], upscale_method: 'lanczos', width, height, crop: 'center' })
    return [`${id}_fit`, 0]
  }
  const frame = picture('frame', p.frame)
  const before = p.before ? picture('before', p.before) : null
  const length = before ? HALF : Math.round((Math.min(5, Math.max(2, p.seconds)) * CAMERA_FPS) / 4) * 4 + 1
  /** @param {string} id @param {string} text @param {unknown[]} from @param {unknown[] | null} to */
  const half = (id, text, from, to) => {
    g[`${id}_text`] = node('CLIPTextEncode', { clip: ['clip', 0], text })
    g[`${id}_start`] = node(to ? 'WanFirstLastFrameToVideo' : 'WanImageToVideo', { positive: [`${id}_text`, 0], negative: ['none', 0], vae: ['vae', 0], width, height, length, batch_size: 1, start_image: from, ...(to ? { end_image: to } : {}) })
    const pass = (/** @type {string} */ k, /** @type {unknown[]} */ latent, /** @type {number} */ a, /** @type {number} */ b) =>
      node('KSamplerAdvanced', { model: [`${k}_shift`, 0], add_noise: a ? 'disable' : 'enable', noise_seed: p.seed, steps: 4, cfg: 1, sampler_name: 'euler', scheduler: 'simple', positive: [`${id}_start`, 0], negative: [`${id}_start`, 1], latent_image: latent, start_at_step: a, end_at_step: b, return_with_leftover_noise: a ? 'disable' : 'enable' })
    g[`${id}_high`] = pass('high', [`${id}_start`, 2], 0, 2)
    g[`${id}_low`] = pass('low', [`${id}_high`, 0], 2, 4)
    g[`${id}_frames`] = node('VAEDecode', { samples: [`${id}_low`, 0], vae: ['vae', 0] })
    return [`${id}_frames`, 0]
  }
  let frames = half('one', p.texts[0], before ?? frame, before ? frame : null)
  if (before) {
    // A segunda metade começa no quadro do contato, que já é o último da primeira.
    g.rest = node('ImageFromBatch', { image: half('two', p.texts[1], frame, null), batch_index: 1, length: HALF - 1 })
    g.whole = node('ImageBatch', { image1: frames, image2: ['rest', 0] })
    frames = ['whole', 0]
  }
  g.sharp = node('UNETLoader', { unet_name: SHARP, weight_dtype: 'default' })
  g.sharp_vae = node('VAELoader', { vae_name: SHARP_VAE })
  g.sharp_in = node('RelayVSRConditioning', { model: ['sharp', 0], images: frames })
  g.sharp_pass = node('KSampler', { model: ['sharp', 0], positive: ['sharp_in', 0], negative: ['sharp_in', 0], latent_image: ['sharp_in', 1], seed: p.seed, steps: 1, cfg: 1, sampler_name: 'euler', scheduler: 'simple', denoise: 1 })
  g.sharp_out = node('VSRDecode', { vae: ['sharp_vae', 0], samples: ['sharp_pass', 0], images: frames, detail: 1 })
  g.video = node('CreateVideo', { images: ['sharp_out', 0], fps: CAMERA_FPS })
  g.save = node('SaveVideo', { video: ['video', 0], filename_prefix: 'Frames_video', format: 'mp4', codec: 'h264' })
  const count = before ? HALF * 2 - 1 : length
  return { prompt: g, width: width * 2, height: height * 2, seconds: Math.round((count / CAMERA_FPS) * 100) / 100, ...(before ? { contact: CONTACT } : {}) }
}

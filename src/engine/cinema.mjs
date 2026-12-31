// @ts-check
// A câmera do Cinema e do Anúncio: o FastPAN2, a 24 quadros por segundo e em 720p, em 8 passos. Comparado em 2026-12-23 com o Wan 2.2 5B e
// o Wan 2.2 14B partindo dos mesmos quadros: foi o único em que o rosto, a roupa e o lugar ficam iguais do começo ao fim e a câmera
// acompanha quem corre, e leva metade do tempo do 5B (50 a 80 s por plano, contra 98 a 226 s).
// Ele não lê texto corrido: lê uma ficha em JSON (estilo, luz, enquadramento, quem aparece, o que acontece em cada intervalo). O fluxo
// pronto dá essa tarefa a um modelo de texto de 27B, 42 s por plano e às vezes com JSON quebrado; aqui ela sai direto do roteiro.
// Com guia 1 o pedido negativo não é usado: vai vazio.
import { bodyNeeds, closeOn, describe, feelText, filmSize } from './director.mjs'
import { goesLeft, needsText } from './sense.mjs'
import { ANGLES, setText } from './set.mjs'
/** @typedef {import('./director.mjs').FilmPlan} FilmPlan */
/** @typedef {import('./director.mjs').Shot} Shot */

const clean = (/** @type {unknown} */ s) => String(s ?? '').trim().replace(/[.;,\s]+$/, '')
/** As câmeras do Studio nas palavras que o modelo conhece. @type {Record<import('./director.mjs').Camera, string[]>} */
const TAGS = {
  static: ['static'],
  push_in: ['dolly_forward'],
  pull_out: ['dolly_backward'],
  pan_left: ['pan_left'],
  pan_right: ['pan_right'],
  tilt_up: ['tilt_up'],
  tilt_down: ['tilt_down'],
  tracking: ['track_right'],
  orbit: ['track_right', 'pan_left'],
  handheld: ['unstable'],
}
/** @type {Record<import('./director.mjs').Camera, string>} */
const CAMERA = {
  static: 'The camera is locked on a tripod.',
  push_in: 'The camera moves slowly toward the subject.',
  pull_out: 'The camera moves slowly back and shows more of the place.',
  pan_left: 'The camera pans slowly to the left.',
  pan_right: 'The camera pans slowly to the right.',
  tilt_up: 'The camera tilts slowly up.',
  tilt_down: 'The camera tilts slowly down.',
  tracking: 'The camera travels with the subject and keeps the same distance.',
  orbit: 'The camera slowly circles the subject.',
  handheld: 'The camera is handheld, with a slight natural shake.',
}
/** A câmera do plano com auge: devagar, ela tirava a força do que acontece. @type {Record<import('./director.mjs').Camera, string>} */
const FAST = {
  static: CAMERA.static,
  push_in: 'The camera rushes in toward the subject.',
  pull_out: 'The camera races back and shows how big the place is.',
  pan_left: 'The camera whips to the left with the action.',
  pan_right: 'The camera whips to the right with the action.',
  tilt_up: 'The camera sweeps up with the action.',
  tilt_down: 'The camera sweeps down with the action.',
  tracking: 'The camera races along with the subject.',
  orbit: 'The camera sweeps around the subject.',
  handheld: 'The camera is handheld and shakes with every impact.',
}
/** @type {Record<import('./director.mjs').ShotSize, string>} */
const FRAMING = {
  wide: 'Wide shot: the whole body from head to feet and the place around it.',
  medium: 'Medium shot, from the waist up.',
  close: 'Close-up: the face fills the picture from the first frame to the last.',
  over_shoulder: 'Over-the-shoulder shot: one person seen from behind at the edge of the picture, the other one facing the camera.',
  extreme_close: 'Extreme close-up of one detail, which fills the picture from the first frame to the last.',
}

/**
 * Quem faz: o primeiro personagem citado na frase, ou quem é o "she" dela. -1: ninguém do elenco ("the glass bursts").
 * @param {string} said @param {string[]} names
 */
function doer(said, names) {
  const at = names.map(n => said.search(new RegExp(`(?<!\\p{L})${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, 'u')))
  const first = Math.min(...at.filter(i => i >= 0))
  return first < Infinity ? at.indexOf(first) : /^(?:he|she|they)\b/i.test(said) ? 0 : -1
}

/** A ficha do plano, como o modelo lê. @param {FilmPlan} plan @param {Shot} shot */
export function cinemaCaption(plan, shot) {
  const cast = shot.cast.flatMap(id => plan.cast.find(c => c.id === id) ?? [])
  const place = plan.places.find(p => p.id === shot.place)
  const peak = clean(shot.peak)
  const id = (/** @type {number} */ i) => `<|Subject${i + 1}|>`
  const tight = shot.size === 'close' || shot.size === 'extreme_close'
  const set = setText(plan.set)
  const style = clean(plan.look)
  const left = shot.camera === 'tracking' && goesLeft(shot.action)
  const camera = left ? (peak ? 'The camera races to the left along with the subject.' : 'The camera travels to the left with the subject and keeps the same distance.') : (peak ? FAST : CAMERA)[shot.camera]
  const framing = [FRAMING[shot.size].replace('the face', closeOn(shot)), ANGLES[shot.angle ?? 'eye'] && `Seen from a ${ANGLES[shot.angle ?? 'eye']}.`].filter(Boolean).join(' ')
  const feel = feelText(plan, shot)
  const needs = needsText(tight ? bodyNeeds(shot, cast) : shot.needs)
  const does = (/** @type {string} */ said, who = doer(said, cast.map(c => c.name))) => (who < 0 ? `${said}.` : `${id(who)} ${said}.`)
  const happens = `${clean(shot.action)}. ${feel && `${feel} `}${cast.length ? 'The movement is natural and continuous, with real weight, breathing and small changes in the face. ' : ''}${tight ? '' : 'The place stays the same. '}${camera}`
  // Começo, auge e depois, cada um no seu tempo (2026-12-25, mesmos quadros e seeds): numa frase só o modelo fazia um movimento morno do
  // primeiro ao último quadro.
  const at = (/** @type {number} */ part) => Math.round(shot.seconds * part * 10) / 10
  // O plano seguinte que continua deste começa no último quadro: uma pose parada ali cortaria o movimento.
  const goesOn = shot.after === 'continue'
  /** @type {[string, string, string][]} */
  const beats = peak
    ? [
        [`0 to ${at(0.45)}`, `The action is already under way and gathers speed: ${happens}`, does(clean(shot.action))],
        [`${at(0.45)} to ${at(0.75)}`, `The strongest instant: ${peak}.`, does(peak)],
        [`${at(0.75)} to ${shot.seconds}`, `What it threw into the air falls and drifts, the light settles, and ${goesOn ? 'the movement carries on without stopping' : 'the shot ends on a strong still pose'}.`, does(goesOn ? 'keeps moving after the impact' : 'holds after the impact, breathing hard', Math.max(0, doer(clean(shot.action), cast.map(c => c.name))))],
      ]
    : [[`0 to ${shot.seconds}`, happens, does(clean(shot.action))]]
  return JSON.stringify({
    video_style: `${style}. One continuous shot of ${shot.seconds} seconds.`,
    lighting: set ? `${clean(set)}. The light of the first frame stays the same until the end.` : 'The light and the colors of the first frame stay the same until the end.',
    perspective_view: framing,
    subjects_lifecycle: [
      ...cast.map((c, i) => ({ subject_id: id(i), display_name: c.name, subject_attribute: clean(describe(c, tight ? ['face', 'hair'] : ['hair', 'outfit'])) })),
      ...(shot.product ? [{ subject_id: id(cast.length), display_name: 'the product', subject_attribute: `${clean(plan.product)}; its shape, colors and label never change` }] : []),
    ],
    init_frame_visual_description: `${cast.length ? `${cast.map(c => c.name).join(' and ')} at the start of the action` : 'The place, with nobody in it'}. ${place ? `${clean(place.look)}${tight ? ', out of focus in the background' : ''}. ` : ''}${framing}${needs && ` ${needs}`}`,
    events: beats.map(([time, event_description, action], event_index) => ({
      event_index,
      time_range_sec: time,
      event_description,
      camera_motion: [{ time_range_sec: time, camera_motion: left ? ['track_left'] : TAGS[shot.camera] }],
      contained_actions: cast.length ? [{ time_range_sec: time, action }] : [],
    })),
    quality: { video_quality: `Sharp, detailed and stable. ${style}.`, text_logos_overlays: null, artifacts: null },
  })
}

const MODEL = 'fastpan2_int8_convrot.safetensors'
const ENCODER = 'qwen3.5_9b_int8_convrot.safetensors'
const VAE = 'wan2.2_vae.safetensors'
const PAN = 'https://huggingface.co/Comfy-Org/PAN2/resolve/main'
export const CINEMA_DOWNLOAD = 'camera:pan2'
export const CINEMA_LABEL = 'FastPAN2'
export const CINEMA_FPS = 24
/** Apache-2.0. @type {import('./camera.mjs').CameraFile[]} */
export const CINEMA_FILES = [
  { name: MODEL, url: `${PAN}/diffusion_models/${MODEL}`, directory: 'diffusion_models', size: 27_466_522_060 },
  { name: ENCODER, url: `${PAN}/text_encoders/${ENCODER}`, directory: 'text_encoders', size: 9_748_121_532 },
  { name: VAE, url: `https://huggingface.co/Comfy-Org/Wan_2.2_ComfyUI_Repackaged/resolve/main/split_files/vae/${VAE}`, directory: 'vae', size: 1_409_400_960 },
]
/** O motor tem os nós (o de reserva, mais antigo, não tem). @param {Record<string, any>} known */
export const canShoot = known => 'Wan22ImageToVideoLatent' in known && 'BlockSparseAttention' in known && JSON.stringify(known.CLIPLoader?.input ?? '').includes('"pan2"')

/**
 * O pedido ao motor. frame: o quadro do storyboard, como o LoadImage lê.
 * @param {{ frame: string, caption: string, format: import('./director.mjs').FilmFormat, seconds: number, seed: number }} p
 */
export function cinemaPrompt(p) {
  const [width, height] = filmSize(p.format)
  const length = 4 * Math.ceil((p.seconds * CINEMA_FPS) / 4) + 1
  const node = (/** @type {string} */ class_type, /** @type {Record<string, unknown>} */ inputs) => ({ class_type, inputs })
  return {
    prompt: {
      model: node('UNETLoader', { unet_name: MODEL, weight_dtype: 'default' }),
      sparse: node('BlockSparseAttention', { model: ['model', 0], selection: 'vsa', 'selection.keep_percent': 10, start_percent: 0, end_percent: 1, dense_blocks: '', min_tokens: 12288, extra_tokens: 256, sink_conditioning: 'exact_kv_and_rows', verbose: false }),
      clip: node('CLIPLoader', { clip_name: ENCODER, type: 'pan2', device: 'default' }),
      vae: node('VAELoader', { vae_name: VAE }),
      frame: node('LoadImage', { image: p.frame }),
      fit: node('ImageScale', { image: ['frame', 0], upscale_method: 'lanczos', width, height, crop: 'center' }),
      text: node('CLIPTextEncode', { clip: ['clip', 0], text: p.caption }),
      none: node('CLIPTextEncode', { clip: ['clip', 0], text: '' }),
      start: node('Wan22ImageToVideoLatent', { vae: ['vae', 0], width, height, length, batch_size: 1, start_image: ['fit', 0] }),
      sample: node('KSampler', { model: ['sparse', 0], positive: ['text', 0], negative: ['none', 0], latent_image: ['start', 0], seed: p.seed, steps: 8, cfg: 1, sampler_name: 'euler', scheduler: 'simple', denoise: 1 }),
      decode: node('VAEDecode', { samples: ['sample', 0], vae: ['vae', 0] }),
      video: node('CreateVideo', { images: ['decode', 0], fps: CINEMA_FPS }),
      save: node('SaveVideo', { video: ['video', 0], filename_prefix: 'Frames_video', format: 'mp4', codec: 'h264' }),
    },
    width,
    height,
    seconds: Math.round((length / CINEMA_FPS) * 100) / 100,
  }
}

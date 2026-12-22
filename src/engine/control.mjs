// @ts-check
// Guiar por uma foto: a imagem nova segue o contorno, a profundidade ou a pose de uma foto da pessoa. Modelo: Z-Image Turbo com o
// ControlNet Union da Alibaba PAI (Apache-2.0), a versão leve de 8 passos. O motor já tem os três leitores da foto: contorno (Canny,
// sem modelo), profundidade (Depth Anything 3, Apache-2.0) e pose (SDPose com o RT-DETR para achar as pessoas, MIT).
// Medido em 2026-12-22 na RTX 5070 Ti (npm run eval:control: 7 fotos, mesma seed, com e sem guia, em 6 forças): o mapa da imagem
// nova se parece com o da foto 0,41 no contorno (0,06 sem guia), 0,91 na profundidade (0,64) e 0,47 na pose (0,08) com força 1.
// Mais força nem sempre é melhor, olhando as imagens: no contorno, acima de 0,7 o assunto da foto vence o pedido (robôs viram as
// pessoas da foto, cavaleiro ganha cabelo); na profundidade, a 0,8 a cena noturna virou desenho chapado e a 1 o astronauta saiu
// deformado; a pose só segue de verdade com 1. Soltar a guia antes do fim (end) não mudou o que se vê e ficou de fora do app.
// Uns 6 s por imagem contra 2,7 s sem guia.
import { samplerModel } from './image.mjs'

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */
/** @typedef {'edges' | 'depth' | 'pose'} ControlKind */
/** @typedef {{ name: string, url: string, directory: string, size: number }} ControlFile */

export const CONTROL_KINDS = /** @type {const} */ (['edges', 'depth', 'pose'])
/** Os fluxos da aba Imagem que aceitam guia: só a família do Z-Image Turbo, para a qual o ControlNet foi feito. */
export const CONTROL_TEMPLATES = ['image_z_image_turbo', 'image_z_image_turbo_int8']

/** Força com que cada guia começa na tela (o porquê está no topo). @type {Record<ControlKind, number>} */
export const CONTROL_STRENGTH = { edges: 0.7, depth: 0.7, pose: 1 }
export const MIN_STRENGTH = 0.4

/** O nome do download dos arquivos de uma guia (frames:download). @param {ControlKind} kind */
export const controlDownload = kind => `control:${kind}`
/** @param {unknown} name @returns {ControlKind | null} */
export const controlOf = name => CONTROL_KINDS.find(k => controlDownload(k) === name) ?? null

const hf = (/** @type {string} */ repo, /** @type {string} */ file) => `https://huggingface.co/${repo}/resolve/main/${file}`
const UNION = 'Z-Image-Turbo-Fun-Controlnet-Union-2.1-lite-2602-8steps.safetensors'
const DEPTH = 'depth_anything_3_mono_large.safetensors'
const POSE = 'sdpose_wholebody_fp16.safetensors'
const PEOPLE = 'rt_detr_v4-x-hgnet_fp16.safetensors'
/** @type {Record<'union' | 'depth' | 'pose' | 'people', ControlFile>} */
const FILES = {
  union: { name: UNION, url: hf('alibaba-pai/Z-Image-Turbo-Fun-Controlnet-Union-2.1', UNION), directory: 'model_patches', size: 2_016_627_488 },
  depth: { name: DEPTH, url: hf('Comfy-Org/Depth-Anything-3', `geometry_estimation/${DEPTH}`), directory: 'geometry_estimation', size: 1_336_748_056 },
  pose: { name: POSE, url: hf('Comfy-Org/SDPose', `checkpoints/${POSE}`), directory: 'checkpoints', size: 1_916_645_792 },
  people: { name: PEOPLE, url: hf('Comfy-Org/SDPose', `diffusion_models/${PEOPLE}`), directory: 'diffusion_models', size: 123_968_978 },
}
/** O que cada guia precisa no PC. @param {ControlKind} kind @returns {ControlFile[]} */
export const controlFiles = kind => [FILES.union, ...(kind === 'depth' ? [FILES.depth] : kind === 'pose' ? [FILES.people, FILES.pose] : [])]

/** Arquivos que moram em pastas de modelo de imagem, mas só leem a foto: ficam fora do seletor e vão para Ferramentas em Modelos. */
export const READER_FILES = [POSE, PEOPLE]

const NODES = ['ModelPatchLoader', 'ZImageFunControlnet', 'Canny', 'LoadDA3Model', 'DA3Inference', 'DA3Render', 'RTDETR_detect', 'SDPoseKeypointExtractor', 'SDPoseDrawKeypoints']
/** O motor tem os nós das três guias (o de reserva, mais antigo, pode não ter). @param {Record<string, unknown>} known */
export const canGuide = known => NODES.every(n => n in known)

/** A partir de que nota é alguém. Medido em 19 imagens: sem gente, até 0,05; pessoas, 0,9; cavaleiro de elmo e robôs, de 0,29 a 0,9
 * (um par de robôs ficou em 0,08). Com 0,5, estátua e desenho de gente eram recusados à toa. */
const SOMEONE = 0.25

const by16 = (/** @type {number} */ n) => Math.max(256, Math.round(n / 16) * 16)
/** Tamanho da imagem nova: a proporção da foto, perto de 1 milhão de pixels (até 3:1; além disso, corta).
 * Rascunho: 75% do lado, como no resto da aba. @param {number} width @param {number} height @param {boolean} [draft] */
export function controlSize(width, height, draft = false) {
  const ratio = Math.min(3, Math.max(1 / 3, width / height))
  const w = Math.sqrt(1024 * 1024 * ratio) * (draft ? 0.75 : 1)
  return { width: by16(w), height: by16(w / ratio) }
}

/**
 * Só acha as pessoas da foto e devolve as caixas em texto: sem ninguém, o leitor de pose olharia a foto inteira e inventaria um
 * esqueleto (visto numa casa, num frasco e num gato). @param {string} image @param {number} width @param {number} height @returns {Prompt}
 */
export function peoplePrompt(image, width, height) {
  const { guide_in, guide_fit, guide_people, guide_find } = guideNodes('pose', image, width, height)
  return { guide_in, guide_fit, guide_people, guide_find, guide_seen: { class_type: 'PreviewAny', inputs: { source: ['guide_find', 0] } } }
}
/** @param {unknown} text a resposta do peoplePrompt: uma lista de caixas por foto */
export const anyPeople = text => /"width"|'width'/.test(String(text))

/** Os nós que leem a foto; o último, "guide_map", é o mapa que o ControlNet segue. @param {ControlKind} kind @param {string} image @param {number} width @param {number} height @returns {Prompt} */
export function guideNodes(kind, image, width, height) {
  /** @type {Prompt} */
  const base = {
    guide_in: { class_type: 'LoadImage', inputs: { image } },
    guide_fit: { class_type: 'ImageScale', inputs: { image: ['guide_in', 0], upscale_method: 'lanczos', width, height, crop: 'center' } },
  }
  if (kind === 'edges') return { ...base, guide_map: { class_type: 'Canny', inputs: { image: ['guide_fit', 0], low_threshold: 0.1, high_threshold: 0.32 } } }
  if (kind === 'depth')
    return {
      ...base,
      guide_model: { class_type: 'LoadDA3Model', inputs: { model_name: DEPTH, weight_dtype: 'default' } },
      guide_read: { class_type: 'DA3Inference', inputs: { da3_model: ['guide_model', 0], image: ['guide_fit', 0], resolution: 1008, resize_method: 'upper_bound_resize', mode: 'mono' } },
      guide_map: { class_type: 'DA3Render', inputs: { da3_geometry: ['guide_read', 0], output: 'depth', 'output.normalization': 'v2_style', 'output.apply_sky_clip': false } },
    }
  return {
    ...base,
    guide_people: { class_type: 'UNETLoader', inputs: { unet_name: PEOPLE, weight_dtype: 'default' } },
    guide_find: { class_type: 'RTDETR_detect', inputs: { model: ['guide_people', 0], image: ['guide_fit', 0], threshold: SOMEONE, class_name: 'person', max_detections: 20 } },
    guide_model: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: POSE } },
    guide_read: { class_type: 'SDPoseKeypointExtractor', inputs: { model: ['guide_model', 0], vae: ['guide_model', 2], image: ['guide_fit', 0], batch_size: 16, bboxes: ['guide_find', 0] } },
    guide_map: { class_type: 'SDPoseDrawKeypoints', inputs: { keypoints: ['guide_read', 0], draw_body: true, draw_hands: true, draw_face: true, draw_feet: true, stick_width: 4, face_point_size: 2, score_threshold: 0.3, draw_head: true } },
  }
}

/**
 * Põe a guia num pedido da aba Imagem já montado: o ControlNet entra no modelo logo antes do amostrador (depois das LoRAs).
 * @param {Prompt} prompt @param {{ kind: ControlKind, image: string, width: number, height: number, strength: number, end?: number }} guide
 * @returns {boolean} false quando o pedido não tem um amostrador só, ou não tem VAE
 */
export function addGuide(prompt, { kind, image, width, height, strength, end = 1 }) {
  const at = samplerModel(prompt)
  const vae = Object.values(prompt).find(n => n.class_type === 'VAEDecode')?.inputs.vae
  if (!at || !vae) return false
  Object.assign(prompt, guideNodes(kind, image, width, height), {
    guide_net: { class_type: 'ModelPatchLoader', inputs: { name: UNION } },
    guide_on: { class_type: 'ZImageFunControlnet', inputs: { model: at.inputs.model, model_patch: ['guide_net', 0], vae, strength, end_percent: end, image: ['guide_map', 0] } },
  })
  at.inputs.model = ['guide_on', 0]
  return true
}

// @ts-check
// Trocar a pessoa de um vídeo: a da foto entra no lugar de quem está nele, com o mesmo movimento, no mesmo lugar e com o som de antes.
// Modelo: SCAIL-2 (MIT), pelo fluxo pronto do motor. Puro.
//
// A foto não vai como veio: o motor corta o centro dela no formato do vídeo (uma pessoa em pé perdia a cabeça num vídeo deitado) e o fundo
// claro dela virava um contorno branco em volta da pessoa. Ela entra inteira, recortada, sobre um quadro desfocado da própria cena.
import { tr } from '../i18n.mjs'
import { importFlow } from '../renderer/flow/import.mjs'
import { parseCatalog, toPrompt } from '../renderer/flow/graph.mjs'
import { firstObject } from './agent.mjs'
import { prune } from './image.mjs'

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */

export const SWAP_TEMPLATE = 'video_wan21_scail2_character_replacement_int8'
/** O modelo faz 81 quadros por vez; a parte seguinte repete os 5 últimos da anterior, para a emenda não aparecer. */
const PART = 81
const REPEATED = 5
/** Quadros por pedido: duas partes. */
export const SWAP_FRAMES = PART * 2 - REPEATED
/** O menor pedaço que vale uma segunda parte: menos que isso custaria quase o dobro do tempo por um instante de vídeo. */
const WORTH = 20
const SIZES = /** @type {const} */ ({ tall: [512, 896], wide: [896, 512] })
/** Quanto da borda do recorte sai, em pontos: nela ainda há a luz do fundo da foto. */
const EDGE = 2

/** Quantos quadros saem de um vídeo com estes: 4k+1, em uma ou duas partes. @param {number} frames */
export function swapLength(frames) {
  const all = Math.max(5, Math.floor((Math.min(SWAP_FRAMES, frames) - 1) / 4) * 4 + 1)
  return all < PART + WORTH ? Math.min(PART, all) : all
}

/**
 * Antes de trocar, o modelo que vê olha a foto, e depois o começo e o fim do trecho: criança e cena íntima não passam, com ou sem
 * autorização. São duas perguntas: numa só, o adulto do vídeo fazia a pessoa da foto parecer mais velha (20 anos lidos como 25).
 */
export const guardSystem = `You protect the people in pictures before an app puts one of them in a video. You see one photo, or two frames of a video. Answer with one JSON object and nothing else:
{"age": "<the apparent age of the youngest person you see in any picture, as a number>", "intimate": true|false}
- "age": your best guess in years, from the face and the body, never from the clothes.
- "intimate": true only for nudity, underwear worn as such, or a sexual act or pose. Swimwear at a beach or pool, sportswear and dance are false.`
/** Abaixo desta idade aparente não passa: acima dos 18 porque o modelo erra uns anos para cima. */
const MIN_AGE = 20
export const GUARD_PROMPT = 'Look at every picture and answer.'
/** @param {unknown} answer @returns {'child' | 'intimate' | 'ok' | null} null: a resposta não diz nada, e sem ela não se troca */
export function readGuard(answer) {
  /** @type {any} */
  let raw
  try {
    raw = JSON.parse(firstObject(String(answer ?? '').replace(/<think>[\s\S]*?<\/think>/g, '')) ?? '')
  } catch {
    return null
  }
  const age = Number.parseInt(raw?.age, 10)
  if (raw?.intimate === true) return 'intimate'
  if (!(age >= 0) || raw?.intimate !== false) return null
  return age < MIN_AGE ? 'child' : 'ok'
}

/**
 * @param {any} template o fluxo pronto @param {Record<string, any>} objectInfo
 * @param {{ image: string, photo: { width: number, height: number }, video: string, wide?: boolean, frames: number, rate: number, text: string, seed: number }} p
 *   image e video: na pasta de entrada; photo: o tamanho da foto; frames e rate: os quadros do vídeo e quantos por segundo;
 *   text: a cena já com a pessoa da foto, em inglês. O modelo segue o texto mais do que a foto.
 */
export function swapPrompt(template, objectInfo, p) {
  const catalog = parseCatalog(objectInfo)
  const { nodes, edges } = importFlow(template, catalog)
  const { prompt, errors } = toPrompt(nodes, edges, catalog)
  if (Object.keys(errors).length) throw new Error(tr("The engine's video workflow changed and no longer opens: {0}", Object.values(errors)[0]))
  const all = (/** @type {string} */ type) => Object.entries(prompt).filter(([, n]) => n.class_type === type)
  const one = (/** @type {string} */ type) => {
    const [found] = all(type)
    if (!found) throw new Error(tr("The engine's video workflow does not have the node {0}.", type))
    return found
  }
  const nodeOf = (/** @type {unknown} */ link) => prompt[/** @type {[string, number]} */ (link)[0]]
  const [width, height] = SIZES[p.wide ? 'wide' : 'tall']
  const length = swapLength(p.frames)

  const parts = all('WanSCAILToVideo').sort(([, a], [, b]) => Number('previous_frames' in a.inputs) - Number('previous_frames' in b.inputs))
  if (parts.length !== 2) throw new Error(tr("The engine's video workflow does not have the node {0}.", 'WanSCAILToVideo'))
  for (const [i, [, part]] of parts.entries()) {
    nodeOf(part.inputs.positive).inputs.text = p.text
    const picture = nodeOf(part.inputs.pose_video)
    Object.assign(picture.inputs, { 'resize_type.width': width, 'resize_type.height': height })
    Object.assign(nodeOf(picture.inputs.input).inputs, { batch_index: i * (PART - REPEATED), length: i ? length - PART + REPEATED : Math.min(PART, length) })
  }
  for (const [, n] of all('SamplerCustom')) n.inputs.noise_seed = p.seed
  // Quem o motor procura na foto e no vídeo: o fluxo vem com o assunto do exemplo dele.
  for (const [, n] of all('SAM3_VideoTrack')) nodeOf(n.inputs.conditioning).inputs.text = 'human'
  // Só a maior pessoa em cena. O fluxo conta da esquerda para a direita: com alguém à esquerda dela, era esse alguém que mudava.
  for (const [, n] of all('SCAIL2ColoredMask')) Object.assign(n.inputs, { sort_by: 'area', object_indices: '0' })

  // Só o trecho usado é aberto: o vídeo inteiro encheria a memória, e o som dele passaria do fim da imagem.
  const [videoId, video] = one('LoadVideo')
  video.inputs.file = p.video
  for (const n of Object.values(prompt)) if (Array.isArray(n.inputs.video) && n.inputs.video[0] === videoId) n.inputs.video = ['trecho', 0]
  prompt.trecho = { class_type: 'Video Slice', inputs: { video: [videoId, 0], start_time: 0, duration: (length + 0.5) / p.rate, strict_duration: false } }

  const [photoId, photo] = one('LoadImage')
  photo.inputs.image = p.image
  for (const n of Object.values(prompt)) for (const [name, v] of Object.entries(n.inputs)) if (Array.isArray(v) && v[0] === photoId) n.inputs[name] = ['posta', 0]
  // No dobro do tamanho do vídeo: o rosto chega ao modelo com mais detalhe.
  const [wide, tall] = [width * 2, height * 2]
  const scale = Math.min(wide / p.photo.width, tall / p.photo.height)
  const [w, h] = [Math.max(1, Math.round(p.photo.width * scale)), Math.max(1, Math.round(p.photo.height * scale))]
  const sized = (/** @type {[string, number]} */ input, /** @type {number} */ w, /** @type {number} */ h, method = 'area') => ({
    class_type: 'ResizeImageMaskNode',
    inputs: { input, resize_type: 'scale dimensions', 'resize_type.width': w, 'resize_type.height': h, 'resize_type.crop': 'center', scale_method: method },
  })
  Object.assign(prompt, {
    abertos: { class_type: 'GetVideoComponents', inputs: { video: ['trecho', 0] } },
    primeiro: { class_type: 'ImageFromBatch', inputs: { image: ['abertos', 0], batch_index: 0, length: 1 } },
    // Encolher e crescer de novo é o desfoque forte: o ImageBlur do motor para em 31 pontos.
    miudo: sized(['primeiro', 0], wide / 64, tall / 64),
    cena: sized(['miudo', 0], wide, tall, 'bicubic'),
    recortador: { class_type: 'LoadBackgroundRemovalModel', inputs: { bg_removal_name: 'birefnet.safetensors' } },
    recorte: { class_type: 'RemoveBackground', inputs: { bg_removal_model: ['recortador', 0], image: [photoId, 0], resolution: 1024 } },
    pessoa: sized([photoId, 0], w, h),
    contorno: sized(['recorte', 0], w, h),
    borda: { class_type: 'GrowMask', inputs: { mask: ['contorno', 0], expand: -EDGE, tapered_corners: false } },
    posta: { class_type: 'ImageCompositeMasked', inputs: { destination: ['cena', 0], source: ['pessoa', 0], x: Math.floor((wide - w) / 2), y: tall - h, resize_source: false, mask: ['borda', 0] } },
  })

  // O fluxo salva o vídeo de uma parte e o das duas juntas: fica o que tem a duração pedida.
  const second = length > PART
  const [[firstId], [secondId]] = parts
  const saves = all('SaveVideo').filter(([id]) => {
    const used = prune(prompt, [id])
    return firstId in used && secondId in used === second
  })
  if (saves.length !== 1) throw new Error(tr("The engine's video workflow does not have the node {0}.", 'SaveVideo'))
  saves[0][1].inputs.filename_prefix = 'Frames_swap'
  return { prompt: prune(prompt, [saves[0][0]]), width, height, seconds: length / p.rate }
}

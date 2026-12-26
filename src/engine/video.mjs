// @ts-check
// Vídeo com o Wan 2.2 5B: parte do fluxo pronto que vem com o motor e troca só o que o usuário escolhe.
import { parseCatalog, toPrompt } from '../renderer/flow/graph.mjs'
import { importFlow } from '../renderer/flow/import.mjs'
import { tr } from '../i18n.mjs'

export const VIDEO_TEMPLATE = 'video_wan2_2_5B_ti2v'
export const VIDEO_FPS = 24

// Tamanhos por formato. Padrão é o nativo do modelo (720p); rascunho tem cerca de metade dos pixels.
/** @type {Record<string, { full: [number, number], draft: [number, number] }>} */
export const VIDEO_SIZES = {
  '16:9': { full: [1280, 704], draft: [832, 480] },
  '9:16': { full: [704, 1280], draft: [480, 832] },
  '1:1': { full: [960, 960], draft: [640, 640] },
}

/**
 * Montagem final em blocos: inteira, ela não cabe nem em 16 GB (rascunho: 270 s transbordando para a memória do PC, contra
 * 32 s em blocos; 720p: falta memória). Só no espaço: dividir também no tempo dava um pulo no quadro da emenda.
 * @param {{ class_type: string, inputs: Record<string, unknown> }} node
 */
export function decodeInBlocks(node) {
  node.class_type = 'VAEDecodeTiled'
  Object.assign(node.inputs, { tile_size: 256, overlap: 64, temporal_size: 4096, temporal_overlap: 8 })
}

/**
 * O tamanho para continuar um vídeo que já existe: a proporção dele, até o 720p do modelo, em múltiplos de 32.
 * @param {number} width @param {number} height @returns {[number, number]}
 */
export function extendSize(width, height) {
  const [w, h] = VIDEO_SIZES['16:9'].full
  const k = Math.min(1, Math.sqrt((w * h) / (width * height)))
  const by32 = (/** @type {number} */ n) => Math.max(256, Math.round((n * k) / 32) * 32)
  return [by32(width), by32(height)]
}

/**
 * @typedef {{ prompt: string, negative?: string, avoid?: string, format?: string, quality?: 'draft' | 'full', seconds?: number, steps?: number, seed: number, image?: string | null, size?: [number, number] }} VideoParams
 *   size: no lugar do formato e da qualidade (Estender)
 */

/**
 * Monta o pedido do motor para um vídeo.
 * @param {any} template fluxo pronto (.json do editor do ComfyUI) @param {Record<string, any>} objectInfo
 * @param {VideoParams} p
 */
export function videoPrompt(template, objectInfo, p) {
  const catalog = parseCatalog(objectInfo)
  const { nodes, edges } = importFlow(template, catalog)
  const { prompt, errors } = toPrompt(nodes, edges, catalog)
  if (Object.keys(errors).length) throw new Error(tr("The engine's video workflow changed and no longer opens: {0}", Object.values(errors)[0]))

  const byType = (/** @type {string} */ t) => Object.entries(prompt).filter(([, n]) => n.class_type === t)
  const one = (/** @type {string} */ t) => {
    const [found] = byType(t)
    if (!found) throw new Error(tr("The engine's video workflow does not have the node {0}.", t))
    return found
  }
  const [samplerId, sampler] = one('KSampler')
  const [latentId, latent] = one('Wan22ImageToVideoLatent')
  const [, save] = one('SaveVideo')
  // Positivo e negativo: o texto que chega em cada entrada do amostrador.
  const textOf = (/** @type {string} */ input) => {
    const link = /** @type {[string, number]} */ (sampler.inputs[input])
    const node = prompt[link[0]]
    if (node?.class_type !== 'CLIPTextEncode') throw new Error(tr("The engine's video workflow changed: text not found."))
    return node
  }

  const [width, height] = p.size ?? (VIDEO_SIZES[p.format ?? '16:9'] ?? VIDEO_SIZES['16:9'])[p.quality === 'draft' ? 'draft' : 'full']
  // O Wan pede 4k+1 quadros; a 24 por segundo, segundos inteiros já dão isso.
  const seconds = Math.min(5, Math.max(1, Math.round(p.seconds ?? 3)))
  textOf('positive').inputs.text = p.prompt
  if (p.negative?.trim()) textOf('negative').inputs.text = p.negative
  // avoid soma ao negativo (o do fluxo pronto ou o da pessoa), sem trocar.
  if (p.avoid?.trim()) textOf('negative').inputs.text = [textOf('negative').inputs.text, p.avoid].filter(t => String(t ?? '').trim()).join('，')
  Object.assign(latent.inputs, { width, height, length: seconds * VIDEO_FPS + 1, batch_size: 1 })
  Object.assign(sampler.inputs, { seed: p.seed, ...(p.steps ? { steps: Math.min(50, Math.max(4, Math.round(p.steps))) } : {}) })
  for (const [, n] of byType('CreateVideo')) n.inputs.fps = VIDEO_FPS
  save.inputs.filename_prefix = 'Frames_video'
  for (const [, n] of byType('VAEDecode')) decodeInBlocks(n)

  // Imagem inicial: no fluxo pronto ela vem desligada; aqui entra só quando o usuário manda uma.
  if (p.image) {
    prompt.frames_start = { class_type: 'LoadImage', inputs: { image: p.image } }
    latent.inputs.start_image = ['frames_start', 0]
  } else delete latent.inputs.start_image

  return { prompt, width, height, seconds, samplerId, latentId }
}

/**
 * O fluxo que refaz um vídeo estendido inteiro, para abrir nos nós: gera a parte nova e a junta ao original. O pedido da parte nova
 * sozinho daria só os segundos a mais, e o da junção abre um arquivo que já foi apagado.
 * @param {Record<string, any>} next o pedido da parte nova @param {Record<string, any>} join o joinPrompt dos dois (o segundo é a parte nova)
 * @returns {Record<string, any>}
 */
export function extendGraph(next, join) {
  const [saveId, save] = Object.entries(next).find(([, n]) => n.class_type === 'SaveVideo') ?? []
  if (!saveId) return next
  const { [saveId]: _, ...made } = structuredClone(next)
  const { shot1: __, ...rest } = structuredClone(join)
  for (const n of Object.values(rest)) for (const [k, v] of Object.entries(n.inputs)) if (Array.isArray(v) && v[0] === 'shot1') n.inputs[k] = save.inputs.video
  return { ...made, ...rest }
}

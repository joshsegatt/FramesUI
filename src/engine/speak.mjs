// @ts-check
// Fala e canto (aba Vídeo): a pessoa da foto diz ou canta um áudio enviado, com a boca acompanhando. Sai do fluxo pronto do LTX-2.3
// com imagem e áudio (video_ltx2_3_ia2v): o som entra congelado (máscara 0) e o modelo faz só a imagem em volta dele.
// O vídeo sai com o áudio que a pessoa mandou, não com o que passou pelo modelo.
import { parseCatalog, toPrompt } from '../renderer/flow/graph.mjs'
import { importFlow } from '../renderer/flow/import.mjs'
import { isLink } from './image.mjs'
import { tr } from '../i18n.mjs'

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */

export const SPEAK_TEMPLATE = 'video_ltx2_3_ia2v'
export const SPEAK_FPS = 24
/** O teto de um pedido: mais que isso não cabe em 16 GB sem o rosto desviar. Áudio maior sai em partes (speakParts). */
export const SPEAK_SECONDS = 10
/**
 * O áudio vai ao modelo este tanto atrasado: o codificador de som do LTX adianta uns 35 ms e a boca saía alguns quadros antes da voz
 * (eval:lips). O vídeo pronto leva o áudio no lugar certo.
 */
export const SPEAK_DELAY = 0.125
/** Múltiplos de 64: o fluxo gera na metade e amplia. @type {Record<string, { full: [number, number], draft: [number, number] }>} */
export const SPEAK_SIZES = {
  '16:9': { full: [1280, 704], draft: [832, 448] },
  '9:16': { full: [704, 1280], draft: [448, 832] },
  '1:1': { full: [960, 960], draft: [640, 640] },
}

/**
 * O pedido em inglês: o que a pessoa escreveu e a fala, que sem uma frase dizendo que a boca acompanha sai mais parada.
 * @param {string} [scene]
 */
export const speakText = (scene = '') => `${scene.trim() ? `${scene.trim().replace(/[.!?]*$/, '.')} ` : ''}The person speaks to the camera with natural lip movement and small head movements, static camera.`

/**
 * @param {any} template @param {Record<string, any>} objectInfo
 * @param {{ prompt: string, image: string, audio: string, start?: number, seconds: number, format?: string, quality?: 'draft' | 'full', seed: number, delay?: number, exact?: boolean }} p
 *   exact: o vídeo sai com os quadros da duração, sem o quadro a mais do LTX (no Clipe, um por plano atrasaria a boca da música inteira)
 *   image e audio: nomes na pasta de entrada do motor; start e seconds: o trecho do áudio
 * @returns {{ prompt: Prompt, width: number, height: number, seconds: number }}
 */
export function speakPrompt(template, objectInfo, p) {
  const catalog = parseCatalog(objectInfo)
  const { nodes, edges } = importFlow(template, catalog)
  const { prompt, errors } = toPrompt(nodes, edges, catalog)
  if (Object.keys(errors).length) throw new Error(tr("The engine's video workflow changed and no longer opens: {0}", Object.values(errors)[0]))
  const all = (/** @type {string} */ t) => Object.entries(prompt).filter(([, n]) => n.class_type === t)
  const one = (/** @type {string} */ t) => {
    const found = all(t)
    if (found.length !== 1) throw new Error(tr("The engine's video workflow does not have the node {0}.", t))
    return found[0]
  }
  /** O nó de valor por trás de uma ligação ou de uma conta. @param {unknown} v */
  const origin = v => {
    for (let i = 0; i < 5 && isLink(v); i++) {
      const src = prompt[/** @type {[string, number]} */ (v)[0]]
      if (src && 'value' in src.inputs && !isLink(src.inputs.value)) return src.inputs
      v = src?.inputs['values.a'] ?? src?.inputs.value
    }
    throw new Error(tr("The engine's video workflow changed: text not found."))
  }
  const [width, height] = (SPEAK_SIZES[p.format ?? '16:9'] ?? SPEAK_SIZES['16:9'])[p.quality === 'draft' ? 'draft' : 'full']
  const seconds = Math.min(SPEAK_SECONDS, Math.max(1, p.seconds))
  // A conta do fluxo é "a * b + 1", e o LTX pede 8k+1 quadros: segundos quebrados são levados ao múltiplo de 8.
  const frames = Math.max(8, Math.round((seconds * SPEAK_FPS) / 8) * 8)

  one('LoadImage')[1].inputs.image = p.image
  one('LoadAudio')[1].inputs.audio = p.audio
  const [trimId, trim] = one('TrimAudioDuration')
  const [, latent] = one('EmptyLTXVLatentVideo')
  origin(latent.inputs.width).value = width
  origin(latent.inputs.height).value = height
  latent.inputs.length = frames + 1
  Object.assign(trim.inputs, { start_index: Math.max(0, p.start ?? 0), duration: frames / SPEAK_FPS })
  // Só o som que o modelo ouve atrasa; o do vídeo pronto (CreateVideo, abaixo) continua saindo do corte.
  const delay = p.delay ?? SPEAK_DELAY
  if (delay > 0) {
    prompt.speak_quiet = { class_type: 'EmptyAudio', inputs: { duration: delay, sample_rate: 44100, channels: 2 } }
    prompt.speak_late = { class_type: 'AudioConcat', inputs: { audio1: [trimId, 0], audio2: ['speak_quiet', 0], direction: 'before' } }
    prompt.speak_cut = { class_type: 'TrimAudioDuration', inputs: { audio: ['speak_late', 0], start_index: 0, duration: frames / SPEAK_FPS } }
    one('LTXVAudioVAEEncode')[1].inputs.audio = ['speak_cut', 0]
  }
  // A descrição é a da pessoa: a chave que manda reescrever com outro modelo sai do pedido.
  const [switchId, toggle] = one('ComfySwitchNode')
  origin(toggle.inputs.on_false).value = p.prompt
  for (const [, n] of all('CLIPTextEncode')) if (isLink(n.inputs.text) && /** @type {any} */ (n.inputs.text)[0] === switchId) n.inputs.text = toggle.inputs.on_false
  for (const t of ['ComfySwitchNode', 'TextGenerateLTX2Prompt', 'PreviewAny']) for (const [id] of all(t)) delete prompt[id]
  for (const [, n] of all('RandomNoise')) n.inputs.noise_seed = p.seed
  one('CreateVideo')[1].inputs.audio = [trimId, 0]
  if (p.exact) {
    const made = one('CreateVideo')[1].inputs
    prompt.speak_exact = { class_type: 'ImageFromBatch', inputs: { image: made.images, batch_index: 0, length: frames } }
    made.images = ['speak_exact', 0]
  }
  one('SaveVideo')[1].inputs.filename_prefix = 'Frames_fala'
  return { prompt, width, height, seconds: frames / SPEAK_FPS }
}

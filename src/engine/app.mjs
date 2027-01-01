// @ts-check
// Modo App do Frames: qualquer fluxo pronto vira controles simples (texto, evitar, imagens de entrada, formato,
// duração e seed) nas abas Imagem e Vídeo. Os nós continuam lá, a um clique.
import { parseCatalog, toPrompt } from '../renderer/flow/graph.mjs'
import { importFlow } from '../renderer/flow/import.mjs'
import { isLink, isRewrite, put, samplerOf, textNode } from './image.mjs'
import { decodeInBlocks } from './video.mjs'
import { tr } from '../i18n.mjs'
import { MOTION_FRAMES } from './motion.mjs'
import { PLACE_FRAMES } from './place.mjs'
import { SWAP_FRAMES } from './swap.mjs'

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */

/**
 * @typedef {{ id: string, kind: 'text' | 'negative' | 'image' | 'video' | 'format' | 'duration' | 'seed', label: string, value: unknown,
 *   node?: string, field?: string, min?: number, max?: number, frames?: number, note?: string }} Control frames: quantos quadros do vídeo o fluxo abre, em qualquer ritmo
 * @typedef {{ prompt: Prompt, controls: Control[], output: 'image' | 'video' | 'audio' | 'other', size: [number, number] | null,
 *   fps: number, frameStep: number, unsupported: string | null, people?: 'motion' | 'swap' | 'place' }} AppSpec people: o pedido sai do motion.mjs, do swap.mjs ou do place.mjs, e quem aparece tem de ter autorizado
 */

// Formatos oferecidos: a área (pixels) do fluxo original fica igual; muda só a proporção.
export const APP_FORMATS = { '16:9': 16 / 9, '1:1': 1, '4:5': 4 / 5, '9:16': 9 / 16, '4:3': 4 / 3 }

const VIDEO_OUT = /^(SaveVideo|SaveWEBM|SaveAnimatedWEBP|SaveAnimatedPNG|VHS_VideoCombine|CreateVideo)$/
const IMAGE_OUT = /^(SaveImage|SaveImageAdvanced|PreviewImage)$/
const AUDIO_OUT = /^(SaveAudio|SaveAudioMP3|SaveAudioOpus|PreviewAudio)$/

/** Valor atual de um campo, seguindo a ligação até um nó de valor (PrimitiveInt, PrimitiveStringMultiline...). @param {Prompt} prompt @param {unknown} v */
function valueOf(prompt, v) {
  for (let i = 0; i < 5 && isLink(v); i++) {
    const src = prompt[/** @type {[string, number]} */ (v)[0]]
    if (!src) return undefined
    v = 'value' in src.inputs ? src.inputs.value : src.class_type === 'StringConcatenate' ? src.inputs.string_b : isRewrite(prompt, src) ? src.inputs.on_false : undefined
  }
  return v
}

/**
 * Campo de valor que alimenta uma conta do fluxo (LTX: largura = a/2, quadros = segundos * fps + 1), para mudar na origem.
 * @param {Prompt} prompt @param {unknown} v @returns {Record<string, unknown> | null}
 */
function sourceOf(prompt, v) {
  for (let i = 0; i < 5 && isLink(v); i++) {
    const src = prompt[/** @type {[string, number]} */ (v)[0]]
    if (!src) return null
    if ('value' in src.inputs && !isLink(src.inputs.value)) return Number(src.inputs.value) > 0 ? src.inputs : null
    v = src.class_type === 'ComfyMathExpression' ? src.inputs['values.a'] : src.inputs.value
  }
  return null
}
/** Valor de um campo, direto ou na origem da conta. @param {Prompt} prompt @param {unknown} v */
const numberOf = (prompt, v) => Number(valueOf(prompt, v) ?? sourceOf(prompt, v)?.value)
/** O campo é calculado pelo fluxo (e não só ligado a um nó de valor)? @param {Prompt} prompt @param {unknown} v */
const isCalc = (prompt, v) => isLink(v) && valueOf(prompt, v) === undefined && !!sourceOf(prompt, v)

/**
 * Chaves que mandam a descrição para um modelo de texto reescrever antes de gerar (LTX: mais de 1 minuto a cada descrição nova).
 * Desligada, vale o texto do lado on_false, que é o do usuário. @param {Prompt} prompt
 */
const rewriteSwitches = prompt => Object.values(prompt).filter(n => isRewrite(prompt, n) && n.inputs.on_false !== undefined)

/**
 * Latente com tamanho: o que define largura, altura e (em vídeo) o número de quadros. O do Causal Forcing (ARVideoI2V, o vídeo
 * autorregressivo do motor) monta o latente sem "Latent" no nome. @param {Prompt} prompt
 */
function sizeNode(prompt) {
  return Object.entries(prompt).find(([, n]) => 'width' in n.inputs && 'height' in n.inputs && !('upscale_method' in n.inputs) && /Latent|^ARVideo/i.test(n.class_type))
}

/**
 * O teto de segundos que a conta de quadros do fluxo impõe ("min(a * 16 + 1, 81)": no máximo 81 quadros, 5 s a 16 por segundo), ou
 * null sem teto. Sem ele a tela ofereceria 10 s e o vídeo sairia com 5. @param {Prompt} prompt @param {unknown} v
 */
function secondsCap(prompt, v) {
  if (!isLink(v)) return null
  const math = prompt[/** @type {[string, number]} */ (v)[0]]
  const m = math?.class_type === 'ComfyMathExpression' ? /min\(\s*a\s*\*\s*(\d+)\s*\+\s*1\s*,\s*(\d+)\s*\)/.exec(String(math.inputs.expression ?? '')) : null
  return m ? Math.max(1, Math.floor((Number(m[2]) - 1) / Number(m[1]))) : null
}

/**
 * Lê um fluxo pronto e descobre os controles do modo simples.
 * @param {any} template fluxo pronto (.json do editor) @param {Record<string, any>} objectInfo
 * @returns {AppSpec}
 */
export function appSpec(template, objectInfo) {
  const catalog = parseCatalog(objectInfo)
  const { nodes, edges } = importFlow(template, catalog)
  const { prompt, errors } = toPrompt(nodes, edges, catalog)
  const types = Object.values(prompt).map(n => n.class_type)
  const output = types.some(t => VIDEO_OUT.test(t)) ? 'video' : types.some(t => IMAGE_OUT.test(t)) ? 'image' : types.some(t => AUDIO_OUT.test(t)) ? 'audio' : 'other'
  /** @type {Control[]} */
  const controls = []
  const base = { prompt, controls, output: /** @type {AppSpec['output']} */ (output), size: /** @type {[number, number] | null} */ (null), fps: 0, frameStep: 1 }
  if (Object.keys(errors).length) return { ...base, unsupported: tr('This workflow does not open in simple mode: it has unconnected inputs. Open it in nodes.') }
  // As prévias de um fluxo de 3D são imagens, mas o resultado não.
  const solid = types.some(t => catalog[t]?.outputNode && /3D|GLB|Mesh/.test(t))
  if (solid || output === 'other' || output === 'audio') return { ...base, unsupported: tr("This workflow's result (audio, 3D or text) does not show in simple mode yet. Open it in nodes.") }
  // No modo simples, trocar uma pessoa pede autorização e confere a idade (swap.mjs); este fluxo não passa por nada disso.
  if (Object.values(prompt).some(n => Object.values(n.inputs).some(v => /character_swap/.test(String(v))))) return { ...base, unsupported: tr('Putting one person in the place of another in a photo does not open in simple mode. Open it in nodes.') }
  // Vídeo de entrada: só os fluxos que o transformam inteiro. Os que geram de novo (têm seed) trabalham num tamanho fixo e cortariam o
  // vídeo da pessoa; os de ampliar guardam o vídeo ampliado inteiro na memória, e o Ampliar do Histórico faz o mesmo em partes.
  const clips = Object.entries(prompt).filter(([, n]) => /^(LoadVideo|VHS_LoadVideo)/.test(n.class_type))
  // Copiar o movimento: o pedido é montado pelo motion.mjs, com os quadros do vídeo escolhido. Só o modelo destilado: o completo pede outros passos.
  if (types.includes('WanAnimate2ToVideo') && clips.length === 1 && Object.values(prompt).some(n => /animate_2_distill/.test(String(n.inputs.unet_name)))) {
    const photo = Object.keys(prompt).find(id => prompt[id].class_type === 'LoadImage')
    controls.push(
      { id: 'text', kind: 'text', label: tr('Description'), value: '', note: tr('Say who is in the photo and where the scene happens: an old man in a raincoat, on a pier') },
      { id: `image:${photo}`, kind: 'image', label: tr('Who moves'), value: '', note: tr('Whole body in the picture, like in the video.') },
      { id: `video:${clips[0][0]}`, kind: 'video', label: tr('Video with the movement'), value: '', frames: MOTION_FRAMES, note: tr('One person, no cuts. The first 81 frames are copied: about 3 seconds of most videos.') },
      { id: 'seed', kind: 'seed', label: tr('Seed'), value: null },
    )
    return { ...base, unsupported: null, people: 'motion' }
  }
  // Trocar a pessoa: também tem o pedido montado à parte (swap.mjs). Só a versão que cabe numa placa de 16 GB.
  if (types.includes('SCAIL2ColoredMask') && clips.length === 1 && Object.values(prompt).some(n => /SCAIL_2_int8/.test(String(n.inputs.unet_name)))) {
    const photo = Object.keys(prompt).find(id => prompt[id].class_type === 'LoadImage')
    controls.push(
      { id: 'text', kind: 'text', label: tr('Description'), value: '', note: tr('Say who is in the photo, where they are and what they do in the video: a bald man with a grey beard and a blue coat, in a dance studio, raises both arms') },
      { id: `image:${photo}`, kind: 'image', label: tr('Who takes the place'), value: '', note: tr('One person. A full body video needs a full body photo; a close-up, a close-up photo.') },
      { id: `video:${clips[0][0]}`, kind: 'video', label: tr('Video to change'), value: '', frames: SWAP_FRAMES, note: tr('One person in front, no cuts. The first 157 frames are used: 5 to 6 seconds of most videos. The voice and the sound stay as they are.') },
      { id: 'seed', kind: 'seed', label: tr('Seed'), value: null },
    )
    return { ...base, unsupported: null, people: 'swap' }
  }
  // Trocar o lugar: o pedido é montado pelo place.mjs.
  if (types.includes('BerniniConditioning') && clips.length === 1) {
    controls.push(
      { id: 'text', kind: 'text', label: tr('The new place'), value: '', note: tr('Say only the new place: a snowy pine forest at dusk, snow on the ground') },
      { id: `video:${clips[0][0]}`, kind: 'video', label: tr('Video to change'), value: '', frames: PLACE_FRAMES, note: tr('One person, no cuts. The first 73 frames are used: about 3 seconds of most videos. The person, the movement and the sound stay. The light on the person stays too, so a place at the same time of day fits best.') },
      { id: 'seed', kind: 'seed', label: tr('Seed'), value: null },
    )
    return { ...base, unsupported: null, people: 'place' }
  }
  if (clips.length) {
    if (types.some(t => /^(ImageUpscaleWithModel$|VSRDecode|SeedVR2)/.test(t))) return { ...base, unsupported: tr('To upscale a video, open it from History and click Upscale. Or open this workflow in nodes.') }
    const generates = Object.values(prompt).some(n => 'seed' in n.inputs || 'noise_seed' in n.inputs || n.class_type === 'LoadImage')
    if (generates || clips.length > 1 || clips[0][1].class_type !== 'LoadVideo') return { ...base, unsupported: tr('This workflow makes a new video from yours, which simple mode does not do yet. Open it in nodes.') }
    const [id, clip] = clips[0]
    // O fluxo que corta o começo do vídeo diz quantos segundos usa.
    const cut = Object.values(prompt).find(n => n.class_type === 'Video Slice' && isLink(n.inputs.video) && /** @type {[string, number]} */ (n.inputs.video)[0] === id)
    controls.push({ id: `video:${id}`, kind: 'video', label: tr('Input video'), node: id, field: 'file', value: clip.inputs.file, ...(Number(cut?.inputs.duration) > 0 ? { max: Number(cut?.inputs.duration) } : {}) })
    return { ...base, unsupported: null }
  }

  // Texto principal (e "evitar"): o que chega ao amostrador; sem amostrador, os campos de texto longo do fluxo.
  const s = samplerOf(prompt)
  const positive = s && textNode(prompt, catalog, s.positive)
  const negative = s && textNode(prompt, catalog, s.negative)
  const textField = (/** @type {any} */ n) => ('text' in n.inputs ? 'text' : 'prompt' in n.inputs ? 'prompt' : null)
  /** @param {unknown} node */
  const idOf = node => Object.keys(prompt).find(k => prompt[k] === node) ?? ''
  // Só vira controle o texto que aceita ser trocado (não o que o fluxo calcula com switch ou gerador por LLM).
  /** @param {any} node @param {string} field */
  const settable = (node, field) => {
    const probe = structuredClone(prompt)
    return put(probe, probe[idOf(node)].inputs, field, 'x')
  }
  if (s && !(positive && textField(positive) && settable(positive, /** @type {string} */ (textField(positive))))) {
    return { ...base, unsupported: tr('This workflow builds its own text, so simple mode cannot change it. Open it in nodes.') }
  }
  if (positive && textField(positive)) {
    controls.push({ id: 'text', kind: 'text', label: tr('Description'), node: idOf(positive), field: /** @type {string} */ (textField(positive)), value: String(valueOf(prompt, positive.inputs[/** @type {string} */ (textField(positive))]) ?? '') })
  } else {
    // Sem texto ligado ao amostrador: o que a chave de reescrever recebe; senão, o primeiro campo de texto longo do fluxo.
    const typed = rewriteSwitches(prompt).find(n => typeof n.inputs.on_false === 'string')
    if (typed) controls.push({ id: 'text', kind: 'text', label: tr('Description'), node: idOf(typed), field: 'on_false', value: typed.inputs.on_false })
    const direct = rewriteSwitches(prompt).flatMap(n => (isLink(n.inputs.on_false) ? [/** @type {[string, number]} */ (n.inputs.on_false)[0]] : []))
    for (const [id, n] of typed ? [] : [...direct.map(id => /** @type {const} */ ([id, prompt[id]])), ...Object.entries(prompt)]) {
      const def = catalog[n.class_type]
      const field = def?.inputs.find(i => i.widget?.kind === 'text' && i.widget.multiline && typeof n.inputs[i.name] === 'string')?.name
      if (field) {
        controls.push({ id: 'text', kind: 'text', label: tr('Description'), node: id, field, value: n.inputs[field] })
        break
      }
    }
  }
  if (negative && negative !== positive && textField(negative) && settable(negative, /** @type {string} */ (textField(negative)))) {
    controls.push({ id: 'negative', kind: 'negative', label: tr('Avoid'), node: idOf(negative), field: /** @type {string} */ (textField(negative)), value: String(valueOf(prompt, negative.inputs[/** @type {string} */ (textField(negative))]) ?? '') })
  }

  // Imagens de entrada.
  let images = 0
  for (const [id, n] of Object.entries(prompt)) {
    if (n.class_type !== 'LoadImage' || typeof n.inputs.image !== 'string') continue
    images++
    controls.push({ id: `image:${id}`, kind: 'image', label: images === 1 ? tr('Input image') : tr('Image {0}', images), node: id, field: 'image', value: n.inputs.image })
  }

  // Formato (proporção mantendo a área do fluxo) e, em vídeo, duração.
  const latent = sizeNode(prompt)
  let fps = 0
  let frameStep = 1
  if (latent) {
    const w = numberOf(prompt, latent[1].inputs.width)
    const h = numberOf(prompt, latent[1].inputs.height)
    if (w > 0 && h > 0) {
      base.size = [w, h]
      const ratio = w / h
      const near = Object.entries(APP_FORMATS).sort((a, b) => Math.abs(a[1] - ratio) - Math.abs(b[1] - ratio))[0][0]
      controls.push({ id: 'format', kind: 'format', label: tr('Format'), value: near })
    }
    const length = numberOf(prompt, latent[1].inputs.length)
    fps = Number(Object.values(prompt).map(n => numberOf(prompt, n.inputs.fps ?? n.inputs.frame_rate)).find(v => v > 0) ?? 0)
    if (output === 'video' && isCalc(prompt, latent[1].inputs.length) && length <= 30) {
      // A conta parte dos segundos: o valor já é a duração.
      controls.push({ id: 'duration', kind: 'duration', label: tr('Duration'), value: Math.round(length), min: 1, max: Math.min(10, secondsCap(prompt, latent[1].inputs.length) ?? 10) })
    } else if (output === 'video' && length > 1 && fps > 0) {
      // Modelos de vídeo pedem quadros em múltiplos de 8 ou 4 (+1); segue o padrão do próprio fluxo.
      frameStep = (length - 1) % 8 === 0 ? 8 : (length - 1) % 4 === 0 ? 4 : 1
      controls.push({ id: 'duration', kind: 'duration', label: tr('Duration'), value: Math.max(1, Math.round((length - 1) / fps)), min: 1, max: 10 })
    }
  }
  if (Object.values(prompt).some(n => ['seed', 'noise_seed'].some(k => k in n.inputs && !isLink(n.inputs[k])))) {
    controls.push({ id: 'seed', kind: 'seed', label: tr('Seed'), value: null })
  }
  return { ...base, fps, frameStep, unsupported: controls.some(c => c.kind === 'text' || c.kind === 'image') ? null : tr('This workflow has no text or image for simple mode. Open it in nodes.') }
}

/** Lado em pixels, múltiplo de 16 (aceito pelos modelos atuais). @param {number} n */
const snap16 = n => Math.max(256, Math.round(n / 16) * 16)
/** O mesmo, em múltiplos de 64. @param {number} n */
const snap64 = n => Math.max(256, Math.round(n / 64) * 64)

/**
 * Pedido pronto para o motor com os valores do usuário.
 * @param {AppSpec} spec
 * @param {{ text?: string, negative?: string, images?: Record<string, string>, format?: string, seconds?: number, seed?: number }} v
 *   images: id do controle de imagem ou de vídeo -> nome do arquivo já enviado ao motor
 * @returns {{ prompt: Prompt, seed: number, size: [number, number] | null, seconds: number | null }} size e seconds: o que foi pedido
 */
export function appPrompt(spec, v) {
  const prompt = structuredClone(spec.prompt)
  let size = spec.size
  for (const c of spec.controls) {
    const node = c.node ? prompt[c.node] : undefined
    if (c.kind === 'text' && node && typeof v.text === 'string') put(prompt, node.inputs, /** @type {string} */ (c.field), v.text)
    else if (c.kind === 'negative' && node && v.negative?.trim()) put(prompt, node.inputs, /** @type {string} */ (c.field), v.negative)
    else if (c.kind === 'image' && node && v.images?.[c.id]) node.inputs.image = v.images[c.id]
    else if (c.kind === 'video' && node && v.images?.[c.id]) node.inputs.file = v.images[c.id]
  }
  for (const node of rewriteSwitches(prompt)) put(prompt, node.inputs, 'switch', false, true)
  if (spec.size && v.format && v.format in APP_FORMATS) {
    const area = spec.size[0] * spec.size[1]
    const ratio = APP_FORMATS[/** @type {keyof typeof APP_FORMATS} */ (v.format)]
    // Só o latente e os nós que dependem da resolução (agendadores, amostragem do modelo); recortes e máscaras ficam.
    const latent = sizeNode(prompt)?.[1]
    const calc = !!latent && isCalc(prompt, latent.inputs.width) && isCalc(prompt, latent.inputs.height)
    // Tamanho calculado: o fluxo gera na metade e amplia, então a metade também precisa ser múltiplo de 32.
    const width = calc ? snap64(Math.sqrt(area * ratio)) : snap16(Math.sqrt(area * ratio))
    const height = calc ? snap64(Math.sqrt(area / ratio)) : snap16(Math.sqrt(area / ratio))
    size = [width, height]
    if (calc) {
      Object.assign(sourceOf(prompt, latent.inputs.width) ?? {}, { value: width })
      Object.assign(sourceOf(prompt, latent.inputs.height) ?? {}, { value: height })
    }
    for (const node of calc ? [] : Object.values(prompt)) {
      if ((node === latent || /Scheduler|ModelSampling/.test(node.class_type)) && 'width' in node.inputs && 'height' in node.inputs) {
        put(prompt, node.inputs, 'width', width, true)
        put(prompt, node.inputs, 'height', height, true)
      }
    }
  }
  const duration = spec.controls.find(c => c.kind === 'duration')
  // O teto do fluxo vale aqui também (o Causal Forcing para em 5 s): pedido de fora da tela (MCP, CLI) não sai rotulado com mais.
  const seconds = duration ? Math.min(duration.max ?? 10, Math.max(1, Math.round(v.seconds || Number(duration.value)))) : null
  if (seconds && v.seconds) {
    const latent = sizeNode(prompt)
    if (latent && isCalc(prompt, latent[1].inputs.length)) Object.assign(sourceOf(prompt, latent[1].inputs.length) ?? {}, { value: seconds })
    else if (latent) put(prompt, latent[1].inputs, 'length', Math.round((seconds * spec.fps) / spec.frameStep) * spec.frameStep + 1, true)
  }
  const seed = typeof v.seed === 'number' && Number.isSafeInteger(v.seed) && v.seed >= 0 ? v.seed : Math.floor(Math.random() * 2 ** 32)
  for (const node of Object.values(prompt)) for (const k of ['seed', 'noise_seed']) if (k in node.inputs && !isLink(node.inputs[k])) node.inputs[k] = seed
  for (const node of Object.values(prompt)) if (typeof node.inputs.filename_prefix === 'string') node.inputs.filename_prefix = node.inputs.filename_prefix.replace(/ComfyUI/g, 'Frames')
  // Sem seed, o mesmo pedido volta do cache do motor com o nome do arquivo de antes, que a pessoa pode ter apagado: nome novo a cada vez.
  if (!spec.controls.some(c => c.kind === 'seed')) for (const node of Object.values(prompt)) if (typeof node.inputs.filename_prefix === 'string') node.inputs.filename_prefix += `_${Math.random().toString(36).slice(2, 9)}`
  // Vídeo com o VAE do Wan (a família medida): montagem em blocos, como na aba Vídeo. Os outros seguem o fluxo deles.
  for (const node of spec.output === 'video' ? Object.values(prompt) : []) {
    const vae = node.class_type === 'VAEDecode' && isLink(node.inputs.vae) ? prompt[/** @type {[string, number]} */ (node.inputs.vae)[0]] : null
    if (/^wan/i.test(String(vae?.inputs.vae_name ?? ''))) decodeInBlocks(node)
  }
  return { prompt, seed, size, seconds }
}

/**
 * O ritmo de um vídeo enviado e quantos segundos dele o fluxo abre na memória. Infinity: o arquivo não diz quanto dura, e o fluxo o usa inteiro.
 * @param {{ seconds: number, frames: number, picture: number }} info @param {{ max?: number, frames?: number }} use o controle do vídeo
 */
export function clipUse(info, use) {
  const rate = (info.picture && info.frames / info.picture) || 30
  return { rate, lasts: Math.min(info.seconds || Infinity, use.max ?? Infinity, (use.frames ?? Infinity) / rate) }
}

// @ts-check
// Imagem com modelos atuais (Z-Image, Flux, Qwen-Image...): parte do fluxo pronto que vem com o motor
// e troca só o que a aba Imagem controla (texto, tamanho, lote, seed e a imagem de entrada).
import { parseCatalog, toPrompt } from '../renderer/flow/graph.mjs'
import { importFlow } from '../renderer/flow/import.mjs'
import { msg, tr } from '../i18n.mjs'

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */
/** @typedef {import('../renderer/flow/graph.mjs').Catalog} Catalog */

// Tamanhos nativos do SDXL por formato (a aba Imagem, a CLI e o eval:image).
/** @type {Record<string, [number, number]>} */
export const IMAGE_SIZES = { '16:9': [1344, 768], '1:1': [1024, 1024], '4:5': [896, 1152], '9:16': [768, 1344], '4:3': [1152, 896] }

// Fluxos prontos de texto para imagem oferecidos na aba Imagem, do mais leve ao mais pesado.
// shortcut: lista fixa e curada; abrir para qualquer fluxo compatível quando a galeria marcar "funciona no modo simples".
export const IMAGE_TEMPLATES = [
  'image_anima_base_v1',
  'image_z_image_turbo_int8',
  // Mage-Flow Turbo (Microsoft, MIT): no eval:image de 2026-12-18, 4,64 contra 4,62 do Z-Image Turbo na mesma seed, em 1,1 s por imagem
  // contra 2,7 s, com o leitor de texto fp8 que o Agente já baixa (LIGHTER).
  'image_mage_flow_turbo_t2i_int8',
  'image_moss_image_t2i',
  'image_flux2_klein_text_to_image',
  'image_qwen_image_2_1_turbo_t2i',
  'image_krea2_turbo_t2i_int8',
  'image_z_image_turbo',
  'image_anima_preview',
  'image_netayume_lumina_t2i',
  'flux1_krea_dev',
  'image_chroma_text_to_image',
  'image_qwen_image',
]

// Superados por um modelo mais novo da lista: aparecem só para quem já baixou (e seguem na galeria).
export const OLD_IMAGE_TEMPLATES = ['image_anima_preview', 'image_netayume_lumina_t2i', 'flux1_krea_dev', 'image_chroma_text_to_image', 'image_qwen_image']

// Download real em bytes (soma dos arquivos que a aba Imagem usa, lida no Hugging Face em 2026-12-13),
// nos fluxos em que o índice do motor diz outro número.
/** @type {Record<string, number>} */
export const REAL_SIZES = { image_moss_image_t2i: 13_006_811_386, image_qwen_image_2_1_turbo_t2i: 17_283_095_877 }

// O que a licença do modelo limita, lido no texto de cada uma em 2026-12-13 (FLUX.1 Krea dev em 2026-12-17). Sem nota: uso livre, inclusive comercial.
/** @type {Record<string, string>} */
export const LICENSE_NOTES = {
  image_anima_base_v1: msg('License for non-commercial use only'),
  flux1_krea_dev: msg('License for non-commercial use only'),
  image_anima_preview: msg('License for non-commercial use only'),
  image_qwen_image_2_1_turbo_t2i: msg('License for non-commercial use only'),
  image_krea2_turbo_t2i_int8: msg('Commercial use allowed for those earning less than US$ 1 million a year'),
}

// O mesmo modelo em duas versões: inteira -> compacta (pesos em int8: perto da metade do tamanho, perda pequena de detalhe).
/** @type {Record<string, string>} */
const COMPACT = { image_z_image_turbo: 'image_z_image_turbo_int8' }

/**
 * Deixa na aba Imagem só a versão certa para esta placa: a inteira quando cabe toda nela ou com "Máxima qualidade" escolhida;
 * senão, a compacta. A que já foi baixada nunca some, e a galeria continua mostrando as duas.
 * @template {{ name: string, size: number, missing: number }} T
 * @param {T[]} list @param {number} vramGb @param {import('./run.mjs').MemorySetting} setting
 * @returns {T[]}
 */
export function rightVersions(list, vramGb, setting) {
  const out = new Set(list)
  for (const [fullName, compactName] of Object.entries(COMPACT)) {
    const full = list.find(m => m.name === fullName)
    const compact = list.find(m => m.name === compactName)
    if (!full || !compact) continue
    const wrong = setting === 'max' || (setting === 'auto' && full.size / 2 ** 30 <= vramGb) ? compact : full
    if (wrong.missing) out.delete(wrong)
  }
  return [...out]
}

/**
 * Arquivo do fluxo pronto -> versão mais leve do mesmo modelo que o FramesUI baixa para outra ferramenta (o FLUX.2 Klein do Editar
 * vem em fp8, com o leitor de texto em fp8). Com a leve no disco e a inteira não, o fluxo usa a leve: sem download novo.
 */
export const LIGHTER = /** @type {Record<string, { folder: string, file: string }>} */ ({
  'flux-2-klein-4b.safetensors': { folder: 'diffusion_models', file: 'flux-2-klein-4b-fp8.safetensors' },
  'qwen_3_4b.safetensors': { folder: 'text_encoders', file: 'qwen_3_4b_fp8_mixed.safetensors' },
  // O leitor de texto do Mage-Flow é o Qwen3-VL 4B, o mesmo que o Agente já baixa em fp8 (8,9 GB a menos).
  'qwen3vl_4b_bf16.safetensors': { folder: 'text_encoders', file: 'qwen3vl_4b_fp8_scaled.safetensors' },
})

const HF = 'https://huggingface.co'
/**
 * Versão de um arquivo para a placa (Fase 3, testes de 2026-12-16 numa RTX 5070 Ti, mesma seed e mesmo pedido):
 * - fp4: NVFP4 só nas RTX 50, que calculam em 4 bits (nas outras o motor desfaz os pesos e perde a vantagem). Z-Image Turbo: 3,9 s
 *   e 11,2 GB de memória contra 5,7 s e 13,4 GB, e a imagem sai igual (rosto, texto da placa). SeedVR2 3B: 3,7 s e 3,8 GB contra
 *   4,3 s e 5,1 GB, detalhe igual. O FLUX.2 Klein em NVFP4 ficou de fora: na edição com texto, pôs a placa duas vezes, uma errada.
 * - small: o leitor de texto do Z-Image em 4 bits (3,5 GB em vez de 5,6) nas placas NVIDIA de até 8 GB; a imagem muda a composição
 *   como outra seed, sem perder qualidade. Fica fora das AMD até a prova numa delas.
 * - any: toda placa. O leitor de texto do vídeo Wan em int8 (1 GB menor que o fp8): na RX 9070 (2026-12-16, mesma seed) a mesma cena,
 *   o mesmo detalhe e o mesmo movimento, em 93 s contra 98 s.
 * O arquivo do fluxo continua sendo o nome que vale: a troca acontece no pedido, e só com a versão no disco (ou no download).
 * only: os fluxos em que a troca foi provada (o mesmo leitor de texto serve ao Editar, que não foi testado com o de 4 bits).
 */
export const CARD_FILES = /** @type {Record<string, { folder: string, file: string, url: string, card: 'fp4' | 'small' | 'any', only?: string[] }>} */ ({
  'z_image_turbo_int8_convrot.safetensors': { folder: 'diffusion_models', file: 'z_image_turbo_nvfp4.safetensors', url: `${HF}/Comfy-Org/Z-Image-Turbo/resolve/main/split_files/diffusion_models/z_image_turbo_nvfp4.safetensors`, card: 'fp4' },
  'seedvr2_3b_int8_convrot.safetensors': { folder: 'diffusion_models', file: 'seedvr2_3b_nvfp4.safetensors', url: `${HF}/Comfy-Org/SeedVR2/resolve/main/diffusion_models/seedvr2_3b_nvfp4.safetensors`, card: 'fp4' },
  'qwen_3_4b_fp8_mixed.safetensors': { folder: 'text_encoders', file: 'qwen_3_4b_fp4_mixed.safetensors', url: `${HF}/Comfy-Org/Z-Image-Turbo/resolve/main/split_files/text_encoders/qwen_3_4b_fp4_mixed.safetensors`, card: 'small', only: ['image_z_image_turbo_int8', 'image_z_image_turbo'] },
  'umt5_xxl_fp8_e4m3fn_scaled.safetensors': { folder: 'text_encoders', file: 'umt5_xxl_int8_convrot.safetensors', url: `${HF}/Comfy-Org/Wan_2.2_ComfyUI_Repackaged/resolve/main/split_files/text_encoders/umt5_xxl_int8_convrot.safetensors`, card: 'any', only: ['video_wan2_2_5B_ti2v'] },
})

/**
 * O que a placa aproveita: fp4 (RTX 50), small (NVIDIA de até 8 GB) e any (toda placa). Pelo nome que o motor dá à placa.
 * @param {string} gpu @param {number} vramGb @returns {('fp4' | 'small' | 'any')[]}
 */
export function cardKinds(gpu, vramGb) {
  const nvidia = /NVIDIA|GeForce|RTX/i.test(gpu)
  /** @type {('fp4' | 'small' | 'any')[]} */
  const kinds = []
  if (nvidia && /RTX\s*50\d0/i.test(gpu)) kinds.push('fp4')
  if (nvidia && vramGb > 0 && vramGb <= 8) kinds.push('small')
  kinds.push('any')
  return kinds
}

/**
 * Trocas que valem para esta placa: arquivo do fluxo -> versão da placa, só com a versão no disco.
 * @param {('fp4' | 'small' | 'any')[]} kinds @param {(folder: string, file: string) => boolean} has @param {string} [template] o fluxo (sem ele, só as trocas que valem em todo fluxo)
 * @returns {Record<string, string>}
 */
export function cardSwaps(kinds, has, template) {
  /** @type {Record<string, string>} */
  const out = {}
  for (const [file, v] of Object.entries(CARD_FILES)) if (cardFits(v, kinds, template) && has(v.folder, v.file)) out[file] = v.file
  return out
}

/**
 * O arquivo a baixar nesta placa: a versão dela, quando há uma; senão, o do fluxo.
 * @template {{ name: string, url: string, directory: string }} M @param {M} m @param {('fp4' | 'small' | 'any')[]} kinds @param {string} [template] @returns {M}
 */
export function forCard(m, kinds, template) {
  const v = CARD_FILES[m.name]
  return v && cardFits(v, kinds, template) ? { ...m, name: v.file, url: v.url } : m
}

/** A versão vale para esta placa e este fluxo. @param {{ card: 'fp4' | 'small' | 'any', only?: string[] }} v @param {('fp4' | 'small' | 'any')[]} kinds @param {string} [template] */
const cardFits = (v, kinds, template) => kinds.includes(v.card) && (!v.only || (!!template && v.only.includes(template)))

/**
 * Troca nomes de arquivo nas entradas de um pedido ao motor (o Ampliar monta o pedido sem fluxo pronto).
 * @param {Prompt} prompt @param {Record<string, string>} swaps @returns {Prompt}
 */
export function swapFiles(prompt, swaps) {
  if (!Object.keys(swaps).length) return prompt
  const out = structuredClone(prompt)
  for (const node of Object.values(out)) for (const [k, v] of Object.entries(node.inputs)) if (typeof v === 'string' && swaps[v]) node.inputs[k] = swaps[v]
  return out
}

/**
 * Fluxo pronto com dois caminhos, um desligado: com o arquivo do caminho ligado fora do PC e o do outro no disco (ele ou a versão
 * leve), liga o outro. O FLUX.2 Klein vem com o base ligado (7,7 GB, 20 passos) e o destilado desligado: o destilado é o do Editar,
 * em 4 passos.
 */
export const BRANCHES = /** @type {Record<string, { needs: string, folder: string, other: string, on: number[], off: number[] }>} */ ({
  image_flux2_klein_text_to_image: { needs: 'flux-2-klein-base-4b.safetensors', folder: 'diffusion_models', other: 'flux-2-klein-4b.safetensors', on: [77, 78], off: [75, 9] },
})

/**
 * O fluxo com o caminho que roda no PC (BRANCHES), ou como veio.
 * @template T @param {string} name @param {T} template @param {(folder: string, file: string) => boolean} has @returns {T}
 */
export function withBranch(name, template, has) {
  const b = BRANCHES[name]
  if (!b || !branchSkips(name, has).length) return template
  const out = structuredClone(template)
  for (const n of /** @type {any} */ (out).nodes ?? []) {
    if (b.on.includes(n.id)) n.mode = 0
    if (b.off.includes(n.id)) n.mode = 4
  }
  return out
}
/**
 * Arquivos que o fluxo deixa de usar porque roda pelo outro caminho (withBranch): não faltam, e não contam no tamanho.
 * @param {string} name @param {(folder: string, file: string) => boolean} has @returns {string[]}
 */
export function branchSkips(name, has) {
  const b = BRANCHES[name]
  if (!b || has(b.folder, b.needs)) return []
  const light = LIGHTER[b.other]
  return has(b.folder, b.other) || (light && has(light.folder, light.file)) ? [b.needs] : []
}
/**
 * Trocas de arquivo que valem agora: a inteira falta e a leve está no disco.
 * @param {(folder: string, file: string) => boolean} has @returns {Record<string, string>} arquivo do fluxo -> arquivo no disco
 */
export function lighterSwaps(has) {
  /** @type {Record<string, string>} */
  const out = {}
  for (const [full, light] of Object.entries(LIGHTER)) if (!has(light.folder, full) && has(light.folder, light.file)) out[full] = light.file
  return out
}

/**
 * O fluxo pronto (.json do editor) com os arquivos trocados nos campos dos nós. A lista de downloads do fluxo fica como veio:
 * o endereço de cada arquivo é o da versão inteira.
 * @template T @param {T} template @param {Record<string, string>} swaps @returns {T}
 */
export function withLighter(template, swaps) {
  if (!Object.keys(swaps).length) return template
  const out = structuredClone(template)
  const nodes = [.../** @type {any} */ (out).nodes ?? [], .../** @type {any} */ (out).definitions?.subgraphs?.flatMap((/** @type {any} */ s) => s.nodes ?? []) ?? []]
  for (const n of nodes) if (Array.isArray(n.widgets_values)) n.widgets_values = n.widgets_values.map((/** @type {unknown} */ v) => (typeof v === 'string' && swaps[v] ? swaps[v] : v))
  return out
}

/**
 * O MOSS Image traz ligados, do lado de fora do subgrafo, um texto negativo e a guia de pular camadas (SLG). A aba Imagem sempre o usou
 * sem os dois. shortcut: fica assim até o eval:image comparar; se a nota não cair com eles, esta função sai.
 * @template T @param {string} name @param {T} template @returns {T}
 */
export function asMeasured(name, template) {
  if (name !== 'image_moss_image_t2i') return template
  const out = structuredClone(template)
  const { nodes = [], definitions } = /** @type {any} */ (out)
  for (const n of nodes) {
    if (!definitions?.subgraphs?.some((/** @type {any} */ s) => s.id === n.type)) continue
    delete n.widgets_values
    delete n.widgets_values_named
  }
  return out
}

/**
 * O fluxo pronto como roda neste PC: o caminho que tem arquivo (withBranch), a versão da placa (cardSwaps) e a versão leve que outra
 * ferramenta já baixou (lighterSwaps). O app e o eval:image montam o pedido por aqui, para medir o mesmo que a pessoa usa.
 * @template T @param {string} name @param {T} template @param {(folder: string, file: string) => boolean} has
 * @param {('fp4' | 'small' | 'any')[]} kinds @returns {T}
 */
export const readyTemplate = (name, template, has, kinds) => withLighter(withBranch(name, asMeasured(name, template), has), { ...cardSwaps(kinds, has, name), ...lighterSwaps(has) })

export const isLink =(/** @type {unknown} */ v) => Array.isArray(v) && v.length === 2 && typeof v[0] === 'string'

/**
 * Nó de texto que alimenta uma entrada de condicionamento, subindo pelas ligações de CONDITIONING.
 * @param {Prompt} prompt @param {Catalog} catalog @param {unknown} start
 */
export function textNode(prompt, catalog, start) {
  const queue = isLink(start) ? [/** @type {[string, number]} */ (start)[0]] : []
  const seen = new Set()
  while (queue.length) {
    const id = /** @type {string} */ (queue.shift())
    if (seen.has(id) || !prompt[id]) continue
    seen.add(id)
    const node = prompt[id]
    // Nó de texto: "text" (CLIPTextEncode), "prompt" (codificadores de edição, como o do Qwen) ou os dois campos do Flux 1.
    if ('text' in node.inputs || 'prompt' in node.inputs || typeof node.inputs.t5xxl === 'string') return node
    for (const v of Object.values(node.inputs)) {
      if (!isLink(v)) continue
      const [from, slot] = /** @type {[string, number]} */ (v)
      const out = catalog[prompt[from]?.class_type]?.outputs[slot]?.type
      if (out === 'CONDITIONING' || out === 'GUIDER') queue.push(from)
    }
  }
  return null
}

/**
 * O amostrador do fluxo e as entradas de condicionamento positivo e negativo dele. Com CFG 1 (os destilados) o motor nem calcula o
 * negativo, então ele não conta como texto que a pessoa possa escrever. @param {Prompt} prompt
 */
export function samplerOf(prompt) {
  const samplers = Object.values(prompt).filter(n => n.class_type === 'KSampler' || n.class_type === 'SamplerCustomAdvanced')
  if (samplers.length !== 1) return null
  const s = samplers[0]
  const negativeOf = (/** @type {Record<string, unknown>} */ inputs) => ((isLink(inputs.cfg) ? prompt[/** @type {[string, number]} */ (inputs.cfg)[0]]?.inputs.value : inputs.cfg) === 1 ? undefined : inputs.negative)
  if (s.class_type === 'KSampler') return { positive: s.inputs.positive, negative: negativeOf(s.inputs), latent: s.inputs.latent_image }
  // SamplerCustomAdvanced: o texto chega pelo guia (CFGGuider tem positivo e negativo; BasicGuider só condicionamento).
  const guider = isLink(s.inputs.guider) ? prompt[/** @type {[string, number]} */ (s.inputs.guider)[0]] : null
  if (!guider) return null
  return { positive: guider.inputs.positive ?? guider.inputs.conditioning, negative: negativeOf(guider.inputs), latent: s.inputs.latent_image }
}

/** O nó que entrega o modelo ao amostrador: o KSampler, ou o guia do SamplerCustomAdvanced. @param {Prompt} prompt */
export function samplerModel(prompt) {
  const samplers = Object.values(prompt).filter(n => n.class_type === 'KSampler' || n.class_type === 'SamplerCustomAdvanced')
  if (samplers.length !== 1) return null
  const [s] = samplers
  const node = s.class_type === 'KSampler' ? s : isLink(s.inputs.guider) ? prompt[/** @type {[string, number]} */ (s.inputs.guider)[0]] : null
  return node && isLink(node.inputs.model) ? node : null
}

/** Chave que manda a descrição para um modelo de texto reescrever; o lado on_false é o texto como foi escrito. @param {Prompt} prompt @param {any} n */
export const isRewrite = (prompt, n) => n?.class_type === 'ComfySwitchNode' && isLink(n.inputs.on_true) && !!prompt[n.inputs.on_true[0]]?.class_type.startsWith('TextGenerate')

/**
 * Põe um valor num campo; se o campo vem ligado a um nó de valor (PrimitiveInt, PrimitiveStringMultiline...), muda o valor lá.
 * Texto montado por StringConcatenate: o texto do usuário é a segunda parte (a primeira é a instrução fixa do modelo).
 * cut: se a origem calcula o valor (ResolutionSelector), a ligação é trocada pelo valor fixo.
 * @param {Prompt} prompt @param {Record<string, unknown>} inputs @param {string} key @param {unknown} value @param {boolean} [cut]
 * @returns {boolean}
 */
export function put(prompt, inputs, key, value, cut = false) {
  const v = inputs[key]
  if (!isLink(v)) return (inputs[key] = value), true
  const src = prompt[/** @type {[string, number]} */ (v)[0]]
  if (src && 'value' in src.inputs) return put(prompt, src.inputs, 'value', value, cut)
  if (src?.class_type === 'StringConcatenate') return put(prompt, src.inputs, 'string_b', value, cut)
  if (cut) return (inputs[key] = value), true
  if (isRewrite(prompt, src)) return put(prompt, src.inputs, 'on_false', value)
  return false
}

/**
 * Texto de um nó de texto (CLIPTextEncode, ou o do Flux 1, que tem dois campos). Fluxo que reescreve a descrição com outro
 * modelo antes de gerar: essa etapa é pulada (cut) e vale o que o usuário escreveu.
 * @param {Prompt} prompt @param {any} node @param {string} text
 */
const putText = (prompt, node, text) => (('text' in node.inputs ? ['text'] : 'prompt' in node.inputs ? ['prompt'] : ['clip_l', 't5xxl']).forEach(k => put(prompt, node.inputs, k, text, true)))

/** Só o que leva às imagens salvas: prévias e etapas puladas (e os modelos delas) não rodam. from: os nós de saída, quando não são elas. @param {Prompt} prompt @param {string[]} [from] @returns {Prompt} */
export function prune(prompt, from = Object.keys(prompt).filter(id => prompt[id].class_type.startsWith('SaveImage'))) {
  const keep = new Set()
  const queue = [...from]
  if (!queue.length) return prompt
  while (queue.length) {
    const id = /** @type {string} */ (queue.pop())
    if (keep.has(id) || !prompt[id]) continue
    keep.add(id)
    for (const v of Object.values(prompt[id].inputs)) if (isLink(v)) queue.push(/** @type {[string, number]} */ (v)[0])
  }
  return Object.fromEntries(Object.entries(prompt).filter(([id]) => keep.has(id)))
}

/**
 * Dos modelos de um fluxo, só os que o pedido da aba Imagem usa de fato.
 * @template {{ name: string }} T
 * @param {Prompt} prompt @param {T[]} models @returns {T[]}
 */
export function usedModels(prompt, models) {
  const used = new Set(Object.values(prompt).flatMap(n => Object.values(n.inputs)).filter(v => typeof v === 'string').map(v => v.split(/[\\/]/).pop()))
  return models.filter(m => used.has(m.name))
}

/**
 * Troca valores fixos (não ligados) de um campo em todos os nós.
 * @param {Prompt} prompt @param {string[]} names @param {unknown} value @returns {number} quantos trocou
 */
function setAll(prompt, names, value) {
  let n = 0
  for (const node of Object.values(prompt)) {
    for (const k of names) if (k in node.inputs && !isLink(node.inputs[k])) (node.inputs[k] = value), n++
  }
  return n
}

/**
 * @typedef {{ prompt: string, negative?: string, width: number, height: number, batch: number, seed: number,
 *   image?: string | null, strength?: number }} ImageParams
 */

/**
 * Ajusta um pedido de imagem já montado (fluxo pronto ou checkpoint): texto, tamanho, lote, seed e imagem de entrada.
 * Imagem de entrada: ela é redimensionada, vira latente pelo próprio VAE do modelo e a força vira o "denoise".
 * @param {Prompt} prompt @param {Catalog} catalog @param {ImageParams} p
 * @returns {{ prompt: Prompt, negative: boolean }}
 */
export function adjustImage(prompt, catalog, p) {
  const s = samplerOf(prompt)
  const positive = s && textNode(prompt, catalog, s.positive)
  const simple = tr('This model does not work in simple mode. Open its workflow in the Workflow tab.')
  if (!positive) throw new Error(simple)
  putText(prompt, positive, p.prompt)
  // Negativo só quando é um texto próprio (alguns modelos zeram o positivo em vez de usar texto negativo).
  const negative = textNode(prompt, catalog, s.negative)
  const hasNegative = !!negative && negative !== positive
  if (hasNegative && p.negative?.trim()) putText(prompt, negative, p.negative)

  let latents = Object.entries(prompt).filter(([, n]) => n.class_type.startsWith('Empty') && 'batch_size' in n.inputs && 'width' in n.inputs)
  // Mage-Flow: o próprio nó de texto entrega o latente, com largura, altura e lote (TextEncodeMageFlowEdit).
  if (!latents.length && isLink(s.latent)) {
    const id = String(/** @type {[string, number]} */ (s.latent)[0])
    if (prompt[id] && 'batch_size' in prompt[id].inputs && 'width' in prompt[id].inputs) latents = [[id, prompt[id]]]
  }
  if (latents.length !== 1) throw new Error(simple)
  const [latentId, latent] = latents[0]
  // Tamanho em todo nó que o usa (latente, agendadores que dependem da resolução).
  for (const node of Object.values(prompt)) {
    if ('width' in node.inputs && 'height' in node.inputs && node.class_type !== 'ImageScale') {
      put(prompt, node.inputs, 'width', p.width, true)
      put(prompt, node.inputs, 'height', p.height, true)
    }
  }
  put(prompt, latent.inputs, 'batch_size', p.batch, true)
  setAll(prompt, ['seed', 'noise_seed'], p.seed)
  for (const node of Object.values(prompt)) if (node.class_type.startsWith('SaveImage')) node.inputs.filename_prefix = 'Frames'

  // O latente sai do nó de texto: tirá-lo para pôr a imagem levaria o texto junto.
  if (p.image && latent === positive) throw new Error(tr('This model does not accept an input image in simple mode.'))
  if (p.image) {
    const decode = Object.values(prompt).find(n => n.class_type === 'VAEDecode' && isLink(n.inputs.vae))
    const strength = Math.min(1, Math.max(0.05, p.strength ?? 0.6))
    if (!decode || !setAll(prompt, ['denoise'], strength)) throw new Error(tr('This model does not accept an input image in simple mode.'))
    prompt.frames_in = { class_type: 'LoadImage', inputs: { image: p.image } }
    prompt.frames_scale = { class_type: 'ImageScale', inputs: { image: ['frames_in', 0], upscale_method: 'lanczos', width: p.width, height: p.height, crop: 'center' } }
    prompt.frames_enc = { class_type: 'VAEEncode', inputs: { pixels: ['frames_scale', 0], vae: decode.inputs.vae } }
    let source = ['frames_enc', 0]
    if (p.batch > 1) {
      prompt.frames_batch = { class_type: 'RepeatLatentBatch', inputs: { samples: source, amount: p.batch } }
      source = ['frames_batch', 0]
    }
    // Quem lia o latente vazio passa a ler a imagem codificada.
    for (const node of Object.values(prompt)) {
      for (const [k, v] of Object.entries(node.inputs)) if (isLink(v) && /** @type {any[]} */ (v)[0] === latentId) node.inputs[k] = source
    }
    delete prompt[latentId]
  }
  return { prompt: prune(prompt), negative: hasNegative }
}

/**
 * Monta o pedido de imagem a partir de um fluxo pronto.
 * @param {any} template fluxo pronto (.json do editor) @param {Record<string, any>} objectInfo @param {ImageParams} p
 */
export function imagePrompt(template, objectInfo, p) {
  const catalog = parseCatalog(objectInfo)
  const { nodes, edges } = importFlow(template, catalog)
  const { prompt, errors } = toPrompt(nodes, edges, catalog)
  if (Object.keys(errors).length) throw new Error(tr("This model's workflow does not open: {0}", Object.values(errors)[0]))
  const out = adjustImage(prompt, catalog, p)
  // Passos do fluxo (fixos ou vindos de um nó de valor); 0 quando o fluxo calcula (a tela não mostra).
  const resolve = (/** @type {unknown} */ v) => (isLink(v) ? out.prompt[/** @type {[string, number]} */ (v)[0]]?.inputs.value : v)
  const steps = Object.values(out.prompt).map(n => resolve(n.inputs.steps)).find(v => typeof v === 'number')
  return { ...out, steps: Number(steps ?? 0) }
}

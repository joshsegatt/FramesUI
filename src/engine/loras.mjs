// @ts-check
// LoRAs nos modelos atuais: várias ao mesmo tempo, em qualquer pedido com um só modelo de difusão (abas Imagem e Vídeo e Modo App).
// O motor aplica a LoRA sobre o peso desfeito e guarda de volta (convert_weight/set_weight nos pesos compactos), então ela vale nas
// versões int8, fp8 e NVFP4. LoRA de outro modelo não dá erro no motor: ele ignora em silêncio, e a imagem sai como se ela não
// existisse. Por isso o app confere antes pela forma das camadas (loraFit) e avisa na tela, sem bloquear.
import { closeSync, openSync, readSync } from 'node:fs'
import { loraStrength } from './client.mjs'

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */
/** @typedef {{ name: string, strength: number }} Lora */
/** @typedef {Record<string, { dtype: string, shape: number[] }>} Tensors */
/** @typedef {'fits' | 'other' | 'unknown'} Fit */

export const MAX_LORAS = 8

/**
 * As LoRAs de um pedido, conferidas: a lista nova ou a única de antes (resultado antigo do Histórico e agentes mandam `lora`).
 * Repetida conta uma vez, com a última força.
 * @param {any} input @returns {Lora[]}
 */
export function lorasOf(input) {
  const list = Array.isArray(input?.loras) ? input.loras : input?.lora ? [input.lora] : []
  /** @type {Map<string, number>} */
  const out = new Map()
  for (const l of list) if (l?.name) out.set(String(l.name), loraStrength(l.strength))
  return [...out].slice(0, MAX_LORAS).map(([name, strength]) => ({ name, strength }))
}

// Nós que abrem o modelo de difusão e o de texto, com a saída de cada um.
const MODEL_LOADERS = /** @type {Record<string, string>} */ ({ UNETLoader: 'unet_name', CheckpointLoaderSimple: 'ckpt_name' })
const isLink = (/** @type {unknown} */ v) => Array.isArray(v) && v.length === 2 && typeof v[0] === 'string'
/** Os campos que leem uma saída. @param {Prompt} prompt @param {string} id @param {number} slot */
const readers = (prompt, id, slot) =>
  Object.values(prompt).flatMap(n => Object.entries(n.inputs).filter(([, v]) => isLink(v) && String(/** @type {any[]} */ (v)[0]) === id && /** @type {any[]} */ (v)[1] === slot).map(([key]) => ({ inputs: n.inputs, key })))

/**
 * O modelo de difusão que recebe as LoRAs: null sem nenhum ou com mais de um (o Wan 14B troca de modelo no meio, e cada metade
 * tem a sua LoRA: aí, só nos nós).
 * @param {Prompt} prompt @returns {{ id: string, folder: 'checkpoints' | 'diffusion_models', file: string } | null}
 */
export function loraTarget(prompt) {
  const found = Object.entries(prompt).filter(([id, n]) => typeof n.inputs[MODEL_LOADERS[n.class_type]] === 'string' && readers(prompt, id, 0).length)
  if (found.length !== 1) return null
  const [id, node] = found[0]
  return { id, folder: node.class_type === 'UNETLoader' ? 'diffusion_models' : 'checkpoints', file: String(node.inputs[MODEL_LOADERS[node.class_type]]) }
}

/**
 * Põe as LoRAs em fila entre o modelo e quem o lê. O texto só passa por elas no checkpoint (como sempre) ou quando a LoRA mexe no
 * modelo de texto (`text`): nos outros, trocar a força faria o motor ler a descrição de novo à toa.
 * @param {Prompt} prompt @param {(Lora & { text?: boolean })[]} loras @returns {boolean} false quando o pedido não aceita LoRA
 */
export function addLoras(prompt, loras) {
  if (!loras.length) return true
  const target = loraTarget(prompt)
  if (!target) return false
  const checkpoint = target.folder === 'checkpoints'
  const clips = checkpoint && readers(prompt, target.id, 1).length ? [[target.id, 1]] : Object.keys(prompt).filter(id => /^(Dual|Triple)?CLIPLoader$/.test(prompt[id].class_type)).map(id => [id, 0])
  const clip = clips.length === 1 ? clips[0] : null
  const models = readers(prompt, target.id, 0)
  const texts = clip ? readers(prompt, String(clip[0]), Number(clip[1])) : []
  /** @type {unknown[]} */
  let model = [target.id, 0]
  /** @type {unknown[] | null} */
  let text = clip
  loras.forEach((l, i) => {
    const id = `frames_lora${i + 1}`
    if (text && (checkpoint || l.text)) {
      prompt[id] = { class_type: 'LoraLoader', inputs: { model, clip: text, lora_name: l.name, strength_model: l.strength, strength_clip: l.strength } }
      text = [id, 1]
    } else prompt[id] = { class_type: 'LoraLoaderModelOnly', inputs: { model, lora_name: l.name, strength_model: l.strength } }
    model = [id, 0]
  })
  for (const r of models) r.inputs[r.key] = model
  for (const r of texts) r.inputs[r.key] = text
  return true
}

/**
 * O cabeçalho de um .safetensors (nomes e formas, sem os pesos); null se não for um inteiro.
 * @param {string} file @returns {{ tensors: Tensors, meta: Record<string, string> } | null}
 */
export function readTensors(file) {
  if (!/\.safetensors$/i.test(file)) return null
  let fd
  try {
    fd = openSync(file, 'r')
    const head = Buffer.alloc(8)
    if (readSync(fd, head, 0, 8, 0) < 8) return null
    const len = Number(head.readBigUInt64LE(0))
    if (len < 2 || len > 100 * 2 ** 20) return null
    const json = Buffer.alloc(len)
    if (readSync(fd, json, 0, len, 8) < len) return null
    const { __metadata__: meta = {}, ...tensors } = JSON.parse(json.toString('utf8'))
    return { tensors, meta }
  } catch {
    return null
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}

// Chaves do modelo de texto numa LoRA (lora_te1_, text_encoder., te_...).
const TEXT_KEY = /^(lora_te\d*_|te\d*[._]|text_encoders?[._]|text_encoder_2[._]|clip_[lg][._]|conditioner\.)/
const DOWN = /[._](lora_down|lora_A|lora\.down)(\.default)?\.weight$/

/** O maior número de bloco nas chaves ("layers.29.", "layers_29_"). @param {string[]} keys */
const lastBlock = keys => keys.reduce((top, k) => Math.max(top, ...[...k.matchAll(/(?<=^|[._])\d+(?=[._])/g)].map(m => Number(m[0]))), -1)
/**
 * O desenho do modelo, no que os nomes têm em comum entre programas de treino: quantos blocos, os "single" do Flux à parte, e se a
 * atenção é uma por bloco ou duas (própria e cruzada: Wan, SDXL, LTX). Separa modelos da mesma largura (FLUX, Mage-Flow, Qwen e
 * Wan 5B têm 3072). dual é null quando as chaves não falam de atenção.
 * @param {string[]} keys
 */
const layoutOf = keys => ({
  last: lastBlock(keys.filter(k => !/single/.test(k))),
  single: lastBlock(keys.filter(k => /single/.test(k))),
  dual: keys.some(k => /(self|cross)_attn|attn[12](?!\d)/.test(k)) ? true : keys.some(k => /attn|attention/.test(k)) ? false : null,
})

/**
 * O que uma LoRA mexe: entrada e saída de cada camada do modelo de difusão, o desenho e se ela mexe no modelo de texto.
 * @param {Tensors} tensors
 */
export function loraShapes(tensors) {
  const keys = Object.keys(tensors)
  const text = keys.some(k => TEXT_KEY.test(k))
  const downs = keys.filter(k => DOWN.test(k) && !TEXT_KEY.test(k))
  /** @type {[number, number][]} */
  const layers = []
  for (const k of downs) {
    const up = tensors[k.replace(/lora_down/, 'lora_up').replace(/lora_A/, 'lora_B').replace(/lora\.down/, 'lora.up')]
    if (up && up.shape.length >= 2 && tensors[k].shape.length >= 2) layers.push([tensors[k].shape[1], up.shape[0]])
  }
  return { layers, ...layoutOf(downs), text }
}

/**
 * As camadas de um modelo: "entrada>saída" de cada peso, contando os pedaços que as LoRAs endereçam separados quando o arquivo junta
 * (consulta, chave e valor num peso só; no Flux, também o MLP).
 * @param {Tensors} tensors
 */
export function modelShapes(tensors) {
  const all = Object.keys(tensors)
  const inner = all.filter(k => k.startsWith('model.diffusion_model.'))
  const keys = (inner.length ? inner : all).filter(k => k.endsWith('.weight') && tensors[k].shape.length >= 2)
  /** @type {Set<string>} */
  const layers = new Set()
  for (const k of keys) {
    const [out, width] = tensors[k].shape
    // Peso de 4 bits: dois valores por byte, então a entrada guardada tem metade da largura.
    for (const w of tensors[k].dtype === 'U8' ? [width, width * 2] : [width]) {
      layers.add(`${w}>${out}`)
      if (out % 3 === 0) layers.add(`${w}>${out / 3}`)
      if (/linear1\.weight$/.test(k)) for (const o of [w, out - 3 * w]) layers.add(`${w}>${o}`)
    }
  }
  return { layers, ...layoutOf(keys) }
}

/**
 * A LoRA é deste modelo? Pela forma das camadas, sem depender dos nomes, que mudam com o programa de treino: "fits" quando quase
 * todas existem no modelo, "other" quando faltam muitas ou o desenho é outro (layoutOf), "unknown" quando não dá para dizer.
 * @param {ReturnType<typeof loraShapes>} lora @param {ReturnType<typeof modelShapes>} model @returns {Fit}
 */
export function loraFit(lora, model) {
  if (!lora.layers.length || !model.layers.size) return 'unknown'
  if (lora.last > model.last || lora.single > model.single) return 'other'
  if (lora.dual !== null && model.dual !== null && lora.dual !== model.dual) return 'other'
  const share = lora.layers.filter(([w, o]) => model.layers.has(`${w}>${o}`)).length / lora.layers.length
  return share >= 0.9 ? 'fits' : share < 0.8 ? 'other' : 'unknown'
}

/** A palavra de ativação que quem treinou escreveu no arquivo (padrão modelspec); vazio quando não há. @param {Record<string, string>} meta */
export const triggerOf = meta => String(meta?.['modelspec.trigger_phrase'] ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)

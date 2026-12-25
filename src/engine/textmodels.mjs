// @ts-check
// Modelos de texto por nível de PC (Ajustes > Desempenho): os que a pessoa pode baixar e escolher, o que cada um faz no app e qual o
// "Automático" usa. Só entra modelo medido na função: o Carrossel pelas notas às cegas e pelo eval:carousel, o Agente pelo eval:agent
// (meta 85%), o Diretor pelo eval:director. Medidas de 2026-12-22 numa RTX 5070 Ti (uma rodada, mesma seed):
// - Gemma 4 E4B: Agente 98%, Carrossel 18 de 18 planos, texto 3,22 de 5; o Qwen3-VL 4B fez 91% no Agente. No Diretor, 69% dos
//   roteiros contra 100% do Qwen3-VL 4B (JSON quebrado, falta de lugares e planos): fica fora dele.
// - Gemma 4 E2B: escreve quase como o E4B, mas planeja 82% no Agente, abaixo da meta: fica fora dele.
// - Recusados: Gemma 4 12B, Nemotron Bolt E4B, Marketing Voice 9B, SenseNova U1.6, Z-Image-Engineer V6 (piores que os daqui) e o
//   Qwen3.8 27B no Agente e no Carrossel (empata com o E4B em quase o dobro do tamanho).
import path from 'node:path'
import { BRAIN_INFO, BRAINS, EYES } from './agent.mjs'

const HF = 'https://huggingface.co'
/** @typedef {'agent' | 'carousel' | 'director'} Use */
/**
 * file, url e size: o arquivo em text_encoders (url null: ainda sem endereço público no formato do motor, então só aparece para quem
 * tem o arquivo). minVram: a placa a partir da qual o Automático o usa.
 * @typedef {{ id: string, label: string, file: string, type: string, url: string | null, size: number, minVram: number, uses: Use[] }} TextModel
 */

/** Quem escreve os textos (Agente, Carrossel e Studio), do mais leve ao mais pesado. @type {TextModel[]} */
export const TEXT_MODELS = [
  { id: 'gemma-e2b', label: 'Gemma 4 E2B', file: 'gemma4_e2b_it_int8_convrot.safetensors', type: 'stable_diffusion', url: `${HF}/Comfy-Org/gemma-4/resolve/main/text_encoders/gemma4_e2b_it_int8_convrot.safetensors`, size: 5_199_997_904, minVram: 0, uses: ['carousel'] },
  { id: 'qwen3vl-4b', label: 'Qwen3-VL 4B', file: 'qwen3vl_4b_fp8_scaled.safetensors', type: 'krea2', url: `${HF}/Comfy-Org/Krea-2/resolve/main/text_encoders/qwen3vl_4b_fp8_scaled.safetensors`, size: 5_242_467_968, minVram: 0, uses: ['agent', 'carousel', 'director'] },
  { id: 'gemma-e4b', label: 'Gemma 4 E4B', file: 'gemma4_e4b_it_int8_convrot.safetensors', type: 'stable_diffusion', url: `${HF}/Comfy-Org/gemma-4/resolve/main/text_encoders/gemma4_e4b_it_int8_convrot.safetensors`, size: 8_090_965_702, minVram: 12, uses: ['agent', 'carousel'] },
  // Só o roteiro (eval:director de 2026-12-25, 13 ideias em 7 idiomas, com a direção forte): 13 de 13, com a soma dos segundos certa e a
  // história inteira, 21 s cada. O Qwen3-VL 8B também fez 13 de 13, mas repete o plano e perde o fio; o 4B, 11 a 13 de 13.
  { id: 'qwen38-27b', label: 'Qwen3.8 27B', file: 'qwen3.8_27b_wxa8_gptq.safetensors', type: 'stable_diffusion', url: `${HF}/Comfy-Org/Qwen3.8-27B/resolve/main/text_encoders/qwen3.8_27b_wxa8_gptq.safetensors`, size: 14_615_851_532, minVram: 16, uses: ['director'] },
]

/** Quem reescreve o pedido de imagem (Melhorar o prompt), além do modelo da tradução. @type {TextModel[]} */
export const PROMPT_MODELS = [
  { id: 'flux3-upsampler', label: 'FLUX 3 Prompt Upsampler', file: 'flux3_prompt_upsampler_w4a8.safetensors', type: 'stable_diffusion', url: null, size: 6_461_382_724, minVram: 12, uses: [] },
]

/**
 * Quem confere os quadros do Studio, além dos de EYES. Medido em 2026-12-23 (eval:director --only gold): o Gemma 4 12B acha gente, mão
 * ou arma a mais em 22 de 24 quadros ruins e aceita 35 de 37 certos; o Qwen3-VL 8B, 11 de 24 e 33 de 37. No lugar e no personagem ele
 * também passa (94% e 85% pegos, 100% e 94% aceitos). Para escrever, continua recusado. @type {TextModel[]}
 */
export const EYE_MODELS = [
  { id: 'gemma-12b', label: 'Gemma 4 12B', file: 'gemma4_12b_int8_convrot.safetensors', type: 'stable_diffusion', url: `${HF}/Comfy-Org/gemma-4/resolve/main/text_encoders/gemma4_12b_int8_convrot.safetensors`, size: 12_055_234_634, minVram: 16, uses: [] },
]
/** @type {[string, string][]} */
export const FILM_EYES = [...EYE_MODELS.map(m => /** @type {[string, string]} */ ([m.file, m.type])), ...EYES]

/** Valores de textModel e promptModel nos ajustes. 'text': o mesmo modelo da tradução, como antes. */
export const TEXT_CHOICES = ['auto', ...TEXT_MODELS.map(m => m.id)]
export const PROMPT_CHOICES = ['auto', 'text', ...PROMPT_MODELS.map(m => m.id)]

/** Nome de um destes downloads no canal frames:download ('text:<id>'), e o modelo dele. @param {string} name */
export const textDownload = name => (name.startsWith('text:') ? [...TEXT_MODELS, ...PROMPT_MODELS, ...EYE_MODELS].find(m => `text:${m.id}` === name && m.url) : undefined)

/**
 * Os modelos de uma função, na ordem em que o Automático os procura. O Diretor começa pelo Qwen3.8 27B. O Carrossel aceita o E2B logo depois do E4B; o Diretor não usa o
 * E4B (e não fica sem modelo: o Klein, que ele exige, traz o leitor Qwen3 4B).
 * @param {Use} use @returns {[string, string][]}
 */
export function brainsFor(use) {
  const [light, , heavy, script] = TEXT_MODELS
  if (use === 'director') return [[script.file, script.type], ...BRAINS.filter(([file]) => file !== heavy.file)]
  if (use !== 'carousel') return BRAINS
  const at = BRAINS.findIndex(([file]) => file === heavy.file) + 1
  return [...BRAINS.slice(0, at), [light.file, light.type], ...BRAINS.slice(at)]
}

/**
 * O modelo que vale agora: o escolhido em Ajustes, se está no PC e foi medido nesta função (a escolha da pessoa passa por cima da
 * placa); senão, o primeiro da lista que cabe na placa; sem nenhum que caiba, o primeiro instalado.
 * @param {[string, string][]} list @param {string[]} have nomes como o motor lista @param {number} vram 0: placa ainda desconhecida
 * @param {string} [chosen] arquivo escolhido
 * @returns {{ name: string, type: string, label: string, sees: boolean } | null}
 */
export function pickBrain(list, have, vram, chosen) {
  const found = list.flatMap(([file, type]) => {
    const name = have.find(f => path.basename(f) === file)
    return name ? [{ file, name, type, info: BRAIN_INFO[file] }] : []
  })
  const pick = found.find(b => b.file === chosen) ?? found.find(b => !b.info?.minVram || !vram || vram >= b.info.minVram) ?? found[0]
  return pick ? { name: pick.name, type: pick.type, label: pick.info?.label ?? pick.file, sees: !!pick.info?.sees } : null
}

/**
 * Quem olha os quadros do Studio. sharp: gente, personagem e lugar; usual: produto e quem sai de cena, medidos só com os de EYES.
 * Um não depende do outro: com o Gemma 4 12B e sem nenhum Qwen3-VL, sharp confere e usual é null (antes nada era conferido, calado).
 * @param {string[]} have @param {number} vram
 */
export function studioEyes(have, vram) {
  const [sharp, usual] = [FILM_EYES, EYES].map(list => pickBrain(list, have, vram))
  return { sharp: sharp?.sees ? sharp : null, usual: usual?.sees ? usual : null }
}

/** O arquivo escolhido em Ajustes para uma função, ou undefined (automático, ou não medido nela). @param {string} choice @param {Use} use */
export const chosenFile = (choice, use) => TEXT_MODELS.find(m => m.id === choice && m.uses.includes(use))?.file

/**
 * Quem reescreve o pedido de imagem: o Upsampler (escolhido, ou no automático com placa para ele) ou null (o modelo da tradução).
 * @param {string} choice @param {string[]} have @param {number} vram @returns {{ name: string, type: string, label: string } | null}
 */
export function promptModelNow(choice, have, vram) {
  if (choice === 'text') return null
  for (const m of PROMPT_MODELS) {
    const name = have.find(f => path.basename(f) === m.file)
    if (name && (choice === m.id || (choice === 'auto' && (!vram || vram >= m.minVram)))) return { name, type: m.type, label: m.label }
  }
  return null
}

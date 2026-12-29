// @ts-check
// Para que serve cada arquivo de modelo, na página Modelos: vem dos fluxos prontos que usam o arquivo (o objetivo de cada um,
// o mesmo da galeria), e, sem fluxo, da pasta em que ele está. Nada inventado: um arquivo que ninguém usa e que a pasta não
// explica fica em "other".

import path from 'node:path'

/** @typedef {'create' | 'edit' | 'video' | 'tools' | 'other'} Objective */

/** Desempate quando os fluxos que usam o arquivo se dividem: o que o modelo faz de mais próprio vem antes. @type {Objective[]} */
const ORDER = ['video', 'create', 'edit', 'tools', 'other']

/** Pastas que só têm ferramenta (ampliar, recortar, controlar, medir), use ou não um fluxo da lista. clip_vision não: é peça de
 * outro modelo (o leitor de imagem do Wan e do Redux) e fica em Componentes. */
export const TOOL_FOLDERS = ['upscale_models', 'controlnet', 'model_patches', 'background_removal', 'geometry_estimation', 'detection', 'frame_interpolation', 'optical_flow']

/**
 * O objetivo de um arquivo: o mais comum entre os fluxos que o usam; empate, pela ordem de ORDER. Sem fluxo: checkpoint cria
 * imagem (a aba Imagem usa checkpoints soltos), pasta de ferramenta é ferramenta e o resto é "other".
 * @param {string} folder @param {Objective[]} objectives dos fluxos que usam o arquivo
 * @returns {Objective}
 */
export function fileObjective(folder, objectives) {
  if (TOOL_FOLDERS.includes(folder)) return 'tools'
  if (objectives.length) {
    /** @type {Record<string, number>} */
    const count = {}
    for (const o of objectives) count[o] = (count[o] ?? 0) + 1
    const most = Math.max(...Object.values(count))
    return /** @type {Objective} */ (ORDER.find(o => count[o] === most) ?? 'other')
  }
  return folder === 'checkpoints' ? 'create' : 'other'
}

/**
 * Pastas de outras instalações para uma pasta de modelo, lidas do extra_model_paths.yaml (formato do motor).
 * Lê "base_path" e "pasta: caminho" de cada seção, numa linha só ou em lista com "|" (um caminho por linha, mais recuado que a pasta).
 * @param {string} yaml texto do arquivo @param {string} folder @returns {string[]}
 */
export function extraModelDirs(yaml, folder) {
  /** @type {string[]} */
  const dirs = []
  let base = ''
  /** A lista aberta: o recuo da pasta e se é a que se procura. @type {{ indent: number, wanted: boolean } | null} */
  let block = null
  for (const line of yaml.split(/\r?\n/)) {
    if (block) {
      if (!line.trim()) continue
      if (line.search(/\S/) > block.indent) {
        if (block.wanted && base) dirs.push(path.resolve(base, line.trim()))
        continue
      }
      block = null
    }
    const m = /^\s+([\w-]+):\s*(.+?)\s*$/.exec(line)
    if (!m) continue
    if (/^[|>]/.test(m[2])) {
      block = { indent: line.search(/\S/), wanted: m[1] === folder }
      continue
    }
    if (m[1] === 'base_path') base = m[2].replace(/^(['"])(.*)\1$/, '$2').replaceAll("''", "'")
    else if (m[1] === folder && base) dirs.push(path.resolve(base, m[2]))
  }
  return dirs
}

// @ts-check
// Fluxos prontos que vêm com o motor: nome curto do modelo, objetivo, resumo, os modelos que cada um pede e o nome do app no
// lugar do nome do motor. Tudo puro: quem lê os arquivos e monta a lista é o processo principal (loadTemplates em main.mjs).

/** @typedef {{ name: string, url: string, directory: string }} ModelFile */
/** @typedef {'create' | 'edit' | 'video' | 'tools' | 'other'} Objective */

/** O usuário não vê o nome do motor: nos textos que vêm dele, o nome é FramesUI. @param {unknown} s */
export const rebrand = s => String(s ?? '').replace(/ComfyUI/g, 'FramesUI')

/**
 * Nome curto do modelo, igual em todo idioma: o título em inglês do fluxo pronto sem "text to image", que na aba Imagem é óbvio.
 * Sem colchetes ("FLUX.2 [Klein] 4B" vira "FLUX.2 Klein 4B"): um nome só para o mesmo modelo em toda tela.
 * @param {string} title
 */
export const modelTitle = title => title.replace(/[\s:·-]*(text|image)[- ]to[- ](image|video)( generation)?$/i, '').replace(/\[([^\]]+)\]/g, '$1').trim() || title

/** Objetivo de um fluxo, a partir da categoria do motor e de ele receber imagem. @param {string} category @param {boolean} takesImage @returns {Objective} */
export const objectiveOf = (category, takesImage) =>
  category === 'Image' ? (takesImage ? 'edit' : 'create') : category === 'Characters & Avatars' ? 'edit' : category === 'Video' ? 'video' : / Tools$/.test(category) ? 'tools' : 'other'

/** Primeira frase da descrição, curta. @param {string} text */
export const summaryOf = text => {
  const first = text.split(/(?<=[.!?])\s/)[0].trim()
  return first.length > 140 ? `${first.slice(0, 137).trimEnd()}…` : first
}

/** Modelos que um fluxo pede (o editor do ComfyUI guarda nos nós, inclusive dentro de subgrafos). @param {any} wf @returns {ModelFile[]} */
export const templateModels = wf => {
  /** @type {Map<string, ModelFile>} */
  const found = new Map()
  for (const n of [...(wf.nodes ?? []), ...(wf.definitions?.subgraphs ?? []).flatMap((/** @type {any} */ s) => s.nodes ?? [])]) {
    for (const m of n.properties?.models ?? []) if (m?.name && m?.url && m?.directory) found.set(m.name, { name: m.name, url: m.url, directory: m.directory })
  }
  return [...found.values()]
}

/** Etapa de uma geração pelo nó que roda agora: amostrador (o modelo já carregou) ou decodificar e salvar (finalizando). @param {string} type */
export const stageOf = type => (/Sampler(?!Select)/.test(type) ? 'load' : /Decode|^Save|^CreateVideo/.test(type) ? 'finish' : null)

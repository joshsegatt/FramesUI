// @ts-check
// Ajustes do usuário (frames-settings.json): o que vale de cada campo, com o padrão quando falta ou veio estragado.
// Quem lê e grava o arquivo é o processo principal (readSettings / writeSettings em main.mjs).

import { PROMPT_CHOICES, TEXT_CHOICES } from './textmodels.mjs'

/** @typedef {import('./run.mjs').MemorySetting} MemorySetting */
/**
 * mcp: agentes de fora (FramesUI MCP) ligados em Ajustes; agentWeb: o FramesUI Agent pode consultar a Wikipédia.
 * vramGb e gpu: a placa vista na última vez (para ligar o motor já no modo certo). library: a pasta de resultados escolhida ('' é a
 * padrão, Imagens\FramesUI); enhance: Melhorar o pedido (enhance.mjs); textModel e promptModel: quem escreve os textos e quem reescreve o pedido (textmodels.mjs); best: Melhor resultado (best.mjs); autoSave: cada resultado vai para ela sozinho; byMonth: uma pasta por mês dentro de cada tipo; flowInCopies: o pedido e o fluxo vão também dentro da cópia (clean.mjs);
 * autoUpdate: a versão nova do app baixa e instala sem perguntar; skipUpdate: a versão que a pessoa pulou (updatehost.mjs).
 * @typedef {{ memory: MemorySetting, vramGb: number, gpu: string, lang: string, translate: boolean, enhance: boolean, textModel: string, promptModel: string, best: boolean, mcp: boolean, agentWeb: boolean, library: string, autoSave: boolean, byMonth: boolean, flowInCopies: boolean, autoUpdate: boolean, skipUpdate: string }} Settings
 */

/** @type {MemorySetting[]} */
export const MEMORY = ['auto', 'economy', 'max']

/** Primeira vez, ou arquivo estragado. @type {Settings} */
export const DEFAULT_SETTINGS = Object.freeze({ memory: 'auto', vramGb: 0, gpu: '', lang: 'auto', translate: true, enhance: false, textModel: 'auto', promptModel: 'auto', best: false, mcp: false, agentWeb: false, library: '', autoSave: true, byMonth: true, flowInCopies: false, autoUpdate: false, skipUpdate: '' })

/**
 * Ajustes a partir do texto do arquivo. Campo desconhecido ou de outro tipo volta ao padrão; mcp, Wikipédia e Melhorar o pedido só ligam com true.
 * @param {string} text @param {Record<string, unknown>} langs idiomas que o app tem @returns {Settings}
 */
export function parseSettings(text, langs) {
  /** @type {any} */
  let s
  try {
    s = JSON.parse(text)
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
  if (!s || typeof s !== 'object') return { ...DEFAULT_SETTINGS }
  return {
    memory: MEMORY.includes(s.memory) ? s.memory : 'auto',
    vramGb: Number(s.vramGb) || 0,
    gpu: String(s.gpu ?? ''),
    lang: typeof s.lang === 'string' && Object.hasOwn(langs, s.lang) ? s.lang : 'auto',
    translate: s.translate !== false,
    enhance: s.enhance === true,
    textModel: TEXT_CHOICES.includes(s.textModel) ? s.textModel : 'auto',
    promptModel: PROMPT_CHOICES.includes(s.promptModel) ? s.promptModel : 'auto',
    best: s.best === true,
    mcp: s.mcp === true,
    agentWeb: s.agentWeb === true,
    // Caminho absoluto: C:\ ou \\servidor no Windows, /home/... no Linux.
    library: typeof s.library === 'string' && (process.platform === 'win32' ? /^([a-zA-Z]:[\\/]|\\\\)/ : /^\//).test(s.library) ? s.library.slice(0, 500) : '',
    autoSave: s.autoSave !== false,
    byMonth: s.byMonth !== false,
    flowInCopies: s.flowInCopies === true,
    autoUpdate: s.autoUpdate === true,
    skipUpdate: typeof s.skipUpdate === 'string' ? s.skipUpdate.slice(0, 20) : '',
  }
}

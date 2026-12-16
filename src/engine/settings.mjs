// @ts-check
// Ajustes do usuário (frames-settings.json): o que vale de cada campo, com o padrão quando falta ou veio estragado.
// Quem lê e grava o arquivo é o processo principal (readSettings / writeSettings em main.mjs).

/** @typedef {import('./run.mjs').MemorySetting} MemorySetting */
/**
 * mcp: agentes de fora (FramesUI MCP) ligados em Ajustes; agentWeb: o FramesUI Agent pode consultar a Wikipédia.
 * vramGb e gpu: a placa vista na última vez (para ligar o motor já no modo certo).
 * @typedef {{ memory: MemorySetting, vramGb: number, gpu: string, lang: string, translate: boolean, mcp: boolean, agentWeb: boolean }} Settings
 */

/** @type {MemorySetting[]} */
export const MEMORY = ['auto', 'economy', 'max']

/** Primeira vez, ou arquivo estragado. @type {Settings} */
export const DEFAULT_SETTINGS = Object.freeze({ memory: 'auto', vramGb: 0, gpu: '', lang: 'auto', translate: true, mcp: false, agentWeb: false })

/**
 * Ajustes a partir do texto do arquivo. Campo desconhecido ou de outro tipo volta ao padrão; mcp e Wikipédia só ligam com true.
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
    mcp: s.mcp === true,
    agentWeb: s.agentWeb === true,
  }
}

// @ts-check
// Log local do Frames e o texto do "Copiar diagnóstico". Nada sai do PC sozinho: o usuário copia e manda se quiser.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs'
import path from 'node:path'

// Um arquivo de até 1 MB e o anterior (.1): o suficiente para os últimos erros sem crescer para sempre.
const MAX_BYTES = 1024 * 1024

/** Acrescenta uma linha com data e hora; passa de 1 MB, o atual vira .1. @param {string} file @param {string} line */
export function appendLog(file, line) {
  mkdirSync(path.dirname(file), { recursive: true })
  if (existsSync(file) && statSync(file).size > MAX_BYTES) renameSync(file, `${file}.1`)
  appendFileSync(file, `${new Date().toISOString()} ${line.replace(/\r?\n/g, ' ⏎ ')}\n`)
}

/** Últimas n linhas do log (vazio se ainda não houver). @param {string} file @param {number} n */
export function readTail(file, n) {
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8').trimEnd().split('\n').slice(-n)
}

/**
 * Tira do texto a pasta do usuário do Windows (que traz o nome dele) antes de alguém copiar e mandar.
 * @param {string} text @param {string} homedir
 */
export function redact(text, homedir) {
  const escape = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  let out = text
  if (homedir) {
    out = out.replace(new RegExp(escape(homedir), 'gi'), '~').replace(new RegExp(escape(homedir.replace(/\\/g, '/')), 'gi'), '~')
  }
  // Qualquer pasta de usuário do Windows, em qualquer forma: C:\Users\X, C:\\Users\\X (Python), C:/Users/X e o nome curto (JOSHSE~1);
  // e a do Linux, /home/X.
  out = out.replace(/([A-Za-z]:(?:\\{1,2}|\/)Users(?:\\{1,2}|\/))[^\\/'"\s]+/gi, '$1<user>').replace(/(\/home\/)[^/'"\s]+/g, '$1<user>')
  if (!homedir) return out
  // O nome solto, com limite de palavra que entende acento (André, José): o \b comum só conhece letras sem acento. O nome sai pelas
  // duas barras (path.basename do Linux não corta a barra do Windows, e vice-versa).
  const user = homedir.split(/[\\/]/).filter(Boolean).pop() ?? ''
  if (!user) return out
  return out.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${escape(user)}(?![\\p{L}\\p{N}_])`, 'giu'), '<user>')
}

/**
 * Texto do diagnóstico: versões, placa, memória, disco, extensões e as últimas linhas do log.
 * @param {{ app: string, engine: string, electron: string, os: string, gpu: string, vramGb: number, ramGb: number, home: string, freeGb: number,
 *   memory: string, extensions: string[], log: string[] }} d
 * @param {string} homedir
 */
export function diagnosticText(d, homedir) {
  const lines = [
    `FramesUI ${d.app} · engine ${d.engine} · Electron ${d.electron}`,
    `Windows: ${d.os}`,
    `Card: ${d.gpu} · ${d.vramGb} GB video memory · ${d.ramGb} GB RAM`,
    `Data folder: ${d.home} · ${d.freeGb} GB free`,
    `Memory mode: ${d.memory}`,
    `Extensions on: ${d.extensions.length ? d.extensions.join(', ') : 'none'}`,
    '',
    `Last ${d.log.length} log lines:`,
    ...d.log,
  ]
  return redact(lines.join('\n'), homedir)
}

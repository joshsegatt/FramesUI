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
 * Com a pasta de dados (home), saem também os outros caminhos da pessoa e o que ela pediu: os do Windows, dos programas e da pasta de dados ficam.
 * @param {string} text @param {string} homedir @param {string} [home]
 */
export function redact(text, homedir, home = '') {
  if (!home) return nameless(text, homedir)
  /** @type {string[]} */
  const kept = []
  const forms = [home.replace(/\\/g, '\\\\'), home, home.replace(/\\/g, '/')].map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const marked = text.replace(new RegExp(`(?:${forms.join('|')})(?=[\\\\/"'\n:;,)]|$|\\s(?![^\\\\/\\n]*[\\\\/]))`, 'gi'), found => `\u0001${kept.push(found) - 1}\u0001`)
  return nameless(marked.replace(QUOTED, '$1<path>$1'), homedir)
    .split('\n')
    .map(line => line.replace(/^(\S+ (?:Agent|MCP): .*?)".*"/, '$1"…"').replace(/^(\S+ Director: .*? off \().*\)/, '$1…)').replace(/(will not be made: |no valid plan: ).+/, '$1…'))
    .join('\n')
    .replace(PATHS, '<path>')
    .replace(/\u0001(\d+)\u0001/g, (_, n) => nameless(kept[n], homedir))
}

const SEP = String.raw`(?:\\{1,2}|/)`
const CHAR = String.raw`(?:[^\\/:*?"<>|\r\n'⏎]|'(?=\p{L}))`
// Um caminho que é da pessoa: num disco, na rede, na pasta dela ou num disco do Linux. O nome no fim vai até a extensão, que pode vir depois de espaços.
const PATHS = new RegExp(
  `(?:(?<![A-Za-z])[A-Za-z]:${SEP}(?!(?:Windows|Program Files(?: \\(x86\\))?|ProgramData|Users)${SEP})|(?<![\\p{L}\\p{N}_.)~>:\u0001\\\\])\\\\{2,4}(?=[^\\\\\\s])|(?:~|[A-Za-z]:${SEP}Users${SEP}<user>|/home/<user>)${SEP}(?!AppData|\\.)|(?<![\\w.:/~>-])/(?:media|mnt)/)(?:${CHAR}+${SEP})*(?:${CHAR}*?\\.\\w{1,5}(?!\\w)|[^\\s\\\\/:*?"<>|']*)`,
  'gu',
)

// Entre aspas o caminho acaba na aspa: uma pasta com espaço no nome não deixa o resto dela de fora. O nome também pode ter um apóstrofo:
// se a aspa seguinte da linha fecha alguma coisa, em vez de abrir, esta ainda era do nome.
const INSIDE = String.raw`(?=(?:(?!\1)[^\r\n⏎]|(?<=[\p{L}\p{N}])\1(?=\p{L}))*[^\s'"(\[{=:,⏎]\1(?!\p{L}))`
const QUOTED = new RegExp(`(['"])(?:[A-Za-z]:${SEP}(?!(?:Windows|Program Files(?: \\(x86\\))?|ProgramData|Users${SEP}[^\\\\/'"]+${SEP}AppData)${SEP})|\\\\{2,4}(?=[^\\\\\\s])|/(?:media|mnt)/|/home/[^/'"]+/(?!\\.))(?:(?!\\1(?!\\p{L}))[^\\r\\n⏎\u0001]|\\1${INSIDE})*\\1`, 'gu')

/** @param {string} text @param {string} homedir */
function nameless(text, homedir) {
  const escape = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  let out = text
  if (homedir) {
    out = out
      .replace(new RegExp(escape(homedir), 'gi'), '~')
      .replace(new RegExp(escape(homedir.replace(/\\/g, '/')), 'gi'), '~')
  }
  // O nome solto sai antes da regra geral: ela para no espaço ("Maria Silva" deixaria o "Silva").
  const user = homedir ? (homedir.split(/[\\/]/).filter(Boolean).pop() ?? '') : ''
  if (user) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${escape(user)}(?![\\p{L}\\p{N}_])`, 'giu'), '<user>')
  // Qualquer pasta de usuário do Windows, em qualquer forma: C:\Users\X, C:\\Users\\X (Python), C:/Users/X e o nome curto (JOSHSE~1);
  // e a do Linux, /home/X.
  out = out.replace(/([A-Za-z]:(?:\\{1,2}|\/)Users(?:\\{1,2}|\/))[^\\/'"\s]+/gi, '$1<user>').replace(/(\/home\/)[^/'"\s]+/g, '$1<user>')
  // Chave de serviço nunca deveria chegar ao log; se chegar, não sai daqui.
  return out.replace(/\bsk-[\w-]{12,}/g, 'sk-***')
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
  return redact(lines.join('\n'), homedir, d.home)
}

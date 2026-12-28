// @ts-check
// Lote: a mesma ferramenta (Ampliar, Remover fundo ou Editar) em todas as imagens de uma pasta da pessoa. Aqui, o que não depende
// do motor: ler a pasta, dar nome aos resultados, a ordem do trabalho e o que fica gravado para continuar depois. Quem faz cada
// imagem é o main.mjs, pela mesma fila das outras gerações.
//
// Decisões: a pasta de origem só é lida (os resultados vão para uma pasta nova, dentro da de resultados); os resultados não entram no
// Histórico, porque 500 fotos de produto soterrariam o resto; uma imagem que falha não para as outras, mas MAX_STREAK seguidas param
// (o problema não é a imagem: disco, motor, placa). Só as imagens da própria pasta, sem as subpastas.
import { open, readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { MAX_PIXELS } from './upscale.mjs'

export const MAX_BATCH = 2000
export const MAX_STREAK = 5
/** O motor recusa envio maior que isto. */
export const MAX_FILE = 100 * 2 ** 20
/** Com menos que isto livre no disco (GB), o lote para antes de começar a próxima. */
export const MIN_FREE_GB = 2
export const BATCH_TOOLS = /** @type {const} */ (['upscale', 'cutout', 'edit'])
const IMAGE = /\.(png|jpe?g|webp)$/i

/** @typedef {(typeof BATCH_TOOLS)[number]} BatchTool */
/** @typedef {{ tool: BatchTool, factor?: 2 | 4, engine?: 'seedvr2' | 'gan', text?: string }} BatchWork */
/** @typedef {{ name: string, bytes: number, width: number, height: number }} BatchImage */
/** @typedef {{ name: string, out: string, status: 'wait' | 'done' | 'failed', error?: string }} BatchItem */
/**
 * why: por que parou sozinho (vazio: a pessoa parou, ou o app fechou). left: cópias da imagem da vez na pasta de entrada do motor,
 * para apagar na abertura seguinte se o app fechar no meio dela.
 * @typedef {{ id: string, from: string, to: string, work: BatchWork, items: BatchItem[], state: 'running' | 'stopped' | 'done', why: string, at: number, left?: string[] }} Batch
 */

/**
 * Tamanho de uma imagem pelo começo do arquivo, já girada como a foto manda (EXIF): é assim que o motor a abre.
 * null: não é PNG, JPEG nem WebP, ou o pedaço lido não chega até o tamanho.
 * @param {Uint8Array} bytes @returns {{ width: number, height: number } | null}
 */
export function imageSize(bytes) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length)
  const ok = (/** @type {number} */ width, /** @type {number} */ height) => (width > 0 && height > 0 ? { width, height } : null)
  if (b.length < 30) return null
  if (b.readUInt32BE(0) === 0x89504e47) return ok(b.readUInt32BE(16), b.readUInt32BE(20))
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const kind = b.toString('latin1', 12, 16)
    if (kind === 'VP8X') return ok(b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1)
    if (kind === 'VP8L') return ok((b.readUInt32LE(21) & 0x3fff) + 1, ((b.readUInt32LE(21) >>> 14) & 0x3fff) + 1)
    if (kind === 'VP8 ') return ok(b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff)
    return null
  }
  if (b[0] !== 0xff || b[1] !== 0xd8) return null
  let turned = false
  for (let at = 2; at + 9 < b.length; ) {
    if (b[at] !== 0xff) return null
    const mark = b[at + 1]
    if (mark === 0xff) {
      at++ // enchimento entre os blocos
      continue
    }
    if (mark === 0xda || mark === 0xd9) return null
    const size = b.readUInt16BE(at + 2)
    if (mark === 0xe1 && b.toString('latin1', at + 4, at + 8) === 'Exif') turned = exifTurn(b.subarray(at + 10, at + 2 + size)) >= 5
    // SOF: C0 a CF, menos C4 (tabelas), C8 (reservado) e CC (aritmética).
    if (mark >= 0xc0 && mark <= 0xcf && mark !== 0xc4 && mark !== 0xc8 && mark !== 0xcc) {
      const [h, w] = [b.readUInt16BE(at + 5), b.readUInt16BE(at + 7)]
      return turned ? ok(h, w) : ok(w, h)
    }
    at += 2 + size
  }
  return null
}
/**
 * O arquivo acaba antes da imagem (cópia ou download interrompido)? O motor abre assim mesmo e deixa o resto preto, sem erro.
 * @param {Uint8Array} bytes
 */
export function isCut(bytes) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length)
  if (b.length < 30) return true
  if (b[0] === 0x89) return b.lastIndexOf('IEND', undefined, 'latin1') < 0
  if (b[0] === 0x52) return b.readUInt32LE(4) + 8 > b.length
  // JPEG: o fim (FFD9) tem de vir depois do começo da imagem (FFDA); a miniatura do EXIF tem um fim só dela.
  for (let at = 2; at + 4 < b.length && b[at] === 0xff; at += b[at + 1] === 0xff ? 1 : 2 + b.readUInt16BE(at + 2)) if (b[at + 1] === 0xda) return b.indexOf(Buffer.from([0xff, 0xd9]), at) < 0
  return true
}
/** A orientação (1 a 8) do bloco EXIF; 1 quando não há. De 5 a 8, a foto está deitada. @param {Buffer} t */
function exifTurn(t) {
  try {
    const little = t.toString('latin1', 0, 2) === 'II'
    const u16 = (/** @type {number} */ at) => (little ? t.readUInt16LE(at) : t.readUInt16BE(at))
    const dir = little ? t.readUInt32LE(4) : t.readUInt32BE(4)
    for (let i = 0; i < u16(dir); i++) if (u16(dir + 2 + i * 12) === 0x0112) return u16(dir + 10 + i * 12)
  } catch {} // bloco cortado: fica como está
  return 1
}

/**
 * As imagens de uma pasta, na ordem em que o Explorador mostra (foto 2 antes de foto 10). others: arquivos que não são PNG, JPG nem
 * WebP; broken: têm o nome de imagem, mas não abrem ou passam de MAX_FILE; more: as que passaram de MAX_BATCH.
 * @param {string} folder @returns {Promise<{ images: BatchImage[], others: number, broken: number, more: number }>}
 */
export async function scanFolder(folder) {
  const files = (await readdir(folder, { withFileTypes: true })).filter(f => f.isFile()).map(f => f.name)
  const names = files.filter(f => IMAGE.test(f)).sort(new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare)
  /** @type {BatchImage[]} */
  const images = []
  let broken = 0
  for (const name of names.slice(0, MAX_BATCH)) {
    const file = path.join(folder, name)
    try {
      const { size: bytes } = await stat(file)
      const size = bytes <= MAX_FILE ? await headSize(file) : null
      if (size) images.push({ name, bytes, ...size })
      else broken++
    } catch {
      broken++
    }
  }
  return { images, others: files.length - names.length, broken, more: Math.max(0, names.length - MAX_BATCH) }
}
/** @param {string} file */
async function headSize(file) {
  const f = await open(file)
  try {
    const { bytesRead, buffer } = await f.read(Buffer.alloc(2 ** 16), 0, 2 ** 16, 0)
    // Foto com miniatura ou perfil de cor grande antes do tamanho: lê o arquivo todo.
    return imageSize(buffer.subarray(0, bytesRead)) ?? (buffer[0] === 0xff && buffer[1] === 0xd8 ? imageSize(await readFile(file)) : null)
  } finally {
    await f.close()
  }
}

/** A ferramenta aceita esta imagem? O mesmo limite de toolhost.mjs, conferido antes de começar. @param {{ width: number, height: number }} i @param {BatchWork} work */
export const fits = (i, { tool, factor = 2 }) => tool === 'cutout' || i.width * i.height * (tool === 'upscale' ? factor ** 2 : 1) <= MAX_PIXELS

/**
 * O nome de cada resultado: o da original, em PNG. "a.jpg" e "a.png" na mesma pasta não viram o mesmo arquivo.
 * @param {string[]} names @returns {BatchItem[]}
 */
export function planItems(names) {
  const used = new Set()
  return names.map(name => {
    const stem = name.slice(0, name.length - path.extname(name).length)
    let out = `${stem}.png`
    for (let n = 2; used.has(out.toLowerCase()); n++) out = `${stem} (${n}).png`
    used.add(out.toLowerCase())
    return { name, out, status: 'wait' }
  })
}

/** Erro que não é da imagem (a pasta sumiu, o disco não aceita gravar): o lote para, e ela continua na vez. */
export class StopBatch extends Error {}

/**
 * Faz as que faltam, uma por vez. O que terminou fica gravado antes de começar a próxima: fechar o app perde no máximo uma.
 * @param {Batch} batch
 * @param {{ one: (item: BatchItem) => Promise<void>, save: () => void, tell: (item: BatchItem | null) => void, signal: AbortSignal }} how
 *   one: faz e guarda o resultado; tell: o que está sendo feito mudou
 */
export async function runBatch(batch, { one, save, tell, signal }) {
  batch.state = 'running'
  batch.why = ''
  save()
  let streak = 0
  for (const item of batch.items) {
    if (item.status !== 'wait') continue
    if (signal.aborted) break
    tell(item)
    try {
      await one(item)
      item.status = 'done'
      delete item.error
      streak = 0
    } catch (err) {
      if (signal.aborted) break
      const text = err instanceof Error ? err.message : String(err)
      if (err instanceof StopBatch) {
        batch.why = text
        break
      }
      item.status = 'failed'
      item.error = text
      if (++streak >= MAX_STREAK) {
        batch.why = text
        save()
        break
      }
    }
    save()
  }
  batch.state = batch.items.some(i => i.status === 'wait') ? 'stopped' : 'done'
  if (batch.state === 'done') batch.why = '' // não sobrou nada para parar: o que falhou está na lista
  save()
  tell(null)
}

/** O lote gravado, ou null se não há ou está estragado. O que estava rodando quando o app fechou está parado. @param {string} text @returns {Batch | null} */
export function parseBatch(text) {
  try {
    const b = JSON.parse(text)
    const good =
      typeof b?.id === 'string' && typeof b.from === 'string' && typeof b.to === 'string' && BATCH_TOOLS.includes(b.work?.tool) && Array.isArray(b.items) &&
      // Os nomes viram caminho: nenhum sai das duas pastas.
      b.items.every((/** @type {any} */ i) => [i?.name, i?.out].every(n => typeof n === 'string' && n && path.basename(n) === n && n !== '..') && ['wait', 'done', 'failed'].includes(i.status))
    if (!good) return null
    const left = (Array.isArray(b.left) ? b.left : []).filter((/** @type {unknown} */ f) => typeof f === 'string' && /^frames_[\w.-]+$/.test(f))
    return { ...b, left, why: String(b.why ?? ''), state: b.items.some((/** @type {any} */ i) => i.status === 'wait') ? 'stopped' : 'done' }
  } catch {
    return null
  }
}

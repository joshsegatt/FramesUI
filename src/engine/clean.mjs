// @ts-check
// O que o motor escreve dentro de cada resultado (o pedido inteiro, com o texto e os nomes das fotos, e o fluxo) fica no arquivo do
// Histórico. A cópia que a pessoa manda a alguém sai sem isso, e a imagem, o som e a marca de origem (origin.mjs) não mudam. Puro e testado.
import { closing } from '../renderer/flow/import.mjs'
import { isSigned } from './origin.mjs'

const latin = (/** @type {Buffer} */ b, /** @type {number} */ from, /** @type {number} */ to) => b.toString('latin1', from, to)

/** Todos os textos do PNG, também os de extensões ("parameters") e o bloco "comf", onde o motor põe o pedido do PNG animado: só fica o XMP, que é a marca de origem. @param {Buffer} b */
function png(b) {
  const keep = [b.subarray(0, 8)]
  for (let at = 8; at + 12 <= b.length; ) {
    const end = at + 12 + b.readUInt32BE(at)
    const type = latin(b, at + 4, at + 8)
    const text = ['tEXt', 'zTXt', 'iTXt'].includes(type) && !latin(b, at + 8, at + 30).startsWith('XML:com.adobe.xmp\0')
    if (!text && type !== 'eXIf' && type !== 'comf') keep.push(b.subarray(at, end))
    at = end
  }
  return keep
}

/** O Exif e o comentário, que é onde as extensões escrevem. @param {Buffer} b */
function jpeg(b) {
  const keep = [b.subarray(0, 2)]
  let at = 2
  while (at + 4 <= b.length && b[at] === 0xff && b[at + 1] !== 0xda) {
    const end = at + 2 + b.readUInt16BE(at + 2)
    if (!(b[at + 1] === 0xfe || (b[at + 1] === 0xe1 && latin(b, at + 4, at + 9) === 'Exif\0'))) keep.push(b.subarray(at, end))
    at = end
  }
  return [...keep, b.subarray(at)]
}

/** @param {Buffer} b */
function webp(b) {
  const keep = [Buffer.from(b.subarray(0, 12))]
  for (let at = 12; at + 8 <= b.length; ) {
    const size = b.readUInt32LE(at + 4)
    const end = at + 8 + size + (size % 2)
    const type = latin(b, at, at + 4)
    if (type !== 'EXIF') keep.push(Buffer.from(b.subarray(at, end)))
    if (type === 'VP8X') keep[keep.length - 1][8] &= ~8 // o aviso de que há Exif
    at = end
  }
  keep[0].writeUInt32LE(keep.reduce((n, x) => n + x.length, 0) - 8, 4)
  return keep
}

/** Os comentários do GIF, inteiros: o texto vai em blocos com o tamanho no meio, e apagar só o texto estragaria os tamanhos. @param {Buffer} b */
function gif(b) {
  const table = (/** @type {number} */ flags) => (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0)
  let at = 13 + table(b[10])
  const keep = [b.subarray(0, at)]
  while (b[at] === 0x21 || b[at] === 0x2c) {
    let end = b[at] === 0x21 ? at + 2 : at + 11 + table(b[at + 9])
    while (b[end]) end += b[end] + 1
    end++
    if (b[at] !== 0x21 || b[at + 1] !== 0xfe) keep.push(b.subarray(at, end))
    at = end
  }
  return [...keep, b.subarray(at)]
}

/** Vídeo e som: o texto vira espaços no lugar, e nada do arquivo muda de posição. @param {Buffer} b */
function blank(b) {
  /** @type {Buffer | undefined} */
  let out
  for (let at = b.indexOf(0x7b); at >= 0; at = b.indexOf(0x7b, at + 1)) {
    const end = b[at + 1] === 0x22 ? closing(b, at) : 0
    if (!end) continue
    const text = b.subarray(at, end)
    if (!text.includes('class_type') && !(text.includes('"nodes"') && text.includes('"links"'))) continue
    out ??= Buffer.from(b)
    out.fill(0x20, at, end)
    at = end - 1
  }
  return out ? [out] : [b]
}

/**
 * O arquivo sem o pedido e sem o fluxo; o mesmo objeto quando não havia nada. Arquivo assinado pelo fabricante (C2PA) não é mexido:
 * estragaria a assinatura, e o que está nele não é daqui.
 * @param {Uint8Array} bytes @returns {Uint8Array}
 */
export function withoutRequest(bytes) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (isSigned(b)) return bytes
  const kept =
    latin(b, 0, 4) === '\x89PNG' ? png(b) : b[0] === 0xff && b[1] === 0xd8 ? jpeg(b) : latin(b, 0, 4) === 'RIFF' && latin(b, 8, 12) === 'WEBP' ? webp(b) : latin(b, 0, 4) === 'GIF8' ? gif(b) : blank(b)
  const out = Buffer.concat(kept)
  return out.equals(b) ? bytes : out
}

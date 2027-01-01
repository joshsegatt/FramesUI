// @ts-check
// A marca de origem que vai dentro de cada resultado: XMP com o DigitalSourceType do IPTC, o sinal que o Instagram, o Facebook e os
// verificadores leem para o rótulo de IA, e que a lei europeia pede (AI Act, artigo 50). Só acrescenta dados: a imagem e o som não mudam.
import { crc32 } from './zip.mjs'

/**
 * generated: feito pelo modelo. composite: a foto da pessoa com partes do modelo. enhanced: a foto da pessoa, só melhorada.
 * @typedef {'generated' | 'composite' | 'enhanced'} Origin
 */
/** @type {Record<Origin, string>} */
const SOURCES = { generated: 'trainedAlgorithmicMedia', composite: 'compositeWithTrainedAlgorithmicMedia', enhanced: 'algorithmicallyEnhanced' }
/** As ferramentas que partem de uma foto e deixam parte dela. */
const PARTIAL = ['edit', 'expand', 'relight', 'backdrop']
/** As que só melhoram ou recortam o que receberam. */
const ENHANCES = ['upscale', 'cutout']
/** As que só copiam um pedaço do vídeo. */
const COPIES = ['loop', 'frame']

/**
 * De onde veio um resultado; null: a foto da própria pessoa, que não é de IA. Recortar ou ampliar não muda a origem do que já era de IA.
 * @param {{ tool?: string, parent?: string }} e @param {(file: string) => { tool?: string, parent?: string } | undefined} find o resultado de onde ele partiu
 * @returns {Origin | null}
 */
export function originOf(e, find) {
  /** @type {{ tool?: string, parent?: string } | undefined} */
  let at = e
  const seen = new Set()
  let improved = false
  // Recortada, ampliada e recortada de novo: vale o começo da cadeia.
  while (at && [...ENHANCES, ...COPIES].includes(at.tool ?? '') && !seen.has(at)) {
    improved ||= ENHANCES.includes(at.tool ?? '')
    // GIF e quadro de antes de guardarem o vídeo de onde saíram: não se sabe, conta como gerado.
    if (!at.parent) return COPIES.includes(at.tool ?? '') ? 'generated' : 'enhanced'
    seen.add(at)
    at = find(at.parent)
  }
  if (at?.tool === 'photo') return improved ? 'enhanced' : null
  // O que já saiu da lista conta como gerado.
  return PARTIAL.includes(at?.tool ?? '') ? 'composite' : 'generated'
}

/**
 * Veio de uma foto ou de um vídeo da própria pessoa? Editar, trocar a luz ou o fundo e tirar um quadro não tiram de cena quem está nela.
 * Sem saber de onde veio (o começo já foi apagado), vale que sim: perguntar à toa custa menos. @param {{ tool?: string, parent?: string }} e @param {Parameters<typeof originOf>[1]} find
 */
export function fromPhoto(e, find) {
  /** @type {{ tool?: string, parent?: string } | undefined} */
  let at = e
  const seen = new Set()
  while (at && [...PARTIAL, ...ENHANCES, ...COPIES, 'extend'].includes(at.tool ?? '') && !seen.has(at)) {
    if (!at.parent) return true
    seen.add(at)
    at = find(at.parent)
  }
  return !at || seen.has(at) || at.tool === 'photo'
}
/**
 * Falta a autorização de quem aparece na foto? Vale de onde a foto veio, não por qual campo ela chegou: um agente de fora também a põe na
 * pasta do motor (image.upload) e manda só o nome (reuse). Na janela, o nome é o da variação, que já foi autorizada; no Agente da janela, a
 * foto do Histórico foi a pessoa que pôs na conversa.
 * @param {{ consent?: unknown, origin?: string, reuse?: boolean, entry?: { tool?: string, parent?: string } | null }} ask @param {Parameters<typeof originOf>[1]} find
 */
export function needsConsent({ consent, origin, reuse, entry }, find) {
  if (consent === true) return false
  if (reuse) return origin === 'mcp'
  return !entry || (origin !== 'agent' && fromPhoto(entry, find))
}

const utf8 = new TextEncoder()
const ascii = (/** @type {string} */ s) => Uint8Array.from(s, c => c.charCodeAt(0))
/** @param {Origin} origin */
const xmp = origin =>
  utf8.encode(
    '<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
      '<rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" ' +
      `Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/${SOURCES[origin]}" xmp:CreatorTool="FramesUI"/>` +
      '</rdf:RDF></x:xmpmeta><?xpacket end="w"?>',
  )
/** @param {(Uint8Array | number[])[]} parts */
const join = parts => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) (out.set(p, at), (at += p.length))
  return out
}
const be32 = (/** @type {number} */ n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const le32 = (/** @type {number} */ n) => be32(n).reverse()
/** O tamanho do ID3v2: 7 bits por byte. */
const sync = (/** @type {number} */ n) => [(n >>> 21) & 127, (n >>> 14) & 127, (n >>> 7) & 127, n & 127]
/** @param {Uint8Array} b @param {string} s @param {number} [at] */
const has = (b, s, at = 0) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0))

/** O identificador da caixa XMP num MP4 (especificação do XMP, parte 3). */
const MP4_XMP = [0xbe, 0x7a, 0xcf, 0xcb, 0x97, 0xa9, 0x42, 0xe8, 0x9c, 0x71, 0x99, 0x94, 0x91, 0xe3, 0xaf, 0xac]

/** O começo de toda assinatura C2PA, em qualquer formato (a caixa jumd e o identificador dela). Pelos zeros do meio, nenhum texto de um pedido o imita. */
const C2PA = [0x6a, 0x75, 0x6d, 0x64, 0x63, 0x32, 0x70, 0x61, 0, 0x11, 0, 0x10, 0x80, 0, 0, 0xaa, 0, 0x38, 0x9b, 0x71]
/** O fabricante assinou este arquivo? Mexer nele estragaria a assinatura. @param {Buffer} b */
export const isSigned = b => b.includes(Buffer.from(C2PA))

/**
 * O arquivo com a marca; o mesmo `bytes` quando já tem uma origem dita (a dele ou a de um fabricante, que assina o arquivo: mexer
 * estragaria a assinatura) ou é de um tipo que não se sabe marcar.
 * @param {Uint8Array} bytes @param {Origin} origin @returns {Uint8Array}
 */
export function withOrigin(bytes, origin) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (b.includes('digitalsourcetype/') || isSigned(b)) return bytes
  const x = xmp(origin)
  if (has(b, '\x89PNG')) {
    // Logo depois do IHDR, que é sempre o primeiro e tem 25 bytes.
    const chunk = join([ascii('iTXtXML:com.adobe.xmp'), [0, 0, 0, 0, 0], x])
    return join([b.subarray(0, 33), be32(chunk.length - 4), chunk, be32(crc32(chunk)), b.subarray(33)])
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    // Depois do APP0 (JFIF), se houver: é onde os leitores procuram.
    const at = b[2] === 0xff && b[3] === 0xe0 ? 4 + ((b[4] << 8) | b[5]) : 2
    const body = join([ascii('http://ns.adobe.com/xap/1.0/\0'), x])
    return join([b.subarray(0, at), [0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255], body, b.subarray(at)])
  }
  // Só o WebP estendido (VP8X), que é o de toda animação: o simples precisaria de outro cabeçalho.
  if (has(b, 'RIFF') && has(b, 'WEBPVP8X', 8)) {
    const out = join([b, ascii('XMP '), le32(x.length), x, x.length % 2 ? [0] : []])
    out.set(le32(out.length - 8), 4)
    out[20] |= 4
    return out
  }
  if (has(b, 'GIF89a') && b[b.length - 1] === 0x3b) {
    // O texto vai solto, e a rampa do fim leva quem lê por blocos até o zero final, comece ele em que byte for.
    const ramp = [1, ...Array.from({ length: 256 }, (_, i) => 255 - i), 0]
    return join([b.subarray(0, -1), [0x21, 0xff, 11], ascii('XMP DataXMP'), x, ramp, [0x3b]])
  }
  // No fim do arquivo: nada do que já está nele muda de lugar.
  if (has(b, 'ftyp', 4)) return join([b, be32(24 + x.length), ascii('uuid'), MP4_XMP, x])
  if (has(b, 'ID3\x04') && !(b[5] & 0x40)) {
    const size = (b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]
    const body = join([ascii('XMP\0'), x])
    const frame = join([ascii('PRIV'), sync(body.length), [0, 0], body])
    return join([b.subarray(0, 6), sync(size + frame.length), frame, b.subarray(10)])
  }
  return bytes
}

// @ts-check
// O vídeo de referência de um modelo pago, antes de sair do PC: só a imagem e o som. Um vídeo de celular leva o lugar, a hora e o aparelho
// dentro do arquivo, e um vídeo feito aqui leva o pedido ao motor. Puro: a tela confere ao escolher, e o processo principal limpa e manda.
import { tr } from '../i18n.mjs'
import { boxes, mp4Info } from './mp4.mjs'

/** O que o OpenRouter não diz quanto cabe fica curto: o vídeo vai dentro do próprio pedido, e um terço maior que o arquivo. */
export const MAX_CLIP_SECONDS = 10
export const MAX_CLIP_MB = 20

/**
 * O que fica em cada caixa; o resto (udta, meta, uuid, o que o aparelho inventou) é apagado no lugar, sem mudar o tamanho de nada.
 * @type {Record<string, string[]>}
 */
const KEEP = {
  file: ['ftyp', 'moov', 'mdat'],
  moov: ['mvhd', 'trak'],
  trak: ['tkhd', 'edts', 'mdia'],
  mdia: ['mdhd', 'hdlr', 'minf'],
  edts: ['elst'],
  dinf: ['dref'],
  minf: ['vmhd', 'smhd', 'dinf', 'stbl'],
  stbl: ['stsd', 'stts', 'ctts', 'cslg', 'stss', 'stsc', 'stsz', 'stco', 'co64', 'sdtp', 'sgpd', 'sbgp'],
  picture: ['avcC', 'hvcC', 'colr', 'pasp', 'btrt', 'clap', 'mdcv', 'clli'],
  sound: ['esds', 'wave', 'chan', 'dac3', 'dec3', 'dOps', 'alac', 'dfLa', 'btrt', 'pcmC', 'srat'],
}
/** Só o que se sabe abrir por dentro. hevc: H.265. @type {Record<string, boolean>} */
const CODECS = { avc1: false, avc3: false, hvc1: true, hev1: true }

/** A mensagem (SEI) tem texto livre de quem gravou (tipos 4 e 5: lugar, hora, aparelho), ou não dá para ler? @param {Uint8Array} body */
function tells(body) {
  // Depois de dois zeros vem um 3 que não é do conteúdo.
  const b = body.filter((x, i) => !(x === 3 && i > 1 && !body[i - 1] && !body[i - 2]))
  let i = 0
  const read = () => {
    let n = 0
    while (b[i] === 255) (n += 255), i++
    return n + (b[i++] ?? NaN)
  }
  while (i < b.length && !(i === b.length - 1 && b[i] === 0x80)) {
    const [type, size] = [read(), read()]
    if (type === 4 || type === 5 || !(i + size < b.length)) return true
    i += size
  }
  return false
}

/** Um pedaço (NAL) da imagem: o que não é imagem vira enchimento, que todo leitor pula. @param {Uint8Array} nal @param {boolean} hevc */
function scrub(nal, hevc) {
  if (nal.length < (hevc ? 2 : 1)) return
  const type = hevc ? (nal[0] >> 1) & 63 : nal[0] & 31
  const free = hevc ? type > 40 : !type || (type > 15 && type !== 19 && type !== 20)
  if (!free && !((hevc ? type === 39 || type === 40 : type === 6) && tells(nal.subarray(hevc ? 2 : 1)))) return
  nal[0] = hevc ? 38 << 1 : 12
  nal.fill(255, hevc ? 2 : 1)
  if (nal.length > (hevc ? 2 : 1)) nal[nal.length - 1] = 0x80
}

/**
 * Uma cópia só com imagem e som, sem as datas, o nome da câmera nem o que ela grava no meio da imagem; null: não é um MP4 comum, ou tem algo que
 * não dá para garantir que saiu (trilha de dados, como o GPS de uma câmera, ou imagem que não é H.264 nem H.265).
 * @param {Uint8Array} bytes @returns {Uint8Array | null}
 */
export function bareMp4(bytes) {
  // Uint8Array.from copia de verdade: o slice de um Buffer é a mesma memória.
  const out = Uint8Array.from(bytes)
  const v = new DataView(out.buffer)
  /** Onde está cada pedaço de imagem ou som. @type {[number, number][]} */
  const used = []
  /** @type {[number, number][]} */
  const stores = []
  let track = { kind: '', hevc: false, prefix: 0, known: false }

  /** O começo do vídeo: o nome do codificador (muitas vezes, o da câmera) e o que mais ela pôs ali. @param {number} from @param {number} to */
  const describe = (from, to) => {
    // Sem saber antes se é imagem, os quadros passariam sem ser olhados.
    if (!track.kind) throw new Error('no handler')
    const [entry, ...more] = [...boxes(v, from + 8, to)]
    if (!entry || more.length) throw new Error('codec')
    track.known = true
    if (track.kind === 'soun') {
      out.fill(0, entry.from + 12, entry.from + 16)
      // O cabeçalho do som cresce com a versão dele, no QuickTime.
      visit('sound', entry.from + 28 + ([0, 16, 36][v.getUint16(entry.from + 8)] ?? 0), entry.to)
      return
    }
    if ( CODECS[entry.type] === undefined) throw new Error('codec')
    track.hevc = CODECS[entry.type]
    out.fill(0, entry.from + 8, entry.from + 24)
    out.fill(0, entry.from + 42, entry.from + 74)
    visit('picture', entry.from + 78, entry.to)
    const conf = [...boxes(v, entry.from + 78, entry.to)].find(b => b.type === (track.hevc ? 'hvcC' : 'avcC'))
    if (!conf) throw new Error('codec')
    track.prefix = (out[conf.from + (track.hevc ? 21 : 4)] & 3) + 1
    if (!track.hevc) return
    for (let at = conf.from + 23, k = out[conf.from + 22]; k > 0; k--) {
      let n = v.getUint16(at + 1)
      for (at += 3; n > 0; n--) {
        const size = v.getUint16(at)
        if (at + 2 + size > conf.to) throw new Error('codec')
        scrub(out.subarray(at + 2, at + 2 + size), true)
        at += 2 + size
      }
    }
  }
  /** Os pedaços desta trilha, pelas tabelas dela. @param {number} from @param {number} to */
  const collect = (from, to) => {
    const inside = [...boxes(v, from, to)]
    const at = (/** @type {string} */ type) => inside.find(b => b.type === type)?.from ?? 0
    const [runs, sizes, short, long] = ['stsc', 'stsz', 'stco', 'co64'].map(at)
    const chunks = short || long
    if (!track.known || !runs || !sizes || !chunks) throw new Error('tables')
    const [each, total, steps] = [v.getUint32(sizes + 4), v.getUint32(sizes + 8), v.getUint32(runs + 4)]
    let sample = 0
    for (let c = 1, r = 0; c <= v.getUint32(chunks + 4); c++) {
      while (r + 1 < steps && v.getUint32(runs + 8 + (r + 1) * 12) <= c) r++
      let pos = short ? v.getUint32(chunks + 4 + c * 4) : Number(v.getBigUint64(chunks + c * 8))
      for (let n = v.getUint32(runs + 12 + r * 12); n > 0 && sample < total; n--, sample++) {
        const end = pos + (each || v.getUint32(sizes + 12 + sample * 4))
        if (end > out.length) throw new Error('tables')
        used.push([pos, end])
        if (track.kind === 'vide') {
          let p = pos
          while (p + track.prefix <= end) {
            let size = 0
            for (let k = 0; k < track.prefix; k++) size = size * 256 + out[p++]
            if (p + size > end) throw new Error('sample')
            scrub(out.subarray(p, p + size), track.hevc)
            p += size
          }
          out.fill(0, p, end)
        }
        pos = end
      }
    }
    if (sample !== total) throw new Error('tables')
  }
  /** @param {string} name @param {number} from @param {number} to */
  const visit = (name, from, to) => {
    let end = from
    for (const b of boxes(v, from, to)) {
      const start = end
      end = b.to
      if (!KEEP[name].includes(b.type)) {
        // 'free' é o espaço vazio do formato: quem lê pula, e as posições gravadas no arquivo continuam certas.
        out.set([0x66, 0x72, 0x65, 0x65], start + 4)
        out.fill(0, b.from, b.to)
      } else if (b.type === 'mdat') stores.push([b.from, b.to])
      else if (/^(mvhd|tkhd|mdhd)$/.test(b.type)) out.fill(0, b.from + 4, b.from + (out[b.from] === 1 ? 20 : 12))
      else if (b.type === 'hdlr') {
        track = { kind: String.fromCharCode(...out.subarray(b.from + 8, b.from + 12)), hevc: false, prefix: 0, known: false }
        if (!/^(vide|soun)$/.test(track.kind)) throw new Error('data track')
        // O nome que o aparelho deu à trilha.
        out.fill(0, b.from + 24, b.to)
      } else if (b.type === 'dref') {
        // Onde o arquivo original estava: aqui a imagem está sempre dentro do próprio vídeo.
        for (const d of boxes(v, b.from + 8, b.to)) out.fill(0, d.from + 4, d.to)
      } else if (b.type === 'stsd') describe(b.from, b.to)
      else if (KEEP[b.type]) {
        if (b.type === 'trak') track = { kind: '', hevc: false, prefix: 0, known: false }
        visit(b.type, b.from, b.to)
        if (b.type === 'stbl') collect(b.from, b.to)
      }
    }
    // Bytes que não são caixa nenhuma, no fim do arquivo ou de uma caixa.
    out.fill(0, end, to)
  }
  try {
    visit('file', 0, out.length)
    // Dentro do mdat, o que nenhuma trilha usa: é onde câmeras de carro escrevem o GPS. Arquivo baixado pela metade também para aqui.
    used.sort((a, b) => a[0] - b[0])
    if (!used.every(([a, b]) => stores.some(([from, to]) => a >= from && b <= to))) return null
    for (const [from, to] of stores) {
      let at = from
      for (const [a, b] of used) if (a >= from && b <= to) {
        if (a > at) out.fill(0, at, a)
        at = Math.max(at, b)
      }
      out.fill(0, at, to)
    }
  } catch {
    return null
  }
  return used.length && mp4Info(out) ? out : null
}

/** O vídeo pronto para sair, ou o erro que a pessoa lê. @param {Uint8Array} bytes */
export function readyClip(bytes) {
  const info = mp4Info(bytes)
  if (!info || !info.frames) throw new Error(tr('Use an MP4 video.'))
  if (bytes.length > MAX_CLIP_MB * 2 ** 20 || info.seconds > MAX_CLIP_SECONDS + 0.5) throw new Error(tr('Use a video of up to {0} seconds and {1} MB.', MAX_CLIP_SECONDS, MAX_CLIP_MB))
  if (![...boxes(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), 0, bytes.byteLength)].some(b => b.type === 'mdat')) throw new Error(tr('Use an MP4 video.'))
  const bare = bareMp4(bytes)
  if (!bare) throw new Error(tr('FramesUI cannot be sure this video leaves without what the camera saved in it, such as the location. Export it again in a video editor, as H.264.'))
  return bare
}

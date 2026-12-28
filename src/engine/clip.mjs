// @ts-check
// O vídeo de referência de um modelo pago, antes de sair do PC: só a imagem e o som. Um vídeo de celular leva o lugar, a hora e o aparelho
// dentro do arquivo, e um vídeo feito aqui leva o pedido ao motor. Puro: a tela confere ao escolher, e o processo principal limpa e manda.
import { tr } from '../i18n.mjs'
import { boxes, mp4Info } from './mp4.mjs'

/** O que o OpenRouter não diz quanto cabe fica curto: o vídeo vai dentro do próprio pedido, e um terço maior que o arquivo. */
export const MAX_CLIP_SECONDS = 10
export const MAX_CLIP_MB = 20

/** O que fica em cada caixa; o resto (udta, meta, uuid, o que o aparelho inventou) é apagado no lugar, sem mudar o tamanho de nada. @type {Record<string, string[]>} */
const KEEP = { file: ['ftyp', 'moov', 'mdat'], moov: ['mvhd', 'trak'], trak: ['tkhd', 'edts', 'mdia'], mdia: ['mdhd', 'hdlr', 'minf'], minf: ['vmhd', 'smhd', 'dinf', 'stbl'] }

/**
 * Uma cópia só com imagem e som, sem as datas; null: não é um MP4 comum, ou tem uma trilha de dados (o GPS de uma câmera, por exemplo), que
 * não dá para apagar daqui.
 * @param {Uint8Array} bytes @returns {Uint8Array | null}
 */
export function bareMp4(bytes) {
  // Uint8Array.from copia de verdade: o slice de um Buffer é a mesma memória.
  const out = Uint8Array.from(bytes)
  const v = new DataView(out.buffer)
  let clean = true
  let media = 0
  // Arquivo baixado pela metade: a caixa da imagem diz ser maior que ele, e boxes() para antes dela.
  let whole = false
  /** @param {string} name @param {number} from @param {number} to */
  const visit = (name, from, to) => {
    let end = from
    for (const b of boxes(v, from, to)) {
      const start = end
      end = b.to
      if (b.type === 'mdat') whole = true
      if (!KEEP[name].includes(b.type)) {
        // 'free' é o espaço vazio do formato: quem lê pula, e as posições gravadas no arquivo continuam certas.
        out.set([0x66, 0x72, 0x65, 0x65], start + 4)
        out.fill(0, b.from, b.to)
      } else if (/^(mvhd|tkhd|mdhd)$/.test(b.type)) out.fill(0, b.from + 4, b.from + (out[b.from] === 1 ? 20 : 12))
      else if (b.type === 'hdlr') {
        if (!/^(vide|soun)$/.test(String.fromCharCode(...out.subarray(b.from + 8, b.from + 12)))) clean = false
        media++
        // O nome que o aparelho deu à trilha.
        out.fill(0, b.from + 24, b.to)
      } else if (KEEP[b.type]) visit(b.type, b.from, b.to)
    }
    // Bytes que não são caixa nenhuma, no fim do arquivo ou de uma caixa.
    out.fill(0, end, to)
  }
  visit('file', 0, out.length)
  return clean && whole && media && mp4Info(out) ? out : null
}

/** O vídeo pronto para sair, ou o erro que a pessoa lê. @param {Uint8Array} bytes */
export function readyClip(bytes) {
  const info = mp4Info(bytes)
  if (!info || !info.frames) throw new Error(tr('Use an MP4 video.'))
  if (bytes.length > MAX_CLIP_MB * 2 ** 20 || info.seconds > MAX_CLIP_SECONDS + 0.5) throw new Error(tr('Use a video of up to {0} seconds and {1} MB.', MAX_CLIP_SECONDS, MAX_CLIP_MB))
  if (![...boxes(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), 0, bytes.byteLength)].some(b => b.type === 'mdat')) throw new Error(tr('Use an MP4 video.'))
  const bare = bareMp4(bytes)
  if (!bare) throw new Error(tr('This video carries a data track, such as the location from the camera, and FramesUI cannot remove it. Export it again in a video editor.'))
  return bare
}

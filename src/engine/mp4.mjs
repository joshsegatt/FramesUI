// @ts-check
// Tamanho, duração e som de um MP4, lidos do cabeçalho do arquivo (caixas moov/trak/tkhd/hdlr da ISO 14496-12), sem abrir o vídeo: o que
// chega da nuvem não diz isso, e a montagem do filme precisa saber se os planos têm o mesmo tamanho e se todos têm som.

/** @param {DataView} v @param {number} at @param {number} end @returns {Generator<{ type: string, from: number, to: number }>} */
export function* boxes(v, at, end) {
  while (at + 8 <= end) {
    let size = v.getUint32(at)
    let head = 8
    if (size === 1 && at + 16 <= end) {
      size = Number(v.getBigUint64(at + 8))
      head = 16
    } else if (size === 0) size = end - at
    if (size < head || at + size > end) return
    yield { type: String.fromCharCode(v.getUint8(at + 4), v.getUint8(at + 5), v.getUint8(at + 6), v.getUint8(at + 7)), from: at + head, to: at + size }
    at += size
  }
}

/**
 * null: não é um MP4 que se lê. picture: quanto dura a imagem (o som pode ir além dela, e seconds é o maior dos dois). frames: quantos quadros, 0 quando
 * o arquivo não diz (gravado em fragmentos). channels: os canais do som.
 * @param {Uint8Array} bytes @returns {{ width: number, height: number, seconds: number, picture: number, frames: number, audio: boolean, channels: number } | null}
 */
export function mp4Info(bytes) {
  try {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const moov = [...boxes(v, 0, bytes.byteLength)].find(b => b.type === 'moov')
    if (!moov) return null
    let [width, height, seconds, picture, frames, scale, audio, channels] = [0, 0, 0, 0, 0, 0, false, 0]
    /** Uma caixa da tabela de amostras da trilha. @param {{ from: number, to: number } | undefined} at @param {string} type */
    const table = (at, type) => {
      for (const t of ['minf', 'stbl', type]) at = at && [...boxes(v, at.from, at.to)].find(x => x.type === t)
      return at
    }
    for (const b of boxes(v, moov.from, moov.to)) {
      if (b.type === 'mvhd') {
        const long = v.getUint8(b.from) === 1
        scale = v.getUint32(b.from + (long ? 20 : 12))
        const length = long ? Number(v.getBigUint64(b.from + 24)) : v.getUint32(b.from + 16)
        seconds = scale ? length / scale : 0
      }
      if (b.type !== 'trak') continue
      const inside = [...boxes(v, b.from, b.to)]
      const [tkhd, mdia] = [inside.find(x => x.type === 'tkhd'), inside.find(x => x.type === 'mdia')]
      const hdlr = mdia && [...boxes(v, mdia.from, mdia.to)].find(x => x.type === 'hdlr')
      if (!tkhd || !hdlr) continue
      const kind = String.fromCharCode(...bytes.subarray(hdlr.from + 8, hdlr.from + 12))
      if (kind === 'soun' && !audio) {
        audio = true
        // stsd: a descrição do som começa depois de 8 bytes, e os canais ficam 24 adiante dela.
        const about = table(mdia, 'stsd')
        channels = about && about.from + 34 <= about.to ? v.getUint16(about.from + 32) : 1
      }
      if (kind !== 'vide' || width) continue
      // Vídeo de pé gravado deitado traz a rotação na matriz (o termo b não é zero): os lados trocam.
      const m = tkhd.to - 44
      const lasts = v.getUint8(tkhd.from) === 1 ? Number(v.getBigUint64(tkhd.from + 28)) : v.getUint32(tkhd.from + 20)
      picture = scale ? lasts / scale : 0
      ;[width, height] = [v.getUint32(tkhd.to - 8) / 65536, v.getUint32(tkhd.to - 4) / 65536].map(Math.round)
      if (v.getInt32(m + 4) !== 0) [width, height] = [height, width]
      // stts: quantos quadros de cada duração. A soma é o total.
      const at = table(mdia, 'stts')
      if (at) for (let i = at.from + 8; i + 8 <= at.to; i += 8) frames += v.getUint32(i)
    }
    return width && height ? { width, height, seconds, picture: picture || seconds, frames, audio, channels } : null
  } catch {
    return null
  }
}

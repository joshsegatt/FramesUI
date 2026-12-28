// @ts-check
// Leitor de FLAC: o motor só grava som em FLAC, MP3 ou Opus, e a mistura do som do filme (soundmix.mjs) precisa das amostras. Só o que o
// motor escreve e o que a especificação (RFC 9639) manda aceitar: 8 a 24 bits, até 8 canais. Puro e testado contra o ffmpeg.

/** @typedef {{ rate: number, channels: Float32Array[] }} Pcm */

const RATES = [0, 88200, 176400, 192000, 8000, 16000, 22050, 24000, 32000, 44100, 48000, 96000]
const DEPTHS = [0, 8, 12, 0, 16, 20, 24, 32]
/** Os preditores fixos de ordem 0 a 4. */
const FIXED = [[], [1], [2, -1], [3, -3, 1], [4, -6, 4, -1]]
const broken = () => new Error('Broken FLAC file.')

/** @param {Uint8Array} b @returns {Pcm} */
export function decodeFlac(b) {
  if (b.length < 42 || b[0] !== 0x66 || b[1] !== 0x4c || b[2] !== 0x61 || b[3] !== 0x43) throw broken()
  let at = 4
  let [rate, count, depth, total] = [0, 0, 0, 0]
  for (let last = false; !last; ) {
    if (at + 4 > b.length) throw broken()
    last = !!(b[at] & 0x80)
    const type = b[at] & 0x7f
    const size = (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]
    const p = at + 4
    if (type === 0) {
      if (p + 18 > b.length) throw broken()
      rate = (b[p + 10] << 12) | (b[p + 11] << 4) | (b[p + 12] >> 4)
      count = ((b[p + 12] >> 1) & 7) + 1
      depth = (((b[p + 12] & 1) << 4) | (b[p + 13] >> 4)) + 1
      total = (b[p + 13] & 15) * 2 ** 32 + ((b[p + 14] << 24) >>> 0) + (b[p + 15] << 16) + (b[p + 16] << 8) + b[p + 17]
    }
    at = p + size
  }
  if (!rate || !depth || depth > 24) throw broken()

  // Leitura bit a bit.
  let bit = 0
  const bits = (/** @type {number} */ n) => {
    let v = 0
    while (n > 0) {
      if (at >= b.length) throw broken()
      const free = 8 - bit
      const take = Math.min(free, n)
      v = v * 2 ** take + ((b[at] >> (free - take)) & ((1 << take) - 1))
      bit += take
      n -= take
      if (bit === 8) (bit = 0), at++
    }
    return v
  }
  const signed = (/** @type {number} */ n) => {
    const v = bits(n)
    return n && v >= 2 ** (n - 1) ? v - 2 ** n : v
  }
  const unary = () => {
    let n = 0
    while (!bits(1)) n++
    return n
  }

  /** @type {Float32Array[][]} */
  const blocks = []
  let done = 0
  while (at + 2 < b.length && (!total || done < total)) {
    if (b[at] !== 0xff || (b[at + 1] & 0xfc) !== 0xf8) throw broken()
    bits(16)
    const [sizeCode, rateCode, layout, depthCode] = [bits(4), bits(4), bits(4), bits(3)]
    bits(1)
    // O número do quadro, no jeito do UTF-8: só o tamanho interessa.
    const lead = bits(8)
    for (let mask = 0x40; lead & 0x80 && lead & mask; mask >>= 1) bits(8)
    const size = sizeCode === 1 ? 192 : sizeCode < 6 ? 576 << (sizeCode - 2) : sizeCode === 6 ? bits(8) + 1 : sizeCode === 7 ? bits(16) + 1 : 256 << (sizeCode - 8)
    if (rateCode === 12) bits(8)
    else if (rateCode > 12) bits(16)
    if (!sizeCode || rateCode === 15 || (rateCode < 12 && rateCode && RATES[rateCode] !== rate)) throw broken()
    bits(8) // a soma do cabeçalho
    const deep = DEPTHS[depthCode] || depth
    const lanes = layout < 8 ? layout + 1 : 2
    if (layout > 10 || lanes !== count) throw broken()
    /** @type {Float64Array[]} */
    const out = []
    for (let c = 0; c < lanes; c++) {
      // O canal da diferença entre os dois lados tem um bit a mais.
      const side = (layout === 8 && c === 1) || (layout === 9 && c === 0) || (layout === 10 && c === 1)
      out.push(subframe(size, deep + (side ? 1 : 0)))
    }
    if (bit) (bit = 0), at++
    at += 2 // a soma do quadro
    const [x, y] = out
    if (layout === 8) for (let i = 0; i < size; i++) y[i] = x[i] - y[i]
    else if (layout === 9) for (let i = 0; i < size; i++) x[i] += y[i]
    else if (layout === 10)
      for (let i = 0; i < size; i++) {
        const mid = x[i] * 2 + (y[i] & 1)
        ;[x[i], y[i]] = [(mid + y[i]) / 2, (mid - y[i]) / 2]
      }
    const top = 2 ** (deep - 1)
    blocks.push(out.map(l => Float32Array.from(l, v => v / top)))
    done += size
  }

  /** @param {number} size @param {number} deep @returns {Float64Array} */
  function subframe(size, deep) {
    bits(1)
    const type = bits(6)
    const wasted = bits(1) ? unary() + 1 : 0
    deep -= wasted
    const x = new Float64Array(size)
    if (type === 0) x.fill(signed(deep))
    else if (type === 1) for (let i = 0; i < size; i++) x[i] = signed(deep)
    else {
      const lpc = type >= 32
      const order = lpc ? type - 31 : type - 8
      if (order < 0 || (!lpc && order > 4) || order > size) throw broken()
      for (let i = 0; i < order; i++) x[i] = signed(deep)
      let [shift, weights] = [0, FIXED[order] ?? []]
      if (lpc) {
        const precision = bits(4) + 1
        shift = signed(5)
        if (precision === 16 || shift < 0) throw broken()
        weights = Array.from({ length: order }, () => signed(precision))
      }
      // O resto, em códigos de Rice.
      const method = bits(2)
      if (method > 1) throw broken()
      const parts = 2 ** bits(4)
      const each = size / parts
      const wide = method ? 5 : 4
      for (let p = 0, i = order; p < parts; p++) {
        const k = bits(wide)
        const raw = k === 2 ** wide - 1 ? bits(5) : -1
        for (const end = each * (p + 1); i < end; i++) {
          if (raw >= 0) x[i] = signed(raw)
          else {
            const u = unary() * 2 ** k + bits(k)
            x[i] = u % 2 ? -(u + 1) / 2 : u / 2
          }
        }
      }
      const scale = 2 ** shift
      for (let i = order; i < size; i++) {
        let sum = 0
        for (let j = 0; j < order; j++) sum += weights[j] * x[i - 1 - j]
        x[i] += Math.floor(sum / scale)
      }
    }
    if (wasted) for (let i = 0; i < size; i++) x[i] *= 2 ** wasted
    return x
  }

  if (total && done < total) throw broken()
  const length = total || done
  const channels = Array.from({ length: count }, (_, c) => {
    const lane = new Float32Array(length)
    let p = 0
    for (const block of blocks) {
      lane.set(p + block[c].length > length ? block[c].subarray(0, length - p) : block[c], p)
      p += block[c].length
    }
    return lane
  })
  return { rate, channels }
}

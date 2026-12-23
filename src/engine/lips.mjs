// @ts-check
// A boca acompanha o áudio? Contas puras, usadas pelo eval:lips: o volume por quadro de um .wav e a abertura da boca nos pontos do rosto.

/** Volume (RMS) por quadro de um .wav de 16 bits. @param {Uint8Array} bytes @param {number} fps @returns {number[]} */
export function loudness(bytes, fps) {
  const b = Buffer.from(bytes)
  if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') throw new Error('Not a WAV file.')
  let [rate, channels, bits] = [0, 0, 0]
  for (let at = 12; at + 8 <= b.length; at += 8 + b.readUInt32LE(at + 4) + (b.readUInt32LE(at + 4) & 1)) {
    const id = b.toString('latin1', at, at + 4)
    if (id === 'fmt ') [channels, rate, bits] = [b.readUInt16LE(at + 10), b.readUInt32LE(at + 12), b.readUInt16LE(at + 22)]
    if (id !== 'data') continue
    if (bits !== 16 || !rate || !channels) throw new Error('Only 16-bit WAV.')
    const end = Math.min(b.length, at + 8 + b.readUInt32LE(at + 4))
    const step = channels * 2
    const total = Math.floor((end - at - 8) / step)
    return Array.from({ length: Math.floor((total / rate) * fps) }, (_, f) => {
      const [from, to] = [Math.floor((f * rate) / fps), Math.floor(((f + 1) * rate) / fps)]
      let sum = 0
      for (let i = from; i < to; i++) sum += (b.readInt16LE(at + 8 + i * step) / 32768) ** 2
      return Math.sqrt(sum / Math.max(1, to - from))
    })
  }
  throw new Error('No sound in the WAV file.')
}

/** Abertura da boca por quadro (lábio de dentro, sobre a altura do rosto); null sem rosto. @param {any[]} frames saída do SDPoseKeypointExtractor */
export const mouths = frames =>
  frames.map(f => {
    const k = f?.people?.[0]?.face_keypoints_2d
    const p = (/** @type {number} */ i) => [k[i * 3], k[i * 3 + 1], k[i * 3 + 2]]
    if (!Array.isArray(k) || k.length < 67 * 3) return null
    const [top, low, brow, chin] = [p(62), p(66), p(27), p(8)]
    const face = Math.hypot(brow[0] - chin[0], brow[1] - chin[1])
    return top[2] > 0 && low[2] > 0 && face > 0 ? Math.hypot(top[0] - low[0], top[1] - low[1]) / face : null
  })

/** Correlação, só nos quadros em que as duas têm valor. @param {(number | null)[]} a @param {number[]} b @param {number} lag */
function alike(a, b, lag) {
  /** @type {[number, number][]} */
  const pairs = []
  a.forEach((v, i) => v !== null && b[i - lag] !== undefined && pairs.push([v, b[i - lag]]))
  if (pairs.length < 10) return 0
  const [ma, mb] = [0, 1].map(k => pairs.reduce((n, p) => n + p[k], 0) / pairs.length)
  let [ab, aa, bb] = [0, 0, 0]
  for (const [x, y] of pairs) (ab += (x - ma) * (y - mb)), (aa += (x - ma) ** 2), (bb += (y - mb) ** 2)
  return aa > 1e-9 && bb > 1e-9 ? ab / Math.sqrt(aa * bb) : 0 // parado: a sobra da conta não é movimento
}

/** Média de 3 quadros: a boca não fecha entre duas letras. @param {number[]} v */
const smooth = v => v.map((_, i) => (v[Math.max(0, i - 1)] + v[i] + v[Math.min(v.length - 1, i + 1)]) / 3)

/**
 * match: a maior semelhança com até 8 quadros de atraso (lag: negativo é a boca antes do som); shifted: a mesma busca com o áudio 1 a 3 s fora do lugar (o controle).
 * @param {any[]} frames @param {number[]} loud
 */
export function lipScore(frames, loud) {
  const open = mouths(frames)
  const sound = smooth(loud)
  const best = (/** @type {number[]} */ lags) => lags.map(lag => ({ lag, v: alike(open, sound, lag) })).sort((a, b) => b.v - a.v)[0]
  const near = best([-8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8])
  const away = [24, 36, 48, 60, 72, -24, -36, -48, -60, -72].map(d => best([-8, -4, 0, 4, 8].map(k => d + k)).v)
  const limit = Math.max(...sound) * 0.08
  const mean = (/** @type {boolean} */ on) => {
    const v = /** @type {number[]} */ (open.filter((o, i) => o !== null && sound[i] !== undefined && sound[i] > limit === on))
    return v.length ? v.reduce((n, x) => n + x, 0) / v.length : 0
  }
  return { match: near.v, lag: near.lag, shifted: away.reduce((n, v) => n + v, 0) / away.length, talking: mean(true), silent: mean(false), faces: open.filter(o => o !== null).length / Math.max(1, open.length) }
}

/**
 * Quanto da letra pedida aparece, na ordem, no que foi ouvido (eval:music): de 0 a 1, por palavra; em japonês e chinês, por letra.
 * @param {string} lyrics @param {string} heard
 */
export function heardShare(lyrics, heard) {
  const parts = (/** @type {string} */ t) => {
    const clean = t.replace(/\[[^\]\n]*\]/g, ' ').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').normalize('NFC')
    return /[\u3040-\u30ff\u4e00-\u9fff]/.test(clean) ? [...clean].filter(c => /\p{L}/u.test(c)) : (clean.match(/[\p{L}\p{N}']+/gu) ?? [])
  }
  const [want, got] = [parts(lyrics), parts(heard)]
  if (!want.length) return 0
  let row = new Array(got.length + 1).fill(0)
  for (const w of want) {
    const next = [0]
    got.forEach((g, j) => next.push(g === w ? row[j] + 1 : Math.max(row[j + 1], next[j])))
    row = next
  }
  return row[got.length] / want.length
}

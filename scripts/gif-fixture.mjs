// Casos de referência do GIF do app (src/engine/animation.mjs) para o teste do nó FramesSaveGIF do Frames Engine
// (tests-unit/frames_test/fixtures/gif_js.json no motor). Mudou encodeGif ou gifTiming: rode de novo e leve o arquivo ao motor.
// Uso: node scripts/gif-fixture.mjs <caminho do gif_js.json>
import { encodeGif, gifTiming } from '../src/engine/animation.mjs'
import { writeFileSync } from 'node:fs'
let s = 12345
const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 2 ** 32)
const frame = (w, h, f) => {
  const data = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = f(x, y)
    const p = (y * w + x) * 4
    data.set([r, g, b, 255], p)
  }
  return { data, width: w, height: h }
}
const clamp = v => Math.max(0, Math.min(255, Math.round(v)))
const cases = {
  noise: Array.from({ length: 4 }, () => frame(37, 23, () => [rnd() * 256 | 0, rnd() * 256 | 0, rnd() * 256 | 0])),
  gradient: [frame(64, 40, (x, y) => [x * 4, y * 6, 255 - x * 2])],
  still: Array.from({ length: 6 }, (_, i) => frame(50, 30, (x, y) => {
    const inSquare = x >= 5 + i * 6 && x < 15 + i * 6 && y >= 8 && y < 20
    const n = (rnd() - 0.5) * 6
    return inSquare ? [230, 40, 40] : [clamp(40 + x * 3 + n), clamp(90 + y * 2 + n), clamp(160 - x + n)]
  })),
  big: Array.from({ length: 2 }, () => frame(120, 90, () => [rnd() * 256 | 0, rnd() * 256 | 0, rnd() * 256 | 0])),
  // Exatamente no limite do "quase igual": as duas cores estão a 4 * 8² = 256, e near é 256.
  edge: [0, 1, 0, 1].map(i => frame(8, 8, () => [100, 100 + 8 * i, 100])),
  flat: Array.from({ length: 3 }, () => frame(16, 16, () => [10, 20, 30])),
}
const OPTS = { edge: { near: 256, dither: 0 } }
const out = { cases: {}, timing: [] }
for (const [name, frames] of Object.entries(cases)) {
  const delays = frames.map((_, i) => 4 + i)
  const rgb = frames.map(f => Buffer.from(f.data.filter((_, k) => k % 4 !== 3)).toString('base64'))
  out.cases[name] = { width: frames[0].width, height: frames[0].height, frames: rgb, delays, opts: OPTS[name] ?? {}, gif: Buffer.from(encodeGif(frames, delays, OPTS[name] ?? {})).toString('base64') }
}
for (const [count, fps] of [[121, 24], [97, 24.000000001], [81, 16], [150, 30], [10, 7.5], [1, 24], [60, 29.97], [33, 15], [49, 12.5], [240, 60]]) out.timing.push({ count, fps, ...gifTiming(count, fps) })
writeFileSync(process.argv[2], JSON.stringify(out))
console.log(Object.fromEntries(Object.entries(out.cases).map(([k, v]) => [k, Buffer.from(v.gif, 'base64').length])))

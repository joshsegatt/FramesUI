import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { encodeGif, frameOf, framePrompt, gifTiming, indexFrame, loopPrompt, loopSize, lzw, palette, videoSeconds } from '../src/engine/animation.mjs'

/** Decodificador mínimo de GIF, só para o teste: devolve tamanho, repetição, tempos e os pixels RGB de cada quadro. */
function decodeGif(buf) {
  let p = 0
  const u8 = () => buf[p++]
  const u16 = () => buf[p++] | (buf[p++] << 8)
  assert.equal(Buffer.from(buf.subarray(0, 6)).toString(), 'GIF89a')
  p = 6
  const width = u16()
  const height = u16()
  const packed = u8()
  p += 2
  const table = buf.subarray(p, p + 3 * (1 << ((packed & 7) + 1)))
  p += table.length
  const frames = []
  const delays = []
  const transparent = []
  let loop = null
  // Cor transparente do quadro: nela fica o pixel do quadro de antes (descarte 1).
  let clearIndex = null
  const blocks = () => {
    const out = []
    for (let n = u8(); n; n = u8()) out.push(...buf.subarray(p, (p += n)))
    return out
  }
  for (;;) {
    const kind = u8()
    if (kind === 0x3b) break
    if (kind === 0x21) {
      const label = u8()
      const data = blocks()
      if (label === 0xf9) {
        delays.push(data[1] | (data[2] << 8))
        clearIndex = data[0] & 1 ? data[3] : null
      }
      if (label === 0xff && Buffer.from(data.slice(0, 11)).toString() === 'NETSCAPE2.0') loop = data[12] | (data[13] << 8)
      continue
    }
    assert.equal(kind, 0x2c)
    p += 8
    assert.equal(u8() & 0x80, 0, 'sem paleta local')
    const min = u8()
    const data = blocks()
    // LZW de volta.
    const clear = 1 << min
    let size = min + 1
    let dict = []
    const reset = () => {
      dict = Array.from({ length: clear + 2 }, (_, i) => [i])
      size = min + 1
    }
    reset()
    let bit = 0
    const read = () => {
      let code = 0
      for (let i = 0; i < size; i++, bit++) code |= ((data[bit >> 3] >> (bit & 7)) & 1) << i
      return code
    }
    const out = []
    let prev = null
    for (;;) {
      const code = read()
      if (code === clear) {
        reset()
        prev = null
        continue
      }
      if (code === clear + 1) break
      const entry = code < dict.length ? dict[code] : [...prev, prev[0]]
      out.push(...entry)
      if (prev) dict.push([...prev, entry[0]])
      if (dict.length === 1 << size && size < 12) size++
      prev = entry
    }
    const last = frames.at(-1)
    frames.push(Uint8Array.from(out.flatMap((i, n) => (i === clearIndex ? [last[n * 3], last[n * 3 + 1], last[n * 3 + 2]] : [table[i * 3], table[i * 3 + 1], table[i * 3 + 2]]))))
    transparent.push(out.filter(i => i === clearIndex).length)
  }
  return { width, height, loop, delays, frames, transparent }
}

/** Quadro RGBA com cores do centro das caixas de 15 bits (a paleta as guarda exatas). */
const frame = (width, height, color) => {
  const data = new Uint8Array(width * height * 4)
  for (let p = 0; p < width * height; p++) {
    const [r, g, b] = color(p % width, Math.floor(p / width))
    data.set([r * 8 + 4, g * 8 + 4, b * 8 + 4, 255], p * 4)
  }
  return { data, width, height }
}
const rgb = f => Uint8Array.from([...Array(f.width * f.height).keys()].flatMap(p => [f.data[p * 4], f.data[p * 4 + 1], f.data[p * 4 + 2]]))

test('animação: o pontilhado clareia e escurece o cinza em blocos de 4×4', () => {
  const gray = frame(8, 8, () => [16, 16, 16])
  // Cada tom de cinza tem como índice o próprio nível de 5 bits.
  const table = new Uint8Array(1 << 15)
  for (let i = 0; i < 32; i++) table[(i << 10) | (i << 5) | i] = i

  const plain = indexFrame(gray, table, { dither: 0 })
  assert.deepEqual(plain, new Uint8Array(64).fill(16))

  const dotted = indexFrame(gray, table)
  assert.deepEqual(new Set(dotted), new Set([15, 16, 17]))
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      assert.equal(dotted[y * 8 + x], dotted[(y % 4) * 8 + (x % 4)])
    }
  }
})

test('animação: GIF volta igual aos quadros, repete para sempre e guarda o tempo de cada quadro', () => {
  // 3 quadros de 37x23 com até 8x7x4 = 224 cores: cabe na paleta (255 com a transparente), então os pixels voltam exatos.
  const frames = [0, 1, 2].map(n => frame(37, 23, (x, y) => [(x + n * 5) % 8, (y % 7) + 10, ((x * y + n) % 4) + 20]))
  const gif = decodeGif(encodeGif(frames, [8, 7, 9], { dither: 0, near: 0 }))
  assert.deepEqual([gif.width, gif.height, gif.loop, gif.delays], [37, 23, 0, [8, 7, 9]])
  assert.equal(gif.frames.length, 3)
  gif.frames.forEach((f, i) => assert.deepEqual(f, rgb(frames[i]), `quadro ${i}`))
})

test('animação: o que não muda de um quadro para outro vai transparente, e a imagem continua igual', () => {
  // Fundo parado com um quadrado que anda: só ele é redesenhado.
  const frames = [0, 1, 2].map(n => frame(64, 40, (x, y) => (x >= n * 10 && x < n * 10 + 8 && y >= 10 && y < 18 ? [31, 0, 0] : [x % 4, y % 4, 5])))
  const gif = decodeGif(encodeGif(frames, [10, 10, 10], { dither: 0, near: 0 }))
  gif.frames.forEach((f, i) => assert.deepEqual(f, rgb(frames[i]), `quadro ${i}`))
  assert.equal(gif.transparent[0], 0)
  // Mudam só os 64 pontos de onde o quadrado saiu e os 64 aonde chegou.
  assert.deepEqual(gif.transparent.slice(1), [64 * 40 - 128, 64 * 40 - 128])
})

test('animação: cor quase igual fica como estava; mudança de verdade passa', () => {
  // Quadro 2: metade de cima muda um degrau no azul (não se vê), metade de baixo vira vermelho.
  const a = frame(16, 16, () => [10, 10, 10])
  const b = frame(16, 16, (x, y) => (y < 8 ? [10, 10, 11] : [31, 0, 0]))
  const gif = decodeGif(encodeGif([a, b], [10, 10], { dither: 0 }))
  assert.equal(gif.transparent[1], 16 * 8)
  assert.deepEqual(gif.frames[1].subarray(0, 3), rgb(a).subarray(0, 3), 'em cima continua o de antes')
  assert.deepEqual(gif.frames[1].subarray(16 * 8 * 3, 16 * 8 * 3 + 3), Uint8Array.from([252, 4, 4]))
})

test('animação: LZW passa dos 4096 códigos (CLEAR no meio) sem estragar a imagem', () => {
  // Ruído com muitas cores: a tabela enche várias vezes.
  let s = 7
  const rand = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) % 6
  const f = frame(300, 200, () => [rand(), rand() + 6, rand() + 12])
  const gif = decodeGif(encodeGif([f], [10], { dither: 0, near: 0 }))
  assert.deepEqual(gif.frames[0], rgb(f))
  assert.equal(lzw(new Uint8Array(0))[0], 8)
})

test('animação: paleta de no máximo 256 cores mesmo com milhares de cores no vídeo', () => {
  const f = frame(64, 64, (x, y) => [x % 32, y % 32, (x + y) % 32])
  const { count, colors } = palette([f])
  assert.ok(count <= 256 && count > 200, String(count))
  assert.equal(colors.length, 256 * 3)
})

test('animação: tamanho pelo lado maior, par, sem passar do vídeo', () => {
  assert.deepEqual(loopSize(1280, 704, 'medium'), { width: 480, height: 264 })
  assert.deepEqual(loopSize(704, 1280, 'small'), { width: 176, height: 320 })
  assert.deepEqual(loopSize(640, 352, 'large'), { width: 640, height: 352 })
})

test('animação: GIF pula quadros acima de 15 por segundo e a soma dos tempos é a duração do vídeo', () => {
  const { picks, delays } = gifTiming(121, 24)
  assert.equal(picks.length, 61)
  assert.deepEqual(picks.slice(0, 3), [0, 2, 4])
  assert.equal(delays.reduce((a, b) => a + b, 0), Math.round((121 * 100) / 24))
  // O último quadro escolhido (o 120 de 121) cobre só um quadro do vídeo.
  assert.ok(delays.slice(0, -1).every(d => d === 8 || d === 9), delays.join())
  assert.equal(delays.at(-1), 4)
  assert.equal(gifTiming(30, 12).picks.length, 30)
})

test('animação: o pedido lê o vídeo da pasta de saída; WebP no fps do vídeo, GIF devolve os quadros', () => {
  const webp = loopPrompt({ file: 'Frames_00003_.mp4', format: 'webp', width: 480, height: 264 })
  assert.equal(webp.video.inputs.file, 'Frames_00003_.mp4 [output]')
  assert.deepEqual(webp.save.inputs.fps, ['parts', 2])
  assert.deepEqual([webp.scale.inputs.width, webp.scale.inputs.height], [480, 264])
  assert.equal(webp.frames, undefined)
  const gif = loopPrompt({ file: 'a.mp4', format: 'gif', width: 320, height: 176 })
  assert.equal(gif.frames.class_type, 'PreviewImage')
  assert.equal(gif.save, undefined)
})

test('animação: duração do MP4 pelo cabeçalho', () => {
  const seconds = videoSeconds(readFileSync('src/renderer/assets/vitrine/falesia.mp4'))
  assert.ok(seconds > 1 && seconds < 20, String(seconds))
  assert.equal(videoSeconds(new Uint8Array(100)), null)
})

test('último quadro: só o fim do vídeo é aberto, e o quadro sai sem mudar de tamanho', () => {
  const g = framePrompt('Frames_00003_.mp4')
  assert.equal(g.video.inputs.file, 'Frames_00003_.mp4 [output]')
  assert.equal(g.tail.inputs.start_time, -2)
  assert.deepEqual(g.parts.inputs.video, ['tail', 0], 'os quadros saem do pedaço, não do vídeo inteiro')
  assert.deepEqual(Object.values(g).map(n => n.class_type), ['LoadVideo', 'Video Slice', 'GetVideoComponents', 'ImageFromBatch', 'SaveImage'])
})

test('último quadro: a prévia vazia do LoadVideo, que vem antes, não é o quadro', () => {
  const png = new Uint8Array([0x89, 0x50])
  const preview = { node: 'video', bytes: new Uint8Array(0) }
  assert.equal(frameOf([preview, { node: 'save', bytes: png }]), png)
  assert.equal(frameOf([{ node: 'save', bytes: png }, preview]), png)
  assert.equal(frameOf([preview]), undefined)
})

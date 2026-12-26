// @ts-check
// Animação a partir de um vídeo do histórico: GIF ou WebP animado, sem som, num tamanho menor que o vídeo.
// - WebP: tudo no motor (LoadVideo -> GetVideoComponents -> ImageScale -> SaveAnimatedWEBP, no fps do vídeo).
// - GIF: o ComfyUI não tem nó de GIF. Ele entrega os quadros (PreviewImage) e o GIF é montado aqui, sem dependência:
//   uma paleta só para o clipe inteiro (corte pela mediana num histograma de 15 bits), para as cores não piscarem de um
//   quadro para outro; pontilhado ordenado 4x4, que não "anda" entre quadros como o de difusão de erro; e LZW.
//   No Frames Engine, o nó FramesSaveGIF faz o mesmo GIF, byte a byte, dentro do motor (gifNode): os quadros não saem como PNG.

/**
 * O último quadro de um vídeo do Histórico, no tamanho dele. Só os 2 segundos do fim são abertos: um filme inteiro na memória passa de
 * 10 GB. Dois e não um porque o som pode ser um pouco mais longo que a imagem. O índice vai além do fim de propósito: o nó para no último.
 * @param {string} file vídeo na pasta de saída do motor
 */
export const framePrompt = file => ({
  video: { class_type: 'LoadVideo', inputs: { file: `${file} [output]` } },
  tail: { class_type: 'Video Slice', inputs: { video: ['video', 0], start_time: -2, duration: 0, strict_duration: false } },
  parts: { class_type: 'GetVideoComponents', inputs: { video: ['tail', 0] } },
  last: { class_type: 'ImageFromBatch', inputs: { image: ['parts', 0], batch_index: 4095, length: 1 } },
  save: { class_type: 'SaveImage', inputs: { images: ['last', 0], filename_prefix: 'Frames_frame' } },
})

export const LOOP_FORMATS = /** @type {const} */ (['gif', 'webp'])
/** @typedef {typeof LOOP_FORMATS[number]} LoopFormat */
// Lado maior de cada tamanho. Nunca maior que o vídeo.
export const LOOP_SIZES = /** @type {const} */ ({ small: 320, medium: 480, large: 720 })
/** @typedef {keyof typeof LOOP_SIZES} LoopSize */
// GIF acima disso fica pesado e quase não muda o movimento: quadros a mais são pulados.
export const GIF_MAX_FPS = 15

const even = (/** @type {number} */ n) => Math.max(2, Math.round(n / 2) * 2)
/** Tamanho da animação: o lado maior no tamanho escolhido, na proporção do vídeo. */
export function loopSize(/** @type {number} */ width, /** @type {number} */ height, /** @type {LoopSize} */ size) {
  const scale = Math.min(1, LOOP_SIZES[size] / Math.max(width, height))
  return { width: even(width * scale), height: even(height * scale) }
}

/**
 * Pedido ao motor. file: o vídeo na pasta de saída do motor. gifNode: o motor tem o FramesSaveGIF; seconds: a duração gravada
 * no vídeo, que dá o tempo de cada quadro (sem ela, 24 quadros por segundo, como o GIF montado no app).
 * @param {{ file: string, format: LoopFormat, width: number, height: number, gifNode?: boolean, seconds?: number | null }} p
 */
export function loopPrompt({ file, format, width, height, gifNode = false, seconds = null }) {
  /** @type {Record<string, { class_type: string, inputs: Record<string, unknown> }>} */
  const g = {
    video: { class_type: 'LoadVideo', inputs: { file: `${file} [output]` } },
    parts: { class_type: 'GetVideoComponents', inputs: { video: ['video', 0] } },
    scale: { class_type: 'ImageScale', inputs: { image: ['parts', 0], upscale_method: 'lanczos', width, height, crop: 'disabled' } },
  }
  if (format === 'webp') {
    g.save = { class_type: 'SaveAnimatedWEBP', inputs: { images: ['scale', 0], filename_prefix: 'Frames_loop', fps: ['parts', 2], lossless: false, quality: 85, method: 'default' } }
  } else if (gifNode) {
    g.save = { class_type: 'FramesSaveGIF', inputs: { images: ['scale', 0], filename_prefix: 'Frames_loop', fps: 24, seconds: seconds && seconds > 0 ? seconds : 0 } }
  } else {
    g.frames = { class_type: 'PreviewImage', inputs: { images: ['scale', 0] } }
  }
  return g
}

/**
 * Duração de um MP4 ou MOV em segundos, pelo cabeçalho (mvhd); null se não achar.
 * @param {Uint8Array} bytes
 */
export function videoSeconds(bytes) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const at = b.indexOf('mvhd')
  if (at < 0 || at + 32 > b.length) return null
  const v = b[at + 4]
  const [scale, length] = v === 1 ? [b.readUInt32BE(at + 24), Number(b.readBigUInt64BE(at + 28))] : [b.readUInt32BE(at + 16), b.readUInt32BE(at + 20)]
  return scale > 0 && length > 0 ? length / scale : null
}

/**
 * Quais quadros entram no GIF e quanto cada um fica na tela (centésimos de segundo, a unidade do GIF).
 * O tempo de cada um é arredondado sobre o acumulado, para a duração total bater com a do vídeo.
 * @param {number} count quadros do vídeo @param {number} fps
 */
export function gifTiming(count, fps) {
  const step = Math.max(1, Math.ceil(fps / GIF_MAX_FPS))
  /** @type {number[]} */
  const picks = []
  for (let i = 0; i < count; i += step) picks.push(i)
  const at = (/** @type {number} */ i) => Math.round((i * 100) / fps)
  const delays = picks.map((i, n) => Math.max(2, at(n + 1 < picks.length ? picks[n + 1] : count) - at(i)))
  return { picks, delays }
}

/** @typedef {{ data: Uint8Array, width: number, height: number }} Frame RGBA ou BGRA (bgra: true) */

const key15 = (/** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)

/**
 * Paleta de até max cores (256 no máximo) para todos os quadros: corte pela mediana sobre o histograma de 15 bits.
 * @param {Frame[]} frames @param {{ bgra?: boolean, max?: number }} [o]
 */
export function palette(frames, { bgra = false, max = 256 } = {}) {
  const hist = new Uint32Array(32768)
  const [ri, bi] = bgra ? [2, 0] : [0, 2]
  // Até uns 4 milhões de pontos olhados: o resto não muda a paleta.
  const total = frames.reduce((n, f) => n + f.width * f.height, 0)
  const step = Math.max(1, Math.floor(total / 4_000_000))
  for (const f of frames) for (let p = 0; p < f.width * f.height; p += step) hist[key15(f.data[p * 4 + ri], f.data[p * 4 + 1], f.data[p * 4 + bi])]++
  const bins = []
  for (let k = 0; k < 32768; k++) if (hist[k]) bins.push(k)
  const part = (/** @type {number} */ k, /** @type {number} */ c) => (k >> (10 - 5 * c)) & 31
  /** @param {number[]} list */
  const boxOf = list => {
    let count = 0
    const lo = [31, 31, 31]
    const hi = [0, 0, 0]
    for (const k of list) {
      count += hist[k]
      for (let c = 0; c < 3; c++) {
        const v = part(k, c)
        if (v < lo[c]) lo[c] = v
        if (v > hi[c]) hi[c] = v
      }
    }
    const span = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]
    const axis = span.indexOf(Math.max(...span))
    return { list, count, axis, size: span[axis] }
  }
  const boxes = [boxOf(bins)]
  while (boxes.length < max) {
    // A caixa com mais pontos vezes a maior largura: corta onde mais erra.
    let best = -1
    for (let i = 0; i < boxes.length; i++) if (boxes[i].size > 0 && (best < 0 || boxes[i].count * boxes[i].size > boxes[best].count * boxes[best].size)) best = i
    if (best < 0) break
    const { list, axis, count } = boxes[best]
    list.sort((a, b) => part(a, axis) - part(b, axis))
    let seen = 0
    let cut = 1
    for (; cut < list.length - 1; cut++) if ((seen += hist[list[cut - 1]]) * 2 >= count) break
    boxes.splice(best, 1, boxOf(list.slice(0, cut)), boxOf(list.slice(cut)))
  }
  const colors = new Uint8Array(256 * 3)
  boxes.forEach((box, i) => {
    const sum = [0, 0, 0]
    for (const k of box.list) for (let c = 0; c < 3; c++) sum[c] += (part(k, c) * 8 + 4) * hist[k]
    for (let c = 0; c < 3; c++) colors[i * 3 + c] = Math.round(sum[c] / Math.max(1, box.count))
  })
  return { colors, count: Math.max(1, boxes.length) }
}

/** Cor mais próxima da paleta para cada uma das 32768 cores de 15 bits. @param {{ colors: Uint8Array, count: number }} pal */
function nearest({ colors, count }) {
  const table = new Uint8Array(32768)
  for (let k = 0; k < 32768; k++) {
    const r = ((k >> 10) & 31) * 8 + 4
    const g = ((k >> 5) & 31) * 8 + 4
    const b = (k & 31) * 8 + 4
    let best = 0
    let dist = Infinity
    for (let i = 0; i < count; i++) {
      const dr = r - colors[i * 3]
      const dg = g - colors[i * 3 + 1]
      const db = b - colors[i * 3 + 2]
      const d = dr * dr * 2 + dg * dg * 4 + db * db * 3
      if (d < dist) [dist, best] = [d, i]
    }
    table[k] = best
  }
  return table
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

/**
 * Índices da paleta de um quadro, com pontilhado ordenado (amplitude: 0 desliga).
 * @param {Frame} f @param {Uint8Array} table @param {{ bgra?: boolean, dither?: number }} [o]
 */
export function indexFrame(f, table, { bgra = false, dither = 12 } = {}) {
  const [ri, bi] = bgra ? [2, 0] : [0, 2]
  const out = new Uint8Array(f.width * f.height)
  const clamp = (/** @type {number} */ v) => (v < 0 ? 0 : v > 255 ? 255 : v)
  for (let y = 0, p = 0; y < f.height; y++) {
    for (let x = 0; x < f.width; x++, p++) {
      const d = dither ? (BAYER[((y & 3) << 2) | (x & 3)] / 16 - 0.5) * dither : 0
      out[p] = table[key15(clamp(f.data[p * 4 + ri] + d), clamp(f.data[p * 4 + 1] + d), clamp(f.data[p * 4 + bi] + d))]
    }
  }
  return out
}

/**
 * LZW do GIF (código mínimo de 8 bits, até 12), já em sub-blocos de até 255 bytes.
 * @param {Uint8Array} indices
 */
export function lzw(indices) {
  const MIN = 8
  const CLEAR = 1 << MIN
  const EOI = CLEAR + 1
  const bytes = []
  let acc = 0
  let bits = 0
  let size = MIN + 1
  const emit = (/** @type {number} */ code) => {
    acc |= code << bits
    bits += size
    while (bits >= 8) {
      bytes.push(acc & 255)
      acc >>>= 8
      bits -= 8
    }
  }
  // Tabela prefixo*256+cor -> código; a geração evita limpar 1 milhão de posições a cada CLEAR.
  const codes = new Int16Array(4096 * 256)
  const gen = new Uint16Array(4096 * 256)
  let now = 1
  let next = EOI + 1
  emit(CLEAR)
  if (indices.length) {
    let prefix = indices[0]
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i]
      const key = prefix * 256 + k
      if (gen[key] === now) {
        prefix = codes[key]
        continue
      }
      emit(prefix)
      if (next === 4096) {
        emit(CLEAR)
        next = EOI + 1
        size = MIN + 1
        if (++now === 65536) {
          gen.fill(0)
          now = 1
        }
      } else {
        if (next >= 1 << size) size++
        codes[key] = next++
        gen[key] = now
      }
      prefix = k
    }
    emit(prefix)
  }
  emit(EOI)
  if (bits > 0) bytes.push(acc & 255)
  const out = [MIN]
  for (let i = 0; i < bytes.length; i += 255) {
    const piece = bytes.slice(i, i + 255)
    out.push(piece.length, ...piece)
  }
  out.push(0)
  return Uint8Array.from(out)
}

/**
 * GIF animado que repete para sempre. delays em centésimos de segundo, um por quadro.
 * near: diferença (ao quadrado, com peso por canal) abaixo da qual o pixel fica como estava; 0 só aceita o igual.
 * @param {Frame[]} frames todos do mesmo tamanho @param {number[]} delays @param {{ bgra?: boolean, dither?: number, near?: number }} [o]
 */
export function encodeGif(frames, delays, o = {}) {
  if (!frames.length) throw new Error('No frames')
  const { width, height } = frames[0]
  if (frames.some(f => f.width !== width || f.height !== height)) throw new Error('Frames of different sizes')
  // A cor 255 fica para "igual ao quadro de antes" (transparente): o que não mudou vira sequências longas, que o LZW encolhe.
  const pal = palette(frames, { ...o, max: frames.length > 1 ? 255 : 256 })
  const table = nearest(pal)
  const le = (/** @type {number} */ n) => [n & 255, (n >> 8) & 255]
  /** @type {Uint8Array | null} */
  let before = null
  /** @type {Uint8Array[]} */
  const parts = [
    Uint8Array.from([...Buffer.from('GIF89a'), ...le(width), ...le(height), 0xf7, 0, 0]),
    pal.colors,
    // NETSCAPE2.0: repetir para sempre.
    Uint8Array.from([0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0]),
  ]
  // Quase igual também conta como igual: abaixo de um degrau da paleta a diferença não se vê, e o vídeo gerado muda um
  // pouco em todo pixel a cada quadro. A comparação é com o que está na tela (shown), então o erro não se acumula.
  const near = o.near ?? 400
  const c = pal.colors
  frames.forEach((f, i) => {
    const now = indexFrame(f, table, o)
    let sent = now
    if (before) {
      const shown = before
      sent = new Uint8Array(now.length)
      for (let p = 0; p < now.length; p++) {
        const [a, b] = [now[p] * 3, shown[p] * 3]
        const d = 2 * (c[a] - c[b]) ** 2 + 4 * (c[a + 1] - c[b + 1]) ** 2 + 3 * (c[a + 2] - c[b + 2]) ** 2
        if (now[p] === shown[p] || d < near) sent[p] = 255
        else [sent[p], shown[p]] = [now[p], now[p]]
      }
    } else before = Uint8Array.from(now)
    // Controle do quadro: fica na tela (descarte 1) pelo tempo dele, com a cor 255 transparente a partir do segundo;
    // descritor sem paleta própria.
    parts.push(Uint8Array.from([0x21, 0xf9, 4, i ? 0x05 : 0x04, ...le(delays[i] ?? 10), 255, 0, 0x2c, 0, 0, 0, 0, ...le(width), ...le(height), 0]))
    parts.push(lzw(sent))
  })
  parts.push(Uint8Array.from([0x3b]))
  return Buffer.concat(parts)
}

/**
 * O quadro que o framePrompt devolveu. Não é o primeiro da lista: o LoadVideo do motor também devolve uma prévia, vazia e antes dele.
 * @template {{ node: string, bytes: Uint8Array }} T @param {T[]} outputs
 */
export const frameOf = outputs => outputs.find(o => o.node === 'save' && o.bytes.length)?.bytes

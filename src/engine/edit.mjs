// @ts-check
// Editar uma imagem dizendo o que mudar, com ou sem uma área pintada. Modelo: FLUX.2 Klein 4B (Apache-2.0: uso comercial liberado).
// Modelo e método escolhidos em 2026-12-14, com as mesmas edições (pôr, tirar, trocar, texto, rosto, roupa) numa RX 9070:
// - Klein: 7 a 9 s, acertou as 9 com pintura. Qwen-Image-2.1-Turbo: 20 s e um pouco mais exato no lugar, mas proíbe uso comercial.
//   Qwen-Image-Edit-2511: 38 s e 29 GB. MOSS-Image: 68 s e risca a foto. Mage-Flow: cobre a foto com formas pretas.
// - o modelo recebe só o pedaço em volta da pintura, ampliado para perto de 1 milhão de pixels: objeto pequeno sai com detalhe;
// - a pintura vai como segunda imagem, em preto e branco, e a geração fica presa numa folga larga em volta dela: sem a segunda
//   imagem ele erra o lugar; sem a folga, a mancha branca vaza para a foto;
// - o texto não pode dizer "mask" (ele põe máscara no rosto) nem "white" (a mancha aparecia em volta do objeto em 10 de 16 gerações;
//   sem a palavra, em nenhuma);
// - no fim, só o que mudou encostado na pintura volta para a original, com a cor acertada na emenda. O resto da imagem continua com
//   os pixels dela.

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */
/** Imagem crua, 4 bytes por pixel (a ordem das cores não importa aqui). @typedef {{ data: Uint8Array | Buffer, width: number, height: number }} Pixels */
/** Pintura: um byte por pixel, acima de 127 é pintado. @typedef {{ data: Uint8Array, width: number, height: number }} Paint */
/** @typedef {{ x: number, y: number, width: number, height: number }} Box */

export const EDIT_TEMPLATE = 'image_flux2_klein_image_edit_4b_distilled'
export const EDIT_MODEL = 'FLUX.2 Klein 4B'
export const EDIT_STEPS = 4
/** Modelos de texto que servem: o compacto, que já vem com o Z-Image, e o inteiro, que o fluxo do motor pede (2 GB maior). */
export const EDIT_ENCODERS = ['qwen_3_4b_fp8_mixed.safetensors', 'qwen_3_4b.safetensors']
/** Fluxo que traz o modelo de texto compacto. */
export const EDIT_ENCODER_TEMPLATE = 'image_z_image_turbo_int8'
/** Tamanho de cada arquivo, em bytes, lido no disco em 2026-12-14. @type {Record<string, number>} */
export const EDIT_SIZES = { 'flux-2-klein-4b-fp8.safetensors': 4_070_624_520, 'flux2-vae.safetensors': 336_213_556, 'qwen_3_4b_fp8_mixed.safetensors': 5_631_994_051, 'qwen_3_4b.safetensors': 8_044_982_048 }

const by32 = (/** @type {number} */ n) => Math.max(32, Math.round(n / 32) * 32)

/**
 * O pedaço da imagem que vai ao modelo e o tamanho com que ele vai. Sem pintura, a imagem inteira.
 * @param {number} width @param {number} height @param {Paint | null} paint
 * @returns {{ box: Box, width: number, height: number }}
 */
export function editPlan(width, height, paint) {
  let box = { x: 0, y: 0, width, height }
  const painted = paint && bounds(paint)
  if (painted) {
    const [sx, sy] = [width / paint.width, height / paint.height]
    const [w, h] = [painted.width * sx, painted.height * sy]
    const room = Math.max(Math.max(w, h) * 0.6, 96)
    /** Um lado do recorte: a pintura com folga, com pelo menos 448 pixels, dentro da imagem. @param {number} from @param {number} size @param {number} max */
    const side = (from, size, max) => {
      const want = Math.min(max, Math.max(448, size + room * 2))
      const start = Math.round(Math.min(Math.max(0, from + size / 2 - want / 2), max - want))
      return [start, Math.round(want)]
    }
    const [x, cw] = side(painted.x * sx, w, width)
    const [y, ch] = side(painted.y * sy, h, height)
    box = { x, y, width: cw, height: ch }
  }
  const scale = Math.sqrt((1024 * 1024) / (box.width * box.height))
  return { box, width: by32(box.width * scale), height: by32(box.height * scale) }
}

/** O resultado sai bem menor que a original (mais de 10% dos pixels a menos)? @param {number} width @param {number} height @param {{ width: number, height: number }} to */
export const shrinks = (width, height, to) => to.width * to.height < width * height * 0.9

/** Retângulo do que está pintado; null se não há nada. @param {Paint} paint @returns {Box | null} */
export function bounds({ data, width, height }) {
  let [x0, y0, x1, y1] = [width, height, -1, -1]
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i++)
      if (data[i] > 127) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        y1 = y
      }
  return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }
}

/** A pintura vista pelo recorte, em outro tamanho. @param {Paint} paint @param {number} imageWidth @param {number} imageHeight @param {Box} box @param {number} width @param {number} height @returns {Paint} */
export function cropPaint(paint, imageWidth, imageHeight, box, width, height) {
  const data = new Uint8Array(width * height)
  for (let y = 0, i = 0; y < height; y++) {
    const py = Math.min(paint.height - 1, Math.floor(((box.y + ((y + 0.5) * box.height) / height) / imageHeight) * paint.height))
    for (let x = 0; x < width; x++, i++) {
      const px = Math.min(paint.width - 1, Math.floor(((box.x + ((x + 0.5) * box.width) / width) / imageWidth) * paint.width))
      data[i] = paint.data[py * paint.width + px] > 127 ? 255 : 0
    }
  }
  return { data, width, height }
}

/**
 * A folga em volta da pintura onde o modelo pode mexer: cabe o ombro que ficou de fora do traço e a sombra do objeto. reach: quantas
 * vezes a folga base (o modo Texto usa uma curta, 0,5: com a folga larga o Klein escrevia fora da placa pintada, em 1 de 3).
 * @param {Paint} paint @param {number} [reach] @returns {Paint}
 */
export function roomAround(paint, reach = 3) {
  const { width, height } = paint
  const b = bounds(paint)
  if (!b) return paint
  const room = Math.max(2, Math.round(Math.min(48, Math.max(12, Math.max(b.width, b.height) * 0.12)) * reach))
  const data = grow(Uint8Array.from(paint.data, v => (v > 127 ? 1 : 0)), width, height, room, true).map(v => v * 255)
  return { data, width, height }
}

export const KLEIN_MODEL = 'flux-2-klein-4b-fp8.safetensors'
export const KLEIN_VAE = 'flux2-vae.safetensors'

/**
 * Carregadores e texto do FLUX.2 Klein, iguais em toda ferramenta que usa ele (Editar, Expandir, Trocar a luz, Referências).
 * none: o lado sem texto, para o guia (cfg 1 no destilado).
 * @param {string} encoder @param {string} text @returns {Prompt}
 */
export const kleinBase = (encoder, text) => ({
  model: { class_type: 'UNETLoader', inputs: { unet_name: KLEIN_MODEL, weight_dtype: 'default' } },
  clip: { class_type: 'CLIPLoader', inputs: { clip_name: encoder, type: 'flux2', device: 'default' } },
  vae: { class_type: 'VAELoader', inputs: { vae_name: KLEIN_VAE } },
  text: { class_type: 'CLIPTextEncode', inputs: { clip: ['clip', 0], text } },
  none: { class_type: 'ConditioningZeroOut', inputs: { conditioning: ['text', 0] } },
})

/**
 * O amostrador do Klein destilado (4 passos, euler, cfg 1) até a imagem decodificada em "decode". O latente de partida é o nó
 * "start", que cada ferramenta monta.
 * @param {{ seed: number, width: number, height: number, positive: string, negative: string }} p @returns {Prompt}
 */
export const kleinSample = ({ seed, width, height, positive, negative }) => ({
  noise: { class_type: 'RandomNoise', inputs: { noise_seed: seed } },
  sampler: { class_type: 'KSamplerSelect', inputs: { sampler_name: 'euler' } },
  steps: { class_type: 'Flux2Scheduler', inputs: { steps: EDIT_STEPS, width, height } },
  guide: { class_type: 'CFGGuider', inputs: { model: ['model', 0], positive: [positive, 0], negative: [negative, 0], cfg: 1 } },
  run: { class_type: 'SamplerCustomAdvanced', inputs: { noise: ['noise', 0], guider: ['guide', 0], sampler: ['sampler', 0], sigmas: ['steps', 0], latent_image: ['start', 0] } },
  decode: { class_type: 'VAEDecode', inputs: { samples: ['run', 0], vae: ['vae', 0] } },
})

/**
 * Pedido ao motor: recorta, edita e devolve o recorte de antes e o de depois (na pasta temporária).
 * @param {{ image: string, mask: string | null, room: string | null, encoder: string, text: string, seed: number, plan: ReturnType<typeof editPlan>, rules?: string }} p
 *   image, mask (a pintura) e room (a folga dela): nomes na pasta de entrada; encoder: o modelo de texto; rules: o que vem depois do
 *   pedido (o modo Texto diz que o texto é literal e aparece uma vez)
 * @returns {Prompt}
 */
export function editPrompt({ image, mask, room, encoder, text, seed, plan, rules = '' }) {
  const ask = text.trim().replace(/[.\s]+$/, '')
  const how = (mask
    ? `${ask.charAt(0).toUpperCase()}${ask.slice(1)} in image 1, at the place and size shown by image 2. The scene of image 1 continues naturally behind and around it. Keep the rest of image 1 identical.`
    : `${ask}. Change only what was asked.`) + (rules ? ` ${rules}` : '')
  /** Cada imagem entra como referência nos dois lados, o do texto e o vazio. @param {string} id @param {string} from @param {string[]} after nós de condicionamento de onde continua */
  const reference = (id, from, after) => ({
    [`${id}Latent`]: { class_type: 'VAEEncode', inputs: { pixels: [from, 0], vae: ['vae', 0] } },
    [`${id}Yes`]: { class_type: 'ReferenceLatent', inputs: { conditioning: [after[0], 0], latent: [`${id}Latent`, 0] } },
    [`${id}No`]: { class_type: 'ReferenceLatent', inputs: { conditioning: [after[1], 0], latent: [`${id}Latent`, 0] } },
  })
  const last = mask ? 'mark' : 'photo'
  return {
    in: { class_type: 'LoadImage', inputs: { image } },
    crop: { class_type: 'ImageCrop', inputs: { image: ['in', 0], ...plan.box } },
    ready: { class_type: 'ImageScale', inputs: { image: ['crop', 0], upscale_method: 'lanczos', width: plan.width, height: plan.height, crop: 'disabled' } },
    ...kleinBase(encoder, how),
    ...reference('photo', 'ready', ['text', 'none']),
    ...(mask ? { mask: { class_type: 'LoadImage', inputs: { image: mask } }, ...reference('mark', 'mask', ['photoYes', 'photoNo']) } : {}),
    ...(room
      ? { room: { class_type: 'LoadImageMask', inputs: { image: room, channel: 'red' } }, start: { class_type: 'SetLatentNoiseMask', inputs: { samples: ['photoLatent', 0], mask: ['room', 0] } } }
      : { start: { class_type: 'EmptyFlux2LatentImage', inputs: { width: plan.width, height: plan.height, batch_size: 1 } } }),
    ...kleinSample({ seed, width: plan.width, height: plan.height, positive: `${last}Yes`, negative: `${last}No` }),
    before: { class_type: 'PreviewImage', inputs: { images: ['ready', 0] } },
    after: { class_type: 'PreviewImage', inputs: { images: ['decode', 0] } },
  }
}

/**
 * Pedido que cola o pedaço editado na original, no tamanho dela. A imagem toda mudou: o mesmo caminho, com o recorte do tamanho da
 * imagem e a pintura toda cheia (o pedaço sai do modelo com ~1 MP e volta ao tamanho e à transparência da original).
 * @param {{ image: string, patch: string, alpha: string, box: Box, transparent: boolean, photo?: boolean }} p photo: devolve também a original,
 *   aberta e de pé, para o detalhe dela voltar (carryLight, em relight.mjs)
 * @returns {Prompt}
 */
export function pastePrompt(p) {
  const save = (/** @type {[string, number]} */ images) => ({ class_type: 'SaveImage', inputs: { images, filename_prefix: 'Frames_edit' } })
  const patch = { class_type: 'LoadImage', inputs: { image: p.patch } }
  const { x, y, width, height } = p.box
  const fit = (/** @type {string} */ from) => ({ class_type: 'ImageScale', inputs: { image: [from, 0], upscale_method: 'lanczos', width, height, crop: 'disabled' } })
  return {
    in: { class_type: 'LoadImage', inputs: { image: p.image } },
    patch,
    alpha: { class_type: 'LoadImage', inputs: { image: p.alpha } },
    patchFit: fit('patch'),
    alphaFit: fit('alpha'),
    where: { class_type: 'ImageToMask', inputs: { image: ['alphaFit', 0], channel: 'red' } },
    paste: { class_type: 'ImageCompositeMasked', inputs: { destination: ['in', 0], source: ['patchFit', 0], x, y, resize_source: false, mask: ['where', 0] } },
    ...(p.transparent ? { cut: { class_type: 'JoinImageWithAlpha', inputs: { image: ['paste', 0], alpha: ['in', 1] } } } : {}),
    ...(p.photo ? { before: { class_type: 'PreviewImage', inputs: { images: ['in', 0] } } } : {}),
    save: save([p.transparent ? 'cut' : 'paste', 0]),
  }
}

// --- O que mudou ---------------------------------------------------------------------------------------------------------------

/** Diferença (0 a 255, depois de suavizar) a partir da qual um ponto mudou de verdade, e não só passou pelo modelo. */
const CHANGED = 14
/** Em volta do que mudou, o que mudou menos também entra (a sombra do objeto tirado), até este tanto de pontos. */
const TRACE = 6
const TRACE_REACH = 20
/** Acima desta parte do recorte, a edição é geral (noite, neve, outro estilo): vale ele inteiro. */
const WHOLE = 0.6

/**
 * O modelo às vezes devolve pontos transparentes, que lidos sozinhos são pretos: ali fica a original.
 * @param {Pixels} after com a cor já multiplicada pela transparência (como o Electron entrega) @param {Pixels} before @returns {Pixels}
 */
export function over(after, before) {
  const data = new Uint8Array(after.data)
  for (let i = 0; i < data.length; i += 4) {
    const gap = 255 - data[i + 3]
    if (!gap) continue
    for (let k = 0; k < 3; k++) data[i + k] = Math.min(255, data[i + k] + Math.round((before.data[i + k] * gap) / 255))
    data[i + 3] = 255
  }
  return { data, width: after.width, height: after.height }
}

/**
 * Compara o recorte antes e depois e prepara a colagem. As contas são feitas na metade do tamanho.
 * @param {Pixels} before @param {Pixels} after mesmo tamanho @param {Paint | null} paint pintura no recorte, em qualquer tamanho
 * @returns {{ patch: Uint8Array, alpha: Uint8Array, whole: boolean } | null} patch: 4 bytes por pixel, com a cor acertada; alpha: 1 byte por pixel;
 *   null: nada mudou
 */
export function findEdit(before, after, paint) {
  const { width, height } = before
  const [w, h] = [Math.ceil(width / 2), Math.ceil(height / 2)]
  const n = w * h
  const a = half(before, w, h)
  const b = half(after, w, h)
  /** original menos editada, por cor */
  const diff = a.map((c, k) => blur(c.map((v, i) => v - b[k][i]), w, h, 1))

  /** @type {Uint8Array | null} */
  let painted = null
  if (paint) {
    painted = new Uint8Array(n)
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) painted[i] = paint.data[Math.min(paint.height - 1, Math.floor(((y + 0.5) / h) * paint.height)) * paint.width + Math.min(paint.width - 1, Math.floor(((x + 0.5) / w) * paint.width))] > 127 ? 1 : 0
  }
  // O modelo desloca um pouco a cor da imagem toda: isso não é edição. Deslocamento grande, sim.
  const drift = diff.map(c => {
    const list = painted ? c.filter((_, i) => !painted[i]) : c.slice()
    const mid = list.length > n / 20 ? list.sort()[list.length >> 1] : 0
    return Math.abs(mid) <= 8 ? mid : 0
  })
  const change = new Float32Array(n)
  diff.forEach((c, k) => c.forEach((v, i) => (change[i] = Math.max(change[i], Math.abs(v - drift[k])))))
  let area = Uint8Array.from(change, v => (v > CHANGED ? 1 : 0))
  area = grow(grow(area, w, h, -1), w, h, 1) // pontinhos soltos saem
  area = grow(grow(area, w, h, 2), w, h, -2) // falhas pequenas fecham
  if (painted) area = touching(area, painted, w, h)
  const count = area.reduce((sum, v) => sum + v, 0)
  if (!count) return null

  if (count > n * WHOLE) return { patch: new Uint8Array(after.data), alpha: new Uint8Array(width * height).fill(255), whole: true }

  const near = grow(area, w, h, TRACE_REACH)
  const start = []
  for (let i = 0; i < n; i++) if (area[i]) start.push(i)
  area = reach(start, i => area[i] === 1 || (near[i] === 1 && change[i] > TRACE), w, h)
  area = fillHoles(grow(area, w, h, 4), w, h)
  // Emenda: a diferença de cor medida em volta é levada para dentro, e a parte colada encontra a original sem degrau.
  const known = area.map(v => 1 - v)
  const shift = diff.map(c => blur(spread(c, known, w, h), w, h, 2))
  const soft = blur(Float32Array.from(area, v => v * 255), w, h, 3)
  const patch = new Uint8Array(width * height * 4)
  const alpha = new Uint8Array(width * height)
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i++) {
      for (let k = 0; k < 3; k++) patch[i * 4 + k] = Math.min(255, Math.max(0, Math.round(after.data[i * 4 + k] + sample(shift[k], w, h, x, y))))
      patch[i * 4 + 3] = 255
      alpha[i] = Math.round(sample(soft, w, h, x, y))
    }
  return { patch, alpha, whole: false }
}

/**
 * Recorte que mudou inteiro, dentro de uma imagem maior: some aos poucos nas bordas que não são borda da imagem.
 * @param {Uint8Array} alpha @param {number} width @param {number} height @param {Box} box @param {number} imageWidth @param {number} imageHeight
 */
export function fadeEdges(alpha, width, height, box, imageWidth, imageHeight) {
  const band = Math.round(Math.min(width, height) * 0.06)
  const inside = { left: box.x > 0, top: box.y > 0, right: box.x + box.width < imageWidth, bottom: box.y + box.height < imageHeight }
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i++) {
      const near = Math.min(inside.left ? x : band, inside.top ? y : band, inside.right ? width - 1 - x : band, inside.bottom ? height - 1 - y : band)
      if (near < band) alpha[i] = Math.round((alpha[i] * near) / band)
    }
}

/** Metade do tamanho, uma lista por cor. @param {Pixels} p @param {number} w @param {number} h */
function half({ data, width, height }, w, h) {
  return [0, 1, 2].map(k => {
    const out = new Float32Array(w * h)
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i++) {
        const [x1, y1] = [Math.min(width - 1, x * 2 + 1), Math.min(height - 1, y * 2 + 1)]
        const at = (/** @type {number} */ px, /** @type {number} */ py) => data[(py * width + px) * 4 + k]
        out[i] = (at(x * 2, y * 2) + at(x1, y * 2) + at(x * 2, y1) + at(x1, y1)) / 4
      }
    return out
  })
}

/** Lê uma lista da metade do tamanho num ponto do tamanho inteiro, misturando os vizinhos. @param {Float32Array} c @param {number} w @param {number} h @param {number} x @param {number} y */
function sample(c, w, h, x, y) {
  const [fx, fy] = [Math.min(w - 1, Math.max(0, x / 2 - 0.25)), Math.min(h - 1, Math.max(0, y / 2 - 0.25))]
  const [x0, y0] = [Math.floor(fx), Math.floor(fy)]
  const [x1, y1] = [Math.min(w - 1, x0 + 1), Math.min(h - 1, y0 + 1)]
  const [tx, ty] = [fx - x0, fy - y0]
  return (c[y0 * w + x0] * (1 - tx) + c[y0 * w + x1] * tx) * (1 - ty) + (c[y1 * w + x0] * (1 - tx) + c[y1 * w + x1] * tx) * ty
}

/** Suaviza: três médias seguidas, perto de um desfoque gaussiano. @param {Float32Array} c @param {number} w @param {number} h @param {number} r @returns {Float32Array} */
function blur(c, w, h, r) {
  let from = c
  for (let pass = 0; pass < 3; pass++) {
    from = line(from, w, h, r, 1, w)
    from = line(from, h, w, r, w, 1)
  }
  return from
}
/** Média móvel ao longo de uma direção. @param {Float32Array} c @param {number} len @param {number} lines @param {number} r @param {number} step @param {number} jump */
function line(c, len, lines, r, step, jump) {
  const out = new Float32Array(c.length)
  for (let l = 0; l < lines; l++) {
    const o = l * jump
    const at = (/** @type {number} */ i) => c[o + Math.min(len - 1, Math.max(0, i)) * step]
    let sum = 0
    for (let i = -r; i <= r; i++) sum += at(i)
    for (let i = 0; i < len; i++) {
      out[o + i * step] = sum / (2 * r + 1)
      sum += at(i + r + 1) - at(i - r)
    }
  }
  return out
}

/** Engorda a área em r pontos (r negativo: emagrece). @param {Uint8Array} m @param {number} w @param {number} h @param {number} r @param {boolean} [round] alterna cruz e quadrado: perto de um círculo, para r grande @returns {Uint8Array<ArrayBuffer>} */
function grow(m, w, h, r, round = false) {
  const want = r > 0 ? 1 : 0
  let from = new Uint8Array(m)
  for (let t = 0; t < Math.abs(r); t++) {
    const out = new Uint8Array(from)
    const square = round && t % 2 === 1
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i++)
        if (from[i] !== want && ((square && ((x > 0 && y > 0 && from[i - w - 1] === want) || (x < w - 1 && y > 0 && from[i - w + 1] === want) || (x > 0 && y < h - 1 && from[i + w - 1] === want) || (x < w - 1 && y < h - 1 && from[i + w + 1] === want))) || (x > 0 && from[i - 1] === want) || (x < w - 1 && from[i + 1] === want) || (y > 0 && from[i - w] === want) || (y < h - 1 && from[i + w] === want))) out[i] = want
    from = out
  }
  return from
}

/** Tudo o que se alcança a partir de alguns pontos, andando só por onde dá. @param {number[]} start @param {(i: number) => boolean} open @param {number} w @param {number} h */
function reach(start, open, w, h) {
  const seen = new Uint8Array(w * h)
  const stack = start.filter(i => open(i) && !seen[i] && (seen[i] = 1))
  while (stack.length) {
    const i = /** @type {number} */ (stack.pop())
    const x = i % w
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j] && open(j)) (seen[j] = 1), stack.push(j)
  }
  return seen
}
/** Só as mudanças que encostam na pintura; se nenhuma encosta, todas (o modelo pôs ao lado, e é melhor ver isso do que nada). @param {Uint8Array} area @param {Uint8Array} painted @param {number} w @param {number} h @returns {Uint8Array<ArrayBuffer>} */
function touching(area, painted, w, h) {
  const start = []
  for (let i = 0; i < area.length; i++) if (area[i] && painted[i]) start.push(i)
  return start.length ? reach(start, i => area[i] === 1, w, h) : new Uint8Array(area)
}
/** Buraco cercado pela área vira área. @param {Uint8Array} area @param {number} w @param {number} h @returns {Uint8Array<ArrayBuffer>} */
function fillHoles(area, w, h) {
  const edge = []
  for (let i = 0; i < area.length; i++) if (i < w || i >= area.length - w || i % w === 0 || i % w === w - 1) edge.push(i)
  const outside = reach(edge, i => area[i] === 0, w, h)
  return Uint8Array.from(outside, v => 1 - v)
}

/**
 * Completa os pontos desconhecidos a partir dos conhecidos em volta: reduz pela metade até não sobrar nenhum e volta ampliando.
 * @param {Float32Array} c @param {Uint8Array} known @param {number} w @param {number} h @returns {Float32Array}
 */
function spread(c, known, w, h) {
  if (!known.includes(0)) return c
  if (w <= 1 && h <= 1) return new Float32Array(c.length) // nada conhecido em lugar nenhum
  const [lw, lh] = [Math.ceil(w / 2), Math.ceil(h / 2)]
  const sum = new Float32Array(lw * lh)
  const count = new Float32Array(lw * lh)
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++)
      if (known[i]) {
        const j = (y >> 1) * lw + (x >> 1)
        sum[j] += c[i]
        count[j]++
      }
  const low = spread(sum.map((v, j) => (count[j] ? v / count[j] : 0)), Uint8Array.from(count, v => (v ? 1 : 0)), lw, lh)
  const out = new Float32Array(c)
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (!known[i]) out[i] = sample(low, lw, lh, x, y)
  return out
}

/**
 * O que mudou numa edição, na imagem inteira, com no máximo 1024 de lado (a tela mostra por cima do resultado). alpha: o quanto cada
 * ponto do recorte mudou (o de findEdit), no tamanho do plano; whole: a edição tomou a imagem toda.
 * @param {Uint8Array} alpha @param {ReturnType<typeof editPlan>} plan @param {number} width @param {number} height
 * @returns {{ data: Uint8Array, width: number, height: number }}
 */
export function changedMask(alpha, plan, width, height) {
  const k = Math.min(1, 1024 / Math.max(width, height))
  const [w, h] = [Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k))]
  const data = new Uint8Array(w * h)
  const { box } = plan
  for (let y = 0; y < h; y++) {
    const iy = ((y + 0.5) / h) * height
    if (iy < box.y || iy >= box.y + box.height) continue
    const cy = Math.min(plan.height - 1, Math.floor(((iy - box.y) / box.height) * plan.height))
    for (let x = 0; x < w; x++) {
      const ix = ((x + 0.5) / w) * width
      if (ix < box.x || ix >= box.x + box.width) continue
      const cx = Math.min(plan.width - 1, Math.floor(((ix - box.x) / box.width) * plan.width))
      data[y * w + x] = alpha[cy * plan.width + cx]
    }
  }
  return { data, width: w, height: h }
}

/**
 * O recorte como vai ficar depois da colagem (a original com o pedaço editado por cima, pela transparência da colagem): é o que o
 * modo Texto manda o modelo de visão ler, e não o recorte cru do modelo (que tinha texto que a colagem deixava de fora).
 * @param {Pixels} before @param {{ patch: Uint8Array, alpha: Uint8Array }} found @returns {Uint8Array} 4 bytes por pixel
 */
export function blendPatch(before, { patch, alpha }) {
  const out = new Uint8Array(before.data.length)
  for (let i = 0; i < alpha.length; i++) {
    const a = alpha[i] / 255
    for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round(before.data[i * 4 + k] * (1 - a) + patch[i * 4 + k] * a)
    out[i * 4 + 3] = 255
  }
  return out
}

/**
 * Colagem do modo Texto: a área pintada inteira (com uma borda curta e suave), sem o filtro do findEdit. O texto é a mudança que a
 * pessoa pediu ali, e o filtro, feito para objetos, deixava letras de fora ("SALE 50%" virou "50%" perto de um rosto). Se o modelo
 * escreveu fora da placa, a leitura do que foi colado acusa e vem outra tentativa. also: o que mudou encostado na pintura (a
 * transparência do findEdit), somado: a letra que passa um pouco da borda pintada entra inteira ("FRAMES" saía "FRAM").
 * @param {Pixels} after @param {Paint} paint pintura no recorte, em qualquer tamanho @param {Uint8Array | null} [also]
 * @returns {{ patch: Uint8Array, alpha: Uint8Array, whole: false }}
 */
export function paintedPatch(after, paint, also = null) {
  const { width, height } = after
  const [w, h] = [Math.ceil(width / 2), Math.ceil(height / 2)]
  let area = new Uint8Array(w * h)
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) area[i] = paint.data[Math.min(paint.height - 1, Math.floor(((y + 0.5) / h) * paint.height)) * paint.width + Math.min(paint.width - 1, Math.floor(((x + 0.5) / w) * paint.width))] > 127 ? 1 : 0
  area = grow(area, w, h, Math.max(2, Math.round(Math.min(w, h) * 0.012)), true)
  const soft = blur(Float32Array.from(area, v => v * 255), w, h, 2)
  const patch = new Uint8Array(after.data)
  const alpha = new Uint8Array(width * height)
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i++) {
      patch[i * 4 + 3] = 255
      alpha[i] = Math.max(also?.[i] ?? 0, Math.round(Math.min(255, sample(soft, w, h, x, y))))
    }
  return { patch, alpha, whole: false }
}

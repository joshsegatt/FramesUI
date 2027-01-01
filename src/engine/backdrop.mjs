// @ts-check
// Fundo novo para um recorte (Remover fundo): uma cor, a própria foto desfocada (como o modo retrato do celular) ou uma cena
// descrita. Em todos, o assunto volta no fim com os pixels do recorte, a borda suave do BiRefNet inclusa: o fundo muda, ele não.
// A cena é feita pelo FLUX.2 Klein do Editar (Apache-2.0), sem download novo: o recorte sobre cinza entra como referência e só o
// fundo é gerado (SetLatentNoiseMask, o método do Expandir), com uma folga pequena para dentro da borda, para a luz e a sombra
// encostarem no assunto.
// Testado em 2026-12-16 (RTX 5070 Ti) com pessoa, xícara, gato e farol, em praia, café e estúdio: o assunto fica idêntico e a luz
// combina. Duas coisas mudaram depois do primeiro teste: a cena ganhou "uma vez só" (a xícara voltou em dobro na praia) e o desfoque
// passou a ser feito aqui, sem o assunto (fillBlur): desfocar a foto inteira deixava um halo azul em volta da xícara.

import { editPlan, kleinBase, kleinSample } from './edit.mjs'

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */
export const BACKDROPS = /** @type {const} */ (['color', 'blur', 'scene'])
/** @typedef {(typeof BACKDROPS)[number]} Backdrop */
/** Cores prontas (estúdio, produto, documento): a tela oferece estas e o seletor livre. */
export const BACKDROP_COLORS = ['#ffffff', '#f2efe9', '#d9d9d9', '#1c1c1f', '#000000', '#e9d8c4', '#cfe3f2', '#f6d0d6']
/** Quanto da borda do assunto o Klein pode refazer na cena (pontos no tamanho gerado): a sombra encosta sem o halo do recorte. */
export const EDGE = 6

/** "#rrggbb" vira o número que o EmptyImage do motor pede; cor que não serve vira branco. @param {string} hex */
export const colorInt = hex => (/^#[0-9a-f]{6}$/i.test(hex) ? parseInt(hex.slice(1), 16) : 0xffffff)

/** O pedido de cena ao Klein (texto já em inglês). @param {string} scene */
export const sceneText = scene =>
  `Put the subject of image 1 in a new setting: ${scene.trim().replace(/[.\s]+$/, '')}. Keep the subject exactly as it is, with the same pose, size and place in the frame, and show it only once: no second copy of it anywhere. Build the setting around it with light, shadows, reflections, perspective and color that match, so it looks like one real photo.`

/**
 * Pedido ao motor.
 * @param {{ kind: Backdrop, cut: string, blurred?: string, color?: string, text?: string, encoder?: string, seed?: number, width: number, height: number }} p
 *   cut: o recorte (PNG com transparência) na pasta de resultados; blurred: o fundo desfocado (fillBlur), na pasta de entrada;
 *   text: a cena, em inglês; width e height: o tamanho do recorte
 * @returns {Prompt}
 */
export function backdropPrompt({ kind, cut, blurred, color = '#ffffff', text = '', encoder = '', seed = 0, width, height }) {
  /** @type {Prompt} */
  const graph = {
    cut: { class_type: 'LoadImage', inputs: { image: `${cut} [output]` } },
    // A máscara do LoadImage é o contrário da transparência: invertida, é o assunto.
    keep: { class_type: 'InvertMask', inputs: { mask: ['cut', 1] } },
  }
  if (kind === 'color') {
    graph.back = { class_type: 'EmptyImage', inputs: { width, height, batch_size: 1, color: colorInt(color) } }
  } else if (kind === 'blur') {
    if (!blurred) throw new Error('The blur needs the blurred background (fillBlur).')
    // O fundo já desfocado e pequeno (fillBlur), ampliado de volta: liso, sem o assunto vazando.
    graph.soft = { class_type: 'LoadImage', inputs: { image: blurred } }
    graph.back = { class_type: 'ImageScale', inputs: { image: ['soft', 0], upscale_method: 'bilinear', width, height, crop: 'disabled' } }
  } else {
    const plan = editPlan(width, height, null)
    Object.assign(graph, {
      gray: { class_type: 'EmptyImage', inputs: { width, height, batch_size: 1, color: 0x7f7f7f } },
      flat: { class_type: 'ImageCompositeMasked', inputs: { destination: ['gray', 0], source: ['cut', 0], x: 0, y: 0, resize_source: false, mask: ['keep', 0] } },
      ready: { class_type: 'ImageScale', inputs: { image: ['flat', 0], upscale_method: 'lanczos', width: plan.width, height: plan.height, crop: 'disabled' } },
      ...kleinBase(encoder, sceneText(text)),
      photoLatent: { class_type: 'VAEEncode', inputs: { pixels: ['ready', 0], vae: ['vae', 0] } },
      photoYes: { class_type: 'ReferenceLatent', inputs: { conditioning: ['text', 0], latent: ['photoLatent', 0] } },
      photoNo: { class_type: 'ReferenceLatent', inputs: { conditioning: ['none', 0], latent: ['photoLatent', 0] } },
      // Só o fundo é gerado: a máscara do recorte no tamanho do plano, com a folga para dentro da borda.
      roomImage: { class_type: 'MaskToImage', inputs: { mask: ['cut', 1] } },
      roomFit: { class_type: 'ImageScale', inputs: { image: ['roomImage', 0], upscale_method: 'bilinear', width: plan.width, height: plan.height, crop: 'disabled' } },
      roomMask: { class_type: 'ImageToMask', inputs: { image: ['roomFit', 0], channel: 'red' } },
      room: { class_type: 'GrowMask', inputs: { mask: ['roomMask', 0], expand: EDGE, tapered_corners: true } },
      start: { class_type: 'SetLatentNoiseMask', inputs: { samples: ['photoLatent', 0], mask: ['room', 0] } },
      ...kleinSample({ seed, width: plan.width, height: plan.height, positive: 'photoYes', negative: 'photoNo' }),
      back: { class_type: 'ImageScale', inputs: { image: ['decode', 0], upscale_method: 'lanczos', width, height, crop: 'disabled' } },
    })
  }
  return {
    ...graph,
    paste: { class_type: 'ImageCompositeMasked', inputs: { destination: ['back', 0], source: ['cut', 0], x: 0, y: 0, resize_source: false, mask: ['keep', 0] } },
    save: { class_type: 'SaveImage', inputs: { images: ['paste', 0], filename_prefix: 'Frames_backdrop' } },
  }
}

/** A foto pequena, já de pé, para o fillBlur. @param {string} image na pasta de entrada @param {{ width: number, height: number }} size @returns {Prompt} */
export const smallPrompt = (image, { width, height }) => ({
  in: { class_type: 'LoadImage', inputs: { image } },
  small: { class_type: 'ImageScale', inputs: { image: ['in', 0], upscale_method: 'area', width, height, crop: 'disabled' } },
  show: { class_type: 'PreviewImage', inputs: { images: ['small', 0] } },
})

/** Quanto desfoca: o raio, em fração do lado maior da imagem pequena (como uma lente bem aberta). */
export const BLUR = 0.035

/**
 * Fundo desfocado sem o assunto (como o modo retrato do celular): desfoque normalizado, em que cada ponto mistura só os vizinhos do
 * fundo, então o lugar do assunto se enche com as cores em volta e nada dele vaza. Onde o assunto é largo demais para o raio, um
 * desfoque maior completa. Trabalha numa imagem pequena (o motor amplia de volta).
 * @param {{ data: Uint8Array | Buffer, width: number, height: number }} photo a foto, 4 bytes por pixel
 * @param {Uint8Array | Buffer} alpha o recorte no mesmo tamanho, 4 bytes por pixel: o 4º é a transparência (o assunto é opaco)
 * @returns {Uint8Array} 4 bytes por pixel, no tamanho da foto
 */
export function fillBlur(photo, alpha) {
  const { width: w, height: h } = photo
  const n = w * h
  // Peso: 1 no fundo, 0 no assunto com uma folga (a borda do recorte tem cor do assunto misturada).
  const weight = erode(Float32Array.from({ length: n }, (_, i) => (alpha[i * 4 + 3] < 24 ? 1 : 0)), w, h, 2)
  const channels = [0, 1, 2].map(k => Float32Array.from({ length: n }, (_, i) => photo.data[i * 4 + k] * weight[i]))
  const r = Math.max(2, Math.round(Math.max(w, h) * BLUR))
  const pass = (/** @type {number} */ radius) => [...channels.map(c => boxBlur(c, w, h, radius)), boxBlur(weight, w, h, radius)]
  const near = pass(r)
  const far = pass(r * 5)
  const sum = [0, 0, 0]
  let count = 0
  for (let i = 0; i < n; i++)
    if (weight[i]) {
      for (let k = 0; k < 3; k++) sum[k] += photo.data[i * 4 + k]
      count++
    }
  const mean = sum.map(s => (count ? s / count : 128))
  const out = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) {
    const use = near[3][i] > 0.08 ? near : far[3][i] > 0.01 ? far : null
    for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round(use ? use[k][i] / use[3][i] : mean[k])
    out[i * 4 + 3] = 255
  }
  return out
}

/** Encolhe o que tem peso 1 (a folga em volta do assunto). @param {Float32Array} m @param {number} w @param {number} h @param {number} r */
function erode(m, w, h, r) {
  let from = m
  for (let t = 0; t < r; t++) {
    const next = new Float32Array(from)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        if (from[i] && ((x > 0 && !from[i - 1]) || (x < w - 1 && !from[i + 1]) || (y > 0 && !from[i - w]) || (y < h - 1 && !from[i + w]))) next[i] = 0
      }
    from = next
  }
  return from
}

/** Desfoque de caixa em três passadas (quase gaussiano), nas duas direções. @param {Float32Array} c @param {number} w @param {number} h @param {number} r */
function boxBlur(c, w, h, r) {
  let from = c
  for (let p = 0; p < 3; p++) {
    from = line(from, w, h, r, 1, w)
    from = line(from, h, w, r, w, 1)
  }
  return from
}

/**
 * Uma direção do desfoque: média móvel de largura 2r+1, com a borda repetida.
 * @param {Float32Array} c @param {number} len pontos por linha @param {number} rows linhas @param {number} r @param {number} step passo dentro da linha @param {number} rowStep passo entre linhas
 */
function line(c, len, rows, r, step, rowStep) {
  const out = new Float32Array(c.length)
  const size = 2 * r + 1
  for (let row = 0; row < rows; row++) {
    const base = row * rowStep
    const at = (/** @type {number} */ i) => c[base + Math.min(len - 1, Math.max(0, i)) * step]
    let acc = 0
    for (let i = -r; i <= r; i++) acc += at(i)
    for (let i = 0; i < len; i++) {
      out[base + i * step] = acc / size
      acc += at(i + r + 1) - at(i - r)
    }
  }
  return out
}

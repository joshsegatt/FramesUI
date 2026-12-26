// @ts-check
// Expandir: a imagem ganha mais cena em volta, num formato novo ou só com mais espaço. Modelo: FLUX.2 Klein 4B (o do Editar,
// Apache-2.0), sem download novo. Método escolhido em 2026-12-15 numa RTX 5070 Ti, com paisagem, retrato, produto e farol, 2 seeds cada
// (o fluxo pronto do motor para isso usa o FLUX.1 Fill, de licença não comercial):
// - a imagem com borda cinza como referência e só a borda gerada: o Klein copia a referência e o cinza fica (12 de 12);
// - a tela inteira do zero, com a original como referência e o pedido "zoom out": cena contínua, mas ele escolhe outro enquadramento
//   (a xícara e o astronauta saem menores): a original não cabe de volta no lugar;
// - o que ficou: a original como referência e o miolo da tela preso a ela (SetLatentNoiseMask), só a borda é gerada, e no fim a
//   original volta por cima com a emenda suave. O texto do que entra na área nova é seguido (a vila ao lado do farol).
// A emenda (2026-12-26, RTX 5070 Ti, 5 fotos na mesma seed, scripts/eval-expand.mjs): a borda entrava cinza e o modelo redesenhava 48
// pontos dentro da foto; na colagem os dois desenhos se misturavam, os galhos viravam fumaça e o céu mudava de tom. Com a borda
// espelhada e só 8 pontos de sobra eles continuam pela emenda (detalhe nela: de 0,86 para 0,98 do que há em volta). Recusados olhando:
// colar numa faixa mais curta (a borda aparece), levar a cor da foto para fora (mancha no céu) e gerar sem a referência (outra cena).
// Defeito que continua: o modelo repete na borda o que está na foto (outra pessoa, outro sol, a mesma casa), em 6 de 8 imagens (4 fotos,
// 2 seeds, contadas olhando). Dizer que nada se repete: 5 de 8, e criou outro farol. A referência só depois do primeiro passo: estragou as
// 8. A referência pequena: 5 de 8; tirou a segunda pessoa nas duas da rua, mas repetiu a casa. É o único que vale medir com mais gente.
// Foto grande (2026-12-26): a borda é ampliada sem modelo. Com o Real-ESRGAN ela saiu mais nítida que a própria foto, com pedras e
// galhos artificiais.

import { kleinBase, kleinSample } from './edit.mjs'
import { MAX_PIXELS as MAX_RESULT } from './upscale.mjs'

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */
/** @typedef {import('./edit.mjs').Box} Box */

/** Formatos da tela nova; more: o mesmo formato, com mais espaço em volta. */
export const EXPAND_FORMATS = /** @type {const} */ (['more', '1:1', '4:3', '3:4', '16:9', '9:16'])
/** @typedef {typeof EXPAND_FORMATS[number]} ExpandFormat */
const RATIOS = { '1:1': 1, '4:3': 4 / 3, '3:4': 3 / 4, '16:9': 16 / 9, '9:16': 9 / 16 }
/** Quanto cada lado cresce em "mais espaço" (ou quando o formato pedido já é o da imagem). */
const MORE = 1.4
/** Tela em que o modelo gera a borda: até perto de 2 megapixels a original entra no tamanho dela; imagem pequena sobe para 1 megapixel.
 * Acima disso ela entra diminuída, e no fim a tela é ampliada e a original volta com os pixels dela (full, em expandPlan). */
const MAX_PIXELS = 2_100_000
const MIN_PIXELS = 1024 * 1024
/** O maior lado que os nós de imagem do motor aceitam. */
const MAX_SIDE = 16_384
/** Quanto a área gerada entra na original (meio ponto do modelo: só o que a foto não enche) e quanto a original some por cima dela. */
const OVERLAP = 8
const FEATHER = 32

const by16 = (/** @type {number} */ n) => Math.max(16, Math.round(n / 16) * 16)

/** O formato já é o da imagem (até 4% de diferença): vira mais espaço nesse formato. @param {number} width @param {number} height @param {ExpandFormat} format */
export const sameShape = (width, height, format) => format !== 'more' && Math.abs(Math.log(width / height / RATIOS[format])) < 0.04

/** Onde a original fica na tela nova (Expandir): no meio, numa borda ou num canto. A área nova vai para o outro lado. */
export const EXPAND_ANCHORS = /** @type {const} */ (['center', 'top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'])
/** @typedef {(typeof EXPAND_ANCHORS)[number]} ExpandAnchor */
/** @param {ExpandAnchor} anchor @returns {[number, number]} fração da sobra à esquerda e em cima */
const anchorAt = anchor => [anchor.includes('left') ? 0 : anchor.includes('right') ? 1 : 0.5, anchor.startsWith('top') ? 0 : anchor.startsWith('bottom') ? 1 : 0.5]

/**
 * A tela nova e onde a original fica nela (no meio, numa borda ou num canto).
 * @param {number} width @param {number} height @param {ExpandFormat} format @param {ExpandAnchor} [anchor]
 * @returns {{ width: number, height: number, anchor: ExpandAnchor, box: Box, full: { width: number, height: number, box: Box } | null }}
 *   full: a tela do resultado quando a original entrou diminuída, com ela no tamanho dela (ou menor, se a tela passaria do limite)
 */
export function expandPlan(width, height, format, anchor = /** @type {ExpandAnchor} */ ('center')) {
  let [cw, ch] = [width, height]
  if (format === 'more' || sameShape(width, height, format)) [cw, ch] = [width * MORE, height * MORE]
  else {
    const ratio = RATIOS[format]
    ;[cw, ch] = width / height > ratio ? [width, width / ratio] : [height * ratio, height]
  }
  const area = cw * ch
  const scale = area > MAX_PIXELS ? Math.sqrt(MAX_PIXELS / area) : area < MIN_PIXELS ? Math.sqrt(MIN_PIXELS / area) : 1
  const [W, H] = [by16(cw * scale), by16(ch * scale)]
  const [bw, bh] = [Math.min(W, Math.round(width * scale)), Math.min(H, Math.round(height * scale))]
  const [ax, ay] = anchorAt(anchor)
  const box = { x: Math.floor((W - bw) * ax), y: Math.floor((H - bh) * ay), width: bw, height: bh }
  if (scale >= 1) return { width: W, height: H, anchor, box, full: null }
  let grow = 1 / scale
  /** Um lado: a original com o tamanho dela, e a tela na mesma proporção que ela cresceu, para a emenda casar. @param {number} all @param {number} at @param {number} part @param {number} own */
  const side = (all, at, part, own) => {
    const size = Math.round(own * scale * grow)
    const whole = Math.round((all * size) / part)
    return { size, whole, at: at + part === all ? whole - size : Math.round((at * size) / part) }
  }
  const both = () => [side(W, box.x, bw, width), side(H, box.y, bh, height)]
  let [x, y] = both()
  // O limite vale para o tamanho já arredondado: com um ponto a mais, o resultado não abriria nas outras ferramentas.
  while (x.whole * y.whole > MAX_RESULT || Math.max(x.whole, y.whole) > MAX_SIDE) {
    grow *= Math.min(0.999, Math.sqrt(MAX_RESULT / (x.whole * y.whole)), MAX_SIDE / Math.max(x.whole, y.whole))
    ;[x, y] = both()
  }
  return { width: W, height: H, anchor, box, full: { width: x.whole, height: y.whole, box: { x: x.at, y: y.at, width: x.size, height: y.size } } }
}

/**
 * A tela com a original no lugar dela e, em volta, ela mesma espelhada, no nó mirror: o que encosta na foto combina com ela, e os
 * pontos presos da beirada não se contaminam (com cinza, o tom da cena mudava ali).
 * @param {ReturnType<typeof expandPlan>} plan @returns {{ nodes: Prompt, mirror: string }}
 */
function mirrorAround({ width, height, box }) {
  /** @type {Prompt} */
  const nodes = {}
  let last = 'fit'
  const add = (/** @type {string} */ id, /** @type {string} */ class_type, /** @type {Record<string, unknown>} */ inputs) => {
    nodes[id] = { class_type, inputs }
    last = id
  }
  /** Num sentido: a foto e o espelho dela, dobrados até cobrir a tela (uma foto fina pediria centenas de cópias), e o corte que a deixa
   * no lugar, sempre dentro da primeira cópia (o motor só corta até MAX_SIDE). @param {'x' | 'y'} axis @param {number} size @param {number} before @param {number} whole */
  const grow = (axis, size, before, whole) => {
    if (whole === size) return
    const from = last
    const join = (/** @type {string} */ id, /** @type {string} */ one, /** @type {string} */ two) =>
      add(id, 'ImageStitch', { image1: [one, 0], direction: axis === 'x' ? 'right' : 'down', match_image_size: false, spacing_width: 0, spacing_color: 'white', image2: [two, 0] })
    const ahead = Math.ceil(before / size) // cópias antes da foto
    const skip = ahead * size - before
    add(`${axis}Flip`, 'ImageFlip', { image: [from, 0], flip_method: axis === 'x' ? 'y-axis: horizontally' : 'x-axis: vertically' })
    if (ahead % 2) join(`${axis}2`, last, from)
    else join(`${axis}2`, from, last)
    for (let n = 2; n * size < skip + whole; n *= 2) join(`${axis}${n * 2}`, last, last)
    add(`${axis}Crop`, 'ImageCrop', { image: [last, 0], width: axis === 'x' ? whole : width, height: axis === 'x' ? box.height : whole, x: axis === 'x' ? skip : 0, y: axis === 'x' ? 0 : skip })
  }
  grow('x', box.width, box.x, width)
  grow('y', box.height, box.y, height)
  return { nodes, mirror: last }
}

/**
 * Pedido ao motor: a original no meio da tela, a borda gerada com ela como referência, e ela de volta por cima.
 * @param {{ image: string, encoder: string, text: string, seed: number, plan: ReturnType<typeof expandPlan> }} p
 *   image: a original na pasta de entrada; text: o que entra na área nova, em inglês, ou vazio
 * @returns {Prompt}
 */
export function expandPrompt({ image, encoder, text, seed, plan }) {
  const add = text.trim().replace(/[.\s]+$/, '')
  const how = `Zoom out: show more of the scene around image 1, continuing it naturally beyond its borders with the same style, light and perspective.${add ? ` In the new areas: ${add}.` : ''} Keep the content of image 1 identical, at the ${plan.anchor === 'center' ? 'center' : plan.anchor.replace('-', ' ')}.`
  const { width, height, box } = plan
  const [left, top] = [box.x, box.y]
  const [right, bottom] = [width - box.width - left, height - box.height - top]
  const full = plan.full
  const around = mirrorAround(plan)
  const back = full?.box ?? box
  const feather = Math.round((FEATHER * back.width) / box.width)
  return {
    in: { class_type: 'LoadImage', inputs: { image } },
    fit: { class_type: 'ImageScale', inputs: { image: ['in', 0], upscale_method: 'lanczos', width: box.width, height: box.height, crop: 'disabled' } },
    pad: { class_type: 'ImagePadForOutpaint', inputs: { image: ['fit', 0], left, top, right, bottom, feathering: 0 } },
    ...kleinBase(encoder, how),
    photoLatent: { class_type: 'VAEEncode', inputs: { pixels: ['fit', 0], vae: ['vae', 0] } },
    photoYes: { class_type: 'ReferenceLatent', inputs: { conditioning: ['text', 0], latent: ['photoLatent', 0] } },
    photoNo: { class_type: 'ReferenceLatent', inputs: { conditioning: ['none', 0], latent: ['photoLatent', 0] } },
    // O miolo fica preso à original; só a borda, com a sobra para dentro, é gerada (do pad só se usa a máscara).
    ...around.nodes,
    padLatent: { class_type: 'VAEEncode', inputs: { pixels: [around.mirror, 0], vae: ['vae', 0] } },
    room: { class_type: 'GrowMask', inputs: { mask: ['pad', 1], expand: OVERLAP, tapered_corners: true } },
    start: { class_type: 'SetLatentNoiseMask', inputs: { samples: ['padLatent', 0], mask: ['room', 0] } },
    ...kleinSample({ seed, width, height, positive: 'photoYes', negative: 'photoNo' }),
    // A original volta com os pixels dela, sumindo aos poucos só nos lados que cresceram.
    solid: { class_type: 'SolidMask', inputs: { value: 1, width: back.width, height: back.height } },
    soft: { class_type: 'FeatherMask', inputs: { mask: ['solid', 0], left: left ? feather : 0, top: top ? feather : 0, right: right ? feather : 0, bottom: bottom ? feather : 0 } },
    ...(full
      ? {
          canvas: { class_type: 'ImageScale', inputs: { image: ['decode', 0], upscale_method: 'lanczos', width: full.width, height: full.height, crop: 'disabled' } },
          whole: { class_type: 'ImageScale', inputs: { image: ['in', 0], upscale_method: 'lanczos', width: back.width, height: back.height, crop: 'disabled' } },
        }
      : {}),
    paste: { class_type: 'ImageCompositeMasked', inputs: { destination: [full ? 'canvas' : 'decode', 0], source: [full ? 'whole' : 'fit', 0], x: back.x, y: back.y, resize_source: false, mask: ['soft', 0] } },
    save: { class_type: 'SaveImage', inputs: { images: ['paste', 0], filename_prefix: 'Frames_expand' } },
  }
}

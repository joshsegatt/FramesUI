// @ts-check
// Trocar a luz: a mesma foto com outra iluminação. Modelo: FLUX.2 Klein 4B (o do Editar, Apache-2.0), sem download novo.
// Escolhido em 2026-12-15 numa RTX 5070 Ti: 5 luzes x 4 fotos (rua à noite, retrato, café, paisagem) x 2 seeds = 40 de 40 com o mesmo
// rosto, os mesmos objetos e o mesmo enquadramento, mudando só luz, sombra e reflexo. O fluxo pronto do motor para isso é o Qwen Image
// Edit 2509 com LoRA, 31,7 GB.

import { editPlan, editPrompt, shrinks } from './edit.mjs'

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */

/** Cada luz pronta, como o modelo a recebe. */
export const LIGHTS = {
  golden: 'warm golden hour sunlight coming low from the side, long soft shadows',
  overcast: 'soft diffuse overcast daylight, gentle shadows',
  studio: 'clean soft studio lighting from a large softbox, neutral white balance',
  night: 'cool blue moonlight at night, dim and moody, with warm practical lights glowing',
  neon: 'pink and cyan neon light coming from both sides, dark surroundings',
  spotlight: 'a single hard spotlight from above, deep shadows and high contrast',
}
/** @typedef {keyof typeof LIGHTS} Light */
export const LIGHT_NAMES = /** @type {Light[]} */ (Object.keys(LIGHTS))

/** De onde vem a luz principal (opcional): vai no pedido como uma frase a mais. */
export const LIGHT_FROM = /** @type {const} */ (['left', 'right', 'top', 'front', 'behind'])
/** @typedef {(typeof LIGHT_FROM)[number]} LightFrom */

/**
 * Pedido ao motor: a foto inteira com a luz nova, salva como resultado.
 * @param {{ image: string, encoder: string, light: Light | null, text: string, seed: number, width: number, height: number, from?: LightFrom | null }} p
 *   light: uma luz pronta; text: a luz descrita pela pessoa, em inglês (vale quando não há light); from: de onde vem a luz
 * @returns {Prompt}
 */
export function relightPrompt({ image, encoder, light, text, seed, width, height, from = null }) {
  const how = (light ? LIGHTS[light] : text.trim().replace(/[.\s]+$/, '')) || LIGHTS.studio
  const plan = editPlan(width, height, null)
  const graph = editPrompt({ image, mask: null, room: null, encoder, text: how, seed, plan })
  graph.text.inputs.text = `Relight this photo with ${how}. Keep everything else identical: the same subjects, faces, poses, objects, materials, composition and camera angle. Change only the lighting, shadows and reflections.${from ? ` The main light comes from ${from === 'behind' ? 'behind the subject' : from === 'front' ? 'the front' : from === 'top' ? 'above' : `the ${from}`}.` : ''}`
  // Foto maior que o resultado: volta inteira, aberta e de pé como o motor a viu, para carryLight.
  if (shrinks(width, height, plan)) graph.before.inputs.images = ['in', 0]
  else delete graph.before
  graph.after = { class_type: 'SaveImage', inputs: { images: ['decode', 0], filename_prefix: 'Frames_light' } }
  return graph
}

/** @typedef {import('./edit.mjs').Pixels} Pixels */

/** Média numa janela de 9 por 9 em volta de cada pixel. @param {Float32Array} v @param {number} w @param {number} h */
function around(v, w, h) {
  const R = 4
  /** Uma direção: a soma anda, entra um e sai outro. @param {Float32Array} from @param {number} lines @param {number} size @param {number} step @param {number} next */
  const pass = (from, lines, size, step, next) => {
    const to = new Float32Array(from.length)
    for (let l = 0; l < lines; l++) {
      const at = (/** @type {number} */ i) => from[l * next + Math.min(size - 1, Math.max(0, i)) * step]
      let sum = 0
      for (let i = -R; i <= R; i++) sum += at(i)
      for (let i = 0; i < size; i++) {
        to[l * next + i * step] = sum / (2 * R + 1)
        sum += at(i + R + 1) - at(i - R)
      }
    }
    return to
  }
  return pass(pass(v, h, w, 1, w), w, h, w, 1)
}

/**
 * Com que força o detalhe da foto volta em cada lugar: a luz dali (mais claro, mais forte), vezes o quanto do desenho da foto ficou no
 * resultado do modelo. Onde a luz nova é névoa ou sombra lisa, ou a borda saiu do lugar, volta pouco: em 2026-12-26, na RTX 5070 Ti, só com
 * a luz as folhas de um vale apareciam em relevo no meio da névoa, e as bordas de uma rua ganhavam uma linha dupla. Descontar também
 * pela semelhança dos dois desenhos tirava cílios e poros: esta conta (a covariância sobre a variância) já cai quando eles não casam.
 * @param {Float32Array} was brilho da foto diminuída @param {Float32Array} now brilho do resultado @param {number} w @param {number} h
 * @param {boolean} [redrawn] ver carryLight
 */
export function detailGain(was, now, w, h, redrawn = false) {
  const mean = (/** @type {(i: number) => number} */ of) => around(Float32Array.from(was, (_, i) => of(i)), w, h)
  const [a, b, aa, ab] = [mean(i => was[i]), mean(i => now[i]), mean(i => was[i] ** 2), mean(i => was[i] * now[i])]
  // Lugar liso nos dois (diferenças de até uns 2 níveis) não diz nada sobre o desenho: vale só a luz, sem passar da
  // força da foto (um canto preto que virou névoa clara trazia a textura dele de volta).
  const FLAT = 4
  return around(
    was.map((_, i) => {
      const light = redrawn ? 0 : Math.min(1, (b[i] + 8) / (a[i] + 8))
      const [vary, both] = [Math.max(0, aa[i] - a[i] ** 2), Math.max(0, ab[i] - a[i] * b[i])]
      return Math.min(2, (both + FLAT * light) / (vary + FLAT))
    }),
    w,
    h,
  )
}

/**
 * Quanto do desenho da foto o modelo manteve: a parte dos quadros de 16 com textura em que o detalhe mais fino dos dois casa.
 * Os dois são suavizados antes: o modelo põe grão de filme no preto e branco, e o grão, de um pixel, escondia o desenho (2026-12-26).
 * Mudar pede medir de novo (scripts/eval-relight.mjs --edits), junto com REDRAWN.
 * @param {Float32Array} was brilho da foto diminuída @param {Float32Array} now brilho do resultado @param {number} w @param {number} h
 */
export function sameDrawing(was, now, w, h) {
  /** 1-2-1 nas duas direções. @param {Float32Array} v */
  const soft = v => {
    const across = v.map((c, i) => (v[i % w ? i - 1 : i] + 2 * c + v[(i + 1) % w ? i + 1 : i]) / 4)
    return across.map((c, i) => (across[i < w ? i : i - w] + 2 * c + across[i + w < v.length ? i + w : i]) / 4)
  }
  ;[was, now] = [soft(was), soft(now)]
  const fine = (/** @type {Float32Array} */ v, /** @type {number} */ i) => {
    let sum = 0
    for (let y = -w; y <= w; y += w) sum += v[i + y - 1] + v[i + y] + v[i + y + 1]
    return v[i] - sum / 9
  }
  // Quadros de textura forte e fraca, e em quantos o desenho casa. Quem diz é a forte, que o grão não esconde; a foto que quase não a tem
  // (areia, tecido, pele: menos de 2% dos quadros) vale pela fraca. Mais liso que isso não diz nada.
  let [strong, strongKept, weak, weakKept, all] = [0, 0, 0, 0, 0]
  for (let by = 1; by + 16 < h; by += 16) for (let bx = 1; bx + 16 < w; bx += 16) {
    let [aa, bb, ab] = [0, 0, 0]
    for (let y = by; y < by + 16; y++) for (let x = bx; x < bx + 16; x++) {
      const [a, b] = [fine(was, y * w + x), fine(now, y * w + x)]
      aa += a * a
      bb += b * b
      ab += a * b
    }
    all++
    const same = Number(ab > 0.5 * Math.sqrt(aa * bb))
    if (aa / 256 >= 4) (strong++, (strongKept += same))
    else if (aa / 256 >= 1 / 4) (weak++, (weakKept += same))
  }
  if (strong > all / 50) return strongKept / strong
  return strong + weak ? (strongKept + weakKept) / (strong + weak) : 0
}
/**
 * Abaixo disto a edição redesenhou a imagem (anime, aquarela, neve, chuva) e nenhum detalhe da foto volta: a textura dela aparecia por
 * cima do desenho. Medido em 24 edições da RTX 5070 Ti em 2026-12-26, inteiras e em 1,5 e 1,92 vez: até 56% nesses, menos uma chuva que
 * manteve o desenho (74%, e o detalhe fica bem nela); de 86% a 100% em outono e preto e branco (a rua no outono, 51%, fica fora), e o
 * preto e branco com 20 níveis de grão ainda dá 75%. Na dúvida fica como o modelo fez, que é só menos nítido.
 */
const REDRAWN = 2 / 3

/**
 * A foto em w por h, três valores por ponto: a média exata, em que o ponto que cai entre dois do menor conta para os dois na medida de cada
 * um. Contando inteiro num só (1 ou 2 por quadro, em 1,92 vez), a foto serrilhava, o detalhe voltava errado e o sameDrawing não reconhecia
 * o desenho (2026-12-26). @param {Pixels} photo @param {number} w @param {number} h até o tamanho da foto
 */
function reduced({ width: W, height: H, data }, w, h) {
  const small = new Float32Array(w * h * 3)
  /** Em que ponto do menor cada um cai, e quanto dele (1: inteiro; o resto vai ao seguinte). @param {number} big @param {number} size */
  const falls = (big, size) => Array.from({ length: big }, (_, i) => {
    const at = Math.floor((i * size) / big)
    return /** @type {[number, number]} */ ([at, Math.min(1, ((at + 1 - (i * size) / big) * big) / size)])
  })
  const [cols, rows] = [falls(W, w), falls(H, h)]
  const line = new Float32Array((w + 1) * 3)
  const area = (W * H) / (w * h)
  for (let y = 0, i = 0; y < H; y++) {
    line.fill(0)
    for (let x = 0; x < W; x++, i += 4) {
      const [at, part] = cols[x]
      for (let c = 0; c < 3; c++) {
        line[at * 3 + c] += data[i + c] * part
        line[at * 3 + 3 + c] += data[i + c] * (1 - part)
      }
    }
    const [at, part] = rows[y]
    for (let k = 0; k < w * 3; k++) {
      small[at * w * 3 + k] += (line[k] * part) / area
      if (part < 1) small[(at + 1) * w * 3 + k] += (line[k] * (1 - part)) / area
    }
  }
  return small
}

/**
 * A luz nova na foto inteira: o modelo devolve cerca de 1 milhão de pixels, então a cor e a luz vêm dele e o detalhe que só existe na
 * foto original (o que se perde ao diminuir) é somado de volta, com a força de detailGain.
 * @param {Pixels} photo @param {Pixels} lit a mesma foto, menor, com a luz nova; nas duas, a mesma ordem de cores
 * @param {boolean} [redrawn] a imagem pode ter sido redesenhada (Editar): o detalhe só volta quando e onde o desenho
 *   continua lá (sameDrawing), e só como brilho
 * @returns {Pixels | null} do tamanho da foto, opaca; null: é outro desenho e nada da foto volta (o arquivo do motor já é o melhor)
 */
export function carryLight(photo, lit, redrawn = false) {
  const { width: W, height: H, data: from } = photo
  const { width: w, height: h, data: light } = lit
  const small = reduced(photo, w, h)
  const bright = (/** @type {ArrayLike<number>} */ v, /** @type {number} */ step) => Float32Array.from({ length: w * h }, (_, i) => (v[i * step] + v[i * step + 1] + v[i * step + 2]) / 3)
  const [a, b] = [bright(small, 3), bright(light, 4)]
  if (redrawn && sameDrawing(a, b, w, h) < REDRAWN) return null
  const gains = detailGain(a, b, w, h, redrawn)
  // Ampliar por curva (Catmull-Rom, 4 pontos em cada direção), e não por reta entre dois: por reta, a foto que não tem detalhe fino a devolver
  // (esticada, desfocada) saía mais mole que o arquivo do motor, que amplia com lanczos (2026-12-26). A foto diminuída amplia igual: o que
  // sobra da original é só o detalhe que ela tem a mais.
  /** De quais 4 pontos do menor sai cada um do maior, e quanto de cada. @param {number} big @param {number} size */
  const taps = (big, size) => {
    const [from4, part] = [new Int32Array(big * 4), new Float32Array(big * 4)]
    for (let i = 0; i < big; i++) {
      const at = ((i + 0.5) * size) / big - 0.5
      const [a, t] = [Math.floor(at), at - Math.floor(at)]
      const curve = [((2 - t) * t - 1) * t, (3 * t - 5) * t * t + 2, ((4 - 3 * t) * t + 1) * t, (t - 1) * t * t]
      for (let k = 0; k < 4; k++) {
        from4[i * 4 + k] = Math.min(size - 1, Math.max(0, a - 1 + k))
        part[i * 4 + k] = curve[k] / 2
      }
    }
    return { from4, part }
  }
  const [cols, rows] = [taps(W, w), taps(H, h)]
  const data = new Uint8ClampedArray(W * H * 4)
  // Uma linha do menor, já na altura certa: a foto diminuída (3), o resultado (3) e a força (1) de cada ponto.
  const line = new Float32Array(w * 7)
  const sum = new Float32Array(7)
  for (let y = 0, i = 0; y < H; y++) {
    line.fill(0)
    for (let k = 0; k < 4; k++) {
      const [row, part] = [rows.from4[y * 4 + k] * w, rows.part[y * 4 + k]]
      for (let x = 0; x < w; x++) {
        for (let c = 0; c < 3; c++) {
          line[x * 7 + c] += small[(row + x) * 3 + c] * part
          line[x * 7 + 3 + c] += light[(row + x) * 4 + c] * part
        }
        line[x * 7 + 6] += gains[row + x] * part
      }
    }
    for (let x = 0; x < W; x++, i += 4) {
      sum.fill(0)
      for (let k = x * 4; k < x * 4 + 4; k++) {
        const [at, part] = [cols.from4[k] * 7, cols.part[k]]
        for (let c = 0; c < 7; c++) sum[c] += line[at + c] * part
      }
      // Na redesenhada o detalhe volta só como brilho: canal por canal, a cor da foto aparecia num resultado em preto e branco.
      const grey = redrawn ? (from[i] + from[i + 1] + from[i + 2] - sum[0] - sum[1] - sum[2]) / 3 : null
      for (let c = 0; c < 3; c++) data[i + c] = sum[3 + c] + (grey ?? from[i + c] - sum[c]) * sum[6]
      data[i + 3] = 255
    }
  }
  return { data: Buffer.from(data.buffer), width: W, height: H }
}

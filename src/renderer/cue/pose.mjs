// @ts-check
// O corpo do Cue em números: a mesma forma e a mesma câmera do Blender, onde ele foi filmado, refeitas aqui para o rosto desenhado ao
// vivo cair no lugar certo de cada quadro. Puro e testado (test/cue.test.mjs). Eixos: x para a direita, z para cima, frente em -y.

/** Os campos de cada quadro, na ordem do cue-rosto.json: o corpo (até turn) e a cara do gesto. */
export const FIELDS = /** @type {const} */ (['up', 'hx', 'tilt', 'nod', 'sq', 'y', 'turn', 'gx', 'gz', 'lid', 'slant', 'arc', 'mw', 'mb', 'mo', 'dots', 'dt', 'dim'])
/** @typedef {Record<(typeof FIELDS)[number], number>} Pose */
/** @typedef {[number, number]} P2 */

/** @type {Pose} */
export const REST = { up: 0, hx: 0, tilt: 0, nod: 0, sq: 1, y: 0, turn: 0, gx: 0, gz: 0, lid: 1, slant: 0, arc: 0, mw: 0.088, mb: 0.055, mo: 0, dots: 0, dt: 0, dim: 0 }

/** @param {number[]} row @returns {Pose} */
export const poseFrom = row => /** @type {Pose} */ (Object.fromEntries(FIELDS.map((k, n) => [k, row[n]])))
/** @param {Pose} a @param {Pose} b @param {number} k @returns {Pose} */
export const between = (a, b, k) => /** @type {Pose} */ (Object.fromEntries(FIELDS.map(c => [c, a[c] + (b[c] - a[c]) * k])))

/** @param {number} x @param {number} [a] @param {number} [b] */
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
/** De 0 a 1 entre a e b, sem quina. @param {number} a @param {number} b @param {number} x */
export const smooth = (a, b, x) => {
  const u = clamp((x - a) / (b - a))
  return u * u * (3 - 2 * u)
}
/** @param {number} a @param {number} b @param {number} k */
export const mix = (a, b, k) => a + (b - a) * k

// Meio corpo (largura, fundo, altura) e a tela dele (meia largura, meia altura, centro).
const [A, B, C] = [1, 0.7, 0.9]
export const SCREEN = { x: 0.7, z: 0.545, c: 0.055 }
/** Onde cada olho fica no repouso. */
export const EYE = { x: 0.325, z: SCREEN.c + 0.03 }
const PIVOT = -0.95
const RAD = Math.PI / 180

/** @param {number} x @param {number} z */
function front(x, z) {
  const a = A * (1 + 0.035 * clamp(-z, -1, 1))
  const r = (Math.abs(x / a) ** 4.3 + Math.abs(z / C) ** 4.3) ** (2.7 / 4.3)
  return -B * Math.max(0, 1 - r) ** (1 / 2.7)
}
/** A superfície da tela, um pouco abaulada. @param {number} x @param {number} z */
export function dome(x, z) {
  const edge = Math.min(1, ((Math.abs(x) / SCREEN.x) ** 4.4 + (Math.abs(z - SCREEN.c) / SCREEN.z) ** 4.4) ** (1 / 4.4))
  return front(x, z) + 0.015 - 0.085 * (1 - edge ** 2.2)
}

const CAMERA = [0, -9.4, 0.35]
const AIM = Math.hypot(9.4, 0.51)
const [FY, FZ] = [9.4 / AIM, -0.51 / AIM]
const FOCAL = 85 / 36

/** Do ponto no corpo para o quadro (0 a 1, com o y para baixo), na pose dada. @param {Pose} p @returns {(v: [number, number, number]) => P2} */
export function projector(p) {
  const w = 1 + (1 - p.sq) * 0.8
  const [cn, sn, ct, st, cu, su] = [p.nod, p.tilt, p.turn].flatMap(a => [Math.cos(a * RAD), Math.sin(a * RAD)])
  return ([x0, y0, z0]) => {
    const [x, y, z] = [x0 * w, y0 * w, (z0 - PIVOT) * p.sq]
    const [y1, z1] = [y * cn - z * sn, y * sn + z * cn] // para a frente
    const [x2, z2] = [x * ct + z1 * st + p.hx, -x * st + z1 * ct + PIVOT + p.up] // para o lado
    const [X, Y, Z] = [x2 * cu - y1 * su - CAMERA[0], x2 * su + y1 * cu - CAMERA[1], z2 + p.y - CAMERA[2]]
    const deep = Y * FY + Z * FZ
    return [0.5 + (X / deep) * FOCAL, 0.5 - ((-Y * FZ + Z * FY) / deep) * FOCAL]
  }
}

/**
 * Leva o quadro de uma pose para outra: três pontos do corpo dão a inclinação, o amasso e a altura. Sem isso, a mistura de dois
 * gestos mostrava dois corpos. @param {Pose} from @param {Pose} to @returns {[number, number, number, number, number, number]} a matriz do canvas, com o deslocamento em partes do quadro
 */
export function carry(from, to) {
  /** @param {Pose} q */
  const points = q => {
    const at = projector(q)
    return [at([-0.9, -0.2, -0.7]), at([0.9, -0.2, -0.7]), at([0, -0.2, 0.85])]
  }
  const [a, b, c] = points(from)
  const [d, e, f] = points(to)
  const det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
  /** @param {0 | 1} i */
  const row = i => {
    const [u, v] = [e[i] - d[i], f[i] - d[i]]
    const m = (u * (c[1] - a[1]) - v * (b[1] - a[1])) / det
    const n = (v * (b[0] - a[0]) - u * (c[0] - a[0])) / det
    return [m, n, d[i] - m * a[0] - n * a[1]]
  }
  const [x, y] = [row(0), row(1)]
  return [x[0], y[0], x[1], y[1], x[2], y[2]]
}

/** @typedef {'parado' | 'acena' | 'pensa' | 'feliz' | 'triste' | 'dorme' | 'come' | 'barra'} Act */
/** Gestos que ficam: entram, repetem o meio e saem pelo fim. @type {Act[]} */
export const HOLDS = ['pensa', 'triste', 'dorme', 'barra']
export const FPS = 30
/**
 * Cada trecho filmado: onde começa no gesto inteiro e quantos quadros tem. turn: quantos quadros tem uma volta, quando o arquivo guarda
 * várias iguais (o trecho é curto, e assim a emenda acontece menos vezes). Os vídeos são cortados por estes números.
 * @type {Record<string, { start: number, frames: number, turn?: number }>}
 */
export const CLIPS = {
  parado: { start: 0, frames: 180 },
  acena: { start: 0, frames: 84 },
  feliz: { start: 0, frames: 84 },
  come: { start: 0, frames: 90 },
  'pensa-in': { start: 0, frames: 33 },
  'pensa-loop': { start: 33, frames: 90 },
  'pensa-out': { start: 123, frames: 21 },
  'triste-in': { start: 0, frames: 48 },
  'triste-loop': { start: 48, frames: 108 },
  'triste-out': { start: 156, frames: 30 },
  'dorme-in': { start: 0, frames: 72 },
  'dorme-loop': { start: 72, frames: 120 },
  'dorme-out': { start: 192, frames: 36 },
  'barra-in': { start: 0, frames: 18 },
  'barra-loop': { start: 18, frames: 96, turn: 32 },
  'barra-out': { start: 50, frames: 28 },
}

/** A cara por cima de um gesto: dormindo, triste ou alegre enquanto é barra, e no avatar, cujo corpo não se mexe. */
export const FACES = {
  sleepy: { lid: 0, arc: -0.85, mw: 0.036, mb: 0.012, gz: -0.04, gx: 0 },
  gloomy: { slant: 0.42, lid: 0.74, mw: 0.072, mb: -0.042, gz: -0.05 },
  joy: { lid: 0, arc: 0.95 },
  thinking: { dots: 1, gx: 0.04, gz: 0.05 },
}

/** O pedaço do quadro que o Cue grande ocupa na página: de onde começa e a altura, em partes do lado. O pulo passa por cima. */
export const BOX = { top: 0.2, tall: 0.62 }

// ---------- a barra ----------
const AT_BAR = -0.42 // a altura do eixo da barra no Blender
const [LEFT, RIGHT] = [projector(REST)([0, 0, AT_BAR]), projector(REST)([1, 0, AT_BAR])]
export const BAR = {
  /** Uma unidade do Blender, em partes do quadro. */
  unit: RIGHT[0] - LEFT[0],
  /** O eixo da barra e os pés dele no quadro (de cima para baixo). */
  axis: LEFT[1],
  feet: 0.772,
  /** Raio do tubo, até onde vai a cauda do gesto e quanto dele passa do meio para a frente, em unidades. */
  tube: 0.25,
  tail: 1.4,
  nose: 0.86,
}
/**
 * Onde ele corre: das pontas do trilho (a, b) ao lugar do meio dele em 0% e em 100%. No 0% já há a cauda atrás dele, e no 100% o nariz
 * encosta no fim. @param {number} a @param {number} b @param {number} unit pontos da tela por unidade
 */
export const lane = (a, b, unit) => {
  const first = a + BAR.tail * unit
  return { first, last: Math.max(first, b - BAR.nose * unit) }
}

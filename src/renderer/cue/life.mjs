// @ts-check
// O que faz os olhos do Cue parecerem vivos: o olhar anda aos saltos e assenta, a piscada fecha depressa e abre devagar, e quem se
// cansa de olhar o mouse parado volta a olhar em volta. Puro: recebe o tempo e devolve o rosto; o acaso vem de fora, para o teste.
import { clamp } from './pose.mjs'

/** Até onde os olhos andam na tela dele. */
export const REACH = { x: 0.085, up: 0.062, down: 0.055 }
/** Segundos com o mouse parado até ele desistir. */
export const BORED = 4.5
const [CLOSE, HOLD, OPEN] = [0.07, 0.035, 0.19]
const BLINK = CLOSE + HOLD + OPEN

/** Quanto o olho está aberto, a s segundos do começo da piscada. @param {number} s */
export const lidAt = s => {
  if (s < 0 || s >= BLINK) return 1
  if (s < CLOSE) return 1 - (s / CLOSE) ** 1.6
  if (s < CLOSE + HOLD) return 0
  return 1 - (1 - (s - CLOSE - HOLD) / OPEN) ** 2.4
}

/** @typedef {{ x: number, y: number }} Point */
/** @param {() => number} [rnd] */
export function life(rnd = Math.random) {
  let t = 0
  let [x, z, aimX, aimZ, vx, vz] = [0, 0, 0, 0, 0, 0]
  let blink = -1
  let nextBlink = 1.4 + rnd() * 2
  let twice = false
  let nextGlance = 0
  let [joy, wide] = [0, 0]
  let moved = -99
  /** @type {Point | null} */
  let want = null
  const watching = () => !!want && t - moved < BORED
  return {
    /** Para onde olhar, medido a partir dos olhos dele (-1 a 1 em cada lado); null: ninguém por perto. @param {Point | null} to */
    look(to) {
      if (to && (!want || Math.hypot(to.x - want.x, to.y - want.y) > 0.015)) {
        if (t - moved > BORED) wide = 1
        moved = t
      }
      want = to
    },
    watching,
    /** @param {number} dt segundos @param {number} free quanto o gesto deixa o olhar solto @param {boolean} [petted] a mão passando no rosto dele */
    tick(dt, free, petted = false) {
      t += dt
      if (want && watching()) {
        const reach = Math.sin((Math.min(1, Math.hypot(want.x, want.y)) * Math.PI) / 2)
        const angle = Math.atan2(want.y, want.x)
        const toX = Math.cos(angle) * reach * REACH.x
        const toZ = -Math.sin(angle) * reach * (want.y < 0 ? REACH.up : REACH.down)
        const off = Math.hypot(toX - aimX, toZ - aimZ)
        // Num salto grande, muitas vezes ele pisca no caminho.
        if (off > 0.075 && blink < 0 && rnd() < 0.5) blink = 0
        if (off > 0.006) [aimX, aimZ] = [toX, toZ]
        nextGlance = t + 0.6
      } else if (t > nextGlance) {
        nextGlance = t + 1.6 + rnd() * 2.8
        const ahead = rnd() < 0.45
        aimX = ahead ? 0 : (rnd() * 2 - 1) * REACH.x * 0.7
        aimZ = ahead ? 0 : (rnd() * 1.4 - 0.6) * REACH.up * 0.6
      }
      // Mola quase sem sobra: chega em perto de 110 ms, em passos curtos para não depender do ritmo da tela.
      const steps = Math.max(1, Math.ceil(dt / 0.008))
      for (let i = 0, h = dt / steps; i < steps; i++) {
        vx += ((aimX - x) * 1500 - vx * 62) * h
        vz += ((aimZ - z) * 1500 - vz * 62) * h
        x += vx * h
        z += vz * h
      }
      if (blink >= 0) {
        blink += dt
        if (blink >= BLINK) {
          blink = -1
          nextBlink = t + (twice ? 0.09 : 2.2 + rnd() * 3.6)
          twice = !twice && rnd() < 0.16
        }
      } else if (t >= nextBlink) blink = 0
      joy += ((petted ? 1 : 0) - joy) * (1 - Math.exp(-dt * 11))
      wide *= Math.exp(-dt * 2.2)
      // Olhar para baixo pesa a pálpebra; quando o mouse volta, os olhos crescem um instante.
      const open = Math.min(1.1, 1 - 0.16 * clamp(-z / REACH.down) + 0.1 * wide)
      return { x: x * free, z: z * free, lid: open * lidAt(blink), joy: joy > 0.985 ? 1 : joy < 0.015 ? 0 : joy }
    },
  }
}

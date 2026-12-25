// @ts-check
// Velocidade e tempo que falta de um download, para a tela (usado pelo processo principal e pela interface).
import { num, tr } from '../i18n.mjs'

/** @typedef {{ received: number, total: number, speed: number | null }} Pace speed: bytes por segundo; null enquanto ainda mede, 0 com a internet parada */

/**
 * Chama report já e a cada segundo, com a média dos últimos 5 segundos.
 * @param {(p: Pace) => void} report
 */
export function speedometer(report) {
  let now = { received: 0, total: 0 }
  /** @type {number[]} */
  const past = []
  const tick = () => {
    past.push(now.received)
    if (past.length > 6) past.shift()
    report({ ...now, speed: past.length > 2 ? (now.received - past[0]) / (past.length - 1) : null })
  }
  const timer = setInterval(tick, 1000)
  tick() // antes de o servidor responder, a tela já mostra que começou
  return {
    /** @param {{ received: number, total: number }} p */
    onProgress(p) {
      if (!now.total) past.length = 0 // o que já estava no disco não é velocidade
      if (!past.length) past.push(p.received)
      now = p
    },
    stop: () => clearInterval(timer),
  }
}

/** Espaço que não quebra: número e unidade ficam na mesma linha. @param {string} text */
const whole = text => text.replace(/ /g, '\u00a0')

/** A internet parou: há medida, e ela é zero. @param {Pace} p */
export const halted = ({ received, total, speed }) => speed !== null && speed <= 0 && !(total && received >= total)

/** " · 38 MB/s · 2 min", ou o aviso de internet parada; vazio enquanto não há medida. @param {Pace} p */
export function paceText({ received, total, speed }) {
  if (speed === null || (total && received >= total)) return ''
  if (speed <= 0) return ` · ${tr('waiting for the connection')}`
  const minutes = Math.ceil((total - received) / speed / 60)
  const left = minutes < 60 ? tr('{0} min left', minutes) : tr('{0} h {1} min left', Math.floor(minutes / 60), minutes % 60)
  return ` · ${whole(tr('{0} MB/s', num(speed / 1e6, speed < 1e7 ? 1 : 0)))} · ${whole(left)}`
}

/** @param {Pace & { index: number, count: number }} p */
export const downloadText = p => tr('File {0} of {1} · {2}%', p.index, p.count, p.total ? Math.floor((p.received / p.total) * 100) : 0) + paceText(p)

// O ritmo em que o Cue é desenhado. Numa tela de 180 Hz ele se desenhava 180 vezes por segundo, gastava quase um núcleo e atrasava em 8%
// a imagem que a placa estava gerando (medido em 2026-12-25, RTX 5070 Ti). Os olhos não precisam de mais que 60, nem de mais que 30
// enquanto a placa trabalha; o corpo é filmado a 30.
let working = false
/** A placa está gerando: quem chama é o App. */
export const setWorking = (on: boolean) => void (working = on)

/** Chama draw a cada quadro que vale a pena, com o tempo desde o anterior, em segundos (0 no primeiro). Devolve quem para. */
export function pulse(draw: (dt: number, now: number) => void) {
  let raf = 0
  let before = 0
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick)
    // Folga de 2 ms: numa tela de 60 Hz, o quadro que chega um tico antes da hora não é pulado.
    if (before && now - before < 1000 / (working ? 30 : 60) - 2) return
    const dt = before ? (now - before) / 1000 : 0
    before = now
    draw(dt, now)
  }
  raf = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(raf)
}

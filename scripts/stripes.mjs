// Listras finas num quadro: a parte dos blocos em que um ponto difere muito do vizinho do lado e quase nada do de cima (ou o contrário).
// Num quadro limpo as duas diferenças andam juntas; grade e cabelo têm listra de verdade, por isso quem chama compara com o vídeo de antes.
// Sem nada de fora dela: a prova a leva por texto para dentro da página.
/** @param {Uint8Array | Uint8ClampedArray} px RGBA @param {number} w @param {number} h @returns {number} de 0 a 1 */
export function stripes(px, w, h) {
  const B = 32
  let striped = 0
  let all = 0
  for (let y0 = 0; y0 + B < h; y0 += B)
    for (let x0 = 0; x0 + B < w; x0 += B) {
      let side = 0
      let down = 0
      for (let y = y0; y < y0 + B; y++)
        for (let x = x0; x < x0 + B; x++) {
          const i = (y * w + x) * 4 + 1 // o verde basta
          side += Math.abs(px[i] - px[i + 4])
          down += Math.abs(px[i] - px[i + w * 4])
        }
      const [low, high] = [Math.min(side, down) / (B * B), Math.max(side, down) / (B * B)]
      all++
      if (high > 4 && high > low * 3) striped++
    }
  return all ? striped / all : 0
}

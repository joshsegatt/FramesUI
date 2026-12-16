// Seleção do Editar: decide se a máscara que o motor devolveu serve (pura, para o teste ler sem o navegador).

/**
 * Máscara que não serve: quase vazia, ou ruído (o SAM às vezes devolve pontinhos espalhados quando o clique cai num lugar
 * ambíguo). Mede pela borda: numa área sólida, poucos pixels mudam em relação ao vizinho; no ruído, quase todos.
 * @param data RGBA, com a máscara no canal vermelho
 */
export function maskLooksBad(data: Uint8ClampedArray, w: number, h: number): boolean {
  let on = 0
  let edges = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = data[(y * w + x) * 4] > 127
      if (!v) continue
      on++
      if (x + 1 < w && !(data[(y * w + x + 1) * 4] > 127)) edges++
      if (y + 1 < h && !(data[((y + 1) * w + x) * 4] > 127)) edges++
    }
  }
  // 0,6: um objeto fino (um poste, uma corda) com 2 ou 3 pixels de largura ainda passa; o ruído do SAM fica perto de 1 ou mais.
  return on < w * h * 0.001 || edges / on > 0.6
}

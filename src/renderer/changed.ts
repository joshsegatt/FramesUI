// "O que mudou" numa edição: o resultado com o que ficou igual escurecido e o que mudou aceso, com um brilho laranja na área.
// A máscara vem do Editar (findEdit, guardada com o resultado); a imagem pronta vira um endereço blob, mostrado no lugar do
// resultado com o mesmo tamanho e a mesma moldura.

const load = async (url: string) => {
  // Como imagem, não com fetch: a política da janela (CSP) e o frames:// servem imagem para <img>.
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.src = url
  await img.decode()
  return createImageBitmap(img)
}

/** O resultado com o que mudou em destaque, como endereço blob (quem chama solta com URL.revokeObjectURL). */
export async function changedView(resultUrl: string, maskUrl: string): Promise<string> {
  const [photo, mask] = await Promise.all([load(resultUrl), load(maskUrl)])
  try {
    const k = Math.min(1, 2048 / Math.max(photo.width, photo.height))
    const [w, h] = [Math.round(photo.width * k), Math.round(photo.height * k)]
    // A máscara é cinza (branco onde mudou): vira transparência, no tamanho do resultado.
    const shape = new OffscreenCanvas(mask.width, mask.height)
    const sg = shape.getContext('2d')!
    sg.drawImage(mask, 0, 0)
    const px = sg.getImageData(0, 0, mask.width, mask.height)
    for (let i = 0; i < px.data.length; i += 4) {
      px.data[i + 3] = px.data[i]
      px.data[i] = 255
      px.data[i + 1] = 106
      px.data[i + 2] = 26
    }
    sg.putImageData(px, 0, 0)
    const out = new OffscreenCanvas(w, h)
    const g = out.getContext('2d')!
    g.drawImage(photo, 0, 0, w, h)
    // Véu escuro em tudo, furado onde mudou.
    const veil = new OffscreenCanvas(w, h)
    const vg = veil.getContext('2d')!
    vg.fillStyle = 'rgba(8, 8, 10, 0.62)'
    vg.fillRect(0, 0, w, h)
    vg.globalCompositeOperation = 'destination-out'
    vg.drawImage(shape, 0, 0, w, h)
    g.drawImage(veil, 0, 0)
    // Um brilho leve na cor do app marca a área (sem cobrir o que mudou).
    g.globalAlpha = 0.16
    g.drawImage(shape, 0, 0, w, h)
    g.globalAlpha = 1
    return URL.createObjectURL(await out.convertToBlob({ type: 'image/png' }))
  } finally {
    photo.close()
    mask.close()
  }
}

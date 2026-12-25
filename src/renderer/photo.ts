// Foto do PC que vira imagem do app (AgentChat.tsx): redesenhada em PNG, na posição certa e sem o que a câmera gravou no arquivo.
import { tr } from '../i18n.mjs'

/** O motor trabalha com menos que isto; foto maior é reduzida, sem mudar a proporção. */
const MAX_AREA = 24_000_000

export async function asPng(file: Blob): Promise<Uint8Array> {
  let pic: ImageBitmap
  try {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error(file.type)
    pic = await createImageBitmap(file)
  } catch {
    throw new Error(tr('I could not open this image. Use PNG, JPG or WEBP.'))
  }
  const k = Math.min(1, Math.sqrt(MAX_AREA / (pic.width * pic.height)))
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(pic.width * k)), Math.max(1, Math.round(pic.height * k)))
  canvas.getContext('2d')!.drawImage(pic, 0, 0, canvas.width, canvas.height)
  pic.close()
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
}

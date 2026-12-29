// Foto do PC que vira imagem do app (AgentChat.tsx, OwnMedia.tsx): redesenhada em PNG, na posição certa e sem o que a câmera gravou no arquivo.
import { tr } from '../i18n.mjs'

/** O pedaço da foto numa forma (largura / altura); at, de 0 a 1, diz que lado fica. */
type Shape = { ratio: number; at: number }

/** Foto do PC aberta na tela. */
export type Photo = { url: string; bytes: Uint8Array; name: string; width: number; height: number }

/** O motor trabalha com menos que isto; foto maior é reduzida, sem mudar a proporção. */
const MAX_AREA = 24_000_000

export async function asPng(file: Blob, shape?: Shape): Promise<Uint8Array> {
  let pic: ImageBitmap
  try {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error(file.type)
    pic = await createImageBitmap(file)
  } catch {
    throw new Error(tr('I could not open this image. Use PNG, JPG or WEBP.'))
  }
  const [w, h] = shape ? [Math.min(pic.width, pic.height * shape.ratio), Math.min(pic.height, pic.width / shape.ratio)] : [pic.width, pic.height]
  const k = Math.min(1, Math.sqrt(MAX_AREA / (w * h)))
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)))
  const at = shape?.at ?? 0
  canvas.getContext('2d')!.drawImage(pic, (pic.width - w) * at, (pic.height - h) * at, w, h, 0, 0, canvas.width, canvas.height)
  pic.close()
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
}

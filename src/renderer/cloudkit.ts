// O que a página dos modelos pagos e o Studio dividem: o preço escrito e a foto limpa antes de sair do PC.
import { getLang } from '../i18n.mjs'

export const usd = (n: number) => new Intl.NumberFormat(getLang(), { style: 'currency', currency: 'USD', currencyDisplay: 'code', minimumFractionDigits: 2, maximumFractionDigits: n < 0.1 ? 3 : 2 }).format(n)
const MAX_SIDE = 2048

/** O primeiro quadro de um vídeo do app. */
export async function firstFrame(url: string) {
  const video = document.createElement('video')
  Object.assign(video, { crossOrigin: 'anonymous', muted: true, preload: 'auto', src: url })
  await new Promise((ok, no) => {
    video.onloadeddata = ok
    video.onerror = no
  })
  const canvas = new OffscreenCanvas(video.videoWidth, video.videoHeight)
  canvas.getContext('2d')!.drawImage(video, 0, 0)
  video.removeAttribute('src')
  return canvas.convertToBlob({ type: 'image/png' })
}

/** A foto redesenhada em JPEG: menor, na posição certa e sem o que a câmera ou o app gravou no arquivo. */
export async function clean(blob: Blob) {
  const pic = await createImageBitmap(blob)
  const k = Math.min(1, MAX_SIDE / Math.max(pic.width, pic.height))
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(pic.width * k)), Math.max(1, Math.round(pic.height * k)))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(pic, 0, 0, canvas.width, canvas.height)
  pic.close()
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer())
}

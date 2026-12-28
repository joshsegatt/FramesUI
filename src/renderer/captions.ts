// As legendas do Drama curto: cada pedaço da fala vira uma imagem transparente do tamanho do filme, e a montagem do motor a põe nos
// quadros em que ele é dito. Quem escreve é a tela, nunca o modelo de vídeo: as palavras são as do roteiro, letra por letra.
import { captionLines, captionsOf } from '../engine/montage.mjs'
import { fontsReady } from './carousel/render'
import type { CaptionStyle, FilmPlan } from './frames.d.ts'

const FAMILY = "'Geist', 'Segoe UI', 'Yu Gothic UI', 'Microsoft YaHei UI', 'Noto Sans CJK JP', sans-serif"

/** Uma legenda desenhada, em até duas linhas: branca com contorno, branca numa caixa escura ou amarela e maior. Fica acima da faixa que o TikTok e o Reels cobrem com botões. */
export function drawCaption(g: OffscreenCanvasRenderingContext2D, text: string, w: number, h: number, style: CaptionStyle = 'outline') {
  const tall = h > w
  let size = Math.round((tall ? w * 0.07 : h * 0.062) * (style === 'yellow' ? 1.18 : 1))
  const room = w * (tall ? 0.8 : 0.7)
  const font = () => (g.font = `800 ${size}px ${FAMILY}`)
  const measure = (t: string) => g.measureText(t).width
  font()
  let lines = captionLines(text, measure, room)
  // Palavra comprida (alemão, russo): diminui até caber, sem cortar.
  while (size > 14 && lines.some(l => measure(l) > room)) {
    size = Math.round(size * 0.94)
    font()
    lines = captionLines(text, measure, room)
  }
  g.clearRect(0, 0, w, h)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  const step = size * 1.18
  const middle = h * (tall ? 0.74 : 0.86)
  if (style === 'box') {
    const [wide, high] = [Math.max(...lines.map(measure)) + size * 0.9, lines.length * step + size * 0.45]
    g.fillStyle = 'rgba(10, 10, 12, 0.85)'
    g.beginPath()
    g.roundRect((w - wide) / 2, middle - high / 2, wide, high, size * 0.3)
    g.fill()
  }
  lines.forEach((line, i) => {
    const y = middle + (i - (lines.length - 1) / 2) * step
    if (style === 'box') {
      g.fillStyle = '#fff'
      g.fillText(line, w / 2, y)
      return
    }
    g.shadowColor = 'rgba(0, 0, 0, 0.55)'
    g.shadowBlur = size * 0.25
    g.strokeStyle = '#000'
    g.lineWidth = size * 0.2
    g.strokeText(line, w / 2, y)
    g.shadowColor = 'transparent'
    g.fillStyle = style === 'yellow' ? '#ffd92e' : '#fff'
    g.fillText(line, w / 2, y)
  })
}

/** As legendas do filme, prontas para a montagem. */
export async function captionLayers(plan: FilmPlan, w: number, h: number, style?: CaptionStyle): Promise<{ shot: number; text: string; png: Uint8Array }[]> {
  await fontsReady()
  const out: { shot: number; text: string; png: Uint8Array }[] = []
  for (const c of captionsOf(plan)) {
    const canvas = new OffscreenCanvas(w, h)
    drawCaption(canvas.getContext('2d')!, c.text, w, h, style)
    out.push({ ...c, png: new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()) })
  }
  return out
}

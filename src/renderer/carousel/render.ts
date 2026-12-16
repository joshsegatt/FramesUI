// Carrossel: desenha um slide (a imagem e o texto por cima) num canvas. A prévia e a exportação usam a mesma função: o que se vê
// é o que vai para o Instagram.
import { ink, layout, luminance, type Place, type Role } from './layout'

export interface SlideArt {
  role: Role
  headline: string
  body?: string
  place: Place
  /** A imagem do slide; sem ela (citação, chamada final), o fundo é a capa desfocada e escurecida. */
  image: ImageBitmap | null
  cover: ImageBitmap | null
  font: 'geist' | 'serif'
  handle: string
}

const FAMILY = { geist: "'Geist', 'Segoe UI', sans-serif", serif: "Georgia, 'Times New Roman', serif" }

/** A imagem cobrindo o slide inteiro, cortada no meio (como o Instagram mostra). */
function cover(g: CanvasRenderingContext2D, img: ImageBitmap, w: number, h: number) {
  const k = Math.max(w / img.width, h / img.height)
  const [dw, dh] = [img.width * k, img.height * k]
  g.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh)
}

/** A luminância média de uma área e o quanto ela varia (desvio padrão): fundo agitado pede o degradê. */
function areaLuminance(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): [number, number] {
  const d = g.getImageData(Math.max(0, x), Math.max(0, y), Math.max(1, w), Math.max(1, h)).data
  let sum = 0
  let sq = 0
  let n = 0
  for (let i = 0; i < d.length; i += 4 * 7) {
    const l = luminance(d[i], d[i + 1], d[i + 2])
    sum += l
    sq += l * l
    n++
  }
  if (!n) return [0, 0]
  const mean = sum / n
  return [mean, Math.sqrt(Math.max(0, sq / n - mean * mean))]
}

/** Desenha o slide no tamanho pedido. Devolve se o texto não coube (a tela avisa). */
export function drawSlide(g: CanvasRenderingContext2D, art: SlideArt, w: number, h: number): { tooLong: boolean } {
  g.save()
  g.fillStyle = '#16161a'
  g.fillRect(0, 0, w, h)
  if (art.image) cover(g, art.image, w, h)
  else if (art.cover) {
    // Citação ou chamada final sem imagem própria: a capa, bem desfocada e escura, deixa o texto no centro das atenções.
    g.filter = `blur(${Math.round(w * 0.03)}px) brightness(0.55)`
    cover(g, art.cover, w, h)
    g.filter = 'none'
  }
  const family = FAMILY[art.font]
  const measure = (text: string, size: number, weight: number) => {
    g.font = `${weight} ${size}px ${family}`
    return g.measureText(text).width
  }
  const place = art.image ? art.place : 'middle'
  const b = layout({ role: art.role, headline: art.headline, body: art.body, place, width: w, height: h, measure })
  const pad = Math.round(w * 0.04)
  const { color, scrim } = ink(...areaLuminance(g, b.box.x - pad, b.box.y - pad, b.box.w + 2 * pad, b.box.h + 2 * pad))
  if (scrim) {
    // Degradê do lado do texto: o texto lê bem sem tampar a foto inteira.
    const dark = color === '#ffffff'
    const top = place === 'top'
    const y0 = top ? 0 : b.box.y - pad * 3
    const y1 = top ? b.box.y + b.box.h + pad * 3 : h
    const grad = g.createLinearGradient(0, top ? y0 : y1, 0, top ? y1 : y0)
    grad.addColorStop(0, dark ? 'rgba(0,0,0,0.82)' : 'rgba(255,255,255,0.82)')
    grad.addColorStop(0.55, dark ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.5)')
    grad.addColorStop(1, dark ? 'rgba(0,0,0,0)' : 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(0, place === 'middle' ? b.box.y - pad * 3 : y0, w, place === 'middle' ? b.box.h + pad * 6 : y1 - y0)
  }
  g.fillStyle = color
  // Texto claro sobre foto: uma sombra suave segura a leitura onde o fundo varia (folhas, céu, reflexos).
  if (color === '#ffffff') {
    g.shadowColor = 'rgba(0,0,0,0.45)'
    g.shadowBlur = Math.round(w * 0.014)
    g.shadowOffsetY = Math.round(w * 0.003)
  }
  g.textBaseline = 'top'
  g.textAlign = art.role === 'cover' || art.role === 'quote' || art.role === 'cta' ? 'center' : 'left'
  const x = g.textAlign === 'center' ? w / 2 : b.box.x
  let y = b.box.y
  g.font = `800 ${b.head.size}px ${family}`
  for (const line of b.head.lines) {
    g.fillText(art.role === 'quote' ? line : line, x, y)
    y += Math.round(b.head.size * 1.15)
  }
  if (b.body) {
    y += Math.round(w * 0.03)
    g.font = `500 ${b.body.size}px ${family}`
    g.globalAlpha = 0.92
    for (const line of b.body.lines) {
      g.fillText(line, x, y)
      y += Math.round(b.body.size * 1.15)
    }
    g.globalAlpha = 1
  }
  // A conta na capa, pequena, embaixo: quem vê o post sabe de quem é.
  if (art.role === 'cover' && art.handle) {
    g.font = `600 ${Math.round(w * 0.028)}px ${family}`
    g.textAlign = 'center'
    g.globalAlpha = 0.85
    g.fillText(`@${art.handle}`, w / 2, h - Math.round(w * 0.07))
    g.globalAlpha = 1
  }
  g.restore()
  return { tooLong: b.tooLong }
}

/** O slide pronto para o Instagram: JPEG de alta qualidade (ou PNG), na largura de 1080. */
export async function slideBytes(art: SlideArt, w: number, h: number, type: 'image/jpeg' | 'image/png' = 'image/jpeg'): Promise<Uint8Array> {
  const c = new OffscreenCanvas(w, h)
  drawSlide(c.getContext('2d') as unknown as CanvasRenderingContext2D, art, w, h)
  const blob = await c.convertToBlob({ type, quality: 0.92 })
  return new Uint8Array(await blob.arrayBuffer())
}

/** A imagem de um arquivo do Histórico, pronta para desenhar (como imagem: a política da janela recusa fetch). */
export async function loadBitmap(url: string): Promise<ImageBitmap | null> {
  try {
    const img = new Image()
    // Pedida com CORS (o endereço frames:// libera): o canvas pode ler os pixels e exportar.
    img.crossOrigin = 'anonymous'
    img.src = url
    await img.decode()
    return await createImageBitmap(img)
  } catch {
    return null
  }
}

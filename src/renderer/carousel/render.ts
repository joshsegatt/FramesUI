// Carrossel: desenha um slide (a imagem e o texto por cima) num canvas. A prévia e a exportação usam a mesma função: o que se vê
// é o que vai para o Instagram.
import { CJK, ink, isRich, layout, luminance, margin, markLines, parseMarks, richLayout, type Op, type Place, type Role } from './layout'
import type { BrandKit } from '../frames.d.ts'
import type { CarouselStyle } from '../../engine/carousel-templates.mjs'
import { drawStyled } from './styled'

export type SlideRole = Role | 'list' | 'steps' | 'number' | 'compare'
/**
 * A tipografia do slide: geist (moderna) e serif (clássica) vêm de antes; bold, elegant e editorial são da tipografia por tema;
 * luxe, paper e tech, dos modelos prontos (carousel-templates.mjs).
 */
export type Font = 'geist' | 'serif' | 'bold' | 'elegant' | 'editorial' | 'luxe' | 'paper' | 'tech'

export interface SlideArt {
  role: SlideRole
  headline: string
  body?: string
  items?: string[]
  stat?: string
  columns?: { label: string; items: string[] }[]
  place: Place
  /** A imagem do slide; sem ela (citação, chamada final, layouts de texto), o fundo é a cor da marca ou a capa desfocada. */
  image: ImageBitmap | null
  cover: ImageBitmap | null
  font: Font
  handle: string
  /** A posição do slide (0 é a capa) e quantos são: o contador "1/10" no canto e a seta de deslizar na capa. */
  index?: number
  total?: number
  /** O título diminui antes de cortar uma palavra com hífen. */
  whole?: boolean
  /** Mostra o contador; sem ele, o slide fica só com o texto. */
  counter?: boolean
  /** O kit da marca, quando o carrossel usa: cor de destaque, fundo, texto e o logo (já carregado). */
  brand?: (BrandKit & { mark: ImageBitmap | null }) | null
  /** O modelo pronto (carousel-templates.mjs): cores, onde a foto fica, enfeites e contador. As cores da marca, se ligada, valem. */
  style?: CarouselStyle | null
}

const SANS = "'Geist', 'Segoe UI', sans-serif"
const SERIF = "Georgia, 'Times New Roman', serif"
// A condensada pesada (Anton) e a serifa fina de revista (Instrument Serif) vêm com o app (OFL, NOTICE.md); a Bahnschrift e a
// Georgia, do Windows, ficam de reserva para as letras que elas não têm (cirílico, japonês, chinês).
const CONDENSED = "'Anton', 'Bahnschrift Condensed', Impact, 'Arial Narrow', sans-serif"
export const DISPLAY_SERIF = "'Instrument Serif', Georgia, 'Times New Roman', serif"
// Dos modelos prontos (OFL, NOTICE.md): a manuscrita do contador do Caderno e a mono dos números do Técnico e do Filme.
export const HAND = "'Caveat', 'Segoe Print', cursive"
export const MONO = "'JetBrains Mono', Consolas, monospace"
/**
 * Cada tipografia, no jeito dos carrosséis que mais circulam (referências do dono, 2026-12-18): título grande, alinhado à esquerda,
 * linhas juntas (lead) e letras um pouco mais próximas (track, em fração do tamanho); a condensada em maiúsculas. em: como sai a
 * palavra em destaque, na cor de destaque (color) ou na serifa itálica, também na cor de destaque (serif): a editorial mistura a
 * condensada com a itálica no mesmo título.
 */
export const TYPE: Record<Font, { head: string; headWeight: string; body: string; upper?: boolean; lead: number; track: number; em: 'color' | 'serif' | 'mark' }> = {
  geist: { head: SANS, headWeight: '800', body: SANS, lead: 1.0, track: -0.035, em: 'color' },
  serif: { head: SERIF, headWeight: '700', body: SERIF, lead: 1.04, track: -0.015, em: 'serif' },
  bold: { head: CONDENSED, headWeight: '400', body: SANS, upper: true, lead: 0.98, track: 0.005, em: 'color' },
  elegant: { head: DISPLAY_SERIF, headWeight: 'italic 400', body: SANS, lead: 0.98, track: -0.01, em: 'color' },
  editorial: { head: CONDENSED, headWeight: '400', body: SANS, upper: true, lead: 0.98, track: 0.005, em: 'serif' },
  // Serifa fina reta, com o destaque na itálica da mesma família (Luxo discreto).
  luxe: { head: DISPLAY_SERIF, headWeight: '400', body: SANS, lead: 1.0, track: -0.01, em: 'serif' },
  // A mesma serifa, com o destaque passado a marca-texto (Caderno).
  paper: { head: DISPLAY_SERIF, headWeight: '400', body: SANS, lead: 1.0, track: -0.01, em: 'mark' },
  // Sem serifa pesada e apertada (Técnico).
  tech: { head: SANS, headWeight: '800', body: SANS, lead: 1.0, track: -0.04, em: 'color' },
}
/** A fonte do canvas de um tamanho e peso: peso 700 ou mais é o título (a família e o peso do tema); o resto, o texto menor. */
export const fontOf = (font: Font, size: number, weight: number) => {
  const t = TYPE[font] ?? TYPE.geist
  return weight >= 700 ? `${t.headWeight} ${size}px ${t.head}` : `${weight} ${size}px ${t.body}`
}
/** A fonte da palavra em destaque na tipografia que a troca pela serifa itálica. */
const emFont = (font: Font, size: number) => (font === 'serif' ? `italic 700 ${size}px ${SERIF}` : `italic 400 ${Math.round(size * (TYPE[font].upper ? 1.08 : 1))}px ${DISPLAY_SERIF}`)

/**
 * As fontes do app carregadas antes de desenhar: o canvas não espera a fonte como a página, e o primeiro slide sairia na
 * reserva. Uma vez só; falha (arquivo que não abriu) desenha com a reserva.
 */
let fontsLoad: Promise<unknown> | null = null
export const fontsReady = () =>
  (fontsLoad ??= Promise.all(["400 40px 'Anton'", "400 40px 'Instrument Serif'", "italic 400 40px 'Instrument Serif'", "800 40px 'Geist'", "500 40px 'Geist'", "600 40px 'Caveat'", "500 40px 'JetBrains Mono'"].map(f => document.fonts.load(f))).catch(() => {}))
/** Liga a fonte no canvas, com o espaço entre letras do título (o texto menor fica sem). */
export function useFont(g: CanvasRenderingContext2D, font: Font, size: number, weight: number) {
  g.font = fontOf(font, size, weight)
  g.letterSpacing = weight >= 700 ? `${Math.round(TYPE[font].track * size * 10) / 10}px` : '0px'
}

/**
 * Uma linha do título em pedaços: o comum na fonte do tema (em maiúsculas, se ela pede) e o destaque na cor de destaque ou na
 * serifa itálica. A linha que passa da largura (a itálica é mais larga que a condensada) diminui até caber.
 */
export function drawTitleLine(g: CanvasRenderingContext2D, runs: { text: string; em: boolean }[], o: { x: number; y: number; size: number; width: number; align: 'left' | 'center'; font: Font; color: string; accent: string; mark?: string; label?: { fill: string; ink: string; k: number }; upright?: boolean }) {
  const t = TYPE[o.font]
  const pieces = runs.map(r => ({ ...r, text: t.upper && !(r.em && t.em === 'serif') ? r.text.toLocaleUpperCase() : r.text }))
  const set = (r: { text: string; em: boolean }, size: number) => {
    if (r.em && t.em === 'serif' && !(o.label === undefined && o.upright && CJK.test(r.text))) {
      g.font = emFont(o.font, size)
      g.letterSpacing = '0px'
    } else useFont(g, o.font, size, 800)
  }
  const widthAt = (size: number) =>
    pieces.reduce((sum, r) => {
      set(r, size)
      return sum + g.measureText(r.text).width
    }, 0)
  let size = o.size
  const full = widthAt(size)
  if (full > o.width) size = Math.floor((size * o.width) / full)
  let x = o.align === 'center' ? o.x - widthAt(size) / 2 : o.x
  g.textAlign = 'left'
  for (const r of pieces) {
    set(r, size)
    const wide = g.measureText(r.text).width
    // Marca-texto: uma faixa na metade de baixo da palavra, um pouco além dela; a palavra fica na cor do texto.
    const marker = r.em && t.em === 'mark'
    // Etiqueta (Pôster): a palavra num bloco da cor de destaque, levemente torto, com a letra na cor que lê sobre ele.
    if (r.em && o.label && r.text.trim()) {
      const lead = r.text.length - r.text.trimStart().length
      const skip = lead ? g.measureText(r.text.slice(0, lead)).width : 0
      const span = g.measureText(r.text.trim()).width
      const pad = size * 0.09
      g.save()
      g.shadowColor = 'transparent'
      g.translate(x + skip + span / 2, o.y + (o.size - size) + size * 0.5)
      g.rotate(Math.round(o.label.k / 7) % 2 ? 0.026 : -0.022)
      g.fillStyle = o.label.fill
      // O bloco segue a altura real das letras (acento do francês, ideograma): nenhuma parte da palavra escapa dele.
      const box = g.measureText(r.text.trim())
      const top = -size * 0.5 - box.actualBoundingBoxAscent
      const tall = box.actualBoundingBoxAscent + box.actualBoundingBoxDescent
      g.fillRect(-span / 2 - pad, top - size * 0.07, span + 2 * pad, tall + size * 0.14)
      g.fillStyle = o.label.ink
      g.fillText(r.text.trim(), -span / 2, -size * 0.5)
      g.restore()
      x += wide
      continue
    }
    if (marker && r.text.trim()) {
      const lead = r.text.length - r.text.trimStart().length
      const skip = lead ? g.measureText(r.text.slice(0, lead)).width : 0
      const span = g.measureText(r.text.trim()).width
      g.save()
      g.shadowColor = 'transparent'
      g.fillStyle = o.mark ?? o.accent
      g.fillRect(x + skip - size * 0.06, o.y + (o.size - size) + size * 0.5, span + size * 0.12, size * 0.42)
      g.restore()
    }
    g.fillStyle = marker ? ink(lumOf(o.mark ?? o.accent)).color : r.em ? o.accent : o.color
    g.fillText(r.text, x, o.y + (o.size - size))
    x += wide
  }
}

/** A imagem cobrindo o slide inteiro, cortada no meio (como o Instagram mostra). */
export function cover(g: CanvasRenderingContext2D, img: ImageBitmap, w: number, h: number) {
  const k = Math.max(w / img.width, h / img.height)
  const [dw, dh] = [img.width * k, img.height * k]
  g.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh)
}

/** A luminância média de uma área e o quanto ela varia (desvio padrão): fundo agitado pede o degradê. */
export function areaLuminance(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): [number, number] {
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

/** Luminância de uma cor #rrggbb. */
export const lumOf = (hex: string) => luminance(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16))

/** O logo da marca no canto escolhido: até 16% da largura e 7% da altura, dentro da margem segura. Devolve o espaço que ocupa. */
export function logoBox(art: SlideArt, w: number, h: number) {
  const mark = art.brand?.mark
  if (!mark) return null
  const k = Math.min((w * 0.16) / mark.width, (h * 0.07) / mark.height)
  const [lw, lh] = [Math.round(mark.width * k), Math.round(mark.height * k)]
  const m = margin(w, h)
  const corner = art.brand?.corner ?? 'bottom-right'
  return { x: corner.endsWith('left') ? m : w - m - lw, y: corner.startsWith('top') ? m : h - m - lh, w: lw, h: lh, top: corner.startsWith('top') }
}

/** Desenha o slide no tamanho pedido. Devolve se o texto não coube (a tela avisa). */
export function drawSlide(g: CanvasRenderingContext2D, art: SlideArt, w: number, h: number, overlay = false): { tooLong: boolean } {
  // Com um modelo pronto, o desenho dos modelos (styled.ts); sem modelo, o de sempre, igual ao de antes dos modelos.
  if (art.style) return drawStyled(g, art, w, h, overlay)
  g.save()
  const brand = art.brand ?? null
  const font = TYPE[art.font] ? art.font : 'geist'
  const upper = (t: string) => (TYPE[font].upper ? t.toLocaleUpperCase() : t)
  g.fillStyle = '#16161a'
  g.fillRect(0, 0, w, h)
  if (art.image) cover(g, art.image, w, h)
  else if (brand) {
    // Sem imagem própria e com a marca: o fundo é a cor dela, liso.
    g.fillStyle = brand.background
    g.fillRect(0, 0, w, h)
  } else if (art.cover) {
    // Citação ou chamada final sem imagem própria: a capa, bem desfocada e escura, deixa o texto no centro das atenções.
    g.filter = `blur(${Math.round(w * 0.03)}px) brightness(0.55)`
    cover(g, art.cover, w, h)
    g.filter = 'none'
  }
  const measure = (text: string, size: number, weight: number) => {
    useFont(g, font, size, weight)
    return g.measureText(weight >= 700 && TYPE[font].upper ? text.toLocaleUpperCase() : text).width
  }
  const logo = logoBox(art, w, h)
  const gapLogo = Math.round(w * 0.025)
  // Em cima, a conta (na capa) e o contador; embaixo, na capa, a seta de deslizar: o texto não passa por cima deles.
  const metaSize = Math.round(w * 0.026)
  const counter = art.counter !== false && (art.total ?? 0) > 1
  const topMeta = counter || (art.role === 'cover' && !!art.handle) ? metaSize + Math.round(w * 0.035) : 0
  const arrow = art.role === 'cover' && (art.total ?? 0) > 1 ? Math.round(w * 0.075) + gapLogo : 0
  const reserve = { top: Math.max(logo?.top ? logo.h + gapLogo : 0, topMeta), bottom: Math.max(logo && !logo.top ? logo.h + gapLogo : 0, arrow) }
  /** A cor do destaque: a da marca, se ela não for a do próprio texto; sem marca, amarelo no texto claro e laranja no escuro. */
  const accentFor = (text: string) => (brand && brand.accent.toLowerCase() !== text.toLowerCase() ? brand.accent : text === '#ffffff' ? '#ffd23f' : '#c2410c')
  let tooLong = false
  let metaColor = '#ffffff'

  // Camada do slide em vídeo: a imagem serve só para escolher a cor do texto; o que sai é o texto num fundo transparente.
  if (isRich(art.role)) {
    const full = !art.image
    if (overlay && art.image) g.clearRect(0, 0, w, h)
    const r = richLayout({
      role: art.role,
      headline: upper(parseMarks(art.headline).plain),
      body: art.body,
      items: art.items,
      stat: art.stat,
      columns: art.columns?.map(c => ({ label: upper(c.label), items: c.items })),
      place: art.place,
      width: w,
      height: h,
      full,
      measure,
      reserve,
    })
    tooLong = r.tooLong
    // Com imagem, o texto vai num painel: a cor de fundo da marca ou um escuro, quase opaco, de cantos arredondados.
    // Sem marca e sem imagem, o fundo é a capa desfocada e escura: conta como fundo escuro.
    const base = brand?.background ?? (full ? '#1a1a1e' : '#101014')
    if (!full) {
      g.globalAlpha = 0.9
      g.fillStyle = base
      g.beginPath()
      g.roundRect(r.panel.x, r.panel.y, r.panel.w, r.panel.h, Math.round(w * 0.03))
      g.fill()
      g.globalAlpha = 1
    }
    // O texto: a cor da marca no fundo dela; sem marca, claro ou escuro pelo fundo.
    const text = brand ? brand.text : ink(lumOf(base)).color
    const accent = accentFor(text)
    const onAccent = ink(lumOf(accent)).color
    for (const op of r.ops) drawOp(g, op, { text, accent, onAccent, font })
    metaColor = full ? text : '#ffffff'
  } else {
    const place = art.image ? art.place : 'middle'
    const title = parseMarks(art.headline)
    const b = layout({ role: art.role as Role, headline: title.plain, body: art.body, place, width: w, height: h, measure, reserve, lead: TYPE[font].lead, whole: art.whole })
    tooLong = b.tooLong
    const pad = Math.round(w * 0.04)
    // Sem imagem e com a marca: a cor do texto dela; no resto, claro ou escuro pelo que está atrás, com o degradê se precisar.
    const picked = ink(...areaLuminance(g, b.box.x - pad, b.box.y - pad, b.box.w + 2 * pad, b.box.h + 2 * pad))
    const { color, scrim } = !art.image && brand ? { color: brand.text, scrim: false } : picked
    if (overlay && art.image) g.clearRect(0, 0, w, h)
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
    g.textBaseline = 'top'
    // Alinhado à esquerda, como os carrosséis que circulam; citação e chamada final no meio.
    const align = art.role === 'quote' || art.role === 'cta' ? 'center' : 'left'
    const x = align === 'center' ? w / 2 : b.box.x
    const accent = accentFor(color)
    metaColor = color
    // A marca na capa: um traço curto na cor de destaque, logo acima do título.
    if (brand && art.role === 'cover') {
      const bw = Math.round(w * 0.12)
      g.fillStyle = accent
      g.fillRect(align === 'center' ? w / 2 - bw / 2 : x, b.box.y - Math.round(w * 0.035), bw, Math.max(4, Math.round(w * 0.008)))
    }
    g.fillStyle = color
    // Texto claro sobre foto: uma sombra suave segura a leitura onde o fundo varia (folhas, céu, reflexos).
    if (color === '#ffffff' && art.image) {
      g.shadowColor = 'rgba(0,0,0,0.45)'
      g.shadowBlur = Math.round(w * 0.014)
      g.shadowOffsetY = Math.round(w * 0.003)
    }
    let y = b.box.y
    for (const runs of markLines(b.head.lines, title.plain, title.em)) {
      drawTitleLine(g, runs, { x, y, size: b.head.size, width: b.box.w, align, font, color, accent })
      y += Math.round(b.head.size * TYPE[font].lead)
    }
    if (b.body) {
      y += Math.round(w * 0.035)
      useFont(g, font, b.body.size, 500)
      g.textAlign = align
      g.fillStyle = color
      g.globalAlpha = 0.92
      for (const line of b.body.lines) {
        g.fillText(line, x, y)
        y += Math.round(b.body.size * 1.2)
      }
      g.globalAlpha = 1
    }
  }
  drawMeta(g, art, w, h, { color: metaColor, font, size: metaSize, counter, logo, photo: !!art.image })
  g.shadowColor = 'transparent'
  if (logo && brand?.mark) g.drawImage(brand.mark, logo.x, logo.y, logo.w, logo.h)
  g.restore()
  return { tooLong }
}

/**
 * O que fica nos cantos, pequeno: o contador ("3/10") em cima, à direita; na capa, a conta em cima, à esquerda, e a seta de
 * deslizar embaixo. O canto do logo fica com o logo: o que ia nele passa para o outro lado.
 */
function drawMeta(g: CanvasRenderingContext2D, art: SlideArt, w: number, h: number, o: { color: string; font: Font; size: number; counter: boolean; logo: ReturnType<typeof logoBox>; photo: boolean }) {
  const m = margin(w, h)
  const logoAt = o.logo ? `${o.logo.top ? 'top' : 'bottom'}-${o.logo.x < w / 2 ? 'left' : 'right'}` : ''
  const left: string[] = []
  const right: string[] = []
  if (art.role === 'cover' && art.handle) (logoAt === 'top-left' ? right : left).push(`@${art.handle}`)
  if (o.counter) (logoAt === 'top-right' ? left : right).push(`${(art.index ?? 0) + 1}/${art.total}`)
  g.save()
  if (o.photo && o.color === '#ffffff') {
    g.shadowColor = 'rgba(0,0,0,0.45)'
    g.shadowBlur = Math.round(w * 0.01)
  }
  useFont(g, o.font, o.size, 600)
  g.letterSpacing = `${Math.round(o.size * 0.04)}px`
  g.textBaseline = 'top'
  g.fillStyle = o.color
  g.globalAlpha = 0.86
  if (left.length) {
    g.textAlign = 'left'
    g.fillText(left.join('  ·  '), m, m)
  }
  if (right.length) {
    g.textAlign = 'right'
    g.fillText(right.join('  ·  '), w - m, m)
  }
  // A seta de deslizar na capa: um círculo fino com a seta, sem texto (vale em qualquer idioma).
  if (art.role === 'cover' && (art.total ?? 0) > 1) {
    const r = Math.round(w * 0.034)
    const cx = logoAt === 'bottom-right' ? m + r : w - m - r
    const cy = h - m - r
    g.globalAlpha = 0.9
    g.strokeStyle = o.color
    g.lineWidth = Math.max(2, Math.round(w * 0.0028))
    g.beginPath()
    g.arc(cx, cy, r, 0, Math.PI * 2)
    g.moveTo(cx - r * 0.42, cy)
    g.lineTo(cx + r * 0.42, cy)
    g.moveTo(cx + r * 0.12, cy - r * 0.3)
    g.lineTo(cx + r * 0.42, cy)
    g.lineTo(cx + r * 0.12, cy + r * 0.3)
    g.stroke()
  }
  g.restore()
}

/** Um pedaço de um layout de texto (src/renderer/carousel/layout.ts, richLayout). */
export function drawOp(g: CanvasRenderingContext2D, op: Op, c: { text: string; accent: string; onAccent: string; font: Font }) {
  if (op.kind === 'text') {
    useFont(g, c.font, op.size, op.weight)
    g.textAlign = op.align
    g.textBaseline = 'top'
    g.fillStyle = op.color === 'accent' ? c.accent : c.text
    g.globalAlpha = op.color === 'dim' ? 0.78 : 1
    g.fillText(op.text, op.x, op.y)
    g.globalAlpha = 1
  } else if (op.kind === 'badge') {
    g.fillStyle = c.accent
    g.beginPath()
    g.arc(op.x, op.y, op.r, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = c.onAccent
    g.font = fontOf('geist', Math.round(op.r * 1.1), 700)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(op.n, op.x, op.y + 1)
  } else if (op.kind === 'dot') {
    g.fillStyle = c.accent
    g.beginPath()
    g.arc(op.x, op.y, op.r, 0, Math.PI * 2)
    g.fill()
  } else {
    g.fillStyle = op.color === 'accent' ? c.accent : c.text
    g.globalAlpha = op.color === 'dim' ? 0.3 : 1
    g.fillRect(op.x, op.y, op.w, op.h)
    g.globalAlpha = 1
  }
}

/** A camada de texto do slide em vídeo: PNG transparente no tamanho do slide (o motor amplia ao quadro do vídeo). */
export async function overlayBytes(art: SlideArt, w: number, h: number): Promise<Uint8Array> {
  await fontsReady()
  const c = new OffscreenCanvas(w, h)
  drawSlide(c.getContext('2d') as unknown as CanvasRenderingContext2D, art, w, h, true)
  return new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())
}

/** O slide pronto para o Instagram: JPEG de alta qualidade (ou PNG), na largura de 1080. */
export async function slideBytes(art: SlideArt, w: number, h: number, type: 'image/jpeg' | 'image/png' = 'image/jpeg'): Promise<Uint8Array> {
  await fontsReady()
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

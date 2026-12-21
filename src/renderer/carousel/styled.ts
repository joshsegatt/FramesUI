// O desenho dos modelos prontos do Carrossel (src/engine/carousel-templates.mjs). Refeito em 2026-12-21 contra os pins que o dono
// mostrou (busca "carrossel design" no Pinterest) e a crítica de direção de arte deles: o título é a imagem do slide (14 a 17% da
// largura na capa), a série tem moldura (marca no alto, contador, paginação e "Arraste" no pé), há três níveis de texto (título,
// subtítulo e o miúdo dos cantos), os slides de texto nunca ficam vazios (a capa escurecida atrás, uma faixa dela em cima ou o fundo
// liso alternando claro e escuro, com o numeral grande do slide), e a chamada final é uma peça (verbo grande, subtítulo e o botão),
// nunca um campo de cor. Sem modelo, o desenho de sempre (drawSlide em render.ts) não muda.
import { CJK, ink, isRich, layout, margin, markLines, parseMarks, richLayout, type Role } from './layout'
import { areaLuminance, cover, drawOp, drawTitleLine, HAND, logoBox, lumOf, MONO, TYPE, useFont, type SlideArt } from './render'
import { onAccent as onAccentOf, type CarouselStyle, type Palette } from '../../engine/carousel-templates.mjs'
import { tr } from '../../i18n.mjs'

/** #rrggbb com transparência. */
const hexA = (hex: string, a: number) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`
/** O número do slide com dois algarismos ("03"). */
const two = (n: number) => String(n).padStart(2, '0')

/** Grão (papel ou filme): um ladrilho de ruído fixo, o mesmo em todo slide e em toda exportação (semente fixa). */
let grainTile: OffscreenCanvas | null = null
function grain(g: CanvasRenderingContext2D, w: number, h: number, alpha: number) {
  if (!grainTile) {
    grainTile = new OffscreenCanvas(160, 160)
    const c = grainTile.getContext('2d')!
    const img = c.createImageData(160, 160)
    let seed = 1234567
    for (let i = 0; i < img.data.length; i += 4) {
      seed = (seed * 1103515245 + 12345) % 2147483648
      const v = 128 + (seed / 2147483648 - 0.5) * 200
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v
      img.data[i + 3] = 255
    }
    c.putImageData(img, 0, 0)
  }
  const pattern = g.createPattern(grainTile as unknown as CanvasImageSource, 'repeat')
  if (!pattern) return
  g.save()
  g.globalAlpha = alpha
  g.globalCompositeOperation = 'overlay'
  g.fillStyle = pattern
  g.fillRect(0, 0, w, h)
  g.restore()
}

/** A imagem cobrindo um retângulo (cortada no meio), com cantos e filtro. */
function clipped(g: CanvasRenderingContext2D, img: ImageBitmap, x: number, y: number, w: number, h: number, radius: number, filter = 'none') {
  g.save()
  g.beginPath()
  if (radius) g.roundRect(x, y, w, h, radius)
  else g.rect(x, y, w, h)
  g.clip()
  g.filter = filter
  const k = Math.max(w / img.width, h / img.height)
  const [dw, dh] = [img.width * k, img.height * k]
  g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
  g.restore()
}

/** O fundo liso de um slide: a cor dele e, por cima, o papel, o brilho ou o círculo grande da cor de destaque. */
function flat(g: CanvasRenderingContext2D, w: number, h: number, pal: Palette, style: CarouselStyle) {
  g.fillStyle = pal.background
  g.fillRect(0, 0, w, h)
  if (style.decor.includes('glow')) {
    const r = g.createRadialGradient(w * 0.88, h * 0.1, 0, w * 0.88, h * 0.1, w * 0.95)
    r.addColorStop(0, hexA(pal.accent, 0.22))
    r.addColorStop(1, hexA(pal.accent, 0))
    g.fillStyle = r
    g.fillRect(0, 0, w, h)
  }
  if (style.decor.includes('orb')) {
    // O círculo grande da cor de destaque saindo pelo canto de baixo, como nos carrosséis de agência.
    g.fillStyle = pal.accent
    g.beginPath()
    g.arc(w * 1.0, h * 1.0, w * 0.2, 0, Math.PI * 2)
    g.fill()
  }
  if (style.decor.includes('paper')) grain(g, w, h, 0.1)
}

/** O cartão da foto, nos modelos em que ela não cobre o slide: cantos, reto, borda grossa com sombra dura ou polaroide com fita. */
function photoCard(g: CanvasRenderingContext2D, img: ImageBitmap, style: CarouselStyle, pal: Palette, w: number, h: number, top: number, tall: number) {
  const m = margin(w, h)
  const shadow = style.card === 'brutal' ? Math.round(w * 0.022) : 0
  const r = { x: m, y: top, w: w - 2 * m - shadow, h: tall }
  const filter = style.filter === 'bw' ? 'grayscale(1) contrast(1.15)' : 'none'
  g.save()
  if (style.card === 'polaroid') {
    const p = Math.round(w * 0.022)
    g.translate(r.x + r.w / 2, r.y + r.h / 2)
    g.rotate(-0.02)
    g.translate(-(r.x + r.w / 2), -(r.y + r.h / 2))
    g.shadowColor = 'rgba(60,40,20,0.3)'
    g.shadowBlur = Math.round(w * 0.025)
    g.shadowOffsetY = Math.round(w * 0.008)
    g.fillStyle = '#fbf8f1'
    g.fillRect(r.x, r.y, r.w, r.h)
    g.shadowColor = 'transparent'
    clipped(g, img, r.x + p, r.y + p, r.w - 2 * p, r.h - 2 * p, 0, filter)
    // Duas tiras de fita nos cantos de cima.
    g.fillStyle = 'rgba(236, 222, 190, 0.78)'
    for (const [cx, a] of [[r.x + r.w * 0.12, -0.6], [r.x + r.w * 0.88, 0.6]] as const) {
      g.save()
      g.translate(cx, r.y + p * 0.2)
      g.rotate(a)
      g.fillRect(-w * 0.06, -w * 0.016, w * 0.12, w * 0.032)
      g.restore()
    }
  } else if (style.card === 'brutal') {
    const b = Math.max(4, Math.round(w * 0.007))
    g.fillStyle = '#000000'
    g.fillRect(r.x + shadow, r.y + shadow, r.w, r.h)
    g.fillRect(r.x, r.y, r.w, r.h)
    clipped(g, img, r.x + b, r.y + b, r.w - 2 * b, r.h - 2 * b, 0, filter)
  } else {
    clipped(g, img, r.x, r.y, r.w, r.h, style.card === 'round' ? Math.round(w * 0.04) : 0, filter)
    if (style.card === 'square') {
      g.strokeStyle = hexA(pal.text, 0.25)
      g.lineWidth = Math.max(1, Math.round(w * 0.0015))
      g.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1)
    }
  }
  g.restore()
  return r.y + r.h + shadow
}

/** O ícone de salvar (marcador), desenhado: vale em qualquer idioma. */
function bookmark(g: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  g.save()
  g.strokeStyle = color
  g.lineWidth = Math.max(2, s * 0.12)
  g.lineJoin = 'round'
  g.beginPath()
  g.moveTo(x, y)
  g.lineTo(x + s * 0.7, y)
  g.lineTo(x + s * 0.7, y + s)
  g.lineTo(x + s * 0.35, y + s * 0.72)
  g.lineTo(x, y + s)
  g.closePath()
  g.stroke()
  g.restore()
}

/** Uma flecha → desenhada, do tamanho s. */
function arrowRight(g: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  g.save()
  g.strokeStyle = color
  g.lineWidth = Math.max(2, s * 0.13)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.beginPath()
  g.moveTo(x, y)
  g.lineTo(x + s, y)
  g.moveTo(x + s * 0.62, y - s * 0.36)
  g.lineTo(x + s, y)
  g.lineTo(x + s * 0.62, y + s * 0.36)
  g.stroke()
  g.restore()
}

/** Desenha um slide de um modelo pronto. Devolve se o texto não coube (a tela avisa). */
export function drawStyled(g: CanvasRenderingContext2D, art: SlideArt, w: number, h: number, overlay = false): { tooLong: boolean } {
  const style = art.style as CarouselStyle
  const brand = art.brand ?? null
  // A Anton só tem letras latinas, e a itálica fingida em ideograma fica torta: em russo, japonês e chinês o título pesado vai na
  // sem serifa pesada do app (com a reserva pesada do sistema para os ideogramas), e a serifa itálica vira a reta.
  const wide = CJK.test(art.headline)
  const latin = !wide && !/[\u0400-\u04ff]/.test(art.headline)
  const asked = TYPE[art.font] ? art.font : 'geist'
  const font = !latin && (asked === 'bold' || asked === 'editorial') ? 'geist' : wide && asked === 'elegant' ? 'luxe' : asked
  const T = TYPE[font]
  const upper = (t: string) => (T.upper || TYPE[asked].upper ? t.toLocaleUpperCase() : t)
  const index = art.index ?? 0
  const total = art.total ?? 1
  const m = margin(w, h)
  const rich = isRich(art.role)
  const cta = art.role === 'cta'
  // As cores: as da marca, se ligada; senão as do modelo. Os slides lisos alternam claro e escuro quando o modelo tem as duas.
  const base: Palette = brand ? { background: brand.background, text: brand.text, accent: brand.accent, mark: style.palette.mark } : style.palette
  // O que vai atrás: a foto do slide cobrindo tudo, a foto num cartão, a capa escurecida, uma faixa da capa em cima, ou o liso.
  // A chamada final reusa a capa (no cartão, na faixa ou escurecida), para fechar a série com a foto dela e nunca num campo vazio.
  const own = cta && style.frame === 'card' ? (art.cover ?? art.image) : art.image
  const card = style.frame === 'card' && !!own && !rich
  const textBack = style.text ?? 'flat'
  const back: 'photo' | 'card' | 'dim' | 'strip' | 'flat' = own && !rich && (!cta || card) ? (card ? 'card' : 'photo') : art.cover && textBack === 'dim' ? 'dim' : art.cover && textBack === 'strip' ? 'strip' : 'flat'
  const onPhoto = back === 'photo' || back === 'dim'
  // A cor alternada é do fundo liso (e do que cerca o cartão): sobre a foto, a letra clara sumiria na foto clara da Agência.
  const alt = !brand && style.alt && index % 2 === 1 && !onPhoto
  const pal: Palette = alt && style.alt ? { ...base, background: style.alt.background, text: style.alt.text, accent: style.alt.accent } : base

  g.save()
  g.fillStyle = pal.background
  g.fillRect(0, 0, w, h)
  if (back === 'photo' && own) {
    g.filter = style.filter === 'bw' ? 'grayscale(1) contrast(1.15)' : 'none'
    cover(g, own, w, h)
    g.filter = 'none'
  } else if (back === 'dim' && art.cover) {
    // A capa escurecida atrás dos slides de texto e da chamada final: a série continua com foto, e o texto lê.
    g.filter = style.dim ?? 'brightness(0.32) saturate(0.8)'
    cover(g, art.cover, w, h)
    g.filter = 'none'
  } else flat(g, w, h, pal, style)

  // A moldura: marca no alto e paginação no pé, em toda página. O texto não passa por cima delas.
  const head = Math.round(w * 0.055)
  const foot = Math.round(w * 0.05)
  const logo = logoBox(art, w, h)
  const reserve = { top: head + Math.round(w * 0.045), bottom: foot + Math.round(w * 0.04) }
  if (logo?.top) reserve.top = Math.max(reserve.top, logo.h + Math.round(w * 0.04))
  if (logo && !logo.top) reserve.bottom = Math.max(reserve.bottom, logo.h + Math.round(w * 0.04))
  // Os fios de jornal e da grade suíça, logo abaixo da marca.
  const rule = m + head + Math.round(w * 0.02)
  if (style.decor.includes('masthead') || style.decor.includes('grid')) reserve.top += Math.round(w * 0.02)

  // A faixa da capa em cima dos slides de texto (Luxo discreto): a série continua com a foto e o texto fica no liso embaixo.
  if (back === 'strip' && art.cover) {
    const tall = Math.round(h * (rich ? 0.36 : 0.48))
    clipped(g, art.cover, 0, 0, w, tall, 0, style.filter === 'bw' ? 'grayscale(1)' : 'none')
    const fade = g.createLinearGradient(0, tall * 0.55, 0, tall)
    fade.addColorStop(0, hexA(pal.background, 0))
    fade.addColorStop(1, hexA(pal.background, 1))
    g.fillStyle = fade
    g.fillRect(0, tall * 0.55, w, tall * 0.45 + 1)
    reserve.top = tall + Math.round(w * 0.02) - m
  }
  // O cartão da foto: abaixo da marca; o texto vai embaixo dele.
  if (back === 'card' && own) {
    const top = m + reserve.top
    // Na chamada final a foto cede altura: o verbo continua grande e o botão cabe.
    const tall = Math.round(h * ((h > w ? 0.5 : 0.44) - (cta ? 0.12 : 0)))
    const end = overlay ? top + tall : photoCard(g, own, style, pal, w, h, top, tall)
    reserve.top = end + Math.round(w * 0.05) - m
  }
  // O numeral grande do slide (Grade suíça, Jornal, Agência...) nos slides de texto lisos: o número é a posição dele na série.
  const numeral = style.index && back === 'flat' && !cta && art.role !== 'cover' && !(art.role === 'quote' && style.quoteMark)
  if (numeral) {
    const size = Math.round(w * 0.2)
    g.save()
    g.font = `${T.headWeight} ${size}px ${T.head}`
    g.textBaseline = 'top'
    g.fillStyle = pal.accent
    g.fillText(two(index + 1), m, m + reserve.top + Math.round(w * 0.02))
    g.restore()
    reserve.top += Math.round(size * 0.95 + w * 0.02)
  }

  const measure = (text: string, size: number, weight: number) => {
    useFont(g, font, size, weight)
    return g.measureText(weight >= 700 && T.upper ? text.toLocaleUpperCase() : text).width
  }
  // Cor do texto: no liso, a do modelo; na foto, claro (o degradê garante a leitura) ou escuro se a área for clara e calma.
  const onAccentInk = onAccentOf(pal)
  let color = pal.text
  let tooLong = false
  const title = parseMarks(TYPE[asked].upper && !T.upper ? art.headline.toLocaleUpperCase() : art.headline)
  // O botão da chamada final cabe acima da paginação; o título da capa que vai em cima não desce sobre o objeto da foto.
  if (cta) reserve.bottom += Math.round(w * 0.13)
  if (back === 'photo' && art.role === 'cover' && style.coverPlace === 'top') reserve.bottom = Math.max(reserve.bottom, Math.round(h * 0.5))
  // Tamanho do título por papel: a capa é a maior coisa da série; a chamada final quase; os outros, menores.
  const cap = style.title ?? 0.14
  const big = art.role === 'cover' ? cap : cta ? cap * 0.86 : art.role === 'quote' ? cap * 0.72 : cap * 0.62

  if (rich) {
    const r = richLayout({
      role: art.role as 'list',
      headline: upper(title.plain),
      body: art.body,
      items: art.items,
      stat: art.stat,
      columns: art.columns?.map(c => ({ label: upper(c.label), items: c.items })),
      place: 'top',
      width: w,
      height: h,
      full: true,
      measure,
      reserve,
      scale: 1.5,
      align: art.role === 'number' ? 'center' : 'left',
    })
    tooLong = r.tooLong
    if (onPhoto) color = '#ffffff'
    const accent = onPhoto && lumOf(pal.accent) < 0.18 ? color : pal.accent
    if (overlay && own) g.clearRect(0, 0, w, h)
    for (const op of r.ops) drawOp(g, op, { text: color, accent, onAccent: ink(lumOf(accent)).color, font })
  } else {
    // Capa e slides com foto: o texto onde o plano pôs (embaixo na capa); citação, ponto liso e chamada final, no meio para baixo.
    const place = back === 'card' || back === 'strip' || numeral ? 'top' : back === 'photo' ? (art.role === 'cover' ? (style.coverPlace ?? art.place) : art.place) : 'middle'
    // A etiqueta é mais alta que a letra: as linhas abrem um pouco para ela não encobrir a de cima nem a de baixo.
    const lead = T.lead + (style.em === 'label' ? 0.1 : 0)
    const b = layout({ role: art.role as Role, headline: title.plain, body: art.body, place, width: w, height: h, measure, reserve, lead, big, whole: true })
    tooLong = b.tooLong
    const pad = Math.round(w * 0.05)
    if (back === 'photo') {
      // Na foto, o degradê do lado do texto, mais forte no modelo que pede (Pôster, Luxo): o texto sempre lê.
      const picked = ink(...areaLuminance(g, b.box.x - pad, b.box.y - pad, b.box.w + 2 * pad, b.box.h + 2 * pad))
      const dark = !style.light && (style.shade !== undefined || picked.color === '#ffffff')
      color = dark ? '#ffffff' : style.light ? pal.text : '#111111'
      if (overlay && own) g.clearRect(0, 0, w, h)
      if (dark) {
        const strength = style.shade ?? (picked.scrim ? 0.78 : 0.45)
        const top = place === 'top'
        const y0 = top ? 0 : Math.max(0, b.box.y - pad * 4)
        const y1 = top ? Math.min(h, b.box.y + b.box.h + pad * 4) : h
        const grad = g.createLinearGradient(0, top ? y0 : y1, 0, top ? y1 : y0)
        grad.addColorStop(0, `rgba(8,6,4,${strength})`)
        grad.addColorStop(0.6, `rgba(8,6,4,${strength * 0.55})`)
        grad.addColorStop(1, 'rgba(8,6,4,0)')
        g.fillStyle = grad
        g.fillRect(0, y0, w, y1 - y0)
      }
    } else if (back === 'dim') color = '#ffffff'
    else color = pal.text
    // O destaque: a cor de destaque, ou a etiqueta (Pôster), ou o marca-texto (Papel); sobre a foto, destaque escuro vira a cor do texto.
    // No alto da foto (céu, janela) o destaque de cor média também some, mesmo com o degradê: ali só passa o bem claro.
    const pale = back === 'photo' && place === 'top' && !style.light && style.em !== 'label' && lumOf(pal.accent) < 0.5 && areaLuminance(g, b.box.x, b.box.y, b.box.w, b.box.h)[0] > 0.1
    const accent = onPhoto && color === '#ffffff' && (lumOf(pal.accent) < 0.18 || pale) ? color : pal.accent
    g.textBaseline = 'top'
    const x = b.box.x
    // Texto claro sobre foto: uma sombra suave segura a leitura onde o fundo varia.
    if (onPhoto && color === '#ffffff') {
      g.shadowColor = 'rgba(0,0,0,0.35)'
      g.shadowBlur = Math.round(w * 0.012)
    }
    // A citação ganha as aspas grandes na cor de destaque (Jornal e os outros), atrás do começo do texto.
    if (art.role === 'quote' && style.quoteMark && back === 'flat') {
      g.save()
      g.shadowColor = 'transparent'
      g.font = `700 ${Math.round(w * 0.42)}px 'Instrument Serif', Georgia, serif`
      g.fillStyle = pal.accent
      g.globalAlpha = 0.9
      g.fillText('\u201C', x - Math.round(w * 0.015), b.box.y - Math.round(w * 0.19))
      g.restore()
    }
    const step = Math.round(b.head.size * lead)
    let y = b.box.y + step * b.head.lines.length
    // De baixo para cima: a letra de uma linha fica por cima da etiqueta da linha seguinte.
    for (const [i, runs] of [...markLines(b.head.lines, title.plain, title.em).entries()].reverse()) {
      const y = b.box.y + step * i
      drawTitleLine(g, runs, { x, y, size: b.head.size, width: b.box.w, align: 'left', font, color, accent, mark: pal.mark, upright: true, label: style.em === 'label' ? { fill: pal.accent, ink: onAccentInk, k: y } : undefined })
    }
    if (b.body) {
      y += Math.round(w * 0.03)
      useFont(g, font, b.body.size, 500)
      g.textAlign = 'left'
      g.fillStyle = color
      g.globalAlpha = 0.78
      for (const line of b.body.lines) {
        g.fillText(line, x, y)
        y += Math.round(b.body.size * 1.25)
      }
      g.globalAlpha = 1
    }
    g.shadowColor = 'transparent'
    // A chamada final: o botão, com o marcador e a conta (ou "Salve"), na cor de destaque.
    if (cta && !overlay) {
      const size = Math.round(w * 0.034)
      const label = art.handle ? `@${art.handle}` : tr('Save')
      g.font = `700 ${size}px 'Geist', 'Segoe UI', sans-serif`
      g.letterSpacing = '0px'
      const tw = g.measureText(label).width
      const ph = Math.round(size * 2.4)
      const icon = Math.round(size * 0.95)
      const pw = Math.round(tw + icon + size * 2.6)
      const py = y + Math.round(w * 0.045)
      g.fillStyle = pal.accent
      g.beginPath()
      g.roundRect(x, py, pw, ph, ph / 2)
      g.fill()
      const inkOn = ink(lumOf(pal.accent)).color
      bookmark(g, x + size * 1.1, py + (ph - icon) / 2, icon, inkOn)
      g.fillStyle = inkOn
      g.textBaseline = 'middle'
      g.fillText(label, x + size * 1.1 + icon * 0.7 + size * 0.7, py + ph / 2 + 1)
      g.textBaseline = 'top'
    }
  }

  if (style.decor.includes('grain') && !overlay) grain(g, w, h, 0.16)
  // A moldura vai também na camada do slide em vídeo: é texto, como o título.
  chrome(g, art, w, h, { pal, style, color: onPhoto && !style.light ? '#ffffff' : pal.text, onPhoto: onPhoto && !style.light, font, head, foot, rule, logo })
  if (logo && brand?.mark) g.drawImage(brand.mark, logo.x, logo.y, logo.w, logo.h)
  g.restore()
  return { tooLong }
}

/**
 * A moldura da série, igual em toda página: no alto, à esquerda, a marca (monograma e @conta; com o logo do kit, o logo) e, à
 * direita, o contador no jeito do modelo; no pé, a paginação em pontos (o da página atual comprido) e, na capa, a pílula
 * "Arraste"; nos do meio, a flecha. Sobre foto, um véu escuro no alto e no pé segura a leitura, e o contador vai numa pílula.
 */
function chrome(g: CanvasRenderingContext2D, art: SlideArt, w: number, h: number, o: { pal: Palette; style: CarouselStyle; color: string; onPhoto: boolean; font: SlideArt['font']; head: number; foot: number; rule: number; logo: ReturnType<typeof logoBox> }) {
  const m = margin(w, h)
  const n = (art.index ?? 0) + 1
  const t = art.total ?? 1
  const { pal, style, color } = o
  g.save()
  g.shadowColor = 'transparent'
  g.letterSpacing = '0px'
  if (o.onPhoto) {
    const top = g.createLinearGradient(0, 0, 0, m + o.head * 2)
    top.addColorStop(0, 'rgba(0,0,0,0.62)')
    top.addColorStop(0.5, 'rgba(0,0,0,0.4)')
    top.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = top
    g.fillRect(0, 0, w, m + o.head * 2)
  }
  // Os fios: grade suíça (laterais e a linha abaixo da marca) e cabeçalho de jornal (grosso e fino).
  const thin = Math.max(1, Math.round(w * 0.0015))
  if (style.decor.includes('grid')) {
    g.fillStyle = hexA(color, 0.18)
    const at = Math.round(m * 0.5)
    g.fillRect(at, 0, thin, h)
    g.fillRect(w - at - thin, 0, thin, h)
    g.fillRect(0, o.rule, w, thin)
    g.fillStyle = pal.accent
    g.fillRect(m, o.rule - Math.round(w * 0.004), Math.round(w * 0.08), Math.round(w * 0.008))
  }
  if (style.decor.includes('masthead')) {
    g.fillStyle = color
    g.fillRect(m, o.rule, w - 2 * m, Math.max(3, Math.round(w * 0.006)))
    g.fillRect(m, o.rule + Math.round(w * 0.012), w - 2 * m, thin)
  }
  // A marca: monograma redondo na cor de destaque com a inicial da conta, e a @conta ao lado. Sem conta e sem logo, nada.
  const mid = m + o.head / 2
  if (!o.logo && art.handle) {
    const r = o.head / 2
    g.fillStyle = pal.accent
    g.beginPath()
    g.arc(m + r, mid, r, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = ink(lumOf(pal.accent)).color
    g.font = `800 ${Math.round(r * 1.05)}px 'Geist', 'Segoe UI', sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(art.handle.slice(0, 1).toLocaleUpperCase(), m + r, mid + 1)
    g.textAlign = 'left'
    g.fillStyle = color
    g.font = `600 ${Math.round(w * 0.026)}px 'Geist', 'Segoe UI', sans-serif`
    g.fillText(`@${art.handle}`, m + o.head + Math.round(w * 0.022), mid + 1)
  }
  // O contador, no jeito do modelo; sobre foto, numa pílula escura.
  if (art.counter !== false && t > 1) {
    const kind = style.counter
    const text = kind === 'padded' ? `${two(n)} / ${two(t)}` : kind === 'page' ? `p. ${n}` : kind === 'mono' || kind === 'stamp' ? `${two(n)}/${two(t)}` : `${n}/${t}`
    const size = Math.round(w * (kind === 'page' ? 0.04 : 0.026))
    g.font = kind === 'page' ? `600 ${size}px ${HAND}` : kind === 'mono' || kind === 'stamp' ? `500 ${size}px ${MONO}` : `650 ${size}px 'Geist', 'Segoe UI', sans-serif`
    g.letterSpacing = kind === 'padded' ? `${Math.round(size * 0.08)}px` : '0px'
    const tw = g.measureText(text).width
    // Com o logo da marca no canto de cima à direita, o contador vai para a esquerda (o monograma já não aparece com o logo).
    const wide = o.onPhoto || kind === 'pill' ? tw + Math.round(w * 0.048) * 0.9 : tw
    const right = o.logo?.top && o.logo.x > w / 2 ? m + wide : w - m
    const pill = o.onPhoto || kind === 'pill'
    const ph = Math.round(w * 0.048)
    if (pill) {
      g.fillStyle = kind === 'pill' ? pal.accent : 'rgba(0,0,0,0.6)'
      g.beginPath()
      g.roundRect(right - tw - ph * 0.9, mid - ph / 2, tw + ph * 0.9, ph, ph / 2)
      g.fill()
    }
    g.fillStyle = kind === 'stamp' ? '#ff9d3a' : kind === 'pill' ? ink(lumOf(pal.accent)).color : pill ? '#ffffff' : color
    g.textAlign = 'right'
    g.textBaseline = 'middle'
    g.fillText(text, pill ? right - ph * 0.45 : right, mid + 1)
    g.letterSpacing = '0px'
  }
  // O pé: os pontos da paginação à esquerda (até 12; com mais, só o contador lá em cima basta) e, à direita, "Arraste" na capa
  // ou a flecha nos do meio; a chamada final fica com o botão dela.
  const fy = h - m - o.foot / 2
  if (o.onPhoto) {
    const bottom = g.createLinearGradient(0, h, 0, h - m - o.foot * 2.2)
    bottom.addColorStop(0, 'rgba(0,0,0,0.35)')
    bottom.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = bottom
    g.fillRect(0, h - m - o.foot * 2.2, w, m + o.foot * 2.2)
  }
  if (t > 1 && t <= 12) {
    const d = Math.round(w * 0.011)
    const gap = Math.round(w * 0.009)
    // O logo no canto de baixo à esquerda empurra os pontos para o lado dele.
    let x = o.logo && !o.logo.top && o.logo.x < w / 2 ? m + o.logo.w + Math.round(w * 0.03) : m
    for (let i = 1; i <= t; i++) {
      const long = i === n ? Math.round(w * 0.032) : d
      g.fillStyle = hexA(o.onPhoto ? '#ffffff' : color, i === n ? 0.95 : 0.32)
      g.beginPath()
      g.roundRect(x, fy - d / 2, long, d, d / 2)
      g.fill()
      x += long + gap
    }
  }
  if (art.role === 'cover' && t > 1 && !(o.logo && !o.logo.top && o.logo.x > w / 2)) {
    const size = Math.round(w * 0.028)
    const label = tr('Swipe')
    g.font = `700 ${size}px 'Geist', 'Segoe UI', sans-serif`
    const tw = g.measureText(label).width
    const ph = Math.round(o.foot)
    const pw = Math.round(tw + size * 4.2)
    const x0 = w - m - pw
    g.fillStyle = pal.accent
    g.beginPath()
    g.roundRect(x0, fy - ph / 2, pw, ph, ph / 2)
    g.fill()
    const inkOn = ink(lumOf(pal.accent)).color
    g.fillStyle = inkOn
    g.textAlign = 'left'
    g.textBaseline = 'middle'
    g.fillText(label, x0 + size * 1.1, fy + 1)
    arrowRight(g, x0 + size * 1.1 + tw + size * 0.7, fy, size * 1.1, inkOn)
  } else if (art.role !== 'cta' && n < t && !(o.logo && !o.logo.top && o.logo.x > w / 2)) arrowRight(g, w - m - w * 0.05, fy, w * 0.05, hexA(o.onPhoto ? '#ffffff' : color, 0.85))
  g.restore()
}

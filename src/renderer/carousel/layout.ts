// Carrossel: o texto de cada slide, desenhado pela tela (o modelo de imagem erra letras). Puro no cálculo (quebra de linha,
// tamanho que cabe, onde fica, claro ou escuro) para o teste ler sem o navegador; draw() desenha num canvas 2D.

export type Place = 'top' | 'middle' | 'bottom'
export type Role = 'cover' | 'point' | 'quote' | 'cta'
/** Mede a largura de um texto numa fonte e tamanho (no navegador, measureText; no teste, uma conta). */
export type Measure = (text: string, size: number, weight: number) => number

/** Margem segura: 6% do lado menor, longe da borda que o Instagram corta nos cantos arredondados. */
export const margin = (width: number, height: number) => Math.round(Math.min(width, height) * 0.06)

// Japonês e chinês não separam palavras com espaço: a linha quebra entre dois ideogramas (ou kana), sem hífen, e os sinais que não
// podem abrir linha (。、！？」 e afins) ficam grudados no caractere de antes (kinsoku). Nas outras línguas, entre palavras, como antes.
export const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f]/
const CJK_PIECES = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f][\u3001\u3002\uff0c\uff0e\uff01\uff1f\uff09\u300d\u300f\u3011\u3009\u300b\u30fc\u30fb\uff1a\uff1b\u2026,.!?)\]」』”]*|[^\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f]+/g

/** Sinal que não abre linha (» ! ? do francês, separados por espaço) e o que não fecha («). */
const CLOSES = /^[»!?:;%…]+$/
const OPENS = /^[«¿¡]+$/
const OPENS_CJK = /[「『（【〈《“]$/

/** Uma frase japonesa ou chinesa em palavras (Intl.Segmenter), com a partícula e o sinal grudados na palavra de antes. */
function cjkWords(text: string): string[] {
  const words = [...new Intl.Segmenter(/[\u3040-\u30ff]/.test(text) ? 'ja' : 'zh', { granularity: 'word' }).segment(text)]
  const out: string[] = []
  for (const { segment: t, isWordLike } of words) {
    const last = out.at(-1)
    const joins = last !== undefined && (OPENS_CJK.test(last) || (!isWordLike && !OPENS_CJK.test(t)) || (/^[\u3040-\u309f]{1,2}$/.test(t) && last.length + t.length <= 6))
    if (joins) out[out.length - 1] += t
    else out.push(t)
  }
  return out
}

/** Os pedaços que podem ir para a linha seguinte: palavras. sp: vai um espaço antes dele. */
function pieces(text: string): { t: string; sp: boolean; cjk: boolean }[] {
  const out: { t: string; sp: boolean; cjk: boolean }[] = []
  let glue = false
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (out.length && (glue || CLOSES.test(word))) out[out.length - 1].t += ` ${word}`
    else if (!CJK.test(word)) out.push({ t: word, sp: out.length > 0, cjk: false })
    else for (const [k, t] of cjkWords(word).entries()) out.push({ t, sp: k === 0 && out.length > 0, cjk: CJK.test(t) })
    glue = OPENS.test(word)
  }
  return out
}

/**
 * Quebra o texto em linhas que cabem na largura. Palavra mais longa que a linha (alemão, russo) é cortada com hífen.
 */
export function wrap(text: string, width: number, size: number, weight: number, measure: Measure): string[] {
  const lines: string[] = []
  let line = ''
  for (const p of pieces(text)) {
    const next = line ? `${line}${p.sp ? ' ' : ''}${p.t}` : p.t
    if (measure(next, size, weight) <= width) {
      line = next
      continue
    }
    if (line) lines.push(line)
    // Palavra japonesa ou chinesa maior que a linha: quebra entre caracteres, sem hífen.
    if (p.cjk && measure(p.t, size, weight) > width) {
      line = ''
      for (const c of p.t.match(CJK_PIECES) ?? [p.t]) {
        if (line && measure(line + c, size, weight) > width) {
          lines.push(line)
          line = ''
        }
        line += c
      }
      continue
    }
    // Palavra sozinha maior que a linha: quebra com hífen.
    let rest = p.t
    while (!p.cjk && measure(rest, size, weight) > width && rest.length > 3) {
      let cut = rest.length - 1
      while (cut > 2 && measure(`${rest.slice(0, cut)}-`, size, weight) > width) cut--
      lines.push(`${rest.slice(0, cut)}-`)
      rest = rest.slice(cut)
    }
    line = rest
  }
  if (line) lines.push(line)
  return lines
}

/**
 * O maior tamanho (de max até min) em que o texto cabe em até maxLines linhas. Não coube nem no mínimo: devolve o mínimo e
 * tooLong, e a tela avisa (em vez de o texto vazar do slide).
 */
export function fit(text: string, width: number, max: number, min: number, maxLines: number, weight: number, measure: Measure, whole = false) {
  // whole: o título diminui (até 55% do tamanho) antes de cortar uma palavra com hífen, para russo, alemão e francês.
  if (whole)
    for (let size = max; size >= Math.max(min, max * 0.55); size -= 2) {
      const lines = wrap(text, width, size, weight, measure)
      if (lines.length <= maxLines && !hyphenated(lines, text) && !(lines.length > 1 && CJK.test(lines[lines.length - 1]) && lines[lines.length - 1].length === 1)) return { size, lines, tooLong: false }
    }
  for (let size = max; size >= min; size -= 2) {
    const lines = wrap(text, width, size, weight, measure)
    if (lines.length <= maxLines) return { size, lines, tooLong: false }
  }
  return { size: min, lines: wrap(text, width, min, weight, measure), tooLong: true }
}

/** Alguma linha termina num hífen que a quebra pôs (e não o do próprio texto). */
export const hyphenated = (lines: string[], text: string) => lines.some(l => l.endsWith('-') && !text.includes(l))

/** Contraste WCAG entre duas luminâncias relativas. */
export const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
/** Luminância relativa de uma cor sRGB (0 a 255). */
export function luminance(r: number, g: number, b: number) {
  const ch = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)
}
/**
 * Texto claro ou escuro pelo fundo debaixo dele, e se precisa de um degradê atrás: abaixo de 7:1 (o AAA). Atrás do texto há uma
 * foto, não uma cor: a média esconde a textura, então o limite é o mais exigente.
 * @param lum a luminância média da área do texto
 */
export function ink(lum: number, spread = 0): { color: '#ffffff' | '#111111'; scrim: boolean } {
  const light = contrast(1, lum)
  const dark = contrast(luminance(17, 17, 17), lum)
  // A média não basta: folhagem, multidão e reflexo têm média do meio e detalhe demais, e nenhuma cor lê por cima. Texto escuro só
  // em fundo claro e calmo; no resto, texto branco, com o degradê escuro sempre que o fundo varia (o padrão dos carrosséis bons).
  const busy = spread > 0.08
  if (dark > light && !busy) return { color: '#111111', scrim: dark < 7 }
  return { color: '#ffffff', scrim: light < 7 || busy }
}

export interface Block {
  /** O texto grande e o pequeno, já quebrados em linhas. */
  head: { lines: string[]; size: number }
  body: { lines: string[]; size: number } | null
  /** Caixa onde o texto fica (para medir o fundo e pôr o degradê). */
  box: { x: number; y: number; w: number; h: number }
  tooLong: boolean
}

/**
 * Onde e em que tamanho fica o texto de um slide. A capa usa títulos maiores; o número de um ponto ("1.") fica no título como a
 * pessoa escreveu. Tudo dentro da margem segura; a capa, dentro do recorte 3:4 que o perfil mostra.
 */
export function layout(o: { role: Role; headline: string; body?: string; place: Place; width: number; height: number; measure: Measure; reserve?: { top: number; bottom: number }; lead?: number; big?: number; whole?: boolean }): Block {
  // A área que sobra para o texto (entre o que está reservado em cima e embaixo): o título encolhe até caber nela, como no modelo
  // em que a foto fica num cartão em cima e o texto embaixo. Sem nada reservado, a área é o slide e nada muda.
  for (let k = 1; ; k -= 0.06) {
    const b = layoutAt(o, k)
    const room = o.height - 2 * margin(o.width, o.height) - (o.reserve?.top ?? 0) - (o.reserve?.bottom ?? 0)
    if (b.box.h <= room || k <= 0.5) return k < 1 && b.box.h > room ? { ...b, tooLong: true } : b
  }
}

function layoutAt(o: Parameters<typeof layout>[0], k: number): Block {
  const m = margin(o.width, o.height)
  // O perfil mostra a capa cortada em 3:4 no meio: o título da capa fica dentro dessa área.
  const coverCrop = o.role === 'cover' ? Math.max(0, (o.height - (o.width * 4) / 3) / 2) : 0
  // Capa mais larga que 3:4 (a quadrada): o perfil corta dos lados, e o título fica dentro da largura que sobra.
  const sideCrop = o.role === 'cover' ? Math.max(0, (o.width - (o.height * 3) / 4) / 2) : 0
  const w = o.width - 2 * (m + sideCrop)
  // Título grande, como nos carrosséis que circulam: a capa ocupa a largura quase toda.
  const big = o.big ?? (o.role === 'cover' ? 0.13 : o.role === 'quote' ? 0.08 : 0.09)
  const head = fit(o.headline, w, Math.round(o.width * big * k), Math.round(o.width * 0.045), o.role === 'cover' ? 4 : 3, 800, o.measure, o.whole)
  const body = o.body ? fit(o.body, w, Math.round(o.width * 0.042), Math.round(o.width * 0.03), 5, 500, o.measure) : null
  // Linhas do título juntas (lead, da tipografia); o texto menor com folga.
  const lh = (s: number, title = false) => Math.round(s * (title ? (o.lead ?? 1.15) : 1.2))
  const gap = body ? Math.round(o.width * 0.035) : 0
  const h = head.lines.length * lh(head.size, true) + (body ? gap + body.lines.length * lh(body.size) : 0)
  // O logo da marca num canto: o texto não passa por cima dele.
  const top = m + Math.max(coverCrop, o.reserve?.top ?? 0)
  const bottom = o.height - m - Math.max(coverCrop, o.reserve?.bottom ?? 0)
  const y = o.place === 'top' ? top : o.place === 'bottom' ? bottom - h : Math.round((o.height - h) / 2)
  return { head: { lines: head.lines, size: head.size }, body: body && { lines: body.lines, size: body.size }, box: { x: m + sideCrop, y, w, h }, tooLong: head.tooLong || !!body?.tooLong }
}

/** Os layouts de texto com mais de um bloco: lista, passo a passo, número grande e comparação. */
export type RichRole = 'list' | 'steps' | 'number' | 'compare'
export const isRich = (role: string): role is RichRole => role === 'list' || role === 'steps' || role === 'number' || role === 'compare'

/**
 * O que desenhar, em coordenadas do slide. color: ink (a cor do texto), accent (a cor de destaque) ou dim (o texto, mais apagado).
 * badge: o círculo com o número do passo; dot: o marcador da lista; rule: um traço (sob o rótulo e entre as colunas).
 */
export type Op =
  | { kind: 'text'; text: string; x: number; y: number; size: number; weight: number; align: 'left' | 'center'; color: 'ink' | 'accent' | 'dim' }
  | { kind: 'badge'; x: number; y: number; r: number; n: string }
  | { kind: 'dot'; x: number; y: number; r: number }
  | { kind: 'rule'; x: number; y: number; w: number; h: number; color: 'accent' | 'dim' }

export interface Rich {
  /** A caixa do painel atrás do texto (com imagem) ou a área do texto (sem imagem, o fundo é o slide inteiro). */
  panel: { x: number; y: number; w: number; h: number }
  ops: Op[]
  tooLong: boolean
}

const lh = (s: number) => Math.round(s * 1.18)

/**
 * Onde fica cada pedaço de uma lista, passo a passo, número ou comparação. full: sem imagem, o texto ocupa o slide inteiro,
 * centrado; com imagem, vai num painel no alto, no meio ou embaixo. reserve: espaço que fica livre em cima e embaixo (o logo).
 * Tudo diminui junto até caber; não coube nem no menor, devolve tooLong e a tela avisa.
 */
export function richLayout(o: {
  role: RichRole
  headline: string
  body?: string
  items?: string[]
  stat?: string
  columns?: { label: string; items: string[] }[]
  place: Place
  width: number
  height: number
  full: boolean
  measure: Measure
  reserve?: { top: number; bottom: number }
  /** Letra maior que a do painel (os modelos prontos, no fundo liso: o texto é a peça do slide) e o alinhamento à esquerda. */
  scale?: number
  align?: 'left' | 'center'
}): Rich {
  const W = o.width
  const m = margin(W, o.height)
  const pad = o.full ? 0 : Math.round(W * 0.05)
  const reserve = o.reserve ?? { top: 0, bottom: 0 }
  const inner = W - 2 * m - 2 * pad
  const maxH = o.full ? o.height - 2 * m - reserve.top - reserve.bottom : Math.round(o.height * 0.72) - 2 * pad
  let built: { ops: Op[]; h: number; cut: boolean } = { ops: [], h: 0, cut: false }
  let tooLong = true
  const big = o.scale ?? 1
  for (let k = big; k >= 0.5; k -= 0.05) {
    built = build(o, inner, W * k, o.measure)
    // Linha que sobrou do limite de um bloco também é "não coube": diminui antes de cortar texto.
    if (!built.cut && built.h <= maxH && !built.ops.some(op => op.kind === 'text' && o.measure(op.text, op.size, op.weight) > inner + 1)) {
      tooLong = false
      break
    }
  }
  // Nem no menor coube: vai sem limite de linhas, para nenhum texto sumir; a tela avisa se passou do painel.
  if (tooLong) {
    built = build(o, inner, W * 0.5, o.measure, false)
    tooLong = built.h > maxH
  }
  const panelH = built.h + 2 * pad
  const top = m + reserve.top
  const bottom = o.height - m - reserve.bottom
  const y = o.full ? Math.round(top + (bottom - top - panelH) / 2) : o.place === 'top' ? top : o.place === 'bottom' ? bottom - panelH : Math.round((o.height - panelH) / 2)
  const x = m
  const shift = (op: Op): Op => ({ ...op, x: op.x + x + pad, y: op.y + y + pad })
  return { panel: { x, y, w: W - 2 * m, h: panelH }, ops: built.ops.map(shift), tooLong }
}

/** Monta os pedidos de desenho a partir de (0, 0), com u (a largura do slide vezes a escala) como unidade de tamanho. */
function build(o: Parameters<typeof richLayout>[0], w: number, u: number, measure: Measure, limit = true): { ops: Op[]; h: number; cut: boolean } {
  const ops: Op[] = []
  let y = 0
  let cut = false
  const center = o.align ? o.align === 'center' : o.role === 'number' || o.full
  const text = (t: string, size: number, weight: number, color: 'ink' | 'accent' | 'dim', maxLines: number, x0 = 0, width = w, align: 'left' | 'center' = center ? 'center' : 'left') => {
    const all = wrap(t, width, size, weight, measure)
    if (all.length > maxLines) cut = true
    const lines = limit ? all.slice(0, maxLines) : all
    for (const line of lines) {
      ops.push({ kind: 'text', text: line, x: align === 'center' ? x0 + width / 2 : x0, y, size, weight, align, color })
      y += lh(size)
    }
    return lines.length
  }
  const head = Math.round(u * 0.07)
  const gap = Math.round(u * 0.035)
  if (o.role === 'number') {
    // A figura em uma linha, do maior tamanho que cabe.
    let size = Math.round(u * 0.28)
    while (size > u * 0.1 && measure(o.stat ?? '', size, 800) > w) size -= 4
    text(o.stat ?? '', size, 800, 'accent', 1)
    y += Math.round(gap * 0.4)
    text(o.headline, Math.round(u * 0.06), 800, 'ink', 3)
    if (o.body) {
      y += gap
      text(o.body, Math.round(u * 0.038), 500, 'dim', 4)
    }
    return { ops, h: y, cut }
  }
  if (o.headline) {
    text(o.headline, head, 800, 'ink', 3)
    y += gap
  }
  if (o.role === 'list' || o.role === 'steps') {
    const size = Math.round(u * 0.043)
    const steps = o.role === 'steps'
    const mark = steps ? Math.round(size * 2.1) : Math.round(size * 1.3)
    for (const [i, item] of (o.items ?? []).entries()) {
      const at = y
      const n = text(item, size, 500, 'ink', 3, mark, w - mark, 'left')
      const mid = at + Math.round(lh(size) / 2)
      ops.push(steps ? { kind: 'badge', x: Math.round(size * 0.75), y: mid, r: Math.round(size * 0.75), n: String(i + 1) } : { kind: 'dot', x: Math.round(size * 0.35), y: mid, r: Math.max(3, Math.round(size * 0.17)) })
      if (n) y += Math.round(u * 0.024)
    }
    y -= Math.round(u * 0.024)
  } else if (o.role === 'compare') {
    const colGap = Math.round(u * 0.06)
    const cw = Math.floor((w - colGap) / 2)
    const start = y
    let end = y
    for (const [c, col] of (o.columns ?? []).slice(0, 2).entries()) {
      y = start
      const x0 = c * (cw + colGap)
      text(col.label, Math.round(u * 0.05), 800, 'accent', 2, x0, cw, 'left')
      ops.push({ kind: 'rule', x: x0, y: y + Math.round(u * 0.008), w: Math.round(cw * 0.35), h: Math.max(2, Math.round(u * 0.005)), color: 'accent' })
      y += Math.round(u * 0.035)
      const size = Math.round(u * 0.038)
      for (const item of col.items) {
        text(item, size, 500, 'ink', 3, x0, cw, 'left')
        y += Math.round(u * 0.018)
      }
      end = Math.max(end, y - Math.round(u * 0.018))
    }
    ops.push({ kind: 'rule', x: cw + Math.round(colGap / 2), y: start, w: Math.max(1, Math.round(u * 0.002)), h: end - start, color: 'dim' })
    y = end
  }
  if (o.body && o.role !== 'compare') {
    y += gap
    text(o.body, Math.round(u * 0.036), 500, 'dim', 3)
  }
  return { ops, h: y, cut }
}

/**
 * Destaque no título: as palavras entre *asteriscos* saem na cor de destaque (e, na tipografia mista, na serifa itálica), como
 * nos carrosséis que mais circulam. Devolve o texto sem as marcas e, letra a letra, se ela está em destaque. Asterisco sem par
 * vira letra comum (sai do texto).
 */
export function parseMarks(text: string): { plain: string; em: boolean[] } {
  const parts = text.split('*')
  // Ímpar de asteriscos: o último não fecha nada.
  const closed = parts.length % 2 === 1 ? parts : [...parts.slice(0, -2), parts.slice(-2).join('')]
  let plain = ''
  const em: boolean[] = []
  closed.forEach((p, i) => {
    plain += p
    for (let k = 0; k < p.length; k++) em.push(i % 2 === 1)
  })
  // Espaços repetidos (das marcas) viram um só, levando o destaque junto.
  let out = ''
  const flags: boolean[] = []
  for (let i = 0; i < plain.length; i++) {
    if (/\s/.test(plain[i]) && (out.endsWith(' ') || out === '')) continue
    out += /\s/.test(plain[i]) ? ' ' : plain[i]
    flags.push(em[i])
  }
  while (out.endsWith(' ')) {
    out = out.slice(0, -1)
    flags.pop()
  }
  return { plain: out, em: flags }
}

/**
 * As linhas já quebradas (wrap) de volta em pedaços com e sem destaque: cada linha vira uma lista de { text, em }, juntando as
 * palavras vizinhas do mesmo jeito. O hífen da palavra cortada fica com a parte de antes.
 */
export function markLines(lines: string[], plain: string, em: boolean[]): { text: string; em: boolean }[][] {
  // Caractere a caractere (o japonês e o chinês quebram no meio do que seria uma "palavra"): a quebra come os espaços entre as linhas
  // e põe um hífen no fim da palavra cortada, que fica com o destaque dela.
  let at = 0
  return lines.map(line => {
    const runs: { text: string; em: boolean }[] = []
    const push = (text: string, on: boolean) => {
      const last = runs.at(-1)
      if (last && last.em === on) last.text += text
      else runs.push({ text, em: on })
    }
    while (plain[at] === ' ') at++
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (ch === plain[at]) push(ch, em[at++] ?? false)
      else if (ch === '-' && i === line.length - 1) push(ch, em[at - 1] ?? false)
      else push(ch, false)
    }
    return runs
  })
}

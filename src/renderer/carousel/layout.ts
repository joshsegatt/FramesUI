// Carrossel: o texto de cada slide, desenhado pela tela (o modelo de imagem erra letras). Puro no cálculo (quebra de linha,
// tamanho que cabe, onde fica, claro ou escuro) para o teste ler sem o navegador; draw() desenha num canvas 2D.

export type Place = 'top' | 'middle' | 'bottom'
export type Role = 'cover' | 'point' | 'quote' | 'cta'
/** Mede a largura de um texto numa fonte e tamanho (no navegador, measureText; no teste, uma conta). */
export type Measure = (text: string, size: number, weight: number) => number

/** Margem segura: 6% do lado menor, longe da borda que o Instagram corta nos cantos arredondados. */
export const margin = (width: number, height: number) => Math.round(Math.min(width, height) * 0.06)

/**
 * Quebra o texto em linhas que cabem na largura. Palavra mais longa que a linha (alemão, russo) é cortada com hífen.
 */
export function wrap(text: string, width: number, size: number, weight: number, measure: Measure): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (measure(next, size, weight) <= width) {
      line = next
      continue
    }
    if (line) lines.push(line)
    // Palavra sozinha maior que a linha: quebra com hífen.
    let rest = word
    while (measure(rest, size, weight) > width && rest.length > 3) {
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
export function fit(text: string, width: number, max: number, min: number, maxLines: number, weight: number, measure: Measure) {
  for (let size = max; size >= min; size -= 2) {
    const lines = wrap(text, width, size, weight, measure)
    if (lines.length <= maxLines) return { size, lines, tooLong: false }
  }
  return { size: min, lines: wrap(text, width, min, weight, measure), tooLong: true }
}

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
export function layout(o: { role: Role; headline: string; body?: string; place: Place; width: number; height: number; measure: Measure }): Block {
  const m = margin(o.width, o.height)
  // O perfil mostra a capa cortada em 3:4 no meio: o título da capa fica dentro dessa área.
  const coverCrop = o.role === 'cover' ? Math.max(0, (o.height - (o.width * 4) / 3) / 2) : 0
  // Capa mais larga que 3:4 (a quadrada): o perfil corta dos lados, e o título fica dentro da largura que sobra.
  const sideCrop = o.role === 'cover' ? Math.max(0, (o.width - (o.height * 3) / 4) / 2) : 0
  const w = o.width - 2 * (m + sideCrop)
  const big = o.role === 'cover' ? 0.105 : o.role === 'quote' ? 0.075 : 0.085
  const head = fit(o.headline, w, Math.round(o.width * big), Math.round(o.width * 0.045), o.role === 'cover' ? 4 : 3, 800, o.measure)
  const body = o.body ? fit(o.body, w, Math.round(o.width * 0.042), Math.round(o.width * 0.03), 5, 500, o.measure) : null
  const lh = (s: number) => Math.round(s * 1.15)
  const gap = body ? Math.round(o.width * 0.03) : 0
  const h = head.lines.length * lh(head.size) + (body ? gap + body.lines.length * lh(body.size) : 0)
  const top = m + coverCrop
  const bottom = o.height - m - coverCrop
  const y = o.place === 'top' ? top : o.place === 'bottom' ? bottom - h : Math.round((o.height - h) / 2)
  return { head: { lines: head.lines, size: head.size }, body: body && { lines: body.lines, size: body.size }, box: { x: m + sideCrop, y, w, h }, tooLong: head.tooLong || !!body?.tooLong }
}

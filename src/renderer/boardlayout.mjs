// @ts-check
// Onde cada peça fica no quadro: o título e o elenco em cima, os planos na ordem do filme embaixo, e o filme na casa depois do último
// plano. Puro: o mesmo filme dá sempre o mesmo quadro, e nada anda de lugar quando uma imagem chega.
const GAP = 24
const ROW = 56
/** @typedef {{ x: number, y: number, w: number, h: number }} Box */
/** @param {{ title?: string, cast: { id: string }[], places: { id: string }[], shots: unknown[] }} plan @param {'9:16' | '16:9'} format @param {boolean} [narrow] a janela em pé: tudo em duas colunas, com o título em cima do elenco @returns {{ title: Box, shots: Box[], film: Box, row: Box, all: Box } & { members: Record<string, Box> }} */
export function layout(plan, format, narrow = false) {
  const wide = format === '16:9'
  const [w, h] = wide ? [400, 225] : [236, 420]
  const total = plan.shots.length + 1
  const cols = narrow ? 2 : wide ? (total <= 4 ? 2 : 3) : total <= 5 ? total : Math.ceil(total / 2)
  const width = Math.max(cols * w + (cols - 1) * GAP, narrow ? 0 : 1000)
  // O elenco enche a largura ao lado do título, em quantas linhas deixarem as folhas maiores.
  const members = [...plan.cast.map(m => ({ id: m.id, ratio: 1344 / 768 })), ...plan.places.map(m => ({ id: m.id, ratio: wide ? 16 / 9 : narrow ? 0.8 : 9 / 16 }))]
  const titleW = narrow ? width : 370
  // Título comprido quebra em duas linhas.
  const titleH = narrow ? (wide ? 250 : 210) : (plan.title?.length ?? 0) > 13 ? 255 : 205
  const left = narrow ? 0 : titleW + 48
  const free = width - left
  /** @type {Record<string, Box>} */
  const boxes = {}
  let best = { h: 0, rows: /** @type {typeof members[]} */ ([]) }
  for (let n = 1; n <= Math.min(3, members.length); n++) {
    const per = Math.ceil(members.length / n)
    const rows = Array.from({ length: n }, (_, i) => members.slice(i * per, (i + 1) * per)).filter(r => r.length)
    const fit = Math.min(230, ...rows.map(r => (free - (r.length - 1) * 16) / r.reduce((s, m) => s + m.ratio, 0)))
    // Mais linhas só quando numa só as folhas ficam pequenas: cada linha afasta o quadro inteiro.
    if (fit > best.h * 1.15 && best.h < 130) best = { h: fit, rows }
  }
  let top = narrow ? titleH + 24 : 0
  for (const r of best.rows) {
    let x = left
    for (const m of r) {
      boxes[m.id] = { x, y: top, w: Math.round(m.ratio * best.h), h: Math.round(best.h) }
      x += boxes[m.id].w + 16
    }
    top += Math.round(best.h) + 16
  }
  const y0 = Math.max(top - 16, titleH) + (narrow ? 32 : ROW)
  const cell = (/** @type {number} */ i) => ({ x: (i % cols) * (w + GAP), y: y0 + Math.floor(i / cols) * (h + GAP), w, h })
  const shots = plan.shots.map((_, i) => cell(i))
  const film = cell(plan.shots.length)
  const bottom = film.y + film.h
  return { title: { x: 0, y: 0, w: titleW, h: titleH }, members: boxes, shots, film, row: { x: 0, y: y0, w: cols * w + (cols - 1) * GAP, h: bottom - y0 }, all: { x: 0, y: 0, w: width, h: bottom } }
}

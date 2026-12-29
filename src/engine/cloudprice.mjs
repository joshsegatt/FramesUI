// @ts-check
// Conta do preço dos modelos pagos, usada também pela tela (cloud.mjs depende do Node).

/**
 * Quanto pode custar, ou null quando a lista não deixa saber. Sem o tamanho na lista, vale o mais caro dela; sem a qualidade, a mais cara do tamanho.
 * @param {import('./cloud.mjs').Price} price @param {string} size @param {number} times imagens ou segundos @param {number} [photos] @param {string} [quality] @param {string} [ratio]
 */
export function costOf(price, size, times, photos = 0, quality = '', ratio = '') {
  if (!price || (photos && price.photo === null)) return null
  const each = price.each[`${quality}_${size}`.toLowerCase()] ?? price.each[size.toLowerCase()] ?? price.each[`${quality}_`.toLowerCase()] ?? price.each[''] ?? Math.max(...Object.values(price.each))
  return Math.max(price.min, each * times * ((/^(21:9|9:21)$/.test(ratio) && price.wide) || 1) + (price.photo ?? 0) * photos)
}

/**
 * paid: por chave de não repetir (once), porque o mesmo pedido mandado de novo não é cobrado duas vezes. done: já se sabe quanto custou.
 * @typedef {{ film: string, order: string, cost: number, done?: boolean }} Paid
 * @typedef {{ caps: Record<string, number>, paid: Record<string, Paid> }} Book
 * doubt: a parte de spent que é de pedidos sem resposta. Pedir o mesmo plano de novo não a soma duas vezes.
 * @typedef {{ spent: number, waiting: number, doubt: number, cap: number | null }} FilmCost
 */
/** O maior teto de um filme, em dólares. */
export const MAX_CAP = 10_000
/** Folga de arredondamento, a mesma do preço aceito. */
const EPS = 0.0005
/**
 * A conta de um filme: o que foi anotado e, dos filmes de antes, o que o Histórico guarda. live: os pedidos que ainda vão chegar.
 * @param {Book} book @param {string} film @param {{ director?: string, order?: string, cost?: number | null }[]} history @param {Set<string>} live
 * @returns {FilmCost}
 */
export function filmCost(book, film, history, live) {
  const rows = Object.values(book.paid).filter(p => p.film === film)
  const known = new Set(rows.map(p => p.order))
  const old = history.reduce((sum, e) => sum + (e.director === film && Number(e.cost) > 0 && !(e.order && known.has(e.order)) ? Number(e.cost) : 0), 0)
  const sum = (/** @type {boolean} */ wait) => rows.reduce((n, p) => n + ((!p.done && live.has(p.order)) === wait ? p.cost : 0), 0)
  return { spent: old + sum(false), waiting: sum(true), doubt: rows.reduce((n, p) => n + (p.done || live.has(p.order) ? 0 : p.cost), 0), cap: book.caps[film] ?? null }
}
/** Quanto falta para caber mais este gasto; 0: cabe. @param {FilmCost} now @param {number} cost */
export function overCap(now, cost) {
  const over = now.cap === null ? 0 : now.spent + now.waiting + cost - now.cap
  return over > EPS ? over : 0
}

/**
 * O que os modelos pagos custaram, por mês e por modelo, do mais novo ao mais antigo e do mais caro ao mais barato. Só conta o que ainda
 * está no Histórico: a conta inteira é a do OpenRouter.
 * @param {{ tool?: string, model: string, cost?: number | null, at: number }[]} history
 */
export function spending(history) {
  /** @type {Map<string, { at: number, total: number, models: Map<string, { total: number, count: number }> }>} */
  const months = new Map()
  for (const e of history) {
    if (e.tool !== 'cloud' || !(Number(e.cost) > 0)) continue
    const day = new Date(e.at)
    const key = `${day.getFullYear()}-${day.getMonth()}`
    const month = months.get(key) ?? { at: new Date(day.getFullYear(), day.getMonth()).getTime(), total: 0, models: new Map() }
    const model = month.models.get(e.model) ?? { total: 0, count: 0 }
    months.set(key, month)
    month.models.set(e.model, { total: model.total + Number(e.cost), count: model.count + 1 })
    month.total += Number(e.cost)
  }
  return [...months.values()].sort((a, b) => b.at - a.at).map(m => ({ at: m.at, total: m.total, models: [...m.models].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.total - a.total) }))
}

// @ts-check
// Conta do preço dos modelos pagos, usada também pela tela (cloud.mjs depende do Node).

/**
 * Quanto pode custar, ou null quando a lista não deixa saber. Sem o tamanho na lista, vale o mais caro dela.
 * @param {import('./cloud.mjs').Price} price @param {string} size @param {number} times imagens ou segundos @param {number} [photos]
 */
export function costOf(price, size, times, photos = 0) {
  if (!price || (photos && price.photo === null)) return null
  const each = price.each[size.toLowerCase()] ?? price.each[''] ?? Math.max(...Object.values(price.each))
  return Math.max(price.min, each * times + (price.photo ?? 0) * photos)
}

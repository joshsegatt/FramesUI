// O sinal dos arquivos de test/fixtures/sound: silêncio, tons, ruído e o teto, em números inteiros, igual para quem os fez e para o teste.
/** @param {number} count canais @param {number} bits @returns {Int32Array[]} */
export function wave(count, bits) {
  const top = 2 ** (bits - 1) - 1
  let seed = 7
  const noise = () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1
  return Array.from({ length: count }, (_, c) =>
    Int32Array.from({ length: 9000 }, (_, i) => {
      if (i < 1200) return 0
      if (i > 8200) return i % 2 ? top : -top - 1
      return Math.round((Math.sin(i / (9 + c)) * 0.6 + noise() * (i > 5000 ? 0.3 : 0.01)) * top)
    }),
  )
}

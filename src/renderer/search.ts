// Busca do Histórico e dos Favoritos: todas as palavras, em qualquer ordem, sem ligar para acento nem maiúscula.
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function search<T>(list: T[], query: string, textOf: (item: T) => string): T[] {
  const words = plain(query).split(/\s+/).filter(Boolean)
  if (!words.length) return list
  return list.filter(item => {
    const text = plain(textOf(item))
    return words.every(w => text.includes(w))
  })
}

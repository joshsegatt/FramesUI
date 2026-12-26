// Busca do Histórico e dos Favoritos: todas as palavras, em qualquer ordem, sem ligar para acento nem maiúscula.
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export type Kind = 'all' | 'image' | 'video' | 'animation' | 'edited' | 'audio'
export type When = 'all' | 'today' | 'week' | 'month'
type Item = { kind?: string; tool?: string; at: number }

/** Tipo e data do Histórico. Hoje é desde a meia-noite daqui; semana e mês, os últimos 7 e 30 dias com o de hoje. */
export function filterEntries<T extends Item>(list: T[], kind: Kind, when: When, now = Date.now()): T[] {
  const day = new Date(now)
  day.setHours(0, 0, 0, 0)
  if (when !== 'today') day.setDate(day.getDate() - (when === 'week' ? 6 : 29))
  const since = day.getTime()
  const fits = (e: T) =>
    kind === 'all' ||
    (kind === 'video' || kind === 'audio' ? e.kind === kind : kind === 'animation' ? e.tool === 'loop' : kind === 'edited' ? !!e.tool && !e.kind && e.tool !== 'loop' && e.tool !== 'cloud' && e.tool !== 'photo' && e.tool !== 'frame' : !e.kind && e.tool !== 'loop')
  return list.filter(e => (when === 'all' || e.at >= since) && fits(e))
}

export function search<T>(list: T[], query: string, textOf: (item: T) => string): T[] {
  const words = plain(query).split(/\s+/).filter(Boolean)
  if (!words.length) return list
  return list.filter(item => {
    const text = plain(textOf(item))
    return words.every(w => text.includes(w))
  })
}

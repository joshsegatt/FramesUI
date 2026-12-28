import { getLang, tr } from '../i18n.mjs'
import type { Entry } from './frames.d.ts'

// Nome de uma miniatura para o leitor de tela: começo do texto e quando foi gerada (várias têm o mesmo texto).
const thumbName = (e: Entry) => {
  const d = new Date(e.at)
  const what = e.prompt.slice(0, 60) || (e.kind === 'video' ? tr('Video') : e.kind === 'audio' ? tr('Audio') : tr('Image'))
  if (!e.at || Number.isNaN(d.getTime())) return what // entrada antiga sem data
  const today = d.toDateString() === new Date().toDateString()
  const time = { hour: '2-digit', minute: '2-digit', second: '2-digit' } as const
  const when = d.toLocaleString(getLang(), today ? time : { day: '2-digit', month: '2-digit', ...time })
  return `${what}, ${today ? tr('today at {0}', when) : when}`
}
// Nomes de uma lista de miniaturas, sem repetidos (imagens do mesmo lote saem no mesmo segundo): a segunda ganha "2", e assim por diante.
export const thumbNames = (list: Entry[]) => {
  const seen = new Map<string, number>()
  return list.map(e => {
    const name = thumbName(e)
    const n = (seen.get(name) ?? 0) + 1
    seen.set(name, n)
    return n > 1 ? `${name}, ${n}` : name
  })
}

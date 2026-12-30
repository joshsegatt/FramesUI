// @ts-check
// Quanto deve demorar: a conta sai só do que este PC já fez com o mesmo modelo (o Histórico), nunca de uma tabela. Sem ao menos dois
// resultados parecidos, não há número. Puro.

/** @typedef {import('./history.mjs').Entry} Entry */
/** O que vai ser pedido. pixels 0: o tamanho vem do último resultado no mesmo formato. @typedef {{ key: string, format?: string, pixels: number, steps?: number, count?: number, duration?: number }} Ask */

/** Com que fluxo ou modelo um pedido guardado foi feito. @param {any} params */
export const paceKey = params => (params?.request ? `${params.kind}:${params.request.template || params.request.model || ''}` : '')

const FEW = 2
const MANY = 6
/** Pedido com muito mais ou muito menos trabalho não serve de medida: abrir o modelo pesa diferente. */
const NEAR = 2.5

/** Segundos, ou null sem medida. @param {readonly Entry[]} history do mais novo ao mais antigo @param {Ask} ask */
export function expectedSeconds(history, ask) {
  /** @type {{ entry: Entry, count: number }[]} */
  const past = []
  for (const e of history) {
    if (e.tool || !(e.seconds > 0) || paceKey(e.params) !== ask.key) continue
    const last = past.at(-1)
    if (last && last.entry.at - e.at < 1000 && last.entry.seed === e.seed && last.entry.seconds === e.seconds) last.count++ // as imagens de um pedido só dividem o tempo
    else if (past.length < 30) past.push({ entry: e, count: 1 })
    else break
  }
  const formatOf = (/** @type {Entry} */ e) => /** @type {any} */ (e.params)?.request?.format
  const same = past.find(p => formatOf(p.entry) === ask.format)?.entry
  const pixels = ask.pixels || (same ? same.width * same.height : 0)
  if (!pixels) return null
  const want = pixels * (ask.count ?? 1) * (ask.steps || 1) * (ask.duration || 1)
  const times = past
    .map(({ entry: e, count }) => ({ seconds: e.seconds, work: e.width * e.height * count * (ask.steps ? e.steps || 1 : 1) * (ask.duration ? e.duration || 1 : 1) }))
    .filter(p => p.work > 0 && want / p.work <= NEAR && p.work / want <= NEAR)
    .slice(0, MANY)
    .map(p => (p.seconds * want) / p.work)
    .sort((a, b) => a - b)
  if (times.length < FEW) return null
  const mid = times.length / 2
  return Math.max(1, Math.round((times[Math.floor(mid)] + times[Math.ceil(mid) - 1]) / 2))
}

/** Quem filma cada studio neste PC, como o Histórico escreve. */
const CAMERAS = { cinema: ['FastPAN2', 'Wan 2.2 5B'], ad: ['FastPAN2', 'Wan 2.2 5B'], anime: ['Wan 2.2 14B', 'Wan 2.2 5B'], drama: ['LTX-2.3'], clip: ['LTX-2.3'] }
/** Entre o rascunho (0,4 MP) e o vídeo inteiro (0,9 MP). */
const SMALL = 640_000
/**
 * Quanto deve demorar filmar planos do Studio, pelo meio dos últimos feitos com o modelo mais recente dele; null sem ao menos dois.
 * @param {readonly Entry[]} history do mais novo ao mais antigo @param {{ studio?: import('./studios.mjs').StudioKind, draft: boolean, duration: number }} ask duration: a soma dos planos
 */
export function filmingSeconds(history, { studio = 'cinema', draft, duration }) {
  const sized = studio === 'cinema' || studio === 'ad'
  const shots = history.filter(e => e.director && Number.isInteger(e.shot) && e.kind === 'video' && !e.tool && e.seconds > 0 && Number(e.duration) > 0 && CAMERAS[studio].includes(e.model) && (!sized || e.width * e.height < SMALL === draft))
  const rates = shots.filter(e => e.model === shots[0].model).slice(0, MANY).map(e => e.seconds / Number(e.duration)).sort((a, b) => a - b)
  if (rates.length < FEW) return null
  const mid = rates.length / 2
  return Math.max(1, Math.round((duration * (rates[Math.floor(mid)] + rates[Math.ceil(mid) - 1])) / 2))
}

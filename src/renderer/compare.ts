// Comparar modelos: o mesmo pedido em vários modelos instalados, com a mesma seed, um depois do outro, e os resultados lado a lado.
// Cada modelo é um pedido normal da fila (handleCreate, na ordem do clique); aqui fica só o que é puro: quem pode entrar,
// a seed comum e o estado de cada quadro da grade.
import type { Entry, ImageModel } from './frames.d.ts'
import type { Run } from './queue.ts'

/** Modelos numa comparação, contando o escolhido no painel. */
export const MAX_COMPARE = 4

/** Valor do seletor de modelo: fluxo pronto com o prefixo, ou o nome do checkpoint. */
export const TPL = 'tpl:'

/** Modelos de imagem que já estão no PC, no valor do seletor (os mesmos do grupo "Neste computador"). */
export const installedModels = (templates: ImageModel[], checkpoints: string[]): string[] => [
  ...templates.filter(t => !t.missing).map(t => TPL + t.name),
  ...checkpoints,
]

/**
 * Liga ou desliga um modelo na comparação. O do painel não entra (já é o primeiro) e passar do limite não faz nada.
 * @returns a lista nova, na ordem em que foram escolhidos
 */
export function toggleRival(rivals: string[], value: string, current: string): string[] {
  if (value === current) return rivals
  if (rivals.includes(value)) return rivals.filter(r => r !== value)
  return rivals.length + 1 >= MAX_COMPARE ? rivals : [...rivals, value]
}

/** Os que continuam valendo: instalados e diferentes do modelo do painel (que pode ter mudado depois da escolha). */
export const liveRivals = (rivals: string[], installed: string[], current: string): string[] =>
  rivals.filter(r => r !== current && installed.includes(r)).slice(0, MAX_COMPARE - 1)

/** Seed comum: a digitada ou uma sorteada agora, a mesma para todos (sem ela, a diferença seria do acaso). */
export const sharedSeed = (typed: string, random = Math.random): number => (typed === '' ? Math.floor(random() * 2 ** 32) : Number(typed))

export interface Slot {
  /** Valor do seletor de modelo. */
  model: string
  run: string
  entry?: Entry
  error?: string
}

export type Cell =
  | { kind: 'done'; entry: Entry }
  | { kind: 'failed'; message: string }
  | { kind: 'running'; done: number; total: number; preview: string }
  | { kind: 'waiting' }
  | { kind: 'gone' }

/**
 * O que mostrar num quadro: o resultado, o erro, o andamento (se o motor já começou este) ou a espera na fila. Com o histórico, o
 * resultado é o registro de agora (favoritado depois, por exemplo), e o que foi para a Lixeira sai do quadro.
 */
export function cellOf(slot: Slot, runs: Run[], history?: Entry[]): Cell {
  if (slot.entry) {
    if (!history) return { kind: 'done', entry: slot.entry }
    const now = history.find(h => h.file === slot.entry!.file)
    return now ? { kind: 'done', entry: now } : { kind: 'gone' }
  }
  if (slot.error !== undefined) return { kind: 'failed', message: slot.error }
  const run = runs.find(r => r.id === slot.run)
  if (run?.started) return { kind: 'running', done: run.progress?.done ?? 0, total: run.progress?.total ?? 0, preview: run.preview }
  return { kind: 'waiting' }
}

/** A comparação terminou quando nenhum quadro espera mais (com erro também conta: o resto já pode ser visto). */
export const settled = (slots: Slot[]): boolean => slots.every(s => s.entry || s.error !== undefined)

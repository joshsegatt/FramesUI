// Fila das abas Imagem e Vídeo: os pedidos que ainda não terminaram, na ordem em que o motor vai rodar.
import type { RunEvent } from './frames.d.ts'

export interface Run {
  id: string
  /** Aba onde o resultado aparece. */
  view: 'image' | 'video'
  label: string
  /** Hora em que o motor começou este pedido (null: esperando a vez). */
  started: number | null
  progress: { done: number; total: number } | null
  preview: string
  /** Ferramenta ("Ampliando"): mostra a imagem de origem, sem contar passos. */
  tool?: string
}

export const newRun = (id: string, view: Run['view'], label: string, tool?: { title: string; image: string }): Run => ({
  id,
  view,
  label,
  started: null,
  progress: null,
  preview: tool?.image ?? '',
  tool: tool?.title,
})

/** Andamento que o motor mandou para um pedido; os outros ficam como estão. */
export const onRunEvent = (runs: Run[], ev: RunEvent, now = Date.now()): Run[] =>
  runs.map(r =>
    r.id !== ev.run
      ? r
      : ev.type === 'start' || r.tool
        ? { ...r, started: r.started ?? now }
        : ev.type === 'progress'
          ? { ...r, started: r.started ?? now, progress: { done: ev.done, total: ev.total } }
          : { ...r, preview: ev.src },
  )

/**
 * Situação de um pedido, em poucas palavras.
 * @param flow execuções da aba Fluxo no motor: podem estar na frente do primeiro da fila
 */
export function runState(runs: Run[], run: Run, engine: 'on' | 'waking' | 'asleep', flow: number): { title: string; detail: string } {
  if (run.tool && run.started) return { title: run.tool, detail: '' }
  if (run.progress) return { title: `${run.progress.done} / ${run.progress.total}`, detail: 'passos' }
  const ahead = runs.findIndex(r => r.id === run.id)
  if (ahead > 0) return { title: 'Na fila', detail: ahead === 1 ? 'Começa quando a geração da frente terminar' : `Começa depois de ${ahead} gerações` }
  if (engine !== 'on') return { title: 'Acordando o motor', detail: 'Ele dormia para liberar a memória' }
  if (!run.started && flow > 0) return { title: 'Na fila', detail: 'Começa quando a aba Fluxo terminar' }
  return { title: 'Carregando o modelo', detail: 'A primeira geração demora mais' }
}

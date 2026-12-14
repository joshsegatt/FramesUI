// Fila das abas Imagem e Vídeo: os pedidos que ainda não terminaram, na ordem em que o motor vai rodar.
import { tr, trn } from '../i18n.mjs'
import type { RunEvent } from './frames.d.ts'

export interface Run {
  id: string
  /** Aba onde o resultado aparece. */
  view: 'image' | 'video'
  label: string
  /** Hora em que o motor começou este pedido (null: esperando a vez). */
  started: number | null
  /** Passando o texto para o inglês, antes de começar. */
  translating?: boolean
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
      : ev.type === 'translating'
        ? { ...r, translating: true }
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
  if (run.progress) return { title: `${run.progress.done} / ${run.progress.total}`, detail: tr('steps') }
  const ahead = runs.findIndex(r => r.id === run.id)
  if (ahead > 0) return { title: tr('Queued'), detail: trn(ahead, 'Starts when the generation ahead finishes', 'Starts after {0} generations') }
  if (run.translating && !run.started) return { title: tr('Translating to English'), detail: tr('On your computer, before generating') }
  if (engine !== 'on') return { title: tr('Waking the engine'), detail: tr('It was asleep to free memory') }
  if (!run.started && flow > 0) return { title: tr('Queued'), detail: tr('Starts when the Workflow tab finishes') }
  return { title: tr('Loading the model'), detail: tr('The first generation takes longer') }
}

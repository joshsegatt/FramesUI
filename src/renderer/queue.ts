// Fila das abas Imagem e Vídeo: os pedidos que ainda não terminaram, na ordem em que o motor vai rodar.
import { msg, tr, trn } from '../i18n.mjs'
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
  /** O texto está sendo reescrito (Melhorar o pedido), não só traduzido. */
  improving?: boolean
  /** O modelo de visão está lendo o resultado (modo Texto do Editar). */
  checking?: boolean
  /** ... comparando as opções do Melhor resultado. */
  choosing?: boolean
  progress: { done: number; total: number } | null
  /** Onde está, em STAGES: 0 preparando, 1 carregando o modelo, 2 criando, 3 finalizando. */
  stage: number
  preview: string
  /** Ferramenta ("Ampliando"): mostra a imagem de origem, sem contar passos. */
  tool?: string
}

export const STAGES = [msg('Prepare'), msg('Load'), msg('Create'), msg('Finish')]

export const newRun = (id: string, view: Run['view'], label: string, tool?: { title: string; image: string }): Run => ({
  id,
  view,
  label,
  started: null,
  progress: null,
  stage: 0,
  preview: tool?.image ?? '',
  tool: tool?.title,
})

/** Andamento que o motor mandou para um pedido; os outros ficam como estão. */
export const onRunEvent = (runs: Run[], ev: RunEvent, now = Date.now()): Run[] =>
  runs.map(r =>
    r.id !== ev.run
      ? r
      : ev.type === 'translating'
        ? { ...r, translating: true, improving: !!ev.improve }
        : ev.type === 'checking'
          ? { ...r, started: r.started ?? now, checking: true, choosing: !!ev.best }
        : ev.type === 'start' || r.tool
          ? { ...r, started: r.started ?? now, checking: false }
          : ev.type === 'progress'
            ? { ...r, started: r.started ?? now, stage: 2, progress: { done: ev.done, total: ev.total } }
            : ev.type === 'stage'
              ? // Fluxo com dois amostradores passa por "carregar" de novo: a etapa não anda para trás.
                { ...r, started: r.started ?? now, stage: Math.max(r.stage, ev.stage === 'load' ? 1 : 3) }
              : { ...r, preview: ev.src },
  )

/**
 * Situação de um pedido, em poucas palavras.
 * @param flow execuções da aba Fluxo no motor: podem estar na frente do primeiro da fila
 */
export function runState(runs: Run[], run: Run, engine: 'on' | 'waking' | 'asleep', flow: number): { title: string; detail: string } {
  // O modo Texto do Editar: o modelo de visão lê o que saiu antes de aceitar (e pede outra tentativa se a grafia não bate).
  if (run.checking && run.choosing) return { title: tr('Choosing the best option'), detail: tr('A vision model compares the options with your prompt') }
  if (run.checking) return { title: tr('Checking the result'), detail: tr('A vision model reads what came out') }
  if (run.tool && run.started) return { title: run.tool, detail: '' }
  if (run.stage === 3) return { title: tr('Finishing'), detail: tr('Turning the result into an image or video') }
  if (run.progress) return { title: `${run.progress.done} / ${run.progress.total}`, detail: tr('steps') }
  const ahead = runs.findIndex(r => r.id === run.id)
  if (ahead > 0) return { title: tr('Queued'), detail: trn(ahead, 'Starts when the generation ahead finishes', 'Starts after {0} generations') }
  if (run.translating && !run.started) return { title: run.improving ? tr('Improving the prompt') : tr('Translating to English'), detail: tr('On your computer, before generating') }
  if (engine !== 'on') return { title: tr('Waking the engine'), detail: tr('It was asleep to free memory') }
  if (!run.started && flow > 0) return { title: tr('Queued'), detail: tr('Starts when the Workflow tab finishes') }
  if (run.stage === 0 && run.started) return { title: tr('Preparing'), detail: tr('Opening the files and reading your description') }
  return { title: tr('Loading the model'), detail: tr('The first generation takes longer') }
}

/**
 * Abas em que a pessoa abriu outro resultado: ali o palco não acompanha a geração. Cada aba tem a sua (abrir um vídeo antigo não
 * pode soltar a imagem escolhida, e entrar um vídeo na fila não pode tirar a proteção da aba Imagem).
 */
export type Away = Record<Run['view'], boolean>
export const NO_AWAY: Away = { image: false, video: false }
/** Abriu outro resultado nesta aba. */
export const awayFrom = (a: Away, tab: Run['view']): Away => (a[tab] ? a : { ...a, [tab]: true })
/** Voltou a acompanhar a geração desta aba (pediu outra, ou clicou nela na fila). */
export const backTo = (a: Away, tab: Run['view']): Away => (a[tab] ? { ...a, [tab]: false } : a)

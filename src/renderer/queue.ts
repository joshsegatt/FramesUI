// Fila das abas Imagem e Vídeo: os pedidos que ainda não terminaram, na ordem em que o motor vai rodar.
import { msg, tr, trn } from '../i18n.mjs'
import type { Phase, RunEvent } from './frames.d.ts'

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
  /** ... olhando a foto e o vídeo, antes de gerar (trocar a pessoa). */
  before?: boolean
  progress: { done: number; total: number } | null
  /** O que o nó rodando agora faz, em palavras (último nó com etapa conhecida). */
  doing?: Phase
  /** Nós que o motor já terminou, dos que ele vai rodar: a barra do total. */
  nodes?: { done: number; total: number }
  /** Onde está, em STAGES: 0 preparando, 1 carregando o modelo, 2 criando, 3 finalizando. */
  stage: number
  preview: string
  /** Ferramenta ("Ampliando"): mostra a imagem de origem, sem contar passos. */
  tool?: string
}

export const STAGES = [msg('Prepare'), msg('Load'), msg('Create'), msg('Finish')]

/** A etapa em palavras, pelo nó que o motor roda (no fim e no começo; no meio, a tela conta os passos). */
const FINISHING: Partial<Record<string, string>> = { decode: msg('Decoding'), upscale: msg('Upscaling'), video: msg('Building the video'), save: msg('Saving') }
const PREPARING: Partial<Record<string, string>> = { load: msg('Opening the model files'), read: msg('Reading your description'), see: msg('Reading your image') }

/** Quanto do pedido já foi, de 0 a 1: os nós terminados mais a parte do nó rodando (os passos). null: o motor ainda não disse. */
export function runShare(run: Run): { total: number; now: number } | null {
  if (!run.nodes || run.nodes.total <= 0) return null
  const now = run.stage === 2 && run.progress && run.progress.total > 0 ? Math.min(1, run.progress.done / run.progress.total) : 0
  return { total: Math.min(1, (run.nodes.done + now) / run.nodes.total), now }
}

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
          ? { ...r, started: r.started ?? now, checking: true, choosing: !!ev.best, before: !!ev.before }
        : ev.type === 'node'
          ? { ...r, started: r.started ?? now, nodes: { done: ev.done, total: ev.total }, doing: ev.doing ?? r.doing }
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
  if (run.checking && run.before) return { title: tr('Checking who appears'), detail: tr('A vision model looks at the photo and at the video') }
  if (run.checking) return { title: tr('Checking the result'), detail: tr('A vision model reads what came out') }
  if (run.tool && run.started) return { title: run.tool, detail: '' }
  if (run.stage === 3) return { title: tr(FINISHING[run.doing ?? ''] ?? msg('Finishing')), detail: tr('Turning the result into an image or video') }
  if (run.progress) return { title: `${run.progress.done} / ${run.progress.total}`, detail: tr('steps') }
  const ahead = runs.findIndex(r => r.id === run.id)
  if (ahead > 0) return { title: tr('Queued'), detail: trn(ahead, 'Starts when the generation ahead finishes', 'Starts after {0} generations') }
  if (run.translating && !run.started) return { title: run.improving ? tr('Improving the prompt') : tr('Translating to English'), detail: tr('On your computer, before generating') }
  if (engine !== 'on') return { title: tr('Waking the engine'), detail: tr('It was asleep to free memory') }
  if (!run.started && flow > 0) return { title: tr('Queued'), detail: tr('Starts when the Workflow tab finishes') }
  if (run.stage === 0 && run.started) return { title: tr(PREPARING[run.doing ?? ''] ?? msg('Preparing')), detail: tr('Opening the files and reading your description') }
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

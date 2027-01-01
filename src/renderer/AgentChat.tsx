// FramesUI Agent na tela, no molde dos agentes de código: cada mensagem do agente é um registro do que ele fez (olhou a imagem,
// consultou a Wikipédia, corrigiu o plano), a resposta chega escrita ao vivo, o plano é uma lista de tarefas que anda com a fila
// (andamento e prévia de cada passo) e, no fim, ele olha o resultado, diz como ficou e sugere o próximo passo.
// Nada roda antes de a pessoa confirmar (ou de ligar "Rodar sem perguntar"). A conversa mora no App: trocar de página não apaga.
import {
  ArrowBendDownRightIcon,
  ArrowDownIcon,
  ArrowClockwiseIcon,
  ArrowCounterClockwiseIcon,
  ArrowSquareOutIcon,
  BookmarkSimpleIcon,
  CardsIcon,
  ChatsIcon,
  FolderOpenIcon,
  GifIcon,
  HandPointingIcon,
  MapPinIcon,
  SelectionBackgroundIcon,
  TextAaIcon,
  TrashIcon,
  ArrowsOutSimpleIcon,
  ArrowUpIcon,
  ArrowUpRightIcon,
  BookOpenTextIcon,
  CaretDownIcon,
  CheckIcon,
  CheckSquareOffsetIcon,
  EyeIcon,
  FilmSlateIcon,
  FilmStripIcon,
  FrameCornersIcon,
  GlobeHemisphereWestIcon,
  ImageSquareIcon,
  PencilSimpleIcon,
  PlayIcon,
  PlusIcon,
  QuestionIcon,
  ScissorsIcon,
  SealCheckIcon,
  SlidersHorizontalIcon,
  SquaresFourIcon,
  StopIcon,
  SunHorizonIcon,
  UserFocusIcon,
  VideoCameraIcon,
  WarningCircleIcon,
  WrenchIcon,
  XIcon,
  type Icon,
} from '@phosphor-icons/react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { CopyButton, Reply, spent, StepDetail, WorkLog } from './AgentParts'
import { FilmCard, filmTalks, onTheWay, type FilmTalk } from './AgentFilm'
import { docNow, loadFilm, mk, stopFilm, subscribe, workNow } from './film'
import { Thumb } from './Gallery'
import { plainText } from './richtext.mjs'
import { Cue, CueFace, type CueMood } from './cue/Cue'
// O Cue em 3D (three.js) só carrega quando a tela vazia do Agente aparece: o resto do app não paga o peso dele.
// O quadro traz o React Flow: só vem quando a conversa tem um filme.
const Board = lazy(() => import('./Board').then(m => ({ default: m.Board })))
import portrait from './assets/styles/editorial.jpg'
import scene from './assets/styles/cinema.jpg'
import house from './assets/styles/casa.jpg'
import { formatLabel, lightLabel } from './Retouch'
import { confirmDelete } from './Confirm'
import { gbs } from './fit'
import { newRun, STAGES, type Run } from './queue'
import { useCrew } from './StudioSet'
import { GetModel, TEXT_MODEL_TEXT, useTextModels } from './TextModels'
import { getLang, msg, num, tr, trn } from '../i18n.mjs'
import { maybeFilm } from '../engine/filmchat.mjs'
import { pieceIn, wholeFilm } from '../engine/filmchange.mjs'
import { dropStep, MAX_MEMORY, MAX_PINS, TOOLS } from '../engine/agent.mjs'
import type { AgentChatInfo, AgentInfo, AgentLive, AgentPin, AgentPlan, AgentReview, AgentStep, AgentTool, EditInfo, Entry, ExpandFormat, FilmDoc, FilmPiece } from './frames.d.ts'
import { clipDue } from '../engine/director.mjs'

/** Uma linha do registro do agente: o que ele fez enquanto pensava ou rodava. */
export interface AgentActivityRow {
  kind: 'look' | 'lookup' | 'repair' | 'pick' | 'review' | 'remember' | 'check'
  state: 'run' | 'done' | 'fail'
  text: string
  url?: string | null
}

export interface AgentTurn {
  id: string
  role: 'person' | 'agent'
  text: string
  /** O pedido da pessoa a que esta mensagem responde (para conferir o resultado). */
  request?: string
  plan?: AgentPlan
  /** Um filme conduzido pela conversa (AgentFilm.tsx), no lugar do plano. */
  film?: FilmTalk
  /** thinking: pensando; ready: plano esperando a pessoa; running/done/stopped/error: rodando o plano. queued: mensagem da pessoa na vez. */
  state?: 'thinking' | 'ready' | 'running' | 'done' | 'stopped' | 'error' | 'queued'
  /** Passos que o modelo já escreveu, enquanto escreve. */
  draft?: AgentStep[]
  activity?: AgentActivityRow[]
  /** Resultado de cada passo, na ordem (null: ainda não rodou). */
  results?: (Entry[] | null)[]
  /** Pedido na fila de cada passo, enquanto roda. */
  runIds?: (string | null)[]
  /** A imagem escolhida entre várias de um passo (índice), para o passo seguinte. */
  picked?: (number | null)[]
  /** Passo rodando agora. */
  at?: number
  /** Conferência do resultado: o texto ao vivo e, no fim, a resposta inteira. */
  reviewing?: boolean
  reviewText?: string
  review?: AgentReview | null
  error?: string
  /** O passo que falhou (para tentar de novo dali). */
  failedAt?: number
  /** Já tentou de novo sozinho depois de uma conferência que reprovou (com "rodar sem perguntar"): só uma vez por pedido. */
  retried?: boolean
  /** Pedido feito com "rodar sem perguntar" ligado: só esses tentam de novo sozinhos. */
  auto?: boolean
  /** Esperando a pessoa escolher, entre as imagens de um passo (from), a que segue para o passo step. */
  choosing?: { step: number; from: number }
  /** Quando começou a pensar (para o tempo na tela). */
  since?: number
  /** Quando começou a rodar (ou a conferir), e quanto já trabalhou neste pedido, sem a espera pelo clique. */
  runSince?: number
  ms?: number
  /** Na vez: a peça do quadro que estava escolhida quando a pessoa escreveu. */
  piece?: string
}

/** O quadro ao lado da conversa: aberto quando há um filme, até a pessoa o esconder. */
const BOARD = 'frames-agent-board'
/** A peça do quadro ("shot1", "c1", "p1") como a mudança em palavras a entende. */
const pieceOf = (id: string): FilmPiece => (id.startsWith('shot') ? { kind: 'shot', shot: Number(id.slice(4)) } : { kind: id.startsWith('p') ? 'places' : 'cast', id })
const AUTO = 'frames-agent-auto'
/** Letras num pedido, no máximo: o que o modelo recebe. */
const MAX_WORDS = 2000
/** Mensagens na vez, no máximo. */
const MAX_QUEUED = 5
/** O que estava escrito no campo: trocar de página não apaga. */
let draft = ''
/** Com "rodar sem perguntar", o pedido que não saiu e vai ser tentado de novo sozinho: as mensagens na vez esperam por ele. */
const willRetry = (t: AgentTurn | undefined, auto: boolean) => auto && t?.role === 'agent' && !!t.auto && !t.retried && !!t.review && !t.review.ok && !!t.review.fix
/**
 * Cada ferramenta com o seu ícone (os mesmos do resto do app) e a família da cor: criar (azul), mudar (verde-água), acabamento (areia).
 * As cores existem só aqui, no Agente: dizem de relance o que cada passo faz. O laranja continua sendo o estado (rodando, pronto).
 */
const TOOL_LOOK: Record<AgentTool, { icon: Icon; family: 'create' | 'change' | 'finish' }> = {
  image: { icon: ImageSquareIcon, family: 'create' },
  video: { icon: FilmStripIcon, family: 'create' },
  ref: { icon: UserFocusIcon, family: 'create' },
  edit: { icon: PencilSimpleIcon, family: 'change' },
  expand: { icon: FrameCornersIcon, family: 'change' },
  relight: { icon: SunHorizonIcon, family: 'change' },
  upscale: { icon: ArrowsOutSimpleIcon, family: 'finish' },
  cutout: { icon: ScissorsIcon, family: 'finish' },
  text: { icon: TextAaIcon, family: 'change' },
  backdrop: { icon: SelectionBackgroundIcon, family: 'change' },
  loop: { icon: GifIcon, family: 'finish' },
  back: { icon: ArrowCounterClockwiseIcon, family: 'change' },
  carousel: { icon: CardsIcon, family: 'create' },
}
/** Passos que mudam uma imagem e podem sair errados: com "rodar sem perguntar", o agente confere cada um antes de seguir. */
const CHECKED: AgentTool[] = ['edit', 'text', 'backdrop', 'relight', 'expand', 'ref']
/** O que o agente faz enquanto pensa: família neutra. */
const THINK_ICON: Record<AgentActivityRow['kind'], Icon> = { look: EyeIcon, lookup: BookOpenTextIcon, repair: WrenchIcon, pick: CheckSquareOffsetIcon, review: SealCheckIcon, remember: BookmarkSimpleIcon, check: SealCheckIcon }

/** O nome do agente na tela. Nome próprio: não se traduz. */
const NAME = 'Cue'

/**
 * Começo sem imagem aberta: três cartões com imagem feita no próprio motor (origem em assets/styles/origem.json). Os dois primeiros
 * mandam o pedido; "Editar uma imagem" abre a escolha da imagem (Anexar), porque editar precisa de uma.
 */
const STARTS: { label: string; text: string | null; img: string; icon: Icon }[] = [
  { label: msg('Create a portrait'), text: msg('A portrait of a woman with short platinum hair, 4 options'), img: portrait, icon: ImageSquareIcon },
  { label: msg('Animate a scene'), text: msg('A silver coupe on a coastal road at sunset, as a video'), img: scene, icon: VideoCameraIcon },
  { label: msg('Edit an image'), text: null, img: house, icon: SlidersHorizontalIcon },
]
/** Com uma imagem aberta: pedidos sobre ela. */
const SUGGESTIONS: { text: string; tool: AgentTool | null }[] = [
  { text: msg('Make it night, then upscale 2x'), tool: 'relight' },
  { text: msg('Make it vertical and remove the background'), tool: 'expand' },
  { text: msg('What is in this image?'), tool: null },
]

/** O Cue de cada mensagem: pensa, trabalha, comemora ou pede desculpa com o estado dela. */
function turnMood(t: AgentTurn, last: boolean, listening: boolean, asleep: boolean): CueMood {
  if (t.state === 'thinking' || t.reviewing) return 'thinking'
  if (t.state === 'running') return t.choosing ? 'idle' : 'working'
  if (last && listening) return 'listening'
  if (t.state === 'error' || (t.review && !t.review.ok)) return 'sorry'
  if (t.state === 'done') return 'happy'
  return last && asleep ? 'asleep' : 'idle'
}

/** O quadrado colorido da ferramenta, com o selo do estado embaixo à direita (rodando: um arco laranja em volta). */
function ToolTile({ tool, state, label, small }: { tool: AgentTool | null; state?: 'wait' | 'run' | 'done' | 'fail'; label?: string; small?: boolean }) {
  const look = tool ? TOOL_LOOK[tool] : null
  const Glyph = look?.icon ?? QuestionIcon
  return (
    <span className="agent-tool" data-family={look?.family ?? 'think'} data-state={state} data-small={small || undefined} title={label} aria-hidden="true">
      <Glyph size={small ? 12 : 14} weight="duotone" />
      {state === 'done' && (
        <i className="agent-badge">
          <CheckIcon size={8} weight="bold" />
        </i>
      )}
      {state === 'fail' && (
        <i className="agent-badge" data-fail="">
          <XIcon size={8} weight="bold" />
        </i>
      )}
    </span>
  )
}

/** O passo para gente: o que faz e de onde parte. */
export function stepText(step: AgentStep, withSource = true): string {
  const what =
    step.tool === 'image'
      ? (step.count ?? 1) > 1
        ? tr('Generate {0} images', step.count ?? 1)
        : tr('Generate an image')
      : step.tool === 'video'
        ? tr('Make a {0} s video', step.seconds ?? 4)
        : step.tool === 'edit'
          ? tr('Edit: {0}', step.change ?? '')
          : step.tool === 'upscale'
            ? tr('Upscale {0}x', step.factor ?? 2)
            : step.tool === 'cutout'
              ? tr('Remove background')
              : step.tool === 'expand'
                ? tr('Expand: {0}', formatLabel((step.format ?? 'more') as ExpandFormat))
                : step.tool === 'relight'
                  ? tr('Relight: {0}', step.light ? lightLabel(step.light) : (step.text ?? ''))
                  : step.tool === 'text'
                    ? tr('Write “{0}”', step.words ?? '')
                    : step.tool === 'backdrop'
                      ? step.scene
                        ? tr('New background: {0}', step.scene)
                        : step.blur
                          ? tr('Blur the background')
                          : tr('New background: {0}', step.color ?? '#ffffff')
                      : step.tool === 'loop'
                        ? step.format === 'webp'
                          ? tr('Make an animated WebP')
                          : tr('Make a GIF')
                        : step.tool === 'back'
                          ? step.to === 'original'
                            ? tr('Back to the original')
                            : tr('Back to the previous version')
                          : step.tool === 'carousel'
                            ? tr('Carousel: {0}', step.brief ?? '')
                            : step.kind === 'product'
                              ? tr('New image with this product')
                              : step.kind === 'style'
                                ? tr('New image in this style')
                                : tr('New image with this character')
  if (!withSource) return what
  const from =
    step.from === 'open'
      ? tr('from the open image')
      : typeof step.from === 'number'
        ? tr('from step {0}', step.from)
        : typeof step.from === 'string' && /^r\d$/.test(step.from)
          ? tr('from earlier result {0}', step.from.slice(1))
          : ''
  return from ? `${what} · ${from}` : what
}

/**
 * O que o agente fez, para a memória da conversa: a resposta, cada passo com a descrição que usou (em inglês, a que foi ao modelo
 * de imagem) e como ficou. "Agora em aquarela" precisa saber de que era a imagem.
 */
function memoryOf(t: AgentTurn): string {
  if (t.film) return `${plainText(t.text)} (Short film: ${t.film.request})`.trim().slice(0, 800)
  // Só os prompts que geraram (edição e luz já estão no texto do passo); tudo em até 800 caracteres, o que o modelo recebe.
  const steps = (t.plan?.steps ?? []).map(s => (s.prompt ? `${stepText(s, false)}: ${s.prompt.slice(0, 300)}` : stepText(s, false)))
  const ran = t.state === 'done' ? '' : t.state === 'ready' ? ' (not run yet)' : t.state === 'stopped' || t.state === 'error' ? ' (did not finish)' : ''
  return [plainText(t.text).slice(0, 400), steps.length ? `(${steps.join('; ')})${ran}` : '', t.review ? `Result: ${t.review.reply.slice(0, 200)}` : ''].filter(Boolean).join(' ').slice(0, 800)
}

/** Ícone da linha do registro: gira enquanto roda, vira visto ou alerta no fim. */
function ActivityIcon({ row }: { row: AgentActivityRow }) {
  const Glyph = row.state === 'fail' ? WarningCircleIcon : THINK_ICON[row.kind]
  return (
    <span className="agent-tool" data-family="think" data-state={row.state} data-small="" aria-hidden="true">
      <Glyph size={12} weight={row.state === 'fail' ? 'bold' : 'duotone'} />
    </span>
  )
}

/** Marcador do passo na lista: número em espera, giro rodando, visto pronto, alerta com erro. */
function StepMark({ n, state, tool }: { n: number; state: 'wait' | 'run' | 'done' | 'fail'; tool: AgentTool }) {
  return (
    <span className="agent-mark" data-state={state}>
      <ToolTile tool={tool} state={state} />
      <span className="sr-only">{tr('Step {0}', num(n))}</span>
    </span>
  )
}

interface Props {
  turns: AgentTurn[]
  setTurns: Dispatch<SetStateAction<AgentTurn[]>>
  /** A imagem em que o agente trabalha ("open" no plano). */
  open: Entry | null
  setOpen: (e: Entry | null) => void
  /** O modelo escolhido na aba Imagem: as imagens novas saem dele. */
  prefs: { template: string | null; model: string }
  /** A fila: o andamento e a prévia de cada passo. */
  runs: Run[]
  enqueue: (run: Run) => void
  leave: (id: string) => void
  onResults: (entries: Entry[]) => void
  onShow: (e: Entry) => void
  /** Desfazer pela conversa: a versão anterior ou a original da imagem aberta (null: não há). */
  /** Voltar a uma versão a partir da imagem em que o plano está agora (from) e com o que ele já fez (made: ainda não está no histórico da tela). */
  goBack: (to: 'previous' | 'original', from: Entry | null, made: Entry[]) => Entry | null
  /** Abre o Carrossel com o tema. */
  openCarousel: (brief: string, slides?: number) => void
  /** O que a pessoa pediu para o agente lembrar. */
  memory: string[]
  setMemory: Dispatch<SetStateAction<string[]>>
  /** Conversas guardadas: a lista, abrir uma, começar outra e apagar. */
  chats: AgentChatInfo[]
  onOpenChat: (id: string) => void
  onNewChat: () => void
  /** 'all': todas. */
  onDeleteChat: (id: string) => Promise<void>
  /** A conversa aberta agora. */
  chatId: string
  setError: (text: string) => void
  /** O motor dormindo (memória livre): o Cue dorme junto. */
  asleep?: boolean
  /** Histórico do App (do mais novo): Anexar mostra os 12 mais novos sem pedir tudo de novo. */
  history?: Entry[]
  /** Foto do PC para o agente trabalhar nela: entra no Histórico e fica aberta aqui. */
  onPhoto: (file: File) => void
  /** A foto que acabou de chegar: na tela vazia, o Cue a come. */
  snack?: { url: string; at: number } | null
  /** O Histórico de agora, também com esta página fechada: um filme leva minutos. */
  historyNow: () => Entry[]
  /** O modelo do elenco e do storyboard. */
  klein: EditInfo | null
  /** Baixar o FLUX.2 Klein: o botão com o tamanho ou, baixando, o andamento. */
  getKlein: (className?: string) => ReactNode
  /** Abre o filme na mesa do Studio, e a página onde a conta do OpenRouter é ligada. */
  onStudio: (doc: FilmDoc) => void
  onCloud: () => void
}

const boardSrc = (file: string) => `frames://output/${encodeURIComponent(file)}`
const LOW = [[matchMedia('(max-height: 720px)'), 130], [matchMedia('(max-height: 780px)'), 200]] as const
const watchLow = (changed: () => void) => {
  for (const [m] of LOW) m.addEventListener('change', changed)
  return () => LOW.forEach(([m]) => m.removeEventListener('change', changed))
}
const glide = (el: HTMLElement) => el.scrollTo({ top: el.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })

/** Planos que a pessoa mandou parar no meio. Fora do componente: a página fecha quando a pessoa abre um resultado e o plano segue. */
const stopped = new Set<string>()
/** Planos esperando a pessoa escolher uma imagem para o passo seguinte: o número escolhido, 'agent' (o agente escolhe) ou 'stop'. */
const choosers = new Map<string, (choice: number | 'agent' | 'stop') => void>()

/**
 * O que o agente faz enquanto pensa (texto ao vivo, a imagem que ele olha, a consulta), aplicado à conversa. Quem assina é o App,
 * que guarda a conversa: com a página Agente fechada no meio, nada se perde.
 */
export function liveTurns(all: AgentTurn[], ev: AgentLive): AgentTurn[] {
  return all.map(t => {
    if (t.id !== ev.turn) return t
    const activity = t.activity ?? []
    switch (ev.type) {
      case 'text':
        return t.state === 'thinking' ? { ...t, text: ev.reply, draft: ev.steps } : t
      case 'look':
        return { ...t, activity: [...activity, { kind: 'look', state: 'done', text: tr('Looked at the open image') }] }
      case 'lookup':
        return { ...t, text: '', draft: [], activity: [...activity, { kind: 'lookup', state: 'run', text: tr('Looking up “{0}” on Wikipedia', ev.query) }] }
      case 'found':
        return {
          ...t,
          activity: activity.map(a =>
            a.kind === 'lookup' && a.state === 'run'
              ? ev.title
                ? { kind: 'lookup', state: 'done', text: tr('Read “{0}” on Wikipedia', ev.title), url: ev.url }
                : { kind: 'lookup', state: 'fail', text: tr('Nothing on Wikipedia for “{0}”', ev.query) }
              : a,
          ),
        }
      case 'repair':
        return { ...t, text: '', draft: [], activity: activity.some(a => a.kind === 'repair') ? activity : [...activity, { kind: 'repair', state: 'done', text: tr('Fixed its plan') }] }
      case 'review':
        return t.reviewing ? { ...t, reviewText: ev.reply } : t
      default:
        return t
    }
  })
}

export function AgentChat({ turns, setTurns, open, setOpen, prefs, runs, enqueue, leave, onResults, onShow, goBack, openCarousel, memory, setMemory, chats, onOpenChat, onNewChat, onDeleteChat, chatId, setError, asleep = false, history = [], onPhoto, snack = null, historyNow, klein, getKlein, onStudio, onCloud }: Props) {
  const [text, setWords] = useState(draft)
  const setText = (words: string) => {
    draft = words
    setWords(words)
  }
  // Mensagem sendo reescrita: ao mandar, ela e o que veio depois saem da conversa.
  const [editing, setEditing] = useState<string | null>(null)
  // A receita Filme: o próximo pedido é um filme, sem o Cue ter de adivinhar. changing: o pedido escrito muda este roteiro.
  const [filming, setFilming] = useState(false)
  const [changing, setChanging] = useState<string | null>(null)
  useEffect(() => {
    setEditing(null)
    setChanging(null)
    setFilming(false)
  }, [chatId])
  /** A pessoa rolou para longe do fim: aparece o botão de voltar. */
  const [away, setAway] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  // O campo com o foco: o Cue olha para ele. Também devolve o foco quando o campo troca de lugar (do começo para o pé da conversa).
  const [focused, setFocused] = useState(false)
  const hadFocus = useRef(false)
  // Anexar: os resultados mais novos do Histórico, para o agente trabalhar num deles.
  const [recent, setRecent] = useState<Entry[] | null>(null)
  const attach = useRef<HTMLButtonElement>(null)
  // Pinos numerados na imagem aberta ("deixa o 1 vermelho"): somem quando outra imagem abre.
  const [pins, setPins] = useState<AgentPin[]>([])
  const [pinning, setPinning] = useState(false)
  useEffect(() => {
    setPins([])
    setPinning(false)
  }, [open?.file])
  const [auto, setAuto] = useState(() => localStorage.getItem(AUTO) === '1')
  const [info, setInfo] = useState<AgentInfo | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const log = useRef<HTMLOListElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  /** A conversa segue o fim só se a pessoa estava no fim (rolar para cima e ler não é interrompido). */
  const stick = useRef(true)
  /** Janela baixa (LOW: até essa altura, esse tamanho): o Cue diminui, para a caixa de texto e os cartões aparecerem inteiros. */
  const cueSize = useSyncExternalStore(watchLow, () => LOW.find(([m]) => m.matches)?.[1] ?? 280)
  const lastTop = useRef(0)
  const busy = turns.some(t => t.state === 'thinking' || t.reviewing)
  const running = turns.some(t => t.state === 'running')
  // O filme do quadro: o último da conversa.
  const filmed = useMemo(() => [...turns].reverse().find(t => t.film?.id && t.state !== 'queued'), [turns])
  const filmId = filmed?.film?.id
  const film = useSyncExternalStore(subscribe, () => (filmId ? docNow(filmId) : null))
  const making = useSyncExternalStore(subscribe, () => workNow().making)
  useEffect(() => {
    if (filmId) void loadFilm(filmId).catch(() => {})
  }, [filmId])
  const doing = useMemo(() => new Set([...making].flatMap(k => (filmId && k.startsWith(mk(filmId, '')) ? [k.slice(mk(filmId, '').length)] : []))), [making, filmId])
  const [boardOn, setBoardOn] = useState(() => localStorage.getItem(BOARD) !== '0')
  const showBoard = !!film && boardOn
  /** A peça escolhida no quadro: o próximo pedido é sobre ela. */
  const [piece, setPiece] = useState<string | null>(null)
  useEffect(() => setPiece(null), [filmId, chatId])
  const pieceDoc = film && piece ? film : null
  const pieceFile = pieceDoc && (piece!.startsWith('shot') ? pieceDoc.frames[Number(piece!.slice(4))] : pieceDoc.sheets[piece!])
  const pieceName = pieceDoc && (piece!.startsWith('shot') ? tr('shot {0}', num(Number(piece!.slice(4)) + 1)) : ([...pieceDoc.plan.cast, ...pieceDoc.plan.places].find(m => m.id === piece)?.name ?? ''))
  const known = useMemo(() => new Set(history.map(e => e.file)), [history])
  const queued = turns.filter(t => t.state === 'queued')
  const said = turns.filter(t => t.state !== 'queued')
  const latest: AgentTurn | undefined = said[said.length - 1]

  // Os modelos que planejam (Ajustes > Desempenho), para trocar aqui mesmo. A escolha, ou um que acabou de baixar, muda quem pensa.
  const models = useTextModels(setError)
  const thinks = models.info?.inUse.agent
  const card = models.info?.vram ?? 0
  // O melhor que cabe na placa primeiro; o que passa dela, no fim.
  const thinkers = (models.info?.texts ?? []).filter(m => m.uses.includes('agent')).sort((a, b) => Number(card > 0 && card < a.minVram) - Number(card > 0 && card < b.minVram) || b.minVram - a.minVram)
  const toGet = thinkers.find(m => !m.installed && m.download)
  useEffect(() => {
    window.api.agentInfo().then(setInfo, () => setInfo({ brain: null, sees: false, web: false }))
  }, [thinks])
  const deleteChat = async (id: string, title: string) => {
    const yes = await confirmDelete(
      id === 'all'
        ? { title: trn(chats.length, 'Delete {0} chat?', 'Delete all {0} chats?'), text: [tr('The chats are deleted for good. The images stay in the History, and what Cue remembers stays too.')] }
        : { title: tr('Delete “{0}”?', title), text: [tr('The chat is deleted for good. Its images stay in the History.')] },
    )
    if (!yes) return
    await onDeleteChat(id)
    // A pergunta fecha o menu: ele volta para quem está apagando várias.
    if (id !== 'all' && chats.length > 1) document.getElementById('agent-chats')?.showPopover()
  }

  // Relógio de quanto está pensando ou rodando: só anda enquanto trabalha.
  useEffect(() => {
    if (!busy && !running) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [busy, running])

  // A conversa desce sozinha quando chega mensagem, texto ao vivo ou resultado, se a pessoa está no fim.
  useEffect(() => {
    const el = log.current
    if (!el) return
    const follow = () => {
      // Sem conversa ainda, a página começa do começo: o fim é só o que não coube.
      if (stick.current && el.querySelector('.agent-turn, .agent-person')) glide(el)
    }
    follow()
    // O texto que se escreve e as miniaturas que chegam mudam a altura depois do desenho.
    const watch = new ResizeObserver(follow)
    for (const li of [...el.children].slice(-3)) watch.observe(li)
    return () => watch.disconnect()
  }, [turns.length])
  const toEnd = () => {
    stick.current = true
    setAway(false)
    if (log.current) glide(log.current)
  }

  const patch = (id: string, change: Partial<AgentTurn> | ((t: AgentTurn) => Partial<AgentTurn>)) =>
    setTurns(all => all.map(t => (t.id === id ? { ...t, ...(typeof change === 'function' ? change(t) : change) } : t)))

  const crew = useCrew([...turns].reverse().find(t => t.film)?.film?.format)
  const crewNow = useRef(crew)
  crewNow.current = crew
  const talks = filmTalks(patch, { history: historyNow, crew: () => crewNow.current, enqueue, leave, onResults })

  /** O sim na parada: a peça escolhida é largada, e a câmera do quadro volta a seguir o Cue. */
  const goOn = (t: AgentTurn) => {
    setPiece(null)
    void talks.proceed(t, auto)
  }
  const onVersion = useCallback((shot: number, n: number) => filmed?.film?.id && talks.version(filmed, shot, n), [filmed])
  const onAssemble = useCallback(() => void (filmId && talks.assemble(filmId, setError)), [filmId])

  /** Soma o tempo trabalhado ao fechar um trecho. */
  const worked = (t: AgentTurn) => ({ runSince: undefined, ms: (t.ms ?? 0) + (t.runSince ? Date.now() - t.runSince : 0) })

  /** Põe a mensagem na vez: vai sozinha quando ele terminar o que está fazendo. */
  function waitTurn(request: string) {
    if (queued.length >= MAX_QUEUED) return
    setText('')
    toEnd()
    setTurns(all => [...all, { id: crypto.randomUUID(), role: 'person', text: request, state: 'queued', ...(piece ? { piece } : {}) }])
    setPiece(null)
  }
  /** Devolve ao campo o que estava na vez (parou, deu errado ou trocou de conversa): nada segue sem a pessoa saber. */
  function giveBack(ids = queued.map(t => t.id)) {
    const back = queued.filter(t => ids.includes(t.id))
    if (!back.length) return
    setText([...back.map(t => t.text), text].filter(s => s.trim()).join('\n'))
    setTurns(all => all.filter(t => !ids.includes(t.id)))
  }

  /**
   * Manda um pedido. retry: é a nova tentativa automática de um pedido que não saiu (essa não tenta de novo sozinha).
   * cut: a mensagem que este pedido substitui (ela e o que veio depois saem). from: a imagem aberta quando ele foi feito.
   * turn: a mensagem que estava na vez. typed: veio do campo, que fica limpo.
   */
  async function send(words: string, { retry = false, cut = null, from = open, pins: at = pins, turn, typed = false, about = null }: { retry?: boolean; cut?: string | null; from?: Entry | null; pins?: AgentPin[]; turn?: string; typed?: boolean; about?: string | null } = {}) {
    const request = words.trim()
    // Sem modelo de texto local: Enter não manda (o botão já fica desligado).
    if (!request || !info?.brain) return
    // Várias mensagens da vez voltaram juntas ao campo: passam do limite, e quem corta é a pessoa.
    if (request.length > MAX_WORDS) return setError(tr('This request has {0} characters; the limit is {1}. Send it in parts.', num(request.length), num(MAX_WORDS)))
    // Um pedido por vez: enquanto um plano roda, o próximo espera na vez (pensar e escolher a imagem dividem o mesmo cancelar).
    if (busy || running) return waitTurn(request)
    hadFocus.current = document.activeElement === field.current
    if (typed) setText('')
    setEditing(null)
    stick.current = true
    // A mudança do roteiro e a resposta de uma pergunta do filme não são pedidos novos.
    const script = changing ? said.find(t => t.id === changing) : undefined
    setChanging(null)
    if (typed && !cut && script?.film?.stage === 'script' && script.state === 'ready') return talks.rewrite(script.id, script.film, request)
    if (typed && !cut && latest?.film?.stage === 'ask' && latest.state === 'ready') return talks.answer(latest.id, latest.film, request, auto)
    const recipe = filming
    setFilming(false)
    // Uma peça do filme do quadro: a escolhida, ou a que a pessoa disse ("o segundo plano mais escuro") logo depois do filme.
    if ((typed || turn) && !cut && !recipe && film && filmed) {
      const said = about && !wholeFilm(request) ? pieceOf(about) : about || latest?.film?.id === film.id && latest.state !== 'error' ? pieceIn(request, film.plan) : null
      if (said) return changePiece(said, request, turn)
    }
    const cutAt = cut ? said.findIndex(t => t.id === cut) : -1
    const turns = cutAt < 0 ? said : said.slice(0, cutAt)
    const history = turns
      .filter(t => t.text && t.state !== 'thinking')
      .slice(-6)
      .map(t => ({ role: t.role, text: t.role === 'agent' ? memoryOf(t) : t.text }))
    // Os resultados do último plano que rodou ("amplia a segunda"): as imagens do último passo que fez imagem.
    const last = [...turns].reverse().find(t => t.role === 'agent' && t.results?.some(r => r?.length))
    const recent = (last?.results ?? []).filter((r): r is Entry[] => !!r?.length).map(r => r.filter(e => e.kind !== 'video')).filter(r => r.length).pop() ?? []
    const id = crypto.randomUUID()
    const since = Date.now()
    setTurns(all => [
      ...(cutAt < 0 ? all.filter(t => t.state !== 'queued') : turns),
      { id: crypto.randomUUID(), role: 'person', text: request },
      { id, role: 'agent', text: '', request, state: 'thinking', activity: [], since, auto, retried: retry },
      ...all.filter(t => t.state === 'queued' && t.id !== turn),
    ])
    try {
      if (recipe || maybeFilm(request)) {
        const start = await window.api.agentFilm({ request, sure: recipe, history })
        if (start.film) return await talks.begin(id, start, request, !!from, auto)
      }
      const usePins = from && from.kind !== 'video' ? at : []
      const plan = await window.api.agentPlan({ request, open: from?.file ?? null, history, turn: id, recent: recent.slice(0, 4).map(e => e.file), template: prefs.template, memory, pins: usePins })
      const ready = plan.steps.length > 0
      // Os pinos vão no plano: Rodar sem perguntar roda este mesmo plano, e o passo acha o objeto pelo pino (sem eles, o SAM procurava
      // o texto "pin 1").
      const withPins = { ...plan, pins: usePins }
      // Pediu para lembrar: entra na lista (que a pessoa vê e apaga) e vale para os próximos pedidos.
      const kept = plan.remember && !memory.includes(plan.remember) ? plan.remember : null
      if (kept) setMemory(m => [...m.filter(x => x !== kept), kept].slice(-MAX_MEMORY))
      patch(id, t => ({
        text: plan.reply,
        plan: withPins,
        draft: undefined,
        ms: Date.now() - since,
        state: ready ? 'ready' : undefined,
        results: plan.steps.map(() => null),
        runIds: plan.steps.map(() => null),
        picked: plan.steps.map(() => null),
        activity: kept ? [...(t.activity ?? []), { kind: 'remember', state: 'done', text: tr('Will remember: {0}', kept) }] : t.activity,
      }))
      if (ready && auto) void run(id, withPins, request, 0, [], from)
    } catch (err) {
      const why = String((err as Error)?.message ?? err)
      // Parar é da pessoa: não é um erro.
      const halted = why.endsWith(tr('Canceled.')) || why.endsWith(tr('Generation canceled.'))
      patch(id, t => ({ state: halted ? 'stopped' : 'error', draft: undefined, ms: Date.now() - since, error: halted ? undefined : why, activity: (t.activity ?? []).map(a => (a.state === 'run' ? { ...a, state: 'fail' } : a)) }))
    }
  }

  /** Muda uma peça do filme (words) ou a refaz como está (vazio): uma mensagem nova do Cue, com o mesmo filme. */
  async function changePiece(to: FilmPiece | { missing: number }, words: string, turn?: string) {
    if (!film || !filmed?.film || busy || running) return
    stick.current = true
    const id = crypto.randomUUID()
    // A parada de antes passa para a mensagem nova: dois botões de seguir seriam dois filmes.
    const open = filmed.state === 'ready'
    setTurns(all => [
      ...all.filter(t => t.state !== 'queued').map(t => (t.id === filmed.id && open ? { ...t, state: undefined } : t)),
      ...(words ? [{ id: crypto.randomUUID(), role: 'person' as const, text: words }] : []),
      { id, role: 'agent' as const, text: '', request: words, film: { ...filmed.film!, all: undefined }, state: 'missing' in to ? (filmed.film!.stage === 'done' ? 'done' : 'ready') : 'thinking', since: Date.now(), auto },
      ...all.filter(t => t.state === 'queued' && t.id !== turn),
    ] as AgentTurn[])
    if ('missing' in to) return patch(id, { text: trn(film.plan.shots.length, 'This film has {0} shot. Which part should change?', 'This film has {0} shots. Which one should change?') })
    await talks.change(id, filmed.film, to, words)
  }

  /** Roda o plano a partir de um passo (start > 0: tentar de novo dali, com o que os passos anteriores já fizeram). */
  async function run(id: string, plan: AgentPlan, request: string, start = 0, prior: (Entry[] | null)[] = [], opened: Entry | null = open) {
    stopped.delete(id)
    stick.current = true
    patch(id, { state: 'running', at: start, error: undefined, failedAt: undefined, runSince: Date.now() })
    const halted = () => patch(id, t => ({ state: 'stopped', at: undefined, ...worked(t) }))
    const made: (Entry[] | null)[] = plan.steps.map((_, k) => prior[k] ?? null)
    // A imagem em que o plano trabalha agora: muda a cada passo (setOpen só chega à tela no próximo desenho, e dois "voltar" seguidos
    // precisam partir um do outro).
    // Parte da imagem com que o plano foi feito (a mesma dos passos "open"), não da que está aberta agora.
    let now: Entry | null = opened?.file === plan.open ? opened : (history.find(h => h.file === plan.open) ?? null)
    const openNow = (e: Entry) => {
      now = e
      setOpen(e)
    }
    /** A imagem (ou o vídeo) de um passo anterior para o passo i: com várias, a pessoa escolhe, ou o agente (com "rodar sem perguntar"). */
    /** O que já foi escolhido de cada passo (uma referência a mais que parte do mesmo passo não pergunta de novo). */
    const chosenOf = new Map<number, Entry>()
    const fromStep = async (i: number, step: AgentStep, n: number, video: boolean): Promise<Entry | null> => {
      const pool = (made[n - 1] ?? []).filter(e => (e.kind === 'video') === video)
      if (pool.length < 2) return pool[0] ?? null
      const before = chosenOf.get(n)
      if (before && pool.includes(before)) return before
      let choice: number | 'agent' | 'stop' = 'agent'
      if (!auto) {
        patch(id, { at: i, choosing: { step: i, from: n - 1 } })
        choice = await new Promise(resolve => choosers.set(id, resolve))
        choosers.delete(id)
        patch(id, { choosing: undefined })
        if (choice === 'stop') return null
      }
      let best = typeof choice === 'number' ? choice : 0
      if (choice === 'agent' && info?.sees) {
        patch(id, t => ({ at: i, activity: [...(t.activity ?? []), { kind: 'pick', state: 'run', text: tr('Choosing the best of {0} images', pool.length) }] }))
        const pick = await window.api.agentPick({ request, next: stepText(step, false), files: pool.slice(0, 4).map(e => e.file) }).catch(() => null)
        best = pick?.best ?? 0
        patch(id, t => ({
          activity: (t.activity ?? []).map(a =>
            a.kind === 'pick' && a.state === 'run' ? { ...a, state: 'done', text: pick ? (pick.why ? tr('Chose image {0}: {1}', best + 1, pick.why) : tr('Chose image {0}', best + 1)) : tr('Went on with the first image') } : a,
          ),
        }))
      }
      patch(id, t => ({ picked: (t.picked ?? []).map((p, k) => (k === n - 1 ? best : p)) }))
      const chosen = pool[best] ?? pool[0]
      chosenOf.set(n, chosen)
      return chosen
    }
    /** O arquivo de uma imagem do plano: a aberta, um resultado do pedido anterior ou a escolhida de um passo. */
    const fileOf = async (i: number, step: AgentStep, from: AgentStep['from'], video = false) =>
      from === 'open'
        ? plan.open
        : typeof from === 'string' && /^r\d$/.test(from)
          ? (plan.recent?.[Number(from.slice(1)) - 1] ?? null)
          : typeof from === 'number'
            ? ((await fromStep(i, step, from, video))?.file ?? null)
            : null
    for (const [i, step] of plan.steps.entries()) {
      if (i < start) continue
      if (stopped.has(id)) return halted()
      // Passos que a própria tela faz: voltar a uma versão e abrir o Carrossel.
      if (step.tool === 'back' || step.tool === 'carousel') {
        patch(id, { at: i })
        if (step.tool === 'carousel') {
          openCarousel(step.brief ?? '', step.slides)
          made[i] = []
        } else {
          const to = goBack(step.to ?? 'previous', now, made.flat().filter((e): e is Entry => !!e))
          if (!to) return patch(id, t => ({ state: 'error', error: tr('This image has no earlier version.'), at: undefined, failedAt: i, ...worked(t) }))
          made[i] = [to]
          openNow(to)
        }
        patch(id, t => ({ results: (t.results ?? []).map((r, k) => (k === i ? made[i] : r)) }))
        continue
      }
      // De onde o passo parte: o arquivo aberto quando o plano foi feito, um resultado do pedido anterior ("r2") ou a imagem de um
      // passo anterior (a escolhida, quando ele fez várias). O GIF parte de um vídeo.
      const video = TOOLS[step.tool]?.takes === 'video'
      const source = await fileOf(i, step, step.from, video)
      if (stopped.has(id)) return halted()
      if (typeof step.from === 'number') {
        // A imagem escolhida é a que fica aberta (não a primeira do lote).
        const chosen = made[step.from - 1]?.find(e => e.file === source)
        if (chosen && chosen.kind !== 'video') openNow(chosen)
      }
      // As imagens a mais da referência ("esta pessoa no estilo da r2").
      const extra: { file: string; kind: string }[] = []
      for (const w of step.with ?? []) {
        const file = await fileOf(i, step, w.from)
        if (file) extra.push({ file, kind: w.kind })
      }
      if (stopped.has(id)) return halted()
      /** Roda o passo na fila e devolve o que saiu. */
      const once = async () => {
        const runId = crypto.randomUUID()
        enqueue(newRun(runId, step.tool === 'video' ? 'video' : 'image', tr('Agent: {0}', stepText(step, false))))
        patch(id, t => ({ at: i, runIds: (t.runIds ?? []).map((r, k) => (k === i ? runId : r)) }))
        try {
          const all = [await window.api.agentStep(runId, { step, source, template: prefs.template, model: prefs.model, extra, pins: plan.pins ?? [] })].flat()
          const extraMade = all.filter(e => e.byproduct)
          if (extraMade.length) onResults(extraMade)
          return all.filter(e => !e.byproduct)
        } finally {
          leave(runId)
          patch(id, t => ({ runIds: (t.runIds ?? []).map((r, k) => (k === i ? null : r)) }))
        }
      }
      try {
        let entries = await once()
        onResults(entries)
        // Com "rodar sem perguntar" e um passo que muda a imagem, confere antes de seguir: se não saiu, tenta de novo uma vez.
        if (auto && info?.sees && CHECKED.includes(step.tool) && i < plan.steps.length - 1) {
          patch(id, t => ({ activity: [...(t.activity ?? []), { kind: 'check', state: 'run', text: tr('Checking step {0}', num(i + 1)) }] }))
          // O pedido inteiro tem passos que ainda não rodaram: a conferência é só sobre este passo.
          const about = [stepText(step, false), step.prompt ?? step.change ?? step.words ?? step.scene ?? ''].filter(Boolean).join(': ')
          const seen = await window.api.agentReview({ request: about, steps: [stepText(step, false)], files: entries.map(e => e.file), turn: '' }).catch(() => null)
          const ok = !seen || seen.ok
          patch(id, t => ({
            activity: (t.activity ?? []).map(a => (a.kind === 'check' && a.state === 'run' ? { ...a, state: ok ? 'done' : 'fail', text: ok ? tr('Step {0} came out right', num(i + 1)) : tr('Step {0} did not come out right: trying again', num(i + 1)) } : a)),
          }))
          if (!ok && !stopped.has(id)) {
            entries = await once()
            onResults(entries)
          }
        }
        made[i] = entries
        // GIF e WebP animado não são imagem para o próximo passo (o motor leria os quadros): a aberta continua a de antes.
        const last = entries.find(e => e.kind !== 'video' && e.tool !== 'loop')
        if (last) openNow(last)
        patch(id, t => ({ results: (t.results ?? []).map((r, k) => (k === i ? entries : r)) }))
      } catch (err) {
        const why = String((err as Error)?.message ?? err)
        if (stopped.has(id)) return halted()
        return patch(id, t => ({ state: 'error', error: why, at: undefined, failedAt: i, results: made.map((r, k) => (k < i ? r : null)), ...worked(t) }))
      }
    }
    patch(id, t => ({ state: 'done', at: undefined, ...worked(t) }))
    // Confere o que saiu: só com modelo que enxerga.
    if (!info?.sees) return
    const files = made.flat().flatMap(e => (e ? [e.file] : []))
    // Plano que não fez nada para olhar (abrir o Carrossel, voltar a uma versão): nada a conferir.
    if (!files.length || plan.steps.every(s => s.tool === 'carousel' || s.tool === 'back')) return
    patch(id, t => ({ reviewing: true, runSince: Date.now(), reviewText: '', activity: [...(t.activity ?? []), { kind: 'review', state: 'run', text: tr('Checking the result') }] }))
    const review = await window.api.agentReview({ request, steps: plan.steps.map(s => stepText(s, false)), files, turn: id }).catch(() => null)
    patch(id, t => ({
      reviewing: false,
      ...worked(t),
      review,
      activity: (t.activity ?? []).map(a => (a.kind === 'review' && a.state === 'run' ? { ...a, state: review ? 'done' : 'fail', text: review ? tr('Checked the result') : tr('Could not check the result') } : a)),
    }))
  }

  // "Rodar sem perguntar": quando a conferência diz que não saiu o pedido e sugere o conserto, tenta de novo sozinho, uma vez.
  useEffect(() => {
    if (!auto || busy || running) return
    if (!latest || !willRetry(latest, auto)) return
    patch(latest.id, { retried: true })
    void send(latest.review!.fix!, { retry: true })
  }, [turns, auto, busy, running])

  // A próxima da vez: vai quando ele termina. Com um plano esperando o clique, espera também; se deu errado, volta ao campo.
  useEffect(() => {
    const next = queued[0]
    if (!next || busy || running || !info?.brain || latest?.state === 'ready' || willRetry(latest, auto)) return
    if (latest?.state === 'error') return giveBack()
    void send(next.text, { turn: next.id, about: next.piece ?? null })
  }, [turns, auto, busy, running, info?.brain])

  /** Parar o que estiver fazendo: pensar, conferir ou rodar. */
  function halt() {
    const t = turns.find(x => x.state === 'running')
    if (t) return stop(t)
    giveBack()
    void window.api.agentCancel()
  }

  /** A imagem aberta quando um pedido foi feito. */
  const openedFor = (t: AgentTurn | undefined) => (!t?.plan ? open : t.plan.open ? (history.find(h => h.file === t.plan!.open) ?? null) : null)
  /** Reescrever uma mensagem: ela volta ao campo, com a imagem que estava aberta. */
  function rewrite(t: AgentTurn) {
    const from = openedFor(said[said.indexOf(t) + 1])
    if (from?.file !== open?.file) setOpen(from)
    setEditing(t.id)
    setText(t.text)
    field.current?.focus()
  }
  const dropEdit = () => {
    setEditing(null)
    setChanging(null)
    setText('')
  }
  /** Responder de novo ao último pedido, no lugar da resposta de agora. */
  function redo(t: AgentTurn) {
    const asked = said[said.indexOf(t) - 1]
    const from = openedFor(t)
    if (from?.file !== open?.file) setOpen(from)
    void send(t.request ?? asked?.text ?? '', { cut: asked?.id ?? null, from, pins: t.plan?.pins ?? pins })
  }

  // Teclas da página: Esc para (ou larga a mensagem reescrita), Ctrl+Enter roda o plano que espera. Com menu ou janela aberta, a tecla é deles.
  const onKeys = useRef((_e: KeyboardEvent) => {})
  onKeys.current = e => {
    if (e.defaultPrevented || e.isComposing || document.querySelector(':popover-open, dialog[open]')) return
    if (e.key === 'Escape' && (busy || running)) return halt()
    if (e.key === 'Escape' && (editing || changing)) return dropEdit()
    if (e.key === 'Escape' && piece) return setPiece(null)
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !text.trim() && latest?.state === 'ready' && !busy && !running) {
      e.preventDefault()
      if (latest.film) return void (klein?.missing || goOn(latest))
      void run(latest.id, latest.plan!, latest.request ?? '')
    }
  }
  useEffect(() => {
    const on = (e: KeyboardEvent) => onKeys.current(e)
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  function stop(t: AgentTurn) {
    giveBack()
    if (t.film?.id) return stopFilm(t.film.id)
    stopped.add(t.id)
    choosers.get(t.id)?.('stop')
    const current = t.runIds?.find(r => r)
    if (current) void window.api.cancel(current)
    else void window.api.agentCancel()
  }

  async function toggleWeb() {
    if (!info) return
    const on = !info.web
    setInfo({ ...info, web: on })
    await window.api.setAgentWeb(on).catch(() => setInfo({ ...info, web: !on }))
  }

  // A caixa troca de lugar ao mandar o primeiro pedido: o foco vai junto.
  const started = turns.length > 0
  useEffect(() => {
    if (hadFocus.current) field.current?.focus()
    hadFocus.current = false
  }, [started])

  const thinkingFor = (t: AgentTurn) => (t.since ? Math.max(0, Math.floor((now - t.since) / 1000)) : 0)
  const runOf = (id: string | null | undefined) => (id ? runs.find(r => r.id === id) : undefined)

  // Sem nenhum modelo de texto o Cue não pensa: o que falta fica junto do campo, também numa conversa já aberta, e não só no menu.
  const need = info && !info.brain && toGet && (
    <div className="agent-get agent-need" data-brain={toGet.id}>
      <span>
        <b>{tr('Cue needs a model to think')}</b>
        <small>{tr('It is downloaded once and works on this computer: {0}, {1}.', toGet.label, gbs(toGet.size))}</small>
      </span>
      <GetModel name={toGet.download!} label={toGet.label} models={models} className="btn primary" />
    </div>
  )
  // A caixa de texto: no começo fica no meio da página, entre a pergunta e os cartões; com conversa, presa embaixo.
  const composer = (
      <form
        className="composer agent-composer"
        onSubmit={e => {
          e.preventDefault()
          void send(text, { typed: true, cut: editing, about: piece })
        }}
      >
        {showBoard && pieceDoc && !editing && !changing && (
          <div className="board-chip">
            {pieceFile && <img src={`frames://output/${encodeURIComponent(pieceFile)}`} alt="" />}
            <span>
              {tr('Changing')} <b>{pieceName}</b>
            </span>
            <button type="button" className="agent-act" onClick={() => setPiece(null)} aria-label={tr('Stop changing this')} title={tr('Stop changing this')}>
              <XIcon size={15} />
            </button>
          </div>
        )}
        {editing && (
          <div className="agent-editing">
            <PencilSimpleIcon size={15} />
            <span>{tr('Editing your message. What came after it leaves the chat; the images stay in the History.')}</span>
            <button type="button" className="btn small" onClick={dropEdit}>
              {tr('Cancel')}
            </button>
          </div>
        )}
        {changing && (
          <div className="agent-editing">
            <PencilSimpleIcon size={15} />
            <span>{tr('Say what to change in the script. The rest of the story stays.')}</span>
            <button type="button" className="btn small" onClick={dropEdit}>
              {tr('Cancel')}
            </button>
          </div>
        )}
        {open && (
          <div className="agent-open">
            <Thumb e={open} />
            <span>
              {tr('Working on')}
              <b>{open.prompt}</b>
            </span>
            {open.kind !== 'video' && (
              <button type="button" className="btn small" aria-pressed={pinning} onClick={() => setPinning(p => !p)} title={tr('Put numbered pins on the image, then say “make 1 red, remove 2”')}>
                <MapPinIcon size={14} />
                {pins.length ? tr('Pins · {0}', num(pins.length)) : tr('Pins')}
              </button>
            )}
            <button type="button" className="btn small icon-only" onClick={() => setOpen(null)} aria-label={tr('Stop using this image')} title={tr('Stop using this image')}>
              <XIcon size={14} />
            </button>
          </div>
        )}
        {open && pinning && open.kind !== 'video' && (
          // Clique na imagem põe o próximo número; clique num pino tira. Os números seguem o que a pessoa diz ("o 1", "pin 2").
          <div className="agent-pins">
            <div
              className="agent-pin-board"
              style={{ aspectRatio: `${open.width} / ${open.height}` }}
              onClick={e => {
                if (pins.length >= MAX_PINS) return
                const box = e.currentTarget.getBoundingClientRect()
                const n = [1, 2, 3, 4, 5, 6].find(k => !pins.some(p => p.n === k)) ?? pins.length + 1
                setPins(all => [...all, { n, x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height }])
              }}
            >
              <img src={`frames://output/${encodeURIComponent(open.file)}`} alt={open.prompt} draggable={false} />
              {pins.map(p => (
                <button
                  key={p.n}
                  type="button"
                  className="agent-pin"
                  style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
                  onClick={e => {
                    e.stopPropagation()
                    setPins(all => all.filter(x => x.n !== p.n))
                  }}
                  aria-label={tr('Remove pin {0}', num(p.n))}
                >
                  {num(p.n)}
                </button>
              ))}
            </div>
            <small>{tr('Click to put a pin. Then ask: “make 1 red, remove 2”.')}</small>
          </div>
        )}
        <textarea
          ref={field}
          rows={2}
          value={text}
          maxLength={MAX_WORDS}
          placeholder={changing ? tr('e.g. make the ending happier') : showBoard && piece ? (piece.startsWith('shot') ? tr('e.g. closer, seen from below') : tr('e.g. in a red coat')) : filming ? tr('What is the film about?') : busy || running ? tr('Write the next request: it goes when this one is done.') : open ? tr('What should the agent do with this image, or make new?') : tr('Describe your idea or add a reference…')}
          aria-label={tr('Message to the agent')}
          onChange={e => setText(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              // Com Ctrl e o campo vazio, a tecla roda o plano (onKeys).
              if (!text.trim() && (e.ctrlKey || e.metaKey)) return
              e.preventDefault()
              void send(text, { typed: true, cut: editing, about: piece })
            }
            // Seta para cima no campo vazio: o último pedido volta, para mandar de novo com uma mudança.
            if (e.key === 'ArrowUp' && !text && !editing) {
              const before = [...said].reverse().find(t => t.role === 'person')
              if (!before) return
              e.preventDefault()
              setText(before.text)
            }
          }}
        />
        <div className="composer-row">
          {/* Anexar: uma imagem do Histórico vira a imagem em que o agente trabalha. */}
          <button type="button" ref={attach} className="agent-ctl agent-attach" popoverTarget="agent-attach" onClick={() => setRecent(history.filter(e => e.tool !== 'loop' && e.kind !== 'audio').slice(0, 12))}>
            <PlusIcon size={18} />
            {tr('Attach')}
          </button>
          <div className="menu agent-attach-menu" id="agent-attach" popover="auto">
            <button
              type="button"
              className="agent-from-pc"
              onClick={ev => {
                ;(ev.currentTarget.closest('[popover]') as HTMLElement | null)?.hidePopover()
                picker.current?.click()
              }}
            >
              <FolderOpenIcon size={16} />
              {tr('From this computer')}
            </button>
            <b>{tr('From the History')}</b>
            {recent?.length ? (
              <span className="agent-results">
                {recent.map((e, k) => (
                  <button
                    type="button"
                    key={e.file}
                    onClick={ev => {
                      ;(ev.currentTarget.closest('[popover]') as HTMLElement | null)?.hidePopover()
                      setOpen(e)
                    }}
                    aria-label={tr('Use image {0}', num(k + 1))}
                    title={e.prompt}
                  >
                    <Thumb e={e} />
                  </button>
                ))}
              </span>
            ) : (
              recent && <p>{tr('Nothing in the History yet.')}</p>
            )}
          </div>
          <input
            ref={picker}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={e => {
              const file = e.target.files?.[0]
              e.target.value = '' // a mesma foto de novo também vale
              if (file) onPhoto(file)
            }}
          />
          {/* Revisar antes ou rodar sem perguntar: o mesmo interruptor de antes, como uma escolha entre dois modos. */}
          <div className="agent-switch">
            <button type="button" className="agent-ctl agent-run" popoverTarget="agent-run">
              <span>{auto ? tr('Run plans without asking') : tr('Review before running')}</span>
              <CaretDownIcon className="caret" size={14} weight="bold" aria-hidden="true" />
            </button>
            <div className="menu agent-run-menu" id="agent-run" popover="auto" role="radiogroup" aria-label={tr('When the plan runs')}>
              {[true, false].map(on => (
                <label key={String(on)}>
                  <input
                    type="radio"
                    name="agent-run"
                    value={on ? 'auto' : 'review'}
                    checked={auto === on}
                    onChange={e => {
                      setAuto(on)
                      localStorage.setItem(AUTO, on ? '1' : '0')
                      ;(e.currentTarget.closest('[popover]') as HTMLElement | null)?.hidePopover()
                    }}
                  />
                  <span>
                    <b>{on ? tr('Run plans without asking') : tr('Review before running')}</b>
                    <small>{on ? tr('Plans run as soon as they are ready. The agent can only create: it never downloads, deletes or changes settings.') : tr('Cue shows the plan and waits for your click.')}</small>
                  </span>
                  <CheckIcon className="tick" size={16} weight="bold" aria-hidden="true" />
                </label>
              ))}
            </div>
          </div>
          <button
            type="button"
            className="agent-web"
            aria-pressed={!!info?.web}
            onClick={() => void toggleWeb()}
            disabled={!info}
            title={info?.web ? tr('The agent can look things up on Wikipedia. Only the search words leave this computer.') : tr('Let the agent look things up on Wikipedia. Only the search words leave this computer.')}
          >
            <GlobeHemisphereWestIcon size={18} />
            {tr('Wikipedia')}
          </button>
          <button
            type="button"
            className="agent-web agent-recipe"
            aria-pressed={filming}
            onClick={() => {
              setFilming(on => !on)
              field.current?.focus()
            }}
            disabled={!info?.brain}
            title={tr('Your next message becomes a short film: script, characters, storyboard and shots, one step at a time.')}
          >
            <FilmSlateIcon size={18} />
            {tr('Film')}
          </button>
          <span className="grow" />
          {(busy || running) && (
            <button type="button" className="agent-send agent-halt" onClick={halt} aria-label={tr('Stop')} title={tr('Stop (Esc)')}>
              <StopIcon size={16} weight="fill" />
            </button>
          )}
          {(!(busy || running) || !!text.trim()) && (
            <button
              className="agent-send"
              disabled={!text.trim() || !info?.brain || ((busy || running) && queued.length >= MAX_QUEUED)}
              aria-label={busy || running ? tr('Send next') : tr('Send')}
              title={busy || running ? tr('Goes when this one is done (Enter)') : tr('Send (Enter)')}
            >
              <ArrowUpIcon size={18} weight="bold" />
            </button>
          )}
        </div>
      </form>
  )

  return (
    <section className="page agent" data-board={showBoard || undefined}>
      <header className="agent-head">
        <h1>{tr('Agent')}</h1>
        <span className="grow" />
        {film && (
          <button
            type="button"
            className="agent-ctl icon"
            data-board-toggle=""
            aria-pressed={boardOn}
            onClick={() => {
              setBoardOn(!boardOn)
              localStorage.setItem(BOARD, boardOn ? '0' : '1')
              setPiece(null)
            }}
            aria-label={tr('Film board')}
            title={boardOn ? tr('Hide the film board') : tr('Show the film board')}
          >
            <SquaresFourIcon size={18} weight={boardOn ? 'fill' : 'regular'} />
          </button>
        )}
        {/* O que o agente lembra (a pessoa pediu): vale para os próximos pedidos; cada item sai com o ×. */}
        <button className="agent-ctl icon" popoverTarget="agent-memory" title={tr('What the agent remembers between requests')} aria-label={memory.length ? tr('Remembers {0}', num(memory.length)) : tr('Remembers')}>
          <BookmarkSimpleIcon size={18} />
          {memory.length > 0 && <i className="agent-count">{num(memory.length)}</i>}
        </button>
        <div className="menu agent-memory" id="agent-memory" popover="auto">
          {memory.length ? (
            <ul>
              {memory.map(m => (
                <li key={m}>
                  <span>{m}</span>
                  <button className="btn small icon-only" onClick={() => setMemory(all => all.filter(x => x !== m))} aria-label={tr('Forget: {0}', m)} title={tr('Forget')}>
                    <XIcon size={13} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>{tr('Nothing yet. Say “remember that my posts are 4:5” and the agent keeps it for the next requests.')}</p>
          )}
        </div>
        {chats.length > 0 && (
          <>
            <button className="agent-ctl icon" popoverTarget="agent-chats" title={tr('Chats')} aria-label={tr('Chats')}>
              <ChatsIcon size={18} />
            </button>
            <div className="menu agent-chats" id="agent-chats" popover="auto">
              {chats.map(ch => (
                <span key={ch.id} className="agent-chat-row" data-chat={ch.id} data-now={ch.id === chatId || undefined}>
                  <button
                    onClick={e => {
                      ;(e.currentTarget.closest('[popover]') as HTMLElement | null)?.hidePopover()
                      if (ch.id === chatId) return
                      giveBack()
                      onOpenChat(ch.id)
                    }}
                    disabled={busy || running}
                  >
                    <b>{ch.title || tr('Chat')}</b>
                    <small>
                      {ch.id === chatId && `${tr('Open now')} · `}
                      {new Date(ch.at).toLocaleString(getLang(), { dateStyle: 'short', timeStyle: 'short' })}
                    </small>
                  </button>
                  <button className="btn small icon-only" onClick={() => void deleteChat(ch.id, ch.title || tr('Chat'))} disabled={ch.id === chatId && (busy || running)} aria-label={tr('Delete chat {0}', ch.title)} title={tr('Delete')}>
                    <TrashIcon size={13} />
                  </button>
                </span>
              ))}
              {chats.length > 1 && (
                <button className="danger agent-chats-clear" onClick={() => void deleteChat('all', '')} disabled={busy || running}>
                  <TrashIcon size={14} />
                  {tr('Delete all chats')}
                </button>
              )}
            </div>
          </>
        )}
        {/* O modelo que pensa: o nome vem do motor; o menu diz onde roda e o que ele consegue. */}
        {info && (
          <>
            <button className="agent-ctl agent-model" popoverTarget="agent-model">
              <span className="agent-brain">
                {info.brain ? tr('{0} · Local', info.brain) : tr('No local text model yet')}
                {info.sees && <EyeIcon size={16} aria-label={tr('Sees images')} />}
              </span>
              <CaretDownIcon className="caret" size={14} weight="bold" aria-hidden="true" />
            </button>
            <div className="menu agent-model-menu" id="agent-model" popover="auto">
              <b>{tr('Who thinks for the Agent')}</b>
              {models.info && (
                <div role="radiogroup" aria-label={tr('Who thinks for the Agent')}>
                  {[null, ...thinkers].map(m => {
                    const id = m?.id ?? 'auto'
                    const words = (
                      <span>
                        <b>
                          {m ? m.label : tr('Automatic')}
                          {m && <em>{gbs(m.size)}</em>}
                        </b>
                        <small>{m ? tr(TEXT_MODEL_TEXT[m.id]) : tr('The best model on this computer for your card.')}</small>
                        {m && models.info!.vram > 0 && models.info!.vram < m.minVram && <small>{tr('Made for cards with {0} GB or more: on yours it runs slower.', num(m.minVram))}</small>}
                      </span>
                    )
                    if (m && !m.installed && m.download)
                      return (
                        <div key={id} className="agent-get" data-brain={id}>
                          {words}
                          <GetModel name={m.download} label={m.label} models={models} />
                        </div>
                      )
                    return (
                      <label key={id} data-brain={id}>
                        <input
                          type="radio"
                          name="agent-brain"
                          value={id}
                          // Escolhido em Ajustes um que não planeja (só escreve o Carrossel): aqui vale o automático.
                          checked={models.info!.text === id || (id === 'auto' && !models.info!.texts.some(x => x.id === models.info!.text && x.uses.includes('agent')))}
                          disabled={busy || running}
                          onChange={() => void models.choose(window.api.setTextModel, id)}
                        />
                        {words}
                        <CheckIcon className="tick" size={16} weight="bold" aria-hidden="true" />
                      </label>
                    )
                  })}
                </div>
              )}
              <p>{tr('The same choice as in Settings: it also applies to the Carousel texts.')}</p>
              {info.sees && (
                <p>
                  <EyeIcon size={14} aria-hidden="true" />
                  {tr('Sees the open image and checks the results')}
                </p>
              )}
            </div>
          </>
        )}
        {/* Sem conversa ainda, já é uma conversa nova: o botão fica, desligado. */}
        <button
          className="agent-ctl agent-new"
          onClick={() => {
            giveBack()
            onNewChat()
          }}
          disabled={!turns.length || busy || running}
        >
          <PlusIcon size={18} />
          {tr('New chat')}
        </button>
      </header>

      <ol
        className="agent-log"
        ref={log}
        aria-live={turns.length ? 'polite' : undefined}
        onScroll={e => {
          const el = e.currentTarget
          const left = el.scrollHeight - el.scrollTop - el.clientHeight
          // Só quem sobe larga o fim: o conteúdo que cresce enquanto a página desce não conta.
          if (left < 80) stick.current = true
          else if (el.scrollTop < lastTop.current - 1) stick.current = false
          lastTop.current = el.scrollTop
          setAway(left > 160 && !stick.current)
        }}
      >
        {!turns.length && (
          <li className="agent-empty">
            <Cue mood={asleep ? 'asleep' : focused ? 'listening' : 'idle'} watch={field} typed={text.length} photo={snack} size={cueSize} hello />
            <h2>{open ? tr('What should we do with this image?') : tr('What shall we create?')}</h2>
            <p>{tr('I’m Cue. Describe the idea and I’ll prepare a plan for your approval.')}</p>
            {composer}
            {need}
            {open ? (
              <ul className="agent-suggestions" data-open="">
                {SUGGESTIONS.map(s => (
                  <li key={s.text}>
                    <button onClick={() => void send(tr(s.text))} disabled={!info?.brain || running}>
                      <ToolTile tool={s.tool} />
                      <span>{tr(s.text)}</span>
                      <ArrowUpRightIcon className="go" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="agent-suggestions">
                {STARTS.map(s => (
                  <li key={s.label}>
                    <button
                      onClick={() => (s.text ? void send(tr(s.text)) : attach.current?.click())}
                      disabled={s.text ? !info?.brain || running : false}
                      title={s.text ? tr(s.text) : tr('Choose an image from the History')}
                    >
                      <span className="pic">
                        <img src={s.img} alt="" draggable={false} />
                      </span>
                      <span className="cap">
                        <s.icon size={18} aria-hidden="true" />
                        <span>{tr(s.label)}</span>
                        <ArrowUpRightIcon className="go" size={16} aria-hidden="true" />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        )}
        {turns.map(t => {
          if (t.role === 'person')
            return (
              <li key={t.id} className="agent-person" data-queued={t.state === 'queued' || undefined} data-editing={editing === t.id || undefined}>
                <p>{t.text}</p>
                <div className="agent-acts">
                  {t.state === 'queued' ? (
                    <>
                      <small>{latest?.state === 'ready' ? tr('Next, after this plan') : tr('Next')}</small>
                      <button
                        type="button"
                        className="agent-act"
                        data-act="back"
                        onClick={() => {
                          giveBack([t.id])
                          field.current?.focus()
                        }}
                        aria-label={tr('Back to the text field')}
                        title={tr('Back to the text field')}
                      >
                        <PencilSimpleIcon size={15} />
                      </button>
                      <button type="button" className="agent-act" data-act="drop" onClick={() => setTurns(all => all.filter(x => x.id !== t.id))} aria-label={tr('Remove')} title={tr('Remove')}>
                        <XIcon size={15} />
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="agent-act" data-act="edit" onClick={() => rewrite(t)} disabled={busy || running} aria-label={tr('Edit message')} title={tr('Edit message')}>
                        <PencilSimpleIcon size={15} />
                      </button>
                      <CopyButton text={t.text} onFail={setError} />
                    </>
                  )}
                </div>
              </li>
            )
          const steps = t.plan?.steps ?? (t.state === 'thinking' ? (t.draft ?? []) : [])
          const live = t.state === 'thinking'
          const settled = !live && t.state !== 'running' && !t.reviewing
          const rows = t.activity ?? []
          const words = [t.text, t.review?.reply ?? ''].filter(Boolean).map(plainText).join('\n\n')
          return (
            <li key={t.id} className="agent-turn" data-state={t.state ?? 'answered'} data-last={t.id === latest?.id || undefined} aria-busy={live || t.reviewing || undefined}>
              <span className="agent-avatar" data-busy={live || t.state === 'running' || t.reviewing || undefined}>
                <CueFace mood={turnMood(t, t.id === latest?.id, focused, asleep)} live={t.id === latest?.id} watch={field} typed={text.length} />
              </span>
              <div className="agent-body">
                <span className="agent-name">{NAME}</span>
                {rows.length > 0 && (
                  <WorkLog count={rows.length} ms={t.ms} folded={settled && rows.length > 1 && rows.every(a => a.state === 'done')}>
                    <ul className="agent-tools">
                      {rows.map((a, k) => (
                        <li key={k} data-state={a.state} data-kind={a.kind}>
                          <ActivityIcon row={a} />
                          <span>{a.text}</span>
                          {a.url && (
                            <button className="link" onClick={() => void window.api.agentSource(a.url!)} title={tr('Open the article in the browser')}>
                              {tr('Source')}
                              <ArrowSquareOutIcon size={12} />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </WorkLog>
                )}
                {live && !t.text && (
                  <p className="agent-status">
                    <span className="shimmer">{t.film ? (t.film.id && t.film.stage !== 'script' ? tr('Thinking…') : tr('Writing the script…')) : t.activity?.some(a => a.state === 'run') ? tr('Waiting for Wikipedia…') : tr('Thinking…')}</span>
                    <small>{tr('{0} s', num(thinkingFor(t)))}</small>
                    <small>{tr('Esc to stop')}</small>
                  </p>
                )}
                {/* O que ele entendeu vem em inglês (é para o modelo pensar antes de planejar): na tela, só com o app em inglês. */}
                {t.plan?.intent && t.plan.intent !== t.text && getLang() === 'en' && (
                  <p className="agent-intent">
                    <span>{tr('Understood')}</span>
                    {t.plan.intent}
                  </p>
                )}
                {t.text && <Reply text={t.text} live={live} />}
                {t.film && (
                  <FilmCard
                    turn={t}
                    film={t.film}
                    last={t.id === latest?.id}
                    blocked={(busy || running) && t.state !== 'running'}
                    now={now}
                    history={history}
                    klein={klein}
                    crew={crew}
                    onAnswer={words => void talks.answer(t.id, t.film!, words, auto)}
                    onProceed={() => goOn(t)}
                    onKeep={() => talks.keep(t)}
                    onRedo={which => void talks.redo(t.id, t.film!, which)}
                    onChangeScript={() => {
                      setEditing(null)
                      setFilming(false)
                      setChanging(t.id)
                      field.current?.focus()
                    }}
                    onStop={() => stop(t)}
                    onStudio={onStudio}
                    getKlein={getKlein}
                    onCloud={onCloud}
                    onError={setError}
                    onBoard={showBoard && t.film.id === filmId}
                  />
                )}
                {!!t.plan?.ask?.length && !t.plan.steps.length && (
                  <div className="agent-next agent-ask" role="group" aria-label={tr('Answers')}>
                    {t.plan.ask.map(a => (
                      <button key={a} className="btn small" onClick={() => void send(a)} disabled={busy || running || t.id !== latest?.id}>
                        {a}
                      </button>
                    ))}
                  </div>
                )}
                {steps.length > 0 && (
                  <div className="agent-plan" data-live={live || undefined}>
                    <ol>
                      {steps.map((s, i) => {
                        const r = runOf(t.runIds?.[i])
                        const done = !!t.results?.[i]
                        const state = done ? 'done' : t.at === i && t.state === 'running' ? 'run' : t.state === 'error' && t.failedAt === i ? 'fail' : 'wait'
                        const detail = s.prompt || s.change || (s.tool === 'expand' || s.tool === 'relight' ? s.text : '')
                        // Plano esperando o clique: o texto do passo é editável e o passo pode sair (o "from" dos seguintes acerta sozinho).
                        const field = t.state === 'ready' ? (['prompt', 'change', 'text', 'words', 'scene', 'brief'] as const).find(k => typeof s[k] === 'string') : undefined
                        const setStep = (next: AgentStep | null) => {
                          const plan: AgentPlan = next ? { ...t.plan!, steps: t.plan!.steps.map((x, k) => (k === i ? next : x)) } : (dropStep(t.plan! as never, i) as unknown as AgentPlan)
                          patch(t.id, { plan, results: plan.steps.map(() => null), runIds: plan.steps.map(() => null), picked: plan.steps.map(() => null) })
                        }
                        return (
                          <li key={i} data-state={state}>
                            <StepMark n={i + 1} state={state} tool={s.tool} />
                            {t.state === 'ready' && steps.length > 1 && (
                              <button className="btn small icon-only agent-step-drop" onClick={() => setStep(null)} title={tr('Remove this step')} aria-label={tr('Remove step {0}', i + 1)}>
                                <XIcon size={13} />
                              </button>
                            )}
                            <div className="agent-step">
                              {/* Com o campo de texto, o título não repete o texto. */}
                              <b>{field === 'change' ? tr('Edit') : field === 'text' && s.tool === 'relight' ? tr('Relight') : field === 'words' ? tr('Write') : field === 'scene' ? tr('New background') : field === 'brief' ? tr('Carousel') : stepText(s)}</b>
                              {field ? (
                                <textarea
                                  className="agent-step-edit"
                                  value={String(s[field] ?? '')}
                                  rows={2}
                                  maxLength={2000}
                                  aria-label={tr('Text of step {0}', i + 1)}
                                  // Mudou o que a edição faz: o lugar que o Agente marcou ("the cup") pode não ser mais o certo, e sai.
                                  onChange={e => setStep({ ...s, [field]: e.target.value, edited: true, ...(field === 'change' ? { place: undefined } : {}) })}
                                />
                              ) : (
                                detail && s.tool !== 'edit' && <StepDetail text={detail} />
                              )}
                              {state === 'run' && (
                                <div className="agent-progress">
                                  {r?.preview && <img className="agent-preview" src={r.preview} alt="" />}
                                  <span className="agent-bar" data-measured={r?.progress ? true : undefined}>
                                    <i style={r?.progress ? { width: `${(r.progress.done / Math.max(1, r.progress.total)) * 100}%` } : undefined} />
                                  </span>
                                  <small>{r?.progress ? tr('{0} of {1} steps', num(r.progress.done), num(r.progress.total)) : r?.started ? tr(STAGES[r.stage] ?? STAGES[0]) : tr('Queued')}</small>
                                </div>
                              )}
                              {t.results?.[i] && (
                                <span className="agent-results">
                                  {t.results[i]!.map((e, k) => (
                                    <button key={e.file} data-picked={t.picked?.[i] === k && t.results![i]!.length > 1 ? true : undefined} onClick={() => onShow(e)} aria-label={tr('Open {0}', e.prompt)} title={tr('Open in the Image tab')}>
                                      <Thumb e={e} />
                                    </button>
                                  ))}
                                </span>
                              )}
                            </div>
                          </li>
                        )
                      })}
                    </ol>
                    {t.choosing && t.results?.[t.choosing.from] && (
                      <div className="agent-choose" role="group" aria-label={tr('Choose the image for the next step')}>
                        <p>
                          <HandPointingIcon size={15} />
                          {tr('Which one goes on to step {0}?', num(t.choosing.step + 1))}
                        </p>
                        <span className="agent-results">
                          {t.results[t.choosing.from]!.filter(e => e.kind !== 'video').map((e, k) => (
                            <button key={e.file} onClick={() => choosers.get(t.id)?.(k)} aria-label={tr('Use image {0}', num(k + 1))} title={tr('Use image {0}', num(k + 1))}>
                              <Thumb e={e} />
                            </button>
                          ))}
                        </span>
                        <button className="btn small" onClick={() => choosers.get(t.id)?.('agent')}>
                          {info?.sees ? tr('Let the agent choose') : tr('Use the first one')}
                        </button>
                      </div>
                    )}
                    {t.state === 'ready' && (
                      <div className="agent-actions">
                        <button className="btn primary" onClick={() => run(t.id, t.plan!, t.request ?? '')} disabled={busy || running || t.id !== latest?.id}>
                          <PlayIcon size={15} weight="fill" />
                          {trn(t.plan!.steps.length, 'Run {0} step', 'Run {0} steps')}
                          {t.id === latest?.id && <kbd>{tr('Ctrl+Enter')}</kbd>}
                        </button>
                        <button className="btn small" onClick={() => patch(t.id, { state: 'stopped' })}>
                          {tr('Cancel')}
                        </button>
                      </div>
                    )}
                    {t.state === 'running' && (
                      <div className="agent-actions">
                        <button className="btn small" onClick={() => stop(t)}>
                          <StopIcon size={13} weight="fill" />
                          {tr('Stop')}
                        </button>
                        <small className="agent-note">
                          {tr('Step {0} of {1}', num(Math.min(steps.length, (t.at ?? 0) + 1)), num(steps.length))}
                          {t.runSince ? ` · ${spent(Math.max(0, now - t.runSince))}` : ''}
                        </small>
                      </div>
                    )}
                    {t.state === 'stopped' && <small className="agent-note">{t.results?.some(r => r) ? tr('Stopped. The steps that finished are in the History.') : tr('Not run.')}</small>}
                  </div>
                )}
                {(t.reviewing || t.review) && (
                  <div className="agent-review" data-ok={t.review ? String(t.review.ok) : undefined}>
                    {t.reviewing && !t.reviewText ? (
                      <p className="agent-status">
                        <span className="shimmer">{tr('Looking at what came out…')}</span>
                      </p>
                    ) : (
                      <Reply
                        text={t.review?.reply ?? t.reviewText ?? ''}
                        live={!!t.reviewing}
                        lead={t.review && !t.review.ok && <WarningCircleIcon size={16} aria-label={tr('Did not come out as asked')} />}
                      />
                    )}
                    {t.review && !t.review.ok && t.review.fix && (
                      <div className="agent-next">
                        <button className="btn small agent-fix" onClick={() => void send(t.review!.fix!)} disabled={busy || running}>
                          <ArrowClockwiseIcon size={14} />
                          {tr('Try again: {0}', t.review.fix)}
                        </button>
                      </div>
                    )}
                    {!!t.review?.next.length && (
                      <div className="agent-next">
                        {t.review.next.map(n => (
                          <button key={n} className="btn small" onClick={() => void send(n)} disabled={busy || running}>
                            <ArrowBendDownRightIcon size={14} />
                            {n}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {t.state === 'error' && (
                  <p className="agent-error" role="alert">
                    {t.error}
                  </p>
                )}
                {t.state === 'error' && t.plan && t.failedAt !== undefined && (
                  <div className="agent-actions">
                    <button className="btn small" onClick={() => void run(t.id, t.plan!, t.request ?? '', t.failedAt, t.results)} disabled={busy || running}>
                      <ArrowClockwiseIcon size={14} />
                      {t.failedAt > 0 ? tr('Try again from step {0}', num(t.failedAt + 1)) : tr('Try again')}
                    </button>
                  </div>
                )}
                {t.state === 'stopped' && !t.plan && !t.film && <small className="agent-note">{tr('Stopped.')}</small>}
                {settled && (
                  <div className="agent-acts">
                    {words && <CopyButton text={words} onFail={setError} />}
                    {t.id === latest?.id && !t.film && (
                      <button type="button" className="agent-act" data-act="redo" onClick={() => redo(t)} disabled={busy || running || !info?.brain} aria-label={tr('Answer again')} title={tr('Answer again')}>
                        <ArrowClockwiseIcon size={15} />
                      </button>
                    )}
                    {t.plan?.ms !== undefined && (
                      <small className="agent-meta">
                        {t.plan.steps.length ? tr('Planned in {0} s', num(Math.max(0.1, t.plan.ms / 1000), 1)) : tr('Answered in {0} s', num(Math.max(0.1, t.plan.ms / 1000), 1))}
                        {t.plan.brain ? ` · ${t.plan.brain}` : ''}
                      </small>
                    )}
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ol>

      {showBoard && film && (
        <Suspense fallback={<div className="board" />}>
          <Board
            key={film.id}
            doc={film}
            making={doing}
            src={boardSrc}
            selected={piece}
            onSelect={setPiece}
            onVersion={onVersion}
            onRedo={id => void changePiece(pieceOf(id), '')}
            canRedo={!busy && !running && !doing.size && !onTheWay(film)}
            canAssemble={!film.film && film.clips.every((c, i) => !!c && known.has(c) && !clipDue(film, i)) && !busy && !running && !doing.size}
            onAssemble={onAssemble}
          />
        </Suspense>
      )}
      {turns.length > 0 && (
        <div className="agent-foot">
          {away && (
            <button type="button" className="agent-end" onClick={toEnd} aria-label={tr('Go to the end of the chat')} title={tr('Go to the end of the chat')}>
              <ArrowDownIcon size={18} weight="bold" />
            </button>
          )}
          {need}
          {composer}
        </div>
      )}
    </section>
  )
}

/**
 * A conversa como vai para o disco: sem o que só vale enquanto roda (texto ao vivo, pedidos na fila), e cada resultado só com o
 * que a tela usa (o grafo do motor de cada imagem fica no Histórico, não aqui). Um plano que rodava volta como parado.
 */
export function keptTurns(turns: AgentTurn[]): unknown[] {
  const slim = (e: Entry) => ({ file: e.file, prompt: e.prompt, kind: e.kind, tool: e.tool, startImage: e.startImage, width: e.width, height: e.height, seed: e.seed, at: e.at })
  return turns
    .filter(t => (t.state !== 'thinking' || !!t.film) && t.state !== 'queued')
    .map(t => ({
      id: t.id,
      role: t.role,
      text: t.text,
      request: t.request,
      plan: t.plan,
      film: t.film,
      // Fechado enquanto escrevia o roteiro: o de antes continua lá; sem nenhum, a pessoa manda continuar.
      state: t.state === 'running' ? 'stopped' : t.state === 'thinking' ? (t.film?.id ? (t.film.stage === 'done' ? 'done' : 'ready') : 'stopped') : t.state,
      activity: (t.activity ?? []).map(a => (a.state === 'run' ? { ...a, state: 'done' } : a)),
      results: t.results?.map(r => r?.map(slim) ?? null),
      picked: t.picked,
      review: t.review,
      error: t.error,
      failedAt: t.failedAt,
      ms: t.ms,
    }))
}

/** A conversa lida do disco, conferida o bastante para a tela não quebrar com um arquivo antigo ou estragado. */
export function restoreTurns(raw: unknown[]): AgentTurn[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap(x => {
    const t = x as AgentTurn
    if (!t || typeof t.id !== 'string' || (t.role !== 'person' && t.role !== 'agent') || typeof t.text !== 'string') return []
    const steps = t.plan?.steps?.length ?? 0
    return [{ ...t, state: t.state === 'thinking' || t.state === 'running' ? 'stopped' : t.state, runIds: Array.from({ length: steps }, () => null), reviewing: false, runSince: undefined, choosing: undefined }]
  })
}

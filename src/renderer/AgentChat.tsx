// FramesUI Agent na tela, no molde dos agentes de código: cada mensagem do agente é um registro do que ele fez (olhou a imagem,
// consultou a Wikipédia, corrigiu o plano), a resposta chega escrita ao vivo, o plano é uma lista de tarefas que anda com a fila
// (andamento e prévia de cada passo) e, no fim, ele olha o resultado, diz como ficou e sugere o próximo passo.
// Nada roda antes de a pessoa confirmar (ou de ligar "Rodar sem perguntar"). A conversa mora no App: trocar de página não apaga.
import {
  ArrowBendDownRightIcon,
  ArrowClockwiseIcon,
  ArrowSquareOutIcon,
  ArrowsOutSimpleIcon,
  ArrowUpIcon,
  BookOpenTextIcon,
  CheckIcon,
  CheckSquareOffsetIcon,
  EyeIcon,
  FilmStripIcon,
  FrameCornersIcon,
  GlobeHemisphereWestIcon,
  ImageSquareIcon,
  NotePencilIcon,
  PencilSimpleIcon,
  PlayIcon,
  QuestionIcon,
  ScissorsIcon,
  SealCheckIcon,
  StopIcon,
  SunHorizonIcon,
  UserFocusIcon,
  WarningCircleIcon,
  WrenchIcon,
  XIcon,
  type Icon,
} from '@phosphor-icons/react'
import { useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { Thumb } from './Gallery'
import { NavIcon } from './NavIcon'
import { formatLabel, lightLabel } from './Retouch'
import { newRun, STAGES, type Run } from './queue'
import { getLang, msg, num, tr, trn } from '../i18n.mjs'
import { dropStep } from '../engine/agent.mjs'
import type { AgentInfo, AgentLive, AgentPlan, AgentReview, AgentStep, AgentTool, Entry, ExpandFormat } from './frames.d.ts'

/** Uma linha do registro do agente: o que ele fez enquanto pensava ou rodava. */
export interface AgentActivityRow {
  kind: 'look' | 'lookup' | 'repair' | 'pick' | 'review'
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
  /** thinking: pensando; ready: plano esperando a pessoa; running/done/stopped/error: rodando o plano. */
  state?: 'thinking' | 'ready' | 'running' | 'done' | 'stopped' | 'error'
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
  /** Quando começou a pensar (para o tempo na tela). */
  since?: number
}

const AUTO = 'frames-agent-auto'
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
}
/** O que o agente faz enquanto pensa: família neutra. */
const THINK_ICON: Record<AgentActivityRow['kind'], Icon> = { look: EyeIcon, lookup: BookOpenTextIcon, repair: WrenchIcon, pick: CheckSquareOffsetIcon, review: SealCheckIcon }

const SUGGESTIONS: { text: string; tool: AgentTool | null; needsOpen?: boolean }[] = [
  { text: msg('A red fox in the snow, 4 options'), tool: 'image' },
  { text: msg('Make it night, then upscale 2x'), tool: 'relight', needsOpen: true },
  { text: msg('Make it vertical and remove the background'), tool: 'expand', needsOpen: true },
  { text: msg('What is in this image?'), tool: null, needsOpen: true },
]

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
        ? tr('Make a {0}s video', step.seconds ?? 4)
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
  // Só os prompts que geraram (edição e luz já estão no texto do passo); tudo em até 800 caracteres, o que o modelo recebe.
  const steps = (t.plan?.steps ?? []).map(s => (s.prompt ? `${stepText(s, false)}: ${s.prompt.slice(0, 300)}` : stepText(s, false)))
  const ran = t.state === 'done' ? '' : t.state === 'ready' ? ' (not run yet)' : t.state === 'stopped' || t.state === 'error' ? ' (did not finish)' : ''
  return [t.text.slice(0, 200), steps.length ? `(${steps.join('; ')})${ran}` : '', t.review ? `Result: ${t.review.reply.slice(0, 200)}` : ''].filter(Boolean).join(' ').slice(0, 800)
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
}

/** Planos que a pessoa mandou parar no meio. Fora do componente: a página fecha quando a pessoa abre um resultado e o plano segue. */
const stopped = new Set<string>()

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

export function AgentChat({ turns, setTurns, open, setOpen, prefs, runs, enqueue, leave, onResults, onShow }: Props) {
  const [text, setText] = useState('')
  const [auto, setAuto] = useState(() => localStorage.getItem(AUTO) === '1')
  const [info, setInfo] = useState<AgentInfo | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const log = useRef<HTMLOListElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  /** A conversa segue o fim só se a pessoa estava no fim (rolar para cima e ler não é interrompido). */
  const stick = useRef(true)
  const busy = turns.some(t => t.state === 'thinking' || t.reviewing)
  const running = turns.some(t => t.state === 'running')

  useEffect(() => {
    window.api.agentInfo().then(setInfo, () => setInfo({ brain: null, sees: false, web: false }))
  }, [])

  // Relógio de quanto está pensando: só anda enquanto pensa.
  useEffect(() => {
    if (!busy) return
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [busy])

  // A conversa desce sozinha quando chega mensagem, texto ao vivo ou resultado, se a pessoa está no fim.
  useEffect(() => {
    const el = log.current
    if (el && stick.current) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [turns, runs])

  const patch = (id: string, change: Partial<AgentTurn> | ((t: AgentTurn) => Partial<AgentTurn>)) =>
    setTurns(all => all.map(t => (t.id === id ? { ...t, ...(typeof change === 'function' ? change(t) : change) } : t)))

  /** Manda um pedido. retry: é a nova tentativa automática de um pedido que não saiu (essa não tenta de novo sozinha). */
  async function send(words: string, retry = false) {
    const request = words.trim()
    // Um pedido por vez: enquanto um plano roda, o próximo espera (pensar e escolher a imagem dividem o mesmo cancelar).
    // Sem modelo de texto local: Enter não manda (o botão já fica desligado).
    if (!request || busy || running || !info?.brain) return
    setText('')
    stick.current = true
    const history = turns
      .filter(t => t.text && t.state !== 'thinking')
      .slice(-6)
      .map(t => ({ role: t.role, text: t.role === 'agent' ? memoryOf(t) : t.text }))
    // Os resultados do último plano que rodou ("amplia a segunda"): as imagens do último passo que fez imagem.
    const last = [...turns].reverse().find(t => t.role === 'agent' && t.results?.some(r => r?.length))
    const recent = (last?.results ?? []).filter((r): r is Entry[] => !!r?.length).map(r => r.filter(e => e.kind !== 'video')).filter(r => r.length).pop() ?? []
    const id = crypto.randomUUID()
    setTurns(all => [...all, { id: crypto.randomUUID(), role: 'person', text: request }, { id, role: 'agent', text: '', request, state: 'thinking', activity: [], since: Date.now(), auto, retried: retry }])
    try {
      const plan = await window.api.agentPlan({ request, open: open?.file ?? null, history, turn: id, recent: recent.slice(0, 4).map(e => e.file), template: prefs.template })
      const ready = plan.steps.length > 0
      patch(id, { text: plan.reply, plan, draft: undefined, state: ready ? 'ready' : undefined, results: plan.steps.map(() => null), runIds: plan.steps.map(() => null), picked: plan.steps.map(() => null) })
      if (ready && auto) void run(id, plan, request)
    } catch (err) {
      patch(id, t => ({ state: 'error', draft: undefined, error: String((err as Error)?.message ?? err), activity: (t.activity ?? []).map(a => (a.state === 'run' ? { ...a, state: 'fail' } : a)) }))
    }
  }

  /** Roda o plano a partir de um passo (start > 0: tentar de novo dali, com o que os passos anteriores já fizeram). */
  async function run(id: string, plan: AgentPlan, request: string, start = 0, prior: (Entry[] | null)[] = []) {
    stopped.delete(id)
    stick.current = true
    patch(id, { state: 'running', at: start, error: undefined, failedAt: undefined })
    const made: (Entry[] | null)[] = plan.steps.map((_, k) => prior[k] ?? null)
    for (const [i, step] of plan.steps.entries()) {
      if (i < start) continue
      if (stopped.has(id)) return patch(id, { state: 'stopped', at: undefined })
      // De onde o passo parte: o arquivo aberto quando o plano foi feito, um resultado do pedido anterior ("r2") ou a melhor
      // imagem de um passo anterior.
      let source = step.from === 'open' ? plan.open : typeof step.from === 'string' && /^r\d$/.test(step.from) ? (plan.recent?.[Number(step.from.slice(1)) - 1] ?? null) : null
      if (typeof step.from === 'number') {
        const before = made[step.from - 1] ?? []
        const images = before.filter(e => e.kind !== 'video')
        let best = 0
        if (images.length > 1 && info?.sees) {
          patch(id, t => ({ at: i, activity: [...(t.activity ?? []), { kind: 'pick', state: 'run', text: tr('Choosing the best of {0} images', images.length) }] }))
          const choice = await window.api.agentPick({ request, next: stepText(step, false), files: images.slice(0, 4).map(e => e.file) }).catch(() => null)
          best = choice?.best ?? 0
          const from = step.from - 1
          patch(id, t => ({
            picked: (t.picked ?? []).map((p, k) => (k === from ? best : p)),
            activity: (t.activity ?? []).map(a =>
              a.kind === 'pick' && a.state === 'run' ? { ...a, state: 'done', text: choice ? (choice.why ? tr('Chose image {0}: {1}', best + 1, choice.why) : tr('Chose image {0}', best + 1)) : tr('Went on with the first image') } : a,
            ),
          }))
        }
        source = images[best]?.file ?? null
        // A imagem escolhida é a que fica aberta (não a primeira do lote).
        if (images[best]) setOpen(images[best])
      }
      if (stopped.has(id)) return patch(id, { state: 'stopped', at: undefined })
      const runId = crypto.randomUUID()
      enqueue(newRun(runId, step.tool === 'video' ? 'video' : 'image', tr('Agent: {0}', stepText(step, false))))
      patch(id, t => ({ at: i, runIds: (t.runIds ?? []).map((r, k) => (k === i ? runId : r)) }))
      try {
        const entries = [await window.api.agentStep(runId, { step, source, template: prefs.template, model: prefs.model })].flat()
        made[i] = entries
        onResults(entries)
        const last = entries.find(e => e.kind !== 'video')
        if (last) setOpen(last)
        patch(id, t => ({ results: (t.results ?? []).map((r, k) => (k === i ? entries : r)) }))
      } catch (err) {
        const why = String((err as Error)?.message ?? err)
        patch(id, stopped.has(id) ? { state: 'stopped', at: undefined } : { state: 'error', error: why, at: undefined, failedAt: i, results: made.map((r, k) => (k < i ? r : null)) })
        return
      } finally {
        leave(runId)
        patch(id, t => ({ runIds: (t.runIds ?? []).map((r, k) => (k === i ? null : r)) }))
      }
    }
    patch(id, { state: 'done', at: undefined })
    // Confere o que saiu: só com modelo que enxerga.
    if (!info?.sees) return
    const files = made.flat().flatMap(e => (e ? [e.file] : []))
    patch(id, t => ({ reviewing: true, reviewText: '', activity: [...(t.activity ?? []), { kind: 'review', state: 'run', text: tr('Checking the result') }] }))
    const review = await window.api.agentReview({ request, steps: plan.steps.map(s => stepText(s, false)), files, turn: id }).catch(() => null)
    patch(id, t => ({
      reviewing: false,
      review,
      activity: (t.activity ?? []).map(a => (a.kind === 'review' && a.state === 'run' ? { ...a, state: review ? 'done' : 'fail', text: review ? tr('Checked the result') : tr('Could not check the result') } : a)),
    }))
  }

  // "Rodar sem perguntar": quando a conferência diz que não saiu o pedido e sugere o conserto, tenta de novo sozinho, uma vez.
  useEffect(() => {
    if (!auto || busy || running) return
    const t = turns[turns.length - 1]
    if (t?.role !== 'agent' || !t.auto || t.retried || !t.review || t.review.ok || !t.review.fix) return
    patch(t.id, { retried: true })
    void send(t.review.fix, true)
  }, [turns, auto, busy, running])

  function stop(t: AgentTurn) {
    stopped.add(t.id)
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

  const thinkingFor = (t: AgentTurn) => (t.since ? Math.max(0, Math.floor((now - t.since) / 1000)) : 0)
  const runOf = (id: string | null | undefined) => (id ? runs.find(r => r.id === id) : undefined)

  return (
    <section className="page agent">
      <header className="agent-head">
        <h1>{tr('Agent')}</h1>
        {info && (
          <span className="agent-brain">
            {info.brain ? tr('{0} · on this computer', info.brain) : tr('No local text model yet')}
            {info.sees && (
              <span title={tr('Sees the open image and checks the results')}>
                <EyeIcon size={14} aria-label={tr('Sees images')} />
              </span>
            )}
          </span>
        )}
        {turns.length > 0 && (
          <button className="btn small agent-new" onClick={() => setTurns([])} disabled={busy || running}>
            <NotePencilIcon size={15} />
            {tr('New chat')}
          </button>
        )}
      </header>

      <ol
        className="agent-log"
        ref={log}
        aria-live="polite"
        onScroll={e => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
        }}
      >
        {!turns.length && (
          <li className="agent-empty">
            <span className="agent-glyph" aria-hidden="true">
              <NavIcon name="agent" />
            </span>
            <h2>{open ? tr('What should we do with this image?') : tr('What should we make?')}</h2>
            <p>{tr('Ask in your own words. The agent plans the steps with a model on this computer and shows them to you before anything runs.')}</p>
            <ul className="agent-suggestions">
              {SUGGESTIONS.filter(s => open || !s.needsOpen).map(s => (
                <li key={s.text}>
                  <button onClick={() => void send(tr(s.text))} disabled={!info?.brain || running}>
                    <ToolTile tool={s.tool} />
                    <span>{tr(s.text)}</span>
                    <ArrowUpIcon className="go" size={14} weight="bold" />
                  </button>
                </li>
              ))}
            </ul>
          </li>
        )}
        {turns.map(t => {
          if (t.role === 'person')
            return (
              <li key={t.id} className="agent-person">
                {t.text}
              </li>
            )
          const steps = t.plan?.steps ?? (t.state === 'thinking' ? (t.draft ?? []) : [])
          const live = t.state === 'thinking'
          return (
            <li key={t.id} className="agent-turn" data-state={t.state ?? 'answered'}>
              <span className="agent-avatar" data-busy={live || t.state === 'running' || t.reviewing || undefined} aria-hidden="true">
                <NavIcon name="agent" />
              </span>
              <div className="agent-body">
                {!!t.activity?.length && (
                  <ul className="agent-tools">
                    {t.activity.map((a, k) => (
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
                )}
                {live && !t.text && (
                  <p className="agent-status">
                    <span className="shimmer">{t.activity?.some(a => a.state === 'run') ? tr('Waiting for Wikipedia…') : tr('Thinking…')}</span>
                    <small>{tr('{0} s', num(thinkingFor(t)))}</small>
                  </p>
                )}
                {/* O que ele entendeu vem em inglês (é para o modelo pensar antes de planejar): na tela, só com o app em inglês. */}
                {t.plan?.intent && t.plan.intent !== t.text && getLang() === 'en' && (
                  <p className="agent-intent">
                    <span>{tr('Understood')}</span>
                    {t.plan.intent}
                  </p>
                )}
                {t.text && (
                  <p className="agent-reply" data-live={live || undefined}>
                    {t.text}
                  </p>
                )}
                {!!t.plan?.ask?.length && !t.plan.steps.length && (
                  <div className="agent-next agent-ask" role="group" aria-label={tr('Answers')}>
                    {t.plan.ask.map(a => (
                      <button key={a} className="btn small" onClick={() => void send(a)} disabled={busy || running || t.id !== turns[turns.length - 1]?.id}>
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
                        const field = t.state === 'ready' ? (['prompt', 'change', 'text'] as const).find(k => typeof s[k] === 'string') : undefined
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
                              <b>{field === 'change' ? tr('Edit') : field === 'text' && s.tool === 'relight' ? tr('Relight') : stepText(s)}</b>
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
                                detail && s.tool !== 'edit' && <small>{detail}</small>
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
                    {t.state === 'ready' && (
                      <div className="agent-actions">
                        <button className="btn primary" onClick={() => run(t.id, t.plan!, t.request ?? '')} disabled={busy || running || t.id !== turns[turns.length - 1]?.id}>
                          <PlayIcon size={15} weight="fill" />
                          {trn(t.plan!.steps.length, 'Run {0} step', 'Run {0} steps')}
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
                      <p className="agent-reply" data-live={t.reviewing || undefined}>
                        {t.review && !t.review.ok && <WarningCircleIcon size={16} aria-label={tr('Did not come out as asked')} />}
                        {t.review?.reply ?? t.reviewText}
                      </p>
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
                {t.plan?.ms !== undefined && t.state !== 'thinking' && (
                  <small className="agent-meta">
                    {tr('Planned in {0} s', num(Math.max(0.1, t.plan.ms / 1000), 1))}
                    {t.plan.brain ? ` · ${t.plan.brain}` : ''}
                  </small>
                )}
              </div>
            </li>
          )
        })}
      </ol>

      <form
        className="composer agent-composer"
        onSubmit={e => {
          e.preventDefault()
          void send(text)
        }}
      >
        {open && (
          <div className="agent-open">
            <Thumb e={open} />
            <span>
              {tr('Working on')}
              <b>{open.prompt}</b>
            </span>
            <button type="button" className="btn small icon-only" onClick={() => setOpen(null)} aria-label={tr('Stop using this image')} title={tr('Stop using this image')}>
              <XIcon size={14} />
            </button>
          </div>
        )}
        <textarea
          ref={field}
          rows={2}
          value={text}
          maxLength={2000}
          placeholder={open ? tr('What should the agent do with this image, or make new?') : tr('What should the agent make?')}
          aria-label={tr('Message to the agent')}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void send(text)
            }
          }}
        />
        <div className="composer-row">
          <label className="agent-switch" title={tr('Plans run as soon as they are ready. The agent can only create: it never downloads, deletes or changes settings.')}>
            <input
              type="checkbox"
              role="switch"
              checked={auto}
              onChange={e => {
                setAuto(e.target.checked)
                localStorage.setItem(AUTO, e.target.checked ? '1' : '0')
              }}
            />
            <span className="track" aria-hidden="true" />
            {tr('Run plans without asking')}
          </label>
          <button
            type="button"
            className="agent-web"
            aria-pressed={!!info?.web}
            onClick={() => void toggleWeb()}
            disabled={!info}
            title={info?.web ? tr('The agent can look things up on Wikipedia. Only the search words leave this computer.') : tr('Let the agent look things up on Wikipedia. Only the search words leave this computer.')}
          >
            <GlobeHemisphereWestIcon size={15} />
            {tr('Wikipedia')}
          </button>
          <span className="grow" />
          {busy ? (
            <button type="button" className="agent-send" onClick={() => void window.api.agentCancel()} aria-label={tr('Stop')} title={tr('Stop')}>
              <StopIcon size={14} weight="fill" />
            </button>
          ) : (
            <button className="agent-send" disabled={!text.trim() || !info?.brain || running} aria-label={tr('Send')} title={tr('Send (Enter)')}>
              <ArrowUpIcon size={16} weight="bold" />
            </button>
          )}
        </div>
      </form>
    </section>
  )
}

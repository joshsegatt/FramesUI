// FramesUI Agent na tela: a conversa, o plano que o modelo local montou (nada roda antes de a pessoa confirmar) e cada passo
// rodando na fila, com o resultado ao lado. A conversa mora no App: trocar de página não apaga.
import { ArrowUpIcon, StopIcon, XIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { Thumb } from './Gallery'
import { formatLabel, lightLabel } from './Retouch'
import { newRun, type Run } from './queue'
import { msg, tr, trn } from '../i18n.mjs'
import type { AgentPlan, AgentStep, Entry, ExpandFormat } from './frames.d.ts'

export interface AgentTurn {
  id: string
  role: 'person' | 'agent'
  text: string
  plan?: AgentPlan
  /** thinking: montando o plano; ready: esperando a pessoa; running/done/stopped/error: rodando o plano. */
  state?: 'thinking' | 'ready' | 'running' | 'done' | 'stopped' | 'error'
  /** Resultado de cada passo, na ordem (null: ainda não rodou). */
  results?: (Entry[] | null)[]
  /** Passo rodando agora. */
  at?: number
  error?: string
}

const AUTO = 'frames-agent-auto'
const EXAMPLES = [msg('A red fox in the snow, 4 options'), msg('Make it vertical and remove the background'), msg('Make it night, then upscale 2x')]

/** O passo para gente: o que faz e de onde parte. */
export function stepText(step: AgentStep): string {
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
                : tr('Relight: {0}', step.light ? lightLabel(step.light) : (step.text ?? ''))
  const from = step.from === 'open' ? tr('from the open image') : typeof step.from === 'number' ? tr('from step {0}', step.from) : ''
  return from ? `${what} · ${from}` : what
}

interface Props {
  turns: AgentTurn[]
  setTurns: Dispatch<SetStateAction<AgentTurn[]>>
  /** A imagem em que o agente trabalha ("open" no plano). */
  open: Entry | null
  setOpen: (e: Entry | null) => void
  /** O modelo escolhido na aba Imagem: as imagens novas saem dele. */
  prefs: { template: string | null; model: string }
  enqueue: (run: Run) => void
  leave: (id: string) => void
  onResults: (entries: Entry[]) => void
  onShow: (e: Entry) => void
}

export function AgentChat({ turns, setTurns, open, setOpen, prefs, enqueue, leave, onResults, onShow }: Props) {
  const [text, setText] = useState('')
  const [auto, setAuto] = useState(() => localStorage.getItem(AUTO) === '1')
  const list = useRef<HTMLOListElement>(null)
  const thinking = turns.some(t => t.state === 'thinking')
  const running = turns.some(t => t.state === 'running')

  // A conversa desce sozinha quando chega mensagem ou resultado.
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' })
  }, [turns])

  const patch = (id: string, change: Partial<AgentTurn> | ((t: AgentTurn) => Partial<AgentTurn>)) =>
    setTurns(all => all.map(t => (t.id === id ? { ...t, ...(typeof change === 'function' ? change(t) : change) } : t)))

  async function send(request: string) {
    const words = request.trim()
    if (!words || thinking) return
    setText('')
    const history = turns
      .filter(t => t.text)
      .slice(-6)
      .map(t => ({ role: t.role, text: t.role === 'agent' && t.plan?.steps.length ? `${t.text} (${t.plan.steps.map(stepText).join('; ')})` : t.text }))
    const id = crypto.randomUUID()
    setTurns(all => [...all, { id: crypto.randomUUID(), role: 'person', text: words }, { id, role: 'agent', text: '', state: 'thinking' }])
    try {
      const plan = await window.api.agentPlan({ request: words, open: open?.file ?? null, history })
      const ready = plan.steps.length > 0
      patch(id, { text: plan.reply, plan, state: ready ? 'ready' : undefined, results: plan.steps.map(() => null) })
      if (ready && auto) void run(id, plan)
    } catch (err) {
      patch(id, { state: 'error', error: String((err as Error)?.message ?? err) })
    }
  }

  async function run(id: string, plan: AgentPlan) {
    patch(id, { state: 'running', at: 0 })
    const made: (Entry[] | null)[] = plan.steps.map(() => null)
    for (const [i, step] of plan.steps.entries()) {
      // De onde o passo parte: o arquivo aberto quando o plano foi feito, ou a primeira imagem de um passo anterior.
      const source = step.from === 'open' ? plan.open : typeof step.from === 'number' ? (made[step.from - 1]?.[0]?.file ?? null) : null
      const runId = crypto.randomUUID()
      enqueue(newRun(runId, step.tool === 'video' ? 'video' : 'image', tr('Agent: {0}', stepText(step))))
      patch(id, { at: i })
      try {
        const entries = [await window.api.agentStep(runId, { step, source, template: prefs.template, model: prefs.model })].flat()
        made[i] = entries
        onResults(entries)
        const last = entries.find(e => e.kind !== 'video')
        if (last) setOpen(last)
        patch(id, t => ({ results: (t.results ?? []).map((r, k) => (k === i ? entries : r)) }))
      } catch (err) {
        patch(id, { state: 'error', error: String((err as Error)?.message ?? err), at: undefined })
        return
      } finally {
        leave(runId)
      }
    }
    patch(id, { state: 'done', at: undefined })
  }

  return (
    <section className="page agent">
      <header>
        <h1>{tr('Agent')}</h1>
        <span>{tr('Plans with a model on this computer. Nothing runs before you confirm.')}</span>
      </header>
      <ol className="agent-log" ref={list} aria-live="polite">
        {!turns.length && (
          <li className="agent-empty">
            <p>{tr('Ask in your own words: new images or videos, or changes to the open image. The agent plans the steps and shows them to you first.')}</p>
            <div className="chips">
              {EXAMPLES.map(e => (
                <button key={e} onClick={() => setText(tr(e))}>
                  {tr(e)}
                </button>
              ))}
            </div>
          </li>
        )}
        {turns.map(t =>
          t.role === 'person' ? (
            <li key={t.id} className="agent-person">
              {t.text}
            </li>
          ) : (
            <li key={t.id} className="agent-turn" data-state={t.state}>
              {t.state === 'thinking' ? (
                <p className="agent-thinking">
                  <span className="dots" aria-hidden="true" />
                  {tr('Planning…')}
                </p>
              ) : (
                t.text && <p>{t.text}</p>
              )}
              {t.plan && t.plan.steps.length > 0 && (
                <div className="agent-plan">
                  <ol>
                    {t.plan.steps.map((s, i) => (
                      <li key={i} data-now={t.at === i || undefined} data-done={!!t.results?.[i] || undefined}>
                        <b>{stepText(s)}</b>
                        {(s.prompt || (s.tool === 'expand' && s.text)) && <small>{s.prompt || s.text}</small>}
                        {t.results?.[i] && (
                          <span className="agent-results">
                            {t.results[i]!.map(e => (
                              <button key={e.file} onClick={() => onShow(e)} aria-label={tr('Open {0}', e.prompt)} title={tr('Open in the Image tab')}>
                                <Thumb e={e} />
                              </button>
                            ))}
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                  {t.state === 'ready' && (
                    <div className="agent-actions">
                      <button className="btn primary small" onClick={() => run(t.id, t.plan!)} disabled={running}>
                        {trn(t.plan.steps.length, 'Run {0} step', 'Run {0} steps')}
                      </button>
                      <button className="btn small" onClick={() => patch(t.id, { state: 'stopped' })}>
                        {tr('Cancel')}
                      </button>
                    </div>
                  )}
                  {t.state === 'stopped' && <small className="agent-note">{tr('Not run.')}</small>}
                </div>
              )}
              {t.state === 'error' && (
                <p className="agent-error" role="alert">
                  {t.error}
                </p>
              )}
            </li>
          ),
        )}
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
          <label className="agent-auto">
            <input
              type="checkbox"
              checked={auto}
              onChange={e => {
                setAuto(e.target.checked)
                localStorage.setItem(AUTO, e.target.checked ? '1' : '0')
              }}
            />
            {tr('Run plans without asking')}
          </label>
          {thinking ? (
            <button type="button" className="btn" onClick={() => window.api.agentCancel()}>
              <StopIcon size={15} weight="fill" />
              {tr('Stop')}
            </button>
          ) : (
            <button className="btn primary" disabled={!text.trim()}>
              <ArrowUpIcon size={15} weight="bold" />
              {tr('Send')}
            </button>
          )}
        </div>
      </form>
    </section>
  )
}

// FramesUI MCP na tela: a chave em Ajustes (com o jeito de ligar um agente e o que ele fez) e o cartão em que a pessoa decide o
// que o agente pediu e só ela pode permitir (baixar, apagar, mudar ajustes).
import { CheckIcon, CopyIcon, RobotIcon, TerminalWindowIcon } from '@phosphor-icons/react'
import { useEffect, useState, type CSSProperties } from 'react'
import { num, msg, tr, trn } from '../i18n.mjs'
import type { AgentAsk, AgentsState } from './frames.d.ts'

// Nome do produto: igual em todos os idiomas.
const CLAUDE_CODE = 'Claude Code'
// O comando e o exemplo: iguais em todos os idiomas (é o que se digita).
const CLI = 'framesui'
const CLI_EXAMPLE = 'framesui image "a red paper boat on a lake"'
const OUTCOMES: Record<string, string> = { ok: msg('done'), denied: msg('not allowed'), invalid: msg('wrong request'), error: msg('failed') }
const time = (at: number) => new Date(at).toLocaleTimeString(document.documentElement.lang || undefined, { hour: '2-digit', minute: '2-digit' })

/** Seção de Ajustes. */
export function AgentsSettings({ onError }: { onError: (text: string) => void }) {
  const [state, setState] = useState<AgentsState | null>(null)
  const [tab, setTab] = useState<'claude' | 'json'>('claude')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    window.api.agents().then(setState).catch(err => onError(String(err?.message ?? err)))
    const off = [
      window.api.onAgentLinks(links => setState(s => s && { ...s, links })),
      window.api.onAgentActivity(item => setState(s => s && { ...s, activity: [item, ...s.activity].slice(0, 50) })),
    ]
    return () => off.forEach(fn => fn())
  }, [onError])

  if (!state) return null
  const text = tab === 'claude' ? state.setup.claude : state.setup.json
  const installCli = async (on: boolean) => {
    setBusy(true)
    try {
      setState(await window.api.cliInstall(on))
    } catch (err) {
      onError(String((err as Error)?.message ?? err))
    } finally {
      setBusy(false)
    }
  }
  const toggle = async (on: boolean) => {
    setBusy(true)
    try {
      setState(await window.api.setAgents(on))
    } catch (err) {
      onError(String((err as Error)?.message ?? err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="agents">
      <h2>{tr('Outside agents (MCP)')}</h2>
      <p className="muted">{tr('Let AI agents on this computer, like Claude Code or Cursor, use FramesUI: generate, edit and look at your results. Only programs set up here can connect, and nothing listens on the network.')} {tr('They can also write films for the Studio, make them step by step and read the ones you have. What an agent reads goes to the service that runs it.')}</p>
      <label className="switch">
        <input type="checkbox" role="switch" checked={state.on} disabled={busy} onChange={e => toggle(e.target.checked)} />
        <span className="track" aria-hidden="true" />
        {tr('Allow outside agents and the command line')}
      </label>
      {state.on && (
        <>
          <p className="muted">{tr('Downloads, deletions and setting changes always ask you here first.')}</p>
          <p className="agent-links" role="status" data-on={state.links > 0 || undefined}>
            {state.links ? trn(state.links, '{0} agent connected', '{0} agents connected') : tr('No agent connected.')}
          </p>
          <h3>{tr('Connect an agent')}</h3>
          <div className="tabs slide" role="group" aria-label={tr('Connect an agent')} style={{ '--i': tab === 'claude' ? 0 : 1, '--n': 2 } as CSSProperties}>
            <button aria-pressed={tab === 'claude'} onClick={() => setTab('claude')}>
              {CLAUDE_CODE}
            </button>
            <button aria-pressed={tab === 'json'} onClick={() => setTab('json')}>
              {tr('Other apps (JSON)')}
            </button>
          </div>
          <p className="muted">{tab === 'claude' ? tr('Run this once in a terminal:') : tr('Add this to the MCP settings of the app:')}</p>
          <div className="agent-setup">
            <pre>{text}</pre>
            <button
              className="btn small"
              onClick={() =>
                window.api.copyText(text).then(
                  () => {
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1600)
                  },
                  err => onError(String(err?.message ?? err)),
                )
              }
            >
              {copied ? <CheckIcon size={14} aria-hidden="true" /> : <CopyIcon size={14} aria-hidden="true" />}
              {copied ? tr('Copied') : tr('Copy')}
            </button>
          </div>
          <h3>{tr('Command line')}</h3>
          <p className="muted">{tr('Generate, edit and upscale from any terminal with the {0} command, for example:', CLI)}</p>
          <code className="agent-cli-example">{CLI_EXAMPLE}</code>
          <div className="agent-cli" data-installed={state.cli.installed || undefined}>
            <button className="btn small" disabled={busy} onClick={() => installCli(!state.cli.installed)}>
              <TerminalWindowIcon size={14} aria-hidden="true" />
              {state.cli.installed ? tr('Remove the command') : tr('Install the {0} command', CLI)}
            </button>
            {state.cli.installed && (
              <span className="muted" role="status">
                {tr('Installed. Open a new terminal to use it.')}
              </span>
            )}
          </div>
        </>
      )}
      {(state.on || state.activity.length > 0) && (
        <>
          <h3>{tr('What agents did')}</h3>
          {state.activity.length ? (
            <ul className="agent-activity">
              {state.activity.slice(0, 10).map(a => (
                <li key={`${a.at}-${a.tool}`} data-outcome={a.outcome} title={a.message}>
                  <time>{time(a.at)}</time>
                  <code>{a.tool}</code>
                  <span>{tr(OUTCOMES[a.outcome] ?? OUTCOMES.error)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{tr('Nothing yet.')}</p>
          )}
        </>
      )}
    </div>
  )
}

/** Cartões do que o agente pediu, um por pedido, por cima de tudo. */
export function AgentAsks() {
  const [asks, setAsks] = useState<AgentAsk[]>([])
  useEffect(() => {
    const off = [window.api.onAgentAsk(ask => setAsks(list => [...list, ask])), window.api.onAgentAskDone(({ id }) => setAsks(list => list.filter(a => a.id !== id)))]
    return () => off.forEach(fn => fn())
  }, [])
  if (!asks.length) return null
  const answer = (id: string, ok: boolean) => {
    setAsks(list => list.filter(a => a.id !== id))
    window.api.agentAnswer(id, ok).catch(() => {})
  }
  return (
    <div className="agent-asks" role="region" aria-label={tr('Outside agents (MCP)')}>
      {asks.map(a => (
        <section key={a.id} className="agent-ask" role="alertdialog" aria-labelledby={`ask-${a.id}`} data-risk={a.risk}>
          <RobotIcon size={22} weight="duotone" aria-hidden="true" />
          <div>
            <h2 id={`ask-${a.id}`}>{a.title}</h2>
            {a.risk === 'create' && <p>{tr('Allow it only if everyone in it agreed. The agent cannot answer this for them.')}</p>}
            {a.photos.length > 0 && (
              <div className="agent-ask-photos">
                {a.photos.map(p => (
                  <img key={p} src={p} alt="" />
                ))}
              </div>
            )}
            {a.unseen > 0 && <p>{tr('Files it also sent that cannot be shown here: {0}', num(a.unseen))}</p>}
            <code>{a.detail}</code>
            <p>{tr('The agent waits for your answer. Without one in 2 minutes, it is not allowed.')}</p>
            <div className="row">
              <button className="btn" onClick={() => answer(a.id, false)}>
                {tr("Don't allow")}
              </button>
              <button className="btn primary" onClick={() => answer(a.id, true)}>
                {tr('Allow')}
              </button>
            </div>
          </div>
        </section>
      ))}
    </div>
  )
}

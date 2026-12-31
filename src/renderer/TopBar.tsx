// O topo da janela: a marca, a pílula Imagem, Vídeo, Fluxo e Studio, a atualização, a placa e a fila.
import type { CSSProperties } from 'react'
import { num, tr, trn } from '../i18n.mjs'
import type { BootInfo, Status, UpdateState } from './frames'
import { readyText } from './Updates'
import { Icon, icons } from './icons'
import { message } from './message'
import { NavIcon } from './NavIcon'
import { runShare, runState, type Run } from './queue'

export type View = 'image' | 'video' | 'flow' | 'agent' | 'carousel' | 'sound' | 'cloud' | 'batch' | 'director' | 'history' | 'models' | 'templates' | 'settings' | 'extensions'
/** Abas de cima, na ordem em que aparecem. */
export const TABS: ('image' | 'video' | 'flow' | 'director')[] = ['image', 'video', 'flow', 'director']

/** Barra dupla de um pedido (total no fundo e o nó rodando no fio de baixo), em variáveis do CSS; sem medida do motor, nada. */
function shareProps(run: Run | undefined) {
  const share = run && runShare(run)
  return share ? { 'data-share': '', style: { '--total': share.total.toFixed(3), '--now': share.now.toFixed(3) } as CSSProperties } : {}
}

type Props = {
  view: View
  boot: BootInfo | null
  status: Status | null
  /** O que a placa diz enquanto o motor não liga; vazio, nada. */
  waiting: string
  update: UpdateState | null
  runs: Run[]
  /** Pedidos na fila, com os da aba Fluxo. */
  queued: number
  covered: boolean
  rolled: boolean
  onTab: (view: View) => void
  onPage: (view: View) => void
  onRun: (run: Run) => void
  onError: (text: string) => void
}

export function TopBar({ view, boot, status, waiting, update, runs, queued, covered, rolled, onTab, onPage, onRun, onError }: Props) {
  const tabIndex = TABS.indexOf(view as (typeof TABS)[number])
  return (
    <header className="top" inert={covered} data-rolled={rolled || undefined}>
      <div className="brand">
        {/* Marca oficial (brand/frames-mark.svg). */}
        <svg width="27" height="23.5" viewBox="0 0 176 153" fill="#ff802e" aria-hidden="true">
          <path d="M44 0h132v44H46v109H0V44A44 44 0 0 1 44 0Z" />
          <path d="M60 60h108v40H60z" />
        </svg>
        <span className="brand-name">
          Frames<span>UI</span>
        </span>
      </div>
      {/* Imagem, Vídeo, Fluxo e Studio (o modo Diretor, contornado: é outro modo): pílula no centro da janela; setas trocam o foco, Enter abre (abrir o Fluxo monta o editor). */}
      <div
        className="tabs slide mode"
        role="tablist"
        aria-label={tr('Mode')}
        style={{ '--i': tabIndex, '--n': TABS.length } as CSSProperties}
        data-none={tabIndex < 0 || undefined}
        onKeyDown={e => {
          const keys = { ArrowLeft: -1, ArrowRight: 1, Home: -9, End: 9 } as Record<string, number>
          if (!(e.key in keys)) return
          e.preventDefault()
          const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]:not(:disabled)')]
          const at = tabs.indexOf(document.activeElement as HTMLButtonElement)
          const step = keys[e.key]
          const next = Math.abs(step) === 9 ? (step < 0 ? 0 : tabs.length - 1) : (at + step + tabs.length) % tabs.length
          tabs[next]?.focus()
        }}
      >
        {TABS.map((key, k) => (
          <button
            key={key}
            role="tab"
            aria-selected={view === key}
            tabIndex={view === key || (tabIndex < 0 && k === 0) ? 0 : -1}
            onClick={() => onTab(key)}
            disabled={key === 'flow' && !boot}
            data-studio={key === 'director' || undefined}
          >
            <NavIcon name={key} />
            {{ image: tr('Image'), video: tr('Video'), flow: tr('Workflow'), director: tr('Studio') }[key]}
          </button>
        ))}
      </div>
      {/* O lado direito: só usa o que sobra ao lado da pílula, e o que não cabe some por ordem (shell.css). */}
      <div className="top-end">
        {update && (
          // Atualização (Updates.tsx): o aviso leva a Ajustes, onde a pessoa escolhe; pronta, instala ao fechar ou agora, com um clique.
          update.state === 'available' ? (
            <button className="btn small update" onClick={() => onPage('settings')}>
              <Icon size={15}>{icons.download}</Icon>
              <span>{tr('Version {0} is out', update.version)}</span>
            </button>
          ) : update.state === 'ready' ? (
            <button className="btn small update" onClick={() => window.api.updateInstall().catch(err => onError(message(err)))}>
              <Icon size={15}>{icons.download}</Icon>
              <span>{readyText(update)}</span>
            </button>
          ) : (
            <span className="update-note" role="status">
              {tr('Downloading version {0} · {1}%', update.version, update.percent ?? 0)}
            </span>
          )
        )}
        {/* A placa: estado do motor, nome e memória de vídeo em uso. */}
        <footer className="foot">
          {boot ? (
            <>
              <span className="foot-gpu">
                <span className="foot-name" title={boot.gpu}>
                  {/* Sem placa compatível o motor roda no processador, e o que ele chama de VRAM é a memória do PC. */}
                  {boot.gpu === 'cpu' ? tr('Processor') : boot.gpu.replace(/^(AMD|NVIDIA)\s+(GeForce\s+)?|\s+GPU$/gi, '')}
                </span>
                <span
                  className="ready"
                  data-engine={status?.engine ?? 'on'}
                  role="img"
                  aria-label={{ on: tr('GPU ready'), waking: tr('Waking the engine'), asleep: tr('Engine asleep, memory free') }[status?.engine ?? 'on']}
                  title={`${boot.gpu === 'cpu' ? '' : `${boot.gpu} · `}${status?.engine === 'asleep' ? tr("Idle for a few minutes, the engine freed the PC's and the card's memory. It comes back on its own when you generate.") : { on: tr('GPU ready'), waking: tr('Waking the engine') }[status?.engine ?? 'on']}`}
                >
                  <i className="dot" />
                </span>
              </span>
              <span className="foot-vram">
                {!status ? null : status.engine === 'on' ? (boot.gpu === 'cpu' ? tr('{0} / {1} GB of memory', num(status.vramUsedGb, 1), num(boot.vramGb)) : tr('{0} / {1} GB of VRAM', num(status.vramUsedGb, 1), num(boot.vramGb))) : status.engine === 'asleep' ? tr('Engine asleep, memory free') : tr('Waking the engine')}
              </span>
              <i className="foot-bar" aria-hidden="true">
                <b style={{ width: `${Math.min(100, ((status?.engine === 'on' ? status.vramUsedGb : 0) / Math.max(1, boot.vramGb)) * 100)}%` }} />
              </i>
              {boot.extensions.off.length + boot.extensions.refused.length > 0 && (
                <>
                  <button className="link" onClick={() => onPage('extensions')}>
                    {tr('The engine started without an extension: see why')}
                  </button>
                  <button className="icon-btn foot-warn" onClick={() => onPage('extensions')} aria-label={tr('The engine started without an extension: see why')} title={tr('The engine started without an extension: see why')}>
                    <Icon>{icons.warn}</Icon>
                  </button>
                </>
              )}
            </>
          ) : (
            waiting && <span className="foot-vram">{waiting}</span>
          )}
        </footer>
        <button className="reading" popoverTarget="queue" title={tr('Generation queue')} aria-label={`${tr('Queue')} ${queued}`} data-on={queued > 0 || undefined} {...shareProps(runs.find(r => r.started))}>
          <Icon>{icons.queue}</Icon>
          <span className="reading-label">{tr('Queue')}</span> <b>{queued}</b>
        </button>
      </div>
      {/* Fila das abas Imagem e Vídeo: clicar num pedido leva a ele; a da aba Fluxo tem o painel dela. */}
      <section className="queue-pop" id="queue" popover="auto" aria-label={tr('Generation queue')}>
        {runs.length > 0 && (
          <ol>
            {runs.map(r => {
              const st = runState(runs, r, status?.engine ?? 'on', status?.flow ?? 0)
              return (
                <li key={r.id} data-on={!!r.started || undefined} {...shareProps(r)}>
                  <button
                    className="queue-item"
                    title={r.label}
                    onClick={e => {
                      e.currentTarget.closest<HTMLElement>('[popover]')!.hidePopover()
                      onRun(r)
                    }}
                  >
                    <span className="queue-thumb">{r.preview ? <img src={r.preview} alt="" /> : <Icon>{icons[r.view]}</Icon>}</span>
                    <span className="queue-name">{r.label}</span>
                    <span className="queue-state">{r.progress && r.stage === 2 ? tr('{0} steps', st.title) : st.title}</span>
                  </button>
                  <button className="btn small" onClick={() => window.api.cancel(r.id)} aria-label={tr('Cancel: {0}', r.label)}>
                    {tr('Cancel')}
                  </button>
                </li>
              )
            })}
          </ol>
        )}
        {!!status?.flow && (
          <button
            className="link"
            onClick={e => {
              e.currentTarget.closest<HTMLElement>('[popover]')!.hidePopover()
              onPage('flow')
            }}
          >
            {trn(status.flow, '{0} run in the Workflow tab: open', '{0} runs in the Workflow tab: open')}
          </button>
        )}
        {!queued && <p>{tr('Nothing in the queue. Click Generate as many times as you like: one request runs and the others wait their turn here.')}</p>}
      </section>
    </header>
  )
}

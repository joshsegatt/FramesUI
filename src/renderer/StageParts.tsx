// O que o palco mostra enquanto gera e ao comparar modelos.
import type { CSSProperties } from 'react'
import { tr } from '../i18n.mjs'
import { cellOf, type Slot } from './compare'
import { secs } from './fit'
import type { Entry } from './frames.d.ts'
import { src } from './Gallery'
import { Mark3D } from './Mark3D'
import { runState, STAGES, type Run } from './queue'

/** A grade de Comparar modelos: o mesmo pedido em cada um. */
export function Lineup({ lineup, runs, history, onOpen, titleOf, onClose }: { lineup: { slots: Slot[] }; runs: Run[]; history: Entry[]; onOpen: (e: Entry) => void; titleOf: (model: string) => string; onClose: () => void }) {
  return (
    <div className="lineup" role="group" aria-label={tr('Comparison')} style={{ '--n': lineup.slots.length } as CSSProperties}>
      {lineup.slots.map(slot => {
        const cell = cellOf(slot, runs, history)
        return (
          <figure key={slot.run} data-kind={cell.kind}>
            {cell.kind === 'done' ? (
              <button className="lineup-pick" onClick={() => onOpen(cell.entry)} title={tr('Open this result')}>
                <img src={src(cell.entry)} alt={`${titleOf(slot.model)}: ${cell.entry.prompt}`} />
              </button>
            ) : cell.kind === 'running' && cell.preview ? (
              <img className="preview" src={cell.preview} alt={tr('Generation preview')} />
            ) : (
              <div className="lineup-wait">
                {cell.kind === 'failed' ? (
                  <p className="error-text">{cell.message}</p>
                ) : cell.kind === 'gone' ? (
                  <p>{tr('That result is no longer in the history.')}</p>
                ) : cell.kind === 'running' ? (
                  <p className="loading">{cell.total ? `${cell.done} / ${cell.total}` : tr('Generating')}</p>
                ) : (
                  <p>{tr('In queue')}</p>
                )}
              </div>
            )}
            <figcaption>
              <b>{titleOf(slot.model)}</b>
              {cell.kind === 'done' && <span>{secs(cell.entry.seconds)}</span>}
            </figcaption>
          </figure>
        )
      })}
      <button className="btn small lineup-close" onClick={onClose}>
        {tr('Close comparison')}
      </button>
    </div>
  )
}

/** A geração em andamento: a prévia, os passos e as etapas. */
export function Running({ live, state: liveState, now }: { live: Run; state: ReturnType<typeof runState>; now: number }) {
  return (
    <div className="running">
      {!live.preview && <Mark3D />}
      {live.preview && <img className="preview" src={live.preview} alt={tr('Generation preview')} />}
      <div className="running-info">
        <p className="count">
          {live.progress && live.stage === 2 ? (
            <>
              <b key={live.progress.done}>{live.progress.done}</b>
              <span> / {live.progress.total}</span>
            </>
          ) : (
            <span className="loading">{liveState.title}</span>
          )}
        </p>
        <p>
          {[liveState.detail, live.started && secs(Math.max(0, Math.round((now - live.started) / 1000)))].filter(Boolean).join(' · ')}
        </p>
      </div>
      {!live.tool && (
        <ol className="stages">
          {STAGES.map((name, i) => {
            const state = !(live.started || live.translating) || i > live.stage ? undefined : i < live.stage ? 'done' : 'now'
            const steps = i === 2 && state === 'now' && live.progress
            return (
              <li key={name} data-state={state} aria-current={state === 'now' ? 'step' : undefined}>
                <i data-known={steps ? true : undefined} {...(steps && { role: 'progressbar', 'aria-label': tr(name), 'aria-valuemin': 0, 'aria-valuemax': steps.total, 'aria-valuenow': steps.done })}>
                  <b style={steps ? { width: `${(steps.done / steps.total) * 100}%` } : undefined} />
                </i>
                {tr(name)}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

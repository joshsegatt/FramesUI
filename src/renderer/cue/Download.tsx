// Um download andando, igual no app inteiro: o texto com a medida real, o Cue sendo a barra e o botão de cancelar. Nos painéis ele é uma
// linha; no palco (Loading), é a cena. Só o desenho é do Cue: a medida e o texto vêm do disco.
import { useEffect, useRef, type ReactNode } from 'react'
import { tr } from '../../i18n.mjs'
import { cueRun, type CueRun } from './run'
import './cue.css'

const calm = matchMedia('(prefers-reduced-motion: reduce)')

/** share: de 0 a 1. waiting: a internet parou. done: acabou de verdade; onDone vem quando ele pousou com o visto. */
export function CueLoading({ share, waiting = false, done = false, compact, onDone }: { share: number; waiting?: boolean; done?: boolean; compact?: boolean; onDone?: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const run = useRef<CueRun | null>(null)
  const told = useRef(onDone)
  told.current = onDone
  useEffect(() => {
    const r = (run.current = cueRun(host.current!, { compact, still: () => calm.matches, onDone: () => told.current?.() }))
    return () => {
      run.current = null
      r.stop()
    }
  }, [compact])
  useEffect(() => run.current?.set(share, waiting), [share, waiting])
  useEffect(() => {
    if (done) run.current?.finish()
  }, [done])
  return <div ref={host} className="cue-run" data-compact={compact || undefined} aria-hidden="true" />
}

/** A linha de download dos painéis. pct null: ainda não veio a primeira medida. */
export function Download({ label, text, pct, waiting, onCancel, children }: { label: string; text: string; pct: number; waiting?: boolean; onCancel?: () => void; children?: ReactNode }) {
  return (
    <div className="dl" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <span>{text}</span>
      <CueLoading compact share={pct / 100} waiting={waiting} />
      {onCancel && (
        <button className="btn small" onClick={onCancel}>
          {tr('Cancel')}
        </button>
      )}
      {children}
    </div>
  )
}

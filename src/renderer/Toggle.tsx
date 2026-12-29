import type { ReactNode } from 'react'

/** Linha com interruptor: a linha inteira liga e desliga. */
export function Toggle({ label, desc, checked, onChange, hidden }: { label: string; desc: ReactNode; checked: boolean; onChange: (on: boolean) => void; hidden: boolean }) {
  return (
    <label className="set-row" hidden={hidden}>
      <span className="set-text">
        <b>{label}</b>
        <span className="set-desc">{desc}</span>
      </span>
      <span className="switch">
        <input type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} />
        <span className="track" aria-hidden="true" />
      </span>
    </label>
  )
}

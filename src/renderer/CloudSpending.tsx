// Quanto cada modelo pago custou, mês a mês, com o que está no Histórico deste PC.
import { useState, type CSSProperties } from 'react'
import { spending } from '../engine/cloudprice.mjs'
import { getLang, tr, trn } from '../i18n.mjs'
import { usd } from './cloudkit'
import type { Entry } from './frames'

export function CloudSpending({ history, onLimits }: { history: Entry[]; onLimits: () => void }) {
  const months = spending(history)
  const [at, setAt] = useState(0)
  const month = months.find(m => m.at === at) ?? months[0]
  if (!month) return null
  const named = (time: number) => new Date(time).toLocaleDateString(getLang(), { month: 'long', year: 'numeric' })
  return (
    <section className="cloud-stage" aria-labelledby="cloud-spending" data-cloud-spending>
      <div className="cloud-spending-head">
        <h2 id="cloud-spending" className="studio-section">
          {tr('My spending')}
        </h2>
        <label className="field">
          <span className="sr-only">{tr('Month')}</span>
          <select value={month.at} onChange={e => setAt(Number(e.target.value))}>
            {months.map(m => (
              <option key={m.at} value={m.at}>
                {`${named(m.at)} · ${usd(m.total)}`}
              </option>
            ))}
          </select>
        </label>
        <button className="btn small" onClick={onLimits}>
          {tr('Set a limit at OpenRouter')}
        </button>
      </div>
      <ul className="cloud-spending">
        {month.models.map(m => (
          <li key={m.name} style={{ '--part': m.total / month.models[0].total } as CSSProperties}>
            <span>{m.name}</span>
            <small>{trn(m.count, '{0} result', '{0} results')}</small>
            <b>{usd(m.total)}</b>
          </li>
        ))}
      </ul>
      <p className="muted">{tr('Counts what is still in your History. The whole bill is in your OpenRouter activity.')}</p>
    </section>
  )
}

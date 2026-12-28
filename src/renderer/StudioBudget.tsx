// O custo do filme nos modelos pagos e o teto que a pessoa põe nele. Só aparece quando há o que dizer: filme feito na placa não custa nada.
import { useEffect, useState } from 'react'
import { MAX_CAP } from '../engine/cloudprice.mjs'
import { shotCost } from '../engine/director.mjs'
import { tr } from '../i18n.mjs'
import { usd } from './cloudkit'
import type { CloudModel, FilmCost, FilmDoc } from './frames.d.ts'
import { message } from './message'

/** due: os planos por filmar num modelo pago. */
export function FilmBudget({ doc, crew, due, onError }: { doc: FilmDoc; crew: CloudModel[] | null; due: number[]; onError: (m: string) => void }) {
  const [cost, setCost] = useState<FilmCost | null>(null)
  const [text, setText] = useState('')
  const known = (c: FilmCost) => (setCost(c), setText(c.cap === null ? '' : String(c.cap)))
  const moved = [...(doc.orders ?? []), ...doc.clips].join()
  useEffect(() => {
    let live = true
    // O que está sendo digitado no teto não se perde quando um vídeo chega.
    const read = (first: boolean) => window.api.filmCost(doc.id).then(c => live && (first ? known(c) : setCost(c)), err => live && onError(message(err)))
    void read(cost === null)
    const off = window.api.onCloud(() => void read(false))
    return () => {
      live = false
      off()
    }
  }, [doc.id, moved])
  if (!cost || !(due.length || cost.spent || cost.waiting || cost.cap !== null)) return null
  const next = due.reduce((sum, i) => {
    const m = crew?.find(c => c.id === doc.plan.shots[i].by)
    return sum + ((m && shotCost(m, doc.plan.shots[i], doc)) || 0)
  }, 0)
  const save = () => {
    const cap = text.trim() === '' ? null : Number(text.replace(',', '.'))
    if (cap === cost.cap) return
    if (cap !== null && !(cap >= 0 && cap <= MAX_CAP)) return setText(cost.cap === null ? '' : String(cost.cap))
    window.api.filmCap(doc.id, cap).then(known, err => onError(message(err)))
  }
  return (
    <div className="field film-budget">
      <span>{tr('Cost of the film')}</span>
      <dl className="desk-facts">
        <dt>{tr('Spent')}</dt>
        <dd data-spent>{usd(cost.spent)}</dd>
        {cost.waiting > 0 && (
          <>
            <dt>{tr('On the way')}</dt>
            <dd data-waiting>{usd(cost.waiting)}</dd>
          </>
        )}
        {next > 0 && (
          <>
            <dt>{tr('Still to film')}</dt>
            <dd data-next>{usd(next)}</dd>
          </>
        )}
      </dl>
      <label>
        <span>{tr('Spending limit (USD)')}</span>
        <input type="text" inputMode="decimal" maxLength={8} value={text} placeholder={tr('No limit')} onChange={e => setText(e.target.value)} onBlur={save} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} />
      </label>
      <small>{tr('A paid shot that would pass the limit is not filmed.')}</small>
    </div>
  )
}

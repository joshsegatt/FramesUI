// A revisão de um plano na mesa do Studio: aprovar ou recusar o que saiu, pôr duas versões lado a lado e ver como cada peça foi feita.
// Tudo que aparece em "Como foi feito" vem da entrada do Histórico; o que ela não tem (custo, seed de modelo pago) não aparece.
import { useEffect, useState } from 'react'
import { ArrowsLeftRightIcon, CheckIcon, ClockCounterClockwiseIcon, XIcon } from '@phosphor-icons/react'
import { CINEMA_LABEL } from '../engine/cinema.mjs'
import { continues, keepNext, keepVersion, markShot, pickVersion, reviewOf, takesOf, versionsOf, withTake } from '../engine/director.mjs'
import { num, tr } from '../i18n.mjs'
import { usd } from './cloudkit'
import type { Entry, FilmDoc } from './frames.d.ts'
import type { Take } from '../engine/director.mjs'
import { Picker } from './StudioKit'

type Src = (file: string | null | undefined) => string | null

/** Uma peça do filme: modelo, seed, tempo, custo e o texto que o modelo recebeu. */
function Piece({ name, entry }: { name: string; entry: Entry }) {
  const paid = entry.tool === 'cloud'
  // O FastPAN2 lê uma ficha montada do roteiro, e a entrada guarda o texto corrido: a ficha está no pedido que foi ao motor.
  const [sheet, setSheet] = useState('')
  useEffect(() => {
    setSheet('')
    if (entry.model !== CINEMA_LABEL) return
    let here = true
    window.api.entryGraph(entry.file).then(
      g => here && setSheet((g as { text?: { inputs?: { text?: string } } } | null)?.text?.inputs?.text ?? ''),
      () => {},
    )
    return () => void (here = false)
  }, [entry.file, entry.model])
  return (
    <section>
      <h3>{name}</h3>
      <dl className="desk-facts">
        <dt>{tr('Model')}</dt>
        <dd>{entry.model}</dd>
        {!paid && (
          <>
            <dt>{tr('Seed')}</dt>
            <dd>{entry.seed}</dd>
          </>
        )}
        <dt>{tr('Took')}</dt>
        <dd>{tr('{0} s', num(Math.round(entry.seconds)))}</dd>
        {typeof entry.cost === 'number' && (
          <>
            <dt>{tr('Cost')}</dt>
            <dd>{usd(entry.cost)}</dd>
          </>
        )}
        <dt>{tr('Request')}</dt>
        <dd className="desk-made-text">{sheet || (entry.english ?? entry.prompt)}</dd>
      </dl>
    </section>
  )
}

/** frame de um plano que continua o anterior é o último quadro dele: ninguém o pediu a um modelo, e não entra. */
export function HowMade({ history, files }: { history: Entry[]; files: { name: string; file: string | null | undefined }[] }) {
  const found = files.flatMap(f => {
    const entry = f.file ? history.find(e => e.file === f.file) : undefined
    // O que é da pessoa não foi feito por modelo nenhum.
    return entry && entry.tool !== 'photo' ? [{ name: f.name, entry }] : []
  })
  if (!found.length) return null
  return (
    <details className="desk-made">
      <summary>{tr('How it was made')}</summary>
      {found.map(f => (
        <Piece key={f.name} {...f} />
      ))}
    </details>
  )
}

/** Outro desenho no lugar do de agora: o vídeo que havia fica guardado como versão, e os dos planos que continuam dele também. */
export const putTake = (d: FilmDoc, i: number, t: Take) => withTake(d.clips[i] ? keepVersion(d, i) : keepNext(d, i), i, t)

/** O que há de um plano para comparar: as versões guardadas e os outros desenhos do quadro de agora. */
export function othersOf(doc: FilmDoc, i: number, src: Src) {
  const all = versionsOf(doc, i)
  const now = doc.plan.shots[i].take ?? 1
  const versions = all.flatMap((v, k) => (v.n !== now && src(v.clip ?? v.frame) ? [{ key: `v${v.n}`, name: tr('Version {0}', num(k + 1)), frame: v.frame, clip: v.clip, said: v.shot.line?.text ?? v.shot.action, use: (d: FilmDoc) => pickVersion(d, i, v.n) }] : []))
  const drawings = takesOf(doc, i).flatMap((t, k) => (t.file !== doc.frames[i] && src(t.file) ? [{ key: t.file, name: tr('Drawing {0}', num(k + 1)), frame: t.file, clip: null, said: '', use: (d: FilmDoc) => putTake(d, i, t) }] : []))
  return [...versions, ...drawings]
}

/** Aprovar, recusar e comparar o plano escolhido. */
export function Review({ doc, i, history, src, change, busy }: { doc: FilmDoc; i: number; history: Entry[]; src: Src; change: (fn: (d: FilmDoc) => FilmDoc) => void; busy: boolean }) {
  const [open, setOpen] = useState(false)
  const [with_, setWith] = useState('')
  const [frame, clip] = [doc.frames[i], doc.clips[i]]
  const others = othersOf(doc, i, src)
  // Plano que perdeu o que tinha (a tesoura, outro texto): o de antes está guardado. O que continua do anterior parte do vídeo dele.
  const last = others.find(o => o.key === `v${doc.plan.shots[i].back}`)
  if (!src(clip) && !src(frame))
    return last && !continues(doc.plan, i) ? (
      <div className="desk-review">
        <button className="btn small" onClick={() => change(last.use)} disabled={busy} data-back>
          <ClockCounterClockwiseIcon size={14} />
          {tr('Bring back the last version')}
        </button>
      </div>
    ) : null
  const state = reviewOf(doc, i)
  const other = others.find(o => o.key === with_) ?? others.at(-1)
  const pieces = (v: { frame: string | null; clip: string | null }) => [
    { name: tr('Video'), file: v.clip },
    { name: tr('First frame'), file: continues(doc.plan, i) ? null : v.frame },
  ]
  const side = (v: { frame: string | null; clip: string | null }, name: string) =>
    src(v.clip) ? <video key={v.clip} src={src(v.clip)!} poster={src(v.frame) ?? undefined} controls autoPlay muted loop playsInline aria-label={name} /> : <img src={src(v.frame)!} alt={name} />
  return (
    <div className="desk-review">
      <div className="desk-verdict" role="group" aria-label={tr('Your review')}>
        <button className="btn small" aria-pressed={state === 'ok'} onClick={() => change(d => markShot(d, i, state === 'ok' ? null : 'ok'))} disabled={busy}>
          <CheckIcon size={14} weight="bold" />
          {tr('Approve')}
        </button>
        <button className="btn small" aria-pressed={state === 'no'} onClick={() => change(d => markShot(d, i, state === 'no' ? null : 'no'))} disabled={busy}>
          <XIcon size={14} weight="bold" />
          {tr('Reject')}
        </button>
        {other && (
          <button className="btn small" onClick={() => setOpen(true)}>
            <ArrowsLeftRightIcon size={14} />
            {tr('Compare')}
          </button>
        )}
      </div>
      {state === 'no' && <small>{tr('The next step makes this shot again, and this version is kept.')}</small>}
      {state === 'old' && <small>{tr('Out of date: something this shot uses may have changed after it was made. The next step makes it again; approve it to keep it as it is.')}</small>}
      <HowMade history={history} files={pieces({ frame, clip })} />
      {other && (
        <Picker open={open} onClose={() => setOpen(false)} title={tr('Shot {0}', num(i + 1))} about={tr('The one in the film and another one, side by side. The one you do not use is kept.')} className="studio-compare">
          <div className="studio-compare-body">
            {others.length > 1 && (
              <div className="desk-takes" role="group" aria-label={tr('Compare with')}>
                {others.map(o => (
                  <button key={o.key} className="desk-take" aria-pressed={o.key === other.key} onClick={() => setWith(o.key)} aria-label={o.name} title={o.name}>
                    {src(o.frame) ? <img src={src(o.frame)!} alt="" /> : <span>{o.name}</span>}
                  </button>
                ))}
              </div>
            )}
            <div className="studio-compare-pair" data-format={doc.format}>
              <figure>
                <figcaption>{tr('In the film')}</figcaption>
                {side({ frame, clip }, tr('In the film'))}
                <p>{doc.plan.shots[i].line?.text ?? doc.plan.shots[i].action}</p>
                <HowMade history={history} files={pieces({ frame, clip })} />
              </figure>
              <figure>
                <figcaption>{other.name}</figcaption>
                {side(other, other.name)}
                <p>{other.said || (doc.plan.shots[i].line?.text ?? doc.plan.shots[i].action)}</p>
                <HowMade history={history} files={pieces(other)} />
                <button
                  className="btn primary"
                  disabled={busy}
                  onClick={() => {
                    change(other.use)
                    setOpen(false)
                  }}
                >
                  {tr('Use this one')}
                </button>
                {clip && !other.clip && <small>{tr('This one has no video yet: the shot is filmed again.')}</small>}
              </figure>
            </div>
          </div>
        </Picker>
      )}
    </div>
  )
}

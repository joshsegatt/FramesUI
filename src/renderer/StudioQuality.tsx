// O capricho dos vídeos de um filme (Quality em director.mjs), com quanto deve demorar filmar o que falta em cada nível.
import type { CSSProperties } from 'react'
import { BEST_TAKES, canDraft, clipDue, filmsHere, type Quality } from '../engine/director.mjs'
import { filmingSeconds } from '../engine/pace.mjs'
import { msg, num, tr } from '../i18n.mjs'
import type { Entry, FilmDoc } from './frames.d.ts'

const LEVELS: [Quality | undefined, string, string][] = [
  ['draft', msg('Draft'), msg('Smaller videos, to see the film sooner. In Good or Best, the drafts are filmed again from the same frames.')],
  [undefined, msg('Good'), msg('One video for each shot.')],
  ['best', msg('Best'), msg('Three videos for each shot. The first one that passes the check stays, and you can compare them and swap.')],
]

export function QualityPick({ doc, history, has, onPick, disabled }: { doc: FilmDoc; history: Entry[]; has: (file: string | null | undefined) => boolean; onPick: (q: Quality | undefined) => void; disabled: boolean }) {
  const levels = LEVELS.filter(([k]) => k !== 'draft' || canDraft(doc.plan.studio))
  const at = Math.max(0, levels.findIndex(([k]) => k === doc.quality))
  const { shots } = doc.plan
  // Os planos que este PC ainda filma; os pagos têm o preço e o tempo deles.
  const due = shots.filter((s, i) => (!has(doc.clips[i]) || clipDue(doc, i)) && !doc.orders?.[i] && (!s.by || filmsHere(doc.plan, s)))
  const takes = doc.quality === 'best' ? BEST_TAKES : 1
  const seconds = due.length ? filmingSeconds(history, { studio: doc.plan.studio, draft: doc.quality === 'draft', duration: takes * due.reduce((n, s) => n + s.seconds, 0) }) : null
  return (
    <div className="field" data-quality={doc.quality ?? 'good'}>
      <span>{tr('Quality of the videos')}</span>
      <div className="tabs slide" role="group" aria-label={tr('Quality of the videos')} style={{ '--i': at, '--n': levels.length } as CSSProperties}>
        {levels.map(([k, name], i) => (
          <button key={name} aria-pressed={i === at} disabled={disabled} onClick={() => onPick(k)}>
            {tr(name)}
          </button>
        ))}
      </div>
      <small>{tr(levels[at][2])}</small>
      {seconds !== null && (
        <small data-filming>
          {tr('Filming what is left: {0}, from your last shots on this computer.', seconds < 90 ? tr('about {0} s', num(seconds)) : tr('about {0} min', num(Math.round(seconds / 60))))}
        </small>
      )}
      {doc.quality === 'best' && !due.length && <small>{tr('The shots already filmed stay as they are. Redo the video of one to get three of it.')}</small>}
    </div>
  )
}

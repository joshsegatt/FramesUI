// Modo Diretor (src/engine/director.mjs, docs/modo-diretor.md): da ideia ao filme, uma etapa por vez e nada antes do clique.
// 1. Roteiro: o modelo de texto local escreve os planos; a pessoa edita enquadramento, câmera, segundos e ação.
// 2. Elenco: a folha de cada personagem e a imagem de cada lugar, para aprovar ou refazer antes de qualquer vídeo.
// 3. Storyboard: o primeiro quadro de cada plano, com as folhas de referência; o modelo que vê confere cada um e refaz uma vez o
//    que não bate. O plano que continua o anterior começa no último quadro dele (feito na etapa dos vídeos).
// 4. Planos: cada quadro vira vídeo no Wan 2.2 5B, com o movimento de câmera do plano.
// 5. Filme: os planos juntos, na ordem, num vídeo só.
import { useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { ArrowClockwiseIcon, FilmSlateIcon, SparkleIcon, TrashIcon, WarningIcon, XIcon } from '@phosphor-icons/react'
import { newRun, type Run } from './queue'
import { CAMERAS, FILM_FORMATS, MAX_FILM, MAX_SHOT, MIN_FILM, MIN_SHOT, SIZES } from '../engine/director.mjs'
import { msg, num, tr, trn } from '../i18n.mjs'
import type { Camera, EditInfo, Entry, FilmDoc, FilmFormat, FilmPlan, FilmShot, ShotSize } from './frames.d.ts'

interface Props {
  history: Entry[]
  klein: EditInfo | null
  enqueue: (run: Run) => void
  leave: (id: string) => void
  onResults: (entries: Entry[]) => void
  onDownloadKlein: () => void
}

const SIZE_NAMES: Record<ShotSize, string> = {
  wide: msg('Wide'),
  medium: msg('Medium'),
  close: msg('Close-up'),
  extreme_close: msg('Extreme close-up'),
  over_shoulder: msg('Over the shoulder'),
}
const CAMERA_NAMES: Record<Camera, string> = {
  static: msg('Still camera'),
  push_in: msg('Push in'),
  pull_out: msg('Pull out'),
  pan_left: msg('Pan left'),
  pan_right: msg('Pan right'),
  tilt_up: msg('Tilt up'),
  tilt_down: msg('Tilt down'),
  tracking: msg('Tracking'),
  orbit: msg('Orbit'),
  handheld: msg('Handheld'),
}
const LENGTHS = [10, 15, 20, 30].filter(s => s >= MIN_FILM && s <= MAX_FILM)
const newId = () => crypto.randomUUID().slice(0, 12)
const newSeed = () => Math.floor(Math.random() * 2 ** 31)
const message = (err: unknown) => (err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(err))

// O filme aberto fica fora do componente: cada etapa leva minutos, e sair da página no meio não pode perder o que chega.
type Work = { doc: FilmDoc | null; making: Set<string>; dirty: boolean }
let work: Work = { doc: null, making: new Set(), dirty: false }
const listeners = new Set<() => void>()
const setWork = (fn: (w: Work) => Work) => {
  const next = fn(work)
  if (next === work) return
  work = next
  listeners.forEach(l => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
/** Muda o filme aberto, só se ele ainda for o mesmo (o resultado de outro filme não entra neste). */
const patch = (id: string, fn: (d: FilmDoc) => FilmDoc) => setWork(w => (w.doc?.id === id ? { ...w, doc: fn(w.doc), dirty: true } : w))
const setAt = <T,>(list: T[], i: number, v: T) => list.map((x, k) => (k === i ? v : x))
const setMaking = (keys: string[], on: boolean) => setWork(w => ({ ...w, making: on ? new Set([...w.making, ...keys]) : new Set([...w.making].filter(k => !keys.includes(k))) }))
const docNow = (id: string) => (work.doc?.id === id ? work.doc : null)
let saveTimer: ReturnType<typeof setTimeout> | undefined
subscribe(() => {
  if (!work.doc || !work.dirty) return
  clearTimeout(saveTimer)
  const doc = work.doc
  saveTimer = setTimeout(() => void window.api.filmSave({ doc }).catch(() => {}), 500)
})

/** O plano começa no último quadro do anterior. @param {FilmPlan} plan @param {number} i */
const continues = (plan: FilmPlan, i: number) => i > 0 && plan.shots[i - 1].after === 'continue'

export function Director({ history, klein, enqueue, leave, onResults, onDownloadKlein }: Props) {
  const { doc, making } = useSyncExternalStore(subscribe, () => work)
  const [idea, setIdea] = useState('')
  const [format, setFormat] = useState<FilmFormat>('9:16')
  const [seconds, setSeconds] = useState(15)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<FilmDoc[]>([])
  const known = useMemo(() => new Set(history.map(e => e.file)), [history])
  useEffect(() => {
    if (!doc) window.api.films().then(setSaved, () => {})
  }, [doc])

  const open = (next: FilmDoc | null) => setWork(w => ({ ...w, doc: next, dirty: false }))

  async function write() {
    if (!idea.trim() || busy) return
    setBusy('plan')
    setError('')
    try {
      const plan = await window.api.directorPlan({ idea: idea.trim(), format, seconds })
      const n = plan.shots.length
      setWork(w => ({ ...w, dirty: true, doc: { id: newId(), idea: idea.trim(), format, seconds, plan, sheets: {}, frames: Array(n).fill(null), odd: Array(n).fill(null), clips: Array(n).fill(null), seed: newSeed() } }))
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(null)
    }
  }

  /** Um pedido na fila, com o rótulo que a fila mostra. */
  async function queued<T extends Entry>(view: Run['view'], label: string, call: (run: string) => Promise<T>) {
    const run = crypto.randomUUID()
    enqueue(newRun(run, view, label))
    try {
      const e = await call(run)
      onResults([e])
      return e
    } catch (err) {
      setError(message(err))
      return null
    } finally {
      leave(run)
    }
  }

  /** Folha do personagem ou imagem do lugar. */
  async function makeSheet(d: FilmDoc, id: string, seed: number) {
    setMaking([id], true)
    const name = [...d.plan.cast, ...d.plan.places].find(m => m.id === id)?.name ?? id
    const e = await queued('image', tr('Director: {0}', name), run => window.api.directorStill(run, { film: d.id, plan: d.plan, format: d.format, id, seed }))
    if (e) patch(d.id, x => ({ ...x, sheets: { ...x.sheets, [id]: e.file }, frames: x.frames.map(() => null), odd: x.odd.map(() => null), clips: x.clips.map(() => null), film: undefined }))
    setMaking([id], false)
  }
  async function makeCast(only?: string) {
    if (!doc) return
    const d = doc
    setError('')
    const ids = only ? [only] : [...d.plan.cast, ...d.plan.places].map(m => m.id).filter(id => !(d.sheets[id] && known.has(d.sheets[id])))
    await Promise.all(ids.map((id, k) => makeSheet(d, id, only ? newSeed() : d.seed + k)))
  }

  /** O primeiro quadro de um plano, conferido contra as folhas; o que não bate é refeito uma vez, e se ainda não bater fica o aviso. */
  async function makeFrame(d: FilmDoc, i: number, seed: number, retry = true): Promise<void> {
    const key = `frame${i}`
    setMaking([key], true)
    const e = await queued('image', tr('Director: shot {0}', num(i + 1)), run => window.api.directorStill(run, { film: d.id, plan: d.plan, format: d.format, shot: i, sheets: d.sheets, seed }))
    if (e) patch(d.id, x => ({ ...x, frames: setAt(x.frames, i, e.file), odd: setAt(x.odd, i, null), clips: setAt(x.clips, i, null), film: undefined }))
    setMaking([key], false)
    const shot = d.plan.shots[i]
    if (!e || !shot.cast.some(id => d.sheets[id])) return
    try {
      setMaking([key], true)
      const check = await window.api.directorCheck({ plan: d.plan, shot: i, frame: e.file, sheets: d.sheets })
      setMaking([key], false)
      if (check?.ok !== false) return
      if (retry && docNow(d.id)?.frames[i] === e.file) return makeFrame(d, i, newSeed(), false)
      patch(d.id, x => (x.frames[i] === e.file ? { ...x, odd: setAt(x.odd, i, check.why || tr('Does not match the cast')) } : x))
    } catch (err) {
      setMaking([key], false)
      setError(message(err))
    }
  }
  async function makeFrames(only?: number) {
    if (!doc) return
    const d = doc
    setError('')
    const list = d.plan.shots.map((_, i) => i).filter(i => (only === undefined ? !continues(d.plan, i) && !(d.frames[i] && known.has(d.frames[i]!)) : i === only))
    await Promise.all(list.map(i => makeFrame(d, i, only === undefined ? d.seed + 100 + i : newSeed())))
  }

  /** Os vídeos na ordem: o plano que continua o anterior ganha antes o último quadro dele. */
  async function makeClips(only?: number) {
    if (!doc) return
    const id = doc.id
    setError('')
    setBusy('clips')
    try {
      for (let i = 0; i < doc.plan.shots.length; i++) {
        const d = docNow(id)
        if (!d) return
        if (only !== undefined ? i !== only : d.clips[i] && known.has(d.clips[i]!)) continue
        const key = `clip${i}`
        setMaking([key], true)
        let frame = d.frames[i]
        if (continues(d.plan, i)) {
          const prev = d.clips[i - 1]
          if (!prev) {
            setMaking([key], false)
            continue
          }
          const e = await queued('image', tr('Director: shot {0}', num(i + 1)), run => window.api.directorStill(run, { film: id, plan: d.plan, format: d.format, shot: i, from: prev }))
          frame = e?.file ?? null
          if (e) patch(id, x => ({ ...x, frames: setAt(x.frames, i, e.file) }))
        }
        if (frame) {
          const f = frame
          const e = await queued('video', tr('Director: video of shot {0}', num(i + 1)), run => window.api.directorClip(run, { film: id, plan: d.plan, format: d.format, shot: i, frame: f, seed: only === undefined ? d.seed + 200 + i : newSeed() }))
          // O plano seguinte que continua este começava no último quadro do vídeo de antes: sai, para ser feito de novo.
          if (e) patch(id, x => (x.plan.shots[i].after === 'continue' && i + 1 < x.clips.length ? { ...x, clips: setAt(setAt(x.clips, i, e.file), i + 1, null), frames: setAt(x.frames, i + 1, null), film: undefined } : { ...x, clips: setAt(x.clips, i, e.file), film: undefined }))
        }
        setMaking([key], false)
      }
    } finally {
      setBusy(null)
    }
  }

  async function assemble() {
    if (!doc) return
    const d = doc
    setError('')
    setBusy('film')
    const e = await queued('video', tr('Director: film'), run => window.api.directorFilm(run, { film: d.id, title: d.plan.title, clips: d.clips.filter((c): c is string => !!c) }))
    if (e) patch(d.id, x => ({ ...x, film: e.file }))
    setBusy(null)
  }

  /** Mudou o plano: o que foi feito dele (e o filme) sai, para não ficar um quadro de outro roteiro. */
  function editShot(i: number, change: Partial<FilmShot>) {
    if (!doc) return
    patch(doc.id, x => ({ ...x, plan: { ...x.plan, shots: setAt(x.plan.shots, i, { ...x.plan.shots[i], ...change }) }, frames: setAt(x.frames, i, null), odd: setAt(x.odd, i, null), clips: setAt(x.clips, i, null), film: undefined }))
  }
  function editMember(kind: 'cast' | 'places', id: string, look: string) {
    if (!doc) return
    patch(doc.id, x => {
      const sheets = { ...x.sheets }
      delete sheets[id]
      return { ...x, sheets, plan: { ...x.plan, [kind]: x.plan[kind].map(m => (m.id === id ? { ...m, look } : m)) } }
    })
  }
  function dropShot(i: number) {
    if (!doc || doc.plan.shots.length <= 2) return
    const drop = <T,>(l: T[]) => l.filter((_, k) => k !== i)
    // O plano antes do tirado continuava nele: só continua no seguinte se for o mesmo lugar.
    patch(doc.id, x => ({ ...x, plan: { ...x.plan, shots: drop(x.plan.shots).map((s, k, all) => (s.after === 'continue' && all[k + 1]?.place !== s.place ? { ...s, after: 'cut' } : s)) }, frames: drop(x.frames), odd: drop(x.odd), clips: drop(x.clips), film: undefined }))
  }

  if (klein?.missing)
    return (
      <section className="page director">
        <header>
          <h1>{tr('Director')}</h1>
        </header>
        <div className="carousel-empty">
          <p>{tr('The Director uses FLUX.2 Klein for the cast and the storyboard: {0} to download the first time.', `${num(Math.round(klein.toGet / 1e8) / 10)} GB`)}</p>
          <button className="btn primary" onClick={onDownloadKlein}>
            {tr('Download')}
          </button>
        </div>
      </section>
    )

  const plan = doc?.plan
  const members = plan ? [...plan.cast.map(m => ({ ...m, kind: 'cast' as const })), ...plan.places.map(m => ({ ...m, kind: 'places' as const }))] : []
  const has = (f: string | null | undefined) => !!f && known.has(f)
  const castReady = !!doc && members.every(m => has(doc.sheets[m.id]))
  const framesReady = !!doc && plan!.shots.every((_, i) => continues(plan!, i) || has(doc.frames[i]))
  const clipsReady = !!doc && doc.clips.every(has)
  const total = plan ? plan.shots.reduce((s, x) => s + x.seconds, 0) : 0
  const thumb = (file: string | null | undefined) => (has(file) ? `frames://output/${encodeURIComponent(file!)}` : null)

  return (
    <section className="page director" data-format={doc?.format ?? format}>
      <header>
        <h1>{tr('Director')}</h1>
        <span>{tr('From an idea to a short film: script, cast, storyboard, shots and the cut, on your computer.')}</span>
        {doc && (
          <button className="btn small" onClick={() => open(null)}>
            <XIcon size={14} />
            {tr('New film')}
          </button>
        )}
      </header>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!doc || !plan ? (
        <div className="carousel-start">
          <label className="field">
            <span>{tr('What is the film about?')}</span>
            <textarea value={idea} onChange={e => setIdea(e.target.value)} rows={3} maxLength={2000} placeholder={tr('e.g. a lone astronaut finds a glowing door in the desert and steps through it')} />
          </label>
          <div className="carousel-options">
            <div className="field">
              <span>{tr('Format')}</span>
              <div className="tabs slide" role="group" aria-label={tr('Format')} style={{ '--i': FILM_FORMATS.indexOf(format), '--n': FILM_FORMATS.length } as CSSProperties}>
                {FILM_FORMATS.map(f => (
                  <button key={f} aria-pressed={format === f} onClick={() => setFormat(f as FilmFormat)}>
                    {f === '9:16' ? tr('Vertical 9:16') : tr('Horizontal 16:9')}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <span>{tr('Length')}</span>
              <div className="tabs slide" role="group" aria-label={tr('Length')} style={{ '--i': LENGTHS.indexOf(seconds), '--n': LENGTHS.length } as CSSProperties}>
                {LENGTHS.map(s => (
                  <button key={s} aria-pressed={seconds === s} onClick={() => setSeconds(s)}>
                    {tr('{0} s', num(s))}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <button className="btn primary" onClick={() => void write()} disabled={!idea.trim() || !!busy} aria-busy={busy === 'plan'}>
            <SparkleIcon size={16} weight="fill" />
            {busy === 'plan' ? tr('Writing the script…') : tr('Write the script')}
          </button>
          {saved.length > 0 && (
            <div className="carousel-saved">
              <h2>{tr('Your films')}</h2>
              <ul>
                {saved.map(d => (
                  <li key={d.id}>
                    <button className="btn small" onClick={() => open(d)}>
                      {d.plan.title} · {trn(d.plan.shots.length, '{0} shot', '{0} shots')}
                    </button>
                    <button
                      className="btn small icon-only"
                      onClick={() => {
                        void window.api.filmDelete({ id: d.id })
                        setSaved(list => list.filter(x => x.id !== d.id))
                      }}
                      aria-label={tr('Delete {0}', d.plan.title)}
                      title={tr('Deletes the film; its pictures and videos stay in the History')}
                    >
                      <TrashIcon size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="director-work">
          <div className="director-title">
            <h2>{plan.title}</h2>
            <p>{plan.logline}</p>
            <p className="director-look">
              {tr('Look')}: {plan.look} · {trn(plan.shots.length, '{0} shot', '{0} shots')} · {tr('{0} s', num(total))}
            </p>
          </div>

          <section className="director-step" aria-labelledby="director-cast">
            <div className="director-step-head">
              <h3 id="director-cast">{tr('Cast and places')}</h3>
              <p>{tr('Approve how each character and place looks before any video: they are the reference of every shot.')}</p>
              {!castReady && (
                <button className="btn primary" onClick={() => void makeCast()} disabled={making.size > 0 || !!busy}>
                  <SparkleIcon size={16} weight="fill" />
                  {tr('Make the cast')}
                </button>
              )}
            </div>
            <ul className="director-cast">
              {members.map(m => (
                <li key={m.id}>
                  <div className="director-pic" aria-busy={making.has(m.id)}>
                    {thumb(doc.sheets[m.id]) ? <img src={thumb(doc.sheets[m.id])!} alt={m.name} /> : <span>{making.has(m.id) ? tr('Making…') : m.kind === 'cast' ? tr('Character') : tr('Place')}</span>}
                  </div>
                  <strong>{m.name}</strong>
                  <textarea value={m.look} onChange={e => editMember(m.kind, m.id, e.target.value)} rows={3} aria-label={tr('How {0} looks', m.name)} />
                  {has(doc.sheets[m.id]) && (
                    <button className="btn small" onClick={() => void makeCast(m.id)} disabled={making.has(m.id)}>
                      <ArrowClockwiseIcon size={14} />
                      {tr('Redo')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="director-step" aria-labelledby="director-shots">
            <div className="director-step-head">
              <h3 id="director-shots">{tr('Shots')}</h3>
              <p>{tr('The first frame of each shot comes from the cast; then each frame becomes video with its camera move.')}</p>
              {castReady && !framesReady && making.size === 0 && (
                <button className="btn primary" onClick={() => void makeFrames()} disabled={making.size > 0 || !!busy}>
                  <SparkleIcon size={16} weight="fill" />
                  {tr('Make the storyboard')}
                </button>
              )}
              {castReady && framesReady && !clipsReady && making.size === 0 && (
                <button className="btn primary" onClick={() => void makeClips()} disabled={making.size > 0 || !!busy} aria-busy={busy === 'clips'}>
                  <FilmSlateIcon size={16} weight="fill" />
                  {busy === 'clips' ? tr('Filming the shots…') : tr('Film the shots')}
                </button>
              )}
            </div>
            <ol className="director-shots">
              {plan.shots.map((s, i) => {
                const pic = thumb(doc.clips[i] ? null : doc.frames[i])
                const clip = thumb(doc.clips[i])
                const busyHere = making.has(`frame${i}`) || making.has(`clip${i}`)
                return (
                  <li key={i}>
                    <div className="director-pic" aria-busy={busyHere}>
                      {clip ? (
                        <video src={clip} muted loop playsInline controls aria-label={tr('Shot {0}', num(i + 1))} />
                      ) : pic ? (
                        <img src={pic} alt={tr('Shot {0}', num(i + 1))} />
                      ) : (
                        <span>{busyHere ? tr('Making…') : continues(plan, i) ? tr('Starts where shot {0} ends', num(i)) : num(i + 1)}</span>
                      )}
                    </div>
                    <div className="director-shot">
                      <div className="carousel-row">
                        <strong>{tr('Shot {0}', num(i + 1))}</strong>
                        <select value={s.size} onChange={e => editShot(i, { size: e.target.value as ShotSize })} aria-label={tr('Framing')}>
                          {SIZES.map(x => (
                            <option key={x} value={x}>
                              {tr(SIZE_NAMES[x as ShotSize])}
                            </option>
                          ))}
                        </select>
                        <select value={s.camera} onChange={e => editShot(i, { camera: e.target.value as Camera })} aria-label={tr('Camera')}>
                          {CAMERAS.map(x => (
                            <option key={x} value={x}>
                              {tr(CAMERA_NAMES[x as Camera])}
                            </option>
                          ))}
                        </select>
                        <select value={s.seconds} onChange={e => editShot(i, { seconds: Number(e.target.value) })} aria-label={tr('Seconds')}>
                          {Array.from({ length: MAX_SHOT - MIN_SHOT + 1 }, (_, k) => MIN_SHOT + k).map(x => (
                            <option key={x} value={x}>
                              {tr('{0} s', num(x))}
                            </option>
                          ))}
                        </select>
                        <button className="btn small icon-only" onClick={() => dropShot(i)} disabled={plan.shots.length <= 2 || busyHere} aria-label={tr('Remove shot {0}', num(i + 1))}>
                          <TrashIcon size={14} />
                        </button>
                      </div>
                      {s.beat && <p className="director-beat">{s.beat}</p>}
                      <textarea value={s.action} onChange={e => editShot(i, { action: e.target.value })} rows={2} aria-label={tr('What happens in shot {0}', num(i + 1))} />
                      {doc.odd[i] && (
                        <p className="director-odd">
                          <WarningIcon size={14} weight="fill" />
                          {tr('Check this frame: {0}', doc.odd[i]!)}
                        </p>
                      )}
                      <div className="carousel-row">
                        {castReady && !continues(plan, i) && has(doc.frames[i]) && (
                          <button className="btn small" onClick={() => void makeFrames(i)} disabled={busyHere || !!busy}>
                            <ArrowClockwiseIcon size={14} />
                            {tr('Redo the frame')}
                          </button>
                        )}
                        {has(doc.clips[i]) && (
                          <button className="btn small" onClick={() => void makeClips(i)} disabled={busyHere || !!busy}>
                            <ArrowClockwiseIcon size={14} />
                            {tr('Redo the video')}
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ol>
          </section>

          {clipsReady && (
            <section className="director-step" aria-labelledby="director-film">
              <div className="director-step-head">
                <h3 id="director-film">{tr('Film')}</h3>
                <p>{tr('The shots joined in order. The film is in the History, like every shot.')}</p>
                <button className="btn primary" onClick={() => void assemble()} disabled={making.size > 0 || !!busy} aria-busy={busy === 'film'}>
                  <FilmSlateIcon size={16} weight="fill" />
                  {doc.film ? tr('Assemble again') : tr('Assemble the film')}
                </button>
              </div>
              {thumb(doc.film) && <video className="director-film" src={thumb(doc.film)!} controls playsInline aria-label={plan.title} />}
            </section>
          )}
        </div>
      )}
    </section>
  )
}

// Modo Diretor (src/engine/director.mjs, docs/modo-diretor.md), dentro do Studio: da ideia ao filme, uma etapa por vez e nada
// antes do clique.
// 1. Roteiro: o modelo de texto local escreve os planos.
// 2. Elenco: a folha de cada personagem e a imagem de cada lugar, para aprovar ou refazer antes de qualquer vídeo.
// 3. Storyboard: o primeiro quadro de cada plano, com as folhas de referência; o modelo que vê confere cada um e refaz uma vez o
//    que não bate. O plano que continua o anterior começa no último quadro dele (feito na etapa dos vídeos).
// 4. Planos: cada quadro vira vídeo no Wan 2.2 5B, com o movimento de câmera do plano.
// 5. Filme: os planos juntos, na ordem, num vídeo só.
// O filme aberto é a mesa: as etapas no topo, o elenco em fichas, os planos em cartões ligados (linha cheia continua, tracejada
// corta; clicar na linha troca; arrastar o cartão muda a ordem), a linha do tempo embaixo e, à direita, o painel do que está
// escolhido. As regras do que deixa de valer a cada mudança estão em director.mjs (moveShot, editShot, duplicateShot, dropShot).
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CheckIcon,
  CopySimpleIcon,
  FilmSlateIcon,
  LinkSimpleIcon,
  ScissorsIcon,
  SparkleIcon,
  TrashIcon,
  WarningIcon,
  BookmarkSimpleIcon,
  XIcon,
  PlayIcon,
  AtIcon,
} from '@phosphor-icons/react'
import { Studio, type StudioKey } from './Studio'
import { newRun, type Run } from './queue'
import { CAMERAS, strayedBefore, dropShot, duplicateShot, editShot, FILM_FORMATS, LOOK_KEYS, LOOKS, MAX_FILM, MAX_IN_SHOT, MAX_SHOT, MAX_SHOTS, MIN_FILM, MIN_SHOT, moveShot, REQUIRED_TRAITS, restyle, SIZES, TRAITS } from '../engine/director.mjs'
import { CAMERA_NAMES, cameraArt, Chip, LOOK_NAMES, lookArt, LookPicker, ShotPicker, SIZE_NAMES, sizeArt, Thumb, useLoops, type LookKey } from './StudioKit'
import { msg, num, tr, trn } from '../i18n.mjs'
import type { Camera, EditInfo, Entry, FilmDoc, FilmElement, FilmFormat, FilmMember, FilmPlan, ShotSize, Trait } from './frames.d.ts'
import { confirmDelete } from './Confirm'

interface Props {
  history: Entry[]
  klein: EditInfo | null
  enqueue: (run: Run) => void
  leave: (id: string) => void
  onResults: (entries: Entry[]) => void
  onDownloadKlein: () => void
}

const STEPS = [msg('Cast'), msg('Storyboard'), msg('Shots'), msg('Film')]
// A ficha do personagem, campo a campo (o texto vai ao inglês quando o filme usa).
const TRAIT_NAMES: Record<Trait, string> = {
  face: msg('Face'),
  skin: msg('Skin'),
  eyes: msg('Eyes'),
  hair: msg('Hair'),
  body: msg('Body'),
  hands: msg('Hands'),
  outfit: msg('Outfit'),
  feet: msg('Feet'),
  movement: msg('Movement'),
}
const LENGTHS = [10, 15, 20, 30].filter(s => s >= MIN_FILM && s <= MAX_FILM)
const SECONDS = Array.from({ length: MAX_SHOT - MIN_SHOT + 1 }, (_, k) => MIN_SHOT + k)
const newId = () => crypto.randomUUID().slice(0, 12)
const newSeed = () => Math.floor(Math.random() * 2 ** 31)
const message = (err: unknown) => (err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(err))

// O filme aberto (e o studio escolhido) fica fora do componente: cada etapa leva minutos, e sair da página no meio não pode perder o
// que chega.
type Work = { doc: FilmDoc | null; studio: StudioKey | null; making: Set<string>; dirty: boolean }
let work: Work = { doc: null, studio: null, making: new Set(), dirty: false }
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
// Filmes fechados enquanto alguma etapa deles roda: o resultado que chega entra no filme e vai para o disco, e abrir de novo mostra.
const shelf = new Map<string, FilmDoc>()
/** Muda um filme: o aberto na tela, ou o fechado com trabalho em andamento (gravado na hora). */
const patch = (id: string, fn: (d: FilmDoc) => FilmDoc) => {
  if (work.doc?.id === id) return setWork(w => ({ ...w, doc: fn(w.doc!), dirty: true }))
  const d = shelf.get(id)
  if (!d) return
  const next = fn(d)
  shelf.set(id, next)
  void window.api.filmSave({ doc: next }).catch(() => {})
}
const docNow = (id: string) => (work.doc?.id === id ? work.doc : (shelf.get(id) ?? null))
/** O que está sendo feito, por filme: `<filme>:frame2`, `<filme>:clips`... */
const mk = (id: string, key: string) => `${id}:${key}`
const setAt = <T,>(list: T[], i: number, v: T) => list.map((x, k) => (k === i ? v : x))
const setMaking = (keys: string[], on: boolean) => setWork(w => ({ ...w, making: on ? new Set([...w.making, ...keys]) : new Set([...w.making].filter(k => !keys.includes(k))) }))
let saveTimer: ReturnType<typeof setTimeout> | undefined
subscribe(() => {
  if (!work.doc || !work.dirty) return
  clearTimeout(saveTimer)
  const doc = work.doc
  // Grava o filme como ele está quando o timer dispara, não como estava 500 ms antes: fechado com uma etapa rodando, o resultado
  // que chegou nesse meio tempo já foi para o disco (patch) e a cópia velha o apagava (achado do Codex no #80).
  saveTimer = setTimeout(() => void window.api.filmSave({ doc: docNow(doc.id) ?? doc }).catch(() => {}), 500)
})

/** O look pronto que o texto do filme é (nenhum: o roteiro escreveu o dele, ou a pessoa mudou). */
const lookOf = (text: string) => LOOK_KEYS.find(k => LOOKS[k] === text) ?? null

/** O plano começa no último quadro do anterior. */
const continues = (plan: FilmPlan, i: number) => i > 0 && plan.shots[i - 1].after === 'continue'

type Pick = { kind: 'film' } | { kind: 'shot'; i: number } | { kind: 'member'; id: string }

export function Director({ history, klein, enqueue, leave, onResults, onDownloadKlein }: Props) {
  const { doc, studio, making } = useSyncExternalStore(subscribe, () => work)
  const [idea, setIdea] = useState('')
  const [format, setFormat] = useState<FilmFormat>('9:16')
  const [seconds, setSeconds] = useState(15)
  const [writing, setWriting] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<FilmDoc[]>([])
  const [pick, setPick] = useState<Pick>({ kind: 'film' })
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null)
  // Elementos salvos; os escolhidos com "@" (ou na entrada) para o próximo roteiro; e o "@" que está sendo digitado.
  const [elements, setElements] = useState<FilmElement[]>([])
  const [picked, setPicked] = useState<FilmElement[]>([])
  const [mention, setMention] = useState<{ query: string; at: number; k: number } | null>(null)
  const ideaBox = useRef<HTMLTextAreaElement>(null)
  // O look escolhido na ideia ("auto": o do roteiro), o seletor aberto e a estreia do filme pronto.
  const [look, setLook] = useState<LookKey | 'auto'>('auto')
  const [picker, setPicker] = useState<null | 'look' | 'restyle' | 'size' | 'camera'>(null)
  const premiere = useRef<HTMLDialogElement>(null)
  // A lista do "@" fecha um pouco depois de o campo perder o foco (o clique numa opção chega antes); a ficha Elementos cancela.
  const blurTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const loops = useLoops<HTMLDivElement>()
  // Outro filme aberto (ou a volta ao Studio): nenhum seletor fica aberto de antes.
  useEffect(() => setPicker(null), [doc?.id, studio])
  const known = useMemo(() => new Set(history.map(e => e.file)), [history])
  useEffect(() => {
    if (doc) return
    window.api.films().then(setSaved, () => {})
    window.api.elements().then(setElements, () => {})
  }, [doc])

  // Os filmes de hoje são todos do Cinema, o único studio pronto. O filme que sai da tela fica na prateleira (shelf).
  const shelve = () => work.doc && shelf.set(work.doc.id, work.doc)
  const open = (next: FilmDoc | null) => {
    shelve()
    setError('')
    setPick({ kind: 'film' })
    setWork(w => ({ ...w, doc: next && (shelf.get(next.id) ?? next), studio: next ? 'cinema' : w.studio, dirty: false }))
  }
  const home = () => {
    shelve()
    setError('')
    setWork(w => ({ ...w, doc: null, studio: null, dirty: false }))
  }

  async function write() {
    if (!idea.trim() || writing) return
    setWriting(true)
    setError('')
    try {
      const written = await window.api.directorPlan({ idea: idea.trim(), format, seconds, elements: picked.map(e => ({ id: e.id })) })
      // O look pronto troca o que o roteiro escreveu, antes de qualquer folha.
      const plan = look === 'auto' ? written : { ...written, look: LOOKS[look] }
      const n = plan.shots.length
      // O elemento de mesmo nome já tem a folha: ela entra no filme e o elenco não é refeito.
      const sheets: Record<string, string> = {}
      const linked: Record<string, string> = {}
      for (const [kind, list] of [['cast', plan.cast], ['places', plan.places]] as const)
        for (const m of list) {
          const e = picked.find(x => x.kind === kind && x.name.trim().toLowerCase() === m.name.trim().toLowerCase())
          if (!e) continue
          linked[m.id] = e.id
          // A imagem de um lugar salvo é de outro visual quando a pessoa escolheu um look pronto: ele é refeito no novo.
          if (e.sheet && known.has(e.sheet) && (kind === 'cast' || look === 'auto')) sheets[m.id] = e.sheet
        }
      // O filme que estava aberto (a pessoa abriu um projeto enquanto o roteiro era escrito) vai para a prateleira: o que chegar dele
      // não se perde.
      shelve()
      setWork(w => ({ ...w, studio: 'cinema', dirty: true, doc: { id: newId(), idea: idea.trim(), format, seconds, plan, sheets, elements: linked, frames: Array(n).fill(null), odd: Array(n).fill(null), clips: Array(n).fill(null), seed: newSeed() } }))
      setPicked([])
      setPick({ kind: 'film' })
    } catch (err) {
      setError(message(err))
    } finally {
      setWriting(false)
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
    setMaking([mk(d.id, id)], true)
    const name = [...d.plan.cast, ...d.plan.places].find(m => m.id === id)?.name ?? id
    const e = await queued('image', tr('Director: {0}', name), run => window.api.directorStill(run, { film: d.id, plan: d.plan, format: d.format, id, seed }))
    if (e) patch(d.id, x => ({ ...x, sheets: { ...x.sheets, [id]: e.file }, frames: x.frames.map(() => null), odd: x.odd.map(() => null), clips: x.clips.map(() => null), film: undefined }))
    setMaking([mk(d.id, id)], false)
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
    const key = mk(d.id, `frame${i}`)
    setMaking([key], true)
    const e = await queued('image', tr('Director: shot {0}', num(i + 1)), run => window.api.directorStill(run, { film: d.id, plan: d.plan, format: d.format, shot: i, sheets: d.sheets, seed }))
    if (e) patch(d.id, x => ({ ...x, frames: setAt(x.frames, i, e.file), odd: setAt(x.odd, i, null), clips: setAt(x.clips, i, null), film: undefined }))
    setMaking([key], false)
    const shot = d.plan.shots[i]
    if (!e || ![...shot.cast, shot.place].some(id => d.sheets[id])) return
    try {
      setMaking([key], true)
      const check = await window.api.directorCheck({ plan: d.plan, shot: i, frame: e.file, sheets: d.sheets })
      setMaking([key], false)
      if (check?.ok !== false) return
      if (retry && docNow(d.id)?.frames[i] === e.file) return makeFrame(d, i, newSeed(), false)
      patch(d.id, x => (x.frames[i] === e.file ? { ...x, odd: setAt(x.odd, i, check.place ? tr('Not in the place: {0}', check.why) : check.why || tr('Does not match the cast')) } : x))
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

  /** Os vídeos na ordem: o plano que continua o anterior ganha antes o último quadro dele. Segue com o filme fechado. */
  async function makeClips(only?: number) {
    if (!doc) return
    const id = doc.id
    setError('')
    setMaking([mk(id, 'clips')], true)
    try {
      for (let i = 0; i < doc.plan.shots.length; i++) {
        const d = docNow(id)
        if (!d) return
        if (only !== undefined ? i !== only : d.clips[i] && known.has(d.clips[i]!)) continue
        const key = mk(id, `clip${i}`)
        setMaking([key], true)
        let frame = d.frames[i]
        // O vídeo de antes saiu do lugar (nesta rodada ou numa de antes): o seguinte não continua dele.
        if (continues(d.plan, i) && strayedBefore(d, i)) {
          await makeFrame(d, i, newSeed())
          frame = docNow(id)?.frames[i] ?? null
          setMaking([key], true)
        } else if (continues(d.plan, i)) {
          const prev = d.clips[i - 1]
          if (!prev) {
            setMaking([key], false)
            continue
          }
          const e = await queued('image', tr('Director: shot {0}', num(i + 1)), run => window.api.directorStill(run, { film: id, plan: d.plan, format: d.format, shot: i, from: prev }))
          frame = e?.file ?? null
          if (e) patch(id, x => ({ ...x, frames: setAt(x.frames, i, e.file) }))
        }
        for (let attempt = 0; frame && attempt < 2; attempt++) {
          const f = frame
          const seed = only === undefined && attempt === 0 ? d.seed + 200 + i : newSeed()
          const e = await queued('video', tr('Director: video of shot {0}', num(i + 1)), run => window.api.directorClip(run, { film: id, plan: d.plan, format: d.format, shot: i, frame: f, seed }))
          if (!e) break
          // O plano seguinte que continua este começava no último quadro do vídeo de antes: sai, para ser feito de novo.
          patch(id, x => (x.plan.shots[i].after === 'continue' && i + 1 < x.clips.length ? { ...x, clips: setAt(setAt(x.clips, i, e.file), i + 1, null), frames: setAt(x.frames, i + 1, null), film: undefined } : { ...x, clips: setAt(x.clips, i, e.file), film: undefined }))
          const check = d.sheets[d.plan.shots[i].place] ? await window.api.directorCheck({ plan: d.plan, shot: i, clip: e.file, sheets: d.sheets }).catch(() => null) : null
          if (check?.ok !== false || docNow(id)?.clips[i] !== e.file) break
          if (attempt === 1)
            patch(id, x => (x.clips[i] === e.file ? { ...x, odd: setAt(x.odd, i, tr('The video leaves the place: {0}', check.why)), strayed: setAt(x.strayed ?? x.clips.map(() => null), i, e.file) } : x))
        }
        setMaking([key], false)
      }
    } finally {
      setMaking([mk(id, 'clips')], false)
    }
  }

  async function assemble() {
    if (!doc) return
    const d = doc
    setError('')
    setMaking([mk(d.id, 'film')], true)
    const e = await queued('video', tr('Director: film'), run => window.api.directorFilm(run, { film: d.id, title: d.plan.title, clips: d.clips.filter((c): c is string => !!c) }))
    if (e) patch(d.id, x => ({ ...x, film: e.file }))
    if (e && work.doc?.id === d.id) setPick({ kind: 'film' })
    setMaking([mk(d.id, 'film')], false)
  }

  /** Mudou a descrição ou a ficha: a folha sai, para ser feita de novo com o texto novo. */
  function editMember(kind: 'cast' | 'places', id: string, change: Partial<FilmMember>) {
    if (!doc) return
    patch(doc.id, x => {
      const sheets = { ...x.sheets }
      delete sheets[id]
      return { ...x, sheets, plan: { ...x.plan, [kind]: x.plan[kind].map(m => (m.id === id ? { ...m, ...change, ...(change.traits ? { traits: { ...m.traits, ...change.traits } } : {}) } : m)) } }
    })
  }
  /** Guarda o personagem ou o lugar nos Elementos (o mesmo elemento é atualizado se já foi guardado deste filme). */
  async function keep(kind: 'cast' | 'places', m: FilmMember) {
    if (!doc) return
    const d = doc
    setError('')
    try {
      const sheet = d.sheets[m.id]
      const e = await window.api.elementSave({ element: { id: d.elements?.[m.id], kind, name: m.name, look: m.look, ...(m.traits ? { traits: m.traits } : {}), ...(sheet && known.has(sheet) ? { sheet } : {}) } })
      patch(d.id, x => ({ ...x, elements: { ...x.elements, [m.id]: e.id } }))
    } catch (err) {
      setError(message(err))
    }
  }

  const elementPic = (e: FilmElement) => (e.sheet && known.has(e.sheet) ? `frames://output/${encodeURIComponent(e.sheet)}` : null)
  const options = mention ? elements.filter(e => e.name.toLowerCase().startsWith(mention.query.toLowerCase())).slice(0, 6) : []
  /** Troca o "@texto" digitado pelo nome do elemento e põe ele no filme. */
  function choose(e: FilmElement) {
    if (!mention) return
    const end = mention.at + 1 + mention.query.length
    setIdea(`${idea.slice(0, mention.at)}@${e.name} ${idea.slice(end)}`)
    setPicked(list => (list.some(x => x.id === e.id) ? list : [...list, e]))
    setMention(null)
    const caret = mention.at + e.name.length + 2
    requestAnimationFrame(() => {
      ideaBox.current?.setSelectionRange(caret, caret)
      ideaBox.current?.focus()
    })
  }

  // A barra de criação do Cinema, a mesma na entrada do Studio e na página do Cinema: as fichas em cima (o look e os elementos), a
  // ideia com o botão grande ao lado e o formato e a duração embaixo, como os estúdios de cinema.
  const composer = (
    <div className="studio-composer" data-format={format}>
      <div className="studio-composer-chips">
        <Chip thumb={<Thumb src={look === 'auto' ? undefined : lookArt(look)} />} label={tr('Look')} value={look === 'auto' ? tr('Auto') : tr(LOOK_NAMES[look])} onClick={() => setPicker('look')} disabled={writing} />
        {elements.length > 0 && (
          <Chip
            thumb={<AtIcon size={18} weight="bold" />}
            label={tr('My elements')}
            value={picked.length ? picked.map(e => e.name).join(', ') : tr('Type @')}
            onClick={() => {
              const t = ideaBox.current
              if (!t) return
              clearTimeout(blurTimer.current)
              const at = t.selectionStart ?? idea.length
              const next = `${idea.slice(0, at)}${at && !/\s$/.test(idea.slice(0, at)) ? ' ' : ''}@${idea.slice(at)}`
              setIdea(next)
              const caret = next.length - idea.slice(at).length
              setMention({ query: '', at: caret - 1, k: 0 })
              requestAnimationFrame(() => {
                t.focus()
                t.setSelectionRange(caret, caret)
              })
            }}
          />
        )}
      </div>
      <div className="studio-composer-main">
        <div className="field studio-idea">
          <label htmlFor="studio-idea" className="sr-only">
            {tr('What is the film about?')}
          </label>
      <div className="studio-idea-box">
        <textarea
          id="studio-idea"
          ref={ideaBox}
          value={idea}
          onChange={e => {
            setIdea(e.target.value)
            const before = e.target.value.slice(0, e.target.selectionStart)
            const m = /(^|\s)@([^\s@]{0,30})$/.exec(before)
            setMention(m ? { query: m[2], at: before.length - m[2].length - 1, k: 0 } : null)
          }}
          onKeyDown={e => {
            if (!mention) return
            if (e.key === 'Escape') return setMention(null)
            if (!options.length) return
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setMention({ ...mention, k: (mention.k + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length })
            } else if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault()
              choose(options[mention.k])
            }
          }}
          onBlur={() => (blurTimer.current = setTimeout(() => setMention(null), 150))}
          rows={3}
          maxLength={2000}
          placeholder={tr('e.g. a lone astronaut finds a glowing door in the desert and steps through it')}
          role="combobox"
          aria-expanded={!!mention}
          aria-controls="studio-mention"
          aria-autocomplete="list"
          aria-activedescendant={mention && options[mention.k] ? `mention-${options[mention.k].id}` : undefined}
        />
        {mention && (
          <ul className="studio-mention" id="studio-mention" role="listbox" aria-label={tr('My elements')}>
            {options.map((e, k) => (
              <li key={e.id} id={`mention-${e.id}`} role="option" aria-selected={k === mention.k} onMouseDown={ev => (ev.preventDefault(), choose(e))}>
                <span className="desk-avatar">{elementPic(e) ? <img src={elementPic(e)!} alt="" /> : null}</span>
                <strong>{e.name}</strong>
                <small>{e.kind === 'cast' ? tr('Character') : tr('Place')}</small>
              </li>
            ))}
            {!options.length && <li className="studio-mention-empty">{elements.length ? tr('No element with that name') : tr('No saved elements yet: save a character or a place from the desk of a film.')}</li>}
          </ul>
        )}
      </div>
      {picked.length > 0 && (
        <ul className="studio-picked" aria-label={tr('In this film')}>
          {picked.map(e => (
            <li key={e.id}>
              <span className="desk-avatar">{elementPic(e) ? <img src={elementPic(e)!} alt="" /> : null}</span>
              {e.name}
              <button className="icon-btn" onClick={() => setPicked(list => list.filter(x => x.id !== e.id))} aria-label={tr('Take {0} out of this film', e.name)} title={tr('Take {0} out of this film', e.name)}>
                <XIcon size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
        </div>
        <button className="btn primary studio-write" onClick={() => void write()} disabled={!idea.trim() || writing} aria-busy={writing}>
          <SparkleIcon size={18} weight="fill" />
          {writing ? tr('Writing the script…') : tr('Write the script')}
        </button>
      </div>
      <div className="studio-composer-foot">
        <div className="tabs slide" role="group" aria-label={tr('Format')} style={{ '--i': FILM_FORMATS.indexOf(format), '--n': FILM_FORMATS.length } as CSSProperties}>
          {FILM_FORMATS.map(f => (
            <button key={f} aria-pressed={format === f} onClick={() => setFormat(f as FilmFormat)}>
              {f === '9:16' ? tr('Vertical 9:16') : tr('Horizontal 16:9')}
            </button>
          ))}
        </div>
        <div className="tabs slide" role="group" aria-label={tr('Length')} style={{ '--i': LENGTHS.indexOf(seconds), '--n': LENGTHS.length } as CSSProperties}>
          {LENGTHS.map(x => (
            <button key={x} aria-pressed={seconds === x} onClick={() => setSeconds(x)}>
              {tr('{0} s', num(x))}
            </button>
          ))}
        </div>
        {elements.length > 0 && <small className="studio-hint">{tr('Type @ to bring in your saved characters and places.')}</small>}
      </div>
      {!!klein?.missing && (
        <p className="studio-klein">
          {tr('The Director uses FLUX.2 Klein for the cast and the storyboard: {0} to download the first time.', `${num(Math.round(klein.toGet / 1e8) / 10)} GB`)}
          <button className="btn small" onClick={onDownloadKlein}>
            {tr('Download')}
          </button>
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <LookPicker open={picker === 'look'} onClose={() => setPicker(null)} value={look} auto onPick={k => (setLook(k), setPicker(null))} />
    </div>
  )

  if (!doc && !studio)
    return (
      <section className="page director">
        <Studio
          films={saved}
          known={known}
          onPick={key => setWork(w => ({ ...w, studio: key }))}
          onOpen={open}
          onDelete={d => {
            void confirmDelete({ title: tr('Delete “{0}”?', d.plan.title), text: [tr('The film is deleted for good. Its pictures and videos stay in the History.')] }).then(yes => {
              if (!yes) return
              shelf.delete(d.id)
              window.api.filmDelete({ id: d.id }).then(
                () => {
                  setSaved(list => list.filter(x => x.id !== d.id))
                },
                err => setError(message(err)),
              )
            })
          }}
          elements={elements}
          onUseElement={e => {
            setPicked(list => (list.some(x => x.id === e.id) ? list : [...list, e]))
            setWork(w => ({ ...w, studio: 'cinema' }))
          }}
          composer={composer}
          onDeleteElement={e => {
            void confirmDelete({ title: tr('Delete “{0}”?', e.name), text: [tr('The element is deleted for good. Its picture stays in the History.')] }).then(yes => {
              if (!yes) return
              window.api.elementDelete({ id: e.id }).then(
                () => {
                  setElements(list => list.filter(x => x.id !== e.id))
                  setPicked(list => list.filter(x => x.id !== e.id))
                },
                err => setError(message(err)),
              )
            })
          }}
        />
      </section>
    )

  if (klein?.missing)
    return (
      <section className="page director">
        <header>
          <button className="link studio-back" onClick={home}>
            <ArrowLeftIcon size={14} />
            {tr('Studio')}
          </button>
          <h1>{tr('Cinema')}</h1>
        </header>
        <div className="carousel-empty">
          <p>{tr('The Director uses FLUX.2 Klein for the cast and the storyboard: {0} to download the first time.', `${num(Math.round(klein.toGet / 1e8) / 10)} GB`)}</p>
          <button className="btn primary" onClick={onDownloadKlein}>
            {tr('Download')}
          </button>
        </div>
      </section>
    )

  if (!doc)
    return (
      <section className="page director director-start" data-format={format}>
        <header>
          <button className="link studio-back" onClick={home}>
            <ArrowLeftIcon size={14} />
            {tr('Studio')}
          </button>
          <h1>{tr('Cinema')}</h1>
          <span>{tr('From an idea to a short film: script, cast, storyboard, shots and the cut, on your computer.')}</span>
        </header>
        {composer}
        <ol className="studio-flow" aria-label={tr('Steps')}>
          {[msg('Script'), ...STEPS].map((x, k) => (
            <li key={x}>
              <i aria-hidden="true">{num(k + 1)}</i>
              {tr(x)}
            </li>
          ))}
        </ol>
      </section>
    )

  // A mesa do filme aberto.
  const plan = doc.plan
  const members = [...plan.cast.map(m => ({ ...m, kind: 'cast' as const })), ...plan.places.map(m => ({ ...m, kind: 'places' as const }))]
  const has = (f: string | null | undefined) => !!f && known.has(f)
  const src = (file: string | null | undefined) => (has(file) ? `frames://output/${encodeURIComponent(file!)}` : null)
  const doing = (key: string) => making.has(mk(doc.id, key))
  // Enquanto alguma etapa deste filme roda, a ordem dos planos fica parada: os resultados chegam pelo número do plano.
  const busy = [...making].some(k => k.startsWith(`${doc.id}:`))
  const castReady = members.every(m => has(doc.sheets[m.id]))
  const framesReady = plan.shots.every((_, i) => continues(plan, i) || has(doc.frames[i]))
  const clipsReady = doc.clips.every(has)
  const step = !castReady ? 0 : !framesReady ? 1 : !clipsReady ? 2 : 3
  const filmDone = has(doc.film)
  const total = plan.shots.reduce((s, x) => s + x.seconds, 0)
  const change = (fn: (d: FilmDoc) => FilmDoc) => patch(doc.id, fn)
  // Continuar só com o seguinte no mesmo lugar (o último plano sempre corta).
  const canContinue = (i: number) => i + 1 < plan.shots.length && plan.shots[i + 1].place === plan.shots[i].place

  const next: { label: string; run: () => void; icon: ReactNode } =
    step === 0
      ? { label: tr('Make the cast'), run: () => void makeCast(), icon: <SparkleIcon size={16} weight="fill" /> }
      : step === 1
        ? { label: tr('Make the storyboard'), run: () => void makeFrames(), icon: <SparkleIcon size={16} weight="fill" /> }
        : step === 2
          ? { label: tr('Film the shots'), run: () => void makeClips(), icon: <FilmSlateIcon size={16} weight="fill" /> }
          : { label: filmDone ? tr('Assemble again') : tr('Assemble the film'), run: () => void assemble(), icon: <FilmSlateIcon size={16} weight="fill" /> }

  const media = (i: number, controls = false) => {
    const clip = src(doc.clips[i])
    const pic = src(doc.frames[i])
    if (clip && !controls) return <video key={clip} data-loop="" src={clip} poster={pic ?? undefined} muted loop playsInline preload="metadata" aria-label={tr('Shot {0}', num(i + 1))} />
    if (clip) return <video src={clip} poster={pic ?? undefined} loop playsInline controls preload="metadata" aria-label={tr('Shot {0}', num(i + 1))} />
    if (pic) return <img src={pic} alt={tr('Shot {0}', num(i + 1))} />
    return <span className="desk-empty">{doing(`frame${i}`) || doing(`clip${i}`) ? tr('Making…') : continues(plan, i) ? tr('Starts where shot {0} ends', num(i)) : tr('No frame yet')}</span>
  }

  const shot = pick.kind === 'shot' && plan.shots[pick.i] ? { s: plan.shots[pick.i], i: pick.i } : null
  const member = pick.kind === 'member' ? members.find(m => m.id === pick.id) : undefined

  return (
    <section className="page director desk-page" data-format={doc.format}>
      <header className="desk-head">
        <button className="link studio-back" onClick={home}>
          <ArrowLeftIcon size={14} />
          {tr('Studio')} · {tr('Cinema')}
        </button>
        <div className="desk-title">
          <h1>{plan.title}</h1>
          <p>{plan.logline}</p>
        </div>
        <ol className="desk-steps" aria-label={tr('Steps')}>
          {STEPS.map((s, k) => {
            const done = k < step || (k === 3 && filmDone)
            return (
              <li key={s} data-state={done ? 'done' : k === step ? 'now' : 'todo'}>
                <i aria-hidden="true">{done ? <CheckIcon size={11} weight="bold" /> : num(k + 1)}</i>
                {tr(s)}
              </li>
            )
          })}
        </ol>
        <button className="btn primary desk-next" onClick={next.run} disabled={busy} aria-busy={busy}>
          {next.icon}
          {busy ? (doing('clips') ? tr('Filming the shots…') : tr('Making…')) : next.label}
        </button>
      </header>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="desk" ref={loops}>
        <div className="desk-main">
          <ul className="desk-cast" aria-label={tr('Cast and places')}>
            {members.map(m => (
              <li key={m.id}>
                <button className="desk-chip" aria-pressed={pick.kind === 'member' && pick.id === m.id} aria-busy={doing(m.id)} onClick={() => setPick({ kind: 'member', id: m.id })}>
                  <span className="desk-avatar">{src(doc.sheets[m.id]) ? <img src={src(doc.sheets[m.id])!} alt="" /> : null}</span>
                  <span>
                    <strong>{m.name}</strong>
                    <small>{doing(m.id) ? tr('Making…') : m.kind === 'cast' ? tr('Character') : tr('Place')}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <div className="desk-board">
            <ol className="desk-shots" aria-label={tr('Shots')}>
              {plan.shots.map((s, i) => (
                <li
                  key={i}
                  className="desk-slot"
                  data-over={drag && drag.over === i && drag.from !== i ? (drag.from < i ? 'after' : 'before') : undefined}
                  onDragOver={e => {
                    if (!drag) return
                    e.preventDefault()
                    if (drag.over !== i) setDrag({ ...drag, over: i })
                  }}
                  onDrop={e => {
                    e.preventDefault()
                    if (drag) change(x => moveShot(x, drag.from, i))
                    setDrag(null)
                    setPick({ kind: 'shot', i })
                  }}
                >
                  <button
                    className="desk-card"
                    draggable={!busy}
                    aria-pressed={shot?.i === i}
                    aria-busy={doing(`frame${i}`) || doing(`clip${i}`)}
                    aria-label={`${tr('Shot {0}', num(i + 1))}: ${s.beat || s.action}${doc.odd[i] ? `. ${tr('Check this shot: {0}', doc.odd[i]!)}` : ''}`}
                    onClick={() => setPick({ kind: 'shot', i })}
                    onDragStart={e => {
                      e.dataTransfer.effectAllowed = 'move'
                      setDrag({ from: i, over: i })
                    }}
                    onDragEnd={() => setDrag(null)}
                  >
                    <span className="desk-media">{media(i)}</span>
                    <span className="desk-card-head">
                      <b>{num(i + 1)}</b>
                      <span>{tr(SIZE_NAMES[s.size])}</span>
                      <span>{tr('{0} s', num(s.seconds))}</span>
                      {doc.odd[i] && <WarningIcon size={14} weight="fill" className="desk-warn" aria-label={tr('Check this shot: {0}', doc.odd[i]!)} />}
                    </span>
                    <span className="desk-beat">{s.beat || s.action}</span>
                  </button>
                  {i + 1 < plan.shots.length && (
                    <button
                      className="desk-link"
                      data-after={s.after}
                      disabled={busy || (s.after === 'cut' && !canContinue(i))}
                      onClick={() => change(x => editShot(x, i, { after: s.after === 'continue' ? 'cut' : 'continue' }))}
                      aria-label={s.after === 'continue' ? tr('Shot {0} continues into shot {1}: click to cut', num(i + 1), num(i + 2)) : tr('Cut from shot {0} to shot {1}: click to continue', num(i + 1), num(i + 2))}
                      title={s.after === 'cut' && !canContinue(i) ? tr('Only a cut: the next shot is in another place') : s.after === 'continue' ? tr('Continues: the next shot starts on the last frame of this one. Click to cut.') : tr('Cut. Click to continue into the next shot.')}
                    >
                      <i aria-hidden="true" />
                      {s.after === 'continue' ? <LinkSimpleIcon size={13} weight="bold" /> : <ScissorsIcon size={13} weight="bold" />}
                    </button>
                  )}
                </li>
              ))}
            </ol>
            <p className="desk-hint">{tr('Drag a shot to change the order. The line between two shots cuts or continues.')}</p>
          </div>

          <div className="desk-time" aria-label={tr('Timeline')}>
            <ol>
              {plan.shots.map((s, i) => (
                <li key={i} style={{ flexGrow: s.seconds }} data-join={continues(plan, i) || undefined}>
                  <button
                    aria-pressed={shot?.i === i}
                    onClick={() => setPick({ kind: 'shot', i })}
                    aria-label={`${tr('Shot {0}', num(i + 1))} · ${tr('{0} s', num(s.seconds))}`}
                    style={src(doc.frames[i]) ? { backgroundImage: `url("${src(doc.frames[i])}")` } : undefined}
                  >
                    <span>
                      {num(i + 1)} · {tr('{0} s', num(s.seconds))}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <button className="desk-total" aria-pressed={pick.kind === 'film'} onClick={() => setPick({ kind: 'film' })} title={tr('The film')}>
              <FilmSlateIcon size={15} />
              {trn(plan.shots.length, '{0} shot', '{0} shots')} · {tr('{0} s', num(total))}
            </button>
          </div>
        </div>

        <aside className="desk-panel" aria-label={tr('Details')}>
          {shot ? (
            <>
              <div className="desk-preview">{media(shot.i, true)}</div>
              <div className="desk-panel-head">
                <h2>{tr('Shot {0}', num(shot.i + 1))}</h2>
                <div className="desk-tools">
                  <button className="icon-btn" onClick={() => (change(x => moveShot(x, shot.i, shot.i - 1)), setPick({ kind: 'shot', i: shot.i - 1 }))} disabled={busy || shot.i === 0} aria-label={tr('Move left')} title={tr('Move left')}>
                    <CaretLeftIcon size={15} />
                  </button>
                  <button className="icon-btn" onClick={() => (change(x => moveShot(x, shot.i, shot.i + 1)), setPick({ kind: 'shot', i: shot.i + 1 }))} disabled={busy || shot.i === plan.shots.length - 1} aria-label={tr('Move right')} title={tr('Move right')}>
                    <CaretRightIcon size={15} />
                  </button>
                  <button
                    className="icon-btn"
                    onClick={() => (change(x => duplicateShot(x, shot.i)), setPick({ kind: 'shot', i: shot.i + 1 }))}
                    disabled={busy || plan.shots.length >= MAX_SHOTS || total + shot.s.seconds > MAX_FILM}
                    aria-label={tr('Duplicate')}
                    title={tr('Duplicate')}
                  >
                    <CopySimpleIcon size={15} />
                  </button>
                  <button className="icon-btn" onClick={() => (change(x => dropShot(x, shot.i)), setPick({ kind: 'film' }))} disabled={busy || plan.shots.length <= 2} aria-label={tr('Remove shot {0}', num(shot.i + 1))} title={tr('Remove shot {0}', num(shot.i + 1))}>
                    <TrashIcon size={15} />
                  </button>
                </div>
              </div>
              {shot.s.beat && <p className="desk-panel-beat">{shot.s.beat}</p>}
              {doc.odd[shot.i] && (
                <p className="director-odd">
                  <WarningIcon size={14} weight="fill" />
                  {tr('Check this shot: {0}', doc.odd[shot.i]!)}
                </p>
              )}
              <label className="field">
                <span>{tr('What happens')}</span>
                <textarea value={shot.s.action} onChange={e => change(x => editShot(x, shot.i, { action: e.target.value }))} rows={4} maxLength={400} aria-label={tr('What happens in shot {0}', num(shot.i + 1))} disabled={busy} />
              </label>
              <div className="desk-fields">
                <div className="field">
                  <Chip thumb={<Thumb src={sizeArt(shot.s.size)} />} label={tr('Framing')} value={tr(SIZE_NAMES[shot.s.size])} onClick={() => setPicker('size')} disabled={busy} />
                </div>
                <div className="field">
                  <Chip thumb={<Thumb src={cameraArt(shot.s.camera).poster} clip={cameraArt(shot.s.camera).clip} />} label={tr('Camera')} value={tr(CAMERA_NAMES[shot.s.camera])} onClick={() => setPicker('camera')} disabled={busy} />
                </div>
                <label className="field">
                  <span>{tr('Place')}</span>
                  <select value={shot.s.place} onChange={e => change(x => editShot(x, shot.i, { place: e.target.value }))} disabled={busy}>
                    {plan.places.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <ShotPicker open={picker === 'size'} onClose={() => setPicker(null)} kind="size" keys={SIZES as ShotSize[]} value={shot.s.size} onPick={k => (change(x => editShot(x, shot.i, { size: k })), setPicker(null))} />
              <ShotPicker open={picker === 'camera'} onClose={() => setPicker(null)} kind="camera" keys={CAMERAS as Camera[]} value={shot.s.camera} onPick={k => (change(x => editShot(x, shot.i, { camera: k })), setPicker(null))} />
              <div className="field">
                <span>{tr('Seconds')}</span>
                <div className="tabs slide" role="group" aria-label={tr('Seconds')} style={{ '--i': SECONDS.indexOf(shot.s.seconds), '--n': SECONDS.length } as CSSProperties}>
                  {SECONDS.map(x => (
                    <button key={x} aria-pressed={shot.s.seconds === x} onClick={() => change(d => editShot(d, shot.i, { seconds: x }))} disabled={busy || (x > shot.s.seconds && total - shot.s.seconds + x > MAX_FILM)}>
                      {tr('{0} s', num(x))}
                    </button>
                  ))}
                </div>
              </div>
              {plan.cast.length > 0 && (
                <div className="field">
                  <span>{tr('Who is in the shot (up to {0})', num(MAX_IN_SHOT))}</span>
                  <div className="desk-who">
                    {plan.cast.map(c => {
                      const on = shot.s.cast.includes(c.id)
                      return (
                        <button
                          key={c.id}
                          className="desk-who-chip"
                          aria-pressed={on}
                          disabled={busy || (!on && shot.s.cast.length >= MAX_IN_SHOT)}
                          onClick={() => change(x => editShot(x, shot.i, { cast: on ? shot.s.cast.filter(id => id !== c.id) : [...shot.s.cast, c.id] }))}
                        >
                          <span className="desk-avatar">{src(doc.sheets[c.id]) ? <img src={src(doc.sheets[c.id])!} alt="" /> : null}</span>
                          {c.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
              <div className="desk-actions">
                {castReady && !continues(plan, shot.i) && (
                  <button className="btn small" onClick={() => void makeFrames(shot.i)} disabled={busy}>
                    <ArrowClockwiseIcon size={14} />
                    {has(doc.frames[shot.i]) ? tr('Redo the frame') : tr('Make the frame')}
                  </button>
                )}
                {has(doc.clips[shot.i]) && (
                  <button className="btn small" onClick={() => void makeClips(shot.i)} disabled={busy}>
                    <ArrowClockwiseIcon size={14} />
                    {tr('Redo the video')}
                  </button>
                )}
              </div>
            </>
          ) : member ? (
            <>
              <div className="desk-preview desk-sheet" aria-busy={doing(member.id)}>
                {src(doc.sheets[member.id]) ? <img src={src(doc.sheets[member.id])!} alt={member.name} /> : <span className="desk-empty">{doing(member.id) ? tr('Making…') : tr('No picture yet')}</span>}
              </div>
              <div className="desk-panel-head">
                <h2>{member.name}</h2>
                <span className="desk-kind">{member.kind === 'cast' ? tr('Character') : tr('Place')}</span>
              </div>
              <p className="desk-panel-beat">{member.kind === 'cast' ? tr('Every shot with {0} uses this sheet as the reference.', member.name) : tr('Every shot here takes its colors and light from this picture.')}</p>
              <label className="field">
                <span>{member.kind === 'cast' ? tr('Who {0} is', member.name) : tr('How {0} looks', member.name)}</span>
                <textarea value={member.look} onChange={e => editMember(member.kind, member.id, { look: e.target.value })} rows={member.kind === 'cast' ? 2 : 6} maxLength={600} disabled={busy} />
              </label>
              {member.kind === 'cast' && (
                <fieldset className="desk-traits" disabled={busy}>
                  <legend>{tr('Locked in every shot')}</legend>
                  {TRAITS.map(t => (
                    <label key={t} className="field" data-wide={t === 'outfit' || t === 'movement' || undefined}>
                      <span>
                        {tr(TRAIT_NAMES[t])}
                        {REQUIRED_TRAITS.includes(t) && !member.traits?.[t]?.trim() && <i className="desk-missing">{tr('empty')}</i>}
                      </span>
                      <input value={member.traits?.[t] ?? ''} onChange={e => editMember('cast', member.id, { traits: { [t]: e.target.value } })} maxLength={160} />
                    </label>
                  ))}
                </fieldset>
              )}
              <div className="desk-actions">
                <button className="btn small" onClick={() => void makeCast(member.id)} disabled={busy}>
                  <ArrowClockwiseIcon size={14} />
                  {has(doc.sheets[member.id]) ? tr('Redo') : tr('Make')}
                </button>
                <button className="btn small" onClick={() => void keep(member.kind, member)} disabled={busy} title={tr('Saved elements come back in any film with @')}>
                  <BookmarkSimpleIcon size={14} weight={doc.elements?.[member.id] ? 'fill' : 'regular'} />
                  {doc.elements?.[member.id] ? tr('Update in my elements') : tr('Save to my elements')}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="desk-preview">
                {filmDone ? <video src={src(doc.film)!} controls playsInline className="director-film" aria-label={plan.title} /> : <span className="desk-empty">{step === 3 ? tr('All shots are filmed: assemble the film.') : tr('The film appears here when the shots are assembled.')}</span>}
              </div>
              <div className="desk-panel-head">
                <h2>{tr('The film')}</h2>
                <span className="desk-kind">{doc.format === '9:16' ? tr('Vertical 9:16') : tr('Horizontal 16:9')}</span>
              </div>
              {filmDone && (
                <button
                  className="btn primary studio-premiere-open"
                  onClick={() => {
                    // Só toca aberta: o vídeo da estreia fica parado (e mudo de fato) enquanto a janela está fechada.
                    // O filme do painel para: senão os dois tocam com som.
                    document.querySelector<HTMLVideoElement>('.desk-preview video.director-film')?.pause()
                    premiere.current?.showModal()
                    // O foco vai ao Fechar (o diálogo poria no vídeo, com o anel em volta do filme).
                    premiere.current?.querySelector<HTMLButtonElement>('footer .btn')?.focus()
                    void premiere.current?.querySelector('video')?.play().catch(() => {})
                  }}
                >
                  <PlayIcon size={16} weight="fill" />
                  {tr('Watch the premiere')}
                </button>
              )}
              <Chip
                thumb={<Thumb src={lookOf(plan.look) ? lookArt(lookOf(plan.look)!) : undefined} />}
                label={tr('Look')}
                value={lookOf(plan.look) ? tr(LOOK_NAMES[lookOf(plan.look)!]) : tr('From the script')}
                onClick={() => setPicker('restyle')}
                disabled={busy}
              />
              <LookPicker
                open={picker === 'restyle'}
                onClose={() => setPicker(null)}
                value={lookOf(plan.look)}
                current={plan.look}
                auto={false}
                confirm={members.some(m => has(doc.sheets[m.id]) && !doc.elements?.[m.id]) || doc.frames.some(has) || doc.clips.some(has) || filmDone}
                onPick={k => {
                  setPicker(null)
                  if (k !== 'auto') change(x => restyle(x, LOOKS[k]))
                }}
              />
              <dl className="desk-facts">
                <dt>{tr('Look')}</dt>
                <dd>{plan.look}</dd>
                <dt>{tr('Length')}</dt>
                <dd>
                  {trn(plan.shots.length, '{0} shot', '{0} shots')} · {tr('{0} s', num(total))}
                </dd>
                {doc.idea && (
                  <>
                    <dt>{tr('Idea')}</dt>
                    <dd>{doc.idea}</dd>
                  </>
                )}
              </dl>
              <p className="desk-panel-beat">{tr('Pick a shot or a character to change it.')}</p>
            </>
          )}
        </aside>
      </div>
      {filmDone && (
        <dialog ref={premiere} className="studio-premiere" aria-label={plan.title} onClose={() => premiere.current?.querySelector('video')?.pause()} onClick={e => e.target === premiere.current && premiere.current.close()}>
          <div className="studio-premiere-body">
            <header>
              <span>{tr('Directed on FramesUI')}</span>
              <h2>{plan.title}</h2>
              {plan.logline && <p>{plan.logline}</p>}
            </header>
            <video src={src(doc.film)!} controls playsInline preload="metadata" className="director-film" aria-label={plan.title} />
            <footer>
              <span>
                {trn(plan.shots.length, '{0} shot', '{0} shots')} · {tr('{0} s', num(total))} · {doc.format === '9:16' ? tr('Vertical 9:16') : tr('Horizontal 16:9')}
              </span>
              <button className="btn" onClick={() => premiere.current?.close()}>
                {tr('Close')}
              </button>
            </footer>
          </div>
        </dialog>
      )}
    </section>
  )
}

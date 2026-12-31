// O quadro ao vivo: o filme que o Cue faz, aberto ao lado da conversa (AgentChat.tsx). Lê o mesmo documento do Studio e só mostra; quem
// conduz é film.ts. As peças estão em boardlayout.mjs.
// A câmera vai até o que está sendo feito ("Seguir o Cue") e larga quando a pessoa arrasta ou aproxima. A luz do fundo é a da imagem em
// foco. Clicar numa peça faz dela o assunto da conversa, com o quadro inteiro à vista e os fios de quem ela usa; clicar de novo aproxima.
import { ArrowClockwiseIcon, ArrowsInSimpleIcon, ArrowsOutSimpleIcon, CaretLeftIcon, CaretRightIcon, LinkSimpleIcon, MinusIcon, PauseIcon, PlayIcon, PlusIcon, VideoCameraIcon, WarningIcon } from '@phosphor-icons/react'
import { ReactFlow, ReactFlowProvider, useReactFlow, useViewport, type Edge, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/base.css'
import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react'
import { continues, versionsOf } from '../engine/director.mjs'
import { hasMontage } from '../engine/montage.mjs'
import { filmLength, shotLength } from '../engine/trim.mjs'
import { num, tr, trn } from '../i18n.mjs'
import { layout } from './boardlayout.mjs'
import type { FilmDoc } from './frames.d.ts'
import { needsLine } from './needs'
import { secs } from './fit'
import { SIZE_NAMES } from './StudioKit'
import './board.css'

type Box = { x: number; y: number; w: number; h: number }
/** Uma peça: 'title', o id de um personagem ou lugar, 'shot0'..., ou 'film'. */
export type PieceId = string
interface Shared {
  doc: FilmDoc
  /** O que está sendo feito agora, como no Studio: o id da folha, frame0, clip0, film. */
  making: Set<string>
  src: (file: string) => string
  focus: PieceId | 'row' | 'all'
  selected: PieceId | null
  pick: (id: PieceId) => void
  /** A peça escolhida está de perto. */
  near: boolean
  setNear: (on: boolean) => void
  onVersion: (shot: number, n: number) => void
  onRedo: (id: PieceId) => void
  /** Refazer agora: o elenco já existe, e o Cue não está ocupado. */
  canRedo: boolean
  canAssemble: boolean
  /** O storyboard pode ser tocado no ritmo do filme. */
  canRough: boolean
  /** Tocando o storyboard, ou pausado no meio: o plano da vez. */
  shown: number | null
  playing: boolean
  toggle: () => void
  video: (el: HTMLVideoElement | null) => void
}
const Ctx = createContext<Shared>(null!)
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const shotOf = (id: PieceId) => (id.startsWith('shot') ? Number(id.slice(4)) : -1)
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** Uma peça acesa: a que está em foco, ou as que fazem parte dela. */
function useLit(id: PieceId) {
  const { focus, selected, doc } = useContext(Ctx)
  if (selected) {
    if (selected === id) return true
    const shot = doc.plan.shots[shotOf(selected)]
    // Escolhido um plano, ficam acesos quem está nele e o lugar dele; escolhida uma folha, os planos que a usam.
    if (shot) return shot.place === id || shot.cast.includes(id)
    const mine = doc.plan.shots[shotOf(id)]
    return !!mine && (mine.place === selected || mine.cast.includes(selected))
  }
  return focus === 'all' || focus === id || (focus === 'row' && (id.startsWith('shot') || id === 'film'))
}

const Title = memo(function Title() {
  const { doc } = useContext(Ctx)
  const lit = useLit('title')
  const total = filmLength(doc)
  return (
    <div className="board-title" data-dim={!lit || undefined}>
      <h2 data-long={doc.plan.title.length > 22 || undefined}>{doc.plan.title}</h2>
      <p>{doc.plan.logline}</p>
      <small>
        {[trn(doc.plan.shots.length, '{0} shot', '{0} shots'), secs(total), doc.format === '9:16' ? tr('Vertical 9:16') : tr('Horizontal 16:9')].join(' · ')}
      </small>
    </div>
  )
})

/** A imagem de uma peça: revela ao chegar, e a luz corre por cima enquanto ela é feita. */
function Picture({ file, busy, alt, className }: { file?: string | null; busy: boolean; alt: string; className?: string }) {
  const { src } = useContext(Ctx)
  return (
    <>
      {file && <img key={file} src={src(file)} alt={alt} draggable={false} className={className} />}
      {busy && <i className="board-sheen" aria-hidden="true" />}
    </>
  )
}

const Sheet = memo(function Sheet({ id }: NodeProps) {
  const { doc, making, pick, selected } = useContext(Ctx)
  const lit = useLit(id)
  const m = [...doc.plan.cast, ...doc.plan.places].find(x => x.id === id)!
  const file = doc.sheets[id]
  const busy = making.has(id)
  return (
    <button type="button" className="board-card" data-piece={id} data-ready={!!file || undefined} data-busy={busy || undefined} data-dim={!lit || undefined} aria-pressed={selected === id} onClick={() => pick(id)}>
      <Picture file={file} busy={busy} alt="" className={doc.plan.cast.some(c => c.id === id) ? 'board-sheet' : undefined} />
      <span className="board-name">{m.name}</span>
    </button>
  )
})

const Shot = memo(function Shot({ id }: NodeProps) {
  const { doc, making, pick, selected, src, focus, playing } = useContext(Ctx)
  const lit = useLit(id)
  const i = shotOf(id)
  const s = doc.plan.shots[i]
  const [frame, clip] = [doc.frames[i], doc.clips[i]]
  const busy = making.has(`frame${i}`) || making.has(`clip${i}`)
  const follows = i > 0 && doc.plan.shots[i - 1].after === 'continue'
  // Só o plano em foco se mexe, e com a placa livre: oito vídeos tocando juntos pesam e não se olha para nenhum.
  const live = !!clip && (selected === id || focus === id) && !playing && !making.size && !reduced()
  const versions = versionsOf(doc, i)
  const many = versions.length
  // Sendo refeito: a versão de antes fica por baixo, apagada, até a nova chegar.
  const ghost = !frame && !clip ? versions.at(-1)?.frame : undefined
  return (
    <button type="button" className="board-card" data-piece={id} data-ready={!!(frame || clip) || undefined} data-busy={busy || undefined} data-dim={!lit || undefined} aria-pressed={selected === id} onClick={() => pick(id)} aria-label={`${tr('Shot {0}', num(i + 1))}: ${s.beat}`}>
      {ghost && <img src={src(ghost)} alt="" draggable={false} className="board-ghost" />}
      <Picture file={frame} busy={busy} alt="" />
      {live && <video key={clip} src={src(clip)} muted loop autoPlay playsInline />}
      {!frame && !clip && (
        // Antes da imagem, o plano é o texto dele: na parada do roteiro, o quadro já é o storyboard escrito.
        <span className="board-script">
          <span>{s.line ? `“${s.line.text}”` : s.beat}</span>
          {!!s.needs?.length && <small>{needsLine(s.needs, doc.plan.cast)}</small>}
          <small>{[tr(SIZE_NAMES[s.size]), tr('{0} s', num(s.seconds))].join(' · ')}</small>
        </span>
      )}
      <em>
        {num(i + 1)}
        {follows && <LinkSimpleIcon size={13} weight="bold" aria-label={tr('Starts where shot {0} ends', num(i))} />}
        {doc.odd[i] && <WarningIcon className="board-odd" size={14} weight="fill" aria-label={tr('Check this shot: {0}', doc.odd[i]!)} />}
      </em>
      {many > 1 && <u>{trn(many, '{0} version', '{0} versions')}</u>}
      {(frame || clip) && <span className="board-name">{s.line ? `“${s.line.text}”` : s.beat}</span>}
    </button>
  )
})

const Film = memo(function Film() {
  const { doc, making, src, video, toggle, playing, canAssemble, canRough, shown } = useContext(Ctx)
  const lit = useLit('film')
  const busy = making.has('film')
  // Voltou a uma versão: os planos estão prontos e o filme montado era o de antes.
  const again = !doc.film && canAssemble
  // O plano que continua do anterior ainda não tem quadro: fica o de antes, com o aviso.
  const held = shown !== null && !doc.frames[shown]
  const still = shown === null ? null : doc.frames.slice(0, shown + 1).findLast(Boolean)
  const does = playing ? (doc.film ? tr('Pause the film') : tr('Pause')) : again ? tr('Put the film together again') : doc.film || !canRough ? tr('Play the film') : tr('Play the storyboard')
  return (
    <button type="button" className="board-card board-film" data-piece="film" data-ready={!!doc.film || undefined} data-busy={busy || undefined} data-dim={!lit || undefined} data-playing={playing || undefined} onClick={toggle} disabled={!doc.film && !again && !canRough} aria-label={does}>
      {doc.film && <video ref={video} src={src(doc.film)} poster={doc.frames[0] ? src(doc.frames[0]) : undefined} playsInline preload="auto" />}
      {busy && <i className="board-sheen" aria-hidden="true" />}
      {still && <img src={src(still)} alt="" draggable={false} />}
      {shown !== null && <em>{num(shown + 1)}</em>}
      {held && <u>{tr('Starts where shot {0} ends', num(shown))}</u>}
      {shown !== null ? null : doc.film ? (
        <span className="board-name">
          {tr('The film')}
          <PlayIcon size={22} weight="fill" />
        </span>
      ) : (
        <span className="board-script">
          <span>{!busy && (again || canRough) ? does : tr('The film')}</span>
        </span>
      )}
    </button>
  )
})
const TYPES = { title: Title, sheet: Sheet, shot: Shot, film: Film }

/** O que se faz com a peça escolhida, preso embaixo dela e sempre do mesmo tamanho na tela. */
function Tools({ box, floor, wide }: { box: Box; floor: number; wide: number }) {
  const { selected, doc, onVersion, onRedo, canRedo, near, setNear } = useContext(Ctx)
  const { x, y, zoom: z } = useViewport()
  if (!selected || selected === 'title' || selected === 'film') return null
  const i = shotOf(selected)
  const list = i >= 0 ? versionsOf(doc, i) : []
  const at = i >= 0 && doc.frames[i] ? list.findIndex(v => v.n === (doc.plan.shots[i].take ?? 1)) : -1
  return (
    <div className="board-tools" style={{ left: Math.min(wide - 130, Math.max(130, x + (box.x + box.w / 2) * z)), top: Math.min(floor, y + (box.y + box.h) * z + 12) }}>
      {list.length > 1 && at >= 0 && (
        <>
          <button type="button" onClick={() => onVersion(i, list[at - 1].n)} disabled={at <= 0 || !canRedo} aria-label={tr('Version before')} title={tr('Version before')}>
            <CaretLeftIcon size={16} weight="bold" />
          </button>
          <span>
            {tr('Version {0} of {1}', num(at + 1), num(list.length))}
          </span>
          <button type="button" onClick={() => onVersion(i, list[at + 1].n)} disabled={at === list.length - 1 || !canRedo} aria-label={tr('Next version')} title={tr('Next version')}>
            <CaretRightIcon size={16} weight="bold" />
          </button>
        </>
      )}
      {/* Só o que já foi feito se refaz; antes disso, a mudança é em palavras. */}
      {(i >= 0 ? doc.frames[i] : doc.sheets[selected]) && (
        <button type="button" data-redo="" onClick={() => onRedo(selected)} disabled={!canRedo}>
          <ArrowClockwiseIcon size={16} />
          {tr('Redo')}
        </button>
      )}
      <button type="button" onClick={() => setNear(!near)}>
        {near ? <ArrowsInSimpleIcon size={16} /> : <ArrowsOutSimpleIcon size={16} />}
        {near ? tr('Zoom out') : tr('Closer')}
      </button>
    </div>
  )
}

export interface BoardProps {
  doc: FilmDoc
  making: Set<string>
  src: (file: string) => string
  selected: PieceId | null
  onSelect: (id: PieceId | null) => void
  onVersion: (shot: number, n: number) => void
  onRedo: (id: PieceId) => void
  canRedo: boolean
  canAssemble: boolean
  onAssemble: () => void
}

function Stage({ doc, making, src, selected, onSelect, onVersion, onRedo, canRedo, canAssemble, onAssemble }: BoardProps) {
  const flow = useReactFlow()
  const root = useRef<HTMLDivElement>(null)
  const film = useRef<HTMLVideoElement>(null)
  const [follow, setFollow] = useState(true)
  const [free, setFree] = useState(false)
  const [near, setNear] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [at, setAt] = useState(0)
  const [size, setSize] = useState({ w: 0, h: 0 })
  // O pedaço livre: os botões ficam em cima; a faixa do tempo e as ferramentas da peça, embaixo.
  const room = useMemo(() => ({ top: size.h < 700 ? 66 : 76, bottom: size.h < 700 ? 128 : 148, side: size.w < 760 ? 20 : 40 }), [size])
  // Deitado ou em pé: o que deixar as peças maiores na janela.
  const places = useMemo(() => {
    const [a, b] = [layout(doc.plan, doc.format), layout(doc.plan, doc.format, true)]
    const fit = (l: typeof a) => Math.min((size.w - room.side * 2) / l.all.w, (size.h - room.top - room.bottom) / l.all.h)
    return size.w && fit(b) > fit(a) * 1.1 ? b : a
  }, [doc.plan, doc.format, size, room])
  const boxOf = useCallback(
    (id: string): Box => (id === 'title' ? places.title : id === 'film' ? places.film : id === 'row' ? places.row : id === 'all' ? places.all : id.startsWith('shot') ? places.shots[shotOf(id)] : places.members[id]) ?? places.all,
    [places],
  )

  // Para onde o Cue olha: a primeira peça que está sendo feita; sem nenhuma, a última etapa que terminou.
  const work = useMemo(() => {
    const ids = [...making]
    if (making.has('film')) return 'film'
    // "clips" é a etapa inteira; só "clip0", "clip1"... são planos.
    const clip = ids.filter(k => /^clip\d+$/.test(k)).map(k => Number(k.slice(4))).sort((a, b) => a - b)[0]
    if (clip !== undefined) return `shot${clip}`
    if (ids.some(k => k.startsWith('frame'))) return 'row'
    const sheet = [...doc.plan.cast, ...doc.plan.places].find(m => making.has(m.id))
    if (sheet) return sheet.id
    if (doc.film) return 'film'
    return 'all'
  }, [making, doc])
  const focus = selected ?? (playing ? 'film' : follow ? work : 'all')
  // Para onde a câmera vai: a peça escolhida só de perto no segundo clique, ou quando o Cue está mexendo nela.
  const goal = selected && !near ? 'all' : focus

  const go = useCallback(
    (id: string, ms = 1000) => {
      const { w, h } = size
      if (!w) return
      const { top, bottom, side } = room
      const most = id === 'all' || id === 'row' ? 1 : id === 'title' ? 1.3 : 2.2
      const fit = (r: Box, max: number) => Math.min((w - side * 2) / r.w, (h - top - bottom) / r.h, max)
      // Os planos quase do tamanho do quadro inteiro: melhor o inteiro, que não corta o título.
      const b = boxOf(id === 'row' && fit(places.row, 1) < fit(places.all, 1) * 1.3 ? 'all' : id)
      const zoom = fit(b, most)
      void flow.setViewport({ x: w / 2 - (b.x + b.w / 2) * zoom, y: top + (h - top - bottom) / 2 - (b.y + b.h / 2) * zoom, zoom }, { duration: reduced() ? 0 : ms, interpolate: 'smooth', ease: t => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2) })
    },
    [flow, size, boxOf, places, room],
  )
  useEffect(() => {
    const el = root.current!
    const watch = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  const first = useRef(true)
  useEffect(() => {
    if (!size.w) return
    if (free && !selected && !playing) return
    go(goal, first.current ? 0 : undefined)
    first.current = false
  }, [goal, go, free, selected, playing, size.w])
  // Refeita a peça escolhida, a câmera fica nela: é a hora de comparar as versões.
  const touching = shotOf(selected ?? '') >= 0 ? making.has(`frame${shotOf(selected!)}`) || making.has(`clip${shotOf(selected!)}`) : !!selected && making.has(selected)
  useEffect(() => {
    if (!selected) setNear(false)
    else if (touching) setNear(true)
  }, [selected, touching])

  const all = () => {
    onSelect(null)
    setFollow(false)
    setFree(false)
    go('all')
  }
  const chase = () => {
    onSelect(null)
    setFree(false)
    setFollow(true)
  }
  // Outro filme, ou nenhum: a marca do tempo volta ao começo.
  useEffect(() => setAt(0), [doc.film])
  const total = filmLength(doc)
  // Antes de filmar, o storyboard toca com o tempo de cada plano. Só onde os planos são só juntados: Anime e Drama são cortados na
  // montagem, e o ritmo mostrado seria outro.
  const canRough = !doc.film && !canAssemble && !making.size && !hasMontage(doc.plan.studio) && doc.plan.shots.every((_, i) => doc.frames[i] || continues(doc.plan, i))
  /** Quando o storyboard começou a tocar, no relógio da janela; null: parado, ou é o filme. */
  const rough = useRef<number | null>(null)
  const halt = useCallback(() => {
    film.current?.pause()
    if (rough.current === null) return
    rough.current = null
    setPlaying(false)
  }, [])
  // O Cue voltou a trabalhar, ou um quadro saiu: para.
  useEffect(() => {
    if (!canRough) halt()
  }, [canRough, halt])
  const toggle = useCallback(() => {
    const v = film.current
    if (!v && canRough) {
      if (rough.current !== null) return halt()
      onSelect(null)
      setFree(false)
      rough.current = performance.now() - (at < total ? at : 0) * 1000
      return setPlaying(true)
    }
    if (!v) return onAssemble()
    onSelect(null)
    if (v.paused) void v.play()
    else v.pause()
  }, [onSelect, onAssemble, canRough, halt, at, total])
  const video = useCallback((el: HTMLVideoElement | null) => {
    film.current = el
    if (!el) return
    el.onplay = () => (setPlaying(true), setFree(false))
    el.onpause = () => setPlaying(false)
    el.onended = () => setPlaying(false)
  }, [])
  useEffect(() => {
    if (!playing) return
    let id = 0
    const tick = () => {
      const t = rough.current === null ? (film.current?.currentTime ?? 0) : (performance.now() - rough.current) / 1000
      if (rough.current !== null && t >= total) {
        halt()
        return setAt(0)
      }
      setAt(t)
      id = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(id)
  }, [playing, total, halt])

  const pick = useCallback(
    (id: PieceId) => {
      halt()
      if (!film.current) setAt(0)
      setFree(false)
      if (selected === id) setNear(n => !n)
      else onSelect(id)
    },
    [onSelect, selected, halt],
  )

  const nodes = useMemo<Node[]>(() => {
    const node = (id: string, type: string, b: Box): Node => ({ id, type, position: { x: b.x, y: b.y }, width: b.w, height: b.h, data: {} })
    return [
      node('title', 'title', places.title),
      ...[...doc.plan.cast, ...doc.plan.places].map(m => node(m.id, 'sheet', places.members[m.id])),
      ...doc.plan.shots.map((_, i) => node(`shot${i}`, 'shot', places.shots[i])),
      node('film', 'film', places.film),
    ]
  }, [places, doc.plan])
  // Fios só da peça escolhida: quem está neste plano, ou em que planos esta pessoa aparece.
  const wires = useMemo(() => {
    if (!selected || near) return []
    const i = shotOf(selected)
    const pairs = i >= 0 ? [...doc.plan.shots[i].cast, doc.plan.shots[i].place].map(m => [m, selected]) : doc.plan.shots.flatMap((s, k) => (s.cast.includes(selected) || s.place === selected ? [[selected, `shot${k}`]] : []))
    return pairs.map(([a, b], k) => {
      const [p, q] = [boxOf(a), boxOf(b)]
      const [x1, y1, x2, y2] = [p.x + p.w / 2, p.y + p.h + 4, q.x + q.w / 2 + (i >= 0 ? (k - (pairs.length - 1) / 2) * 26 : 0), q.y - 4]
      const bend = Math.max(40, (y2 - y1) * 0.55)
      return `M${x1} ${y1} C${x1} ${y1 + bend}, ${x2} ${y2 - bend}, ${x2} ${y2}`
    })
  }, [selected, doc.plan, boxOf, near])

  const order = useMemo(() => [...doc.plan.cast.map(m => m.id), ...doc.plan.places.map(m => m.id), ...doc.plan.shots.map((_, i) => `shot${i}`), 'film'], [doc.plan])
  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.ctrlKey || e.metaKey || e.altKey) return
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (step) {
      const here = (document.activeElement as HTMLElement | null)?.dataset.piece ?? selected
      const next = order[(order.indexOf(here ?? '') + step + order.length) % order.length]
      root.current?.querySelector<HTMLElement>(`[data-piece='${next}']`)?.focus({ preventScroll: true })
      if (next !== 'film') onSelect(next)
      else onSelect(null)
    } else if (e.key === '0') all()
    else if (e.key.toLowerCase() === 'f') chase()
    else if (e.key === 'Escape' && selected) onSelect(null)
    else return
    e.preventDefault()
  }

  // A luz do quadro é a da imagem em foco.
  const light = useMemo(() => {
    const i = shotOf(focus)
    if (i >= 0) return doc.frames[i]
    if (doc.sheets[focus]) return doc.sheets[focus]
    return doc.frames.findLast(Boolean) ?? doc.sheets[doc.plan.places[0]?.id] ?? null
  }, [focus, doc])
  const [lights, setLights] = useState<string[]>([])
  useEffect(() => {
    if (light) setLights(l => (l.at(-1) === light ? l : [...l.slice(-1), light]))
  }, [light])

  const long = film.current?.duration || total
  let end = 0
  const shown = canRough && (playing || at > 0) && at < total ? doc.plan.shots.findIndex((_, i) => (end += shotLength(doc, i)) > at) : null
  const shared = useMemo<Shared>(() => ({ doc, making, src, focus, selected, pick, near, setNear, onVersion, onRedo, canRedo, canAssemble, canRough, shown, playing, toggle, video }), [doc, making, src, focus, selected, pick, near, onVersion, onRedo, canRedo, canAssemble, canRough, shown, playing, toggle, video])
  const share = Math.min(1, at / long)
  let passed = 0

  return (
    <Ctx.Provider value={shared}>
      <div className="board" ref={root} onKeyDown={onKey} role="region" aria-label={tr('Film board')} data-focus={focus}>
        <div className="board-light" aria-hidden="true">
          {lights.map(f => (
            <img key={f} src={src(f)} alt="" />
          ))}
        </div>
        <ReactFlow
          nodes={nodes}
          edges={NO_EDGES}
          nodeTypes={TYPES}
          minZoom={0.2}
          maxZoom={3}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          elementsSelectable={false}
          panOnScroll={false}
          zoomOnDoubleClick={false}
          disableKeyboardA11y
          proOptions={{ hideAttribution: true }}
          onMoveStart={e => {
            // Só a pessoa larga a câmera; o voo do próprio quadro chega sem evento.
            if (!e) return
            setFree(true)
            setFollow(false)
          }}
          onPaneClick={() => onSelect(null)}
        >
          <Wires list={wires} />
          <Scale to={root} />
        </ReactFlow>
        <Tools box={boxOf(selected ?? 'all')} floor={size.h - 128} wide={size.w} />
        <div className="board-view" role="group" aria-label={tr('Camera')}>
          <button type="button" aria-pressed={follow && !selected} onClick={chase} title={tr('Follow Cue (F)')}>
            <VideoCameraIcon size={17} weight={follow && !selected ? 'fill' : 'regular'} />
            {tr('Follow Cue')}
          </button>
          <button type="button" onClick={all} title={tr('See everything (0)')}>
            <ArrowsOutSimpleIcon size={17} />
            {tr('See everything')}
          </button>
          <button type="button" data-icon="" onClick={() => (setFree(true), setFollow(false), void flow.zoomOut({ duration: reduced() ? 0 : 240 }))} aria-label={tr('Zoom out')} title={tr('Zoom out')}>
            <MinusIcon size={16} weight="bold" />
          </button>
          <button type="button" data-icon="" onClick={() => (setFree(true), setFollow(false), void flow.zoomIn({ duration: reduced() ? 0 : 240 }))} aria-label={tr('Zoom in')} title={tr('Zoom in')}>
            <PlusIcon size={16} weight="bold" />
          </button>
        </div>
        <div className="board-time">
          <button type="button" className="board-play" onClick={toggle} disabled={!doc.film && !canAssemble && !canRough} aria-label={playing ? (doc.film ? tr('Pause the film') : tr('Pause')) : doc.film ? tr('Play the film') : canRough ? tr('Play the storyboard') : tr('Put the film together again')}>
            {playing ? <PauseIcon size={18} weight="fill" /> : <PlayIcon size={18} weight="fill" />}
          </button>
          <div className="board-strip" style={{ '--at': share } as CSSProperties} data-playing={(playing || at > 0) || undefined}>
            {doc.plan.shots.map((_, i) => {
              const from = passed / total
              const seconds = shotLength(doc, i)
              passed += seconds
              const pic = doc.frames[i]
              return (
                <button
                  key={i}
                  type="button"
                  style={{ flexGrow: seconds, backgroundImage: pic ? `url("${src(pic)}")` : undefined }}
                  data-ready={!!doc.clips[i] || undefined}
                  data-busy={making.has(`clip${i}`) || undefined}
                  data-on={selected === `shot${i}` || (playing && share >= from && share < passed / total) || undefined}
                  onClick={() => (pick(`shot${i}`), setNear(true))}
                  aria-label={`${tr('Shot {0}', num(i + 1))}, ${secs(seconds)}`}
                >
                  {!pic && num(i + 1)}
                </button>
              )
            })}
          </div>
          <span className="board-clock">{doc.film || at > 0 ? `${clock(at)} / ${clock(long)}` : clock(total)}</span>
        </div>
      </div>
    </Ctx.Provider>
  )
}
const NO_EDGES: Edge[] = []

/** A aproximação de agora: os textos das peças ficam sempre do mesmo tamanho na tela, de longe e de perto. */
function Scale({ to }: { to: RefObject<HTMLDivElement | null> }) {
  const { zoom } = useViewport()
  useEffect(() => {
    to.current?.style.setProperty('--z', String(Math.max(0.15, zoom)))
    to.current?.toggleAttribute('data-far', zoom < 0.55)
  }, [to, zoom])
  return null
}

/** Os fios, no mesmo espaço das peças, com o traço da mesma grossura em qualquer distância. */
function Wires({ list }: { list: string[] }) {
  const { x, y, zoom: z } = useViewport()
  return (
    <svg className="board-wires" aria-hidden="true">
      <g transform={`translate(${x} ${y}) scale(${z})`} strokeWidth={2 / z}>
        {list.map(d => (
          <path key={d} d={d} pathLength={1} />
        ))}
      </g>
    </svg>
  )
}

export const Board = (props: BoardProps) => (
  <ReactFlowProvider>
    <Stage {...props} />
  </ReactFlowProvider>
)

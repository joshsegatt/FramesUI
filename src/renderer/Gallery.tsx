// Histórico: todas as gerações, com busca e filtros; os Favoritos são um deles. A lista entra aos poucos conforme a rolagem, para milhares continuarem leves.
import { CheckIcon, MagnifyingGlassIcon, MusicNotesIcon, StarIcon, VideoCameraIcon } from '@phosphor-icons/react'
import { memo, useEffect, useRef, useState, type CSSProperties } from 'react'
import { modelName, secs } from './fit'
import { Mark3D } from './Mark3D'
import { filterEntries, search, type Kind, type When } from './search'
import { lightLabel } from './Retouch'
import { confirmDelete } from './Confirm'
import { msg, num, tr, trn } from '../i18n.mjs'
import type { Entry } from './frames'

// Nome do modelo para gente: arquivo vira nome legível; fluxo pronto já vem com o título.
export const modelLabel = (m: string) => (/\.(safetensors|ckpt|gguf)$/i.test(m) ? modelName(m) : m)
export const src = (e: Entry) => `frames://output/${encodeURIComponent(e.file)}`
export const inputSrc = (name: string) => `frames://input/${encodeURIComponent(name)}`

// "ampliada 2x · 2688×1536 · 25 passos · seed 42 · 7 s"
export const facts = (e: Entry) =>
  [
    e.factor && tr('upscaled {0}x', e.factor),
    e.tool === 'cutout' && tr('no background'),
    e.tool === 'edit' && (e.lettering ? tr('text written') : tr('edited')),
    e.tool === 'backdrop' && tr('new background'),
    e.tool === 'loop' && tr('animated, no sound'),
    e.tool === 'expand' && tr('expanded'),
    e.tool === 'relight' && (e.light?.name ? tr('light: {0}', lightLabel(e.light.name)) : tr('new light')),
    e.tool === 'speak' && tr('talking photo'),
    e.tool === 'cloud' && tr('paid model'),
    e.tool === 'photo' && (e.kind === 'video' ? tr('your video') : tr('your photo')),
    e.tool === 'extend' && tr('extended'),
    e.tool === 'frame' && tr('last frame of the video'),
    e.width > 0 && `${e.width}×${e.height}`,
    e.kind === 'audio' && e.duration && tr('{0} s of audio', e.duration),
    e.kind === 'video' && e.duration && tr('{0} s of video', e.duration),
    e.steps && tr('{0} steps', e.steps),
    // Seed só onde ela muda o resultado (o Real-ESRGAN e o recorte não sorteiam nada).
    e.tool !== 'cutout' && e.tool !== 'loop' && e.tool !== 'cloud' && e.tool !== 'photo' && e.tool !== 'frame' && !(e.tool === 'backdrop' && e.backdrop?.kind !== 'scene') && !(e.tool === 'upscale' && /ESRGAN/.test(e.model)) && tr('seed {0}', e.seed),
    e.seconds && secs(e.seconds), // item recuperado do limite antigo: o tempo não está no arquivo
  ]
    .filter(Boolean)
    .join(' · ')

/** Proporção da miniatura nas fileiras, sem passar do muito largo nem do muito alto; som e resultado sem medida, quadrado. */
export const shapeOf = (e: Entry) => (e.kind === 'audio' || !e.width || !e.height ? 1 : Math.min(1.9, Math.max(0.56, e.width / e.height)))

/** Miniatura de uma geração: vídeo toca ao passar o mouse. */
export function Thumb({ e, style }: { e: Entry; style?: CSSProperties }) {
  // Ampliada tem dezenas de megapixels: a miniatura usa a original.
  if (e.kind === 'audio')
    return (
      <span className="thumb-audio" style={style}>
        <MusicNotesIcon size={34} aria-hidden="true" />
      </span>
    )
  if (e.kind !== 'video') return <img src={e.tool === 'upscale' && e.startImage ? inputSrc(e.startImage) : src(e)} alt="" loading="lazy" style={style} />
  return (
    <video
      src={src(e)}
      muted
      loop
      playsInline
      preload="metadata"
      style={style}
      onMouseEnter={ev => ev.currentTarget.play().catch(() => {})}
      onMouseLeave={ev => {
        ev.currentTarget.pause()
        ev.currentTarget.currentTime = 0
      }}
    />
  )
}

const PAGE = 60
const KINDS: [Kind, string][] = [['all', msg('All types')], ['image', msg('Images')], ['video', msg('Videos')], ['audio', msg('Audio')], ['animation', msg('GIFs')], ['edited', msg('Edits')]]
const WHENS: [When, string][] = [['all', msg('Any date')], ['today', msg('Today')], ['week', msg('Last 7 days')], ['month', msg('Last 30 days')]]

/** Apaga: manda para a Lixeira e conta quantos já foram; step devolve false para parar. */
export type DeleteMany = (entries: Entry[], copies: boolean, step: (done: number) => boolean) => Promise<void>

/** onOpen e onDelete precisam ser estáveis: a tela redesenha a cada segundo enquanto gera. */
export const Gallery = memo(function Gallery({ list, onOpen, onDelete }: { list: Entry[]; onOpen: (e: Entry) => void; onDelete: DeleteMany }) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const end = useRef<HTMLDivElement>(null)
  const [kind, setKind] = useState<Kind>('all')
  const [when, setWhen] = useState<When>('all')
  const [favs, setFavs] = useState(false)
  const filtered = kind !== 'all' || when !== 'all' || favs
  const found = search(filterEntries(favs ? list.filter(e => e.fav) : list, kind, when), query, e => `${e.prompt} ${e.english ?? ''} ${modelLabel(e.model)} ${e.file}`)
  const more = found.length > limit
  // Selecionar: null é o modo normal. Clicar marca, Shift+clique marca o trecho, "Selecionar tudo" vale para a busca inteira, não só para
  // o que já rolou na tela.
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const anchor = useRef<string | null>(null)
  const [going, setGoing] = useState<{ done: number; of: number } | null>(null)
  const stop = useRef(false)
  const chosen = picked ? found.filter(e => picked.has(e.file)) : []
  const selecting = picked !== null
  useEffect(() => {
    if (!selecting) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('dialog[open]') && setPicked(null)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [selecting])
  const toggle = (e: Entry, range: boolean) => {
    const from = range && anchor.current ? found.findIndex(x => x.file === anchor.current) : -1
    const to = found.findIndex(x => x.file === e.file)
    anchor.current = e.file
    setPicked(set => {
      const next = new Set(set)
      if (from >= 0) for (const x of found.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(x.file)
      else if (!next.delete(e.file)) next.add(e.file)
      return next
    })
  }
  const remove = async () => {
    const favs = chosen.filter(e => e.fav).length
    const used = chosen.filter(e => e.carousel || e.director).length
    const yes = await confirmDelete({
      title: trn(chosen.length, 'Delete {0} result?', 'Delete {0} results?'),
      text: [
        tr('The files go to the Recycle Bin and leave the History, with the starting photos that nothing else uses. Right after, you can still undo.'),
        ...(favs ? [trn(favs, '{0} of them is a favorite.', '{0} of them are favorites.')] : []),
        ...(used ? [trn(used, '{0} of them is part of a carousel or film, which will be left without it.', '{0} of them are part of a carousel or film, which will be left without them.')] : []),
      ],
      option: chosen.some(e => e.saved) ? { label: tr('Also delete the copies in my results folder'), hint: tr('Off: the copies stay there.') } : undefined,
    })
    if (!yes) return
    stop.current = false
    setPicked(null)
    setGoing({ done: 0, of: chosen.length })
    try {
      await onDelete(chosen, yes.option, done => (setGoing({ done, of: chosen.length }), !stop.current))
    } finally {
      setGoing(null)
    }
  }
  // Mudou o que aparece: volta ao começo, e o que saiu da vista não pode ir junto numa exclusão sem a pessoa ver.
  const narrowed = () => {
    setLimit(PAGE)
    if (picked) setPicked(new Set())
  }
  // Chegando perto do fim, entra mais uma parte.
  useEffect(() => {
    if (!more || !end.current) return
    const seen = new IntersectionObserver(([i]) => i.isIntersecting && setLimit(n => n + PAGE), { rootMargin: '1200px' })
    seen.observe(end.current)
    return () => seen.disconnect()
  }, [more, limit])
  return (
    <section className="page gallery">
      <header>
        <h1>{tr('History')}</h1>
        <span role="status">{trn(found.length, '{0} result', '{0} results')}</span>
        {list.length > 0 && (
          <label className="search-box">
            <MagnifyingGlassIcon size={18} aria-hidden="true" />
            <input
              className="tpl-search"
              type="search"
              placeholder={tr('Search by text or model')}
              aria-label={tr('Search by text or model')}
              value={query}
              onChange={e => {
                setQuery(e.target.value)
                narrowed()
              }}
            />
          </label>
        )}
        {list.length > 0 && (
          <div className="field gallery-filters">
            <button className="btn gallery-favs" aria-pressed={favs} onClick={() => (setFavs(!favs), narrowed())} title={tr('Favorites')} aria-label={tr('Favorites')}>
              <StarIcon size={16} weight={favs ? 'fill' : 'regular'} />
              <span>{tr('Favorites')}</span>
            </button>
            <select className="gallery-filter" data-filter="kind" data-on={kind !== 'all' || undefined} value={kind} aria-label={tr('Type')} onChange={e => (setKind(e.target.value as Kind), narrowed())}>
              {KINDS.map(([k, name]) => (
                <option key={k} value={k}>{tr(name)}</option>
              ))}
            </select>
            <select className="gallery-filter" data-filter="when" data-on={when !== 'all' || undefined} value={when} aria-label={tr('Date')} onChange={e => (setWhen(e.target.value as When), narrowed())}>
              {WHENS.map(([k, name]) => (
                <option key={k} value={k}>{tr(name)}</option>
              ))}
            </select>
          </div>
        )}
        {list.length > 0 && !picked && !going && (
          <button className="btn gallery-select" onClick={() => setPicked(new Set())}>
            {tr('Select')}
          </button>
        )}
      </header>
      {(picked || going) && (
        <div className="gallery-bar" role="toolbar" aria-label={tr('Selection')}>
          {going ? (
            <>
              <b role="status">{tr('Deleting {0} of {1}…', num(going.done), num(going.of))}</b>
              <span className="grow" />
              <button className="btn small" onClick={() => (stop.current = true)}>
                {tr('Stop')}
              </button>
            </>
          ) : (
            <>
              <b role="status">{chosen.length ? trn(chosen.length, '{0} selected', '{0} selected') : tr('Click the images you want to select')}</b>
              <span className="grow" />
              <button className="btn small" onClick={() => setPicked(chosen.length === found.length ? new Set() : new Set(found.map(e => e.file)))} disabled={!found.length}>
                {chosen.length === found.length && found.length ? tr('Clear selection') : tr('Select all ({0})', num(found.length))}
              </button>
              <button className="btn small danger" onClick={() => void remove()} disabled={!chosen.length}>
                {tr('Delete')}
              </button>
              <button className="btn small" onClick={() => setPicked(null)}>
                {tr('Cancel')}
              </button>
            </>
          )}
        </div>
      )}
      {found.length ? (
        <ul className="tiles">
          {found.slice(0, limit).map(e => (
            <li key={e.file} style={{ '--r': shapeOf(e) } as CSSProperties}>
              <button onClick={ev => (picked ? toggle(e, ev.shiftKey) : onOpen(e))} aria-pressed={picked ? picked.has(e.file) : undefined}>
                {picked && (
                  <i className="tile-check" aria-hidden="true">
                    <CheckIcon size={14} weight="bold" />
                  </i>
                )}
                <Thumb e={e} />
                {(e.kind === 'video' || e.kind === 'audio') && !!e.duration && !picked && (
                  <i className="tile-kind" aria-hidden="true">
                    {e.kind === 'video' ? <VideoCameraIcon size={13} weight="fill" /> : <MusicNotesIcon size={13} weight="fill" />}
                    {tr('{0} s', num(Math.round(e.duration)))}
                  </i>
                )}
                <div className="tile-words" title={`${e.prompt}\n${facts(e)}`}>
                  <span>{e.prompt}</span>
                  <small>{facts(e)}</small>
                </div>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">
          <Mark3D top={0.38} />
          <p>{favs && !list.some(e => e.fav) ? tr('Mark an image with the star and it stays saved here.') : filtered && list.length ? tr('Nothing here with these filters.') : query.trim() && list.length ? tr('Nothing found for "{0}".', query.trim()) : tr('Nothing generated yet. The images you create show up here.')}</p>
          {filtered && list.length > 0 && (
            <button className="btn small" onClick={() => (setKind('all'), setWhen('all'), setFavs(false), narrowed())}>
              {tr('Clear filters')}
            </button>
          )}
        </div>
      )}
      {more && <div ref={end} />}
    </section>
  )
})

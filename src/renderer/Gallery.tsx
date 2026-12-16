// Histórico e Favoritos: todas as gerações, com busca. A lista entra aos poucos conforme a rolagem, para milhares continuarem leves.
import { memo, useEffect, useRef, useState, type CSSProperties } from 'react'
import { modelName } from './fit'
import { Mark3D } from './Mark3D'
import { search } from './search'
import { lightLabel } from './Retouch'
import { tr, trn } from '../i18n.mjs'
import type { Entry } from './frames'

// Nome do modelo para gente: arquivo vira nome legível; fluxo pronto já vem com o título.
export const modelLabel = (m: string) => (/\.(safetensors|ckpt|gguf)$/i.test(m) ? modelName(m) : m)
export const src = (e: Entry) => `frames://output/${encodeURIComponent(e.file)}`
export const inputSrc = (name: string) => `frames://input/${encodeURIComponent(name)}`

// "ampliada 2x · 2688×1536 · 25 passos · seed 42 · 7s"
export const facts = (e: Entry) =>
  [
    e.factor && tr('upscaled {0}x', e.factor),
    e.tool === 'cutout' && tr('no background'),
    e.tool === 'edit' && (e.lettering ? tr('text written') : tr('edited')),
    e.tool === 'backdrop' && tr('new background'),
    e.tool === 'loop' && tr('animated, no sound'),
    e.tool === 'expand' && tr('expanded'),
    e.tool === 'relight' && (e.light?.name ? tr('light: {0}', lightLabel(e.light.name)) : tr('new light')),
    `${e.width}×${e.height}`,
    e.kind === 'video' && e.duration && tr('{0}s of video', e.duration),
    e.steps && tr('{0} steps', e.steps),
    // Seed só onde ela muda o resultado (o Real-ESRGAN e o recorte não sorteiam nada).
    e.tool !== 'cutout' && e.tool !== 'loop' && !(e.tool === 'backdrop' && e.backdrop?.kind !== 'scene') && !(e.tool === 'upscale' && /ESRGAN/.test(e.model)) && tr('seed {0}', e.seed),
    e.seconds && `${e.seconds}s`, // item recuperado do limite antigo: o tempo não está no arquivo
  ]
    .filter(Boolean)
    .join(' · ')

/** Miniatura de uma geração: vídeo toca ao passar o mouse. */
export function Thumb({ e, style }: { e: Entry; style?: CSSProperties }) {
  // Ampliada tem dezenas de megapixels: a miniatura usa a original.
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

/** empty: o texto de quando ainda não há nada. onOpen precisa ser estável: a tela redesenha a cada segundo enquanto gera. */
export const Gallery = memo(function Gallery({ title, list, empty, onOpen }: { title: string; list: Entry[]; empty: string; onOpen: (e: Entry) => void }) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const end = useRef<HTMLDivElement>(null)
  const found = search(list, query, e => `${e.prompt} ${e.english ?? ''} ${modelLabel(e.model)} ${e.file}`)
  const more = found.length > limit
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
        <h1>{title}</h1>
        <span role="status">{trn(found.length, '{0} result', '{0} results')}</span>
        {list.length > 0 && (
          <input
            className="tpl-search"
            type="search"
            placeholder={tr('Search by text or model')}
            aria-label={tr('Search by text or model')}
            value={query}
            onChange={e => {
              setQuery(e.target.value)
              setLimit(PAGE)
            }}
          />
        )}
      </header>
      {found.length ? (
        <ul className="tiles">
          {found.slice(0, limit).map(e => (
            <li key={e.file}>
              <button onClick={() => onOpen(e)}>
                <Thumb e={e} style={e.width ? { aspectRatio: `${e.width} / ${e.height}` } : undefined} />
                <span>{e.prompt}</span>
                <small>{facts(e)}</small>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">
          <Mark3D top={0.38} />
          <p>{query.trim() && list.length ? tr('Nothing found for "{0}".', query.trim()) : empty}</p>
        </div>
      )}
      {more && <div ref={end} />}
    </section>
  )
})

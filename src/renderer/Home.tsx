// O Início (2026-12-24): enquanto não há resultado na tela, o palco é uma cena em vídeo com o assunto saindo da
// moldura, o campo de texto em vidro por cima dela e, embaixo, fileiras de cards de imagem: os estúdios, os estilos, os resultados da
// pessoa e fluxos prontos que cabem na placa. As cenas foram feitas no próprio app (assets/destaque/origem.json).
import { Pause, Play } from '@phosphor-icons/react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { msg, tr } from '../i18n.mjs'
import pilot from './assets/destaque/anime.mp4'
import pilotImg from './assets/destaque/anime.jpg'
import cat from './assets/destaque/gato.mp4'
import catImg from './assets/destaque/gato.jpg'
import bride from './assets/destaque/noiva.mp4'
import brideImg from './assets/destaque/noiva.jpg'
import gold from './assets/destaque/ouro.mp4'
import goldImg from './assets/destaque/ouro.jpg'
import { Depth, type DepthScene } from './Depth'
import { fitOf } from './fit'
import { STUDIOS, type StudioKey } from './Studio'
import { Loop, useLoops } from './StudioKit'
import type { BootInfo, Template } from './frames'

/** Quanto o assunto sai da moldura, em px: cabe na barra do topo. O home.css usa o mesmo número (--over). */
const OVER = 84
const TURN = 9000

interface Scene extends DepthScene {
  /** O que se vê nela: Cinema e Anime já são nomes de estúdio e de estilo na mesma página. */
  name: string
  idea: string
}
export const SCENES: Scene[] = [
  { video: bride, image: brideImg, top: 0.06, name: msg('Bride'), idea: msg('A bride on a black motorcycle escapes a wall of fire at night, her long veil flying behind her') },
  { video: cat, image: catImg, top: 0, name: msg('Cat'), idea: msg('A ginger cat taller than the buildings watches over the city at night, searchlights in the sky') },
  { video: gold, image: goldImg, top: 0, name: msg('Gold'), idea: msg('Liquid gold runs down the face of a woman in profile, black background, slow motion') },
  { video: pilot, image: pilotImg, top: 0.03, name: msg('Pilot'), idea: msg('A young pilot with a robot bird on her shoulder, airships far behind in a late afternoon sky, anime style') },
]

/** still: a placa está gerando, então nada toca. onScene diz qual está na tela: a ideia dela é o exemplo do campo de texto. */
export function Opening({ video, still, at, onScene }: { video: boolean; still: boolean; at: number; onScene: (i: number) => void }) {
  const glow = useRef<HTMLCanvasElement>(null)
  const [held, setHeld] = useState(false)
  const [paused, setPaused] = useState(false)
  const stop = still || paused
  useEffect(() => {
    if (stop || held || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => !document.hidden && onScene((at + 1) % SCENES.length), TURN)
    return () => clearInterval(t)
  }, [at, stop, held, onScene])
  // O título ocupa o que há entre o alto da cena e o campo de texto, que cresce com o pedido: em janela baixa ou idioma comprido ele
  // diminui em vez de sumir atrás do campo.
  const words = useRef<HTMLDivElement>(null)
  const title = video ? tr('Your idea becomes a film') : tr('Your idea becomes an image')
  useLayoutEffect(() => {
    const box = words.current!
    const front = box.closest<HTMLElement>('.front')
    const field = front?.querySelector<HTMLElement>('.composer')
    if (!front || !field) return
    const fit = () => {
      const h2 = box.querySelector('h2')!
      h2.style.fontSize = ''
      delete box.dataset.tight
      const room = field.getBoundingClientRect().top - box.getBoundingClientRect().top - 24
      let size = Number.parseFloat(getComputedStyle(h2).fontSize)
      while (box.offsetHeight > room && size > 34) h2.style.fontSize = `${(size -= 2)}px`
      // Nem assim: a frase sai, e com o campo muito alto sai o título também.
      if (box.offsetHeight > room) box.dataset.tight = h2.offsetHeight > room ? 'all' : 'line'
    }
    fit()
    const eye = new ResizeObserver(fit)
    eye.observe(front)
    eye.observe(field)
    void document.fonts.ready.then(() => box.isConnected && fit())
    return () => eye.disconnect()
  }, [title])
  return (
    <div className="opening" data-paused={stop || undefined} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}>
      <canvas ref={glow} className="glow" width={32} height={18} aria-hidden="true" />
      <Depth scenes={SCENES} at={at} over={OVER} still={stop} glow={glow} />
      <div className="opening-words" ref={words}>
        <h2>{title}</h2>
        <p>{tr('Made entirely on your computer, with no limit on how much you create.')}</p>
      </div>
      <div className="opening-scenes" role="group" aria-label={tr('Scenes made in FramesUI')}>
        {SCENES.map((s, i) => (
          <button key={s.name} aria-pressed={at === i} onClick={() => onScene(i)}>
            <img src={s.image} alt="" />
            <span>{tr(s.name)}</span>
          </button>
        ))}
        <button className="opening-pause" aria-label={paused ? tr('Play the video') : tr('Pause the video')} title={paused ? tr('Play the video') : tr('Pause the video')} onClick={() => setPaused(p => !p)}>
          {paused ? <Play size={13} weight="fill" aria-hidden="true" /> : <Pause size={13} weight="fill" aria-hidden="true" />}
        </button>
      </div>
    </div>
  )
}

/** Os estúdios em pé; o do mouse ou do foco abre até mostrar a cena inteira. */
export function StudioRow({ still, onPick }: { still: boolean; onPick: (key: StudioKey) => void }) {
  const [open, setOpen] = useState(0)
  const loops = useLoops<HTMLElement>()
  return (
    <section className="row" ref={loops}>
      <header>
        <h2>{tr('Studios')}</h2>
        <span>{tr('From the script to the finished film, with the same characters in every shot.')}</span>
      </header>
      <div className="studio-row">
        {STUDIOS.filter(s => s.ready).map((s, i) => (
          <button key={s.key} className="poster" data-studio={s.key} data-open={open === i || undefined} onPointerEnter={() => setOpen(i)} onFocus={() => setOpen(i)} onClick={() => onPick(s.key)}>
            {s.video ? <Loop src={s.video} poster={s.image} still={still} /> : <img src={s.image} alt="" />}
            <span>
              <b>{tr(s.name)}</b>
              <small>{tr(s.about)}</small>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

// A lista dos fluxos não muda com o app aberto, a não ser pelos arquivos baixados, que aqui não aparecem.
let known: Template[] | null = null

/** Fluxos prontos que cabem na placa e abrem no modo simples; lidos só quando a fileira chega perto da tela. */
export function TemplateRow({ boot, onUse, onAll }: { boot: BootInfo; onUse: (name: string) => void; onAll: () => void }) {
  const [list, setList] = useState(known)
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    if (list || !box.current) return
    const eye = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        eye.disconnect()
        window.api.templates().then(
          all => setList((known = all)),
          () => {}, // sem a lista a fileira não aparece; a página Fluxos prontos diz o porquê
        )
      },
      { rootMargin: '600px' },
    )
    eye.observe(box.current)
    return () => eye.disconnect()
  }, [list])
  const shown = (list ?? []).filter(t => t.thumb && t.app && !t.appReason && ['create', 'edit', 'video'].includes(t.objective) && fitOf(t.size, boot.vramGb, boot.ramGb)?.level === 'ok').slice(0, 14)
  return (
    <section className="row" ref={box} hidden={!!list && !shown.length}>
      <header>
        <h2>{tr('Templates')}</h2>
        <span>{tr('They fit your graphics card.')}</span>
        <button className="link" onClick={onAll}>
          {tr('See all')}
        </button>
      </header>
      <div className="template-row" aria-busy={!list}>
        {shown.map(t => (
          <button key={t.name} className="poster" onClick={() => onUse(t.name)}>
            <img src={t.thumb!} alt="" loading="lazy" />
            <span>
              <b className="plain">{t.title.replace(/\s*[:：].*$/, '')}</b>
              <small>{t.objective === 'video' ? tr('Video') : t.objective === 'edit' ? tr('Edit image') : tr('Create image')}</small>
            </span>
          </button>
        ))}
        {!list && Array.from({ length: 7 }, (_, i) => <span key={i} className="poster" style={{ '--k': i } as CSSProperties} />)}
      </div>
    </section>
  )
}

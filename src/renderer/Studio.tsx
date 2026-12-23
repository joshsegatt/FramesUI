// Entrada do Studio (o modo Diretor, na pílula do topo; docs/studio-beta.md). Em cima, o palco: a vitrine em leque com as cenas feitas
// no próprio FramesUI tocando o tempo todo (a do meio maior, trocando sozinha), o título e a barra de criação do Cinema, que escreve o
// roteiro dali mesmo. Embaixo, um cartão por studio, cada um com o vídeo dele tocando enquanto está na tela, e os projetos e elementos
// da pessoa. A arte é toda do app (origem em assets/vitrine/origem.json e assets/studio/origem.json). Com movimento reduzido, nada
// toca nem troca sozinho: ficam as imagens. Studio que ainda não existe aparece como "Em breve", sem clique.
import { useEffect, useState, type ReactNode } from 'react'
import { FilmSlateIcon, TrashIcon } from '@phosphor-icons/react'
import rain from './assets/vitrine/chuva.mp4'
import rainImg from './assets/vitrine/chuva.jpg'
import road from './assets/vitrine/estrada.mp4'
import roadImg from './assets/vitrine/estrada.jpg'
import cliff from './assets/vitrine/falesia.mp4'
import cliffImg from './assets/vitrine/falesia.jpg'
import jelly from './assets/vitrine/medusa.mp4'
import jellyImg from './assets/vitrine/medusa.jpg'
import silk from './assets/vitrine/seda.mp4'
import silkImg from './assets/vitrine/seda.jpg'
import perfume from './assets/vitrine/perfume.mp4'
import perfumeImg from './assets/vitrine/perfume.jpg'
import animeImg from './assets/studio/anime.jpg'
import dramaImg from './assets/studio/drama.jpg'
import { msg, tr, trn } from '../i18n.mjs'
import { Loop, reduced, useLoops } from './StudioKit'
import type { FilmDoc, FilmElement, StudioKind } from './frames.d.ts'

export type StudioKey = StudioKind

const byName = (found: Record<string, unknown>) => Object.fromEntries(Object.entries(found).map(([k, v]) => [k.slice(k.lastIndexOf('/') + 1, k.lastIndexOf('.')), String(v)])) as Record<string, string>
// O vídeo dos cartões que nasceram só com imagem (scripts/studio-media.mjs cards); sem ele, fica a imagem.
const cardClips = byName(import.meta.glob('./assets/studio/{anime,drama}.mp4', { eager: true, import: 'default' }))
// As cenas de cinema de cada cartão (scripts/studio-scenes.mjs: Z-Image Turbo e LTX-2.3): quando existem, valem no lugar das de antes.
const sceneClips = byName(import.meta.glob('./assets/studio/card-*.mp4', { eager: true, import: 'default' }))
const sceneStills = byName(import.meta.glob('./assets/studio/card-*.jpg', { eager: true, import: 'default' }))
const art = (key: StudioKey, video: string | undefined, image: string) => (sceneClips[`card-${key}`] ? { video: sceneClips[`card-${key}`], image: sceneStills[`card-${key}`] ?? image } : { video, image })

export const STUDIOS: { key: StudioKey; name: string; about: string; video?: string; image: string; ready: boolean }[] = [
  { key: 'cinema', name: msg('Cinema'), about: msg('A short film from one idea, with the same characters in every shot.'), ...art('cinema', rain, rainImg), ready: true },
  { key: 'anime', name: msg('Anime'), about: msg('Your story drawn as anime, frame by frame.'), ...art('anime', cardClips.anime, animeImg), ready: true },
  { key: 'drama', name: msg('Short drama'), about: msg('Episodes with characters who talk, with voice and lips in sync.'), ...art('drama', cardClips.drama, dramaImg), ready: true },
  { key: 'ad', name: msg('Ad'), about: msg('A product in motion, from one photo.'), ...art('ad', perfume, perfumeImg), ready: true },
  { key: 'clip', name: msg('Music clip'), about: msg('Your song becomes a video, with a singer who sings it.'), ...art('clip', road, roadImg), ready: true },
]

// A vitrine: as cenas da abertura do app, feitas nele mesmo.
const REEL = [
  { video: cliff, image: cliffImg },
  { video: silk, image: silkImg },
  { video: rain, image: rainImg },
  { video: road, image: roadImg },
  { video: jelly, image: jellyImg },
]
const TURN = 6500

/** O leque: a cena do meio na frente e maior, duas de cada lado atrás; troca sozinha e com um clique na de lado. */
function Reel() {
  const [at, setAt] = useState(2)
  const [hold, setHold] = useState(false)
  useEffect(() => {
    if (hold || reduced()) return
    const t = setInterval(() => !document.hidden && setAt(i => (i + 1) % REEL.length), TURN)
    return () => clearInterval(t)
  }, [hold])
  return (
    <div className="studio-reel" onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)} aria-hidden="true">
      {REEL.map((r, i) => {
        // Posição no leque: -2..2, dando a volta.
        let d = i - at
        if (d > REEL.length / 2) d -= REEL.length
        if (d < -REEL.length / 2) d += REEL.length
        return (
          <button key={i} type="button" tabIndex={-1} className="studio-reel-card" data-d={d} onClick={() => setAt(i)}>
            <Loop src={r.video} poster={r.image} still={d !== 0} />
          </button>
        )
      })}
    </div>
  )
}

interface Props {
  films: FilmDoc[]
  known: Set<string>
  onPick: (studio: StudioKey) => void
  onOpen: (doc: FilmDoc) => void
  onDelete: (doc: FilmDoc) => void
  elements: FilmElement[]
  onUseElement: (e: FilmElement) => void
  onDeleteElement: (e: FilmElement) => void
  /** A barra de criação do Cinema, montada pelo Diretor (a mesma da página do Cinema). */
  composer: ReactNode
}

export function Studio({ films, known, onPick, onOpen, onDelete, elements, onUseElement, onDeleteElement, composer }: Props) {
  const loops = useLoops<HTMLDivElement>()
  // Capa do projeto: o primeiro quadro que ainda está no Histórico, ou a primeira folha do elenco.
  const cover = (d: FilmDoc) => [...d.frames, ...Object.values(d.sheets)].find(f => !!f && known.has(f))
  return (
    <div className="studio" ref={loops}>
      <header className="studio-stage">
        <Reel />
        <div className="studio-hero">
          <span className="studio-eyebrow">
            {tr('Studio')}
            <span className="studio-beta">{tr('Beta')}</span>
          </span>
          <h1>{tr('Bring your story to the screen')}</h1>
          <p>{tr('Direct a film on your computer: pick a studio, write the idea, and approve every shot before it is filmed.')}</p>
        </div>
        {composer}
      </header>

      <section aria-labelledby="studio-list">
        <h2 id="studio-list" className="studio-section">
          {tr('Studios')}
        </h2>
        <ul className="studio-cards">
          {STUDIOS.map(s => (
            <li key={s.key}>
              <button className="studio-card" disabled={!s.ready} onClick={() => onPick(s.key)}>
                <span className="studio-art">
                  {s.video ? <Loop src={s.video} poster={s.image} /> : <img src={s.image} alt="" />}
                  <span className="studio-name">{tr(s.name)}</span>
                  {!s.ready && <span className="studio-soon">{tr('Coming soon')}</span>}
                </span>
                <span className="studio-about">{tr(s.about)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {films.length > 0 && (
        <section className="studio-projects" aria-labelledby="studio-projects">
          <h2 id="studio-projects" className="studio-section">
            {tr('Your projects')}
          </h2>
          <ul>
            {films.map(d => {
              const pic = cover(d)
              return (
                <li key={d.id}>
                  <button className="studio-project" onClick={() => onOpen(d)}>
                    <span className="studio-cover">{pic ? <img src={`frames://output/${encodeURIComponent(pic)}`} alt="" /> : <FilmSlateIcon size={28} aria-hidden="true" />}</span>
                    <span className="studio-project-title">{d.plan.title}</span>
                    <span className="studio-project-meta">
                      {tr(STUDIOS.find(s => s.key === (d.plan.studio ?? 'cinema'))!.name)} · {d.format === '9:16' ? tr('Vertical 9:16') : tr('Horizontal 16:9')} · {trn(d.plan.shots.length, '{0} shot', '{0} shots')}
                      {d.film && known.has(d.film) && <b>{tr('Film ready')}</b>}
                    </span>
                  </button>
                  <button className="icon-btn studio-delete" onClick={() => onDelete(d)} aria-label={tr('Delete {0}', d.plan.title)} title={tr('Deletes the film; its pictures and videos stay in the History')}>
                    <TrashIcon size={15} />
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {elements.length > 0 && (
        <section className="studio-projects studio-elements" aria-labelledby="studio-elements">
          <h2 id="studio-elements" className="studio-section">
            {tr('My elements')}
          </h2>
          <p className="studio-sub">{tr('Characters and places you saved. Click one to start a film with it, or type @ in the idea.')}</p>
          <ul>
            {elements.map(e => (
              <li key={e.id}>
                <button className="studio-project" onClick={() => onUseElement(e)}>
                  <span className="studio-cover studio-sheet">{e.sheet && known.has(e.sheet) ? <img src={`frames://output/${encodeURIComponent(e.sheet)}`} alt="" /> : <FilmSlateIcon size={28} aria-hidden="true" />}</span>
                  <span className="studio-project-title">{e.name}</span>
                  <span className="studio-project-meta">{e.kind === 'cast' ? tr('Character') : tr('Place')}</span>
                </button>
                <button className="icon-btn studio-delete" onClick={() => onDeleteElement(e)} aria-label={tr('Delete {0}', e.name)} title={tr('Deletes the element; its picture stays in the History')}>
                  <TrashIcon size={15} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

// Entrada do Studio (o modo Diretor, na pílula do topo): um cartão por studio, cada um feito para um tipo de filme, e os projetos
// da pessoa. A arte de cada cartão foi feita no próprio FramesUI (origem em assets/vitrine/origem.json e assets/studio/origem.json);
// o vídeo dela toca só com o mouse ou o foco em cima, e nunca com movimento reduzido. Studio que ainda não existe aparece como
// "Em breve", sem clique e só com a imagem (botão desligado não recebe o mouse: o vídeo entra quando o studio ficar pronto).
import { FilmSlateIcon, TrashIcon } from '@phosphor-icons/react'
import rain from './assets/vitrine/chuva.mp4'
import rainImg from './assets/vitrine/chuva.jpg'
import perfume from './assets/vitrine/perfume.mp4'
import perfumeImg from './assets/vitrine/perfume.jpg'
import animeImg from './assets/studio/anime.jpg'
import dramaImg from './assets/studio/drama.jpg'
import { msg, tr, trn } from '../i18n.mjs'
import type { FilmDoc, FilmElement } from './frames.d.ts'

export type StudioKey = 'cinema' | 'anime' | 'drama' | 'ad'

const STUDIOS: { key: StudioKey; name: string; about: string; video?: string; image: string; ready: boolean }[] = [
  { key: 'cinema', name: msg('Cinema'), about: msg('A short film from one idea, with the same characters in every shot.'), video: rain, image: rainImg, ready: true },
  { key: 'anime', name: msg('Anime'), about: msg('Your story drawn as anime, frame by frame.'), image: animeImg, ready: false },
  { key: 'drama', name: msg('Short drama'), about: msg('Vertical episodes with characters that come back.'), image: dramaImg, ready: false },
  { key: 'ad', name: msg('Ad'), about: msg('A product in motion, from one photo.'), video: perfume, image: perfumeImg, ready: false },
]

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const play = (el: Element) => {
  const v = el.querySelector('video')
  if (v && !still()) void v.play().catch(() => {})
}
const stop = (el: Element) => {
  const v = el.querySelector('video')
  if (v) {
    v.pause()
    v.currentTime = 0
  }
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
}

export function Studio({ films, known, onPick, onOpen, onDelete, elements, onUseElement, onDeleteElement }: Props) {
  // Capa do projeto: o primeiro quadro que ainda está no Histórico, ou a primeira folha do elenco.
  const cover = (d: FilmDoc) => [...d.frames, ...Object.values(d.sheets)].find(f => !!f && known.has(f))
  return (
    <div className="studio">
      <header className="studio-hero">
        <h1>{tr('Studio')}</h1>
        <span className="studio-beta">{tr('Beta')}</span>
        <p>{tr('Direct a film on your computer: pick a studio, write the idea, and approve every shot before it is filmed.')}</p>
      </header>

      <ul className="studio-cards">
        {STUDIOS.map(s => (
          <li key={s.key}>
            <button
              className="studio-card"
              disabled={!s.ready}
              onClick={() => onPick(s.key)}
              onPointerEnter={e => play(e.currentTarget)}
              onPointerLeave={e => stop(e.currentTarget)}
              onFocus={e => play(e.currentTarget)}
              onBlur={e => stop(e.currentTarget)}
            >
              <span className="studio-art">
                {s.video ? <video src={s.video} poster={s.image} muted loop playsInline preload="none" aria-hidden="true" tabIndex={-1} /> : <img src={s.image} alt="" />}
                <span className="studio-name">{tr(s.name)}</span>
                {!s.ready && <span className="studio-soon">{tr('Coming soon')}</span>}
              </span>
              <span className="studio-about">{tr(s.about)}</span>
            </button>
          </li>
        ))}
      </ul>

      {films.length > 0 && (
        <section className="studio-projects" aria-labelledby="studio-projects">
          <h2 id="studio-projects">{tr('Your projects')}</h2>
          <ul>
            {films.map(d => {
              const pic = cover(d)
              return (
                <li key={d.id}>
                  <button className="studio-project" onClick={() => onOpen(d)}>
                    <span className="studio-cover">{pic ? <img src={`frames://output/${encodeURIComponent(pic)}`} alt="" /> : <FilmSlateIcon size={28} aria-hidden="true" />}</span>
                    <span className="studio-project-title">{d.plan.title}</span>
                    <span className="studio-project-meta">
                      {d.format === '9:16' ? tr('Vertical 9:16') : tr('Horizontal 16:9')} · {trn(d.plan.shots.length, '{0} shot', '{0} shots')}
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
          <h2 id="studio-elements">{tr('My elements')}</h2>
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

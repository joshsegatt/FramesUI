// Modo Diretor (src/engine/director.mjs), dentro do Studio: da ideia ao filme, uma etapa por vez e nada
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
  ClockCounterClockwiseIcon,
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
  BookOpenTextIcon,
  StopIcon,
} from '@phosphor-icons/react'
import { Studio, STUDIOS, type StudioKey, StudioBanner } from './Studio'
import type { Run } from './queue'
import { CAMERAS, keepLost, clipDue, continues, dropShot, editKept, frameDue, reviewOf, duplicateShot, editShot, endOf, FILM_FORMATS, looksFor, filmRoof, MAX_IN_SHOT, shotRoof, MIN_FILM, MIN_SHOT, moveShot, REQUIRED_TRAITS, restyle, SIZES, TRAITS, withProduct, withSet, withSong, withThing, filmsHere, takesOf, verdictOf, withMember } from '../engine/director.mjs'
import { isCovered, isOwn, songGivesWay } from '../engine/own.mjs'
import { carried, nextEpisode } from '../engine/series.mjs'
import { TEMPO_KEYS } from '../engine/set.mjs'
import { AngleChip, CrewChip, CutPanel, Feelings, FightBeat, SetChip, SoundPick, TEMPO_NAMES, useCrew } from './StudioSet'
import { hasMontage } from '../engine/montage.mjs'
import { lineSeconds, songAt, studioOf } from '../engine/studios.mjs'
import { STORIES, storySeconds, storyText } from '../engine/stories.mjs'
import { FilmBudget } from './StudioBudget'
import { QualityPick } from './StudioQuality'
import { FilmFiles } from './StudioExport'
import { ProductChip, SongChip, StudioNeeds, type Product } from './StudioExtras'
import { useFromTop } from './scroll'
import { needsLine } from './needs'
import { PartVideo, ShotTrim } from './ShotTrim'
import { filmLength, shotLength, trimOf, withTrim } from '../engine/trim.mjs'
import { shows } from '../engine/things.mjs'
import { filmRunner, filmStep, heardShots, keepOpen, mk, newSeed, patch, setAt, setWork, shelf, stopFilm, subscribe, watchOrders, workNow, type Waits, type Work } from './film'
import { OwnMedia } from './OwnMedia'
import { PersonPhoto } from './PersonPhoto'
import { CAMERA_NAMES, cameraArt, Chip, LOOK_NAMES, lookArt, LookPicker, StoryPicker, ShotPicker, SIZE_NAMES, sizeArt, Thumb, useLoops, type LookKey } from './StudioKit'
import { getLang, msg, num, tr, trn } from '../i18n.mjs'
import { gbs, secs } from './fit'
import type { Camera, FilmSet, Tempo, EditInfo, Entry, FilmDoc, FilmElement, FilmFormat, FilmMember, FilmShot, FilmSong, ShotSize, Trait } from './frames.d.ts'
import { confirmDelete } from './Confirm'
import { HowMade, putTake, Review } from './StudioCompare'
import { inputSrc } from './Gallery'
import { clock } from './Sound'
import { setKept, useKept } from './kept'
import { message } from './message'
import { dropDoc } from './saving'

const REVIEW_NAMES = { ok: msg('Approved'), no: msg('Rejected'), old: msg('Out of date') }

interface Props {
  history: Entry[]
  klein: EditInfo | null
  enqueue: (run: Run) => void
  leave: (id: string) => void
  onResults: (entries: Entry[]) => void
  /** Baixar o FLUX.2 Klein: o botão com o tamanho ou, baixando, o andamento. */
  getKlein: (className?: string) => ReactNode
  /** Abre a página dos modelos pagos, onde a conta é ligada. */
  onCloud: () => void
  /** Abre um resultado no palco, onde está o Ampliar. */
  onOpen: (e: Entry) => void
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
const lengthsOf = (kind: StudioKey) => studioOf(kind).lengths.filter(s => s >= MIN_FILM && s <= filmRoof(kind))
const secondsOf = (kind: StudioKey) => Array.from({ length: studioOf(kind).max - MIN_SHOT + 1 }, (_, k) => MIN_SHOT + k)
const studioName = (kind: StudioKey) => tr(STUDIOS.find(s => s.key === kind)!.name)
/** O que cada studio diz na página dele e o exemplo no campo da ideia. */
const WORDS: Record<StudioKey, { about: string; hint: string; ask: string }> = {
  cinema: {
    about: msg('From an idea to a short film: script, cast, storyboard, shots and the cut, on your computer.'),
    hint: msg('e.g. a lone astronaut finds a glowing door in the desert and steps through it'),
    ask: msg('What is the film about?'),
  },
  anime: {
    about: msg('From an idea to an anime short: drawn characters, painted places and every shot in the same hand.'),
    hint: msg('e.g. a girl with silver hair runs along the rooftops to catch the last flying train'),
    ask: msg('What is the anime about?'),
  },
  drama: {
    about: msg('An episode with characters who talk: each line is spoken in the shot, with the lips and the sound of the place.'),
    hint: msg('e.g. a nurse recognizes the patient who ruined her family ten years ago'),
    ask: msg('What happens in this episode?'),
  },
  ad: {
    about: msg('A commercial from one photo of your product: the same product, in every shot it appears.'),
    hint: msg('e.g. a morning on a sunny terrace, the light slowly reaches the bottle'),
    ask: msg('What is the ad about?'),
  },
  clip: {
    about: msg('Your song becomes a video: the singer sings it with the lips in time, and the story follows the music.'),
    hint: msg('e.g. a singer says goodbye to the city on an empty train platform at night'),
    ask: msg('What happens in the video?'),
  },
}
const newId = () => crypto.randomUUID().slice(0, 12)
/** O look pronto que o texto do filme é (nenhum: o roteiro escreveu o dele, ou a pessoa mudou). */
const lookOf = (text: string) => Object.entries({ ...looksFor(), ...looksFor('anime'), ...looksFor('ad') }).find(([, t]) => t === text)?.[0] ?? null

/** Põe ou tira alguém do plano; quem sai não fala nem canta mais nele. */
function castChange(s: FilmShot, id: string): Partial<FilmShot> {
  const cast = s.cast.includes(id) ? s.cast.filter(x => x !== id) : [...s.cast, id]
  return { cast, ...(s.line && !cast.includes(s.line.who) ? { line: null } : {}), ...(s.sings && !cast.length ? { sings: false } : {}) }
}

type Pick = { kind: 'film' } | { kind: 'shot'; i: number } | { kind: 'member'; id: string }
/** As partes do painel de um plano. */
const SIDES = { scene: msg('Scene'), camera: msg('Camerawork'), crew: msg('Who films') }
type Side = keyof typeof SIDES

const errorOf = ({ doc, studio }: Omit<Work, 'making' | 'dirty'>) => `studio.error.${doc?.id ?? studio ?? 'cinema'}`

export function Director({ history, klein, enqueue, leave, onResults, getKlein, onCloud, onOpen }: Props) {
  const { doc, studio, making } = useSyncExternalStore(subscribe, workNow)
  const [idea, setIdea] = useKept('studio.idea', '')
  const [format, setFormat] = useKept<FilmFormat>('studio.format', '9:16')
  const [seconds, setSeconds] = useKept('studio.seconds', 15)
  const [writing, setWriting] = useKept('studio.writing', false)
  // A falha é do filme, ou do studio, em que aconteceu: o que se abre depois, daqui ou de outra página, não a mostra.
  const [error, setError] = useKept(errorOf({ doc, studio }), '')
  const [saved, setSaved] = useState<FilmDoc[]>([])
  const [pick, setPick] = useState<Pick>({ kind: 'film' })
  const [side, setSide] = useState<Side>('scene')
  const [makesSound, setMakesSound] = useState(true)
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null)
  // Elementos salvos; os escolhidos com "@" (ou na entrada) para o próximo roteiro; e o "@" que está sendo digitado.
  const [elements, setElements] = useState<FilmElement[]>([])
  const [picked, setPicked] = useKept<FilmElement[]>('studio.picked', [])
  const [mention, setMention] = useState<{ query: string; at: number; k: number } | null>(null)
  const ideaBox = useRef<HTMLTextAreaElement>(null)
  // O look escolhido na ideia ("auto": o do roteiro), o seletor aberto e a estreia do filme pronto.
  const [look, setLook] = useKept<LookKey | 'auto'>(`studio.look.${studio ?? 'cinema'}`, 'auto')
  const [picker, setPicker] = useState<null | 'story' | 'look' | 'restyle' | 'size' | 'camera'>(null)
  const premiere = useRef<HTMLDialogElement>(null)
  // O ritmo do corte e o set (câmera, lente e luz) do próximo filme; os modelos pagos que filmam no formato do filme aberto.
  const [tempo, setTempo] = useKept<Tempo>('studio.tempo', 'auto')
  const [set, setSet] = useKept<FilmSet>('studio.set', {})
  const crew = useCrew(doc?.format)
  // O studio da barra de criação (na entrada, o Cinema), a foto do produto e a música do próximo filme.
  const kind: StudioKey = studio ?? 'cinema'
  const rules = studioOf(kind)
  const [product, setProduct] = useKept<Product | null>('studio.product', null)
  const [song, setSong] = useKept<FilmSong | null>('studio.song', null)
  // O filme que o próximo roteiro continua (Drama curto).
  const [before, setBefore] = useKept<FilmDoc | null>('studio.before', null)
  const songs = useMemo(() => history.filter(e => e.kind === 'audio'), [history])
  // A lista do "@" fecha um pouco depois de o campo perder o foco (o clique numa opção chega antes); a ficha Elementos cancela.
  const blurTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const loops = useLoops<HTMLDivElement>()
  // Outro filme aberto (ou a volta ao Studio): nenhum seletor fica aberto de antes.
  useEffect(() => setPicker(null), [doc?.id, studio])
  useFromTop(`${studio}|${doc?.id}`)
  // Cada studio tem as suas durações (e os seus visuais: o escolhido é guardado por studio).
  useEffect(() => {
    setSeconds(s => (lengthsOf(kind).includes(s) ? s : 15))
  }, [kind])
  const known = useMemo(() => new Set(history.map(e => e.file)), [history])
  useEffect(() => {
    if (doc) return
    const list = () => void window.api.films().then(setSaved, () => {})
    list()
    window.api.elements().then(setElements, () => {})
    // Um agente de fora escreveu um filme com a entrada do Studio aberta.
    return window.api.onFilmNew(list)
  }, [doc])

  // De novo quando o som escolhido muda: os modelos podem ter sido baixados com a mesa aberta.
  useEffect(() => {
    if (doc && (doc.plan.studio ?? 'cinema') === 'cinema') window.api.directorSound().then(i => setMakesSound(!!i?.fits && !i.missing), () => {})
  }, [doc?.id, doc?.cut?.sound])

  const waiting = doc?.orders?.filter(o => !!o).join() ?? ''
  const [waits, setWaits] = useState<Waits>({})
  useEffect(() => {
    if (doc && waiting) return watchOrders(doc.id, setWaits)
  }, [doc?.id, waiting])

  const live = useRef({ history, crew })
  live.current = { history, crew }
  const film = filmRunner({ history: () => live.current.history, crew: () => live.current.crew, enqueue, leave, onResults, onError: setError })
  async function assemble() {
    const id = doc!.id
    if ((await film.assemble(id)) && workNow().doc?.id === id) setPick({ kind: 'film' })
  }

  // O filme que sai da tela fica na prateleira (shelf).
  const shelve = () => {
    const now = workNow().doc
    if (now) shelf.set(now.id, now)
  }
  /** O episódio seguinte: a barra de criação do Drama, já sabendo de qual filme ele continua. */
  const goOn = (d: FilmDoc) => {
    open(null)
    setBefore(d)
    setFormat(d.format)
    // O que sobrou do último roteiro contaria como escolha nova: trocaria o visual e refaria os lugares.
    setLook('auto')
    setSet({})
    setIdea('')
    setWork(w => ({ ...w, studio: 'drama' }))
  }
  const open = (next: FilmDoc | null) => {
    shelve()
    setError('')
    setPick({ kind: 'film' })
    setWork(w => ({ ...w, doc: next && (shelf.get(next.id) ?? next), studio: next ? (next.plan.studio ?? 'cinema') : w.studio, dirty: false }))
  }
  const home = () => {
    shelve()
    setError('')
    setWork(w => ({ ...w, doc: null, studio: null, dirty: false }))
  }

  async function write() {
    if (!ready || writing || lacks) return
    setWriting(true)
    setError('')
    try {
      const text = idea.trim() || tr('The story goes on')
      const episode = after ? nextEpisode(after) : undefined
      const written = await window.api.directorPlan({ idea: text, format, seconds, elements: picked.map(e => ({ id: e.id })), studio: kind, tempo, set, ...(kind === 'ad' ? { product: product!.name } : {}), ...(kind === 'clip' ? { song: song! } : {}), ...(after ? { before: { plan: after.plan, episode: episode! } } : {}) })
      // O look pronto troca o que o roteiro escreveu, antes de qualquer folha.
      const plan = look === 'auto' ? written : { ...written, look: looksFor(kind)[look] }
      const n = plan.shots.length
      // O elemento de mesmo nome já tem a folha: ela entra no filme e o elenco não é refeito.
      const sheets: Record<string, string> = {}
      const linked: Record<string, string> = {}
      if (after) {
        const old = carried(plan, after)
        // O lugar é refeito quando o episódio ganha outro look, câmera ou luz.
        Object.assign(linked, old.elements)
        for (const [id, file] of Object.entries(old.sheets)) if (known.has(file) && ((look === 'auto' && !Object.keys(set).length) || plan.cast.some(m => m.id === id))) sheets[id] = file
      }
      for (const [kind, list] of [['cast', plan.cast], ['places', plan.places]] as const)
        for (const m of list) {
          const e = picked.find(x => x.kind === kind && x.name.trim().toLowerCase() === m.name.trim().toLowerCase())
          if (!e || linked[m.id] || sheets[m.id]) continue
          linked[m.id] = e.id
          // A imagem de um lugar salvo é de outro visual quando a pessoa escolheu um look pronto: ele é refeito no novo.
          if (e.sheet && known.has(e.sheet) && (kind === 'cast' || look === 'auto')) sheets[m.id] = e.sheet
        }
      // O filme que estava aberto (a pessoa abriu um projeto enquanto o roteiro era escrito) vai para a prateleira: o que chegar dele
      // não se perde.
      shelve()
      setWork(w => ({ ...w, studio: kind, dirty: true, doc: { ...(kind === 'ad' ? { product: product!.name } : {}), ...(kind === 'clip' ? { song } : {}), ...(episode ? { episode } : {}), id: newId(), idea: text, format, seconds, plan, sheets, elements: linked, frames: Array(n).fill(null), odd: Array(n).fill(null), clips: Array(n).fill(null), seed: newSeed() } }))
      setPicked([])
      setBefore(null)
      setPick({ kind: 'film' })
    } catch (err) {
      // O roteiro é um só para todos os studios: a falha é dita onde a pessoa está agora.
      setKept(errorOf(workNow()), message(err))
    } finally {
      setWriting(false)
    }
  }

  function editMember(kind: 'cast' | 'places', id: string, change: Partial<FilmMember>) {
    if (doc) patch(doc.id, x => withMember(x, kind, id, change))
  }
  /** Guarda o personagem ou o lugar nos Elementos (o mesmo elemento é atualizado se já foi guardado deste filme). */
  async function keep(kind: 'cast' | 'places', m: FilmMember) {
    if (!doc) return
    const d = doc
    setError('')
    try {
      const sheet = d.sheets[m.id]
      const e = await window.api.elementSave({ element: { id: d.elements?.[m.id], kind, name: m.name, look: m.look, ...(m.traits ? { traits: m.traits } : {}), ...(m.photo ? { photo: m.photo, before: m.before } : {}), ...(d.plan.studio === 'drama' ? { voice: m.voice ?? '' } : {}), ...(sheet && known.has(sheet) ? { sheet } : {}) } })
      patch(d.id, x => ({ ...x, elements: { ...x.elements, [m.id]: e.id } }))
    } catch (err) {
      setError(message(err))
    }
  }

  const after = kind === 'drama' ? before : null
  // Continuando uma série, a ideia pode ficar vazia: o roteiro parte do que aconteceu.
  const ready = !!idea.trim() || !!after
  /** O que falta escolher antes do roteiro: o Anúncio parte da foto, o Clipe da música. */
  const lacks = kind === 'ad' && !product ? tr('Choose the photo of the product first.') : kind === 'clip' && !song ? tr('Choose the song first.') : ''

  /** A história pronta que está no campo, sem nenhuma mudança: só ela é trocada sem perguntar e acompanha a duração. */
  const story = kind === 'drama' ? STORIES.find(s => storyText(s, seconds) === idea) : undefined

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
        {kind === 'ad' && <ProductChip value={product} onPick={setProduct} onError={setError} disabled={writing} />}
        {kind === 'clip' && (
          <SongChip value={song} onPick={setSong} songs={songs} seconds={seconds} label={tr('Song')} about={tr('The part of the song that becomes the video, as long as the film.')} optional={false} disabled={writing} />
        )}
        {kind === 'drama' && <Chip thumb={<BookOpenTextIcon size={18} weight="bold" />} label={tr('Story')} value={story ? tr(story.name) : tr('Start from one')} onClick={() => setPicker('story')} disabled={writing} />}
        <SetChip value={set} onPick={setSet} disabled={writing} />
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
            {tr(WORDS[kind].ask)}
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
          placeholder={after ? tr('What happens next? Leave it empty and the script decides.') : tr(WORDS[kind].hint)}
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
      {after && (
        <ul className="studio-picked" aria-label={tr('Series')} data-series>
          <li>
            {tr('Episode {0}, after “{1}”', num(nextEpisode(after).n), after.plan.title)}
            <button className="icon-btn" onClick={() => setBefore(null)} disabled={writing} aria-label={tr('Start a new story')} title={tr('Start a new story')}>
              <XIcon size={12} />
            </button>
          </li>
        </ul>
      )}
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
        <button className="btn primary studio-write" onClick={() => void write()} disabled={!ready || writing || !!lacks} title={lacks || undefined} aria-busy={writing}>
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
        <div className="tabs slide" role="group" aria-label={tr('Length')} style={{ '--i': rules.lengths.indexOf(seconds), '--n': rules.lengths.length } as CSSProperties}>
          {rules.lengths.map(x => (
            <button key={x} aria-pressed={seconds === x} onClick={() => (setSeconds(x), story && setIdea(storyText(story, x)))} disabled={kind === 'clip' && !!song?.length && song.start + x > song.length}>
              {tr('{0} s', num(x))}
            </button>
          ))}
        </div>
        {kind !== 'drama' && (
          <div className="studio-named">
            <span className="studio-label" aria-hidden="true">{tr('Pace')}</span>
            <div className="tabs slide" role="group" aria-label={tr('Pace')} title={tr('How fast the film cuts from one shot to the next')} style={{ '--i': TEMPO_KEYS.indexOf(tempo), '--n': TEMPO_KEYS.length } as CSSProperties} data-tempo>
              {TEMPO_KEYS.map(t => (
                <button key={t} aria-pressed={tempo === t} onClick={() => setTempo(t)}>
                  {tr(TEMPO_NAMES[t])}
                </button>
              ))}
            </div>
          </div>
        )}
        {elements.length > 0 && <small className="studio-hint">{tr('Type @ to bring in your saved characters and places.')}</small>}
      </div>
      {!!klein?.missing && (
        <div className="studio-klein">
          {tr('The Studio needs FLUX.2 Klein for the script, the cast and the storyboard: {0} to download the first time.', gbs(klein.toGet))}
          {getKlein()}
        </div>
      )}
      {studio && <StudioNeeds studio={kind} onError={setError} />}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <StoryPicker
        open={picker === 'story'}
        onClose={() => setPicker(null)}
        value={story}
        confirm={!!idea.trim() && !story}
        onPick={s => {
          setSeconds(storySeconds(s))
          setIdea(storyText(s, storySeconds(s)))
          setPicker(null)
        }}
      />
      <LookPicker studio={kind} open={picker === 'look'} onClose={() => setPicker(null)} value={look} auto onPick={k => (setLook(k), setPicker(null))} />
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
              window.api.filmDelete({ id: d.id }).then(
                () => {
                  dropDoc(d.id)
                  shelf.delete(d.id)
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
          <h1>{studioName(kind)}</h1>
        </header>
        <div className="carousel-empty">
          <p>{tr('The Studio needs FLUX.2 Klein for the script, the cast and the storyboard: {0} to download the first time.', gbs(klein.toGet))}</p>
          {getKlein('btn primary')}
        </div>
      </section>
    )

  if (!doc)
    return (
      <section className="page director director-start" data-format={format} data-kind={kind}>
        <header>
          <StudioBanner studio={kind} />
          <button className="link studio-back" onClick={home}>
            <ArrowLeftIcon size={14} />
            {tr('Studio')}
          </button>
          <h1>{studioName(kind)}</h1>
          <span>{tr(WORDS[kind].about)}</span>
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
  const shotSeconds = secondsOf(kind)
  const members = [...plan.cast.map(m => ({ ...m, kind: 'cast' as const })), ...plan.places.map(m => ({ ...m, kind: 'places' as const }))]
  const has = (f: string | null | undefined) => !!f && known.has(f)
  const src = (file: string | null | undefined) => (has(file) ? `frames://output/${encodeURIComponent(file!)}` : null)
  const doing = (key: string) => making.has(mk(doc.id, key))
  // Enquanto alguma etapa deste filme roda, a ordem dos planos fica parada: os resultados chegam pelo número do plano.
  // O plano pedido a um modelo pago também: ele já foi cobrado com o quadro e o texto de agora.
  const filming = [...making].some(k => k.startsWith(`${doc.id}:`))
  const orders = doc.orders ?? []
  const busy = filming || orders.some(o => !!o)
  const { step, cast: castReady, film: filmDone } = filmStep(doc, has)
  // Com o filme pronto é o próximo passo, e vem no alto; antes disso, no fim do painel.
  const episodeButton = kind === 'drama' && (
    <button className="btn" onClick={() => goOn(doc)} disabled={busy} data-next-episode title={tr('The same characters, places and look, in a new script that starts where this one ends')}>
      <BookOpenTextIcon size={16} />
      {tr('Next episode')}
    </button>
  )
  const total = plan.shots.reduce((s, x) => s + x.seconds, 0)
  // O clipe não passa do fim da música.
  const roof = kind === 'clip' && doc.song?.length ? Math.min(filmRoof(kind), Math.floor(doc.song.length - doc.song.start)) : filmRoof(kind)
  const change = (fn: (d: FilmDoc) => FilmDoc) => patch(doc.id, fn)
  /** Tirar um plano com algo feito pergunta antes: as versões dele saem junto. */
  const removeShot = async (i: number) => {
    if ((doc.frames[i] || doc.clips[i] || doc.plan.shots[i].versions?.length) && !(await confirmDelete({ title: tr('Remove shot {0}?', num(i + 1)), text: [tr('The shot and its other versions leave the film. Their pictures and videos stay in the History.')], action: tr('Remove') }))) return
    change(x => keepLost(x, d => dropShot(d, i)))
    setPick({ kind: 'film' })
  }
  // Continuar só com o seguinte no mesmo lugar (o último plano sempre corta).
  const canContinue = (i: number) => i + 1 < plan.shots.length && plan.shots[i + 1].place === plan.shots[i].place

  // Tudo já foi feito uma vez, e só falta o recusado ou o que é de uma folha de antes.
  const again = step === 1 || step === 2 ? plan.shots.flatMap((_, i) => ((step === 1 ? frameDue : clipDue)(doc, i) ? [i] : [])) : []
  const named = (list: number[]) => new Intl.ListFormat(getLang()).format(list.map(i => num(i + 1)))
  const refused = again.filter(i => doc.marks?.[(step === 1 ? doc.frames : doc.clips)[i] ?? ''] === 'no')
  const older = again.filter(i => !refused.includes(i))
  // Mais de três nomes não cabem no botão: a linha de baixo diz quais são.
  const redo = again.length > 3 ? trn(again.length, 'Redo {0} shot', 'Redo {0} shots') : trn(again.length, 'Redo shot {1}', 'Redo shots {1}', named(again))
  const only = again.length > 0 && plan.shots.every((_, i) => (step === 1 ? continues(plan, i) || has(doc.frames[i]) : has(doc.clips[i])))

  const next: { label: string; run: () => void; icon: ReactNode } =
    step === 0
      ? { label: tr('Make the cast'), run: () => void film.makeCast(doc.id), icon: <SparkleIcon size={16} weight="fill" /> }
      : step === 1
        ? { label: only ? redo : tr('Make the storyboard'), run: () => void film.makeFrames(doc.id), icon: <SparkleIcon size={16} weight="fill" /> }
        : step === 2
          ? { label: only ? redo : tr('Film the shots'), run: () => void film.makeClips(doc.id), icon: <FilmSlateIcon size={16} weight="fill" /> }
          : { label: filmDone ? tr('Assemble again') : tr('Assemble the film'), run: () => void assemble(), icon: <FilmSlateIcon size={16} weight="fill" /> }

  const media = (i: number) => {
    const clip = src(doc.clips[i])
    const pic = src(doc.frames[i])
    if (clip) return <PartVideo key={clip} trim={trimOf(doc, i)} data-loop="" src={clip} poster={pic ?? undefined} muted loop playsInline preload="metadata" aria-label={tr('Shot {0}', num(i + 1))} />
    if (pic) return <img src={pic} alt={tr('Shot {0}', num(i + 1))} />
    return <span className="desk-empty">{doing(`frame${i}`) || doing(`clip${i}`) || orders[i] ? tr('Making…') : continues(plan, i) ? tr('Starts where shot {0} ends', num(i)) : tr('No frame yet')}</span>
  }

  // Os planos ainda sem vídeo que podem ir a um modelo pago (quem canta no Clipe é sempre filmado aqui).
  const unfilmed = plan.shots.flatMap((s, i) => ((!has(doc.clips[i]) || clipDue(doc, i)) && !filmsHere(plan, s) ? [i] : []))
  const shot = pick.kind === 'shot' && plan.shots[pick.i] ? { s: plan.shots[pick.i], i: pick.i } : null
  const member = pick.kind === 'member' ? members.find(m => m.id === pick.id) : undefined

  return (
    <section className="page director desk-page" data-format={doc.format}>
      <header className="desk-head">
        <button className="link studio-back" onClick={home}>
          <ArrowLeftIcon size={14} />
          {tr('Studio')} · {studioName(kind)}
        </button>
        <div className="desk-title">
          <h1>{plan.title}</h1>
          <p>{plan.logline}</p>
        </div>
      </header>
      {/* As etapas e o próximo passo não somem quando a página rola. */}
      <div className="desk-bar">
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
        <div className="desk-go">
          <button className="btn primary desk-next" onClick={next.run} disabled={busy} aria-busy={busy}>
            {next.icon}
            {busy ? (doing('clips') || !filming ? tr('Filming the shots…') : tr('Making…')) : next.label}
          </button>
          {filming && (
            <button className="btn desk-stop" onClick={() => stopFilm(doc.id)} title={tr('What is ready stays. A shot already ordered from a paid model still arrives.')}>
              <StopIcon size={16} weight="fill" />
              {tr('Stop')}
            </button>
          )}
        </div>
      </div>
      {again.length > 0 && !busy && (
        <p className="desk-why">
          {[
            refused.length > 0 && trn(refused.length, 'Shot {1} was refused.', 'Shots {1} were refused.', named(refused)),
            older.length > 0 && trn(older.length, 'Shot {1} is out of date: something it uses changed after it was made.', 'Shots {1} are out of date: something they use changed after they were made.', named(older)),
          ].filter(Boolean).join(' ')}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="desk" ref={loops}>
        <div className="desk-main">
          {/* O escolhido, grande: o filme pronto, um plano ou a folha de um personagem. As escolhas dele ficam no painel. Sem filme ainda, nada:
              o storyboard sobe para o lugar dele. */}
          {(shot || member || filmDone) && <div className="desk-stage">
            {shot ? (
              src(doc.clips[shot.i]) ? (
                <ShotTrim
                  key={doc.clips[shot.i]}
                  src={src(doc.clips[shot.i])!}
                  poster={src(doc.frames[shot.i]) ?? undefined}
                  label={tr('Shot {0}', num(shot.i + 1))}
                  trim={trimOf(doc, shot.i)}
                  onTrim={t => change(x => withTrim(x, shot.i, t))}
                  joined={shot.s.after === 'continue' || continues(plan, shot.i)}
                  follows={kind === 'clip'}
                  disabled={busy}
                />
              ) : (
                <div className="desk-preview" data-empty={!src(doc.frames[shot.i]) || undefined}>{media(shot.i)}</div>
              )
            ) : member ? (
              <div className="desk-preview desk-sheet" aria-busy={doing(member.id)} data-empty={!src(doc.sheets[member.id]) || undefined}>
                {src(doc.sheets[member.id]) ? <img src={src(doc.sheets[member.id])!} alt={member.name} /> : <span className="desk-empty">{doing(member.id) ? tr('Making…') : tr('No picture yet')}</span>}
              </div>
            ) : (
              <div className="desk-preview">
                <video src={src(doc.film)!} controls playsInline className="director-film" aria-label={plan.title} />
              </div>
            )}
          </div>}

          <div className="desk-time" aria-label={tr('Timeline')}>
            <ol>
              {plan.shots.map((_, i) => (
                <li key={i} style={{ flexGrow: shotLength(doc, i) }} data-join={continues(plan, i) || undefined}>
                  <button
                    aria-pressed={shot?.i === i}
                    onClick={() => setPick({ kind: 'shot', i })}
                    aria-label={`${tr('Shot {0}', num(i + 1))} · ${secs(shotLength(doc, i))}`}
                    style={src(doc.frames[i]) ? { backgroundImage: `url("${src(doc.frames[i])}")` } : undefined}
                  >
                    <span>
                      {num(i + 1)} · {secs(shotLength(doc, i))}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <button className="desk-total" aria-pressed={pick.kind === 'film'} onClick={() => setPick({ kind: 'film' })} title={tr('The film')}>
              <FilmSlateIcon size={15} />
              {tr('The film')} · {secs(filmLength(doc))}
            </button>
          </div>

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
              {plan.shots.map((s, i) => {
                const review = src(doc.clips[i] ?? doc.frames[i]) ? reviewOf(doc, i) : null
                return (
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
                    if (drag) change(x => keepLost(x, d => moveShot(d, drag.from, i)))
                    setDrag(null)
                    setPick({ kind: 'shot', i })
                  }}
                >
                  <button
                    className="desk-card"
                    draggable={!busy}
                    aria-pressed={shot?.i === i}
                    aria-busy={doing(`frame${i}`) || doing(`clip${i}`) || !!orders[i]}
                    data-order={orders[i] ? '' : undefined}
                    aria-label={`${tr('Shot {0}', num(i + 1))}: ${s.beat || s.action}${doc.odd[i] ? `. ${tr('Check this shot: {0}', doc.odd[i]!)}` : ''}${review ? `. ${tr(REVIEW_NAMES[review])}` : ''}`}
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
                      <span>{secs(shotLength(doc, i))}</span>
                      {doc.odd[i] && !review && <WarningIcon size={14} weight="fill" className="desk-warn" aria-label={tr('Check this shot: {0}', doc.odd[i]!)} />}
                      {review && <span className="desk-mark" data-mark={review}>{review === 'ok' ? <CheckIcon size={14} weight="bold" /> : review === 'no' ? <XIcon size={14} weight="bold" /> : <ClockCounterClockwiseIcon size={14} weight="bold" />}</span>}
                    </span>
                    <span className="desk-beat">{s.line ? `“${s.line.text}”` : s.beat || s.action}</span>
                  </button>
                  {i + 1 < plan.shots.length && (
                    <button
                      className="desk-link"
                      data-after={s.after}
                      disabled={busy || (s.after === 'cut' && !canContinue(i))}
                      onClick={() => change(x => editKept(x, i, { after: s.after === 'continue' ? 'cut' : 'continue' }))}
                      aria-label={s.after === 'continue' ? tr('Shot {0} continues into shot {1}: click to cut', num(i + 1), num(i + 2)) : tr('Cut from shot {0} to shot {1}: click to continue', num(i + 1), num(i + 2))}
                      title={s.after === 'cut' && !canContinue(i) ? tr('Only a cut: the next shot is in another place') : s.after === 'continue' ? tr('Continues: the next shot starts on the last frame of this one. Click to cut.') : tr('Cut. Click to continue into the next shot.')}
                    >
                      <i aria-hidden="true" />
                      {s.after === 'continue' ? <LinkSimpleIcon size={13} weight="bold" /> : <ScissorsIcon size={13} weight="bold" />}
                    </button>
                  )}
                </li>
                )
              })}
            </ol>
            <p className="desk-hint">{tr('Drag a shot to change the order. Click the line between two shots to choose a cut or a continuation.')}</p>
          </div>
        </div>

        <aside className="desk-panel" aria-label={tr('Details')}>
          {shot ? (
            <>
              <div className="desk-panel-head">
                <h2>{tr('Shot {0}', num(shot.i + 1))}</h2>
                <div className="desk-tools">
                  <button className="icon-btn" onClick={() => (change(x => keepLost(x, d => moveShot(d, shot.i, shot.i - 1))), setPick({ kind: 'shot', i: shot.i - 1 }))} disabled={busy || shot.i === 0} aria-label={tr('Move left')} title={tr('Move left')}>
                    <CaretLeftIcon size={15} />
                  </button>
                  <button className="icon-btn" onClick={() => (change(x => keepLost(x, d => moveShot(d, shot.i, shot.i + 1))), setPick({ kind: 'shot', i: shot.i + 1 }))} disabled={busy || shot.i === plan.shots.length - 1} aria-label={tr('Move right')} title={tr('Move right')}>
                    <CaretRightIcon size={15} />
                  </button>
                  <button
                    className="icon-btn"
                    onClick={() => (change(x => keepLost(x, d => duplicateShot(d, shot.i))), setPick({ kind: 'shot', i: shot.i + 1 }))}
                    disabled={busy || plan.shots.length >= shotRoof(kind) || total + shot.s.seconds > roof}
                    aria-label={tr('Duplicate')}
                    title={tr('Duplicate')}
                  >
                    <CopySimpleIcon size={15} />
                  </button>
                  <button className="icon-btn" onClick={() => void removeShot(shot.i)} disabled={busy || plan.shots.length <= 2} aria-label={tr('Remove shot {0}', num(shot.i + 1))} title={tr('Remove shot {0}', num(shot.i + 1))}>
                    <TrashIcon size={15} />
                  </button>
                </div>
              </div>
              {orders[shot.i] && (
                <div className="desk-order" role="status">
                  <p>
                    {waits[orders[shot.i]!]?.paused ?? tr('Being filmed by {0}.', crew?.find(m => m.id === shot.s.by)?.name ?? shot.s.by ?? '')}
                    {typeof waits[orders[shot.i]!]?.pct === 'number' && ` ${num(Math.round(waits[orders[shot.i]!].pct!))}%`}
                  </p>
                  <small>{keepOpen([orders[shot.i]!], waits) ?? tr('Already accepted: you can close FramesUI, it comes when you open again.')}</small>
                  <button className="btn small" onClick={() => change(x => ({ ...x, orders: setAt(x.orders ?? [], shot.i, null) }))} title={tr('The video still goes to the History when it is ready, and it is still charged.')}>
                    {tr('Stop waiting')}
                  </button>
                </div>
              )}
              {shot.s.beat && shot.s.beat !== shot.s.action && <p className="desk-panel-beat">{shot.s.beat}</p>}
              <Review key={shot.i} doc={doc} i={shot.i} history={history} src={src} change={change} busy={busy} />
              {doc.odd[shot.i] && (
                <p className="director-odd">
                  <WarningIcon size={14} weight="fill" />
                  {tr('Check this shot: {0}', doc.odd[shot.i]!)}
                </p>
              )}
              {!busy && verdictOf(doc, shot.i) === 'unseen' && (
                <p className="director-odd">
                  <WarningIcon size={14} weight="fill" />
                  {tr('This shot was not checked.')}
                </p>
              )}
              {takesOf(doc, shot.i).filter(t => src(t.file)).length > 1 && (
                <div className="field">
                  <span>{tr('Drawings of this shot')}</span>
                  <div className="desk-takes" role="group" aria-label={tr('Drawings of this shot')}>
                    {takesOf(doc, shot.i).map((t, k) =>
                      src(t.file) ? (
                        <button
                          key={t.file}
                          className="desk-take"
                          aria-pressed={t.file === doc.frames[shot.i]}
                          disabled={busy}
                          onClick={() => t.file !== doc.frames[shot.i] && change(x => putTake(x, shot.i, t))}
                          aria-label={t.odd ? tr('Drawing {0}: {1}', num(k + 1), t.odd) : tr('Drawing {0}', num(k + 1))}
                          title={t.odd ?? tr('Drawing {0}', num(k + 1))}
                        >
                          <img src={src(t.file)!} alt="" loading="lazy" />
                          {t.odd && <WarningIcon size={13} weight="fill" className="desk-warn" />}
                        </button>
                      ) : null,
                    )}
                  </div>
                  {doc.clips[shot.i] && <small>{tr('Choosing another drawing removes the video of this shot.')}</small>}
                </div>
              )}
              <div className="tabs slide" role="group" aria-label={tr('Settings of the shot')} style={{ '--i': Object.keys(SIDES).indexOf(side), '--n': 3 } as CSSProperties}>
                {(Object.keys(SIDES) as Side[]).map(k => (
                  <button key={k} aria-pressed={side === k} aria-controls={`desk-${k}`} onClick={() => setSide(k)}>
                    {tr(SIDES[k])}
                  </button>
                ))}
              </div>
              <div className="desk-side" id="desk-scene" hidden={side !== 'scene'}>
                <label className="field">
                  <span>{tr('What happens')}</span>
                  <textarea value={shot.s.action} onChange={e => change(x => editKept(x, shot.i, { action: e.target.value }))} rows={4} maxLength={400} aria-label={tr('What happens in shot {0}', num(shot.i + 1))} disabled={busy} />
                </label>
                {shot.s.needs?.map(need => (
                  <p className="desk-needs" key={need}>
                    {needsLine([need], plan.cast)}
                    {/* Pedido errado do modelo de texto: sai antes de o quadro ser desenhado com ele. */}
                    {!doc.frames[shot.i] && (
                      <button className="btn small" onClick={() => change(x => editShot(x, shot.i, { needs: x.plan.shots[shot.i].needs?.filter(n => n !== need) }))} disabled={busy}>
                        {tr('Not needed')}
                      </button>
                    )}
                  </p>
                ))}
                {plan.thing && shows(plan.thing, shot.s.action) && (
                  <div className="field desk-thing">
                    <label htmlFor="desk-thing">{tr('The same in every shot: {0}', plan.thing.name)}</label>
                    <textarea id="desk-thing" value={plan.thing.look} onChange={e => change(x => withThing(x, { name: plan.thing!.name, look: e.target.value }))} rows={3} maxLength={240} disabled={busy} />
                    <button className="btn small" onClick={() => change(x => withThing(x, null))} disabled={busy}>
                      {tr('Not needed')}
                    </button>
                  </div>
                )}
                {kind === 'anime' && (
                  <div className="field desk-end">
                    <label htmlFor="desk-end">{tr('How the shot ends')}</label>
                    <textarea id="desk-end" value={shot.s.end ?? ''} onChange={e => change(x => editKept(x, shot.i, { end: e.target.value || undefined }))} rows={3} maxLength={300} disabled={busy} />
                    {src(endOf(doc, shot.i)?.file) && (
                      <div className="desk-end-pic">
                        <img src={src(endOf(doc, shot.i)?.file)!} alt={tr('The last picture of shot {0}', num(shot.i + 1))} loading="lazy" />
                        <button className="btn small" onClick={() => void film.makeEnds(doc.id, [shot.i], true)} disabled={busy}>
                          <ArrowClockwiseIcon size={14} />
                          {tr('Redo the ending')}
                        </button>
                        <small>{tr('The shot is filmed from its first frame to this picture.')}</small>
                      </div>
                    )}
                  </div>
                )}
                {kind === 'drama' && (
                  <div className="field desk-line">
                    <span>{tr('Who speaks')}</span>
                    <select
                      value={shot.s.line?.who ?? ''}
                      onChange={e => change(x => editKept(x, shot.i, { line: e.target.value ? { who: e.target.value, text: shot.s.line?.text ?? '' } : null }))}
                      disabled={busy}
                      aria-label={tr('Who speaks')}
                    >
                      <option value="">{tr('Nobody')}</option>
                      {plan.cast.filter(c => shot.s.cast.includes(c.id)).map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    {shot.s.line && (
                      <textarea
                        value={shot.s.line.text}
                        onChange={e => {
                          // O plano cresce até a fala caber nele.
                          const line = { who: shot.s.line!.who, text: e.target.value }
                          const need = Math.min(rules.max, Math.max(shot.s.seconds, Math.ceil(lineSeconds(line.text))))
                          change(x => editKept(x, shot.i, need === shot.s.seconds ? { line } : { line, seconds: need }))
                        }}
                        rows={2}
                        maxLength={200}
                        disabled={busy}
                        placeholder={tr('The exact words, in the language they are spoken')}
                        aria-label={tr('What is said')}
                      />
                    )}
                    {shot.s.line && lineSeconds(shot.s.line.text) > rules.max && <small className="desk-missing">{tr('This line does not fit in {0} seconds. Shorten it.', num(rules.max))}</small>}
                  </div>
                )}
                {kind === 'clip' && (
                  <label className="desk-check">
                    <input type="checkbox" checked={!!shot.s.sings} onChange={e => change(x => editKept(x, shot.i, { sings: e.target.checked }))} disabled={busy || !shot.s.cast.length} />
                    <span>
                      {tr('Sings to the camera')}
                      <small>{tr('This part of the song: {0} to {1}', clock(songAt(plan.shots, shot.i, doc.song?.start ?? 0)), clock(songAt(plan.shots, shot.i + 1, doc.song?.start ?? 0)))}</small>
                    </span>
                  </label>
                )}
                {kind === 'ad' && (
                  <label className="desk-check">
                    <input type="checkbox" checked={!!shot.s.product} onChange={e => change(x => editKept(x, shot.i, { product: e.target.checked }))} disabled={busy} />
                    <span>
                      {tr('The product is in this shot')}
                      <small>{tr('Its photo is a reference for the frame.')}</small>
                    </span>
                  </label>
                )}
                <label className="field">
                  <span>{tr('Place')}</span>
                  <select value={shot.s.place} onChange={e => change(x => editKept(x, shot.i, { place: e.target.value }))} disabled={busy}>
                    {plan.places.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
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
                            onClick={() => change(x => editKept(x, shot.i, castChange(shot.s, c.id)))}
                          >
                            <span className="desk-avatar">{src(doc.sheets[c.id]) ? <img src={src(doc.sheets[c.id])!} alt="" /> : null}</span>
                            {c.name}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
                <Feelings shot={shot.s} cast={plan.cast} onPick={feel => change(x => editKept(x, shot.i, { feel }))} disabled={busy} />
              </div>
              <div className="desk-side" id="desk-camera" hidden={side !== 'camera'}>
                <div className="desk-fields">
                  <div className="field">
                    <Chip thumb={<Thumb src={sizeArt(shot.s.size)} />} label={tr('Framing')} value={tr(SIZE_NAMES[shot.s.size])} onClick={() => setPicker('size')} disabled={busy} />
                  </div>
                  <div className="field">
                    <Chip thumb={<Thumb src={cameraArt(shot.s.camera).poster} clip={cameraArt(shot.s.camera).clip} />} label={tr('Camera')} value={tr(CAMERA_NAMES[shot.s.camera])} onClick={() => setPicker('camera')} disabled={busy} />
                  </div>
                  <div className="field">
                    <AngleChip value={shot.s.angle ?? 'eye'} onPick={k => change(x => editKept(x, shot.i, { angle: k }))} disabled={busy} />
                  </div>
                </div>
                <div className="field">
                  <span>{tr('Seconds')}</span>
                  <div className="tabs slide" role="group" aria-label={tr('Seconds')} style={{ '--i': shotSeconds.indexOf(shot.s.seconds), '--n': shotSeconds.length } as CSSProperties}>
                    {shotSeconds.map(x => (
                      <button key={x} aria-pressed={shot.s.seconds === x} onClick={() => change(d => editKept(d, shot.i, { seconds: x }))} disabled={busy || (x > shot.s.seconds && total - shot.s.seconds + x > roof) || (!!shot.s.line && x < Math.min(rules.max, Math.ceil(lineSeconds(shot.s.line.text))))}>
                        {tr('{0} s', num(x))}
                      </button>
                    ))}
                  </div>
                </div>
                {kind === 'anime' && <FightBeat value={shot.s.fx} onPick={fx => change(x => editKept(x, shot.i, { fx }))} disabled={busy} />}
              </div>
              <div className="desk-side" id="desk-crew" hidden={side !== 'crew'}>
                {filmsHere(plan, shot.s) ? (
                  <p className="desk-side-note">{tr('This shot is always filmed on this computer, because the mouth follows the song.')}</p>
                ) : (
                  <CrewChip value={shot.s.by ?? null} crew={crew} shots={[shot.s]} doc={doc} onPick={by => change(x => editKept(x, shot.i, { by: by ?? undefined }))} onConnect={onCloud} disabled={busy} />
                )}
                {!orders[shot.i] && <OwnMedia key={`own${doc.id}${shot.i}`} doc={doc} i={shot.i} busy={busy} makesSound={makesSound} change={change} use={pick => film.useOwn(doc.id, shot.i, pick)} onError={setError} />}
              </div>
              <ShotPicker open={picker === 'size'} onClose={() => setPicker(null)} kind="size" keys={SIZES as ShotSize[]} value={shot.s.size} onPick={k => (change(x => editKept(x, shot.i, { size: k })), setPicker(null))} />
              <ShotPicker open={picker === 'camera'} onClose={() => setPicker(null)} kind="camera" keys={CAMERAS as Camera[]} value={shot.s.camera} onPick={k => (change(x => editKept(x, shot.i, { camera: k })), setPicker(null))} />
              <div className="desk-actions">
                {castReady && !continues(plan, shot.i) && (
                  <button className="btn small" onClick={() => void film.makeFrames(doc.id, shot.i)} disabled={busy}>
                    <ArrowClockwiseIcon size={14} />
                    {has(doc.frames[shot.i]) ? tr('Redo the frame') : tr('Make the frame')}
                  </button>
                )}
                {has(doc.clips[shot.i]) && (
                  <button className="btn small" onClick={() => void film.makeClips(doc.id, shot.i)} disabled={busy}>
                    <ArrowClockwiseIcon size={14} />
                    {tr('Redo the video')}
                  </button>
                )}
              </div>
            </>
          ) : member ? (
            <>
              <div className="desk-panel-head">
                <h2>{member.name}</h2>
                <span className="desk-kind">{member.kind === 'cast' ? tr('Character') : tr('Place')}</span>
              </div>
              <p className="desk-panel-beat">{member.kind === 'cast' ? tr('Every shot with {0} uses this sheet as the reference.', member.name) : tr('Every shot here takes its colors and light from this picture.')}</p>
              <label className="field">
                <span>{member.kind === 'cast' ? tr('Who {0} is', member.name) : tr('How {0} looks', member.name)}</span>
                <textarea value={member.look} onChange={e => editMember(member.kind, member.id, { look: e.target.value })} rows={member.kind === 'cast' ? 2 : 6} maxLength={600} disabled={busy} />
              </label>
              {member.kind === 'cast' && <PersonPhoto key={`${doc.id}:${member.id}`} film={doc.id} member={member} disabled={busy} onChange={c => editMember('cast', member.id, c)} onError={setError} />}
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
              {kind === 'drama' && member.kind === 'cast' && (
                <label className="field">
                  <span>{tr('Voice')}</span>
                  <input type="text" value={member.voice ?? ''} onChange={e => editMember('cast', member.id, { voice: e.target.value })} maxLength={160} disabled={busy} />
                </label>
              )}
              <HowMade history={history} files={[{ name: tr('Picture'), file: doc.sheets[member.id] }]} />
              <div className="desk-actions">
                <button className="btn small" onClick={() => void film.makeCast(doc.id, member.id)} disabled={busy} data-make>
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
              <div className="desk-panel-head">
                <h2>{tr('The film')}</h2>
                <span className="desk-kind">{doc.format === '9:16' ? tr('Vertical 9:16') : tr('Horizontal 16:9')}</span>
              </div>
              {filmDone && (
                <button
                  className="btn primary studio-premiere-open"
                  onClick={() => {
                    // Só toca aberta: o vídeo da estreia fica parado (e mudo de fato) enquanto a janela está fechada.
                    // O filme do centro para: senão os dois tocam com som.
                    document.querySelector<HTMLVideoElement>('.desk-stage video.director-film')?.pause()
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
              {filmDone && episodeButton}
              {filmDone && <FilmFiles key={doc.id} doc={doc} entry={history.find(e => e.file === doc.film)} src={src} onError={setError} onOpen={onOpen} />}
              <Chip
                thumb={<Thumb src={lookOf(plan.look) ? lookArt(lookOf(plan.look)!) : undefined} />}
                label={tr('Look')}
                value={lookOf(plan.look) ? tr(LOOK_NAMES[lookOf(plan.look)!]) : tr('From the script')}
                onClick={() => setPicker('restyle')}
                disabled={busy}
              />
              <SetChip
                value={plan.set}
                onPick={s => change(x => withSet(x, s))}
                disabled={busy}
                warn={plan.places.some(p => has(doc.sheets[p.id])) || doc.frames.some(has) || doc.clips.some(has) ? tr('The places, the storyboard and the shots are made again; what was made stays in the History.') : undefined}
              />
              {unfilmed.length > 0 && (
                <CrewChip
                  all
                  value={unfilmed.every(i => plan.shots[i].by === plan.shots[unfilmed[0]].by) ? (plan.shots[unfilmed[0]].by ?? null) : null}
                  crew={crew}
                  shots={unfilmed.map(i => plan.shots[i])}
                  doc={doc}
                  onPick={by => change(x => unfilmed.reduce((d, i) => (d.plan.shots[i].by === (by ?? undefined) ? d : editKept(d, i, { by: by ?? undefined })), x))}
                  onConnect={onCloud}
                  disabled={busy}
                />
              )}
              <QualityPick doc={doc} history={history} has={has} onPick={quality => change(d => ({ ...d, quality }))} disabled={busy} />
              <FilmBudget key={`budget-${doc.id}`} doc={doc} crew={crew} due={unfilmed.filter(i => plan.shots[i].by && !orders[i])} onError={setError} />
              <SongChip
                value={doc.song ?? null}
                onPick={x => change(d => keepLost(d, y => withSong(y, x)))}
                songs={songs}
                seconds={total}
                label={kind === 'clip' ? tr('Song') : tr('Soundtrack')}
                about={kind === 'clip' ? tr('The part of the song that becomes the video, as long as the film.') : kind === 'drama' || (songGivesWay({ ...doc, song: true }, makesSound) && doc.clips.some(c => isOwn(doc, c) && !isCovered(doc, c))) ? tr('A song from the History or a file, playing low under the voices.') : tr('A song from the History or a file, over the whole film.')}
                optional={kind !== 'clip'}
                none={kind === 'anime' || kind === 'cinema' ? tr('None chosen') : undefined}
                disabled={busy}
                warn={kind === 'clip' && doc.clips.some((c, i) => has(c) && plan.shots[i].sings) ? tr('The shots where someone sings will be filmed again.') : undefined}
              />
              {(kind === 'anime' || kind === 'drama') && <CutPanel studio={kind} value={doc.cut ?? {}} onPick={cut => change(d => ({ ...d, cut, film: undefined, uncut: undefined }))} disabled={busy} uncut={doc.uncut} song={!!doc.song} made={filmDone} onError={setError} picture={src(doc.frames.find(f => src(f))) ?? undefined} tall={doc.format === '9:16'} words={plan.shots.find(s => s.line?.text)?.line?.text ?? plan.title} />}
              {kind === 'cinema' && <SoundPick studio="cinema" heard={heardShots(doc, history)} value={doc.cut ?? {}} onPick={cut => change(d => ({ ...d, cut, film: undefined }))} disabled={busy} song={!!doc.song} made={filmDone} onError={setError} />}
              {!hasMontage(kind) && (
                <label className="desk-check" data-grain>
                  <input type="checkbox" checked={!!doc.cut?.grain} disabled={busy} onChange={e => change(d => ({ ...d, cut: { ...d.cut, grain: e.target.checked }, film: undefined }))} />
                  <span>
                    {tr('Film grain')}
                    <small>{tr('A light, moving texture over the whole film, like on film stock. The file gets a few times larger.')}</small>
                  </span>
                </label>
              )}
              {kind === 'ad' && (
                <>
                  <ProductChip value={doc.product ? { name: doc.product, title: tr('Change photo'), url: inputSrc(doc.product) } : null} onPick={p => (URL.revokeObjectURL(p.url), change(d => withProduct(d, { file: p.name })))} onError={setError} disabled={busy} />
                  <label className="field">
                    <span>{tr('Product')}</span>
                    <textarea value={plan.product ?? ''} onChange={e => change(d => withProduct(d, { look: e.target.value }))} rows={3} maxLength={400} disabled={busy} />
                  </label>
                </>
              )}
              <StudioNeeds studio={kind} onError={setError} />
              <LookPicker
                studio={kind}
                open={picker === 'restyle'}
                onClose={() => setPicker(null)}
                value={lookOf(plan.look)}
                current={plan.look}
                auto={false}
                confirm={members.some(m => has(doc.sheets[m.id]) && !doc.elements?.[m.id]) || doc.frames.some(has) || doc.clips.some(has) || filmDone}
                onPick={k => {
                  setPicker(null)
                  if (k !== 'auto') change(x => restyle(x, looksFor(kind)[k]))
                }}
              />
              <dl className="desk-facts">
                {doc.episode && (
                  <>
                    <dt>{tr('Series')}</dt>
                    <dd>{tr('Episode {0}, after “{1}”', num(doc.episode.n), doc.episode.past.at(-1)?.title ?? '')}</dd>
                  </>
                )}
                <dt>{tr('Look')}</dt>
                <dd>{plan.look}</dd>
                <dt>{tr('Length')}</dt>
                <dd>
                  {trn(plan.shots.length, '{0} shot', '{0} shots')} · {secs(filmLength(doc))}
                </dd>
                {doc.idea && (
                  <>
                    <dt>{tr('Idea')}</dt>
                    <dd>{doc.idea}</dd>
                  </>
                )}
              </dl>
              {!filmDone && episodeButton}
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
                {trn(plan.shots.length, '{0} shot', '{0} shots')} · {secs(filmLength(doc))} · {doc.format === '9:16' ? tr('Vertical 9:16') : tr('Horizontal 16:9')}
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

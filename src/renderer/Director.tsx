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
import { Studio, STUDIOS, type StudioKey, StudioBanner } from './Studio'
import { newRun, type Run } from './queue'
import { CAMERAS, strayedBefore, dropShot, duplicateShot, editShot, endKey, endOf, FILM_FORMATS, looksFor, MAX_FILM, MAX_IN_SHOT, MAX_SHOTS, MIN_FILM, MIN_SHOT, moveShot, REQUIRED_TRAITS, restyle, SIZES, TRAITS, withProduct, withSet, withSong, filmsHere, settleOrders, shotCost, shotPictures, TAKE_TRIES, takesOf, withEnd, withTake } from '../engine/director.mjs'
import { CAMERA_DOWNLOAD } from '../engine/camera.mjs'
import { hasMontage } from '../engine/montage.mjs'
import { captionLayers } from './captions'
import { TEMPO_KEYS } from '../engine/set.mjs'
import { AngleChip, CrewChip, CutPanel, Feelings, FightBeat, SetChip, TEMPO_NAMES, useCrew } from './StudioSet'
import { clean, usd } from './cloudkit'
import { lineSeconds, songAt, studioOf } from '../engine/studios.mjs'
import { ProductChip, SongChip, StudioNeeds, type Product } from './StudioExtras'
import { useFromTop } from './scroll'
import { CAMERA_NAMES, cameraArt, Chip, LOOK_NAMES, lookArt, LookPicker, ShotPicker, SIZE_NAMES, sizeArt, Thumb, useLoops, type LookKey } from './StudioKit'
import { msg, num, tr, trn } from '../i18n.mjs'
import type { Camera, CloudModel, FilmSet, Tempo, EditInfo, Entry, FilmDoc, FilmElement, FilmFormat, FilmMember, FilmPlan, FilmShot, FilmSong, ShotSize, Trait } from './frames.d.ts'
import { confirmDelete } from './Confirm'
import { inputSrc } from './Gallery'
import { clock } from './Sound'

interface Props {
  history: Entry[]
  klein: EditInfo | null
  enqueue: (run: Run) => void
  leave: (id: string) => void
  onResults: (entries: Entry[]) => void
  onDownloadKlein: () => void
  /** Abre a página dos modelos pagos, onde a conta é ligada. */
  onCloud: () => void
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
const lengthsOf = (kind: StudioKey) => studioOf(kind).lengths.filter(s => s >= MIN_FILM && s <= MAX_FILM)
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
/** Do Início direto para a página de um studio; o filme que estava aberto fica na prateleira. */
export const enterStudio = (studio: StudioKey) => {
  if (work.doc) shelf.set(work.doc.id, work.doc)
  setWork(w => ({ ...w, doc: null, studio, dirty: false }))
}
const docNow = (id: string) => (work.doc?.id === id ? work.doc : (shelf.get(id) ?? null))
/** O que está sendo feito, por filme: `<filme>:frame2`, `<filme>:clips`... */
const mk = (id: string, key: string) => `${id}:${key}`
/** O que a conferência acha errado no desenho. */
const FLAW_TEXT = {
  people: msg('someone who is not in this shot'),
  hand: msg('an extra hand or arm'),
  weapon: msg('one weapon too many'),
  loose: msg('a weapon nobody is holding'),
}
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
const lookOf = (text: string) => Object.entries({ ...looksFor(), ...looksFor('anime'), ...looksFor('ad') }).find(([, t]) => t === text)?.[0] ?? null

/** O plano começa no último quadro do anterior. */
const continues = (plan: FilmPlan, i: number) => i > 0 && plan.shots[i - 1].after === 'continue'

/** Outra voz: a folha continua valendo, e os planos em que a pessoa fala são filmados de novo. */
const withVoice = (d: FilmDoc, id: string, voice: string): FilmDoc => ({
  ...d,
  plan: { ...d.plan, cast: d.plan.cast.map(c => (c.id === id ? { ...c, voice } : c)) },
  clips: d.clips.map((c, i) => (d.plan.shots[i].line?.who === id ? null : c)),
  film: undefined,
})

/** Põe ou tira alguém do plano; quem sai não fala nem canta mais nele. */
function castChange(s: FilmShot, id: string): Partial<FilmShot> {
  const cast = s.cast.includes(id) ? s.cast.filter(x => x !== id) : [...s.cast, id]
  return { cast, ...(s.line && !cast.includes(s.line.who) ? { line: null } : {}), ...(s.sings && !cast.length ? { sings: false } : {}) }
}

/** Vezes que o desenho do fim é tentado: ele não aparece parado no filme, então basta menos que o primeiro quadro. */
const END_TRIES = 3

type Pick = { kind: 'film' } | { kind: 'shot'; i: number } | { kind: 'member'; id: string }

export function Director({ history, klein, enqueue, leave, onResults, onDownloadKlein, onCloud }: Props) {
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
  // O ritmo do corte e o set (câmera, lente e luz) do próximo filme; os modelos pagos que filmam no formato do filme aberto.
  const [tempo, setTempo] = useState<Tempo>('auto')
  const [set, setSet] = useState<FilmSet>({})
  const crew = useCrew(doc?.format)
  // O studio da barra de criação (na entrada, o Cinema), a foto do produto e a música do próximo filme.
  const kind: StudioKey = studio ?? 'cinema'
  const rules = studioOf(kind)
  const [product, setProduct] = useState<Product | null>(null)
  const [song, setSong] = useState<FilmSong | null>(null)
  const songs = useMemo(() => history.filter(e => e.kind === 'audio'), [history])
  // A lista do "@" fecha um pouco depois de o campo perder o foco (o clique numa opção chega antes); a ficha Elementos cancela.
  const blurTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const loops = useLoops<HTMLDivElement>()
  // Outro filme aberto (ou a volta ao Studio): nenhum seletor fica aberto de antes.
  useEffect(() => setPicker(null), [doc?.id, studio])
  useFromTop(`${studio}|${doc?.id}`)
  // Cada studio tem os seus visuais e as suas durações.
  useEffect(() => {
    setLook('auto')
    setSeconds(s => (lengthsOf(kind).includes(s) ? s : 15))
  }, [kind])
  const known = useMemo(() => new Set(history.map(e => e.file)), [history])
  useEffect(() => {
    if (doc) return
    window.api.films().then(setSaved, () => {})
    window.api.elements().then(setElements, () => {})
  }, [doc])

  // Planos pedidos a um modelo pago: o vídeo pode chegar com o filme fechado ou depois de o app reabrir. Quem sabe é o processo
  // principal; a tela pergunta ao abrir o filme e a cada notícia da nuvem.
  const [waits, setWaits] = useState<Record<string, { state: string; pct?: number | null; paused?: string | null }>>({})
  const waiting = doc?.orders?.filter(o => !!o).join() ?? ''
  useEffect(() => {
    if (!doc || !waiting) return
    const id = doc.id
    let live = true
    const ask = () =>
      void window.api.directorOrders(waiting.split(',')).then(
        found => {
          const d = docNow(id)
          if (!live || !d?.orders) return
          setWaits(found)
          const came = d.orders.flatMap((o, i) => (o && found[o]?.state === 'ready' ? [{ i, file: found[o].file! }] : []))
          if (came.length || d.orders.some(o => o && found[o]?.state === 'lost')) patch(id, x => settleOrders(x, found, tr('The paid video did not arrive. Film this shot again.')))
          // Conferido como os do PC, mas nunca refeito sozinho: refazer custa dinheiro.
          for (const { i, file } of came)
            void window.api.directorCheck({ plan: d.plan, shot: i, clip: file, sheets: d.sheets }).then(
              check => {
                if (check?.ok === false) patch(id, x => (x.clips[i] === file ? { ...x, odd: setAt(x.odd, i, check.gone ? tr('The person leaves the picture before the end') : tr('The video leaves the place: {0}', check.why)), strayed: setAt(x.strayed ?? x.clips.map(() => null), i, file) } : x))
              },
              () => {},
            )
        },
        () => {},
      )
    ask()
    const off = window.api.onCloud(ask)
    return () => {
      live = false
      off()
    }
  }, [doc?.id, waiting])

  // O filme que sai da tela fica na prateleira (shelf).
  const shelve = () => work.doc && shelf.set(work.doc.id, work.doc)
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
    if (!idea.trim() || writing || lacks) return
    setWriting(true)
    setError('')
    try {
      const written = await window.api.directorPlan({ idea: idea.trim(), format, seconds, elements: picked.map(e => ({ id: e.id })), studio: kind, tempo, set, ...(kind === 'ad' ? { product: product!.name } : {}), ...(kind === 'clip' ? { song: song! } : {}) })
      // O look pronto troca o que o roteiro escreveu, antes de qualquer folha.
      const plan = look === 'auto' ? written : { ...written, look: looksFor(kind)[look] }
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
      setWork(w => ({ ...w, studio: kind, dirty: true, doc: { ...(kind === 'ad' ? { product: product!.name } : {}), ...(kind === 'clip' ? { song } : {}), id: newId(), idea: idea.trim(), format, seconds, plan, sheets, elements: linked, frames: Array(n).fill(null), odd: Array(n).fill(null), clips: Array(n).fill(null), seed: newSeed() } }))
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

  /** O aviso de um quadro reprovado, no idioma da pessoa. */
  const oddText = (check: NonNullable<Awaited<ReturnType<typeof window.api.directorCheck>>>) =>
    check.flaws.length
      ? check.flaws.map(f => tr(FLAW_TEXT[f])).join('; ')
      : check.place
        ? tr('Not in the place: {0}', check.why)
        : check.product
          ? tr('Not the product in the photo: {0}', check.why)
          : check.why || tr('Does not match the cast')

  /**
   * O primeiro quadro dos planos pedidos: cada um é desenhado e conferido, e o que não passa é desenhado de novo, até TAKE_TRIES vezes.
   * Se nenhum passa, fica o que errou menos, com o aviso. Desenhar todos antes de conferir poupa a troca de modelos na placa.
   */
  async function drawFrames(d: FilmDoc, list: number[], seedFor: (i: number) => number): Promise<void> {
    const best = new Map<number, { file: string; odd: string; faults: number }>()
    let todo = list
    for (let round = 0; round < TAKE_TRIES && todo.length; round++) {
      const keys = todo.map(i => mk(d.id, `frame${i}`))
      setMaking(keys, true)
      try {
        const made = await Promise.all(
          todo.map(async i => {
            const e = await queued('image', tr('Director: shot {0}', num(i + 1)), run => window.api.directorStill(run, { film: d.id, plan: d.plan, format: d.format, shot: i, sheets: d.sheets, ...(d.product ? { product: d.product } : {}), seed: round ? newSeed() : seedFor(i) }))
            if (e) patch(d.id, x => withTake(x, i, { file: e.file, odd: null }))
            return { i, file: e?.file }
          }),
        )
        const again = await Promise.all(
          made.map(async ({ i, file }) => {
            if (!file || docNow(d.id)?.frames[i] !== file) return null
            const check = await window.api.directorCheck({ plan: d.plan, shot: i, frame: file, sheets: d.sheets, ...(d.product ? { product: d.product } : {}) })
            if (check?.ok !== false) {
              best.delete(i)
              return null
            }
            const odd = oddText(check)
            patch(d.id, x => (x.frames[i] === file ? withTake(x, i, { file, odd }) : x))
            const was = best.get(i)
            if (!was || check.faults < was.faults) best.set(i, { file, odd, faults: check.faults })
            return i
          }),
        )
        todo = again.filter(i => i !== null)
      } catch (err) {
        setError(message(err))
        todo = []
      } finally {
        setMaking(keys, false)
      }
    }
    for (const [i, { file, odd }] of best) patch(d.id, x => (takesOf(x, i).some(t => t.file === file) ? withTake(x, i, { file, odd }) : x))
  }
  /**
   * O desenho de como cada plano do Anime termina: a câmera boa filma até ele, e a roupa e a pose não se perdem no meio. Só onde ela está
   * no PC. Conferido como o quadro; se nenhum passa, fica o que não tem erro de desenho, e sem nenhum o plano é filmado sem ele.
   */
  async function makeEnds(id: string, list: number[], redo = false) {
    const d = docNow(id)
    if (!d || d.plan.studio !== 'anime') return
    const wants = list.filter(i => {
      const was = endOf(d, i)
      return endKey(d, i) && !d.plan.shots[i].by && (redo || !was || (was.file && !known.has(was.file)))
    })
    if (!wants.length) return
    const needs = await window.api.directorNeeds({ studio: 'anime' }).catch(() => null)
    if (needs?.template !== CAMERA_DOWNLOAD || needs.missing) return
    const keys = wants.map(i => mk(id, `end${i}`))
    setMaking(keys, true)
    try {
      const spare = new Map<number, { file: string; faults: number }>()
      let todo = wants
      for (let round = 0; round < END_TRIES && todo.length; round++) {
        const made = await Promise.all(
          todo.map(async i => {
            const e = await queued('image', tr('Director: end of shot {0}', num(i + 1)), run => window.api.directorStill(run, { film: id, plan: d.plan, format: d.format, shot: i, end: true, sheets: d.sheets, seed: round || redo ? newSeed() : d.seed + 300 + i }))
            return { i, file: e?.file }
          }),
        )
        const again = await Promise.all(
          made.map(async ({ i, file }) => {
            // Cancelado ou com erro: fica para a próxima rodada, sem marcar que nenhum serviu.
            if (!file) return spare.delete(i), null
            const check = await window.api.directorCheck({ plan: d.plan, shot: i, frame: file, end: true, sheets: d.sheets })
            if (check?.ok !== false) {
              spare.delete(i)
              patch(id, x => withEnd(x, i, file))
              return null
            }
            const was = spare.get(i)
            if (!check.flaws.length && (!was || check.faults < was.faults)) spare.set(i, { file, faults: check.faults })
            return i
          }),
        )
        todo = again.filter(i => i !== null)
      }
      for (const i of todo) patch(id, x => withEnd(x, i, spare.get(i)?.file ?? null))
    } catch (err) {
      setError(message(err))
    } finally {
      setMaking(keys, false)
    }
  }
  async function makeFrames(only?: number) {
    if (!doc) return
    const d = doc
    setError('')
    const list = d.plan.shots.map((_, i) => i).filter(i => (only === undefined ? !continues(d.plan, i) && !(d.frames[i] && known.has(d.frames[i]!)) : i === only))
    // Uma marca só para as duas etapas: sem ela o botão seguinte acendia entre uma e outra.
    setMaking([mk(d.id, 'frames')], true)
    try {
      await drawFrames(d, list, i => (only === undefined ? d.seed + 100 + i : newSeed()))
      if (only === undefined) await makeEnds(d.id, d.plan.shots.map((_, i) => i))
    } finally {
      setMaking([mk(d.id, 'frames')], false)
    }
  }

  /** As imagens que vão com o plano, redesenhadas em JPEG: só elas e o texto saem do PC. */
  const cloudPictures = (d: FilmDoc, i: number, frame: string, m: CloudModel) =>
    Promise.all(
      shotPictures(m, d.plan.shots[i], d).map(async p => {
        const url = p.kind === 'product' ? inputSrc(d.product!) : `frames://output/${encodeURIComponent(p.kind === 'frame' ? frame : d.sheets[p.id])}`
        const res = await fetch(url)
        if (!res.ok) throw new Error(tr('This picture is no longer in the History.'))
        return clean(await res.blob())
      }),
    )
  /** O plano pedido ao modelo pago: volta quando o pedido foi aceito, e o vídeo chega depois. */
  async function orderShot(d: FilmDoc, i: number, frame: string, m: CloudModel) {
    const order = crypto.randomUUID()
    try {
      const pictures = await cloudPictures(d, i, frame, m)
      await window.api.directorCloud({ film: d.id, plan: d.plan, format: d.format, shot: i, order, sheets: d.sheets, ...(d.product ? { product: d.product } : {}), pictures, cost: shotCost(m, d.plan.shots[i], d) ?? 0 })
      patch(d.id, x => ({ ...x, orders: setAt(x.orders ?? x.clips.map(() => null), i, order), odd: setAt(x.odd, i, null) }))
      return true
    } catch (err) {
      setError(message(err))
      return false
    }
  }
  /** O preço dos planos pagos desta rodada, aceito antes de qualquer pedido. */
  async function agree(d: FilmDoc, list: number[]) {
    const cams = list.map(i => ({ i, m: crew?.find(m => m.id === d.plan.shots[i].by) }))
    const lost = cams.find(c => !c.m)
    if (lost) {
      setError(crew ? tr('Shot {0}: the model chosen to film it is not available now. Choose another one.', num(lost.i + 1)) : tr('Connect your OpenRouter account in Paid models first, or film on this computer.'))
      return false
    }
    const total = cams.reduce((s, c) => s + (shotCost(c.m!, d.plan.shots[c.i], d) ?? 0), 0)
    return !!(await confirmDelete({
      title: tr('Film for {0}?', usd(total)),
      text: [
        ...cams.map(c => `${tr('Shot {0}', num(c.i + 1))}: ${c.m!.name}, ${usd(shotCost(c.m!, d.plan.shots[c.i], d) ?? 0)}`),
        tr('You pay OpenRouter for each video. The frame, the sheets of the cast and the text of the shot go to OpenRouter and to the company of the model.'),
        tr('A video that was accepted cannot be canceled.'),
      ],
      action: tr('Film and pay'),
      safe: true,
    }))
  }

  /** Os vídeos na ordem: o plano que continua o anterior ganha antes o último quadro dele. Segue com o filme fechado. */
  async function makeClips(only?: number) {
    if (!doc) return
    const id = doc.id
    // Os pagos desta rodada. O plano que continua de um pago que ainda não chegou espera por ele.
    const start = doc
    const todo = start.plan.shots.map((_, i) => i).filter(i => (only !== undefined ? i === only : !(start.clips[i] && known.has(start.clips[i]!)) && !start.orders?.[i]))
    const paid: number[] = []
    for (const i of todo) if (start.plan.shots[i].by && !(only === undefined && continues(start.plan, i) && (paid.includes(i - 1) || start.orders?.[i - 1])) && !filmsHere(start.plan, start.plan.shots[i])) paid.push(i)
    setError('')
    // Marcado antes da pergunta: dois cliques seguidos não abrem duas rodadas.
    if (work.making.has(mk(id, 'clips'))) return
    setMaking([mk(id, 'clips')], true)
    try {
      if (paid.length && !(await agree(start, paid))) return
      await makeEnds(id, todo)
      for (let i = 0; i < doc.plan.shots.length; i++) {
        const d = docNow(id)
        if (!d) return
        if (only !== undefined ? i !== only : (d.clips[i] && known.has(d.clips[i]!)) || d.orders?.[i]) continue
        // Pago que não estava na conta aceita não sai nesta rodada.
        const by = filmsHere(d.plan, d.plan.shots[i]) ? undefined : d.plan.shots[i].by
        if (by && !paid.includes(i)) continue
        const key = mk(id, `clip${i}`)
        setMaking([key], true)
        let frame = d.frames[i]
        // O vídeo de antes saiu do lugar (nesta rodada ou numa de antes): o seguinte não continua dele.
        if (continues(d.plan, i) && strayedBefore(d, i)) {
          await drawFrames(d, [i], () => newSeed())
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
        if (by) {
          const m = crew?.find(c => c.id === by)
          if (frame && m) await orderShot(docNow(id) ?? d, i, frame, m)
          setMaking([key], false)
          continue
        }
        for (let attempt = 0; frame && attempt < 2; attempt++) {
          const f = frame
          const seed = only === undefined && attempt === 0 ? d.seed + 200 + i : newSeed()
          const last = endOf(docNow(id) ?? d, i)?.file
          const e = await queued('video', tr('Director: video of shot {0}', num(i + 1)), run => window.api.directorClip(run, { film: id, plan: d.plan, format: d.format, shot: i, frame: f, ...(last ? { end: last } : {}), ...(d.plan.studio === 'clip' ? { song: d.song } : {}), seed }))
          if (!e) break
          // O plano seguinte que continua este começava no último quadro do vídeo de antes: sai, para ser feito de novo.
          patch(id, x => (x.plan.shots[i].after === 'continue' && i + 1 < x.clips.length ? { ...x, clips: setAt(setAt(x.clips, i, e.file), i + 1, null), frames: setAt(x.frames, i + 1, null), film: undefined } : { ...x, clips: setAt(x.clips, i, e.file), film: undefined }))
          const check = d.sheets[d.plan.shots[i].place] || d.plan.shots[i].cast.length ? await window.api.directorCheck({ plan: d.plan, shot: i, clip: e.file, sheets: d.sheets }).catch(() => null) : null
          if (check?.ok !== false || docNow(id)?.clips[i] !== e.file) break
          if (attempt === 1)
            patch(id, x => (x.clips[i] === e.file ? { ...x, odd: setAt(x.odd, i, check.gone ? tr('The person leaves the picture before the end') : tr('The video leaves the place: {0}', check.why)), strayed: setAt(x.strayed ?? x.clips.map(() => null), i, e.file) } : x))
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
    // Anime e Drama curto: a montagem do studio, com as legendas desenhadas aqui, no tamanho do primeiro plano.
    const cut = hasMontage(d.plan.studio) && !d.cut?.plain
    const e = await queued('video', tr('Director: film'), async run => {
      const first = history.find(x => x.file === d.clips[0])
      const captions = cut && d.plan.studio === 'drama' && d.cut?.captions !== false && first ? await captionLayers(d.plan, first.width, first.height) : []
      return window.api.directorFilm(run, { film: d.id, title: d.plan.title, clips: d.clips.filter((c): c is string => !!c), studio: d.plan.studio ?? 'cinema', ...(d.song ? { song: d.song } : {}), ...(cut ? { cut: { plan: d.plan, calm: !!d.cut?.calm, captions } } : {}) })
    })
    if (e) patch(d.id, x => ({ ...x, film: e.file, uncut: cut && e.cuts === undefined }))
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

  /** O que falta escolher antes do roteiro: o Anúncio parte da foto, o Clipe da música. */
  const lacks = kind === 'ad' && !product ? tr('Choose the photo of the product first.') : kind === 'clip' && !song ? tr('Choose the song first.') : ''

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
          placeholder={tr(WORDS[kind].hint)}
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
        <button className="btn primary studio-write" onClick={() => void write()} disabled={!idea.trim() || writing || !!lacks} title={lacks || undefined} aria-busy={writing}>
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
            <button key={x} aria-pressed={seconds === x} onClick={() => setSeconds(x)} disabled={kind === 'clip' && !!song?.length && song.start + x > song.length}>
              {tr('{0} s', num(x))}
            </button>
          ))}
        </div>
        {kind !== 'drama' && (
          <div className="tabs slide" role="group" aria-label={tr('Pace')} title={tr('How fast the film cuts from one shot to the next')} style={{ '--i': TEMPO_KEYS.indexOf(tempo), '--n': TEMPO_KEYS.length } as CSSProperties} data-tempo>
            {TEMPO_KEYS.map(t => (
              <button key={t} aria-pressed={tempo === t} onClick={() => setTempo(t)}>
                {tr(TEMPO_NAMES[t])}
              </button>
            ))}
          </div>
        )}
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
      {studio && <StudioNeeds studio={kind} onError={setError} />}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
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
          <h1>{studioName(kind)}</h1>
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
  const castReady = members.every(m => has(doc.sheets[m.id]))
  const framesReady = plan.shots.every((_, i) => continues(plan, i) || has(doc.frames[i]))
  const clipsReady = doc.clips.every(has)
  const step = !castReady ? 0 : !framesReady ? 1 : !clipsReady ? 2 : 3
  const filmDone = has(doc.film)
  const total = plan.shots.reduce((s, x) => s + x.seconds, 0)
  // O clipe não passa do fim da música.
  const roof = kind === 'clip' && doc.song?.length ? Math.min(MAX_FILM, Math.floor(doc.song.length - doc.song.start)) : MAX_FILM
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
    return <span className="desk-empty">{doing(`frame${i}`) || doing(`clip${i}`) || orders[i] ? tr('Making…') : continues(plan, i) ? tr('Starts where shot {0} ends', num(i)) : tr('No frame yet')}</span>
  }

  // Os planos ainda sem vídeo que podem ir a um modelo pago (quem canta no Clipe é sempre filmado aqui).
  const unfilmed = plan.shots.flatMap((s, i) => (!has(doc.clips[i]) && !filmsHere(plan, s) ? [i] : []))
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
          {busy ? (doing('clips') || !filming ? tr('Filming the shots…') : tr('Making…')) : next.label}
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
                    aria-busy={doing(`frame${i}`) || doing(`clip${i}`) || !!orders[i]}
                    data-order={orders[i] ? '' : undefined}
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
                    <span className="desk-beat">{s.line ? `“${s.line.text}”` : s.beat || s.action}</span>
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
                    disabled={busy || plan.shots.length >= MAX_SHOTS || total + shot.s.seconds > roof}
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
              {orders[shot.i] && (
                <div className="desk-order" role="status">
                  <p>
                    {waits[orders[shot.i]!]?.paused ?? tr('Being filmed by {0}.', crew?.find(m => m.id === shot.s.by)?.name ?? shot.s.by ?? '')}
                    {typeof waits[orders[shot.i]!]?.pct === 'number' && ` ${num(Math.round(waits[orders[shot.i]!].pct!))}%`}
                  </p>
                  <small>{tr('Already accepted: you can close FramesUI, it comes when you open again.')}</small>
                  <button className="btn small" onClick={() => change(x => ({ ...x, orders: setAt(x.orders ?? [], shot.i, null) }))} title={tr('The video still goes to the History when it is ready, and it is still charged.')}>
                    {tr('Stop waiting')}
                  </button>
                </div>
              )}
              {shot.s.beat && <p className="desk-panel-beat">{shot.s.beat}</p>}
              {doc.odd[shot.i] && (
                <p className="director-odd">
                  <WarningIcon size={14} weight="fill" />
                  {tr('Check this shot: {0}', doc.odd[shot.i]!)}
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
                          onClick={() => t.file !== doc.frames[shot.i] && change(x => withTake(x, shot.i, t))}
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
              <label className="field">
                <span>{tr('What happens')}</span>
                <textarea value={shot.s.action} onChange={e => change(x => editShot(x, shot.i, { action: e.target.value }))} rows={4} maxLength={400} aria-label={tr('What happens in shot {0}', num(shot.i + 1))} disabled={busy} />
              </label>
              {kind === 'anime' && (
                <div className="field desk-end">
                  <label htmlFor="desk-end">{tr('How the shot ends')}</label>
                  <textarea id="desk-end" value={shot.s.end ?? ''} onChange={e => change(x => editShot(x, shot.i, { end: e.target.value || undefined }))} rows={3} maxLength={300} disabled={busy} />
                  {src(endOf(doc, shot.i)?.file) && (
                    <div className="desk-end-pic">
                      <img src={src(endOf(doc, shot.i)?.file)!} alt={tr('The last picture of shot {0}', num(shot.i + 1))} loading="lazy" />
                      <button className="btn small" onClick={() => void makeEnds(doc.id, [shot.i], true)} disabled={busy}>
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
                    onChange={e => change(x => editShot(x, shot.i, { line: e.target.value ? { who: e.target.value, text: shot.s.line?.text ?? '' } : null }))}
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
                        change(x => editShot(x, shot.i, need === shot.s.seconds ? { line } : { line, seconds: need }))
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
                  <input type="checkbox" checked={!!shot.s.sings} onChange={e => change(x => editShot(x, shot.i, { sings: e.target.checked }))} disabled={busy || !shot.s.cast.length} />
                  <span>
                    {tr('Sings to the camera')}
                    <small>{tr('This part of the song: {0} to {1}', clock(songAt(plan.shots, shot.i, doc.song?.start ?? 0)), clock(songAt(plan.shots, shot.i + 1, doc.song?.start ?? 0)))}</small>
                  </span>
                </label>
              )}
              {kind === 'ad' && (
                <label className="desk-check">
                  <input type="checkbox" checked={!!shot.s.product} onChange={e => change(x => editShot(x, shot.i, { product: e.target.checked }))} disabled={busy} />
                  <span>
                    {tr('The product is in this shot')}
                    <small>{tr('Its photo is a reference for the frame.')}</small>
                  </span>
                </label>
              )}
              <div className="desk-fields">
                <div className="field">
                  <Chip thumb={<Thumb src={sizeArt(shot.s.size)} />} label={tr('Framing')} value={tr(SIZE_NAMES[shot.s.size])} onClick={() => setPicker('size')} disabled={busy} />
                </div>
                <div className="field">
                  <Chip thumb={<Thumb src={cameraArt(shot.s.camera).poster} clip={cameraArt(shot.s.camera).clip} />} label={tr('Camera')} value={tr(CAMERA_NAMES[shot.s.camera])} onClick={() => setPicker('camera')} disabled={busy} />
                </div>
                <div className="field">
                  <AngleChip value={shot.s.angle ?? 'eye'} onPick={k => change(x => editShot(x, shot.i, { angle: k }))} disabled={busy} />
                </div>
                {!filmsHere(plan, shot.s) && (
                  <div className="field">
                    <CrewChip value={shot.s.by ?? null} crew={crew} shots={[shot.s]} doc={doc} onPick={by => change(x => editShot(x, shot.i, { by: by ?? undefined }))} onConnect={onCloud} disabled={busy} />
                  </div>
                )}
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
                <div className="tabs slide" role="group" aria-label={tr('Seconds')} style={{ '--i': shotSeconds.indexOf(shot.s.seconds), '--n': shotSeconds.length } as CSSProperties}>
                  {shotSeconds.map(x => (
                    <button key={x} aria-pressed={shot.s.seconds === x} onClick={() => change(d => editShot(d, shot.i, { seconds: x }))} disabled={busy || (x > shot.s.seconds && total - shot.s.seconds + x > roof) || (!!shot.s.line && x < Math.min(rules.max, Math.ceil(lineSeconds(shot.s.line.text))))}>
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
                          onClick={() => change(x => editShot(x, shot.i, castChange(shot.s, c.id)))}
                        >
                          <span className="desk-avatar">{src(doc.sheets[c.id]) ? <img src={src(doc.sheets[c.id])!} alt="" /> : null}</span>
                          {c.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
              {kind === 'anime' && <FightBeat value={shot.s.fx} onPick={fx => change(x => editShot(x, shot.i, { fx }))} disabled={busy} />}
              <Feelings shot={shot.s} cast={plan.cast} onPick={feel => change(x => editShot(x, shot.i, { feel }))} disabled={busy} />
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
              {kind === 'drama' && member.kind === 'cast' && (
                <label className="field">
                  <span>{tr('Voice')}</span>
                  <input type="text" value={member.voice ?? ''} onChange={e => change(x => withVoice(x, member.id, e.target.value))} maxLength={160} disabled={busy} />
                </label>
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
                  onPick={by => change(x => unfilmed.reduce((d, i) => (d.plan.shots[i].by === (by ?? undefined) ? d : editShot(d, i, { by: by ?? undefined })), x))}
                  onConnect={onCloud}
                  disabled={busy}
                />
              )}
              <SongChip
                value={doc.song ?? null}
                onPick={x => change(d => withSong(d, x))}
                songs={songs}
                seconds={total}
                label={kind === 'clip' ? tr('Song') : tr('Soundtrack')}
                about={kind === 'clip' ? tr('The part of the song that becomes the video, as long as the film.') : kind === 'drama' ? tr('A song from the History or a file, playing low under the voices.') : tr('A song from the History or a file, over the whole film.')}
                optional={kind !== 'clip'}
                disabled={busy}
                warn={kind === 'clip' && doc.clips.some((c, i) => has(c) && plan.shots[i].sings) ? tr('The shots where someone sings will be filmed again.') : undefined}
              />
              {(kind === 'anime' || kind === 'drama') && <CutPanel studio={kind} value={doc.cut ?? {}} onPick={cut => change(d => ({ ...d, cut, film: undefined, uncut: undefined }))} disabled={busy} uncut={doc.uncut} />}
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

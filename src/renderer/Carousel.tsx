// Carrossel para Instagram: do tema ao post pronto. O modelo de texto local planeja os slides (layout, texto e imagem de cada um,
// e a tipografia do tema); a capa sai em 4 opções e a escolhida dá o visual de todos (referência de estilo do Klein), ou, no
// panorama, cada slide continua o anterior; o modelo de visão confere cada slide contra a capa e o que destoa é refeito uma vez;
// o texto de cada slide é desenhado aqui (carousel/render.ts), com o kit da marca, e continua editável; a prévia mostra o post num
// celular; exportar grava 01.jpg… e a legenda numa pasta, ou tudo num .zip.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { ArrowDownIcon, ArrowUpIcon, ArrowClockwiseIcon, DownloadSimpleIcon, FileZipIcon, ImagesIcon, MinusIcon, PaletteIcon, PlusIcon, SparkleIcon, TrashIcon, VideoCameraIcon, WarningIcon, XIcon } from '@phosphor-icons/react'
import { newRun, type Run } from './queue'
import { drawSlide, fontsReady, loadBitmap, overlayBytes, slideBytes, type Font, type SlideArt } from './carousel/render'
import { CAROUSEL_FORMATS, LOGO_CORNERS, MAX_ITEMS, MAX_PANORAMA, MAX_SLIDES, MAX_TAGS, MIN_SLIDES, PANORAMA_OPTIONS, TEXT_ROLES } from '../engine/carousel.mjs'
import { msg, num, tr, trn } from '../i18n.mjs'
import { CAROUSEL_TEMPLATES, templateOf } from '../engine/carousel-templates.mjs'
import { CarouselEntry, TemplatePicker, TemplateSlide } from './carousel/Entry'
import { useFromTop } from './scroll'
import { Chip, reduced } from './StudioKit'
import { FileButton } from './FileButton'
import type { BrandKit, CarouselDoc, CarouselFormat, CarouselSlide, EditInfo, Entry, RefKind, SlideRole, TypeTheme } from './frames.d.ts'
import { confirmDelete } from './Confirm'
import { Consent } from './Consent'
import { useKept } from './kept'
import { message } from './message'
import { dropDoc, saveDoc } from './saving'

interface Props {
  history: Entry[]
  klein: EditInfo | null
  enqueue: (run: Run) => void
  leave: (id: string) => void
  onResults: (entries: Entry[]) => void
  onDownloadKlein: () => void
  /** Tema pedido pelo Agente ("faz um carrossel sobre..."): preenche o começo; quem planeja continua sendo a pessoa. */
  start?: { brief: string; slides?: number; at: number } | null
  /** O tema já foi usado: quem guarda solta (voltar à página não o põe de novo por cima do que a pessoa escreveu). */
  onStarted?: () => void
}

const FORMATS: CarouselFormat[] = ['4:5', '1:1', '3:4']
/** Quantos slides, até a pessoa (ou o Agente) dizer outro número. */
const SLIDES = 6
const ROLE_NAMES: Record<SlideRole, string> = {
  cover: msg('Cover'),
  point: msg('Point'),
  quote: msg('Quote'),
  cta: msg('Call to action'),
  list: msg('List'),
  steps: msg('Step by step'),
  number: msg('Big number'),
  compare: msg('Comparison'),
}
/** Os layouts que a pessoa pode escolher depois da capa. */
const LAYOUTS: SlideRole[] = ['point', 'list', 'steps', 'number', 'compare', 'quote', 'cta']
const FONTS: { id: Font; name: string }[] = [
  { id: 'geist', name: msg('Modern') },
  { id: 'serif', name: msg('Classic') },
  { id: 'bold', name: msg('Bold') },
  { id: 'elegant', name: msg('Elegant') },
  { id: 'editorial', name: msg('Editorial') },
  // As dos modelos prontos (carousel-templates.mjs): dá para trocar para elas, e o kit da marca fica com as cinco de antes.
  { id: 'luxe', name: msg('Refined') },
  { id: 'paper', name: msg('Notebook') },
  { id: 'tech', name: msg('Technical') },
]
const KIT_FONTS = FONTS.slice(0, 5)
/** A tipografia do plano (e do kit) na fonte do slide: moderna e clássica são as de antes. */
const FONT_OF: Record<TypeTheme, Font> = { modern: 'geist', classic: 'serif', bold: 'bold', elegant: 'elegant', editorial: 'editorial' }
const THEME_OF: Record<string, TypeTheme> = { geist: 'modern', serif: 'classic', bold: 'bold', elegant: 'elegant', editorial: 'editorial' }
const CORNER_NAMES = { 'top-left': msg('Top left'), 'top-right': msg('Top right'), 'bottom-left': msg('Bottom left'), 'bottom-right': msg('Bottom right') }
const textOnly = (role: SlideRole) => (TEXT_ROLES as string[]).includes(role)
const newId = () => crypto.randomUUID().slice(0, 12)
const newSeed = () => Math.floor(Math.random() * 2 ** 31)

// O carrossel aberto fica fora do componente: as imagens levam minutos, e sair para o Histórico no meio não pode perder o
// trabalho (o resultado chega e entra no slide certo, pelo id do carrossel e do slide, mesmo com a página fechada).
// covers.sets: no panorama, cada opção é a faixa inteira, já cortada nos slides.
type Work = { doc: CarouselDoc | null; covers: { docId: string; files: string[]; sets?: string[][] } | null; making: Set<string>; dirty: boolean }
let work: Work = { doc: null, covers: null, making: new Set(), dirty: false }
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
/** Mudança feita pela pessoa: só esta grava (abrir um carrossel salvo não regrava o arquivo dele por cima). */
const editDoc = (fn: (d: CarouselDoc) => CarouselDoc) => setWork(w => (w.doc ? { ...w, doc: fn(w.doc), dirty: true } : w))
/** Muda um slide (pelo id), só se o carrossel ainda for o aberto. */
const patchById = (docId: string, slideId: string, change: Partial<CarouselSlide>) =>
  setWork(w => (w.doc?.id === docId ? { ...w, dirty: true, doc: { ...w.doc, slides: w.doc.slides.map(s => (s.id === slideId ? { ...s, ...change } : s)) } } : w))
/** Põe o arquivo no slide certo; imagem nova tira o aviso de que destoava e o vídeo feito da imagem de antes. */
const setSlideFile = (docId: string, slideId: string, file: string | undefined) => patchById(docId, slideId, { file, odd: undefined, video: undefined, videoKey: undefined })
/** O slide como está agora (as imagens chegam enquanto outras são feitas). */
const slideNow = (docId: string, slideId: string) => (work.doc?.id === docId ? work.doc.slides.find(s => s.id === slideId) : undefined)
/**
 * A foto (pessoa, estilo ou produto) e a autorização de cada carrossel, pelo id: fica fora do componente, como o trabalho, e vale só
 * para o carrossel planejado com ela (sair e voltar não a perde; um salvo aberto depois não a herda da tela inicial).
 */
type Anchor = { bytes: Uint8Array; name: string; width: number; height: number; url: string; kind: RefKind }
const anchorOf = new Map<string, { anchor: Anchor; consent: boolean }>()
const setMaking = (ids: string[], on: boolean) => setWork(w => ({ ...w, making: on ? new Set([...w.making, ...ids]) : new Set([...w.making].filter(k => !ids.includes(k))) }))
// Gravar o documento a cada mudança, com uma folga para não gravar a cada letra; sair da página não perde a última.
let saveTimer: ReturnType<typeof setTimeout> | undefined
/** O que ainda não chegou ao disco: reabrir o carrossel mostra esta versão, e não a antiga do arquivo. */
const edited = new Map<string, CarouselDoc>()
subscribe(() => {
  if (!work.doc || !work.dirty) return
  clearTimeout(saveTimer)
  const { id } = work.doc
  edited.set(id, work.doc)
  const save = async () => {
    const doc = edited.get(id)
    if (!doc) return
    await window.api.carouselSave({ doc })
    if (edited.get(id) === doc) edited.delete(id)
  }
  saveTimer = setTimeout(() => void saveDoc(id, save), 500)
})

/**
 * Imagens já carregadas: a prévia redesenha a cada letra sem recarregar. Até 24, a mais antiga sai (cada uma tem alguns MB), sem fechar:
 * quem a pediu pode ainda não ter desenhado, e fechada ela sai em branco (a memória volta sozinha);
 * a chave leva a hora da entrada, porque o motor pode dar o mesmo nome a um arquivo novo; falha não fica guardada.
 */
const bitmaps = new Map<string, Promise<ImageBitmap | null>>()
function bitmapOf(file: string, at = 0) {
  const key = `${file}@${at}`
  let got = bitmaps.get(key)
  if (!got) {
    got = loadBitmap(`frames://output/${encodeURIComponent(file)}`).then(b => {
      if (!b) bitmaps.delete(key)
      return b
    })
    bitmaps.set(key, got)
    while (bitmaps.size > 24) bitmaps.delete(bitmaps.keys().next().value!)
  }
  return got
}

type Brand = (BrandKit & { mark: ImageBitmap | null }) | null

/**
 * Um slide desenhado em tamanho cheio (o mesmo da exportação) e mostrado reduzido: a cor do texto, a sombra e o desfoque saem
 * iguais aos do arquivo final. O canvas visível tem a densidade da tela, para não ficar borrado.
 */
function SlideCanvas({ slide, doc, brand, width, label, at }: { slide: CarouselSlide; doc: CarouselDoc; brand: Brand; width: number; label: string; at: (file?: string) => number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [w, h] = CAROUSEL_FORMATS[doc.format].out
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const [cw, ch] = [Math.round(width * dpr), Math.round((width * h * dpr) / w)]
  const cover = doc.slides[0]?.file
  useEffect(() => {
    let live = true
    const t = setTimeout(async () => {
      const [image, coverImg] = await Promise.all([slide.file ? bitmapOf(slide.file, at(slide.file)) : null, cover ? bitmapOf(cover, at(cover)) : null, fontsReady()])
      const c = ref.current
      if (!live || !c) return
      const full = new OffscreenCanvas(w, h)
      drawSlide(full.getContext('2d') as unknown as CanvasRenderingContext2D, artOf(slide, doc, image, coverImg, brand), w, h)
      const g = c.getContext('2d')!
      g.imageSmoothingQuality = 'high'
      g.drawImage(full, 0, 0, cw, ch)
    }, 60)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [slide, doc.font, doc.template, doc.handle, doc.format, doc.counter, doc.slides.length, doc.slides.indexOf(slide), cover, brand, cw, ch, w, h]) // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} width={cw} height={ch} style={{ width }} aria-label={label} role="img" />
}

function artOf(slide: CarouselSlide, doc: CarouselDoc, image: ImageBitmap | null, cover: ImageBitmap | null, brand: Brand): SlideArt {
  return {
    role: slide.role,
    headline: slide.headline,
    body: slide.body,
    // A caixa de itens guarda as linhas como a pessoa digita (com a vazia do fim): no slide, só as que têm texto, sem os
    // asteriscos de destaque (o destaque é só do título).
    items: slide.items?.map(t => t.replace(/\*/g, '').trim()).filter(Boolean),
    stat: slide.stat?.replace(/\*/g, ''),
    columns: slide.columns?.map(c => ({ label: c.label.replace(/\*/g, ''), items: c.items.map(t => t.replace(/\*/g, '').trim()).filter(Boolean) })),
    place: slide.place ?? (slide.role === 'cover' ? 'bottom' : 'top'),
    image,
    cover,
    font: doc.font,
    handle: doc.handle,
    index: doc.slides.indexOf(slide),
    total: doc.slides.length,
    counter: doc.counter !== false,
    brand,
    style: doc.panorama ? null : (templateOf(doc.template)?.style ?? null),
  }
}
/**
 * O que o texto gravado num slide em vídeo depende: mudou depois do vídeo, o vídeo fica velho (a tela avisa e a exportação usa a
 * imagem parada até fazer de novo).
 */
const videoKey = (slide: CarouselSlide, doc: CarouselDoc, brand: Brand) =>
  JSON.stringify([slide.role, slide.headline, slide.body, slide.items, slide.stat, slide.columns, slide.place, doc.font, ...(doc.template ? [doc.template] : []), doc.handle, doc.counter, doc.slides.length, doc.slides.indexOf(slide), brand && [brand.accent, brand.background, brand.text, brand.corner, brand.logo?.length]])
/** O vídeo do slide, se ainda vale (feito com o texto de agora e ainda no Histórico). */
const freshVideo = (slide: CarouselSlide, doc: CarouselDoc, brand: Brand, has: (file: string) => boolean) => (slide.video && slide.videoKey === videoKey(slide, doc, brand) && has(slide.video) ? slide.video : null)

/** Documento salvo que se pode abrir (o arquivo é só do app, mas um estragado não derruba a página). */
const validDoc = (d: unknown): d is CarouselDoc => {
  const x = d as CarouselDoc
  return !!x && typeof x.id === 'string' && Array.isArray(x.slides) && x.slides.length > 0 && Object.hasOwn(CAROUSEL_FORMATS, String(x.format))
}

/** O logo de um data URL, carregado uma vez. */
const marks = new Map<string, Promise<ImageBitmap | null>>()
const markOf = (url?: string) => {
  if (!url) return Promise.resolve(null)
  if (!marks.has(url)) marks.set(url, loadBitmap(url))
  return marks.get(url) as Promise<ImageBitmap | null>
}

/** O kit da marca: cores, tipografia e logo, os mesmos em todo carrossel. Cada mudança é gravada. */
function BrandPanel({ kit, onChange }: { kit: BrandKit; onChange: (kit: BrandKit) => void }) {
  const [error, setError] = useState('')
  async function pickLogo(file: File | undefined) {
    if (!file) return
    setError('')
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return setError(tr('Use a PNG, JPEG or WebP image.'))
    if (file.size > 1_000_000) return setError(tr('The logo is too large: use an image under 1 MB.'))
    const url = await new Promise<string>(resolve => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result))
      r.readAsDataURL(file)
    })
    onChange({ ...kit, logo: url })
  }
  const color = (key: 'accent' | 'background' | 'text', label: string) => (
    <label className="brand-color">
      <input type="color" value={kit[key]} onChange={e => onChange({ ...kit, [key]: e.target.value })} />
      <span>{label}</span>
    </label>
  )
  return (
    <div className="brand-kit">
      <div className="brand-colors">
        {color('accent', tr('Highlight'))}
        {color('background', tr('Background'))}
        {color('text', tr('Text'))}
      </div>
      <div className="carousel-options">
        <label className="field">
          <span>{tr('Typeface')}</span>
          <select value={FONT_OF[kit.type]} onChange={e => onChange({ ...kit, type: THEME_OF[e.target.value] })}>
            {KIT_FONTS.map(f => (
              <option key={f.id} value={f.id}>
                {tr(f.name)}
              </option>
            ))}
          </select>
        </label>
        <div className="field">
          <span>{tr('Logo')}</span>
          <div className="brand-logo">
            {kit.logo ? <img src={kit.logo} alt="" /> : null}
            <FileButton className="btn small" onFile={f => void pickLogo(f)}>
              <ImagesIcon size={15} />
              {kit.logo ? tr('Change') : tr('Add a logo')}
            </FileButton>
            {kit.logo ? (
              <button className="btn small icon-only" onClick={() => onChange({ ...kit, logo: undefined })} aria-label={tr('Remove the logo')}>
                <XIcon size={14} />
              </button>
            ) : null}
          </div>
        </div>
        {kit.logo ? (
          <label className="field">
            <span>{tr('Logo corner')}</span>
            <select value={kit.corner} onChange={e => onChange({ ...kit, corner: e.target.value as BrandKit['corner'] })}>
              {LOGO_CORNERS.map(c => (
                <option key={c} value={c}>
                  {tr(CORNER_NAMES[c])}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      {error && <small className="warn">{error}</small>}
    </div>
  )
}

export function Carousel({ history, klein, enqueue, leave, onResults, onDownloadKlein, start, onStarted }: Props) {
  const { doc, covers: coverSet, making } = useSyncExternalStore(subscribe, () => work)
  const [saved, setSaved] = useState<CarouselDoc[]>([])
  const [brief, setBrief] = useKept('carousel.brief', '')
  const [count, setCount] = useKept('carousel.count', SLIDES)
  const [panorama, setPanorama] = useKept('carousel.panorama', false)
  const slides = Math.min(count, panorama ? MAX_PANORAMA : MAX_SLIDES)
  // O modelo pronto da série ('auto': o plano escolhe a tipografia e o visual, como antes) e a janela de escolher.
  const [template, setTemplate] = useKept('carousel.template', 'auto')
  const [picking, setPicking] = useState(false)
  const chosen = templateOf(template)
  const ideaBox = useRef<HTMLTextAreaElement>(null)
  /** Escolhe o modelo. Modelo e panorama se excluem: o desenho dos modelos (cartão, capa escurecida) quebraria a paisagem contínua. */
  const useTemplate = (id: string, focus = false) => {
    const t = templateOf(id)
    setTemplate(t ? t.id : 'auto')
    if (t) setPanorama(false)
    if (focus) {
      ideaBox.current?.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' })
      ideaBox.current?.focus({ preventScroll: true })
    }
  }
  const [format, setFormat] = useKept<CarouselFormat>('carousel.format', '4:5')
  const [anchor, setAnchor] = useKept<Anchor | null>('carousel.anchor', null)
  // Foto de uma pessoa: só com a confirmação de que ela autorizou (o processo principal confere de novo).
  const [consent, setConsent] = useKept('carousel.consent', false)
  // Aviso visível na legenda de que as imagens são de IA (a marca no arquivo sai sempre; ela sozinha não avisa quem lê).
  const [aiNote, setAiNote] = useKept('carousel.aiNote', true)
  const [busy, setBusy] = useKept<string | null>('carousel.busy', null)
  const [error, setError] = useKept('carousel.error', '')
  // O Agente mandou um tema: abre o começo com ele (um carrossel aberto fica aberto; o tema espera em "Novo carrossel").
  // A foto, a autorização, o modelo e o panorama de antes eram de outro carrossel.
  useEffect(() => {
    if (!start) return
    setBrief(start.brief.slice(0, 1500))
    setCount(Math.min(MAX_SLIDES, Math.max(MIN_SLIDES, start.slides ?? SLIDES)))
    setAnchor(null)
    setConsent(false)
    setTemplate('auto')
    setPanorama(false)
    if (!work.doc) setError('')
    setWork(w => (w.doc ? w : { ...w, covers: null }))
    onStarted?.()
  }, [start?.at]) // eslint-disable-line react-hooks/exhaustive-deps
  // Hashtags como a pessoa digita (com o espaço do fim): viram a lista ao sair do campo.
  const [tags, setTags] = useState('')
  useEffect(() => setTags(doc?.hashtags.join(' ') ?? ''), [doc?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useFromTop(String(doc?.id))
  const covers = coverSet && doc && coverSet.docId === doc.id ? coverSet.files : []
  const panoramas = coverSet && doc && coverSet.docId === doc.id ? (coverSet.sets ?? []) : []

  // O kit da marca (um só, para todo carrossel) e o logo já carregado para desenhar.
  const [kit, setKit] = useState<BrandKit | null>(null)
  const [mark, setMark] = useState<ImageBitmap | null>(null)
  useEffect(() => void window.api.carouselBrand().then(setKit, () => {}), [])
  useEffect(() => {
    let live = true
    void markOf(kit?.logo).then(b => live && setMark(b))
    return () => {
      live = false
    }
  }, [kit?.logo])
  const kitTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const saveKit = (next: BrandKit) => {
    // A tipografia do kit vale para o carrossel aberto que usa o kit (o slide desenha com doc.font).
    if (work.doc?.brand && next.type !== kit?.type) editDoc(d => ({ ...d, font: FONT_OF[next.type] }))
    setKit(next)
    clearTimeout(kitTimer.current)
    kitTimer.current = setTimeout(() => void window.api.carouselBrandSave({ kit: next }).catch(err => setError(message(err))), 400)
  }
  const brand: Brand = useMemo(() => (doc?.brand && kit ? { ...kit, mark } : null), [doc?.brand, kit, mark])
  const emptyKit: BrandKit = { accent: '#ffffff', background: '#16161a', text: '#ffffff', type: 'modern', corner: 'bottom-right' }

  // A lista dos salvos é lida de novo sempre que se volta a ela (depois de editar um, a lista mostra a versão nova).
  useEffect(() => {
    if (!doc) window.api.carousels().then(list => setSaved(list.filter(validDoc)), () => {})
  }, [doc])

  const setDoc = (next: CarouselDoc | null) => setWork(w => ({ ...w, doc: next, dirty: false }))
  const patchSlide = (i: number, change: Partial<CarouselSlide>) => editDoc(d => ({ ...d, slides: d.slides.map((s, k) => (k === i ? { ...s, ...change } : s)) }))
  const byFile = useMemo(() => new Map(history.map(e => [e.file, e])), [history])
  const at = (file?: string) => (file ? (byFile.get(file)?.at ?? 0) : 0)

  async function plan() {
    if (!brief.trim() || busy) return
    setBusy('plan')
    setError('')
    try {
      const p = await window.api.carouselPlan({ brief: brief.trim(), slides, format, anchors: anchor ? [anchor.kind] : [], panorama, ...(chosen ? { template: chosen.id } : {}) })
      const next: CarouselDoc = {
        id: newId(),
        title: p.title,
        brief: brief.trim(),
        format,
        caption: p.caption,
        hashtags: p.hashtags,
        look: p.look,
        // O modelo que põe o título da capa em cima (Agência) pede a imagem da capa com o vazio em cima.
        slides: p.slides.map((s, i) => ({ ...s, id: newId(), ...(i === 0 && chosen?.style.coverPlace ? { place: chosen.style.coverPlace } : {}),
          // Com modelo pronto, a chamada final fecha com a foto da capa: não gasta uma imagem.
          ...(chosen && s.role === 'cta' && !panorama ? { scene: '' } : {}) })),
        seed: newSeed(),
        handle: '',
        // Com um modelo pronto, a tipografia e as cores dele (o kit da marca fica desligado e liga no carrossel, se a pessoa
        // quiser); sem modelo, com o kit, a tipografia dele; sem nada, a que o plano escolheu pelo tema.
        font: chosen ? chosen.font : kit ? FONT_OF[kit.type] : (FONT_OF[p.type] ?? 'geist'),
        ...(chosen ? { template: chosen.id } : kit ? { brand: true } : {}),
        ...(panorama ? { panorama: true } : {}),
      }
      // Carrossel novo: grava já (entra na lista dos salvos). A foto da tela inicial passa a ser dele.
      if (anchor) anchorOf.set(next.id, { anchor, consent })
      // Com outro carrossel aberto nesse meio tempo, o novo só entra na lista.
      if (work.doc) await saveDoc(next.id, () => window.api.carouselSave({ doc: next }))
      else setWork(w => ({ ...w, doc: next, covers: null, dirty: true }))
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(null)
    }
  }

  /** Uma imagem de slide na fila. cover: a capa escolhida, que dá o visual. */
  async function makeImage(d: CarouselDoc, s: CarouselSlide, n: number, seed: number, cover?: string): Promise<string | null> {
    if (!s.scene) return null
    const run = crypto.randomUUID()
    enqueue(newRun(run, 'image', tr('Carousel: slide {0}', n + 1)))
    try {
      const held = anchorOf.get(d.id)
      const anchors = held ? [{ image: held.anchor.bytes, name: held.anchor.name, width: held.anchor.width, height: held.anchor.height, kind: held.anchor.kind }] : []
      const place = s.place ?? (s.role === 'cover' ? 'bottom' : 'top')
      const [e] = await window.api.carouselSlide(run, {
        carousel: d.id,
        slide: n,
        scene: s.scene,
        look: d.look ?? '',
        place,
        total: d.slides.length,
        consent: held?.consent ?? false,
        format: d.format,
        seed,
        ...(cover ? { cover } : {}),
        anchors,
        // No modelo com a foto num cartão, o texto fica fora dela: a imagem não reserva espaço vazio.
        ...(templateOf(d.template)?.style.frame === 'card' ? { open: false } : {}),
        // A composição do modelo pronto (só id que esta versão conhece: o de outra versão seria recusado no processo principal).
        ...(templateOf(d.template) ? { template: d.template } : {}),
      })
      onResults([e])
      return e.file
    } catch (err) {
      setError(message(err))
      return null
    } finally {
      leave(run)
    }
  }

  /** Um panorama inteiro na fila: a faixa larga cortada nos slides, na ordem (src/engine/carousel.mjs, panoramaPrompt). */
  async function makePanorama(d: CarouselDoc, seed: number): Promise<string[] | null> {
    const run = crypto.randomUUID()
    enqueue(newRun(run, 'image', tr('Carousel: panorama')))
    try {
      const scenes = d.slides.map(s => s.scene ?? '')
      const list = await window.api.carouselSlide(run, { carousel: d.id, slide: 0, scene: scenes[0], scenes, look: d.look ?? '', total: d.slides.length, format: d.format, seed })
      onResults(list)
      return [...list].sort((a, b) => (a.slide ?? 0) - (b.slide ?? 0)).map(e => e.file)
    } catch (err) {
      setError(message(err))
      return null
    } finally {
      leave(run)
    }
  }

  async function makeCovers() {
    if (!doc) return
    const d = doc
    setError('')
    setBusy('covers')
    if (d.panorama) {
      setWork(w => ({ ...w, covers: { docId: d.id, files: [], sets: [] } }))
      const sets = await Promise.all(Array.from({ length: PANORAMA_OPTIONS }, (_, k) => makePanorama(d, d.seed + 100 * k)))
      setWork(w => ({ ...w, covers: { docId: d.id, files: [], sets: sets.filter((x): x is string[] => !!x && x.length === d.slides.length) } }))
      setBusy(null)
      return
    }
    setWork(w => ({ ...w, covers: { docId: d.id, files: [] } }))
    const files = await Promise.all([0, 1, 2, 3].map(k => makeImage(d, d.slides[0], 0, d.seed + 100 * k)))
    // As capas são deste carrossel: se outro foi aberto enquanto isso, não aparecem nele.
    setWork(w => ({ ...w, covers: { docId: d.id, files: files.filter((f): f is string => !!f) } }))
    setBusy(null)
  }

  /** Uma imagem de slide, marcando o slide como "fazendo" enquanto isso; a capa dá o visual. */
  async function remake(d: CarouselDoc, s: CarouselSlide, seed: number) {
    const n = d.slides.findIndex(x => x.id === s.id)
    setMaking([s.id], true)
    const file = await makeImage(d, slideNow(d.id, s.id) ?? s, n, seed, n === 0 ? undefined : slideNow(d.id, d.slides[0].id)?.file)
    if (file) setSlideFile(d.id, s.id, file)
    setMaking([s.id], false)
    return file
  }

  /**
   * Slide em vídeo: a imagem do slide ganha movimento no LTX-2.3 e o texto, desenhado aqui numa camada transparente, entra em cada
   * quadro no motor. Clicar de novo num slide que já tem vídeo volta para a imagem parada.
   */
  async function makeVideo(i: number, again = false) {
    if (!doc) return
    const d = doc
    const s = d.slides[i]
    if (s.video && !again) return patchById(d.id, s.id, { video: undefined, videoKey: undefined })
    if (!s.file || !s.scene) return
    setError('')
    setMaking([s.id], true)
    const run = crypto.randomUUID()
    enqueue(newRun(run, 'video', tr('Carousel: video of slide {0}', i + 1)))
    try {
      const [w, h] = CAROUSEL_FORMATS[d.format].out
      const coverFile = d.slides[0]?.file
      const [image, cover] = await Promise.all([bitmapOf(s.file, at(s.file)), coverFile ? bitmapOf(coverFile, at(coverFile)) : null])
      const overlay = await overlayBytes(artOf(s, d, image, cover, brand), w, h)
      const e = await window.api.carouselVideo(run, { carousel: d.id, slide: i, file: s.file, overlay, scene: s.scene, look: d.look ?? '', format: d.format })
      onResults([e])
      patchById(d.id, s.id, { video: e.file, videoKey: videoKey(s, d, brand) })
    } catch (err) {
      setError(message(err))
    } finally {
      leave(run)
      setMaking([s.id], false)
    }
  }

  /** Os outros slides, todos de uma vez na fila, com a capa de referência, e depois a conferência contra a capa. */
  async function makeRest(only?: string) {
    if (!doc?.slides[0]?.file) return
    const d = doc
    setError('')
    const list = d.slides.filter((s, i) => (only ? s.id === only : i > 0 && s.scene && !(s.file && byFile.has(s.file))))
    setMaking(
      list.map(s => s.id),
      true,
    )
    // Refazer usa outra seed; a primeira vez usa a seed base + a posição, para sair igual de novo.
    const made = await Promise.all(list.map(async s => ({ id: s.id, file: await remake(d, s, only ? newSeed() : d.seed + d.slides.indexOf(s)) })))
    // Refeito à mão: só avisa se destoar (refazer de novo sozinho jogaria fora a imagem que a pessoa pediu).
    await checkLook(
      d,
      made.filter((m): m is { id: string; file: string } => !!m.file),
      !only,
    )
  }

  /**
   * O modelo de visão compara cada slide novo com a capa (medido no eval:carousel: 24 de 24 destoantes pegos, 17 de 18 certos
   * aceitos). O que destoa é refeito uma vez, com outra seed, e conferido de novo; se ainda destoar, o slide mostra o aviso.
   */
  async function checkLook(d: CarouselDoc, made: { id: string; file: string }[], retry: boolean) {
    const cover = slideNow(d.id, d.slides[0].id)?.file
    if (!cover || !made.length) return
    setBusy('check')
    try {
      const res = await window.api.carouselCheck({ cover, slides: made.map(m => m.file), look: d.look ?? '' })
      if (!res) return
      const odd = made.map((m, i) => ({ ...m, why: res[i]?.same === false ? res[i].why || 'different style' : '' })).filter(m => m.why)
      if (!odd.length) return
      if (retry) {
        // Só o slide que ainda está no carrossel aberto (outro aberto no meio: nada é refeito).
        const again = await Promise.all(
          odd.map(async m => {
            const s = slideNow(d.id, m.id)
            return { id: m.id, file: s ? await remake(d, s, newSeed()) : null }
          }),
        )
        return await checkLook(
          d,
          again.filter((m): m is { id: string; file: string } => !!m.file),
          false,
        )
      }
      for (const m of odd) patchById(d.id, m.id, { odd: m.why })
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(null)
    }
  }

  function move(i: number, by: -1 | 1) {
    editDoc(d => {
      const j = i + by
      // A capa fica em primeiro: é ela que o perfil mostra.
      if (j < 1 || j >= d.slides.length || i < 1) return d
      const slides = [...d.slides]
      ;[slides[i], slides[j]] = [slides[j], slides[i]]
      return { ...d, slides }
    })
  }

  /** Troca o layout de um slide: o que o novo pede e ainda não existe começa vazio. */
  function setRole(i: number, role: SlideRole) {
    const s = doc?.slides[i]
    if (!s) return
    patchSlide(i, {
      role,
      ...((role === 'list' || role === 'steps') && !s.items?.length ? { items: [''] } : {}),
      ...(role === 'number' && !s.stat ? { stat: '' } : {}),
      ...(role === 'compare' && s.columns?.length !== 2
        ? {
            columns: [
              { label: '', items: [''] },
              { label: '', items: [''] },
            ],
          }
        : {}),
    })
  }

  async function exportAll(zip = false) {
    if (!doc) return
    setBusy(zip ? 'zip' : 'export')
    setError('')
    try {
      const [w, h] = CAROUSEL_FORMATS[doc.format].out
      const coverFile = doc.slides[0]?.file
      const cover = coverFile ? await bitmapOf(coverFile, at(coverFile)) : null
      const slides = []
      for (const s of doc.slides) {
        const image = s.file ? await bitmapOf(s.file, at(s.file)) : null
        if (s.file && !image) throw new Error(tr('This picture is no longer in the History.'))
        slides.push(await slideBytes(artOf(s, doc, image, cover, brand), w, h))
      }
      const caption = [doc.caption, aiNote ? tr('Pictures made with AI.') : '', doc.hashtags.join(' ')].filter(Boolean).join('\n\n')
      // Slide em vídeo (feito com o texto de agora): o MP4 no lugar da imagem parada.
      const videos = doc.slides.flatMap((s, i) => {
        const v = freshVideo(s, doc, brand, f => byFile.has(f))
        return v ? [{ at: i, file: v }] : []
      })
      await window.api.carouselExport({ title: doc.title, slides, caption, ext: 'jpg', zip, videos })
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(null)
    }
  }

  async function pickAnchor(file: File | undefined) {
    if (!file) return
    const bytes = new Uint8Array(await file.arrayBuffer())
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.src = url
    await img.decode().catch(() => {})
    setConsent(false) // a autorização dada era de outra foto
    setAnchor({ bytes, name: file.name, width: img.naturalWidth, height: img.naturalHeight, url, kind: 'character' })
  }
  /** Hashtags do campo: com #, sem repetir, no máximo 5. */
  const readTags = (text: string) => [...new Set(text.split(/[\s,]+/).filter(Boolean).map(t => `#${t.replace(/^#+/, '')}`))].slice(0, MAX_TAGS)
  /** Linhas de uma caixa de itens, no máximo as que o layout mostra. */
  const lines = (text: string, max: number) => text.split('\n').slice(0, max)

  // No panorama os slides chegam juntos (a faixa cortada): pronto é com todos.
  const ready = doc?.panorama ? doc.slides.every(s => s.file && byFile.has(s.file)) : !!doc?.slides[0]?.file
  // Falta: sem imagem, ou com uma que saiu do Histórico (exportar sairia com o fundo errado).
  // No panorama não há slide avulso para fazer: faltou algum, a faixa inteira é feita de novo (pronto deixa de valer).
  const missing = doc && !doc.panorama ? doc.slides.filter((s, i) => i > 0 && s.scene && !(s.file && byFile.has(s.file))).length : 0
  const usable = byFile

  if (klein && klein.missing > 0)
    return (
      <section className="page carousel">
        <header>
          <h1>{tr('Carousel')}</h1>
        </header>
        <div className="carousel-empty">
          <p>{tr('The carousel uses FLUX.2 Klein, the model of Edit, so all the slides share one look: {0} to download the first time.', `${num(Math.round(klein.toGet / 1e8) / 10)} GB`)}</p>
          <button className="btn primary" onClick={onDownloadKlein}>
            <DownloadSimpleIcon size={16} />
            {tr('Download')}
          </button>
        </div>
      </section>
    )

  const brandBlock = (
    <details className="carousel-brand">
      <summary>
        <PaletteIcon size={15} />
        {tr('Brand kit')}
      </summary>
      <p>{tr('Colors, typeface and logo for every carousel: the highlight goes on numbers and markers, the background on slides without a picture.')}</p>
      <BrandPanel kit={kit ?? emptyKit} onChange={saveKit} />
    </details>
  )

  const composer = (
    <div className="studio-composer carousel-composer">
      <div className="studio-composer-chips">
        <Chip
          thumb={chosen ? <TemplateSlide t={chosen} i={0} width={28} /> : <SparkleIcon size={18} weight="fill" />}
          label={tr('Look')}
          value={chosen ? tr(chosen.name) : tr('Auto')}
          onClick={() => setPicking(true)}
          disabled={busy === 'plan'}
        />
      </div>
      <div className="studio-composer-main">
        <div className="field studio-idea">
          <label htmlFor="carousel-idea" className="sr-only">
            {tr('What is the carousel about?')}
          </label>
          <textarea id="carousel-idea" ref={ideaBox} value={brief} onChange={e => setBrief(e.target.value)} rows={3} maxLength={1500} placeholder={tr('e.g. 5 tips to water plants in summer, for a garden shop')} />
        </div>
        <button className="btn primary studio-write" onClick={() => void plan()} disabled={!brief.trim() || !!busy || (anchor?.kind === 'character' && !consent)} aria-busy={busy === 'plan'}>
          <SparkleIcon size={18} weight="fill" />
          {busy === 'plan' ? tr('Planning the slides…') : tr('Plan the slides')}
        </button>
      </div>
      <div className="studio-composer-foot">
        <div className="tabs slide" role="group" aria-label={tr('Format')} style={{ '--i': FORMATS.indexOf(format), '--n': FORMATS.length } as CSSProperties}>
          {FORMATS.map(f => (
            <button key={f} aria-pressed={format === f} onClick={() => setFormat(f)} title={f === '3:4' ? tr('Only when posting from the Instagram app') : undefined}>
              {f}
            </button>
          ))}
        </div>
        {/* Menos e mais em vez de uma lista de 18 números. */}
        <div className="stepper" role="group" aria-label={tr('Slides')}>
          <button className="btn small icon-only" onClick={() => setCount(c => Math.max(MIN_SLIDES, Math.min(c, panorama ? MAX_PANORAMA : MAX_SLIDES) - 1))} disabled={slides <= MIN_SLIDES} aria-label={tr('Fewer slides')}>
            <MinusIcon size={14} weight="bold" />
          </button>
          <output aria-live="polite">{trn(slides, '{0} slide', '{0} slides')}</output>
          <button className="btn small icon-only" onClick={() => setCount(c => Math.min(panorama ? MAX_PANORAMA : MAX_SLIDES, c + 1))} disabled={slides >= (panorama ? MAX_PANORAMA : MAX_SLIDES)} aria-label={tr('More slides')}>
            <PlusIcon size={14} weight="bold" />
          </button>
        </div>
        <label className="carousel-check switch" title={tr('One wide picture cut into the slides, so swiping feels like moving along one landscape. Up to {0} slides.', num(MAX_PANORAMA))}>
          <input type="checkbox" role="switch" checked={panorama} onChange={e => (setPanorama(e.target.checked), e.target.checked && setTemplate('auto'))} />
          <span className="track" aria-hidden="true" />
          {tr('Continuous panorama across the slides')}
        </label>
        {anchor ? (
          <div className="carousel-anchor">
            <img src={anchor.url} alt="" />
            <select value={anchor.kind} onChange={e => setAnchor(a => a && { ...a, kind: e.target.value as RefKind })} aria-label={tr('What to keep from this photo')}>
              <option value="character">{tr('The person')}</option>
              <option value="product">{tr('The product')}</option>
              <option value="style">{tr('The style')}</option>
            </select>
            <button className="btn small icon-only" onClick={() => setAnchor(null)} aria-label={tr('Remove')}>
              <XIcon size={14} />
            </button>
          </div>
        ) : (
          <span className="carousel-photo" title={tr('Same person or product in every slide (optional)')}>
            <FileButton className="btn small" onFile={f => void pickAnchor(f)}>
              <ImagesIcon size={15} />
              {tr('Add a photo')}
            </FileButton>
          </span>
        )}
      </div>
      {anchor?.kind === 'character' ? (
        <Consent checked={consent} onChange={setConsent}>
          {tr('The person in this photo agreed to appear in the carousel.')}
        </Consent>
      ) : null}
      {brandBlock}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <TemplatePicker open={picking} onClose={() => setPicking(false)} value={template} onPick={id => (useTemplate(id), setPicking(false))} />
    </div>
  )

  if (!doc)
    return (
      <section className="page carousel carousel-home">
        <CarouselEntry
          template={template}
          onTemplate={id => useTemplate(id, true)}
          composer={composer}
          saved={saved}
          thumb={d => <SlideCanvas slide={d.slides[0]} doc={d} brand={d.brand && kit ? { ...kit, mark } : null} width={150} label={d.title} at={at} />}
          onOpen={d => setDoc(edited.get(d.id) ?? d)}
          onDelete={d => {
            void confirmDelete({ title: tr('Delete “{0}”?', d.title), text: [tr('The carousel is deleted for good. Its images stay in the History.')] }).then(yes => {
              if (!yes) return
              window.api.carouselDelete({ id: d.id }).then(
                () => {
                  dropDoc(d.id)
                  edited.delete(d.id)
                  setSaved(list => list.filter(x => x.id !== d.id))
                },
                err => setError(message(err)),
              )
            })
          }}
        />
      </section>
    )

  return (
    <section className="page carousel">
      <header>
        <h1>{tr('Carousel')}</h1>
        <span>{tr('Instagram posts with several slides: the model makes the pictures, FramesUI writes the text.')}</span>
        {doc && (
          <button className="btn small" onClick={() => (setError(''), setDoc(null))} disabled={making.size > 0}>
            <XIcon size={14} />
            {tr('New carousel')}
          </button>
        )}
      </header>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {doc && (
        <div className="carousel-work">
          <div className="carousel-slides">
            <div className="carousel-actions">
              {!ready ? (
                <button className="btn primary" onClick={() => void makeCovers()} disabled={!!busy} aria-busy={busy === 'covers'}>
                  <SparkleIcon size={16} weight="fill" />
                  {doc.panorama
                    ? busy === 'covers'
                      ? tr('Making {0} panoramas…', num(PANORAMA_OPTIONS))
                      : tr('Make the panorama ({0} options)', num(PANORAMA_OPTIONS))
                    : busy === 'covers'
                      ? tr('Making 4 covers…')
                      : tr('Make the cover (4 options)')}
                </button>
              ) : missing > 0 ? (
                <button className="btn primary" onClick={() => void makeRest()} disabled={making.size > 0 || !!busy}>
                  <SparkleIcon size={16} weight="fill" />
                  {trn(missing, 'Make {0} slide in the cover style', 'Make {0} slides in the cover style')}
                </button>
              ) : (
                <>
                  <button className="btn primary" onClick={() => void exportAll()} disabled={!!busy || making.size > 0} aria-busy={busy === 'export'}>
                    <DownloadSimpleIcon size={16} />
                    {tr('Export the carousel')}
                  </button>
                  <button className="btn" onClick={() => void exportAll(true)} disabled={!!busy || making.size > 0} aria-busy={busy === 'zip'}>
                    <FileZipIcon size={16} />
                    {tr('Export as .zip')}
                  </button>
                </>
              )}
              {busy === 'check' && <span className="carousel-status">{tr('Checking each slide against the cover…')}</span>}
            </div>
            {panoramas.length > 0 && !ready && (
              <div className="carousel-covers carousel-panoramas" role="group" aria-label={tr('Choose the panorama')}>
                <p>{tr('Choose the panorama: it is cut into the slides, from left to right.')}</p>
                <div>
                  {panoramas.map(set => (
                    <button key={set[0]} onClick={() => setWork(w => (w.doc?.id === doc.id ? { ...w, dirty: true, doc: { ...w.doc, slides: w.doc.slides.map((s, i) => ({ ...s, file: set[i], odd: undefined })) } } : w))} aria-label={tr('Use this panorama')}>
                      {set.map(f => (
                        <img key={f} src={`frames://output/${encodeURIComponent(f)}`} alt="" />
                      ))}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {covers.length > 0 && !ready && (
              <div className="carousel-covers" role="group" aria-label={tr('Choose the cover')}>
                <p>{tr('Choose the cover: its look goes to every slide.')}</p>
                <div>
                  {covers.map(f => (
                    <button key={f} onClick={() => setSlideFile(doc.id, doc.slides[0].id, f)} aria-label={tr('Use this cover')}>
                      <img src={`frames://output/${encodeURIComponent(f)}`} alt="" />
                    </button>
                  ))}
                </div>
              </div>
            )}
            <details className="carousel-look">
              <summary>{tr('Look of every picture')}</summary>
              <textarea value={doc.look ?? ''} onChange={e => editDoc(d => ({ ...d, look: e.target.value }))} rows={2} maxLength={400} aria-label={tr('Look of every picture')} />
              <small>{tr('Medium, colors, light and mood. It goes to every picture you make from now on.')}</small>
            </details>
            <ol className="carousel-list">
              {doc.slides.map((s, i) => (
                <li key={s.id} data-role={s.role}>
                  <div className="carousel-thumb">
                    {freshVideo(s, doc, brand, f => byFile.has(f)) ? (
                      <video className="carousel-video" src={`frames://output/${encodeURIComponent(s.video ?? '')}`} muted autoPlay loop playsInline width={120} aria-label={tr('Slide {0}', i + 1)} />
                    ) : s.file || (textOnly(s.role) && !s.scene && ready) ? (
                      <SlideCanvas slide={s} doc={doc} brand={brand} width={120} label={tr('Slide {0}', i + 1)} at={at} />
                    ) : (
                      <span className="carousel-hole" aria-busy={making.has(s.id)}>
                        {making.has(s.id) ? tr('Making…') : num(i + 1)}
                      </span>
                    )}
                  </div>
                  <div className="carousel-text">
                    <div className="carousel-role">
                      <span>{num(i + 1)}</span>
                      {i === 0 ? (
                        <span>{tr(ROLE_NAMES.cover)}</span>
                      ) : (
                        <select value={s.role} onChange={e => setRole(i, e.target.value as SlideRole)} aria-label={tr('Layout of slide {0}', i + 1)}>
                          {LAYOUTS.map(r => (
                            <option key={r} value={r}>
                              {tr(ROLE_NAMES[r])}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    {s.role === 'number' && (
                      <input className="carousel-stat" value={s.stat ?? ''} onChange={e => patchSlide(i, { stat: e.target.value })} maxLength={12} placeholder={tr('The figure, e.g. 3x or 80%')} aria-label={tr('Figure of slide {0}', i + 1)} />
                    )}
                    <input value={s.headline} onChange={e => patchSlide(i, { headline: e.target.value })} maxLength={120} aria-label={tr('Title of slide {0}', i + 1)} title={tr('Words between *asterisks* get the highlight color.')} />
                    {(s.role === 'list' || s.role === 'steps') && (
                      <textarea
                        value={(s.items ?? []).join('\n')}
                        onChange={e => patchSlide(i, { items: lines(e.target.value, MAX_ITEMS) })}
                        rows={3}
                        placeholder={tr('One item per line (up to 5)')}
                        aria-label={tr('Items of slide {0}', i + 1)}
                      />
                    )}
                    {s.role === 'compare' && (
                      <div className="carousel-columns">
                        {(s.columns ?? []).slice(0, 2).map((c, k) => (
                          <div key={k}>
                            <input
                              value={c.label}
                              onChange={e => patchSlide(i, { columns: (s.columns ?? []).map((x, j) => (j === k ? { ...x, label: e.target.value } : x)) })}
                              maxLength={40}
                              placeholder={k === 0 ? tr('Left side') : tr('Right side')}
                              aria-label={k === 0 ? tr('Left side of slide {0}', i + 1) : tr('Right side of slide {0}', i + 1)}
                            />
                            <textarea
                              value={c.items.join('\n')}
                              onChange={e => patchSlide(i, { columns: (s.columns ?? []).map((x, j) => (j === k ? { ...x, items: lines(e.target.value, 3) } : x)) })}
                              rows={2}
                              placeholder={tr('One item per line (up to 3)')}
                              aria-label={k === 0 ? tr('Items on the left of slide {0}', i + 1) : tr('Items on the right of slide {0}', i + 1)}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                    {s.role !== 'compare' && (
                      <textarea value={s.body ?? ''} onChange={e => patchSlide(i, { body: e.target.value || undefined })} rows={2} maxLength={300} placeholder={tr('Smaller text (optional)')} aria-label={tr('Text of slide {0}', i + 1)} />
                    )}
                    {s.scene !== undefined && (
                      <details className="carousel-scene">
                        <summary>{tr('Picture of this slide')}</summary>
                        <textarea value={s.scene} onChange={e => patchSlide(i, { scene: e.target.value })} rows={2} maxLength={800} aria-label={tr('Picture of slide {0}', i + 1)} />
                        <small>{tr('Change one thing at a time, then make the picture again.')}</small>
                      </details>
                    )}
                    {s.video && s.videoKey !== videoKey(s, doc, brand) && (
                      <small className="warn carousel-odd">
                        <WarningIcon size={13} />
                        {tr('The text changed after the video was made. Make the video again.')}
                      </small>
                    )}
                    {s.odd && (
                      <small className="warn carousel-odd" title={s.odd}>
                        <WarningIcon size={13} />
                        {tr('This slide looks different from the cover. Make it again?')}
                      </small>
                    )}
                    <div className="carousel-row">
                      <select value={s.place ?? (s.role === 'cover' ? 'bottom' : 'top')} onChange={e => patchSlide(i, { place: e.target.value as CarouselSlide['place'] })} aria-label={tr('Where the text goes')}>
                        <option value="top">{tr('Text at the top')}</option>
                        <option value="middle">{tr('Text in the middle')}</option>
                        <option value="bottom">{tr('Text at the bottom')}</option>
                      </select>
                      {s.scene && (s.file || i === 0) && ready && (!doc.panorama || i === 0) && (
                        <button
                          className="btn small icon-only"
                          onClick={() =>
                            doc.panorama
                              ? setWork(w => (w.doc?.id === doc.id ? { ...w, dirty: true, doc: { ...w.doc, slides: w.doc.slides.map(x => ({ ...x, file: undefined })) } } : w))
                              : i === 0
                                ? setSlideFile(doc.id, s.id, undefined)
                                : void makeRest(s.id)
                          }
                          disabled={making.has(s.id) || (!!busy && busy !== 'check')}
                          title={doc.panorama ? tr('Choose another panorama') : i === 0 ? tr('Choose another cover') : tr('Make this picture again')}
                          aria-label={tr('Make slide {0} again', i + 1)}
                        >
                          <ArrowClockwiseIcon size={14} />
                        </button>
                      )}
                      {/* Nos modelos com a foto num cartão, o vídeo ocuparia o quadro inteiro e o cartão sumiria: ali não há slide em vídeo. */}
                      {s.file && s.scene && templateOf(doc.template)?.style.frame !== 'card' && (
                        <button
                          className="btn small icon-only"
                          // Vídeo com o texto velho: o clique faz de novo; com o texto de agora, volta à imagem parada.
                          onClick={() => void makeVideo(i, !!s.video && s.videoKey !== videoKey(s, doc, brand))}
                          disabled={making.has(s.id) || (!!busy && busy !== 'check')}
                          aria-pressed={!!s.video}
                          title={s.video && s.videoKey === videoKey(s, doc, brand) ? tr('Use the still picture again') : tr('Turn this slide into a 5-second video (LTX-2.3)')}
                          aria-label={tr('Video of slide {0}', i + 1)}
                        >
                          <VideoCameraIcon size={14} />
                        </button>
                      )}
                      <button className="btn small icon-only" onClick={() => move(i, -1)} disabled={i < 2 || !!doc.panorama} aria-label={tr('Move slide {0} up', i + 1)}>
                        <ArrowUpIcon size={14} />
                      </button>
                      <button className="btn small icon-only" onClick={() => move(i, 1)} disabled={i < 1 || i >= doc.slides.length - 1 || !!doc.panorama} aria-label={tr('Move slide {0} down', i + 1)}>
                        <ArrowDownIcon size={14} />
                      </button>
                      <button className="btn small icon-only" onClick={() => editDoc(d => ({ ...d, slides: d.slides.filter((_, k) => k !== i) }))} disabled={i === 0 || doc.slides.length <= MIN_SLIDES || !!doc.panorama} aria-label={tr('Delete slide {0}', i + 1)}>
                        <TrashIcon size={14} />
                      </button>
                    </div>
                    {s.file && !usable.has(s.file) && <small className="warn">{tr('This picture is no longer in the History.')}</small>}
                  </div>
                </li>
              ))}
            </ol>
            <div className="carousel-post">
              <label className="field">
                <span>{tr('Caption')}</span>
                <textarea value={doc.caption} onChange={e => editDoc(d => ({ ...d, caption: e.target.value }))} rows={3} maxLength={2200} />
              </label>
              <label className="field">
                <span>{tr('Hashtags (up to 5)')}</span>
                <input value={tags} onChange={e => setTags(e.target.value)} onBlur={() => editDoc(d => ({ ...d, hashtags: readTags(tags) }))} />
                {readTags(tags).length < tags.split(/[\s,]+/).filter(Boolean).length && <small className="warn">{tr('Only the first 5 hashtags are kept.')}</small>}
              </label>
              <div className="carousel-options">
                <label className="field">
                  <span>{tr('Account name')}</span>
                  <input value={doc.handle} onChange={e => editDoc(d => ({ ...d, handle: e.target.value.replace(/^@/, '').slice(0, 30) }))} placeholder={tr('your account')} />
                </label>
                {/* O modelo do carrossel aberto: trocar muda cores, tipografia, enfeites e contador na hora; as imagens ficam (o visual delas
                    é o do plano). Automático volta ao desenho sem modelo. */}
                <label className="field">
                  <span>{tr('Look')}</span>
                  <select value={doc.template ?? 'auto'} disabled={!!doc.panorama} onChange={e => editDoc(d => { const t = templateOf(e.target.value); const { template: _, ...rest } = d; return t ? { ...rest, template: t.id, font: t.font, brand: false } : rest })}>
                    <option value="auto">{tr('Auto')}</option>
                    {CAROUSEL_TEMPLATES.map(t => (
                      <option key={t.id} value={t.id}>
                        {tr(t.name)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>{tr('Font')}</span>
                  <select value={doc.font} onChange={e => editDoc(d => ({ ...d, font: e.target.value as Font }))}>
                    {FONTS.map(f => (
                      <option key={f.id} value={f.id}>
                        {tr(f.name)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="carousel-check switch">
                <input type="checkbox" role="switch" checked={doc.counter !== false} onChange={e => editDoc(d => ({ ...d, counter: e.target.checked }))} />
                <span className="track" aria-hidden="true" />
                {tr('Slide number in the corner (1/10)')}
              </label>
              <label className="carousel-check switch">
                <input type="checkbox" role="switch" checked={!!doc.brand} onChange={e => editDoc(d => ({ ...d, brand: e.target.checked, ...(e.target.checked && kit ? { font: FONT_OF[kit.type] } : {}) }))} />
                <span className="track" aria-hidden="true" />
                {tr('Use the brand kit')}
              </label>
              {doc.brand ? brandBlock : null}
              <label className="carousel-check">
                <input type="checkbox" checked={aiNote} onChange={e => setAiNote(e.target.checked)} />
                {tr('Say in the caption that the pictures were made with AI')}
              </label>
            </div>
          </div>
          {/* Prévia: o post num celular genérico, deslizando como no app (sem a marca do Instagram). */}
          <aside className="carousel-phone" aria-label={tr('Preview')}>
            <div className="phone-head">
              <span className="phone-avatar" aria-hidden="true" />
              <b>{doc.handle || tr('your account')}</b>
            </div>
            <div className="phone-slides" tabIndex={0} aria-label={tr('Slides, scroll sideways')}>
              {doc.slides.map((s, i) => (
                <div key={s.id} className="phone-slide" style={{ aspectRatio: CAROUSEL_FORMATS[doc.format].out.join(' / ') }}>
                  {freshVideo(s, doc, brand, f => byFile.has(f)) ? (
                    <video className="carousel-video" src={`frames://output/${encodeURIComponent(s.video ?? '')}`} muted autoPlay loop playsInline aria-label={tr('Slide {0}', i + 1)} />
                  ) : ready || s.file ? (
                    <SlideCanvas slide={s} doc={doc} brand={brand} width={312} label={tr('Slide {0}', i + 1)} at={at} />
                  ) : (
                    <span className="carousel-hole">{num(i + 1)}</span>
                  )}
                </div>
              ))}
            </div>
            <p className="phone-caption">
              <b>{doc.handle || tr('your account')}</b> {doc.caption.length > 125 ? `${doc.caption.slice(0, 125).trimEnd()}… ${tr('more')}` : doc.caption}
            </p>
            {doc.hashtags.length > 0 && <p className="phone-tags">{doc.hashtags.join(' ')}</p>}
          </aside>
        </div>
      )}
    </section>
  )
}

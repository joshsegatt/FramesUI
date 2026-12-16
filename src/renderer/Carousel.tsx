// Carrossel para Instagram: do tema ao post pronto. O modelo de texto local planeja os slides; a capa sai em 4 opções e a escolhida
// dá o visual de todos (referência de estilo do Klein); o texto de cada slide é desenhado aqui (carousel/render.ts) e continua
// editável; a prévia mostra o post num celular; exportar grava 01.jpg… e a legenda numa pasta.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { ArrowDownIcon, ArrowUpIcon, ArrowClockwiseIcon, DownloadSimpleIcon, ImagesIcon, SparkleIcon, TrashIcon, XIcon } from '@phosphor-icons/react'
import { newRun, type Run } from './queue'
import { drawSlide, loadBitmap, slideBytes, type SlideArt } from './carousel/render'
import { CAROUSEL_FORMATS, MAX_SLIDES, MAX_TAGS, MIN_SLIDES } from '../engine/carousel.mjs'
import { msg, num, tr, trn } from '../i18n.mjs'
import type { CarouselDoc, CarouselFormat, CarouselSlide, EditInfo, Entry, RefKind } from './frames.d.ts'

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
const ROLE_NAMES = { cover: msg('Cover'), point: msg('Point'), quote: msg('Quote'), cta: msg('Call to action') }
const newId = () => crypto.randomUUID().slice(0, 12)
const newSeed = () => Math.floor(Math.random() * 2 ** 31)

// O carrossel aberto fica fora do componente: as imagens levam minutos, e sair para o Histórico no meio não pode perder o
// trabalho (o resultado chega e entra no slide certo, pelo id do carrossel e do slide, mesmo com a página fechada).
type Work = { doc: CarouselDoc | null; covers: { docId: string; files: string[] } | null; making: Set<string>; dirty: boolean }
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
/** Põe o arquivo no slide certo (pelo id), só se o carrossel ainda for o aberto. */
const setSlideFile = (docId: string, slideId: string, file: string | undefined) =>
  setWork(w => (w.doc?.id === docId ? { ...w, dirty: true, doc: { ...w.doc, slides: w.doc.slides.map(s => (s.id === slideId ? { ...s, file } : s)) } } : w))
// Gravar o documento a cada mudança, com uma folga para não gravar a cada letra; sair da página não perde a última.
let saveTimer: ReturnType<typeof setTimeout> | undefined
subscribe(() => {
  if (!work.doc || !work.dirty) return
  clearTimeout(saveTimer)
  const doc = work.doc
  saveTimer = setTimeout(() => void window.api.carouselSave({ doc }).catch(() => {}), 500)
})

/**
 * Imagens já carregadas: a prévia redesenha a cada letra sem recarregar. Até 24, a mais antiga sai (cada uma tem alguns MB);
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
    while (bitmaps.size > 24) {
      const [oldest, p] = bitmaps.entries().next().value as [string, Promise<ImageBitmap | null>]
      bitmaps.delete(oldest)
      void p.then(b => b?.close())
    }
  }
  return got
}

/**
 * Um slide desenhado em tamanho cheio (o mesmo da exportação) e mostrado reduzido: a cor do texto, a sombra e o desfoque saem
 * iguais aos do arquivo final. O canvas visível tem a densidade da tela, para não ficar borrado.
 */
function SlideCanvas({ slide, doc, width, label, at }: { slide: CarouselSlide; doc: CarouselDoc; width: number; label: string; at: (file?: string) => number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [w, h] = CAROUSEL_FORMATS[doc.format].out
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const [cw, ch] = [Math.round(width * dpr), Math.round((width * h * dpr) / w)]
  const cover = doc.slides[0]?.file
  useEffect(() => {
    let live = true
    const t = setTimeout(async () => {
      const [image, coverImg] = await Promise.all([slide.file ? bitmapOf(slide.file, at(slide.file)) : null, cover ? bitmapOf(cover, at(cover)) : null])
      const c = ref.current
      if (!live || !c) return
      const full = new OffscreenCanvas(w, h)
      drawSlide(full.getContext('2d') as unknown as CanvasRenderingContext2D, artOf(slide, doc, image, coverImg), w, h)
      const g = c.getContext('2d')!
      g.imageSmoothingQuality = 'high'
      g.drawImage(full, 0, 0, cw, ch)
    }, 60)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [slide, doc.font, doc.handle, doc.format, cover, cw, ch, w, h]) // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} width={cw} height={ch} style={{ width }} aria-label={label} role="img" />
}

function artOf(slide: CarouselSlide, doc: CarouselDoc, image: ImageBitmap | null, cover: ImageBitmap | null): SlideArt {
  return { role: slide.role, headline: slide.headline, body: slide.body, place: slide.place ?? (slide.role === 'cover' ? 'bottom' : 'top'), image, cover, font: doc.font, handle: doc.handle }
}
/** Documento salvo que se pode abrir (o arquivo é só do app, mas um estragado não derruba a página). */
const validDoc = (d: unknown): d is CarouselDoc => {
  const x = d as CarouselDoc
  return !!x && typeof x.id === 'string' && Array.isArray(x.slides) && x.slides.length > 0 && Object.hasOwn(CAROUSEL_FORMATS, String(x.format))
}

export function Carousel({ history, klein, enqueue, leave, onResults, onDownloadKlein, start, onStarted }: Props) {
  const { doc, covers: coverSet, making } = useSyncExternalStore(subscribe, () => work)
  const [saved, setSaved] = useState<CarouselDoc[]>([])
  const [brief, setBrief] = useState('')
  const [count, setCount] = useState(6)
  // O Agente mandou um tema: abre o começo com ele (um carrossel aberto fica aberto; o tema espera em "Novo carrossel").
  useEffect(() => {
    if (!start) return
    setBrief(start.brief.slice(0, 1500))
    if (start.slides) setCount(Math.min(MAX_SLIDES, Math.max(MIN_SLIDES, start.slides)))
    setWork(w => (w.doc ? w : { ...w, covers: null }))
    onStarted?.()
  }, [start?.at]) // eslint-disable-line react-hooks/exhaustive-deps
  const [format, setFormat] = useState<CarouselFormat>('4:5')
  const [anchor, setAnchor] = useState<{ bytes: Uint8Array; name: string; width: number; height: number; url: string; kind: RefKind } | null>(null)
  // Foto de uma pessoa: só com a confirmação de que ela autorizou (o processo principal confere de novo).
  const [consent, setConsent] = useState(false)
  // Aviso visível na legenda de que as imagens são de IA (a marca no arquivo sai sempre; ela sozinha não avisa quem lê).
  const [aiNote, setAiNote] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  // Hashtags como a pessoa digita (com o espaço do fim): viram a lista ao sair do campo.
  const [tags, setTags] = useState('')
  useEffect(() => setTags(doc?.hashtags.join(' ') ?? ''), [doc?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const covers = coverSet && doc && coverSet.docId === doc.id ? coverSet.files : []

  // A lista dos salvos é lida de novo sempre que se volta a ela (depois de editar um, a lista mostra a versão nova).
  useEffect(() => {
    if (!doc) window.api.carousels().then(list => setSaved(list.filter(validDoc)), () => {})
  }, [doc])

  const setDoc = (next: CarouselDoc | null) => setWork(w => ({ ...w, doc: next, dirty: false }))
  const patchSlide = (i: number, change: Partial<CarouselSlide>) => editDoc(d => ({ ...d, slides: d.slides.map((s, k) => (k === i ? { ...s, ...change } : s)) }))
  const message = (err: unknown) => (err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(err))
  const byFile = useMemo(() => new Map(history.map(e => [e.file, e])), [history])
  const at = (file?: string) => (file ? (byFile.get(file)?.at ?? 0) : 0)

  async function plan() {
    if (!brief.trim() || busy) return
    setBusy('plan')
    setError('')
    try {
      const p = await window.api.carouselPlan({ brief: brief.trim(), slides: count, format, anchors: anchor ? [anchor.kind] : [] })
      const next: CarouselDoc = {
        id: newId(),
        title: p.title,
        brief: brief.trim(),
        format,
        caption: p.caption,
        hashtags: p.hashtags,
        look: p.look,
        slides: p.slides.map(s => ({ ...s, id: newId() })),
        seed: newSeed(),
        handle: '',
        font: 'geist',
      }
      // Carrossel novo: grava já (entra na lista dos salvos).
      setWork(w => ({ ...w, doc: next, covers: null, dirty: true }))
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(null)
    }
  }

  /** Uma imagem de slide na fila. cover: a capa escolhida, que dá o visual (sem ela, é a própria capa). */
  async function makeImage(d: CarouselDoc, s: CarouselSlide, n: number, seed: number, cover?: string): Promise<string | null> {
    if (!s.scene) return null
    const run = crypto.randomUUID()
    enqueue(newRun(run, 'image', tr('Carousel: slide {0}', n + 1)))
    try {
      const anchors = anchor ? [{ image: anchor.bytes, name: anchor.name, width: anchor.width, height: anchor.height, kind: anchor.kind }] : []
      const place = s.place ?? (s.role === 'cover' ? 'bottom' : 'top')
      const [e] = await window.api.carouselSlide(run, { carousel: d.id, slide: n, scene: s.scene, look: d.look ?? '', place, total: d.slides.length, consent, format: d.format, seed, ...(cover ? { cover } : {}), anchors })
      onResults([e])
      return e.file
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
    setWork(w => ({ ...w, covers: { docId: d.id, files: [] } }))
    const files = await Promise.all([0, 1, 2, 3].map(k => makeImage(d, d.slides[0], 0, d.seed + 100 * k)))
    // As capas são deste carrossel: se outro foi aberto enquanto isso, não aparecem nele.
    setWork(w => ({ ...w, covers: { docId: d.id, files: files.filter((f): f is string => !!f) } }))
    setBusy(null)
  }

  async function makeRest(only?: string) {
    if (!doc?.slides[0]?.file) return
    const d = doc
    const list = d.slides.filter((s, i) => (only ? s.id === only : i > 0 && s.scene && !(s.file && byFile.has(s.file))))
    setWork(w => ({ ...w, making: new Set([...w.making, ...list.map(s => s.id)]) }))
    await Promise.all(
      list.map(async s => {
        const n = d.slides.indexOf(s)
        // Refazer usa outra seed; a primeira vez usa a seed base + a posição, para sair igual de novo.
        const file = await makeImage(d, s, n, only ? newSeed() : d.seed + n, n === 0 ? undefined : d.slides[0].file)
        if (file) setSlideFile(d.id, s.id, file)
        setWork(w => ({ ...w, making: new Set([...w.making].filter(k => k !== s.id)) }))
      }),
    )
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

  async function exportAll() {
    if (!doc) return
    setBusy('export')
    setError('')
    try {
      const [w, h] = CAROUSEL_FORMATS[doc.format].out
      const coverFile = doc.slides[0]?.file
      const cover = coverFile ? await bitmapOf(coverFile, at(coverFile)) : null
      const slides = []
      for (const s of doc.slides) {
        const image = s.file ? await bitmapOf(s.file, at(s.file)) : null
        if (s.file && !image) throw new Error(tr('This picture is no longer in the History.'))
        slides.push(await slideBytes(artOf(s, doc, image, cover), w, h))
      }
      const caption = [doc.caption, aiNote ? tr('Pictures made with AI.') : '', doc.hashtags.join(' ')].filter(Boolean).join('\n\n')
      await window.api.carouselExport({ title: doc.title, slides, caption, ext: 'jpg' })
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
    setAnchor({ bytes, name: file.name, width: img.naturalWidth, height: img.naturalHeight, url, kind: 'character' })
  }
  /** Hashtags do campo: com #, sem repetir, no máximo 5. */
  const readTags = (text: string) => [...new Set(text.split(/[\s,]+/).filter(Boolean).map(t => `#${t.replace(/^#+/, '')}`))].slice(0, MAX_TAGS)

  const ready = !!doc?.slides[0]?.file
  // Falta: sem imagem, ou com uma que saiu do Histórico (exportar sairia com o fundo errado).
  const missing = doc ? doc.slides.filter((s, i) => i > 0 && s.scene && !(s.file && byFile.has(s.file))).length : 0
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

  return (
    <section className="page carousel">
      <header>
        <h1>{tr('Carousel')}</h1>
        <span>{tr('Instagram posts with several slides: the model makes the pictures, FramesUI writes the text.')}</span>
        {doc && (
          <button className="btn small" onClick={() => setDoc(null)}>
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

      {!doc ? (
        <div className="carousel-start">
          <label className="field">
            <span>{tr('What is the carousel about?')}</span>
            <textarea value={brief} onChange={e => setBrief(e.target.value)} rows={3} maxLength={1500} placeholder={tr('e.g. 5 tips to water plants in summer, for a garden shop')} />
          </label>
          <div className="carousel-options">
            <label className="field">
              <span>{tr('Slides')}</span>
              <select value={count} onChange={e => setCount(Number(e.target.value))}>
                {Array.from({ length: MAX_SLIDES - MIN_SLIDES + 1 }, (_, k) => k + MIN_SLIDES).map(n => (
                  <option key={n} value={n}>
                    {num(n)}
                  </option>
                ))}
              </select>
            </label>
            <div className="field">
              <span>{tr('Format')}</span>
              <div className="tabs slide" role="group" aria-label={tr('Format')} style={{ '--i': FORMATS.indexOf(format), '--n': FORMATS.length } as CSSProperties}>
                {FORMATS.map(f => (
                  <button key={f} aria-pressed={format === f} onClick={() => setFormat(f)} title={f === '3:4' ? tr('Only when posting from the Instagram app') : undefined}>
                    {f}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <span>{tr('Same person or product in every slide (optional)')}</span>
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
              ) : null}
              {anchor?.kind === 'character' ? (
                <label className="carousel-check">
                  <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
                  {tr('The person in this photo agreed to appear in the carousel.')}
                </label>
              ) : null}
              {anchor ? null : (
                <label className="btn small">
                  <ImagesIcon size={15} />
                  {tr('Add a photo')}
                  <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => void pickAnchor(e.target.files?.[0])} />
                </label>
              )}
            </div>
          </div>
          <button className="btn primary" onClick={() => void plan()} disabled={!brief.trim() || !!busy || (anchor?.kind === 'character' && !consent)} aria-busy={busy === 'plan'}>
            <SparkleIcon size={16} weight="fill" />
            {busy === 'plan' ? tr('Planning the slides…') : tr('Plan the slides')}
          </button>
          {saved.length > 0 && (
            <div className="carousel-saved">
              <h2>{tr('Your carousels')}</h2>
              <ul>
                {saved.map(d => (
                  <li key={d.id}>
                    <button className="btn small" onClick={() => setDoc(d)}>
                      {d.title} · {trn(d.slides.length, '{0} slide', '{0} slides')}
                    </button>
                    <button
                      className="btn small icon-only"
                      onClick={() => {
                        void window.api.carouselDelete({ id: d.id })
                        setSaved(list => list.filter(x => x.id !== d.id))
                      }}
                      aria-label={tr('Delete {0}', d.title)}
                      title={tr('Deletes the carousel; its images stay in the History')}
                    >
                      <TrashIcon size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="carousel-work">
          <div className="carousel-slides">
            <div className="carousel-actions">
              {!ready ? (
                <button className="btn primary" onClick={() => void makeCovers()} disabled={!!busy} aria-busy={busy === 'covers'}>
                  <SparkleIcon size={16} weight="fill" />
                  {busy === 'covers' ? tr('Making 4 covers…') : tr('Make the cover (4 options)')}
                </button>
              ) : missing > 0 ? (
                <button className="btn primary" onClick={() => void makeRest()} disabled={making.size > 0}>
                  <SparkleIcon size={16} weight="fill" />
                  {trn(missing, 'Make {0} slide in the cover style', 'Make {0} slides in the cover style')}
                </button>
              ) : (
                <button className="btn primary" onClick={() => void exportAll()} disabled={!!busy} aria-busy={busy === 'export'}>
                  <DownloadSimpleIcon size={16} />
                  {tr('Export the carousel')}
                </button>
              )}
            </div>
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
                    {s.file || (s.role !== 'cover' && s.role !== 'point' && ready) ? (
                      <SlideCanvas slide={s} doc={doc} width={120} label={tr('Slide {0}', i + 1)} at={at} />
                    ) : (
                      <span className="carousel-hole" aria-busy={making.has(s.id)}>
                        {making.has(s.id) ? tr('Making…') : num(i + 1)}
                      </span>
                    )}
                  </div>
                  <div className="carousel-text">
                    <span className="carousel-role">{num(i + 1)} · {tr(ROLE_NAMES[s.role])}</span>
                    <input value={s.headline} onChange={e => patchSlide(i, { headline: e.target.value })} maxLength={120} aria-label={tr('Title of slide {0}', i + 1)} />
                    <textarea value={s.body ?? ''} onChange={e => patchSlide(i, { body: e.target.value || undefined })} rows={2} maxLength={300} placeholder={tr('Smaller text (optional)')} aria-label={tr('Text of slide {0}', i + 1)} />
                    {s.scene !== undefined && (
                      <details className="carousel-scene">
                        <summary>{tr('Picture of this slide')}</summary>
                        <textarea value={s.scene} onChange={e => patchSlide(i, { scene: e.target.value })} rows={2} maxLength={800} aria-label={tr('Picture of slide {0}', i + 1)} />
                        <small>{tr('Change one thing at a time, then make the picture again.')}</small>
                      </details>
                    )}
                    <div className="carousel-row">
                      <select value={s.place ?? (s.role === 'cover' ? 'bottom' : 'top')} onChange={e => patchSlide(i, { place: e.target.value as CarouselSlide['place'] })} aria-label={tr('Where the text goes')}>
                        <option value="top">{tr('Text at the top')}</option>
                        <option value="middle">{tr('Text in the middle')}</option>
                        <option value="bottom">{tr('Text at the bottom')}</option>
                      </select>
                      {s.scene && (s.file || i === 0) && ready && (
                        <button className="btn small icon-only" onClick={() => (i === 0 ? setSlideFile(doc.id, s.id, undefined) : void makeRest(s.id))} disabled={making.has(s.id)} title={i === 0 ? tr('Choose another cover') : tr('Make this picture again')} aria-label={tr('Make slide {0} again', i + 1)}>
                          <ArrowClockwiseIcon size={14} />
                        </button>
                      )}
                      <button className="btn small icon-only" onClick={() => move(i, -1)} disabled={i < 2} aria-label={tr('Move slide {0} up', i + 1)}>
                        <ArrowUpIcon size={14} />
                      </button>
                      <button className="btn small icon-only" onClick={() => move(i, 1)} disabled={i < 1 || i >= doc.slides.length - 1} aria-label={tr('Move slide {0} down', i + 1)}>
                        <ArrowDownIcon size={14} />
                      </button>
                      <button className="btn small icon-only" onClick={() => editDoc(d => ({ ...d, slides: d.slides.filter((_, k) => k !== i) }))} disabled={i === 0 || doc.slides.length <= MIN_SLIDES} aria-label={tr('Delete slide {0}', i + 1)}>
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
                <label className="field">
                  <span>{tr('Font')}</span>
                  <select value={doc.font} onChange={e => editDoc(d => ({ ...d, font: e.target.value as CarouselDoc['font'] }))}>
                    <option value="geist">{tr('Modern')}</option>
                    <option value="serif">{tr('Classic')}</option>
                  </select>
                </label>
              </div>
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
                  {ready || s.file ? <SlideCanvas slide={s} doc={doc} width={312} label={tr('Slide {0}', i + 1)} at={at} /> : <span className="carousel-hole">{num(i + 1)}</span>}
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

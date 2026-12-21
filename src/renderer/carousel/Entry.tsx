// Entrada do Carrossel (2026-12-21), na mesma linguagem da do Studio: em cima, o palco (a vitrine em leque com carrosséis dos modelos
// prontos, o do meio passando os slides como quem desliza no Instagram), o título e a barra de criação; embaixo, a galeria dos modelos
// e os carrosséis da pessoa com a capa de verdade. Os slides de exemplo são desenhados na hora pelo mesmo render.ts da exportação,
// no idioma da pessoa, sobre as imagens feitas no próprio app (scripts/carousel-templates.mjs, origem em assets/carousel/origem.json).
// Com movimento reduzido, nada passa nem troca sozinho.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { SparkleIcon, TrashIcon } from '@phosphor-icons/react'
import { CAROUSEL_TEMPLATES, type CarouselTemplate } from '../../engine/carousel-templates.mjs'
import { tr, trn } from '../../i18n.mjs'
import { drawSlide, fontsReady, type SlideArt } from './render'
import { Picker, Tile, reduced } from '../StudioKit'
import type { CarouselDoc } from '../frames.d.ts'

const byName = (found: Record<string, unknown>) => Object.fromEntries(Object.entries(found).map(([k, v]) => [k.slice(k.lastIndexOf('/') + 1, k.lastIndexOf('.')), String(v)])) as Record<string, string>
// As imagens dos modelos: uma por modelo (a da capa) e, no Panorama, uma por slide. Sem a imagem (ainda não feita), o slide sai liso.
const pictures = byName(import.meta.glob('../assets/carousel/*.jpg', { eager: true, import: 'default' }))
const pictureOf = (t: CarouselTemplate, i: number) => (t.panorama ? pictures[`${t.id}-${i + 1}`] : i === 0 ? pictures[t.id] : undefined)

// Cada imagem é lida uma vez para todos os slides que a usam.
const bitmaps = new Map<string, Promise<ImageBitmap | null>>()
function bitmapOf(url: string | undefined): Promise<ImageBitmap | null> {
  if (!url) return Promise.resolve(null)
  let p = bitmaps.get(url)
  if (!p) {
    p = (async () => {
      try {
        const img = new Image()
        img.src = url
        await img.decode()
        return await createImageBitmap(img)
      } catch {
        return null
      }
    })()
    bitmaps.set(url, p)
  }
  return p
}

/** O slide i do exemplo de um modelo, do jeito que o render.ts recebe. */
function demoArt(t: CarouselTemplate, i: number, image: ImageBitmap | null, cover: ImageBitmap | null): SlideArt {
  const s = t.demo[i]
  return {
    role: s.role,
    headline: tr(s.headline),
    body: s.body ? tr(s.body) : undefined,
    items: s.items?.map(x => tr(x)),
    stat: s.stat,
    place: s.role === 'cover' ? (t.style.coverPlace ?? 'bottom') : 'top',
    image,
    cover,
    font: t.font,
    // A conta de exemplo mostra a moldura da série (monograma, @conta e o botão da chamada final), como sai com a conta da pessoa.
    handle: 'framesui',
    index: i,
    total: t.demo.length,
    counter: true,
    style: t.style,
  }
}

// O slide do exemplo é desenhado no tamanho de meio slide de 4:5 e mostrado reduzido, na densidade da tela.
const [W, H] = [540, 675]

/** Um slide de exemplo de um modelo, desenhado na hora. */
/** fluid: o tamanho na tela vem do CSS (width é só a resolução do desenho). */
export function TemplateSlide({ t, i, width, className, fluid }: { t: CarouselTemplate; i: number; width: number; className?: string; fluid?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const [cw, ch] = [Math.round(width * dpr), Math.round((width * H * dpr) / W)]
  useEffect(() => {
    let live = true
    void (async () => {
      const [image, cover] = await Promise.all([bitmapOf(pictureOf(t, i)), bitmapOf(pictureOf(t, 0)), fontsReady()])
      const c = ref.current
      if (!live || !c) return
      const full = new OffscreenCanvas(W, H)
      drawSlide(full.getContext('2d') as unknown as CanvasRenderingContext2D, demoArt(t, i, image, cover), W, H)
      const g = c.getContext('2d')!
      g.imageSmoothingQuality = 'high'
      g.drawImage(full, 0, 0, cw, ch)
    })()
    return () => {
      live = false
    }
  }, [t, i, cw, ch])
  return <canvas ref={ref} width={cw} height={ch} style={fluid ? undefined : { width, height: (width * H) / W }} className={className} aria-hidden="true" />
}

const SWIPE = 2600

/**
 * A vitrine: os modelos em leque, o do meio na frente, passando os três slides do exemplo; depois do último, o leque gira para o
 * próximo modelo. Parada com o mouse em cima; um clique num de lado traz ele para o meio.
 */
function Reel({ onPick }: { onPick: (id: string) => void }) {
  const n = CAROUSEL_TEMPLATES.length
  const [step, setStep] = useState(0)
  const [hold, setHold] = useState(false)
  useEffect(() => {
    if (hold || reduced()) return
    const t = setInterval(() => !document.hidden && setStep(s => s + 1), SWIPE)
    return () => clearInterval(t)
  }, [hold])
  const at = Math.floor(step / 3) % n
  const slide = step % 3
  return (
    <div className="cr-reel" onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)} aria-hidden="true">
      {CAROUSEL_TEMPLATES.map((t, i) => {
        let d = i - at
        if (d > n / 2) d -= n
        if (d < -n / 2) d += n
        if (Math.abs(d) > 2) return null
        return (
          <button key={t.id} type="button" tabIndex={-1} className="cr-reel-card" data-d={d} onClick={() => (d === 0 ? onPick(t.id) : setStep(i * 3))}>
            <span className="cr-reel-strip" style={{ translate: `${d === 0 ? -slide * 100 : 0}% 0` }}>
              {t.demo.map((_, k) => (
                <TemplateSlide key={k} t={t} i={k} width={300} fluid />
              ))}
            </span>
            {d === 0 && (
              <span className="cr-reel-dots">
                {t.demo.map((_, k) => (
                  <i key={k} data-on={k === slide || undefined} />
                ))}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/** A janela dos modelos: Automático e os dez, cada um com a capa do exemplo. */
export function TemplatePicker({ open, onClose, value, onPick }: { open: boolean; onClose: () => void; value: string; onPick: (id: string) => void }) {
  return (
    <Picker open={open} onClose={onClose} title={tr('Template')} about={tr('The look of the whole series: the pictures, the type and the colors.')} className="cr-picker">
      <ul className="studio-tiles">
        <Tile on={value === 'auto'} onPick={() => onPick('auto')} name={tr('Auto')}>
          <span className="studio-tile-auto">
            <SparkleIcon size={20} weight="fill" aria-hidden="true" />
            {tr('The plan picks the style')}
          </span>
        </Tile>
        {CAROUSEL_TEMPLATES.map(t => (
          <Tile key={t.id} on={value === t.id} onPick={() => onPick(t.id)} name={tr(t.name)}>
            <TemplateSlide t={t} i={0} width={200} fluid />
          </Tile>
        ))}
      </ul>
    </Picker>
  )
}

interface Props {
  template: string
  onTemplate: (id: string) => void
  /** A barra de criação, montada pela página do Carrossel (o estado do pedido mora lá). */
  composer: ReactNode
  saved: CarouselDoc[]
  /** A capa de um carrossel salvo, desenhada com o texto dele. */
  thumb: (d: CarouselDoc) => ReactNode
  onOpen: (d: CarouselDoc) => void
  onDelete: (d: CarouselDoc) => void
}

export function CarouselEntry({ template, onTemplate, composer, saved, thumb, onOpen, onDelete }: Props) {
  return (
    <div className="studio carousel-start">
      <header className="studio-stage">
        <Reel onPick={onTemplate} />
        <div className="studio-hero">
          <span className="studio-eyebrow">{tr('Carousel')}</span>
          <h1>{tr('From a topic to a finished post')}</h1>
          <p>{tr('Pick a template and write the topic: FramesUI plans the slides, makes the pictures and writes the text, all on your computer.')}</p>
        </div>
        {composer}
      </header>

      <section aria-labelledby="cr-templates">
        <h2 id="cr-templates" className="studio-section">
          {tr('Ready-made templates')}
        </h2>
        <ul className="cr-gallery">
          {CAROUSEL_TEMPLATES.map(t => (
            <li key={t.id}>
              <button className="cr-card" aria-pressed={template === t.id} onClick={() => onTemplate(t.id)}>
                <span className="cr-fan">
                  {[2, 1, 0].map(k => (
                    <TemplateSlide key={k} t={t} i={k} width={270} className={`cr-fan-${k}`} fluid />
                  ))}
                </span>
                <span className="cr-card-name">{tr(t.name)}</span>
                <span className="cr-card-about">{tr(t.about)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {saved.length > 0 && (
        <section className="studio-projects carousel-saved" aria-labelledby="cr-saved">
          <h2 id="cr-saved" className="studio-section">
            {tr('Your carousels')}
          </h2>
          <ul>
            {saved.map(d => (
              <li key={d.id}>
                <button className="studio-project" onClick={() => onOpen(d)}>
                  <span className="studio-cover cr-cover">{thumb(d)}</span>
                  <span className="studio-project-title">{d.title}</span>
                  <span className="studio-project-meta">
                    {d.format} · {trn(d.slides.length, '{0} slide', '{0} slides')}
                  </span>
                </button>
                <button className="icon-btn studio-delete" onClick={() => onDelete(d)} aria-label={tr('Delete {0}', d.title)} title={tr('Deletes the carousel; its images stay in the History')}>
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

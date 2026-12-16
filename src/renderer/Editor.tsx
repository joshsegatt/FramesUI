// Editar: a imagem no palco com um pincel por cima. Pintar é opcional; sem pintura, o pedido vale para a imagem toda.
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { ArrowUUpLeft, Eraser, PaintBrush, X } from '@phosphor-icons/react'
import { tr } from '../i18n.mjs'

/** Um traço: pontos e grossura na medida da tela de pintura. */
export interface Stroke {
  erase: boolean
  size: number
  points: [number, number][]
}
interface Props {
  url: string
  alt: string
  width: number
  height: number
  strokes: Stroke[]
  onStrokes: (next: Stroke[]) => void
  onClose: () => void
}

// Pintura com no máximo 1024 de lado: sobra para dizer onde, e desenhar continua leve numa foto de 40 megapixels.
const paintSize = (width: number, height: number) => {
  const k = Math.min(1, 1024 / Math.max(width, height))
  return { w: Math.max(1, Math.round(width * k)), h: Math.max(1, Math.round(height * k)) }
}

function draw(g: CanvasRenderingContext2D, strokes: Stroke[], color: string) {
  g.lineCap = g.lineJoin = 'round'
  g.strokeStyle = g.fillStyle = color
  for (const s of strokes) {
    g.globalCompositeOperation = s.erase ? 'destination-out' : 'source-over'
    g.lineWidth = s.size
    g.beginPath()
    s.points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    if (s.points.length === 1) g.lineTo(s.points[0][0] + 0.01, s.points[0][1])
    g.stroke()
  }
  g.globalCompositeOperation = 'source-over'
}

/** A pintura em PNG (branco onde mudar), ou null se não há nenhuma. */
export async function paintPng(strokes: Stroke[], width: number, height: number): Promise<Uint8Array | null> {
  if (!strokes.some(s => !s.erase)) return null
  const { w, h } = paintSize(width, height)
  const layer = new OffscreenCanvas(w, h)
  draw(layer.getContext('2d') as unknown as CanvasRenderingContext2D, strokes, '#fff')
  const out = new OffscreenCanvas(w, h)
  const g = out.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, w, h)
  g.drawImage(layer, 0, 0)
  return new Uint8Array(await (await out.convertToBlob({ type: 'image/png' })).arrayBuffer())
}

export function Editor({ url, alt, width, height, strokes, onStrokes, onClose }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const live = useRef<Stroke | null>(null)
  const { w, h } = paintSize(width, height)
  const [erase, setErase] = useState(false)
  // Limpar ou desfazer tudo: sem pintura, a borracha (desligada) não pode continuar escolhida.
  useEffect(() => {
    if (!strokes.length) setErase(false)
  }, [strokes.length])
  // Grossura em % do lado maior da imagem.
  const [brush, setBrush] = useState(7)
  const size = (Math.max(w, h) * brush) / 100

  const redraw = () => {
    const g = canvas.current?.getContext('2d')
    if (!g) return
    g.clearRect(0, 0, w, h)
    draw(g, live.current ? [...strokes, live.current] : strokes, '#ff6a1a')
  }
  useEffect(redraw, [strokes, w, h]) // eslint-disable-line react-hooks/exhaustive-deps

  const undo = () => onStrokes(strokes.slice(0, -1))
  const keys = useRef((_e: KeyboardEvent) => {})
  keys.current = e => {
    if (e.target instanceof HTMLTextAreaElement || (e.target instanceof HTMLInputElement && e.target.type !== 'range')) return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') undo()
    else if (e.key === '[') setBrush(b => Math.max(1, b - 1))
    else if (e.key === ']') setBrush(b => Math.min(25, b + 1))
    else return
    e.preventDefault()
  }
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e)
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  const at = (e: PointerEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h]
  }
  const follow = (e: PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect()
    const d = (size / w) * r.width
    Object.assign(ring.current!.style, { width: `${d}px`, height: `${d}px`, transform: `translate(${e.clientX - r.left - d / 2}px, ${e.clientY - r.top - d / 2}px)` })
  }
  const end = () => {
    const done = live.current
    live.current = null
    if (done) onStrokes([...strokes, done])
  }

  return (
    <figure className="editing">
      <div className="editing-area">
        <div className="editing-image" style={{ '--r': width / height } as CSSProperties}>
          <img src={url} alt={alt} draggable={false} />
          <canvas
            ref={canvas}
            width={w}
            height={h}
            aria-label={tr('Paint over what should change')}
            onPointerDown={e => {
              if (e.button) return
              e.currentTarget.setPointerCapture(e.pointerId)
              live.current = { erase, size, points: [at(e)] }
              redraw()
            }}
            onPointerMove={e => {
              follow(e)
              if (!live.current) return
              live.current.points.push(at(e))
              redraw()
            }}
            onPointerUp={end}
            onPointerCancel={end}
          />
          <div className="editing-ring" ref={ring} aria-hidden="true" />
        </div>
      </div>
      <figcaption role="toolbar" aria-label={tr('Paint over what should change')}>
        <button className="btn small" aria-pressed={!erase} onClick={() => setErase(false)}>
          <PaintBrush size={15} weight="duotone" aria-hidden="true" />
          {tr('Brush')}
        </button>
        <button className="btn small" aria-pressed={erase} onClick={() => setErase(true)} disabled={!strokes.length}>
          <Eraser size={15} weight="duotone" aria-hidden="true" />
          {tr('Eraser')}
        </button>
        <input type="range" min={1} max={25} value={brush} onChange={e => setBrush(Number(e.target.value))} style={{ '--fill': `${((brush - 1) / 24) * 100}%` } as CSSProperties} aria-label={tr('Brush size')} title={tr('Brush size')} />
        <button className="btn small" onClick={undo} disabled={!strokes.length}>
          <ArrowUUpLeft size={15} weight="duotone" aria-hidden="true" />
          {tr('Undo')}
        </button>
        <button className="btn small" onClick={() => onStrokes([])} disabled={!strokes.length}>
          {tr('Clear')}
        </button>
        <button className="btn small" onClick={onClose}>
          <X size={15} aria-hidden="true" />
          {tr('Leave editing')}
        </button>
      </figcaption>
    </figure>
  )
}

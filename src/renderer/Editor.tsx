// Editar: a imagem no palco com um pincel por cima. Pintar é opcional; sem pintura, o pedido vale para a imagem toda.
// Além do pincel: laço e retângulo (área fechada), inverter, e as seleções que o motor faz (assunto, fundo, objeto clicado),
// que entram como uma máscara. Tudo vira traço, então Desfazer, Limpar e a borracha valem para qualquer um.
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { ArrowUUpLeft, ClockCounterClockwise, Eraser, Lasso, PaintBrush, Person, Rectangle, SelectionInverse, Selection, CursorClick, X } from '@phosphor-icons/react'
import { tr } from '../i18n.mjs'
import { maskLooksBad } from './mask'

/**
 * Um traço, na medida da tela de pintura. line: pincel; fill: área fechada (laço, retângulo); mask: seleção do motor (imagem com
 * alfa onde selecionou); invert: troca o pintado pelo não pintado. erase: tira em vez de pôr.
 */
export interface Stroke {
  erase: boolean
  size: number
  points: [number, number][]
  shape?: 'line' | 'fill' | 'mask' | 'invert'
  mask?: string
}
/** O que pedir ao motor: o assunto, o fundo ou o objeto num ponto (x e y de 0 a 1). Devolve a máscara (alfa) em data URL. */
export type SelectWhat = 'subject' | 'background' | { x: number; y: number }
interface Props {
  url: string
  alt: string
  width: number
  height: number
  strokes: Stroke[]
  onStrokes: (next: Stroke[]) => void
  onClose: () => void
  /** Seleção pelo motor; sem ela, os botões de seleção não aparecem. pick: dá para clicar num objeto (precisa do modelo). */
  select?: { run: (what: SelectWhat) => Promise<string | null>; pick: boolean }
  /** Seleção em andamento (até a máscara entrar na pintura): quem edita espera, ou a edição sairia sem ela. */
  onSelecting?: (busy: boolean) => void
  /** A pintura da última edição (PNG, branco onde mudar), quando a imagem tem o mesmo formato: um clique a põe de volta. */
  lastPaint?: Uint8Array | null
}

// Pintura com no máximo 1024 de lado: sobra para dizer onde, e desenhar continua leve numa foto de 40 megapixels.
const paintSize = (width: number, height: number) => {
  const k = Math.min(1, 1024 / Math.max(width, height))
  return { w: Math.max(1, Math.round(width * k)), h: Math.max(1, Math.round(height * k)) }
}

/**
 * Máscaras carregadas, pelo endereço: desenhar é síncrono, e a que ainda carrega pede outro desenho quando chega. ready resolve
 * sempre (também quando falha), para a pintura final nunca ficar esperando. layers: a máscara já pintada na cor, por tamanho.
 */
const masks = new Map<string, { bmp?: ImageBitmap; ready: Promise<void>; layers: Map<string, OffscreenCanvas> }>()
function maskEntry(url: string, then: () => void) {
  let got = masks.get(url)
  if (!got) {
    const entry: { bmp?: ImageBitmap; ready: Promise<void>; layers: Map<string, OffscreenCanvas> } = { ready: Promise.resolve(), layers: new Map() }
    // Como imagem, não com fetch: a política da janela (CSP) deixa data: só em img-src, e o fetch seria recusado em silêncio.
    const img = new Image()
    img.src = url
    entry.ready = img
      .decode()
      .then(() => createImageBitmap(img))
      .then(bmp => {
        entry.bmp = bmp
        then()
      })
      .catch(() => void masks.delete(url))
    masks.set(url, entry)
    got = entry
  } else if (!got.bmp) void got.ready.then(then)
  return got
}
/** A máscara pintada na cor, no tamanho da tela: feita uma vez e guardada (redesenhar a cada movimento do pincel não refaz). */
function maskLayer(url: string, color: string, w: number, h: number, then: () => void): OffscreenCanvas | undefined {
  const entry = maskEntry(url, then)
  if (!entry.bmp) return undefined
  const key = `${color} ${w}x${h}`
  let layer = entry.layers.get(key)
  if (!layer) {
    layer = new OffscreenCanvas(w, h)
    const lg = layer.getContext('2d')!
    lg.fillStyle = color
    lg.fillRect(0, 0, w, h)
    lg.globalCompositeOperation = 'destination-in'
    lg.drawImage(entry.bmp, 0, 0, w, h)
    entry.layers.set(key, layer)
  }
  return layer
}
/** Solta as máscaras quando o Editar fecha: cada uma ocupa alguns MB. */
function dropMasks() {
  for (const m of masks.values()) m.bmp?.close()
  masks.clear()
}

function draw(g: CanvasRenderingContext2D, strokes: Stroke[], color: string, w: number, h: number, again: () => void) {
  g.lineCap = g.lineJoin = 'round'
  g.strokeStyle = g.fillStyle = color
  for (const s of strokes) {
    g.globalCompositeOperation = s.shape === 'invert' ? 'xor' : s.erase ? 'destination-out' : 'source-over'
    if (s.shape === 'invert') {
      g.fillRect(0, 0, w, h)
    } else if (s.shape === 'mask') {
      // A máscara vira cor: preenchida e recortada pelo alfa dela, numa camada guardada.
      const layer = s.mask ? maskLayer(s.mask, color, w, h, again) : undefined
      if (layer) g.drawImage(layer, 0, 0)
    } else if (s.shape === 'fill') {
      g.beginPath()
      s.points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
      g.closePath()
      g.fill()
    } else {
      g.lineWidth = s.size
      g.beginPath()
      s.points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
      if (s.points.length === 1) g.lineTo(s.points[0][0] + 0.01, s.points[0][1])
      g.stroke()
    }
  }
  g.globalCompositeOperation = 'source-over'
}

/** As máscaras dos traços carregadas antes (para a pintura final, que não pode esperar outro desenho). */
async function loadMasks(strokes: Stroke[]) {
  await Promise.all(strokes.filter(s => s.shape === 'mask' && s.mask).map(s => maskEntry(s.mask!, () => {}).ready))
}

/** A pintura em PNG (branco onde mudar), ou null se não há nenhuma. */
export async function paintPng(strokes: Stroke[], width: number, height: number): Promise<Uint8Array | null> {
  if (!strokes.some(s => !s.erase)) return null
  await loadMasks(strokes)
  const { w, h } = paintSize(width, height)
  const layer = new OffscreenCanvas(w, h)
  draw(layer.getContext('2d') as unknown as CanvasRenderingContext2D, strokes, '#fff', w, h, () => {})
  const out = new OffscreenCanvas(w, h)
  const g = out.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, w, h)
  g.drawImage(layer, 0, 0)
  return new Uint8Array(await (await out.convertToBlob({ type: 'image/png' })).arrayBuffer())
}

type Tool = 'brush' | 'erase' | 'lasso' | 'rect' | 'pick'

export function Editor({ url, alt, width, height, strokes, onStrokes, onClose, select, onSelecting, lastPaint }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const live = useRef<Stroke | null>(null)
  const { w, h } = paintSize(width, height)
  const [tool, setTool] = useState<Tool>('brush')
  const [busy, setBusy] = useState<string | null>(null)
  // A seleção só termina depois que a máscara entrou na pintura (setBusy(null) vem depois de onStrokes); fechado no meio, termina.
  useEffect(() => {
    onSelecting?.(!!busy)
    return () => onSelecting?.(false)
  }, [busy]) // eslint-disable-line react-hooks/exhaustive-deps
  // Limpar ou desfazer tudo: sem pintura, a borracha (desligada) não pode continuar escolhida.
  useEffect(() => {
    if (!strokes.length && tool === 'erase') setTool('brush')
  }, [strokes.length]) // eslint-disable-line react-hooks/exhaustive-deps
  // Grossura em % do lado maior da imagem.
  const [brush, setBrush] = useState(7)
  const size = (Math.max(w, h) * brush) / 100

  // Os traços de agora, sempre: a máscara que termina de carregar pede um desenho depois, com a lista que existir então.
  const current = useRef(strokes)
  current.current = strokes
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      dropMasks()
    }
  }, [])
  const redraw = () => {
    const g = canvas.current?.getContext('2d')
    if (!g) return
    g.clearRect(0, 0, w, h)
    draw(g, live.current ? [...current.current, live.current] : current.current, '#ff6a1a', w, h, redraw)
  }
  useEffect(redraw, [strokes, w, h]) // eslint-disable-line react-hooks/exhaustive-deps

  const undo = () => onStrokes(strokes.slice(0, -1))
  const keys = useRef((_e: KeyboardEvent) => {})
  keys.current = e => {
    if (e.target instanceof HTMLTextAreaElement || (e.target instanceof HTMLInputElement && e.target.type !== 'range')) return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') undo()
    else if (e.key === '[') setBrush(b => Math.max(1, b - 1))
    else if (e.key === ']') setBrush(b => Math.min(25, b + 1))
    else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'b') setTool('brush')
    else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'l') setTool('lasso')
    else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'm') setTool('rect')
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
    const line = tool === 'brush' || tool === 'erase'
    const d = line ? (size / w) * r.width : 0
    Object.assign(ring.current!.style, { width: `${d}px`, height: `${d}px`, opacity: line ? '' : '0', transform: `translate(${e.clientX - r.left - d / 2}px, ${e.clientY - r.top - d / 2}px)` })
  }
  const end = () => {
    const done = live.current
    live.current = null
    // Laço ou retângulo sem área (um clique só) não vira nada.
    if (done && (done.shape !== 'fill' || done.points.length > 2)) onStrokes([...strokes, done])
    else redraw()
  }
  /** Seleção do motor: a máscara entra como um traço (com Alt, tira em vez de pôr). */
  const choose = async (what: SelectWhat, erase = false) => {
    if (!select || busy) return
    setBusy(typeof what === 'string' ? what : 'pick')
    try {
      const mask = await select.run(what)
      // Pode ter demorado (fila do motor, o SAM carregando): entra na pintura de agora, e nada se o Editar já fechou.
      if (mask && mounted.current) onStrokes([...current.current, { erase, size: 0, points: [], shape: 'mask', mask }])
    } finally {
      setBusy(null)
    }
  }

  return (
    <figure className="editing" data-tool={tool} aria-busy={!!busy}>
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
              const p = at(e)
              if (tool === 'pick') return void choose({ x: p[0] / w, y: p[1] / h }, e.altKey)
              e.currentTarget.setPointerCapture(e.pointerId)
              live.current =
                tool === 'lasso'
                  ? { erase: e.altKey, size: 0, points: [p], shape: 'fill' }
                  : tool === 'rect'
                    ? { erase: e.altKey, size: 0, points: [p, p, p, p], shape: 'fill' }
                    : { erase: tool === 'erase', size, points: [p] }
              redraw()
            }}
            onPointerMove={e => {
              follow(e)
              const s = live.current
              if (!s) return
              const p = at(e)
              if (tool === 'rect') {
                const [x0, y0] = s.points[0]
                s.points = [[x0, y0], [p[0], y0], p, [x0, p[1]]]
              } else s.points.push(p)
              redraw()
            }}
            onPointerUp={end}
            onPointerCancel={end}
          />
          <div className="editing-ring" ref={ring} aria-hidden="true" />
        </div>
      </div>
      <figcaption role="toolbar" aria-label={tr('Paint over what should change')}>
        <span className="editing-group" role="group" aria-label={tr('Mark the place')}>
          <button className="btn small" aria-pressed={tool === 'brush'} onClick={() => setTool('brush')} title={tr('Brush (B)')}>
            <PaintBrush size={15} weight="duotone" aria-hidden="true" />
            {tr('Brush')}
          </button>
          <button className="btn small icon-only" aria-pressed={tool === 'lasso'} onClick={() => setTool('lasso')} title={tr('Lasso (L): draw around the place. Alt removes.')} aria-label={tr('Lasso')}>
            <Lasso size={15} weight="duotone" aria-hidden="true" />
          </button>
          <button className="btn small icon-only" aria-pressed={tool === 'rect'} onClick={() => setTool('rect')} title={tr('Rectangle (M). Alt removes.')} aria-label={tr('Rectangle')}>
            <Rectangle size={15} weight="duotone" aria-hidden="true" />
          </button>
          <button className="btn small icon-only" aria-pressed={tool === 'erase'} onClick={() => setTool('erase')} disabled={!strokes.length} title={tr('Eraser')} aria-label={tr('Eraser')}>
            <Eraser size={15} weight="duotone" aria-hidden="true" />
          </button>
          {(tool === 'brush' || tool === 'erase') && (
            <input type="range" min={1} max={25} value={brush} onChange={e => setBrush(Number(e.target.value))} style={{ '--fill': `${((brush - 1) / 24) * 100}%` } as CSSProperties} aria-label={tr('Brush size')} title={tr('Brush size')} />
          )}
        </span>
        {select && (
          <span className="editing-group" role="group" aria-label={tr('Select')}>
            <button className="btn small" onClick={() => void choose('subject')} disabled={!!busy} aria-busy={busy === 'subject'} title={tr('Selects the main subject of the image')}>
              <Person size={15} weight="duotone" aria-hidden="true" />
              {tr('Subject')}
            </button>
            <button className="btn small" onClick={() => void choose('background')} disabled={!!busy} aria-busy={busy === 'background'} title={tr('Selects everything except the main subject')}>
              <Selection size={15} weight="duotone" aria-hidden="true" />
              {tr('Background')}
            </button>
            {select.pick && (
              <button className="btn small" aria-pressed={tool === 'pick'} onClick={() => setTool('pick')} disabled={!!busy && busy !== 'pick'} aria-busy={busy === 'pick'} title={tr('Click an object to select it. Alt removes it from the selection.')}>
                <CursorClick size={15} weight="duotone" aria-hidden="true" />
                {tr('Object')}
              </button>
            )}
          </span>
        )}
        <span className="editing-group" role="group" aria-label={tr('Painting')}>
          {lastPaint && !strokes.length && (
            <button
              className="btn small"
              onClick={async () => {
                const mask = await grayToAlpha(lastPaint, false)
                if (mask && mounted.current) onStrokes([{ erase: false, size: 0, points: [], shape: 'mask', mask }])
              }}
              title={tr('Paints the same place as the last edit')}
            >
              <ClockCounterClockwise size={15} weight="duotone" aria-hidden="true" />
              {tr('Last painting')}
            </button>
          )}
          <button className="btn small icon-only" onClick={() => onStrokes([...strokes, { erase: false, size: 0, points: [], shape: 'invert' }])} disabled={!strokes.some(s => !s.erase)} title={tr('Invert: what was painted stays, the rest changes')} aria-label={tr('Invert')}>
            <SelectionInverse size={15} weight="duotone" aria-hidden="true" />
          </button>
          <button className="btn small icon-only" onClick={undo} disabled={!strokes.length} title={tr('Undo (Ctrl+Z)')} aria-label={tr('Undo')}>
            <ArrowUUpLeft size={15} weight="duotone" aria-hidden="true" />
          </button>
          <button className="btn small" onClick={() => onStrokes([])} disabled={!strokes.length}>
            {tr('Clear')}
          </button>
        </span>
        <button className="btn small" onClick={onClose}>
          <X size={15} aria-hidden="true" />
          {tr('Leave editing')}
        </button>
      </figcaption>
    </figure>
  )
}

/**
 * Máscara cinza (branco onde selecionou) vira imagem com alfa, no tamanho da pintura: assim ela entra como traço. Null: não serve.
 * check: confere se a máscara do motor não é ruído (a pintura guardada da pessoa não precisa).
 */
export async function grayToAlpha(gray: Uint8Array, check = true): Promise<string | null> {
  const bmp = await createImageBitmap(new Blob([gray as BlobPart], { type: 'image/png' }))
  const { w, h } = paintSize(bmp.width, bmp.height)
  const c = new OffscreenCanvas(w, h)
  const g = c.getContext('2d')!
  g.drawImage(bmp, 0, 0, w, h)
  const px = g.getImageData(0, 0, w, h)
  if (check && maskLooksBad(px.data, w, h)) return null
  for (let i = 0; i < px.data.length; i += 4) {
    px.data[i + 3] = px.data[i]
    px.data[i] = px.data[i + 1] = px.data[i + 2] = 255
  }
  g.putImageData(px, 0, 0)
  const blob = await c.convertToBlob({ type: 'image/png' })
  return await new Promise(resolve => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.readAsDataURL(blob)
  })
}

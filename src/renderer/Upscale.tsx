// Ampliar: o botão com a escolha de 2x ou 4x (e o download na primeira vez) e a comparação com a original.
import { ArrowsOutSimple } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type UIEvent } from 'react'
import { size } from './fit'
import { Download } from './cue/Download'
import { downloadText, halted } from '../engine/speed.mjs'
import { exact1440 } from '../engine/upscale.mjs'
import { tr } from '../i18n.mjs'
import type { Downloading, UpscaleInfo } from './frames.d.ts'


type Download = Downloading | undefined
export type Upscaler = 'seedvr2' | 'gan'
interface Props {
  /** Tamanho da imagem que vai ser ampliada. */
  width: number
  height: number
  /** É um vídeo do Histórico: o limite é o 4K. */
  video: boolean
  info: UpscaleInfo | null
  /** O download em andamento de cada modelo (pelo fluxo pronto). */
  downloads: Record<string, Download>
  /** exact: o 1440p, só em vídeo. */
  onPick: (factor: 2 | 4, engine: Upscaler, exact?: '1440p') => void
  onDownload: (template: string) => void
  onCancelDownload: (template: string) => void
}

/**
 * Dois modelos: SeedVR2, que recria detalhe (o melhor), e Real-ESRGAN, leve e rápido (o padrão nas placas pequenas). Com só um
 * disponível no motor, a escolha some. O modelo escolhido que falta mostra o download dele.
 */
export function UpscaleButton({ width, height, video, info, downloads, onPick, onDownload, onCancelDownload }: Props) {
  // null até a pessoa escolher: o padrão sai da placa quando as informações chegam (no primeiro desenho ainda não chegaram).
  const [engine, setEngine] = useState<Upscaler | null>(null)
  if (!info) return null
  const pick = info.gan ? (engine ?? (info.light ? 'gan' : 'seedvr2')) : 'seedvr2'
  const tool = pick === 'gan' && info.gan ? info.gan : info
  const download = downloads[tool.template]
  const exact = video ? exact1440(width, height) : null
  return (
    <>
      <button className="btn small" popoverTarget="upscale" title={video ? tr('Enlarges the video by recreating the detail') : tr('Enlarges the image by recreating the detail')}>
        <ArrowsOutSimple size={15} weight="duotone" aria-hidden="true" />
        {tr('Upscale')}
      </button>
      <div className="menu upscale" id="upscale" popover="auto">
        {info.gan && (
          <div className="tabs slide upscale-engine" role="group" aria-label={tr('Upscale model')} style={{ '--i': pick === 'seedvr2' ? 0 : 1, '--n': 2 } as CSSProperties}>
            <button aria-pressed={pick === 'seedvr2'} onClick={() => setEngine('seedvr2')} title={tr('SeedVR2: recreates detail. Best quality.')}>
              {tr('More detail')}
            </button>
            <button aria-pressed={pick === 'gan'} onClick={() => setEngine('gan')} title={tr('Real-ESRGAN: sharp and fast, on any card.')}>
              {tr('Fast')}
            </button>
          </div>
        )}
        {tool.missing > 0 ? (
          <>
            <p>{tr('The first time, FramesUI downloads the model that upscales: {0}.', size(tool.size))}</p>
            {download ? (
              <Download label={tr('Downloading the upscale model')} text={downloadText(download)} pct={download.pct} waiting={halted(download)} onCancel={() => onCancelDownload(tool.template)} />
            ) : (
              <button className="btn small" onClick={() => onDownload(tool.template)}>{tr('Download {0}', size(tool.size))}</button>
            )}
          </>
        ) : (
          ([2, 4] as const).map(f => {
            const tooBig = width * height * f * f > (video ? info.maxVideoPixels : info.maxPixels)
            return (
              <button
                key={f}
                disabled={tooBig}
                onClick={e => {
                  ;(e.currentTarget.parentElement as HTMLElement).hidePopover()
                  onPick(f, pick)
                }}
              >
                <b>{f}x</b>
                {tooBig ? tr('Over the maximum size') : `${width * f}×${height * f}`}
              </button>
            )
          })
        )}
        {!tool.missing && exact && (
          <button
            title={tr('The exact size of Shorts, Reels and TV. A thin strip of the edge is cut.')}
            onClick={e => {
              ;(e.currentTarget.parentElement as HTMLElement).hidePopover()
              onPick(exact.factor, pick, '1440p')
            }}
          >
            <b>{`${Math.min(exact.width, exact.height)}p`}</b>
            {`${exact.width}×${exact.height}`}
          </button>
        )}
      </div>
    </>
  )
}

/** Original e resultado de uma ferramenta lado a lado, no tamanho real do resultado: rolar ou arrastar uma move a outra. */
export function Compare({ before, after, label, width, height, alt }: { before: string; after: string; label: string; width: number; height: number; alt: string }) {
  const left = useRef<HTMLDivElement>(null)
  const right = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const size = { width: width / devicePixelRatio, height: height / devicePixelRatio }
  // Começa no meio da imagem, onde costuma estar o assunto.
  useEffect(() => {
    const el = left.current
    el?.scrollTo((el.scrollWidth - el.clientWidth) / 2, (el.scrollHeight - el.clientHeight) / 2)
  }, [after])
  const sync = (e: UIEvent<HTMLDivElement>) => {
    const other = e.currentTarget === left.current ? right.current : left.current
    if (other && (other.scrollLeft !== e.currentTarget.scrollLeft || other.scrollTop !== e.currentTarget.scrollTop)) other.scrollTo(e.currentTarget.scrollLeft, e.currentTarget.scrollTop)
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    e.currentTarget.scrollBy(drag.current.x - e.clientX, drag.current.y - e.clientY)
    drag.current = { x: e.clientX, y: e.clientY }
  }
  const pane = (ref: typeof left, src: string, label: string) => (
    <div className="compare-side">
      <div
        className="compare-pane"
        ref={ref}
        tabIndex={0}
        role="group"
        aria-label={tr('{0}: use the arrow keys to move around the image', label)}
        onScroll={sync}
        onPointerDown={e => {
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <img src={src} alt={`${label}: ${alt}`} style={size} draggable={false} />
      </div>
      <span className="compare-tag">{label}</span>
    </div>
  )
  return (
    <div className="compare">
      {pane(left, before, tr('Original'))}
      {pane(right, after, label)}
    </div>
  )
}

/** O vídeo de onde o resultado saiu, ao lado dele: os controles são os do resultado, e o original o acompanha. */
export function ClipCompare({ before, after, alt }: { before: string; after: string; alt: string }) {
  const original = useRef<HTMLVideoElement>(null)
  const result = useRef<HTMLVideoElement>(null)
  const [problem, setProblem] = useState<'gone' | 'unplayable' | null>(null)
  // O arquivo que sumiu e o que a janela não sabe tocar (HEVC de celular) dão o mesmo erro no vídeo.
  const failed = () =>
    fetch(before, { headers: { Range: 'bytes=0-0' } }).then(
      r => setProblem(r.status === 404 ? 'gone' : 'unplayable'),
      () => setProblem('unplayable'),
    )
  const follow = () => {
    const [a, b] = [original.current, result.current]
    if (!a || !b) return
    if (Math.abs(a.currentTime - b.currentTime) > 0.12) a.currentTime = b.currentTime
    a.playbackRate = b.playbackRate
    if (b.paused) a.pause()
    // O original que acaba antes espera parado no último quadro.
    else if (!a.ended) a.play().catch(() => {})
  }
  return (
    <div className="compare" data-clips>
      <div className="compare-side">
        {problem ? <p role="status">{problem === 'gone' ? tr('The input video from that generation is no longer on this computer.') : tr('This video cannot be played here. The new one is not affected.')}</p> : <video ref={original} src={before} muted playsInline aria-label={`${tr('Original')}: ${alt}`} onLoadedData={follow} onError={() => void failed()} />}
        <span className="compare-tag">{tr('Original')}</span>
      </div>
      <div className="compare-side">
        <video ref={result} src={after} controls autoPlay loop muted playsInline aria-label={`${tr('Result')}: ${alt}`} onTimeUpdate={follow} onSeeked={follow} onPlay={follow} onPause={follow} onRateChange={follow} />
        <span className="compare-tag">{tr('Result')}</span>
      </div>
    </div>
  )
}

/**
 * Antes e depois um sobre o outro, com uma cortina: arrastar (ou as setas do teclado) mostra mais de um ou de outro. Para o que
 * muda no lugar (Editar, Trocar a luz, Remover fundo); no Ampliar fica o lado a lado, que mostra o detalhe no tamanho real.
 */
export function Wipe({ before, after, label, width, height, alt, cutout = false }: { before: string; after: string; label: string; width: number; height: number; alt: string; cutout?: boolean }) {
  const [at, setAt] = useState(50)
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef(false)
  const move = (clientX: number) => {
    const r = box.current?.getBoundingClientRect()
    if (r) setAt(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100)))
  }
  return (
    <div
      className="wipe"
      ref={box}
      style={{ '--r': width / height, '--at': `${at}%` } as CSSProperties}
      onPointerDown={e => {
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = true
        move(e.clientX)
      }}
      onPointerMove={e => drag.current && move(e.clientX)}
      onPointerUp={() => (drag.current = false)}
      onPointerCancel={() => (drag.current = false)}
    >
      <img src={after} alt={`${label}: ${alt}`} draggable={false} data-cutout={cutout || undefined} />
      <img className="wipe-before" src={before} alt={`${tr('Original')}: ${alt}`} draggable={false} />
      <div
        className="wipe-handle"
        role="slider"
        tabIndex={0}
        aria-label={tr('Before and after')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(at)}
        aria-valuetext={tr('{0}% original', Math.round(at))}
        onKeyDown={e => {
          const step = e.shiftKey ? 10 : 2
          const next = e.key === 'ArrowLeft' ? at - step : e.key === 'ArrowRight' ? at + step : e.key === 'Home' ? 0 : e.key === 'End' ? 100 : null
          if (next === null) return
          e.preventDefault()
          setAt(Math.min(100, Math.max(0, next)))
        }}
      />
      <span className="compare-tag wipe-tag-before">{tr('Original')}</span>
      <span className="compare-tag wipe-tag-after">{label}</span>
    </div>
  )
}

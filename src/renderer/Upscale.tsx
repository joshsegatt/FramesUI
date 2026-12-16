// Ampliar: o botão com a escolha de 2x ou 4x (e o download na primeira vez) e a comparação com a original.
import { ArrowsOutSimple } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type UIEvent } from 'react'
import { gbs } from './fit'
import { downloadText } from '../engine/speed.mjs'
import { tr } from '../i18n.mjs'
import type { Downloading, UpscaleInfo } from './frames.d.ts'


type Download = Downloading | undefined
interface Props {
  /** Tamanho da imagem que vai ser ampliada. */
  width: number
  height: number
  info: UpscaleInfo | null
  download: Download
  onPick: (factor: 2 | 4) => void
  onDownload: () => void
  onCancelDownload: () => void
}

export function UpscaleButton({ width, height, info, download, onPick, onDownload, onCancelDownload }: Props) {
  if (!info) return null
  return (
    <>
      <button className="btn small" popoverTarget="upscale" title={tr('Enlarges the image by recreating the detail')}>
        <ArrowsOutSimple size={15} weight="duotone" aria-hidden="true" />
        {tr('Upscale')}
      </button>
      <div className="menu upscale" id="upscale" popover="auto">
        {info.missing > 0 ? (
          <>
            <p>{tr('The first time, FramesUI downloads the model that upscales: {0}.', gbs(info.size))}</p>
            {download ? (
              <div className="dl" role="progressbar" aria-label={tr('Downloading the upscale model')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={download.pct}>
                <span>
                  {downloadText(download)}
                </span>
                <i style={{ width: `${download.pct}%` }} />
                <button className="btn small" onClick={onCancelDownload}>{tr('Cancel')}</button>
              </div>
            ) : (
              <button className="btn small" onClick={onDownload}>{tr('Download {0}', gbs(info.size))}</button>
            )}
          </>
        ) : (
          ([2, 4] as const).map(f => {
            const tooBig = width * height * f * f > info.maxPixels
            return (
              <button
                key={f}
                disabled={tooBig}
                onClick={e => {
                  ;(e.currentTarget.parentElement as HTMLElement).hidePopover()
                  onPick(f)
                }}
              >
                <b>{f}x</b>
                {tooBig ? tr('Over the maximum size') : `${width * f}×${height * f}`}
              </button>
            )
          })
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

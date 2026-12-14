// Ampliar: o botão com a escolha de 2x ou 4x (e o download na primeira vez) e a comparação com a original.
import { ArrowsOutSimple } from '@phosphor-icons/react'
import { useEffect, useRef, type PointerEvent, type UIEvent } from 'react'
import { gbs } from './fit'
import type { UpscaleInfo } from './frames.d.ts'

type Download = { pct: number; index: number; count: number } | undefined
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
      <button className="btn small" popoverTarget="upscale" title="Aumenta a imagem recriando o detalhe">
        <ArrowsOutSimple size={15} weight="duotone" aria-hidden="true" />
        Ampliar
      </button>
      <div className="menu upscale" id="upscale" popover="auto">
        {info.missing > 0 ? (
          <>
            <p>Na primeira vez, o Frames baixa o modelo que amplia: {gbs(info.size)}.</p>
            {download ? (
              <div className="dl" role="progressbar" aria-label="Baixando o modelo de ampliar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={download.pct}>
                <span>
                  Arquivo {download.index} de {download.count} · {download.pct}%
                </span>
                <i style={{ width: `${download.pct}%` }} />
                <button className="btn small" onClick={onCancelDownload}>Cancelar</button>
              </div>
            ) : (
              <button className="btn small" onClick={onDownload}>Baixar {gbs(info.size)}</button>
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
                {tooBig ? 'Passa do tamanho máximo' : `${width * f}×${height * f}`}
              </button>
            )
          })
        )}
      </div>
    </>
  )
}

/** Original e ampliada lado a lado, no tamanho real da ampliada: rolar ou arrastar uma move a outra. */
export function Compare({ before, after, width, height, alt }: { before: string; after: string; width: number; height: number; alt: string }) {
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
        aria-label={`${label}: use as setas para andar pela imagem`}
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
      {pane(left, before, 'Original')}
      {pane(right, after, 'Ampliada')}
    </div>
  )
}

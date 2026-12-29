// O corte de um plano filmado do Studio (src/engine/trim.mjs): o vídeo toca só o pedaço que fica, e as duas pontas andam na mesma barra.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type VideoHTMLAttributes } from 'react'
import { fitTrim, MIN_TRIM, type Trim } from '../engine/trim.mjs'
import { num, tr } from '../i18n.mjs'
import { secs } from './StudioKit'

const STEP = 0.05

/** Repete só o pedaço que fica. Parado, o vídeo mostra o quadro em que a pessoa mexe, mesmo fora dele. */
function usePart(trim: Trim | null) {
  const part = useRef(trim)
  part.current = trim
  return useCallback((video: HTMLVideoElement | null) => {
    if (!video) return
    let id = 0
    // A cada quadro mostrado: o aviso de tempo do navegador vem quatro vezes por segundo e passaria do corte.
    const look = () => {
      const now = part.current
      if (now && !video.paused && (video.currentTime >= now[1] || video.currentTime < now[0] - 0.05)) video.currentTime = now[0]
      id = video.requestVideoFrameCallback(look)
    }
    look()
    return () => video.cancelVideoFrameCallback(id)
  }, [])
}

export function PartVideo({ trim, ...props }: { trim: Trim | null } & VideoHTMLAttributes<HTMLVideoElement>) {
  return <video ref={usePart(trim)} {...props} />
}

interface Props {
  src: string
  poster?: string
  label: string
  trim: Trim | null
  onTrim: (trim: Trim | null) => void
  /** O plano vizinho começa no último quadro deste, ou este no do anterior. */
  joined: boolean
  /** Clipe: cada boca foi filmada com o trecho da música dela, e um plano mais curto tiraria os seguintes do tempo. */
  follows: boolean
  disabled: boolean
}

export function ShotTrim({ src, poster, label, trim, onTrim, joined, follows, disabled }: Props) {
  const video = useRef<HTMLVideoElement | null>(null)
  const part = usePart(trim)
  const [length, setLength] = useState(0)
  useEffect(() => {
    // O começo do pedaço, e não o do arquivo, é o que aparece ao abrir o plano.
    if (length && trim && video.current) video.current.currentTime = trim[0]
  }, [length]) // eslint-disable-line react-hooks/exhaustive-deps
  const [from, to] = trim ?? [0, length]
  // Um vídeo de 3,04 s: a barra vai até a marca seguinte, senão a ponta do fim nunca chegaria nele.
  const top = Number((Math.ceil(length / STEP) * STEP).toFixed(2))
  const move = (end: 0 | 1, at: number) => {
    const next: Trim = end ? [from, Math.max(at, from + MIN_TRIM)] : [Math.min(at, to - MIN_TRIM), to]
    const v = video.current
    if (v) {
      v.pause()
      v.currentTime = end ? Math.max(0, next[1] - STEP) : next[0]
    }
    onTrim(fitTrim(next, length))
  }
  const ends = [
    { name: tr('Starts at'), at: from },
    { name: tr('Ends at'), at: to },
  ]
  return (
    <>
      <div className="desk-preview">
        <video
          ref={v => {
            video.current = v
            return part(v)
          }}
          src={src}
          poster={poster}
          loop
          playsInline
          controls
          preload="metadata"
          aria-label={label}
          onLoadedMetadata={e => setLength(e.currentTarget.duration)}
        />
      </div>
      {length > MIN_TRIM * 2 && !follows && (
        <div className="field desk-trim" role="group" aria-label={tr('The part that goes in the film')}>
          <span className="desk-trim-head">
            {tr('The part that goes in the film')}
            <b>{trim ? tr('{0} of {1} s', num(to - from, 1), num(length, 1)) : secs(length)}</b>
          </span>
          <div className="desk-trim-bar" style={{ '--from': from / top, '--to': to / top } as CSSProperties}>
            {ends.map((x, k) => (
              <input key={x.name} type="range" min={0} max={top} step={STEP} value={x.at >= length ? top : x.at} onChange={e => move(k as 0 | 1, Number(e.target.value))} disabled={disabled} aria-label={x.name} aria-valuetext={secs(x.at)} title={`${x.name}: ${secs(x.at)}`} />
            ))}
          </div>
          {trim && (
            <button className="btn small" onClick={() => onTrim(null)} disabled={disabled}>
              {tr('Use the whole shot')}
            </button>
          )}
          {trim && joined && <small>{tr('This shot was filmed to run straight into the one beside it: cut on that side, the picture jumps.')}</small>}
        </div>
      )}
    </>
  )
}

// Foto ou vídeo da pessoa num plano do Studio (src/engine/own.mjs): escolher, enquadrar no formato do filme, confirmar a autorização e usar.
// Antes do sim, o arquivo não sai desta tela.
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ImageSquareIcon } from '@phosphor-icons/react'
import { dropOwn } from '../engine/director.mjs'
import { isCovered, isOwn, MAX_OWN, OWN_STEP, songGivesWay, withCovered } from '../engine/own.mjs'
import { num, tr } from '../i18n.mjs'
import { Consent } from './Consent'
import { FileButton } from './FileButton'
import type { OwnPick } from './film'
import type { FilmDoc } from './frames.d.ts'
import { secs } from './fit'

/** O mesmo teto do processo principal (ownhost.mjs): acima dele nem é lido para a memória. */
const MAX_MB = 500

interface Props {
  doc: FilmDoc
  i: number
  busy: boolean
  /** Este PC faz o som do filme (songGivesWay). */
  makesSound: boolean
  change: (fn: (d: FilmDoc) => FilmDoc) => void
  use: (pick: OwnPick) => Promise<boolean>
  onError: (text: string) => void
}

export function OwnMedia({ doc, i, busy, makesSound, change, use, onError }: Props) {
  const [picked, setPicked] = useState<{ file: File; url: string; video: boolean } | null>(null)
  const [size, setSize] = useState<{ ratio: number; seconds: number } | null>(null)
  const [at, setAt] = useState(0.5)
  const [from, setFrom] = useState(0)
  const [consent, setConsent] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => () => void (picked && URL.revokeObjectURL(picked.url)), [picked])
  // No Clipe a boca de cada plano segue a música inteira: um vídeo de outra duração tiraria os seguintes do tempo.
  const photosOnly = doc.plan.studio === 'clip'

  const pick = (file: File | undefined) => {
    if (!file) return
    const isVideo = /^video\/(mp4|quicktime)$/.test(file.type)
    if (!(isVideo && !photosOnly) && !/^image\/(png|jpeg|webp)$/.test(file.type)) return onError(photosOnly ? tr('Use a PNG, JPG or WEBP image.') : tr('Use a PNG, JPG or WEBP image, or an MP4 or MOV video.'))
    if (file.size > MAX_MB * 2 ** 20) return onError(tr('The video is invalid or too large (up to {0} MB).', MAX_MB))
    onError('')
    setConsent(false)
    setSize(null)
    setAt(0.5)
    setFrom(0)
    setPicked({ file, url: URL.createObjectURL(file), video: isVideo })
  }

  const shape = doc.format === '9:16' ? 9 / 16 : 16 / 9
  const wide = !!size && size.ratio > shape
  const place: CSSProperties = { objectFit: 'cover', objectPosition: wide ? `${at * 100}% 50%` : `50% ${at * 100}%` }
  const latest = size ? Math.floor((size.seconds - MAX_OWN) / OWN_STEP) * OWN_STEP : 0
  const file = doc.clips[i]
  const clip = isOwn(doc, file)

  if (!picked)
    return (
      <div className="desk-own" data-own>
        {(clip || isOwn(doc, doc.frames[i])) && <p>{clip ? tr('This shot is your video.') : tr('This shot starts from your photo.')}</p>}
        {file && clip && songGivesWay(doc, makesSound) && (
          <label className="desk-check" data-gives-way>
            <input type="checkbox" checked={!isCovered(doc, file)} disabled={busy} onChange={e => change(d => withCovered(d, file, !e.target.checked))} />
            <span>
              {tr('Lower the song for the sound of this video')}
              <small>{tr('When off, the song plays over this shot and the sound of the video stays out. Good when it only has wind or street noise. A video with almost no sound never lowers the song.')}</small>
            </span>
          </label>
        )}
        <div className="desk-actions" inert={busy || undefined}>
          <FileButton className="btn small" accept={`image/png,image/jpeg,image/webp${photosOnly ? '' : ',video/mp4,video/quicktime'}`} onFile={pick}>
            <ImageSquareIcon size={14} />
            {photosOnly ? tr('Use a photo of mine') : tr('Use a photo or video of mine')}
          </FileButton>
          {(clip || isOwn(doc, doc.frames[i])) && (
            <button className="btn small" onClick={() => change(d => dropOwn(d, i))} disabled={busy}>
              {tr('Take it out')}
            </button>
          )}
        </div>
      </div>
    )
  return (
    <div className="desk-own" data-own>
      <div className="desk-own-view" style={{ aspectRatio: shape }}>
        {picked.video ? (
          <video
            ref={video}
            src={picked.url}
            style={place}
            muted
            playsInline
            preload="auto"
            aria-label={picked.file.name}
            onLoadedMetadata={e => setSize({ ratio: e.currentTarget.videoWidth / e.currentTarget.videoHeight, seconds: e.currentTarget.duration })}
          />
        ) : (
          <img src={picked.url} style={place} alt={picked.file.name} onLoad={e => setSize({ ratio: e.currentTarget.naturalWidth / e.currentTarget.naturalHeight, seconds: 0 })} />
        )}
      </div>
      {size && Math.abs(size.ratio / shape - 1) > 0.02 && (
        <label className="field">
          <span>{tr('What stays in the picture')}</span>
          <input type="range" min={0} max={1} step={0.01} value={at} onChange={e => setAt(Number(e.target.value))} style={{ '--fill': `${at * 100}%` } as CSSProperties} disabled={busy} />
        </label>
      )}
      {latest > 0 && (
        <label className="field">
          <span>
            {tr('Starts at')} <b>{secs(from)}</b>
          </span>
          <input
            type="range"
            min={0}
            max={latest}
            step={OWN_STEP}
            value={from}
            onChange={e => {
              setFrom(Number(e.target.value))
              if (video.current) video.current.currentTime = Number(e.target.value)
            }}
            style={{ '--fill': `${(from / latest) * 100}%` } as CSSProperties}
            aria-valuetext={secs(from)}
            disabled={busy}
          />
          <small>{tr('Up to {0} seconds go in from here. You trim it afterwards.', num(MAX_OWN))}</small>
        </label>
      )}
      <p>{picked.video ? tr('The video is the shot, with its own sound. No model changes it.') : tr('The photo is the first frame, and the shot is filmed from it.')}</p>
      <Consent checked={consent} onChange={setConsent} disabled={busy}>
        {tr('Everyone who appears in it agreed to be in the film.')}
      </Consent>
      <div className="desk-actions">
        <button className="btn small primary" onClick={() => void use({ file: picked.file, video: picked.video, at, from, consent }).then(ok => ok && setPicked(null))} disabled={!consent || busy} aria-busy={busy}>
          {busy ? tr('Preparing…') : tr('Use in this shot')}
        </button>
        <button className="btn small" onClick={() => setPicked(null)} disabled={busy}>
          {tr('Cancel')}
        </button>
      </div>
    </div>
  )
}

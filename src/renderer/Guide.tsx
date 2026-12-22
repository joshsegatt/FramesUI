// Guiar por uma foto (aba Imagem, Z-Image Turbo): a imagem nova segue o contorno, a profundidade ou a pose de uma foto
// (src/engine/control.mjs). O mapa que o modelo vai seguir aparece ao lado da foto antes de gerar, lido pelo motor.
import { useEffect, useState, type CSSProperties } from 'react'
import { DownloadSimpleIcon, PersonSimpleRunIcon, XIcon } from '@phosphor-icons/react'
import { downloadText } from '../engine/speed.mjs'
import { CONTROL_KINDS, CONTROL_STRENGTH, controlSize, MIN_STRENGTH } from '../engine/control.mjs'
import { msg, num, tr } from '../i18n.mjs'
import type { ControlKind, Downloading, GuideFiles, GuideSource } from './frames.d.ts'
import { FileButton } from './FileButton'

export interface GuideState {
  id: string
  url: string
  source: GuideSource
  kind: ControlKind
  strength: number
}
export const newGuide = (url: string, source: GuideSource): GuideState => ({ id: crypto.randomUUID(), url, source, kind: 'edges', strength: CONTROL_STRENGTH.edges })

const LABELS: Record<ControlKind, { name: string; text: string }> = {
  edges: { name: msg('Outline'), text: msg('Follows the lines of the photo: buildings, products, drawings.') },
  depth: { name: msg('Depth'), text: msg('Follows what is near and far; shapes and surfaces are free.') },
  pose: { name: msg('Pose'), text: msg('Follows only the position of the people, hands included.') },
}

export function Guide({ value, draft, ready, files, downloads, gbs, onPick, onChange, onRemove, onError }: {
  value: GuideState | null
  draft: boolean
  /** O modelo da imagem já está no PC. */
  ready: boolean
  files: GuideFiles | null
  downloads: Record<string, Downloading>
  gbs: (bytes: number) => string
  onPick: (file: File | undefined) => void
  onChange: (patch: Partial<GuideState>) => void
  onRemove: () => void
  onError: (err: unknown) => void
}) {
  // A resposta guarda de qual foto e guia ela é: trocar no meio não mostra o mapa de outra.
  const [read, setRead] = useState<{ key: string; url: string | null; failed?: boolean } | null>(null)
  const info = value && files?.[value.kind]
  const have = !!info && !info.missing
  const key = value ? `${value.id}:${value.kind}:${draft}` : ''
  useEffect(() => {
    if (!value || !have || !ready) return
    let live = true
    window.api
      .guideMap({ ...value.source, kind: value.kind, draft })
      .then(({ image, map }) => {
        if (!live) return
        const { width, height } = value.source
        setRead({ key, url: map && URL.createObjectURL(new Blob([map as BlobPart], { type: 'image/png' })) })
        // Já enviada: gerar e trocar de guia usam a mesma cópia, sem mandar a foto de novo.
        if (!('imageName' in value.source)) onChange({ source: { imageName: image, width, height } })
      })
      .catch(err => {
        if (!live) return
        setRead({ key, url: null, failed: true })
        onError(err)
      })
    return () => {
      live = false
    }
  }, [key, have, ready]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => void (read?.url && URL.revokeObjectURL(read.url)), [read])

  if (!value)
    return (
      <div className="field guide" data-guide>
        <span>{tr('Guide from a photo')}</span>
        <FileButton onFile={onPick}>
          <PersonSimpleRunIcon size={15} aria-hidden="true" />
          {tr('Choose a photo')}
        </FileButton>
        <small>{tr('Optional. The new image follows the outline, the depth or the pose of the photo.')}</small>
      </div>
    )

  const now = read?.key === key ? read : null
  const size = controlSize(value.source.width, value.source.height, draft)
  const dl = info ? downloads[info.template] : undefined
  const pct = Math.round(value.strength * 100)
  const min = MIN_STRENGTH * 100
  return (
    <div className="field guide" data-guide={value.kind}>
      <span>
        {tr('Guide from a photo')}
        <button className="btn small icon-only" data-guide-remove onClick={onRemove} title={tr('Remove')} aria-label={tr('Remove')}>
          <XIcon size={15} aria-hidden="true" />
        </button>
      </span>
      <div className="guide-pair">
        <img src={value.url} alt={tr('Guide photo')} />
        <div className="guide-map" data-state={now?.url ? 'done' : have && ready && !now ? 'reading' : 'none'} aria-busy={(have && ready && !now) || undefined}>
          {now?.url && <img src={now.url} alt={tr('What the image follows')} />}
        </div>
      </div>
      <div className="guide-kinds" role="group" aria-label={tr('What to follow')}>
        {CONTROL_KINDS.map(k => (
          <button key={k} className="btn small" aria-pressed={value.kind === k} data-kind={k} onClick={() => k !== value.kind && onChange({ kind: k, strength: CONTROL_STRENGTH[k] })}>
            {tr(LABELS[k].name)}
          </button>
        ))}
      </div>
      <small>{tr(LABELS[value.kind].text)}</small>
      {now && !now.url && !now.failed && (
        <small className="warn" role="status" data-nobody>
          {tr('I found no person in the guide photo. Use Outline or Depth.')}
        </small>
      )}
      {info && info.missing > 0 &&
        (dl ? (
          <div className="dl" role="progressbar" aria-label={tr('Downloading {0}', tr(LABELS[value.kind].name))} aria-valuemin={0} aria-valuemax={100} aria-valuenow={dl.pct}>
            <span>{downloadText(dl)}</span>
            <i style={{ width: `${dl.pct}%` }} />
            <button className="btn small" onClick={() => window.api.cancelDownload(info.template)}>{tr('Cancel')}</button>
          </div>
        ) : (
          <button className="btn small" data-guide-download onClick={() => window.api.download(info.template).catch(onError)}>
            <DownloadSimpleIcon size={15} aria-hidden="true" />
            {tr('Download {0}', gbs(info.size))}
          </button>
        ))}
      <span className="sub">
        {tr('How closely')} <output>{pct}%</output>
      </span>
      <input type="range" min={min} max={100} value={pct} onChange={e => onChange({ strength: Number(e.target.value) / 100 })} style={{ '--fill': `${((pct - min) / (100 - min)) * 100}%` } as CSSProperties} aria-label={tr('How closely')} />
      <small>{tr('Keeps the shape of the photo: {0} × {1}.', num(size.width), num(size.height))}</small>
    </div>
  )
}

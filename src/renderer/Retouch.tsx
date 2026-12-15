// Expandir e Trocar a luz: os menus com o formato novo ou a luz, e o download do FLUX.2 Klein na primeira vez (o mesmo do Editar).
import { FrameCorners, SunHorizon } from '@phosphor-icons/react'
import { useState } from 'react'
import { gbs } from './fit'
import { downloadText } from '../engine/speed.mjs'
import { EXPAND_FORMATS, expandPlan, sameShape } from '../engine/expand.mjs'
import { LIGHT_NAMES } from '../engine/relight.mjs'
import { msg, tr } from '../i18n.mjs'
import type { Downloading, EditInfo, ExpandFormat, Light } from './frames.d.ts'

export const ExpandIcon = FrameCorners
export const RelightIcon = SunHorizon

const FORMAT_NAMES: Record<ExpandFormat, string> = {
  more: msg('More space'),
  '1:1': msg('Square'),
  '4:3': msg('Landscape'),
  '3:4': msg('Portrait'),
  '16:9': msg('Widescreen'),
  '9:16': msg('Vertical'),
}
const LIGHT_LABELS: Record<Light, string> = {
  golden: msg('Golden hour'),
  overcast: msg('Cloudy day'),
  studio: msg('Studio'),
  night: msg('Night'),
  neon: msg('Neon'),
  spotlight: msg('Spotlight'),
}
export const lightLabel = (light: Light) => tr(LIGHT_LABELS[light])
export const formatLabel = (format: ExpandFormat) => tr(FORMAT_NAMES[format])

/** Abre um destes menus ao lado de quem pediu (o item do menu "Mais ações" ou um botão). */
export function openMenu(id: string, source: Element | null) {
  const pop = document.getElementById(id)
  ;(pop as (HTMLElement & { showPopover(o?: { source?: Element | null }): void }) | null)?.showPopover({ source })
}
const close = (el: Element) => (el.closest('[popover]') as HTMLElement | null)?.hidePopover()

interface Common {
  id: string
  info: EditInfo
  download: Downloading | undefined
  onDownload: () => void
  onCancelDownload: () => void
}

/** O Klein ainda não está no PC: o menu oferece o download, como o Ampliar. */
function NeedsKlein({ info, download, onDownload, onCancelDownload }: Omit<Common, 'id'>) {
  return (
    <>
      <p>{tr('Expand and Relight use {0}, the model of Edit: {1} to download the first time.', info.title, gbs(info.toGet))}</p>
      {download ? (
        <div className="dl" role="progressbar" aria-label={tr('Downloading {0}', info.title)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={download.pct}>
          <span>{downloadText(download)}</span>
          <i style={{ width: `${download.pct}%` }} />
          <button className="btn small" onClick={onCancelDownload}>
            {tr('Cancel')}
          </button>
        </div>
      ) : (
        <button className="btn small" onClick={onDownload}>
          {tr('Download {0}', gbs(info.toGet))}
        </button>
      )}
    </>
  )
}

export function ExpandMenu({ width, height, onPick, ...common }: Common & { width: number; height: number; onPick: (format: ExpandFormat, text: string) => void }) {
  const [text, setText] = useState('')
  // O formato que já é o da imagem sai da lista: "mais espaço" faz o mesmo.
  const formats = EXPAND_FORMATS.filter(f => f === 'more' || !sameShape(width, height, f))
  return (
    <div className="menu retouch" id={common.id} popover="auto">
      {common.info.missing > 0 ? (
        <NeedsKlein {...common} />
      ) : (
        <>
          <p>{tr('More scene around the image. The original stays as it is.')}</p>
          <label className="retouch-text">
            <span>{tr('In the new area (optional)')}</span>
            <input value={text} onChange={e => setText(e.target.value)} placeholder={tr('e.g. a small village on the left')} maxLength={1000} />
          </label>
          <div className="retouch-grid">
            {formats.map(f => {
              const plan = expandPlan(width, height, f)
              return (
                <button
                  key={f}
                  onClick={e => {
                    close(e.currentTarget)
                    onPick(f, text.trim())
                  }}
                >
                  <i className="shape" style={{ aspectRatio: `${plan.width} / ${plan.height}` }} aria-hidden="true" />
                  <b>{tr(FORMAT_NAMES[f])}</b>
                  {`${plan.width}×${plan.height}`}
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

export function RelightMenu({ onPick, ...common }: Common & { onPick: (light: Light | null, text: string) => void }) {
  const [text, setText] = useState('')
  return (
    <div className="menu retouch" id={common.id} popover="auto">
      {common.info.missing > 0 ? (
        <NeedsKlein {...common} />
      ) : (
        <>
          <p>{tr('The same image with other lighting.')}</p>
          <div className="retouch-grid">
            {LIGHT_NAMES.map(l => (
              <button
                key={l}
                data-light={l}
                onClick={e => {
                  close(e.currentTarget)
                  onPick(l, '')
                }}
              >
                <i className="swatch" aria-hidden="true" />
                <b>{lightLabel(l)}</b>
              </button>
            ))}
          </div>
          <form
            className="retouch-text"
            onSubmit={e => {
              e.preventDefault()
              if (!text.trim()) return
              close(e.currentTarget)
              onPick(null, text.trim())
            }}
          >
            <span>{tr('Or describe the light')}</span>
            <span className="retouch-row">
              <input value={text} onChange={e => setText(e.target.value)} placeholder={tr('e.g. firelight from the left')} maxLength={500} />
              <button className="btn small" disabled={!text.trim()}>
                {tr('Relight')}
              </button>
            </span>
          </form>
        </>
      )}
    </div>
  )
}

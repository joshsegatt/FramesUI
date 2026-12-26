// Expandir, Trocar a luz e Fundo novo: os menus com o formato novo, a luz ou o fundo, e o download do FLUX.2 Klein na primeira vez
// (o mesmo do Editar).
import { Aperture, FrameCorners, SunHorizon } from '@phosphor-icons/react'
import { useState, type CSSProperties } from 'react'
import { gbs } from './fit'
import { Download } from './cue/Download'
import { downloadText, halted } from '../engine/speed.mjs'
import { EXPAND_ANCHORS, EXPAND_FORMATS, expandPlan, sameShape } from '../engine/expand.mjs'
import { LIGHT_FROM, LIGHT_NAMES } from '../engine/relight.mjs'
import { editPlan, shrinks } from '../engine/edit.mjs'
import { BACKDROP_COLORS } from '../engine/backdrop.mjs'
import { msg, num, tr } from '../i18n.mjs'
import type { Backdrop, Downloading, EditInfo, ExpandAnchor, ExpandFormat, Light, LightFrom } from './frames.d.ts'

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
        <Download label={tr('Downloading {0}', info.title)} text={downloadText(download)} pct={download.pct} waiting={halted(download)} onCancel={onCancelDownload} />
      ) : (
        <button className="btn small" onClick={onDownload}>
          {tr('Download {0}', gbs(info.toGet))}
        </button>
      )}
    </>
  )
}

// Nomes da grade de onde a original fica, na ordem em que a grade aparece (3 por linha).
const ANCHOR_NAMES: Record<ExpandAnchor, string> = {
  'top-left': msg('Top left'),
  top: msg('Top'),
  'top-right': msg('Top right'),
  left: msg('Left'),
  center: msg('Center'),
  right: msg('Right'),
  'bottom-left': msg('Bottom left'),
  bottom: msg('Bottom'),
  'bottom-right': msg('Bottom right'),
}
const GRID = Object.keys(ANCHOR_NAMES) as ExpandAnchor[]
const FROM_NAMES: Record<LightFrom, string> = { left: msg('From the left'), right: msg('From the right'), top: msg('From above'), front: msg('From the front'), behind: msg('From behind') }

export function ExpandMenu({ width, height, onPick, ...common }: Common & { width: number; height: number; onPick: (format: ExpandFormat, text: string, anchor: ExpandAnchor) => void }) {
  const [text, setText] = useState('')
  const [anchor, setAnchor] = useState<ExpandAnchor>('center')
  // O formato que já é o da imagem sai da lista: "mais espaço" faz o mesmo.
  const formats = EXPAND_FORMATS.filter(f => f === 'more' || !sameShape(width, height, f))
  // Nem todo formato reduz a original: a 16:9 comum só encolhe nos formatos em pé.
  const small = (f: ExpandFormat) => shrinks(width, height, expandPlan(width, height, f, anchor).box)
  return (
    <div className="menu retouch" id={common.id} popover="auto">
      {common.info.missing > 0 ? (
        <NeedsKlein {...common} />
      ) : (
        <>
          <p>{formats.some(small) ? tr('More scene around the image. In the sizes marked with ↓, the original is scaled down to fit.') : tr('More scene around the image. The original stays as it is.')}</p>
          <label className="retouch-text">
            <span>{tr('In the new area (optional)')}</span>
            <input value={text} onChange={e => setText(e.target.value)} placeholder={tr('e.g. a small village on the left')} maxLength={1000} />
          </label>
          {/* Onde a original fica na tela nova: no meio, numa borda ou num canto; a cena nova cresce para o outro lado. */}
          <div className="retouch-anchor">
            <span>{tr('Where the original goes')}</span>
            <div className="anchor-grid" role="radiogroup" aria-label={tr('Where the original goes')}>
              {GRID.filter(a => EXPAND_ANCHORS.includes(a)).map(a => (
                <button key={a} role="radio" aria-checked={anchor === a} aria-label={tr(ANCHOR_NAMES[a])} title={tr(ANCHOR_NAMES[a])} onClick={() => setAnchor(a)}>
                  <i aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
          <div className="retouch-grid">
            {formats.map(f => {
              const plan = expandPlan(width, height, f, anchor)
              return (
                <button
                  key={f}
                  onClick={e => {
                    close(e.currentTarget)
                    onPick(f, text.trim(), anchor)
                  }}
                >
                  <i className="shape" style={{ aspectRatio: `${plan.width} / ${plan.height}` }} aria-hidden="true" />
                  <b>{tr(FORMAT_NAMES[f])}</b>
                  {`${small(f) ? '↓ ' : ''}${plan.width}×${plan.height}`}
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

export function RelightMenu({ width, height, onPick, ...common }: Common & { width: number; height: number; onPick: (light: Light | null, text: string, from: LightFrom | null) => void }) {
  const [text, setText] = useState('')
  const [from, setFrom] = useState<LightFrom | null>(null)
  const plan = editPlan(width, height, null)
  return (
    <div className="menu retouch" id={common.id} popover="auto">
      {common.info.missing > 0 ? (
        <NeedsKlein {...common} />
      ) : (
        <>
          <p>
            {tr('The same image with other lighting.')}
            {shrinks(width, height, plan) && <> {tr('It comes out at {0}, smaller than this one ({1}).', `${plan.width}×${plan.height}`, `${width}×${height}`)}</>}
          </p>
          {/* De onde vem a luz (opcional): clicar de novo tira. */}
          <div className="retouch-from" role="group" aria-label={tr('Where the light comes from')}>
            {LIGHT_FROM.map(f => (
              <button key={f} className="btn small" aria-pressed={from === f} onClick={() => setFrom(now => (now === f ? null : f))}>
                {tr(FROM_NAMES[f])}
              </button>
            ))}
          </div>
          <div className="retouch-grid">
            {LIGHT_NAMES.map(l => (
              <button
                key={l}
                data-light={l}
                onClick={e => {
                  close(e.currentTarget)
                  onPick(l, '', from)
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
              onPick(null, text.trim(), from)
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

/** Estender um vídeo: o que acontece depois e quantos segundos a mais. */
export function ExtendMenu({ onPick }: { onPick: (prompt: string, seconds: number) => void }) {
  const [text, setText] = useState('')
  const [seconds, setSeconds] = useState(3)
  return (
    <div className="menu retouch" id="extend" popover="auto">
      <p>{tr('The video continues from its last frame, and both come out as one new video. The original stays.')}</p>
      <form
        className="retouch-text"
        onSubmit={e => {
          e.preventDefault()
          if (!text.trim()) return
          close(e.currentTarget)
          onPick(text.trim(), seconds)
        }}
      >
        <span>{tr('What happens next')}</span>
        <input value={text} onChange={e => setText(e.target.value)} placeholder={tr('e.g. she turns and walks away')} aria-label={tr('What happens next')} maxLength={1000} />
        <div className="retouch-from" role="group" aria-label={tr('Seconds to add')}>
          {[2, 3, 4, 5].map(s => (
            <button key={s} type="button" className="btn small" aria-pressed={seconds === s} onClick={() => setSeconds(s)}>
              {`+${tr('{0} s', num(s))}`}
            </button>
          ))}
        </div>
        <button className="btn small" disabled={!text.trim()}>
          {tr('Extend')}
        </button>
      </form>
    </div>
  )
}

/**
 * Fundo novo para um recorte: uma cor (as prontas ou qualquer outra), a foto desfocada, ou um lugar descrito (este usa o Klein do
 * Editar; sem ele no PC, só cor e desfoque).
 */
export function BackdropMenu({ id, klein, onPick }: { id: string; klein: EditInfo | null; onPick: (kind: Backdrop, value: string) => void }) {
  const [text, setText] = useState('')
  const [color, setColor] = useState('#ffffff')
  const scene = !!klein && klein.missing === 0
  return (
    <div className="menu retouch backdrop" id={id} popover="auto">
      <p>{tr('A new background behind the cutout. The subject stays exactly as it is.')}</p>
      <div className="backdrop-colors" role="group" aria-label={tr('Color')}>
        {BACKDROP_COLORS.map(c => (
          <button
            key={c}
            style={{ '--c': c } as CSSProperties}
            aria-label={tr('Color {0}', c)}
            title={c}
            onClick={e => {
              close(e.currentTarget)
              onPick('color', c)
            }}
          />
        ))}
        <label className="backdrop-pick" title={tr('Another color')}>
          <input type="color" value={color} onChange={e => setColor(e.target.value)} aria-label={tr('Another color')} />
        </label>
        <button
          className="btn small"
          onClick={e => {
            close(e.currentTarget)
            onPick('color', color)
          }}
        >
          {tr('Use this color')}
        </button>
      </div>
      <button
        className="btn small backdrop-blur"
        onClick={e => {
          close(e.currentTarget)
          onPick('blur', '')
        }}
      >
        <Aperture size={15} weight="duotone" aria-hidden="true" />
        {tr('Blur the original background')}
      </button>
      <form
        className="retouch-text"
        onSubmit={e => {
          e.preventDefault()
          if (!text.trim() || !scene) return
          close(e.currentTarget)
          onPick('scene', text.trim())
        }}
      >
        <span>{tr('Or describe a place')}</span>
        <span className="retouch-row">
          <input value={text} onChange={e => setText(e.target.value)} placeholder={tr('e.g. on a marble counter by a sunny window')} maxLength={500} disabled={!scene} />
          <button className="btn small" disabled={!text.trim() || !scene}>
            {tr('Create')}
          </button>
        </span>
        {!scene && <small>{tr('Describing a place uses {0}, the model of Edit.', klein?.title ?? 'FLUX.2 Klein')}</small>}
      </form>
    </div>
  )
}

// O que sai junto com o filme pronto: o desenho das legendas, escolhido vendo no quadro do filme, o arquivo de legendas (.srt), a capa e a pasta para um editor.
import { useEffect, useRef, useState } from 'react'
import { ArrowsOutSimpleIcon, ClosedCaptioningIcon, FilmStripIcon, FolderOpenIcon, ImageIcon } from '@phosphor-icons/react'
import { captionChunks, coverShot, wordsIn } from '../engine/montage.mjs'
import { msg, num, tr } from '../i18n.mjs'
import { drawCaption } from './captions'
import { CJK } from './carousel/layout'
import { cover, drawSlide, fontsReady, loadBitmap, slideBytes, type SlideArt } from './carousel/render'
import type { CaptionStyle, Entry, FilmDoc } from './frames.d.ts'
import { message } from './message'
import { Picker } from './StudioKit'

const STYLES: Record<CaptionStyle, string> = { outline: msg('Outline'), box: msg('Dark box'), yellow: msg('Yellow'), word: msg('Word by word') }

/** A faixa do quadro onde a legenda fica, com ela desenhada como sai no filme. */
function CaptionSample({ style, picture, words, tall }: { style: CaptionStyle; picture?: string; words: string; tall: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let live = true
    void (async () => {
      const [img] = await Promise.all([picture ? loadBitmap(picture) : null, fontsReady()])
      const g = ref.current?.getContext('2d')
      if (!live || !g) return
      const { width, height } = g.canvas
      const h = Math.round(width * (tall ? 16 / 9 : 9 / 16))
      const text = new OffscreenCanvas(width, h)
      const line = captionChunks(words)[0] ?? words
      drawCaption(text.getContext('2d')!, line, width, h, style)
      g.fillStyle = '#26262b'
      g.fillRect(0, 0, width, height)
      g.save()
      g.translate(0, Math.max(height - h, Math.round(height / 2 - h * (tall ? 0.74 : 0.86))))
      if (img) cover(g, img, width, h)
      g.drawImage(text, 0, 0)
      if (style === 'word') {
        drawCaption(text.getContext('2d')!, line, width, h, style, Math.min(1, wordsIn(line).words.length - 1))
        g.drawImage(text, 0, 0)
      }
      g.restore()
    })()
    return () => {
      live = false
    }
  }, [style, picture, words, tall])
  return <canvas ref={ref} width={360} height={150} aria-hidden="true" />
}

/** O desenho das legendas. */
export function CaptionStyles({ value, onPick, disabled, picture, words, tall }: { tall: boolean; value: CaptionStyle; onPick: (s: CaptionStyle) => void; disabled?: boolean; picture?: string; words: string }) {
  return (
    <div className="caption-styles" role="group" aria-label={tr('Caption style')}>
      {(Object.keys(STYLES) as CaptionStyle[]).map(s => (
        <button key={s} type="button" aria-pressed={value === s} disabled={disabled} onClick={() => onPick(s)}>
          <CaptionSample style={s} picture={picture} words={words} tall={tall} />
          <span>{tr(STYLES[s])}</span>
        </button>
      ))}
    </div>
  )
}

/** A capa: um quadro do storyboard com o título por cima, desenhado como a capa do Carrossel. A Anton só tem letras latinas. */
const coverArt = (image: ImageBitmap, title: string, tall: boolean): SlideArt => ({
  role: tall ? 'cover' : 'point',
  headline: title.replaceAll('*', ''),
  place: 'bottom',
  image,
  cover: null,
  font: CJK.test(title) || /[\u0400-\u04ff]/.test(title) ? 'geist' : 'bold',
  handle: '',
  whole: true,
})

/** Guardar as legendas, a capa e a pasta para um editor de vídeo ao lado do filme. */
export function FilmFiles({ doc, entry, src, onError, onOpen }: { doc: FilmDoc; entry: Entry | undefined; src: (file: string | null | undefined) => string | null; onError: (m: string) => void; onOpen: (e: Entry) => void }) {
  const [open, setOpen] = useState(false)
  const [shot, setShot] = useState<number | null>(null)
  const [title, setTitle] = useState(doc.plan.title)
  const [saved, setSaved] = useState('')
  const [busy, setBusy] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const frames = doc.frames.map(f => src(f))
  const best = coverShot(doc.plan, frames)
  const at = shot !== null && frames[shot] ? shot : best
  const picture = frames[at]
  const tall = doc.format === '9:16'
  const [w, h] = tall ? [1080, 1920] : [1920, 1080]
  useEffect(() => {
    if (!open || !picture) return
    let live = true
    void Promise.all([loadBitmap(picture), fontsReady()]).then(([img]) => {
      const g = canvas.current?.getContext('2d')
      if (live && img && g) drawSlide(g, coverArt(img, title, tall), w, h)
    })
    return () => {
      live = false
    }
  }, [open, picture, title, tall, w, h])
  if (!entry) return null
  async function save(kind: 'captions' | 'cover' | 'project') {
    setBusy(true)
    setSaved('')
    try {
      const img = kind === 'cover' && picture ? await loadBitmap(picture) : null
      if (kind === 'cover' && !img) throw new Error(tr('That image is no longer in the history.'))
      const to = await window.api.filmFile({ film: entry!.file, kind, ...(img ? { image: await slideBytes(coverArt(img, title, tall), w, h) } : {}) })
      setSaved(to.split(/[\\/]/).pop() ?? '')
      setOpen(false)
    } catch (e) {
      setOpen(false)
      onError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="film-files">
      <div className="desk-actions">
        {best >= 0 && (
          <button className="btn small" onClick={() => setOpen(true)} disabled={busy}>
            <ImageIcon size={14} />
            {tr('Make the cover')}
          </button>
        )}
        {!!entry.captions?.length && (
          <button className="btn small" onClick={() => void save('captions')} disabled={busy} title={tr('For YouTube and video editors')}>
            <ClosedCaptioningIcon size={14} />
            {tr('Save captions (.srt)')}
          </button>
        )}
        {entry.timeline && (
          <button className="btn small" onClick={() => void save('project')} disabled={busy} title={tr('A folder with every shot, the finished film and a timeline with the cuts, for Premiere Pro or DaVinci Resolve. Zooms and effects stay only in the finished film.')} data-project>
            <FilmStripIcon size={14} />
            {tr('Save for a video editor')}
          </button>
        )}
        <button className="btn small" onClick={() => void window.api.reveal(entry.file).catch(e => onError(message(e)))}>
          <FolderOpenIcon size={14} />
          {tr('Show in folder')}
        </button>
        <button className="btn small" onClick={() => onOpen(entry)} title={tr('Open the film to make it larger, up to 4K')}>
          <ArrowsOutSimpleIcon size={14} />
          {tr('Upscale')}
        </button>
      </div>
      <small role="status">{saved && tr('Saved next to the film: {0}', saved)}</small>
      {best >= 0 && (
        <Picker open={open} onClose={() => setOpen(false)} title={tr('Cover')} about={tr('The strongest shot comes first. Pick another one, and change or clear the title.')} className="film-cover">
          <div className="film-cover-body">
            <canvas ref={canvas} width={w} height={h} role="img" aria-label={tr('Cover')} data-format={doc.format} />
            <div className="film-cover-side">
              <label className="field">
                <span>{tr('Title')}</span>
                <input type="text" value={title} onChange={e => setTitle(e.target.value)} maxLength={80} />
              </label>
              <div className="film-cover-shots" role="group" aria-label={tr('Shots')}>
                {frames.map((f, i) =>
                  f ? (
                    <button key={i} className="desk-take" aria-pressed={i === at} onClick={() => setShot(i)} aria-label={tr('Shot {0}', num(i + 1))}>
                      <img src={f} alt="" />
                    </button>
                  ) : null,
                )}
              </div>
              <button className="btn primary" onClick={() => void save('cover')} disabled={busy}>
                {tr('Save the cover')}
              </button>
            </div>
          </div>
        </Picker>
      )}
    </div>
  )
}

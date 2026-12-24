// Lote: a mesma ferramenta em todas as imagens de uma pasta (src/engine/batch.mjs). O trabalho mora no processo principal: sair da
// página não para nada, e voltar mostra onde ele está. Todo número vem da pasta ou do que já ficou pronto.
import { CheckIcon, FolderOpenIcon, WarningIcon } from '@phosphor-icons/react'
import { useEffect, useState, type CSSProperties } from 'react'
import { downloadText } from '../engine/speed.mjs'
import { msg, num, tr, trn } from '../i18n.mjs'
import type { BatchFolder, BatchView, BatchWork, Downloading, EditInfo, ToolInfo, UpscaleInfo } from './frames'
import { size } from './fit'
import { Hero, Reel } from './Stage'
import cliff from './assets/vitrine/falesia.jpg'
import jelly from './assets/vitrine/medusa.jpg'
import perfume from './assets/vitrine/perfume.jpg'
import road from './assets/vitrine/estrada.jpg'
import silk from './assets/vitrine/seda.jpg'

// Fotos feitas no próprio app (origem em assets/vitrine): uma pasta de imagens, aberta em leque.
const REEL = [cliff, silk, perfume, road, jelly].map(image => ({ image }))

const message = (err: unknown) => String(err instanceof Error ? err.message : err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
const TOOLS = [
  { tool: 'upscale', label: msg('Upscale') },
  { tool: 'cutout', label: msg('Remove background') },
  { tool: 'edit', label: msg('Edit') },
] as const

/** "faltam 12 min", pelo tempo medido das últimas imagens. */
function timeLeft(b: BatchView) {
  if (b.each === null) return ''
  const minutes = Math.ceil((b.each * (b.total - b.done - b.failedCount)) / 60)
  return minutes < 60 ? tr('{0} min left', Math.max(1, minutes)) : tr('{0} h {1} min left', Math.floor(minutes / 60), minutes % 60)
}
const workName = (w: BatchWork) => (w.tool === 'upscale' ? `${tr('Upscale')} ${w.factor}x` : w.tool === 'cutout' ? tr('Remove background') : tr('Edit'))

interface Props {
  upscaler: UpscaleInfo | null
  cutter: ToolInfo | null
  editor: EditInfo | null
  downloads: Record<string, Downloading>
}

export function Batch({ upscaler, cutter, editor, downloads }: Props) {
  const [batch, setBatch] = useState<BatchView | null>(null)
  const [ready, setReady] = useState(false)
  const [folder, setFolder] = useState<BatchFolder | null>(null)
  const [picking, setPicking] = useState(false)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const [tool, setTool] = useState<BatchWork['tool']>('upscale')
  const [factor, setFactor] = useState<2 | 4>(2)
  const [by, setBy] = useState<'seedvr2' | 'gan' | null>(null)
  const [text, setText] = useState('')

  useEffect(() => {
    let live = true
    const off = window.api.onBatch(b => {
      setBatch(b)
      if (b) setStarting(false)
    })
    window.api.batchState().then(
      b => live && (setBatch(b), setReady(true)),
      err => live && (setError(message(err)), setReady(true)),
    )
    return () => {
      live = false
      off()
    }
  }, [])

  const engine = upscaler?.gan ? (by ?? (upscaler.light ? 'gan' : 'seedvr2')) : 'seedvr2'
  const info = tool === 'upscale' ? (engine === 'gan' && upscaler?.gan ? upscaler.gan : upscaler) : tool === 'cutout' ? cutter : editor
  const toGet = info && (tool === 'edit' ? editor!.toGet : info.size)
  const download = info ? downloads[info.template] : undefined
  useEffect(
    () =>
      window.api.onDownload(ev => {
        if ('error' in ev && ev.template === info?.template) setError(ev.error)
      }),
    [info?.template],
  )

  const pick = async () => {
    setPicking(true)
    setError('')
    try {
      const f = await window.api.batchPick()
      if (f) setFolder(f)
    } catch (err) {
      setError(message(err))
    } finally {
      setPicking(false)
    }
  }
  const run = async (job: () => Promise<BatchView | null>) => {
    setStarting(true)
    setError('')
    try {
      setBatch(await job())
      setFolder(null)
    } catch (err) {
      setError(message(err))
    } finally {
      setStarting(false)
    }
  }
  const quick = (job: () => Promise<unknown>) => {
    setError('')
    job().catch(err => setError(message(err)))
  }

  const fit = folder ? folder.fit[tool === 'upscale' ? (`upscale${factor}` as const) : tool] : 0
  const share = batch ? (batch.done + batch.failedCount) / Math.max(1, batch.total) : 0
  return (
    <div className="page stage-page batch" data-batch-page>
      <div className="studio-stage">
      {ready && !batch && !folder && <Reel scenes={REEL} still />}
      <Hero name={tr('Batch')} title={tr('A whole folder at once')}>
        {tr('One tool on every image of a folder. The originals stay as they are, and the results go to a new folder, not to the History.')}
      </Hero>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {batch && (
        <section className="studio-composer batch-card" data-batch-state={batch.state} aria-label={tr('Batch')}>
          <div className="batch-now">
            <div className="batch-pic">{batch.last?.src && <img src={batch.last.src} alt={tr('Last image ready: {0}', batch.last.name)} data-cutout={batch.work.tool === 'cutout' || undefined} />}</div>
            <div className="batch-what">
              <h2>
                {batch.folder} · {workName(batch.work)}
              </h2>
              {batch.work.text && <p className="muted">{batch.work.text}</p>}
              <p className="batch-count" role="status">
                {batch.state === 'done' && <CheckIcon size={16} weight="bold" aria-hidden="true" />}
                {tr('{0} of {1} images ready', num(batch.done), num(batch.total))}
                {batch.failedCount > 0 && ` · ${trn(batch.failedCount, '{0} failed', '{0} failed')}`}
                {batch.state === 'running' && !batch.stopping && timeLeft(batch) && ` · ${timeLeft(batch)}`}
              </p>
              <div className="batch-bar" role="progressbar" aria-label={tr('Batch')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(share * 100)}>
                <i style={{ width: `${share * 100}%` }} />
              </div>
              {batch.state === 'running' && (
                <p className="batch-file">
                  <span className="spinner" aria-hidden="true" />
                  <span>{batch.stopping ? tr('Stopping…') : batch.now}</span>
                </p>
              )}
              {batch.state === 'stopped' && <p className="batch-file">{batch.why || tr('Stopped. What is ready stays in the folder.')}</p>}
            </div>
          </div>
          {batch.failed.length > 0 && (
            <details className="batch-failed">
              <summary>
                <WarningIcon size={16} aria-hidden="true" />
                {trn(batch.failedCount, '{0} image failed', '{0} images failed')}
              </summary>
              <ul>
                {batch.failed.map(f => (
                  <li key={f.name}>
                    <b>{f.name}</b>
                    <span>{f.error}</span>
                  </li>
                ))}
              </ul>
              {batch.failedCount > batch.failed.length && <p className="muted">{tr('Showing the first {0}.', num(batch.failed.length))}</p>}
            </details>
          )}
          <footer>
            {batch.state === 'running' ? (
              <button className="btn" onClick={() => quick(window.api.batchStop)} disabled={batch.stopping} data-batch-stop>
                {tr('Stop')}
              </button>
            ) : (
              <>
                {batch.state === 'stopped' && (
                  <button className="btn primary" onClick={() => void run(() => window.api.batchResume({}))} disabled={starting} aria-busy={starting || undefined} data-batch-resume>
                    {tr('Continue')}
                  </button>
                )}
                {batch.failedCount > 0 && (
                  <button className="btn" onClick={() => void run(() => window.api.batchResume({ failed: true }))} disabled={starting} data-batch-retry>
                    {tr('Try the failed ones again')}
                  </button>
                )}
              </>
            )}
            {batch.done > 0 && (
              <button className="btn" onClick={() => quick(window.api.batchOpen)} data-batch-open>
                <FolderOpenIcon size={16} aria-hidden="true" />
                {tr('Open folder')}
              </button>
            )}
            {batch.state !== 'running' && (
              <button className="btn" onClick={() => quick(window.api.batchClear)} disabled={starting} data-batch-new>
                {tr('New batch')}
              </button>
            )}
          </footer>
        </section>
      )}

      {ready && !batch && (
        <section className="studio-composer batch-card" aria-label={tr('New batch')}>
          <div className="batch-folder" data-empty={!folder || undefined}>
            <button className={folder ? 'btn' : 'btn primary'} onClick={() => void pick()} disabled={picking || starting} aria-busy={picking || undefined} data-batch-pick>
              {!folder && <FolderOpenIcon size={18} aria-hidden="true" />}
              {folder ? tr('Change folder') : tr('Choose folder')}
            </button>
            {folder ? (
              <div data-batch-folder>
                <h2>{folder.folder}</h2>
                <p className="muted">
                  {[
                    trn(folder.images, '{0} image', '{0} images'),
                    folder.others > 0 && trn(folder.others, '{0} file of another type left out', '{0} files of other types left out'),
                    folder.broken > 0 && trn(folder.broken, '{0} image that does not open or is over 100 MB', '{0} images that do not open or are over 100 MB'),
                    folder.more > 0 && trn(folder.more, '{0} past the limit of 2,000', '{0} past the limit of 2,000'),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            ) : (
              <p className="muted">{tr('PNG, JPG and WEBP images. Folders inside it are not read.')}</p>
            )}
          </div>
          {folder && folder.thumbs.length > 0 && (
            <div className="batch-thumbs" aria-hidden="true">
              {folder.thumbs.map((t, i) => (
                <img key={i} src={t} alt="" />
              ))}
            </div>
          )}
          {folder && folder.images > 0 && (
            <>
              <div className="batch-options">
              <div className="tabs slide batch-tools" role="group" aria-label={tr('Tool')} style={{ '--i': TOOLS.findIndex(t => t.tool === tool), '--n': TOOLS.length } as CSSProperties}>
                {TOOLS.map(t => (
                  <button key={t.tool} aria-pressed={tool === t.tool} onClick={() => setTool(t.tool)} data-tool={t.tool}>
                    {tr(t.label)}
                  </button>
                ))}
              </div>
              {tool === 'upscale' && (
                <>
                  <div className="tabs slide" role="group" aria-label={tr('Size')} style={{ '--i': factor === 2 ? 0 : 1, '--n': 2 } as CSSProperties}>
                    {([2, 4] as const).map(f => (
                      <button key={f} aria-pressed={factor === f} onClick={() => setFactor(f)} data-factor={f}>
                        {f}x
                      </button>
                    ))}
                  </div>
                  {upscaler?.gan && (
                    <div className="tabs slide" role="group" aria-label={tr('Upscale model')} style={{ '--i': engine === 'seedvr2' ? 0 : 1, '--n': 2 } as CSSProperties}>
                      <button aria-pressed={engine === 'seedvr2'} onClick={() => setBy('seedvr2')} title={tr('SeedVR2: recreates detail. Best quality.')}>
                        {tr('More detail')}
                      </button>
                      <button aria-pressed={engine === 'gan'} onClick={() => setBy('gan')} title={tr('Real-ESRGAN: sharp and fast, on any card.')} data-engine="gan">
                        {tr('Fast')}
                      </button>
                    </div>
                  )}
                </>
              )}
              </div>
              {tool === 'edit' && (
                <label className="field">
                  <span>{tr('What to change in every image')}</span>
                  <textarea rows={2} maxLength={5000} value={text} onChange={e => setText(e.target.value)} placeholder={tr('Example: put the product on a plain light gray background')} />
                </label>
              )}
              {fit < folder.images && (
                <p className="batch-note" data-batch-large>
                  <WarningIcon size={18} aria-hidden="true" />
                  {trn(folder.images - fit, '{0} image is too large for this choice and stays out.', '{0} images are too large for this choice and stay out.')}
                </p>
              )}
              <footer>
                {!info ? (
                  <p className="muted">{tr('This tool did not come with the installed engine.')}</p>
                ) : info.missing > 0 ? (
                  download ? (
                    <div className="dl" role="progressbar" aria-label={tr('Downloading {0}', workName({ tool, factor }))} aria-valuemin={0} aria-valuemax={100} aria-valuenow={download.pct}>
                      <span>{downloadText(download)}</span>
                      <i style={{ width: `${download.pct}%` }} />
                      <button className="btn small" onClick={() => void window.api.cancelDownload(info.template)}>
                        {tr('Cancel')}
                      </button>
                    </div>
                  ) : (
                    <button className="btn" onClick={() => quick(() => window.api.download(info.template, true))} data-batch-download>
                      {tr('Download the model · {0}', size(toGet ?? 0))}
                    </button>
                  )
                ) : (
                  <button className="btn primary" disabled={!fit || starting || picking || (tool === 'edit' && !text.trim())} aria-busy={starting || undefined} onClick={() => void run(() => window.api.batchStart({ tool, ...(tool === 'upscale' ? { factor, engine } : {}), ...(tool === 'edit' ? { text: text.trim() } : {}) }))} data-batch-start>
                    {trn(fit, 'Start with {0} image', 'Start with {0} images')}
                  </button>
                )}
              </footer>
            </>
          )}
        </section>
      )}
      </div>
    </div>
  )
}

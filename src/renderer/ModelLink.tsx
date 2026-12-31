// Página Modelos: baixar um modelo pelo link do Hugging Face ou do Civitai (src/engine/link.mjs). Primeiro mostra o que há na
// página e no arquivo; nada baixa antes do clique. O que o site não diz não aparece.
import { ArrowSquareOutIcon, CheckIcon, LinkIcon, LockSimpleIcon, WarningIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { gbs, size } from './fit'
import { downloadText } from '../engine/speed.mjs'
import { msg, num, tr } from '../i18n.mjs'
import type { DownloadEvent, ModelLink } from './frames'
import { message } from './message'

const LINK = 'link:'
// O tipo do arquivo em palavras, com a pasta, e onde ele aparece no app depois de baixado.
const TYPES: { folder: string; label: string; use: string }[] = [
  { folder: 'checkpoints', label: msg('Complete model (checkpoint)'), use: msg('It appears in the model list of the Image tab.') },
  { folder: 'diffusion_models', label: msg('Image or video model without the other parts'), use: msg('Use it in the Workflow tab, or in the template that asks for this file.') },
  { folder: 'loras', label: 'LoRA', use: msg('It appears under LoRAs, in the Advanced settings of the Image and Video tabs.') },
  { folder: 'text_encoders', label: msg('Text encoder'), use: '' },
  { folder: 'vae', label: 'VAE', use: '' },
  { folder: 'controlnet', label: 'ControlNet', use: '' },
  { folder: 'upscale_models', label: msg('Upscaling model'), use: '' },
  { folder: 'embeddings', label: msg('Embedding (textual inversion)'), use: '' },
  { folder: 'clip_vision', label: msg('Vision encoder'), use: '' },
  { folder: 'model_patches', label: msg('Model patch'), use: '' },
  ...['latent_upscale_models', 'background_removal', 'detection', 'geometry_estimation', 'frame_interpolation', 'optical_flow'].map(folder => ({ folder, label: folder, use: '' })),
]
type Progress = Extract<DownloadEvent, { received: number }>

export function ModelLinkBox({ freeGb, incoming, onIncomingRead }: { freeGb: number | null; incoming: string; onIncomingRead: () => void }) {
  const [link, setLink] = useState('')
  const [info, setInfo] = useState<ModelLink | null>(null)
  /** O link que info descreve: o campo pode mudar depois. */
  const [asked, setAsked] = useState('')
  const [reading, setReading] = useState(false)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState<Record<string, Progress>>({})
  // Só a última leitura vale: a pessoa pode colar outro link ou trocar de arquivo antes da resposta.
  const turn = useRef(0)
  const latest = useRef({ asked: '', pick: '', folder: undefined as string | undefined })

  const read = async (from: string, pick?: string, folder?: string) => {
    const mine = ++turn.current
    setReading(true)
    setError('')
    try {
      const got = await window.api.readLink({ link: from, ...(pick ? { pick } : {}), ...(folder ? { folder } : {}) })
      if (mine !== turn.current) return
      latest.current = { asked: from, pick: got.file?.id ?? '', folder }
      setAsked(from)
      setInfo(got)
    } catch (err) {
      if (mine === turn.current) setError(message(err))
    } finally {
      if (mine === turn.current) setReading(false)
    }
  }

  useEffect(
    () =>
      window.api.onDownload(ev => {
        if (!ev.template.startsWith(LINK)) return
        if ('received' in ev) return setProgress(p => ({ ...p, [ev.template]: ev }))
        setProgress(({ [ev.template]: _, ...rest }) => rest)
        if ('error' in ev) return setError(ev.error)
        // Terminou: o cartão aberto passa a dizer que o arquivo está no PC.
        const now = latest.current
        if (now.asked && now.pick) read(now.asked, now.pick, now.folder)
      }),
    [],
  )
  useEffect(() => () => void turn.current++, [])

  const look = (at: string) => {
    setInfo(null)
    latest.current = { asked: '', pick: '', folder: undefined }
    read(at)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (link.trim()) look(link.trim())
  }
  // Veio de um botão "Abrir no FramesUI" de um site: já no campo e lido, uma vez. Baixar continua sendo o clique da pessoa.
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!incoming) return
    setLink(incoming)
    look(incoming)
    box.current?.scrollIntoView({ block: 'center' })
    onIncomingRead()
  }, [incoming])
  const file = info?.file ?? null
  const type = TYPES.find(t => t.folder === file?.folder)
  const running = file ? progress[`${LINK}${file.folder}/${file.name}`] : undefined
  // Só aviso: parte do arquivo pode já estar no disco de uma tentativa de antes, e quem confere de verdade é o download (fetchFile).
  const tooBig = file && !file.installed && freeGb !== null && file.size / 2 ** 30 > freeGb
  const download = async () => {
    if (!file) return
    setStarting(true)
    setError('')
    try {
      await window.api.linkDownload({ link: asked, pick: file.id, ...(file.folder ? { folder: file.folder } : {}) })
    } catch (err) {
      setError(message(err))
    } finally {
      setStarting(false)
    }
  }
  const facts = info
    ? ([
        [tr('Size'), file?.size ? size(file.size) : ''],
        [tr('Made for'), info.base],
        [tr('License'), info.license],
        [tr('Selling the images'), info.sells === null ? '' : info.sells ? tr('Allowed by the author') : tr('Not allowed by the author')],
        [tr('Activation words'), file ? info.words.join(' · ') : ''],
        [tr('Saved as'), file ? file.name : ''],
      ] as const).filter(f => f[1])
    : []

  return (
    <section className="model-link" ref={box} aria-label={tr('Add a model by link')} data-model-link>
      <form onSubmit={submit}>
        <LinkIcon size={20} aria-hidden="true" />
        <div>
          <b id="model-link-title">{tr('Add a model by link')}</b>
        </div>
        <input className="tpl-search" type="text" inputMode="url" spellCheck={false} maxLength={1000} value={link} onChange={e => setLink(e.target.value)} aria-labelledby="model-link-title" placeholder={tr('Paste the link of a model page or file on Hugging Face or Civitai.')} title={tr('Paste the link of a model page or file on Hugging Face or Civitai.')} />
        <button className="btn" type="submit" disabled={!link.trim() || reading} aria-busy={(reading && !info) || undefined}>
          {tr('Look at the link')}
        </button>
      </form>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {Object.values(progress).map(p => {
        const pct = p.total ? Math.floor((p.received / p.total) * 100) : 0
        return (
          <div className="model-link-run" key={p.template}>
            <b>{p.file}</b>
            <div className="tpl-progress" role="progressbar" aria-label={tr('Downloading {0}', p.file)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
              {/* 100% com o download aberto: o arquivo inteiro está sendo conferido pelo sha256. */}
              <span>{p.total > 0 && p.received >= p.total ? tr('Checking the file…') : downloadText(p)}</span>
              <i style={{ width: `${pct}%` }} />
            </div>
            <button className="btn small" onClick={() => window.api.cancelDownload(p.template)} aria-label={tr('Cancel: {0}', p.file)}>
              {tr('Cancel')}
            </button>
          </div>
        )
      })}

      {info && (
        <div className="model-link-found" aria-busy={reading || undefined}>
          <header>
            <div>
              <b>{info.title}</b>
              <small>{[info.by, info.site].filter(Boolean).join(' · ')}</small>
            </div>
            <button className="btn small" onClick={() => window.api.linkOpen(info.page).catch(err => setError(message(err)))}>
              <ArrowSquareOutIcon size={16} />
              {tr('Open page')}
            </button>
          </header>
          {(info.files.length > 1 || file) && (
            <div className="model-link-pick">
              {info.files.length > 1 && (
                <label className="field">
                  <span>{tr('File')}</span>
                  <select value={file?.id ?? ''} disabled={reading} onChange={e => e.target.value && read(asked, e.target.value)} data-link-file>
                    {!file && <option value="">{tr('Choose a file ({0})', num(info.files.length))}</option>}
                    {info.files.map(f => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                        {f.size ? ` · ${size(f.size)}` : ''}
                      </option>
                    ))}
                  </select>
                  {info.more > 0 && <small>{tr('{0} more files did not fit in the list. Paste the link of the file itself.', num(info.more))}</small>}
                </label>
              )}
              {file && !file.locked && (
                <label className="field">
                  <span>{tr('Type')}</span>
                  <select value={file.folder ?? ''} disabled={reading || !!running} onChange={e => e.target.value && read(asked, file.id, e.target.value)} data-link-folder>
                    {!file.folder && <option value="">{tr('Choose the type')}</option>}
                    {TYPES.map(t => (
                      <option key={t.folder} value={t.folder}>
                        {tr(t.label)}
                      </option>
                    ))}
                  </select>
                  {file.folder ? type?.use && <small>{tr(type.use)}</small> : <small>{tr('Neither the file nor the site says what it is.')}</small>}
                </label>
              )}
            </div>
          )}
          {facts.length > 0 && (
            <dl>
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {file?.locked && (
            <p className="model-link-note" data-locked>
              <LockSimpleIcon size={18} aria-hidden="true" />
              {tr('{0} only gives this file to people signed in to its site. Download it in your browser and put it in the models folder.', info.site)}
            </p>
          )}
          {tooBig && (
            <p className="model-link-note" data-space>
              <WarningIcon size={18} aria-hidden="true" />
              {tr('It needs {0} and the drive has {1} GB free.', gbs(file.size), num(freeGb!))}
            </p>
          )}
          {file && !file.locked && (
            <footer>
              {file.installed ? (
                <span className="model-link-done">
                  <CheckIcon size={16} weight="bold" />
                  {tr('On this computer')}
                </span>
              ) : (
                <button className="btn primary" disabled={reading || starting || !!running || !file.folder} aria-busy={(starting && !running) || undefined} onClick={download}>
                  {file.size ? tr('Download · {0}', size(file.size)) : tr('Download')}
                </button>
              )}
            </footer>
          )}
        </div>
      )}
    </section>
  )
}

// Modelos pagos: os dos fabricantes, na conta da própria pessoa no OpenRouter (src/engine/cloud.mjs). A chave nunca chega aqui: a
// página só sabe se há conta ligada. O que sai do PC e o preço ficam à vista antes de cada clique.
import { CloudIcon, KeyIcon, LockKeyIcon, PlusIcon, XIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { costOf } from '../engine/cloudprice.mjs'
import { getLang, num, tr } from '../i18n.mjs'
import { FileButton } from './FileButton'
import { src } from './Gallery'
import { search } from './search'
import type { CloudAccount, CloudModel, CloudPrice, CloudState, Entry } from './frames'

const message = (err: unknown) => String(err instanceof Error ? err.message : err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
const usd = (n: number) => new Intl.NumberFormat(getLang(), { style: 'currency', currency: 'USD', currencyDisplay: 'code', minimumFractionDigits: 2, maximumFractionDigits: n < 0.1 ? 3 : 2 }).format(n)
const MAX_SIDE = 2048

/** A foto redesenhada em JPEG: menor, na posição certa e sem o que a câmera ou o app gravou no arquivo. */
async function clean(blob: Blob) {
  const pic = await createImageBitmap(blob)
  const k = Math.min(1, MAX_SIDE / Math.max(pic.width, pic.height))
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(pic.width * k)), Math.max(1, Math.round(pic.height * k)))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(pic, 0, 0, canvas.width, canvas.height)
  pic.close()
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer())
}

const work = {
  kind: 'image' as 'image' | 'video',
  model: { image: '', video: '' },
  prompt: '',
  ratio: '',
  size: '',
  count: 1,
  seconds: 5,
  photos: [] as { url: string; name: string; bytes: Uint8Array }[],
}

interface Props {
  history: Entry[]
  onResults: (entries: Entry[]) => void
  onOpen: (e: Entry) => void
  /** Aviso do app: o pedido pode falhar com a pessoa já em outra página. */
  onFail: (why: string) => void
}

export function CloudPage({ history, onResults, onOpen, onFail }: Props) {
  const [w, setW] = useState(() => ({ ...work }))
  const set = (p: Partial<typeof work>) => {
    Object.assign(work, p)
    setW({ ...work })
  }
  const [state, setState] = useState<CloudState | null>(null)
  const [models, setModels] = useState<CloudModel[]>([])
  const [account, setAccount] = useState<CloudAccount | null>(null)
  const [price, setPrice] = useState<{ id: string; price: CloudPrice; failed?: boolean } | null>(null)
  /** O pedido que acabou de sair: o botão espera ele aparecer, para um clique duplo não pagar duas vezes. */
  const [sending, setSending] = useState('')
  /** Quando saiu o último: dois cliques seguidos chegam antes de a tela redesenhar o botão desligado. */
  const last = useRef(0)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [picking, setPicking] = useState(false)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  const connected = !!state?.connected
  useEffect(() => {
    void window.api.cloudState().then(setState, err => setError(message(err)))
    return window.api.onCloud(ev => {
      if (!('error' in ev)) setState(ev)
    })
  }, [])
  const [noModels, setNoModels] = useState(false)
  const load = () => {
    setNoModels(false)
    setError('')
    void window.api.cloudModels().then(setModels, err => {
      setNoModels(true)
      setError(message(err))
    })
  }
  useEffect(() => {
    if (connected) load()
    else setAccount(null)
  }, [connected])
  // O gasto muda quando um pedido termina.
  const jobs = state?.jobs.length ?? 0
  useEffect(() => {
    if (connected) void window.api.cloudAccount().then(setAccount, err => setError(message(err)))
  }, [connected, jobs])

  const list = models.filter(m => m.kind === w.kind)
  const model = list.find(m => m.id === w.model[w.kind]) ?? list[0]
  useEffect(() => {
    if (!model) return
    let live = true
    void window.api.cloudPrice(model.id).then(p => live && setPrice({ id: model.id, price: p }), () => live && setPrice({ id: model.id, price: null, failed: true }))
    return () => {
      live = false
    }
  }, [model?.id])

  const ratio = model?.ratios.includes(w.ratio) ? w.ratio : (model?.ratios.find(r => r === (w.kind === 'video' ? '16:9' : '1:1')) ?? model?.ratios[0] ?? '')
  const size = model?.sizes.includes(w.size) ? w.size : (model?.sizes.find(s => /^(1K|720p)$/i.test(s)) ?? model?.sizes[0] ?? '')
  const seconds = model?.durations.length ? (model.durations.includes(w.seconds) ? w.seconds : model.durations.reduce((a, b) => (Math.abs(b - w.seconds) < Math.abs(a - w.seconds) ? b : a))) : 0
  const count = Math.min(w.count, model?.count ?? 1)
  const room = !model ? 0 : model.kind === 'video' ? (model.first || model.needsImage ? 1 : 0) : model.refs
  const photos = w.photos.slice(0, room)
  const known = price && price.id === model?.id
  const cost = known && (model.kind === 'image' || seconds) ? costOf(price.price, size, model.kind === 'image' ? count : seconds, photos.length) : null

  const act = async (job: () => Promise<unknown>) => {
    setError('')
    setBusy(true)
    try {
      await job()
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  const connect = () => window.api.cloudConnect().catch(err => setError(message(err)))
  const addPhoto = (file: File | undefined) =>
    file &&
    act(async () => {
      const bytes = await clean(file).catch(() => {
        throw new Error(tr('Use a PNG, JPG or WEBP image.'))
      })
      set({ photos: [...work.photos.slice(0, room - 1), { url: URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })), name: file.name, bytes }] })
    })
  const make = () => {
    if (Date.now() - last.current < 800) return
    last.current = Date.now()
    setError('')
    const run = crypto.randomUUID()
    setSending(run)
    const ask = { model: model!.id, prompt: w.prompt.trim(), ratio, size, count, seconds, photos: photos.map(p => p.bytes) }
    // O próximo pedido pode sair enquanto este corre.
    void window.api
      .cloudMake(run, ask)
      .then(made => made.length && onResults(made), err => message(err) !== tr('Generation canceled.') && onFail(message(err)))
      // Outro pedido pode ter saído enquanto este corria: a marca dele fica.
      .finally(() => setSending(s => (s === run ? '' : s)))
  }
  const waiting = !!sending && !state?.jobs.some(j => j.id === sending)
  const made = history.filter(e => e.tool === 'cloud').slice(0, 24)
  const found = search(list, query, m => `${m.name} ${m.id}`)

  return (
    <div className="page cloud" data-cloud={connected ? 'on' : 'off'}>
      <header>
        <h1>{tr('Paid models')}</h1>
        {connected && (
          <div className="cloud-account">
            {account && (
              <span data-cloud-spent>
                {tr('{0} this month', usd(account.month ?? 0))}
                {account.left !== null && ` · ${tr('{0} left in the limit', usd(account.left))}`}
              </span>
            )}
            <button className="btn small" onClick={() => void act(async () => setState(await window.api.cloudDisconnect()))} data-cloud-off>
              {tr('Disconnect')}
            </button>
          </div>
        )}
      </header>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!state ? null : !connected ? (
        <section className="cloud-card cloud-start">
          <CloudIcon size={36} aria-hidden="true" />
          <h2>{tr('Use the models of other companies with your own account')}</h2>
          <p>{tr('GPT Image, Gemini, FLUX, Seedream, Veo, Seedance and dozens more, through OpenRouter. You pay OpenRouter directly, at its prices. FramesUI charges nothing and stays free with the models on your computer.')}</p>
          <ul>
            <li>{tr('Here your text and photos leave this computer: they go to OpenRouter and to the company of the model you pick.')}</li>
            <li>{tr('Every request asks for providers that do not train on your data.')}</li>
            <li>{tr('The key stays on this computer, encrypted by the system. Outside agents and the command line cannot spend with it.')}</li>
          </ul>
          <div className="cloud-row">
            {state.connecting ? (
              <>
                <span className="spinner" role="status" aria-label={tr('Waiting for the browser')} />
                <span>{tr('Finish in the browser that opened.')}</span>
                <button className="btn small" onClick={() => void window.api.cloudStop()}>
                  {tr('Cancel')}
                </button>
              </>
            ) : (
              <button className="btn primary" onClick={() => void connect()} data-cloud-connect>
                {tr('Connect with OpenRouter')}
              </button>
            )}
          </div>
          <details>
            <summary>
              <KeyIcon size={16} aria-hidden="true" /> {tr('I already have a key')}
            </summary>
            <form
              className="cloud-row"
              onSubmit={ev => {
                ev.preventDefault()
                const value = key
                setKey('')
                void act(async () => setState(await window.api.cloudKey(value)))
              }}
            >
              <label className="field">
                <span>{tr('OpenRouter key')}</span>
                <input type="password" autoComplete="off" spellCheck={false} value={key} onChange={e => setKey(e.target.value)} data-cloud-key />
              </label>
              <button className="btn" disabled={!key.trim() || busy} aria-busy={busy || undefined}>
                {tr('Save key')}
              </button>
            </form>
          </details>
        </section>
      ) : (
        <div className="cloud-cols">
          <section className="cloud-card" aria-label={tr('Request')}>
            {!state.kept && <p className="muted">{tr('This system has no safe place to keep the key, so it is used only until you close FramesUI.')}</p>}
            <div className="tabs slide" role="group" aria-label={tr('What to make')} style={{ '--i': w.kind === 'image' ? 0 : 1, '--n': 2 } as CSSProperties}>
              {(['image', 'video'] as const).map(k => (
                <button key={k} aria-pressed={w.kind === k} onClick={() => (set({ kind: k }), setPicking(false), setQuery(''))} data-cloud-kind={k}>
                  {k === 'image' ? tr('Image') : tr('Video')}
                </button>
              ))}
            </div>
            {noModels && (
              <button className="btn small" onClick={load}>
                {tr('Try again')}
              </button>
            )}
            <div className="cloud-model" ref={box} onKeyDown={e => e.key === 'Escape' && setPicking(false)} onBlur={e => !box.current?.contains(e.relatedTarget) && setPicking(false)}>
              <button className="cloud-picked" aria-expanded={picking} onClick={() => setPicking(p => !p)} disabled={!model} data-cloud-model>
                <b>{model?.name ?? tr('Loading the models…')}</b>
                <small>{picking ? tr('Close') : tr('Change')}</small>
              </button>
              {picking && (
                <div className="cloud-list">
                  <input type="search" autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder={tr('Search the models')} aria-label={tr('Search the models')} />
                  <ul>
                    {found.map(m => (
                      <li key={m.id}>
                        <button aria-pressed={m.id === model?.id} onClick={() => (set({ model: { ...work.model, [w.kind]: m.id } }), setPicking(false), setQuery(''))} title={m.about}>
                          {m.name}
                        </button>
                      </li>
                    ))}
                    {!found.length && <li className="muted">{tr('No model with that name.')}</li>}
                  </ul>
                </div>
              )}
            </div>
            <label className="field">
              <span>{tr('Description')}</span>
              <textarea rows={5} maxLength={8000} value={w.prompt} onChange={e => set({ prompt: e.target.value })} data-cloud-prompt />
            </label>
            {room > 0 && (
              <div className="cloud-photos">
                <span>{w.kind === 'video' ? tr('First frame') : tr('Reference photos (optional)')}</span>
                <div className="cloud-row">
                  {photos.map((p, i) => (
                    <span key={p.url} className="cloud-photo">
                      <img src={p.url} alt={p.name} />
                      <button aria-label={tr('Remove {0}', p.name)} onClick={() => set({ photos: work.photos.filter((_, k) => k !== i) })}>
                        <XIcon size={12} weight="bold" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                  {photos.length < room && (
                    <FileButton className="btn small" onFile={f => void addPhoto(f)}>
                      <PlusIcon size={14} aria-hidden="true" />
                      {tr('Add photo')}
                    </FileButton>
                  )}
                </div>
              </div>
            )}
            <div className="cloud-row cloud-knobs">
              {!!model?.ratios.length && <Pick label={tr('Format')} value={ratio} options={model.ratios} onChange={v => set({ ratio: v })} />}
              {!!model?.sizes.length && <Pick label={tr('Resolution')} value={size} options={model.sizes} onChange={v => set({ size: v })} />}
              {!!model?.durations.length && <Pick label={tr('Duration')} value={String(seconds)} options={model.durations.map(String)} text={v => tr('{0}s', num(Number(v)))} onChange={v => set({ seconds: Number(v) })} />}
              {(model?.count ?? 1) > 1 && <Pick label={tr('Images')} value={String(count)} options={['1', '2', '3', '4'].slice(0, model!.count)} onChange={v => set({ count: Number(v) })} />}
            </div>
            <footer>
              <p className="cloud-price" data-cloud-price>
                {!known ? tr('Reading the price…') : price.failed ? tr('The price could not be read now. What it cost shows with the result.') : cost !== null ? (w.kind === 'image' ? tr('Up to {0}', usd(cost)) : tr('About {0}', usd(cost))) : tr('Charged by use: the exact price shows with the result.')}
              </p>
              <button className="btn primary" aria-busy={waiting || undefined} disabled={waiting || !known || !model || !w.prompt.trim() || (model.needsImage && !photos.length)} onClick={make} data-cloud-go>
                {w.kind === 'image' ? tr('Generate with this model') : tr('Make the video')}
              </button>
              <p className="muted cloud-leaves">
                <LockKeyIcon size={14} aria-hidden="true" />
                {photos.length ? tr('This text and these photos go to OpenRouter and to the company of the model.') : tr('This text goes to OpenRouter and to the company of the model.')}
              </p>
            </footer>
          </section>
          <section className="cloud-stage" aria-label={tr('Results')}>
            {state.jobs.map(j => (
              <div key={j.id} className="cloud-job" data-cloud-job={j.kind}>
                <p role="status">
                  {!j.paused && <span className="spinner" aria-hidden="true" />}
                  <b>{j.name}</b> <span>{j.paused ?? (j.pct !== null ? `${num(Math.round(j.pct))}%` : tr('Working at the provider'))}</span>
                </p>
                <p className="muted">{j.prompt}</p>
                {j.kind === 'image' ? (
                  <button className="btn small" onClick={() => void window.api.cloudCancel(j.id)} title={tr('The provider may still charge for a request that already started.')}>
                    {tr('Stop waiting')}
                  </button>
                ) : (
                  <small className="muted">{tr('Already accepted: you can close FramesUI, it comes when you open again.')}</small>
                )}
              </div>
            ))}
            {made.length ? (
              <ul className="cloud-made">
                {made.map(e => (
                  <li key={e.file}>
                    <button onClick={() => onOpen(e)} aria-label={e.prompt} data-cloud-made={e.file}>
                      {e.kind === 'video' ? <video src={src(e)} muted preload="metadata" /> : <img src={src(e)} alt="" loading="lazy" />}
                      <small>
                        {e.model}
                        {typeof e.cost === 'number' && ` · ${usd(e.cost)}`}
                      </small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              !state.jobs.length && (
                <div className="sound-empty">
                  <CloudIcon size={40} aria-hidden="true" />
                  <p>{tr('The results appear here and in the History, with what each one cost.')}</p>
                </div>
              )
            )}
          </section>
        </div>
      )}
    </div>
  )
}

function Pick({ label, value, options, text = v => v, onChange }: { label: string; value: string; options: string[]; text?: (v: string) => string; onChange: (v: string) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={e => onChange(e.target.value)} data-pick={label}>
        {options.map(o => (
          <option key={o} value={o}>
            {text(o)}
          </option>
        ))}
      </select>
    </label>
  )
}

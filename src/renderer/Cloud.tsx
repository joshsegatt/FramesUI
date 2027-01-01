// Modelos pagos: os dos fabricantes, na conta da própria pessoa no OpenRouter (src/engine/cloud.mjs). A chave nunca chega aqui: a
// página só sabe se há conta ligada. O que sai do PC e o preço ficam à vista antes de cada clique.
import { CaretDownIcon, CloudIcon, KeyIcon, LockKeyIcon, PaperPlaneTiltIcon, PlusIcon, ShieldCheckIcon, SparkleIcon, XIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { readyClip } from '../engine/clip.mjs'
import { costOf } from '../engine/cloudprice.mjs'
import { msg, num, tr } from '../i18n.mjs'
import { Consent } from './Consent'
import { FileButton } from './FileButton'
import { secs } from './fit'
import { src } from './Gallery'
import { clean, firstFrame, usd } from './cloudkit'
import { CloudSpending } from './CloudSpending'
import { MAKER_ICONS } from './makerIcons'
import { search } from './search'
import { Hero } from './Stage'
import type { CloudAccount, CloudModel, CloudPrice, CloudState, Entry } from './frames'
import { message } from './message'


// A marca de quem fez, pelo começo do nome no OpenRouter (openai/gpt-image-2). Sem marca na lista, o ícone comum.
const MAKERS: Record<string, string> = { openai: 'openai', google: 'google', 'black-forest-labs': 'bfl', bytedance: 'bytedance', 'bytedance-seed': 'bytedance', alibaba: 'alibaba', qwen: 'qwen', meta: 'meta', microsoft: 'microsoft', krea: 'krea', ideogram: 'ideogram', nvidia: 'nvidia', tencent: 'hunyuan', lightricks: 'lightricks' }
const makerIcon = (id = '') => MAKERS[id.split('/')[0]] ?? ''
const Mark = ({ icon, size = 18 }: { icon: string; size?: number }) =>
  MAKER_ICONS[icon] ? <i className="cloud-mark" style={{ '--mark': `url("${MAKER_ICONS[icon]}")`, width: size, height: size } as CSSProperties} aria-hidden="true" /> : <CloudIcon size={size} aria-hidden="true" />

const QUALITY: Record<string, string> = { low: msg('Low quality'), medium: msg('Medium quality'), high: msg('High quality'), xhigh: msg('Very high quality'), max: msg('Maximum quality') }

const work = {
  kind: 'image' as 'image' | 'video',
  /** O id, ou o nome quando vem do Histórico. */
  model: { image: '', video: '' },
  prompt: '',
  ratio: '',
  size: '',
  quality: '',
  count: 1,
  seconds: 5,
  photos: [] as { url: string; name: string; bytes: Uint8Array }[],
  clip: null as { url: string; name: string; bytes: Uint8Array } | null,
  /** Quem aparece no que vai sair do PC autorizou; foto ou vídeo novo pergunta de novo. */
  consent: false,
  /** O resultado que está sendo refeito saiu de fotos ou de um vídeo que não estão mais aqui. */
  lost: false,
}

/**
 * Deixa a página pronta para refazer um resultado: o mesmo pedido, com ele de referência (ou o primeiro quadro do vídeo). O que já era pago
 * volta com o mesmo modelo. Nada sai do PC aqui: a autorização e o clique continuam sendo da pessoa.
 */
export async function payAgain(e: Entry) {
  const kind = e.kind === 'video' ? 'video' : 'image'
  const paid = e.tool === 'cloud'
  const picture = async () => (kind === 'video' ? firstFrame(src(e)) : (await fetch(src(e))).blob())
  const bytes = paid
    ? null
    : await picture()
        .then(clean)
        .catch(() => {
          throw new Error(tr('I could not open this result. The file may no longer be on this computer.'))
        })
  for (const p of work.photos) URL.revokeObjectURL(p.url)
  if (work.clip) URL.revokeObjectURL(work.clip.url)
  Object.assign(work, {
    kind,
    prompt: e.tool === 'photo' ? '' : e.prompt,
    model: paid ? { ...work.model, [kind]: e.model } : work.model,
    photos: bytes ? [{ url: URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })), name: e.prompt, bytes }] : [],
    clip: null,
    consent: false,
    lost: paid && !!e.sent,
  })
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
  const model = list.find(m => m.id === w.model[w.kind] || m.name === w.model[w.kind]) ?? list[0]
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
  /** Vazia: o fabricante escolhe, e o preço é o da mais cara. */
  const quality = model?.qualities.includes(w.quality) ? w.quality : ''
  const seconds = model?.durations.length ? (model.durations.includes(w.seconds) ? w.seconds : model.durations.reduce((a, b) => (Math.abs(b - w.seconds) < Math.abs(a - w.seconds) ? b : a))) : 0
  const count = Math.min(w.count, model?.count ?? 1)
  const room = !model ? 0 : model.kind === 'video' ? model.last ? 2 : model.first || model.needsImage ? 1 : model.refs : model.refs
  // O vídeo vai no lugar do primeiro quadro: com os dois, o OpenRouter ignora o vídeo.
  const clip = model?.clip ? w.clip : null
  const photos = clip ? [] : w.photos.slice(0, room)
  const sends = !!clip || photos.length > 0
  const known = price && price.id === model?.id
  const cost = known && (model.kind === 'image' || seconds) ? costOf(price.price, size, model.kind === 'image' ? count : seconds, photos.length, quality, ratio) : null
  // Sem conta antes: o que a última da pessoa custou é o único número de verdade.
  const lastCost = history.find(e => e.tool === 'cloud' && e.model === model?.name && (e.kind === 'video') === (w.kind === 'video') && !!e.cost)?.cost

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
  const addPhotos = (files: File[]) =>
    act(async () => {
      const added: typeof work.photos = []
      let bad = false
      for (const file of files) {
        if (photos.length + added.length >= room) break
        const bytes = await clean(file).catch(() => null)
        if (bytes) added.push({ url: URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })), name: file.name, bytes })
        else bad = true
      }
      set({ photos: [...work.photos, ...added].slice(0, room), ...(added.length ? { consent: false } : {}) })
      if (bad) throw new Error(tr('Use a PNG, JPG or WEBP image.'))
      if (photos.length + files.length > room) throw new Error(tr('This model takes up to {0} photos. The others were left out.', num(room)))
    })
  const addClip = (file: File | undefined) =>
    file &&
    act(async () => {
      const bytes = readyClip(new Uint8Array(await file.arrayBuffer()))
      if (work.clip) URL.revokeObjectURL(work.clip.url)
      set({ clip: { url: URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'video/mp4' })), name: file.name, bytes }, consent: false })
    })
  const dropClip = () => {
    if (work.clip) URL.revokeObjectURL(work.clip.url)
    set({ clip: null })
  }
  const make = () => {
    if (Date.now() - last.current < 800) return
    last.current = Date.now()
    setError('')
    const run = crypto.randomUUID()
    setSending(run)
    set({ lost: false })
    const ask = { model: model!.id, prompt: w.prompt.trim(), ratio, size, quality, count, seconds, photos: photos.map(p => p.bytes), consent: w.consent, ...(clip ? { clip: clip.bytes } : {}) }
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
    <div className="page stage-page cloud" data-cloud={connected ? 'on' : 'off'}>
      <div className="studio">
        <header className="studio-stage">
          {!connected && (
            <div className="cloud-marks" aria-hidden="true">
              {['alibaba', 'google', 'openai', 'bfl', 'bytedance'].map(m => (
                <span key={m}>
                  <Mark icon={m} size={34} />
                </span>
              ))}
            </div>
          )}
          <Hero name={tr('Paid models')} title={tr('The big models, on your account')}>
            {tr('GPT Image, Gemini, FLUX, Seedream, Veo, Seedance and dozens more, through OpenRouter. You pay OpenRouter directly, at its prices. FramesUI charges nothing and stays free with the models on your computer.')}
          </Hero>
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
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {!state ? null : !connected ? (
            <section className="studio-composer cloud-start" aria-label={tr('Paid models')}>
              <div className="studio-composer-main">
                <ul>
                  <li>
                    <PaperPlaneTiltIcon size={18} aria-hidden="true" />
                    {tr('Here your text and photos leave this computer: they go to OpenRouter and to the company of the model you pick.')}
                  </li>
                  <li>
                    <ShieldCheckIcon size={18} aria-hidden="true" />
                    {tr('Every request asks for providers that do not train on your data.')}
                  </li>
                  <li>
                    <LockKeyIcon size={18} aria-hidden="true" />
                    {tr('The key stays on this computer, encrypted by the system. Outside agents and the command line cannot spend with it.')}
                  </li>
                </ul>
                {state.connecting ? (
                  <div className="cloud-wait">
                    <span className="spinner" role="status" aria-label={tr('Waiting for the browser')} />
                    <span>{tr('Finish in the browser that opened.')}</span>
                    <button className="btn small" onClick={() => void window.api.cloudStop()}>
                      {tr('Cancel')}
                    </button>
                  </div>
                ) : (
                  <button className="btn primary studio-write" onClick={() => void connect()} data-cloud-connect>
                    <CloudIcon size={18} weight="fill" aria-hidden="true" />
                    {tr('Connect with OpenRouter')}
                  </button>
                )}
              </div>
              <p className="muted cloud-expect">{tr('The browser opens the OpenRouter page, and you sign in to your own account there. OpenRouter may email that account a code: type it on its page, never here. It shows this app as localhost, which is this computer.')}</p>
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
            <section className="studio-composer cloud-card" aria-label={tr('Request')}>
              {!state.kept && <p className="muted">{tr('This system has no safe place to keep the key, so it is used only until you close FramesUI.')}</p>}
              <div className="cloud-top">
            <div className="tabs slide" role="group" aria-label={tr('What to make')} style={{ '--i': w.kind === 'image' ? 0 : 1, '--n': 2 } as CSSProperties}>
              {(['image', 'video'] as const).map(k => (
                <button key={k} aria-pressed={w.kind === k} onClick={() => (set({ kind: k }), setPicking(false), setQuery(''))} data-cloud-kind={k}>
                  {k === 'image' ? tr('Image') : tr('Video')}
                </button>
              ))}
            </div>
                <div className="cloud-model" ref={box} onKeyDown={e => e.key === 'Escape' && setPicking(false)} onBlur={e => !box.current?.contains(e.relatedTarget) && setPicking(false)}>
                  <button className="studio-chip" aria-expanded={picking} onClick={() => setPicking(p => !p)} disabled={!model} title={model?.about} data-cloud-model>
                    <span className="studio-chip-thumb">
                      <Mark icon={makerIcon(model?.id)} />
                    </span>
                    <span className="studio-chip-text">
                      <small>{tr('Model')}</small>
                      <strong>{model?.name ?? tr('Loading the models…')}</strong>
                    </span>
                    <CaretDownIcon size={14} aria-hidden="true" />
                  </button>
              {picking && (
                <div className="cloud-list">
                  <input type="search" autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder={tr('Search the models')} aria-label={tr('Search the models')} />
                  <ul>
                    {found.map(m => (
                      <li key={m.id}>
                        <button aria-pressed={m.id === model?.id} onClick={() => (set({ model: { ...work.model, [w.kind]: m.id } }), setPicking(false), setQuery(''))} title={m.about}>
                          <Mark icon={makerIcon(m.id)} size={16} />
                          {m.name}
                        </button>
                      </li>
                    ))}
                    {!found.length && <li className="muted">{tr('No model with that name.')}</li>}
                  </ul>
                </div>
              )}
                </div>
            {noModels && (
              <button className="btn small" onClick={load}>
                {tr('Try again')}
              </button>
            )}
              </div>
              <div className="studio-composer-main">
                <label className="field">
                  <span className="sr-only">{tr('Description')}</span>
                  <textarea rows={4} maxLength={8000} value={w.prompt} onChange={e => set({ prompt: e.target.value })} placeholder={w.kind === 'image' ? tr('Describe the image you want') : tr('Describe the video you want')} data-cloud-prompt />
                </label>
                <button className="btn primary studio-write" aria-busy={waiting || undefined} disabled={waiting || busy || !known || !model || !w.prompt.trim() || (model.needsImage && !photos.length) || (sends && !w.consent)} onClick={make} data-cloud-go>
                  <SparkleIcon size={18} weight="fill" aria-hidden="true" />
                  {w.kind === 'image' ? tr('Generate with this model') : tr('Make the video')}
                </button>
              </div>
            {room > 0 && !clip && (
              <div className="cloud-photos">
                <span>
                  {model?.last ? tr('First frame, and the last one if you want') : model?.first ? tr('First frame') : tr('Reference photos (optional)')} {room > 1 && <output>{`${num(photos.length)}/${num(room)}`}</output>}
                </span>
                <div className="cloud-row">
                  {photos.map((p, i) => (
                    <span key={p.url} className="cloud-photo">
                      <img src={p.url} alt={p.name} />
                      <button aria-label={tr('Remove {0}', p.name)} onClick={() => set({ photos: work.photos.filter((_, k) => k !== i) })}>
                        <XIcon size={12} weight="bold" aria-hidden="true" />
                      </button>
                      {model?.last && <small>{i ? tr('Last frame') : tr('First frame')}</small>}
                    </span>
                  ))}
                  {photos.length < room && (
                    <FileButton className="btn small" multiple={room > 1} onFile={(_, all) => void addPhotos(all)}>
                      <PlusIcon size={14} aria-hidden="true" />
                      {tr('Add photo')}
                    </FileButton>
                  )}
                </div>
              </div>
            )}
            {model?.clip && (
              <div className="cloud-photos" data-cloud-clip>
                <span>{tr('Reference video (optional)')}</span>
                <div className="cloud-row">
                  {clip ? (
                    <span className="cloud-photo">
                      <video src={clip.url} muted playsInline preload="metadata" aria-label={clip.name} />
                      <button aria-label={tr('Remove {0}', clip.name)} onClick={dropClip}>
                        <XIcon size={12} weight="bold" aria-hidden="true" />
                      </button>
                    </span>
                  ) : (
                    <FileButton className="btn small" accept="video/mp4" onFile={f => void addClip(f)}>
                      <PlusIcon size={14} aria-hidden="true" />
                      {tr('Add video')}
                    </FileButton>
                  )}
                  <span>{tr('The new video follows its movement, camera or style: say which in the description. It takes the place of the first frame.')}</span>
                </div>
              </div>
            )}
            {w.lost && !sends && (
              <p role="status" data-cloud-lost>
                {tr('This one was made with a photo or a video that is not kept here. Add it again, or it comes out from the text only.')}
              </p>
            )}
            {sends && (
              <Consent checked={w.consent} onChange={consent => set({ consent })}>
                {tr('Everyone who appears in what I am sending agreed to it.')}
              </Consent>
            )}
              <div className="cloud-row cloud-knobs">
              {!!model?.ratios.length && <Pick label={tr('Format')} value={ratio} options={model.ratios} onChange={v => set({ ratio: v })} />}
              {!!model?.sizes.length && <Pick label={tr('Resolution')} value={size} options={model.sizes} onChange={v => set({ size: v })} />}
              {!!model?.qualities.length && <Pick label={tr('Quality')} value={quality} options={['', ...model.qualities]} text={v => (v ? tr(QUALITY[v] ?? v) : tr('Automatic'))} onChange={v => set({ quality: v })} />}
              {!!model?.durations.length && <Pick label={tr('Duration')} value={String(seconds)} options={model.durations.map(String)} text={v => secs(Number(v))} onChange={v => set({ seconds: Number(v) })} />}
              {(model?.count ?? 1) > 1 && <Pick label={tr('Images')} value={String(count)} options={['1', '2', '3', '4'].slice(0, model!.count)} onChange={v => set({ count: Number(v) })} />}
                <p className="cloud-price" data-cloud-price>
                {!known ? tr('Reading the price…') : price.failed ? tr('The price could not be read now. What it cost shows with the result.') : cost !== null ? (w.kind === 'image' && !price.price?.about ? tr('Up to {0}', usd(cost)) : tr('About {0}', usd(cost))) : lastCost ? tr('Charged by use. Your last one with it cost {0}.', usd(lastCost)) : tr('Charged by use: the exact price shows with the result.')}
                </p>
              </div>
              <p className="muted cloud-leaves">
                <LockKeyIcon size={14} aria-hidden="true" />
                {clip ? tr('This text and this video go to OpenRouter and to the company of the model. The location, the date and the device saved in the file stay behind. The list has no price for sending a video, so it may cost more than shown.') : photos.length ? tr('This text and these photos go to OpenRouter and to the company of the model.') : tr('This text goes to OpenRouter and to the company of the model.')}
              </p>
            </section>
          )}
        </header>
        {connected && state && (state.jobs.length > 0 || made.length > 0) && (
          <section className="cloud-stage" aria-labelledby="cloud-made">
            <h2 id="cloud-made" className="studio-section">
              {tr('Results')}
            </h2>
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
                  <small className="muted">{j.sending ? tr('Sending the request: keep FramesUI open until it is accepted.') : j.loose ? tr('Accepted, but it could not be saved on this computer yet: keep FramesUI open.') : tr('Already accepted: you can close FramesUI, it comes when you open again.')}</small>
                )}
              </div>
            ))}
            {made.length > 0 && (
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
            )}
          </section>
        )}
        {connected && <CloudSpending history={history} onLimits={() => void window.api.cloudLimits().catch(err => setError(message(err)))} />}
      </div>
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

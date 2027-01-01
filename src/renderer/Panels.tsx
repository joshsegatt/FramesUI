// Os painéis ao lado do palco: Editar, Modo App e Vídeo, e as peças que o da aba Imagem (App.tsx) também usa.
import type { CSSProperties, ReactNode } from 'react'
import { downloadText, halted } from '../engine/speed.mjs'
import { MAX_REFS } from '../engine/reference.mjs'
import { VIDEO_SIZES } from '../engine/video.mjs'
import { msg, tr, trn } from '../i18n.mjs'
import { TPL } from './compare'
import { Download } from './cue/Download'
import { Consent } from './Consent'
import { FileButton } from './FileButton'
import { gbs, modelName, secs, type Fit } from './fit'
import type { AppInfo, BootInfo, Downloading, EditInfo, ImageModel, RefImage, RefKind, ToolInfo } from './frames'
import { Icon, icons } from './icons'
import { message } from './message'
import { VIDEO_TEMPLATE } from './VideoGate'

export const FORMATS = [
  { key: '16:9', label: msg('Widescreen'), w: 18, h: 10, size: [1344, 768] },
  { key: '1:1', label: msg('Square'), w: 14, h: 14, size: [1024, 1024] },
  { key: '4:5', label: msg('Portrait'), w: 12, h: 15, size: [896, 1152] },
  { key: '9:16', label: msg('Vertical'), w: 10, h: 18, size: [768, 1344] },
  { key: '4:3', label: msg('Landscape'), w: 16, h: 12, size: [1152, 896] },
]

export const VIDEO_FORMATS = [
  { key: '16:9', label: msg('Widescreen'), w: 18, h: 10 },
  { key: '9:16', label: msg('Vertical'), w: 10, h: 18 },
  { key: '1:1', label: msg('Square'), w: 14, h: 14 },
]
// Outros modelos de vídeo, pelo modo simples. Só licença que vale em qualquer país: a do MiniMax H3 exclui União Europeia,
// Reino Unido, Estados Unidos e Coreia do Sul, então ele fica só na galeria.
const VIDEO_APPS = [
  { name: 'video_ltx2_3_t2v', label: msg('LTX 2.3 · text to video, with sound') },
  { name: 'video_ltx2_3_i2v', label: msg('LTX 2.3 · image to video, with sound') },
  // Causal Forcing (Wan 2.1 1.3B destilado, Apache-2.0): 480p em 24 s contra 46 s do LTX na RTX 5070 Ti, até 5 s, sem som; segue menos o pedido.
  { name: 'video_causal_forcing_i2v', label: msg('Causal Forcing · fast image to video, 480p') },
]

type Downloads = Record<string, Downloading>
type OnError = (text: string) => void
type Picture = { url: string; name: string }

/** Quanto do trilho de um controle deslizante fica aceso, em variável do CSS. */
export const fill = (value: number, min: number, max: number) => ({ '--fill': `${((value - min) / (max - min)) * 100}%` }) as CSSProperties

/** O que falta baixar: o botão com o tamanho ou, baixando, o andamento. */
export function Get({ name, label, size, downloads, onError, className = 'btn small' }: { name: string; label: string; size: number; downloads: Downloads; onError: OnError; className?: string }) {
  const now = downloads[name]
  return now ? (
    <Download label={tr('Downloading {0}', label)} text={downloadText(now)} pct={now.pct} waiting={halted(now)} onCancel={() => window.api.cancelDownload(name)} />
  ) : (
    <button type="button" className={className} onClick={() => window.api.download(name, true).catch(err => onError(message(err)))}>
      <Icon size={15}>{icons.download}</Icon>
      {tr('Download {0}', gbs(size))}
    </button>
  )
}

export function SeedField({ seed, setSeed, note }: { seed: string; setSeed: (seed: string) => void; note: string }) {
  return (
    <div className="field">
      <span>{tr('Seed')}</span>
      <div className="with-action">
        <input type="text" inputMode="numeric" value={seed} onChange={e => setSeed(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder={tr('Random')} aria-label={tr('Seed')} />
        <button className="btn icon" onClick={() => setSeed(String(Math.floor(Math.random() * 2 ** 32)))} title={tr('Pick a random seed')} aria-label={tr('Pick a random seed')}>
          <Icon>{icons.dice}</Icon>
        </button>
      </div>
      <small>{note}</small>
    </div>
  )
}

export function EditPanel({ editor, picker, thumb, fit, downloads, onError }: { editor: EditInfo; picker: ToolInfo | null; thumb: string; fit: Fit | null; downloads: Downloads; onError: OnError }) {
  return (
    <div className="field">
      <span>{tr('Model')}</span>
      <div className="model-card">
        <img src={thumb} alt="" />
        <span>
          <b>{editor.title}</b>
          <small>{`${gbs(editor.size)} · ${editor.missing ? tr('not downloaded') : tr('installed')}`}</small>
        </span>
      </div>
      {fit && <small className={fit.level === 'ok' ? undefined : 'warn'}>{fit.text}.</small>}
      {editor.missing > 0 && <Get name={editor.template} label={tr('Edit')} size={editor.toGet} downloads={downloads} onError={onError} />}
      <small>{tr('What is outside the change keeps the pixels of the original. Text between quotes is written in the image as it is.')}</small>
      {/* Seleção por clique (SAM 3.1): um clique no objeto pinta ele inteiro. Baixa na primeira vez. */}
      {picker && picker.missing > 0 && (
        <div className="pick-download">
          <span>{tr('Click to select an object')}</span>
          <Get name={picker.template} label={tr('Click to select an object')} size={picker.size} downloads={downloads} onError={onError} />
        </div>
      )}
    </div>
  )
}

type AppProps = {
  app: AppInfo
  images: Record<string, Picture>
  onImage: (id: string, file: File | undefined) => void
  agree: { checked: boolean; onChange: (on: boolean) => void } | null
  format: string
  setFormat: (format: string) => void
  seconds: number
  setSeconds: (seconds: number) => void
  maxSeconds: number
  negative: string
  setNegative: (text: string) => void
  seed: string
  setSeed: (seed: string) => void
  loras: ReactNode
  fit: Fit | null
  downloads: Downloads
  onNodes: () => void
  onClose: () => void
  onError: OnError
}

export function AppPanel({ app, images, onImage, agree, format, setFormat, seconds, setSeconds, maxSeconds, negative, setNegative, seed, setSeed, loras, fit, downloads, onNodes, onClose, onError }: AppProps) {
  const has = (kind: AppInfo['controls'][number]['kind']) => app.controls.some(c => c.kind === kind)
  return (
    <>
      <div className="app-head">
        {app.thumb && <img src={app.thumb} alt="" />}
        <div>
          <b>{app.title}</b>
          <small>{app.summary}</small>
        </div>
      </div>
      <div className="app-links">
        <button className="btn small" onClick={onNodes}>
          <Icon size={15}>{icons.flow}</Icon>
          {tr('View nodes')}
        </button>
        <button className="btn small" onClick={onClose}>
          <Icon size={15}>{icons.remove}</Icon>
          {tr('Close workflow')}
        </button>
      </div>

      {app.note && <small className="app-license">{tr(app.note)}.</small>}
      {app.missing.length > 0 && (
        <div className="app-missing" role="status">
          <p>
            {trn(app.missing.length, '{0} file missing for this workflow · {1} in total', '{0} files missing for this workflow · {1} in total', gbs(app.size))}
          </p>
          {fit && <small data-level={fit.level}>{fit.text}.</small>}
          {app.name in downloads ? (
            <Download label={tr('Downloading {0}', app.title)} text={downloadText(downloads[app.name])} pct={downloads[app.name].pct} waiting={halted(downloads[app.name])} onCancel={() => window.api.cancelDownload(app.name)} />
          ) : (
            <button className="btn small primary" onClick={() => window.api.download(app.name).catch(err => onError(message(err)))}>
              <Icon size={15}>{icons.download}</Icon>
              {tr('Download all')}
            </button>
          )}
        </div>
      )}

      {app.controls
        .filter(c => c.kind === 'image')
        .map(c => (
          <div className="field" key={c.id}>
            <span>{c.label}</span>
            {images[c.id] ? (
              <div className="start-img">
                <img src={images[c.id].url} alt={c.label} />
                <FileButton onFile={f => onImage(c.id, f)}>
                  {tr('Change')}
                </FileButton>
              </div>
            ) : (
              <FileButton onFile={f => onImage(c.id, f)}>
                <Icon size={15}>{icons.image}</Icon>
                {tr('Choose image')}
              </FileButton>
            )}
            {c.note && <small>{c.note}</small>}
          </div>
        ))}

      {app.controls
        .filter(c => c.kind === 'video')
        .map(c => (
          <div className="field" key={c.id}>
            <span>{c.label}</span>
            {images[c.id] ? (
              <div className="start-img">
                <video src={images[c.id].url} aria-label={images[c.id].name} preload="metadata" muted />
                <FileButton accept="video/mp4,video/quicktime" onFile={f => onImage(c.id, f)}>
                  {tr('Change')}
                </FileButton>
              </div>
            ) : (
              <FileButton accept="video/mp4,video/quicktime" onFile={f => onImage(c.id, f)}>
                <Icon size={15}>{icons.video}</Icon>
                {tr('Choose video')}
              </FileButton>
            )}
            {(c.note || c.max) && <small>{c.note ?? tr('This workflow uses the first {0} seconds.', c.max!)}</small>}
          </div>
        ))}

      {agree && <Consent {...agree}>{has('image') ? tr('Everyone in the photo and in the video agreed to it.') : tr('Everyone in the video agreed to it.')}</Consent>}

      {has('format') && (
        <fieldset className="field">
          <legend>{tr('Format')}</legend>
          <div className="formats">
            {FORMATS.map(f => (
              <button key={f.key} aria-pressed={format === f.key} onClick={() => setFormat(f.key)} title={tr(f.label)}>
                <i style={{ width: f.w, height: f.h }} />
                {f.key}
              </button>
            ))}
          </div>
          <small>{tr("Keeps the workflow's pixel count; only the proportion changes.")}</small>
        </fieldset>
      )}

      {has('duration') && (
        <label className="field">
          <span>
            {tr('Duration')} <output>{secs(Math.min(seconds, maxSeconds))}</output>
          </span>
          {/* O teto vem do fluxo (o Causal Forcing para em 5 s); sem teto, 10. */}
          <input type="range" min={1} max={maxSeconds} value={Math.min(seconds, maxSeconds)} onChange={e => setSeconds(Number(e.target.value))} style={fill(Math.min(seconds, maxSeconds), 1, maxSeconds)} />
          <small>{tr('More seconds take much longer to generate.')}</small>
        </label>
      )}

      {has('negative') && (
        <label className="field">
          <span>{tr('Avoid')}</span>
          <textarea value={negative} onChange={e => setNegative(e.target.value)} rows={3} maxLength={5000} />
        </label>
      )}

      {has('seed') && <SeedField seed={seed} setSeed={setSeed} note={tr('The same number repeats the same result.')} />}
      {loras}
    </>
  )
}

type VideoProps = {
  boot: BootInfo | null
  onApp: (name: string) => void
  format: string
  setFormat: (format: string) => void
  quality: 'draft' | 'full'
  setQuality: (quality: 'draft' | 'full') => void
  seconds: number
  setSeconds: (seconds: number) => void
  steps: number
  setSteps: (steps: number) => void
  /** O primeiro quadro escolhido. */
  first: Picture | null
  onFirst: (file: File | undefined) => void
  onNoFirst: () => void
  negative: string
  setNegative: (text: string) => void
  loras: ReactNode
}

export function VideoPanel({ boot, onApp, format, setFormat, quality, setQuality, seconds, setSeconds, steps, setSteps, first, onFirst, onNoFirst, negative, setNegative, loras }: VideoProps) {
  return (
    <>
      <div className="field">
        <span>{tr('Model')}</span>
        <label className="model-card">
          <img src={`frames://template/${VIDEO_TEMPLATE}-1.webp`} alt="" />
          <span>
            <b>Wan 2.2 5B</b>
            <small>{tr('Video · text and image to video')}</small>
          </span>
          <Icon size={14}>{icons.caret}</Icon>
          <select value={VIDEO_TEMPLATE} onChange={e => onApp(e.target.value)} disabled={!boot} aria-label={tr('Video model')}>
            <option value={VIDEO_TEMPLATE}>{tr('Wan 2.2 5B · text and image to video')}</option>
            {VIDEO_APPS.map(v => (
              <option key={v.name} value={v.name}>{tr(v.label)}</option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="field">
        <legend>{tr('Format')}</legend>
        <div className="formats three">
          {VIDEO_FORMATS.map(f => (
            <button key={f.key} aria-pressed={format === f.key} onClick={() => setFormat(f.key)} title={tr(f.label)}>
              <i style={{ width: f.w, height: f.h }} />
              {f.key}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>
          {tr('Quality')} <output>{VIDEO_SIZES[format][quality].join('×')}</output>
        </legend>
        <div className="tabs slide wide" style={{ '--i': quality === 'draft' ? 0 : 1, '--n': 2 } as CSSProperties}>
          <button aria-pressed={quality === 'draft'} onClick={() => setQuality('draft')}>{tr('Draft')}</button>
          <button aria-pressed={quality === 'full'} onClick={() => setQuality('full')}>{tr('Standard')}</button>
        </div>
        <small>{tr("Standard is 720p, the model's native size, and takes much longer.")}</small>
        {quality === 'full' && !!boot && boot.vramGb > 0 && boot.vramGb < 12 && (
          <small className="warn">{tr('Your card has {0} GB: 720p may not fit. Prefer Draft or fewer seconds.', boot.vramGb)}</small>
        )}
      </fieldset>

      <fieldset className="field">
        <legend>
          {tr('Duration')} <output>{secs(seconds)}</output>
        </legend>
        <div className="tabs slide wide" style={{ '--i': seconds - 2, '--n': 4 } as CSSProperties}>
          {[2, 3, 4, 5].map(s => (
            <button key={s} aria-pressed={seconds === s} onClick={() => setSeconds(s)}>
              {secs(s)}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="field">
        <span>
          {tr('Steps')} <output>{steps}</output>
        </span>
        <input type="range" min={10} max={40} value={steps} onChange={e => setSteps(Number(e.target.value))} style={fill(steps, 10, 40)} />
        <small>{tr('More steps, more detail and more time.')}</small>
      </label>

      <div className="field">
        <span>{tr('First frame')}</span>
        {first ? (
          <div className="start-img">
            <img src={first.url} alt={tr('First frame of the video')} />
            <button className="btn small" onClick={onNoFirst}>{tr('Remove')}</button>
          </div>
        ) : (
          <FileButton onFile={f => onFirst(f)}>
            <Icon size={15}>{icons.image}</Icon>
            {tr('Choose image')}
          </FileButton>
        )}
        <small>{tr('Optional. It becomes the first frame of the video.')}</small>
      </div>

      <label className="field">
        <span>{tr('Avoid')}</span>
        <textarea value={negative} onChange={e => setNegative(e.target.value)} placeholder={tr("Empty uses the model's default")} rows={3} maxLength={5000} />
      </label>
      {loras}
    </>
  )
}

/** As fotos de Referências, cada uma com o que guardar dela. */
export function RefsField({ refs, onKind, onRemove, onPick, agree, editor, downloads, onError }: { agree: { checked: boolean; onChange: (on: boolean) => void } | null; refs: { id: string; url: string; ref: RefImage }[]; onKind: (id: string, kind: RefKind) => void; onRemove: (id: string) => void; onPick: (file: File | undefined) => void; editor: EditInfo | null; downloads: Downloads; onError: OnError }) {
  return (
    <fieldset className="field refs-field" data-empty={refs.length === 0 || undefined}>
      <legend>
        {tr('References')} {refs.length > 0 && <output>{`${refs.length}/${MAX_REFS}`}</output>}
      </legend>
      {refs.length > 0 && (
        <ul className="refs">
          {refs.map((r, i) => (
            <li key={r.id}>
              <img src={r.url} alt={tr('Reference {0}', i + 1)} />
              <select value={r.ref.kind} onChange={e => onKind(r.id, e.target.value as RefKind)} aria-label={tr('What to keep from reference {0}', i + 1)}>
                <option value="character">{tr('The person')}</option>
                <option value="style">{tr('The style')}</option>
                <option value="product">{tr('The product')}</option>
              </select>
              <button className="btn icon" onClick={() => onRemove(r.id)} title={tr('Remove')} aria-label={tr('Remove reference {0}', i + 1)}>
                <Icon size={15}>{icons.remove}</Icon>
              </button>
            </li>
          ))}
        </ul>
      )}
      {agree && <Consent {...agree}>{tr('The person in this photo agreed to appear in the image.')}</Consent>}
      {refs.length < MAX_REFS && (
        <FileButton onFile={onPick}>
          <Icon size={15}>{icons.refs}</Icon>
          {refs.length ? tr('Add another photo') : tr('Add a photo')}
        </FileButton>
      )}
      <small>
        {refs.length
          ? tr('FLUX.2 Klein generates this image, keeping from each photo what you chose.')
          : tr('Optional. Keep a person, a style or a product from your photos in the new image.')}
      </small>
      {refs.length > 0 &&
        editor &&
        editor.missing > 0 && <Get name={editor.template} label={editor.title} size={editor.toGet} downloads={downloads} onError={onError} />}
    </fieldset>
  )
}

/** O modelo da aba Imagem: os do PC e os que dá para baixar. known: é um arquivo do PC, e não um fluxo pronto que ainda não chegou. */
export function ModelField({ hidden, model, onModel, tpl, known, thumb, models, imageModels, fitOf, downloads, onError }: { hidden: boolean; model: string; onModel: (model: string) => void; tpl: ImageModel | undefined; known: boolean; thumb: string; models: string[] | undefined; imageModels: ImageModel[]; fitOf: (bytes: number) => Fit | null; downloads: Downloads; onError: OnError }) {
  return (
    <div className="field" hidden={hidden}>
      <span>{tr('Model')}</span>
      <label className="model-card">
        <img src={thumb} alt="" />
        <span>
          <b>{tpl ? tpl.title : model && known ? modelName(model) : tr('No model')}</b>
          <small>{tpl ? `${gbs(tpl.size)} · ${tpl.missing ? tr('not downloaded') : tr('installed')}` : model ? tr('Image · installed') : tr('Choose a model')}</small>
        </span>
        <Icon size={14}>{icons.caret}</Icon>
        {/* A lista nativa abre por cima do card: acessível pelo teclado e pelo leitor de tela. */}
        <select value={model} onChange={e => onModel(e.target.value)} disabled={!models} aria-label={tr('Model')}>
          {!model && <option value="">{tr('Choose a model')}</option>}
          <optgroup label={tr('On this computer')}>
            {imageModels
              .filter(t => !t.missing)
              .map(t => (
                <option key={t.name} value={TPL + t.name}>{t.title}</option>
              ))}
            {models?.map(m => (
              <option key={m} value={m}>{modelName(m)}</option>
            ))}
          </optgroup>
          {imageModels.some(t => t.missing) && (
            <optgroup label={tr('To download')}>
              {imageModels
                .filter(t => t.missing)
                .map(t => (
                  <option key={t.name} value={TPL + t.name}>
                    {t.title} · {gbs(t.size)}
                    {fitOf(t.size) ? ` · ${fitOf(t.size)!.short}` : ''}
                  </option>
                ))}
            </optgroup>
          )}
        </select>
      </label>
      {tpl && fitOf(tpl.size) && <small className={fitOf(tpl.size)!.level === 'ok' ? undefined : 'warn'}>{fitOf(tpl.size)!.text}.</small>}
      {tpl?.note && <small>{tr(tpl.note)}.</small>}
      {tpl && tpl.missing > 0 && <Get name={tpl.name} label={tpl.title} size={tpl.size} downloads={downloads} onError={onError} />}
    </div>
  )
}

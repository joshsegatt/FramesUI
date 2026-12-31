import { CheckIcon, CubeIcon, DotsThreeIcon, EyeIcon, FilmStripIcon, HardDrivesIcon, ImageSquareIcon, MagicWandIcon, MagnifyingGlassIcon, SparkleIcon, StackIcon, TextAaIcon, TrashIcon, WarningIcon, WrenchIcon, XIcon } from '@phosphor-icons/react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { fitOf, gbs, modelName, size, type Fit } from './fit'
import { licenseOf } from '../engine/licenses.mjs'
import { MAKER_ICONS } from './makerIcons'
import { makerOf, sealsOf, type Maker } from './makers'
import { ModelLinkBox } from './ModelLink'
import { OtherModels } from './OtherModels'
import { downloadText } from '../engine/speed.mjs'
import { msg, num, tr, trn } from '../i18n.mjs'
import type { BootInfo, DownloadEvent, ImageModel, ModelFileInfo, Status, VideoStatus } from './frames'
import { message } from './message'

const fileName = (file: string) => file.split(/[\\/]/).pop()!
// Até 3 nomes; o resto vira "e mais N".
const names = (list: string[]) => (list.length > 3 ? tr('{0} and {1} more', list.slice(0, 3).join(', '), list.length - 3) : list.join(', '))

type Category = ModelFileInfo['objective'] | 'parts'
// Categorias pelo que o modelo faz (o objetivo dos fluxos que o usam, como na galeria); as peças que os modelos usam ficam no fim.
const CATEGORIES: { key: Category; title: string; icon: ReactNode; hint?: string }[] = [
  { key: 'create', title: msg('Create image'), icon: <ImageSquareIcon size={20} /> },
  { key: 'edit', title: msg('Edit image'), icon: <MagicWandIcon size={20} /> },
  { key: 'video', title: msg('Video'), icon: <FilmStripIcon size={20} /> },
  { key: 'tools', title: msg('Tools'), icon: <WrenchIcon size={20} />, hint: msg('Upscaling, background removal, control and other helpers.') },
  { key: 'other', title: msg('Other'), icon: <CubeIcon size={20} />, hint: msg('Models that no ready workflow uses yet, or that make audio or 3D.') },
  { key: 'parts', title: msg('Components'), icon: <StackIcon size={20} />, hint: msg('Pieces the models above use. They come with them.') },
]
// As peças, por papel.
const PARTS: { title: string; folders: string[]; hint: string; icon: ReactNode }[] = [
  { title: msg('Text encoders'), folders: ['text_encoders', 'clip'], hint: msg('They read your description for the model. They come with the current models.'), icon: <TextAaIcon size={20} /> },
  { title: 'VAE', folders: ['vae'], hint: msg("They turn the model's result into an image or video."), icon: <StackIcon size={20} /> },
  { title: msg('Vision encoders'), folders: ['clip_vision'], hint: msg('They read an input image for the models that start from one.'), icon: <EyeIcon size={20} /> },
  { title: msg('Embeddings'), folders: ['embeddings'], hint: msg('Words a checkpoint learned. In the description, write embedding: and the file name.'), icon: <TextAaIcon size={20} /> },
  { title: 'LoRAs', folders: ['loras'], hint: msg('Small adjustments that give the model a style or a character.'), icon: <SparkleIcon size={20} /> },
]
const PART_FOLDERS = PARTS.flatMap(p => p.folders)
// Versões que o nome do arquivo diz (sealsOf); Turbo é nome próprio e fica igual.
const VARIANT: Record<string, string> = { Turbo: 'Turbo', Distilled: msg('Distilled') }
const categoryOf = (f: ModelFileInfo): Category => (PART_FOLDERS.includes(f.folder) ? 'parts' : f.objective)
// Pastas de modelo principal: só nelas o "cabe na placa" diz alguma coisa (o arquivo inteiro vai para a placa).
const MAIN_FOLDERS = ['checkpoints', 'diffusion_models', 'unet']
const FIT_ICON = { ok: <CheckIcon size={14} weight="bold" />, slow: <WarningIcon size={14} weight="bold" />, no: <XIcon size={14} weight="bold" /> }

/** A marca de quem fez o modelo, numa peça em relevo; sem marca conhecida, o ícone do que ele é. */
function MakerMark({ maker, fallback }: { maker: Maker | null; fallback: ReactNode }) {
  const url = maker ? MAKER_ICONS[maker.icon] : undefined
  return (
    <span className="maker" title={maker?.name} aria-hidden="true">
      {url ? <i style={{ maskImage: `url("${url}")`, WebkitMaskImage: `url("${url}")` }} /> : fallback}
    </span>
  )
}

/** Coluna da placa: cabe, fica lento ou não cabe (só para o modelo principal; peça pequena não diz nada aqui). */
function FitCell({ fit }: { fit: Fit | null }) {
  return (
    <span className="model-fit">
      {fit && (
        <b className="tpl-fit" data-level={fit.level} title={fit.text}>
          {FIT_ICON[fit.level]}
          {fit.short}
        </b>
      )}
    </span>
  )
}

type Progress = Extract<DownloadEvent, { received: number }>
type Props = {
  boot: BootInfo
  imageModels: ImageModel[]
  videoStatus: VideoStatus | null
  current: string
  /** Página do Hugging Face que chegou por um link framesui://model, ou vazio. */
  link: string
  onLinkRead: () => void
  onUse: (use: string) => void
  /** Abrem o fluxo pronto que usa o modelo: no modo simples ou nos nós. */
  onApp: (name: string) => void
  onNodes: (name: string, title: string) => void
  onBoot: (info: BootInfo) => void
  /** Avisa qual arquivo saiu (se era o modelo em uso, a aba Imagem troca). */
  onRemoved: (file: ModelFileInfo) => void
}

/** Tudo o que está no disco, por categoria, com quem fez, selos, tamanho e se cabe na placa; usar, remover e o que dá para baixar. */
export function Models({ boot, imageModels, videoStatus, current, link, onLinkRead, onUse, onApp, onNodes, onBoot, onRemoved }: Props) {
  const [files, setFiles] = useState<ModelFileInfo[] | null>(null)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<Record<string, Progress>>({})
  const [category, setCategory] = useState<Category | ''>('')
  const [query, setQuery] = useState('')
  // Espaço livre no disco da pasta de dados (onde ficam os modelos), lido do sistema.
  const [disk, setDisk] = useState<Pick<Status, 'disk' | 'diskFreeGb'> | null>(null)

  const readDisk = () =>
    window.api
      .status()
      .then(s => s && setDisk({ disk: s.disk, diskFreeGb: s.diskFreeGb }))
      .catch(() => {})
  const load = () =>
    window.api
      .modelFiles()
      .then(setFiles)
      .catch(err => setError(message(err)))
  useEffect(() => {
    load()
    readDisk()
    return window.api.onDownload(ev => {
      if ('received' in ev) setProgress(p => ({ ...p, [ev.template]: ev }))
      else {
        setProgress(({ [ev.template]: _, ...rest }) => rest)
        // Download por link: o erro aparece no próprio cartão dele.
        if ('error' in ev) !ev.template.startsWith('link:') && setError(ev.error)
        else {
          load()
          readDisk()
        }
      }
    })
  }, [])

  const remove = async (f: ModelFileInfo) => {
    setConfirm(null)
    setBusy(true)
    setError('')
    try {
      const info = await window.api.removeModel(f.folder, f.name)
      onRemoved(f)
      if (info) onBoot(info)
      await load()
      readDisk()
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  // Cada arquivo com a categoria, quem fez e o nome que a tela mostra; a busca olha tudo isso e os fluxos que o usam.
  const all = useMemo(
    () =>
      (files ?? []).map(f => ({ f, category: categoryOf(f), maker: makerOf(f.folder, f.name), title: f.title ?? modelName(f.name) })),
    [files],
  )
  const words = query.trim().toLocaleLowerCase()
  const found = words ? all.filter(x => [x.title, fileName(x.f.name), x.maker?.name ?? '', ...x.f.usedBy].some(s => s.toLocaleLowerCase().includes(words))) : all
  const counts = useMemo(() => {
    const c: Partial<Record<Category, { n: number; bytes: number }>> = {}
    for (const x of found) {
      const k = (c[x.category] ??= { n: 0, bytes: 0 })
      k.n++
      k.bytes += x.f.bytes
    }
    return c
  }, [found])

  const own = (files ?? []).filter(f => f.own).reduce((a, f) => a + f.bytes, 0)
  const toDownload = [
    ...imageModels.filter(m => m.missing).map(m => ({ name: m.name, title: m.title, size: m.size, missing: m.missing, note: m.note })),
    ...(videoStatus?.available && !videoStatus.ready && videoStatus.template
      ? [{ name: videoStatus.template, title: tr('Wan 2.2 5B (video)'), size: videoStatus.size, missing: videoStatus.missing.length, note: null }]
      : []),
  ]

  const row = (x: (typeof all)[number], fallback: ReactNode) => {
    const { f, maker, title } = x
    const key = `${f.folder}/${f.name}`
    const menu = `model-menu-${key.replace(/[^\w-]/g, '_')}`
    const fit = MAIN_FOLDERS.includes(f.folder) ? fitOf(f.bytes, boot.vramGb, boot.ramGb) : null
    const inUse = f.use && (f.use === 'ckpt' ? current === f.name : current === f.use)
    const seals = sealsOf(f.name)
    const license = MAIN_FOLDERS.includes(f.folder) ? licenseOf(f.name) : null
    return (
      <li key={key} className="model-row" data-in-use={inUse || undefined}>
        <div className="model-name">
          {f.art ? (
            <span className="model-art">
              <img src={f.art} alt="" loading="lazy" />
              {maker && <MakerMark maker={maker} fallback={fallback} />}
            </span>
          ) : (
            <MakerMark maker={maker} fallback={fallback} />
          )}
          <div className="model-info">
            <span className="model-title">
              <b>{title}</b>
              {seals.map(s => (
                <i key={s.text} className="seal" data-kind={s.kind}>
                  {s.kind === 'variant' ? tr(VARIANT[s.text] ?? s.text) : s.text}
                </i>
              ))}
              {license && (
                <i className="seal" data-kind="license" title={tr(license.text)}>
                  {tr(license.short)}
                </i>
              )}
            </span>
            <small>
              {maker && (
                <>
                  <span className="model-maker">{maker.name}</span>
                  {' · '}
                </>
              )}
              <span className="model-file" title={fileName(f.name)}>{fileName(f.name)}</span>
              {!f.own && ` · ${tr('from another installation')}`}
            </small>
            {MAIN_FOLDERS.includes(f.folder) && !f.use && !f.usedBy.length && <small className="model-why">{tr('No ready workflow uses it: add it by hand in the Workflow tab.')}</small>}
          </div>
        </div>
        <small className="model-used" title={f.usedBy.length ? tr('Used by: {0}', f.usedBy.join(', ')) : undefined}>
          {f.usedBy.length > 0 && (
            <>
              <span className="sr-only">{tr('Used by')} </span>
              {names(f.usedBy)}
            </>
          )}
        </small>
        <span className="model-size">{f.bytes ? size(f.bytes) : tr('unknown size')}</span>
        <FitCell fit={fit} />
        <div className="model-actions">
          {inUse ? (
            <small className="in-use">{tr('In use')}</small>
          ) : f.use ? (
            <button className="btn small" onClick={() => onUse(f.use === 'ckpt' ? f.name : f.use!)}>
              {tr('Use')}
            </button>
          ) : f.open && !PART_FOLDERS.includes(f.folder) ? (
            <button className="btn small" title={f.open.app ? f.open.title : (f.open.why ?? f.open.title)} onClick={() => (f.open!.app ? onApp(f.open!.name) : onNodes(f.open!.name, f.open!.title))}>
              {f.open.app ? tr('Use') : tr('View nodes')}
            </button>
          ) : null}
          {f.own && (
            <>
              <button className="model-more" popoverTarget={menu} aria-label={tr('More actions')} title={tr('More actions')}>
                <DotsThreeIcon size={20} weight="bold" />
              </button>
              {/* Menu nativo (popover): fecha com Esc ou clique fora. */}
              <div className="menu model-menu" id={menu} popover="auto">
                <button
                  className="btn danger"
                  disabled={busy}
                  onClick={e => {
                    const pop = e.currentTarget.parentElement as HTMLElement
                    if (pop.matches(':popover-open')) pop.hidePopover()
                    setConfirm(key)
                  }}
                >
                  <TrashIcon size={16} />
                  {tr('Remove')}
                </button>
              </div>
            </>
          )}
        </div>
        {confirm === key && (
          <div className="ext-confirm" role="alertdialog" aria-label={tr('Remove {0}', title)}>
            <p>
              {tr('Delete {0} ({1}) from the disk?', title, size(f.bytes))} {f.breaks.length > 0 && <b>{tr('These stop working: {0}.', names(f.breaks))} </b>}
              {tr('This cannot be undone: to use it again, you need to download it again.')}
            </p>
            <div>
              <button className="btn small" onClick={() => setConfirm(null)}>
                {tr('Cancel')}
              </button>
              <button className="btn small primary" onClick={() => remove(f)}>
                {tr('Delete file')}
              </button>
            </div>
          </div>
        )}
      </li>
    )
  }

  const shown = CATEGORIES.filter(c => (!category || c.key === category) && counts[c.key])
  const downloads = toDownload.length > 0 && !words && !category

  return (
    <section className="page models">
      <header>
        <div className="page-title">
          <h1>{tr('Models')}</h1>
          <span>{files ? trn(files.length, '{0} file · {1} in the FramesUI folder', '{0} files · {1} in the FramesUI folder', gbs(own)) : tr('Loading…')}</span>
        </div>
        {files && files.length > 0 && (
          <div className="models-tools">
            <label className="search-box">
              <MagnifyingGlassIcon size={18} aria-hidden="true" />
              <input className="tpl-search" type="search" placeholder={tr('Search by name, maker or file')} value={query} onChange={e => setQuery(e.target.value)} aria-label={tr('Search models')} />
            </label>
            <div className="chips" role="group" aria-label={tr('Category')}>
              <button aria-pressed={category === ''} onClick={() => setCategory('')}>
                {tr('All')} <span className="chip-count">{num(found.length)}</span>
              </button>
              {CATEGORIES.filter(c => counts[c.key] || c.key === category).map(c => (
                <button key={c.key} aria-pressed={category === c.key} onClick={() => setCategory(category === c.key ? '' : c.key)}>
                  {tr(c.title)} <span className="chip-count">{num(counts[c.key]?.n ?? 0)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </header>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <ModelLinkBox freeGb={disk?.diskFreeGb ?? null} incoming={link} onIncomingRead={onLinkRead} />

      {files && files.length > 0 && !shown.length && <p className="muted">{words ? tr('Nothing found for "{0}".', query.trim()) : tr('No files in this category.')}</p>}

      {(shown.length > 0 || downloads) && (
        <div className="models-table">
          {/* Cabeçalho das colunas (só para a vista: cada célula já se explica, e "Usado por" vai escrito para o leitor de tela). */}
          <div className="models-head" aria-hidden="true">
            <span>{tr('Model')}</span>
            <span>{tr('Used by')}</span>
            <span>{tr('Size')}</span>
            <span>{boot.vramGb > 0 && tr('{0} GB card', num(boot.vramGb))}</span>
            <span />
          </div>

          {shown.map(c => {
            const list = found.filter(x => x.category === c.key)
            return (
              <section key={c.key} className="model-group" aria-label={tr(c.title)}>
                <h2>
                  {tr(c.title)}
                  <small>{trn(counts[c.key]!.n, '{0} file · {1}', '{0} files · {1}', gbs(counts[c.key]!.bytes))}</small>
                </h2>
                {c.hint && <p className="muted">{tr(c.hint)}</p>}
                {c.key === 'parts' ? (
                  PARTS.map(p => {
                    const part = list.filter(x => p.folders.includes(x.f.folder))
                    if (!part.length) return null
                    return (
                      <div key={p.title} className="model-part">
                        <h3>{tr(p.title)}</h3>
                        <ul className="rows">{part.map(x => row(x, p.icon))}</ul>
                      </div>
                    )
                  })
                ) : (
                  <ul className="rows">{list.map(x => row(x, c.icon))}</ul>
                )}
              </section>
            )
          })}

          {downloads && (
            <section className="model-group" aria-label={tr('To download')}>
              <h2>{tr('To download')}</h2>
              <ul className="rows">
                {toDownload.map(m => {
                  const fit = fitOf(m.size, boot.vramGb, boot.ramGb)
                  const p = progress[m.name]
                  const pct = p?.total ? Math.floor((p.received / p.total) * 100) : 0
                  return (
                    <li key={m.name} className="model-row">
                      <div className="model-name">
                        <span className="model-art">
                          <img src={`frames://template/${encodeURIComponent(`${m.name}-1.webp`)}`} alt="" loading="lazy" />
                        </span>
                        <div className="model-info">
                          <span className="model-title">
                            <b>{m.title}</b>
                          </span>
                          <small>{trn(m.missing, '{1} in total · {0} file missing', '{1} in total · {0} files missing', gbs(m.size))}</small>
                          {m.note && <small>{tr(m.note)}</small>}
                        </div>
                      </div>
                      {p ? (
                        <div className="tpl-progress" role="progressbar" aria-label={tr('Downloading {0}', m.title)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                          <span>{downloadText(p)}</span>
                          <i style={{ width: `${pct}%` }} />
                        </div>
                      ) : (
                        <small className="model-used" />
                      )}
                      <span className="model-size">{gbs(m.size)}</span>
                      <FitCell fit={fit} />
                      <div className="model-actions">
                        {p ? (
                          <button className="btn small" onClick={() => window.api.cancelDownload(m.name)} aria-label={tr('Cancel: {0}', m.title)}>
                            {tr('Cancel')}
                          </button>
                        ) : (
                          <button className="btn small" onClick={() => window.api.download(m.name, true).catch(err => setError(message(err)))}>
                            {tr('Download')}
                          </button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
        </div>
      )}

      <OtherModels
        onChanged={info => {
          if (info) onBoot(info)
          setError('')
          load()
        }}
      />

      <section className="models-storage" aria-label={tr('Local storage')}>
        <HardDrivesIcon size={20} aria-hidden="true" />
        <div>
          <b>{tr('Local storage')}</b>
          {disk && <small>{tr('Drive {0} · {1} GB free', disk.disk, num(disk.diskFreeGb))}</small>}
        </div>
        <button className="btn models-folder" onClick={() => window.api.openModelsFolder('checkpoints')}>
          {tr('Open models folder')}
        </button>
      </section>
    </section>
  )
}

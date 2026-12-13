import { useEffect, useState } from 'react'
import { fitOf, gbs, modelName, size } from './fit'
import type { BootInfo, DownloadEvent, ImageModel, ModelFileInfo, VideoStatus } from './frames'

// O Electron prefixa os erros do processo principal; o usuário só precisa da mensagem.
const message = (err: unknown) => String(err instanceof Error ? err.message : err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
const fileName = (file: string) => file.split(/[\\/]/).pop()!
// Até 3 nomes; o resto vira "e mais N".
const names = (list: string[]) => (list.length > 3 ? `${list.slice(0, 3).join(', ')} e mais ${list.length - 3}` : list.join(', '))

// Grupos por papel, na língua do Frames.
const GROUPS: { title: string; folders: string[]; hint?: string; fit?: boolean }[] = [
  { title: 'Imagem e vídeo', folders: ['checkpoints', 'diffusion_models', 'unet'], fit: true },
  { title: 'LoRAs', folders: ['loras'], hint: 'Ajustes pequenos que dão um estilo ou personagem ao modelo.' },
  { title: 'Codificadores de texto', folders: ['text_encoders', 'clip'], hint: 'Leem a sua descrição para o modelo. Vêm junto com os modelos atuais.' },
  { title: 'VAE', folders: ['vae'], hint: 'Transformam o resultado do modelo em imagem ou vídeo.' },
  { title: 'Outros', folders: ['upscale_models', 'controlnet', 'model_patches', 'clip_vision', 'background_removal', 'geometry_estimation', 'detection', 'frame_interpolation', 'optical_flow'], hint: 'Ampliação, controle e outros apoios.' },
]

type Progress = Extract<DownloadEvent, { received: number }>
type Props = {
  boot: BootInfo
  imageModels: ImageModel[]
  videoStatus: VideoStatus | null
  current: string
  onUse: (use: string) => void
  onBoot: (info: BootInfo) => void
  /** Avisa qual arquivo saiu (se era o modelo em uso, a aba Imagem troca). */
  onRemoved: (file: ModelFileInfo) => void
}

/** Tudo o que está no disco, por papel, com tamanho e se cabe na placa; usar, remover e o que dá para baixar. */
export function Models({ boot, imageModels, videoStatus, current, onUse, onBoot, onRemoved }: Props) {
  const [files, setFiles] = useState<ModelFileInfo[] | null>(null)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<Record<string, Progress>>({})

  const load = () =>
    window.api
      .modelFiles()
      .then(setFiles)
      .catch(err => setError(message(err)))
  useEffect(() => {
    load()
    return window.api.onDownload(ev => {
      if ('received' in ev) setProgress(p => ({ ...p, [ev.template]: ev }))
      else {
        setProgress(({ [ev.template]: _, ...rest }) => rest)
        if ('error' in ev) setError(ev.error)
        else load()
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
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  const own = (files ?? []).filter(f => f.own).reduce((a, f) => a + f.bytes, 0)
  const toDownload = [
    ...imageModels.filter(m => m.missing).map(m => ({ name: m.name, title: m.title, size: m.size, missing: m.missing, note: m.note })),
    ...(videoStatus?.available && !videoStatus.ready && videoStatus.template
      ? [{ name: videoStatus.template, title: 'Wan 2.2 5B (vídeo)', size: videoStatus.size, missing: videoStatus.missing.length, note: null }]
      : []),
  ]

  return (
    <section className="page models">
      <header>
        <h1>Modelos</h1>
        <span>{files ? `${files.length} arquivos · ${gbs(own)} na pasta do Frames` : 'Carregando…'}</span>
      </header>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {files &&
        GROUPS.map(g => {
          const list = files.filter(f => g.folders.includes(f.folder))
          if (!list.length) return null
          return (
            <div key={g.title} className="model-group">
              <h2>{g.title}</h2>
              {g.hint && <p className="muted">{g.hint}</p>}
              <ul className="rows">
                {list.map(f => {
                  const key = `${f.folder}/${f.name}`
                  const fit = g.fit ? fitOf(f.bytes, boot.vramGb, boot.ramGb) : null
                  const inUse = f.use && (f.use === 'ckpt' ? current === f.name : current === f.use)
                  const title = f.title ?? modelName(f.name)
                  return (
                    <li key={key} className="model-row">
                      <div className="model-info">
                        <span>{title}</span>
                        <small>
                          <span className="model-file">{fileName(f.name)}</span>
                          {' · '}
                          {f.bytes ? size(f.bytes) : 'tamanho desconhecido'}
                          {fit && (
                            <>
                              {' · '}
                              <b className="tpl-fit" data-level={fit.level} title={fit.text}>
                                {fit.short}
                              </b>
                            </>
                          )}
                          {!f.own && ' · de outra instalação'}
                        </small>
                        {f.usedBy.length > 0 && <small title={f.usedBy.join('\n')}>Usado por: {names(f.usedBy)}</small>}
                      </div>
                      {inUse ? (
                        <small className="in-use">Em uso</small>
                      ) : f.use ? (
                        <button className="btn small" onClick={() => onUse(f.use === 'ckpt' ? f.name : f.use!)}>
                          Usar
                        </button>
                      ) : null}
                      {f.own && (
                        <button className="btn small" disabled={busy} onClick={() => setConfirm(key)}>
                          Remover
                        </button>
                      )}
                      {confirm === key && (
                        <div className="ext-confirm" role="alertdialog" aria-label={`Remover ${title}`}>
                          <p>
                            Apagar {title} ({size(f.bytes)}) do disco?{' '}
                            {f.breaks.length > 0 && <b>Param de funcionar: {names(f.breaks)}. </b>}
                            Não dá para desfazer: para usar de novo, é preciso baixar outra vez.
                          </p>
                          <div>
                            <button className="btn small" onClick={() => setConfirm(null)}>
                              Cancelar
                            </button>
                            <button className="btn small primary" onClick={() => remove(f)}>
                              Apagar
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}

      {toDownload.length > 0 && (
        <div className="model-group">
          <h2>Para baixar</h2>
          <ul className="rows">
            {toDownload.map(m => {
              const fit = fitOf(m.size, boot.vramGb, boot.ramGb)
              const p = progress[m.name]
              const pct = p?.total ? Math.floor((p.received / p.total) * 100) : 0
              return (
                <li key={m.name} className="model-row">
                  <div className="model-info">
                    <span>{m.title}</span>
                    <small>
                      {gbs(m.size)} no total · faltam {m.missing} {m.missing === 1 ? 'arquivo' : 'arquivos'}
                      {fit && (
                        <>
                          {' · '}
                          <b className="tpl-fit" data-level={fit.level} title={fit.text}>
                            {fit.short}
                          </b>
                        </>
                      )}
                    </small>
                    {m.note && <small>{m.note}</small>}
                  </div>
                  {p ? (
                    <div className="tpl-progress" role="progressbar" aria-label={`Baixando ${m.title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                      <span>
                        Arquivo {p.index} de {p.count} · {pct}%
                      </span>
                      <i style={{ width: `${pct}%` }} />
                    </div>
                  ) : (
                    <button className="btn small" onClick={() => window.api.download(m.name, true).catch(err => setError(message(err)))}>
                      Baixar
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <button className="btn" onClick={() => window.api.openModelsFolder('checkpoints')}>
        Abrir pasta de modelos
      </button>
    </section>
  )
}

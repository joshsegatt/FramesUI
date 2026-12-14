import { useEffect, useMemo, useState } from 'react'
import { fitOf, gbs } from './fit'
import { downloadText } from '../engine/speed.mjs'
import { msg, tr, trn } from '../i18n.mjs'
import type { BootInfo, DownloadEvent, Template } from './frames'

type Progress = Extract<DownloadEvent, { received: number }>

// O Electron prefixa os erros do processo principal; o usuário só precisa da mensagem.
const message = (err: unknown) => String(err instanceof Error ? err.message : err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

// Objetivos, na língua do Frames (a categoria do motor fica só na busca).
const OBJECTIVES: { key: Template['objective'] | ''; label: string }[] = [
  { key: '', label: msg('All') },
  { key: 'create', label: msg('Create image') },
  { key: 'edit', label: msg('Edit image') },
  { key: 'video', label: msg('Video') },
  { key: 'tools', label: msg('Tools') },
  { key: 'other', label: msg('Other (nodes)') },
]
const OBJECTIVE_NAME: Record<Template['objective'], string> = { create: msg('Create image'), edit: msg('Edit image'), video: msg('Video'), tools: msg('Tools'), other: msg('Other') }

type Props = { boot: BootInfo; onUse: (name: string) => void; onNodes: (name: string, title: string) => void; onExtension: (id: string) => void }

// Ordem da galeria: o que já dá para usar primeiro, depois o que cabe, o que fica lento e o que não cabe.
const RANK = { ok: 1, slow: 2, no: 3 } as const
// Famílias com versões GGUF menores (Flux, Qwen-Image, Wan): a extensão GGUF da lista carrega elas.
const GGUF_FAMILY = /flux|qwen|wan2?[._-]?\d/i

/** Fluxos prontos por objetivo, com o que cabe na placa e o que falta baixar. Usar abre no modo simples; os nós ficam a um clique. */
export function Templates({ boot, onUse, onNodes, onExtension }: Props) {
  const [list, setList] = useState<Template[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [objective, setObjective] = useState<Template['objective'] | ''>('')
  // Placa de até 8 GB começa só com o que cabe: o resto seria uma parede de "Não cabe".
  const [onlyFit, setOnlyFit] = useState(boot.vramGb > 0 && boot.vramGb <= 8)
  const [onlyReady, setOnlyReady] = useState(false)
  const [progress, setProgress] = useState<Record<string, Progress>>({})
  const [failed, setFailed] = useState<Record<string, string>>({})

  const load = () =>
    window.api
      .templates()
      .then(setList)
      .catch(err => setError(message(err)))

  useEffect(() => {
    load()
    return window.api.onDownload(ev => {
      if ('done' in ev || 'error' in ev) {
        setProgress(p => {
          const { [ev.template]: _, ...rest } = p
          return rest
        })
        if ('error' in ev) setFailed(f => ({ ...f, [ev.template]: ev.error }))
        else load() // modelos novos: status "pronto" vem do motor
      } else setProgress(p => ({ ...p, [ev.template]: ev }))
    })
  }, [])

  const fit = (t: Template) => fitOf(t.size, boot.vramGb, boot.ramGb)
  const counts = useMemo(() => {
    const c: Record<string, number> = { '': list?.length ?? 0 }
    for (const t of list ?? []) c[t.objective] = (c[t.objective] ?? 0) + 1
    return c
  }, [list])
  // Capa de cada objetivo: o primeiro fluxo dele que tem imagem.
  const covers = useMemo(() => {
    const c: Record<string, string | undefined> = {}
    for (const o of OBJECTIVES) c[o.key] = (list ?? []).find(t => (!o.key || t.objective === o.key) && t.thumb)?.thumb ?? undefined
    return c
  }, [list])
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = (list ?? []).filter(
      t =>
        (!objective || t.objective === objective) &&
        (!onlyReady || t.models.every(m => m.installed)) &&
        (!onlyFit || t.size === 0 || fit(t)?.level === 'ok') && // sem modelo para baixar, sempre cabe
        (!q || `${t.title} ${t.description} ${t.category} ${t.tags.join(' ')}`.toLowerCase().includes(q)),
    )
    const rank = (t: Template) => (t.models.every(m => m.installed) ? 0 : (RANK[fit(t)?.level ?? 'no'] ?? 3))
    return filtered.sort((a, b) => rank(a) - rank(b)) // sort estável: dentro de cada grupo fica a ordem do motor
  }, [list, query, objective, onlyReady, onlyFit]) // eslint-disable-line react-hooks/exhaustive-deps

  const start = (name: string) => {
    setFailed(({ [name]: _, ...rest }) => rest)
    window.api.download(name).catch(err => setFailed(f => ({ ...f, [name]: message(err) })))
  }

  if (error) return <p className="muted">{tr('I could not read the templates: {0}', error)}</p>

  const fitting = (list ?? []).filter(t => fit(t)?.level === 'ok').length
  // Vitrine: até 3 fluxos já baixados que abrem no modo simples, em capa grande (só sem busca nem filtro).
  // Sai do que já passou pelos filtros, e só o que cabe na placa (sem modelo para baixar, sempre cabe).
  const featured = !query && !objective ? shown.filter(t => t.app && t.thumb && t.models.every(m => m.installed) && (fit(t)?.level ?? 'ok') === 'ok').slice(0, 3) : []
  return (
    <section className="page templates">
      <header>
        <h1>{tr('Templates')}</h1>
        <span>{list ? tr('{0} workflows · {1} fit on the {2} GB card', list.length, fitting, boot.vramGb) : tr('Loading…')}</span>
      </header>

      <div className="tpl-tools">
        <input className="tpl-search" type="search" placeholder={tr('Search by name, task or model')} value={query} onChange={e => setQuery(e.target.value)} aria-label={tr('Search templates')} />
        <label className="tpl-ready">
          <input type="checkbox" checked={onlyFit} onChange={e => setOnlyFit(e.target.checked)} />
          {tr('Fits my card')}
        </label>
        <label className="tpl-ready">
          <input type="checkbox" checked={onlyReady} onChange={e => setOnlyReady(e.target.checked)} />
          {tr('Already downloaded')}
        </label>
      </div>
      <div className="chips" role="group" aria-label={tr('Goal')}>
        {OBJECTIVES.map(o => (
          <button key={o.key || 'todos'} aria-pressed={objective === o.key} onClick={() => setObjective(o.key)}>
            {covers[o.key] && <img className="chip-thumb" src={covers[o.key]} alt="" />}
            {tr(o.label)} <span className="chip-count">{counts[o.key] ?? 0}</span>
          </button>
        ))}
      </div>

      {featured.length > 0 && (
        <section className="tpl-featured" aria-label={tr('Ready to use')}>
          {featured.map(t => (
            <button key={t.name} className="feature" onClick={() => onUse(t.name)} aria-label={tr('Use {0}', t.title)}>
              <img src={t.thumb!} alt="" />
              <i className="feature-badge">{tr('Ready')}</i>
              <span>
                <b>{t.title}</b>
                <em>{t.summary}</em>
              </span>
            </button>
          ))}
        </section>
      )}

      <ul className="tpl-grid">
        {shown.filter(t => !featured.includes(t)).map(t => {
          const missing = t.models.filter(m => !m.installed)
          const p = progress[t.name]
          const pct = p?.total ? Math.floor((p.received / p.total) * 100) : 0
          const f = fit(t)
          return (
            <li key={t.name} className="tpl">
              <button className="tpl-thumb" onClick={() => (t.app ? onUse(t.name) : onNodes(t.name, t.title))} aria-label={t.app ? tr('Use {0}', t.title) : tr('Open {0} in nodes', t.title)}>
                {t.thumb ? <img src={t.thumb} alt="" loading="lazy" /> : <span>{tr(OBJECTIVE_NAME[t.objective])}</span>}
              </button>
              <div className="tpl-body">
                <h2 title={t.title}>{t.title}</h2>
                <p title={t.description}>{t.summary}</p>
                <small>
                  {tr(OBJECTIVE_NAME[t.objective])}
                  {t.size > 0 && ` · ${gbs(t.size)}`}
                  {f && (
                    <>
                      {' · '}
                      <b className="tpl-fit" data-level={f.level} title={f.text}>
                        {f.short}
                      </b>
                    </>
                  )}
                </small>
              </div>
              <div className="tpl-foot">
                {p ? (
                  <div className="tpl-progress" role="progressbar" aria-label={tr('Downloading {0}', t.title)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                    <span>
                      {downloadText(p)}
                    </span>
                    <i style={{ width: `${pct}%` }} />
                  </div>
                ) : missing.length ? (
                  <span className="tpl-status">
                    {trn(missing.length, '{0} file missing', '{0} files missing')}
                  </span>
                ) : (
                  <span className="tpl-status ok">{tr('Ready')}</span>
                )}
                {p ? (
                  <button className="btn small" onClick={() => window.api.cancelDownload(t.name)}>
                    {tr('Cancel')}
                  </button>
                ) : missing.length > 0 ? (
                  <button className="btn small" onClick={() => start(t.name)} title={missing.map(m => m.name).join('\n')}>
                    {tr('Download')}
                  </button>
                ) : null}
                {t.app ? (
                  <>
                    <button className="link" onClick={() => onNodes(t.name, t.title)} title={tr('Open this workflow in the node editor')}>
                      {tr('View nodes')}
                    </button>
                    <button className="btn small" onClick={() => onUse(t.name)}>
                      {tr('Use')}
                    </button>
                  </>
                ) : (
                  <button className="btn small" onClick={() => onNodes(t.name, t.title)} title={t.appReason ?? undefined}>
                    {tr('Open in nodes')}
                  </button>
                )}
              </div>
              {failed[t.name] && <p className="tpl-error">{failed[t.name]}</p>}
              {f?.level === 'no' && t.models.some(m => GGUF_FAMILY.test(m.name)) && (
                <p className="tpl-hint">
                  {tr('Does not fit as it is. Flux, Qwen and Wan models usually have smaller GGUF versions, which the GGUF extension loads in the nodes.')}{' '}
                  <button className="link" onClick={() => onExtension('ComfyUI-GGUF')}>
                    {tr('See extension')}
                  </button>
                </p>
              )}
            </li>
          )
        })}
      </ul>
      {list && !shown.length && <p className="muted">{tr('No workflow matches this filter.')}</p>}
    </section>
  )
}

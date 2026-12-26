import { CheckIcon, MagnifyingGlassIcon, SlidersHorizontalIcon } from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { fitOf, gbs, type Fit } from './fit'
import { limitOf } from '../engine/licenses.mjs'
import { downloadText } from '../engine/speed.mjs'
import { msg, num, tr, trn } from '../i18n.mjs'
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

/** Objetivo, tamanho do download, se cabe na placa e o que a licença limita: a linha de dados do cartão. */
function Meta({ t, fit }: { t: Template; fit: Fit | null }) {
  const limit = limitOf(t.models.map(m => m.name))
  return (
    <small className="tpl-meta">
      {tr(OBJECTIVE_NAME[t.objective])}
      {t.size > 0 && ` · ${gbs(t.size)}`}
      {fit && (
        <>
          {' · '}
          <i className="tpl-fit" data-level={fit.level} title={fit.text}>
            {fit.short}
          </i>
        </>
      )}
      {limit && (
        <>
          {' · '}
          <span title={tr(limit.text)}>{tr(limit.short)}</span>
        </>
      )}
    </small>
  )
}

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
  // Vitrine: até 3 fluxos já baixados que abrem no modo simples, no começo da grade (só sem busca nem filtro).
  // Sai do que já passou pelos filtros, e só o que cabe na placa (sem modelo para baixar, sempre cabe).
  const featured = !query && !objective ? shown.filter(t => t.app && t.thumb && t.models.every(m => m.installed) && (fit(t)?.level ?? 'ok') === 'ok').slice(0, 3) : []
  const filters = Number(onlyFit) + Number(onlyReady)
  return (
    <section className="page templates">
      <header>
        <div className="page-title">
          <h1>{tr('Templates')}</h1>
          <span>{list ? tr('{0} workflows · {1} fit on the {2} GB card', num(list.length), num(fitting), num(boot.vramGb)) : tr('Loading…')}</span>
        </div>
        <div className="tpl-tools">
          <label className="search-box">
            <MagnifyingGlassIcon size={18} aria-hidden="true" />
            <input className="tpl-search" type="search" placeholder={tr('Search by name, task or model')} value={query} onChange={e => setQuery(e.target.value)} aria-label={tr('Search templates')} />
          </label>
          {/* Os dois filtros da galeria num menu nativo (fecha com Esc ou clique fora); o número diz quantos estão ligados. */}
          <button className="tpl-filter-btn" popoverTarget="tpl-filters" data-on={filters > 0 || undefined}>
            <SlidersHorizontalIcon size={18} aria-hidden="true" />
            {tr('Filters')}
            {filters > 0 && <i className="tpl-filter-count">{num(filters)}</i>}
          </button>
          <div className="menu tpl-filters" id="tpl-filters" popover="auto">
            <label className="tpl-ready">
              <input type="checkbox" checked={onlyFit} onChange={e => setOnlyFit(e.target.checked)} />
              {tr('Fits my card')}
            </label>
            <label className="tpl-ready">
              <input type="checkbox" checked={onlyReady} onChange={e => setOnlyReady(e.target.checked)} />
              {tr('Already downloaded')}
            </label>
          </div>
        </div>
        <div className="chips" role="group" aria-label={tr('Goal')}>
          {OBJECTIVES.map(o => (
            <button key={o.key || 'todos'} aria-pressed={objective === o.key} onClick={() => setObjective(o.key)}>
              {tr(o.label)} <span className="chip-count">{num(counts[o.key] ?? 0)}</span>
            </button>
          ))}
        </div>
      </header>

      {featured.length > 0 && (
        <section className="tpl-featured" aria-label={tr('Ready to use')}>
          {featured.map(t => (
            <button key={t.name} className="feature" onClick={() => onUse(t.name)} aria-label={tr('Use {0}', t.title)}>
              <span className="feature-cover">
                <img src={t.thumb!} alt="" />
              </span>
              <span className="feature-body">
                <b title={t.title}>{t.title}</b>
                <em title={t.description}>{t.summary}</em>
                <Meta t={t} fit={fit(t)} />
              </span>
              <span className="feature-foot">
                <i className="feature-badge">
                  <CheckIcon size={14} weight="bold" aria-hidden="true" />
                  {tr('Ready')}
                </i>
                <span className="feature-use">{tr('Use')}</span>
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
              <div className="tpl-words">
              <div className="tpl-body">
                <h2 title={t.title}>{t.title}</h2>
                <Meta t={t} fit={f} />
              </div>
              {/* O resto sobe com o mouse ou o foco (pages.css); baixando ou com erro, fica à vista. */}
              <div className="tpl-more">
              <div>
              <div className="tpl-body">
                <p title={t.description}>{t.summary}</p>
              </div>
              <div className="tpl-foot">
                {p ? (
                  <div className="tpl-progress" role="progressbar" aria-label={tr('Downloading {0}', t.title)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                    <span>{downloadText(p)}</span>
                    <i style={{ width: `${pct}%` }} />
                  </div>
                ) : missing.length ? (
                  <span className="tpl-status">{trn(missing.length, '{0} file missing', '{0} files missing')}</span>
                ) : (
                  <span className="tpl-status ok">
                    <CheckIcon size={14} weight="bold" aria-hidden="true" />
                    {tr('Ready')}
                  </span>
                )}
                <div className="tpl-actions">
                  {t.app && (
                    <button className="link" onClick={() => onNodes(t.name, t.title)} title={tr('Open this workflow in the node editor')}>
                      {tr('View nodes')}
                    </button>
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
                    <button className="btn small" onClick={() => onUse(t.name)}>
                      {tr('Use')}
                    </button>
                  ) : (
                    <button className="btn small" onClick={() => onNodes(t.name, t.title)} title={t.appReason ?? undefined}>
                      {tr('View nodes')}
                    </button>
                  )}
                </div>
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
              </div>
              </div>
              </div>
            </li>
          )
        })}
      </ul>
      {list && !shown.length && <p className="muted">{tr('No workflow matches this filter.')}</p>}
    </section>
  )
}

import { MagnifyingGlassIcon } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { getLang, num, tr } from '../i18n.mjs'
import type { BootInfo, ExtensionInfo } from './frames'
import { Hero } from './Stage'
import { useKept } from './kept'
import { message } from './message'

const size = (bytes: number) => (bytes < 2 ** 20 ? tr('{0} KB', Math.max(1, Math.round(bytes / 1024))) : tr('{0} MB', num(bytes / 2 ** 20, 1)))
const day = (iso: string) => new Date(`${iso}T00:00`).toLocaleDateString(getLang())

type Props = { boot: BootInfo; onBoot: (info: BootInfo) => void; focus: string | null; onFocusDone: () => void }

/** Extensões da lista curada: instalar (com aviso), ligar, desligar e remover. */
export function Extensions({ boot, onBoot, focus, onFocusDone }: Props) {
  const [list, setList] = useState<ExtensionInfo[] | null>(null)
  const [step, setStep] = useState<{ id: string; step: string } | null>(null)
  const [confirm, setConfirm] = useState<{ id: string; action: 'install' | 'remove' } | null>(null)
  const [failed, setError] = useKept('extensions.error', '')
  /** A leitura ao abrir a página: some quando uma dá certo. */
  const [unread, setUnread] = useState('')
  const error = failed || unread
  const [query, setQuery] = useState('')
  // Ocupado desde o clique (o primeiro aviso de etapa do processo principal demora um pouco a chegar).
  const [pending, setPending] = useKept('extensions.pending', false)

  useEffect(() => window.api.onExtension(ev => setStep(ev.step ? { id: ev.id, step: ev.step } : null)), [])
  // Lida de novo quando uma instalação termina: ela pode ter começado antes de a pessoa sair da página e voltar.
  useEffect(() => {
    window.api.extensions().then(l => (setList(l), setUnread('')), err => setUnread(message(err)))
  }, [pending]) // eslint-disable-line react-hooks/exhaustive-deps

  // Vindo do editor ("este fluxo precisa da extensão X"): já abre o aviso de instalar daquela.
  useEffect(() => {
    if (!focus || !list) return
    const ext = list.find(e => e.id === focus)
    if (ext && !ext.installed) setConfirm({ id: focus, action: 'install' })
    document.getElementById(`ext-${focus}`)?.scrollIntoView({ block: 'center' })
    onFocusDone()
  }, [focus, list]) // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (run: () => Promise<{ list: ExtensionInfo[]; boot: BootInfo }>) => {
    setConfirm(null)
    setError('')
    setPending(true)
    try {
      const r = await run()
      setList(r.list)
      onBoot(r.boot)
    } catch (err) {
      setError(message(err))
    } finally {
      setPending(false)
    }
  }

  const titles = (ids: string[]) => ids.map(id => list?.find(e => e.id === id)?.title ?? id).join(', ')
  const busy = !!step || pending
  const words = query.trim().toLocaleLowerCase()
  const shown = list?.filter(e => `${e.title} ${e.description} ${e.repo}`.toLocaleLowerCase().includes(words)) ?? []

  return (
    <section className="page stage-page extensions">
      <div className="studio-stage">
      <Hero name={tr('Extensions')} title={tr('More nodes for your workflows')}>
        {tr('Node packs made by the community. They run on your computer with your permissions, so FramesUI only installs the ones on this list, in a reviewed version, and checks the code every time the engine starts.')}
      </Hero>
      <div className="ext-find">
        <p className="muted ext-count">{list ? tr('{0} of {1} installed', list.filter(e => e.installed).length, list.length) : tr('Loading…')}</p>
        <label className="search-box">
          <MagnifyingGlassIcon size={18} aria-hidden="true" />
          <input className="tpl-search" type="search" placeholder={tr('Search by name or what it does')} aria-label={tr('Search by name or what it does')} value={query} onChange={e => setQuery(e.target.value)} />
        </label>
      </div>

      {boot.extensions.off.length > 0 && (
        <p className="ext-alert" role="alert">
          {tr('The engine did not start with {0}. FramesUI started without it and left it off.', titles(boot.extensions.off))}
        </p>
      )}
      {boot.extensions.refused.length > 0 && (
        <p className="ext-alert" role="alert">
          {tr('The code of {0} is different from the reviewed version and was not loaded. Remove it and install it again.', titles(boot.extensions.refused))}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {list && !shown.length && <p className="muted">{tr('Nothing found for "{0}".', query.trim())}</p>}
      {shown.length > 0 && (
        <ul className="ext-list">
          {shown.map(e => {
            const working = step?.id === e.id
            return (
              <li key={e.id} id={`ext-${e.id}`} data-installed={e.installed || undefined}>
                <div className="ext-info">
                  <div className="ext-title">
                    <h2>{e.title}</h2>
                    <span className={`ext-state${e.installed ? '' : ' sr-only'}`} data-on={e.enabled || undefined}>
                      {e.installed ? (e.enabled ? tr('On') : tr('Off')) : tr('Not installed')}
                    </span>
                  </div>
                  <p>{e.description}</p>
                  <small>
                    {tr('by {0} · {1} · version {2} from {3} · {4} nodes · {5}', e.repo.split('/')[0], e.license, e.version, day(e.date), e.nodes, size(e.bytes))}
                  </small>
                  {e.notes.map(n => (
                    <small key={n} className="ext-note">
                      {n}
                    </small>
                  ))}
                </div>
                <div className="ext-actions">
                  {working ? (
                    <span className="ext-step" role="status">
                      <i className="ext-spin" aria-hidden="true" />
                      {step!.step}
                    </span>
                  ) : e.installed ? (
                    <>
                      <button className="btn small" disabled={busy} onClick={() => act(() => window.api.enableExtension(e.id, !e.enabled))}>
                        {e.enabled ? tr('Turn off') : tr('Turn on')}
                      </button>
                      <button className="btn small" disabled={busy} onClick={() => setConfirm({ id: e.id, action: 'remove' })}>
                        {tr('Remove')}
                      </button>
                    </>
                  ) : (
                    <button className="btn small" disabled={busy} onClick={() => setConfirm({ id: e.id, action: 'install' })}>
                      {tr('Install')}
                    </button>
                  )}
                </div>
                {confirm?.id === e.id && (
                  <div className="ext-confirm" role="alertdialog" aria-label={confirm.action === 'install' ? tr('Install {0}', e.title) : tr('Remove {0}', e.title)}>
                    <p>
                      {confirm.action === 'install'
                        ? tr('{0} is third-party code and will run on your computer with your permissions. FramesUI installs the reviewed version {1}, checks the code and does not let it change PyTorch. If anything fails, it undoes everything.', e.title, e.version)
                        : tr("Removing deletes the {0} folder and puts the engine's libraries back to how they were before the extensions.", e.title)}
                    </p>
                    <div>
                      <button className="btn small" onClick={() => setConfirm(null)}>
                        {tr('Cancel')}
                      </button>
                      <button
                        className="btn small primary"
                        onClick={() => act(() => (confirm.action === 'install' ? window.api.installExtension(e.id) : window.api.removeExtension(e.id)))}
                      >
                        {confirm.action === 'install' ? tr('Install anyway') : tr('Remove')}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      </div>
    </section>
  )
}

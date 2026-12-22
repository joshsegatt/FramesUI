// Ajustes > Geral > Backup: copiar tudo o que a pessoa fez para uma pasta e trazer de volta (src/engine/backup.mjs).
// O andamento fica fora do componente: sair de Ajustes não para o backup, e voltar mostra onde ele está.
import { useSyncExternalStore } from 'react'
import { num, tr, trn } from '../i18n.mjs'
import { confirmDelete } from './Confirm'
import { size } from './fit'

type State = { doing?: 'make' | 'restore'; pct: number; stopping?: boolean; done?: string; folder?: string }
let state: State = { pct: 0 }
const listeners = new Set<() => void>()
const set = (next: State) => {
  state = next
  listeners.forEach(l => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
window.api.onBackupStep(s => state.doing && set({ ...state, pct: s.total ? Math.floor((s.done / s.total) * 100) : 100 }))

const message = (err: unknown) => String(err instanceof Error ? err.message : err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
const day = (at: number) => new Date(at).toLocaleString(document.documentElement.lang || undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** O que a busca de Ajustes procura em cada linha. */
export const BACKUP_ROWS = [
  { id: 'backup-make', text: () => [tr('Backup'), tr('Back up what you made'), tr('Copies your History with the images and videos, Agent chats, carousels, films and settings to a folder you choose. Models are not included: they can be downloaded again.')] },
  { id: 'backup-restore', text: () => [tr('Backup'), tr('Restore a backup'), tr('Adds what is in the backup to what is already here. Nothing is replaced or deleted.')] },
]

export function Backup({ show, setError, onRestored }: { show: (id: string) => boolean; setError: (text: string) => void; onRestored: (now: { lang: string; setting: string }) => void }) {
  const now = useSyncExternalStore(subscribe, () => state)
  const work = async (doing: 'make' | 'restore', run: () => Promise<{ text: string; folder?: string } | null>) => {
    setError('')
    set({ doing, pct: 0 })
    try {
      const r = await run()
      set({ pct: 0, done: r?.text, folder: r?.folder })
    } catch (err) {
      set({ pct: 0 })
      setError(message(err))
    }
  }
  const make = () =>
    work('make', async () => {
      const r = await window.api.backupMake()
      return r && { text: trn(r.results, 'Backup ready: {0} result, {1}.', 'Backup ready: {0} results, {1}.', size(r.bytes)), folder: r.folder }
    })
  const restore = () =>
    work('restore', async () => {
      const b = await window.api.backupPick()
      if (!b) return null
      const yes = await confirmDelete({
        title: tr('Restore this backup?'),
        text: [
          tr('Made on {0}.', day(b.at)),
          [trn(b.results, '{0} result', '{0} results'), trn(b.chats, '{0} Agent chat', '{0} Agent chats'), trn(b.documents, '{0} carousel or film', '{0} carousels and films')].join(' · '),
          tr('Everything is added to what is already here, and nothing is deleted. Language and writing settings become the ones in the backup.'),
        ],
        action: tr('Restore'),
        safe: true,
      })
      if (!yes) return null
      const r = await window.api.backupRestore()
      if (!r) return null
      onRestored(r)
      const none = !r.results && !r.chats && !r.documents
      return { text: none ? tr('Everything in this backup was already here.') : tr('Restored: {0}.', [trn(r.results, '{0} result', '{0} results'), trn(r.chats, '{0} Agent chat', '{0} Agent chats'), trn(r.documents, '{0} carousel or film', '{0} carousels and films')].join(' · ')) }
    })
  const row = (id: 'backup-make' | 'backup-restore', doing: 'make' | 'restore', label: string, go: () => void) => {
    const [, name, desc] = BACKUP_ROWS.find(r => r.id === id)!.text()
    const on = now.doing === doing
    return (
      <div className="set-row" hidden={!show(id)} data-backup={doing}>
        <span className="set-text">
          <b>{name}</b>
          <span className="set-desc">{desc}</span>
        </span>
        <span className="set-get">
          {on && now.pct > 0 ? (
            <>
              <button
                className="btn small"
                disabled={now.stopping}
                onClick={() => {
                  set({ ...now, stopping: true })
                  void window.api.backupStop()
                }}
              >
                {tr('Stop')}
              </button>
              <small role="status">{num(now.pct)}%</small>
            </>
          ) : (
            <button className="btn small" onClick={go} disabled={!!now.doing} aria-busy={on}>
              {label}
            </button>
          )}
        </span>
      </div>
    )
  }
  return (
    <div className="set-card">
      {row('backup-make', 'make', tr('Back up'), () => void make())}
      {row('backup-restore', 'restore', tr('Restore…'), () => void restore())}
      {now.done && (
        <p className="set-status backup-done" role="status">
          {now.done}{' '}
          {now.folder && (
            <button className="link" onClick={() => void window.api.backupOpen()}>
              {tr('Open folder')}
            </button>
          )}
        </p>
      )}
    </div>
  )
}

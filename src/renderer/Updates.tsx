// A versão do app em Ajustes: o aviso de que saiu uma nova, o interruptor de atualizar sozinho e a volta à anterior (updatehost.mjs).
import { useEffect, useState } from 'react'
import { num, tr } from '../i18n.mjs'
import { confirmDelete } from './Confirm'
import type { UpdateState } from './frames'
import { message } from './message'
import { Toggle } from './Toggle'

/** O que a busca de Ajustes procura em cada linha. */
export const UPDATE_ROWS = [
  { id: 'update-auto', text: () => [tr('Updates'), tr('Update by itself'), tr('Off: FramesUI tells you when a new version is out, and you choose. On: it downloads in the background and installs when you close the app.')] },
  { id: 'update-back', text: () => [tr('Updates'), tr('Go back to the version before'), tr('For when an update breaks something for you. Your results and settings stay.')] },
]

export const readyText = (u: UpdateState) => (u.back ? tr('Restart and go back to {0}', u.version) : tr('Restart and update to {0}', u.version))

/** Ao lado da versão instalada. */
export function UpdateStatus({ setError }: { setError: (text: string) => void }) {
  const [update, setUpdate] = useState<UpdateState | null>(null)
  useEffect(() => {
    window.api.updateState().then(setUpdate).catch(() => {})
    return window.api.onUpdate(setUpdate)
  }, [])
  const tell = (err: unknown) => setError(message(err))
  if (!update) return null
  if (update.state === 'downloading') return <small>{tr('Downloading version {0} · {1}%', update.version, num(update.percent ?? 0))}</small>
  if (update.state === 'ready')
    return (
      <button className="btn small" onClick={() => window.api.updateInstall().catch(tell)}>
        {readyText(update)}
      </button>
    )
  return (
    <div className="set-update" data-update>
      <b>{tr('Version {0} is out', update.version)}</b>
      <button className="btn small primary" onClick={() => window.api.updateDownload().catch(tell)}>
        {tr('Update')}
      </button>
      <button className="btn small" onClick={() => window.api.updateNews().catch(tell)}>
        {tr("What's new")}
      </button>
      <button className="btn small" onClick={() => window.api.updateSkip().catch(tell)}>
        {tr('Skip this version')}
      </button>
    </div>
  )
}

export function Updates({ show, setError }: { show: (id: string) => boolean; setError: (text: string) => void }) {
  const [auto, setAuto] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  useEffect(() => void window.api.updateOptions().then(o => setAuto(o.auto), () => {}), [])
  const goBack = async () => {
    setBusy(true)
    setNote('')
    try {
      const version = await window.api.updatePrevious()
      if (!version) return setNote(tr('There is no earlier version to go back to.'))
      const yes = await confirmDelete({
        title: tr('Go back to version {0}?', version),
        text: [tr('It downloads now and installs when you restart. Your results and settings stay, and FramesUI stops updating by itself.')],
        action: tr('Go back'),
        safe: true,
      })
      if (!yes) return
      await window.api.updateBack(version)
      setAuto(false)
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="set-card">
      <Toggle
        hidden={!show('update-auto')}
        label={tr('Update by itself')}
        desc={tr('Off: FramesUI tells you when a new version is out, and you choose. On: it downloads in the background and installs when you close the app.')}
        checked={auto}
        onChange={on => {
          setAuto(on)
          window.api.setAutoUpdate(on).catch(err => (setAuto(!on), setError(message(err))))
        }}
      />
      <div className="set-row" hidden={!show('update-back')}>
        <span className="set-text">
          <b>{tr('Go back to the version before')}</b>
          <span className="set-desc" role="status">
            {note || tr('For when an update breaks something for you. Your results and settings stay.')}
          </span>
        </span>
        <button className="btn small" disabled={busy} aria-busy={busy} onClick={() => void goBack()} data-back>
          {tr('Go back')}
        </button>
      </div>
    </div>
  )
}

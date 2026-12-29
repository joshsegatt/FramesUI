import { FolderOpenIcon } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { num, tr, trn } from '../i18n.mjs'
import type { BootInfo } from './frames'
import { message } from './message'

/** As pastas de outros programas cujos modelos aparecem aqui, sem copiar nada. O motor lê a lista ao ligar, então mudar religa ele. */
export function OtherModels({ onChanged }: { onChanged: (info: BootInfo | null) => void }) {
  const [list, setList] = useState<{ root: string; models: number | null }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = () => window.api.otherModels().then(setList)
  useEffect(() => {
    load().catch(err => setError(message(err)))
  }, [])
  const change = async (go: () => Promise<BootInfo | null>) => {
    setBusy(true)
    setError('')
    let info: BootInfo | null = null
    try {
      info = await go()
      await load()
    } catch (err) {
      setError(message(err))
    }
    // Também quando não deu certo: o motor religou do mesmo jeito, e a lista que a página lia nessa hora se perdeu.
    onChanged(info)
    setBusy(false)
  }
  return (
    <section className="models-storage models-other" aria-label={tr('Models from another program')} aria-busy={busy}>
      <FolderOpenIcon size={20} aria-hidden="true" />
      <div>
        <b>{tr('Models from another program')}</b>
        <small role="status">{busy ? tr('Restarting the engine') : tr('Already have models in another program on this computer? Choose its folder and they show up here. Nothing is copied or deleted.')}</small>
      </div>
      <button className="btn" disabled={busy} onClick={() => change(window.api.addOtherModels)} data-other-add>
        {tr('Choose folder')}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {list.length > 0 && (
        <ul>
          {list.map(({ root, models }) => (
            <li key={root}>
              <div>
                <span title={root}>{root}</span>
                <small>{models === null ? tr('This folder is not on the computer now.') : trn(models, '{0} model', '{0} models', num(models))}</small>
              </div>
              <button className="btn" disabled={busy} onClick={() => change(() => window.api.removeOtherModels(root))} aria-label={tr('Stop using {0}', root)}>
                {tr('Stop using')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// Ajustes: idioma, tradução do que a pessoa escreve, Wikipédia do Agente, modo de memória da placa, agentes de fora (MCP) e o
// diagnóstico. O estado mora no App (outras telas usam o mesmo); aqui só a página.
import type { Dispatch, ReactNode, SetStateAction } from 'react'
import { AgentsSettings } from './Agents'
import { LANGS, msg, tr } from '../i18n.mjs'
import type { BootInfo, MemorySetting } from './frames.d.ts'

export const MEMORY_MODES: { key: MemorySetting; label: string; text: string }[] = [
  { key: 'auto', label: msg('Automatic'), text: msg('Economy on cards with up to 8 GB; Maximum quality on larger ones.') },
  { key: 'economy', label: msg('Economy'), text: msg('Model weights in fp8: uses about half the memory, with a small loss of detail.') },
  { key: 'max', label: msg('Maximum quality'), text: msg("Weights at their original precision. What does not fit on the card stays in the PC's memory, more slowly.") },
]

const message = (err: unknown) => String(err instanceof Error ? err.message : err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

interface Props {
  boot: BootInfo
  langSetting: string
  changeLang: (next: string) => void
  translate: { on: boolean; ready: boolean }
  setTranslate: Dispatch<SetStateAction<{ on: boolean; ready: boolean }>>
  agentWeb: boolean
  setAgentWeb: Dispatch<SetStateAction<boolean>>
  memoryBusy: boolean
  busy: boolean
  changeMemory: (next: MemorySetting) => void
  modeName: string
  error: string
  setError: (text: string) => void
  diagButton: ReactNode
}

export function Settings({ boot, langSetting, changeLang, translate, setTranslate, agentWeb, setAgentWeb, memoryBusy, busy, changeMemory, modeName, error, setError, diagButton }: Props) {
  return (
    <section className="page settings">
      <header>
        <h1>{tr('Settings')}</h1>
        <span>{tr('{0} · {1} GB on the card · {2} GB in the PC', boot.gpu, boot.vramGb, boot.ramGb)}</span>
      </header>
      <h2 id="lang-title">{tr('Language')}</h2>
      <div className="field lang">
        <select value={langSetting} onChange={e => changeLang(e.target.value)} aria-labelledby="lang-title">
          <option value="auto">{tr('Same as Windows')}</option>
          {Object.entries(LANGS).map(([key, name]) => (
            <option key={key} value={key} lang={key}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <h2>{tr('Write in your language')}</h2>
      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={translate.on}
          onChange={e => {
            const on = e.target.checked
            setTranslate(t => ({ ...t, on }))
            window.api.setTranslate(on).catch(err => setError(message(err)))
          }}
        />
        <span className="track" aria-hidden="true" />
        {tr('Translate what I write into English before generating')}
      </label>
      <p className="muted">
        {translate.ready
          ? tr('The models follow English best. The translation is done on your computer, by a model you already have, and the result shows the English text.')
          : tr('None of the models on this computer can translate yet. Download Z-Image-Turbo or Krea-2 on the Models page: they bring one that can.')}
      </p>
      <h2>{tr('Agent')}</h2>
      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={agentWeb}
          onChange={e => {
            const on = e.target.checked
            setAgentWeb(on)
            window.api.setAgentWeb(on).catch(err => (setAgentWeb(!on), setError(message(err))))
          }}
        />
        <span className="track" aria-hidden="true" />
        {tr('Let the agent look things up on Wikipedia')}
      </label>
      <p className="muted">{tr('Off until you turn it on. When the agent does not know a real place, person or work, it searches the English Wikipedia. Only the search words leave this computer: not your images, your history or what you wrote.')}</p>
      <h2>{tr('Graphics card memory')}</h2>
      <div className="modes" role="radiogroup" aria-label={tr('Memory mode')}>
        {MEMORY_MODES.map(m => (
          <button key={m.key} role="radio" aria-checked={boot.memory.setting === m.key} onClick={() => changeMemory(m.key)} disabled={memoryBusy || busy}>
            <b>{tr(m.label)}</b>
            <small>{tr(m.text)}</small>
          </button>
        ))}
      </div>
      <p className="muted" role="status">
        {memoryBusy ? tr('Starting the engine again in the chosen mode…') : boot.memory.setting === 'auto' ? tr('In use now: {0}, chosen for the {1} GB card.', modeName, boot.vramGb) : tr('In use now: {0}.', modeName)}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <AgentsSettings onError={setError} />
      <h2>{tr('Something went wrong?')}</h2>
      <p className="muted">{tr('Copies versions, card, disk and the latest errors, without your folder or your name. Nothing is sent: you paste it wherever you like.')}</p>
      {diagButton}
    </section>
  )
}

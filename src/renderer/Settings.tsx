// Ajustes: idioma, tradução do que a pessoa escreve, Wikipédia do Agente, modo de memória da placa, agentes de fora (MCP) e o
// diagnóstico. O estado mora no App (outras telas usam o mesmo); aqui só a página.
import { useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { AgentsSettings } from './Agents'
import { LANGS, msg, num, tr, trn } from '../i18n.mjs'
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
      <Library onError={setError} />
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

/**
 * Onde salvar: a pasta (ou disco) dos resultados, separada em imagens, vídeos e GIFs, e se cada resultado vai para lá sozinho
 * (desligado, só o que a pessoa salva com o botão Salvar). Os resultados de antes vão de uma vez.
 */
function Library({ onError }: { onError: (text: string) => void }) {
  const [info, setInfo] = useState<{ folder: string; custom: boolean; auto: boolean; byMonth: boolean; unsaved: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const load = () => window.api.library().then(setInfo, () => {})
  useEffect(() => {
    void load()
  }, [])
  if (!info) return null
  const set = (change: { auto?: boolean; byMonth?: boolean; reset?: boolean }) => window.api.setLibrary(change).then(load, err => onError(message(err)))
  return (
    <>
      <h2>{tr('Where your results are saved')}</h2>
      <div className="library-folder">
        <code title={info.folder}>{info.folder}</code>
        <button className="btn small" onClick={() => void window.api.libraryPick().then(load, err => onError(message(err)))}>
          {tr('Change folder')}
        </button>
        <button className="btn small" onClick={() => void window.api.libraryOpen()}>
          {tr('Open folder')}
        </button>
        {info.custom && (
          <button className="btn small" onClick={() => void set({ reset: true })}>
            {tr('Use the default folder')}
          </button>
        )}
      </div>
      <p className="muted">{tr('Images, videos and GIFs go in separate folders, with the date and the start of what you asked in the name. On the same disk as FramesUI, a saved result takes no extra space.')}</p>
      <label className="switch">
        <input type="checkbox" role="switch" checked={info.auto} onChange={e => void set({ auto: e.target.checked })} />
        <span className="track" aria-hidden="true" />
        {tr('Save every result automatically')}
      </label>
      <p className="muted">{info.auto ? tr('Every image, video and GIF you make goes to this folder.') : tr('Only what you save with the Save button goes to this folder. Everything stays in the History either way.')}</p>
      <label className="switch">
        <input type="checkbox" role="switch" checked={info.byMonth} onChange={e => void set({ byMonth: e.target.checked })} />
        <span className="track" aria-hidden="true" />
        {tr('One folder per month')}
      </label>
      {info.unsaved > 0 && (
        <div className="library-folder">
          <button
            className="btn small"
            disabled={busy}
            aria-busy={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await window.api.saveAll()
                await load()
              } catch (err) {
                onError(message(err))
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? tr('Saving…') : trn(info.unsaved, 'Save the {0} result from before', 'Save the {0} results from before')}
          </button>
          <small className="muted">{tr('{0} in the History are not in this folder yet.', num(info.unsaved))}</small>
        </div>
      )}
    </>
  )
}

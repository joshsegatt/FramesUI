// Ajustes no desenho de 2026-12-16: título e busca no alto, abas (Geral, Desempenho, Agente, Integrações MCP), seções em cartões de
// linhas (o que é e para que serve à esquerda, o controle à direita) e, ao lado, o cartão "Este computador" com a placa, a memória e o
// disco de verdade (do motor e do disco), a versão e o diagnóstico. O estado mora no App (outras telas usam o mesmo); aqui só a página.
// Todas as abas ficam no DOM (as de fora só escondidas): as provas acham os controles sem clicar na aba, e a busca mostra linhas de
// todas as abas de uma vez enquanto há texto nela.
import { CpuIcon, MagnifyingGlassIcon } from '@phosphor-icons/react'
import { useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { AgentsSettings } from './Agents'
import { Account, useAccount } from './Account'
import { Backup, BACKUP_ROWS } from './Backup'
import { search } from './search'
import { GetModel, TEXT_MODEL_ROWS, TextModels, type useTextModels } from './TextModels'
import { Toggle } from './Toggle'
import { UPDATE_ROWS, Updates, UpdateStatus } from './Updates'
import { LANGS, msg, num, tr, trn } from '../i18n.mjs'
import { gbs } from './fit'
import type { BootInfo, MemorySetting, Status, TranslateStatus } from './frames.d.ts'
import { message } from './message'

export const MEMORY_MODES: { key: MemorySetting; label: string; text: string }[] = [
  { key: 'auto', label: msg('Automatic'), text: msg('Economy on cards with up to 8 GB; Maximum quality on larger ones.') },
  { key: 'economy', label: msg('Economy'), text: msg('Compact version of the model: uses about half the memory, with a small loss of detail.') },
  { key: 'max', label: msg('Maximum quality'), text: msg("Weights at their original precision. What does not fit on the card stays in the PC's memory, more slowly.") },
]

type Tab = 'general' | 'performance' | 'agent' | 'mcp'
const TABS: { key: Tab; label: string }[] = [
  { key: 'general', label: msg('General') },
  { key: 'performance', label: msg('Performance') },
  { key: 'agent', label: msg('Agent') },
  { key: 'mcp', label: msg('MCP integrations') },
]
// A mesma chave do "Rodar sem perguntar" da caixa do Agente (AgentChat.tsx lê ao abrir; as duas telas não ficam abertas juntas).
const AUTO = 'frames-agent-auto'


type LibraryInfo = { folder: string; custom: boolean; auto: boolean; byMonth: boolean; flow: boolean; unsaved: number }

interface Props {
  boot: BootInfo
  langSetting: string
  changeLang: (next: string) => void
  translate: TranslateStatus
  setTranslate: Dispatch<SetStateAction<TranslateStatus>>
  texts: ReturnType<typeof useTextModels>
  agentWeb: boolean
  setAgentWeb: Dispatch<SetStateAction<boolean>>
  memoryBusy: boolean
  busy: boolean
  changeMemory: (next: MemorySetting) => void
  modeName: string
  error: string
  setError: (text: string) => void
  diagButton: ReactNode
  onRestored: (now: { lang: string; setting: string }) => void
}

export function Settings({ boot, langSetting, changeLang, translate, setTranslate, texts, agentWeb, setAgentWeb, memoryBusy, busy, changeMemory, modeName, error, setError, diagButton, onRestored }: Props) {
  const [tab, setTab] = useState<Tab>('general')
  const [query, setQuery] = useState('')
  const [library, setLibrary] = useState<LibraryInfo | null>(null)
  const [savingAll, setSavingAll] = useState(false)
  const [auto, setAuto] = useState(() => localStorage.getItem(AUTO) === '1')
  const [memory, setMemory] = useState<string[] | null>(null)
  const account = useAccount()

  const loadLibrary = () => window.api.library().then(setLibrary, () => {})
  useEffect(() => {
    void loadLibrary()
    window.api.agentChats().then(c => setMemory(c.memory), () => setMemory([]))
  }, [])

  const setLib = (change: { auto?: boolean; byMonth?: boolean; flow?: boolean; reset?: boolean }) => window.api.setLibrary(change).then(loadLibrary, err => setError(message(err)))

  // Cada linha com o texto que a busca procura: título da seção, nome e descrição, na língua da tela.
  const sections = {
    lang: tr('Language and translation'),
    library: tr('Where your results are saved'),
    memory: tr('Graphics card memory'),
    agent: tr('Agent'),
    mcp: tr('MCP integrations'),
  }
  const rows: { id: string; tab: Tab; text: string[] }[] = [
    { id: 'lang', tab: 'general', text: [sections.lang, tr('Language'), tr('Menus, buttons and messages of the app.'), tr('Same as Windows')] },
    {
      id: 'translate',
      tab: 'general',
      text: [sections.lang, tr('Translate to English'), tr('The models follow English best. The translation is done on your computer, by a model you already have, and the result shows the English text.')],
    },
    { id: 'enhance', tab: 'general', text: [sections.lang, tr('Improve prompt'), tr('A local model rewrites short prompts into a full description in the way each image model reads best. Text in quotes stays as written, and the result shows the prompt that was used.')] },
    { id: 'folder', tab: 'general', text: [sections.library, tr('Results folder'), library?.folder ?? '', tr('Images, videos and GIFs go in separate folders, with the date and the start of what you asked in the name.')] },
    { id: 'auto-save', tab: 'general', text: [sections.library, tr('Save every result automatically'), tr('Every image, video and GIF you make goes to this folder.'), tr('Only what you save with the Save button goes to this folder. Everything stays in the History either way.')] },
    { id: 'by-month', tab: 'general', text: [sections.library, tr('One folder per month'), tr('Inside Images, Videos and GIFs, a folder for each month.')] },
    { id: 'flow-in-copies', tab: 'general', text: [sections.library, tr('Keep the prompt and the nodes inside the copies'), tr('Off: copies saved from now on have no prompt or nodes inside; only the file name starts with the first words of the prompt. Older copies may still have them, and the file in the History keeps them.')] },
    ...(library && library.unsaved > 0 ? [{ id: 'save-all', tab: 'general' as Tab, text: [sections.library, tr('Results from before'), tr('{0} in the History are not in this folder yet.', num(library.unsaved))] }] : []),
    ...(account?.ready ? [{ id: 'account', tab: 'general' as Tab, text: [tr('Account'), tr('Sign in to FramesUI'), account.email ?? ''] }] : []),
    ...[...BACKUP_ROWS, ...UPDATE_ROWS].map(r => ({ id: r.id, tab: 'general' as Tab, text: r.text() })),
    ...MEMORY_MODES.map(m => ({ id: `mode-${m.key}`, tab: 'performance' as Tab, text: [sections.memory, tr('Memory mode'), tr(m.label), tr(m.text)] })),
    ...TEXT_MODEL_ROWS.map(r => ({ id: r.id, tab: 'performance' as Tab, text: [tr('Performance'), ...r.text()] })),
    {
      id: 'wiki',
      tab: 'agent',
      text: [sections.agent, tr('Let the agent look things up on Wikipedia'), tr('Off until you turn it on. When the agent does not know a real place, person or work, it searches the English Wikipedia. Only the search words leave this computer: not your images, your history or what you wrote.')],
    },
    { id: 'auto-run', tab: 'agent', text: [sections.agent, tr('Run plans without asking'), tr('Plans run as soon as they are ready. The agent can only create: it never downloads, deletes or changes settings.')] },
    { id: 'remember', tab: 'agent', text: [sections.agent, tr('What the agent remembers between requests'), ...(memory ?? [])] },
    {
      id: 'mcp',
      tab: 'mcp',
      text: [
        sections.mcp,
        'MCP',
        tr('Outside agents (MCP)'),
        tr('Allow outside agents and the command line'),
        tr('Command line'),
        'CLI',
        tr('Let AI agents on this computer, like Claude Code or Cursor, use FramesUI: generate, edit and look at your results. Only programs set up here can connect, and nothing listens on the network.'),
        tr('Connect an agent'),
        tr('What agents did'),
      ],
    },
  ]
  const typed = query.trim()
  const found = new Set(search(rows, typed, r => r.text.join(' ')).map(r => r.id))
  const tabOf = (id: string) => rows.find(r => r.id === id)?.tab
  // Com busca: as linhas que batem, de qualquer aba; sem: as da aba aberta.
  const show = (id: string) => (typed ? found.has(id) : tabOf(id) === tab)
  const any = (...ids: string[]) => ids.some(show)
  /** Sem modelo que faça isto não há o que ligar: no lugar da chave, o que baixar. */
  const missing = (id: string, label: string, why: string) => {
    const get = texts.info?.helper
    return (
      <div className="set-row" hidden={!show(id)} data-missing={id}>
        <span className="set-text">
          <b>{label}</b>
          <span className="set-desc">
            {why} {get && tr('It is downloaded once and works on this computer: {0}, {1}.', get.label, gbs(get.size))}
          </span>
        </span>
        {get && <GetModel name={get.download!} label={get.label} models={texts} />}
      </div>
    )
  }
  // Na busca, a aba de onde a seção vem (quando o nome dela não é o mesmo da seção).
  const tabLabel = (t: Tab, title: string) => {
    const name = tr(TABS.find(x => x.key === t)!.label)
    return typed && name !== title ? <small className="set-from">{name}</small> : null
  }

  const libraryIds = ['folder', 'auto-save', 'by-month', 'flow-in-copies', 'save-all']

  return (
    <section className="page settings">
      <header>
        <h1>{tr('Settings')}</h1>
        <label className="set-search">
          <MagnifyingGlassIcon size={18} aria-hidden="true" />
          <input type="search" placeholder={tr('Search settings')} aria-label={tr('Search settings')} value={query} onChange={e => setQuery(e.target.value)} />
        </label>
      </header>

      <div className="set-tabs" role="tablist" aria-label={tr('Settings')}>
        {TABS.map(t => (
          <button
            key={t.key}
            role="tab"
            data-tab={t.key}
            aria-selected={!typed && tab === t.key}
            onClick={() => {
              setTab(t.key)
              setQuery('')
            }}
          >
            {tr(t.label)}
          </button>
        ))}
      </div>

      <div className="set-body">
        <div className="set-main" role="tabpanel">
          {error && (
            <p className="error set-error" role="alert">
              {error}
            </p>
          )}
          {typed && found.size === 0 && <p className="set-none">{tr('No setting matches “{0}”.', typed)}</p>}

          {/* Geral */}
          <section className="set-section" hidden={!any('lang', 'translate', 'enhance')}>
            {tabLabel('general', sections.lang)}
            <h2>{sections.lang}</h2>
            <div className="set-card">
              <div className="set-row" hidden={!show('lang')}>
                <span className="set-text">
                  <b id="lang-title">{tr('Language')}</b>
                  <span className="set-desc">{tr('Menus, buttons and messages of the app.')}</span>
                </span>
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
              </div>
              {translate.ready ? (
                <Toggle
                  hidden={!show('translate')}
                  label={tr('Translate to English')}
                  desc={tr('The models follow English best. The translation is done on your computer, by a model you already have, and the result shows the English text.')}
                  checked={translate.on}
                  onChange={on => {
                    setTranslate(t => ({ ...t, on }))
                    window.api.setTranslate(on).catch(err => setError(message(err)))
                  }}
                />
              ) : (
                missing('translate', tr('Translate to English'), tr('No model on this computer can translate yet.'))
              )}
              {translate.writes ? (
                <Toggle
                  hidden={!show('enhance')}
                  label={tr('Improve prompt')}
                  desc={tr('A local model rewrites short prompts into a full description in the way each image model reads best. Text in quotes stays as written, and the result shows the prompt that was used.')}
                  checked={translate.enhance}
                  onChange={on => {
                    setTranslate(t => ({ ...t, enhance: on }))
                    window.api.setEnhance(on).catch(err => setError(message(err)))
                  }}
                />
              ) : (
                missing('enhance', tr('Improve prompt'), tr('No model on this computer can do this yet.'))
              )}
            </div>
          </section>

          {library && (
            <section className="set-section" hidden={!any(...libraryIds)}>
              {tabLabel('general', sections.library)}
              <h2>{sections.library}</h2>
              <div className="set-card">
                <div className="set-row" hidden={!show('folder')}>
                  <span className="set-text">
                    <b>{tr('Results folder')}</b>
                    <code className="set-path" title={library.folder}>
                      {library.folder}
                    </code>
                    <span className="set-desc">{tr('Images, videos and GIFs go in separate folders, with the date and the start of what you asked in the name.')}</span>
                  </span>
                  <span className="set-buttons library-folder">
                    <button className="btn small" onClick={() => void window.api.libraryPick().then(loadLibrary, err => setError(message(err)))}>
                      {tr('Change folder')}
                    </button>
                    <button className="btn small" onClick={() => void window.api.libraryOpen()}>
                      {tr('Open folder')}
                    </button>
                    {library.custom && (
                      <button className="btn small" onClick={() => void setLib({ reset: true })}>
                        {tr('Use the default folder')}
                      </button>
                    )}
                  </span>
                </div>
                <Toggle
                  hidden={!show('auto-save')}
                  label={tr('Save every result automatically')}
                  desc={library.auto ? tr('Every image, video and GIF you make goes to this folder.') : tr('Only what you save with the Save button goes to this folder. Everything stays in the History either way.')}
                  checked={library.auto}
                  onChange={on => void setLib({ auto: on })}
                />
                <Toggle hidden={!show('by-month')} label={tr('One folder per month')} desc={tr('Inside Images, Videos and GIFs, a folder for each month.')} checked={library.byMonth} onChange={on => void setLib({ byMonth: on })} />
                <Toggle
                  hidden={!show('flow-in-copies')}
                  label={tr('Keep the prompt and the nodes inside the copies')}
                  desc={library.flow ? tr('On: whoever gets a copy can read your prompt and open its nodes. On the same disk as FramesUI, videos take no extra space.') : tr('Off: copies saved from now on have no prompt or nodes inside; only the file name starts with the first words of the prompt. Older copies may still have them, and the file in the History keeps them.')}
                  checked={library.flow}
                  onChange={on => void setLib({ flow: on })}
                />
                {library.unsaved > 0 && (
                  <div className="set-row" hidden={!show('save-all')}>
                    <span className="set-text">
                      <b>{tr('Results from before')}</b>
                      <span className="set-desc">{tr('{0} in the History are not in this folder yet.', num(library.unsaved))}</span>
                    </span>
                    <button
                      className="btn small"
                      disabled={savingAll}
                      aria-busy={savingAll}
                      onClick={async () => {
                        setSavingAll(true)
                        try {
                          await window.api.saveAll()
                          await loadLibrary()
                        } catch (err) {
                          setError(message(err))
                        } finally {
                          setSavingAll(false)
                        }
                      }}
                    >
                      {savingAll ? tr('Saving…') : trn(library.unsaved, 'Save the {0} result from before', 'Save the {0} results from before')}
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}

          {account?.ready && <Account state={account} hidden={!show('account')} label={tabLabel('general', tr('Account'))} />}

          {/* Backup (Backup.tsx) */}
          <section className="set-section" hidden={!any('backup-make', 'backup-restore')}>
            {tabLabel('general', tr('Backup'))}
            <h2>{tr('Backup')}</h2>
            <Backup show={show} setError={setError} onRestored={onRestored} />
          </section>

          {/* Atualizações (Updates.tsx) */}
          <section className="set-section" hidden={!any('update-auto', 'update-back')}>
            {tabLabel('general', tr('Updates'))}
            <h2>{tr('Updates')}</h2>
            <Updates show={show} setError={setError} />
          </section>

          {/* Desempenho */}
          <section className="set-section" hidden={!any(...MEMORY_MODES.map(m => `mode-${m.key}`))}>
            {tabLabel('performance', sections.memory)}
            <h2 id="memory-title">{sections.memory}</h2>
            <div className="set-card">
              <div className="modes" role="radiogroup" aria-label={tr('Memory mode')}>
                {MEMORY_MODES.map(m => (
                  <button key={m.key} className="set-row" role="radio" aria-checked={boot.memory.setting === m.key} onClick={() => changeMemory(m.key)} disabled={memoryBusy || busy} hidden={!show(`mode-${m.key}`)}>
                    <span className="set-text">
                      <b>{tr(m.label)}</b>
                      <span className="set-desc">{tr(m.text)}</span>
                    </span>
                    <i className="set-radio" aria-hidden="true" />
                  </button>
                ))}
              </div>
              <p className="set-status" role="status">
                {memoryBusy ? tr('Starting the engine again in the chosen mode…') : boot.memory.setting === 'auto' ? tr('In use now: {0}, chosen for the {1} GB card.', modeName, boot.vramGb) : tr('In use now: {0}.', modeName)}
              </p>
            </div>
          </section>

          {/* Modelos de texto, por nível de PC (TextModels.tsx). */}
          <section className="set-section" hidden={!any('text-models', 'eye-models', 'prompt-models')}>
            {tabLabel('performance', tr('Text models'))}
            <h2>{tr('Text models')}</h2>
            <TextModels showText={show('text-models')} showEyes={show('eye-models')} showPrompt={show('prompt-models')} setError={setError} />
          </section>

          {/* Agente */}
          <section className="set-section" hidden={!any('wiki', 'auto-run', 'remember')}>
            {tabLabel('agent', sections.agent)}
            {/* A aba já diz o nome; na busca, sem aba escolhida, quem diz é o título. */}
            <h2 className={typed ? undefined : 'sr-only'}>{sections.agent}</h2>
            <div className="set-card">
              <Toggle
                hidden={!show('wiki')}
                label={tr('Let the agent look things up on Wikipedia')}
                desc={tr('Off until you turn it on. When the agent does not know a real place, person or work, it searches the English Wikipedia. Only the search words leave this computer: not your images, your history or what you wrote.')}
                checked={agentWeb}
                onChange={on => {
                  setAgentWeb(on)
                  window.api.setAgentWeb(on).catch(err => (setAgentWeb(!on), setError(message(err))))
                }}
              />
              <Toggle
                hidden={!show('auto-run')}
                label={tr('Run plans without asking')}
                desc={tr('Plans run as soon as they are ready. The agent can only create: it never downloads, deletes or changes settings.')}
                checked={auto}
                onChange={on => {
                  setAuto(on)
                  localStorage.setItem(AUTO, on ? '1' : '0')
                }}
              />
              {memory && (
                <div className="set-row" hidden={!show('remember')}>
                  <span className="set-text">
                    <b>{tr('What the agent remembers between requests')}</b>
                    {memory.length ? (
                      <ul className="set-memory">
                        {memory.map(m => (
                          <li key={m}>{m}</li>
                        ))}
                      </ul>
                    ) : (
                      <span className="set-desc">{tr('Nothing yet. Say “remember that my posts are 4:5” and the agent keeps it for the next requests.')}</span>
                    )}
                  </span>
                  {memory.length > 0 && <span className="set-count">{tr('Remembers {0}', num(memory.length))}</span>}
                </div>
              )}
            </div>
          </section>

          {/* Integrações MCP: a seção dos agentes de fora (Agents.tsx), no cartão. */}
          <section className="set-section" hidden={!any('mcp')}>
            {tabLabel('mcp', sections.mcp)}
            <h2 className={typed ? undefined : 'sr-only'}>{sections.mcp}</h2>
            <div className="set-card set-mcp">
              <AgentsSettings onError={setError} />
            </div>
          </section>
        </div>

        <Computer boot={boot} diagButton={diagButton} setError={setError} />
      </div>
    </section>
  )
}

/**
 * Este computador: a placa (memória de vídeo em uso, lida do motor; dormindo, nada em uso), a memória do PC, o disco da pasta de
 * dados, o estado do motor, a versão do app (e a atualização, quando há) e o diagnóstico.
 */
function Computer({ boot, diagButton, setError }: { boot: BootInfo; diagButton: ReactNode; setError: (text: string) => void }) {
  const [status, setStatus] = useState<Status | null>(null)
  useEffect(() => {
    // frames:status não segura o motor ligado (o motor que dorme continua dormindo com Ajustes aberto).
    const read = () => window.api.status().then(setStatus).catch(() => {})
    read()
    const timer = setInterval(read, 3000)
    return () => clearInterval(timer)
  }, [])
  const engine = status?.engine ?? 'on'
  const used = status?.engine === 'on' ? status.vramUsedGb : 0
  const state = { on: tr('GPU ready'), waking: tr('Waking the engine'), asleep: tr('Engine asleep, memory free') }[engine]
  return (
    <aside className="set-computer" aria-labelledby="computer-title">
      <h2 id="computer-title">
        <CpuIcon size={18} aria-hidden="true" />
        {tr('This computer')}
      </h2>
      <div className="set-fact">
        <b title={boot.gpu}>{boot.gpu}</b>
        <span>{status ? (engine === 'on' ? tr('{0} of {1} GB of VRAM', num(used, 1), num(boot.vramGb)) : state) : tr('{0} GB', num(boot.vramGb))}</span>
        <i className="set-bar" aria-hidden="true">
          <b style={{ width: `${Math.min(100, (used / Math.max(1, boot.vramGb)) * 100)}%` }} />
        </i>
      </div>
      <div className="set-fact">
        <b>{tr('Memory (RAM)')}</b>
        <span>{tr('{0} GB installed', num(boot.ramGb))}</span>
      </div>
      {status && (
        <div className="set-fact">
          <b>{tr('Disk {0}', status.disk)}</b>
          <span>{tr('{0} GB free of {1} GB', num(status.diskFreeGb), num(status.diskTotalGb))}</span>
        </div>
      )}
      <p className="set-engine" data-engine={engine}>
        <i className="dot" aria-hidden="true" />
        {state}
      </p>
      <div className="set-about">
        <span className="set-version">FramesUI {boot.version}</span>
        <UpdateStatus setError={setError} />
        <b>{tr('Something went wrong?')}</b>
        <small>{tr('Copies versions, card, disk and the latest errors, without your folder or your name. Nothing is sent: you paste it wherever you like.')}</small>
        {diagButton}
        <b>{tr('About FramesUI')}</b>
        <small>{tr('Free and open source software under the GPL-3.0 license. It comes without any warranty. Each model has its own license.')}</small>
        <span className="set-buttons">
          <button className="btn small" onClick={() => window.api.legal('license').catch(() => {})}>
            {tr('License')}
          </button>
          <button className="btn small" onClick={() => window.api.legal('notices').catch(() => {})}>
            {tr('Credits')}
          </button>
          <button className="btn small" onClick={() => window.api.support().catch(() => {})}>
            {tr('Support the project')}
          </button>
        </span>
      </div>
    </aside>
  )
}

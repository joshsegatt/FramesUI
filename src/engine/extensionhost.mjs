// @ts-check
// Extensões da lista curada (extensions.mjs), o lado do app: a lista para a tela, instalar, ligar, desligar e remover, com o motor desligado enquanto as
// bibliotecas mudam.
import { tr } from '../i18n.mjs'
import { bool, list, obj, str } from './actions.mjs'
import { EXTENSIONS, extensionsFor, installExtension, readExtensions, removeExtension, setExtensionEnabled } from './extensions.mjs'

/**
 * Registra as ações das extensões.
 * @param {{
 *   home: string,
 *   jobs: Map<string, unknown>,
 *   send: (channel: string, payload: unknown) => void,
 *   writeLog: (line: string) => void,
 *   setMaintenance: (on: boolean) => void,
 *   stopEngine: () => Promise<void>,
 *   boot: () => Promise<unknown>,
 *   action: import('./actions.mjs').DefineAction,
 * }} deps
 */
export function extensionHost({ home, jobs, send, writeLog, setMaintenance, stopEngine, boot, action }) {
  // Extensões da lista curada: instalar, ligar, desligar e remover. Uma operação por vez, sem geração rodando.

  /** Lista para a tela, com o estado de cada uma neste computador. */
  const extensionList = () => {
    const state = readExtensions(home)
    return EXTENSIONS.map(e => ({
      id: e.id,
      title: e.title,
      description: tr(e.description),
      notes: e.notes.map(n => tr(n)),
      repo: e.repo,
      license: e.license,
      version: e.commit.slice(0, 7),
      date: e.date,
      bytes: e.bytes,
      nodes: e.nodes.length,
      installed: !!state.installed[e.id],
      enabled: !!state.installed[e.id]?.enabled,
    }))
  }
  let extensionBusy = false
  /** @param {string} id @param {(log: (line: string) => void, step: (text: string) => void) => Promise<unknown> | unknown} work */
  async function extensionJob(id, work) {
    if (extensionBusy) throw new Error(tr('Wait for the other extension to finish.'))
    if (jobs.size) throw new Error(tr('Wait for the generation to finish before changing extensions.'))
    extensionBusy = true
    /** @param {string} text */
    const step = text => send('frames:extension', { id, step: text })
    /** @param {string} line */
    const log = line => writeLog(line.replace(/comfy[- ]?ui/gi, 'engine'))
    try {
      // Motor desligado durante o trabalho: no Windows, biblioteca nativa carregada por ele fica travada e não pode ser trocada.
      step(tr('Stopping the engine'))
      // Em manutenção antes de parar: enquanto o processo do motor fecha, nenhum pedido (catálogo, geração) liga outro em cima das
      // bibliotecas que vão mudar.
      setMaintenance(true)
      try {
        await stopEngine()
        await work(log, step)
      } finally {
        setMaintenance(false)
      }
      step(tr('Restarting the engine'))
      const info = await boot()
      return { list: extensionList(), boot: info }
    } finally {
      extensionBusy = false
      send('frames:extension', { id, step: null })
    }
  }
  const extensionId = obj({ id: str(100) }, ['id'])
  action('frames:extensions', { name: 'extensions.list', description: 'The curated extensions, with what is installed and on.', risk: 'read', input: obj() }, () => extensionList())
  action('frames:extension-install', { name: 'extensions.install', description: 'Install a curated extension (reviewed code). Restarts the engine.', risk: 'download', args: ['id'], input: extensionId }, ({ id }) =>
    extensionJob(String(id), (log, step) => installExtension(home, String(id), { log, step })),
  )
  action('frames:extension-enable', { name: 'extensions.enable', description: 'Turn an installed extension on or off. Restarts the engine.', risk: 'system', args: ['id', 'on'], input: obj({ id: str(100), on: bool }, ['id']) }, ({ id, on }) =>
    extensionJob(String(id), () => setExtensionEnabled(home, String(id), !!on)),
  )
  action('frames:extension-remove', { name: 'extensions.remove', description: 'Remove an extension and the libraries it added. Restarts the engine.', risk: 'destructive', args: ['id'], input: extensionId }, ({ id }) =>
    extensionJob(String(id), (log, step) => removeExtension(home, String(id), { log, step })),
  )
  // Quais extensões da lista trazem os nós que faltam num fluxo.
  action('frames:extensions-for', { name: 'extensions.for', description: 'Which curated extensions provide the given node types.', risk: 'read', args: ['types'], input: obj({ types: list(str(200)) }) }, ({ types }) => {
    const wanted = Array.isArray(types) ? types.map(String).slice(0, 500) : []
    const list = extensionList()
    return extensionsFor(wanted).map(e => list.find(x => x.id === e.id))
  })
}

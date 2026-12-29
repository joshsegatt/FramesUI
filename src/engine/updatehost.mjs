// @ts-check
// Atualização do app instalado, pelas versões publicadas no GitHub. Por padrão só avisa: baixar, pular esta versão e voltar à anterior
// são cliques da pessoa. Os dados ficam na pasta de dados, fora da pasta do app.
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { app, net, shell } from 'electron'
import { tr } from '../i18n.mjs'
import { bool, obj, str } from './actions.mjs'
import { previousOf } from './updates.mjs'

const OWNER = 'joshsegatt'
const REPO = 'FramesUI'
const PAGE = `https://github.com/${OWNER}/${REPO}/releases`
const EVERY_MS = 4 * 60 * 60_000

/** @typedef {{ state: 'available' | 'downloading' | 'ready', version: string, percent?: number, back?: boolean }} Update back: é a volta à versão anterior */
/**
 * @param {{
 *   readSettings: () => import('./settings.mjs').Settings, writeSettings: (s: import('./settings.mjs').Settings) => void,
 *   send: (channel: string, value: unknown) => void, writeLog: (line: string) => void,
 *   action: (channel: string, def: any, fn: (input: any) => any) => void,
 * }} deps
 */
export function updateHost({ readSettings, writeSettings, send, writeLog, action }) {
  /** O GitHub de mentira das provas; o app instalado ignora. */
  const fake = (!app.isPackaged && process.env.FRAMES_TEST_UPDATES) || ''
  /** @type {Update | null} */
  let update = null
  /** @type {import('electron-updater').AppUpdater | null} */
  let updater = null
  let back = false
  const tell = (/** @type {Update | null} */ u) => send('frames:update', (update = u))

  /** De onde vem a próxima versão: a mais nova ou, para voltar, uma certa. @param {string} [version] */
  function feed(version) {
    if (!updater) return
    back = !!version
    updater.allowDowngrade = back
    if (fake) updater.setFeedURL({ provider: 'generic', url: `${fake}/${version ?? 'latest'}` })
    else if (version) updater.setFeedURL({ provider: 'generic', url: `${PAGE}/download/v${version}` })
    else updater.setFeedURL({ provider: 'github', owner: OWNER, repo: REPO })
  }

  /** Só termina com a versão pronta para instalar; o erro vai a quem pediu. @param {string} version */
  async function download(version) {
    if (!updater) return
    const going = back
    tell({ state: 'downloading', version, percent: 0, back: going })
    updater.autoInstallOnAppQuit = !fake
    try {
      await updater.downloadUpdate()
    } catch (err) {
      updater.autoInstallOnAppQuit = false
      // Não fica preso em "Baixando": volta a avisar, e a pessoa pode tentar de novo.
      tell(going ? null : { state: 'available', version })
      throw err
    }
  }

  /** Procura a mais nova. Baixando ou pronta: não procura outra por cima. */
  async function look() {
    if (!updater || back || (update && update.state !== 'available')) return
    const found = await updater.checkForUpdates().catch(() => null) // o erro já foi para o registro
    if (!found?.isUpdateAvailable || back) return
    const { version } = found.updateInfo
    const s = readSettings()
    if (s.autoUpdate) await download(version).catch(() => {})
    else if (version !== s.skipUpdate) tell({ state: 'available', version })
  }

  async function start() {
    if (!app.isPackaged && !fake) return
    updater = (await import('electron-updater')).default.autoUpdater
    updater.autoDownload = false
    updater.autoInstallOnAppQuit = false // só com a versão que a pessoa pediu (download)
    if (fake) {
      updater.forceDevUpdateConfig = true
      const file = path.join(app.getPath('userData'), 'test-update.yml')
      writeFileSync(file, 'updaterCacheDirName: framesui-proof\n')
      updater.updateConfigPath = file
    }
    feed()
    updater.on('download-progress', p => update?.state === 'downloading' && tell({ ...update, percent: Math.floor(p.percent) }))
    updater.on('update-downloaded', i => tell({ state: 'ready', version: i.version, back }))
    updater.on('error', err => writeLog(`Update: ${err.message}`))
    void look()
    setInterval(look, EVERY_MS)
  }

  const none = () => new Error(tr('No update is ready.'))
  action('frames:update-state', { name: 'update.state', description: 'App update that is out, being downloaded or ready to install.', risk: 'read', input: obj() }, () => update)
  action('frames:update-options', { name: 'update.options', description: 'Whether FramesUI updates by itself.', risk: 'read', ui: true, input: obj() }, () => ({ auto: readSettings().autoUpdate }))
  action('frames:update-auto', { name: 'update.auto', description: 'Download and install new versions without asking.', risk: 'system', ui: true, args: ['on'], input: obj({ on: bool }, ['on']) }, ({ on }) => {
    writeSettings({ ...readSettings(), autoUpdate: on })
    if (on && update?.state === 'available') void download(update.version).catch(() => {})
  })
  action('frames:update-download', { name: 'update.download', description: 'Download the version that is out.', risk: 'system', ui: true, input: obj() }, () => {
    if (update?.state !== 'available') throw none()
    return download(update.version)
  })
  action('frames:update-skip', { name: 'update.skip', description: 'Stay on this version and do not mention that one again.', risk: 'system', ui: true, input: obj() }, () => {
    if (update?.state !== 'available') return
    writeSettings({ ...readSettings(), skipUpdate: update.version })
    tell(null)
  })
  action('frames:update-news', { name: 'update.news', description: 'Open the notes of the version that is out.', risk: 'read', ui: true, input: obj() }, () => shell.openExternal(update ? `${PAGE}/tag/v${update.version}` : PAGE))

  // Voltar: a lista é lida só no clique, e o que a tela pede depois é a versão que saiu dela.
  /** @type {string | null} */
  let previous = null
  action('frames:update-previous', { name: 'update.previous', description: 'The published version before this one, or null.', risk: 'read', ui: true, input: obj() }, async () => {
    const res = await net.fetch(fake ? `${fake}/releases` : `https://api.github.com/repos/${OWNER}/${REPO}/releases?per_page=50`, { signal: AbortSignal.timeout(20_000) }).catch(() => null)
    if (!res?.ok) throw new Error(tr('Could not read the list of versions. Check the internet and try again.'))
    return (previous = previousOf(await res.json(), app.getVersion(), fake ? '0.0.0' : undefined))
  })
  action('frames:update-back', { name: 'update.back', description: 'Download the version before this one, to install it.', risk: 'system', ui: true, args: ['version'], input: obj({ version: str(20) }, ['version']) }, async ({ version }) => {
    if (!updater || !previous || version !== previous || update?.state === 'downloading') throw none()
    // A nova que já estava pronta sai de cena antes da internet responder: nem o botão nem fechar o app a instalam.
    tell({ state: 'downloading', version, percent: 0, back: true })
    updater.autoInstallOnAppQuit = false
    feed(version)
    try {
      const found = await updater.checkForUpdates()
      if (found?.updateInfo.version !== version) throw none()
      await download(version)
    } catch (err) {
      // O atualizador ficou apontando para a antiga e pode ter apagado a que já estava baixada: procura de novo, do começo.
      feed()
      tell(null)
      void look()
      throw err
    }
    // A que não serviu não volta sozinha.
    writeSettings({ ...readSettings(), autoUpdate: false, skipUpdate: app.getVersion() })
  })
  // Reiniciar agora: o motor desliga no 'quit' e o instalador troca a versão.
  action('frames:update-install', { name: 'update.install', description: 'Restart FramesUI to install the downloaded update.', risk: 'system', ui: true, input: obj() }, () => {
    if (update?.state !== 'ready' || !updater) throw none()
    updater.quitAndInstall()
  })
  return { start }
}

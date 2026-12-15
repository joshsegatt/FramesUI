// @ts-check
// Ponte mínima entre a interface e o processo principal (preload do Electron precisa ser CommonJS).
// Exposta como `window.api`: `window.frames` já é uma propriedade nativa do navegador.
const { contextBridge, ipcRenderer } = require('electron')

/** @param {string} channel */
const on = channel => (/** @type {(value: unknown) => void} */ callback) => {
  /** @param {unknown} _event @param {unknown} value */
  const handler = (_event, value) => callback(value)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

/** @param {string} channel */
const call = channel => (/** @type {unknown} */ arg) => ipcRenderer.invoke(channel, arg)

contextBridge.exposeInMainWorld('api', {
  lang: ipcRenderer.sendSync('frames:lang'),
  setLang: call('frames:set-lang'),
  boot: call('frames:boot'),
  history: call('frames:history'),
  status: call('frames:status'),
  generate: (/** @type {string} */ run, /** @type {unknown} */ input) => ipcRenderer.invoke('frames:generate', run, input),
  cancel: call('frames:cancel'),
  catalog: call('frames:catalog'),
  runFlow: (/** @type {unknown} */ prompt, /** @type {unknown} */ opts) => ipcRenderer.invoke('frames:run-flow', prompt, opts),
  cancelRun: call('frames:cancel-run'),
  onFlow: on('frames:flow'),
  openFlow: call('frames:flow-open'),
  templates: call('frames:templates'),
  videoStatus: call('frames:video-status'),
  imageModels: call('frames:image-models'),
  translator: call('frames:translator'),
  setTranslate: call('frames:set-translate'),
  setMemory: call('frames:set-memory'),
  extensions: call('frames:extensions'),
  installExtension: call('frames:extension-install'),
  enableExtension: (/** @type {string} */ id, /** @type {boolean} */ on) => ipcRenderer.invoke('frames:extension-enable', id, on),
  removeExtension: call('frames:extension-remove'),
  extensionsFor: call('frames:extensions-for'),
  onExtension: on('frames:extension'),
  generateVideo: (/** @type {string} */ run, /** @type {unknown} */ input) => ipcRenderer.invoke('frames:generate-video', run, input),
  tools: call('frames:tools'),
  edit: (/** @type {string} */ run, /** @type {unknown} */ input) => ipcRenderer.invoke('frames:edit', run, input),
  reference: (/** @type {string} */ run, /** @type {unknown} */ input) => ipcRenderer.invoke('frames:reference', run, input),
  loop: (/** @type {string} */ run, /** @type {unknown} */ input) => ipcRenderer.invoke('frames:loop', run, input),
  agents: call('frames:agents'),
  setAgents: call('frames:set-agents'),
  agentAnswer: (/** @type {string} */ id, /** @type {boolean} */ ok) => ipcRenderer.invoke('frames:agent-answer', id, ok),
  cutout: (/** @type {string} */ run, /** @type {unknown} */ input) => ipcRenderer.invoke('frames:cutout', run, input),
  upscale: (/** @type {string} */ run, /** @type {unknown} */ input) => ipcRenderer.invoke('frames:upscale', run, input),
  expand: (/** @type {string} */ run, /** @type {unknown} */ input) => ipcRenderer.invoke('frames:expand', run, input),
  relight: (/** @type {string} */ run, /** @type {unknown} */ input) => ipcRenderer.invoke('frames:relight', run, input),
  agentPlan: (/** @type {unknown} */ input) => ipcRenderer.invoke('frames:agent-plan', input),
  agentCancel: call('frames:agent-cancel'),
  agentStep: (/** @type {string} */ run, /** @type {unknown} */ input) => ipcRenderer.invoke('frames:agent-step', run, input),
  uploadImage: call('frames:upload-image'),
  entryGraph: call('frames:entry-graph'),
  templateJson: call('frames:template-json'),
  appSpec: call('frames:app-spec'),
  runApp: (/** @type {string} */ run, /** @type {string} */ name, /** @type {unknown} */ input) => ipcRenderer.invoke('frames:run-app', run, name, input),
  download: (/** @type {string} */ name, /** @type {boolean} */ simple) => ipcRenderer.invoke('frames:download', name, simple),
  cancelDownload: call('frames:download-cancel'),
  saveFlow: (/** @type {string} */ name, /** @type {unknown} */ content) => ipcRenderer.invoke('frames:flow-save', name, content),
  reveal: call('frames:reveal'),
  trash: call('frames:trash'),
  copy: call('frames:copy'),
  openModelsFolder: call('frames:models-folder'),
  modelFiles: call('frames:model-files'),
  removeModel: (/** @type {string} */ folder, /** @type {string} */ name) => ipcRenderer.invoke('frames:model-remove', folder, name),
  favorite: (/** @type {string} */ file, /** @type {boolean} */ fav) => ipcRenderer.invoke('frames:favorite', file, fav),
  onPhase: on('frames:phase'),
  onBootInfo: on('frames:boot-info'),
  onInstallStep: on('frames:install-step'),
  onUpdate: on('frames:update'),
  preflight: call('frames:preflight'),
  diagnostics: call('frames:diagnostics'),
  updateState: call('frames:update-state'),
  updateInstall: call('frames:update-install'),
  onLog: on('frames:log'),
  onRun: on('frames:run'),
  onAgentRun: on('frames:agent-run'),
  onAgentDone: on('frames:agent-done'),
  onAgentAsk: on('frames:agent-ask'),
  onAgentAskDone: on('frames:agent-ask-done'),
  onAgentLinks: on('frames:agent-links'),
  onAgentActivity: on('frames:agent-activity'),
  onOpen: on('frames:open'),
  onDownload: on('frames:download'),
})

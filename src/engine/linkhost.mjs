// @ts-check
// Modelo por link (Hugging Face e Civitai), o lado do app (link.mjs, src/renderer/ModelLink.tsx): primeiro o que há na página, depois o
// download para a pasta certa. O processo principal (main.mjs) entrega aqui a lista de downloads em andamento e as pastas de modelos.
import { existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { app, shell } from 'electron'
import { tr } from '../i18n.mjs'
import { obj, oneOf, str } from './actions.mjs'
import { downloadModel, fileHash } from './download.mjs'
import { folderOf, isLinkPage, LINK_FOLDERS, LINK_HOSTS, peekFile, readLink } from './link.mjs'
import { speedometer } from './speed.mjs'

/**
 * Registra as ações do modelo por link.
 * @param {{
 *   data: string, writeLog: (line: string) => void, send: (channel: string, payload: unknown) => void,
 *   downloads: Map<string, AbortController>, fileJobs: Map<string, Promise<unknown>>, awake: <T>(job: () => Promise<T>) => Promise<T>,
 *   modelDirs: (folder: string) => { dir: string }[], onNewModel: () => Promise<void>,
 *   action: (channel: string, def: any, fn: (input: any) => any) => void,
 * }} deps onNewModel: um arquivo novo está na pasta de modelos
 */
export function linkHost({ data, writeLog, send, downloads, fileJobs, awake, modelDirs, onNewModel, action }) {
  // FRAMES_TEST_LINKS põe um servidor local no lugar dos dois sites, só nas provas: o app instalado ignora.
  const linkTest = !app.isPackaged && process.env.FRAMES_TEST_LINKS
  const linkOpts = linkTest ? { hf: `${linkTest}/hf`, civitai: `${linkTest}/civitai` } : {}
  const LINK_KEEP_MS = 10 * 60_000
  /** Páginas lidas há pouco: escolher outro arquivo e baixar não leem o site de novo. @type {Map<string, { at: number, info: import('./link.mjs').LinkInfo }>} */
  const linksRead = new Map()
  /** @param {string} link */
  async function linkInfo(link) {
    const old = linksRead.get(link)
    if (old && Date.now() - old.at < LINK_KEEP_MS) return old.info
    const info = await readLink(link, linkOpts)
    if (linksRead.size > 20) linksRead.clear()
    linksRead.set(link, { at: Date.now(), info })
    return info
  }
  /**
   * Onde o arquivo vai parar: já está no PC, ou o nome livre (outro arquivo com o mesmo nome não é trocado nem confundido com este).
   * Mesmo nome e tamanho ainda pode ser outro treino, de qualquer tamanho: quem decide é o sha256 do site.
   * @param {import('./link.mjs').LinkFile} f @param {string} folder
   */
  async function linkPlace(f, folder) {
    const stem = f.name.replace(/\.safetensors$/i, '')
    for (let n = 1; ; n++) {
      const name = n === 1 ? f.name : `${stem}-${n}.safetensors`
      const found = modelDirs(folder).map(d => path.join(d.dir, name)).find(p => existsSync(p))
      if (!found) return { name, installed: false }
      const size = statSync(found).size
      if (!f.size || (size === f.size && (!f.sha256 || (await fileHash(found)) === f.sha256))) return { name, installed: true }
    }
  }
  /** @param {import('./link.mjs').LinkFile} f @param {string} [asked] */
  async function linkFile(f, asked) {
    const { locked, keys } = await peekFile(f.url)
    const folder = asked || (keys && folderOf(keys)) || f.hint
    return { id: f.id, size: f.size, locked, folder, ...(folder ? await linkPlace(f, folder) : { name: f.name, installed: false }) }
  }
  const linkFields = { link: { ...str(1000), description: 'A model page or file on Hugging Face or Civitai.' }, pick: { ...str(600), description: 'id of a file, when the link has several.' }, folder: { ...oneOf(LINK_FOLDERS), description: 'Model folder; without it, the one the file itself says.' } }

  action('frames:link', { name: 'models.link', description: 'What a Hugging Face or Civitai link has, without downloading: files with size, maker, license, which model it was made for, activation words and the folder of the chosen file.', risk: 'read', args: ['...'], input: obj(linkFields, ['link']) }, async ({ link, pick, folder }) => {
    const info = await linkInfo(String(link).trim())
    const f = info.files.find(x => x.id === (pick || info.pick))
    if (pick && !f) throw new Error(tr('That file is not at this link.'))
    // O endereço de baixar fica aqui: quem pede o download manda só o link e o arquivo.
    const { files, ...rest } = info
    return { ...rest, base: f?.base ?? info.base, words: f?.words ?? info.words, files: files.map(({ id, label, size }) => ({ id, label, size })), file: f ? await linkFile(f, folder) : null }
  })

  action('frames:link-download', { name: 'models.link-download', description: 'Download a model file from a Hugging Face or Civitai link to its folder. Progress comes as download events.', risk: 'download', args: ['...'], input: obj(linkFields, ['link']) }, async ({ link, pick, folder }) => {
    const info = await linkInfo(String(link).trim())
    const f = info.files.find(x => x.id === (pick || info.pick))
    if (!f) throw new Error(tr('Choose which file to download.'))
    const at = await linkFile(f, folder)
    if (at.locked) throw new Error(tr('{0} only gives this file to people signed in to its site. Download it in your browser and put it in the models folder.', info.site))
    if (!at.folder) throw new Error(tr('Choose the type of this file.'))
    if (at.installed) return { name: at.name, folder: at.folder, installed: true }
    const key = path.join(at.folder, at.name)
    const template = `link:${at.folder}/${at.name}`
    if (downloads.has(template) || fileJobs.has(key)) throw new Error(tr('This file is already being downloaded.'))
    const ctrl = new AbortController()
    downloads.set(template, ctrl)
    const meter = speedometer(pace => send('frames:download', { template, file: at.name, index: 1, count: 1, ...pace }))
    try {
      const job = awake(() => downloadModel({ name: at.name, url: f.url, directory: at.folder ?? '' }, path.join(data, 'models'), { hosts: linkTest ? [...LINK_HOSTS, '127.0.0.1'] : LINK_HOSTS, sha256: f.sha256, signal: ctrl.signal, onProgress: meter.onProgress }))
      fileJobs.set(key, job)
      await job
      writeLog(`Model from ${info.site}: ${at.folder}/${at.name}`)
      await onNewModel()
      send('frames:download', { template, done: true })
      return { name: at.name, folder: at.folder, installed: true }
    } catch (err) {
      const error = ctrl.signal.aborted ? tr('Download canceled. Click Download to continue where it stopped.') : /** @type {Error} */ (err).message
      send('frames:download', { template, error })
      if (ctrl.signal.aborted) return { name: at.name, folder: at.folder, installed: false }
      throw new Error(error)
    } finally {
      meter.stop()
      fileJobs.delete(key)
      downloads.delete(template)
    }
  })

  action('frames:link-open', { name: 'models.link-open', description: 'Open a model page in the browser.', risk: 'read', ui: true, args: ['url'], input: obj({ url: str(500) }, ['url']) }, async ({ url }) => {
    if (!isLinkPage(url)) throw new Error(tr('Invalid request.'))
    await shell.openExternal(String(url))
  })
}

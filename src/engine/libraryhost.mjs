// @ts-check
// Pasta de resultados da pessoa, o lado do app (library.mjs, Ajustes > Onde salvar): onde fica, salvar automaticamente, separar por mês,
// trocar de pasta, salvar um resultado e organizar os antigos. O processo principal (main.mjs) entrega aqui o histórico e os ajustes.
import { copyFileSync, existsSync, linkSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, dialog, shell } from 'electron'
import { inEnglish, tr } from '../i18n.mjs'
import { bool, bytes, obj, oneOf, str } from './actions.mjs'
import { withoutRequest } from './clean.mjs'
import { isVideoFile } from './history.mjs'
import { withOrigin } from './origin.mjs'
import { freeName, libraryPath } from './library.mjs'
import { srt } from './montage.mjs'
import { mp4Info } from './mp4.mjs'
import { timelineXml } from './timeline.mjs'

/** @typedef {import('./history.mjs').Entry} Entry */

/**
 * Registra as ações da pasta de resultados e devolve onde ela fica e como copiar um resultado para lá.
 * @param {{
 *   getWin: () => import('electron').BrowserWindow | undefined, writeLog: (line: string) => void,
 *   readSettings: () => import('./settings.mjs').Settings, writeSettings: (s: import('./settings.mjs').Settings) => void,
 *   readHistory: () => Entry[], writeHistory: (list: Entry[]) => void, outputFile: (name: unknown) => string,
 *   action: (channel: string, def: any, fn: (input: any) => any) => void,
 * }} deps
 */
export function libraryHost({ getWin, writeLog, readSettings, writeSettings, readHistory, writeHistory, outputFile, action }) {
  // As provas usam uma pasta à parte (FRAMES_TEST_LIBRARY), para não encher a pasta Imagens de quem roda.
  const libraryRoot = () => process.env.FRAMES_TEST_LIBRARY || readSettings().library || path.join(app.getPath('pictures'), 'FramesUI')
  const kindNames = () => ({ image: tr('Images'), video: tr('Videos'), gif: tr('GIFs'), audio: tr('Audio') })
  /**
   * Os bytes que saem do Histórico sem o pedido e o fluxo dentro, ou null: não há nada a tirar, ou a pessoa quer levá-los (Ajustes).
   * @param {string} from
   */
  const unload = from => {
    if (readSettings().flowInCopies) return null
    const bytes = readFileSync(from)
    const clean = withoutRequest(bytes)
    return clean === bytes ? null : clean
  }
  /**
   * O arquivo sem o pedido; senão, uma cópia. Só o vídeo é um link do Windows no mesmo disco (não ocupa espaço): a imagem a pessoa abre
   * num editor e salva por cima, e com o link mudaria a do Histórico também. @param {string} from @param {string} to
   */
  const place = (from, to) => {
    const clean = unload(from)
    if (clean) {
      try {
        writeFileSync(to, clean, { flag: 'wx' })
        const { atime, mtime } = statSync(from)
        utimesSync(to, atime, mtime)
      } catch (err) {
        if (/** @type {any} */ (err)?.code !== 'EEXIST') rmSync(to, { force: true }) // disco cheio: meia imagem não fica
        throw err
      }
      return
    }
    try {
      if (!isVideoFile(from)) throw new Error('copy')
      linkSync(from, to)
    } catch {
      copyFileSync(from, to)
    }
  }
  /**
   * Copia um resultado para a pasta da pessoa.
   * Devolve onde ficou, ou null se o arquivo do resultado não está mais no disco ou a pasta não aceita.
   * @param {Entry} e
   */
  function saveCopy(e) {
    const from = outputFile(e.file)
    if (!existsSync(from)) return null
    try {
      const want = libraryPath(libraryRoot(), e, { names: kindNames(), byMonth: readSettings().byMonth })
      const to = freeName(want, existsSync)
      mkdirSync(path.dirname(to), { recursive: true })
      place(from, to)
      return to
    } catch (err) {
      writeLog(`Library: could not save a result: ${inEnglish(err instanceof Error ? err.message : String(err))}`)
      return null
    }
  }

  action('frames:library', { name: 'library.info', description: 'Where results are saved, and whether each one is saved there automatically.', risk: 'read', ui: true, input: obj() }, () => {
    const s = readSettings()
    return { folder: libraryRoot(), custom: !!s.library, auto: s.autoSave, byMonth: s.byMonth, flow: s.flowInCopies, unsaved: readHistory().filter(e => !(e.saved && existsSync(e.saved))).length }
  })
  action('frames:set-library', { name: 'library.set', description: 'Turn automatic saving, one folder per month or the workflow inside the copies on or off, or go back to the default folder.', risk: 'system', ui: true, args: ['...'], input: obj({ auto: bool, byMonth: bool, flow: bool, reset: bool }) }, ({ auto, byMonth, flow, reset }) => {
    const s = readSettings()
    writeSettings({ ...s, ...(auto !== undefined ? { autoSave: !!auto } : {}), ...(byMonth !== undefined ? { byMonth: !!byMonth } : {}), ...(flow !== undefined ? { flowInCopies: !!flow } : {}), ...(reset ? { library: '' } : {}) })
  })
  action('frames:library-pick', { name: 'library.pick', description: 'Choose the folder (or disk) where results are saved.', risk: 'system', ui: true, input: obj() }, async () => {
    const pick = await dialog.showOpenDialog(/** @type {import('electron').BrowserWindow} */ (getWin()), { title: tr('Choose where to save your results'), defaultPath: libraryRoot(), properties: ['openDirectory', 'createDirectory'] })
    if (pick.canceled || !pick.filePaths[0]) return null
    writeSettings({ ...readSettings(), library: pick.filePaths[0] })
    writeLog('Library: folder changed.')
    return pick.filePaths[0]
  })
  action('frames:library-open', { name: 'library.open', description: 'Open the results folder in Windows Explorer.', risk: 'read', ui: true, input: obj() }, async () => {
    mkdirSync(libraryRoot(), { recursive: true })
    await shell.openPath(libraryRoot())
  })
  /** Grava no Histórico onde ficou a cópia de cada resultado salvo agora. @param {Map<string, string>} saved */
  const noteSaved = saved => writeHistory(readHistory().map(e => (saved.has(e.file) ? { ...e, saved: saved.get(e.file) } : e)))
  action('frames:save-result', { name: 'library.save', description: 'Save one result from the history to the results folder.', risk: 'create', ui: true, args: ['name'], input: obj({ name: str(300) }, ['name']) }, ({ name }) => {
    const entry = readHistory().find(e => e.file === path.basename(String(name)))
    if (!entry) throw new Error(tr('That image is no longer in the history.'))
    if (entry.saved && existsSync(entry.saved)) return entry.saved
    const to = saveCopy(entry)
    if (!to) throw new Error(tr('Could not save in the results folder. Choose another folder in Settings.'))
    noteSaved(new Map([[entry.file, to]]))
    return to
  })
  /** @param {unknown} err @returns {never} */
  const refuse = err => {
    writeLog(`Library: could not save a film file: ${inEnglish(err instanceof Error ? err.message : String(err))}`)
    throw new Error(tr('Could not save in the results folder. Choose another folder in Settings.'))
  }
  /**
   * O filme para um editor de vídeo: uma pasta com os planos inteiros, o filme pronto, a legenda e a linha do tempo com os cortes.
   * @param {Entry} film @param {string} want a pasta
   */
  function saveProject(film, want) {
    const { timeline } = film
    if (!timeline) throw new Error(tr('Invalid request.'))
    const shots = [...new Set(timeline.pieces.flatMap(p => p.file ?? []))]
    if (![film.file, ...shots].every(f => existsSync(outputFile(f)))) throw new Error(tr('That video is no longer in the history.'))
    const to = freeName(want, existsSync)
    try {
      mkdirSync(to, { recursive: true })
      const put = (/** @type {string} */ file, /** @type {string} */ name) => {
        const at = path.join(to, name)
        place(outputFile(file), at)
        const info = mp4Info(readFileSync(at))
        if (!info) throw new Error('not an MP4')
        return { name, url: pathToFileURL(at).href.replace('file:///', 'file://localhost/'), seconds: info.picture, width: info.width, height: info.height, channels: info.channels, ...(info.frames ? { fps: info.frames / info.picture } : {}) }
      }
      const media = Object.fromEntries(shots.map((f, i) => [f, put(f, `${String(i + 1).padStart(2, '0')}.mp4`)]))
      const whole = put(film.file, 'film.mp4')
      writeFileSync(path.join(to, 'timeline.xml'), timelineXml({ title: film.prompt, width: whole.width, height: whole.height, timeline, media, film: whole }))
      if (film.captions?.length) writeFileSync(path.join(to, 'captions.srt'), srt(film.captions))
      return to
    } catch (err) {
      // Pela metade, a pasta abriria num editor faltando planos. Ela é nova: nada nela é da pessoa.
      rmSync(to, { recursive: true, force: true })
      return refuse(err)
    }
  }
  // A legenda (.srt), a capa e a pasta para um editor de um filme do Studio, com o nome dele e ao lado da cópia dele. Nunca por cima de outro arquivo; igual, não repete.
  action('frames:film-file', { name: 'library.film-file', description: 'Save the captions, the cover or a folder for a video editor (the shots and a timeline) of a finished film next to it in the results folder.', risk: 'create', ui: true, args: ['...'], input: obj({ film: str(300), kind: oneOf(['captions', 'cover', 'project']), image: bytes }, ['film', 'kind']) }, ({ film, kind, image }) => {
    const entry = readHistory().find(e => e.file === path.basename(String(film)))
    if (!entry || entry.kind !== 'video') throw new Error(tr('That video is no longer in the history.'))
    const cover = kind === 'cover'
    if (kind === 'project' ? !entry.timeline : cover ? !(image?.[0] === 0xff && image[1] === 0xd8) : !entry.captions?.length) throw new Error(tr('Invalid request.'))
    const near = entry.saved && existsSync(entry.saved) ? entry.saved : libraryPath(libraryRoot(), entry, { names: kindNames(), byMonth: readSettings().byMonth })
    const name = near.slice(0, near.length - path.extname(near).length)
    if (kind === 'project') {
      const to = saveProject(entry, `${name} - ${tr('editing')}`)
      if (!process.env.FRAMES_TEST_LIBRARY) shell.showItemInFolder(path.join(to, 'timeline.xml'))
      return to
    }
    const data = Buffer.from(cover ? withOrigin(new Uint8Array(image), 'composite') : srt(entry.captions ?? []))
    const to = freeName(`${name}${cover ? '.jpg' : '.srt'}`, p => existsSync(p) && !readFileSync(p).equals(data))
    try {
      mkdirSync(path.dirname(to), { recursive: true })
      writeFileSync(to, data)
    } catch (err) {
      refuse(err)
    }
    // As provas usam uma pasta à parte: nenhuma janela do Explorer aberta por elas.
    if (!process.env.FRAMES_TEST_LIBRARY) shell.showItemInFolder(to)
    return to
  })
  // Os resultados de antes (ou feitos com o salvar automático desligado) vão para a pasta de uma vez.
  action('frames:save-all', { name: 'library.save-all', description: 'Save every result of the history that is not in the results folder yet.', risk: 'create', ui: true, input: obj() }, () => {
    /** @type {Map<string, string>} */
    const saved = new Map()
    for (const e of [...readHistory()].reverse()) {
      if (e.saved && existsSync(e.saved)) continue
      const to = saveCopy(e)
      if (to) saved.set(e.file, to)
    }
    if (saved.size) noteSaved(saved)
    writeLog(`Library: saved ${saved.size} earlier results.`)
    return saved.size
  })

  return { libraryRoot, saveCopy, unload }
}

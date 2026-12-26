// @ts-check
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, net, Notification, powerSaveBlocker, protocol, safeStorage, session, shell } from 'electron'
import { AsyncLocalStorage } from 'node:async_hooks'
import { copyFile, readFile, rename, rm } from 'node:fs/promises'
import { copyFileSync, createReadStream, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, rmSync, statfsSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { checkpoints, nodeTexts, options, runGraph, txt2img } from './engine/client.mjs'
import { addLoras, loraFit, loraShapes, lorasOf, loraTarget, MAX_LORAS, modelShapes, readTensors, triggerOf } from './engine/loras.mjs'
import { checkModelFile, downloadModel, fileHash } from './engine/download.mjs'
import { isLinkPage, LINK_FOLDERS, LINK_HOSTS, peekFile, folderOf, readLink } from './engine/link.mjs'
import { speedometer } from './engine/speed.mjs'
import { BATCH_TOOLS, fits, imageSize, isCut, MAX_FILE, MIN_FREE_GB, parseBatch, planItems, runBatch, scanFolder, StopBatch } from './engine/batch.mjs'
import { extendGraph, extendSize, VIDEO_FPS, VIDEO_TEMPLATE, videoPrompt } from './engine/video.mjs'
import { beforeText, blowTexts, cameraText, CAMERA_DOWNLOAD, CAMERA_FILES, CAMERA_LABEL, cameraFits, cameraPrompt, canFilm, isBlow } from './engine/camera.mjs'
import { canShoot, CINEMA_DOWNLOAD, CINEMA_FILES, CINEMA_LABEL, cinemaCaption, cinemaPrompt } from './engine/cinema.mjs'
import { cleanPicture, CLOUD, imageBody, mediaType, videoBody } from './engine/cloud.mjs'
import { createCloud } from './engine/cloudhost.mjs'
import { ACCOUNT, createAccount } from './engine/account.mjs'
import { SPEAK_SECONDS, SPEAK_SIZES, SPEAK_TEMPLATE, speakPrompt, speakText } from './engine/speak.mjs'
import { MUSIC_MODEL, MUSIC_SECONDS, MUSIC_TEMPLATE, SONG_LANGS, audioType, musicPrompt } from './engine/music.mjs'
import { checkSetup, engineForced, engineId, engineKind, engineLabel, ENGINES, enginePaths, engineVersion, framesHome, gpuNames, install, installPlan, markSwitchFailed, NEED_GB, needsAside, preflight, rollbackEngine, switchBack } from './engine/install.mjs'
import { appendLog, diagnosticText, readTail } from './engine/diagnostics.mjs'
import { entryFromGraph, firstValue, graphInFile, graphOf, isVideoFile, keepParams, hasAlpha, markCleared, mayRecover, pngSize, readEntries, recoverCut, saveEntries, withTextOf, writeWhole } from './engine/history.mjs'
import { parseCatalog } from './renderer/flow/graph.mjs'
import { DEFAULT_SETTINGS, MEMORY, parseSettings } from './engine/settings.mjs'
import { modelTitle, objectiveOf, rebrand, stageOf, summaryOf, templateModels } from './engine/templates.mjs'
import { nodesToRun, phaseOf, tally } from './engine/progress.mjs'
import { limitOf } from './engine/licenses.mjs'
import { adjustImage, branchSkips, cardKinds, cardSwaps, forCard, IMAGE_SIZES, IMAGE_TEMPLATES, imagePrompt, LICENSE_NOTES, LIGHTER, lighterSwaps, OLD_IMAGE_TEMPLATES, readyTemplate, REAL_SIZES, rightVersions, swapFiles, usedModels } from './engine/image.mjs'
import { appPrompt, appSpec } from './engine/app.mjs'
import { blendPatch, bounds, changedMask, cropPaint, EDIT_ENCODER_TEMPLATE, EDIT_ENCODERS, EDIT_MODEL, EDIT_SIZES, EDIT_STEPS, EDIT_TEMPLATE, editPlan, editPrompt, fadeEdges, findEdit, KLEIN_MODEL, KLEIN_VAE, over, paintedPatch, pastePrompt, roomAround, shrinks } from './engine/edit.mjs'
import { backdropPrompt, BACKDROPS, fillBlur } from './engine/backdrop.mjs'
import { rangeOf, freeName, libraryPath } from './engine/library.mjs'
import { letteringPrompt, MAX_LETTERING, MAX_TRIES, readPrompt, readSystem, readText, textScore } from './engine/lettering.mjs'
import { CUTOUT_MODEL, CUTOUT_TEMPLATE, cutoutPrompt } from './engine/cutout.mjs'
import { findPrompt, PICK_MODEL, PICK_SIZE, PICK_TOOL, pickPrompt as objectPrompt, subjectPrompt } from './engine/select.mjs'
import { GAN_MODEL, GAN_TEMPLATE, ganPrompt, LIGHT_VRAM, MAX_PIXELS, UPSCALE_MODEL, UPSCALE_TEMPLATE, upscalePrompt, upscalerFor, gluePrompt, MAX_VIDEO_PIXELS, MAX_VIDEO_SECONDS, onVideo, videoParts, wholeVideo } from './engine/upscale.mjs'
import { needsEnglish, readsChinese, readTranslation, TRANSLATE_ONLY, translateGraph, TRANSLATORS } from './engine/translate.mjs'
import { brainsFor, chosenFile, pickBrain, EYE_MODELS, FILM_EYES, studioEyes, PROMPT_CHOICES, PROMPT_MODELS, promptModelNow, TEXT_CHOICES, TEXT_MODELS, textDownload } from './engine/textmodels.mjs'
import { hasLettering, readUpsampled, upsampleGraph } from './engine/upsampler.mjs'
import { canImprove, enhanceGraph, familyOf, readEnhanced } from './engine/enhance.mjs'
import { bestCount, checklistPrompt, checklistSystem, optionScore, pickBest, readChecklist, wantedText } from './engine/best.mjs'
import { judgePrompt, judgeSystem, readScore } from './engine/judge.mjs'
import { memoryArgs, simulatedCard, memoryMode, startEngine, sitePackages } from './engine/run.mjs'
import { EXTENSIONS, extensionsFor, installExtension, librariesStale, noteLibraries, readExtensions, removeExtension, restoreLibraries, setExtensionEnabled, startWithExtensions } from './engine/extensions.mjs'
import { getLang, inEnglish, LANGS, matchLang, num as shown, setLang, tr, trn } from './i18n.mjs'
import { mp4Info } from './engine/mp4.mjs'
import { readSet, TEMPO_KEYS } from './engine/set.mjs'
import { foreignStory, storyPrompt, storySystem, withStory } from './engine/filmchat.mjs'
import { anyObject, bool, bytes, check, createActions, fromArgs, int, list, num, obj, oneOf, orNull, str } from './engine/actions.mjs'
import { addGuide, anyPeople, canGuide, CONTROL_KINDS, CONTROL_STRENGTH, CONTROL_TEMPLATES, controlDownload, controlFiles, controlOf, controlSize, guideNodes, MIN_STRENGTH, peoplePrompt, READER_FILES } from './engine/control.mjs'
import { MAX_REFS, REF_KINDS, referencePrompt } from './engine/reference.mjs'
import { EXPAND_ANCHORS, EXPAND_FORMATS, expandPlan, expandPrompt } from './engine/expand.mjs'
import { CAROUSEL_VIDEO, VIDEO_SECONDS, videoFormat, videoText, withOverlay, CAROUSEL_FORMATS, carouselPrompt, carouselSystem, checkPrompt, checkSystem, MAX_LOGO, MAX_PANORAMA, MAX_SLIDES, MIN_SLIDES, PANORAMA_FILL, panoramaPrompt, readBrand, readCarousel, readCheck, slidePrompt, unsafeScene, withAiMark } from './engine/carousel.mjs'
import { CAROUSEL_TEMPLATES, templateOf, withTemplate } from './engine/carousel-templates.mjs'
import { changePrompt, changeSystem, readChange } from './engine/filmchange.mjs'
import { checkSensePrompt, checkSenseSystem, readSense, readSenseCheck, sensePrompt, senseSystem } from './engine/sense.mjs'
import { endCast, endShot, endText, FINISH_ENCODERS, FINISH_MODELS, FINISH_VAE, finishStill, polishText, castText, checkFlawsPrompt, checkFlawsSystem, cloudSeconds, cloudSize, cloudText, filmCameras, filmsHere, fitClips, shotCost, shotPictures, checkPlacePrompt, checkPlaceSystem, checkProductPrompt, checkProductSystem, checkShotPrompt, checkShotSystem, checkStaysPrompt, checkStaysSystem, directorPrompt, directorSystem, DRIFT_NEGATIVE, FILM_FORMATS, filmSize, frameText, joinPrompt, keepSaved, LAST_FRAME, lastFramePrompt, MAX_ELEMENTS, MAX_FILM, MAX_SHOTS, MIN_FILM, motionText, mustStay, nobodyIn, placeCrop, placeText, readDirector, readElement, readFlawsCheck, readPlaceCheck, readShotCheck, readStaysCheck, SHEET_SIZE, productSystem, readProduct, readProductCheck, songBrief, soundText, stillPrompt, TRAITS } from './engine/director.mjs'
import { isFight, lineSeconds, songAt, SPOKEN, STUDIO_KINDS, studioKind, studioOf } from './engine/studios.mjs'
import { zipStore } from './engine/zip.mjs'
import { GAN_FILE } from './engine/upscale.mjs'
import { carryLight, LIGHT_FROM, LIGHT_NAMES, relightPrompt } from './engine/relight.mjs'
import { BRAIN_INFO, brainGraph, EYES, looksForeign, makePlan, MAX_CHATS, MAX_MEMORY, MAX_PINS, MAX_RECENT, MAX_SEEN, MAX_STEPS, peekPlan, pickPrompt, pickSystem, readPick, readPlan, readReview, REPLY_LANGS, reviewPrompt, reviewSystem, toAction } from './engine/agent.mjs'
import { isWikiUrl, lookup } from './engine/wiki.mjs'
import { extraModelDirs, fileObjective } from './engine/models.mjs'
import { frameOf, framePrompt, encodeGif, gifTiming, LOOP_FORMATS, LOOP_SIZES, loopPrompt, loopSize, videoSeconds } from './engine/animation.mjs'
import { cutFilm, cutPrompt, cutsIn, editSeconds, hasMontage, measurePrompt, readFacts } from './engine/montage.mjs'
import { canEdit, framesNodes, withFramesCrop } from './engine/framesnodes.mjs'
import os from 'node:os'
import { randomUUID } from 'node:crypto'
import { mcpHost } from './engine/mcphost.mjs'
import { agentHost } from './engine/agenthost.mjs'
import { makeBackup, readBackup, restoreBackup } from './engine/backup.mjs'
import { restoreFiles } from './engine/recycle.mjs'
import { linkIn, readRecipe, SCHEME } from './engine/recipe.mjs'

// Um Frames só: dois abertos seriam dois motores disputando a placa e o mesmo histórico. O segundo traz a janela do primeiro e sai.
if (!app.requestSingleInstanceLock()) app.exit(0)
app.on('second-instance', (_e, argv) => {
  const link = linkIn(argv)
  if (link) takeLink(link)
  showWindow()
})

// "Abrir no FramesUI" (recipe.mjs): o link que chegou espera aqui até a tela buscar, porque ele pode ser o que abriu o app.
/** @type {{ recipe: import('./engine/recipe.mjs').Recipe | null } | null} */
let opened = null
const takeLink = (/** @type {string} */ link) => {
  opened = { recipe: readRecipe(link) }
  if (win && !win.isDestroyed()) win.webContents.send('frames:recipe')
}

const dir = import.meta.dirname
const BG = '#0b0b0d'
// Altura da barra superior do renderer (styles.css: --top), usada pelos botões da janela.
const TOP = 60

// Tamanho em pixels de cada formato (image.mjs). O renderer escolhe a chave; os números ficam aqui.
const FORMATS = IMAGE_SIZES

const home = framesHome()
// O motor (docs/frames-engine.md, fase 5): o Frames Engine; o ComfyUI de reserva enquanto o Frames Engine instala ao lado
// (atualização de uma versão de antes da troca) ou quando ele não ligou neste PC. A chave FRAMES_ENGINE escolhe à mão.
const KIND = engineKind(process.env, home)
const ENGINE = ENGINES[KIND]
// No ComfyUI de reserva o app não atualiza o ComfyUI (vai sair dele) e instala o Frames Engine ao lado.
const RESERVE = KIND === 'comfy' && !engineForced()
const { data, engine: engineDir } = enginePaths(home)
// O que vai no histórico e no log: a versão no ComfyUI (como sempre foi), frames-<versão> no Frames Engine; a que está no disco
// (a pedida pode não ter ligado e o motor ter voltado à de antes).
const engineNow = () => engineId(KIND, engineVersion(engineDir, KIND) ?? undefined)
// Perguntado a cada uso: na primeira instalação a pasta ainda não existe quando o app abre.
const templatesDir = () => path.join(sitePackages(engineDir)[0] ?? '', 'comfyui_workflow_templates_json', 'templates')
const outputDir = path.join(data, 'output')
const historyFile = path.join(data, 'frames-history.json')
const outputFile = (/** @type {unknown} */ name) => path.join(outputDir, path.basename(String(name)))
const inputDir = path.join(data, 'input')
const settingsFile = path.join(data, 'frames-settings.json')
// Log local (o "Copiar diagnóstico" lê dele). Falhar ao escrever o log nunca derruba o app.
const logFile = path.join(data, 'logs', 'frames.log')
const writeLog = (/** @type {string} */ line) => {
  try {
    appendLog(logFile, line)
  } catch {
    // disco cheio ou pasta sem permissão: segue sem log
  }
}
// Processos auxiliares da janela (placa de vídeo, áudio, rede): o sistema os reabre; fica só o registro, para o diagnóstico.
app.on('child-process-gone', (_e, d) => {
  if (d.reason !== 'clean-exit') writeLog(`Helper process gone: ${d.type}${d.name ? ` (${d.name})` : ''}, ${d.reason}, code ${d.exitCode}`)
})
process.on('unhandledRejection', err => writeLog(`Unhandled error: ${err instanceof Error ? err.message : String(err)}`))

/** @typedef {import('./engine/run.mjs').MemorySetting} MemorySetting */
/** @typedef {import('./engine/settings.mjs').Settings} Settings */
/** Ajustes do usuário e a placa vista na última vez (para ligar o motor já no modo certo). @returns {Settings} */
function readSettings() {
  try {
    return parseSettings(readFileSync(settingsFile, 'utf8'), LANGS)
  } catch {
    return { ...DEFAULT_SETTINGS } // primeira vez: o arquivo ainda não existe
  }
}
/** @param {Settings} s */
const writeSettings = s => {
  mkdirSync(data, { recursive: true })
  writeWhole(settingsFile, JSON.stringify(s)) // cair a luz no meio não volta os ajustes ao padrão
}

// Idioma: o que o usuário escolheu em Ajustes ou, em "auto", o em que o Windows aparece (getLocale; a lista de preferidos pode
// trazer outro na frente). FRAMES_LANG força um nas provas do app.
const applyLang = (/** @type {string} */ setting) => setLang(Object.hasOwn(LANGS, setting) ? setting : matchLang([app.getLocale(), ...app.getPreferredSystemLanguages()]))
// A interface precisa do idioma antes do primeiro desenho: o preload pergunta uma vez, na abertura.
ipcMain.on('frames:lang', e => (e.returnValue = { setting: readSettings().lang, lang: getLang() }))

/** @typedef {import('./engine/history.mjs').Entry} Entry */

/** Seed nova, sorteada. */
const newSeed = () => Math.floor(Math.random() * 2 ** 32)
/** A seed pedida, se for um inteiro válido; senão, uma nova. @param {unknown} v */
const seedOf = v => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : newSeed())

// Amostradores oferecidos na interface: nome do motor e o agendador que combina com ele.
/** @type {Record<string, [string, string]>} */
const SAMPLERS = { balanced: ['dpmpp_2m', 'karras'], detailed: ['dpmpp_2m_sde', 'karras'], creative: ['euler_ancestral', 'normal'], fast: ['euler', 'simple'] }

const readHistory = () => readEntries(historyFile, outputDir)
/** @param {Entry[]} list @param {string[]} [removed] o que saiu pelo app */
const writeHistory = (list, removed) => saveEntries(historyFile, outputDir, list, removed)
/**
 * Dentro de um lote (src/engine/batch.mjs), a ferramenta é a mesma, mas o resultado não vai para o Histórico (made) e o que ela
 * põe na pasta de entrada do motor sai no fim (uploads). closed: a imagem já terminou ou foi cancelada.
 * @type {AsyncLocalStorage<{ made: Entry[], uploads: string[], closed: boolean, note: () => void }>}
 */
const inBatch = new AsyncLocalStorage()
/** O que a interface recebe: sem o pedido ao motor, que é o grosso do arquivo e só a aba Fluxo pede (frames:entry-graph). @param {Entry[]} list */
const forScreen = list => list.map(({ graph: _, ...e }) => e)

/**
 * Grava novas entradas no topo do histórico. O motor reaproveita resultado idêntico e devolve o mesmo arquivo:
 * a entrada antiga desse arquivo sai, para não aparecer duas vezes (o favorito dela fica).
 * @param {Entry[]} entries
 */
function addHistory(entries) {
  const batch = inBatch.getStore()
  if (batch) {
    batch.made.push(...entries)
    // Cancelada no último instante: ninguém mais vai buscar este resultado.
    if (batch.closed) for (const e of entries) dropFile(outputFile(e.file))
    return
  }
  // Salvar automaticamente (Ajustes): cada resultado novo ganha a cópia na pasta da pessoa, organizada (src/engine/library.mjs).
  // A foto que a pessoa deu ao Agente já é dela: não ganha outra cópia.
  if (readSettings().autoSave) for (const e of entries) if (!e.saved && e.tool !== 'photo') e.saved = saveCopy(e) ?? undefined
  const old = new Map(readHistory().map(e => [e.file, e]))
  for (const e of entries) {
    // O nome pode ser de um resultado que sumiu da pasta e que o motor usou de novo: o arquivo é mais novo que a entrada, e o favorito não é dele.
    const was = old.get(e.file)
    if (was?.fav && (statSync(outputFile(e.file), { throwIfNoEntry: false })?.mtimeMs ?? 0) <= was.at + 1000) e.fav = true
    old.delete(e.file)
  }
  writeHistory([...entries, ...old.values()])
  // Janela recarregada no meio de uma geração (Crash.tsx): quem pediu não existe mais, então a página nova recebe o resultado por aqui.
  if (loads > 1) send('frames:history-added', forScreen(entries))
}
/** Quantas vezes a página foi carregada nesta janela. */
let loads = 0

// Pasta de resultados da pessoa (src/engine/library.mjs). As provas usam uma pasta à parte (FRAMES_TEST_LIBRARY), para não encher
// a pasta Imagens de quem roda.
const libraryRoot = () => process.env.FRAMES_TEST_LIBRARY || readSettings().library || path.join(app.getPath('pictures'), 'FramesUI')
const kindNames = () => ({ image: tr('Images'), video: tr('Videos'), gif: tr('GIFs'), audio: tr('Audio') })
/**
 * Copia um resultado para a pasta da pessoa: um link do Windows no mesmo disco (não ocupa espaço), uma cópia em outro.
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
    try {
      linkSync(from, to)
    } catch {
      copyFileSync(from, to)
    }
    return to
  } catch (err) {
    writeLog(`Library: could not save a result: ${inEnglish(err instanceof Error ? err.message : String(err))}`)
    return null
  }
}

/** @type {BrowserWindow | undefined} */
let win
/** @type {Awaited<ReturnType<typeof startEngine>> | undefined} */
let engine
// Motor parado dorme: sem nenhum pedido da interface por este tempo, o processo fecha e devolve a memória do PC e da placa.
// O próximo pedido que precisa dele liga de novo (boot). FRAMES_TEST_IDLE_MS encurta a espera na prova do app.
const IDLE_MS = Number(process.env.FRAMES_TEST_IDLE_MS) || 10 * 60_000
// Pedidos em andamento (geração, download, extensões...): com algum, o motor não dorme.
let working = 0
let lastWork = Date.now()
/** Motor que foi dormir e ainda está fechando. @type {Promise<void>} */
let closing = Promise.resolve()
/**
 * @typedef {{ gpu: string, vramGb: number, ramGb: number, models: string[], loras: string[], samplers: string[], version: string,
 *   memory: { setting: MemorySetting, mode: 'economy' | 'max' }, extensions: { off: string[], refused: string[] } }} BootInfo
 */
/** @type {Promise<BootInfo> | undefined} */
let booting
/** O que o último motor ligado disse (o diagnóstico não espera um motor ligando ou instalando). @type {BootInfo | null} */
let lastBoot = null

// A única página que fala com o processo principal é a interface do Frames, carregada do disco.
const indexHtml = path.join(dir, '..', 'dist', 'index.html')
const indexUrl = pathToFileURL(indexHtml).href

/**
 * Registra uma função para a interface, aceitando só pedidos da janela do Frames
 * (nenhuma outra página, quadro embutido ou janela pode chamar o processo principal).
 * @param {string} channel @param {(e: Electron.IpcMainInvokeEvent, ...args: any[]) => any} fn
 */
const handle = (channel, fn) =>
  ipcMain.handle(channel, async (e, ...args) => {
    if (!win || e.sender !== win.webContents || e.senderFrame?.url !== indexUrl) throw new Error('Origin not allowed.')
    // O rodapé pergunta o estado a cada 3 s: não conta como uso.
    const counts = channel !== 'frames:status'
    if (counts) working++
    try {
      return await fn(e, ...args)
    } catch (err) {
      // Os últimos erros vão para o log local (diagnóstico); a mensagem segue para a tela como antes.
      // Cancelar é escolha do usuário, não erro: não empurra os erros de verdade para fora do diagnóstico.
      const text = err instanceof Error ? err.message : String(err)
      if (text !== tr('Generation canceled.')) writeLog(`${channel}: ${inEnglish(text)}`)
      throw err
    } finally {
      if (counts) {
        working--
        lastWork = Date.now()
      }
    }
  })

// Registro de ações (src/engine/actions.mjs): todo canal da interface é uma ação com schema e risco, que o FramesUI MCP e o
// FramesUI Agent chamam pelo mesmo caminho. A janela não é barrada por entrada fora do schema (o canal seguiria igual a antes):
// a diferença vai para o log, uma vez por ação e problema, para o schema ou a tela serem acertados.
const contractSeen = new Set()
const actions = createActions({
  onContract: (name, errors) => {
    const key = `${name}:${errors.join()}`
    if (contractSeen.has(key) || contractSeen.size > 200) return
    contractSeen.add(key)
    writeLog(`Contract: ${name}: ${errors.join('; ').slice(0, 500)}`)
  },
})
/**
 * Ação do registro, exposta à interface pelo canal de sempre. args: os argumentos do canal, na ordem ("..." espalha um objeto).
 * @param {string} channel @param {Omit<import('./engine/actions.mjs').ActionDef, 'handler' | 'channel'>} def
 * @param {(input: any, ctx: import('./engine/actions.mjs').CallContext) => unknown} fn
 */
const action = (channel, def, fn) => {
  actions.define({ ...def, channel, handler: fn })
  handle(channel, (_e, ...args) => actions.call(def.name, fromArgs(def.args ?? [], args), { origin: 'ui' }))
}

/** @param {string} channel @param {unknown} payload */
const send = (channel, payload) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

/** Andamento na barra de tarefas: 0 a 1, 2 sem fim, -1 apaga. @param {number} value */
const taskbar = value => {
  if (win && !win.isDestroyed()) win.setProgressBar(Number.isFinite(value) ? value : 2)
}
const showWindow = () => {
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

// Aviso do Windows: com a janela fora de foco, quando a última geração da fila termina (um aviso por fila, não um por imagem).
/** Terminadas desde o último aviso; null: fluxo que rodou sem salvar nada no histórico. @type {(Entry | null)[]} */
let finished = []
let failure = ''
/** Guardado enquanto está na tela: sem isso o clique nele se perde. @type {Notification | undefined} */
let notice
async function notifyDone() {
  // O que termina com a janela em uso já foi visto. Minimizada não conta como em uso: o Windows pode deixá-la em foco mesmo assim.
  const seen = !win || win.isDestroyed() || (win.isFocused() && !win.isMinimized() && win.isVisible())
  // Só gerações contam: o Agente pensando na fila não segura o aviso nem a barra de tarefas.
  // O lote também não: ele avisa uma vez, no fim (tellBatch).
  const making = [...jobs.keys()].some(k => (k.startsWith('create:') && !k.startsWith('create:batch-')) || k.startsWith('flow:'))
  if (making && !seen) return
  const [done, error] = [finished, failure]
  finished = []
  failure = ''
  if (!making) taskbar(-1)
  if (seen || (!done.length && !error)) return
  win?.flashFrame(true) // pisca na barra de tarefas: funciona mesmo com as notificações do Windows desligadas
  const [last] = done.slice(-1)
  const title =
    done.length > 1 ? trn(done.length, '{0} result ready', '{0} results ready') : !done.length ? tr('The generation failed') : !last ? tr('The workflow finished') : last.kind === 'video' ? tr('Video ready') : last.kind === 'audio' ? tr('Song ready') : tr('Image ready')
  // Parte da fila falhou: o aviso conta, em vez de só comemorar o que deu certo.
  const body = (!done.length ? error : error ? `${tr('The generation failed')}: ${error}` : (last?.prompt ?? '')).slice(0, 160)
  const icon = last && last.kind !== 'audio' ? await nativeImage.createThumbnailFromPath(outputFile(last.file), { width: 256, height: 256 }).catch(() => undefined) : undefined
  notice = new Notification({ title, body, ...(icon ? { icon } : {}) })
  notice.on('click', () => {
    showWindow()
    if (last) send('frames:open', forScreen([last])[0])
  })
  notice.on('show', () => writeLog('Windows notification shown.'))
  notice.on('failed', (_e, err) => writeLog(`Windows notification: ${err}`))
  notice.show()
}
/** @param {unknown} err */
const noteFailure = err => {
  const text = err instanceof Error ? err.message : String(err)
  if (text !== tr('Generation canceled.')) failure = text
}

// Extensão sendo instalada ou removida: o motor fica desligado até terminar (ninguém liga ele no meio).
let maintenance = false
// O motor já ligou neste processo (a volta ao ComfyUI na troca só vale antes disso: switchBack).
let started = false

function boot() {
  if (maintenance && !booting) return Promise.reject(new Error(tr('The engine is restarting for the extensions. Try again in a moment.')))
  booting ??= (async () => {
    /** @param {string} line */
    const log = line => {
      const text = line.replace(/\x1b\[[\d;]*m/g, '').replace(/comfy[- ]?ui/gi, 'engine') // sem os códigos de cor do terminal
      writeLog(text)
      send('frames:log', text)
    }
    await closing // o motor que foi dormir ainda pode estar soltando a placa
    const plan = installPlan(home)
    if (plan === 'held') log(`${ENGINE.name} ${ENGINE.tag} did not start on this computer; using the previous one.`)
    else if (plan !== 'ready' && !RESERVE) {
      send('frames:phase', plan === 'upgrade' ? 'updating' : 'installing')
      await awake(() => install({ home, log, step: (n, total, label, pace) => send('frames:install-step', { n, total, label, ...pace }) }))
    }
    // Motor atualizado: as extensões instaladas ganham de volta as bibliotecas no Python novo (sem isso perdem os nós).
    if (librariesStale(home)) {
      log('Engine updated: reinstalling the libraries of the installed extensions.')
      await awake(() => restoreLibraries(home, { log })).catch(err => log(`Extension libraries were not reinstalled: ${err.message}`))
    } else noteLibraries(home)
    send('frames:phase', 'starting')
    const settings = readSettings()
    // Provas na RX 9070: FRAMES_VRAM_GB simula uma placa menor e FRAMES_HEADROOM_GB testa outra folga da AMD (scripts/verify-amd.mjs).
    const headroom = Number(process.env.FRAMES_HEADROOM_GB) || undefined
    // A placa simulada não vai para os ajustes, então os ajustes guardam a memória real: a reserva já sai certa na primeira ligada.
    const simulated = simulatedCard(settings.vramGb ?? 0, process.env.FRAMES_VRAM_GB)
    let reserve = simulated.reserve
    const argsFor = (/** @type {string} */ name, /** @type {number} */ gb) => memoryArgs(memoryMode(settings.memory, gb), name, gb, { headroom, reserve })
    let memArgs = argsFor(settings.gpu, simulated.vramGb)
    // Extensões: o motor liga só as que o usuário ligou e cujo código bate com a versão revisada (com modo seguro).
    /** @type {string[]} */
    let extArgs = []
    /** @type {{ off: string[], refused: string[] }} */
    let ext = { off: [], refused: [] }
    const start = () => startEngine({ home, log, extraArgs: [...memArgs, ...extArgs] })
    const startSafe = async () => {
      const r = await startWithExtensions(home, args => startEngine({ home, log, extraArgs: [...memArgs, ...(extArgs = args)] }), log)
      ext = { off: r.off, refused: r.refused }
      return r.engine
    }
    try {
      engine = await startSafe()
    } catch (err) {
      /** @type {unknown} */
      let failed = err
      // Motor recém-atualizado que não liga: volta para a versão anterior guardada e tenta de novo.
      if (rollbackEngine(home)) {
        log('The new engine version did not start; going back to the previous one.')
        try {
          engine = await startSafe()
          failed = undefined
        } catch (again) {
          failed = again
        }
      }
      if (failed && switchBack(home, started)) {
        // A troca: o Frames Engine não ligou e o ComfyUI de antes está aqui. Esta versão fica marcada e o app abre de
        // novo no ComfyUI (o motor é escolhido uma vez por processo); a próxima versão do Frames Engine tenta outra vez.
        markSwitchFailed(home)
        log(`${ENGINE.name} ${ENGINE.tag} did not start on this computer; opening again on the previous engine. ${failed instanceof Error ? failed.message : failed}`)
        // AppImage: o executável de agora some quando o app fecha; quem reabre é o arquivo .AppImage.
        app.relaunch(process.env.APPIMAGE ? { execPath: process.env.APPIMAGE } : undefined)
        app.exit(0)
        return new Promise(() => {})
      }
      if (failed) throw failed
    }
    if (!engine) throw new Error(tr('The engine did not start.'))
    started = true
    if (RESERVE) installAside()
    const device = (await (await fetch(`${engine.url}/system_stats`)).json()).devices?.[0]
    const card = simulatedCard(Math.round((device?.vram_total ?? 0) / 2 ** 30), process.env.FRAMES_VRAM_GB)
    const vramGb = card.vramGb
    reserve = card.reserve
    // "cuda:0 AMD Radeon RX 9070 : native" -> "AMD Radeon RX 9070"
    const gpu = String(device?.name ?? tr('Unknown graphics card')).replace(/^\w+:\d+\s+/, '').replace(/\s+:.*$/, '')
    // Placa simulada da prova (FRAMES_VRAM_GB) não fica nos ajustes: a próxima abertura normal começa com a placa de verdade.
    if (!process.env.FRAMES_VRAM_GB && (vramGb !== settings.vramGb || gpu !== settings.gpu)) writeSettings({ ...readSettings(), vramGb, gpu })
    // Primeira vez nesta placa: só agora se sabe qual é e quanta memória tem. Se as opções certas são outras, liga de novo.
    if (argsFor(gpu, vramGb).join() !== memArgs.join()) {
      memArgs = argsFor(gpu, vramGb)
      log('Starting the engine again in the right memory mode for this card.')
      await engine.stop()
      engine = await start()
    }
    const info = {
      gpu,
      vramGb,
      ramGb: Math.round(os.totalmem() / 2 ** 30),
      memory: { setting: settings.memory, mode: memoryMode(settings.memory, vramGb) },
      extensions: ext,
      models: await imageCheckpoints(engine.url),
      loras: await options(engine.url, 'LoraLoader', 'lora_name'),
      // Só os amostradores que este motor tem de fato.
      samplers: await options(engine.url, 'KSampler', 'sampler_name').then(have => Object.keys(SAMPLERS).filter(k => have.includes(SAMPLERS[k][0]))),
      version: app.getVersion(),
    }
    // Motor que cai sozinho (falha do driver, falta de memória): o próximo pedido liga outro, em vez de falar com o que morreu.
    const mine = engine
    void mine.gone.then(() => {
      if (engine !== mine) return // desligado de propósito (dormir, trocar o modo, extensões)
      writeLog('The engine closed on its own.')
      engine = undefined
      booting = undefined
    })
    // Motor que voltou a ligar sem alguma extensão: a tela guarda o estado da abertura e precisa saber na hora.
    if (ext.off.length || ext.refused.length) send('frames:boot-info', info)
    lastBoot = info
    return info
  })().catch(err => {
    booting = undefined // permite tentar de novo
    throw err
  })
  return booting
}

action('frames:boot', { name: 'engine.boot', description: 'Start the engine if needed and return the card, memory and installed models.', risk: 'read', input: obj() }, () => boot())
// Checkpoint ou LoRA posto na pasta à mão: a janela pede a lista de novo ao voltar ao foco. Motor dormindo não é acordado
// (o próximo boot já lê a lista nova); null diz que não há o que trocar.
action('frames:model-lists', { name: 'models.lists', description: 'Read again the checkpoints and LoRAs the engine sees, if it is running.', risk: 'read', ui: true, input: obj() }, async () => {
  const info = engine && booting ? await booting.catch(() => null) : null
  if (!info || !engine) return null
  const [models, loras] = [await imageCheckpoints(engine.url), await options(engine.url, 'LoraLoader', 'lora_name')]
  // Arquivo novo na pasta: as listas dos nós de carregar modelo (editor de nós) vêm do catálogo, que é lido de novo.
  if (models.join('\n') !== info.models.join('\n') || loras.join('\n') !== info.loras.join('\n')) catalog = undefined
  Object.assign(info, { models, loras })
  return { models, loras }
})

// Catálogo e fluxos prontos continuam valendo: são do disco, não do processo do motor.
setInterval(() => {
  if (!engine || working || Date.now() - lastWork < IDLE_MS) return
  writeLog('Engine idle: sleeping to free memory.')
  closing = engine.stop()
  engine = undefined
  booting = undefined
}, Math.min(IDLE_MS, 30_000))

// Antes da primeira instalação: falta de espaço e placa sem suporte, antes de baixar os ~10 GB.
// Só na instalação do zero: numa troca de versão do motor a antiga segue funcionando, e bloquear o app seria pior.
action('frames:preflight', { name: 'setup.preflight', description: 'Check disk space and graphics card before the first engine install.', risk: 'read', input: obj() }, () => {
  // Para provar a tela sem um PC limpo: FRAMES_TEST_PREFLIGHT=disk|gpu|driver finge o problema (as mensagens são as reais).
  const test = process.env.FRAMES_TEST_PREFLIGHT
  if (test) return checkSetup({ freeBytes: test === 'disk' ? 12 * 2 ** 30 : 200 * 2 ** 30, drive: 'C:\\', gpus: test === 'gpu' ? ['Intel(R) UHD Graphics 770'] : ['NVIDIA GeForce RTX 4060'], driver: test === 'driver' ? '566.36' : '' })
  return installPlan(home) === 'fresh' ? preflight(home) : []
})

// "Copiar diagnóstico": versões, placa, disco, extensões e o fim do log, sem a pasta nem o nome do usuário.
// Copia daqui (a página não tem permissão de área de transferência) e devolve o texto.
action('frames:diagnostics', { name: 'app.diagnostics', description: 'Copy the diagnostic text (no user name or folder) to the clipboard.', risk: 'read', ui: true, input: obj() }, async () => {
  const info = lastBoot
  const disk = statfsSync(path.parse(path.resolve(home)).root)
  let gpu = info?.gpu
  if (!gpu) {
    try {
      gpu = gpuNames().join(', ') || 'unknown'
    } catch {
      gpu = 'unknown'
    }
  }
  const settings = readSettings()
  const installed = readExtensions(home).installed
  const text = diagnosticText(
    {
      app: app.getVersion(),
      engine: engineLabel(KIND, engineVersion(engineDir, KIND)),
      electron: process.versions.electron,
      os: `${os.version()} ${os.release()}`,
      gpu,
      vramGb: info?.vramGb ?? settings.vramGb,
      ramGb: Math.round(os.totalmem() / 2 ** 30),
      home,
      freeGb: Math.floor((disk.bavail * disk.bsize) / 2 ** 30),
      memory: `${settings.memory}${info ? ` (${info.memory.mode})` : ''}`,
      extensions: Object.keys(installed).filter(id => installed[id]?.enabled),
      log: readTail(logFile, 80),
    },
    os.homedir(),
  )
  clipboard.writeText(text)
  return text
})

// Atualização automática (só no app instalado): baixa em segundo plano a versão publicada no GitHub e instala ao reiniciar.
// Rascunhos não aparecem para ninguém: só a versão que o dono publicar. Procura ao abrir e, com o app aberto, de tempos em tempos.
const UPDATE_EVERY_MS = Number(process.env.FRAMES_TEST_UPDATE_MS) || 4 * 60 * 60_000
/** @type {{ state: 'downloading' | 'ready', version: string, percent?: number } | null} */
let update = null
/** @type {import('electron-updater').AppUpdater | null} */
let updater = null
async function checkUpdates() {
  if (!app.isPackaged) return
  const { autoUpdater } = (await import('electron-updater')).default
  updater = autoUpdater
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  const tell = (/** @type {typeof update} */ u) => send('frames:update', (update = u))
  autoUpdater.on('update-available', i => tell({ state: 'downloading', version: i.version, percent: 0 }))
  autoUpdater.on('download-progress', p => update && tell({ ...update, percent: Math.floor(p.percent) }))
  autoUpdater.on('update-downloaded', i => tell({ state: 'ready', version: i.version }))
  autoUpdater.on('error', err => {
    writeLog(`Update: ${err.message}`)
    // Download que falhou não fica preso em "Baixando": some do topo e tenta de novo na próxima procura.
    if (update?.state === 'downloading') tell(null)
  })
  // O erro já foi para o log pelo evento acima. Versão baixando ou pronta: não procura outra por cima.
  const look = () => void (update || autoUpdater.checkForUpdates().catch(() => {}))
  look()
  setInterval(look, UPDATE_EVERY_MS)
}
action('frames:update-state', { name: 'update.state', description: 'App update being downloaded or ready to install.', risk: 'read', input: obj() }, () => update)
// Reiniciar agora: o motor desliga no 'quit' e o instalador troca a versão (dados ficam na pasta de dados).
action('frames:update-install', { name: 'update.install', description: 'Restart FramesUI to install the downloaded update.', risk: 'system', ui: true, input: obj() }, () => {
  if (update?.state !== 'ready' || !updater) throw new Error(tr('No update is ready.'))
  updater.quitAndInstall()
})
action('frames:history', { name: 'history.list', description: 'Every result in the history, newest first.', risk: 'read', input: obj() }, () => forScreen(readHistory()))

// Estado vivo para o rodapé: memória de vídeo em uso, fila do motor e espaço livre no disco dos modelos.
action('frames:status', { name: 'engine.status', description: 'Engine state (on, waking, asleep), video memory in use, queue and free disk.', risk: 'read', input: obj() }, async () => {
  const disk = statfsSync(home)
  const space = { diskFreeGb: Math.round((disk.bavail * disk.bsize) / 2 ** 30), diskTotalGb: Math.max(1, Math.round((disk.blocks * disk.bsize) / 2 ** 30)), disk: path.parse(home).root.replace(/\\$/, '') }
  // Execuções da aba Fluxo (as das abas Imagem e Vídeo a interface já conhece).
  const flow = [...jobs.keys()].filter(k => k.startsWith('flow:')).length
  if (!engine) return { ...space, engine: booting ? 'waking' : 'asleep', vramUsedGb: 0, queue: 0, flow }
  const [stats, queue] = await Promise.all([fetch(`${engine.url}/system_stats`).then(r => r.json()), fetch(`${engine.url}/queue`).then(r => r.json())])
  const device = stats.devices?.[0]
  return {
    ...space,
    engine: 'on',
    vramUsedGb: ((device?.vram_total ?? 0) - (device?.vram_free ?? 0)) / 2 ** 30,
    queue: (queue.queue_running?.length ?? 0) + (queue.queue_pending?.length ?? 0),
    flow,
  }
})

// Trabalhos no motor: "create:<id>" (cada pedido das abas Imagem e Vídeo) e "flow:<id>" (cada execução da fila do editor).
// Cancelar um não derruba os outros. O id do motor chega quando ele aceita o pedido.
/** @type {Map<string, { id: string | null, ctrl: AbortController }>} */
const jobs = new Map()
/** Registra um trabalho e devolve o sinal de cancelar e o aviso de "aceito pelo motor". @param {string} key */
function track(key) {
  const job = { id: /** @type {string | null} */ (null), ctrl: new AbortController() }
  jobs.set(key, job)
  return {
    signal: job.ctrl.signal,
    /** @param {string} id */
    queued: id => {
      job.id = id
      if (job.ctrl.signal.aborted) void cancelEngineJob(id) // cancelado antes de o motor responder
    },
    done: () => jobs.get(key) === job && jobs.delete(key),
  }
}
// Vez de entregar ao motor: os pedidos chegam a ele na ordem dos cliques, mesmo que um leve mais tempo para ser montado.
let turn = Promise.resolve()
/**
 * O que um pedido na fila recebe. run: entrega o grafo ao motor; english: o texto em inglês para o modelo; improve: o pedido
 * reescrito para o modelo (Melhorar o pedido, já em inglês), ou null quando está desligado, a família não foi medida ou não deu;
 * see: pergunta ao melhor modelo que enxerga (EYES) sobre imagens, dentro do mesmo cancelar (null se não há nenhum no PC).
 * @typedef {{ run: (graph: Record<string, unknown>, opts?: { kinds?: string[], part?: [number, number], onOutputs?: (outputs: Record<string, any>) => void }) => Promise<{ outputs: Awaited<ReturnType<typeof runGraph>>, seconds: number }>, english: (text: string, model: string, hint?: { foreign?: boolean, edit?: boolean }) => Promise<string>, improve: (text: string, template: string, style?: string) => Promise<string | null>, see: (system: string, prompt: string, images: { file: string, cut?: boolean, folder?: 'output' | 'temp' | 'input', mp?: number, frame?: number }[], max?: number, ev?: Record<string, unknown>) => Promise<string | null>, signal: AbortSignal }} CreateJob
 */
/**
 * Geração das abas Imagem e Vídeo. Quem enfileira é o motor (um por vez, na ordem); cada pedido tem o id da interface e avisa
 * o próprio andamento em frames:run. O trabalho é registrado antes de tudo e o cancelar responde na hora, mesmo esperando a
 * vez ou com o motor ainda acordando (aí o pedido nem chega a ele: runGraph recusa sinal já cancelado).
 * @param {string} channel
 * @param {(job: CreateJob, ...args: any[]) => Promise<unknown>} fn
 *   run: entrega o grafo ao motor e espera; seconds conta só enquanto ele roda, sem a espera na fila.
 *   english: o texto em inglês para este modelo (o mesmo, se já serve ou se não dá para traduzir); foreign: o pedido ao lado
 *   foi traduzido, então um texto curto sem pista de língua ("borrado, feio") também é; edit: é um pedido de edição
 */
const handleCreate = (channel, fn) => handle(channel, (_e, runId, ...args) => startCreate(runId, job => fn(job, ...args)))
/**
 * Um pedido de geração na fila, venha da janela (handleCreate) ou de um agente (MCP): mesma vez, mesmo cancelar, mesmo aviso.
 * listen: quem mais acompanha o andamento além da janela (o agente que pediu, pelo MCP).
 * @param {unknown} runId @param {(job: CreateJob) => Promise<unknown>} fn @param {(ev: Record<string, unknown>) => void} [listen]
 */
const startCreate = async (runId, fn, listen) => {
  const id = String(runId ?? '').slice(0, 40)
  if (!id || jobs.has(`create:${id}`)) throw new Error(tr('Invalid request.'))
  const job = track(`create:${id}`)
  const myTurn = turn
  let pass = () => {}
  turn = new Promise(resolve => (pass = resolve))
  const canceled = new Promise((_, reject) => job.signal.addEventListener('abort', () => reject(new Error(tr('Generation canceled.')))))
  /** @param {Record<string, unknown>} ev */
  const tell = ev => {
    send('frames:run', { run: id, ...ev })
    listen?.(ev)
  }
  // Num lote, a barra de tarefas e o aviso são do lote inteiro, não de cada imagem.
  const alone = !inBatch.getStore()
  /** @param {Record<string, unknown>} graph @param {{ kinds?: string[], part?: [number, number], onOutputs?: (outputs: Record<string, any>) => void }} [opts] part: esta ida e o total delas; kinds: o que buscar do resultado (só imagens e vídeos, sem isto); onOutputs: o que os nós devolveram, como texto */
  const run = async (graph, opts = {}) => {
    if (!engine) await boot() // o motor dormiu: todo canal de geração o acorda aqui, sem precisar lembrar
    if (!engine) throw new Error(tr('The engine is not running.'))
    let started = Date.now()
    // Pedido em várias idas ao motor: as barras andam pelo todo, sem voltar ao começo a cada parte.
    const [at, of] = opts.part ?? [0, 1]
    const whole = (/** @type {{ done: number, total: number }} */ s) => ({ done: at * s.total + s.done, total: of * s.total })
    // Etapa em palavras e quantos dos nós que o motor vai rodar já terminaram (a barra do total na fila).
    // O catálogo diz quais nós são saída; se ainda não foi lido, contam todos e ele é pedido para a próxima, sem esperar.
    if (!catalogRead) void knownNodes().catch(() => {})
    const count = tally(nodesToRun(graph, catalogRead ?? {}))
    const outputs = await runGraph(
      engine.url,
      graph,
      (done, total) => {
        const all = whole({ done, total })
        tell({ type: 'progress', ...all })
        if (alone) taskbar(all.done / all.total)
      },
      ({ mime, bytes }) => tell({ type: 'preview', src: `data:${mime};base64,${bytes.toString('base64')}` }),
      node => {
        const type = String(/** @type {any} */ (graph[node ?? ''])?.class_type ?? '')
        const stage = stageOf(type)
        if (stage) tell({ type: 'stage', stage })
        const doing = phaseOf(type)
        tell({ type: 'node', ...whole(count.executing(node)), ...(doing && { doing }) })
      },
      engineId => {
        job.queued(engineId)
        pass()
      },
      {
        signal: job.signal,
        ...opts,
        onMessage: (type, data) => {
          if (type === 'execution_cached' && Array.isArray(data?.nodes) && data.nodes.length) tell({ type: 'node', ...whole(count.cached(data.nodes)) })
          if (type !== 'execution_start') return
          started = Date.now()
          tell({ type: 'start' })
          if (alone) taskbar(2) // carregando o modelo: barra sem fim na barra de tarefas
        },
      },
    )
    // Cancelado quando o motor já tinha terminado: o resultado não vai para o Histórico depois de "Geração cancelada".
    if (job.signal.aborted) throw new Error(tr('Generation canceled.'))
    return { outputs, seconds: Math.round((Date.now() - started) / 1000) }
  }
  const english = (/** @type {string} */ text, /** @type {string} */ model, hint = {}) => toEnglish(text, model, hint, { signal: job.signal, queued: job.queued, started: () => tell({ type: 'translating' }) })
  const improve = (/** @type {string} */ text, /** @type {string} */ template, style = '') => improveText(text, template, style, { signal: job.signal, queued: job.queued, started: () => tell({ type: 'translating', improve: true }) })
  /** @type {CreateJob['see']} */
  const see = async (system, prompt, images, max = 200, ev = {}) => {
    const brain = await agentBrain(EYES)
    if (!brain?.sees) return null
    tell({ type: 'checking', ...ev })
    return askBrain(brain, system, prompt, { images, max, job: { signal: job.signal, queued: job.queued } })
  }
  try {
    const work = myTurn.then(() => (job.signal.aborted ? undefined : fn({ run, english, improve, see, signal: job.signal })))
    work.catch(() => {}) // cancelado: o trabalho que ainda corre termina sozinho, sem erro solto
    const result = await Promise.race([work, canceled])
    if (alone) finished.push(.../** @type {Entry[]} */ ([result].flat()))
    return result
  } catch (err) {
    if (alone) noteFailure(err)
    throw err
  } finally {
    // A vez só passa adiante depois da vez de quem veio antes: cancelar enquanto espera não fura a ordem dos cliques.
    void myTurn.then(pass)
    job.done()
    if (alone) void notifyDone()
  }
}

/** Ações que geram (passam pela fila): o MCP as chama pelo mesmo startCreate. */
const creates = new Set()
/**
 * Geração do registro (handleCreate): a ação recebe em ctx.job o run e o english do pedido.
 * @param {string} channel @param {Omit<import('./engine/actions.mjs').ActionDef, 'handler' | 'channel'>} def
 * @param {(input: any, ctx: import('./engine/actions.mjs').CallContext & { job: CreateJob }) => Promise<unknown>} fn
 */
const createAction = (channel, def, fn) => {
  creates.add(def.name)
  actions.define({ ...def, channel, handler: /** @type {any} */ (fn) })
  handleCreate(channel, (job, ...args) => actions.call(def.name, fromArgs(def.args ?? [], args), { origin: 'ui', job }))
}

// Pedido em qualquer língua (src/engine/translate.mjs): o modelo de texto que já está no PC traduz antes de gerar.
/** Traduções já feitas: gerar de novo o mesmo texto não espera outra vez. @type {Map<string, string>} */
const translations = new Map()
/** O melhor tradutor instalado: nome como o motor lista e o tipo. @param {string} [first] o que já vai ser carregado para gerar, se servir */
async function translator(first) {
  if (!engine) return null
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  for (const [file, type] of [...TRANSLATORS].sort((a, b) => Number(b[0] === first) - Number(a[0] === first))) {
    const name = have.find(f => path.basename(f) === file)
    if (name) return { name, type }
  }
  return null
}
/**
 * @param {string} text @param {string} model modelo que vai receber o texto (alguns leem chinês) @param {{ foreign?: boolean, edit?: boolean }} hint foreign: na dúvida, não é inglês
 * @param {{ signal: AbortSignal, queued: (id: string) => void, started: () => void }} job
 */
async function toEnglish(text, model, { foreign = false, edit = false }, { signal, queued, started }) {
  if (!readSettings().translate || !needsEnglish(text, { ui: foreign ? '' : getLang(), chinese: readsChinese(model) })) return text
  const key = `${edit}:${text}`
  const known = translations.get(key)
  if (known) return known
  try {
    // Editar já carrega um modelo de texto que traduz: usar o mesmo poupa abrir outro.
    const by = await translator(edit ? (await editFiles()).encoder : undefined)
    if (!by || !engine) return text
    started()
    let say = text
    for (const chinese of [false, true]) {
      /** @type {unknown} */
      let answer
      await runGraph(engine.url, translateGraph(by.name, by.type, say, chinese, edit), undefined, undefined, undefined, queued, { signal, onOutputs: o => (answer = o.out?.text?.[0]) })
      const english = readTranslation(answer, text)
      if (!english) {
        if (typeof answer !== 'string' || !/\p{Script=Han}/u.test(answer)) break
        say = answer.slice(0, 5000)
        continue
      }
      if (translations.size > 200) translations.clear()
      translations.set(key, english)
      return english
    }
    writeLog('Translation: the answer was not usable; the text went as written.')
  } catch (err) {
    if (signal.aborted) throw err
    // Sem tradução ainda dá para gerar: o texto vai como foi escrito.
    writeLog(`Translation: ${inEnglish(/** @type {Error} */ (err).message)}`)
  }
  return text
}
// Melhorar o pedido (src/engine/enhance.mjs): o mesmo modelo de texto reescreve o pedido curto no jeito que o modelo de imagem lê
// melhor, já em inglês. Só nos fluxos medidos no eval:image (MEASURED: Z-Image Turbo e FLUX.2 Klein): em 2026-12-18, +0,085 ± 0,045 na nota
// (Z-Image em duas seeds e FLUX.2 Klein, 360 pares), mais nos pedidos com truque de linguagem e contagem; desligado por padrão,
// porque às vezes ele inventa um detalhe e custa cerca de 1 s.
/** Reescritas já feitas. @type {Map<string, string>} */
const improved = new Map()
/**
 * @param {string} text @param {string} template o fluxo pronto (a família diz o jeito de escrever) @param {string} style o estilo escolhido na tela, em inglês (só o Upsampler o lê)
 * @param {{ signal: AbortSignal, queued: (id: string) => void, started: () => void }} job
 * Quem pede decide (enhance no pedido: a chave da aba Imagem, ou o agente); o ajuste só guarda a chave ligada.
 * @returns {Promise<string | null>} null: fluxo não medido ou resposta que não serve (aí vai a tradução)
 */
async function improveText(text, template, style, { signal, queued, started }) {
  const family = familyOf(template)
  if (!canImprove(template) || !text.trim()) return null
  /** @param {string} key @param {string} better */
  const keep = (key, better) => {
    if (improved.size > 200) improved.clear()
    improved.set(key, better)
    return better
  }
  try {
    // O Upsampler (upsampler.mjs) não cuida de texto na imagem; resposta dele que não serve cai no reescritor de sempre.
    const s = readSettings()
    const up = engine && !hasLettering(text) ? promptModelNow(s.promptModel, await options(engine.url, 'CLIPLoader', 'clip_name'), simulatedCard(s.vramGb, process.env.FRAMES_VRAM_GB).vramGb) : null
    if (up && engine) {
      const key = `${up.name}:${style}:${text}`
      const known = improved.get(key)
      if (known) return known
      started()
      try {
        /** @type {unknown} */
        let answer
        await runGraph(engine.url, upsampleGraph(up.name, up.type, text, style), undefined, undefined, undefined, queued, { signal, onOutputs: o => (answer = o.out?.text?.[0]) })
        const better = readUpsampled(answer, text)
        if (better) {
          writeLog(`Improve prompt: rewritten by ${up.label}.`)
          return keep(key, better)
        }
        writeLog(`Improve prompt: the ${up.label} answer was not usable; trying the other text model.`)
      } catch (err) {
        if (signal.aborted) throw err
        writeLog(`Improve prompt (${up.label}): ${inEnglish(/** @type {Error} */ (err).message)}`)
      }
    }
    const key = `${family}:${text}`
    const known = improved.get(key)
    if (known) return known
    const by = await translator()
    // O leitor que só traduz (medido só na tradução): o pedido vai como foi escrito.
    if (!by || !engine || TRANSLATE_ONLY.has(path.basename(by.name))) return null
    started()
    /** @type {unknown} */
    let answer
    await runGraph(engine.url, enhanceGraph(by.name, by.type, text, family), undefined, undefined, undefined, queued, { signal, onOutputs: o => (answer = o.out?.text?.[0]) })
    const better = readEnhanced(answer, text)
    if (!better) {
      writeLog('Improve prompt: the answer was not usable; the prompt went as written.')
      return null
    }
    writeLog(`Improve prompt: rewritten by ${BRAIN_INFO[path.basename(by.name)]?.label ?? path.basename(by.name)}.`)
    return keep(key, better)
  } catch (err) {
    if (signal.aborted) throw err
    writeLog(`Improve prompt: ${inEnglish(/** @type {Error} */ (err).message)}`)
    return null
  }
}

// Situação para a tela: ligado em Ajustes e se há no PC um modelo que traduz (o mesmo que melhora o pedido).
action('frames:translator', { name: 'translate.status', description: 'Whether prompts in other languages are translated, whether prompts are improved, and if a local model can do it; whether Best result is on, and if a local vision model can pick.', risk: 'read', input: obj() }, async () => {
  await boot()
  const s = readSettings()
  return { on: s.translate, enhance: s.enhance, ready: !!(await translator()), best: s.best, sees: !!(await agentBrain(EYES))?.sees }
})
action('frames:set-enhance', { name: 'enhance.set', description: 'Turn on or off rewriting short image prompts into a full description for the chosen model.', risk: 'system', args: ['on'], input: obj({ on: bool }) }, ({ on }) =>
  writeSettings({ ...readSettings(), enhance: !!on }),
)
action('frames:set-best', { name: 'best.set', description: 'Turn Best result on or off: make several options and let a local vision model keep the one that follows the prompt best.', risk: 'system', args: ['on'], input: obj({ on: bool }) }, ({ on }) =>
  writeSettings({ ...readSettings(), best: !!on }),
)
action('frames:set-translate', { name: 'translate.set', description: 'Turn translation of prompts into English on or off.', risk: 'system', args: ['on'], input: obj({ on: bool }) }, ({ on }) =>
  writeSettings({ ...readSettings(), translate: !!on }),
)

// Modelos de texto por nível de PC (src/engine/textmodels.mjs), em Ajustes > Desempenho. O que está no PC é lido do
// disco (a pasta do app e as de outras instalações): abrir Ajustes não acorda o motor.
action('frames:text-models', { name: 'text.models', description: 'The local models that write texts (Agent, Carousel, Studio) and that rewrite image prompts: size, whether each is on this computer, what each does, and which one is in use.', risk: 'read', input: obj() }, () => {
  // "clip" é o nome antigo da mesma pasta, e o motor lê as duas.
  const have = ['text_encoders', 'clip'].flatMap(modelDirs).flatMap(({ dir }) => (existsSync(dir) ? readdirSync(dir, { recursive: true }).map(f => path.basename(String(f))) : []))
  const s = readSettings()
  const vram = simulatedCard(s.vramGb, process.env.FRAMES_VRAM_GB).vramGb
  const isHere = (/** @type {string} */ file) => have.includes(file)
  /** @param {import('./engine/textmodels.mjs').TextModel} m */
  const row = m => ({ id: m.id, label: m.label, size: m.size, installed: isHere(m.file), uses: m.uses, minVram: m.minVram, download: m.url ? `text:${m.id}` : null })
  const labelOf = (/** @type {import('./engine/textmodels.mjs').Use} */ use) => pickBrain(brainsFor(use), have, vram, chosenFile(s.textModel, use))?.label ?? null
  // O reescritor de sempre: o mesmo que translator() acha no motor.
  const by = TRANSLATORS.find(([file]) => have.includes(file))?.[0]
  const writer = by && !TRANSLATE_ONLY.has(by) ? (BRAIN_INFO[by]?.label ?? by) : null
  return {
    text: s.textModel,
    prompt: s.promptModel,
    vram,
    inUse: { agent: labelOf('agent'), carousel: labelOf('carousel'), director: labelOf('director'), eyes: pickBrain(FILM_EYES, have, vram)?.label ?? null, prompt: promptModelNow(s.promptModel, have, vram)?.label ?? writer },
    texts: TEXT_MODELS.map(row),
    eyes: EYE_MODELS.map(row),
    // Sem endereço para baixar, só aparece para quem já tem o arquivo.
    prompts: PROMPT_MODELS.map(row).filter(m => m.installed || m.download),
  }
})
action('frames:set-text-model', { name: 'text.choose', description: 'Choose the model that writes texts (auto, or one from text.models).', risk: 'system', args: ['id'], input: obj({ id: oneOf(TEXT_CHOICES) }, ['id']) }, ({ id }) =>
  writeSettings({ ...readSettings(), textModel: id }),
)
action('frames:set-prompt-model', { name: 'enhance.choose', description: 'Choose the model that rewrites image prompts (auto, text for the translation model, or one from text.models).', risk: 'system', args: ['id'], input: obj({ id: oneOf(PROMPT_CHOICES) }, ['id']) }, ({ id }) =>
  writeSettings({ ...readSettings(), promptModel: id }),
)

/** @param {string | null} id */
const cancelEngineJob = async id => {
  if (engine && id) await fetch(`${engine.url}/api/jobs/${encodeURIComponent(id)}/cancel`, { method: 'POST' }).catch(() => {})
}
/** @param {string} key */
const cancel = async key => {
  const job = jobs.get(key)
  if (!job) return
  job.ctrl.abort()
  await cancelEngineJob(job.id)
}

// Ajustes: modo de memória. O motor só lê as opções ao ligar, então ele é desligado e ligado de novo.
/** Desliga o motor (esperando ele terminar de ligar, se estiver ligando). */
async function stopEngine() {
  await booting?.catch(() => {})
  await closing // dormiu agora há pouco: o processo ainda pode estar fechando
  const old = engine
  engine = undefined
  booting = undefined
  catalog = undefined
  templates = undefined
  await old?.stop()
}

/** Desliga e liga o motor de novo (ele só lê opções e extensões ao ligar). */
async function restartEngine() {
  await stopEngine()
  return boot()
}

action('frames:set-lang', { name: 'settings.language', description: 'Change the app language ("auto" follows Windows).', risk: 'system', args: ['setting'], input: obj({ setting: str(10) }) }, ({ setting }) => {
  const next = Object.hasOwn(LANGS, String(setting)) ? String(setting) : 'auto'
  writeSettings({ ...readSettings(), lang: next })
  applyLang(next)
  templates = undefined // títulos e descrições dos fluxos prontos vêm do motor em cada idioma
  return { setting: next, lang: getLang() }
})

action('frames:set-memory', { name: 'settings.memory', description: 'Change the memory mode (auto, economy, max). Restarts the engine.', risk: 'system', args: ['setting'], input: obj({ setting: oneOf(MEMORY) }, ['setting']) }, async ({ setting }) => {
  if (!MEMORY.includes(setting)) throw new Error(tr('Invalid memory mode.'))
  if (jobs.size) throw new Error(tr('Wait for the generation to finish before changing the mode.'))
  const restart = restartEngine
  const before = readSettings().memory
  writeSettings({ ...readSettings(), memory: setting })
  try {
    return await restart()
  } catch (err) {
    // O motor não ligou no modo novo: volta ao anterior, para não ficar preso nele (nem na próxima abertura).
    writeSettings({ ...readSettings(), memory: before })
    await restart()
    throw new Error(tr('The engine did not start in that mode, so I went back to the previous one. {0}', String(/** @type {Error} */ (err).message).split('\n')[0]))
  }
})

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
  const log = line => send('frames:log', line.replace(/comfy[- ]?ui/gi, 'engine'))
  try {
    // Motor desligado durante o trabalho: no Windows, biblioteca nativa carregada por ele fica travada e não pode ser trocada.
    step(tr('Stopping the engine'))
    // Em manutenção antes de parar: enquanto o processo do motor fecha, nenhum pedido (catálogo, geração) liga outro em cima das
    // bibliotecas que vão mudar.
    maintenance = true
    try {
      await stopEngine()
      await work(log, step)
    } finally {
      maintenance = false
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

/** Lado em pixels, múltiplo de 64 (exigência do modelo). @param {number} n */
const snap = n => Math.max(512, Math.round(n / 64) * 64)

/** O arquivo está na pasta de modelos do FramesUI. @param {string} folder @param {string} file */
const onDisk = (folder, file) => existsSync(path.join(data, 'models', folder, file))
/** O que esta placa aproveita (cardKinds): NVFP4 nas RTX 50, leitor de texto em 4 bits nas NVIDIA de até 8 GB. */
const cardNow = () => {
  const s = readSettings()
  return cardKinds(s.gpu, s.vramGb)
}
/**
 * Trocas que valem agora: a versão da placa (cardSwaps) e a versão mais leve que outra ferramenta já baixou (lighterSwaps).
 * @param {string} [template] o fluxo; sem ele, só as trocas que valem em qualquer fluxo
 */
const swapsNow = template => ({ ...cardSwaps(cardNow(), onDisk, template), ...lighterSwaps(onDisk) })

/**
 * O arquivo do fluxo está no PC, ele ou a versão leve que o fluxo passa a usar (withLighter).
 * @param {Map<string, Set<string>>} have @param {{ name: string, directory: string }} m @param {string} [template]
 */
const isThere = (have, m, template) => {
  const swap = swapsNow(template)[m.name]
  return !!have.get(m.directory)?.has(m.name) || !!(swap && have.get(m.directory)?.has(swap))
}

/**
 * Fluxo que roda pelo outro caminho (branchSkips): o arquivo do caminho desligado não falta, e o tamanho é o dos arquivos que ele
 * usa, lidos do disco (o do índice conta o caminho que não roda: o FLUX.2 Klein pedia 7,7 GB que o Editar já dispensa).
 * @param {{ name: string, size: number, models: ModelFile[] }} t
 */
const asRuns = t => {
  const skip = branchSkips(t.name, onDisk)
  if (!skip.length) return { models: t.models, size: t.size }
  const swaps = swapsNow(t.name)
  const models = t.models.filter(m => !skip.includes(m.name))
  const files = models.map(m => path.join(data, 'models', m.directory, swaps[m.name] ?? m.name))
  // Falta algum arquivo: o tamanho do índice (maior, mas nunca menor que o download de verdade).
  if (!files.every(f => existsSync(f))) return { models, size: t.size }
  return { models, size: files.reduce((sum, f) => sum + statSync(f).size, 0) }
}
/** Fluxo pronto como veio com o motor, com a versão leve de um arquivo quando só ela está no PC (withLighter). @param {string} name */
const readTemplate = name => readyTemplate(name, JSON.parse(readFileSync(path.join(templatesDir(), `${name}.json`), 'utf8')), onDisk, cardNow())

/** Arquivos que a aba Imagem usa deste fluxo (menos que o fluxo inteiro quando ele traz um modelo que reescreve o texto). @param {Template} t @param {Record<string, any>} known */
const imageFiles = (t, known) => {
  const swaps = swapsNow(t.name)
  const models = t.models.map(m => (swaps[m.name] ? { ...m, name: swaps[m.name] } : m))
  return usedModels(imagePrompt(readTemplate(t.name), known, { prompt: 'x', width: 1024, height: 1024, batch: 1, seed: 0 }).prompt, models)
}

/** Fluxo pronto de imagem da lista da aba Imagem, já com os modelos que ela usa no disco. @param {unknown} name */
async function imageTemplate(name) {
  const t = IMAGE_TEMPLATES.includes(String(name)) ? (await loadTemplates()).find(x => x.name === name) : undefined
  if (!t) throw new Error(tr('Choose a model from the list.'))
  const have = await installed(t.models.map(m => m.directory))
  const files = imageFiles(t, await knownNodes())
  if (files.some(m => !have.get(m.directory)?.has(m.name))) throw new Error(tr('Download the model {0} before generating.', t.model))
  return t
}

// Modelos atuais da aba Imagem: tamanho do download, quantos arquivos faltam e se aceitam imagem de entrada.
action('frames:image-models', { name: 'image.models', description: 'The current Image-tab models: download size, missing files, image input and license note.', risk: 'read', input: obj() }, async () => {
  const { vramGb, memory } = await boot()
  if (!engine) throw new Error(tr('The engine is not running.'))
  const known = await knownNodes()
  const list = await loadTemplates()
  const have = await installed(list.filter(t => IMAGE_TEMPLATES.includes(t.name)).flatMap(t => t.models.map(m => m.directory)))
  const probe = { prompt: 'x', width: 1024, height: 1024, batch: 1, seed: 0 }
  const out = []
  for (const name of IMAGE_TEMPLATES) {
    const t = list.find(x => x.name === name)
    if (!t) continue
    /** @type {ModelFile[]} */
    let files
    try {
      files = imageFiles(t, known)
    } catch {
      continue // este motor não monta mais o fluxo no modo simples: fica de fora
    }
    let img2img = true
    try {
      imagePrompt(readTemplate(name), known, { ...probe, image: 'x.png' })
    } catch {
      img2img = false
    }
    const missing = files.filter(m => !have.get(m.directory)?.has(m.name)).length
    if (missing && OLD_IMAGE_TEMPLATES.includes(name)) continue
    out.push({ name, title: t.model, size: REAL_SIZES[name] ?? asRuns(t).size, missing, img2img, guide: CONTROL_TEMPLATES.includes(name) && canGuide(known), note: LICENSE_NOTES[name] ?? null })
  }
  return rightVersions(out, vramGb, memory.setting)
})

/** Cabeçalhos já lidos (formas das camadas), por arquivo; o tamanho e a data dizem se ele mudou. @type {Map<string, { stamp: string, tensors: ReturnType<typeof readTensors> }>} */
const headers = new Map()
/** O cabeçalho de um arquivo de modelo, achado nas pastas do Frames e de outras instalações. @param {string} folder @param {string} name */
function headerOf(folder, name) {
  const file = [folder, ...(folder === 'diffusion_models' ? ['unet'] : [])].flatMap(f => modelDirs(f)).map(d => path.join(d.dir, name)).find(f => existsSync(f))
  if (!file) return null
  const { size, mtimeMs } = statSync(file)
  const stamp = `${size}:${mtimeMs}`
  const seen = headers.get(file)
  if (seen?.stamp === stamp) return seen.tensors
  const tensors = readTensors(file)
  headers.set(file, { stamp, tensors })
  return tensors
}
/** As LoRAs que o motor enxerga agora: arquivo posto na pasta há pouco já vale. @returns {Promise<string[]>} */
const loraNames = async () => (engine ? options(engine.url, 'LoraLoader', 'lora_name') : [])

/** As LoRAs do pedido, conferidas contra a pasta, dizendo quais mexem também no modelo de texto. @param {any} input */
async function readyLoras(input) {
  const wanted = lorasOf(input)
  if (!wanted.length) return []
  const names = await loraNames()
  return wanted.map(l => {
    if (!names.includes(l.name)) throw new Error(tr('The LoRA {0} is not in the folder. Remove it from the list or put the file back.', l.name))
    const head = headerOf('loras', l.name)
    return { ...l, text: !!head && loraShapes(head.tensors).text }
  })
}
/** @param {import('./renderer/flow/graph.mjs').Prompt} graph @param {Awaited<ReturnType<typeof readyLoras>>} loras */
function useLoras(graph, loras) {
  if (!addLoras(graph, loras)) throw new Error(tr('This model does not take LoRAs in simple mode. Open its workflow in the Workflow tab.'))
}

action(
  'frames:loras',
  {
    name: 'loras.list',
    description: 'The LoRAs on this computer for a model (template from image.models or templates.list, or a checkpoint): fits says whether each one was made for it, trigger is the activation phrase written in the file. supported is false when the model takes no LoRA.',
    risk: 'read',
    args: ['...'],
    input: obj({ template: orNull(str(200)), model: str(500) }),
  },
  async ({ template, model }) => {
    const { models } = await boot()
    const names = await loraNames()
    /** @type {{ folder: string, file: string } | null} */
    let target = null
    if (template) {
      const t = (await loadTemplates()).find(x => x.name === template)
      if (!t) throw new Error(tr('Template not found.'))
      const known = await knownNodes()
      const graph = IMAGE_TEMPLATES.includes(t.name) ? imagePrompt(readTemplate(t.name), known, { prompt: 'x', width: 1024, height: 1024, batch: 1, seed: 0 }).prompt : appSpec(readTemplate(t.name), known).prompt
      target = loraTarget(graph)
    } else if (models.includes(String(model))) target = { folder: 'checkpoints', file: String(model) }
    if (!target) return { supported: false, max: MAX_LORAS, loras: [] }
    const head = headerOf(target.folder, target.file)
    const shapes = head && modelShapes(head.tensors)
    return {
      supported: true,
      max: MAX_LORAS,
      loras: names.map(name => {
        const lora = headerOf('loras', name)
        return { name, fits: lora && shapes ? loraFit(loraShapes(lora.tensors), shapes) : 'unknown', trigger: lora ? triggerOf(lora.meta) : '' }
      }),
    }
  },
)

/** Termos do estilo escolhido, em inglês, depois do texto (que pode ter sido traduzido). @param {any} input */
const withStyle = input => {
  const add = String(input?.add ?? '').slice(0, 500)
  return (/** @type {string} */ text) => (add && text ? `${text}, ${add}` : text)
}

// Campos de pedido que as abas Imagem e Vídeo repetem.
const loraItem = obj({ name: str(500), strength: num(0, 2) }, ['name'])
const loraList = list(loraItem, MAX_LORAS)
// Imagem que uma ferramenta recebe (toolSource): file, do histórico, ou a foto do PC com nome e tamanho.
const sourceFields = { file: str(300), image: bytes, name: str(300), width: int(1, 100_000), height: int(1, 100_000) }
const promptFields = { prompt: str(), add: str(1000), negative: str(), format: str(10), seed: orNull(int(0)), quality: oneOf(['draft', 'full']), params: anyObject }
createAction(
  'frames:generate',
  {
    name: 'image.generate',
    description: 'Generate images from a prompt with a current model (template) or a checkpoint; optionally from an input image. guide: follow the outline (edges), depth or pose of a photo (only templates with guide: true in image.models; the image keeps the proportion of the photo). enhance: rewrite a short prompt into a full description first (only some templates). best: make 2 or 4 options (by the card) and keep first the one a local vision model finds closest to the prompt.',
    risk: 'create',
    args: ['...'],
    input: obj(
      {
        ...promptFields,
        model: str(500),
        template: orNull(str(200)),
        enhance: bool,
        best: bool,
        steps: int(1, 200),
        cfg: num(0, 30),
        batch: int(1, 4),
        sampler: str(50),
        // lora: a única de antes (resultados antigos do Histórico); loras: a lista.
        lora: orNull(loraItem),
        loras: loraList,
        strength: num(0, 1),
        image: orNull(bytes),
        imageName: orNull(str(300)),
        guide: orNull(obj({ ...sourceFields, imageName: str(300), kind: oneOf([...CONTROL_KINDS]), strength: num(0, 1) }, ['kind'])),
      },
      ['prompt'],
    ),
  },
  async (input, { job: { run, english, improve, see, signal } }) => {
  const { models, samplers } = await boot()
  if (!engine) throw new Error(tr('The engine is not running.'))
  // Só passam ao motor os campos esperados, já validados.
  const template = input?.template ? await imageTemplate(input.template) : null
  const ckpt = String(input?.model)
  if (!template && !models.includes(ckpt)) throw new Error(tr('Choose a model from the list.'))
  const prompt = String(input?.prompt ?? '').trim().slice(0, 5000)
  if (!prompt) throw new Error(tr('Write what you want to generate.'))
  let [width, height] = Object.hasOwn(FORMATS, String(input?.format)) ? FORMATS[input.format] : FORMATS['1:1']
  // Rascunho: 75% do lado, cerca de metade dos pixels. Mais rápido e cabe em placa menor.
  if (input?.quality === 'draft') [width, height] = [snap(width * 0.75), snap(height * 0.75)]
  const steps = Math.min(60, Math.max(4, Math.round(Number(input?.steps)) || 25))
  const cfg = Math.min(15, Math.max(1, Number(input?.cfg) || 6))
  // Melhor resultado: o número de opções vem da placa (best.mjs), no lugar da quantidade escolhida.
  // Sem modelo que veja, o pedido segue com a quantidade pedida (escolher não daria). A placa é a mesma que a memória usa (simulada
  // nas provas com FRAMES_VRAM_GB).
  const best = input?.best === true && !!(await agentBrain(EYES))?.sees
  const batch = best ? bestCount(simulatedCard(readSettings().vramGb ?? 0, process.env.FRAMES_VRAM_GB).vramGb) : Math.min(4, Math.max(1, Math.round(Number(input?.batch)) || 1))
  const seed = seedOf(input?.seed)
  const negative = String(input?.negative ?? '').slice(0, 5000)
  const [sampler, scheduler] = SAMPLERS[samplers.includes(input?.sampler) ? input.sampler : 'balanced']
  const loras = await readyLoras(input)
  // Imagem de entrada: nova (bytes) ou a mesma de uma geração anterior (nome na pasta de entrada).
  const reuse = input?.imageName ? path.basename(String(input.imageName)) : null
  if (reuse && !existsSync(path.join(inputDir, reuse))) throw new Error(tr('The input image from that generation is no longer on this computer.'))
  const strength = Math.min(1, Math.max(0.05, Number(input?.strength) || 0.6))
  // Guiar por uma foto: a imagem sai na proporção dela, e o mapa é lido nesse tamanho.
  if (input?.guide && (input?.image || reuse)) throw new Error(tr('Use a guide photo or an input image, not both.'))
  if (input?.guide && !(template && CONTROL_TEMPLATES.includes(template.name) && canGuide(await knownNodes()))) throw new Error(tr('This model does not follow a guide photo. Choose Z-Image Turbo.'))
  const photo = input?.guide ? await guidePhoto(input.guide) : null
  if (photo) ({ width, height } = controlSize(photo.width, photo.height, input?.quality === 'draft'))
  if (photo?.kind === 'pose' && !(await hasPeople(photo.image, { width, height }, signal))) throw new Error(tr('I found no person in the guide photo. Use Outline or Depth.'))
  const guide = photo && { ...photo, strength: Math.min(1, Math.max(MIN_STRENGTH, Number(input.guide.strength) || CONTROL_STRENGTH[photo.kind])) }
  const model = template?.name ?? ckpt
  // Melhorar o pedido (só fluxo pronto de família medida); sem ele, ou se não deu, a tradução.
  const better = template && input?.enhance === true ? await improve(prompt, template.name, String(input?.add ?? '').slice(0, 500)) : null
  const sent = better ?? (await english(prompt, model))
  const styled = withStyle(input)
  // O pedido é montado antes de enviar a imagem nova: modelo que não aceita imagem recusa sem deixar arquivo para trás.
  const fit = { prompt: styled(sent), negative: await english(negative, model, { foreign: better ? needsEnglish(prompt, { ui: getLang() }) : sent !== prompt }), width, height, batch, seed, image: input?.image ? 'frames_pendente.png' : reuse, strength }

  let graph
  if (template) {
    graph = imagePrompt(readTemplate(template.name), await knownNodes(), fit).prompt
  } else {
    graph = txt2img({ ckpt, prompt: fit.prompt, negative: fit.negative, width, height, steps, cfg, seed, batch, sampler, scheduler })
    if (fit.image) adjustImage(graph, parseCatalog(await knownNodes()), fit)
  }
  useLoras(graph, loras)
  if (guide && !addGuide(graph, { ...guide, width, height })) throw new Error(tr('This model does not follow a guide photo. Choose Z-Image Turbo.'))
  const image = input?.image ? await uploadImage(input.image, 'frames_imagem') : reuse
  if (input?.image) graph.frames_in.inputs.image = image
  const { outputs, seconds } = await run(graph)
  // Só o que foi salvo na pasta de saída (fluxos prontos podem ter prévias na pasta temporária).
  const images = outputs.filter(o => o.type === 'output' && !o.subfolder)
  if (!images.length) throw new Error(tr('The engine finished without returning an image.'))
  // Em lote, o motor usa a mesma seed e muda o ruído por posição; cada imagem guarda a seed do pedido.
  // A variação usa a mesma foto de guia, já na pasta de entrada. A troca vem antes do keepParams: com os bytes da foto (gerar antes de
  // o mapa ficar pronto), o pedido passa do limite dele e o resultado ficaria sem Variação nem Usar ajustes.
  const asked = input?.params
  const params = keepParams(guide && asked?.request ? { ...asked, request: { ...asked.request, guide: { imageName: guide.image, kind: guide.kind, strength: guide.strength, width: guide.width, height: guide.height } } } : asked)
  // Fluxo pronto: passos e CFG são os do fluxo (0 quando ele calcula, e a tela não mostra).
  const used = template
    ? { steps: Number(firstValue(graph, ['steps']) ?? 0) || 0, cfg: Number(firstValue(graph, ['cfg']) ?? 0) || 0, model: template.title }
    : { steps, cfg, model: ckpt }
  if (template) used.model = template.model
  /** @type {Entry[]} */
  const entries = images.map(img => ({ file: img.filename, prompt: styled(prompt), ...(sent !== prompt ? { english: styled(sent) } : {}), ...(better ? { enhanced: true } : {}), seed, ...used, width, height, seconds, at: Date.now(), graph, engine: engineNow(), params, startImage: image }))
  if (best && entries.length > 1) {
    // Escolher que deu erro (o modelo de visão não carregou, faltou memória) não perde as opções prontas: ficam na ordem do motor.
    // A lista sai do pedido em inglês, como no eval:image (em português o modelo errava o JSON); melhorado não: ele inventa detalhe.
    const request = better ? await english(prompt, model) : sent
    const chosen = await pickOption(request, entries, see).catch(err => {
      if (signal.aborted) throw err // cancelado: nada vai para o Histórico
      writeLog(`best: ${inEnglish(err instanceof Error ? err.message : String(err))}`)
      return null
    })
    if (chosen) entries.unshift(...entries.splice(chosen.index, 1).map(e => ({ ...e, best: chosen.best })))
    // O motor pode terminar a última conferência depois do cancelar (runGraph não confere o sinal depois do sucesso): nada vai
    // para o Histórico nem para a pasta de resultados.
    if (signal.aborted) throw new Error(tr('Generation canceled.'))
  }
  addHistory(entries)
  return entries
  },
)

/**
 * Melhor resultado (best.mjs): o modelo de visão escreve a lista do que o pedido pede, sem ver as opções; confere cada opção contra
 * ela e lê de volta o texto entre aspas. Devolve qual fica e o que foi conferido nela; null quando não há modelo que veja ou a
 * lista saiu fora do formato (a ordem fica como o motor devolveu).
 * @param {string} prompt o pedido em inglês, sem estilo nem reescrita @param {Entry[]} entries @param {CreateJob['see']} see
 */
async function pickOption(prompt, entries, see) {
  const choosing = { best: true }
  const checks = readChecklist(await see(checklistSystem, checklistPrompt(prompt), [], 300, choosing))
  if (!checks) {
    writeLog('best: the checklist came back out of format; options kept in engine order')
    return null
  }
  const want = wantedText(prompt)
  const options = []
  for (const e of entries) {
    const look = [{ file: e.file, mp: 1 }]
    const read = want.length ? readText(await see(readSystem, readPrompt, look, 160, choosing)) : null
    const judged = readScore(await see(judgeSystem, judgePrompt(prompt, checks), look, 500, choosing), checks.length)
    options.push({ score: optionScore(judged, want, read), people: judged?.people ?? null, passed: judged?.checks ?? [], read })
  }
  const { index, picked } = pickBest(options)
  if (!picked) {
    writeLog('best: no option could be judged; options kept in engine order')
    return null
  }
  const o = options[index]
  return { index, best: { of: entries.length, checks, passed: o.passed, ...(want.length ? { text: want.map(w => ({ want: w, read: o.read })) } : {}) } }
}

const fileInput = obj({ file: str(300) }, ['file'])
// Fluxo exato de um resultado, para abrir no editor. Gerações antigas: o pedido que o motor gravou dentro do arquivo.
action('frames:entry-graph', { name: 'history.graph', description: 'The exact engine request behind a result, to open it in nodes.', risk: 'read', args: ['file'], input: fileInput }, ({ file }) => {
  const name = path.basename(String(file))
  const entry = readHistory().find(e => e.file === name)
  const graph = entry && graphOf(entry)
  if (graph) return graph
  return existsSync(outputFile(name)) ? graphInFile(new Uint8Array(readFileSync(outputFile(name)))) : null
})

action('frames:favorite', { name: 'history.favorite', description: 'Mark or unmark a result as favorite.', risk: 'create', args: ['file', 'fav'], input: obj({ file: str(300), fav: bool }, ['file']) }, ({ file, fav }) => {
  const list = readHistory().map(e => (e.file === path.basename(String(file)) ? { ...e, fav: !!fav } : e))
  writeHistory(list)
  return forScreen(list)
})

/** Para a Lixeira. O vídeo que acabou de sair da tela pode segurar o arquivo por um instante: tenta de novo antes de desistir. @param {string} file */
async function toTrash(file) {
  for (let tries = 0; ; tries++) {
    try {
      return await shell.trashItem(file)
    } catch (err) {
      if (tries >= 3 || !existsSync(file)) throw err
      await new Promise(done => setTimeout(done, 300))
    }
  }
}

/**
 * O que saiu do Histórico desde a abertura, para o Desfazer: a entrada inteira (com o pedido ao motor, que a tela não tem) e se a
 * cópia da pasta de resultados foi junto. @type {Map<string, { entry: Entry, copy: boolean }>}
 */
const binnedEntries = new Map()
/** @param {Entry} entry @param {boolean} copy */
const noteBinned = (entry, copy) => {
  binnedEntries.delete(entry.file)
  binnedEntries.set(entry.file, { entry, copy })
  if (binnedEntries.size > 100_000) binnedEntries.delete(/** @type {string} */ (binnedEntries.keys().next().value))
}

// Manda um resultado para a Lixeira (dá para recuperar de lá). Só arquivos do histórico, só da pasta de saída.
action('frames:trash', { name: 'history.trash', description: 'Send a result to the Recycle Bin and take it out of the history.', risk: 'destructive', args: ['file'], input: fileInput }, async ({ file }) => {
  const name = path.basename(String(file))
  const entry = readHistory().find(e => e.file === name)
  if (!entry) throw new Error(tr('That result is no longer in the history.'))
  await toTrash(outputFile(name))
  noteBinned(entry, false)
  const list = readHistory()
  writeHistory(list, [name])
  markCleared(historyFile)
  return forScreen(list)
})

action('frames:screen-error', { name: 'app.screen-error', description: 'Log an error of the window.', risk: 'read', ui: true, args: ['...'], input: obj({ text: str(2000) }, ['text']) }, ({ text }) => writeLog(`Window error: ${text}`))

// Vários de uma vez (Selecionar, no Histórico), em partes: a tela pede até MAX_TRASH por vez, para mostrar o andamento e poder parar.
// copies: também a cópia na pasta de resultados da pessoa (entry.saved, do disco, nunca da tela). Um que falha não para os outros.
const MAX_TRASH = 50
action(
  'frames:trash-many',
  { name: 'history.trash-many', description: 'Send several results to the Recycle Bin and take them out of the history.', risk: 'destructive', ui: true, args: ['...'], input: obj({ files: list(str(300), MAX_TRASH), copies: bool }, ['files']) },
  async ({ files, copies }) => {
    const known = new Map(readHistory().map(e => [e.file, e]))
    /** @type {string[]} */
    const failed = []
    /** @type {string[]} */
    const removed = []
    let kept = 0
    for (const file of new Set(files.map((/** @type {string} */ f) => path.basename(f)))) {
      const entry = known.get(file)
      if (!entry) continue // já saiu do histórico
      try {
        await toTrash(outputFile(file))
      } catch (err) {
        writeLog(`History: could not delete a result: ${inEnglish(/** @type {Error} */ (err).message)}`)
        failed.push(file)
        continue
      }
      removed.push(file)
      noteBinned(entry, false)
      if (!copies || !entry.saved || !existsSync(entry.saved)) continue
      try {
        await toTrash(entry.saved)
        noteBinned(entry, true)
      } catch (err) {
        writeLog(`Library: could not delete a copy: ${inEnglish(/** @type {Error} */ (err).message)}`)
        kept++
      }
    }
    writeHistory(readHistory(), removed)
    markCleared(historyFile)
    return { failed, kept }
  },
)

// Desfazer: os arquivos voltam da Lixeira (recycle.mjs) e a entrada volta ao lugar dela no Histórico, com favorito e pedido.
action(
  'frames:trash-undo',
  { name: 'history.trash-undo', description: 'Bring results just deleted back from the Recycle Bin to the history.', risk: 'create', ui: true, args: ['...'], input: obj({ files: list(str(300), 100_000) }, ['files']) },
  ({ files }) => {
    // O motor pode ter dado o mesmo nome a um resultado novo: o apagado fica na Lixeira, nunca por cima.
    const wanted = [...new Set(files.map((/** @type {string} */ f) => path.basename(f)))].flatMap(f => binnedEntries.get(f) ?? []).filter(b => !existsSync(outputFile(b.entry.file)))
    const back = restoreFiles(wanted.flatMap(b => [outputFile(b.entry.file), ...(b.copy && b.entry.saved ? [b.entry.saved] : [])]))
    const entries = wanted.filter(b => back.has(outputFile(b.entry.file))).map(b => b.entry)
    for (const e of entries) binnedEntries.delete(e.file)
    const names = new Set(entries.map(e => e.file))
    if (entries.length) writeHistory([...readHistory().filter(e => !names.has(e.file)), ...entries].sort((a, b) => (b.at || 0) - (a.at || 0)))
    writeLog(`History: ${entries.length} of ${files.length} deleted results brought back.`)
    return { back: entries.length, missing: files.length - entries.length, list: forScreen(readHistory()) }
  },
)

// Backup (backup.mjs): fazer e restaurar, um de cada vez, com o andamento em frames:backup-step.
/** @type {AbortController | null} */
let backingUp = null
/** @template T @param {(job: { step: import('./engine/backup.mjs').Step, signal: AbortSignal }) => Promise<T>} work @returns {Promise<T | null>} null: a pessoa parou */
async function backupJob(work) {
  if (backingUp) throw new Error(tr('A backup is already running.'))
  const job = (backingUp = new AbortController())
  let told = 0
  try {
    return await work({
      signal: job.signal,
      step: (done, total) => {
        if (done < total && Date.now() - told < 150) return
        told = Date.now()
        send('frames:backup-step', { done, total })
      },
    })
  } catch (err) {
    const e = /** @type {any} */ (err)
    if (e?.stopped) return null
    writeLog(`Backup: ${e?.message}`)
    if (e?.needs !== undefined) throw new Error(tr('Not enough free space: {0} GB needed.', (e.needs / 1e9).toFixed(1)))
    throw new Error(tr('The backup could not be finished: {0}', String(e?.message ?? e)))
  } finally {
    backingUp = null
  }
}
/** Escolhe a pasta; nas provas, a de FRAMES_TEST_BACKUP. @param {string} title */
async function backupFolder(title) {
  if (process.env.FRAMES_TEST_BACKUP) return process.env.FRAMES_TEST_BACKUP
  const pick = await dialog.showOpenDialog(/** @type {BrowserWindow} */ (win), { title, properties: ['openDirectory', 'createDirectory'] })
  return pick.canceled ? null : pick.filePaths[0] ?? null
}
action('frames:backup-make', { name: 'backup.make', description: 'Copy the history, chats, carousels, films and settings to a folder the person chooses.', risk: 'create', ui: true, input: obj() }, async () => {
  const folder = await backupFolder(tr('Choose where to put the backup'))
  if (!folder) return null
  // Dentro da pasta de dados, o backup iria embora junto com ela.
  const inside = path.relative(data, folder)
  if (!inside.startsWith('..') && !path.isAbsolute(inside)) throw new Error(tr('Choose a folder outside the FramesUI data folder.'))
  const now = new Date()
  const two = (/** @type {number} */ n) => String(n).padStart(2, '0')
  const name = `FramesUI backup ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}-${two(now.getMinutes())}`
  let to = path.join(folder, name)
  for (let n = 2; existsSync(to); n++) to = path.join(folder, `${name} (${n})`)
  const made = await backupJob(job => makeBackup({ data, to, version: app.getVersion(), ...job }))
  if (made) backupMade = made.folder
  return made
})
/** O último backup feito, para o Abrir pasta. @type {string | null} */
let backupMade = null
action('frames:backup-open', { name: 'backup.open', description: 'Open the folder of the backup just made.', risk: 'read', ui: true, input: obj() }, async () => {
  if (backupMade) await shell.openPath(backupMade)
})
// A pasta escolhida fica aqui: a tela confirma o que há nela, mas nunca manda um caminho.
/** @type {string | null} */
let backupPicked = null
action('frames:backup-pick', { name: 'backup.pick', description: 'Choose a backup folder and say what is in it.', risk: 'read', ui: true, input: obj() }, async () => {
  const folder = await backupFolder(tr('Choose the backup folder'))
  if (!folder) return null
  const found = readBackup(folder)
  if (!found) throw new Error(tr('This folder is not a FramesUI backup. Choose the folder whose name starts with "FramesUI backup".'))
  backupPicked = folder
  return found
})
action('frames:backup-restore', { name: 'backup.restore', description: 'Add what is in the chosen backup to this computer, without replacing anything.', risk: 'system', ui: true, input: obj() }, async () => {
  const from = backupPicked
  if (!from) throw new Error(tr('Invalid request.'))
  const r = await backupJob(job => restoreBackup({ data, from, maxChats: MAX_CHATS, maxMemory: MAX_MEMORY, maxElements: MAX_ELEMENTS, ...job }))
  if (!r) return null
  const before = readSettings().lang
  writeSettings(parseSettings(JSON.stringify({ ...readSettings(), ...r.settings }), LANGS))
  if (readSettings().lang !== before) {
    applyLang(readSettings().lang)
    templates = undefined // vêm do motor em cada idioma
  }
  writeLog(`Backup: restored ${r.results} results, ${r.chats} chats and ${r.documents} documents.`)
  return { results: r.results, chats: r.chats, documents: r.documents, lang: getLang(), setting: readSettings().lang }
})
action('frames:backup-stop', { name: 'backup.stop', description: 'Stop the backup or the restore that is running.', risk: 'create', ui: true, input: obj() }, () => backingUp?.abort())

// Cancela só aquele pedido das abas Imagem e Vídeo, pelo id (rodando ou ainda na fila). O /interrupt do motor pararia tudo.
const runInput = obj({ run: str(40) }, ['run'])
action('frames:cancel', { name: 'job.cancel', description: 'Cancel one Image or Video request by its id, running or waiting.', risk: 'create', args: ['run'], input: runInput }, ({ run }) =>
  cancel(`create:${String(run)}`),
)
// Cancela uma execução da fila do editor (rodando ou esperando).
action('frames:cancel-run', { name: 'flow.cancel', description: 'Cancel one node-editor run by its id, running or waiting.', risk: 'create', args: ['run'], input: runInput }, ({ run }) =>
  cancel(`flow:${String(run)}`),
)

// Modo Fluxo: o editor de nós do Frames monta o grafo; o motor só executa.

const audioMime = (/** @type {string} */ name) => (/\.mp3$/i.test(name) ? 'audio/mpeg' : /\.wav$/i.test(name) ? 'audio/wav' : /\.(opus|ogg)$/i.test(name) ? 'audio/ogg' : 'audio/flac')

/** @type {Promise<Record<string, any>> | undefined} */
let catalog
/** O catálogo já lido, para quem não pode esperar por ele (a contagem de nós de cada geração). @type {Record<string, any> | undefined} */
let catalogRead
/** Catálogo de nós do motor, lido uma vez. Pedido que falhou (motor dormindo ou caindo) não fica guardado. */
function knownNodes() {
  return (catalog ??= (async () => {
    if (!engine) await boot()
    if (!engine) throw new Error(tr('The engine is not running.'))
    const res = await fetch(`${engine.url}/object_info`)
    if (!res.ok) throw new Error(tr('The engine is not running.'))
    return (catalogRead = /** @type {Record<string, any>} */ (await res.json()))
  })().catch(err => {
    catalog = undefined
    throw err
  }))
}
/** Os nós do Frames que o motor tem (só o Frames Engine); sem o catálogo, nenhum: o pedido sai do jeito de antes. */
const framesNodesNow = async () => framesNodes(await knownNodes().catch(() => ({})))
action('frames:catalog', { name: 'flow.catalog', description: 'Every node type the engine knows, with its inputs and outputs.', risk: 'read', input: obj() }, async () => {
  await boot()
  return knownNodes()
})

action(
  'frames:run-flow',
  {
    name: 'flow.run',
    description: 'Run an engine request (API format) from the node editor; targets limits it to these output nodes.',
    risk: 'create',
    args: ['prompt', 'opts'],
    input: obj({ prompt: anyObject, opts: obj({ run: str(40), targets: list(str(50), 50) }, ['run']) }, ['prompt', 'opts']),
  },
  async ({ prompt, opts }) => {
  // Cada execução tem um id da interface (fila); targets: só estes nós de saída e o que eles precisam.
  const run = String(opts?.run ?? '').slice(0, 40)
  const targets = Array.isArray(opts?.targets) ? opts.targets.map(String).filter((/** @type {string} */ t) => prompt && t in prompt).slice(0, 50) : []
  if (!run || jobs.has(`flow:${run}`)) return { ok: false, message: tr('Invalid run.'), nodeErrors: {} }
  /** @param {Record<string, unknown>} ev */
  const tell = ev => send('frames:flow', { run, ...ev })
  // Registrado já no começo: um Cancelar que chega enquanto o motor ainda liga vale para esta execução.
  const job = track(`flow:${run}`)
  /** @type {string | null} */
  let current = null
  try {
    await boot()
    if (!engine) return { ok: false, message: tr('The engine is not running.'), nodeErrors: {} }
    // Um download pode ter zerado o catálogo: lê de novo do motor.
    const known = await knownNodes()
    // O pedido vem do editor: forma conferida aqui, conteúdo validado pelo próprio motor.
    const entries = prompt && typeof prompt === 'object' ? Object.entries(prompt) : []
    // Limites folgados para fluxo pesado; servem só para barrar pedido absurdo.
    if (!entries.length || entries.length > 5000 || JSON.stringify(prompt).length > 20_000_000) return { ok: false, message: tr('The workflow is empty or too large.'), nodeErrors: {} }
    for (const [id, node] of entries) {
      if (!node || typeof node !== 'object' || typeof node.inputs !== 'object' || !(node.class_type in known)) {
        return { ok: false, message: tr('The workflow has a node the engine does not know.'), nodeErrors: { [id]: tr('Unknown node.') } }
      }
    }
    if (job.signal.aborted) return { ok: false, message: tr('Generation canceled.'), nodeErrors: {} }
    const started = Date.now()
    // Tempo de cada nó: do aviso de que ele começou até o próximo começar (ou o fim).
    let since = 0
    /** @param {string | null} node */
    const step = node => {
      if (current) tell({ type: 'time', node: current, ms: Date.now() - since })
      current = node
      since = Date.now()
      tell({ type: 'node', node })
    }
    try {
      /** @type {Record<string, string[]>} */
      let texts = {}
      /** @type {Record<string, string>} */
      let nodeErrors = {}
      const images = await runGraph(
        engine.url,
        prompt,
        (done, total) => {
          tell({ type: 'progress', done, total })
          taskbar(done / total)
        },
        undefined, // o editor mostra o resultado nos nós, não a prévia
        step,
        id => {
          job.queued(id)
          tell({ type: 'queued' })
        },
        {
          targets,
          onOutputs: outputs => (texts = nodeTexts(outputs)),
          onRefused: nodes => (nodeErrors = nodes),
          kinds: ['images', 'gifs', 'audio'], // gifs: o vídeo ou a animação do Video Combine (extensão VideoHelperSuite)
          signal: job.signal,
          onMessage: (type, data) => {
            if (type === 'execution_start') tell({ type: 'start' })
            else if (type === 'execution_cached') tell({ type: 'cached', nodes: (data?.nodes ?? []).map(String) })
          },
        },
      )
      const seconds = Math.round((Date.now() - started) / 1000)
      /** @type {Entry[]} */
      const saved = []
      const results = images.map(img => {
        // Só o que vai para a pasta de saída entra no histórico; prévias (pasta temporária) voltam como imagem embutida.
        if (img.type === 'output' && !img.subfolder) {
          if (img.kind !== 'audio') saved.push({ ...entryFromGraph({ file: img.filename, bytes: img.bytes, graph: prompt, seconds, at: Date.now(), untitled: tr('Workflow') }), engine: engineNow() })
          return { node: img.node, src: `frames://output/${encodeURIComponent(img.filename)}` }
        }
        const mime = /\.webp$/i.test(img.filename) ? 'image/webp' : /\.gif$/i.test(img.filename) ? 'image/gif' : /\.jpe?g$/i.test(img.filename) ? 'image/jpeg' : isVideoFile(img.filename) ? null : img.kind === 'audio' ? audioMime(img.filename) : 'image/png'
        // Vídeo de prévia (pasta temporária) não vira imagem embutida: o nó fica sem resultado.
        return mime ? { node: img.node, src: `data:${mime};base64,${img.bytes.toString('base64')}` } : null
      })
      if (saved.length) addHistory(saved)
      finished.push(...(saved.length ? saved : [null]))
      return { ok: true, results: results.filter(Boolean), texts, nodeErrors, saved, seconds }
    } catch (err) {
      const e = /** @type {Error & { nodeErrors?: Record<string, string> }} */ (err)
      noteFailure(e)
      return { ok: false, message: e.message, nodeErrors: e.nodeErrors ?? {} }
    }
  } finally {
    job.done()
    // Parou no meio (cancelado ou erro): o nó que rodava não terminou, então não ganha tempo nem "concluído".
    if (current) tell({ type: 'stopped', node: current })
    void notifyDone()
  }
  },
)

// Abrir e salvar fluxos. O conteúdo é lido e interpretado pelo editor; aqui só o arquivo.
action('frames:flow-open', { name: 'flow.open', description: 'Ask the person for a workflow file to open (Windows dialog).', risk: 'read', ui: true, input: obj() }, async () => {
  if (!win) return null
  const res = await dialog.showOpenDialog(win, {
    title: tr('Open workflow'),
    properties: ['openFile'],
    filters: [{ name: tr('Workflows (.frames, .json or an image with a workflow)'), extensions: ['frames', 'json', 'png'] }],
  })
  const file = res.filePaths[0]
  if (res.canceled || !file) return null
  if (statSync(file).size > 50 * 2 ** 20) throw new Error(tr('This file is too large to be a workflow.'))
  return { name: path.basename(file), bytes: readFileSync(file) }
})

// kind: o formato do FramesUI (.frames), o .json do editor do ComfyUI ou o pedido de API (.json).
const SAVE_AS = {
  frames: { ext: 'frames', suffix: '', filter: () => tr('FramesUI workflow'), ok: (/** @type {any} */ c) => c?.format === 'frames-flow' && Array.isArray(c.nodes) },
  comfy: { ext: 'json', suffix: '', filter: () => tr('Workflow (JSON)'), ok: (/** @type {any} */ c) => Array.isArray(c?.nodes) && Array.isArray(c?.links) },
  api: { ext: 'json', suffix: ' (API)', filter: () => tr('API format (JSON)'), ok: (/** @type {any} */ c) => !!c && typeof c === 'object' && Object.values(c).every(n => typeof (/** @type {any} */ (n))?.class_type === 'string') },
}
action('frames:flow-save', { name: 'flow.save', description: 'Save a workflow where the person chooses (Windows dialog).', risk: 'create', ui: true, args: ['name', 'content', 'kind'], input: obj({ name: str(500), content: anyObject, kind: oneOf(['frames', 'comfy', 'api']) }, ['content']) }, async ({ name, content, kind = 'frames' }) => {
  if (!win) return null
  const as = SAVE_AS[/** @type {keyof typeof SAVE_AS} */ (kind)]
  if (!as.ok(content)) throw new Error(tr('Invalid workflow.'))
  const text = JSON.stringify(content, null, 2)
  if (text.length > 20 * 2 ** 20) throw new Error(tr('The workflow is too large.'))
  // Nome vem do editor: sem caracteres que o Windows recusa em arquivo.
  const safe = String(name ?? '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 80) || tr('Workflow')
  const res = await dialog.showSaveDialog(win, {
    title: tr('Save workflow'),
    defaultPath: path.join(app.getPath('documents'), `${safe}${as.suffix}.${as.ext}`),
    filters: [{ name: as.filter(), extensions: [as.ext] }],
  })
  if (res.canceled || !res.filePath) return null
  writeFileSync(res.filePath, text)
  return path.basename(res.filePath).replace(/\.(frames|json)$/i, '')
})

// Fluxos prontos: os modelos de fluxo que vêm com o motor, só os que rodam no PC (sem nó de serviço pago).

/** @typedef {import('./engine/templates.mjs').ModelFile} ModelFile */
/**
 * objective: para que serve, na língua do Frames; app: em qual aba roda no modo simples (null: só nos nós, com o motivo).
 * model: nome curto do modelo, igual em todo idioma; category: a do motor, no idioma da tela (só para a busca); area: a mesma em inglês.
 * @typedef {{ name: string, model: string, area: string, title: string, description: string, summary: string, category: string, objective: Objective, tags: string[],
 *   size: number, thumb: string | null, models: ModelFile[], inputs: string[], app: 'image' | 'video' | null, appReason: string | null }} Template
 * @typedef {import('./engine/templates.mjs').Objective} Objective
 */

/** Miniaturas por nome de arquivo, espalhadas pelos pacotes de mídia do motor. @type {Map<string, string> | undefined} */
let thumbs
const thumbFiles = () => {
  if (thumbs) return thumbs
  thumbs = new Map()
  const [site] = sitePackages(engineDir)
  for (const pkg of site ? readdirSync(site) : []) {
    if (!pkg.startsWith('comfyui_workflow_templates_media_') || pkg.endsWith('.dist-info')) continue
    const dir = path.join(site, pkg, 'templates')
    if (existsSync(dir)) for (const f of readdirSync(dir)) thumbs.set(f, path.join(dir, f))
  }
  return thumbs
}

/** @type {Promise<Template[]> | undefined} */
let templates
const loadTemplates = () =>
  (templates ??= (async () => {
    const known = await knownNodes()
    const base = path.join(templatesDir(), 'index.json')
    if (!existsSync(base)) return []
    // Nome e categoria em inglês: valem como referência em qualquer idioma.
    /** @type {Map<string, { title: string, area: string }>} */
    const english = new Map()
    for (const g of JSON.parse(readFileSync(base, 'utf8'))) for (const t of g.templates ?? []) if (!english.has(t.name)) english.set(t.name, { title: rebrand(t.title ?? t.name), area: String(g.title ?? '') })
    // O motor traz os títulos e descrições em alguns idiomas (zh é o chinês simplificado); sem o arquivo, em inglês.
    const file = [`index.${getLang().replace('zh-CN', 'zh')}.json`, 'index.json'].map(f => path.join(templatesDir(), f)).find(existsSync) ?? base
    /** @type {Template[]} */
    const list = []
    const seen = new Set()
    let work = 0
    for (const group of JSON.parse(readFileSync(file, 'utf8'))) {
      for (const t of group.templates ?? []) {
        if (seen.has(t.name) || t.name.startsWith('api_') || t.openSource === false) continue
        // Ler e montar ~280 fluxos leva perto de 1 s: cede a vez a cada 10 para a interface não travar.
        if (++work % 10 === 0) await new Promise(r => setImmediate(r))
        seen.add(t.name)
        const json = path.join(templatesDir(), `${t.name}.json`)
        if (!existsSync(json)) continue
        const wf = JSON.parse(readFileSync(json, 'utf8'))
        const types = [...(wf.nodes ?? []), ...(wf.definitions?.subgraphs ?? []).flatMap((/** @type {any} */ s) => s.nodes ?? [])].map(n => n.type)
        // Nó de serviço pago (conta e cobrança fora do Frames): o fluxo fica de fora.
        if (types.some(ty => String(known[ty]?.python_module ?? '').startsWith('comfy_api_nodes'))) continue
        const thumb = thumbFiles().has(`${t.name}-1.webp`) ? `frames://template/${encodeURIComponent(`${t.name}-1.webp`)}` : null
        // Modo simples: em qual aba roda, ou por que só nos nós.
        /** @type {{ output: string, unsupported: string | null }} */
        let spec
        try {
          spec = appSpec(wf, known)
        } catch {
          spec = { output: 'other', unsupported: tr('This workflow does not open in simple mode. Open it in nodes.') }
        }
        const description = rebrand(t.description)
        const inputs = (t.io?.inputs ?? []).map((/** @type {any} */ i) => String(i.file)).filter(Boolean)
        const { title, area } = english.get(t.name) ?? { title: rebrand(t.title ?? t.name), area: '' }
        list.push({
          name: t.name,
          model: modelTitle(title),
          area,
          title: rebrand(t.title ?? t.name),
          description,
          summary: summaryOf(description),
          category: String(group.title ?? ''),
          objective: objectiveOf(area, inputs.length > 0),
          app: spec.unsupported ? null : spec.output === 'video' ? 'video' : 'image',
          appReason: spec.unsupported,
          tags: (t.tags ?? []).map(String),
          size: Number(t.size) || 0,
          thumb,
          models: templateModels(wf),
          // Imagens de exemplo que o fluxo carrega (nós de carregar imagem).
          inputs,
        })
      }
    }
    return list
  })().catch(err => {
    templates = undefined
    throw err
  }))

/** Checkpoints que servem à aba Imagem: sai o que os fluxos prontos só usam para outra coisa (o do LTX é de vídeo). @param {string} url */
async function imageCheckpoints(url) {
  const list = await loadTemplates().catch(() => [])
  return (await checkpoints(url)).filter(file => {
    // O SAM da seleção do Editar e o leitor de pose moram em checkpoints, mas não geram imagem.
    if ([PICK_MODEL.name, ...READER_FILES, ...[...CAMERA_FILES, ...CINEMA_FILES].map(f => f.name)].includes(path.basename(file))) return false
    const users = list.filter(t => t.models.some(m => m.directory === 'checkpoints' && m.name === path.basename(file)))
    return !users.length || users.some(t => t.area === 'Image')
  })
}

/** Arquivos já instalados em cada pasta de modelo, perguntando ao motor (inclui pastas extras). @param {string[]} dirs */
async function installed(dirs) {
  /** @type {Map<string, Set<string>>} */
  const out = new Map()
  for (const dir of new Set(dirs)) {
    const res = engine ? await fetch(`${engine.url}/models/${encodeURIComponent(dir)}`) : null
    out.set(dir, new Set(res?.ok ? (await res.json()).map((/** @type {string} */ f) => path.basename(f)) : []))
  }
  return out
}

action('frames:templates', { name: 'templates.list', description: 'Ready-made workflows that run on this PC, with goal, tab, models and what is installed.', risk: 'read', input: obj() }, async () => {
  await boot()
  const list = await loadTemplates()
  const have = await installed(list.flatMap(t => t.models.map(m => m.directory)))
  return list.map(t => ({
    ...t,
    ...asRuns(t),
    models: asRuns(t).models.map(m => ({ name: m.name, directory: m.directory, installed: isThere(have, m, t.name) })),
    // Imagem de exemplo que não veio com o motor: o usuário escolhe a dele no editor.
    inputs: t.inputs.filter(f => !thumbFiles().has(f) && !existsSync(path.join(inputDir, path.basename(f)))),
  }))
})

const templateName = obj({ name: str(200) }, ['name'])
action('frames:template-json', { name: 'templates.json', description: 'The workflow file of a ready-made workflow, to open in nodes.', risk: 'read', args: ['name'], input: templateName }, async ({ name }) => {
  const t = (await loadTemplates()).find(x => x.name === name)
  if (!t) throw new Error(tr('Template not found.'))
  // Copia para a pasta de entrada as imagens de exemplo que vieram com o motor.
  mkdirSync(inputDir, { recursive: true })
  for (const f of t.inputs) {
    const from = thumbFiles().get(path.basename(f))
    const to = path.join(inputDir, path.basename(f))
    if (from && !existsSync(to)) copyFileSync(from, to)
  }
  // O caminho que roda neste PC (withBranch, withLighter): o mesmo que o cartão diz estar pronto.
  return readTemplate(t.name)
})

// Modo App: um fluxo pronto nas abas Imagem e Vídeo, com controles simples em vez de nós.

/** Fluxo pronto que roda no modo simples, com o que falta baixar. @param {unknown} name */
async function appTemplate(name) {
  const t = (await loadTemplates()).find(x => x.name === String(name))
  if (!t) throw new Error(tr('Template not found.'))
  if (!t.app) throw new Error(t.appReason ?? tr('This workflow does not open in simple mode.'))
  const have = await installed(t.models.map(m => m.directory))
  const missing = asRuns(t).models.filter(m => !isThere(have, m, t.name))
  return { t, missing }
}

action('frames:app-spec', { name: 'app.spec', description: 'The simple controls of a ready-made workflow (text, images, format, duration, seed).', risk: 'read', args: ['name'], input: templateName }, async ({ name }) => {
  await boot()
  if (!engine) throw new Error(tr('The engine is not running.'))
  const { t, missing } = await appTemplate(name)
  const spec = appSpec(readTemplate(t.name), await knownNodes())
  return {
    name: t.name,
    title: t.title,
    summary: t.summary,
    thumb: t.thumb,
    app: t.app,
    size: asRuns(t).size,
    missing: missing.map(m => m.name),
    note: limitOf(asRuns(t).models.map(m => m.name))?.text ?? null,
    // Só o que a tela precisa de cada controle (nó e campo ficam aqui).
    controls: spec.controls.map(c => ({ id: c.id, kind: c.kind, label: c.label, value: c.value, min: c.min, max: c.max })),
  }
})

createAction(
  'frames:run-app',
  {
    name: 'app.run',
    description: 'Run a ready-made workflow with simple controls: text, input images (new bytes or the name of an earlier one), format, duration, seed.',
    risk: 'create',
    args: ['name', '...'],
    input: obj(
      {
        name: str(200),
        // A tela manda o pedido inteiro, com o fluxo repetido aqui; quem vale é name.
        template: str(200),
        text: str(),
        add: str(1000),
        negative: str(),
        format: str(10),
        seconds: num(0, 600),
        seed: orNull(int(0)),
        images: { type: 'object', additionalProperties: obj({ bytes: orNull(bytes), name: str(300) }) },
        loras: loraList,
        params: anyObject,
      },
      ['name'],
    ),
  },
  async ({ name, ...input }, { job: { run, english } }) => {
  await boot()
  if (!engine) throw new Error(tr('The engine is not running.'))
  const { t, missing } = await appTemplate(name)
  if (missing.length) throw new Error(tr("Download this workflow's models first ({0} missing).", missing.length))
  const loras = await readyLoras(input)
  const spec = appSpec(readTemplate(t.name), await knownNodes())
  // Imagens de entrada: novas (bytes, enviadas ao motor) ou reaproveitadas de uma geração anterior (nome na pasta de entrada).
  /** @type {Record<string, string>} */
  const images = {}
  for (const c of spec.controls.filter(x => x.kind === 'image' || x.kind === 'video')) {
    const given = input?.images?.[c.id]
    if (given?.bytes) images[c.id] = c.kind === 'video' ? await uploadVideo(given.bytes, c.max) : await uploadImage(given.bytes, 'frames_app')
    else if (given?.name) {
      const reuse = path.basename(String(given.name))
      if (!existsSync(path.join(inputDir, reuse))) throw new Error(c.kind === 'video' ? tr('The input video from that generation is no longer on this computer.') : tr('An input image from that generation is no longer on this computer.'))
      images[c.id] = reuse
    } else throw new Error(c.kind === 'video' ? tr('Choose the input video first.') : tr('Missing image: {0}.', c.label))
  }
  const text = String(input?.text ?? '').slice(0, 5000)
  if (spec.controls.some(c => c.kind === 'text') && !text.trim()) throw new Error(tr('Write what you want to generate.'))
  const sent = await english(text, t.name)
  const negative = String(input?.negative ?? '').slice(0, 5000)
  const styled = withStyle(input)
  const { prompt, seed, size, seconds: duration } = appPrompt(spec, {
    text: styled(sent),
    // A lista que veio com o fluxo foi ajustada para o modelo: vai como está.
    negative: spec.controls.some(c => c.kind === 'negative' && c.value === negative) ? negative : await english(negative, t.name, { foreign: sent !== text }),
    images,
    format: typeof input?.format === 'string' ? input.format : undefined,
    seconds: Number(input?.seconds) || undefined,
    seed: Number.isSafeInteger(input?.seed) && input.seed >= 0 ? input.seed : undefined,
  })
  useLoras(prompt, loras)
  const { outputs, seconds } = await run(prompt)
  const files = outputs.filter(o => o.type === 'output' && !o.subfolder)
  if (!files.length) throw new Error(tr('The engine finished without returning a result.'))
  /** @type {Entry[]} */
  const entries = files.map(f => {
    const video = isVideoFile(f.filename)
    // Sem tamanho no fluxo (ele segue o vídeo de entrada), vale o do arquivo.
    const made = video && !size ? mp4Info(readFileSync(outputFile(f.filename))) : null
    const [width, height] = video ? (size ?? [made?.width ?? 0, made?.height ?? 0]) : pngSize(f.bytes)
    const lasts = duration ?? (made && Math.round(made.seconds * 10) / 10)
    return {
      ...(video ? { kind: /** @type {const} */ ('video'), ...(lasts ? { duration: lasts } : {}) } : {}),
      file: f.filename,
      prompt: styled(text) || t.title,
      ...(sent !== text ? { english: styled(sent) } : {}),
      seed: spec.controls.some(c => c.kind === 'seed') ? seed : 0,
      steps: Number(firstValue(prompt, ['steps']) ?? 0) || 0,
      cfg: Number(firstValue(prompt, ['cfg']) ?? 0) || 0,
      width,
      height,
      // Mesmo nome da aba Imagem e da página Modelos ("Z-Image-Turbo Int8", sem "texto para imagem").
      model: t.model,
      seconds,
      at: Date.now(),
      graph: prompt,
      engine: engineNow(),
      // Com as imagens usadas (nome na pasta de entrada): Variação e Usar configurações reaproveitam.
      params: keepParams(
        input?.params?.request ? { ...input.params, request: { ...input.params.request, images: Object.fromEntries(Object.entries(images).map(([k, v]) => [k, { name: v }])) } } : undefined,
      ),
      startImage: Object.entries(images).find(([id]) => !id.startsWith('video:'))?.[1] ?? null,
    }
  })
  addHistory(entries)
  return entries
  },
)

/** Downloads em andamento, por fluxo. @type {Map<string, AbortController>} */
const downloads = new Map()
/** Arquivos sendo baixados: fluxos diferentes pedem o mesmo arquivo e não podem gravar o mesmo .part juntos. @type {Map<string, Promise<unknown>>} */
const fileJobs = new Map()

/** @type {Promise<void> | undefined} a instalação do Frames Engine ao lado, uma por abertura */
let aside
/**
 * No ComfyUI de reserva: instala o Frames Engine ao lado, sem tela de instalação e sem parar o app; ele liga na próxima
 * abertura. Vem do zip (pode ser cortada a qualquer hora: fechar o app continua dali na próxima). Erro fica no log e a
 * próxima abertura tenta de novo.
 */
function installAside() {
  if (aside || !needsAside(home, Infinity)) return
  if (!needsAside(home)) return writeLog(`Frames Engine waits for ${NEED_GB} GB free on the data drive to install next to the current engine; it tries again the next time the app opens.`)
  const log = (/** @type {string} */ line) => writeLog(`Frames Engine (aside): ${line.replace(/\x1b\[[\d;]*m/g, '')}`)
  writeLog('Installing Frames Engine next to the current engine; it starts the next time the app opens.')
  aside = awake(() => install({ home, log, kind: 'frames', preferDownload: true })).then(
    () => writeLog(`Frames Engine ${ENGINES.frames.tag} ready; it starts the next time the app opens.`),
    err => writeLog(`Frames Engine was not installed: ${err instanceof Error ? err.message : err}`),
  )
}

/** O PC não dorme no meio de um download longo (a tela pode apagar). @template T @param {() => Promise<T>} job @returns {Promise<T>} */
async function awake(job) {
  const id = powerSaveBlocker.start('prevent-app-suspension')
  try {
    return await job()
  } finally {
    powerSaveBlocker.stop(id)
  }
}

// Baixa o que falta de um fluxo. Os endereços vêm do próprio arquivo do fluxo, nunca da interface.
// simple: pedido da aba Imagem, do Editar ou de Modelos, que só precisa dos arquivos que eles usam.
action(
  'frames:download',
  {
    name: 'models.download',
    description: 'Download what a ready-made workflow is missing; simple: only the files the Image tab, Edit or Models use. Progress comes as download events.',
    risk: 'download',
    args: ['name', 'simple'],
    input: obj({ name: str(200), simple: bool }, ['name']),
  },
  async ({ name, simple }) => {
  await boot()
  // A seleção por clique do Editar (SAM 3.1) e os modelos de texto de Ajustes não vêm de um fluxo pronto: baixam pelo mesmo caminho,
  // com o nome deles e o endereço da lista do app.
  const own = textDownload(name)
  const guided = controlOf(name)
  const camera = name === CAMERA_DOWNLOAD ? CAMERA_FILES : name === CINEMA_DOWNLOAD ? CINEMA_FILES : null
  const t = camera ? /** @type {Template} */ (/** @type {unknown} */ ({ name, size: 0, models: camera })) : own ? /** @type {Template} */ (/** @type {unknown} */ ({ name, size: own.size, models: [{ name: own.file, url: own.url, directory: 'text_encoders' }] })) : name === PICK_TOOL ? /** @type {Template} */ (/** @type {unknown} */ ({ name: PICK_TOOL, size: PICK_SIZE, models: [PICK_MODEL] })) : guided ? /** @type {Template} */ (/** @type {unknown} */ ({ name, size: 0, models: controlFiles(guided) })) : (await loadTemplates()).find(x => x.name === name)
  if (!t) throw new Error(tr('Template not found.'))
  if (downloads.has(name)) return
  const ctrl = new AbortController()
  downloads.set(name, ctrl)
  try {
    const have = await installed([...t.models.map(m => m.directory), 'text_encoders'])
    const files = simple && t.name === EDIT_TEMPLATE ? (await editFiles()).files : simple && IMAGE_TEMPLATES.includes(t.name) ? imageFiles(t, await knownNodes()) : asRuns(t).models
    // Falta o arquivo: baixa a versão desta placa, quando há uma (cardKinds). O que já está no disco continua valendo.
    const kinds = cardNow()
    const missing = files.filter(m => !have.get(m.directory)?.has(m.name)).map(m => forCard(m, kinds, t.name)).filter(m => !have.get(m.directory)?.has(m.name))
    for (const [i, m] of missing.entries()) {
      const key = path.join(m.directory, m.name)
      // Outro fluxo já baixa este arquivo: espera ele; depois o arquivo pronto não é baixado de novo.
      // Cancelar durante a espera vale na hora, sem esperar o outro download terminar.
      const stop = new Promise(resolve => ctrl.signal.addEventListener('abort', resolve, { once: true }))
      while (fileJobs.has(key) && !ctrl.signal.aborted) await Promise.race([fileJobs.get(key)?.catch(() => {}), stop])
      ctrl.signal.throwIfAborted()
      const meter = speedometer(pace => send('frames:download', { template: name, file: m.name, index: i + 1, count: missing.length, ...pace }))
      const job = awake(() => downloadModel(m, path.join(data, 'models'), { signal: ctrl.signal, onProgress: meter.onProgress }))
      fileJobs.set(key, job)
      await job.finally(() => {
        meter.stop()
        fileJobs.delete(key)
      })
    }
    // Arquivos novos: o catálogo e a lista de modelos do motor precisam ser lidos de novo.
    catalog = undefined
    const info = booting && (await booting)
    if (info && engine) info.models = await imageCheckpoints(engine.url)
    send('frames:download', { template: name, done: true })
  } catch (err) {
    send('frames:download', { template: name, error: ctrl.signal.aborted ? tr('Download canceled. Click Download to continue where it stopped.') : /** @type {Error} */ (err).message })
  } finally {
    downloads.delete(name)
  }
  },
)

// Modelos que um fluxo aberto no editor pede (o .json do ComfyUI traz o endereço de cada um nos nós). O endereço vem de um
// arquivo de fora: só baixa .safetensors do Hugging Face, numa pasta de modelo conhecida, com nome sem caminho (checkModelFile).
const FLOW_DOWNLOAD = 'flow'
const modelList = list(obj({ name: str(300), url: str(2000), directory: str(80) }, ['name', 'url', 'directory']), 60)
/** @param {{ name: string, url: string, directory: string }[]} models */
async function flowMissing(models) {
  await boot()
  const have = await installed(models.map(m => m.directory))
  const missing = models.filter(m => !have.get(m.directory)?.has(m.name))
  /** @param {{ name: string, url: string, directory: string }} m */
  const allowed = m => {
    try {
      checkModelFile(m)
      return /\.safetensors$/i.test(m.name)
    } catch {
      return false
    }
  }
  return { files: missing.filter(allowed), manual: missing.filter(m => !allowed(m)).map(m => m.name) }
}
action('frames:flow-models', { name: 'flow.models', description: 'Which models an opened workflow lists that are not on this computer, with their size.', risk: 'read', ui: true, args: ['models'], input: obj({ models: modelList }, ['models']) }, async ({ models }) => {
  const { files, manual } = await flowMissing(models)
  // Tamanho pelo cabeçalho do servidor; sem resposta em pouco tempo, a tela mostra sem o tamanho.
  const sized = await Promise.all(
    files.map(async m => {
      try {
        const res = await fetch(m.url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(8000) })
        const size = Number(res.headers.get('x-linked-size') ?? res.headers.get('content-length'))
        return { name: m.name, directory: m.directory, size: res.ok && size > 0 ? size : null }
      } catch {
        return { name: m.name, directory: m.directory, size: null }
      }
    }),
  )
  return { files: sized, manual }
})
action('frames:flow-download', { name: 'flow.download', description: 'Download the models an opened workflow lists and this computer lacks. Progress comes as download events.', risk: 'download', ui: true, args: ['models'], input: obj({ models: modelList }, ['models']) }, async ({ models }) => {
  const { files } = await flowMissing(models)
  if (downloads.has(FLOW_DOWNLOAD)) return
  const ctrl = new AbortController()
  downloads.set(FLOW_DOWNLOAD, ctrl)
  try {
    for (const [i, m] of files.entries()) {
      const key = path.join(m.directory, m.name)
      const stop = new Promise(resolve => ctrl.signal.addEventListener('abort', resolve, { once: true }))
      while (fileJobs.has(key) && !ctrl.signal.aborted) await Promise.race([fileJobs.get(key)?.catch(() => {}), stop])
      ctrl.signal.throwIfAborted()
      const meter = speedometer(pace => send('frames:download', { template: FLOW_DOWNLOAD, file: m.name, index: i + 1, count: files.length, ...pace }))
      const job = awake(() => downloadModel(m, path.join(data, 'models'), { signal: ctrl.signal, onProgress: meter.onProgress }))
      fileJobs.set(key, job)
      await job.finally(() => {
        meter.stop()
        fileJobs.delete(key)
      })
    }
    catalog = undefined
    send('frames:download', { template: FLOW_DOWNLOAD, done: true })
  } catch (err) {
    send('frames:download', { template: FLOW_DOWNLOAD, error: ctrl.signal.aborted ? tr('Download canceled. Click Download to continue where it stopped.') : /** @type {Error} */ (err).message })
  } finally {
    downloads.delete(FLOW_DOWNLOAD)
  }
})

// Modelo por link (Hugging Face e Civitai): primeiro o que há na página, depois o download para a pasta certa (src/engine/link.mjs).
// FRAMES_TEST_LINKS põe um servidor local no lugar dos dois sites, só nas provas.
const linkTest = process.env.FRAMES_TEST_LINKS
const linkOpts = linkTest ? { hf: `${linkTest}/hf`, civitai: `${linkTest}/civitai` } : {}
const LINK_KEEP_MS = 10 * 60_000
/** Páginas lidas há pouco: escolher outro arquivo e baixar não leem o site de novo. @type {Map<string, { at: number, info: import('./engine/link.mjs').LinkInfo }>} */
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
 * @param {import('./engine/link.mjs').LinkFile} f @param {string} folder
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
/** @param {import('./engine/link.mjs').LinkFile} f @param {string} [asked] */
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
    // Arquivo novo: o catálogo e as listas do motor são lidos de novo (com o motor dormindo, quando ele ligar).
    catalog = undefined
    const ready = engine && booting ? await booting.catch(() => null) : null
    if (ready && engine) Object.assign(ready, { models: await imageCheckpoints(engine.url), loras: await options(engine.url, 'LoraLoader', 'lora_name') })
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

// O texto da licença e o dos créditos vão com o app (extraResources) e abrem no programa de texto do PC; sem programa para isso, a página deles.
const LEGAL = { license: ['LICENSE', 'LICENSE.txt'], notices: ['NOTICE.md', 'NOTICE.txt'] }
action('frames:legal', { name: 'app.legal', description: 'Open the license of the app or the credits of what it uses.', risk: 'read', ui: true, args: ['which'], input: obj({ which: { type: 'string', enum: Object.keys(LEGAL) } }, ['which']) }, async ({ which }) => {
  const [source, packed] = LEGAL[/** @type {keyof typeof LEGAL} */ (which)]
  const failed = await shell.openPath(app.isPackaged ? path.join(process.resourcesPath, packed) : path.join(app.getAppPath(), source))
  if (failed) await shell.openExternal(`https://github.com/joshsegatt/FramesUI/blob/main/${source}`)
})

action('frames:link-open', { name: 'models.link-open', description: 'Open a model page in the browser.', risk: 'read', ui: true, args: ['url'], input: obj({ url: str(500) }, ['url']) }, async ({ url }) => {
  if (!isLinkPage(url)) throw new Error(tr('Invalid request.'))
  await shell.openExternal(String(url))
})

// Vídeo: Wan 2.2 5B, montado a partir do fluxo pronto que vem com o motor.

action('frames:video-status', { name: 'video.status', description: 'Whether the Video tab model is installed, and what is missing.', risk: 'read', input: obj() }, async () => {
  await boot()
  const t = (await loadTemplates()).find(x => x.name === VIDEO_TEMPLATE)
  if (!t) return { available: false, ready: false, missing: [], size: 0 }
  const have = await installed(t.models.map(m => m.directory))
  const missing = t.models.filter(m => !isThere(have, m, t.name)).map(m => m.name)
  return { available: true, ready: !missing.length, missing, size: t.size, template: t.name }
})

/** Envia uma imagem à pasta de entrada do motor e devolve o nome que o motor deu. @param {Uint8Array} bytes @param {string} [prefix] @param {number} [maxMb] limite, para foto de fora; resultado do Frames pode ser maior */
async function uploadImage(bytes, prefix = 'frames_inicio', maxMb = 25) {
  const batch = inBatch.getStore()
  if (batch?.closed) throw new Error(tr('Generation canceled.'))
  if (batch) maxMb = MAX_FILE / 2 ** 20
  if (!engine) throw new Error(tr('The engine is not running.'))
  if (!(bytes instanceof Uint8Array) || bytes.length > maxMb * 2 ** 20) throw new Error(tr('The image is invalid or too large (up to {0} MB).', maxMb))
  const ext = bytes[0] === 0x89 && bytes[1] === 0x50 ? 'png' : bytes[0] === 0xff && bytes[1] === 0xd8 ? 'jpg' : bytes[8] === 0x57 && bytes[9] === 0x45 ? 'webp' : null
  if (!ext) throw new Error(tr('Use a PNG, JPG or WEBP image.'))
  const form = new FormData()
  // Sufixo aleatório: dois envios no mesmo milissegundo (janela e agente) não se sobrescrevem.
  const sent = `${prefix}_${Date.now()}_${randomUUID().slice(0, 6)}.${ext}`
  form.append('image', new Blob([Buffer.from(bytes)]), sent)
  form.append('overwrite', 'true')
  // Anotado antes de enviar: se o app fechar no meio, a cópia sai na abertura seguinte.
  batch?.uploads.push(sent)
  batch?.note()
  const res = await fetch(`${engine.url}/upload/image`, { method: 'POST', body: form })
  if (!res.ok) throw new Error(tr('The engine refused the image.'))
  return String((await res.json()).name)
}

const MAX_CLIP = 500
/**
 * Guarda na pasta de entrada o vídeo de um fluxo pronto (Modo App), direto no disco: por HTTP o motor recusa mais de 100 MB. O motor abre todos os quadros na memória do PC, e o fluxo guarda cópias: o
 * vídeo que ocuparia mais de um sexto dela é recusado antes, com o tempo que cabe.
 * @param {Uint8Array} bytes @param {number} [cut] segundos que o fluxo usa, quando ele corta o começo
 */
async function uploadVideo(bytes, cut = Infinity) {
  if (!engine) throw new Error(tr('The engine is not running.'))
  if (!(bytes instanceof Uint8Array) || bytes.length > MAX_CLIP * 2 ** 20) throw new Error(tr('The video is invalid or too large (up to {0} MB).', MAX_CLIP))
  const info = mp4Info(bytes)
  if (!info) throw new Error(tr('Use an MP4 or MOV video.'))
  // MP4 em fragmentos (gravação de tela) não diz quanto dura: só passa no fluxo que corta o começo.
  const lasts = Math.min(info.seconds || Infinity, cut)
  if (!Number.isFinite(lasts)) throw new Error(tr('This video does not say how long it is. Convert it to a regular MP4 first.'))
  const rate = (info.picture && info.frames / info.picture) || 30
  const fits = Math.floor((os.totalmem() / 6 / (info.width * info.height * 12 * rate)) * 10) / 10
  if (lasts > fits) throw new Error(tr("This video does not fit in this PC's memory. At this size, the limit is {0} s.", shown(fits, 1)))
  const name = `frames_video_${Date.now()}_${randomUUID().slice(0, 6)}.mp4`
  mkdirSync(inputDir, { recursive: true })
  writeFileSync(path.join(inputDir, name), bytes)
  return name
}

action('frames:upload-image', { name: 'image.upload', description: 'Send a PNG, JPG or WEBP image (up to 25 MB) to the engine input folder; returns its name.', risk: 'create', args: ['bytes'], input: obj({ bytes }, ['bytes']) }, async ({ bytes }) => {
  await boot()
  return uploadImage(bytes, 'frames_imagem')
})

/**
 * Um vídeo do Wan 2.2 5B, da aba Vídeo ou do Estender (extend: o quadro de onde ele parte e o tamanho). Não grava no Histórico.
 * @param {any} input @param {CreateJob} job @param {{ image: string, size: [number, number] }} [extend] @returns {Promise<Entry>}
 */
async function wanVideo(input, { run, english }, extend) {
  await boot()
  if (!engine) throw new Error(tr('The engine is not running.'))
  const t = (await loadTemplates()).find(x => x.name === VIDEO_TEMPLATE)
  if (!t) throw new Error(tr('The video workflow did not come with the installed engine.'))
  const have = await installed(t.models.map(m => m.directory))
  if (t.models.some(m => !have.get(m.directory)?.has(m.name))) throw new Error(tr('Download the video model first (Wan 2.2 5B).'))
  const prompt = String(input?.prompt ?? '').trim().slice(0, 5000)
  if (!prompt) throw new Error(tr('Write what you want to see in the video.'))
  const loras = await readyLoras(input)
  const seed = seedOf(input?.seed)
  // Imagem inicial: nova (bytes) ou a mesma de uma geração anterior (nome na pasta de entrada).
  const reuse = input?.imageName ? path.basename(String(input.imageName)) : null
  if (reuse && !existsSync(path.join(inputDir, reuse))) throw new Error(tr('The first frame from that generation is no longer on this computer.'))
  const image = extend?.image ?? (input?.image ? await uploadImage(input.image) : reuse)
  const template = JSON.parse(readFileSync(path.join(templatesDir(), `${t.name}.json`), 'utf8'))
  const known = await knownNodes()
  const sent = await english(prompt, VIDEO_TEMPLATE)
  const styled = withStyle(input)
  const built = videoPrompt(template, known, {
    prompt: styled(sent),
    negative: await english(String(input?.negative ?? '').slice(0, 5000), VIDEO_TEMPLATE, { foreign: sent !== prompt }),
    format: String(input?.format ?? '16:9'),
    quality: input?.quality === 'draft' ? 'draft' : 'full',
    seconds: Number(input?.seconds) || 3,
    steps: Number(input?.steps) || undefined,
    seed,
    image,
    size: extend?.size,
  })
  // Versões por placa (CARD_FILES): o leitor de texto int8 do Wan, quando está no disco (provado na RX 9070 com a mesma seed).
  built.prompt = swapFiles(built.prompt, swapsNow(VIDEO_TEMPLATE))
  useLoras(built.prompt, loras)
  const { outputs, seconds } = await run(built.prompt)
  const video = outputs.find(o => o.type === 'output' && !o.subfolder && isVideoFile(o.filename))
  if (!video) throw new Error(tr('The engine finished without returning the video.'))
  const ks = built.prompt[built.samplerId].inputs
  /** @type {Entry} */
  const entry = {
    kind: 'video',
    file: video.filename,
    prompt: styled(prompt),
    ...(sent !== prompt ? { english: styled(sent) } : {}),
    seed,
    steps: Number(ks.steps),
    cfg: Number(ks.cfg),
    width: built.width,
    height: built.height,
    duration: built.seconds,
    model: 'Wan 2.2 5B',
    graph: built.prompt,
    engine: engineNow(),
    params: keepParams(input?.params),
    startImage: image,
    seconds,
    at: Date.now(),
  }
  return entry
}

createAction(
  'frames:generate-video',
  {
    name: 'video.generate',
    description: 'Generate a video with the Video tab model (Wan 2.2 5B) from a prompt, optionally starting from an image.',
    risk: 'create',
    args: ['...'],
    input: obj({ ...promptFields, seconds: num(0, 60), steps: int(1, 200), loras: loraList, image: orNull(bytes), imageName: orNull(str(300)) }, ['prompt']),
  },
  async (input, { job }) => {
    const entry = await wanVideo(input, job)
    addHistory([entry])
    return entry
  },
)

// Estender: o vídeo continua do último quadro dele, e os dois saem num arquivo só, no tamanho do primeiro. O original fica como está.
createAction(
  'frames:extend',
  {
    name: 'video.extend',
    description: 'Make a video from the history longer: it continues from the last frame, following the prompt (Wan 2.2 5B), and comes out as one new video. The original stays.',
    risk: 'create',
    args: ['...'],
    input: obj({ file: str(300), prompt: str(5000), seconds: num(1, 5) }, ['file', 'prompt']),
  },
  async (input, { job }) => {
    const from = readHistory().find(e => e.file === path.basename(String(input?.file)))
    if (!from || from.kind !== 'video' || !existsSync(outputFile(from.file))) throw new Error(tr('That video is no longer in the history.'))
    // Prévia, não resultado: este quadro não vai ao Histórico.
    const still = await job.run({ ...framePrompt(from.file), save: { class_type: 'PreviewImage', inputs: { images: ['last', 0] } } })
    const frame = frameOf(still.outputs)
    if (!frame) throw new Error(tr('The engine finished without returning an image.'))
    const [w, h] = pngSize(frame)
    const next = await wanVideo({ prompt: input.prompt, seconds: input.seconds }, job, { image: await uploadImage(frame, 'frames_inicio', 200), size: extendSize(w, h) })
    // O pedaço já feito não se perde: se a junção falhar, ele fica no Histórico sozinho.
    let joined
    try {
      const facts = [from, next].map(e => {
        const head = mp4Info(readFileSync(outputFile(e.file)))
        return { file: e.file, width: head?.width || e.width, height: head?.height || e.height, duration: head?.seconds || Number(e.duration) || 0, audio: !!head?.audio }
      })
      const join = joinPrompt(fitClips(facts))
      const done = await job.run(join)
      const video = done.outputs.find(o => o.type === 'output' && !o.subfolder && isVideoFile(o.filename))
      if (!video) throw new Error(tr('The engine finished without returning the video.'))
      joined = { file: video.filename, graph: extendGraph(/** @type {any} */ (next.graph), join), width: facts[0].width, height: facts[0].height, duration: Math.round((facts[0].duration + facts[1].duration) * 10) / 10, seconds: Math.round((still.seconds + next.seconds + done.seconds) * 10) / 10 }
    } catch (err) {
      addHistory([next])
      throw err
    }
    const { startImage: _, params: __, ...made } = next
    /** @type {Entry} */
    const entry = { ...made, ...joined, tool: 'extend', parent: from.file, at: Date.now() }
    addHistory([entry])
    dropFile(outputFile(next.file))
    return entry
  },
)

// Modelos pagos, na conta da pessoa no OpenRouter (src/engine/cloud.mjs, src/renderer/Cloud.tsx). Tudo aqui é ui: true: agente de fora,
// linha de comando e o Agente não gastam o dinheiro de ninguém. A chave não sai deste processo e não vai ao log.
/**
 * Cifra do sistema para o que não pode ficar em claro no disco. No Linux sem chaveiro, a "cifra" do Electron usa uma senha fixa: null,
 * e quem chama guarda só na memória.
 */
const systemSeal = () =>
  safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text')
    ? { lock: (/** @type {string} */ t) => safeStorage.encryptString(t), open: (/** @type {Buffer} */ b) => safeStorage.decryptString(b) }
    : null
/** @type {ReturnType<typeof createCloud> | undefined} */
let cloudHost
const cloud = () =>
  (cloudHost ??= createCloud({
    // O endereço de mentira das provas só vale rodando do código: no app instalado, nada desvia a chave.
    base: (!app.isPackaged && process.env.FRAMES_TEST_CLOUD) || CLOUD,
    folder: app.getPath('userData'),
    seal: systemSeal(),
    openPage: url => (process.env.FRAMES_TEST_CLOUD && !app.isPackaged ? void fetch(url).catch(() => {}) : shell.openExternal(url)),
    onChange: s => send('frames:cloud', s),
    onFail: (asked, why) => {
      writeLog(`Cloud: ${asked.model}: ${inEnglish(why)}`)
      send('frames:cloud', { error: why })
    },
    onVideo: (bytes, asked, cost, took) => {
      const made = keepCloud([bytes], asked, cost, took)
      send('frames:history-added', forScreen(made))
      finished.push(...made)
      void notifyDone()
    },
  }))
/**
 * Guarda o que chegou no Histórico. O arquivo é reconhecido pelo conteúdo: o que não é imagem nem vídeo não entra na pasta.
 * @param {Buffer[]} files @param {import('./engine/cloudhost.mjs').Asked} asked @param {number | null} cost @param {number} seconds
 */
function keepCloud(files, asked, cost, seconds) {
  mkdirSync(outputDir, { recursive: true })
  const good = files.flatMap(bytes => {
    const ext = mediaType(bytes)
    return ext ? [{ bytes, ext }] : []
  })
  // final: pedir o mesmo arquivo de novo não muda nada.
  if (!good.length) throw Object.assign(new Error(tr('The provider answered without an image or video that opens. If it was charged, it shows in your OpenRouter activity.')), { final: true })
  const entries = good.map(({ bytes, ext }, i) => {
    const file = `Frames_cloud_${Date.now()}_${randomUUID().slice(0, 6)}.${ext}`
    writeFileSync(outputFile(file), bytes)
    const video = isVideoFile(file)
    const clip = ext === 'mp4' ? mp4Info(bytes) : null
    const { width, height } = clip ?? ((!video && imageSize(bytes)) || { width: 0, height: 0 })
    /** @type {Entry} */
    const entry = { ...(video ? { kind: /** @type {const} */ ('video'), duration: clip?.seconds || asked.seconds } : {}), tool: 'cloud', ...(asked.film ? { director: asked.film, shot: asked.shot, order: asked.order } : {}), file, prompt: asked.prompt, seed: 0, steps: 0, cfg: 0, width, height, model: asked.name, cost: cost === null ? null : cost / good.length, seconds, at: Date.now() + i }
    return entry
  })
  try {
    addHistory(entries)
  } catch (err) {
    // A imagem já foi paga e só existe aqui: fica no disco, e a pessoa sabe onde. O vídeo é baixado de novo depois, então este sai.
    if (!entries.some(e => e.kind === 'video')) throw new Error(tr('The image was saved in {0}, but it could not enter the History: {1}', outputFile(entries[0].file), err instanceof Error ? err.message : String(err)))
    for (const e of entries) rmSync(outputFile(e.file), { force: true })
    throw err
  }
  return entries
}
const noInput = obj()
action('frames:cloud-state', { name: 'cloud.state', description: 'Whether a paid model account is connected.', risk: 'read', ui: true, input: noInput }, async () => cloud().state())
action('frames:cloud-connect', { name: 'cloud.connect', description: 'Connect an OpenRouter account in the browser.', risk: 'system', ui: true, input: noInput }, async () => cloud().connect())
action('frames:cloud-stop', { name: 'cloud.stop', description: 'Stop waiting for the browser.', risk: 'system', ui: true, input: noInput }, async () => cloud().stopConnecting())
action('frames:cloud-key', { name: 'cloud.key', description: 'Save an OpenRouter key.', risk: 'system', ui: true, args: ['key'], input: obj({ key: str(300) }, ['key']) }, async ({ key }) => cloud().useKey(key))
action('frames:cloud-disconnect', { name: 'cloud.disconnect', description: 'Forget the OpenRouter key.', risk: 'system', ui: true, input: noInput }, async () => cloud().disconnect())
action('frames:cloud-account', { name: 'cloud.account', description: 'Spending of the connected account.', risk: 'read', ui: true, input: noInput }, async () => cloud().account())
action('frames:cloud-models', { name: 'cloud.models', description: 'Paid image and video models.', risk: 'read', ui: true, input: noInput }, async () => cloud().models())
action('frames:cloud-price', { name: 'cloud.price', description: 'Price of a paid model.', risk: 'read', ui: true, args: ['model'], input: obj({ model: str(200) }, ['model']) }, async ({ model }) => cloud().price(String(model)))
action('frames:cloud-cancel', { name: 'cloud.cancel', description: 'Stop waiting for a paid image.', risk: 'create', ui: true, args: ['run'], input: obj({ run: str(100) }, ['run']) }, async ({ run }) => cloud().cancel(String(run)))
const cloudAsk = obj({ run: str(100), model: str(200), prompt: str(8000), ratio: str(20), size: str(20), count: int(1, 4), seconds: num(0, 60), photos: list(bytes, 8) }, ['run', 'model', 'prompt'])
action('frames:cloud-make', { name: 'cloud.make', description: 'Make an image or video with a paid model, on the account of the person.', risk: 'create', ui: true, args: ['run', '...'], input: cloudAsk }, async ({ run, ...input }) => {
  const m = await cloud().find(String(input?.model ?? ''))
  const prompt = String(input?.prompt ?? '').trim().slice(0, 8000)
  if (!prompt) throw new Error(tr('Write what you want to see.'))
  const photos = Array.isArray(input?.photos) ? input.photos : []
  if (!photos.every(cleanPicture)) throw new Error(tr('Use a PNG, JPG or WEBP image.'))
  const [ratio, size] = [String(input?.ratio ?? ''), String(input?.size ?? '')]
  /** @type {import('./engine/cloudhost.mjs').Asked} */
  const asked = { prompt, model: m.id, name: m.name, ratio, size }
  if (m.kind === 'video') {
    if (m.needsImage && !photos.length) throw new Error(tr('This model needs a first frame: add a photo.'))
    const body = videoBody(m, { prompt, ratio, size, seconds: Number(input?.seconds), ...(m.first ? { first: photos[0] ?? null } : { pictures: photos }) })
    await cloud().video(String(run), body, { ...asked, seconds: body.duration })
    return []
  }
  const started = Date.now()
  const got = await cloud().image(String(run), imageBody(m, { prompt, ratio, size, count: Number(input?.count), pictures: photos }), asked)
  return forScreen(keepCloud(got.files, asked, got.cost, Math.round((Date.now() - started) / 1000)))
})

// Conta opcional (src/engine/account.mjs): escondida até ACCOUNT ter o projeto. O token nunca vai à tela.
/** @type {ReturnType<typeof createAccount> | undefined} */
let accountHost
const account = () =>
  (accountHost ??= createAccount({
    config: !app.isPackaged && process.env.FRAMES_TEST_ACCOUNT ? { url: process.env.FRAMES_TEST_ACCOUNT, key: 'sb_publishable_prova' } : ACCOUNT,
    folder: app.getPath('userData'),
    seal: systemSeal(),
    onChange: s => send('frames:account', s),
  }))
action('frames:account-state', { name: 'account.state', description: 'Whether someone is signed in.', risk: 'read', ui: true, input: noInput }, async () => account().state())
action('frames:account-code', { name: 'account.code', description: 'Send a sign-in code by email.', risk: 'system', ui: true, args: ['email'], input: obj({ email: str(300) }, ['email']) }, async ({ email }) => account().askCode(email))
action('frames:account-enter', { name: 'account.enter', description: 'Sign in with the code.', risk: 'system', ui: true, args: ['email', 'code'], input: obj({ email: str(300), code: str(40) }, ['email', 'code']) }, async ({ email, code }) => account().enter(email, code))
action('frames:account-leave', { name: 'account.leave', description: 'Sign out.', risk: 'system', ui: true, input: noInput }, async () => account().leave())
action('frames:account-delete', { name: 'account.delete', description: 'Delete the account from the server.', risk: 'destructive', ui: true, input: noInput }, async () => account().remove())

// Página Som (src/renderer/Sound.tsx): a pessoa da foto fala ou canta um áudio (src/engine/speak.mjs) e música nova a partir de estilo e
// letra (src/engine/music.mjs). O áudio enviado fica na pasta de entrada do motor, como as fotos.
const MAX_AUDIO = 100
action(
  'frames:upload-audio',
  { name: 'audio.upload', description: 'Send an MP3, WAV, FLAC, OGG or M4A file (up to 100 MB) to the engine input folder; returns its name, to use in sound.speak.', risk: 'create', args: ['bytes'], input: obj({ bytes }, ['bytes']) },
  async ({ bytes }) => {
    await boot()
    if (!engine) throw new Error(tr('The engine is not running.'))
    if (!(bytes instanceof Uint8Array) || bytes.length > MAX_AUDIO * 2 ** 20) throw new Error(tr('The audio is invalid or too large (up to {0} MB).', MAX_AUDIO))
    const ext = audioType(bytes)
    if (!ext) throw new Error(tr('Use an MP3, WAV, FLAC, OGG or M4A file.'))
    const form = new FormData()
    form.append('image', new Blob([Buffer.from(bytes)]), `frames_audio_${Date.now()}_${randomUUID().slice(0, 6)}.${ext}`)
    const res = await fetch(`${engine.url}/upload/image`, { method: 'POST', body: form })
    if (!res.ok) throw new Error(tr('The engine refused the audio.'))
    return String((await res.json()).name)
  },
)
/** O áudio de um pedido, como o motor lê: um arquivo já enviado (audioName) ou uma música do Histórico (audioFile). @param {any} input */
function soundSource(input) {
  if (input?.audioFile) {
    const e = readHistory().find(x => x.file === path.basename(String(input.audioFile)))
    if (e?.kind !== 'audio' || !existsSync(outputFile(e.file))) throw new Error(tr('That audio is no longer in the history.'))
    return `${e.file} [output]`
  }
  const name = path.basename(String(input?.audioName ?? ''))
  if (!name || !existsSync(path.join(inputDir, name))) throw new Error(tr('Choose the audio first.'))
  return name
}
action('frames:sound-status', { name: 'sound.status', description: 'Whether the talking photo and music models are installed, and what is missing.', risk: 'read', input: obj() }, async () => ({ speak: await toolInfo(SPEAK_TEMPLATE), music: await toolInfo(MUSIC_TEMPLATE) }))

createAction(
  'frames:speak',
  {
    name: 'sound.speak',
    description: `Make the person of a picture say or sing an audio, with the lips following it (LTX-2.3), as a video of up to ${SPEAK_SECONDS} seconds with that audio. Picture: a history file or a photo. Audio: audioName from audio.upload, or audioFile, a song of the history. start and seconds choose the part of the audio.`,
    risk: 'create',
    args: ['...'],
    input: obj({ ...sourceFields, imageName: orNull(str(300)), audioName: orNull(str(300)), audioFile: orNull(str(300)), start: num(0, 36000), seconds: num(1, SPEAK_SECONDS), prompt: str(2000), format: oneOf(Object.keys(SPEAK_SIZES)), quality: oneOf(['draft', 'full']), seed: orNull(int(0, 2 ** 32 - 1)) }, ['seconds']),
  },
  async (input, { job: { run, english } }) => {
    const info = await toolInfo(SPEAK_TEMPLATE)
    if (!info) throw new Error(tr('The video workflow did not come with the installed engine.'))
    if (info.missing) throw new Error(tr('Download the talking photo model first.'))
    const audio = soundSource(input)
    const reuse = input?.imageName ? path.basename(String(input.imageName)) : null
    if (reuse && !existsSync(path.join(inputDir, reuse))) throw new Error(tr('The first frame from that generation is no longer on this computer.'))
    const source = reuse ? null : toolSource(input)
    const image = reuse ?? (await uploadImage(/** @type {any} */ (source).bytes, 'frames_fala', source?.entry ? 200 : 25))
    const asked = String(input?.prompt ?? '').trim().slice(0, 2000)
    const sent = asked ? await english(asked, SPEAK_TEMPLATE) : ''
    const seed = seedOf(input?.seed)
    const built = speakPrompt(readTemplate(SPEAK_TEMPLATE), await knownNodes(), {
      prompt: speakText(sent),
      image,
      audio,
      start: Number(input?.start) || 0,
      seconds: Number(input.seconds),
      format: String(input?.format ?? '9:16'),
      quality: input?.quality === 'draft' ? 'draft' : 'full',
      seed,
    })
    const { outputs, seconds } = await run(built.prompt)
    const video = outputs.find(o => o.type === 'output' && !o.subfolder && isVideoFile(o.filename))
    if (!video) throw new Error(tr('The engine finished without returning the video.'))
    /** @type {Entry} */
    const entry = { kind: 'video', tool: 'speak', file: video.filename, prompt: asked || tr('Talking photo'), ...(sent !== asked ? { english: sent } : {}), seed, steps: 0, cfg: 0, width: built.width, height: built.height, duration: built.seconds, model: 'LTX-2.3', graph: built.prompt, engine: engineNow(), startImage: image, parent: source?.entry?.file, seconds, at: Date.now() }
    addHistory([entry])
    return entry
  },
)

createAction(
  'frames:music',
  {
    name: 'sound.music',
    description: 'Make a song from a style and lyrics (ACE-Step 1.5), 10 to 240 seconds, as an MP3. Without lyrics it is instrumental. Lyrics can have sections like [Verse] and [Chorus]; language is the language they are sung in.',
    risk: 'create',
    args: ['...'],
    input: obj({ style: str(1000), lyrics: str(4000), seconds: num(MUSIC_SECONDS.min, MUSIC_SECONDS.max), bpm: orNull(int(40, 220)), key: orNull(str(10)), language: oneOf(Object.values(SONG_LANGS)), seed: orNull(int(0, 2 ** 32 - 1)) }, ['style']),
  },
  async (input, { job: { run, english } }) => {
    const info = await toolInfo(MUSIC_TEMPLATE)
    if (!info) throw new Error(tr('The music workflow did not come with the installed engine.'))
    if (info.missing) throw new Error(tr('Download the music model first.'))
    const style = String(input?.style ?? '').trim().slice(0, 1000)
    if (!style) throw new Error(tr('Describe the style of the song.'))
    // Só o estilo vai ao inglês: a letra é cantada como foi escrita.
    const sent = await english(style, MUSIC_TEMPLATE)
    const seed = seedOf(input?.seed)
    const lyrics = String(input?.lyrics ?? '').trim().slice(0, 4000)
    const built = musicPrompt(readTemplate(MUSIC_TEMPLATE), await knownNodes(), { style: sent, lyrics, seconds: Number(input?.seconds) || 60, bpm: Number(input?.bpm) || undefined, key: String(input?.key ?? ''), language: String(input?.language ?? ''), seed })
    const { outputs, seconds } = await run(built.prompt, { kinds: ['audio'] })
    const song = outputs.find(o => o.type === 'output' && !o.subfolder)
    if (!song) throw new Error(tr('The engine finished without returning the song.'))
    /** @type {Entry} */
    const entry = { kind: 'audio', file: song.filename, prompt: style, ...(sent !== style ? { english: sent } : {}), ...(lyrics ? { lyrics } : {}), seed, steps: built.steps, cfg: 0, width: 0, height: 0, duration: built.seconds, model: MUSIC_MODEL, graph: built.prompt, engine: engineNow(), seconds, at: Date.now() }
    addHistory([entry])
    return entry
  },
)

// Ferramentas (Ampliar e Remover fundo): cada uma tem modelo próprio, baixado na primeira vez pelo fluxo pronto do motor.
const toolInfo = async (/** @type {string} */ template) => {
  await boot()
  const t = (await loadTemplates()).find(x => x.name === template)
  if (!t) return null
  const have = await installed(t.models.map(m => m.directory))
  return { template: t.name, size: t.size, missing: t.models.filter(m => !isThere(have, m, t.name)).length }
}
/** Arquivos do Editar: os do fluxo do motor, com o modelo de texto que já está no PC ou, sem nenhum, o compacto. */
async function editFiles() {
  const list = await loadTemplates()
  const models = [EDIT_TEMPLATE, EDIT_ENCODER_TEMPLATE].flatMap(name => list.find(x => x.name === name)?.models ?? [])
  const have = await installed(['diffusion_models', 'vae', 'text_encoders'])
  const encoder = EDIT_ENCODERS.find(name => have.get('text_encoders')?.has(name)) ?? EDIT_ENCODERS[0]
  const files = [KLEIN_MODEL, KLEIN_VAE, encoder].map(name => models.find(m => m.name === name)).filter(m => !!m)
  return { encoder, files, missing: files.filter(m => !have.get(m.directory)?.has(m.name)) }
}
/** O FLUX.2 Klein (o modelo do Editar) no PC, ou o erro certo de cada ferramenta. @param {string} missing o que dizer quando falta baixar */
async function requireKlein(missing) {
  const info = await editInfo()
  if (!info) throw new Error(tr('The edit model did not come with the installed engine.'))
  if (info.missing) throw new Error(missing)
  return info
}
async function editInfo() {
  await boot()
  const { files, missing } = await editFiles()
  if (files.length < 3) return null // o motor instalado não trouxe o fluxo
  const sum = (/** @type {ModelFile[]} */ list) => list.reduce((n, m) => n + (EDIT_SIZES[m.name] ?? 0), 0)
  return { template: EDIT_TEMPLATE, title: EDIT_MODEL, size: sum(files), missing: missing.length, toGet: sum(missing) }
}
/** O que cada guia (Guiar por uma foto) ainda precisa baixar. */
async function guideInfo() {
  const files = CONTROL_KINDS.flatMap(controlFiles)
  const have = await installed(files.map(f => f.directory))
  return Object.fromEntries(
    CONTROL_KINDS.map(kind => {
      const left = controlFiles(kind).filter(f => !have.get(f.directory)?.has(f.name))
      return [kind, { template: controlDownload(kind), size: left.reduce((sum, f) => sum + f.size, 0), missing: left.length }]
    }),
  )
}

/**
 * A foto que guia a imagem, na pasta de entrada do motor, com o tamanho dela: imageName (já enviada), file do Histórico ou bytes.
 * @param {any} guide
 */
async function guidePhoto(guide) {
  const kind = CONTROL_KINDS.find(k => k === guide?.kind)
  if (!kind) throw new Error(tr('Invalid request.'))
  if ((await guideInfo())[kind].missing) throw new Error(tr('Download the files of this guide first.'))
  let [width, height] = [Number(guide.width), Number(guide.height)]
  let image
  if (guide.imageName) {
    image = path.basename(String(guide.imageName))
    if (!existsSync(path.join(inputDir, image))) throw new Error(tr('The guide photo from that generation is no longer on this computer.'))
  } else {
    const source = toolSource(guide)
    if (source.entry) [width, height] = [source.entry.width, source.entry.height]
    if (!(source.bytes instanceof Uint8Array)) throw new Error(tr('Choose the photo that guides the image.'))
    if (!(width > 0 && height > 0)) [width, height] = pngSize(source.bytes)
    if (width > 0 && height > 0 && width * height <= MAX_PIXELS) image = await uploadImage(source.bytes, 'frames_guia', source.entry ? 200 : 25)
  }
  if (!image || !(width > 0 && height > 0 && width * height <= MAX_PIXELS)) throw new Error(tr('Could not read the size of the guide photo.'))
  return { kind, image, width, height }
}

/** A foto tem alguém? Só a pose precisa saber. @param {string} image @param {{ width: number, height: number }} size @param {AbortSignal} [signal] */
async function hasPeople(image, size, signal) {
  if (!engine) throw new Error(tr('The engine is not running.'))
  let text = ''
  await runGraph(engine.url, peoplePrompt(image, size.width, size.height), undefined, undefined, undefined, undefined, {
    signal,
    onOutputs: out => (text = String(out.guide_seen?.text?.[0] ?? '')),
  })
  return anyPeople(text)
}

// Guiar por uma foto: o mapa que a imagem nova vai seguir, para a pessoa ver antes de gerar. A foto fica na pasta de entrada, e o
// pedido de gerar usa o mesmo nome: o motor não lê a foto de novo. Não entra no Histórico nem na fila da tela.
action(
  'frames:guide-map',
  {
    name: 'image.guide-map',
    description: 'What a photo gives as a guide: its outline, depth or pose, as a PNG. map is null when a pose guide finds nobody.',
    risk: 'read',
    ui: true,
    args: ['...'],
    input: obj({ ...sourceFields, imageName: str(300), kind: oneOf([...CONTROL_KINDS]), draft: bool }, ['kind']),
  },
  async input => {
    await boot()
    const { kind, image, ...photo } = await guidePhoto(input)
    if (!engine) throw new Error(tr('The engine is not running.'))
    const size = controlSize(photo.width, photo.height, input.draft === true)
    if (kind === 'pose' && !(await hasPeople(image, size))) return { image, map: null }
    const outs = await runGraph(engine.url, { ...guideNodes(kind, image, size.width, size.height), guide_show: { class_type: 'PreviewImage', inputs: { images: ['guide_map', 0] } } })
    const map = outs.find(o => /\.png$/i.test(o.filename))
    if (!map) throw new Error(tr('The engine finished without returning an image.'))
    return { image, map: map.bytes }
  },
)

action('frames:tools', { name: 'tools.list', description: 'Upscale, Remove background and Edit: whether each is available and what is left to download.', risk: 'read', input: obj() }, async () => {
  const upscale = await toolInfo(UPSCALE_TEMPLATE)
  const have = await installed(['checkpoints'])
  // Seleção no Editar: assunto e fundo com o modelo do Remover fundo; objeto clicado com o SAM 3.1, baixado na primeira vez.
  const pick = { template: PICK_TOOL, size: PICK_SIZE, missing: have.get('checkpoints')?.has(PICK_MODEL.name) ? 0 : 1 }
  // Ampliar leve (Real-ESRGAN): a outra opção do menu, o padrão nas placas pequenas.
  const gan = await toolInfo(GAN_TEMPLATE)
  const vram = readSettings().vramGb
  return { upscale: upscale && { ...upscale, maxPixels: MAX_PIXELS, maxVideoPixels: MAX_VIDEO_PIXELS, gan, light: !!vram && vram < LIGHT_VRAM }, cutout: await toolInfo(CUTOUT_TEMPLATE), edit: await editInfo(), pick, guide: await guideInfo() }
})

// Seleção no Editar (src/engine/select.mjs): a máscara do assunto, do fundo ou do objeto clicado, em PNG cinza (branco onde
// selecionou). Não entra no histórico nem na fila da tela: é um passo da pintura.
action(
  'frames:select',
  {
    name: 'edit.select',
    description: 'Select the subject, the background or the object at a point of an image, as a grayscale mask PNG.',
    risk: 'read',
    ui: true,
    args: ['...'],
    input: obj({ file: str(300), image: bytes, width: int(1, 100_000), height: int(1, 100_000), what: oneOf(['subject', 'background', 'point']), x: num(0, 1), y: num(0, 1) }, ['what']),
  },
  async input => {
    await boot()
    if (!engine) throw new Error(tr('The engine is not running.'))
    const entry = input.file ? readHistory().find(e => e.file === path.basename(String(input.file))) : null
    if (input.file && (!entry || !existsSync(outputFile(entry.file)))) throw new Error(tr('That image is no longer in the history.'))
    const bytes = entry ? new Uint8Array(readFileSync(outputFile(entry.file))) : input.image
    if (!(bytes instanceof Uint8Array)) throw new Error(tr('Invalid request.'))
    // Tamanho para o ponto em pixels: o do PNG, o do histórico ou o que a tela leu da foto (JPG e WEBP não trazem no começo).
    const [pw, ph] = pngSize(bytes)
    const size = { width: pw || entry?.width || Number(input.width) || 0, height: ph || entry?.height || Number(input.height) || 0 }
    const image = await uploadImage(bytes, 'frames_selecao', entry ? 200 : 25)
    if (input.what === 'point') {
      const have = await installed(['checkpoints'])
      if (!have.get('checkpoints')?.has(PICK_MODEL.name)) throw new Error(tr('Download the selection model first.'))
    } else if ((await toolInfo(CUTOUT_TEMPLATE))?.missing) throw new Error(tr('Download the Remove background model first: it is the one that finds the subject.'))
    const graph = input.what === 'point' ? objectPrompt(image, Number(input.x) * size.width, Number(input.y) * size.height) : subjectPrompt(image, input.what)
    const outs = await runGraph(engine.url, graph)
    const mask = outs.find(o => /\.png$/i.test(o.filename))
    if (!mask) throw new Error(tr('The engine finished without returning an image.'))
    return mask.bytes
  },
)

/**
 * Imagem que uma ferramenta recebe: { file } (do histórico) ou { image, name } (foto do PC).
 * @param {any} input
 */
function toolSource(input) {
  const entry = input?.file ? readHistory().find(e => e.file === path.basename(String(input.file))) : null
  if (input?.file && (!entry || entry.kind)) throw new Error(tr('That image is no longer in the history.'))
  return {
    entry,
    bytes: /** @type {Uint8Array} */ (entry ? new Uint8Array(readFileSync(outputFile(entry.file))) : input?.image),
    title: entry ? entry.prompt : String(input?.name ?? tr('Photo')).slice(0, 200),
  }
}
/**
 * Guarda o resultado de uma ferramenta no histórico, com a original ao lado.
 * @param {{ outputs: Awaited<ReturnType<typeof runGraph>>, seconds: number }} done @param {Pick<Entry, 'tool' | 'prompt' | 'seed' | 'model' | 'graph' | 'startImage'> & Partial<Entry>} rest
 */
function keepToolResult({ outputs, seconds }, rest) {
  const file = outputs.find(o => o.type === 'output' && !o.subfolder)
  if (!file) throw new Error(tr('The engine finished without returning an image.'))
  const [width, height] = pngSize(file.bytes)
  /** @type {Entry} */
  const entry = { steps: 0, cfg: 0, ...rest, file: file.filename, width, height, seconds, at: Date.now(), engine: engineNow() }
  addHistory([entry])
  return entry
}

// input: a imagem, com o tamanho dela quando é foto do PC, e factor 2 ou 4.
createAction(
  'frames:upscale',
  {
    name: 'tools.upscale',
    description: 'Upscale an image 2x or 4x: a history file, or a photo with its size. engine: seedvr2 (recreates detail) or gan (Real-ESRGAN: fast, light); without it, the one that suits the card.',
    risk: 'create',
    args: ['...'],
    input: obj({ ...sourceFields, factor: oneOf([2, 4]), engine: oneOf(['seedvr2', 'gan']) }),
  },
  async (input, { job: { run } }) => {
  const [seed2, gan] = [await toolInfo(UPSCALE_TEMPLATE), await toolInfo(GAN_TEMPLATE)]
  const engineName = input?.engine === 'gan' || input?.engine === 'seedvr2' ? input.engine : upscalerFor({ vramGb: readSettings().vramGb, seedvr2: !!seed2 && !seed2.missing, gan: !!gan && !gan.missing })
  const info = engineName === 'gan' ? gan : seed2
  if (!info) throw new Error(tr('The upscale workflow did not come with the installed engine.'))
  if (info.missing) throw new Error(tr('Download the upscale model first.'))
  const factor = input?.factor === 4 ? 4 : 2
  const { entry, bytes, title } = toolSource(input)
  const pixels = entry ? entry.width * entry.height : Number(input?.width) * Number(input?.height)
  if (!(pixels > 0) || pixels * factor ** 2 > MAX_PIXELS) throw new Error(tr('This image is already too large to upscale.'))
  const image = await uploadImage(bytes, 'frames_ampliar', entry ? 200 : 25)
  const seed = newSeed()
  // PNG com canal de transparência: tipo de cor 4 ou 6 no cabeçalho.
  const graph = engineName === 'gan' ? ganPrompt({ image, factor, alpha: hasAlpha(bytes) }) : swapFiles(upscalePrompt({ image, factor, seed, alpha: hasAlpha(bytes) }), swapsNow())
  return keepToolResult(await run(graph), { tool: 'upscale', factor, prompt: title, seed: engineName === 'gan' ? 0 : seed, model: engineName === 'gan' ? GAN_MODEL : UPSCALE_MODEL, graph, startImage: image, parent: entry?.file })
  },
)

// Ampliar vídeo: em partes, para um vídeo longo não encher a memória; cada parte é uma ida ao motor.
createAction(
  'frames:upscale-video',
  {
    name: 'video.upscale',
    description: 'Upscale a video from the history 2x or 4x, up to 4K and one minute, keeping its sound. engine: seedvr2 (recreates detail) or gan (Real-ESRGAN: fast, light); without it, the one that suits the card.',
    risk: 'create',
    args: ['...'],
    input: obj({ file: str(300), factor: oneOf([2, 4]), engine: oneOf(['seedvr2', 'gan']) }, ['file']),
  },
  async (input, { job: { run } }) => {
    const [seed2, light] = [await toolInfo(UPSCALE_TEMPLATE), await toolInfo(GAN_TEMPLATE)]
    const gan = (input?.engine ?? upscalerFor({ vramGb: readSettings().vramGb, seedvr2: !!seed2 && !seed2.missing, gan: !!light && !light.missing })) === 'gan'
    const info = gan ? light : seed2
    if (!info) throw new Error(tr('The upscale workflow did not come with the installed engine.'))
    if (info.missing) throw new Error(tr('Download the upscale model first.'))
    const from = readHistory().find(e => e.file === path.basename(String(input?.file)))
    if (!from || from.kind !== 'video' || !existsSync(outputFile(from.file))) throw new Error(tr('That video is no longer in the history.'))
    const head = mp4Info(readFileSync(outputFile(from.file)))
    // Num WebM não se lê se há som nem quanto dura: ele sairia mudo e inteiro de uma vez na memória.
    if (!head) throw new Error(tr('Only MP4 videos can be upscaled.'))
    const { width, height, picture: length } = head
    const factor = input?.factor === 4 ? 4 : 2
    if (!(width * height > 0) || width * height * factor ** 2 > MAX_VIDEO_PIXELS) throw new Error(tr('This video is already too large to upscale.'))
    if (length > MAX_VIDEO_SECONDS) throw new Error(tr('This video is too long to upscale: the limit is {0} seconds.', MAX_VIDEO_SECONDS))
    const seed = newSeed()
    // image: trocado pela parte do vídeo em onVideo.
    const base = gan ? ganPrompt({ image: '', factor }) : swapFiles(upscalePrompt({ image: '', factor, seed }), swapsNow())
    const tag = randomUUID().slice(0, 8)
    const parts = videoParts({ width, height, seconds: length, factor, gan })
    /** @type {string[]} */
    const made = []
    let spent = 0
    const save = async (/** @type {Record<string, unknown>} */ graph, /** @type {{ part?: [number, number] }} */ opts = {}) => {
      const { outputs, seconds } = await run(graph, opts)
      const video = outputs.find(o => o.type === 'output' && !o.subfolder && isVideoFile(o.filename))
      if (!video) throw new Error(tr('The engine finished without returning the video.'))
      spent += seconds
      return video.filename
    }
    try {
      for (const [i, part] of parts.entries()) made.push(await save(onVideo(base, from.file, part, tag), { part: [i, parts.length] }))
      const file = await save(gluePrompt(made, head.audio ? from.file : null, length))
      /** @type {Entry} */
      const entry = { kind: 'video', file, tool: 'upscale', factor, prompt: from.prompt, seed: gan ? 0 : seed, steps: 0, cfg: 0, width: width * factor, height: height * factor, duration: Math.round(length * 10) / 10, model: gan ? GAN_MODEL : UPSCALE_MODEL, graph: wholeVideo(base, from.file), parent: from.file, seconds: spent, at: Date.now(), engine: engineNow() }
      addHistory([entry])
      return entry
    } finally {
      // Pelo nome, não pela lista: ao cancelar, o motor ainda pode terminar de gravar a parte da vez. Por isso, de novo depois.
      const sweep = () => readdirSync(outputDir).filter(f => f.startsWith(`Frames_part_${tag}`)).forEach(f => dropFile(outputFile(f)))
      sweep()
      setTimeout(sweep, 15_000).unref()
    }
  },
)

createAction(
  'frames:cutout',
  { name: 'tools.cutout', description: 'Remove the background of an image (BiRefNet), giving a transparent PNG.', risk: 'create', args: ['...'], input: obj(sourceFields) },
  async (input, { job: { run } }) => {
  const info = await toolInfo(CUTOUT_TEMPLATE)
  if (!info) throw new Error(tr('The workflow that removes backgrounds did not come with the installed engine.'))
  if (info.missing) throw new Error(tr('Download the model that removes backgrounds first.'))
  const { entry, bytes, title } = toolSource(input)
  const image = await uploadImage(bytes, 'frames_fundo', entry ? 200 : 25)
  const graph = cutoutPrompt(image)
  return keepToolResult(await run(graph), { tool: 'cutout', prompt: title, seed: 0, model: CUTOUT_MODEL, graph, startImage: image, parent: entry?.file })
  },
)

// Fundo novo para um recorte (src/engine/backdrop.mjs): cor, a foto desfocada ou uma cena (Klein). O assunto volta com os pixels do
// recorte. again: um fundo novo para refazer com outra seed (a cena), com o mesmo recorte e o mesmo pedido.
createAction(
  'frames:backdrop',
  {
    name: 'tools.backdrop',
    description: 'Put a new background behind a cutout from Remove background: a color (#rrggbb), the original photo blurred, or a described scene (FLUX.2 Klein); again: an earlier one to redo with a new seed.',
    risk: 'create',
    args: ['...'],
    input: obj({ file: str(300), kind: oneOf([...BACKDROPS]), color: str(7), text: str(500), again: str(300) }),
  },
  async (input, { job: { run, english } }) => {
    const old = input?.again ? readHistory().find(e => e.tool === 'backdrop' && e.file === path.basename(String(input.again))) : null
    const cutName = old ? old.parent : path.basename(String(input?.file ?? ''))
    const cut = readHistory().find(e => e.tool === 'cutout' && e.file === cutName)
    if (!cut || !existsSync(outputFile(cut.file))) throw new Error(tr('Remove the background first: the new background goes behind the cutout.'))
    const kind = /** @type {import('./engine/backdrop.mjs').Backdrop} */ (old?.backdrop?.kind ?? (BACKDROPS.includes(input?.kind) ? input.kind : 'color'))
    const color = old?.backdrop?.color ?? String(input?.color ?? '#ffffff')
    const text = String(old?.backdrop?.text ?? input?.text ?? '').trim().slice(0, 500)
    if (kind === 'scene' && !text) throw new Error(tr('Describe the new background.'))
    if (kind === 'blur' && !(cut.startImage && existsSync(path.join(inputDir, cut.startImage)))) throw new Error(tr('The input image from that generation is no longer on this computer.'))
    if (kind === 'scene') await requireKlein(tr('Download FLUX.2 Klein first: it is the model that makes the new background.'))
    const sent = kind === 'scene' ? (old?.backdrop?.english ?? (await english(text, EDIT_TEMPLATE, { edit: true }))) : ''
    const seed = kind === 'scene' ? newSeed() : 0
    const encoder = kind === 'scene' ? (await editFiles()).encoder : ''
    // Desfoque: feito aqui, numa cópia pequena, sem o assunto (fillBlur); o motor amplia e põe o recorte por cima.
    let blurred = null
    if (kind === 'blur') {
      const k = Math.min(1, 480 / Math.max(cut.width, cut.height))
      const size = { width: Math.max(1, Math.round(cut.width * k)), height: Math.max(1, Math.round(cut.height * k)) }
      const photo = nativeImage.createFromPath(path.join(inputDir, String(cut.startImage))).resize({ ...size, quality: 'good' })
      const shape = nativeImage.createFromPath(outputFile(cut.file)).resize({ ...size, quality: 'good' })
      if (photo.isEmpty() || shape.isEmpty()) throw new Error(tr('The input image from that generation is no longer on this computer.'))
      const back = fillBlur({ data: photo.toBitmap(), ...size }, shape.toBitmap())
      blurred = await uploadImage(new Uint8Array(nativeImage.createFromBitmap(Buffer.from(back), size).toPNG()), 'frames_desfoque')
    }
    const graph = backdropPrompt({ kind, cut: cut.file, blurred: blurred ?? undefined, color, text: sent, encoder, seed, width: cut.width, height: cut.height })
    // O desfoque fica na pasta de entrada quando dá certo: o grafo guardado no Histórico o carrega (Abrir no Fluxo roda de novo).
    // Pequeno (até 480 px de lado); só sai quando a geração falha.
    const made = await run(graph).catch(err => {
      if (blurred) rmSync(path.join(inputDir, blurred), { force: true })
      throw err
    })
    return keepToolResult(made, {
      tool: 'backdrop',
      prompt: kind === 'scene' ? text : cut.prompt,
      seed,
      ...(kind === 'scene' ? { steps: EDIT_STEPS, model: EDIT_MODEL } : { model: 'FramesUI' }),
      graph,
      parent: cut.file,
      backdrop: { kind, ...(kind === 'color' ? { color } : {}), ...(kind === 'scene' ? { text, ...(sent !== text ? { english: sent } : {}) } : {}) },
    })
  },
)

/** Imagem cinza (um byte por ponto) em PNG, para o motor. @param {Uint8Array} gray @param {number} width @param {number} height */
const grayPng = (gray, width, height) => {
  const data = Buffer.alloc(gray.length * 4, 255)
  for (let i = 0; i < gray.length; i++) data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = gray[i]
  return new Uint8Array(nativeImage.createFromBitmap(data, { width, height }).toPNG())
}
/** @param {Uint8Array | Buffer} bytes PNG @returns {import('./engine/edit.mjs').Pixels} */
const pixelsOf = bytes => {
  const image = nativeImage.createFromBuffer(Buffer.from(bytes))
  if (image.isEmpty()) throw new Error(tr('The engine finished without returning an image.'))
  return { data: image.toBitmap(), ...image.getSize() }
}

/**
 * O resultado no tamanho da foto, com o detalhe dela (carryLight), quando o pedido traz a foto de volta (nó before): regrava o arquivo,
 * com o pedido ao motor que o motor pôs dentro dele.
 * @template {{ outputs: { node: string, type: string, filename: string, bytes: Uint8Array }[] }} T
 * @param {T} done @param {import('./engine/edit.mjs').Pixels} [redrawn] a imagem editada como saiu do modelo; sem ela, o resultado é uma troca de luz
 * @returns {T}
 */
function atPhotoSize(done, redrawn) {
  const before = done.outputs.find(o => o.node === 'before')
  const after = done.outputs.find(o => o.type === 'output')
  if (!before || !after) return done
  const made = carryLight(pixelsOf(before.bytes), redrawn ?? pixelsOf(after.bytes), !!redrawn)
  if (!made) return { ...done, outputs: [after] } // a colagem do motor já está no tamanho da foto, ampliada com mais nitidez que aqui
  const { data, width, height } = made
  const bytes = withTextOf(after.bytes, nativeImage.createFromBitmap(/** @type {Buffer} */ (data), { width, height }).toPNG())
  writeFileSync(outputFile(after.filename), bytes)
  return { ...done, outputs: [{ ...after, bytes }] }
}

// Editar (src/engine/edit.mjs). input: a imagem, o texto e a pintura (PNG, branco onde mudar) ou null;
// com again, o arquivo de uma edição para refazer com outra seed.
createAction(
  'frames:edit',
  {
    name: 'tools.edit',
    description: 'Edit an image by saying what to change (FLUX.2 Klein); paint: PNG, white where to change, or null for the whole image; lettering: exact words to write in the painted place (text then says the style), read back by a vision model and retried when misspelled; again: an earlier edit to redo with a new seed.',
    risk: 'create',
    args: ['...'],
    input: obj({ ...sourceFields, text: str(), lettering: str(MAX_LETTERING), paint: orNull(bytes), again: str(300) }),
  },
  async (input, { job: { run, english, see } }) => {
  await requireKlein(tr('Download the edit model first.'))
  const old = input?.again ? readHistory().find(e => e.tool === 'edit' && e.file === path.basename(String(input.again))) : null
  const kept = [old?.startImage, old?.mask].filter(f => f != null)
  if (input?.again && !(old?.startImage && kept.every(f => existsSync(path.join(inputDir, f))))) throw new Error(tr('The input image from that generation is no longer on this computer.'))
  const source = old ? null : toolSource(input)
  const text = String(old ? old.prompt : (input?.text ?? '')).trim().slice(0, 5000)
  // Modo Texto: a frase exata que vai escrita na imagem (nunca traduzida); text, se houver, diz o estilo.
  const lettering = String(old ? (old.lettering?.text ?? '') : (input?.lettering ?? '')).replace(/\s+/g, ' ').trim().slice(0, MAX_LETTERING)
  if (!text && !lettering) throw new Error(tr('Write what you want to change.'))
  const [width, height] = old?.startSize ?? (source?.entry ? [source.entry.width, source.entry.height] : [Number(input?.width), Number(input?.height)])
  if (!(width > 0) || !(height > 0) || width * height > MAX_PIXELS) throw new Error(tr('This image is too large to edit.'))
  const image = old?.startImage ?? (await uploadImage(/** @type {Uint8Array} */ (source?.bytes), 'frames_editar', source?.entry ? 200 : 25))
  // A pintura fica guardada com a edição, para refazer.
  const paintFile = old ? (old.mask ?? null) : input?.paint ? await uploadImage(input.paint, 'frames_pintura') : null
  /** @type {import('./engine/edit.mjs').Paint | null} */
  let paint = null
  if (paintFile) {
    const p = pixelsOf(readFileSync(path.join(inputDir, paintFile)))
    const data = new Uint8Array(p.width * p.height)
    for (let i = 0; i < data.length; i++) data[i] = p.data[i * 4 + 1]
    paint = bounds({ ...p, data }) && { ...p, data }
  }
  const plan = editPlan(width, height, paint)
  const seen = paint && cropPaint(paint, width, height, plan.box, Math.round(plan.width / 64) * 32, Math.round(plan.height / 64) * 32)
  const mask = seen && (await uploadImage(grayPng(seen.data, seen.width, seen.height), 'frames_mascara'))
  const sent = old?.english ?? (text ? await english(text, EDIT_TEMPLATE, { edit: true }) : '')
  const words = lettering ? letteringPrompt(lettering, sent) : null
  const around = seen && roomAround(seen)
  const room = around && (await uploadImage(grayPng(around.data, around.width, around.height), 'frames_folga'))
  const encoder = (await editFiles()).encoder
  // Modo Texto com um modelo que enxerga: ele lê o recorte que saiu, e a grafia errada pede outra seed (até MAX_TRIES). Fica a melhor.
  /** @type {{ seed: number, graph: Record<string, any>, made: Awaited<ReturnType<typeof run>>, found: NonNullable<ReturnType<typeof findEdit>>, read: string | null, score: number } | null} */
  let best = null
  let seconds = 0
  let tries = 0
  // O modelo de visão respondeu ao menos uma vez (mesmo que a resposta não sirva): o texto foi conferido.
  let read0 = false
  for (let checked = true; tries < (lettering && checked ? MAX_TRIES : 1); ) {
    tries++
    const seed = newSeed()
    const graph = withFramesCrop(editPrompt({ image, mask, room, encoder, text: words ? words.ask : sent, rules: words?.rules, seed, plan }), await framesNodesNow())
    const made = await run(graph)
    seconds += made.seconds
    const files = Object.fromEntries(['before', 'after'].map(node => [node, made.outputs.find(o => o.node === node)]))
    if (!files.before || !files.after) throw new Error(tr('The engine finished without returning an image.'))
    const before = pixelsOf(files.before.bytes)
    // Modo Texto com pintura: cola a placa pintada inteira (paintedPatch); o resto, o que mudou encostado nela (findEdit).
    const after = over(pixelsOf(files.after.bytes), before)
    const loose = findEdit(before, after, seen)
    const found = lettering && seen ? paintedPatch(after, seen, loose && !loose.whole ? loose.alpha : null) : loose
    if (!found) continue
    let read = null
    let score = 1
    if (lettering) {
      // Lê o recorte já colado (o que vai ficar), não o que o modelo devolveu inteiro.
      const look = await uploadImage(new Uint8Array(nativeImage.createFromBitmap(Buffer.from(blendPatch(before, found)), { width: before.width, height: before.height }).toPNG()), 'frames_leitura')
      const answer = await see(readSystem, readPrompt, [{ file: look, folder: 'input', mp: 1 }], 120).finally(() => rmSync(path.join(inputDir, look), { force: true }))
      // Sem modelo que enxerga: uma tentativa só, sem conferência (a tela avisa que não foi conferido).
      if (answer === null) checked = false
      else {
        read0 = true
        read = readText(answer)
        score = read === null ? 0 : textScore(lettering, read)
        writeLog(`Edit text: try ${tries}, score ${score.toFixed(2)}.`)
      }
    }
    if (!best || score > best.score) best = { seed, graph, made, found, read, score }
    if (score === 1) break
  }
  if (!best) throw new Error(tr('Nothing changed in the image. Try saying it another way, or paint the place.'))
  // Modo Texto conferido e nenhuma tentativa chegou perto: melhor dizer do que devolver a imagem sem o texto. (Uma placa de madeira
  // no meio do céu: o Klein põe a placa num muro, fora da pintura, e a colagem fica sem nada.)
  if (lettering && read0 && best.score < 0.5) throw new Error(tr('The text did not come out in the painted place. Paint a place where text fits, like a wall, a sign or a shirt, or describe it another way.'))
  const { seed, graph, found } = best
  const size = { width: plan.width, height: plan.height }
  const patch = await uploadImage(new Uint8Array(nativeImage.createFromBitmap(Buffer.from(found.patch), size).toPNG()), 'frames_colagem')
  const all = plan.box.width === width && plan.box.height === height
  // A imagem toda também passa pela colagem: o pedaço sai do modelo com ~1 MP e volta ao tamanho e à transparência da original.
  if (found.whole) fadeEdges(found.alpha, plan.width, plan.height, plan.box, width, height)
  const bytes = readFileSync(path.join(inputDir, image))
  const alpha = await uploadImage(grayPng(found.alpha, plan.width, plan.height), 'frames_colagem_onde')
  // Foto grande que mudou inteira: o detalhe dela volta onde o desenho continua lá. Com transparência, fica o pedaço ampliado.
  const photo = found.whole && all && !hasAlpha(bytes) && shrinks(width, height, plan)
  const paste = pastePrompt({ image, patch, alpha, box: plan.box, transparent: hasAlpha(bytes), photo })
  let done
  try {
    done = atPhotoSize(await run(paste), { data: found.patch, ...size })
  } finally {
    // O pedaço colado só serve para esta colagem.
    for (const n of Object.values(paste)) if (n.class_type === 'LoadImage' && String(n.inputs.image).startsWith('frames_colagem')) rmSync(path.join(inputDir, String(n.inputs.image)), { force: true })
  }
  // O que mudou, na imagem inteira: a tela mostra por cima do resultado ("O que mudou").
  const changed = found.whole && all ? null : changedMask(found.alpha, plan, width, height)
  const changedFile = changed && (await uploadImage(grayPng(changed.data, changed.width, changed.height), 'frames_mudou'))
  return keepToolResult({ outputs: done.outputs, seconds: seconds + done.seconds }, {
    tool: 'edit',
    // Sem estilo, o título do resultado é o texto escrito (lista, busca e versões não ficam em branco).
    prompt: text || `“${lettering}”`,
    ...(sent && sent !== text ? { english: sent } : {}),
    seed,
    steps: EDIT_STEPS,
    model: EDIT_MODEL,
    graph,
    startImage: image,
    startSize: [width, height],
    mask: paintFile,
    ...(changedFile ? { changed: changedFile } : {}),
    ...(lettering ? { lettering: { text: lettering, read: best.read, ok: read0 ? best.score === 1 : null, tries } } : {}),
    // De qual resultado do histórico veio (refazer mantém o mesmo): a faixa de versões e o Ctrl+Z andam por aqui.
    parent: old ? old.parent : source?.entry?.file,
  })
  },
)

// Expandir e Trocar a luz (src/engine/expand.mjs, relight.mjs): o Klein do Editar refaz a imagem inteira. again: um resultado da
// mesma ferramenta para refazer com outra seed, com a mesma original e o mesmo pedido.
/** @param {any} input @param {'expand' | 'relight'} tool */
function redoOf(input, tool) {
  if (!input?.again) return null
  const old = readHistory().find(e => e.tool === tool && e.file === path.basename(String(input.again)))
  if (!old?.startImage || !old.startSize || !existsSync(path.join(inputDir, old.startImage))) throw new Error(tr('The input image from that generation is no longer on this computer.'))
  return old
}
/** A imagem que a ferramenta recebe, já na pasta de entrada, e o tamanho dela. @param {any} input @param {Entry | null} old @param {string} prefix */
async function kleinSource(input, old, prefix) {
  const info = await requireKlein(tr('Download FLUX.2 Klein first: it is the model that expands and relights.'))
  if (old?.startImage && old.startSize) return { image: old.startImage, size: old.startSize, title: old.prompt, parent: old.parent }
  const source = toolSource(input)
  const size = /** @type {[number, number]} */ (source.entry ? [source.entry.width, source.entry.height] : [Number(input?.width), Number(input?.height)])
  if (!(size[0] > 0) || !(size[1] > 0) || size[0] * size[1] > MAX_PIXELS) throw new Error(tr('This image is too large for this tool.'))
  return { image: await uploadImage(source.bytes, prefix, source.entry ? 200 : 25), size, title: source.title, parent: source.entry?.file }
}

createAction(
  'frames:expand',
  {
    name: 'tools.expand',
    description:
      'Expand an image: more scene around it, in a new format (1:1, 4:3, 3:4, 16:9, 9:16) or with more space in the same format (more). text: what goes in the new area (optional). anchor: where the original stays (center, a side or a corner such as top-left; the new scene grows on the other side). again: an earlier expansion to redo with a new seed. FLUX.2 Klein.',
    risk: 'create',
    args: ['...'],
    input: obj({ ...sourceFields, format: oneOf([...EXPAND_FORMATS]), anchor: oneOf([...EXPAND_ANCHORS]), text: str(1000), again: str(300) }),
  },
  async (input, { job: { run, english } }) => {
    const old = redoOf(input, 'expand')
    const { image, size, title, parent } = await kleinSource(input, old, 'frames_expandir')
    const format = old?.expand?.format ?? (EXPAND_FORMATS.includes(input?.format) ? input.format : 'more')
    // Onde a original fica (refazer mantém o de antes).
    const anchor = old ? (old.expand?.anchor ?? 'center') : EXPAND_ANCHORS.includes(input?.anchor) ? input.anchor : 'center'
    const text = old ? (old.expand?.text ?? '') : String(input?.text ?? '').trim().slice(0, 1000)
    const sent = old ? (old.expand?.english ?? text) : text ? await english(text, EDIT_TEMPLATE) : ''
    const seed = newSeed()
    const graph = withFramesCrop(expandPrompt({ image, encoder: (await editFiles()).encoder, text: sent, seed, plan: expandPlan(size[0], size[1], format, anchor) }), await framesNodesNow())
    return keepToolResult(await run(graph), {
      tool: 'expand',
      prompt: title,
      seed,
      steps: EDIT_STEPS,
      model: EDIT_MODEL,
      graph,
      startImage: image,
      startSize: size,
      expand: { format, ...(anchor !== 'center' ? { anchor } : {}), text, ...(sent !== text ? { english: sent } : {}) },
      parent,
    })
  },
)

createAction(
  'frames:relight',
  {
    name: 'tools.relight',
    description: `Relight an image: the same picture with other lighting. light: ${LIGHT_NAMES.join(', ')}; or text: the light described in words. from: where the main light comes from (left, right, top, front, behind), optional. again: an earlier relight to redo with a new seed. FLUX.2 Klein.`,
    risk: 'create',
    args: ['...'],
    input: obj({ ...sourceFields, light: oneOf([...LIGHT_NAMES]), from: oneOf([...LIGHT_FROM]), text: str(500), again: str(300) }),
  },
  async (input, { job: { run, english } }) => {
    const old = redoOf(input, 'relight')
    const light = old ? (old.light?.name ?? null) : LIGHT_NAMES.includes(input?.light) ? input.light : null
    const text = old ? (old.light?.text ?? '') : String(input?.text ?? '').trim().slice(0, 500)
    const from = old ? (old.light?.from ?? null) : LIGHT_FROM.includes(input?.from) ? input.from : null
    if (!light && !text) throw new Error(tr('Pick a light or describe one.'))
    const { image, size, title, parent } = await kleinSource(input, old, 'frames_luz')
    const sent = light ? '' : old ? (old.light?.english ?? text) : await english(text, EDIT_TEMPLATE)
    const seed = newSeed()
    const graph = withFramesCrop(relightPrompt({ image, encoder: (await editFiles()).encoder, light, text: sent, seed, width: size[0], height: size[1], from }), await framesNodesNow())
    return keepToolResult(atPhotoSize(await run(graph)), {
      tool: 'relight',
      prompt: title,
      seed,
      steps: EDIT_STEPS,
      model: EDIT_MODEL,
      graph,
      startImage: image,
      startSize: size,
      light: { name: light, text: light ? '' : text, ...(!light && sent !== text ? { english: sent } : {}), ...(from ? { from } : {}) },
      parent,
    })
  },
)

// FramesUI Agent (src/engine/agent.mjs): a pessoa pede em palavras, o modelo de texto local monta o plano, a pessoa confirma e
// cada passo roda como uma ação do registro, na fila, com origin 'agent'. Planejar e rodar só pela janela (ui: true): agentes de
// fora usam o MCP.
/**
 * O melhor modelo de texto instalado para o agente (BRAINS, medido com npm run eval:agent). Modelo grande só em placa que tem
 * memória para ele (BRAIN_INFO.minVram); sem nenhum que caiba, o melhor instalado. Para olhar resultados, a lista é EYES.
 * @param {[string, string][]} list @param {string} [chosen] arquivo escolhido em Ajustes
 */
async function agentBrain(list, chosen) {
  if (!engine) return null
  return pickBrain(list, await options(engine.url, 'CLIPLoader', 'clip_name'), visionRam(), chosen)
}
/** A memória da placa que decide o modelo (a simulada, nas provas). */
const visionRam = () => simulatedCard(readSettings().vramGb, process.env.FRAMES_VRAM_GB).vramGb
/** Quem escreve numa função (Agente, Carrossel ou Studio): o escolhido em Ajustes ou o automático (textmodels.mjs). @param {import('./engine/textmodels.mjs').Use} use */
const textBrain = use => agentBrain(brainsFor(use), chosenFile(readSettings().textModel, use))
/** O modelo de vídeo está no PC: só então o agente oferece vídeo. */
async function videoReady() {
  const t = (await loadTemplates()).find(x => x.name === VIDEO_TEMPLATE)
  if (!t) return false
  const have = await installed(t.models.map(m => m.directory))
  return t.models.every(m => isThere(have, m, t.name))
}
/**
 * Pergunta ao modelo de texto local pelo motor, com as imagens que ele olha, e devolve a resposta inteira. Enquanto ele escreve,
 * live recebe o texto até ali (a tela mostra ao vivo).
 * @param {{ name: string, type: string }} brain @param {string} system @param {string} prompt
 * @param {{ images?: { file: string, cut?: boolean, folder?: 'output' | 'temp' | 'input', mp?: number, frame?: number }[], max?: number, job: { signal: AbortSignal, queued: (id: string) => void }, live?: (text: string) => void }} opts
 */
async function askBrain(brain, system, prompt, { images = [], max, job, live }) {
  if (!engine) throw new Error(tr('The engine is not running.'))
  /** @type {unknown} */
  let answer
  await runGraph(engine.url, brainGraph(brain.name, brain.type, system, prompt, { images, max }), undefined, undefined, undefined, job.queued, {
    signal: job.signal,
    onOutputs: o => (answer = o.out?.text?.[0]),
    onText: (node, text) => node === 'write' && live?.(text),
  })
  return String(answer ?? '')
}
// As ações da tela do Agente (src/engine/agenthost.mjs).
agentHost({
  data,
  addHistory,
  inputDir,
  getEngine: () => engine,
  MAX_PIXELS,
  boot,
  readSettings,
  writeSettings,
  writeLog,
  send,
  track,
  jobs,
  cancelEngineJob,
  getLang,
  action,
  createAction,
  actions,
  askWindow: (def, input) => askWindow(def, input),
  agentBrain: list => (list ? agentBrain(list) : textBrain('agent')),
  askBrain,
  videoReady,
  editInfo,
  readHistory,
  outputFile,
  uploadImage,
  pixelsOf,
  installed,
})


// Referências (src/engine/reference.mjs): imagem nova guiada por 1 a 3 fotos, cada uma com um papel. Cada foto é do histórico
// (file), do PC (image, com nome e tamanho) ou, na variação, a mesma de antes (imageName, já na pasta de entrada).
createAction(
  'frames:reference',
  {
    name: 'image.reference',
    description: 'Generate an image guided by 1 to 3 reference images, each a character (keeps the person), a style or a product (FLUX.2 Klein).',
    risk: 'create',
    args: ['...'],
    input: obj(
      {
        prompt: str(),
        add: str(1000),
        format: str(10),
        quality: oneOf(['draft', 'full']),
        seed: orNull(int(0)),
        refs: list(obj({ ...sourceFields, imageName: str(300), kind: oneOf([...REF_KINDS]) }, ['kind']), MAX_REFS),
        params: anyObject,
      },
      ['prompt', 'refs'],
    ),
  },
  async (input, { job: { run, english } }) => {
  const info = await requireKlein(tr('Download FLUX.2 Klein first: it is the model that follows the references.'))
  const prompt = String(input?.prompt ?? '').trim().slice(0, 5000)
  if (!prompt) throw new Error(tr('Write what you want to generate.'))
  const given = Array.isArray(input?.refs) ? input.refs.slice(0, MAX_REFS) : []
  if (!given.length) throw new Error(tr('Add at least one reference image.'))
  /** @type {{ image: string, kind: import('./engine/reference.mjs').RefKind, width: number, height: number }[]} */
  const refs = []
  for (const r of given) {
    const kind = REF_KINDS.includes(r?.kind) ? r.kind : 'style'
    if (r?.imageName) {
      const image = path.basename(String(r.imageName))
      if (!existsSync(path.join(inputDir, image))) throw new Error(tr('The input image from that generation is no longer on this computer.'))
      refs.push({ image, kind, width: Number(r.width), height: Number(r.height) })
      continue
    }
    const source = toolSource(r)
    const [w, h] = source.entry ? [source.entry.width, source.entry.height] : [Number(r?.width), Number(r?.height)]
    refs.push({ image: await uploadImage(source.bytes, 'frames_referencia', source.entry ? 200 : 25), kind, width: w, height: h })
  }
  if (refs.some(r => !(r.width > 0 && r.height > 0 && r.width * r.height <= MAX_PIXELS))) throw new Error(tr('Could not read the size of a reference image.'))
  let [width, height] = Object.hasOwn(FORMATS, String(input?.format)) ? FORMATS[input.format] : FORMATS['1:1']
  if (input?.quality === 'draft') [width, height] = [snap(width * 0.75), snap(height * 0.75)]
  const seed = seedOf(input?.seed)
  const sent = await english(prompt, EDIT_TEMPLATE)
  const styled = withStyle(input)
  const graph = referencePrompt({ refs, encoder: (await editFiles()).encoder, text: styled(sent), seed, width, height })
  const { outputs, seconds } = await run(graph)
  const file = outputs.find(o => o.type === 'output' && !o.subfolder)
  if (!file) throw new Error(tr('The engine finished without returning an image.'))
  // A variação usa as mesmas fotos, já na pasta de entrada: o pedido guardado leva o nome e o tamanho de cada uma.
  const saved = keepParams(input?.params)
  const params = saved?.request ? { ...saved, request: { ...saved.request, refs: refs.map(r => ({ imageName: r.image, kind: r.kind, width: r.width, height: r.height })) } } : undefined
  /** @type {Entry} */
  const entry = { file: file.filename, prompt: styled(prompt), ...(sent !== prompt ? { english: styled(sent) } : {}), seed, steps: EDIT_STEPS, cfg: 0, model: EDIT_MODEL, width, height, seconds, at: Date.now(), graph, engine: engineNow(), params }
  addHistory([entry])
  return [entry]
  },
)

// Carrossel para Instagram (src/engine/carousel.mjs): o modelo de texto local planeja os slides; cada slide é uma imagem do Klein
// na fila, com a capa como referência de estilo; o documento (texto, ordem, legenda) fica em data/carousels, e o texto é
// desenhado pela tela. Cada slide entra no Histórico como imagem comum, com carousel e slide.
const carouselsDir = path.join(data, 'carousels')
const carouselFile = (/** @type {unknown} */ id) => {
  const name = String(id).replace(/[^\w-]/g, '').slice(0, 40)
  if (!name) throw new Error(tr('Invalid request.'))
  return path.join(carouselsDir, `${name}.json`)
}

action(
  'frames:carousel-plan',
  {
    name: 'carousel.plan',
    description: 'Plan an Instagram carousel with the local text model: layout, picture and text of each slide, caption, hashtags and typeface. panorama: the pictures form one continuous landscape across the slides. template: a ready-made style (its visual look replaces the one the model writes).',
    risk: 'read',
    ui: true,
    args: ['...'],
    input: obj({ brief: str(1500), slides: int(MIN_SLIDES, MAX_SLIDES), format: oneOf(Object.keys(CAROUSEL_FORMATS)), anchors: list(oneOf([...REF_KINDS]), 3), panorama: bool, template: oneOf(CAROUSEL_TEMPLATES.map(t => t.id)) }, ['brief', 'slides']),
  },
  async ({ brief, slides, format = '4:5', anchors = [], panorama = false, template }) => {
    // O modelo pronto: o visual dele vai no pedido (as cenas combinam) e fica no plano no lugar do que o modelo escrever.
    const style = templateOf(template)
    if (panorama === true && Number(slides) > MAX_PANORAMA) throw new Error(tr('A panorama has at most {0} slides.', MAX_PANORAMA))
    await boot()
    const brain = await textBrain('carousel')
    if (!brain) throw new Error(tr('No local text model yet'))
    /** @type {Record<string, string>} */
    const what = { character: 'the person', product: 'the product', style: 'the style' }
    const system = carouselSystem({ lang: REPLY_LANGS[getLang()] ?? 'English', slides: Number(slides), anchors: [...new Set(anchors)].map(k => what[k]), panorama: panorama === true })
    let prompt = withTemplate(carouselPrompt(String(brief), /** @type {any} */ (format), Number(slides)), style)
    const job = track('carousel:plan')
    try {
      // Como o plano do Agente: até 3 respostas, com os problemas da anterior de volta ao modelo.
      for (let tries = 1; ; tries++) {
        // 20 slides passam de 1600 marcas: o limite cresce com o número de slides (eval:carousel).
        const answer = await askBrain(brain, system, prompt, { max: Math.max(1600, 300 + 130 * Number(slides)), job })
        const read = readCarousel(answer, { slides: Number(slides), panorama: panorama === true, brief: String(brief), template: style, lenient: tries >= 3 })
        if (read.refused) {
          writeLog('Carousel: the text model declined the topic.')
          throw new Error(tr('This carousel will not be made: {0}', read.refused))
        }
        if (read.plan) {
          writeLog(`Carousel: plan with ${read.plan.slides.length} slides in ${tries} tries (${brain.label})${style ? `, template ${style.id}` : ''}.`)
          return style ? { ...read.plan, look: style.look } : read.plan
        }
        if (tries >= 3) {
          writeLog(`Carousel: no valid plan: ${(read.errors ?? []).join(' ')}`)
          throw new Error(tr('The text model could not plan this carousel. Try saying it another way.'))
        }
        prompt = `${withTemplate(carouselPrompt(String(brief), /** @type {any} */ (format), Number(slides)), style)}\nYour last answer had these problems, fix them: ${(read.errors ?? []).join(' ')}`
      }
    } catch (err) {
      if (job.signal.aborted) throw new Error(tr('Canceled.'))
      throw err
    } finally {
      job.done()
    }
  },
)

createAction(
  'frames:carousel-slide',
  {
    name: 'carousel.slide',
    description: 'Make the picture of one carousel slide with FLUX.2 Klein: the scene in English, the format, and the cover and anchor photos as references. scenes: a panorama instead, one wide picture cut into the slides, one scene per slide from left to right.',
    risk: 'create',
    ui: true,
    args: ['...'],
    input: obj(
      {
        carousel: str(40),
        slide: int(0, MAX_SLIDES - 1),
        scene: str(800),
        look: str(400),
        place: oneOf(['top', 'middle', 'bottom']),
        total: int(1, MAX_SLIDES),
        consent: bool,
        format: oneOf(Object.keys(CAROUSEL_FORMATS)),
        seed: int(0, 2 ** 32 - 1),
        cover: str(300),
        scenes: list(str(800), MAX_PANORAMA),
        anchors: list(obj({ ...sourceFields, kind: oneOf([...REF_KINDS]) }), 3),
        open: bool,
        template: oneOf(CAROUSEL_TEMPLATES.map(t => t.id)),
      },
      ['carousel', 'slide', 'scene'],
    ),
  },
  async (input, { job: { run, english } }) => {
    await requireKlein(tr('Download FLUX.2 Klein first: it is the model that makes the carousel.'))
    const format = /** @type {import('./engine/carousel.mjs').CarouselFormat} */ (Object.hasOwn(CAROUSEL_FORMATS, String(input?.format)) ? input.format : '4:5')
    const scene = await english(String(input?.scene ?? '').trim().slice(0, 800), EDIT_TEMPLATE)
    if (!scene) throw new Error(tr('Write what you want to generate.'))
    const look = input?.look ? await english(String(input.look).trim().slice(0, 400), EDIT_TEMPLATE) : ''
    // A mesma régua do plano vale para a cena que a pessoa reescreveu: carrossel é para um feed público.
    if (unsafeScene(`${scene} ${look}`)) throw new Error(tr('This picture is not allowed in a carousel: it is not safe for a public feed.'))
    // Foto de uma pessoa só entra com a confirmação de que quem aparece nela autorizou (a tela pede antes).
    if ((Array.isArray(input?.anchors) ? input.anchors : []).some((/** @type {any} */ a) => a?.kind === 'character') && input?.consent !== true)
      throw new Error(tr('Confirm that the person in the photo agreed to appear in the carousel.'))
    const seed = seedOf(input?.seed)
    const place = /** @type {import('./engine/carousel.mjs').Place} */ (['top', 'middle', 'bottom'].includes(input?.place) ? input.place : Number(input.slide) === 0 ? 'bottom' : 'top')
    const total = Number(input?.total) || Number(input.slide) + 1
    const [width, height] = CAROUSEL_FORMATS[format].size
    /** @param {Record<string, unknown>} graph */
    const keep = async graph => {
      const { outputs, seconds } = await run(graph)
      const file = outputs.find(o => o.type === 'output' && !o.subfolder)
      if (!file) throw new Error(tr('The engine finished without returning an image.'))
      /** @type {Entry} */
      const entry = { file: file.filename, prompt: scene, seed, steps: EDIT_STEPS, cfg: 0, model: EDIT_MODEL, width, height, seconds, at: Date.now(), graph, engine: engineNow(), carousel: String(input.carousel).slice(0, 40), slide: Number(input.slide) }
      addHistory([entry])
      return [entry]
    }
    // Panorama: a paisagem inteira numa faixa só, cortada nos slides (src/engine/carousel.mjs, panoramaPrompt). Sem a capa nem as
    // fotos-âncora: é ela mesma a capa. Ampliada com o Real-ESRGAN do Ampliar quando ele está no PC.
    if (Array.isArray(input?.scenes) && input.scenes.length) {
      if (input.scenes.length < MIN_SLIDES) throw new Error(tr('Invalid request.'))
      /** @type {string[]} */
      const scenes = []
      for (const one of input.scenes) scenes.push((await english(String(one ?? '').trim().slice(0, 800), EDIT_TEMPLATE)) || PANORAMA_FILL)
      if (scenes.some(x => unsafeScene(x))) throw new Error(tr('This picture is not allowed in a carousel: it is not safe for a public feed.'))
      const gan = (await installed(['upscale_models'])).get('upscale_models')?.has(GAN_FILE) ? GAN_FILE : null
      const graph = withFramesCrop(panoramaPrompt({ scenes, look, encoder: (await editFiles()).encoder, seed, format, gan }), await framesNodesNow())
      const { outputs, seconds } = await run(graph)
      const at = Date.now()
      const entries = scenes.map((x, i) => {
        const file = outputs.find(o => o.node === `slide${i}` && o.type === 'output')
        if (!file) throw new Error(tr('The engine finished without returning an image.'))
        /** @type {Entry} */
        const entry = { file: file.filename, prompt: x, seed, steps: EDIT_STEPS, cfg: 0, model: EDIT_MODEL, width, height, seconds, at: at + i, graph, engine: engineNow(), carousel: String(input.carousel).slice(0, 40), slide: i }
        return entry
      })
      addHistory(entries)
      return entries
    }
    /** @type {{ image: string, kind: import('./engine/reference.mjs').RefKind, width: number, height: number }[]} */
    const refs = []
    // A capa (do Histórico) entra como estilo: todos os slides ficam com o visual dela.
    if (input?.cover) {
      const source = toolSource({ file: input.cover })
      refs.push({ image: await uploadImage(source.bytes, 'frames_carrossel', 200), kind: 'style', width: Number(source.entry?.width), height: Number(source.entry?.height) })
    }
    for (const a of (Array.isArray(input?.anchors) ? input.anchors : []).slice(0, 3 - refs.length)) {
      const source = toolSource(a)
      const [w, h] = source.entry ? [source.entry.width, source.entry.height] : [Number(a?.width), Number(a?.height)]
      refs.push({ image: await uploadImage(source.bytes, 'frames_carrossel', source.entry ? 200 : 25), kind: REF_KINDS.includes(a?.kind) ? a.kind : 'character', width: w, height: h })
    }
    if (refs.some(r => !(r.width > 0 && r.height > 0 && r.width * r.height <= MAX_PIXELS))) throw new Error(tr('Could not read the size of a reference image.'))
    // O modelo pronto diz a composição de toda imagem e os enquadramentos que giram (rules em carousel-templates.mjs).
    const rules = templateOf(input?.template)?.rules
    return keep(slidePrompt({ scene, look, place, n: Number(input.slide) + 1, total, encoder: (await editFiles()).encoder, seed, format, refs, open: input?.open !== false, frame: rules?.frame, shots: rules?.shots }))
  },
)

// Slide em vídeo: a imagem do slide ganha movimento no LTX-2.3 (o fluxo pronto de imagem para vídeo, pelo Modo App), e o texto do
// slide, desenhado pela tela numa camada transparente, entra em cada quadro no próprio motor. Sem som. Entra no Histórico como vídeo,
// com carousel e slide.
createAction(
  'frames:carousel-video',
  {
    name: 'carousel.video',
    description: 'Turn one carousel slide into a short silent video with LTX-2.3: the slide picture comes alive and the slide text, drawn by the app, is burned into every frame.',
    risk: 'create',
    ui: true,
    args: ['...'],
    input: obj(
      { carousel: str(40), slide: int(0, MAX_SLIDES - 1), file: str(300), overlay: bytes, scene: str(800), look: str(400), format: oneOf(Object.keys(CAROUSEL_FORMATS)), seed: int(0, 2 ** 32 - 1) },
      ['carousel', 'slide', 'file', 'overlay', 'scene'],
    ),
  },
  async (input, { job: { run, english } }) => {
    await boot()
    if (!engine) throw new Error(tr('The engine is not running.'))
    const { t, missing } = await appTemplate(CAROUSEL_VIDEO)
    if (missing.length) throw new Error(tr("Download this workflow's models first ({0} missing).", missing.length))
    const spec = appSpec(readTemplate(t.name), await knownNodes())
    const picture = spec.controls.find(c => c.kind === 'image')
    if (!picture) throw new Error(tr("The engine's video workflow changed and no longer opens: {0}", 'image'))
    const format = /** @type {import('./engine/carousel.mjs').CarouselFormat} */ (Object.hasOwn(CAROUSEL_FORMATS, String(input?.format)) ? input.format : '4:5')
    const scene = await english(String(input.scene).trim().slice(0, 800), t.name)
    const look = input?.look ? await english(String(input.look).trim().slice(0, 400), t.name) : ''
    if (unsafeScene(`${scene} ${look}`)) throw new Error(tr('This picture is not allowed in a carousel: it is not safe for a public feed.'))
    const source = toolSource({ file: input.file })
    const image = await uploadImage(source.bytes, 'frames_carrossel', 200)
    const overlay = await uploadImage(input.overlay, 'frames_carrossel_texto', 25)
    const text = videoText(scene, look)
    const { prompt, seed, size } = appPrompt(spec, { text, images: { [picture.id]: image }, format: videoFormat(format), seconds: VIDEO_SECONDS, seed: Number.isSafeInteger(input?.seed) ? input.seed : undefined })
    if (!withOverlay(prompt, overlay, (await framesNodesNow()).has('FramesLayerOnFrames'))) throw new Error(tr("The engine's video workflow does not have the node {0}.", 'CreateVideo'))
    const { outputs, seconds } = await run(prompt)
    const file = outputs.find(o => o.type === 'output' && !o.subfolder && isVideoFile(o.filename))
    if (!file) throw new Error(tr('The engine finished without returning the video.'))
    const [width, height] = size ?? [0, 0]
    /** @type {Entry} */
    const entry = { kind: 'video', duration: VIDEO_SECONDS, file: file.filename, prompt: scene, seed, steps: 0, cfg: 0, model: t.model, width, height, seconds, at: Date.now(), graph: prompt, engine: engineNow(), startImage: image, carousel: String(input.carousel).slice(0, 40), slide: Number(input.slide) }
    addHistory([entry])
    return entry
  },
)

// Conferência de consistência: o modelo que vê compara cada slide com a capa (src/engine/carousel.mjs, checkSystem; medida no
// eval:carousel). Sem modelo que vê no PC: null, e a tela não confere.
action(
  'frames:carousel-check',
  {
    name: 'carousel.check',
    description: 'Check with the local vision model whether each slide looks like the same series as the cover.',
    risk: 'read',
    ui: true,
    args: ['...'],
    input: obj({ cover: str(300), slides: list(str(300), MAX_SLIDES), look: str(400) }, ['cover', 'slides']),
  },
  async ({ cover, slides, look = '' }) => {
    await boot()
    const eyes = await agentBrain(EYES)
    if (!eyes?.sees) return null
    // Só arquivos do Histórico: o nome vai ao motor, que lê da pasta de resultados.
    const known = new Set(readHistory().map(e => e.file))
    const files = [cover, ...slides].map(f => path.basename(String(f)))
    if (files.some(f => !known.has(f) || !existsSync(outputFile(f)))) throw new Error(tr('This picture is no longer in the History.'))
    // Uma chave por conferência: a automática e a de um slide refeito à mão podem correr juntas.
    const job = track(`carousel:check:${randomUUID()}`)
    try {
      /** @type {{ file: string, same: boolean, why: string }[]} */
      const out = []
      for (const file of files.slice(1)) {
        const answer = await askBrain(eyes, checkSystem, checkPrompt(String(look)), { images: [{ file: files[0], mp: 0.5 }, { file, mp: 0.5 }], max: 120, job })
        const read = readCheck(answer)
        // Fora do formato: o slide fica como está (não se refaz por uma resposta que não se leu).
        out.push({ file, same: read?.same ?? true, why: read?.why ?? '' })
      }
      writeLog(`Carousel: checked ${out.length} slides against the cover, ${out.filter(c => !c.same).length} looked different (${eyes.label}).`)
      return out
    } catch (err) {
      if (job.signal.aborted) throw new Error(tr('Canceled.'))
      throw err
    } finally {
      job.done()
    }
  },
)

// Modo Diretor (src/engine/director.mjs, docs/modo-diretor.md): o modelo de texto local escreve o roteiro em planos; a folha de
// cada personagem e a imagem de cada lugar saem do Klein; o primeiro quadro de cada plano usa as folhas como referência (ou o último
// quadro do plano anterior, quando ele continua); o modelo que vê confere o quadro contra as folhas; o Wan 2.2 5B da aba Vídeo anima
// cada quadro; o motor junta os planos. Tudo entra no Histórico com director e shot; o documento fica em data/films. A tela
// conduz cada passo, e nada roda antes do clique.
const filmsDir = path.join(data, 'films')
/** O fluxo pronto que filma os planos de cada studio. @param {import('./engine/studios.mjs').StudioKind} kind */
const filmTemplate = kind => ({ wan: VIDEO_TEMPLATE, talk: CAROUSEL_VIDEO, song: SPEAK_TEMPLATE })[studioOf(kind).film]
/**
 * A câmera boa de um studio sem som: a do Anime (camera.mjs) ou a do Cinema e do Anúncio (cinema.mjs). Se cabe neste PC e quanto falta
 * baixar. null: o studio não tem uma, ou o motor não tem os nós.
 * @param {import('./engine/studios.mjs').StudioKind} kind @returns {Promise<{ name: string, fits: boolean, missing: number, size: number } | null>}
 */
async function cameraInfo(kind) {
  if (studioOf(kind).film !== 'wan') return null
  await boot()
  const anime = kind === 'anime'
  if (!(anime ? canFilm : canShoot)(await knownNodes())) return null
  const files = anime ? CAMERA_FILES : CINEMA_FILES
  const have = await installed(files.map(f => f.directory))
  const left = files.filter(f => !have.get(f.directory)?.has(f.name))
  return {
    name: anime ? CAMERA_DOWNLOAD : CINEMA_DOWNLOAD, fits: cameraFits(simulatedCard(readSettings().vramGb ?? 0, process.env.FRAMES_VRAM_GB).vramGb, Math.round(os.totalmem() / 2 ** 30)), missing: left.length, size: left.reduce((n, f) => n + f.size, 0) }
}
/** O acabamento dos quadros do Anime (finishStill), quando o Z-Image Turbo já está no PC. @param {import('./engine/director.mjs').FilmPlan} plan */
async function finishFiles(plan) {
  if (plan.studio !== 'anime') return null
  const have = await installed(['diffusion_models', 'text_encoders', 'vae'])
  const model = FINISH_MODELS.find(f => have.get('diffusion_models')?.has(f))
  const encoder = FINISH_ENCODERS.find(f => have.get('text_encoders')?.has(f))
  return model && encoder && have.get('vae')?.has(FINISH_VAE) ? { model, encoder } : null
}
/** A foto do produto do Anúncio, já na pasta de entrada do motor. @param {unknown} name */
function productPhoto(name) {
  const file = path.basename(String(name ?? ''))
  const at = path.join(inputDir, file)
  if (!file || !existsSync(at)) throw new Error(tr('The product photo is no longer on this computer. Choose it again.'))
  const size = imageSize(readFileSync(at))
  if (!size) throw new Error(tr('Use a PNG, JPG or WEBP image.'))
  return { image: file, width: size.width, height: size.height }
}
const filmFile = (/** @type {unknown} */ id) => {
  const name = String(id).replace(/[^\w-]/g, '').slice(0, 40)
  if (!name) throw new Error(tr('Invalid request.'))
  return path.join(filmsDir, `${name}.json`)
}
/**
 * O roteiro que a tela manda (editado pela pessoa) passa de novo pela leitura do roteiro: campos, ids e segurança. O que a pessoa
 * reescreveu no idioma dela vai ao inglês antes (o Klein e o Wan leem inglês).
 * @param {unknown} raw @param {((text: string, model: string) => Promise<string>) | null} english null: sem tradução e sem
 *   conferir o idioma (a conferência do quadro, que não gera nada)
 * @returns {Promise<import('./engine/director.mjs').FilmPlan>}
 */
async function filmPlan(raw, english) {
  const p = /** @type {any} */ (raw)
  if (!p || typeof p !== 'object' || !Array.isArray(p.shots)) throw new Error(tr('Invalid request.'))
  // toEnglish decide se precisa (e guarda a tradução): o texto do modelo, já em inglês, passa direto.
  const en = async (/** @type {unknown} */ t) => (english && typeof t === 'string' ? english(t.slice(0, 600), EDIT_TEMPLATE) : t)
  const studio = studioKind(p.studio)
  // A fala do Drama não passa pela tradução: é dita como foi escrita.
  const fixed = {
    ...p,
    ...(studio === 'ad' ? { product: await en(p.product) } : {}),
    look: await en(p.look),
    cast: await Promise.all((Array.isArray(p.cast) ? p.cast : []).map(async (/** @type {any} */ c) => ({ ...c, look: await en(c?.look), ...(c?.voice ? { voice: await en(c.voice) } : {}), ...(c?.traits && typeof c.traits === 'object' ? { traits: await englishTraits(c.traits, en) } : {}) }))),
    places: await Promise.all((Array.isArray(p.places) ? p.places : []).map(async (/** @type {any} */ c) => ({ ...c, look: await en(c?.look) }))),
    shots: await Promise.all(p.shots.map(async (/** @type {any} */ s) => ({ ...s, action: await en(s?.action), ...(s?.end ? { end: await en(s.end) } : {}), ...(s?.peak ? { peak: await en(s.peak) } : {}) }))),
  }
  // A soma não é conferida de novo: a pessoa pode ter mudado os segundos de cada plano.
  const read = readDirector(JSON.stringify(fixed), { seconds: 0, english: !!english, studio })
  if (!read.plan) throw new Error(tr('This shot list has a problem: {0}', (read.errors ?? [read.refused]).join(' ')))
  return read.plan
}
/** A ficha em inglês, campo a campo (o que já está em inglês passa direto pelo toEnglish). @param {any} traits @param {(t: unknown) => Promise<unknown>} en */
const englishTraits = async (traits, en) => Object.fromEntries(await Promise.all(TRAITS.filter(t => typeof traits[t] === 'string' && traits[t].trim()).map(async t => [t, await en(traits[t])])))

// Elementos do Studio: personagens e lugares salvos, com a folha, em data/elements.json.
const elementsFile = path.join(data, 'elements.json')
/** @returns {import('./engine/director.mjs').Element[]} */
function readElements() {
  try {
    const list = JSON.parse(readFileSync(elementsFile, 'utf8'))
    return Array.isArray(list) ? list.flatMap(e => readElement(e).element ?? []) : []
  } catch {
    return []
  }
}
action('frames:elements', { name: 'element.list', description: 'The saved characters and places of the Studio.', risk: 'read', ui: true, input: obj() }, () => readElements())
action(
  'frames:element-save',
  { name: 'element.save', description: 'Save a character or a place of a film to use it in other films.', risk: 'create', ui: true, args: ['...'], input: obj({ element: anyObject }, ['element']) },
  ({ element }) => {
    // Guardado como a pessoa escreveu: o filme que usar o elemento leva o texto ao inglês (filmPlan).
    const read = readElement(element)
    if (!read.element) throw new Error(tr('Invalid request.'))
    const next = { ...read.element, id: read.element.id || randomUUID().slice(0, 12) }
    if (next.sheet) next.sheet = filmEntry(next.sheet, 'image').file
    const list = readElements().filter(x => x.id !== next.id)
    if (list.length >= MAX_ELEMENTS) throw new Error(tr('You have {0} saved elements, the most there can be. Delete one first.', String(MAX_ELEMENTS)))
    writeWhole(elementsFile, JSON.stringify([next, ...list]))
    return next
  },
)
action('frames:element-delete', { name: 'element.delete', description: 'Delete a saved character or place (its picture stays in the history).', risk: 'destructive', ui: true, args: ['...'], input: obj({ id: str(40) }, ['id']) }, ({ id }) => {
  writeWhole(elementsFile, JSON.stringify(readElements().filter(x => x.id !== id)))
})

/** Um arquivo do Histórico (o nome vai ao motor, que lê da pasta de resultados). @param {unknown} file @param {'image' | 'video'} kind */
function filmEntry(file, kind) {
  const name = path.basename(String(file ?? ''))
  const e = readHistory().find(x => x.file === name)
  if (!e || (e.kind ?? 'image') !== kind || !existsSync(outputFile(name))) throw new Error(tr('This picture is no longer in the History.'))
  return e
}
/** O tamanho de verdade de um vídeo pronto (o primeiro plano pode ser da nuvem). @param {string} file */
const mp4Size = file => {
  const head = mp4Info(readFileSync(outputFile(file)))
  return head ? { width: head.width, height: head.height } : {}
}
const filmFormat = (/** @type {unknown} */ f) => /** @type {import('./engine/director.mjs').FilmFormat} */ (FILM_FORMATS.includes(/** @type {any} */ (f)) ? f : '9:16')

action(
  'frames:director-plan',
  {
    name: 'director.plan',
    description: 'Write a short film as a shot list with the local text model: characters, places and each shot (size, camera, action, seconds).',
    risk: 'read',
    ui: true,
    args: ['...'],
    input: obj({ idea: str(2000), format: oneOf(FILM_FORMATS), seconds: int(MIN_FILM, MAX_FILM), elements: list(anyObject, 6), studio: oneOf(STUDIO_KINDS), product: str(300), song: anyObject, tempo: oneOf(TEMPO_KEYS), set: anyObject, chat: bool }, ['idea']),
  },
  async ({ idea, format = '9:16', seconds = 15, elements = [], studio: asked, product, song, tempo = 'auto', set, chat = false }) => {
    const studio = studioKind(asked)
    await boot()
    const brain = await textBrain('director')
    if (!brain) throw new Error(tr('No local text model yet'))
    // Os elementos escolhidos com "@" vêm do arquivo, não da tela: só o id conta.
    const all = readElements()
    const saved = /** @type {any[]} */ (elements).map(e => all.find(x => x.id === e?.id)).filter(e => !!e)
    // Luta no Anime: as regras e o exemplo dela, e planos curtos quando a pessoa não escolheu o ritmo.
    const fight = studio === 'anime' && isFight(idea)
    if (fight && tempo === 'auto') tempo = 'fast'
    const system = directorSystem({ lang: REPLY_LANGS[getLang()] ?? 'English', studio, fight })
    const photo = studio === 'ad' ? productPhoto(product) : null
    if (studio === 'clip') soundSource(song)
    const eyes = photo ? await agentBrain(EYES) : null
    // Pedido pela conversa com o Cue: a chave é a do Agente, e o Parar dele cancela.
    const job = track(chat ? 'agent:script' : 'director:plan')
    try {
      // O produto é descrito olhando a foto: o modelo de texto do roteiro não a vê, e a descrição vai em todo quadro.
      let seen = ''
      if (photo && eyes?.sees) {
        const answer = await askBrain(eyes, productSystem, 'Describe the product in this photo.', { images: [{ file: photo.image, folder: 'input', mp: 1 }], max: 120, job })
        seen = readProduct(answer)
      }
      const about = photo ? `The product: ${seen || 'the one in the photo the person sent'}.` : studio === 'clip' ? songBrief(readHistory().find(e => e.kind === 'audio' && e.file === path.basename(String(song?.audioFile ?? '')))) : ''
      const ask = () => directorPrompt(String(idea), filmFormat(format), Number(seconds), saved, about, tempo)
      let prompt = ask()
      // Como o Carrossel: até 3 respostas, com os problemas da anterior de volta ao modelo (eval:director: 12 de 12 na 1ª ou 2ª).
      for (let tries = 1; ; tries++) {
        const answer = await askBrain(brain, system, prompt, { max: 3600, job })
        const read = readDirector(answer, { seconds: Number(seconds), studio, fight, ...(tries < 3 ? { spoken: SPOKEN[getLang()] } : { lenient: true }) })
        if (read.refused) throw new Error(tr('This film will not be made: {0}', read.refused))
        if (read.plan) {
          writeLog(`Director: plan with ${read.plan.shots.length} shots in ${tries} tries (${brain.label}).`)
          const tongue = SPOKEN[getLang()] ?? 'English'
          // Na conversa, a pessoa aprova o roteiro lendo estas linhas. Sem elas no idioma dela, o roteiro serve do mesmo jeito.
          if (chat && foreignStory(read.plan, tongue)) read.plan = withStory(await askBrain(brain, storySystem(tongue), storyPrompt(read.plan, tongue), { max: 700, job }), read.plan, tongue)
          return keepSaved({ ...read.plan, ...(Object.keys(readSet(set)).length ? { set: readSet(set) } : {}), ...(photo ? { product: seen || 'the product in the photo' } : {}) }, saved)
        }
        if (tries >= 3) {
          writeLog(`Director: no valid plan: ${(read.errors ?? []).join(' ')}`)
          throw new Error(tr('The text model could not write this film. Try saying it another way.'))
        }
        prompt = `${ask()}\nYour last answer had these problems, fix them: ${(read.errors ?? []).join(' ')}`
      }
    } catch (err) {
      if (job.signal.aborted) throw new Error(tr('Canceled.'))
      throw err
    } finally {
      job.done()
    }
  },
)

createAction(
  'frames:director-still',
  {
    name: 'director.still',
    description: "Make one picture of a film with FLUX.2 Klein: a character sheet or a place (id), or the first frame of a shot (shot), with the character sheets and the place picture as references. from: the previous shot's video, whose last frame starts this shot. end: the last picture of the shot (anime), from the sheets.",
    risk: 'create',
    ui: true,
    args: ['...'],
    input: obj(
      { film: str(40), plan: anyObject, format: oneOf(FILM_FORMATS), id: str(20), shot: int(0, MAX_SHOTS - 1), sheets: anyObject, from: str(300), end: bool, product: str(300), seed: int(0, 2 ** 32 - 1) },
      ['film', 'plan'],
    ),
  },
  async (input, { job: { run, english } }) => {
    await requireKlein(tr('Download FLUX.2 Klein first: it makes the cast and the storyboard.'))
    const plan = await filmPlan(input.plan, english)
    const format = filmFormat(input?.format)
    const [w, h] = filmSize(format)
    const seed = seedOf(input?.seed)
    const n = Number.isInteger(input?.shot) ? Number(input.shot) : -1
    const shot = plan.shots[n]
    const member = [...plan.cast, ...plan.places].find(m => m.id === input?.id)
    if (!shot && !member) throw new Error(tr('Invalid request.'))
    /** @type {Record<string, unknown>} */
    let graph
    let [width, height] = [w, h]
    let prompt = ''
    let model = EDIT_MODEL
    const last = input?.end === true
    if (last && !(shot && endShot(plan, shot).action)) throw new Error(tr('Invalid request.'))
    if (shot && input?.from) {
      // O plano anterior continua neste: o primeiro quadro é o último dele (mesma luz e posição).
      const prev = filmEntry(input.from, 'video')
      graph = lastFramePrompt(prev.file)
      prompt = shot.action
    } else if (shot) {
      const sheets = /** @type {Record<string, unknown>} */ (input?.sheets && typeof input.sheets === 'object' ? input.sheets : {})
      /** @type {{ image: string, width: number, height: number, kind: import('./engine/reference.mjs').RefKind, crop?: import('./engine/reference.mjs').Crop }[]} */
      const refs = []
      // No Anime o lugar vai só escrito quando há gente: a imagem dele de referência prendia a câmera de frente (2026-12-23).
      const drawn = plan.studio === 'anime' && shot.cast.some(id => sheets[id])
      for (const id of [...(last ? endCast(plan, shot).map(c => c.id) : shot.cast), ...(drawn ? [] : [shot.place])]) {
        if (!sheets[id]) continue
        const e = filmEntry(sheets[id], 'image')
        const crop = id === shot.place ? placeCrop(plan, n, e) : null
        refs.push({ image: `${e.file} [output]`, width: e.width, height: e.height, kind: /** @type {'style' | 'character'} */ (id === shot.place ? 'style' : 'character'), ...(crop ? { crop } : {}) })
      }
      const withSheets = shot.cast.some(id => sheets[id])
      // O produto vem antes do lugar: com dois personagens não sobra espaço (3 referências), e quem sai é o lugar, que vai escrito.
      const photo = shot.product && input?.product ? productPhoto(input.product) : null
      if (photo) refs.splice(refs.filter(r => r.kind === 'character').length, 0, { ...photo, kind: /** @type {'product'} */ ('product') })
      prompt = last ? endText(plan, shot, withSheets) : frameText(plan, shot, withSheets, !!photo)
      graph = withFramesCrop(stillPrompt({ text: prompt, encoder: (await editFiles()).encoder, seed, width: w, height: h, refs: refs.slice(0, 3) }), await framesNodesNow())
      const finish = await finishFiles(plan)
      if (finish) {
        graph = finishStill(/** @type {any} */ (graph), { text: polishText(plan, shot, last), ...finish })
        model = `${EDIT_MODEL} + Z-Image Turbo`
      }
    } else {
      const isCast = plan.cast.includes(/** @type {any} */ (member))
      prompt = isCast ? castText(/** @type {any} */ (member), plan.look, plan.studio) : placeText(/** @type {any} */ (member), plan.look, plan.set)
      ;[width, height] = isCast ? SHEET_SIZE : [w, h]
      graph = stillPrompt({ text: prompt, encoder: (await editFiles()).encoder, seed, width, height, refs: [] })
    }
    const { outputs, seconds } = await run(graph)
    const file = outputs.find(o => o.type === 'output' && !o.subfolder)
    if (!file) throw new Error(tr('The engine finished without returning an image.'))
    /** @type {Entry} */
    const entry = { file: file.filename, prompt, seed, steps: input?.from ? 0 : EDIT_STEPS, cfg: 0, model: input?.from ? 'Wan 2.2 5B' : model, width, height, seconds, at: Date.now(), graph, engine: engineNow(), director: String(input.film).slice(0, 40), ...(shot ? { shot: n } : {}) }
    addHistory([entry])
    return entry
  },
)

// Uma peça do filme mudada em palavras (filmchange.mjs): o modelo do roteiro diz que campos mudam, e a tela aplica e refaz só o que depende
// deles. Pedido vago: { ask }. Nada é gerado aqui.
action(
  'frames:director-change',
  {
    name: 'director.change',
    description: 'Read a change the person asked in words for one shot, character or place of a film: which fields change, and to what.',
    risk: 'read',
    ui: true,
    args: ['...'],
    input: obj({ plan: anyObject, piece: anyObject, words: str(600) }, ['plan', 'piece', 'words']),
  },
  async ({ plan: raw, piece, words }) => {
    await boot()
    const brain = await textBrain('director')
    if (!brain) throw new Error(tr('No local text model yet'))
    const plan = await filmPlan(raw, null)
    const at = piece?.kind === 'shot' ? { kind: /** @type {const} */ ('shot'), shot: Number(piece.shot) } : { kind: piece?.kind === 'places' ? /** @type {const} */ ('places') : /** @type {const} */ ('cast'), id: String(piece?.id ?? '') }
    if (at.kind === 'shot' ? !plan.shots[at.shot] : !plan[at.kind].some(m => m.id === at.id)) throw new Error(tr('Invalid request.'))
    const lang = SPOKEN[getLang()] ?? 'English'
    // A chave é a do Agente: o Parar dele cancela.
    const job = track('agent:change')
    try {
      let prompt = changePrompt(plan, at, String(words))
      for (let tries = 1; ; tries++) {
        const read = readChange(await askBrain(brain, changeSystem({ lang, plan, piece: at }), prompt, { max: 500, job }), plan, at, lang, String(words))
        if (!read.errors) {
          writeLog(`Director: change read in ${tries} tries (${read.ask ? 'asked back' : Object.keys(/** @type {any} */ (read).shot ?? /** @type {any} */ (read).member ?? {}).join(', ')}, ${brain.label}).`)
          return read
        }
        if (tries >= 3) throw new Error(tr('I could not work out this change. Try saying it another way.'))
        prompt = `${changePrompt(plan, at, String(words))}\nYour last answer had these problems, fix them: ${read.errors.join(' ')}`
      }
    } catch (err) {
      if (job.signal.aborted) throw new Error(tr('Canceled.'))
      throw err
    } finally {
      job.done()
    }
  },
)

// O que cada plano precisa mostrar para a cena ser possível (sense.mjs): perguntado antes de desenhar, com o roteiro como está agora.
// Sem modelo ou sem resposta que sirva: null, e o filme segue sem a lista.
action(
  'frames:director-sense',
  { name: 'director.sense', description: 'What each shot of a film must show to be physically possible (breathing gear under water, a driver in a moving car), asked to the local text model.', risk: 'read', ui: true, args: ['...'], input: obj({ plan: anyObject }, ['plan']) },
  async ({ plan: raw }) => {
    await boot()
    const brain = await textBrain('director')
    if (!brain) return null
    const plan = await filmPlan(raw, null)
    const job = track(`director:sense:${randomUUID()}`)
    try {
      const needs = readSense(await askBrain(brain, senseSystem, sensePrompt(plan), { max: 900, job }), plan)
      writeLog(`Director: ${needs ? `${needs.filter(n => n.length).length} of ${needs.length} shots need something in sight` : 'the list of what each shot needs was unread'} (${brain.label}).`)
      return needs
    } catch (err) {
      if (job.signal.aborted) throw new Error(tr('Canceled.'))
      throw err
    } finally {
      job.done()
    }
  },
)

// Conferência do plano: o modelo que vê compara o primeiro quadro com a folha de cada personagem e com a imagem do lugar, ou (clip)
// o último quadro do vídeo com a imagem do lugar: o Wan levava a pessoa a outro lugar no meio do plano. Sem modelo que vê ou sem
// nada para comparar: null. Reprovado: { ok: false, why, place } (place: o que reprovou foi o lugar).
action(
  'frames:director-check',
  {
    name: 'director.check',
    description: "Check with the local vision model whether the first frame of a shot shows the right characters (against their sheets) and one right product (against its photo) in the right place (against the place picture), or (clip) whether the shot's video still ends in that place with its people in it.",
    risk: 'read',
    ui: true,
    args: ['...'],
    input: obj({ plan: anyObject, shot: int(0, MAX_SHOTS - 1), frame: str(300), clip: str(300), end: bool, sheets: anyObject, product: str(300) }, ['plan', 'shot']),
  },
  async input => {
    await boot()
    if (!engine) return null
    // Gente, personagem e lugar: o modelo que melhor vê os quadros do Studio. Produto e quem sai de cena foram medidos com o de sempre.
    const { sharp, usual } = studioEyes(await options(engine.url, 'CLIPLoader', 'clip_name'), visionRam())
    if (!sharp) return null
    const plan = await filmPlan(input.plan, null)
    const n = Number(input.shot)
    // end: o quadro é o desenho do fim do plano, conferido com o texto dele.
    const shot = input?.end === true && plan.shots[n]?.end ? endShot(plan, plan.shots[n]) : plan.shots[n]
    if (!shot || !!input?.frame === !!input?.clip) throw new Error(tr('Invalid request.'))
    const sheets = /** @type {Record<string, unknown>} */ (input?.sheets && typeof input.sheets === 'object' ? input.sheets : {})
    const cast = input?.clip ? [] : shot.cast.filter(id => sheets[id])
    const place = plan.places.find(p => p.id === shot.place && sheets[p.id])
    // O que é olhado: o quadro, ou o último quadro do vídeo (o mesmo que o plano seguinte usa quando continua).
    const clip = input?.clip ? filmEntry(input.clip, 'video') : null
    const seen = clip ? { file: clip.file, frame: LAST_FRAME, mp: 0.5 } : { file: filmEntry(input.frame, 'image').file, mp: 0.5 }
    const photo = usual && !clip && shot.product && input?.product ? productPhoto(input.product) : null
    const gone = usual && !!clip && mustStay(plan, shot)
    const needs = clip ? [] : input?.end === true ? (shot.needs ?? []).filter(x => shot.cast.some(id => x.startsWith(plan.cast.find(c => c.id === id)?.name ?? '\0'))) : (shot.needs ?? [])
    if (!cast.length && !place && !photo && !gone && !needs.length && (clip || !(shot.cast.length || nobodyIn(shot, plan)))) return null
    let faults = 0
    /** @type {import('./engine/director.mjs').Flaw[]} */
    let flaws = []
    const job = track(`director:check:${randomUUID()}`)
    try {
      /** @type {{ ok: boolean, why: string, place?: boolean, product?: boolean, gone?: boolean, sense?: boolean } | null} */
      let read = null
      if (!clip && (shot.cast.length || nobodyIn(shot, plan))) {
        flaws = readFlawsCheck(await askBrain(sharp, checkFlawsSystem, checkFlawsPrompt, { images: [{ ...seen, mp: 1 }], max: 120, job }), plan, shot) ?? []
        faults += flaws.length
        read = { ok: !flaws.length, why: '' }
      }
      // Falta o que torna a cena possível (o motorista, a máscara): vem antes das outras, é o erro que mais se vê.
      if (needs.length) {
        const missing = readSenseCheck(await askBrain(sharp, checkSenseSystem, checkSensePrompt(needs), { images: [{ ...seen, mp: 1 }], max: 160, job }), needs)
        if (missing?.length) faults += missing.length
        if (missing && read?.ok !== false) read = missing.length ? { ok: false, why: missing.join('; ').slice(0, 160), sense: true } : (read ?? { ok: true, why: '' })
      }
      if (usual && gone) {
        const look = async (/** @type {number} */ frame) => readStaysCheck(await askBrain(usual, checkStaysSystem, checkStaysPrompt, { images: [{ ...seen, frame }], max: 80, job }))
        const there = await look(LAST_FRAME)
        // Close de uma mão já começa sem rosto: só conta como saída quem estava no primeiro quadro.
        if (there?.ok) read = there
        else if (there && (await look(0))?.ok) read = { ...there, gone: true }
      }
      if (usual && photo) {
        const item = readProductCheck(await askBrain(usual, checkProductSystem, checkProductPrompt, { images: [{ file: photo.image, folder: 'input', mp: 0.5 }, seen], max: 120, job }))
        if (item && !item.ok) faults++
        if (item && read?.ok !== false) read = item.ok ? item : { ...item, product: true }
      }
      // Num quadro, tudo é conferido mesmo depois do primeiro erro: entre os desenhos reprovados fica o que errou menos.
      if (cast.length) {
        const images = [...cast.map(id => ({ file: filmEntry(sheets[id], 'image').file, mp: 0.5 })), seen]
        const who = readShotCheck(await askBrain(sharp, checkShotSystem, checkShotPrompt(plan, { ...shot, cast }), { images, max: 240, job }), shot.size)
        if (who && !who.ok) faults++
        if (who && read?.ok !== false) read = who
      }
      if (place && (!clip || read?.ok !== false)) {
        const where = readPlaceCheck(await askBrain(sharp, checkPlaceSystem, checkPlacePrompt(place), { images: [{ file: filmEntry(sheets[place.id], 'image').file, mp: 0.5 }, seen], max: 120, job }))
        if (where && !where.ok) faults++
        if (where && read?.ok !== false) read = where.ok ? (read ?? where) : { ...where, place: true }
      }
      writeLog(`Director: shot ${n + 1} ${clip ? 'video' : 'frame'} checked: ${read ? (read.ok ? 'ok' : `off (${flaws.length ? `${flaws.join(', ')}` : ''}${read.place ? 'place: ' : read.product ? 'product: ' : read.gone ? 'nobody at the end: ' : read.sense ? 'missing: ' : ''}${read.why})`) : 'unread'} (${sharp.label}).`)
      return read && { ...read, faults, flaws }
    } catch (err) {
      if (job.signal.aborted) throw new Error(tr('Canceled.'))
      throw err
    } finally {
      job.done()
    }
  },
)

/**
 * O plano com som, no LTX-2.3: no Drama ele faz a voz, a boca e o som do lugar; no Clipe recebe o trecho dele da música.
 * @param {any} input @param {import('./engine/director.mjs').FilmPlan} plan @param {any} run
 */
async function soundShot(input, plan, run) {
  const kind = studioKind(plan.studio)
  const info = await toolInfo(filmTemplate(kind))
  if (!info) throw new Error(tr('The video workflow did not come with the installed engine.'))
  if (info.missing) throw new Error(tr('Download the video model first (LTX-2.3).'))
  const n = Number(input.shot)
  const shot = plan.shots[n]
  if (!shot) throw new Error(tr('Invalid request.'))
  const frame = filmEntry(input.frame, 'image')
  const format = filmFormat(input?.format)
  const seed = seedOf(input?.seed)
  const text = soundText(plan, shot, getLang())
  const image = `${frame.file} [output]`
  if (shot.line && lineSeconds(shot.line.text) > studioOf(kind).max) throw new Error(tr('This line does not fit in {0} seconds. Shorten it.', studioOf(kind).max))
  let duration = shot.seconds
  /** @type {{ prompt: Record<string, any>, width: number, height: number }} */
  let built
  if (kind === 'clip') {
    const audio = soundSource(input.song)
    built = speakPrompt(readTemplate(SPEAK_TEMPLATE), await knownNodes(), { prompt: text, image, audio, start: songAt(plan.shots, n, Number(input.song?.start) || 0), seconds: shot.seconds, format, quality: 'full', seed, exact: true })
  } else {
    const spec = appSpec(readTemplate(CAROUSEL_VIDEO), await knownNodes())
    const picture = spec.controls.find(c => c.kind === 'image')
    if (!picture) throw new Error(tr("The engine's video workflow changed and no longer opens: {0}", 'image'))
    const made = appPrompt(spec, { text, images: { [picture.id]: image }, format, seconds: shot.seconds, seed })
    // O fluxo pronto grava numa subpasta; o Histórico lê a pasta de resultados.
    for (const node of Object.values(made.prompt)) if (node.class_type === 'SaveVideo') node.inputs.filename_prefix = 'Frames_drama'
    const [width, height] = made.size ?? filmSize(format)
    built = { prompt: made.prompt, width, height }
    // O fluxo da fala faz 25 quadros por segundo e só pares de 8 mais 1: a duração guardada é a do arquivo.
    duration = (8 * Math.floor((shot.seconds * 25) / 8) + 1) / 25
  }
  const { outputs, seconds } = await run(built.prompt)
  const video = outputs.find((/** @type {any} */ o) => o.type === 'output' && !o.subfolder && isVideoFile(o.filename))
  if (!video) throw new Error(tr('The engine finished without returning the video.'))
  /** @type {Entry} */
  const entry = { kind: 'video', file: video.filename, prompt: text, seed, steps: 0, cfg: 0, width: built.width, height: built.height, duration, model: 'LTX-2.3', seconds, at: Date.now(), graph: built.prompt, engine: engineNow(), startImage: `${frame.file}`, director: String(input.film).slice(0, 40), shot: n }
  addHistory([entry])
  return entry
}

/**
 * O plano do Anime na câmera boa (camera.mjs). Num golpe, antes sai o desenho do instante anterior, feito sobre o quadro do storyboard,
 * que é o contato; ele só serve de começo do vídeo, e não fica.
 * @param {any} input @param {import('./engine/director.mjs').FilmPlan} plan @param {CreateJob['run']} run
 */
async function cameraShot(input, plan, run) {
  const n = Number(input.shot)
  const shot = plan.shots[n]
  if (!shot) throw new Error(tr('Invalid request.'))
  const frame = filmEntry(input.frame, 'image')
  const format = filmFormat(input?.format)
  const seed = seedOf(input?.seed)
  const image = `${frame.file} [output]`
  const blow = isBlow(plan, n) && !(await editInfo())?.missing
  let before = ''
  let drawn = 0
  try {
    if (blow) {
      const [width, height] = filmSize(format)
      const still = stillPrompt({ text: beforeText(plan, shot), encoder: (await editFiles()).encoder, seed, width, height, refs: [{ image, width: frame.width, height: frame.height, kind: 'character' }] })
      const made = await run(withFramesCrop(still, await framesNodesNow()))
      before = made.outputs.find(o => o.type === 'output' && !o.subfolder)?.filename ?? ''
      if (!before) throw new Error(tr('The engine finished without returning an image.'))
      drawn = made.seconds
    }
    // O desenho do fim que a pessoa apagou não impede o plano: ele é filmado sem.
    const ending = input?.end ? path.basename(String(input.end)) : ''
    const last = ending && readHistory().some(e => e.file === ending) && existsSync(outputFile(ending)) ? `${ending} [output]` : ''
    const texts = before ? blowTexts(plan, shot) : [cameraText(plan, shot)]
    const built = cameraPrompt({ frame: image, ...(last ? { end: last } : {}), ...(before ? { before: `${before} [output]` } : {}), texts, avoid: DRIFT_NEGATIVE, format, seconds: shot.seconds, seed })
    const { outputs, seconds } = await run(built.prompt)
    const video = outputs.find(o => o.type === 'output' && !o.subfolder && isVideoFile(o.filename))
    if (!video) throw new Error(tr('The engine finished without returning the video.'))
    /** @type {Entry} */
    const entry = { kind: 'video', file: video.filename, prompt: texts.join(' '), seed, steps: 10, cfg: 3.5, width: built.width, height: built.height, duration: built.seconds, model: CAMERA_LABEL, seconds: seconds + drawn, at: Date.now(), graph: built.prompt, engine: engineNow(), startImage: `${frame.file}`, director: String(input.film).slice(0, 40), shot: n, ...(built.contact ? { contact: built.contact } : {}) }
    addHistory([entry])
    return entry
  } finally {
    if (before) rmSync(outputFile(before), { force: true })
  }
}

/** O plano do Cinema e do Anúncio na câmera boa (cinema.mjs). @param {any} input @param {import('./engine/director.mjs').FilmPlan} plan @param {CreateJob['run']} run */
async function cinemaShot(input, plan, run) {
  const n = Number(input.shot)
  const shot = plan.shots[n]
  if (!shot) throw new Error(tr('Invalid request.'))
  const frame = filmEntry(input.frame, 'image')
  const seed = seedOf(input?.seed)
  const caption = cinemaCaption(plan, shot)
  const built = cinemaPrompt({ frame: `${frame.file} [output]`, caption, format: filmFormat(input?.format), seconds: shot.seconds, seed })
  const { outputs, seconds } = await run(built.prompt)
  const video = outputs.find(o => o.type === 'output' && !o.subfolder && isVideoFile(o.filename))
  if (!video) throw new Error(tr('The engine finished without returning the video.'))
  /** @type {Entry} */
  const entry = { kind: 'video', file: video.filename, prompt: motionText(plan, shot), seed, steps: 8, cfg: 1, width: built.width, height: built.height, duration: built.seconds, model: CINEMA_LABEL, seconds, at: Date.now(), graph: built.prompt, engine: engineNow(), startImage: `${frame.file}`, director: String(input.film).slice(0, 40), shot: n }
  addHistory([entry])
  return entry
}

/** O que falta baixar para filmar num studio. */
action('frames:director-needs', { name: 'director.needs', description: 'Whether the video model of a studio is installed, and its size.', risk: 'read', ui: true, args: ['...'], input: obj({ studio: oneOf(STUDIO_KINDS) }, ['studio']) }, async ({ studio }) => {
  const info = await toolInfo(filmTemplate(studioKind(studio)))
  // Nos PCs em que ela cabe há uma câmera melhor; com a comum já no PC, ela é um convite, e não uma falta.
  const camera = await cameraInfo(studioKind(studio))
  if (!camera?.fits) return info
  return { template: camera.name, size: camera.size, missing: camera.missing, better: !!info && !info.missing }
})

createAction(
  'frames:director-clip',
  {
    name: 'director.clip',
    description: 'Turn the first frame of a shot into its video: FastPAN2 or Wan 2.2 14B (anime) without sound when they are installed and fit the card, else Wan 2.2 5B; LTX-2.3 with the line spoken (short drama) or with its part of the song (music clip).',
    risk: 'create',
    ui: true,
    args: ['...'],
    input: obj({ film: str(40), plan: anyObject, format: oneOf(FILM_FORMATS), shot: int(0, MAX_SHOTS - 1), frame: str(300), end: str(300), song: anyObject, seed: int(0, 2 ** 32 - 1) }, ['film', 'plan', 'shot', 'frame']),
  },
  async (input, { job: { run, english } }) => {
    await boot()
    if (!engine) throw new Error(tr('The engine is not running.'))
    const plan = await filmPlan(input.plan, english)
    const { film } = studioOf(plan.studio)
    if (film !== 'wan') return soundShot(input, plan, run)
    const camera = await cameraInfo(studioKind(plan.studio))
    if (camera?.fits && !camera.missing) return plan.studio === 'anime' ? cameraShot(input, plan, run) : cinemaShot(input, plan, run)
    const t = (await loadTemplates()).find(x => x.name === VIDEO_TEMPLATE)
    if (!t) throw new Error(tr('The video workflow did not come with the installed engine.'))
    const have = await installed(t.models.map(m => m.directory))
    if (t.models.some(m => !have.get(m.directory)?.has(m.name))) throw new Error(tr('Download the video model first (Wan 2.2 5B).'))
    const n = Number(input.shot)
    const shot = plan.shots[n]
    if (!shot) throw new Error(tr('Invalid request.'))
    const frame = filmEntry(input.frame, 'image')
    const seed = seedOf(input?.seed)
    const template = JSON.parse(readFileSync(path.join(templatesDir(), `${t.name}.json`), 'utf8'))
    const text = motionText(plan, shot)
    const built = videoPrompt(template, await knownNodes(), { prompt: text, avoid: DRIFT_NEGATIVE, format: filmFormat(input?.format), quality: 'full', seconds: shot.seconds, seed, image: `${frame.file} [output]` })
    built.prompt = swapFiles(built.prompt, swapsNow(VIDEO_TEMPLATE))
    const { outputs, seconds } = await run(built.prompt)
    const video = outputs.find(o => o.type === 'output' && !o.subfolder && isVideoFile(o.filename))
    if (!video) throw new Error(tr('The engine finished without returning the video.'))
    const ks = built.prompt[built.samplerId].inputs
    /** @type {Entry} */
    const entry = { kind: 'video', file: video.filename, prompt: text, seed, steps: Number(ks.steps), cfg: Number(ks.cfg), width: built.width, height: built.height, duration: built.seconds, model: 'Wan 2.2 5B', seconds, at: Date.now(), graph: built.prompt, engine: engineNow(), startImage: `${frame.file}`, director: String(input.film).slice(0, 40), shot: n }
    addHistory([entry])
    return entry
  },
)

// O plano filmado por um modelo pago, na conta da pessoa (cloud.mjs): o quadro do storyboard vai junto, redesenhado em JPEG pela tela. O
// clique que confirma o preço é da tela; aqui o pedido sai uma vez, e o vídeo chega depois pelo Histórico com o número (order).
action(
  'frames:director-cloud',
  {
    name: 'director.cloud',
    description: 'Film a shot with a paid video model, on the account of the person.',
    risk: 'create',
    ui: true,
    args: ['...'],
    input: obj({ film: str(40), plan: anyObject, format: oneOf(FILM_FORMATS), shot: int(0, MAX_SHOTS - 1), order: str(60), sheets: anyObject, product: str(300), pictures: list(bytes, 4), cost: num(0, 1000) }, ['film', 'plan', 'shot', 'order', 'pictures', 'cost']),
  },
  async input => {
    if (!cloud().state().connected) throw new Error(tr('Connect your OpenRouter account first.'))
    if (!Array.isArray(input.pictures) || !input.pictures.every(cleanPicture)) throw new Error(tr('Use a PNG, JPG or WEBP image.'))
    await boot()
    const n = Number(input.shot)
    const job = track(`director:cloud:${input.order}`)
    const plan = await filmPlan(input.plan, (text, model) => toEnglish(text, model, {}, { signal: job.signal, queued: job.queued, started: () => {} })).finally(job.done)
    const shot = plan.shots[n]
    if (!shot?.by || filmsHere(plan, shot)) throw new Error(tr('Invalid request.'))
    const format = filmFormat(input.format)
    const m = filmCameras(await cloud().models(), format).find(x => x.id === shot.by)
    if (!m) throw new Error(tr('That model is no longer offered.'))
    const have = { sheets: /** @type {Record<string, unknown>} */ (input.sheets ?? {}), product: input.product }
    const wanted = shotPictures(m, shot, have)
    if (wanted.length !== input.pictures.length) throw new Error(tr('Invalid request.'))
    // O preço que a pessoa aceitou é o teto: se a lista mudou desde então, nada sai.
    const cost = shotCost(m, shot, have)
    if (cost === null || cost > Number(input.cost) + 0.0005) throw new Error(tr('The price of this model changed. Look at the new price and film again.'))
    const seconds = cloudSeconds(m, shot.seconds)
    const prompt = cloudText(plan, shot, m, wanted, getLang())
    const body = videoBody(m, { prompt, ratio: format, size: cloudSize(m), seconds, ...(m.first ? { first: input.pictures[0] } : { pictures: input.pictures }) })
    await cloud().video(String(input.order), body, { prompt, model: m.id, name: m.name, seconds, ratio: format, size: cloudSize(m), film: String(input.film).slice(0, 40), shot: n, order: String(input.order) })
  },
)
/** O que aconteceu com cada pedido pago de um filme: sendo feito, pronto (no Histórico) ou perdido. */
action('frames:director-orders', { name: 'director.orders', description: 'What happened to the paid videos a film is waiting for.', risk: 'read', ui: true, args: ['orders'], input: obj({ orders: list(str(60), MAX_SHOTS) }, ['orders']) }, async ({ orders }) => {
  // O trabalho antes do Histórico: o vídeo entra no Histórico e só depois sai da lista, então nunca falta nos dois.
  const jobs = cloud().state().jobs
  const entries = readHistory()
  return Object.fromEntries(
    /** @type {string[]} */ (orders).map(o => {
      const e = entries.find(x => x.order === o && existsSync(outputFile(x.file)))
      if (e) return [o, { state: 'ready', file: e.file }]
      const job = jobs.find(j => j.order === o || j.id === o)
      return [o, job ? { state: 'making', pct: job.pct, paused: job.paused } : { state: 'lost' }]
    }),
  )
})

/**
 * O filme montado com os cortes do studio (montage.mjs).
 * @param {any} input a entrada de director.film @param {Entry[]} clips @param {string | undefined} audio a trilha, como o LoadAudio lê
 * @param {CreateJob['run']} run @param {AbortSignal} signal
 */
async function editFilm(input, clips, audio, run, signal) {
  const plan = await filmPlan({ ...input.cut.plan, studio: input.studio }, null)
  if (plan.shots.length !== clips.length) throw new Error(tr('Invalid request.'))
  const files = clips.map(e => e.file)
  let text = ''
  await run(measurePrompt(files), { onOutputs: o => (text = String(o.out?.text?.[0] ?? '')) })
  const measured = readFacts(text, files.length)
  if (!measured) throw new Error(tr('The engine finished without returning the video.'))
  // Golpe filmado na câmera do Anime: o quadro do contato se sabe, não se adivinha pelo movimento.
  const facts = measured.map((f, i) => (Number.isInteger(clips[i].contact) && Number(clips[i].contact) < f.frames - 1 ? { ...f, contact: Number(clips[i].contact) } : f))
  /** @type {{ shot: number, text: string, png: Uint8Array }[]} */
  const captions = input.cut.captions ?? []
  const wanted = Math.max(0, Number(input.song?.start) || 0)
  const whole = Number(input.song?.length) || 0
  const edit = cutFilm(plan, facts, {
    calm: !!input.cut.calm,
    captions,
    seed: files.reduce((n, f) => (n * 31 + [...f].reduce((a, c) => a + c.charCodeAt(0), 0)) >>> 0, 7),
    // O começo recua até a música dar para o filme inteiro, como na montagem simples.
    music: audio ? seconds => (whole ? Math.min(wanted, Math.max(0, whole - seconds)) : wanted) : null,
  })
  /** @type {string[]} */
  const layers = []
  try {
    for (const c of captions) layers.push(await uploadImage(c.png, 'frames_legenda', 5))
    if (signal.aborted) throw new Error(tr('Generation canceled.'))
    const { outputs, seconds } = await run(cutPrompt(files, edit, layers, audio))
    const video = outputs.find(o => o.type === 'output' && !o.subfolder && isVideoFile(o.filename))
    if (!video) throw new Error(tr('The engine finished without returning the video.'))
    /** @type {Entry} */
    const entry = { kind: 'video', file: video.filename, prompt: String(input.title ?? '').slice(0, 80) || tr('Film'), seed: 0, steps: 0, cfg: 0, width: edit.width, height: edit.height, duration: Math.round(editSeconds(edit) * 10) / 10, model: [...new Set(clips.map(e => e.model))].join(' + '), seconds, at: Date.now(), engine: engineNow(), director: String(input.film).slice(0, 40), cuts: cutsIn(edit) }
    addHistory([entry])
    return entry
  } finally {
    for (const l of layers) rmSync(path.join(inputDir, path.basename(l)), { force: true })
  }
}

createAction(
  'frames:director-film',
  {
    name: 'director.film',
    description: 'Make one video out of the shots of a film, in order, with an optional song as the soundtrack. cut: edit it (Anime and Short drama); without it, the shots are joined as they are.',
    risk: 'create',
    ui: true,
    args: ['...'],
    input: obj({ film: str(40), title: str(80), clips: list(str(300), MAX_SHOTS), studio: oneOf(STUDIO_KINDS), song: anyObject, cut: obj({ plan: anyObject, calm: bool, captions: list(obj({ shot: int(0, MAX_SHOTS - 1), text: str(120), png: bytes }, ['shot', 'text', 'png']), 80) }, ['plan']) }, ['film', 'clips']),
  },
  async (input, { job: { run, signal } }) => {
    const clips = (Array.isArray(input?.clips) ? input.clips : []).map((/** @type {unknown} */ f) => filmEntry(f, 'video'))
    if (clips.length < 2) throw new Error(tr('Invalid request.'))
    const kind = studioKind(input?.studio)
    const length = clips.reduce((/** @type {number} */ s, /** @type {Entry} */ e) => s + (Number(e.duration) || 0), 0)
    // O filme pode ter crescido depois da escolha: o começo recua até a música dar para ele inteiro. No Clipe não: cada boca já foi
    // feita com o trecho dela, contado do começo escolhido.
    const latest = kind !== 'clip' && Number(input?.song?.length) > 0 ? Math.max(0, Number(input.song.length) - length) : Infinity
    const song = input?.song ? { audio: soundSource(input.song), start: Math.min(latest, Math.max(0, Number(input.song.start) || 0)), seconds: length, voices: kind === 'drama' } : undefined
    // Planos da nuvem vêm noutro tamanho, e com som onde os do PC são mudos: o cabeçalho de cada arquivo diz, e só o que difere é refeito.
    const facts = clips.map((/** @type {Entry} */ e) => {
      const head = mp4Info(readFileSync(outputFile(e.file)))
      return { file: e.file, width: head?.width ?? e.width, height: head?.height ?? e.height, duration: head?.seconds || Number(e.duration) || 0, audio: !!head?.audio, cloud: e.tool === 'cloud' }
    })
    // A montagem (montage.mjs): o motor mede os planos, o app decide os cortes e o motor monta. Motor sem os nós (o ComfyUI de reserva,
    // um Frames Engine antigo): os planos são juntados, e a entrada sem `cuts` diz isso à tela.
    if (input?.cut && hasMontage(kind)) {
      await boot()
      if (canEdit(await framesNodesNow())) return await editFilm(input, clips, song?.audio, run, signal)
    }
    // Um filme começado com uma câmera e terminado com outra também tem tamanhos diferentes.
    const mixed = facts.some((/** @type {{ cloud: boolean, width: number, height: number }} */ f) => f.cloud || f.width !== facts[0].width || f.height !== facts[0].height)
    const { outputs, seconds } = await run(joinPrompt(mixed ? fitClips(facts) : facts.map((/** @type {{ file: string }} */ f) => f.file), song))
    const video = outputs.find(o => o.type === 'output' && !o.subfolder && isVideoFile(o.filename))
    if (!video) throw new Error(tr('The engine finished without returning the video.'))
    // O tempo do arquivo, não o pedido: cada vídeo do Wan traz um quadro a mais.
    const duration = Math.round(facts.reduce((/** @type {number} */ n, /** @type {{ duration: number }} */ f) => n + f.duration, 0) * 10) / 10
    /** @type {Entry} */
    const entry = { kind: 'video', file: video.filename, prompt: String(input?.title ?? '').slice(0, 80) || tr('Film'), seed: 0, steps: 0, cfg: 0, width: clips[0].width, height: clips[0].height, duration, ...(mp4Size(video.filename)), model: [...new Set(clips.map((/** @type {Entry} */ e) => e.model))].join(' + '), seconds, at: Date.now(), engine: engineNow(), director: String(input.film).slice(0, 40) }
    addHistory([entry])
    return entry
  },
)

action('frames:films', { name: 'director.list', description: 'The saved films, newest first.', risk: 'read', ui: true, input: obj() }, () => {
  if (!existsSync(filmsDir)) return []
  return readdirSync(filmsDir)
    .filter(f => f.endsWith('.json'))
    .flatMap(f => {
      try {
        return [JSON.parse(readFileSync(path.join(filmsDir, f), 'utf8'))]
      } catch {
        return []
      }
    })
    .sort((a, b) => (Number(b?.at) || 0) - (Number(a?.at) || 0))
})
action('frames:film-save', { name: 'director.save', description: 'Save a film document.', risk: 'create', ui: true, args: ['...'], input: obj({ doc: anyObject }, ['doc']) }, ({ doc }) => {
  const json = JSON.stringify({ ...doc, at: Date.now() })
  if (!doc?.id || json.length > 200_000) throw new Error(tr('Invalid request.'))
  mkdirSync(filmsDir, { recursive: true })
  writeWhole(filmFile(doc.id), json)
})
action('frames:film-delete', { name: 'director.delete', description: 'Delete a film document (its pictures and videos stay in the history).', risk: 'destructive', ui: true, args: ['...'], input: obj({ id: str(40) }, ['id']) }, ({ id }) => {
  rmSync(filmFile(id), { force: true })
})

// O kit da marca (cores, tipografia e logo), o mesmo para todo carrossel, em data/carousel-brand.json. O logo vai junto como
// data URL (PNG, JPEG ou WebP, até 1 MB): a tela desenha sem pedir arquivo nenhum.
const brandFile = path.join(data, 'carousel-brand.json')
action('frames:carousel-brand', { name: 'carousel.brand', description: 'The saved brand kit for carousels.', risk: 'read', ui: true, input: obj() }, () => {
  if (!existsSync(brandFile)) return null
  try {
    return readBrand(JSON.parse(readFileSync(brandFile, 'utf8')))
  } catch {
    return null
  }
})
action(
  'frames:carousel-brand-save',
  { name: 'carousel.save-brand', description: 'Save the brand kit for carousels.', risk: 'create', ui: true, args: ['...'], input: obj({ kit: anyObject }, ['kit']) },
  ({ kit }) => {
    if (typeof kit?.logo === 'string' && kit.logo.length > MAX_LOGO) throw new Error(tr('The logo is too large: use an image under 1 MB.'))
    const clean = readBrand(kit)
    writeWhole(brandFile, JSON.stringify(clean))
    return clean
  },
)

// O documento de cada carrossel: o que a tela precisa para abrir de novo (slides, texto, ordem, formato, legenda).
action('frames:carousels', { name: 'carousel.list', description: 'The saved carousels, newest first.', risk: 'read', ui: true, input: obj() }, () => {
  if (!existsSync(carouselsDir)) return []
  return readdirSync(carouselsDir)
    .filter(f => f.endsWith('.json'))
    .flatMap(f => {
      try {
        return [JSON.parse(readFileSync(path.join(carouselsDir, f), 'utf8'))]
      } catch {
        return []
      }
    })
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
})
action('frames:carousel-save', { name: 'carousel.save', description: 'Save a carousel document.', risk: 'create', ui: true, args: ['...'], input: obj({ doc: anyObject }, ['doc']) }, ({ doc }) => {
  const json = JSON.stringify({ ...doc, at: Date.now() })
  if (!doc?.id || json.length > 200_000) throw new Error(tr('Invalid request.'))
  mkdirSync(carouselsDir, { recursive: true })
  writeWhole(carouselFile(doc.id), json)
})
action('frames:carousel-delete', { name: 'carousel.delete', description: 'Delete a carousel document (its images stay in the history).', risk: 'destructive', ui: true, args: ['...'], input: obj({ id: str(40) }, ['id']) }, ({ id }) => {
  rmSync(carouselFile(id), { force: true })
})
// Exportar: a tela desenha cada slide com o texto e manda os bytes; aqui viram 01.jpg… numa pasta que a pessoa escolhe, com a
// legenda num arquivo de texto ao lado.
action(
  'frames:carousel-export',
  {
    name: 'carousel.export',
    description: 'Save the finished slides (with their text) and the caption to a folder the person picks.',
    risk: 'create',
    ui: true,
    args: ['...'],
    input: obj({ title: str(80), slides: list(bytes, MAX_SLIDES), caption: str(3000), ext: oneOf(['jpg', 'png']), zip: bool, videos: list(obj({ at: int(0, MAX_SLIDES - 1), file: str(300) }, ['at', 'file']), MAX_SLIDES) }, ['title', 'slides']),
  },
  async ({ title, slides, caption = '', ext = 'jpg', zip = false, videos = [] }) => {
    // A prova (verify:carousel) diz a pasta por FRAMES_TEST_EXPORT_DIR, sem a janela de escolher.
    const forced = process.env.FRAMES_TEST_EXPORT_DIR
    // A janela abre na pasta de resultados da pessoa, em Carrosséis (cada carrossel numa pasta com o título dele).
    const shelf = path.join(libraryRoot(), tr('Carousels'))
    if (!forced) mkdirSync(shelf, { recursive: true })
    const pick = forced ? { canceled: false, filePaths: [forced] } : await dialog.showOpenDialog(/** @type {BrowserWindow} */ (win), { title: tr('Choose where to save the carousel'), defaultPath: shelf, properties: ['openDirectory', 'createDirectory'] })
    if (pick.canceled || !pick.filePaths[0]) return null
    // Nome de pasta que o Windows aceita: sem caracteres proibidos, sem só pontos e sem os nomes reservados (CON, NUL…).
    const clean = String(title).replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/[. ]+$/, '').trim().slice(0, 60)
    const name = !clean || /^\.+$/.test(clean) ? tr('Carousel') : /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(clean) ? `_${clean}` : clean
    const kind = ext === 'png' ? 'png' : 'jpg'
    // Cada JPEG sai com a marca de origem de IA (IPTC no XMP), que o Instagram lê para o rótulo: nunca sai sem ela.
    // Slide em vídeo: o MP4 do Histórico (já com o texto) no lugar da imagem parada, com o mesmo número.
    const known = new Map(readHistory().map(e => [e.file, e]))
    /** @type {Map<number, string>} */
    const clips = new Map()
    for (const v of videos) {
      const e = known.get(path.basename(String(v?.file)))
      if (!e || e.kind !== 'video' || !existsSync(outputFile(e.file))) throw new Error(tr('That video is no longer in the history.'))
      clips.set(Number(v.at), e.file)
    }
    const files = slides.map((/** @type {Uint8Array} */ b, /** @type {number} */ i) => {
      const n = String(i + 1).padStart(2, '0')
      const clip = clips.get(i)
      if (clip) return { name: `${n}${path.extname(clip).toLowerCase()}`, data: new Uint8Array(readFileSync(outputFile(clip))) }
      return { name: `${n}.${kind}`, data: kind === 'jpg' ? withAiMark(new Uint8Array(b)) : new Uint8Array(b) }
    })
    if (caption) files.push({ name: `${tr('caption')}.txt`, data: new TextEncoder().encode(caption) })
    // Num arquivo só: o .zip com os slides e a legenda, para mandar ou subir de uma vez.
    if (zip) {
      let file = path.join(pick.filePaths[0], `${name}.zip`)
      for (let n = 2; existsSync(file); n++) file = path.join(pick.filePaths[0], `${name} (${n}).zip`)
      writeFileSync(file, zipStore(files))
      if (!forced) shell.showItemInFolder(file)
      return file
    }
    let dir = path.join(pick.filePaths[0], name)
    for (let n = 2; existsSync(dir); n++) dir = path.join(pick.filePaths[0], `${name} (${n})`)
    mkdirSync(dir, { recursive: true })
    for (const f of files) writeFileSync(path.join(dir, f.name), f.data)
    if (!forced) void shell.openPath(dir)
    return dir
  },
)

/** Primeiro nome livre na pasta de saída, no padrão do motor (Prefixo_00001_.ext). */
const freeOutputName = (/** @type {string} */ prefix, /** @type {string} */ ext) => {
  for (let n = 1; ; n++) {
    const name = `${prefix}_${String(n).padStart(5, '0')}_.${ext}`
    if (!existsSync(path.join(outputDir, name))) return name
  }
}

// Animação (src/engine/animation.mjs): GIF ou WebP animado de um vídeo do histórico, sem som. O WebP sai do motor;
// o GIF é montado aqui com os quadros que o motor devolve.
createAction(
  'frames:loop',
  {
    name: 'tools.loop',
    description: 'Make an animated GIF or WebP (no sound) from a video in the history; size: small, medium or large (320, 480 or 720 px on the longer side, never larger than the video).',
    risk: 'create',
    args: ['...'],
    input: obj({ file: str(300), format: oneOf([...LOOP_FORMATS]), size: oneOf(Object.keys(LOOP_SIZES)) }, ['file', 'format', 'size']),
  },
  async (input, { job: { run } }) => {
  const video = readHistory().find(e => e.file === path.basename(String(input?.file)))
  if (!video || video.kind !== 'video' || !existsSync(outputFile(video.file))) throw new Error(tr('That video is no longer in the history.'))
  const format = input?.format === 'webp' ? 'webp' : 'gif'
  const size = /** @type {import('./engine/animation.mjs').LoopSize} */ (Object.hasOwn(LOOP_SIZES, String(input?.size)) ? input.size : 'medium')
  const { width, height } = loopSize(video.width, video.height, size)
  // O tempo de cada quadro do GIF vem da duração gravada no próprio vídeo; sem ela, a pedida na geração.
  const length = videoSeconds(readFileSync(outputFile(video.file))) ?? video.duration
  // No Frames Engine o GIF sai pronto do motor (FramesSaveGIF), igual ao montado aqui.
  const gifNode = format === 'gif' && (await framesNodesNow()).has('FramesSaveGIF')
  const graph = loopPrompt({ file: video.file, format, width, height, gifNode, seconds: length })
  const done = await run(graph)
  let file
  if (format === 'webp' || gifNode) {
    file = done.outputs.find(o => o.type === 'output' && !o.subfolder && (format === 'webp' ? /\.webp$/i : /\.gif$/i).test(o.filename))?.filename
  } else {
    const frames = done.outputs.filter(o => o.type === 'temp').map(o => pixelsOf(o.bytes))
    if (frames.length) {
      const { picks, delays } = gifTiming(frames.length, length ? frames.length / length : 24)
      file = freeOutputName('Frames_loop', 'gif')
      writeFileSync(path.join(outputDir, file), encodeGif(picks.map(i => frames[i]), delays, { bgra: true }))
    }
  }
  if (!file) throw new Error(tr('The engine finished without returning an image.'))
  /** @type {Entry} */
  const entry = { tool: 'loop', file, prompt: video.prompt, seed: video.seed, model: format === 'gif' ? 'GIF' : 'WebP', width, height, steps: 0, cfg: 0, duration: video.duration, seconds: done.seconds, at: Date.now(), engine: engineNow(), graph }
  addHistory([entry])
  return entry
  },
)

// O último quadro de um vídeo vira uma imagem do Histórico: para começar outro vídeo dali, editar ou guardar.
createAction(
  'frames:last-frame',
  {
    name: 'tools.last-frame',
    description: 'Save the last frame of a video in the history as an image, for example to start another video from it.',
    risk: 'create',
    args: ['...'],
    input: obj({ file: str(300) }, ['file']),
  },
  async (input, { job: { run } }) => {
    const video = readHistory().find(e => e.file === path.basename(String(input?.file)))
    if (!video || video.kind !== 'video' || !existsSync(outputFile(video.file))) throw new Error(tr('That video is no longer in the history.'))
    const done = await run(framePrompt(video.file))
    const made = done.outputs.find(o => o.type === 'output' && !o.subfolder)
    if (!made) throw new Error(tr('The engine finished without returning an image.'))
    const [width, height] = pngSize(made.bytes)
    /** @type {Entry} */
    const entry = { tool: 'frame', file: made.filename, prompt: video.prompt, seed: video.seed, model: video.model, width, height, steps: 0, cfg: 0, seconds: done.seconds, at: Date.now() }
    addHistory([entry])
    return entry
  },
)

action('frames:download-cancel', { name: 'models.cancel-download', description: 'Stop the download of a ready-made workflow (it continues where it stopped next time).', risk: 'create', args: ['name'], input: templateName }, ({ name }) =>
  downloads.get(name)?.abort(),
)

// Mostrar na pasta: a cópia na pasta da pessoa, quando há; senão, o arquivo do Histórico.
action('frames:reveal', { name: 'history.reveal', description: 'Show a result in Windows Explorer.', risk: 'read', ui: true, args: ['name'], input: obj({ name: str(300) }, ['name']) }, ({ name }) => {
  const saved = readHistory().find(e => e.file === path.basename(String(name)))?.saved
  shell.showItemInFolder(saved && existsSync(saved) ? saved : outputFile(name))
})

// Lote: a mesma ferramenta em todas as imagens de uma pasta (src/engine/batch.mjs). Só pela janela: a pasta é escolhida no seletor do
// Windows e a tela nunca manda um caminho. Fica gravado um lote só, para continuar depois de parar ou fechar o app; não vai no backup,
// porque os caminhos são deste PC.
const batchFile = path.join(data, 'frames-batch.json')
/** @type {import('./engine/batch.mjs').Batch | null} */
let batch = existsSync(batchFile) ? parseBatch(readFileSync(batchFile, 'utf8')) : null
/**
 * Apaga um arquivo de passagem. O antivírus ou o indexador do Windows pode segurá-lo por um instante: tenta de novo e, se não der,
 * segue em frente, porque a imagem da pessoa já está salva. @param {string} file
 */
function dropFile(file) {
  try {
    rmSync(file, { force: true, recursive: true, maxRetries: 5, retryDelay: 100 })
    return true
  } catch (err) {
    writeLog(`Could not delete a temporary file: ${/** @type {any} */ (err)?.code}`)
    return false
  }
}
if (batch?.left) batch.left = batch.left.filter(f => !dropFile(path.join(inputDir, f)))
/** A pasta escolhida, à espera do Começar. @type {{ from: string, images: import('./engine/batch.mjs').BatchImage[] } | null} */
let batchPicked = null
/** @type {{ ctrl: AbortController, now: string, times: number[] } | null} */
let batching = null
/** A última imagem pronta, para a tela. @type {{ name: string, src: string } | null} */
let batchLast = null
const smallPicture = async (/** @type {string} */ file) => {
  const pic = await nativeImage.createThumbnailFromPath(file, { width: 320, height: 320 }).catch(() => null)
  return pic && !pic.isEmpty() ? pic.toDataURL() : ''
}
/** O que a tela mostra. each: segundos por imagem, medidos neste lote (null até haver duas). */
function batchView() {
  if (!batch) return null
  const failed = batch.items.filter(i => i.status === 'failed')
  const times = batching?.times ?? []
  return {
    id: batch.id,
    work: batch.work,
    folder: path.basename(batch.from) || batch.from,
    to: batch.to,
    total: batch.items.length,
    done: batch.items.filter(i => i.status === 'done').length,
    failedCount: failed.length,
    failed: failed.slice(0, 200).map(i => ({ name: i.name, error: i.error ?? '' })),
    state: batching ? /** @type {const} */ ('running') : batch.state,
    stopping: !!batching?.ctrl.signal.aborted,
    why: batch.why,
    now: batching?.now ?? '',
    each: times.length > 1 ? times.reduce((a, b) => a + b, 0) / times.length : null,
    last: batchLast,
  }
}
const tellScreen = () => send('frames:batch', batchView())

/** Uma imagem do lote: a ferramenta de sempre, na fila de sempre, e o resultado vai para a pasta do lote. @param {import('./engine/batch.mjs').Batch} b @param {import('./engine/batch.mjs').BatchItem} item @param {AbortSignal} signal */
async function batchOne(b, item, signal) {
  for (const place of [data, b.to]) {
    try {
      mkdirSync(b.to, { recursive: true })
    } catch (err) {
      throw new StopBatch(tr('Could not save in the results folder: {0}', String(/** @type {any} */ (err)?.message ?? err)))
    }
    const disk = statfsSync(place)
    if (disk.bavail * disk.bsize < MIN_FREE_GB * 2 ** 30) throw new StopBatch(tr('The drive is almost full: less than {0} GB free. Free some space and continue.', MIN_FREE_GB))
  }
  const file = path.join(b.from, item.name)
  const bytes = await readFile(file).catch(() => null)
  if (!bytes) {
    if (!existsSync(b.from)) throw new StopBatch(tr('The folder with the images was not found: {0}', b.from))
    throw new Error(tr('The file is no longer in the folder, or another program is using it.'))
  }
  const size = imageSize(bytes)
  if (!size) throw new Error(tr('Use a PNG, JPG or WEBP image.'))
  if (isCut(bytes)) throw new Error(tr('The file is incomplete: part of the image is missing.'))
  if (signal.aborted) throw new Error(tr('Generation canceled.')) // parou enquanto o arquivo era lido
  const { tool, ...options } = b.work
  const run = `batch-${randomUUID().slice(0, 12)}`
  const scope = { made: /** @type {Entry[]} */ ([]), uploads: (b.left = (b.left ?? []).slice(0, 50)), closed: false, note: () => writeWhole(batchFile, JSON.stringify(b)) }
  const stop = () => void cancel(`create:${run}`)
  signal.addEventListener('abort', stop)
  try {
    const input = { image: new Uint8Array(bytes), name: item.name, ...size, ...options }
    await inBatch.run(scope, () => startCreate(run, job => /** @type {Promise<unknown>} */ (actions.call(`tools.${tool}`, input, { origin: 'ui', job }))))
    const made = scope.made[0]
    if (!made) throw new Error(tr('The engine finished without returning an image.'))
    // Nunca por cima de um arquivo que a pessoa pôs ali.
    const to = freeName(path.join(b.to, item.out), existsSync)
    try {
      // No mesmo disco, só muda de lugar; em outro, copia com outro nome e troca no fim, para não deixar meia imagem.
      await rename(outputFile(made.file), to).catch(async () => {
        await copyFile(outputFile(made.file), `${to}.part`)
        await rename(`${to}.part`, to)
      })
    } catch (err) {
      await rm(`${to}.part`, { force: true }).catch(() => {})
      throw new StopBatch(tr('Could not save in the results folder: {0}', String(/** @type {any} */ (err)?.message ?? err)))
    }
    item.out = path.basename(to)
  } finally {
    signal.removeEventListener('abort', stop)
    scope.closed = true
    for (const e of scope.made) dropFile(outputFile(e.file))
    // A que não saiu agora fica anotada e sai na próxima imagem ou na próxima abertura.
    b.left = scope.uploads.filter(name => !dropFile(path.join(inputDir, path.basename(name))))
  }
}
/** Roda até acabar ou parar. O pedido da tela fica aberto o tempo todo, e com ele o motor não dorme. */
async function workBatch() {
  const b = batch
  if (!b || batching) return
  const mine = (batching = { ctrl: new AbortController(), now: '', times: /** @type {number[]} */ ([]) })
  const count = () => b.items.filter(i => i.status !== 'wait').length
  writeLog(`Batch: ${b.work.tool}, ${b.items.length - count()} images to do.`)
  try {
    await awake(() =>
      runBatch(b, {
        signal: mine.ctrl.signal,
        save: () => writeWhole(batchFile, JSON.stringify(b)),
        tell: item => {
          mine.now = item?.name ?? ''
          if (item) taskbar(count() / b.items.length)
          tellScreen()
        },
        one: async item => {
          const start = Date.now()
          await batchOne(b, item, mine.ctrl.signal)
          mine.times.push((Date.now() - start) / 1000)
          if (mine.times.length > 20) mine.times.shift() // a primeira carrega o modelo, e o ritmo muda: vale o recente
          batchLast = { name: item.out, src: await smallPicture(path.join(b.to, item.out)) }
        },
      }),
    )
  } finally {
    batching = null
    taskbar(-1)
    tellScreen()
    const failed = b.items.filter(i => i.status === 'failed').length
    writeLog(`Batch: ${b.state}, ${count() - failed} done, ${failed} failed.${b.why ? ` ${inEnglish(b.why)}` : ''}`)
    if (!mine.ctrl.signal.aborted) tellBatch(b)
  }
}
/** O aviso do Windows no fim do lote, com a janela fora de foco. @param {import('./engine/batch.mjs').Batch} b */
function tellBatch(b) {
  if (!win || win.isDestroyed() || (win.isFocused() && !win.isMinimized() && win.isVisible())) return
  win.flashFrame(true)
  const done = b.items.filter(i => i.status === 'done').length
  notice = new Notification({ title: b.state === 'done' ? tr('Batch finished') : tr('The batch stopped'), body: b.why || tr('{0} of {1} images ready', done, b.items.length) })
  notice.on('click', () => {
    showWindow()
    send('frames:batch-show', null)
  })
  notice.show()
}

action('frames:batch-state', { name: 'batch.state', description: 'The last batch: what it does, how far it is and what failed.', risk: 'read', ui: true, input: obj() }, () => batchView())
action('frames:batch-pick', { name: 'batch.pick', description: 'Choose a folder of images and say what is in it.', risk: 'read', ui: true, input: obj() }, async () => {
  const forced = process.env.FRAMES_TEST_BATCH
  const pick = forced ? { canceled: false, filePaths: [forced] } : await dialog.showOpenDialog(/** @type {BrowserWindow} */ (win), { title: tr('Choose the folder with the images'), properties: ['openDirectory'] })
  const from = pick.filePaths[0]
  if (pick.canceled || !from) return null
  const { images, others, broken, more } = await scanFolder(from).catch(err => {
    throw new Error(tr('This folder could not be opened: {0}', String(err?.message ?? err)))
  })
  batchPicked = { from, images }
  const n = (/** @type {import('./engine/batch.mjs').BatchWork} */ work) => images.filter(i => fits(i, work)).length
  const thumbs = await Promise.all(images.slice(0, 6).map(i => smallPicture(path.join(from, i.name))))
  return { folder: path.basename(from) || from, images: images.length, others, broken, more, fit: { upscale2: n({ tool: 'upscale', factor: 2 }), upscale4: n({ tool: 'upscale', factor: 4 }), cutout: images.length, edit: n({ tool: 'edit' }) }, thumbs: thumbs.filter(Boolean) }
})
action(
  'frames:batch-start',
  { name: 'batch.start', description: 'Run one tool on every image of the chosen folder; results go to a new folder.', risk: 'create', ui: true, args: ['...'], input: obj({ tool: oneOf([...BATCH_TOOLS]), factor: oneOf([2, 4]), engine: oneOf(['seedvr2', 'gan']), text: str() }, ['tool']) },
  async ({ tool, factor, engine: by, text }) => {
    if (batching) throw new Error(tr('A batch is already running.'))
    const picked = batchPicked
    if (!picked) throw new Error(tr('Choose the folder with the images'))
    const say = String(text ?? '').trim().slice(0, 5000)
    if (tool === 'edit' && !say) throw new Error(tr('Write what you want to change.'))
    /** @type {import('./engine/batch.mjs').BatchWork} */
    const work = tool === 'upscale' ? { tool, factor: factor === 4 ? 4 : 2, ...(by ? { engine: by } : {}) } : tool === 'edit' ? { tool, text: say } : { tool }
    const names = picked.images.filter(i => fits(i, work)).map(i => i.name)
    if (!names.length) throw new Error(tr('No image in this folder can go through this tool.'))
    // Duas chamadas ao mesmo tempo: a segunda já vê o lote (batching só existe depois do primeiro await).
    batchPicked = null
    batchLast = null
    const label = tool === 'upscale' ? `${tr('Upscale')} ${work.factor}x` : tool === 'cutout' ? tr('Remove background') : tr('Edit')
    const root = path.join(libraryRoot(), tr('Batches'))
    const base = (path.basename(picked.from) || picked.from).replace(/[<>:"/\\|?*]/g, '').slice(0, 80) || tr('Images')
    let to = path.join(root, `${base} - ${label}`)
    for (let k = 2; existsSync(to); k++) to = path.join(root, `${base} - ${label} (${k})`)
    batch = { id: randomUUID(), from: picked.from, to, work, items: planItems(names), state: 'running', why: '', at: Date.now() }
    await workBatch()
    return batchView()
  },
)
action('frames:batch-resume', { name: 'batch.resume', description: 'Continue the stopped batch; failed: try the failed ones again.', risk: 'create', ui: true, args: ['...'], input: obj({ failed: { type: 'boolean' } }) }, async ({ failed }) => {
  if (batching) throw new Error(tr('A batch is already running.'))
  if (failed) for (const i of batch?.items ?? []) if (i.status === 'failed') i.status = 'wait'
  await workBatch()
  return batchView()
})
action('frames:batch-stop', { name: 'batch.stop', description: 'Stop the batch; what is ready stays, and it can continue later.', risk: 'create', ui: true, input: obj() }, () => {
  batching?.ctrl.abort()
  tellScreen()
})
action('frames:batch-clear', { name: 'batch.clear', description: 'Forget the last batch. The files stay.', risk: 'create', ui: true, input: obj() }, () => {
  if (batching) throw new Error(tr('A batch is already running.'))
  batch = null
  batchLast = null
  rmSync(batchFile, { force: true })
  tellScreen()
})
action('frames:batch-open', { name: 'batch.open', description: 'Open the folder with the results of the batch.', risk: 'read', ui: true, input: obj() }, async () => {
  if (!batch || !existsSync(batch.to)) throw new Error(tr('The results folder was not found.'))
  await shell.openPath(batch.to)
})

// Pasta de resultados: onde fica, salvar automaticamente, separar por mês, trocar de pasta, salvar um resultado e organizar os antigos.
action('frames:library', { name: 'library.info', description: 'Where results are saved, and whether each one is saved there automatically.', risk: 'read', ui: true, input: obj() }, () => {
  const s = readSettings()
  return { folder: libraryRoot(), custom: !!s.library, auto: s.autoSave, byMonth: s.byMonth, unsaved: readHistory().filter(e => !(e.saved && existsSync(e.saved))).length }
})
action('frames:set-library', { name: 'library.set', description: 'Turn automatic saving or one folder per month on or off, or go back to the default folder.', risk: 'system', ui: true, args: ['...'], input: obj({ auto: bool, byMonth: bool, reset: bool }) }, ({ auto, byMonth, reset }) => {
  const s = readSettings()
  writeSettings({ ...s, ...(auto !== undefined ? { autoSave: !!auto } : {}), ...(byMonth !== undefined ? { byMonth: !!byMonth } : {}), ...(reset ? { library: '' } : {}) })
})
action('frames:library-pick', { name: 'library.pick', description: 'Choose the folder (or disk) where results are saved.', risk: 'system', ui: true, input: obj() }, async () => {
  const pick = await dialog.showOpenDialog(/** @type {BrowserWindow} */ (win), { title: tr('Choose where to save your results'), defaultPath: libraryRoot(), properties: ['openDirectory', 'createDirectory'] })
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

// Página Modelos: tudo o que o motor enxerga no disco, por pasta, com tamanho e onde está.
const MODEL_FOLDERS = ['checkpoints', 'diffusion_models', 'unet', 'loras', 'text_encoders', 'clip', 'vae', 'upscale_models', 'controlnet', 'model_patches', 'clip_vision', 'background_removal', 'geometry_estimation', 'detection', 'frame_interpolation', 'optical_flow', 'latent_upscale_models', 'embeddings']

/** Pastas de modelos: a do Frames e as de outras instalações (extra_model_paths.yaml, formato do motor). @param {string} folder */
function modelDirs(folder) {
  const dirs = [{ dir: path.join(data, 'models', folder), own: true }]
  const yaml = path.join(home, 'extra_model_paths.yaml')
  if (!existsSync(yaml)) return dirs
  return [...dirs, ...extraModelDirs(readFileSync(yaml, 'utf8'), folder).map(dir => ({ dir, own: false }))]
}

action('frames:model-files', { name: 'models.files', description: 'Every model file the engine sees, by folder, with size, owner folder and which workflows use it.', risk: 'read', input: obj() }, async () => {
  await boot()
  if (!engine) throw new Error(tr('The engine is not running.'))
  // Quais arquivos são de qual modelo atual da aba Imagem (para "Usar" e para o nome amigável) e quais fluxos usam cada um.
  const all = await loadTemplates()
  const images = all.filter(t => IMAGE_TEMPLATES.includes(t.name))
  const have = await installed(all.flatMap(t => t.models.map(m => m.directory)))
  const known = await knownNodes()
  // Modelo da aba Imagem está pronto com os arquivos que ela usa, mesmo sem os extras do fluxo inteiro.
  const filesOf = (/** @type {Template} */ t) => {
    try {
      return images.includes(t) ? imageFiles(t, known) : t.models
    } catch {
      return t.models // este motor não monta mais o fluxo no modo simples
    }
  }
  const ready = (/** @type {Template} */ t) => filesOf(t).every(m => have.get(m.directory)?.has(m.name))
  // O motor trata unet como diffusion_models e clip como text_encoders: mesma pasta para comparar.
  const same = (/** @type {string} */ a, /** @type {string} */ b) => {
    const norm = (/** @type {string} */ d) => (/** @type {Record<string, string>} */ ({ unet: 'diffusion_models', clip: 'text_encoders' }))[d] ?? d
    return norm(a) === norm(b)
  }
  const usable = await imageCheckpoints(engine.url)
  const out = []
  for (const folder of MODEL_FOLDERS) {
    const res = await fetch(`${engine.url}/models/${encodeURIComponent(folder)}`)
    if (!res.ok) continue
    for (const name of /** @type {string[]} */ (await res.json())) {
      const found = modelDirs(folder).map(d => ({ ...d, file: path.join(d.dir, name) })).find(d => existsSync(d.file))
      const base = path.basename(name)
      // Versão leve (LIGHTER) ganha o nome do modelo inteiro: o Klein fp8 do Editar é o FLUX.2 Klein 4B, não "Flux 2 Klein 4b Fp8".
      const full = Object.keys(LIGHTER).find(k => LIGHTER[k].file === base)
      const tpl = images.find(t => t.models.some(m => m.name === base || m.name === full))
      const users = all.filter(t => t.models.some(m => m.name === base && same(m.directory, folder)))
      const main = tpl && folder !== 'text_encoders' && folder !== 'vae'
      out.push({
        folder,
        name,
        bytes: found ? statSync(found.file).size : 0,
        own: !!found?.own,
        use: folder === 'checkpoints' ? (usable.includes(name) ? 'ckpt' : null) : main ? `tpl:${tpl.name}` : null,
        // O mesmo nome da aba Imagem e da legenda; sem fluxo da lista, a interface usa o nome do arquivo.
        title: main ? tpl.model : null,
        // Para que serve, pelos fluxos que o usam (a página Modelos agrupa por isso).
        objective: READER_FILES.includes(base) ? 'tools' : fileObjective(folder, users.map(t => t.objective)),
        // A capa do fluxo que o usa: a arte dele na página Modelos (peça compartilhada por vários fluxos não tem uma cara só).
        art: folder === 'text_encoders' || folder === 'vae' ? null : (tpl && main ? [tpl, ...users] : users).map(t => `${t.name}-1.webp`).filter(f => thumbFiles().has(f)).map(f => `frames://template/${encodeURIComponent(f)}`)[0] ?? null,
        usedBy: [...users.map(t => t.title), ...(CONTROL_KINDS.some(k => controlFiles(k).some(f => f.name === base)) ? [tr('Guide from a photo')] : [])],
        // Fluxos com tudo baixado que param de funcionar sem este arquivo.
        breaks: users.filter(ready).map(t => t.title),
      })
    }
  }
  return out
})

// Remove um modelo da pasta do Frames (arquivo apagado de vez; a interface confirma antes). Outras instalações não.
action(
  'frames:model-remove',
  { name: 'models.remove', description: 'Delete a model file from the FramesUI folder for good (other installs are never touched).', risk: 'destructive', args: ['folder', 'name'], input: obj({ folder: oneOf(MODEL_FOLDERS), name: str(500) }, ['folder', 'name']) },
  async ({ folder, name }) => {
  if (!MODEL_FOLDERS.includes(String(folder))) throw new Error(tr('Unknown model folder.'))
  const dir = path.join(data, 'models', String(folder))
  const file = path.resolve(dir, String(name))
  if (!file.startsWith(dir + path.sep) || !existsSync(file)) throw new Error(tr('That model is not in the FramesUI folder.'))
  if (jobs.size) throw new Error(tr('Wait for the generation to finish before removing models.'))
  // No Windows, modelo carregado pelo motor fica travado: pede para ele soltar os modelos da memória antes.
  if (engine) await fetch(`${engine.url}/free`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ unload_models: true, free_memory: true }) }).catch(() => {})
  try {
    rmSync(file)
  } catch {
    throw new Error(tr('The engine is still using that model. Try again in a few seconds.'))
  }
  // O motor guarda a lista de modelos: lê de novo.
  catalog = undefined
  // Com o motor dormindo, liga: a página lê os arquivos por ele logo em seguida.
  const info = await boot().catch(() => null)
  if (info && engine) info.models = await imageCheckpoints(engine.url)
  return info
  },
)

action('frames:models-folder', { name: 'models.folder', description: 'Open the checkpoints or LoRAs folder in Windows Explorer.', risk: 'read', ui: true, args: ['kind'], input: obj({ kind: oneOf(['checkpoints', 'loras']) }) }, async ({ kind }) => {
  const folder = path.join(data, 'models', kind === 'loras' ? 'loras' : 'checkpoints')
  mkdirSync(folder, { recursive: true })
  await shell.openPath(folder)
})

// A receita que chegou por um link (recipe.mjs), entregue uma vez só.
action('frames:recipe-take', { name: 'app.recipe', description: 'The recipe that arrived by link, once.', risk: 'read', ui: true, input: obj() }, () => {
  const got = opened
  opened = null
  return got
})

// Copiar texto da tela (o trecho de ligar um agente): a página não tem permissão de área de transferência, então copia daqui.
action('frames:copy-text', { name: 'app.copy', description: 'Copy text to the clipboard.', risk: 'read', ui: true, args: ['text'], input: obj({ text: str(20_000) }, ['text']) }, ({ text }) => {
  clipboard.writeText(text)
})

action('frames:copy', { name: 'history.copy', description: 'Copy a result image to the clipboard.', risk: 'read', ui: true, args: ['name'], input: obj({ name: str(300) }, ['name']) }, ({ name }) => {
  const image = nativeImage.createFromPath(outputFile(name))
  if (image.isEmpty()) throw new Error(tr('I could not find the image file.'))
  clipboard.writeImage(image)
})

// frames://output/<arquivo>: serve as imagens geradas direto do disco, só da pasta de saída.
// stream: o player de vídeo pede o arquivo em pedaços; sem isso o vídeo não toca.
// FramesUI MCP (src/engine/mcphost.mjs): agentes de fora usam as ações do registro, desligado por padrão.
const { startMcp, askWindow, close: closeMcp } = mcpHost({
  data,
  userData: app.getPath('userData'),
  formats: Object.keys(FORMATS),
  writeLog,
  send,
  getWin: () => win,
  showWindow,
  actions,
  creates,
  action,
  startCreate,
  startWork: () => working++,
  endWork: () => {
    working--
    lastWork = Date.now()
  },
  readHistory,
  outputFile,
  forScreen,
  readSettings,
  writeSettings,
})

protocol.registerSchemesAsPrivileged([{ scheme: 'frames', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } }])

app.whenReady().then(async () => {
  applyLang(process.env.FRAMES_LANG || readSettings().lang)
  // Só o app instalado responde por framesui://. O "--" impede que o link vire opção do programa. No Linux quem registra é o .deb.
  if (app.isPackaged && process.platform === 'win32') app.setAsDefaultProtocolClient(SCHEME, process.execPath, ['--'])
  const link = linkIn(process.argv)
  if (link) takeLink(link)
  // O Windows só mostra aviso de programa que ele reconhece: o atalho do instalador (appId) ou, no código, o próprio Electron.
  if (process.platform === 'win32') app.setAppUserModelId(app.isPackaged ? 'app.frames.desktop' : process.execPath)
  // Até a 0.3.0 o histórico guardava só 500: traz de volta o que saiu da tela e continua na pasta.
  try {
    const list = readHistory()
    const back = mayRecover(historyFile) ? recoverCut(list, outputDir, tr('Workflow')) : []
    if (back.length) {
      writeHistory([...list, ...back])
      writeLog(`History: ${back.length} older results are back.`)
    }
  } catch (err) {
    writeLog(`History: ${/** @type {Error} */ (err).message}`)
  }
  if (existsSync(path.join(app.getPath('userData'), 'cloud-jobs.json'))) cloud() // vídeo pago que o app fechou esperando: continua daqui
  protocol.handle('frames', async request => {
    const url = new URL(request.url)
    const name = path.basename(decodeURIComponent(url.pathname))
    // frames://template/<arquivo>: miniatura de fluxo pronto; frames://input/<arquivo>: imagem de entrada; frames://output/<arquivo>: gerada;
    // frames://art/<arquivo>: arte do próprio app, para o WebGL do Início (de file:// ele recusa: é outra origem).
    const file = url.hostname === 'art' ? path.join(path.dirname(indexHtml), 'assets', name) : url.hostname === 'template' ? thumbFiles().get(name) : url.hostname === 'input' ? path.join(inputDir, name) : outputFile(name)
    if (!file || !existsSync(file)) return new Response('', { status: 404 })
    // A janela (file://) lê os pixels destas imagens num canvas (o texto do Carrossel escolhe a cor pelo fundo, a exportação desenha o
    // slide): sem a liberação, o canvas fica "contaminado" e recusa getImageData e a exportação.
    const res = await net.fetch(pathToFileURL(file).href)
    const headers = new Headers(res.headers)
    headers.set('Access-Control-Allow-Origin', '*')
    // Vídeo e áudio pedem um pedaço do arquivo ao avançar ou voltar: sem responder a ele, a posição volta para o começo.
    const size = statSync(file).size
    headers.set('Accept-Ranges', 'bytes')
    const part = rangeOf(request.headers.get('Range'), size)
    if (!part) return new Response(res.body, { status: res.status, headers })
    void res.body?.cancel()
    headers.set('Content-Range', `bytes ${part.start}-${part.end}/${size}`)
    headers.set('Content-Length', String(part.end - part.start + 1))
    return new Response(/** @type {ReadableStream} */ (Readable.toWeb(createReadStream(file, part))), { status: 206, headers })
  })
  // Ícone da janela: .ico no Windows, .png no Linux (build/icon.png, gerado por npm run icons).
  const ICON = process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  Menu.setApplicationMenu(null)
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 700,
    backgroundColor: BG,
    title: 'FramesUI',
    // No Windows instalado o ícone vem do executável; rodando do código, e no Linux, do arquivo gerado em build/.
    ...(existsSync(path.join(dir, '..', 'build', ICON)) ? { icon: path.join(dir, '..', 'build', ICON) } : {}),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#9b9ba1', height: TOP },
    webPreferences: { preload: path.join(dir, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: !process.env.FRAMES_TEST_VISIBLE },
  })
  win.on('focus', () => win?.flashFrame(false))
  // Imagem paga chega inteira na resposta: fechar no meio perde o que já foi cobrado. Vídeo aceito continua anotado e volta sozinho.
  win.on('close', ev => {
    if (!win || !cloudHost?.state().jobs.some(j => j.kind === 'image')) return
    const stay = dialog.showMessageBoxSync(win, { type: 'warning', message: tr('Images you paid for are still being made. If you close now, they are lost.'), buttons: [tr('Keep open'), tr('Close anyway')], defaultId: 0, cancelId: 0, noLink: true }) === 0
    if (stay) ev.preventDefault()
  })
  // O processo da janela caiu (memória de vídeo, driver): recarrega sozinha, um instante depois (dentro do próprio
  // aviso, a recarga cai junto). Caindo de novo em seguida, pergunta numa janela do sistema, em vez de piscar ou ficar vazia.
  win.webContents.on('did-finish-load', () => void loads++)
  let fell = 0
  win.webContents.on('render-process-gone', (_e, { reason }) => {
    if (reason === 'clean-exit') return
    writeLog(`Window process gone: ${reason}`)
    const again = Date.now() - fell < 30_000
    fell = Date.now()
    setTimeout(async () => {
      if (!win || win.isDestroyed()) return
      if (again) {
        const { response } = await dialog.showMessageBox(win, { type: 'error', message: tr('This screen stopped working'), buttons: [tr('Reload'), tr('Close')], cancelId: 1 })
        if (response !== 0) return void win?.close()
      }
      if (win && !win.isDestroyed()) win.webContents.reload()
    }, 500)
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  // A janela não sai da interface do Frames (link ou script não levam para outro site).
  win.webContents.on('will-navigate', (e, url) => url !== indexUrl && e.preventDefault())
  win.webContents.on('will-redirect', (e, url) => url !== indexUrl && e.preventDefault())
  // Nada de câmera, microfone, notificações ou localização: o Frames não usa.
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, ok) => ok(false))
  await win.loadFile(indexHtml)
  if (readSettings().mcp) startMcp()
  writeLog(`FramesUI ${app.getVersion()} opened (engine ${engineNow()})`)
  checkUpdates().catch(err => writeLog(`Update: ${err.message}`))
})

app.on('window-all-closed', () => app.quit())
app.on('quit', () => {
  closeMcp()
  engine?.stop()
})

// @ts-check
// Lote, o lado do app (batch.mjs, src/renderer/Batch.tsx): a mesma ferramenta em todas as imagens de uma pasta. Só pela janela: a pasta é
// escolhida no seletor do Windows e a tela nunca manda um caminho. Fica gravado um lote só, para continuar depois de parar ou fechar o
// app; não vai no backup, porque os caminhos são deste PC. O processo principal (main.mjs) entrega aqui a fila e as ferramentas.
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, statfsSync } from 'node:fs'
import { copyFile, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { dialog, nativeImage, Notification, shell } from 'electron'
import { inEnglish, tr } from '../i18n.mjs'
import { obj, oneOf, str } from './actions.mjs'
import { BATCH_TOOLS, fits, imageSize, isCut, MIN_FREE_GB, parseBatch, planItems, runBatch, scanFolder, StopBatch } from './batch.mjs'
import { writeWhole } from './history.mjs'
import { freeName } from './library.mjs'

/** @typedef {import('./history.mjs').Entry} Entry */

/**
 * Registra as ações do lote.
 * @param {{
 *   data: string, inputDir: string, getWin: () => import('electron').BrowserWindow | undefined, showWindow: () => void, taskbar: (value: number) => void,
 *   send: (channel: string, payload: unknown) => void, writeLog: (line: string) => void, awake: <T>(job: () => Promise<T>) => Promise<T>,
 *   inBatch: import('node:async_hooks').AsyncLocalStorage<{ made: Entry[], uploads: string[], closed: boolean, note: () => void }>,
 *   startCreate: (runId: string, fn: (job: any) => Promise<unknown>) => Promise<unknown>, cancel: (key: string) => unknown,
 *   actions: { call: (name: string, input: unknown, ctx: any) => unknown }, outputFile: (name: unknown) => string, dropFile: (file: string) => boolean,
 *   libraryRoot: () => string, unload: (file: string) => Buffer | Uint8Array | null, action: (channel: string, def: any, fn: (input: any) => any) => void,
 * }} deps inBatch: o que a ferramenta fizer aqui dentro não entra no Histórico
 */
export function batchHost({ data, inputDir, getWin, showWindow, taskbar, send, writeLog, awake, inBatch, startCreate, cancel, actions, outputFile, dropFile, libraryRoot, unload, action }) {
  const batchFile = path.join(data, 'frames-batch.json')
  /** @type {import('./batch.mjs').Batch | null} */
  let batch = existsSync(batchFile) ? parseBatch(readFileSync(batchFile, 'utf8')) : null
  if (batch?.left) batch.left = batch.left.filter(f => !dropFile(path.join(inputDir, f)))
  /** A pasta escolhida, à espera do Começar. @type {{ from: string, images: import('./batch.mjs').BatchImage[] } | null} */
  let batchPicked = null
  /** Onde o seletor abre da próxima vez. @type {string | undefined} */
  let lastFrom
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

  /** Uma imagem do lote: a ferramenta de sempre, na fila de sempre, e o resultado vai para a pasta do lote. @param {import('./batch.mjs').Batch} b @param {import('./batch.mjs').BatchItem} item @param {AbortSignal} signal */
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
        const clean = unload(outputFile(made.file))
        if (clean) await writeFile(outputFile(made.file), clean)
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
  /** Guardado enquanto está na tela: sem isso o clique nele se perde. @type {Notification | undefined} */
  let notice
  /** O aviso do Windows no fim do lote, com a janela fora de foco. @param {import('./batch.mjs').Batch} b */
  function tellBatch(b) {
    const win = getWin()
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
    const pick = forced ? { canceled: false, filePaths: [forced] } : await dialog.showOpenDialog(/** @type {import('electron').BrowserWindow} */ (getWin()), { title: tr('Choose the folder with the images'), defaultPath: lastFrom, properties: ['openDirectory'] })
    const from = pick.filePaths[0]
    if (pick.canceled || !from) return null
    const { images, others, broken, more } = await scanFolder(from).catch(err => {
      throw new Error(tr('This folder could not be opened: {0}', String(err?.message ?? err)))
    })
    batchPicked = { from, images }
    lastFrom = from
    const n = (/** @type {import('./batch.mjs').BatchWork} */ work) => images.filter(i => fits(i, work)).length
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
      /** @type {import('./batch.mjs').BatchWork} */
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
}

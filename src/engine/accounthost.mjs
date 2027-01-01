// @ts-check
// As contas da pessoa, o lado do app: a do OpenRouter, que paga os modelos dos fabricantes (cloud.mjs, cloudhost.mjs), e a do FramesUI
// (account.mjs). Moram juntas porque guardam segredo com a mesma cifra do sistema. O processo principal (main.mjs) entrega o Histórico.
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { app, safeStorage, shell } from 'electron'
import { inEnglish, tr } from '../i18n.mjs'
import { ACCOUNT, createAccount } from './account.mjs'
import { bool, bytes, int, list, num, obj, str } from './actions.mjs'
import { imageSize } from './batch.mjs'
import { readyClip } from './clip.mjs'
import { cleanPicture, CLOUD, imageBody, MAX_REFS, mediaType, videoBody } from './cloud.mjs'
import { createCloud } from './cloudhost.mjs'
import { filmCost, MAX_CAP } from './cloudprice.mjs'
import { filmBook } from './filmcost.mjs'
import { isVideoFile } from './history.mjs'
import { mp4Info } from './mp4.mjs'

/** @typedef {import('./history.mjs').Entry} Entry */

/**
 * Registra as ações das duas contas e devolve o que o Studio e a janela usam.
 * @param {{
 *   outputDir: string, send: (channel: string, payload: unknown) => void, writeLog: (line: string) => void,
 *   readHistory: () => Entry[], addHistory: (entries: Entry[]) => void, forScreen: (entries: Entry[]) => unknown[], outputFile: (name: unknown) => string,
 *   arrived: (entries: Entry[]) => void, action: (channel: string, def: any, fn: (input: any) => any) => void,
 *   away: boolean,
 * }} deps away: a pasta de dados da pessoa não está lá (cloudhost.mjs). arrived: o vídeo pago que chegou sozinho e já está no Histórico (a tela e o aviso do Windows)
 */
export function accountHost({ outputDir, send, writeLog, readHistory, addHistory, forScreen, outputFile, arrived, action, away }) {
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
  // O endereço de mentira das provas só vale rodando do código: no app instalado, nada desvia a chave.
  const base = (!app.isPackaged && process.env.FRAMES_TEST_CLOUD) || CLOUD
  const openPage = (/** @type {string} */ url) => (base !== CLOUD ? void fetch(url).catch(() => {}) : shell.openExternal(url))
  const cloud = () =>
    (cloudHost ??= createCloud({
      base,
      folder: app.getPath('userData'),
      seal: systemSeal(),
      openPage,
      away,
      onChange: s => send('frames:cloud', s),
      onFail: (asked, why, cost, note) => {
        writeLog(`Cloud: ${asked.model}: ${inEnglish(why)}`)
        send('frames:cloud', { error: note ? `${why} ${note}` : why })
        if (asked.order) costs().settle(asked.order, cost)
      },
      onVideo: (bytes, asked, cost, took) => {
        if (asked.order) costs().settle(asked.order, cost)
        const made = keepCloud([bytes], asked, cost, took)
        arrived(made)
      },
    }))
  /** @type {ReturnType<typeof filmBook> | undefined} */
  let book
  const costs = () => (book ??= filmBook(path.join(app.getPath('userData'), 'film-costs.json')))
  const live = () => new Set(cloud().state().jobs.flatMap(j => j.order ?? []))
  /**
   * O plano do Studio pedido a um modelo pago, já na conta do filme: passou do teto, nada sai.
   * @param {Parameters<ReturnType<typeof createCloud>['video']>[1]} body @param {import('./cloudhost.mjs').Asked & { film: string, order: string }} asked @param {number} cost
   */
  const filmShot = (body, asked, cost) =>
    cloud().video(asked.order, body, asked, { take: once => costs().take(once, { film: asked.film, order: asked.order, cost }, readHistory(), live()), free: once => costs().free(once) })
  /**
   * Guarda o que chegou no Histórico. O arquivo é reconhecido pelo conteúdo: o que não é imagem nem vídeo não entra na pasta.
   * @param {Buffer[]} files @param {import('./cloudhost.mjs').Asked} asked @param {number | null} cost @param {number} seconds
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
      const entry = { ...(video ? { kind: /** @type {const} */ ('video'), duration: clip?.seconds || asked.seconds } : {}), tool: 'cloud', ...(asked.film ? { director: asked.film, shot: asked.shot, order: asked.order } : {}), ...(asked.sent || asked.film ? { sent: true } : {}), file, prompt: asked.prompt, seed: 0, steps: 0, cfg: 0, width, height, model: asked.name, cost: cost === null ? null : cost / good.length, seconds, at: Date.now() + i }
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
  // O limite por mês é o do OpenRouter: vale também para o que é pedido fora do app, e o app não pode passar por cima dele.
  action('frames:cloud-limits', { name: 'cloud.limits', description: 'Open the OpenRouter page with the spending limit of each key.', risk: 'system', ui: true, input: noInput }, async () => void (await openPage(`${base}/settings/keys`)))
  action('frames:cloud-models', { name: 'cloud.models', description: 'Paid image and video models.', risk: 'read', ui: true, input: noInput }, async () => cloud().models())
  action('frames:cloud-price', { name: 'cloud.price', description: 'Price of a paid model.', risk: 'read', ui: true, args: ['model'], input: obj({ model: str(200) }, ['model']) }, async ({ model }) => cloud().price(String(model)))
  action('frames:cloud-cancel', { name: 'cloud.cancel', description: 'Stop waiting for a paid image.', risk: 'create', ui: true, args: ['run'], input: obj({ run: str(100) }, ['run']) }, async ({ run }) => cloud().cancel(String(run)))
  const costNow = (/** @type {string} */ film) => filmCost(costs().read(), film, readHistory(), live())
  action('frames:film-cost', { name: 'cloud.film-cost', description: 'What a film has cost in paid models, and its spending limit.', risk: 'read', ui: true, args: ['film'], input: obj({ film: str(40) }, ['film']) }, ({ film }) => costNow(String(film)))
  action('frames:film-cap', { name: 'cloud.film-cap', description: 'Set or clear the spending limit of a film.', risk: 'system', ui: true, args: ['film', 'cap'], input: obj({ film: str(40), cap: { type: ['number', 'null'], minimum: 0, maximum: MAX_CAP } }, ['film', 'cap']) }, ({ film, cap }) => {
    // Só null tira o teto: valor que não serve nunca vira "sem teto".
    if (cap !== null && !(typeof cap === 'number' && cap >= 0 && cap <= MAX_CAP)) throw new Error(tr('Invalid request.'))
    costs().setCap(String(film), cap)
    return costNow(String(film))
  })
  const cloudAsk = obj({ run: str(100), model: str(200), prompt: str(8000), ratio: str(20), size: str(20), quality: str(20), count: int(1, 4), seconds: num(0, 60), photos: list(bytes, MAX_REFS), clip: bytes, consent: bool }, ['run', 'model', 'prompt'])
  action('frames:cloud-make', { name: 'cloud.make', description: 'Make an image or video with a paid model, on the account of the person.', risk: 'create', ui: true, args: ['run', '...'], input: cloudAsk }, async ({ run, ...input }) => {
    const m = await cloud().find(String(input?.model ?? ''))
    const prompt = String(input?.prompt ?? '').trim().slice(0, 8000)
    if (!prompt) throw new Error(tr('Write what you want to see.'))
    const photos = Array.isArray(input?.photos) ? input.photos : []
    if (!photos.every(cleanPicture)) throw new Error(tr('Use a PNG, JPG or WEBP image.'))
    if ((photos.length || input?.clip) && input?.consent !== true) throw new Error(tr('Confirm that the person in the photo agreed to appear.'))
    const [ratio, size, quality] = [String(input?.ratio ?? ''), String(input?.size ?? ''), String(input?.quality ?? '')]
    /** @type {import('./cloudhost.mjs').Asked} */
    const asked = { prompt, model: m.id, name: m.name, ratio, size, ...(photos.length || input?.clip ? { sent: true } : {}) }
    if (m.kind === 'video') {
      if (input?.clip && !m.clip) throw new Error(tr('This model does not take a video.'))
      if (m.needsImage && !photos.length) throw new Error(tr('This model needs a first frame: add a photo.'))
      const body = videoBody(m, { prompt, ratio, size, quality, seconds: Number(input?.seconds), clip: input?.clip ? readyClip(input.clip) : null, ...(m.first ? { first: photos[0] ?? null, last: photos[1] ?? null } : { pictures: photos }) })
      await cloud().video(String(run), body, { ...asked, seconds: body.duration })
      return []
    }
    const started = Date.now()
    const got = await cloud().image(String(run), imageBody(m, { prompt, ratio, size, quality, count: Number(input?.count), pictures: photos }), asked)
    return forScreen(keepCloud(got.files, asked, got.cost, Math.round((Date.now() - started) / 1000)))
  })

  // Conta opcional (src/engine/account.mjs): escondida até ACCOUNT ter o projeto. O token nunca vai à tela.
  /** @type {ReturnType<typeof createAccount> | undefined} */
  let signedIn
  const account = () =>
    (signedIn ??= createAccount({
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

  return {
    cloud,
    filmShot,
    /** Vídeo pago que o app fechou esperando: continua daqui. */
    resumeVideos: function resume() {
      try {
        if (existsSync(path.join(app.getPath('userData'), 'cloud-jobs.json'))) cloud()
      } catch (err) {
        // A lista está presa por outro programa: o app abre assim mesmo e tenta de novo.
        writeLog(`Cloud: ${inEnglish(/** @type {Error} */ (err).message)}`)
        setTimeout(resume, 10_000).unref()
      }
    },
    /** O que se perde fechando agora: a imagem paga a caminho, ou o vídeo que ainda não foi aceito ou não está no disco. @returns {'image' | 'video' | null} */
    losing: () => {
      const jobs = cloudHost?.state().jobs ?? []
      return jobs.some(j => j.kind === 'image') ? 'image' : jobs.some(j => j.sending || j.loose) ? 'video' : null
    },
  }
}

// @ts-check
// O filme do Studio da câmera ao arquivo pronto: quem filma cada plano, aqui ou num modelo pago, o som e a montagem. O roteiro e os desenhos
// são do directorhost.mjs.
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { getLang, tr } from '../i18n.mjs'
import { anyObject, bool, bytes, int, list, num, obj, oneOf, str } from './actions.mjs'
import { appPrompt, appSpec } from './app.mjs'
import { beforeText, blowTexts, CAMERA_DOWNLOAD, CAMERA_FILES, CAMERA_LABEL, cameraFits, cameraPrompt, cameraText, canFilm, isBlow } from './camera.mjs'
import { CAROUSEL_VIDEO } from './carousel.mjs'
import { canShoot, CINEMA_DOWNLOAD, CINEMA_FILES, CINEMA_LABEL, cinemaCaption, cinemaPrompt } from './cinema.mjs'
import { cleanPicture, videoBody } from './cloud.mjs'
import { cloudSeconds, cloudSize, cloudText, DRIFT_NEGATIVE, FILM_FORMATS, filmCameras, filmsHere, filmSize, fitClips, joinPrompt, MAX_SHOTS, motionText, shotCost, shotPictures, soundText, stillPrompt } from './director.mjs'
import { canSound, FILM_SOUND_DOWNLOAD, FILM_SOUND_FILES, filmSound, hitsOf, soundWindows, wholeEdit } from './filmsound.mjs'
import { decodeFlac } from './flac.mjs'
import { canEdit, withFramesCrop } from './framesnodes.mjs'
import { grainPrompt } from './grain.mjs'
import { isVideoFile } from './history.mjs'
import { swapFiles } from './image.mjs'
import { captionsOf, captionTimes, cutFilm, cutPrompt, cutsIn, editSeconds, hasMontage, measurePrompt, readFacts, wordCaptions, wordsIn } from './montage.mjs'
import { mp4Info } from './mp4.mjs'
import { MUSIC_TEMPLATE, musicPrompt } from './music.mjs'
import { simulatedCard } from './run.mjs'
import { songUnder, wavBytes } from './soundmix.mjs'
import { SPEAK_TEMPLATE, speakPrompt } from './speak.mjs'
import { editTimeline, joinedTimeline } from './timeline.mjs'
import { fitTrim, onWhole, trimFacts } from './trim.mjs'
import { lineSeconds, songAt, STUDIO_KINDS, studioKind, studioOf } from './studios.mjs'
import { gluePrompt, videoParts } from './upscale.mjs'
import { VIDEO_TEMPLATE, videoPrompt } from './video.mjs'

/** @typedef {import('./history.mjs').Entry} Entry */
/** @typedef {import('./actions.mjs').CreateJob} CreateJob */
/** @typedef {{ signal: AbortSignal, queued: (id: string) => void, done: () => void }} Job */
/**
 * Registra as ações de filmar e montar.
 * @param {{
 *   inputDir: string,
 *   installed: (dirs: string[]) => Promise<Map<string, Set<string>>>,
 *   isThere: (have: Map<string, Set<string>>, m: { name: string, directory: string }, template: string) => boolean,
 *   boot: () => Promise<unknown>,
 *   getEngine: () => { url: string } | undefined,
 *   track: (key: string) => Job,
 *   uploadImage: (bytes: Uint8Array, prefix?: string, maxMb?: number) => Promise<string>,
 *   readHistory: () => Entry[],
 *   addHistory: (entries: Entry[]) => void,
 *   outputFile: (name: unknown) => string,
 *   dropFile: (file: string) => void,
 *   soundSource: (input: any) => string,
 *   seedOf: (v: unknown) => number,
 *   editFiles: () => Promise<{ encoder: string }>,
 *   framesNodesNow: () => Promise<ReturnType<typeof import('./framesnodes.mjs').framesNodes>>,
 *   engineNow: () => string,
 *   knownNodes: () => Promise<Record<string, any>>,
 *   readSettings: () => import('./settings.mjs').Settings,
 *   toolInfo: (name: string) => Promise<{ template: string, size: number, missing: number } | null>,
 *   editInfo: () => Promise<{ missing: number } | null>,
 *   readTemplate: (name: string) => any,
 *   loadTemplates: () => Promise<{ name: string, models: { directory: string, name: string }[] }[]>,
 *   templatesDir: () => string,
 *   swapsNow: (template: string) => Record<string, string>,
 *   cloud: () => ReturnType<typeof import('./cloudhost.mjs').createCloud>,
 *   filmShot: ReturnType<typeof import('./accounthost.mjs').accountHost>['filmShot'],
 *   toEnglish: (text: string, model: string, hint: { foreign?: boolean, edit?: boolean }, job: { signal: AbortSignal, queued: (id: string) => void, started: () => void }) => Promise<string>,
 *   filmPlan: ReturnType<typeof import('./directorhost.mjs').directorHost>['filmPlan'],
 *   filmEntry: ReturnType<typeof import('./directorhost.mjs').directorHost>['filmEntry'],
 *   filmFormat: ReturnType<typeof import('./directorhost.mjs').directorHost>['filmFormat'],
 *   action: import('./actions.mjs').DefineAction,
 *   createAction: import('./actions.mjs').DefineCreate,
 * }} deps
 */
export function shootHost({ inputDir, installed, isThere, boot, getEngine, track, uploadImage, readHistory, addHistory, outputFile, dropFile, soundSource, seedOf, editFiles, framesNodesNow, engineNow, knownNodes, readSettings, toolInfo, editInfo, readTemplate, loadTemplates, templatesDir, swapsNow, cloud, filmShot, toEnglish, filmPlan, filmEntry, filmFormat, action, createAction }) {
  /** O fluxo pronto que filma os planos de cada studio. @param {import('./studios.mjs').StudioKind} kind */
  const filmTemplate = kind => ({ wan: VIDEO_TEMPLATE, talk: CAROUSEL_VIDEO, song: SPEAK_TEMPLATE })[studioOf(kind).film]
  /** Os modelos grandes cabem neste PC. Nas provas, FRAMES_VRAM_GB e FRAMES_RAM_GB fazem o papel da placa e da memória dele. */
  const fitsHere = () => cameraFits(simulatedCard(readSettings().vramGb ?? 0, process.env.FRAMES_VRAM_GB).vramGb, Number(process.env.FRAMES_RAM_GB) || Math.round(os.totalmem() / 2 ** 30))
  /**
   * A câmera boa de um studio sem som: a do Anime (camera.mjs) ou a do Cinema e do Anúncio (cinema.mjs). Se cabe neste PC e quanto falta
   * baixar. null: o studio não tem uma, ou o motor não tem os nós.
   * @param {import('./studios.mjs').StudioKind} kind @returns {Promise<{ name: string, fits: boolean, missing: number, size: number } | null>}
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
      name: anime ? CAMERA_DOWNLOAD : CINEMA_DOWNLOAD, fits: fitsHere(), missing: left.length, size: left.reduce((n, f) => n + f.size, 0) }
  }
  /**
   * O som de verdade do Anime e do Cinema (filmsound.mjs): se cabe neste PC e quanto falta baixar. null: o motor não tem os nós. Só foi medido em 16 GB,
   * a mesma conta da câmera do Anime. @returns {Promise<{ template: string, fits: boolean, missing: number, size: number } | null>}
   */
  async function filmSoundInfo() {
    await boot()
    if (!canSound(await knownNodes())) return null
    const have = await installed(FILM_SOUND_FILES.map(f => f.directory))
    const left = FILM_SOUND_FILES.filter(f => !have.get(f.directory)?.has(f.name))
    return { template: FILM_SOUND_DOWNLOAD, fits: fitsHere(), missing: left.length, size: left.reduce((n, f) => n + f.size, 0) }
  }
  /** O tamanho de verdade de um vídeo pronto (o primeiro plano pode ser da nuvem). @param {string} file */
  const mp4Size = file => {
    const head = mp4Info(readFileSync(outputFile(file)))
    return head ? { width: head.width, height: head.height } : {}
  }

  /**
   * O plano com som, no LTX-2.3: no Drama ele faz a voz, a boca e o som do lugar; no Clipe recebe o trecho dele da música.
   * @param {any} input @param {import('./director.mjs').FilmPlan} plan @param {any} run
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
   * @param {any} input @param {import('./director.mjs').FilmPlan} plan @param {CreateJob['run']} run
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

  /** O plano do Cinema e do Anúncio na câmera boa (cinema.mjs). @param {any} input @param {import('./director.mjs').FilmPlan} plan @param {CreateJob['run']} run */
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

  /** O som do Anime e do Cinema feito pelo LTX: se cabe neste PC e o que falta baixar. */
  action('frames:director-sound', { name: 'director.sound', description: 'Whether the models that make the sound of an anime or cinema film fit and are installed, and their size.', risk: 'read', ui: true, input: obj() }, filmSoundInfo)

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
      const engine = getEngine()
      if (!engine) throw new Error(tr('The engine is not running.'))
      const plan = await filmPlan(input.plan, english)
      const { film } = studioOf(plan.studio)
      if (film !== 'wan') return soundShot(input, plan, run)
      const camera = await cameraInfo(studioKind(plan.studio))
      if (camera?.fits && !camera.missing) return plan.studio === 'anime' ? cameraShot(input, plan, run) : cinemaShot(input, plan, run)
      const t = (await loadTemplates()).find(x => x.name === VIDEO_TEMPLATE)
      if (!t) throw new Error(tr('The video workflow did not come with the installed engine.'))
      const have = await installed(t.models.map(m => m.directory))
      if (t.models.some(m => !isThere(have, m, t.name))) throw new Error(tr('Download the video model first (Wan 2.2 5B).'))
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

  /** Pedidos pagos a caminho do OpenRouter, ainda sem resposta. @type {Set<string>} */
  const sending = new Set()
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
      // O filme já guarda este número: até o pedido sair ou ser recusado, ele não é um pedido perdido.
      const order = String(input.order)
      sending.add(order)
      try {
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
        await filmShot(body, { prompt, model: m.id, name: m.name, seconds, ratio: format, size: cloudSize(m), film: String(input.film).slice(0, 40), shot: n, order }, cost)
      } finally {
        sending.delete(order)
      }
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
        if (e) return [o, { state: 'ready', file: e.file, seconds: e.duration }]
        const job = jobs.find(j => j.order === o || j.id === o)
        return [o, job ? { state: 'making', pct: job.pct, paused: job.paused, sending: job.sending, loose: job.loose } : sending.has(o) ? { state: 'making', sending: true } : { state: 'lost' }]
      }),
    )
  })

  /**
   * Como o som do filme é feito: o que a pessoa escolheu ou, sem escolha, o rápido. null: os efeitos simples da montagem no Anime e os planos
   * como foram filmados no Cinema, também para o filme que veio com outra escolha de um PC em que os modelos cabem (um backup): a tela já o mostra como Simples.
   * @param {unknown} asked @returns {Promise<import('./filmsound.mjs').SoundWay | null>}
   */
  async function soundWay(asked) {
    if (asked === 'simple') return null
    const info = await filmSoundInfo()
    if (!info?.fits || info.missing) return null
    return asked === 'best' ? 'best' : 'fast'
  }

  /**
   * O som do filme, em várias idas ao motor: a barra da fila anda pelo todo (mais a montagem, que vem depois), e o tempo conta só o
   * que rodou. Uma nova tentativa de um som não faz a barra voltar.
   * @param {{ plan: import('./director.mjs').FilmPlan, edit: import('./montage.mjs').Edit, files: string[], way: import('./filmsound.mjs').SoundWay, take: number, music: boolean, song?: string, songFrom: number }} o
   *   take: outra tentativa do mesmo filme @param {CreateJob['run']} run
   */
  async function soundOf({ plan, edit, files, way, take, music, song, songFrom }, run) {
    const runs = soundWindows(edit).length + hitsOf(edit, plan).length + (song || music ? 1 : 0)
    let done = 0
    let spent = 0
    /** @param {Record<string, any>} graph @returns {Promise<import('./flac.mjs').Pcm>} */
    const hear = async graph => {
      const { outputs, seconds } = await run(graph, { kinds: ['audio'], part: [Math.min(done++, runs - 1), runs + 1] })
      spent += seconds
      if (!outputs[0]) throw new Error(tr('The engine finished without returning the sound.'))
      return decodeFlac(outputs[0].bytes)
    }
    const seconds = editSeconds(edit)
    const pcm = await filmSound({
      plan, edit, files, way, music, make: hear, seed: (edit.seed + take * 7919) >>> 0,
      // A música da pessoa pode ser MP3 ou outro: o motor abre, corta e devolve em FLAC.
      song: song ? await hear({ song: { class_type: 'LoadAudio', inputs: { audio: song } }, part: { class_type: 'TrimAudioDuration', inputs: { audio: ['song', 0], start_index: songFrom, duration: seconds } }, out: { class_type: 'PreviewAudio', inputs: { audio: ['part', 0] } } }) : null,
      compose: async o => {
        const { prompt } = musicPrompt(readTemplate(MUSIC_TEMPLATE), await knownNodes(), o)
        for (const n of Object.values(prompt)) if (n.class_type === 'SaveAudioAdvanced') Object.assign(n, { class_type: 'PreviewAudio', inputs: { audio: n.inputs.audio } })
        return hear(prompt)
      },
    })
    return { pcm, seconds: spent, runs }
  }
  /**
   * A trilha com a voz dos vídeos da pessoa por cima (songUnder), ou null quando nenhum deles tem som. O que os modelos pagos mandaram de
   * som continua dando lugar à trilha. @param {{ audio: string, start: number }} song @param {Entry[]} clips
   * @param {{ file: string, audio: boolean, picture: number, trim: import('./trim.mjs').Trim | null }[]} facts @param {CreateJob['run']} run
   */
  async function ownOver(song, clips, facts, run) {
    let seconds = 0
    const own = facts.map((f, i) => ({ ...f, at: (seconds += f.picture) - f.picture, mine: f.audio && clips[i].tool === 'photo' })).filter(f => f.mine)
    if (!own.length) return null
    let [done, spent] = [0, 0]
    // O motor abre qualquer formato, corta e devolve em FLAC.
    const hear = async (/** @type {string} */ audio, /** @type {number} */ from, /** @type {number} */ length) => {
      const got = await run({ sound: { class_type: 'LoadAudio', inputs: { audio } }, part: { class_type: 'TrimAudioDuration', inputs: { audio: ['sound', 0], start_index: from, duration: length } }, out: { class_type: 'PreviewAudio', inputs: { audio: ['part', 0] } } }, { kinds: ['audio'], part: [done++, own.length + 2] })
      spent += got.seconds
      if (!got.outputs[0]) throw new Error(tr('The engine finished without returning the sound.'))
      return decodeFlac(got.outputs[0].bytes)
    }
    const music = await hear(song.audio, song.start, seconds)
    /** @type {Parameters<typeof songUnder>[1]} */
    const voices = []
    // Desde o começo do vídeo, e o corte é feito aqui: o motor dá erro quando o som acaba antes do pedaço que ficou.
    for (const f of own) voices.push({ pcm: await hear(`${f.file} [output]`, 0, (f.trim?.[0] ?? 0) + f.picture), from: f.trim?.[0] ?? 0, at: f.at, seconds: f.picture })
    return { pcm: songUnder(music, voices, seconds), seconds: spent, runs: done }
  }
  /** O som pronto, na pasta de entrada do motor. Quem chama apaga. @param {import('./flac.mjs').Pcm} pcm */
  function trackFile(pcm) {
    const track = `frames_som_${crypto.randomUUID()}.wav`
    writeFileSync(path.join(inputDir, track), wavBytes(pcm))
    return track
  }
  /** O que cada plano filmado tem, medido no motor. @param {string[]} files @param {CreateJob['run']} run */
  async function measureShots(files, run) {
    let text = ''
    await run(measurePrompt(files), { onOutputs: o => (text = String(o.out?.text?.[0] ?? '')) })
    const facts = readFacts(text, files.length)
    if (!facts) throw new Error(tr('The engine finished without returning the video.'))
    return facts
  }
  /** Os mesmos planos dão a mesma montagem e o mesmo som. @param {string[]} files */
  const seedOfShots = files => files.reduce((n, f) => (n * 31 + [...f].reduce((a, c) => a + c.charCodeAt(0), 0)) >>> 0, 7)

  /**
   * O filme montado com os cortes do studio (montage.mjs).
   * @param {any} input a entrada de director.film @param {Entry[]} clips @param {(import('./trim.mjs').Trim | null)[]} trims @param {string | undefined} audio a trilha, como o LoadAudio lê
   * @param {CreateJob['run']} run @param {AbortSignal} signal
   */
  async function editFilm(input, clips, trims, audio, run, signal) {
    const plan = await filmPlan({ ...input.cut.plan, studio: input.studio }, null)
    if (plan.shots.length !== clips.length) throw new Error(tr('Invalid request.'))
    const files = clips.map(e => e.file)
    const measured = await measureShots(files, run)
    // Golpe filmado na câmera do Anime: o quadro do contato se sabe, não se adivinha pelo movimento.
    const facts = measured.map((f, i) => trimFacts({ ...f, ...(Number.isInteger(clips[i].contact) && Number(clips[i].contact) < f.frames - 1 ? { contact: Number(clips[i].contact) } : {}), ...(clips[i].tool === 'photo' ? { own: true } : {}) }, trims[i]))
    /** @type {{ shot: number, text: string, png: Uint8Array, words?: Uint8Array[] }[]} */
    const captions = input.cut.captions ?? []
    const byWord = captions.length > 0 && captions.every(c => c.words)
    if (byWord && captions.some(c => c.words?.length !== wordsIn(c.text).words.length)) throw new Error(tr('Invalid request.'))
    // Sem legenda na imagem, os tempos são calculados do mesmo jeito: é deles que sai o arquivo .srt.
    const texts = captions.length ? captions : captionsOf(plan)
    const wanted = Math.max(0, Number(input.song?.start) || 0)
    const whole = Number(input.song?.length) || 0
    const edit = onWhole(cutFilm(plan, facts, {
      calm: !!input.cut.calm,
      captions: texts,
      seed: seedOfShots(files),
      // O começo recua até a música dar para o filme inteiro, como na montagem simples.
      music: audio ? seconds => (whole ? Math.min(wanted, Math.max(0, whole - seconds)) : wanted) : null,
    }), trims)
    const said = captionTimes(edit, texts)
    if (!captions.length) edit.captions = []
    if (byWord) edit.captions.push(...wordCaptions(edit, texts))
    const way = plan.studio === 'anime' ? await soundWay(input.cut.sound) : null
    /** @type {string | undefined} */
    let track
    /** @type {string[]} */
    const layers = []
    try {
      for (const png of [...captions.map(c => c.png), ...(byWord ? captions.flatMap(c => c.words ?? []) : [])]) {
        layers.push(await uploadImage(png, 'frames_legenda', 5))
        if (signal.aborted) throw new Error(tr('Generation canceled.'))
      }
      // O som vem antes da imagem: é o que pode falhar, e a montagem em si é rápida.
      let spent = 0
      /** @type {{ part?: [number, number] }} */
      const steps = {}
      if (way) {
        const { pcm, seconds, runs } = await soundOf({ plan, edit, files, way, take: Number(input.cut.take) || 0, music: input.cut.music !== false, song: audio, songFrom: edit.music?.start ?? 0 }, run)
        if (signal.aborted) throw new Error(tr('Generation canceled.'))
        track = trackFile(pcm)
        Object.assign(edit, { effects: [], music: { start: 0, gain: 1, under: 1 } })
        Object.assign(steps, { part: [runs, runs + 1] })
        spent = seconds
      }
      const { outputs, seconds: cutting } = await run(cutPrompt(files, edit, layers, track ?? audio), steps)
      const seconds = cutting + spent
      const video = outputs.find(o => o.type === 'output' && !o.subfolder && isVideoFile(o.filename))
      if (!video) throw new Error(tr('The engine finished without returning the video.'))
      /** @type {Entry} */
      const entry = { kind: 'video', file: video.filename, prompt: String(input.title ?? '').slice(0, 80) || tr('Film'), seed: 0, steps: 0, cfg: 0, width: edit.width, height: edit.height, duration: Math.round(editSeconds(edit) * 10) / 10, model: [...new Set(clips.map(e => e.model))].join(' + '), seconds, at: Date.now(), engine: engineNow(), director: String(input.film).slice(0, 40), cuts: cutsIn(edit), timeline: editTimeline(edit, files), ...(way ? { sound: way } : {}), ...(said.length ? { captions: said } : {}) }
      addHistory([entry])
      return entry
    } finally {
      for (const l of [...layers, ...(track ? [track] : [])]) rmSync(path.join(inputDir, path.basename(l)), { force: true })
    }
  }

  /**
   * O filme juntado, com o grão: em partes, por causa da memória, e com o som dele. O de antes e as partes, que levam o `tag` no nome, são apagados.
   * @param {string} file @param {string} tag @param {any} run @param {number} from quantas idas ao motor já houve
   */
  async function grained(file, tag, run, from) {
    const head = mp4Info(readFileSync(outputFile(file)))
    if (!head) throw new Error(tr('The engine finished without returning the video.'))
    const parts = videoParts({ width: head.width, height: head.height, seconds: head.picture, factor: 2, gan: false })
    let spent = 0
    const save = async (/** @type {Record<string, unknown>} */ graph, /** @type {number} */ i) => {
      const { outputs, seconds } = await run(graph, { part: [from + i, from + parts.length + 1] })
      const video = outputs.find((/** @type {any} */ o) => o.type === 'output' && !o.subfolder && isVideoFile(o.filename))
      if (!video) throw new Error(tr('The engine finished without returning the video.'))
      spent += seconds
      return /** @type {string} */ (video.filename)
    }
    try {
      /** @type {string[]} */
      const made = []
      for (const [i, part] of parts.entries()) made.push(await save(grainPrompt(file, part, i + 1, tag), i))
      const whole = gluePrompt(made, head.audio ? file : null, head.picture)
      whole.save.inputs.filename_prefix = 'Frames_film'
      return { file: await save(whole, parts.length), seconds: spent }
    } finally {
      // Pelo nome: ao cancelar, o motor ainda pode terminar de gravar a parte da vez. Por isso, de novo depois.
      const sweep = () => {
        for (const f of readdirSync(path.dirname(outputFile(file)))) if (f.startsWith(`Frames_part_${tag}`)) dropFile(outputFile(f))
      }
      sweep()
      setTimeout(sweep, 15_000).unref()
    }
  }

  createAction(
    'frames:director-film',
    {
      name: 'director.film',
      description: 'Make one video out of the shots of a film, in order, with an optional song as the soundtrack. trims: the part of a shot that stays, in seconds of its video. grain: a light film grain over the whole film (Cinema, Ad and Music video). cut: edit it (Anime and Short drama) or make its sound (Cinema); without it, the shots are joined as they are.',
      risk: 'create',
      ui: true,
      args: ['...'],
      input: obj({ film: str(40), title: str(80), clips: list(str(300), MAX_SHOTS), trims: list(obj({ shot: int(0, MAX_SHOTS - 1), from: num(0), to: num(0) }, ['shot', 'from', 'to']), MAX_SHOTS), studio: oneOf(STUDIO_KINDS), song: anyObject, grain: bool, cut: obj({ plan: anyObject, calm: bool, sound: oneOf(['best', 'fast', 'simple']), music: bool, take: int(0, 9999), captions: list(obj({ shot: int(0, MAX_SHOTS - 1), text: str(120), png: bytes, words: list(bytes, 40) }, ['shot', 'text', 'png']), 80) }, ['plan']) }, ['film', 'clips']),
    },
    async (input, { job: { run, signal } }) => {
      const clips = (Array.isArray(input?.clips) ? input.clips : []).map((/** @type {unknown} */ f) => filmEntry(f, 'video'))
      if (clips.length < 2) throw new Error(tr('Invalid request.'))
      const kind = studioKind(input?.studio)
      // Planos da nuvem e vídeos da pessoa vêm noutro tamanho, e com som onde os do PC são mudos: o cabeçalho de cada arquivo diz, e só o que difere é refeito.
      const facts = clips.map((/** @type {Entry} */ e, /** @type {number} */ i) => {
        const head = mp4Info(readFileSync(outputFile(e.file)))
        const seconds = head?.seconds || Number(e.duration) || 0
        const asked = input.trims?.find((/** @type {{ shot: number }} */ t) => t.shot === i)
        // O som pode ir além da imagem: o corte é contado nela, senão sobraria um pedaço sem nenhum quadro.
        const trim = asked ? fitTrim([asked.from, asked.to], head?.picture || seconds) : null
        return { file: e.file, width: head?.width ?? e.width, height: head?.height ?? e.height, duration: trim ? trim[1] - trim[0] : seconds, picture: trim ? trim[1] - trim[0] : head?.picture || seconds, fps: head?.frames ? head.frames / head.picture : 24, audio: !!head?.audio, cloud: e.tool === 'cloud' || e.tool === 'photo', trim }
      })
      const trims = facts.map((/** @type {{ trim: import('./trim.mjs').Trim | null }} */ f) => f.trim)
      const length = clips.reduce((/** @type {number} */ s, /** @type {Entry} */ e, /** @type {number} */ i) => s + (trims[i] ? facts[i].duration : Number(e.duration) || 0), 0)
      // O filme pode ter crescido depois da escolha: o começo recua até a música dar para ele inteiro. No Clipe não: cada boca já foi
      // feita com o trecho dela, contado do começo escolhido.
      const latest = kind !== 'clip' && Number(input?.song?.length) > 0 ? Math.max(0, Number(input.song.length) - length) : Infinity
      const song = input?.song ? { audio: soundSource(input.song), start: Math.min(latest, Math.max(0, Number(input.song.start) || 0)), seconds: length, voices: kind === 'drama' } : undefined
      // A montagem (montage.mjs): o motor mede os planos, o app decide os cortes e o motor monta. Motor sem os nós (o ComfyUI de reserva,
      // um Frames Engine antigo): os planos são juntados, e a entrada sem `cuts` diz isso à tela.
      if (input?.cut && hasMontage(kind)) {
        await boot()
        if (canEdit(await framesNodesNow())) return await editFilm(input, clips, trims, song?.audio, run, signal)
      }
      // Um filme começado com uma câmera e terminado com outra também tem tamanhos diferentes.
      const mixed = facts.some((/** @type {{ cloud: boolean, width: number, height: number }} */ f) => f.cloud || f.width !== facts[0].width || f.height !== facts[0].height)
      // O Cinema sai mudo da câmera: o som é feito para o filme inteiro, no tempo dos planos como estão, e entra por cima deles.
      const way = input?.cut && kind === 'cinema' ? await soundWay(input.cut.sound) : null
      /** @type {{ pcm: import('./flac.mjs').Pcm, seconds: number, runs: number } | null} */
      let sound = null
      if (way) {
        const plan = await filmPlan({ ...input.cut.plan, studio: kind }, null)
        if (plan.shots.length !== clips.length) throw new Error(tr('Invalid request.'))
        const files = clips.map((/** @type {Entry} */ e) => e.file)
        const edit = onWhole(wholeEdit((await measureShots(files, run)).map((f, i) => trimFacts(f, trims[i])), seedOfShots(files)), trims)
        sound = await soundOf({ plan, edit, files, way, take: Number(input.cut.take) || 0, music: input.cut.music !== false, song: song?.audio, songFrom: song?.start ?? 0 }, run)
      } else if (song && !song.voices && kind !== 'clip') sound = await ownOver(song, clips, facts, run)
      if (signal.aborted) throw new Error(tr('Generation canceled.'))
      const track = sound && trackFile(sound.pcm)
      const graph = joinPrompt(mixed ? fitClips(facts) : facts.map((/** @type {{ file: string, trim: import('./trim.mjs').Trim | null }} */ f) => (f.trim ? { file: f.file, trim: f.trim } : f.file)), sound && track ? { audio: track, start: 0, seconds: sound.pcm.channels[0].length / sound.pcm.rate, voices: false } : song)
      const tag = crypto.randomUUID().slice(0, 8)
      if (input.grain) graph.save.inputs.filename_prefix = `Frames_part_${tag}`
      const { outputs, seconds: joining } = await run(graph, sound ? { part: [sound.runs, sound.runs + 1] } : {}).finally(() => track && rmSync(path.join(inputDir, track), { force: true }))
      const joined = outputs.find(o => o.type === 'output' && !o.subfolder && isVideoFile(o.filename))
      if (!joined) throw new Error(tr('The engine finished without returning the video.'))
      const grain = input.grain ? await grained(joined.filename, tag, run, (sound?.runs ?? 0) + 1) : null
      const video = grain?.file ?? joined.filename
      const seconds = joining + (sound?.seconds ?? 0) + (grain?.seconds ?? 0)
      // O tempo do arquivo, não o pedido: cada vídeo do Wan traz um quadro a mais.
      const duration = Math.round(facts.reduce((/** @type {number} */ n, /** @type {{ duration: number }} */ f) => n + f.duration, 0) * 10) / 10
      /** @type {Entry} */
      const entry = { kind: 'video', file: video, prompt: String(input?.title ?? '').slice(0, 80) || tr('Film'), seed: 0, steps: 0, cfg: 0, width: clips[0].width, height: clips[0].height, duration, ...(mp4Size(video)), model: [...new Set(clips.map((/** @type {Entry} */ e) => e.model))].join(' + '), seconds, at: Date.now(), engine: engineNow(), director: String(input.film).slice(0, 40), timeline: joinedTimeline(facts.map((/** @type {{ file: string, trim: import('./trim.mjs').Trim | null, picture: number }} */ f) => ({ file: f.file, from: f.trim?.[0] ?? 0, seconds: f.picture })), facts[0].fps), ...(way ? { sound: way } : {}) }
      addHistory([entry])
      return entry
    },
  )
}

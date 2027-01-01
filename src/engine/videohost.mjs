// @ts-check
// Vídeo no PC: a aba Vídeo (Wan 2.2 5B), Estender, GIF e o último quadro. Ampliar vídeo é do toolhost.mjs; os planos do Studio, do shoothost.mjs.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { tr } from '../i18n.mjs'
import { bytes, int, num, obj, oneOf, orNull, str } from './actions.mjs'
import { encodeGif, frameOf, framePrompt, gifTiming, LOOP_FORMATS, LOOP_SIZES, loopPrompt, loopSize, videoSeconds } from './animation.mjs'
import { fitClips, joinPrompt } from './director.mjs'
import { isVideoFile, keepParams, pngSize } from './history.mjs'
import { swapFiles } from './image.mjs'
import { mp4Info } from './mp4.mjs'
import { makeSmaller } from './smaller.mjs'
import { extendGraph, extendSize, VIDEO_TEMPLATE, videoPrompt } from './video.mjs'

/** @typedef {import('./history.mjs').Entry} Entry */
/** @typedef {import('./templates.mjs').ModelFile} ModelFile */
/** @typedef {import('./actions.mjs').CreateJob} CreateJob */
/**
 * Registra as ações de vídeo.
 * @param {{
 *   inputDir: string,
 *   outputDir: string,
 *   getEngine: () => { url: string } | undefined,
 *   boot: () => Promise<unknown>,
 *   loadTemplates: () => Promise<{ name: string, size: number, models: ModelFile[] }[]>,
 *   installed: (dirs: string[]) => Promise<Map<string, Set<string>>>,
 *   isThere: (have: Map<string, Set<string>>, m: ModelFile, template: string) => boolean,
 *   templatesDir: () => string,
 *   knownNodes: () => Promise<Record<string, any>>,
 *   swapsNow: (template: string) => Record<string, string>,
 *   framesNodesNow: () => Promise<ReturnType<typeof import('./framesnodes.mjs').framesNodes>>,
 *   engineNow: () => string,
 *   promptFields: Record<string, any>,
 *   loraList: any,
 *   readyLoras: (input: any) => Promise<any>,
 *   useLoras: (prompt: any, loras: any) => void,
 *   withStyle: (input: any) => (text: string) => string,
 *   seedOf: (v: unknown) => number,
 *   uploadImage: (bytes: Uint8Array, prefix?: string, maxMb?: number) => Promise<string>,
 *   pixelsOf: (bytes: Uint8Array | Buffer) => import('./edit.mjs').Pixels,
 *   readHistory: () => Entry[],
 *   addHistory: (entries: Entry[]) => void,
 *   outputFile: (name: unknown) => string,
 *   dropFile: (file: string) => boolean,
 *   action: import('./actions.mjs').DefineAction,
 *   createAction: import('./actions.mjs').DefineCreate,
 * }} deps
 */
export function videoHost({ inputDir, outputDir, getEngine, boot, loadTemplates, installed, isThere, templatesDir, knownNodes, swapsNow, framesNodesNow, engineNow, promptFields, loraList, readyLoras, useLoras, withStyle, seedOf, uploadImage, pixelsOf, readHistory, addHistory, outputFile, dropFile, action, createAction }) {
  // Vídeo: Wan 2.2 5B, montado a partir do fluxo pronto que vem com o motor.

  action('frames:video-status', { name: 'video.status', description: 'Whether the Video tab model is installed, and what is missing.', risk: 'read', input: obj() }, async () => {
    await boot()
    const t = (await loadTemplates()).find(x => x.name === VIDEO_TEMPLATE)
    if (!t) return { available: false, ready: false, missing: [], size: 0 }
    const have = await installed(t.models.map(m => m.directory))
    const missing = t.models.filter(m => !isThere(have, m, t.name)).map(m => m.name)
    return { available: true, ready: !missing.length, missing, size: t.size, template: t.name }
  })

  /**
   * Um vídeo do Wan 2.2 5B, da aba Vídeo ou do Estender (extend: o quadro de onde ele parte e o tamanho). Não grava no Histórico.
   * @param {any} input @param {CreateJob} job @param {{ image: string, size: [number, number] }} [extend] @returns {Promise<Entry>}
   */
  async function wanVideo(input, { run, english }, extend) {
    await boot()
    const engine = getEngine()
    if (!engine) throw new Error(tr('The engine is not running.'))
    const t = (await loadTemplates()).find(x => x.name === VIDEO_TEMPLATE)
    if (!t) throw new Error(tr('The video workflow did not come with the installed engine.'))
    const have = await installed(t.models.map(m => m.directory))
    if (t.models.some(m => !isThere(have, m, t.name))) throw new Error(tr('Download the video model first (Wan 2.2 5B).'))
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
      ...(input?.smaller ? { smaller: input.smaller } : {}),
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
    (asked, { job }) =>
      makeSmaller(asked, job.signal, async input => {
        const entry = await wanVideo(input, job)
        addHistory([entry])
        return entry
      }),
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

  /** Primeiro nome livre na pasta de saída, no padrão do motor (Prefixo_00001_.ext). */
  const freeOutputName = (/** @type {string} */ prefix, /** @type {string} */ ext) => {
    for (let n = 1; ; n++) {
      const name = `${prefix}_${String(n).padStart(5, '0')}_.${ext}`
      if (!existsSync(path.join(outputDir, name))) return name
    }
  }

  // Animação (animation.mjs): GIF ou WebP animado de um vídeo do histórico, sem som. O WebP sai do motor;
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
    const size = /** @type {import('./animation.mjs').LoopSize} */ (Object.hasOwn(LOOP_SIZES, String(input?.size)) ? input.size : 'medium')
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
    const entry = { tool: 'loop', parent: video.file, file, prompt: video.prompt, seed: video.seed, model: format === 'gif' ? 'GIF' : 'WebP', width, height, steps: 0, cfg: 0, duration: video.duration, seconds: done.seconds, at: Date.now(), engine: engineNow(), graph }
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
      const entry = { tool: 'frame', parent: video.file, file: made.filename, prompt: video.prompt, seed: video.seed, model: video.model, width, height, steps: 0, cfg: 0, seconds: done.seconds, at: Date.now() }
      addHistory([entry])
      return entry
    },
  )
}

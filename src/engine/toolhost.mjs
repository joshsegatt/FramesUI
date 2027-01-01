// @ts-check
// As ferramentas de imagem e vídeo: Ampliar, Remover fundo, Fundo novo, Editar, Expandir, Trocar a luz e o mapa de Guiar por uma foto. A conta de
// cada uma mora no arquivo dela (upscale.mjs, edit.mjs...); aqui, o caminho do pedido: a imagem que entra, o motor e o Histórico.
import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { nativeImage } from 'electron'
import { tr } from '../i18n.mjs'
import { bool, bytes, int, num, obj, oneOf, orNull, str } from './actions.mjs'
import { backdropPrompt, BACKDROPS, fillBlur, smallPrompt } from './backdrop.mjs'
import { runGraph } from './client.mjs'
import { anyPeople, CONTROL_KINDS, controlDownload, controlFiles, controlSize, guideNodes, peoplePrompt } from './control.mjs'
import { CUTOUT_MODEL, CUTOUT_TEMPLATE, cutoutPrompt } from './cutout.mjs'
import { blendPatch, bounds, changedMask, cropPaint, EDIT_ENCODER_TEMPLATE, EDIT_ENCODERS, EDIT_MODEL, EDIT_SIZES, EDIT_STEPS, EDIT_TEMPLATE, editPlan, editPrompt, fadeEdges, findEdit, KLEIN_MODEL, KLEIN_VAE, over, paintedPatch, pastePrompt, roomAround, shrinks } from './edit.mjs'
import { EXPAND_ANCHORS, EXPAND_FORMATS, expandPlan, expandPrompt } from './expand.mjs'
import { withFramesCrop } from './framesnodes.mjs'
import { hasAlpha, isVideoFile, pngSize, withTextOf } from './history.mjs'
import { swapFiles } from './image.mjs'
import { letteringPrompt, MAX_LETTERING, MAX_TRIES, readPrompt, readSystem, readText, textScore } from './lettering.mjs'
import { mp4Info } from './mp4.mjs'
import { carryLight, LIGHT_FROM, LIGHT_NAMES, relightPrompt } from './relight.mjs'
import { PICK_MODEL, PICK_SIZE, PICK_TOOL, pickPrompt as objectPrompt, subjectPrompt } from './select.mjs'
import { exact1440, GAN_MODEL, GAN_SIZE, GAN_TEMPLATE, ganPrompt, gluePrompt, LIGHT_VRAM, MAX_PIXELS, MAX_VIDEO_PIXELS, MAX_VIDEO_SECONDS, onVideo, UPSCALE_MODEL, UPSCALE_TEMPLATE, upscalePrompt, upscalerFor, videoParts, wholeVideo } from './upscale.mjs'

/** @typedef {import('./history.mjs').Entry} Entry */
/** @typedef {import('./templates.mjs').ModelFile} ModelFile */
/**
 * Registra as ações das ferramentas e devolve o que o Vídeo, o Som, o Carrossel e o Studio também usam.
 * @param {{
 *   inputDir: string,
 *   outputDir: string,
 *   getEngine: () => { url: string } | undefined,
 *   boot: () => Promise<unknown>,
 *   loadTemplates: () => Promise<{ name: string, size: number, models: ModelFile[] }[]>,
 *   installed: (dirs: string[]) => Promise<Map<string, Set<string>>>,
 *   isThere: (have: Map<string, Set<string>>, m: { name: string, directory: string }, template?: string) => boolean,
 *   uploadImage: (bytes: Uint8Array, prefix?: string, maxMb?: number) => Promise<string>,
 *   sourceFields: Record<string, any>,
 *   readSettings: () => import('./settings.mjs').Settings,
 *   readHistory: () => Entry[],
 *   addHistory: (entries: Entry[]) => void,
 *   outputFile: (name: unknown) => string,
 *   dropFile: (file: string) => void,
 *   engineNow: () => string,
 *   newSeed: () => number,
 *   swapsNow: (template?: string) => Record<string, string>,
 *   framesNodesNow: () => Promise<ReturnType<typeof import('./framesnodes.mjs').framesNodes>>,
 *   writeLog: (line: string) => void,
 *   action: import('./actions.mjs').DefineAction,
 *   createAction: import('./actions.mjs').DefineCreate,
 * }} deps
 */
export function toolHost({ inputDir, outputDir, getEngine, boot, loadTemplates, installed, isThere, uploadImage, sourceFields, readSettings, readHistory, addHistory, outputFile, dropFile, engineNow, newSeed, swapsNow, framesNodesNow, writeLog, action, createAction }) {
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
    const engine = getEngine()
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
      const engine = getEngine()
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
    return { upscale: upscale && { ...upscale, maxPixels: MAX_PIXELS, maxVideoPixels: MAX_VIDEO_PIXELS, gan: gan && { ...gan, size: gan.size || GAN_SIZE }, light: !!vram && vram < LIGHT_VRAM }, cutout: await toolInfo(CUTOUT_TEMPLATE), edit: await editInfo(), pick, guide: await guideInfo() }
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
      const engine = getEngine()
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
      description: 'Upscale a video from the history 2x or 4x, up to 4K and one minute, keeping its sound. exact: 1440p, for a video close to 16:9 or 9:16 (1440x2560 or 2560x1440, cut at the edge); factor is then ignored. engine: seedvr2 (recreates detail) or gan (Real-ESRGAN: fast, light); without it, the one that suits the card.',
      risk: 'create',
      args: ['...'],
      input: obj({ file: str(300), factor: oneOf([2, 4]), exact: oneOf(['1440p']), engine: oneOf(['seedvr2', 'gan']) }, ['file']),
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
      const size = input?.exact ? exact1440(width, height) : null
      if (input?.exact && !size) throw new Error(tr('This video cannot be made 1440p: it has another shape, or it is already that large.'))
      const factor = size?.factor ?? (input?.factor === 4 ? 4 : 2)
      if (!(width * height > 0) || (size ? size.width * size.height : width * height * factor ** 2) > MAX_VIDEO_PIXELS) throw new Error(tr('This video is already too large to upscale.'))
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
        for (const [i, part] of parts.entries()) made.push(await save(onVideo(base, from.file, part, tag, size), { part: [i, parts.length] }))
        const file = await save(gluePrompt(made, head.audio ? from.file : null, length))
        /** @type {Entry} */
        const entry = { kind: 'video', file, tool: 'upscale', factor, prompt: from.prompt, seed: gan ? 0 : seed, steps: 0, cfg: 0, ...(size ? { width: size.width, height: size.height } : { width: width * factor, height: height * factor }), duration: Math.round(length * 10) / 10, model: gan ? GAN_MODEL : UPSCALE_MODEL, graph: wholeVideo(base, from.file, size), parent: from.file, seconds: spent, at: Date.now(), engine: engineNow() }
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
      const kind = /** @type {import('./backdrop.mjs').Backdrop} */ (old?.backdrop?.kind ?? (BACKDROPS.includes(input?.kind) ? input.kind : 'color'))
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
        // Quem abre a foto é o motor, como no recorte: aqui a do celular viria deitada, e WebP não abre.
        const engine = getEngine()
        if (!engine) throw new Error(tr('The engine is not running.'))
        const [opened] = await runGraph(engine.url, smallPrompt(String(cut.startImage), size))
        const photo = nativeImage.createFromBuffer(opened?.bytes ?? Buffer.alloc(0))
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
  /** @param {Uint8Array | Buffer} bytes PNG @returns {import('./edit.mjs').Pixels} */
  const pixelsOf = bytes => {
    const image = nativeImage.createFromBuffer(Buffer.from(bytes))
    if (image.isEmpty()) throw new Error(tr('The engine finished without returning an image.'))
    return { data: image.toBitmap(), ...image.getSize() }
  }

  /**
   * O resultado no tamanho da foto, com o detalhe dela (carryLight), quando o pedido traz a foto de volta (nó before): regrava o arquivo,
   * com o pedido ao motor que o motor pôs dentro dele.
   * @template {{ outputs: { node: string, type: string, filename: string, bytes: Uint8Array }[] }} T
   * @param {T} done @param {import('./edit.mjs').Pixels} [redrawn] a imagem editada como saiu do modelo; sem ela, o resultado é uma troca de luz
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
    /** @type {import('./edit.mjs').Paint | null} */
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
    await requireKlein(tr('Download FLUX.2 Klein first: it is the model that expands and relights.'))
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

  return { toolInfo, toolSource, editFiles, editInfo, requireKlein, guidePhoto, hasPeople, pixelsOf }
}

// @ts-check
// Carrossel, o que usa o motor: planejar, gerar cada slide, o slide em vídeo e a conferência contra a capa. O que fica no disco (o kit da marca, os
// documentos e exportar) é do carouselhost.mjs.
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { getLang, tr } from '../i18n.mjs'
import { bool, bytes, int, list, obj, oneOf, str } from './actions.mjs'
import { EYES, REPLY_LANGS } from './agent.mjs'
import { appPrompt, appSpec } from './app.mjs'
import { CAROUSEL_TEMPLATES, templateOf, withTemplate } from './carousel-templates.mjs'
import { CAROUSEL_FORMATS, CAROUSEL_VIDEO, carouselPrompt, carouselSystem, checkPrompt, checkSystem, MAX_PANORAMA, MAX_SLIDES, MIN_SLIDES, PANORAMA_FILL, panoramaPrompt, readCarousel, readCheck, slidePrompt, unsafeScene, VIDEO_SECONDS, videoFormat, videoText, withOverlay } from './carousel.mjs'
import { EDIT_MODEL, EDIT_STEPS, EDIT_TEMPLATE } from './edit.mjs'
import { withFramesCrop } from './framesnodes.mjs'
import { isVideoFile } from './history.mjs'
import { REF_KINDS } from './reference.mjs'
import { GAN_FILE, MAX_PIXELS } from './upscale.mjs'

/** @typedef {import('./history.mjs').Entry} Entry */
/** @typedef {{ name: string, type: string, label: string, sees: boolean }} Brain */
/**
 * Registra as ações de planejar e gerar.
 * @param {{
 *   getEngine: () => { url: string } | undefined,
 *   boot: () => Promise<unknown>,
 *   textBrain: (use: import('./textmodels.mjs').Use) => Promise<Brain | null>,
 *   agentBrain: (list: [string, string][]) => Promise<Brain | null>,
 *   askBrain: (brain: Brain, system: string, prompt: string, opts: { images?: { file: string, cut?: boolean, folder?: 'output' | 'temp' | 'input', mp?: number }[], max?: number, job: { signal: AbortSignal, queued: (id: string) => void }, live?: (text: string) => void }) => Promise<string>,
 *   track: (key: string) => { signal: AbortSignal, queued: (id: string) => void, done: () => void },
 *   writeLog: (line: string) => void,
 *   sourceFields: Record<string, any>,
 *   requireKlein: (missing: string) => Promise<unknown>,
 *   editFiles: () => Promise<{ encoder: string }>,
 *   toolSource: (input: any) => any,
 *   seedOf: (v: unknown) => number,
 *   engineNow: () => string,
 *   addHistory: (entries: Entry[]) => void,
 *   readHistory: () => Entry[],
 *   outputFile: (name: unknown) => string,
 *   installed: (dirs: string[]) => Promise<Map<string, Set<string>>>,
 *   uploadImage: (bytes: Uint8Array, prefix?: string, maxMb?: number) => Promise<string>,
 *   framesNodesNow: () => Promise<ReturnType<typeof import('./framesnodes.mjs').framesNodes>>,
 *   appTemplate: (name: unknown) => Promise<{ t: { name: string, model: string }, missing: unknown[] }>,
 *   readTemplate: (name: string) => any,
 *   knownNodes: () => Promise<Record<string, any>>,
 *   action: import('./actions.mjs').DefineAction,
 *   createAction: import('./actions.mjs').DefineCreate,
 * }} deps
 */
export function slideHost({ getEngine, boot, textBrain, agentBrain, askBrain, track, writeLog, sourceFields, requireKlein, editFiles, toolSource, seedOf, engineNow, addHistory, readHistory, outputFile, installed, uploadImage, framesNodesNow, appTemplate, readTemplate, knownNodes, action, createAction }) {
  // Carrossel para Instagram (src/engine/carousel.mjs): o modelo de texto local planeja os slides; cada slide é uma imagem do Klein
  // na fila, com a capa como referência de estilo; o documento (texto, ordem, legenda) fica em data/carousels (carouselhost.mjs), e o
  // texto é desenhado pela tela. Cada slide entra no Histórico como imagem comum, com carousel e slide.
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
      if (!brain) throw new Error(tr('The text model that writes this is not on your computer yet. Download one in Settings > Performance.'))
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
      const format = /** @type {import('./carousel.mjs').CarouselFormat} */ (Object.hasOwn(CAROUSEL_FORMATS, String(input?.format)) ? input.format : '4:5')
      const scene = await english(String(input?.scene ?? '').trim().slice(0, 800), EDIT_TEMPLATE)
      if (!scene) throw new Error(tr('Write what you want to generate.'))
      const look = input?.look ? await english(String(input.look).trim().slice(0, 400), EDIT_TEMPLATE) : ''
      // A mesma régua do plano vale para a cena que a pessoa reescreveu: carrossel é para um feed público.
      if (unsafeScene(`${scene} ${look}`)) throw new Error(tr('This picture is not allowed in a carousel: it is not safe for a public feed.'))
      // Foto de uma pessoa só entra com a confirmação de que quem aparece nela autorizou (a tela pede antes).
      if ((Array.isArray(input?.anchors) ? input.anchors : []).some((/** @type {any} */ a) => a?.kind === 'character') && input?.consent !== true)
        throw new Error(tr('Confirm that the person in the photo agreed to appear in the carousel.'))
      const seed = seedOf(input?.seed)
      const place = /** @type {import('./carousel.mjs').Place} */ (['top', 'middle', 'bottom'].includes(input?.place) ? input.place : Number(input.slide) === 0 ? 'bottom' : 'top')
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
      /** @type {{ image: string, kind: import('./reference.mjs').RefKind, width: number, height: number }[]} */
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
      const engine = getEngine()
      if (!engine) throw new Error(tr('The engine is not running.'))
      const { t, missing } = await appTemplate(CAROUSEL_VIDEO)
      if (missing.length) throw new Error(tr("Download this workflow's models first ({0} missing).", missing.length))
      const spec = appSpec(readTemplate(t.name), await knownNodes())
      const picture = spec.controls.find(c => c.kind === 'image')
      if (!picture) throw new Error(tr("The engine's video workflow changed and no longer opens: {0}", 'image'))
      const format = /** @type {import('./carousel.mjs').CarouselFormat} */ (Object.hasOwn(CAROUSEL_FORMATS, String(input?.format)) ? input.format : '4:5')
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
}

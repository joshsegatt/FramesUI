// @ts-check
// Foto ou vídeo da própria pessoa num plano do Studio (own.mjs), o lado do app: guardar no Histórico, só com a autorização de quem aparece.
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { tr } from '../i18n.mjs'
import { bool, bytes, num, obj, oneOf, str } from './actions.mjs'
import { FILM_FORMATS, filmSize } from './director.mjs'
import { withFramesCrop } from './framesnodes.mjs'
import { pngSize } from './history.mjs'
import { mp4Info } from './mp4.mjs'
import { OWN_STEP, ownParts, ownPrompt } from './own.mjs'
import { MIN_TRIM } from './trim.mjs'
import { gluePrompt } from './upscale.mjs'

/** @typedef {import('./history.mjs').Entry} Entry */
/** @typedef {{ readHistory: () => Entry[], addHistory: (entries: Entry[]) => void, outputFile: (name: unknown) => string }} Shelf */

const MAX_PHOTO = 150
const MAX_CLIP = 500
/** Começo do nome da cópia do vídeo na pasta de entrada, que só existe enquanto ele é preparado. */
const COPY = 'frames_meu_video_'
const titleOf = (/** @type {unknown} */ name, /** @type {string} */ none) => path.basename(String(name)).replace(/\.[a-z0-9]{1,5}$/i, '').slice(0, 200).trim() || none

/**
 * Uma foto do PC (já redesenhada em PNG pela tela) no Histórico, com o nome do arquivo. A mesma foto duas vezes é a mesma entrada.
 * @param {Shelf} shelf @param {unknown} name @param {Uint8Array} image @param {number} maxPixels @returns {Entry}
 */
export function keepPhoto({ readHistory, addHistory, outputFile }, name, image, maxPixels) {
  const png = Buffer.from(image)
  const isPng = png.length > 33 && png.length <= MAX_PHOTO * 2 ** 20 && png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  const [width, height] = isPng ? pngSize(png) : [0, 0]
  if (!(width > 0 && height > 0 && width * height <= maxPixels)) throw new Error(tr('I could not open this image. Use PNG, JPG or WEBP.'))
  const file = `Frames_photo_${createHash('sha256').update(png).digest('hex').slice(0, 16)}.png`
  const before = readHistory().find(e => e.file === file)
  if (before && existsSync(outputFile(file))) return before
  writeFileSync(outputFile(file), png)
  /** @type {Entry} */
  const entry = { file, prompt: titleOf(name, tr('Photo')), tool: 'photo', seed: 0, steps: 0, cfg: 0, model: '', width, height, seconds: 0, at: Date.now() }
  addHistory([entry])
  return entry
}

/**
 * Registra as ações do Studio que põem uma foto ou um vídeo da pessoa num plano.
 * @param {Shelf & {
 *   inputDir: string, outputDir: string, maxPixels: number,
 *   boot: () => Promise<unknown>,
 *   dropFile: (file: string) => void,
 *   framesNodesNow: () => Promise<ReturnType<typeof import('./framesnodes.mjs').framesNodes>>,
 *   engineNow: () => string,
 *   action: import('./actions.mjs').DefineAction,
 *   createAction: import('./actions.mjs').DefineCreate,
 * }} deps
 */
export function ownHost({ inputDir, outputDir, maxPixels, boot, dropFile, framesNodesNow, engineNow, action, createAction, ...shelf }) {
  /** Tira os arquivos de uma pasta que começam assim; o que está preso pelo motor fica para a próxima vez. @param {string} dir @param {string} start */
  const sweep = (dir, start) => {
    if (existsSync(dir)) for (const f of readdirSync(dir)) if (f.startsWith(start)) dropFile(path.join(dir, f))
  }
  // O app fechou no meio: a cópia do vídeo da pessoa não fica guardada.
  sweep(inputDir, COPY)

  const allowed = (/** @type {unknown} */ consent) => {
    if (consent !== true) throw new Error(tr('Confirm that everyone who appears in it agreed to be in the film.'))
  }

  action(
    'frames:director-own-photo',
    { name: 'director.ownphoto', description: 'Keep a photo from this computer (PNG, already in the shape of the film) as the first frame of a shot.', risk: 'create', ui: true, args: ['...'], input: obj({ name: str(300), image: bytes, consent: bool }, ['name', 'image']) },
    ({ name, image, consent }) => {
      allowed(consent)
      return keepPhoto(shelf, name, image, maxPixels)
    },
  )

  createAction(
    'frames:director-own-video',
    {
      name: 'director.ownvideo',
      description: 'Use a video from this computer (MP4 or MOV) as a shot of a film: up to 20 seconds of it, from a chosen start, in the size of the film and with its own sound.',
      risk: 'create',
      ui: true,
      args: ['...'],
      input: obj({ name: str(300), video: bytes, format: oneOf(FILM_FORMATS), from: num(0), at: num(0, 1), consent: bool }, ['name', 'video', 'format']),
    },
    async (input, { job: { run, signal } }) => {
      allowed(input.consent)
      const { video } = input
      if (!(video instanceof Uint8Array) || video.length > MAX_CLIP * 2 ** 20) throw new Error(tr('The video is invalid or too large (up to {0} MB).', MAX_CLIP))
      const info = mp4Info(video)
      if (!info) throw new Error(tr('Use an MP4 or MOV video.'))
      if (info.picture < MIN_TRIM) throw new Error(tr('This video is too short.'))
      await boot()
      const tag = randomUUID().slice(0, 8)
      const file = `${COPY}${tag}.mp4`
      const [width, height] = filmSize(input.format)
      const from = Math.floor(Math.min(input.from ?? 0, info.picture - MIN_TRIM) / OWN_STEP) * OWN_STEP
      const parts = ownParts(info, from)
      const seconds = parts.reduce((n, p) => n + p.duration, 0)
      const has = await framesNodesNow()
      let spent = 0
      let kept = false
      const save = async (/** @type {import('./own.mjs').Prompt} */ graph, /** @type {[number, number]} */ part) => {
        const { outputs, seconds: took } = await run(graph, { part })
        if (signal.aborted) throw new Error(tr('Generation canceled.'))
        spent += took
        const named = (/** @type {RegExp} */ type) => outputs.find(o => o.type === 'output' && !o.subfolder && type.test(o.filename))?.filename
        const made = named(/\.mp4$/i)
        if (!made) throw new Error(tr('The engine finished without returning the video.'))
        return { made, still: named(/\.png$/i) }
      }
      try {
        mkdirSync(inputDir, { recursive: true })
        writeFileSync(path.join(inputDir, file), video)
        const made = []
        for (const [i, part] of parts.entries()) made.push(await save(withFramesCrop(ownPrompt(file, part, info, [width, height], input.at ?? 0.5, tag, i === 0), has), [i, parts.length + 1]))
        const still = made[0].still
        if (!still) throw new Error(tr('The engine finished without returning the video.'))
        const whole = gluePrompt(made.map(m => m.made), info.audio ? file : null, seconds)
        // O som sai do arquivo da pessoa, no mesmo pedaço da imagem.
        if (whole.sound) Object.assign(whole.sound.inputs, { audio: file })
        if (whole.cut) Object.assign(whole.cut.inputs, { start_index: from })
        whole.save.inputs.filename_prefix = `Frames_own_${tag}`
        const { made: clip } = await save(whole, [parts.length, parts.length + 1])
        const base = { prompt: titleOf(input.name, tr('Video')), tool: /** @type {const} */ ('photo'), seed: 0, steps: 0, cfg: 0, model: '', width, height, at: Date.now(), engine: engineNow() }
        /** @type {Entry} */
        const frame = { ...base, file: still, seconds: 0 }
        /** @type {Entry} */
        const entry = { ...base, kind: 'video', file: clip, duration: Math.round(seconds * 10) / 10, seconds: spent }
        shelf.addHistory([entry, frame])
        kept = true
        return { ...entry, frame }
      } finally {
        // Pelo nome: ao cancelar, o motor ainda pode estar lendo a cópia ou gravando o pedaço da vez. Por isso, de novo depois.
        const clear = () => {
          sweep(inputDir, file)
          sweep(outputDir, `Frames_part_${tag}`)
          // Sem terminar, nada do vídeo da pessoa fica para trás.
          if (!kept) sweep(outputDir, `Frames_own_${tag}`)
        }
        clear()
        setTimeout(clear, 15_000).unref()
      }
    },
  )
}

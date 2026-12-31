// @ts-check
// A página Som: o áudio enviado, a foto que fala ou canta e a música.
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { tr } from '../i18n.mjs'
import { bool, bytes, int, num, obj, oneOf, orNull, str } from './actions.mjs'
import { isVideoFile } from './history.mjs'
import { needsConsent } from './origin.mjs'
import { audioType, MUSIC_MODEL, MUSIC_SECONDS, MUSIC_TEMPLATE, musicPrompt, SONG_LANGS } from './music.mjs'
import { SPEAK_SECONDS, SPEAK_SIZES, SPEAK_TEMPLATE, speakPrompt, speakText } from './speak.mjs'

/** @typedef {import('./history.mjs').Entry} Entry */
/**
 * Registra as ações de som e devolve quem lê o áudio de um pedido.
 * @param {{
 *   inputDir: string,
 *   getEngine: () => { url: string } | undefined,
 *   boot: () => Promise<unknown>,
 *   readTemplate: (name: string) => any,
 *   knownNodes: () => Promise<Record<string, any>>,
 *   engineNow: () => string,
 *   toolInfo: (name: string) => Promise<{ template: string, size: number, missing: number } | null>,
 *   toolSource: (input: any) => any,
 *   sourceFields: Record<string, any>,
 *   seedOf: (v: unknown) => number,
 *   uploadImage: (bytes: Uint8Array, prefix?: string, maxMb?: number) => Promise<string>,
 *   readHistory: () => Entry[],
 *   addHistory: (entries: Entry[]) => void,
 *   outputFile: (name: unknown) => string,
 *   action: import('./actions.mjs').DefineAction,
 *   createAction: import('./actions.mjs').DefineCreate,
 * }} deps
 */
export function soundHost({ inputDir, getEngine, boot, readTemplate, knownNodes, engineNow, toolInfo, toolSource, sourceFields, seedOf, uploadImage, readHistory, addHistory, outputFile, action, createAction }) {
  // Página Som (src/renderer/Sound.tsx): a pessoa da foto fala ou canta um áudio (speak.mjs) e música nova a partir de estilo e
  // letra (music.mjs). O áudio enviado fica na pasta de entrada do motor, como as fotos.
  const MAX_AUDIO = 100
  action(
    'frames:upload-audio',
    { name: 'audio.upload', description: 'Send an MP3, WAV, FLAC, OGG or M4A file (up to 100 MB) to the engine input folder; returns its name, to use in sound.speak.', risk: 'create', args: ['bytes'], input: obj({ bytes }, ['bytes']) },
    async ({ bytes }) => {
      await boot()
      const engine = getEngine()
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
      description: `Make the person of a picture say or sing an audio, with the lips following it (LTX-2.3), as a video of up to ${SPEAK_SECONDS} seconds with that audio. Picture: a history file or a photo. Audio: audioName from audio.upload, or audioFile, a song of the history. start and seconds choose the part of the audio. A photo of a real person, sent now or by image.upload, needs consent: true, only after the user says that the person in it agreed; the user confirms it on a card in the FramesUI window.`,
      risk: 'create',
      args: ['...'],
      input: obj({ ...sourceFields, imageName: orNull(str(300)), audioName: orNull(str(300)), audioFile: orNull(str(300)), start: num(0, 36000), seconds: num(1, SPEAK_SECONDS), prompt: str(2000), format: oneOf(Object.keys(SPEAK_SIZES)), quality: oneOf(['draft', 'full']), seed: orNull(int(0, 2 ** 32 - 1)), consent: bool }, ['seconds']),
    },
    async (input, { origin, job: { run, english } }) => {
      const info = await toolInfo(SPEAK_TEMPLATE)
      if (!info) throw new Error(tr('The video workflow did not come with the installed engine.'))
      if (info.missing) throw new Error(tr('Download the talking photo model first.'))
      const audio = soundSource(input)
      const reuse = input?.imageName ? path.basename(String(input.imageName)) : null
      if (reuse && !existsSync(path.join(inputDir, reuse))) throw new Error(tr('The first frame from that generation is no longer on this computer.'))
      const source = reuse ? null : toolSource(input)
      if (needsConsent({ consent: input?.consent, origin, reuse: !!reuse, entry: source?.entry }, file => readHistory().find(e => e.file === file))) throw new Error(tr('Confirm that the person in the photo agreed to appear.'))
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

  return { soundSource }
}

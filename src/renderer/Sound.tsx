// Som: a pessoa de uma foto fala ou canta um áudio, com a boca acompanhando (src/engine/speak.mjs), e música nova a partir do estilo e
// da letra (src/engine/music.mjs). O que a pessoa montou fica fora do componente: sair da página não perde a foto nem a letra.
import { DownloadSimpleIcon, ImageIcon, MusicNotesIcon, PauseIcon, PlayIcon, UploadSimpleIcon, UserSoundIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type CSSProperties, type DragEvent } from 'react'
import { Download } from './cue/Download'
import { downloadText, halted } from '../engine/speed.mjs'
import { msg, num, tr } from '../i18n.mjs'
import { Consent } from './Consent'
import { FileButton } from './FileButton'
import { src } from './Gallery'
import { newRun, runShare, runState, type Run } from './queue'
import { secs, size } from './fit'
import { Hero, Reel } from './Stage'
import { useLoops } from './StudioKit'
import clip from './assets/studio/card-clip.mp4'
import clipImg from './assets/studio/card-clip.jpg'
import street from './assets/studio/card-drama.mp4'
import streetImg from './assets/studio/card-drama.jpg'
import letter from './assets/studio/drama.mp4'
import letterImg from './assets/studio/drama.jpg'
import rain from './assets/vitrine/chuva.mp4'
import rainImg from './assets/vitrine/chuva.jpg'
import silk from './assets/vitrine/seda.mp4'
import silkImg from './assets/vitrine/seda.jpg'
import type { Downloading, Entry, SoundStatus } from './frames'
import { useKept } from './kept'
import { message } from './message'

// Cenas com gente, feitas no próprio app (origem em assets/studio e assets/vitrine).
const REEL = [
  { video: silk, image: silkImg },
  { video: street, image: streetImg },
  { video: clip, image: clipImg },
  { video: letter, image: letterImg },
  { video: rain, image: rainImg },
]

/** O mesmo teto do motor (SPEAK_SECONDS em speak.mjs). */
const MAX_TALK = 10
const AUDIO = 'audio/mpeg,audio/wav,audio/x-wav,audio/flac,audio/ogg,audio/mp4,.mp3,.wav,.flac,.ogg,.opus,.m4a'
const SONG_LANGS = [['en', 'English'], ['pt', 'Português'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['ja', '日本語'], ['zh', '中文'], ['ru', 'Русский']] as const
const STYLES: [string, string][] = [
  [msg('Pop'), 'upbeat pop, bright synths, punchy drums, catchy female vocal, polished production'],
  [msg('Acoustic'), 'warm acoustic folk, fingerpicked guitar, soft intimate male vocal, light percussion'],
  [msg('Electronic'), 'driving electronic dance, deep bass, arpeggiated synths, build-ups and drops'],
  [msg('Orchestra'), 'epic cinematic orchestra, strings and brass, big drums, slow build, emotional'],
  [msg('Hip-hop'), 'hip-hop, boom bap drums, deep bass, soulful sample, confident rap vocal'],
  [msg('Bossa nova'), 'bossa nova, nylon guitar, soft brushes, mellow female vocal, relaxed'],
]

interface Sound {
  name: string
  seconds: number
  /** 0 a 1, para desenhar a onda. */
  peaks: number[]
  url: string
  /** Já na pasta do motor, ou uma música do Histórico. */
  audioName?: string
  audioFile?: string
}
const work = {
  tab: 'talk' as 'talk' | 'music',
  photo: null as { url: string; name: string; bytes: Uint8Array } | null,
  /** Quem aparece na foto autorizou; vale só para a foto escolhida. */
  consent: false,
  sound: null as Sound | null,
  start: 0,
  length: MAX_TALK,
  scene: '',
  format: '9:16',
  quality: 'full' as 'draft' | 'full',
  style: '',
  lyrics: '',
  seconds: 60,
  language: '',
  /** O resultado aberto no palco; vazio, o palco mostra a vitrine. */
  pick: '',
}
/** Só o nome do som escolhido: os bytes não servem a quem pergunta. */
export const soundWork = () => work.sound?.audioName

/** Duração e volume do áudio, lidos dele mesmo. */
export async function readSound(bytes: ArrayBuffer) {
  const audio = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(bytes)
  const data = audio.getChannelData(0)
  const n = 160
  const peaks = Array.from({ length: n }, (_, i) => {
    let top = 0
    for (let k = Math.floor((i * data.length) / n); k < Math.floor(((i + 1) * data.length) / n); k += 16) top = Math.max(top, Math.abs(data[k]))
    return top
  })
  const loud = Math.max(0.01, ...peaks)
  return { seconds: audio.duration, peaks: peaks.map(p => p / loud) }
}
/** O mesmo limite do processo principal: conferido antes de abrir o arquivo na memória. */
export const MAX_AUDIO_MB = 100
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const QUIET = Array<number>(160).fill(0)

/** A onda, com o trecho escolhido aceso (from e to) ou o que já tocou (at), de 0 a 1. */
export function Wave({ peaks, from, to, at }: { peaks: number[]; from?: number; to?: number; at?: number }) {
  return (
    <div className="wave" aria-hidden="true">
      {peaks.map((p, i) => {
        const x = (i + 0.5) / peaks.length
        const lit = at !== undefined ? x <= at : from !== undefined && to !== undefined && x >= from && x <= to
        return <i key={i} style={{ height: `${Math.max(4, p * 100)}%` }} data-lit={lit || undefined} />
      })}
    </div>
  )
}

/** Toca um áudio do Histórico, com a onda dele. */
function Player({ entry }: { entry: Entry }) {
  const el = useRef<HTMLAudioElement>(null)
  const [on, setOn] = useState(false)
  const [at, setAt] = useState(0)
  const [wave, setWave] = useState<{ seconds: number; peaks: number[] } | null>(null)
  useEffect(() => {
    let live = true
    fetch(src(entry))
      .then(r => r.arrayBuffer())
      .then(readSound)
      .then(w => live && setWave(w), () => {})
    return () => {
      live = false
    }
  }, [entry.file])
  const total = wave?.seconds ?? entry.duration ?? 0
  return (
    <div className="player" data-player>
      <audio ref={el} src={src(entry)} preload="auto" onPlay={() => setOn(true)} onPause={() => setOn(false)} onTimeUpdate={e => setAt(e.currentTarget.currentTime)} />
      <button className="btn round" onClick={() => (on ? el.current?.pause() : void el.current?.play())} aria-label={on ? tr('Pause') : tr('Play')}>
        {on ? <PauseIcon size={18} weight="fill" aria-hidden="true" /> : <PlayIcon size={18} weight="fill" aria-hidden="true" />}
      </button>
      <div className="player-wave">
        <Wave peaks={wave?.peaks ?? QUIET} at={total ? at / total : 0} />
        <input
          type="range"
          min={0}
          max={total || 1}
          step={0.1}
          value={at}
          aria-label={tr('Position in the song')}
          aria-valuetext={clock(at)}
          onChange={e => {
            if (el.current) el.current.currentTime = Number(e.target.value)
            setAt(Number(e.target.value))
          }}
        />
      </div>
      <span>
        {clock(at)} / {clock(Math.round(total))}
      </span>
    </div>
  )
}

interface Props {
  history: Entry[]
  runs: Run[]
  engine: 'on' | 'waking' | 'asleep'
  downloads: Record<string, Downloading>
  /** A música aberta pelo Histórico. */
  opened: Entry | null
  enqueue: (run: Run) => void
  leave: (id: string) => void
  onResults: (entries: Entry[]) => void
  onOpenVideo: (e: Entry) => void
}

export function SoundPage({ history, runs, engine, downloads, opened, enqueue, leave, onResults, onOpenVideo }: Props) {
  const [w, setW] = useState(() => ({ ...work }))
  const set = (p: Partial<typeof work>) => {
    Object.assign(work, p)
    setW({ ...work })
  }
  const [status, setStatus] = useState<SoundStatus | null>(null)
  const [failed, setError] = useKept('sound.error', '')
  /** A leitura ao abrir a página: some quando uma dá certo. */
  const [unread, setUnread] = useState('')
  const error = failed || unread
  const [reading, setReading] = useState(false)
  const trial = useRef<HTMLAudioElement>(null)
  const loops = useLoops<HTMLDivElement>()
  const top = useRef<HTMLElement>(null)
  const show = (file: string) => {
    set({ pick: file })
    top.current?.scrollIntoView({ block: 'start' })
  }

  const names = [status?.speak?.template, status?.music?.template].join()
  useEffect(() => {
    let live = true
    const read = () => void window.api.soundStatus().then(s => live && (setStatus(s), setUnread('')), err => live && setUnread(message(err)))
    read()
    const off = window.api.onDownload(ev => {
      if ('error' in ev && names.split(',').includes(ev.template)) setError(ev.error)
      if (!('file' in ev)) read()
    })
    return () => {
      live = false
      off()
    }
  }, [names])
  useEffect(() => {
    if (!opened) return
    set({ tab: 'music', pick: opened.file })
  }, [opened])

  const songs = history.filter(e => e.kind === 'audio')
  const talks = history.filter(e => e.tool === 'speak')
  const results = w.tab === 'music' ? songs : talks
  const shown = results.find(e => e.file === w.pick) ?? null
  const info = w.tab === 'music' ? status?.music : status?.speak
  const dl = info ? downloads[info.template] : undefined
  const mine = runs.filter(r => r.id.startsWith(`sound-${w.tab}-`))

  const takePhoto = async (file: File | undefined) => {
    if (!file) return
    setError('')
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return setError(tr('Use a PNG, JPG or WEBP image.'))
    if (work.photo) URL.revokeObjectURL(work.photo.url)
    set({ photo: { url: URL.createObjectURL(file), name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }, consent: false })
  }
  const useSound = (s: Sound) => {
    if (work.sound?.url.startsWith('blob:')) URL.revokeObjectURL(work.sound.url)
    set({ sound: s, start: 0, length: Math.min(MAX_TALK, Math.floor(s.seconds * 2) / 2) })
  }
  const loading = async (job: () => Promise<void>) => {
    setError('')
    setReading(true)
    try {
      await job()
    } catch (err) {
      setError(message(err))
    } finally {
      setReading(false)
    }
  }
  const takeAudio = (file: File | undefined) =>
    file &&
    loading(async () => {
      if (file.size > MAX_AUDIO_MB * 2 ** 20) throw new Error(tr('The audio is invalid or too large (up to {0} MB).', num(MAX_AUDIO_MB)))
      const raw = await file.arrayBuffer()
      const bytes = new Uint8Array(raw.slice(0)) // decodeAudioData esvazia o original
      const read = await readSound(raw).catch(() => {
        throw new Error(tr('This audio does not open. Use an MP3, WAV, FLAC, OGG or M4A file.'))
      })
      if (read.seconds < 1) throw new Error(tr('This audio is shorter than 1 second.'))
      const audioName = await window.api.uploadAudio(bytes)
      useSound({ name: file.name, ...read, url: URL.createObjectURL(file), audioName })
    })
  const takeSong = (e: Entry) =>
    loading(async () => {
      useSound({ name: e.prompt, ...(await readSound(await (await fetch(src(e))).arrayBuffer())), url: src(e), audioFile: e.file })
      set({ tab: 'talk' })
    })
  const onDrop = (ev: DragEvent) => {
    ev.preventDefault()
    ev.stopPropagation()
    for (const f of ev.dataTransfer.files) void (f.type.startsWith('image/') ? takePhoto(f) : takeAudio(f))
  }

  const queued = async (tab: 'talk' | 'music', label: string, call: (run: string) => Promise<Entry>) => {
    const run = `sound-${tab}-${crypto.randomUUID().slice(0, 18)}`
    setError('')
    enqueue(newRun(run, 'video', label))
    try {
      const e = await call(run)
      onResults([e])
      set({ pick: e.file })
    } catch (err) {
      setError(message(err))
    } finally {
      leave(run)
    }
  }
  const sungIn = w.language || (SONG_LANGS.find(([c]) => c === window.api.lang.lang.slice(0, 2))?.[0] ?? 'en')
  const s = w.sound
  // O trecho nunca passa do fim do áudio.
  const longest = s ? Math.max(1, Math.min(MAX_TALK, Math.floor(s.seconds * 2) / 2)) : MAX_TALK
  const length = Math.min(w.length, longest)
  const start = s ? Math.min(w.start, Math.max(0, s.seconds - length)) : 0
  const talk = () =>
    queued('talk', tr('Talking photo'), run =>
      window.api.speak(run, {
        image: w.photo!.bytes,
        name: w.photo!.name,
        ...(s!.audioFile ? { audioFile: s!.audioFile } : { audioName: s!.audioName! }),
        start,
        seconds: length,
        prompt: w.scene.trim(),
        format: w.format,
        quality: w.quality,
        consent: w.consent,
      }),
    )
  const sing = () => queued('music', tr('Music'), run => window.api.music(run, { style: w.style.trim(), lyrics: w.lyrics.trim(), seconds: w.seconds, ...(w.lyrics.trim() ? { language: sungIn } : {}) }))
  const listen = () => {
    const a = trial.current
    if (!a) return
    if (!a.paused) return a.pause()
    a.currentTime = start
    void a.play()
  }

  const formats = ['9:16', '1:1', '16:9']
  const go = !status ? (
    <span />
  ) : !info ? (
    <p className="muted sound-none">{tr('This tool did not come with the installed engine.')}</p>
  ) : info.missing ? (
    dl ? (
      <Download label={tr('Downloading {0}', w.tab === 'talk' ? tr('Talking photo') : tr('Music'))} text={downloadText(dl)} pct={dl.pct} waiting={halted(dl)} onCancel={() => void window.api.cancelDownload(info.template)} />
    ) : (
      <button className="btn studio-write" onClick={() => void window.api.download(info.template, true).catch(err => setError(message(err)))} data-sound-download>
        <DownloadSimpleIcon size={18} aria-hidden="true" />
        {tr('Download the model · {0}', size(info.size))}
      </button>
    )
  ) : (
    <button className="btn primary studio-write" disabled={w.tab === 'talk' ? !w.photo || !w.consent || !s || reading : !w.style.trim()} onClick={() => void (w.tab === 'talk' ? talk() : sing())} data-sound-go>
      {w.tab === 'talk' ? <UserSoundIcon size={18} weight="fill" aria-hidden="true" /> : <MusicNotesIcon size={18} weight="fill" aria-hidden="true" />}
      {w.tab === 'talk' ? tr('Make the video') : tr('Make the song')}
    </button>
  )
  return (
    <div className="page stage-page sound" data-sound={w.tab} ref={loops} onDragOver={e => e.preventDefault()} onDrop={onDrop}>
      <div className="studio">
        <header className="studio-stage" ref={top}>
          {shown || mine.length ? (
            <section className="sound-stage" aria-label={tr('Result')}>
              <h1 className="sr-only">{tr('Sound')}</h1>
          {mine.map(r => {
            const state = runState(runs, r, engine, 0)
            return (
              <div key={r.id} className="sound-run" data-sound-run>
                <p role="status">
                  <span className="spinner" aria-hidden="true" />
                  <b>{state.title}</b> <span>{state.detail}</span>
                </p>
                <div className="batch-bar">
                  <i style={{ width: `${(runShare(r)?.total ?? 0) * 100}%` }} />
                </div>
                <button className="btn small" onClick={() => void window.api.cancel(r.id)}>
                  {tr('Cancel')}
                </button>
              </div>
            )
          })}
              {shown && (
            <figure data-sound-result={shown.file}>
              {shown.kind === 'audio' ? <Player key={shown.file} entry={shown} /> : <video key={shown.file} src={src(shown)} controls loop playsInline aria-label={shown.prompt} />}
              <figcaption>
                <b>{shown.prompt}</b>
                {shown.lyrics && <p className="sound-lyrics">{shown.lyrics}</p>}
                {shown.kind === 'audio' ? (
                  <button className="btn small" onClick={() => void takeSong(shown)} data-use-song>
                    <UserSoundIcon size={16} aria-hidden="true" />
                    {tr('Use in Talking photo')}
                  </button>
                ) : (
                  <button className="btn small" onClick={() => onOpenVideo(shown)}>
                    {tr('Open in Video')}
                  </button>
                )}
              </figcaption>
            </figure>
              )}
            </section>
          ) : (
            <>
              <Reel scenes={REEL} />
              <Hero name={tr('Sound')} title={w.tab === 'talk' ? tr('Give your photo a voice') : tr('From lyrics to a song')}>
                {w.tab === 'talk' ? tr('A photo and an audio become a video: the person speaks or sings it, with the lips following.') : tr('Describe the style, write the lyrics, and the song is made on your computer.')}
              </Hero>
            </>
          )}
          <div className="tabs slide sound-tabs" role="group" aria-label={tr('Sound')} style={{ '--i': w.tab === 'talk' ? 0 : 1, '--n': 2 } as CSSProperties}>
            <button aria-pressed={w.tab === 'talk'} onClick={() => set({ tab: 'talk' })} data-sound-tab="talk">
              {tr('Talking photo')}
            </button>
            <button aria-pressed={w.tab === 'music'} onClick={() => set({ tab: 'music' })} data-sound-tab="music">
              {tr('Music')}
            </button>
          </div>
          <section className="studio-composer sound-card" aria-label={w.tab === 'talk' ? tr('Talking photo') : tr('Music')}>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {w.tab === 'talk' ? (
              <>
                <div className="sound-slots">
                  <div className="sound-photo">
                    {w.photo ? <img src={w.photo.url} alt={w.photo.name} /> : <UserSoundIcon size={32} aria-hidden="true" />}
                    <div>
                      <h2>{tr('The person')}</h2>
                      <p className={w.photo ? 'muted sound-file' : 'muted'}>{w.photo ? w.photo.name : tr('A clear face, looking at the camera, works best. Use photos of people who agreed to it.')}</p>
                      <FileButton className="btn small" onFile={f => void takePhoto(f)}>
                        <ImageIcon size={16} aria-hidden="true" />
                        {w.photo ? tr('Change photo') : tr('Choose photo')}
                      </FileButton>
                      {w.photo && (
                        <Consent checked={w.consent} onChange={consent => set({ consent })}>
                          {tr('The person in this photo agreed to appear in the video.')}
                        </Consent>
                      )}
                    </div>
                  </div>
                  <div className="sound-audio">
                    <h2>{tr('The voice or the song')}</h2>
                {s ? (
                  <>
                    <p className="muted sound-name">
                      {s.name} · {clock(s.seconds)}
                    </p>
                    <Wave peaks={s.peaks} from={start / s.seconds} to={(start + length) / s.seconds} />
                    <audio ref={trial} src={s.url} onTimeUpdate={e => e.currentTarget.currentTime >= start + length && e.currentTarget.pause()} />
                    {s.seconds > length && (
                      <label className="sound-range">
                        <span>{tr('Starts at')}</span>
                        <input type="range" min={0} max={s.seconds - length} step={0.1} value={start} onChange={e => set({ start: Number(e.target.value) })} data-start />
                        <b>{clock(start)}</b>
                      </label>
                    )}
                    {longest > 1 && (
                      <label className="sound-range">
                        <span>{tr('Length')}</span>
                        <input type="range" min={1} max={longest} step={0.5} value={length} onChange={e => set({ length: Number(e.target.value) })} data-length />
                        <b>{secs(length)}</b>
                      </label>
                    )}
                  </>
                ) : (
                  <p className="muted">{tr('MP3, WAV, FLAC, OGG or M4A, up to {0} seconds at a time. A natural voice works better than a robotic one.', num(MAX_TALK))}</p>
                )}
                <div className="sound-row">
                  <FileButton className="btn small" accept={AUDIO} onFile={f => void takeAudio(f)}>
                    <UploadSimpleIcon size={16} aria-hidden="true" />
                    {s ? tr('Change audio') : tr('Choose audio')}
                  </FileButton>
                  {s && (
                    <button className="btn small" onClick={listen}>
                      <PlayIcon size={14} weight="fill" aria-hidden="true" />
                      {tr('Hear this part')}
                    </button>
                  )}
                  {songs.length > 0 && (
                    <span className="field">
                      <select
                        aria-label={tr('A song from the History')}
                        value={s?.audioFile ?? ''}
                        onChange={e => {
                          const song = songs.find(x => x.file === e.target.value)
                          if (song) void takeSong(song)
                        }}
                      >
                        <option value="">{tr('A song from the History')}</option>
                        {songs.slice(0, 50).map(x => (
                          <option key={x.file} value={x.file}>
                            {x.prompt.slice(0, 60)}
                          </option>
                        ))}
                      </select>
                    </span>
                  )}
                  {reading && <span className="spinner" role="status" aria-label={tr('Reading the audio')} />}
                </div>
                  </div>
                </div>
                <div className="studio-composer-main">
                  <label className="field">
                    <span className="sr-only">{tr('Scene and mood (optional)')}</span>
                    <textarea rows={3} maxLength={2000} value={w.scene} onChange={e => set({ scene: e.target.value })} placeholder={`${tr('Scene and mood (optional)')}. ${tr('Example: a singer on a small stage, warm lights, she sings with emotion')}`} data-scene />
                  </label>
                  {go}
                </div>
                <div className="studio-composer-foot">
                  <div className="tabs slide" role="group" aria-label={tr('Format')} style={{ '--i': formats.indexOf(w.format), '--n': 3 } as CSSProperties}>
                    {formats.map(f => (
                      <button key={f} aria-pressed={w.format === f} onClick={() => set({ format: f })} data-format={f}>
                        {f}
                      </button>
                    ))}
                  </div>
                  <div className="studio-named">
                    <span className="studio-label" aria-hidden="true">{tr('Quality')}</span>
                    <div className="tabs slide" role="group" aria-label={tr('Quality')} style={{ '--i': w.quality === 'full' ? 1 : 0, '--n': 2 } as CSSProperties}>
                      <button aria-pressed={w.quality === 'draft'} onClick={() => set({ quality: 'draft' })} data-quality="draft">
                        {tr('Draft')}
                      </button>
                      <button aria-pressed={w.quality === 'full'} onClick={() => set({ quality: 'full' })} data-quality="full">
                        {tr('Standard')}
                      </button>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="sound-row" role="group" aria-label={tr('Style ideas')}>
                  {STYLES.map(([name, text]) => (
                    <button key={name} className="btn small" aria-pressed={w.style === text} onClick={() => set({ style: text })}>
                      {tr(name)}
                    </button>
                  ))}
                </div>
                <div className="studio-composer-main">
                  <label className="field">
                    <span className="sr-only">{tr('Style')}</span>
                    <textarea rows={3} maxLength={1000} value={w.style} onChange={e => set({ style: e.target.value })} placeholder={tr('Genre, instruments, voice and mood: calm bossa nova, nylon guitar, soft female voice')} data-style />
                  </label>
                  {go}
                </div>
                <label className="field">
                  <span>{tr('Lyrics (empty: instrumental)')}</span>
                  <textarea rows={6} maxLength={4000} value={w.lyrics} onChange={e => set({ lyrics: e.target.value })} placeholder={tr('[Verse]\nThe first lines\n\n[Chorus]\nThe part that repeats')} data-lyrics />
                </label>
                <div className="studio-composer-foot">
                  <label className="sound-range">
                    <span>{tr('Length')}</span>
                    <input type="range" min={10} max={240} step={5} value={w.seconds} onChange={e => set({ seconds: Number(e.target.value) })} data-seconds />
                    <b>{clock(w.seconds)}</b>
                  </label>
                  {w.lyrics.trim() && (
                    <label className="field sound-lang">
                      <span>{tr('Sung in')}</span>
                      <select value={sungIn} onChange={e => set({ language: e.target.value })}>
                        {SONG_LANGS.map(([c, n]) => (
                          <option key={c} value={c}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </>
            )}
          </section>
        </header>

        {results.length > 0 && (
          <section className={w.tab === 'talk' ? 'studio-projects' : undefined} aria-labelledby="sound-made">
            <h2 id="sound-made" className="studio-section">
              {w.tab === 'talk' ? tr('Your videos') : tr('Your songs')}
            </h2>
            <ul className={w.tab === 'music' ? 'sound-list' : undefined}>
              {results.slice(0, 12).map(e => (
                <li key={e.file}>
                  {e.kind === 'audio' ? (
                    <button aria-pressed={e.file === shown?.file} onClick={() => show(e.file)}>
                      <MusicNotesIcon size={18} aria-hidden="true" />
                      <span>{e.prompt}</span>
                      <small>{clock(e.duration ?? 0)}</small>
                    </button>
                  ) : (
                    <button className="studio-project" aria-pressed={e.file === shown?.file} onClick={() => show(e.file)}>
                      <span className="studio-cover">
                        <video src={src(e)} muted preload="metadata" aria-hidden="true" tabIndex={-1} />
                      </span>
                      <span className="studio-project-title">{e.prompt}</span>
                      <span className="studio-project-meta">{clock(e.duration ?? 0)}</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}

// O que só alguns studios pedem: a foto do produto (Anúncio), a música (o Clipe inteiro, ou a trilha dos outros filmes) e o modelo de
// vídeo que falta no PC. Os arquivos escolhidos vão para a pasta de entrada do motor; o filme guarda só o nome.
import { useEffect, useRef, useState } from 'react'
import { MusicNotesIcon, PackageIcon, UploadSimpleIcon, XIcon } from '@phosphor-icons/react'
import { num, tr } from '../i18n.mjs'
import { FileButton } from './FileButton'
import { src } from './Gallery'
import { clock, MAX_AUDIO_MB, readSound } from './Sound'
import { Chip, Picker } from './StudioKit'
import type { Entry, FilmSong, StudioKind } from './frames.d.ts'
import { message } from './message'

const AUDIO = 'audio/mpeg,audio/wav,audio/x-wav,audio/flac,audio/ogg,audio/mp4,.mp3,.wav,.flac,.ogg,.opus,.m4a'

export interface Product {
  name: string
  title: string
  url: string
}

/** A ficha da foto do produto: abre a escolha de arquivo; com foto, mostra ela e troca. */
export function ProductChip({ value, onPick, onError, disabled }: { value: Product | null; onPick: (p: Product) => void; onError: (text: string) => void; disabled?: boolean }) {
  const [busy, setBusy] = useState(false)
  const take = async (file: File | undefined) => {
    if (!file) return
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return onError(tr('Use a PNG, JPG or WEBP image.'))
    onError('')
    setBusy(true)
    try {
      const name = await window.api.uploadImage(new Uint8Array(await file.arrayBuffer()))
      if (value?.url.startsWith('blob:')) URL.revokeObjectURL(value.url)
      onPick({ name, title: file.name, url: URL.createObjectURL(file) })
    } catch (err) {
      onError(message(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <span className="studio-file" data-product aria-busy={busy} inert={disabled || busy || undefined}>
      <FileButton className="studio-chip" onFile={f => void take(f)}>
        <span className="studio-chip-thumb" aria-hidden="true">
          {value ? <img src={value.url} alt="" /> : <PackageIcon size={18} weight="bold" />}
        </span>
        <span className="studio-chip-text">
          <small>{tr('Product')}</small>
          <strong>{value ? value.title : tr('Choose the photo')}</strong>
        </span>
      </FileButton>
    </span>
  )
}

/** Onde o trecho começa de verdade: a música tem de dar para o filme inteiro. */
const begin = (s: FilmSong, seconds: number) => Math.min(s.start, Math.max(0, Math.floor((s.length ?? Infinity) - seconds)))

/** A ficha da música: uma do Histórico ou um arquivo, e onde o trecho começa. seconds: o tamanho do filme. */
export function SongChip({ value: picked, onPick, songs, seconds, label, about, optional, disabled, warn, none = tr('No music') }: { none?: string; value: FilmSong | null; onPick: (s: FilmSong | null) => void; songs: Entry[]; seconds: number; label: string; about: string; optional: boolean; disabled?: boolean; warn?: string }) {
  const [open, setOpen] = useState(false)
  // A escolha fica só na janela até "Usar": no Clipe, trocar o trecho refaz os planos cantados, e mexer no controle não pode fazer isso.
  const [value, setValue] = useState(picked)
  const show = () => {
    setValue(picked)
    setError('')
    setOpen(true)
  }
  const same = !!value && !!picked && value.audioFile === picked.audioFile && value.audioName === picked.audioName && begin(value, seconds) === begin(picked, seconds)
  const use = () => {
    if (disabled) return
    if (value && !same) onPick({ ...value, start: begin(value, seconds) })
    setOpen(false)
  }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const trial = useRef<HTMLAudioElement>(null)
  // O arquivo do PC só toca enquanto a página está aberta: o motor tem a cópia, a tela não.
  const [local, setLocal] = useState<{ name: string; url: string } | null>(null)
  useEffect(() => () => void (local && URL.revokeObjectURL(local.url)), [local])
  const load = async (job: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await job()
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  const takeFile = (file: File | undefined) =>
    file &&
    void load(async () => {
      if (file.size > MAX_AUDIO_MB * 2 ** 20) throw new Error(tr('The audio is invalid or too large (up to {0} MB).', num(MAX_AUDIO_MB)))
      const raw = await file.arrayBuffer()
      const bytes = new Uint8Array(raw.slice(0)) // decodeAudioData esvazia o original
      const { seconds: length } = await readSound(raw).catch(() => {
        throw new Error(tr('This audio does not open. Use an MP3, WAV, FLAC, OGG or M4A file.'))
      })
      if (!optional && length < seconds) throw new Error(tr('This song has {0}; the film needs at least {1} seconds of it.', clock(length), num(seconds)))
      const audioName = await window.api.uploadAudio(bytes)
      setLocal({ name: audioName, url: URL.createObjectURL(file) })
      setValue({ title: file.name, audioName, start: 0, length })
    })
  const takeSong = (e: Entry) => {
    setError('')
    const length = e.duration ?? 0
    if (!optional && length < seconds) return setError(tr('This song has {0}; the film needs at least {1} seconds of it.', clock(length), num(seconds)))
    if (value?.audioFile === e.file) return
    setValue({ title: e.prompt, audioFile: e.file, start: 0, length })
  }
  const last = Math.max(0, Math.floor((value?.length ?? 0) - seconds))
  const mine = value?.audioFile ? songs.find(e => e.file === value.audioFile) : null
  const url = mine ? src(mine) : value?.audioName && local?.name === value.audioName ? local.url : null
  return (
    <>
      <Chip thumb={<MusicNotesIcon size={18} weight="bold" />} label={label} value={picked ? picked.title : optional ? none : tr('Choose the song')} onClick={show} disabled={disabled} />
      <Picker open={open} onClose={() => setOpen(false)} title={label} about={about} className="studio-songs">
        {error && (
          <p className="studio-songs-error" role="alert">
            {error}
          </p>
        )}
        {value && (
          <div className="studio-song-now">
            <strong>{value.title}</strong>
            {last > 0 && (
              <label>
                <span>{tr('Starts at')}</span>
                <input type="range" min={0} max={last} step={1} value={Math.min(value.start, last)} onChange={e => setValue({ ...value, start: Number(e.target.value) })} />
                <b>{clock(Math.min(value.start, last))}</b>
              </label>
            )}
            <div>
              {url && (
                <>
                  <audio ref={trial} src={url} onTimeUpdate={e => e.currentTarget.currentTime >= begin(value, seconds) + seconds && e.currentTarget.pause()} />
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => {
                      const a = trial.current
                      if (!a) return
                      if (!a.paused) return a.pause()
                      a.currentTime = begin(value, seconds)
                      void a.play()
                    }}
                  >
                    {tr('Hear this part')}
                  </button>
                </>
              )}
              {optional && (
                <button type="button" className="btn small" onClick={() => (setOpen(false), picked && onPick(null))} disabled={disabled}>
                  <XIcon size={13} />
                  {tr('No music')}
                </button>
              )}
              <button type="button" className="btn small primary" onClick={use} disabled={disabled}>
                {tr('Use')}
              </button>
            </div>
          </div>
        )}
        {warn && value && !same && <p className="desk-missing">{warn}</p>}
        <span aria-busy={busy} inert={busy || undefined}>
          <FileButton className="btn" accept={AUDIO} onFile={takeFile}>
            <UploadSimpleIcon size={16} />
            {busy ? tr('Reading the audio') : tr('Choose an audio file')}
          </FileButton>
        </span>
        {songs.length > 0 ? (
          <ul className="studio-song-list" aria-label={tr('Songs from the History')}>
            {songs.slice(0, 60).map(e => (
              <li key={e.file}>
                <button type="button" aria-pressed={value?.audioFile === e.file} onClick={() => takeSong(e)}>
                  <MusicNotesIcon size={15} aria-hidden="true" />
                  <span>{e.prompt}</span>
                  <small>{clock(e.duration ?? 0)}</small>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{tr('Songs you make in Sound appear here.')}</p>
        )}
      </Picker>
    </>
  )
}

/** O modelo de vídeo do studio falta no PC: quanto pesa e o botão de baixar. Some quando o download acaba. */
export function StudioNeeds({ studio, onError }: { studio: StudioKind; onError: (text: string) => void }) {
  const { info, button } = useNeeds(() => window.api.directorNeeds({ studio }), studio, onError)
  if (!info?.missing) return null
  const size = `${num(Math.round(info.size / 1e8) / 10)} GB`
  return (
    <p className="studio-klein" data-needs={info.template}>
      {info.better
        ? studio === 'anime'
          ? tr('Your computer can film this studio with a better model: real action and firm clothes, in about 3 minutes per shot ({0}).', size)
          : tr('Your computer can film this studio with a better model: cleaner bodies and blows, in less time ({0}).', size)
        : tr('This studio films with a model that is not on your computer yet (up to {0}).', size)}
      {button}
    </p>
  )
}

/** Os modelos de uma função do Studio: o que falta no PC e o botão que os baixa. */
export function useNeeds<T extends { template: string; missing: number }>(ask: () => Promise<T | null>, key: string, onError: (text: string) => void) {
  const [info, setInfo] = useState<T | null>(null)
  const [pct, setPct] = useState<number | null>(null)
  useEffect(() => {
    let live = true
    setPct(null)
    const read = () => void ask().then(i => live && setInfo(i), () => {})
    read()
    const off = window.api.onDownload(ev => {
      if ('file' in ev) return void (live && ev.template === info?.template && setPct(ev.total ? (100 * ev.received) / ev.total : 0))
      if ('error' in ev && ev.template === info?.template) onError(ev.error)
      setPct(null)
      read()
    })
    return () => {
      live = false
      off()
    }
  }, [key, info?.template])
  const button = info?.missing ? (
    <button className="btn small" disabled={pct !== null} onClick={() => (setPct(0), void window.api.download(info.template, true).catch(err => (setPct(null), onError(message(err)))))}>
      {pct === null ? tr('Download') : `${num(Math.round(pct))}%`}
    </button>
  ) : null
  return { info, button }
}

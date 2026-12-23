// O que só alguns studios pedem: a foto do produto (Anúncio), a música (o Clipe inteiro, ou a trilha dos outros filmes) e o modelo de
// vídeo que falta no PC. Os arquivos escolhidos vão para a pasta de entrada do motor; o filme guarda só o nome.
import { useEffect, useRef, useState } from 'react'
import { MusicNotesIcon, PackageIcon, UploadSimpleIcon, XIcon } from '@phosphor-icons/react'
import { num, tr } from '../i18n.mjs'
import { FileButton } from './FileButton'
import { src } from './Gallery'
import { clock, readSound } from './Sound'
import { Chip, Picker } from './StudioKit'
import type { Entry, FilmSong, StudioKind } from './frames.d.ts'

const message = (err: unknown) => String(err instanceof Error ? err.message : err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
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

/** A ficha da música: uma do Histórico ou um arquivo, e onde o trecho começa. seconds: o tamanho do filme. */
export function SongChip({ value, onPick, songs, seconds, label, about, optional, disabled }: { value: FilmSong | null; onPick: (s: FilmSong | null) => void; songs: Entry[]; seconds: number; label: string; about: string; optional: boolean; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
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
      const raw = await file.arrayBuffer()
      const bytes = new Uint8Array(raw.slice(0)) // decodeAudioData esvazia o original
      const { seconds: length } = await readSound(raw).catch(() => {
        throw new Error(tr('This audio does not open. Use an MP3, WAV, FLAC, OGG or M4A file.'))
      })
      if (!optional && length < seconds) throw new Error(tr('This song has {0}; the film needs at least {1} seconds of it.', clock(length), num(seconds)))
      const audioName = await window.api.uploadAudio(bytes)
      setLocal({ name: audioName, url: URL.createObjectURL(file) })
      onPick({ title: file.name, audioName, start: 0, length })
    })
  const takeSong = (e: Entry) => {
    setError('')
    const length = e.duration ?? 0
    if (!optional && length < seconds) return setError(tr('This song has {0}; the film needs at least {1} seconds of it.', clock(length), num(seconds)))
    onPick({ title: e.prompt, audioFile: e.file, start: 0, length })
  }
  const last = Math.max(0, Math.floor((value?.length ?? 0) - seconds))
  const mine = value?.audioFile ? songs.find(e => e.file === value.audioFile) : null
  const url = mine ? src(mine) : value?.audioName && local?.name === value.audioName ? local.url : null
  return (
    <>
      <Chip thumb={<MusicNotesIcon size={18} weight="bold" />} label={label} value={value ? value.title : optional ? tr('No music') : tr('Choose the song')} onClick={() => setOpen(true)} disabled={disabled} />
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
                <input type="range" min={0} max={last} step={1} value={Math.min(value.start, last)} onChange={e => onPick({ ...value, start: Number(e.target.value) })} />
                <b>{clock(Math.min(value.start, last))}</b>
              </label>
            )}
            <div>
              {url && (
                <>
                  <audio ref={trial} src={url} onTimeUpdate={e => e.currentTarget.currentTime >= value.start + seconds && e.currentTarget.pause()} />
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => {
                      const a = trial.current
                      if (!a) return
                      if (!a.paused) return a.pause()
                      a.currentTime = value.start
                      void a.play()
                    }}
                  >
                    {tr('Hear this part')}
                  </button>
                </>
              )}
              {optional && (
                <button type="button" className="btn small" onClick={() => onPick(null)}>
                  <XIcon size={13} />
                  {tr('No music')}
                </button>
              )}
              <button type="button" className="btn small primary" onClick={() => setOpen(false)}>
                {tr('Use')}
              </button>
            </div>
          </div>
        )}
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
  const [info, setInfo] = useState<{ template: string; size: number; missing: number } | null>(null)
  const [pct, setPct] = useState<number | null>(null)
  useEffect(() => {
    let live = true
    setPct(null)
    const read = () => void window.api.directorNeeds({ studio }).then(i => live && setInfo(i), () => {})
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
  }, [studio, info?.template])
  if (!info?.missing) return null
  return (
    <p className="studio-klein" data-needs={info.template}>
      {tr('This studio films with a model that is not on your computer yet (up to {0}).', `${num(Math.round(info.size / 1e8) / 10)} GB`)}
      <button className="btn small" disabled={pct !== null} onClick={() => (setPct(0), void window.api.download(info.template, true).catch(err => (setPct(null), onError(message(err)))))}>
        {pct === null ? tr('Download') : `${num(Math.round(pct))}%`}
      </button>
    </p>
  )
}

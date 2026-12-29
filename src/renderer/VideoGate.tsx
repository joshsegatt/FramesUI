// A aba Vídeo sem o modelo no PC: o que é, quanto pesa e o download, em que o Cue vira a barra.
import { downloadText, halted } from '../engine/speed.mjs'
import { tr } from '../i18n.mjs'
import { CueLoading } from './cue/Download'
import { fitOf, gbs } from './fit'
import type { BootInfo, Downloading, VideoStatus } from './frames'
import { Mark3D } from './Mark3D'
import { message } from './message'

export const VIDEO_TEMPLATE = 'video_wan2_2_5B_ti2v'

type Props = {
  boot: BootInfo | null
  status: VideoStatus | null
  download: Downloading | null
  /** Acabou de baixar: a barra ainda pousa. */
  landing: boolean
  onLanded: () => void
  onError: (text: string) => void
}

export function VideoGate({ boot, status, download, landing, onLanded, onError }: Props) {
  const fit = boot && status ? fitOf(status.size, boot.vramGb, boot.ramGb) : null
  return (
    <div className={download || landing ? 'notice' : 'notice art'}>
      {download || landing ? (
        <CueLoading share={(download?.pct ?? 100) / 100} waiting={!!download && halted(download)} done={landing} onDone={onLanded} />
      ) : (
        <Mark3D top={0.3} />
      )}
      {landing ? (
        <h1 role="status">{tr('Video model ready')}</h1>
      ) : !status ? (
        <h1>{tr('Checking the video model')}</h1>
      ) : !status.available ? (
        <>
          <h1>{tr('Video unavailable')}</h1>
          <p>{tr('The video workflow did not come with the installed engine.')}</p>
        </>
      ) : (
        <>
          <h1>{tr('Download the video model')}</h1>
          <p>
            {tr('FramesUI makes video with Wan 2.2 5B: text to video and image to video, on your computer. It is a single download of {0}.', gbs(status.size))}
          </p>
          {fit && (
            <p className={fit.level === 'ok' ? undefined : 'warn'}>
              {fit.text}.
            </p>
          )}
          {download ? (
            <div className="notice-load" role="progressbar" aria-label={tr('Downloading {0}', 'Wan 2.2 5B')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={download.pct}>
              <span>{downloadText(download)}</span>
              <button className="btn small" onClick={() => window.api.cancelDownload(VIDEO_TEMPLATE)}>{tr('Cancel')}</button>
            </div>
          ) : (
            <button className="btn primary" onClick={() => window.api.download(VIDEO_TEMPLATE).catch(err => onError(message(err)))}>
              {tr('Download Wan 2.2 5B')}
            </button>
          )}
          <p className="log">{tr('Missing files: {0}', status.missing.join(', '))}</p>
        </>
      )}
    </div>
  )
}

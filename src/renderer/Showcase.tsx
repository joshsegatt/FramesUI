// Abertura: cenas curtas feitas no próprio app (assets/vitrine/origem.json), uma depois da outra. "Recriar" leva a descrição para o campo.
import { Pause, Play } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { msg, tr } from '../i18n.mjs'
import rainImg from './assets/vitrine/chuva.jpg'
import rain from './assets/vitrine/chuva.mp4'
import roadImg from './assets/vitrine/estrada.jpg'
import road from './assets/vitrine/estrada.mp4'
import cliffImg from './assets/vitrine/falesia.jpg'
import cliff from './assets/vitrine/falesia.mp4'
import jellyImg from './assets/vitrine/medusa.jpg'
import jelly from './assets/vitrine/medusa.mp4'
import origin from './assets/vitrine/origem.json'
import perfumeImg from './assets/vitrine/perfume.jpg'
import perfume from './assets/vitrine/perfume.mp4'
import silkImg from './assets/vitrine/seda.jpg'
import silk from './assets/vitrine/seda.mp4'

const SCENES = [
  { video: cliff, image: cliffImg, title: msg('Cliffs at golden hour'), ...origin.falesia },
  { video: silk, image: silkImg, title: msg('Silk in the wind'), ...origin.seda },
  { video: road, image: roadImg, title: msg('Coastal drive'), ...origin.estrada },
  { video: perfume, image: perfumeImg, title: msg('Amber perfume'), ...origin.perfume },
  { video: jelly, image: jellyImg, title: msg('Jellyfish of light'), ...origin.medusa },
  { video: rain, image: rainImg, title: msg('Portrait in the rain'), ...origin.chuva },
]
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** motion: a aba é a de vídeo, e "Recriar" leva a descrição do movimento. */
export function Showcase({ motion, onRecreate }: { motion: boolean; onRecreate: (text: string) => void }) {
  const [now, setNow] = useState(0)
  // A cena anterior fica por baixo, parada no último quadro, enquanto a nova aparece.
  const [last, setLast] = useState<number | null>(null)
  const [paused, setPaused] = useState(still)
  const player = useRef<HTMLVideoElement>(null)
  // Toda cena começa do começo: ao voltar para a que acabou de passar, o vídeo dela ainda está na tela, parado onde ficou.
  useEffect(() => {
    const v = player.current
    if (!v) return
    v.currentTime = 0
    if (!paused) v.play().catch(() => {}) // trocou de cena antes de tocar
    return () => v.pause() // a que sai fica parada por baixo, sem gastar a placa à toa
  }, [now]) // eslint-disable-line react-hooks/exhaustive-deps
  const go = (next: number) => {
    if (next === now) return
    setLast(now)
    setNow(next)
  }
  const toggle = () => {
    const v = player.current
    if (!v) return
    if (v.paused) void v.play()
    else v.pause()
  }
  const scene = SCENES[now]
  return (
    <>
      {SCENES.map(
        (s, i) =>
          (i === now || i === last) && (
            <video
              key={s.video}
              ref={i === now ? player : undefined}
              className={i === now ? 'film' : 'film under'}
              src={s.video}
              poster={s.image}
              muted
              playsInline
              autoPlay={i === now && !paused}
              aria-hidden="true"
              onPlay={() => i === now && setPaused(false)}
              // Chegar ao fim também pausa: só conta a pausa pedida.
              onPause={e => i === now && !e.currentTarget.ended && setPaused(true)}
              onEnded={() => i === now && go((now + 1) % SCENES.length)}
            />
          )
      )}
      <div className="scenes" data-paused={paused || undefined}>
        {SCENES.map((s, i) => (
          <button key={s.video} aria-label={tr(s.title)} aria-pressed={i === now} title={tr(s.title)} onClick={() => go(i)} />
        ))}
      </div>
      <div className="credit">
        <button className="credit-play" aria-label={paused ? tr('Play the video') : tr('Pause the video')} title={paused ? tr('Play the video') : tr('Pause the video')} onClick={toggle}>
          {paused ? <Play size={14} weight="fill" aria-hidden="true" /> : <Pause size={14} weight="fill" aria-hidden="true" />}
        </button>
        <span>
          <b>{tr(scene.title)}</b>
          <small>{tr('Made in FramesUI with {0}', 'Z-Image + LTX 2.3')}</small>
        </span>
        <button className="btn small" onClick={() => onRecreate(motion ? scene.motion : scene.prompt)}>
          {tr('Recreate')}
        </button>
      </div>
    </>
  )
}

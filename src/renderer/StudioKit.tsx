// Peças do Studio (docs/studio-beta.md): a vitrine em leque, os vídeos que tocam sozinhos enquanto estão na tela, as fichas da barra de
// criação e os seletores em grade (look, enquadramento e câmera), como os estúdios de cinema mostram: a pessoa escolhe vendo, não
// lendo o nome. Todo quadro e vídeo dos seletores foi feito no próprio FramesUI pelo caminho do Diretor (scripts/studio-media.mjs,
// origem em assets/studio/origem.json); a faixa de cores de cada look sai do próprio quadro, aqui, no canvas.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CheckIcon, XIcon } from '@phosphor-icons/react'
import { looksFor } from '../engine/director.mjs'
import { STORIES, storyLines, storySeconds, type Story } from '../engine/stories.mjs'
import { msg, num, tr } from '../i18n.mjs'
import type { Camera, ShotSize, StudioKind } from './frames.d.ts'

export type LookKey = string

export const SIZE_NAMES: Record<ShotSize, string> = {
  wide: msg('Wide'),
  medium: msg('Medium'),
  close: msg('Close-up'),
  extreme_close: msg('Extreme close-up'),
  over_shoulder: msg('Over the shoulder'),
}
export const CAMERA_NAMES: Record<Camera, string> = {
  static: msg('Still camera'),
  push_in: msg('Push in'),
  pull_out: msg('Pull out'),
  pan_left: msg('Pan left'),
  pan_right: msg('Pan right'),
  tilt_up: msg('Tilt up'),
  tilt_down: msg('Tilt down'),
  tracking: msg('Tracking'),
  orbit: msg('Orbit'),
  handheld: msg('Handheld'),
}
export const LOOK_NAMES: Record<LookKey, string> = {
  golden: msg('Golden hour'),
  noir: msg('Noir'),
  neon: msg('Neon night'),
  epic: msg('Desert epic'),
  cold: msg('Cold thriller'),
  pastel: msg('Pastel dream'),
  retro: msg('70s film'),
  moon: msg('Moonlit tale'),
  skies: msg('Endless skies'),
  storybook: msg('Storybook'),
  cyber: msg('90s cyber city'),
  battle: msg('Battle'),
  studio: msg('Clean studio'),
  luxe: msg('Dark luxury'),
  fresh: msg('Fresh morning'),
  street: msg('City street'),
}

const files = (all: Record<string, unknown>, prefix: string, ext: string) =>
  Object.fromEntries(Object.entries(all).map(([k, v]) => [k.slice(k.lastIndexOf('/') + 1 + prefix.length, -ext.length), String(v)])) as Record<string, string>
const lookImgs = files(import.meta.glob('./assets/studio/look-*.jpg', { eager: true, import: 'default' }), 'look-', '.jpg')
const sizeImgs = files(import.meta.glob('./assets/studio/size-*.jpg', { eager: true, import: 'default' }), 'size-', '.jpg')
const cameraClips = files(import.meta.glob('./assets/studio/camera-*.mp4', { eager: true, import: 'default' }), 'camera-', '.mp4')
const cameraPosters = files(import.meta.glob('./assets/studio/camera-*.jpg', { eager: true, import: 'default' }), 'camera-', '.jpg')
/** Uma duração na tela: com uma casa só quando não é redonda. */
export const secs = (n: number) => tr('{0} s', num(n, Math.round(n * 10) % 10 ? 1 : 0))
export const lookArt = (k: string): string | undefined => lookImgs[k]
export const sizeArt = (k: string): string | undefined => sizeImgs[k]
export const cameraArt = (k: string): { clip?: string; poster?: string } => ({ clip: cameraClips[k], poster: cameraPosters[k] })

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Os vídeos dentro do elemento tocam sozinhos (mudos, em loop) só enquanto aparecem na tela, com a janela à vista e sem movimento
 * reduzido; fora disso ficam parados no pôster. Vídeo que entra depois (um cartão novo, um seletor aberto) também é visto.
 * Devolve uma ref de função: o elemento pode aparecer depois do componente (a mesa só existe com um filme aberto), e o observador
 * liga quando ele aparece.
 */
export function useLoops<T extends HTMLElement>() {
  const [root, setRoot] = useState<T | null>(null)
  useEffect(() => {
    if (!root) return
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const seen = new Map<HTMLVideoElement, boolean>()
    const sync = (v: HTMLVideoElement) => {
      if (seen.get(v) && !v.hasAttribute('data-still') && !document.hidden && !motion.matches) void v.play().catch(() => {})
      else if (!v.paused) v.pause()
    }
    const io = new IntersectionObserver(
      list => {
        for (const e of list) {
          seen.set(e.target as HTMLVideoElement, e.isIntersecting)
          sync(e.target as HTMLVideoElement)
        }
      },
      { threshold: 0.12 },
    )
    const watch = () => {
      for (const v of seen.keys())
        if (!root.contains(v)) {
          io.unobserve(v)
          seen.delete(v)
        }
      root.querySelectorAll<HTMLVideoElement>('video[data-loop]').forEach(v => {
        if (seen.has(v)) return
        seen.set(v, false)
        io.observe(v)
      })
    }
    watch()
    const mo = new MutationObserver(list => {
      watch()
      for (const m of list) if (m.type === 'attributes' && m.target instanceof HTMLVideoElement && seen.has(m.target)) sync(m.target)
    })
    mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-still'] })
    const all = () => seen.forEach((_, v) => sync(v))
    document.addEventListener('visibilitychange', all)
    motion.addEventListener('change', all)
    return () => {
      io.disconnect()
      mo.disconnect()
      document.removeEventListener('visibilitychange', all)
      motion.removeEventListener('change', all)
      seen.forEach((_, v) => v.pause())
    }
  }, [root])
  return setRoot
}

/** Um vídeo que entra no useLoops: mudo, em loop, sem som e fora da leitura de tela. */
export const Loop = ({ src, poster, className, still }: { src: string; poster?: string; className?: string; still?: boolean }) => (
  <video data-loop="" data-still={still ? '' : undefined} className={className} src={src} poster={poster} muted loop playsInline preload="metadata" aria-hidden="true" tabIndex={-1} disablePictureInPicture />
)

/** A faixa de cores de um quadro: os pixels em ordem de luz, em n grupos, a média de cada um. */
export function useSwatches(src: string | undefined, n = 7) {
  const [colors, setColors] = useState<string[]>([])
  useEffect(() => {
    if (!src) return
    let live = true
    const img = new Image()
    img.onload = () => {
      const w = 48
      const h = Math.max(1, Math.round((w * img.naturalHeight) / img.naturalWidth))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) return
      ctx.drawImage(img, 0, 0, w, h)
      const d = ctx.getImageData(0, 0, w, h).data
      const px: [number, number, number][] = []
      for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]])
      px.sort((a, b) => a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722 - (b[0] * 0.2126 + b[1] * 0.7152 + b[2] * 0.0722))
      const out: string[] = []
      for (let g = 0; g < n; g++) {
        const part = px.slice(Math.floor((g * px.length) / n), Math.floor(((g + 1) * px.length) / n))
        const avg = [0, 1, 2].map(c => Math.round(part.reduce((s, p) => s + p[c], 0) / Math.max(1, part.length)))
        out.push(`rgb(${avg.join(' ')})`)
      }
      if (live) setColors(out)
    }
    img.src = src
    return () => {
      live = false
    }
  }, [src, n])
  return colors
}

const Swatches = ({ src }: { src?: string }) => {
  const colors = useSwatches(src)
  return (
    <span className="studio-swatches" aria-hidden="true">
      {colors.map((c, i) => (
        <i key={i} style={{ background: c }} />
      ))}
    </span>
  )
}

/** Ficha da barra de criação: miniatura, o nome do ajuste em cima e o valor embaixo. */
export function Chip({ thumb, label, value, onClick, disabled, busy }: { thumb: ReactNode; label: string; value: string; onClick: () => void; disabled?: boolean; busy?: boolean }) {
  const art = useRef<HTMLSpanElement>(null)
  const hot = (on: boolean) =>
    art.current?.querySelectorAll('video').forEach(v => {
      if (on && !reduced()) void v.play().catch(() => {})
      else {
        v.pause()
        v.currentTime = 0
      }
    })
  return (
    <button type="button" className="studio-chip" onClick={onClick} disabled={disabled} aria-busy={busy} aria-haspopup="dialog" onPointerEnter={() => hot(true)} onPointerLeave={() => hot(false)} onFocus={() => hot(true)} onBlur={() => hot(false)}>
      <span className="studio-chip-thumb" aria-hidden="true" ref={art}>
        {thumb}
      </span>
      <span className="studio-chip-text">
        <small>{label}</small>
        <strong>{value}</strong>
      </span>
    </button>
  )
}

/** Janela de escolha em grade, como as dos estúdios: abre por cima de tudo, fecha no Esc, no X ou ao escolher. */
export function Picker({ open, onClose, title, about, note, children, className }: { open: boolean; onClose: () => void; title: string; about: string; note?: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  const loops = useLoops<HTMLDivElement>()
  // Se a tela já fechou esta janela (open falso), o aviso dela não fecha mais nada: pode já ser outra a aberta.
  const live = useRef(open)
  live.current = open
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      className={`studio-picker ${className ?? ''}`}
      // O evento de fechar chega depois, numa tarefa à parte: se a janela já foi aberta de novo nesse meio tempo, ele é da vez anterior.
      onClose={() => live.current && !ref.current?.open && onClose()}
      onCancel={() => live.current && onClose()}
      onClick={e => e.target === ref.current && onClose()}
      aria-label={title}
    >
      <div className="studio-picker-body" ref={loops}>
        <header>
          <div>
            <h2>{title}</h2>
            <p>{about}</p>
            {note && <p className="studio-picker-now">{note}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={tr('Close')} title={tr('Close')}>
            <XIcon size={16} />
          </button>
        </header>
        {open && children}
      </div>
    </dialog>
  )
}

export const Tile = ({ on, onPick, name, children, sub }: { on: boolean; onPick: () => void; name: string; children: ReactNode; sub?: ReactNode }) => (
  <li>
    <button type="button" className="studio-tile" aria-pressed={on} onClick={onPick}>
      <span className="studio-tile-art">
        {children}
        {on ? (
          <span className="studio-tile-on" aria-hidden="true">
            <CheckIcon size={12} weight="bold" />
          </span>
        ) : (
          <span className="studio-tile-use" aria-hidden="true">
            {tr('Use')}
          </span>
        )}
      </span>
      {sub}
      <span className="studio-tile-name">{name}</span>
    </button>
  </li>
)

/**
 * O look do filme inteiro: os visuais prontos, cada um com o quadro de exemplo e a faixa de cores. "Auto" (só na ideia) deixa o que
 * o roteiro escrever; na mesa, o look atual do roteiro aparece escrito quando não é um dos prontos.
 */
export function LookPicker({ open, onClose, value, onPick, auto, current, confirm, studio }: { studio?: StudioKind; open: boolean; onClose: () => void; value: LookKey | 'auto' | null; onPick: (k: LookKey | 'auto') => void; auto: boolean; current?: string; confirm?: boolean }) {
  // Com o filme já feito (confirm), o clique só escolhe: a troca, que refaz tudo, espera o botão da faixa de baixo.
  const [pending, setPending] = useState<LookKey | null>(null)
  useEffect(() => setPending(null), [open])
  const pick = (k: LookKey | 'auto') => (confirm && k !== 'auto' && k !== value ? setPending(k) : onPick(k))
  return (
    <Picker
      open={open}
      onClose={onClose}
      title={tr('Look')}
      about={auto ? tr('The one visual style of the whole film: medium, colors and light.') : tr('Changing the look makes the cast, the storyboard and the shots again.')}
      note={!auto && value === null ? current : undefined}
    >
      {pending && (
        <div className="studio-picker-confirm" role="alert">
          <span>{tr('Change to {0}? The cast, the storyboard and the shots are made again; what was made stays in the History.', tr(LOOK_NAMES[pending]))}</span>
          <button type="button" className="btn" onClick={() => setPending(null)}>
            {tr('Cancel')}
          </button>
          <button type="button" className="btn primary" onClick={() => onPick(pending)}>
            {tr('Change the look')}
          </button>
        </div>
      )}
      <ul className="studio-tiles">
        {auto && (
          <Tile on={value === 'auto'} onPick={() => pick('auto')} name={tr('Auto')} sub={<span className="studio-swatches" aria-hidden="true" />}>
            <span className="studio-tile-auto">{tr('The script picks the look')}</span>
          </Tile>
        )}
        {Object.keys(looksFor(studio)).map(k => (
          <Tile key={k} on={(pending ?? value) === k} onPick={() => pick(k)} name={tr(LOOK_NAMES[k])} sub={<Swatches src={lookArt(k)} />}>
            {lookArt(k) ? <img src={lookArt(k)} alt="" loading="lazy" /> : null}
          </Tile>
        ))}
      </ul>
    </Picker>
  )
}

/** As histórias prontas do Drama curto. confirm: o campo tem texto da pessoa, e a troca espera o botão da faixa. */
export function StoryPicker({ open, onClose, value, onPick, confirm }: { open: boolean; onClose: () => void; value: Story | undefined; onPick: (s: Story) => void; confirm: boolean }) {
  const [pending, setPending] = useState<Story | null>(null)
  useEffect(() => setPending(null), [open])
  return (
    <Picker open={open} onClose={onClose} title={tr('Story')} about={tr('It fills in the idea, moment by moment. Change any word before the script is written.')}>
      {pending && (
        <div className="studio-picker-confirm" role="alert">
          <span>{tr('Use “{0}”? It takes the place of what you wrote.', tr(pending.name))}</span>
          <button type="button" className="btn" onClick={() => setPending(null)}>
            {tr('Cancel')}
          </button>
          <button type="button" className="btn primary" onClick={() => onPick(pending)}>
            {tr('Use the story')}
          </button>
        </div>
      )}
      <ul className="studio-stories">
        {STORIES.map(s => {
          const [who, hook] = storyLines(s)
          return (
            <li key={s.key}>
              <button type="button" aria-pressed={(pending ?? value) === s} onClick={() => (confirm ? setPending(s) : onPick(s))}>
                <strong>{tr(s.name)}</strong>
                <small>{tr('{0} s', num(storySeconds(s)))}</small>
                <span>
                  {who} {hook}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </Picker>
  )
}

/** Enquadramento ou movimento de câmera de um plano, cada um mostrado na mesma cena. */
export function ShotPicker<K extends ShotSize | Camera>({ open, onClose, kind, keys, value, onPick }: { open: boolean; onClose: () => void; kind: 'size' | 'camera'; keys: readonly K[]; value: K; onPick: (k: K) => void }) {
  return (
    <Picker
      open={open}
      onClose={onClose}
      className={kind === 'camera' ? 'studio-picker-wide' : undefined}
      title={kind === 'camera' ? tr('Camera') : tr('Framing')}
      about={kind === 'camera' ? tr('How the camera moves in this shot. Every clip here was filmed by the same video model that films your shots.') : tr('How close the camera is to the scene.')}
    >
      <ul className="studio-tiles">
        {keys.map(k => {
          const name = kind === 'camera' ? tr(CAMERA_NAMES[k as Camera]) : tr(SIZE_NAMES[k as ShotSize])
          const cam = cameraArt(k)
          return (
            <Tile key={k} on={value === k} onPick={() => onPick(k)} name={name}>
              {kind === 'camera' ? cam.clip ? <Loop src={cam.clip} poster={cam.poster} /> : null : sizeArt(k) ? <img src={sizeArt(k)} alt="" loading="lazy" /> : null}
            </Tile>
          )
        })}
      </ul>
    </Picker>
  )
}

/** A miniatura de um ajuste na ficha: a do look, do enquadramento ou da câmera (parada, a primeira imagem do vídeo). */
export const Thumb = ({ src, clip }: { src?: string; clip?: string }) =>
  clip ? <video src={clip} poster={src} muted loop playsInline preload="none" tabIndex={-1} disablePictureInPicture /> : src ? <img src={src} alt="" /> : <i className="studio-chip-blank" />

/** Arte e reduced-motion para quem monta a vitrine. */
export { reduced }

// Cue, o mascote do Agente: a marca do FramesUI viva. O F é o corpo; o quadro solto do meio virou um rosto com dois olhos.
// Desenho em SVG e movimento em CSS e Web Animations; o JavaScript só mexe no olhar (segue o mouse, olha o campo enquanto a pessoa
// escreve) e na inclinação com o mouse em cima. Um laço só de requestAnimationFrame para todos os Cues da tela, que para sozinho
// quando nada mais se move, fica fora do que não está à vista e não roda com a janela escondida. Com movimento reduzido: só piscar
// e as expressões paradas.
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'

/** O que o Cue está fazendo, vindo do estado do Agente. happy e sorry são reações: aparecem quando o estado muda e passam. */
export type CueMood = 'idle' | 'listening' | 'thinking' | 'working' | 'happy' | 'sorry' | 'asleep'
type Face = CueMood | 'pet'

/** Medidas no desenho (viewBox 176 × 153, a da marca). */
const W = 176
const H = 153
const EYE_X = [96, 132]
const EYE_Y = 100
/** Centro dos olhos, para o olhar. */
const LOOK_X = 114 / W
const LOOK_Y = EYE_Y / H
/** Quanto os olhos andam, no desenho. */
const REACH_X = 7
const REACH_Y = 6.5

interface Live {
  measure(): void
  step(dt: number, now: number): boolean
}

// Laço compartilhado: um ouvinte de ponteiro e um quadro por vez para todos os Cues visíveis. Primeiro lê (medidas), depois escreve
// (transformações), para não forçar layout no meio.
const live = new Set<Live>()
const pointer = { x: 0, y: 0, at: -1 }
let users = 0
let frame = 0
let last = 0

function tick(now: number) {
  frame = 0
  const dt = Math.min(0.064, Math.max(0.001, (now - last) / 1000))
  last = now
  for (const l of live) l.measure()
  let more = false
  for (const l of live) if (l.step(dt, now)) more = true
  if (more) frame = requestAnimationFrame(tick)
}
function kick() {
  if (frame || !live.size || document.hidden) return
  last = performance.now()
  frame = requestAnimationFrame(tick)
}
const onMove = (e: PointerEvent) => {
  pointer.x = e.clientX
  pointer.y = e.clientY
  pointer.at = performance.now()
  kick()
}
const onLeave = () => {
  pointer.at = -1
  kick()
}
const onHidden = () => {
  if (!document.hidden) return kick()
  cancelAnimationFrame(frame)
  frame = 0
}
function join() {
  if (users++) return
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('scroll', kick, { passive: true, capture: true })
  window.addEventListener('blur', onLeave)
  document.documentElement.addEventListener('mouseleave', onLeave)
  document.addEventListener('visibilitychange', onHidden)
}
function part() {
  if (--users) return
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('scroll', kick, { capture: true })
  window.removeEventListener('blur', onLeave)
  document.documentElement.removeEventListener('mouseleave', onLeave)
  document.removeEventListener('visibilitychange', onHidden)
  cancelAnimationFrame(frame)
  frame = 0
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Pulo de afago: agacha, estica no ar e assenta (origem no pé, no CSS). */
const HOP: Keyframe[] = [
  { transform: 'translateY(0) scale(1, 1)' },
  { transform: 'translateY(0) scale(1.1, 0.86)', offset: 0.18 },
  { transform: 'translateY(-26px) scale(0.93, 1.08)', offset: 0.45 },
  { transform: 'translateY(0) scale(1.06, 0.93)', offset: 0.74 },
  { transform: 'translateY(0) scale(1, 1)' },
]
/** Pulinho de cada passo pronto. */
const NUDGE: Keyframe[] = [
  { transform: 'translateY(0) scale(1, 1)' },
  { transform: 'translateY(0) scale(1.05, 0.94)', offset: 0.2 },
  { transform: 'translateY(-10px) scale(0.97, 1.03)', offset: 0.5 },
  { transform: 'translateY(0) scale(1, 1)' },
]
/** Afagos seguidos: dá uma volta. */
const TWIRL: Keyframe[] = [
  { transform: 'translateY(0) scale(1, 1)' },
  { transform: 'translateY(-18px) scale(-1, 1)', offset: 0.5 },
  { transform: 'translateY(0) scale(1, 1)' },
]
/** Desculpa: afunda devagar e volta, sem tremer. */
const SINK: Keyframe[] = [{ transform: 'translateY(0) scale(1, 1)' }, { transform: 'translateY(5px) scale(1.02, 0.95)', offset: 0.4 }, { transform: 'translateY(0) scale(1, 1)' }]
const BLINK: Keyframe[] = [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0.1)', offset: 0.45 }, { transform: 'scaleY(1)' }]
const BLINK_TWICE: Keyframe[] = [
  { transform: 'scaleY(1)' },
  { transform: 'scaleY(0.1)', offset: 0.2 },
  { transform: 'scaleY(1)', offset: 0.45 },
  { transform: 'scaleY(0.1)', offset: 0.7 },
  { transform: 'scaleY(1)' },
]

interface Props {
  mood?: CueMood
  /** Largura em px (a altura segue a proporção da marca). */
  size?: number
  /** Muda a cada passo pronto enquanto trabalha: um pulinho. */
  beat?: number
  /** O campo que ele olha enquanto a pessoa escreve. */
  watch?: RefObject<HTMLElement | null>
  /** Quanto já foi escrito: o olhar anda junto com o texto. */
  typed?: number
  className?: string
}

export function Cue({ mood = 'idle', size = 120, beat = 0, watch, typed = 0, className }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const clip = `cue-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const [reaction, setReaction] = useState<Face | null>(null)
  const [hover, setHover] = useState(false)
  const small = size < 48
  // happy e sorry só existem como reação: parados, ele volta ao normal (um resultado antigo não fica sorrindo para sempre).
  const face: Face = reaction ?? (mood === 'happy' || mood === 'sorry' ? 'idle' : mood)

  // O que o laço lê a cada quadro, sem refazer o efeito.
  const now = useRef({ face, typed, hover, watch })
  useLayoutEffect(() => {
    now.current = { face, typed, hover, watch }
    kick()
  })

  const timer = useRef(0)
  const react = (what: Face, ms: number) => {
    clearTimeout(timer.current)
    setReaction(what)
    timer.current = window.setTimeout(() => setReaction(null), ms)
  }
  const play = (frames: Keyframe[], ms: number, easing = 'cubic-bezier(0.3, 0.7, 0.4, 1)') => {
    if (reduced()) return
    svg.current?.querySelector('.cue-hop')?.animate(frames, { duration: ms, easing })
  }

  // Reações quando o estado muda (não ao montar: abrir uma conversa antiga não faz todos pularem).
  const before = useRef({ mood, beat })
  useEffect(() => {
    const was = before.current
    before.current = { mood, beat }
    // Feliz e triste só ao terminar um trabalho (parar de escrever não faz pular de novo).
    const fromWork = was.mood === 'thinking' || was.mood === 'working'
    if (was.mood !== mood) {
      if (mood === 'happy' && fromWork) {
        react('happy', 2600)
        play(HOP, 680)
      } else if (mood === 'sorry' && fromWork) {
        react('sorry', 3600)
        play(SINK, 1400, 'ease-in-out')
      } else if (mood === 'thinking' || mood === 'working') setReaction(null)
    } else if (was.beat !== beat && mood === 'working') play(NUDGE, 420)
  }, [mood, beat])

  // Olhar, piscar e olhar em volta: só enquanto está à vista.
  useEffect(() => {
    const el = svg.current
    if (!el) return
    const look = el.querySelector('.cue-look')!
    const faceG = el.querySelector('.cue-face-g')!
    const frameG = el.querySelector('.cue-frame-g')!
    const lean = el.querySelector('.cue-lean')!
    const blinks = [...el.querySelectorAll('.cue-blink')]
    let box: DOMRect | null = null
    let field: DOMRect | null = null
    const at = { x: 0, y: 0, r: 0 }
    let wander: { x: number; y: number } | null = null
    const inst: Live = {
      measure() {
        box = el.getBoundingClientRect()
        const w = now.current.face === 'listening' ? now.current.watch?.current : null
        field = w ? w.getBoundingClientRect() : null
      },
      step(dt, t) {
        const s = now.current
        let tx = 0
        let ty = 0
        let tr = 0
        // Pensando, trabalhando, dormindo e triste, os olhos têm o movimento deles (CSS): o olhar volta ao meio.
        const free = s.face === 'idle' || s.face === 'listening' || s.face === 'happy' || s.face === 'pet'
        if (free && box && box.width) {
          const cx = box.left + box.width * LOOK_X
          const cy = box.top + box.height * LOOK_Y
          let px: number | null = null
          let py = 0
          if (field) {
            // Enquanto escreve: olha o campo, andando com o texto.
            const along = Math.min(1, (s.typed % 64) / 64)
            px = field.left + 24 + along * Math.max(0, field.width - 48)
            py = field.top + Math.min(28, field.height / 2)
          } else if (pointer.at >= 0 && t - pointer.at < 9000) {
            px = pointer.x
            py = pointer.y
          }
          if (px !== null) {
            const dx = px - cx
            const dy = py - cy
            const d = Math.hypot(dx, dy) || 1
            const f = Math.min(1, d / (box.width * 2.2))
            tx = (dx / d) * f * REACH_X
            ty = (dy / d) * f * REACH_Y
            if (s.hover) tr = Math.max(-1, Math.min(1, dx / box.width)) * 7
          } else if (wander) {
            tx = wander.x * REACH_X
            ty = wander.y * REACH_Y
          }
        }
        const k = 1 - Math.exp(-dt * (s.hover ? 14 : 9))
        at.x += (tx - at.x) * k
        at.y += (ty - at.y) * k
        at.r += (tr - at.r) * k
        look.setAttribute('transform', `translate(${at.x.toFixed(2)} ${at.y.toFixed(2)})`)
        faceG.setAttribute('transform', `translate(${(at.x * 0.55).toFixed(2)} ${(at.y * 0.5).toFixed(2)})`)
        frameG.setAttribute('transform', `translate(${(-at.x * 0.14).toFixed(2)} ${(-at.y * 0.12).toFixed(2)})`)
        lean.setAttribute('transform', `rotate(${at.r.toFixed(2)} 88 153)`)
        return Math.abs(tx - at.x) > 0.02 || Math.abs(ty - at.y) > 0.02 || Math.abs(tr - at.r) > 0.02
      },
    }

    let blinkT = 0
    let wanderT = 0
    const blink = () => {
      blinkT = window.setTimeout(
        () => {
          const twice = Math.random() < 0.18
          if (!document.hidden) for (const b of blinks) b.animate(twice ? BLINK_TWICE : BLINK, { duration: twice ? 420 : 180, easing: 'ease-in-out' })
          blink()
        },
        1800 + Math.random() * 4400,
      )
    }
    // Sem o mouse por perto, o grande olha em volta de vez em quando.
    const roam = () => {
      wanderT = window.setTimeout(
        () => {
          const t = performance.now()
          const still = pointer.at < 0 || t - pointer.at > 5000
          if (still && now.current.face === 'idle') {
            wander = Math.random() < 0.3 ? null : { x: Math.random() * 2 - 1, y: Math.random() * 1.4 - 0.7 }
            kick()
          }
          roam()
        },
        1800 + Math.random() * 2800,
      )
    }
    let shown = false
    const show = (on: boolean) => {
      if (on === shown) return
      shown = on
      el.toggleAttribute('data-still', !on)
      clearTimeout(blinkT)
      clearTimeout(wanderT)
      live.delete(inst)
      if (!on) return
      blink()
      if (reduced()) return
      live.add(inst)
      if (!small) roam()
      kick()
    }
    join()
    const seen = new IntersectionObserver(([e]) => show(e.isIntersecting))
    seen.observe(el)
    return () => {
      seen.disconnect()
      show(false)
      part()
    }
  }, [small])

  useEffect(() => () => clearTimeout(timer.current), [])

  // Afago: pulo com cara feliz; três seguidos, uma volta.
  const pets = useRef<number[]>([])
  const pet = () => {
    const t = performance.now()
    pets.current = [...pets.current.filter(x => t - x < 1600), t]
    react('pet', 1100)
    if (pets.current.length >= 3) {
      pets.current = []
      play(TWIRL, 700, 'ease-in-out')
    } else play(HOP, 640)
  }

  return (
    <svg
      ref={svg}
      className={className ? `cue ${className}` : 'cue'}
      data-face={face}
      data-small={small || undefined}
      data-hover={hover || undefined}
      viewBox={`0 0 ${W} ${H}`}
      width={size}
      height={Math.round((size * H) / W)}
      aria-hidden="true"
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onClick={pet}
    >
      <defs>
        <clipPath id={clip}>
          <rect x="64" y="60" width="100" height="86" rx="26" />
        </clipPath>
      </defs>
      {!small && <ellipse className="cue-shadow" cx="84" cy="164" rx="58" ry="6" />}
      <g className="cue-float">
        <g className="cue-hop">
          <g className="cue-breath">
            <g className="cue-lean">
              <g className="cue-frame-g">
                <path className="cue-frame" d="M44 0h132v44H46v109H0V44A44 44 0 0 1 44 0Z" />
              </g>
              <g className="cue-face-g">
                <g className="cue-face">
                  <rect className="cue-skin" x="64" y="60" width="100" height="86" rx="26" />
                  <ellipse className="cue-blush" cx="80" cy="124" rx="9" ry="5" />
                  <ellipse className="cue-blush" cx="148" cy="124" rx="9" ry="5" />
                  <g className="cue-look">
                    <g className="cue-scan">
                      {EYE_X.map(x => (
                        <g key={x} transform={`translate(${x} ${EYE_Y})`}>
                          <g className="cue-iris">
                            <g className="cue-blink">
                              <rect className="cue-pupil" x="-8" y="-16" width="16" height="32" rx="8" />
                              <circle className="cue-glint" cx="-2.5" cy="-8.5" r="3" />
                            </g>
                            <path className="cue-arc" d="M-9 4Q0-9 9 4" />
                            <path className="cue-shut" d="M-9-1Q0 7 9-1" />
                          </g>
                        </g>
                      ))}
                    </g>
                  </g>
                  <g clipPath={`url(#${clip})`}>
                    {EYE_X.map((x, i) => (
                      <rect key={x} className="cue-lid" data-side={i ? 'r' : 'l'} x={x - 18} y="30" width="36" height="40" />
                    ))}
                  </g>
                  <path className="cue-mouth" d="M104 127Q114 135 124 127" />
                </g>
              </g>
              <g className="cue-zz">
                <path d="M184 4h11l-11 11h11" />
                <path d="M200-18h8l-8 8h8" />
              </g>
            </g>
          </g>
        </g>
      </g>
    </svg>
  )
}

// Cue em desenho plano: as três peças da marca (o L de fora, o L de dentro e o rosto) em cores lisas, com os olhos. É o Cue dos
// tamanhos pequenos (o avatar de 28 px ao lado das mensagens e tudo até 64 px) e a volta do Cue3D quando não há WebGL.
// Mesmas props do Cue e do Cue3D. Os olhos mudam de forma por CSS (traço, pílula, arcos) e seguem o mouse de leve; um laço só de
// requestAnimationFrame para todos os CueFlat da tela, que para quando nada se move e não roda fora da vista nem com a janela escondida.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'

/** O que o Cue está fazendo, vindo do estado do Agente. happy e sorry são reações: aparecem quando o estado muda e passam. */
export type CueMood = 'idle' | 'listening' | 'thinking' | 'working' | 'happy' | 'sorry' | 'asleep'
/** A cara de agora: o humor ou uma reação passageira (pet é o afago). */
export type CueFace = CueMood | 'pet'

export interface CueProps {
  mood?: CueMood
  /** Largura em px (a altura segue a proporção da marca). */
  size?: number
  /** Muda a cada passo pronto enquanto trabalha: um pulinho. */
  beat?: number
  /** O campo que ele olha enquanto a pessoa escreve. */
  watch?: RefObject<HTMLElement | null>
  /** Quanto já foi escrito: o olhar anda junto com o texto. */
  typed?: number
  /** Andamento real da geração (0 a 1). Sem ele, trabalhando, a barra só corre (nunca um número inventado). */
  progress?: number
  /** happy e sorry ficam enquanto o humor disser (em vez de só como reação ao fim de um trabalho). */
  persist?: boolean
  className?: string
}

// Desenho da marca em unidades (y para baixo), o mesmo do Cue3D. As três peças encostam embaixo, com folga de 12 entre elas.
export const MARK_W = 300
export const MARK_H = 270
export interface LSpec {
  x0: number
  y0: number
  x1: number
  y1: number
  /** Espessura dos braços. */
  t: number
  /** Raio do canto de fora (o grande, em cima à esquerda). */
  R: number
  /** Raio do canto de dentro. */
  ri: number
  /** Raio das pontas dos braços. */
  re: number
}
export const OUTER: LSpec = { x0: 0, y0: 0, x1: 300, y1: 270, t: 68, R: 66, ri: 16, re: 26 }
export const INNER: LSpec = { x0: 80, y0: 80, x1: 284, y1: 270, t: 58, R: 50, ri: 14, re: 23 }
export const FACE = { x0: 150, y0: 150, x1: 276, y1: 270, r: 32 }
/** Centro de cada olho no rosto. */
export const EYES = [
  { x: 190, y: 207 },
  { x: 238, y: 207 },
]

/** Cores lisas das marcas pequenas da referência. */
const COLORS = { outer: '#FB5D00', inner: '#FE8823', face: '#FFB17C', eye: '#2B1A12' }

/** O L com cantos redondos, no SVG (sentido horário na tela). */
export function lPath({ x0, y0, x1, y1, t, R, ri, re }: LSpec) {
  return [
    `M${x0 + R} ${y0}H${x1 - re}A${re} ${re} 0 0 1 ${x1} ${y0 + re}V${y0 + t - re}A${re} ${re} 0 0 1 ${x1 - re} ${y0 + t}`,
    `H${x0 + t + ri}A${ri} ${ri} 0 0 0 ${x0 + t} ${y0 + t + ri}V${y1 - re}A${re} ${re} 0 0 1 ${x0 + t - re} ${y1}`,
    `H${x0 + re}A${re} ${re} 0 0 1 ${x0} ${y1 - re}V${y0 + R}A${R} ${R} 0 0 1 ${x0 + R} ${y0}Z`,
  ].join('')
}

/** Forma de cada olho por cara: largura e altura da pílula (o traço é uma pílula deitada), arcos e inclinação. */
export interface EyeShape {
  w: number
  h: number
  /** 1: arcos de sorriso (∩). */
  happy: number
  /** 1: olhos fechados de sono (∪). */
  sleep: number
  /** Inclinação de cada olho (o direito vai espelhado), em radianos. */
  tilt: number
  /** Para onde os olhos ficam, além do olhar: x e y de -1 a 1 (y para cima). */
  dx: number
  dy: number
}
/** Medidas dos olhos: pílula aberta (w × h) e traço (dw × dh). O desenho plano tem olhos maiores, para ler em 28 px. */
export interface EyeSizes {
  w: number
  h: number
  dw: number
  dh: number
}
const FLAT_EYES: EyeSizes = { w: 15, h: 42, dw: 26, dh: 9 }
export function eyeShape(face: CueFace, hover: boolean, d: EyeSizes = FLAT_EYES): EyeShape {
  const open = { w: d.w, h: d.h, happy: 0, sleep: 0, tilt: 0, dx: 0, dy: 0 }
  const wide = { ...open, w: d.w * 1.07, h: d.h * 1.1 }
  switch (face) {
    case 'idle':
      // Em espera: traços curtos, calmos. Com o mouse em cima ele presta atenção e abre os olhos.
      return hover ? wide : { ...open, w: d.dw, h: d.dh }
    case 'listening':
      return wide
    case 'thinking':
      return { ...open, h: d.h * 0.95, dy: 0.3 }
    case 'working':
      // Foco: olhos um pouco mais baixos e apertados, olhando a barra.
      return { ...open, h: d.h * 0.79, dy: -0.45 }
    case 'happy':
    case 'pet':
      return { ...open, h: d.dh, happy: 1 }
    case 'sorry':
      return { ...open, w: d.w * 0.93, h: d.h * 0.57, tilt: 0.32, dy: -0.6 }
    case 'asleep':
      return { ...open, h: d.dh, sleep: 1 }
  }
}

/** Afago: três cliques seguidos em até 1,6 s dão uma volta. */
export function petCount(list: number[], now: number) {
  return [...list.filter(x => now - x < 1600), now]
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// Estilos dos dois Cues, postos uma vez na página (o componente não depende do CSS do app).
const CSS = `
.cueflat{flex:none;overflow:visible;cursor:pointer;display:block}
.cueflat .cf-eye{transition:x .38s cubic-bezier(.3,.7,.4,1),y .38s cubic-bezier(.3,.7,.4,1),width .38s cubic-bezier(.3,.7,.4,1),height .38s cubic-bezier(.3,.7,.4,1),rx .38s cubic-bezier(.3,.7,.4,1),opacity .2s ease,transform .38s cubic-bezier(.3,.7,.4,1);transform-box:fill-box;transform-origin:center}
.cueflat .cf-arc{fill:none;stroke-linecap:round;transition:opacity .22s ease}
.cueflat .cf-hop{transform-box:view-box;transform-origin:150px 270px}
.cue-bar{position:absolute;left:50%;height:4px;border-radius:4px;transform:translateX(-50%);background:rgba(255,255,255,.08);overflow:hidden;opacity:0;transition:opacity .35s ease;pointer-events:none}
.cue-bar[data-on]{opacity:1}
.cue-bar>i{position:absolute;inset:0 auto 0 0;border-radius:inherit;background:#FF802E;box-shadow:0 0 10px rgba(255,128,46,.55);transition:width .4s cubic-bezier(.3,.7,.4,1)}
.cue-bar[data-mode=wait]>i{width:34%!important;animation:cue-shimmer 1.5s cubic-bezier(.45,0,.55,1) infinite}
@keyframes cue-shimmer{from{transform:translateX(-100%)}to{transform:translateX(300%)}}
@media (prefers-reduced-motion:reduce){.cue-bar[data-mode=wait]>i{animation:none;width:100%!important;opacity:.45}}
`
export function useCueStyles() {
  useLayoutEffect(() => {
    if (document.getElementById('cue-styles')) return
    const s = document.createElement('style')
    s.id = 'cue-styles'
    s.textContent = CSS
    document.head.append(s)
  }, [])
}

/** A barra do Gerando: o andamento real, ou um brilho correndo quando o motor não diz quanto falta. Pronto: enche e some. */
export function CueBar({ mode, progress, width, top }: { mode: 'off' | 'run' | 'done'; progress?: number; width: number; top: number }) {
  const known = progress !== undefined && Number.isFinite(progress)
  const fill = mode === 'done' ? 1 : known ? Math.max(0, Math.min(1, progress)) : 0
  return (
    <div className="cue-bar" data-on={mode === 'run' || undefined} data-mode={mode === 'run' && !known ? 'wait' : undefined} style={{ width, top }}>
      <i style={{ width: `${fill * 100}%` }} />
    </div>
  )
}

/** Reações da cara quando o humor muda (as mesmas regras do Cue): feliz e triste só ao terminar um trabalho. */
export function useReaction(mood: CueMood, beat: number, persist: boolean, on: { hop(kind: 'hop' | 'nudge' | 'sink'): void }) {
  const [reaction, setReaction] = useState<CueFace | null>(null)
  const [bar, setBar] = useState<'off' | 'run' | 'done'>(mood === 'working' ? 'run' : 'off')
  const timer = useRef(0)
  const barTimer = useRef(0)
  const react = (what: CueFace | null, ms = 0) => {
    clearTimeout(timer.current)
    setReaction(what)
    if (what && ms) timer.current = window.setTimeout(() => setReaction(null), ms)
  }
  const before = useRef({ mood, beat })
  const hop = useRef(on)
  hop.current = on
  useEffect(() => {
    const was = before.current
    before.current = { mood, beat }
    const fromWork = was.mood === 'thinking' || was.mood === 'working'
    if (was.mood !== mood) {
      clearTimeout(barTimer.current)
      if (mood === 'working') setBar('run')
      else if (was.mood === 'working' && mood === 'happy') {
        // A barra termina cheia e some (o trabalho acabou de verdade).
        setBar('done')
        barTimer.current = window.setTimeout(() => setBar('off'), 700)
      } else setBar('off')
      if (mood === 'happy' && (fromWork || persist)) {
        react('happy', persist ? 0 : 2600)
        hop.current.hop('hop')
      } else if (mood === 'sorry' && (fromWork || persist)) {
        react('sorry', persist ? 0 : 3600)
        hop.current.hop('sink')
      } else react(null)
    } else if (was.beat !== beat && mood === 'working') hop.current.hop('nudge')
  }, [mood, beat, persist])
  useEffect(
    () => () => {
      clearTimeout(timer.current)
      clearTimeout(barTimer.current)
    },
    [],
  )
  // happy e sorry só existem como reação (a não ser com persist): parados, ele volta ao normal.
  const face: CueFace = reaction ?? (!persist && (mood === 'happy' || mood === 'sorry') ? 'idle' : mood)
  return { face, react, bar }
}

// Laço compartilhado dos CueFlat: um ouvinte de ponteiro e um quadro por vez.
interface Live {
  measure(): void
  step(dt: number, now: number): boolean
}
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
  window.addEventListener('blur', onLeave)
  document.documentElement.addEventListener('mouseleave', onLeave)
  document.addEventListener('visibilitychange', onHidden)
}
function part() {
  if (--users) return
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('blur', onLeave)
  document.documentElement.removeEventListener('mouseleave', onLeave)
  document.removeEventListener('visibilitychange', onHidden)
  cancelAnimationFrame(frame)
  frame = 0
}

const HOPS: Record<'hop' | 'nudge' | 'sink' | 'twirl', [Keyframe[], number]> = {
  hop: [
    [
      { transform: 'translateY(0) scale(1, 1)' },
      { transform: 'translateY(0) scale(1.1, 0.86)', offset: 0.18 },
      { transform: 'translateY(-52px) scale(0.93, 1.08)', offset: 0.45 },
      { transform: 'translateY(0) scale(1.06, 0.93)', offset: 0.74 },
      { transform: 'translateY(0) scale(1, 1)' },
    ],
    640,
  ],
  nudge: [
    [
      { transform: 'translateY(0) scale(1, 1)' },
      { transform: 'translateY(0) scale(1.05, 0.94)', offset: 0.2 },
      { transform: 'translateY(-20px) scale(0.97, 1.03)', offset: 0.5 },
      { transform: 'translateY(0) scale(1, 1)' },
    ],
    420,
  ],
  sink: [[{ transform: 'translateY(0) scale(1, 1)' }, { transform: 'translateY(10px) scale(1.02, 0.95)', offset: 0.4 }, { transform: 'translateY(0) scale(1, 1)' }], 1400],
  twirl: [[{ transform: 'translateY(0) scale(1, 1)' }, { transform: 'translateY(-36px) scale(-1, 1)', offset: 0.5 }, { transform: 'translateY(0) scale(1, 1)' }], 700],
}
const BLINK: Keyframe[] = [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0.12)', offset: 0.45 }, { transform: 'scaleY(1)' }]

export function CueFlat({ mood = 'idle', size = 28, beat = 0, watch, typed = 0, progress, persist = false, className }: CueProps) {
  useCueStyles()
  const svg = useRef<SVGSVGElement>(null)
  const [hover, setHover] = useState(false)
  const play = (kind: keyof typeof HOPS) => {
    if (reduced()) return
    const [frames, ms] = HOPS[kind]
    svg.current?.querySelector('.cf-hop')?.animate(frames, { duration: ms, easing: kind === 'twirl' || kind === 'sink' ? 'ease-in-out' : 'cubic-bezier(0.3, 0.7, 0.4, 1)' })
  }
  const { face, react, bar } = useReaction(mood, beat, persist, { hop: play })
  const shape = eyeShape(face, hover && size >= 40)
  // Pequeno: olhos mais grossos, para não sumirem (no mínimo uns 2,4 px de largura na tela).
  const k = MARK_W / size
  const grow = Math.max(1, (2.4 * k) / shape.w)
  const w = shape.w * Math.min(grow, 1.75)
  const h = Math.max(shape.h * Math.min(grow, 1.35), w * 0.62)
  const stroke = Math.max(7, 1.35 * k)

  // O que o laço lê a cada quadro.
  const now = useRef({ face, typed, watch })
  useLayoutEffect(() => {
    now.current = { face, typed, watch }
    kick()
  })

  useEffect(() => {
    const el = svg.current
    if (!el) return
    const look = el.querySelector<SVGGElement>('.cf-look')!
    const faceG = el.querySelector<SVGGElement>('.cf-face')!
    let box: DOMRect | null = null
    let field: DOMRect | null = null
    const at = { x: 0, y: 0 }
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
        const free = s.face === 'idle' || s.face === 'listening' || s.face === 'happy' || s.face === 'pet'
        if (free && box && box.width) {
          const cx = box.left + (box.width * 215) / MARK_W
          const cy = box.top + (box.height * 207) / MARK_H
          let px: number | null = null
          let py = 0
          if (field) {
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
            const f = Math.min(1, d / (box.width * 3))
            tx = (dx / d) * f * 11
            ty = (dy / d) * f * 9
          }
        }
        const k = 1 - Math.exp(-dt * 9)
        at.x += (tx - at.x) * k
        at.y += (ty - at.y) * k
        look.setAttribute('transform', `translate(${at.x.toFixed(2)} ${at.y.toFixed(2)})`)
        faceG.setAttribute('transform', `translate(${(at.x * 0.3).toFixed(2)} ${(at.y * 0.3).toFixed(2)})`)
        return Math.abs(tx - at.x) > 0.03 || Math.abs(ty - at.y) > 0.03
      },
    }
    let blinkT = 0
    const blink = () => {
      blinkT = window.setTimeout(
        () => {
          if (!document.hidden) for (const b of el.querySelectorAll('.cf-pill')) b.animate(BLINK, { duration: 170, easing: 'ease-in-out' })
          blink()
        },
        2000 + Math.random() * 4600,
      )
    }
    let shown = false
    const show = (on: boolean) => {
      if (on === shown) return
      shown = on
      clearTimeout(blinkT)
      live.delete(inst)
      if (!on) return
      blink()
      if (reduced()) return
      live.add(inst)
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
  }, [])

  const pets = useRef<number[]>([])
  const pet = () => {
    pets.current = petCount(pets.current, performance.now())
    react('pet', 1100)
    if (pets.current.length >= 3) {
      pets.current = []
      play('twirl')
    } else play('hop')
  }

  const height = Math.round((size * MARK_H) / MARK_W)
  const pad = 14
  // Os arcos de sorriso e de sono no mesmo lugar dos olhos.
  // Arcos: meia corda c e raio 1,25 c, uma curva rasa como um ^.
  const arcC = Math.min(14, Math.max(11, w * 0.8))
  const arcR = arcC * 1.25
  const sag = arcC * 0.5
  const eyeY = EYES[0].y - shape.dy * 12
  const showBar = size >= 40
  return (
    <span className={className ? `cueflat-wrap ${className}` : 'cueflat-wrap'} style={{ position: 'relative', display: 'inline-block', width: size, height, flex: 'none' }}>
      <svg
        ref={svg}
        className="cueflat"
        data-face={face}
        viewBox={`${-pad} ${-pad} ${MARK_W + pad * 2} ${MARK_H + pad * 2}`}
        width={size + (2 * pad * size) / MARK_W}
        height={height + (2 * pad * size) / MARK_W}
        style={{ margin: `${(-pad * size) / MARK_W}px` }}
        aria-hidden="true"
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        onClick={pet}
      >
        <g className="cf-hop">
          <path d={lPath(OUTER)} fill={COLORS.outer} />
          <path d={lPath(INNER)} fill={COLORS.inner} />
          <g className="cf-face">
            <rect x={FACE.x0} y={FACE.y0} width={FACE.x1 - FACE.x0} height={FACE.y1 - FACE.y0} rx={FACE.r} fill={COLORS.face} />
            <g className="cf-look">
              {EYES.map((e, i) => {
                const side = i ? -1 : 1
                const pillOn = 1 - Math.max(shape.happy, shape.sleep)
                const ph = pillOn ? h : w
                const st: CSSProperties = {
                  x: e.x - w / 2,
                  y: eyeY - ph / 2,
                  width: w,
                  height: ph,
                  rx: Math.min(w, ph) / 2,
                  opacity: pillOn,
                  transform: `rotate(${(shape.tilt * side * 180) / Math.PI}deg)`,
                } as CSSProperties
                return (
                  <g key={i}>
                    <rect className="cf-eye cf-pill" fill={COLORS.eye} style={st} />
                    <path
                      className="cf-arc"
                      d={`M${e.x - arcC} ${eyeY + sag / 2}A${arcR} ${arcR} 0 0 1 ${e.x + arcC} ${eyeY + sag / 2}`}
                      stroke={COLORS.eye}
                      strokeWidth={stroke}
                      style={{ opacity: shape.happy }}
                    />
                    <path
                      className="cf-arc"
                      d={`M${e.x - arcC} ${eyeY - sag / 2}A${arcR} ${arcR} 0 0 0 ${e.x + arcC} ${eyeY - sag / 2}`}
                      stroke={COLORS.eye}
                      strokeWidth={stroke}
                      style={{ opacity: shape.sleep }}
                    />
                  </g>
                )
              })}
            </g>
          </g>
        </g>
      </svg>
      {showBar && <CueBar mode={bar} progress={progress} width={Math.round(size * 0.8)} top={height + Math.max(8, size * 0.1)} />}
    </span>
  )
}

export default CueFlat

// O Cue, mascote do Agente. Cue: o grande, com o corpo filmado e os olhos vivos. CueFace: o avatar ao lado das mensagens, com o corpo
// parado e o mesmo rosto vivo, sem vídeo rodando. Os dois olham o mouse, ou o campo enquanto a pessoa escreve.
import { useEffect, useRef, useSyncExternalStore, type RefObject } from 'react'
import resting from '../assets/cue/cue-corpo.webp'
import { actor, crisp, poseOf, type Actor } from './actor'
import { biter } from './bite'
import { drawFace, eyesReady } from './face'
import { life, type Point } from './life.mjs'
import { pulse } from './pulse'
import { between, BOX, FACES, type Act, type Pose } from './pose.mjs'
import './cue.css'

/** O que o Cue está fazendo, vindo do estado do Agente. */
export type CueMood = 'idle' | 'listening' | 'thinking' | 'working' | 'happy' | 'sorry' | 'asleep'
interface Looks {
  mood?: CueMood
  /** O campo que ele olha enquanto a pessoa escreve, e quanto já foi escrito: o olhar anda com o texto. */
  watch?: RefObject<HTMLElement | null>
  typed?: number
}

/** A altura dos olhos no lugar dele. */
const EYES = (0.445 - BOX.top) / BOX.tall
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const watchCalm = (changed: () => void) => {
  calm.addEventListener('change', changed)
  return () => calm.removeEventListener('change', changed)
}
const ACTS: Record<CueMood, Act> = { idle: 'parado', listening: 'parado', thinking: 'pensa', working: 'pensa', happy: 'feliz', sorry: 'triste', asleep: 'dorme' }

/** Para onde ele olha, a partir do meio dos olhos: o campo, enquanto a pessoa escreve, ou o mouse. */
function useGaze(box: RefObject<HTMLElement | null>, eyes: number, look: (to: Point | null) => void, { mood, watch, typed = 0 }: Looks) {
  const now = useRef({ mood, watch, typed })
  now.current = { mood, watch, typed }
  const to = useRef(look)
  to.current = look
  const aim = (x: number, y: number) => {
    const b = box.current?.getBoundingClientRect()
    if (b?.width) to.current({ x: (x - b.x - b.width / 2) / Math.max(220, b.width * 0.75), y: (y - b.y - b.height * eyes) / Math.max(180, b.width * 0.6) })
  }
  useEffect(() => {
    if (mood !== 'listening' || !watch?.current) return
    const f = watch.current.getBoundingClientRect()
    aim(f.x + 24 + ((typed % 64) / 64) * Math.max(0, f.width - 48), f.y + Math.min(28, f.height / 2))
  }, [mood, typed])
  useEffect(() => {
    const move = (e: PointerEvent) => now.current.mood !== 'listening' && aim(e.clientX, e.clientY)
    const away = () => now.current.mood !== 'listening' && to.current(null)
    addEventListener('pointermove', move, { passive: true })
    addEventListener('blur', away)
    document.documentElement.addEventListener('pointerleave', away)
    return () => {
      removeEventListener('pointermove', move)
      removeEventListener('blur', away)
      document.documentElement.removeEventListener('pointerleave', away)
    }
  }, [])
}

/** O Cue grande. size: o lado do quadro em px (o corpo ocupa uns três quartos). photo: uma foto que acabou de chegar, que ele come. */
export function Cue({ mood = 'idle', size = 280, watch, typed, photo, hello }: Looks & { size?: number; photo?: { url: string; at: number } | null; hello?: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const cue = useRef<Actor | null>(null)
  const bite = useRef<ReturnType<typeof biter> | null>(null)
  useEffect(() => {
    const b = (bite.current = biter(host.current!, () => cue.current))
    const c = (cue.current = actor(canvas.current!, { still: () => calm.matches, mood: b.mood, mouth: b.mouth }))
    const loose = crisp(canvas.current!)
    if (hello && mood === 'idle') c.act('acena')
    return () => {
      loose()
      b.end()
      c.stop()
      cue.current = null
    }
  }, [])
  const act = ACTS[mood]
  const first = useRef(true)
  useEffect(() => {
    if (!first.current || act !== 'parado') cue.current?.act(act)
    first.current = false
  }, [act])
  useEffect(() => {
    // Só a que chegou agora: uma conversa nova não come de novo a foto de antes.
    if (photo && !calm.matches && Date.now() - photo.at < 1500) void bite.current?.eat(photo.url).catch(() => bite.current?.end())
  }, [photo])
  useGaze(host, EYES, to => cue.current?.look(to), { mood, watch, typed })
  // Carinho: o mouse vai e vem por cima da tela dele, sem botão apertado.
  const rub = useRef({ x: 0, y: 0, at: 0, far: 0 })
  return (
    <div
      ref={host}
      className="cue"
      style={{ width: size, height: size * BOX.tall }}
      aria-hidden="true"
      onClick={() => mood !== 'asleep' && cue.current?.act('feliz')}
      onPointerMove={e => {
        const b = e.currentTarget.getBoundingClientRect()
        const r = rub.current
        const over = Math.abs(e.clientX - b.x - size / 2) < size * 0.2 && Math.abs(e.clientY - b.y - size * BOX.tall * EYES) < size * 0.17
        r.far = over && e.timeStamp - r.at < 260 ? r.far + Math.hypot(e.clientX - r.x, e.clientY - r.y) : 0
        Object.assign(r, { x: e.clientX, y: e.clientY, at: e.timeStamp })
        if (r.far > size * 0.38) cue.current?.pet()
      }}
    >
      <canvas ref={canvas} style={{ top: -size * BOX.top }} />
    </div>
  )
}

// ---------- o avatar ----------
/** O pedaço do quadro que o avatar mostra: o corpo enche o quadrado. */
const CLOSE = { x: 0.125, y: 0.135, side: 0.75 }
const FRAME = 480
let bodies: Promise<{ image: CanvasImageSource; size: number }[]> | null = null
/** O corpo em metades sucessivas: reduzir muito de uma vez só serrilha. */
const bodyReady = () =>
  (bodies ??= (async () => {
    const full = new Image()
    full.src = resting
    await full.decode()
    const list: { image: CanvasImageSource; size: number }[] = [{ image: full, size: FRAME }]
    for (let n = FRAME / 2; n >= 30; n /= 2) {
      const c = document.createElement('canvas')
      c.width = c.height = n
      c.getContext('2d')!.drawImage(list[list.length - 1].image, 0, 0, n, n)
      list.push({ image: c, size: n })
    }
    return list
  })().catch(err => {
    bodies = null
    throw err
  }))

/** O Cue pequeno. live: é a última mensagem; as outras ficam paradas, sem gastar nada. */
export function CueFace({ mood = 'idle', size = 28, live = true, watch, typed }: Looks & { size?: number; live?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  /** Parado: as mensagens de antes, e todas com movimento reduzido. Aí ele só é redesenhado quando o humor muda. */
  const still = useSyncExternalStore(watchCalm, () => calm.matches) || !live
  const eyes = useRef<ReturnType<typeof life> | null>(null)
  eyes.current ??= life()
  const now = useRef({ mood, since: 0, glad: false })
  // Feliz e triste são reações ao fim de um trabalho: aparecem e passam.
  if (now.current.mood !== mood) {
    const worked = now.current.mood === 'thinking' || now.current.mood === 'working'
    now.current = { mood, since: performance.now(), glad: worked && (mood === 'happy' || mood === 'sorry') }
  }
  useGaze(canvas, 0.42, to => eyes.current!.look(to), { mood, watch, typed })
  useEffect(() => {
    const c = canvas.current!
    const g = c.getContext('2d')!
    const rest = poseOf('parado', 0)
    let halt = () => {}
    let later = 0
    let gone = false
    let seen = true
    let before = 0
    let k = 0
    let face: Partial<Pose> = {}
    const px = Math.round(size * Math.min(2, Math.max(1, devicePixelRatio)))
    c.width = c.height = px
    const paint = (list: { image: CanvasImageSource; size: number }[], at: number) => {
      const { mood: m, since, glad } = now.current
      const dt = Math.min(0.1, before ? (at - before) / 1000 : 0)
      before = at
      const passing = glad && at - since < (m === 'happy' ? 2600 : 3600)
      const want = m === 'asleep' ? FACES.sleepy : m === 'thinking' || m === 'working' ? { ...FACES.thinking, dt: at / 1000 } : passing ? (m === 'happy' ? FACES.joy : FACES.gloomy) : null
      if (want) face = want
      k = still ? (want ? 1 : 0) : k + ((want ? 1 : 0) - k) * (1 - Math.exp(-dt * 8))
      const v = still ? { x: 0, z: 0, lid: 1, joy: 0 } : eyes.current!.tick(dt, m === 'asleep' ? 0 : 1)
      c.dataset.face = want ? m : 'idle'
      const pose = between(rest, { ...rest, ...face }, k)
      const side = px / CLOSE.side
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.clearRect(0, 0, px, px)
      g.translate(-CLOSE.x * side, -CLOSE.y * side)
      g.imageSmoothingQuality = 'high'
      g.drawImage((list.findLast(b => b.size >= side) ?? list[0]).image, 0, 0, side, side)
      drawFace(g, side, pose, { ...v, css: size / CLOSE.side })
    }
    void Promise.all([bodyReady(), eyesReady()])
      .then(([list]) => {
        if (gone) return
        paint(list, performance.now())
        c.dataset.ready = ''
        // A alegria e a tristeza passam também para quem não vê animação.
        if (still) return void (later = now.current.glad ? window.setTimeout(() => paint(list, performance.now()), 3700) : 0)
        halt = pulse((_, at) => seen && paint(list, at))
      })
      .catch(err => console.error(err))
    const watching = new IntersectionObserver(([e]) => (seen = e.isIntersecting))
    watching.observe(c)
    return () => {
      gone = true
      halt()
      clearTimeout(later)
      watching.disconnect()
    }
  }, [size, still, still ? mood : ''])
  return <canvas ref={canvas} className="cue-face" style={{ width: size, height: size }} aria-hidden="true" />
}
export default Cue

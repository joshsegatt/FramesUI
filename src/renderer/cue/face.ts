// O rosto do Cue, desenhado ao vivo por cima do corpo filmado. O olho aberto é um recorte do render; a pálpebra, a boca e os pontos são
// desenhados aqui, na superfície da tela dele (pose.mjs), então acompanham cada quadro do gesto.
import eye from '../assets/cue/cue-olho.webp'
import { clamp, dome, EYE, mix, projector, REST, SCREEN, smooth, type P2, type Pose } from './pose.mjs'

/** Meio lado do recorte do olho, em unidades do corpo. */
const HALF = 0.235
const TILE = 170
const INK = '#22130b'
const RAD = Math.PI / 180

type At = ReturnType<typeof projector>
const steps = (at: At, x: number, y: number, z: number) => {
  const o = at([x, y, z])
  const a = at([x + 0.1, y, z])
  const b = at([x, y, z + 0.1])
  return { o, x: [(a[0] - o[0]) * 10, (a[1] - o[1]) * 10] as P2, z: [(b[0] - o[0]) * 10, (b[1] - o[1]) * 10] as P2 }
}
const home = [-1, 1].map(s => steps(projector(REST), s * EYE.x, dome(s * EYE.x, EYE.z) - 0.004, EYE.z))
const ONE = Math.hypot(...home[0].x)

/** O olho em metades sucessivas: no avatar pequeno ele sai da que tem quase o tamanho dele, sem serrilhar. */
const eyes: { image: CanvasImageSource; size: number }[] = []
let loading: Promise<void> | null = null
export const eyesReady = () =>
  (loading ??= (async () => {
    const full = new Image()
    full.src = eye
    await full.decode()
    eyes.push({ image: full, size: TILE })
    for (let k = 2; k <= 16; k *= 2) {
      const c = document.createElement('canvas')
      c.width = Math.round(TILE / k)
      c.height = Math.round((2 * TILE) / k)
      c.getContext('2d')!.drawImage(eyes[eyes.length - 1].image, 0, 0, c.width, c.height)
      eyes.push({ image: c, size: TILE / k })
    }
  })().catch(err => {
    loading = null
    throw err
  }))

/** O que vai por cima da cara do gesto: o olhar, a piscada, o afago e a boca de quem come. */
export interface Over {
  x: number
  z: number
  lid: number
  joy: number
  mouth?: Partial<Pick<Pose, 'mw' | 'mb' | 'mo'>>
  /** Quanto do rosto está escondido por outra coisa na tela dele. */
  hidden?: number
  /** O lado do quadro na tela, em px: pequeno, o traço engrossa e o olho cresce, para a boca não sumir. */
  css?: number
}

export function drawFace(g: CanvasRenderingContext2D, side: number, p: Pose, v: Over) {
  const shown = 1 - (v.hidden ?? 0)
  if (shown <= 0) return
  const at = projector(p)
  const on = (x: number, z: number): P2 => {
    const q = at([x, dome(x, z), z])
    return [q[0] * side, q[1] * side]
  }
  const unit = Math.hypot(...steps(at, 0, dome(0, SCREEN.c), SCREEN.c).z) * side
  const css = v.css ?? side
  const bold = 0.88 * (1 + 1.5 * (1 - smooth(40, 240, css)))
  const big = 1 + 0.16 * (1 - smooth(40, 200, css))
  const all = g.globalAlpha * shown
  g.save()
  g.globalAlpha = all
  g.lineCap = g.lineJoin = 'round'
  g.strokeStyle = g.fillStyle = INK
  const stroke = (pts: P2[], r: number) => {
    g.lineWidth = r * 2 * unit * bold
    g.beginPath()
    pts.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)))
    g.stroke()
  }
  const [gx, z] = [p.gx + v.x, EYE.z + p.gz + v.z]
  // Alegre, o olho sorri (arco para cima); dormindo, a linha pende. No meio, a pálpebra: uma curva que desce arqueada e fecha caída.
  const arc = mix(p.arc, 0.95, v.joy)
  const lid = Math.min(p.lid, v.lid) * (1 - v.joy)
  const open = clamp(lid)
  const wanted = 2 * HALF * unit * g.getTransform().a
  const tile = eyes.findLast(e => e.size >= wanted) ?? eyes[0]
  for (const s of tile ? [0, 1] : []) {
    const sign = s ? 1 : -1
    const ex = sign * EYE.x + gx
    const now = steps(at, ex, dome(ex, z) - 0.004, z)
    // O recorte foi feito no repouso: aqui ele acompanha a inclinação, o amasso e a virada do corpo (o olho é uma bola, não um adesivo).
    const turn = p.turn * RAD
    const round = Math.hypot(Math.cos(turn), 0.69 * Math.sin(turn)) / Math.max(0.2, Math.cos(turn))
    const half = HALF * ONE * Math.max(1, lid) * big * side
    const [kx, kz] = [(half * round) / ONE, half / Math.hypot(...home[s].z)]
    const [ox, oy] = [now.o[0] * side, now.o[1] * side]
    const [ax, ay, bx, by] = [now.x[0] * kx, now.x[1] * kx, now.z[0] * kz, now.z[1] * kz]
    const to = (u: number, w: number): P2 => [ox + ax * u - bx * w, oy + ay * u - by * w]
    // Em medidas do recorte (-1 a 1; a bola tem 0,68): o meio e as pontas da beirada da pálpebra, do aberto ao fechado.
    const [middle, ends, lean] = [mix(0.2, -0.76, open), mix(0.04, -0.4, open), p.slant * sign * 0.62 * Math.min(1, open * 3)]
    const edge = (u: number) => ends + (middle - ends) * (1 - (u / 0.7) ** 2) + lean * u
    if (open <= 0.03) {
      // Fechado de todo: a mesma linha, que vira o sorriso ou o sono sem trocar de desenho.
      const k = smooth(0, 0.4, Math.abs(arc))
      const line = Array.from({ length: 21 }, (_, i): P2 => {
        const u = i / 10 - 1
        const a = to(u * 0.6, edge(u * 0.6))
        const b = on(ex + 0.112 * u, z + arc * (0.055 - 0.085 * u * u))
        return [mix(a[0], b[0], k), mix(a[1], b[1], k)]
      })
      stroke(line, 0.0165)
      continue
    }
    g.save()
    if (open < 0.985 || Math.abs(lean) > 0.01) {
      const low = mix(0.22, 1, smooth(0, 0.62, open))
      const across = Array.from({ length: 25 }, (_, i) => (i / 12 - 1) * 0.98)
      g.beginPath()
      across.forEach((u, i) => (i ? g.lineTo(...to(u, edge(u))) : g.moveTo(...to(u, edge(u)))))
      for (const u of across.toReversed()) g.lineTo(...to(u, Math.max(edge(u), low - 0.16 * (1 - low) * u * u)))
      g.closePath()
      g.clip()
    }
    g.transform(ax, ay, -bx, -by, ox, oy)
    g.drawImage(tile.image, 0, s * tile.size, tile.size, tile.size, -1, -1, 2, 2)
    g.restore()
    // A dobra: um tom de porcelana na parte coberta, e a linha dos cílios na beirada.
    const cover = 1 - smooth(0.8, 0.98, open)
    if (cover > 0.01) {
      const across = Array.from({ length: 21 }, (_, i) => (i / 10 - 1) * 0.655)
      const rim = (u: number) => -Math.sqrt(Math.max(0, 0.66 ** 2 - u * u))
      g.globalAlpha = all * cover * 0.34
      g.fillStyle = 'rgba(196, 120, 78, 0.3)'
      g.beginPath()
      across.forEach((u, i) => (i ? g.lineTo(...to(u, Math.min(edge(u), rim(u)))) : g.moveTo(...to(u, Math.min(edge(u), rim(u))))))
      for (const u of across.toReversed()) g.lineTo(...to(u, edge(u)))
      g.closePath()
      g.fill()
      g.fillStyle = INK
    }
    const lashes = Array.from({ length: 41 }, (_, i) => (i / 20 - 1) * 0.7).filter(u => u * u + edge(u) ** 2 < 0.49)
    if (lashes.length > 2) {
      g.globalAlpha = all * (1 - smooth(0.9, 0.99, open))
      stroke(lashes.map(u => to(u, edge(u))), 0.0075 + 0.009 * (1 - smooth(0.05, 0.7, open)))
    }
    g.globalAlpha = all
  }
  // A boca acompanha o olhar um pouco menos que os olhos: o rosto ganha fundo.
  const mx = p.gx + v.x * 0.62
  const mz = SCREEN.c - 0.17 + (p.gz + v.z * 0.7) * 0.8
  const mo = v.mouth?.mo ?? p.mo
  const oval = (cz: number, w: number, up: number, down: number) => {
    g.beginPath()
    for (let i = 0; i < 48; i++) {
      const t = (i / 48) * 2 * Math.PI
      const q = on(mx + w * Math.cos(t), cz + (Math.sin(t) > 0 ? up : down) * Math.sin(t))
      if (i) g.lineTo(...q)
      else g.moveTo(...q)
    }
    g.closePath()
  }
  if (p.dots > 0.05) {
    g.fillStyle = '#f17128'
    for (let i = 0; i < 3; i++) {
      const up = Math.max(0, Math.sin(2 * Math.PI * (p.dt - i * 0.14)))
      g.beginPath()
      g.arc(...on(mx + 0.02 + (i - 1) * 0.088, mz + 0.034 * up * p.dots), (0.022 + 0.006 * up) * p.dots * unit * Math.max(1, bold), 0, 7)
      g.fill()
    }
  } else if (mo > 0.06) {
    const top = mz + 0.02 * (1 - mo)
    g.fillStyle = '#701606'
    oval(top + 0.03 * mo, 0.085 + 0.04 * mo, 0.03 * mo, 0.135 * mo)
    g.fill()
    if (mo >= 0.35) {
      g.clip()
      g.fillStyle = '#ec6846'
      oval(top - 0.066 * mo, 0.078 * mo, 0.036 * mo, 0.05 * mo)
      g.fill()
    }
  } else {
    const w = v.mouth?.mw ?? mix(p.mw, 0.105, v.joy)
    const b = v.mouth?.mb ?? mix(p.mb, 0.07, v.joy)
    const line = Array.from({ length: 21 }, (_, i) => {
      const u = i / 10 - 1
      return on(mx + w * u, mz - b * (1 - u * u))
    })
    stroke(line, 0.0145)
  }
  g.restore()
}

/** A tela dele no quadro, para mostrar algo lá dentro. to: do meio (0, 0) às beiradas (-1 a 1). */
export function screenOf(side: number, p: Pose) {
  const at = projector(p)
  const to = (x: number, y: number): P2 => {
    const [X, Z] = [x * SCREEN.x, SCREEN.c - y * SCREEN.z]
    const q = at([X, dome(X, Z), Z])
    return [q[0] * side, q[1] * side]
  }
  const path = new Path2D()
  for (let i = 0; i < 96; i++) {
    const [c, s] = [Math.cos((i / 48) * Math.PI), Math.sin((i / 48) * Math.PI)]
    const r = (Math.abs(c) ** 4.4 + Math.abs(s) ** 4.4) ** (-1 / 4.4) * 0.955
    if (i) path.lineTo(...to(c * r, s * r))
    else path.moveTo(...to(c * r, s * r))
  }
  path.closePath()
  return { path, to }
}
export type CueScreen = ReturnType<typeof screenOf>

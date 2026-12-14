import { useEffect, useRef } from 'react'

// Tela de espera: a marca em partículas, num espaço 3D. Ela se monta, gira na direção do mouse, abre caminho para o cursor e,
// com um clique, se espalha e se monta de novo. Não é barra de progresso: o andamento de verdade fica nas etapas.

const COUNT = 3200
/** Espessura da marca e quanto a peça solta fica à frente (nas unidades do desenho, 176 × 153). */
const DEPTH = 26
const FRONT = 16
/** Raio em volta do cursor que empurra as partículas (pixels). */
const PUSH = 84

type Dot = { hx: number; hy: number; hz: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; tone: number }

/** Contornos de brand/frames-mark.svg, com o centro em 0,0. */
const PIECES = (() => {
  const arc = Array.from({ length: 13 }, (_, i) => {
    const a = Math.PI + (i / 12) * (Math.PI / 2)
    return [44 + Math.cos(a) * 44, 44 + Math.sin(a) * 44]
  })
  return [
    { z: 0, points: [...arc, [176, 0], [176, 44], [46, 44], [46, 153], [0, 153]] },
    { z: FRONT, points: [[60, 60], [168, 60], [168, 100], [60, 100]] },
  ].map(p => ({ z: p.z, points: p.points.map(([x, y]) => [x - 88, y - 76.5]) }))
})()

function inside(points: number[][], x: number, y: number) {
  let hit = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i]
    const [bx, by] = points[j]
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit
  }
  return hit
}

/** Um lugar na marca: quase sempre nas arestas, que desenham a forma; o resto enche as faces. */
function place(): [number, number, number] {
  const piece = PIECES[Math.random() < 0.68 ? 0 : 1]
  const { points } = piece
  if (Math.random() < 0.62) {
    const sides = points.map((a, i) => ({ a, b: points[(i + 1) % points.length] })).map(s => ({ ...s, length: Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) }))
    let at = Math.random() * sides.reduce((n, s) => n + s.length, 0)
    const side = sides.find(s => (at -= s.length) <= 0) ?? sides[0]
    const t = Math.random()
    // Aresta da frente, aresta de trás ou a parede entre as duas.
    const edge = Math.random()
    return [side.a[0] + (side.b[0] - side.a[0]) * t, side.a[1] + (side.b[1] - side.a[1]) * t, piece.z + (edge < 0.45 ? DEPTH / 2 : edge < 0.75 ? -DEPTH / 2 : (Math.random() - 0.5) * DEPTH)]
  }
  for (;;) {
    const [x, y] = [(Math.random() - 0.5) * 176, (Math.random() - 0.5) * 153]
    if (inside(points, x, y)) return [x, y, piece.z + DEPTH / 2]
  }
}

/** top: altura do centro da marca (0 a 1). */
export function Mark3D({ top = 0.44 }: { top?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const scatter = () => (Math.random() - 0.5) * 900
    const dots: Dot[] = Array.from({ length: COUNT }, () => {
      const [hx, hy, hz] = place()
      const [x, y, z] = still ? [hx, hy, hz] : [scatter(), scatter(), scatter()]
      return { hx, hy, hz, x, y, z, vx: 0, vy: 0, vz: 0, size: 0.7 + Math.random() * 0.9, tone: Math.random() }
    })
    let [w, h, frame, last] = [0, 0, 0, 0]
    const begin = performance.now()
    const mouse = { x: 0, y: 0, on: false }
    let [yaw, pitch] = [-0.5, 0.2]

    const resize = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2)
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = Math.max(1, Math.round(w * dpr))
      canvas.height = Math.max(1, Math.round(h * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    const draw = (now: number) => {
      const dt = Math.min(0.033, last ? (now - last) / 1000 : 0.016)
      last = now
      const time = (now - begin) / 1000
      const scale = Math.min((h * 0.46) / 153, (w * 0.34) / 176, 1.6)
      const [cx, cy] = [w / 2, h * top]
      // Olha para o mouse; sem ele, balança devagar.
      const aim = mouse.on ? [((mouse.x - cx) / w) * 1.5, ((mouse.y - cy) / h) * -0.9] : [Math.sin(time * 0.5) * 0.5, Math.sin(time * 0.37) * 0.16]
      const ease = 1 - Math.exp(-dt * 3.2)
      yaw += (aim[0] - yaw) * ease
      pitch += (aim[1] - pitch) * ease
      const [cosY, sinY, cosP, sinP] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)]
      // Faixa de luz que atravessa a marca, como projetor passando.
      const beam = ((time * 150) % 520) - 260

      ctx.clearRect(0, 0, w, h)
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 190 * scale)
      glow.addColorStop(0, 'rgba(255, 98, 0, 0.13)')
      glow.addColorStop(1, 'rgba(255, 98, 0, 0)')
      ctx.fillStyle = glow
      ctx.fillRect(0, 0, w, h)

      ctx.globalCompositeOperation = 'lighter'
      for (const d of dots) {
        if (!still) {
          // Mola até o lugar, com atrito.
          d.vx += (d.hx - d.x) * 26 * dt
          d.vy += (d.hy - d.y) * 26 * dt
          d.vz += (d.hz - d.z) * 26 * dt
          const drag = Math.exp(-dt * 5.4)
          d.vx *= drag
          d.vy *= drag
          d.vz *= drag
          d.x += d.vx * dt
          d.y += d.vy * dt
          d.z += d.vz * dt
        }
        const x1 = d.x * cosY + d.z * sinY
        const z1 = d.z * cosY - d.x * sinY
        const y2 = d.y * cosP - z1 * sinP
        const z2 = z1 * cosP + d.y * sinP
        const k = 620 / (620 - z2)
        if (k <= 0 || k > 6) continue
        const px = cx + x1 * k * scale
        const py = cy + y2 * k * scale
        if (mouse.on && !still) {
          const [mx, my] = [px - mouse.x, py - mouse.y]
          const far = Math.hypot(mx, my)
          if (far < PUSH && far > 0.1) {
            const force = ((1 - far / PUSH) ** 2 * 5200 * dt) / scale
            d.vx += (mx / far) * force
            d.vy += (my / far) * force
            d.vz += force * (d.tone - 0.3)
          }
        }
        const lit = Math.max(0, 1 - Math.abs(d.x + d.y * 0.5 - beam) / 46)
        const front = Math.max(0.28, Math.min(1, 0.68 + z2 / 130))
        const green = Math.round(88 + d.tone * 34 + lit * 120)
        const blue = Math.round(lit * 190)
        const size = d.size * k * (1 + lit * 0.5) * Math.max(0.8, Math.min(1.5, scale))
        ctx.fillStyle = `rgba(255, ${green}, ${blue}, ${Math.min(1, (0.42 + d.tone * 0.4 + lit * 0.4) * front)})`
        ctx.fillRect(px - size / 2, py - size / 2, size, size)
      }
      ctx.globalCompositeOperation = 'source-over'
      if (!still && !document.hidden) frame = requestAnimationFrame(draw)
    }

    const restart = () => {
      cancelAnimationFrame(frame)
      last = 0
      if (!document.hidden) frame = requestAnimationFrame(draw)
    }
    const area = canvas.parentElement!
    const move = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect()
      Object.assign(mouse, { x: e.clientX - box.left, y: e.clientY - box.top, on: true })
    }
    const leave = () => (mouse.on = false)
    const burst = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('button, a, input')) return
      for (const d of dots) {
        const push = 500 + d.tone * 900
        const far = Math.hypot(d.x, d.y, d.z) || 1
        d.vx += (d.x / far) * push
        d.vy += (d.y / far) * push
        d.vz += (Math.random() - 0.3) * push
      }
    }

    resize()
    const ro = new ResizeObserver(() => {
      resize()
      if (still) restart()
    })
    ro.observe(canvas)
    document.addEventListener('visibilitychange', restart)
    if (!still) {
      area.addEventListener('pointermove', move)
      area.addEventListener('pointerleave', leave)
      area.addEventListener('click', burst)
    }
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
      document.removeEventListener('visibilitychange', restart)
      area.removeEventListener('pointermove', move)
      area.removeEventListener('pointerleave', leave)
      area.removeEventListener('click', burst)
    }
  }, [top])

  return <canvas ref={ref} className="mark3d" aria-hidden="true" />
}

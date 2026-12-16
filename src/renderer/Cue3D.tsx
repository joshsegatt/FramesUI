// Cue em 3D: o mascote do Agente como um brinquedo de vinil em tempo real (three.js, MIT). As três peças da marca (o L de fora, o L
// de dentro e o rosto) são formas extrudadas com chanfro redondo grande, em material acetinado, com luz de cima e da esquerda, luz
// quente de contorno e reflexo suave do ambiente; embaixo, uma sombra de contato que encolhe quando ele sobe.
// Vida: o corpo vira para o ponteiro em qualquer ponto da janela (mola amortecida, até 20 graus), os olhos andam no rosto, pisca,
// flutua e respira; com o mouse em cima ele se inclina para o cursor e arregala os olhos; um clique dá um pulo com cara feliz, três
// seguidos dão uma volta. Os olhos mudam de forma sem corte (traço, pílula, arcos de sorriso e de sono).
// Para o Cue grande (120 a 220 px): um renderizador por instância, que só desenha à vista e com a janela visível; com movimento
// reduzido, só pisca e troca de expressão, desenhando só quando algo muda. Sem WebGL, vira o CueFlat. Mesmas props do Cue.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { CueBar, CueFlat, eyeShape, petCount, useCueStyles, useReaction, type CueFace, type CueProps, type EyeShape, type LSpec } from './CueFlat'

export type { CueMood, CueProps } from './CueFlat'

// Desenho em 3D (unidades, y para baixo): as mesmas peças do CueFlat, mais grossas, mais juntas e num quadro mais quadrado, como o
// render da referência. O plano precisa de folgas maiores para ler em 28 px; aqui a profundidade separa as peças.
const MARK_W = 300
const MARK_H = 290
const OUTER: LSpec = { x0: 0, y0: 0, x1: 300, y1: 290, t: 80, R: 86, ri: 14, re: 37 }
const INNER: LSpec = { x0: 86, y0: 86, x1: 293, y1: 290, t: 66, R: 62, ri: 12, re: 33 }
const FACE = { x0: 158, y0: 158, x1: 292, y1: 290, r: 44 }
const EYES = [
  { x: 206, y: 219 },
  { x: 247, y: 219 },
]
/** Olhos do 3D: pílula e traço nas medidas da referência (no plano eles são maiores, para ler em tamanho pequeno). */
const EYE_SIZES = { w: 12.5, h: 38, dw: 25, dh: 8.5 }

/** Em volta do Cue o quadro tem folga para o pulo, a volta e a sombra (em larguras do Cue). */
const PAD_X = 0.27
const PAD_TOP = 0.42
const CANVAS_H = 1.74
/** Uma unidade do desenho em unidades da cena: o Cue tem 3 de largura. */
const U = 0.01
const WORLD_W = MARK_W * U
const WORLD_H = MARK_H * U
/** Pose de descanso: um pouco de três quartos, como na referência. */
const BASE = { x: 0.16, y: 0.3, z: 0.03 }
/** Quanto o corpo vira para o ponteiro, no máximo (20 graus). */
const TURN = (20 * Math.PI) / 180

/** Camadas em profundidade (unidades do desenho): o L de fora atrás, o de dentro na frente dele, o rosto mais à frente. */
const LAYERS = {
  outer: { z: 0, depth: 92, bevel: 35 },
  inner: { z: 25, depth: 88, bevel: 32 },
  face: { z: 58, depth: 94, bevel: 37 },
}
/** Cores (sRGB): de baixo à esquerda para cima à direita. */
const PALETTE = {
  outer: ['#CC3300', '#FF620E'],
  inner: ['#EE5E00', '#FF8A18'],
  face: ['#EE8A4E', '#FFB27C'],
  eye: '#24150E',
}

// ---------- geometria ----------

/** O L da marca em y para cima, com os mesmos raios do desenho plano. */
function lShape({ x0, y0, x1, y1, t, R, ri, re }: LSpec) {
  const b = MARK_H - y1
  const top = MARK_H - y0
  const s = new THREE.Shape()
  s.moveTo(x0 + re, b)
  s.absarc(x0 + t - re, b + re, re, -Math.PI / 2, 0, false)
  s.absarc(x0 + t + ri, top - t - ri, ri, Math.PI, Math.PI / 2, true)
  s.absarc(x1 - re, top - t + re, re, -Math.PI / 2, 0, false)
  s.absarc(x1 - re, top - re, re, 0, Math.PI / 2, false)
  s.absarc(x0 + R, top - R, R, Math.PI / 2, Math.PI, false)
  s.absarc(x0 + re, b + re, re, Math.PI, Math.PI * 1.5, false)
  return s
}
function roundRect(x0: number, y0: number, x1: number, y1: number, r: number) {
  const s = new THREE.Shape()
  s.moveTo(x0 + r, y0)
  s.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false)
  s.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false)
  s.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false)
  s.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false)
  return s
}

/** Extrusão macia: o chanfro é um quarto de círculo para dentro do contorno (a silhueta fica igual ao desenho), e os vértices são
 *  unidos para as normais saírem lisas (sem facetas). Centrada em z, com a cor variando pela peça. */
function soft(shape: THREE.Shape, depth: number, bevel: number, colors: string[]) {
  const core = depth - 2 * bevel
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: core,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 14,
    curveSegments: 30,
  })
  raw.deleteAttribute('normal')
  raw.deleteAttribute('uv')
  const g = mergeVertices(raw, 1e-3)
  raw.dispose()
  g.translate(0, 0, -core / 2)
  g.computeVertexNormals()
  g.computeBoundingBox()
  const box = g.boundingBox!
  const pos = g.getAttribute('position')
  const c0 = new THREE.Color(colors[0])
  const c1 = new THREE.Color(colors[1])
  const c = new THREE.Color()
  const col = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) - box.min.x) / (box.max.x - box.min.x)
    const v = (pos.getY(i) - box.min.y) / (box.max.y - box.min.y)
    c.lerpColors(c0, c1, THREE.MathUtils.smoothstep(0.62 * v + 0.38 * u, 0, 1))
    col.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}

// Olho: uma pílula abaulada de topologia fixa (anel de N pontos, K anéis até o topo). A forma muda a cada quadro sem trocar a
// malha, então traço e pílula se transformam um no outro.
const EN = 48
const EK = 6
function eyeGeometry() {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((EN * (EK + 1) + 1) * 3), 3))
  const idx: number[] = []
  for (let k = 0; k < EK; k++)
    for (let i = 0; i < EN; i++) {
      const a = k * EN + i
      const b = k * EN + ((i + 1) % EN)
      const c = (k + 1) * EN + i
      const d = (k + 1) * EN + ((i + 1) % EN)
      idx.push(a, b, d, a, d, c)
    }
  const mid = EN * (EK + 1)
  for (let i = 0; i < EN; i++) idx.push(EK * EN + i, EK * EN + ((i + 1) % EN), mid)
  g.setIndex(idx)
  return g
}
/** Pílula de w × h com o domo de altura dome (a ponta é sempre meia volta). */
function shapeEye(g: THREE.BufferGeometry, w: number, h: number, dome: number) {
  const a = Math.max(0.5, w / 2)
  const b = Math.max(0.5, h / 2)
  const r = Math.min(a, b)
  const pos = g.getAttribute('position') as THREE.BufferAttribute
  const arr = pos.array as Float32Array
  for (let k = 0; k <= EK; k++) {
    const phi = (k / EK) * (Math.PI / 2)
    const rr = r - r * 0.94 * (1 - Math.cos(phi))
    const z = dome * Math.sin(phi)
    for (let i = 0; i < EN; i++) {
      const th = (2 * Math.PI * (i + 0.5)) / EN
      const c = Math.cos(th)
      const s = Math.sin(th)
      const j = (k * EN + i) * 3
      arr[j] = Math.sign(c) * (a - r) + rr * c
      arr[j + 1] = Math.sign(s) * (b - r) + rr * s
      arr[j + 2] = z
    }
  }
  const m = EN * (EK + 1) * 3
  arr[m] = 0
  arr[m + 1] = 0
  arr[m + 2] = dome
  pos.needsUpdate = true
  g.computeVertexNormals()
}
/** Arco de sorriso (∩): um pedaço de toro com pontas redondas, achatado na frente. */
function arcGeometry() {
  const R = 12.5
  const tube = 3.9
  const arc = Math.PI * 0.78
  const torus = new THREE.TorusGeometry(R, tube, 12, 36, arc)
  torus.rotateZ((Math.PI - arc) / 2)
  const ends = [(Math.PI - arc) / 2, (Math.PI + arc) / 2].map(a => {
    const s = new THREE.SphereGeometry(tube, 16, 12)
    s.translate(Math.cos(a) * R, Math.sin(a) * R, 0)
    return s
  })
  const g = mergeGeometries([torus, ...ends])!
  torus.dispose()
  for (const e of ends) e.dispose()
  // O arco nasce em volta do centro; desce para o meio ficar onde estava o olho.
  g.translate(0, -R * 0.62, 0)
  g.scale(1, 1, 0.55)
  return g
}

/** Sombra de contato: um degradê radial num canvas pequeno. */
function shadowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const x = c.getContext('2d')!
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(0,0,0,0.78)')
  g.addColorStop(0.35, 'rgba(0,0,0,0.52)')
  g.addColorStop(0.7, 'rgba(0,0,0,0.16)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// ---------- movimento ----------

/** Mola amortecida (k: rigidez, z: amortecimento; z < 1 passa um pouco e volta). */
class Spring {
  x = 0
  v = 0
  constructor(
    public k: number,
    public z: number,
  ) {}
  step(target: number, dt: number) {
    // Passos pequenos para a mola não explodir com quadros longos.
    const n = Math.ceil(dt / (1 / 120))
    const h = dt / n
    const c = 2 * Math.sqrt(this.k) * this.z
    for (let i = 0; i < n; i++) {
      this.v += ((target - this.x) * this.k - this.v * c) * h
      this.x += this.v * h
    }
    return Math.abs(target - this.x) > 1e-4 || Math.abs(this.v) > 1e-3
  }
  set(x: number) {
    this.x = x
    this.v = 0
  }
}

type HopKind = 'hop' | 'nudge' | 'sink' | 'twirl'
/** Quadros-chave: [momento, subida (em alturas do Cue), escala x, escala y]. Agacha, estica no ar e assenta. */
const HOPS: Record<HopKind, { ms: number; keys: number[][] }> = {
  hop: {
    ms: 680,
    keys: [
      [0, 0, 1, 1],
      [0.17, 0, 1.1, 0.86],
      [0.44, 0.22, 0.93, 1.08],
      [0.72, 0, 1.07, 0.92],
      [0.86, 0, 0.98, 1.02],
      [1, 0, 1, 1],
    ],
  },
  nudge: {
    ms: 440,
    keys: [
      [0, 0, 1, 1],
      [0.2, 0, 1.05, 0.94],
      [0.5, 0.07, 0.97, 1.03],
      [0.8, 0, 1.02, 0.98],
      [1, 0, 1, 1],
    ],
  },
  sink: {
    ms: 1400,
    keys: [
      [0, 0, 1, 1],
      [0.4, -0.035, 1.025, 0.95],
      [1, 0, 1, 1],
    ],
  },
  twirl: {
    ms: 900,
    keys: [
      [0, 0, 1, 1],
      [0.14, 0, 1.08, 0.9],
      [0.5, 0.2, 0.95, 1.06],
      [0.84, 0, 1.06, 0.93],
      [1, 0, 1, 1],
    ],
  },
}
const smooth = (u: number) => u * u * (3 - 2 * u)
function sampleHop(kind: HopKind, u: number) {
  const keys = HOPS[kind].keys
  let i = 1
  while (i < keys.length - 1 && keys[i][0] < u) i++
  const a = keys[i - 1]
  const b = keys[i]
  const f = smooth(Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0] || 1))))
  return { y: a[1] + (b[1] - a[1]) * f, sx: a[2] + (b[2] - a[2]) * f, sy: a[3] + (b[3] - a[3]) * f }
}

interface Live {
  face: CueFace
  hover: boolean
  typed: number
  watch: CueProps['watch']
}

interface Engine {
  play(kind: HopKind): void
  kick(): void
  resize(size: number): void
  dispose(): void
}

function createEngine(host: HTMLElement, box: HTMLElement, live: { current: Live }, size0: number, onFail: () => void): Engine {
  // O canvas nasce e morre com o motor: um contexto perdido de propósito (forceContextLoss) não volta no mesmo elemento.
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'display:block;width:100%;height:100%'
  host.append(canvas)
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.9
  renderer.setClearColor(0x000000, 0)

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const env = pmrem.fromScene(room, 0.04)
  room.dispose()
  scene.environment = env.texture
  scene.environmentIntensity = 0.3

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100)

  // Luz: principal de cima e da esquerda, contorno quente atrás à direita, um pouco de preenchimento e o rebote laranja de baixo.
  scene.add(new THREE.HemisphereLight(0xfff4e8, 0x2a140a, 0.15))
  const key = new THREE.DirectionalLight(0xfff2e4, 3.1)
  key.position.set(-3.2, 5, 6)
  const rim = new THREE.DirectionalLight(0xffb070, 2.6)
  rim.position.set(4.5, 3, -5)
  const rim2 = new THREE.DirectionalLight(0xff9a5a, 1.1)
  rim2.position.set(-5, 1, -3)
  const fill = new THREE.DirectionalLight(0xffe0cc, 0.25)
  fill.position.set(5, -1, 5)
  const bounce = new THREE.PointLight(0xff7a2e, 5, 0, 2)
  bounce.position.set(0.2, -1.4, 2.2)
  scene.add(key, rim, rim2, fill, bounce)

  const clay = (sheen: string) =>
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.44,
      metalness: 0,
      sheen: 0.3,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color(sheen),
      clearcoat: 0.35,
      clearcoatRoughness: 0.42,
    })
  const eyeMat = new THREE.MeshPhysicalMaterial({ color: PALETTE.eye, roughness: 0.32, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.25 })

  // Hierarquia: root (subida, flutuar) > squash (escala a partir do pé) > turn (giro pelo centro) > mark (desenho, em unidades).
  const root = new THREE.Group()
  const squash = new THREE.Group()
  const turn = new THREE.Group()
  const mark = new THREE.Group()
  turn.position.y = WORLD_H / 2
  mark.position.y = -WORLD_H / 2
  mark.scale.setScalar(U)
  root.add(squash)
  squash.add(turn)
  turn.add(mark)
  scene.add(root)

  const outer = new THREE.Mesh(soft(lShape(OUTER), LAYERS.outer.depth, LAYERS.outer.bevel, PALETTE.outer), clay('#ff9a6a'))
  const inner = new THREE.Mesh(soft(lShape(INNER), LAYERS.inner.depth, LAYERS.inner.bevel, PALETTE.inner), clay('#ffc07a'))
  const faceMesh = new THREE.Mesh(
    soft(roundRect(FACE.x0, MARK_H - FACE.y1, FACE.x1, MARK_H - FACE.y0, FACE.r), LAYERS.face.depth, LAYERS.face.bevel, PALETTE.face),
    clay('#fff0e4'),
  )
  const outerG = new THREE.Group()
  const innerG = new THREE.Group()
  const faceG = new THREE.Group()
  outerG.add(outer)
  innerG.add(inner)
  faceG.add(faceMesh)
  outer.position.z = LAYERS.outer.z
  inner.position.z = LAYERS.inner.z
  faceMesh.position.z = LAYERS.face.z
  for (const g of [outerG, innerG, faceG]) {
    g.position.x = -MARK_W / 2
    mark.add(g)
  }

  // Olhos: a pílula (traço ou aberta) e os dois arcos (sorriso e sono), que entram e saem em escala.
  const front = LAYERS.face.z + LAYERS.face.depth / 2
  const look = new THREE.Group()
  look.position.z = front - 1.2
  faceG.add(look)
  const arcGeo = arcGeometry()
  const eyes = EYES.map((e, i) => {
    const g = new THREE.Group()
    g.position.set(e.x, MARK_H - e.y, 0)
    const pillGeo = eyeGeometry()
    shapeEye(pillGeo, 15, 42, 3.6)
    const pill = new THREE.Mesh(pillGeo, eyeMat)
    const happy = new THREE.Mesh(arcGeo, eyeMat)
    const sleep = new THREE.Mesh(arcGeo, eyeMat)
    sleep.rotation.z = Math.PI
    for (const m of [pill, happy, sleep]) {
      m.frustumCulled = false
      g.add(m)
    }
    look.add(g)
    return { g, pill, pillGeo, happy, sleep, side: i ? -1 : 1 }
  })

  const shadowTex = shadowTexture()
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_W * 1.2, WORLD_W * 0.2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 1 }))
  shadow.position.set(0.05, -0.2, 0.45)
  shadow.renderOrder = -1
  scene.add(shadow)

  // ---------- estado do movimento ----------
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let reduced = motion.matches
  const onMotion = () => {
    reduced = motion.matches
    kick()
  }
  motion.addEventListener('change', onMotion)

  const sp = {
    rx: new Spring(55, 0.72),
    ry: new Spring(55, 0.72),
    rz: new Spring(70, 0.6),
    lean: new Spring(90, 0.7),
    lx: new Spring(220, 0.85),
    ly: new Spring(220, 0.85),
    lagI: new Spring(260, 0.32),
    lagF: new Spring(200, 0.3),
    sink: new Spring(40, 0.9),
    widen: new Spring(160, 0.6),
  }
  sp.rx.set(BASE.x)
  sp.ry.set(BASE.y)
  sp.rz.set(BASE.z)
  // Forma dos olhos: vai atrás do alvo sem corte.
  const eye: EyeShape = { ...eyeShape(live.current.face, false, EYE_SIZES) }
  /** Medidas com que a malha da pílula foi montada por último (só refaz quando mudam). */
  const shaped = { w: 0, h: 0 }
  const pointer = { x: 0, y: 0, at: -1 }
  let wander = { x: 0, y: 0 }
  let glance = { x: 0.8, y: 0.35 }
  let hop: { kind: HopKind; t0: number } | null = null
  let blinkAt = -1
  let blinkTwice = false
  let lastY = 0
  let t0 = performance.now()

  const onMove = (e: PointerEvent) => {
    pointer.x = e.clientX
    pointer.y = e.clientY
    pointer.at = performance.now()
    if (!reduced) kick()
  }
  const onLeave = () => {
    pointer.at = -1
    kick()
  }
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('pointerdown', onMove, { passive: true })
  window.addEventListener('blur', onLeave)
  document.documentElement.addEventListener('mouseleave', onLeave)

  // Piscar, olhar em volta (parado, sem o mouse) e, pensando, olhar de um lado ao outro.
  let blinkT = 0
  let roamT = 0
  let glanceT = 0
  const blink = () => {
    blinkT = window.setTimeout(
      () => {
        if (!document.hidden && visible) {
          blinkAt = performance.now()
          blinkTwice = Math.random() < 0.18
          kick()
        }
        blink()
      },
      1800 + Math.random() * 4400,
    )
  }
  const roam = () => {
    roamT = window.setTimeout(
      () => {
        const still = pointer.at < 0 || performance.now() - pointer.at > 5000
        if (still && live.current.face === 'idle') {
          wander = Math.random() < 0.3 ? { x: 0, y: 0 } : { x: Math.random() * 1.8 - 0.9, y: Math.random() * 1.2 - 0.5 }
          kick()
        }
        roam()
      },
      1800 + Math.random() * 2800,
    )
  }
  const SPOTS = [
    { x: 0.85, y: 0.35 },
    { x: -0.8, y: 0.4 },
    { x: 0.3, y: 0.6 },
    { x: 0.9, y: 0.15 },
    { x: -0.5, y: 0.2 },
  ]
  const glanceAround = () => {
    glanceT = window.setTimeout(
      () => {
        glance = SPOTS[Math.floor(Math.random() * SPOTS.length)]
        if (live.current.face === 'thinking') kick()
        glanceAround()
      },
      900 + Math.random() * 1300,
    )
  }
  blink()
  roam()
  glanceAround()

  function step(dt: number, now: number) {
    const s = live.current
    const t = (now - t0) / 1000
    const rect = box.getBoundingClientRect()
    const calm = reduced
    let busy = false

    // Para onde olhar: o campo (escrevendo), o ponteiro, ou o passeio do olhar.
    let lx = 0
    let ly = 0
    let px: number | null = null
    let py = 0
    const fieldEl = s.face === 'listening' ? s.watch?.current : null
    if (fieldEl) {
      const f = fieldEl.getBoundingClientRect()
      const along = Math.min(1, (s.typed % 64) / 64)
      px = f.left + 24 + along * Math.max(0, f.width - 48)
      py = f.top + Math.min(28, f.height / 2)
    } else if (pointer.at >= 0 && now - pointer.at < 9000) {
      px = pointer.x
      py = pointer.y
    }
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height * 0.55
    let dxN = 0
    let dyN = 0
    if (px !== null && rect.width) {
      const dx = px - cx
      const dy = py - cy
      const d = Math.hypot(dx, dy) || 1
      const f = Math.min(1, d / (rect.width * 2))
      lx = (dx / d) * f
      ly = (-dy / d) * f
      dxN = Math.max(-1, Math.min(1, dx / (rect.width * 2)))
      dyN = Math.max(-1, Math.min(1, dy / (rect.width * 2)))
    } else if (s.face === 'idle') {
      lx = wander.x
      ly = wander.y
    }
    const follows = s.face === 'idle' || s.face === 'listening' || s.face === 'happy' || s.face === 'pet'
    if (s.face === 'thinking') {
      lx = glance.x
      ly = glance.y
    } else if (!follows) {
      lx = 0
      ly = 0
    }
    if (calm) {
      lx = 0
      ly = 0
    }
    const target = eyeShape(s.face, s.hover, EYE_SIZES)
    // Para onde a expressão olha (trabalhando, para a barra; triste, para baixo) vale também com movimento reduzido.
    lx += target.dx
    ly += target.dy

    // Pose do corpo por humor.
    let rx = BASE.x
    let ry = BASE.y
    let rz = BASE.z
    let sink = 0
    const sleeping = s.face === 'asleep'
    const aware = px !== null && !sleeping && s.face !== 'sorry'
    if (!calm) {
      if (aware) {
        ry += dxN * TURN
        rx += dyN * TURN * 0.7
      } else {
        // Sem ninguém por perto: balança devagar.
        ry += Math.sin(t * 0.45) * 0.07
        rx += Math.sin(t * 0.31) * 0.03
      }
      if (s.hover && px !== null) rz += -Math.max(-1, Math.min(1, (px - cx) / rect.width)) * 0.12
      switch (s.face) {
        case 'listening':
          rx += 0.05
          break
        case 'thinking':
          rz += Math.sin(t * 1.45) * 0.035
          ry += glance.x * 0.07
          break
        case 'working':
          rx += 0.06 + Math.sin(t * ((2 * Math.PI) / 1.3)) * 0.035
          break
        case 'happy':
        case 'pet':
          rz += Math.sin(t * 5) * 0.03
          break
        case 'sorry':
          rx += 0.14
          sink = 0.07
          break
        case 'asleep':
          rx += 0.09
          rz -= 0.08
          sink = 0.05
          break
      }
    } else if (s.face === 'sorry') rx += 0.1
    else if (sleeping) rz -= 0.06

    busy = sp.rx.step(rx, dt) || busy
    busy = sp.ry.step(ry, dt) || busy
    busy = sp.rz.step(rz, dt) || busy
    busy = sp.sink.step(sink, dt) || busy
    const leanTarget = !calm && s.hover && px !== null ? Math.max(-1, Math.min(1, (px - cx) / rect.width)) * 0.1 : 0
    busy = sp.lean.step(leanTarget, dt) || busy
    if (s.face === 'thinking') {
      sp.lx.k = sp.ly.k = 520
    } else sp.lx.k = sp.ly.k = 220
    busy = sp.lx.step(lx, dt) || busy
    busy = sp.ly.step(ly, dt) || busy
    busy = sp.widen.step(s.hover && !calm ? 1 : 0, dt) || busy

    // Pulo, afago e volta.
    let hy = 0
    let sx = 1
    let sy = 1
    let spin = 0
    if (hop) {
      const u = (now - hop.t0) / HOPS[hop.kind].ms
      if (u >= 1) hop = null
      else {
        const h = sampleHop(hop.kind, u)
        hy = h.y * WORLD_H
        sx = h.sx
        sy = h.sy
        if (hop.kind === 'twirl') {
          const v = Math.min(1, Math.max(0, (u - 0.12) / 0.76))
          spin = Math.PI * 2 * (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2)
        }
        busy = true
      }
    }

    // Flutuar e respirar.
    let fy = 0
    if (!calm) {
      const period = sleeping ? 6.2 : 4.2
      const amp = sleeping ? 0.05 : 0.11
      fy = (Math.sin((t * 2 * Math.PI) / period) * 0.5 + 0.5) * amp + 0.04
      const bp = sleeping ? 5.2 : 3.4
      const ba = sleeping ? 0.028 : 0.012
      const b = Math.sin((t * 2 * Math.PI) / bp)
      sy *= 1 + ba * b
      sx *= 1 - ba * 0.5 * b
      busy = true
    }
    const y = fy + hy - sp.sink.x
    root.position.y = y
    root.position.x = sp.lean.x
    squash.scale.set(sx, sy, (sx + sy) / 2)
    turn.rotation.set(sp.rx.x, sp.ry.x + spin, sp.rz.x)

    // Peças de dentro atrasam um pouco no pulo (gelatina).
    const vy = dt > 0 ? (y - lastY) / dt : 0
    lastY = y
    const kick2 = Math.max(-12, Math.min(12, -vy * 9))
    busy = sp.lagI.step(calm ? 0 : kick2 * 0.6, dt) || busy
    busy = sp.lagF.step(calm ? 0 : kick2, dt) || busy
    innerG.position.y = sp.lagI.x
    faceG.position.y = sp.lagF.x

    // Olhar: os olhos andam no rosto e o rosto um pouco junto.
    look.position.x = sp.lx.x * 15
    look.position.y = sp.ly.x * 11
    faceG.position.x = -MARK_W / 2 + sp.lx.x * 5
    faceG.position.y += sp.ly.x * 4
    innerG.position.x = -MARK_W / 2 + sp.lx.x * 1.5
    outerG.position.x = -MARK_W / 2 - sp.lx.x * 1.2

    // Forma dos olhos.
    const k = 1 - Math.exp(-dt * (calm ? 30 : 11))
    let changed = false
    for (const key of ['w', 'h', 'happy', 'sleep', 'tilt'] as const) {
      const d = target[key] - eye[key]
      if (Math.abs(d) > 1e-3) {
        eye[key] += d * k
        changed = true
      } else eye[key] = target[key]
    }
    if (changed) busy = true
    let bl = 1
    if (blinkAt >= 0) {
      const ms = blinkTwice ? 420 : 170
      const u = (now - blinkAt) / ms
      if (u >= 1) blinkAt = -1
      else {
        const v = blinkTwice ? (u < 0.5 ? u * 2 : (u - 0.5) * 2) : u
        bl = 1 - 0.88 * Math.sin(Math.PI * v)
        busy = true
      }
    }
    const widen = 1 + sp.widen.x * 0.1
    // Pílula e arcos se transformam um no outro: a pílula achata até um traço fino enquanto o arco cresce do traço (escala y de 0
    // a 1), sem um instante sem olhos no meio.
    const m = Math.max(eye.happy, eye.sleep)
    const pillY = Math.max(0.001, 1 - smooth(Math.min(1, m * 1.15)))
    const pw = eye.w * widen
    const ph = Math.max(eye.w * 0.6, eye.h * widen * bl)
    if (Math.abs(pw - shaped.w) > 0.01 || Math.abs(ph - shaped.h) > 0.01) {
      shaped.w = pw
      shaped.h = ph
      for (const e of eyes) shapeEye(e.pillGeo, pw, ph, 3.6)
    }
    const hs = smooth(Math.min(1, eye.happy * 1.15))
    const ss = smooth(Math.min(1, eye.sleep * 1.15))
    for (const e of eyes) {
      e.pill.scale.set(1, pillY, 1)
      e.pill.visible = pillY > 0.01
      e.pill.rotation.z = eye.tilt * e.side
      e.happy.scale.set(widen * (0.6 + 0.4 * hs), Math.max(0.001, hs * (0.75 + 0.25 * bl)), Math.max(0.001, hs))
      e.happy.visible = hs > 0.01
      e.sleep.scale.set(0.6 + 0.35 * ss, Math.max(0.001, ss * 0.8), Math.max(0.001, ss))
      e.sleep.visible = ss > 0.01
    }

    // Sombra: menor e mais clara quanto mais alto.
    const lift = Math.max(0, y)
    const sc = 1 - Math.min(0.45, lift * 0.9)
    shadow.scale.set(sc * (sx * 0.5 + 0.5), sc, 1)
    ;(shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.25, 1 - lift * 1.6)
    shadow.position.x = 0.05 + sp.lean.x
    return busy
  }

  // ---------- quadro ----------
  let raf = 0
  let last = 0
  let visible = false
  let dead = false
  const frame = (now: number) => {
    raf = 0
    if (dead) return
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
    last = now
    const busy = step(dt, now)
    renderer.render(scene, camera)
    if ((busy || !reduced) && visible && !document.hidden) raf = requestAnimationFrame(frame)
  }
  function kick() {
    if (raf || dead || !visible || document.hidden) return
    last = performance.now()
    raf = requestAnimationFrame(frame)
  }
  const onHidden = () => {
    if (!document.hidden) return kick()
    cancelAnimationFrame(raf)
    raf = 0
  }
  document.addEventListener('visibilitychange', onHidden)
  // A folga do quadro passa da caixa do Cue: conta como visível um pouco antes de a caixa entrar.
  const seen = new IntersectionObserver(
    ([e]) => {
      visible = e.isIntersecting
      if (visible) kick()
      else {
        cancelAnimationFrame(raf)
        raf = 0
      }
    },
    { rootMargin: `${Math.round(size0 * 0.4)}px` },
  )
  seen.observe(box)

  const onLost = (e: Event) => {
    e.preventDefault()
    if (!dead) onFail()
  }
  canvas.addEventListener('webglcontextlost', onLost)

  function resize(px: number) {
    const cw = Math.round(px * (1 + 2 * PAD_X))
    const ch = Math.round(px * CANVAS_H)
    renderer.setSize(cw, ch, false)
    // A câmera enquadra o Cue exatamente na caixa dele (largura = size) e o resto do quadro é folga.
    const visH = (ch / px) * WORLD_W
    camera.aspect = cw / ch
    camera.position.set(0, WORLD_H + PAD_TOP * WORLD_W - visH / 2, visH / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))
    camera.lookAt(0, camera.position.y, 0)
    camera.updateProjectionMatrix()
    if (!raf && visible) {
      last = performance.now()
      step(0.016, last)
      renderer.render(scene, camera)
    }
  }
  resize(size0)
  t0 = performance.now() - Math.random() * 4000

  return {
    play(kind) {
      if (reduced) return
      const t = performance.now()
      // Uma volta em andamento não é cortada por outro pulo.
      if (hop?.kind === 'twirl' && t - hop.t0 < HOPS.twirl.ms) return
      hop = { kind, t0: t }
      kick()
    },
    kick,
    resize,
    dispose() {
      dead = true
      cancelAnimationFrame(raf)
      clearTimeout(blinkT)
      clearTimeout(roamT)
      clearTimeout(glanceT)
      seen.disconnect()
      motion.removeEventListener('change', onMotion)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onMove)
      window.removeEventListener('blur', onLeave)
      document.documentElement.removeEventListener('mouseleave', onLeave)
      document.removeEventListener('visibilitychange', onHidden)
      canvas.removeEventListener('webglcontextlost', onLost)
      const geos = new Set<THREE.BufferGeometry>()
      const mats = new Set<THREE.Material>()
      scene.traverse(o => {
        if (o instanceof THREE.Mesh) {
          geos.add(o.geometry)
          mats.add(o.material as THREE.Material)
        }
      })
      for (const g of geos) g.dispose()
      for (const m of mats) m.dispose()
      shadowTex.dispose()
      env.dispose()
      pmrem.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}

const canWebGL = () => typeof window !== 'undefined' && 'WebGL2RenderingContext' in window

function Scene({ mood = 'idle', size = 160, beat = 0, watch, typed = 0, progress, persist = false, className, onFail }: CueProps & { onFail(): void }) {
  useCueStyles()
  const wrap = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const engine = useRef<Engine | null>(null)
  const [hover, setHover] = useState(false)
  const { face, react, bar } = useReaction(mood, beat, persist, { hop: k => engine.current?.play(k) })

  const live = useRef<Live>({ face, hover, typed, watch })
  useLayoutEffect(() => {
    live.current = { face, hover, typed, watch }
    engine.current?.kick()
  })

  const fail = useRef(onFail)
  fail.current = onFail
  useEffect(() => {
    let e: Engine
    try {
      e = createEngine(host.current!, wrap.current!, live, size, () => fail.current())
    } catch {
      fail.current()
      return
    }
    engine.current = e
    return () => {
      engine.current = null
      e.dispose()
    }
  }, [])
  useEffect(() => engine.current?.resize(size), [size])

  const pets = useRef<number[]>([])
  const pet = () => {
    pets.current = petCount(pets.current, performance.now())
    react('pet', 1100)
    if (pets.current.length >= 3) {
      pets.current = []
      engine.current?.play('twirl')
    } else engine.current?.play('hop')
  }

  const height = Math.round((size * MARK_H) / MARK_W)
  return (
    <div
      ref={wrap}
      className={className ? `cue3d ${className}` : 'cue3d'}
      data-face={face}
      style={{ position: 'relative', width: size, height, flex: 'none', cursor: 'pointer' }}
      aria-hidden="true"
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onClick={pet}
    >
      <div
        ref={host}
        style={{
          position: 'absolute',
          left: -Math.round(size * PAD_X),
          top: -Math.round(size * PAD_TOP),
          width: Math.round(size * (1 + 2 * PAD_X)),
          height: Math.round(size * CANVAS_H),
          pointerEvents: 'none',
        }}
      />
      <CueBar mode={bar} progress={progress} width={Math.round(size * 0.8)} top={height + Math.round(size * 0.2)} />
    </div>
  )
}

/** O Cue grande em 3D; sem WebGL (ou se o contexto cair), o desenho plano. */
export function Cue3D(props: CueProps) {
  const [flat, setFlat] = useState(() => !canWebGL())
  if (flat) return <CueFlat {...props} />
  return <Scene {...props} onFail={() => setFlat(true)} />
}

export default Cue3D

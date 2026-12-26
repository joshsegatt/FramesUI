// O carregamento: o Cue vira a barra. Os pés se recolhem, a cauda de vidro sai das costas dele e é ela que enche; a tela e o aro seguem
// inteiros. Sem internet ele fica triste sem deixar de ser a barra. No fim um brilho percorre tudo, a cauda volta para dentro e ele
// pousa com o visto na tela. O corpo e o tubo são filmados no Blender; aqui eles se juntam num quadro só. Quem chama diz a medida
// (share), que vem do disco: nada aqui anda por conta própria.
import capImage from '../assets/cue/cue-ponta.webp'
import tubeImage from '../assets/cue/cue-tubo.webp'
import { actor } from './actor'
import type { CueScreen } from './face'
import { pulse } from './pulse'
import { BAR, clamp, FACES, lane, mix, smooth } from './pose.mjs'

/** O lado do quadro dele em tamanho natural, em px. */
const SIDE = 380
/** Px por unidade nas duas imagens do tubo. */
const DENSITY = 180.7
const [TILE, CAP, TALL] = [540, 130, 102]
const IN = 18 / 30
const OUT = 28 / 30

export interface RunOptions {
  /** Numa linha de painel: ele já nasce na ponta da barra, pequeno, sem o salto do centro nem o pouso. */
  compact?: boolean
  still: () => boolean
  /** Pousou e mostrou o visto. */
  onDone?: () => void
}
type Phase = 'stand' | 'launch' | 'run' | 'shine' | 'gather' | 'land'
interface Drop {
  x: number
  y: number
  r: number
  vx: number
  vy: number
  t: number
}

export function cueRun(host: HTMLElement, opts: RunOptions) {
  const [under, canvas] = [0, 1].map(() => document.createElement('canvas'))
  under.className = 'cue-run-bar'
  canvas.className = 'cue-run-cue'
  canvas.style.width = canvas.style.height = `${SIDE}px`
  host.append(under, canvas)
  const pen = under.getContext('2d')!
  const [tube, cap] = [tubeImage, capImage].map(src => Object.assign(new Image(), { src }))
  const time = () => performance.now() / 1000
  let phase: Phase = 'stand'
  let from = time()
  let share = 0
  let sad = false
  let finished = false
  let cheer = false
  let told = false
  let tick = 0 // quando o visto começa a se desenhar
  let ahead = 0
  let push = 0
  let flow = 0
  let glow = 0
  let landed = 0
  let left = 0
  let average: HTMLCanvasElement | null = null
  const drops: Drop[] = []
  const me = { x: 0, y: 0, k: 1 }
  const unit = () => SIDE * me.k * BAR.unit
  const go = (n: Phase) => {
    phase = n
    from = time()
    host.dataset.phase = n
  }

  /** O visto se desenha sozinho na tela dele. */
  function check(g: CanvasRenderingContext2D, side: number, screen: CueScreen) {
    if (!tick) return 0
    const k = opts.still() ? 1 : smooth(0, 0.35, time() - tick)
    const [a, b, c] = [screen.to(-0.3, 0.02), screen.to(-0.06, 0.3), screen.to(0.36, -0.3)]
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1])
    g.save()
    g.globalAlpha = k
    g.strokeStyle = '#e8590c'
    g.lineWidth = side * 0.021
    g.lineCap = g.lineJoin = 'round'
    g.setLineDash([length * (opts.still() ? 1 : smooth(0.1, 0.5, time() - tick)) + 0.01, 9999])
    g.beginPath()
    g.moveTo(...a)
    g.lineTo(...b)
    g.lineTo(...c)
    g.stroke()
    g.restore()
    return smooth(0, 0.5, k)
  }
  const cue = actor(canvas, {
    still: opts.still,
    screen: check,
    mood: () => (cheer ? FACES.joy : sad ? FACES.gloomy : null),
    cut: () => (left + BAR.tube * unit() - me.x) / (SIDE * me.k) + 0.5,
    glint: () => (phase === 'shine' ? (glow - me.x) / (SIDE * me.k) + 0.5 : null),
  })

  /** Uma faixa de luz atravessada no que já está desenhado. */
  function band(x: number, r: number, alpha: number, w: number, h: number) {
    const light = pen.createLinearGradient(x - r, 0, x + r, r * 0.35)
    light.addColorStop(0, 'rgba(255, 236, 200, 0)')
    light.addColorStop(0.5, `rgba(255, 236, 200, ${alpha})`)
    light.addColorStop(1, 'rgba(255, 236, 200, 0)')
    pen.fillStyle = light
    pen.fillRect(0, 0, w, h)
  }
  /** O tubo, da ponta de trás até a cauda dele: a textura do Blender correndo para a frente. */
  function paintTube(y: number, right: number, u: number) {
    if (right <= left || !tube.complete || !cap.complete || !tube.naturalWidth) return
    const tall = (TALL / DENSITY) * u
    const top = y - tall / 2
    const start = left + BAR.tube * u
    const lap = (TILE / DENSITY) * u
    if (right > start) {
      pen.save()
      pen.beginPath()
      pen.rect(start, top - 1, right - start, tall + 2)
      pen.clip()
      for (let x = start - lap + (flow % lap); x < right; x += lap) pen.drawImage(tube, x, top, lap + 0.5, tall)
      // A média do tubo por cima, de leve: as nuvens correm sem parecer contas de um colar.
      if (!average) {
        let c: CanvasImageSource = tube
        for (let n = TILE; n > 1; ) {
          const half = document.createElement('canvas')
          half.width = Math.max(1, Math.floor(n / 2))
          half.height = TALL
          half.getContext('2d')!.drawImage(c, 0, 0, n, TALL, 0, 0, half.width, TALL)
          n = half.width
          c = average = half
        }
      }
      pen.globalAlpha = 0.5
      pen.drawImage(average!, start, top, right - start, tall)
      pen.globalAlpha = 1
      pen.restore()
    }
    // A ponta: inteira na beira, some na textura sem emenda.
    const wide = (CAP / DENSITY) * u
    const cut = Math.min(wide, right - left)
    const strips = 12
    pen.drawImage(cap, 0, 0, CAP / 2, TALL, left, top, Math.min(cut, wide / 2), tall)
    for (let i = 0; i < strips; i++) {
      const at = 0.5 + i / strips / 2
      if (at * wide > cut) break
      pen.globalAlpha = 1 - i / strips
      pen.drawImage(cap, at * CAP, 0, CAP / strips / 2, TALL, left + at * wide, top, wide / strips / 2 + 0.3, tall)
    }
    pen.globalAlpha = 1
  }

  function frame(since: number) {
    const dt = Math.min(0.06, since)
    const [w, h] = [host.clientWidth, host.clientHeight]
    if (!w || !h) return
    const flat = opts.still()
    const t = time() - from
    const { clip, time: at } = cue.at()
    // Medidas: o trilho, o eixo da barra e o chão. No painel, a altura da linha manda no tamanho dele.
    const small = opts.compact ? (h * 0.36) / (SIDE * BAR.unit) : 0.62 * Math.min(1, 0.55 + w / 1700)
    const natural = opts.compact ? small : Math.min(1, w / 330, h / (SIDE * 0.62))
    const U = SIDE * small * BAR.unit
    const [a, b] = opts.compact ? [0, w - 2] : [w * 0.06, w * 0.94]
    const floor = opts.compact ? h * 0.97 : h - 18
    const axis = opts.compact ? h * 0.66 : floor - 34
    const { first, last } = lane(a, b, U)
    const home = opts.compact ? first : w / 2
    const moving = phase === 'run' && !sad ? 1 : 0
    push += (moving - push) * (1 - Math.exp(-dt * (moving ? 5 : 7)))
    ahead += (share - ahead) * (flat ? 1 : 1 - Math.exp(-dt * 5)) // desliza de um número ao outro, sem passar dele
    if (!flat) flow += dt * (26 + 150 * push) * (sad ? 0.25 : 1) * (U / 59)
    /** Em pé, manda o chão; sendo barra (m = 1), o eixo dela. */
    const put = (x: number, k: number, m: number) => {
      me.x = x
      me.k = k
      me.y = mix(floor, axis + (BAR.feet - BAR.axis) * SIDE * k, m)
    }
    if (flat) {
      put(opts.compact ? mix(first, last, ahead) : w / 2, natural * (opts.compact ? 1 : 0.8), 0)
      me.y = axis - BAR.tube * U
      left = a
    } else if (phase === 'stand') {
      put(home, natural, 0)
      left = me.x
    } else if (phase === 'launch') {
      // O salto do centro para a ponta, com a cauda nascendo no caminho. Quem diz a hora é o vídeo.
      const u = clip === 'barra-in' ? clamp(at / IN) : clip === 'barra-loop' ? 1 : 0
      const m = smooth(0.2, 1, u) ** 1.4
      put(mix(home, mix(first, last, ahead), m), mix(natural, small, m), smooth(0.2, 0.75, u))
      left = clip === 'barra-loop' ? a : me.x
      if (clip === 'barra-loop') {
        for (let i = 0; i < 12; i++) drops.push({ x: a + Math.random() * 0.24 * U, y: axis + (Math.random() - 0.5) * 0.24 * U, r: (0.035 + Math.random() * 0.075) * U, vx: -(1 + Math.random() * 3.6) * U, vy: -(0.5 + Math.random() * 2.9) * U, t: Math.random() * 0.12 })
        go('run')
      }
    } else if (phase === 'run' || phase === 'shine') {
      put(mix(first, last, ahead), small, 1)
      left = a
      cue.pace(sad ? 0.42 : 1)
      if (phase === 'run') {
        if (finished && ahead > 0.996) go('shine')
      } else {
        cheer ||= t > 0.43
        if (t > 0.52) go('gather')
      }
    } else if (phase === 'gather') {
      // A ponta de trás corre até ele: a barra inteira volta para dentro, e só então a cauda se recolhe.
      const u = clamp(t / 0.36)
      put(mix(last, home, 0.35 * smooth(0, 1, u)), small, 1)
      left = mix(a, me.x - BAR.tail * unit(), smooth(0, 1, u))
      if (u === 1) {
        landed = me.x
        cue.pace(1)
        cue.leave()
        go('land')
      }
    } else {
      const u = clip === 'barra-out' ? clamp(at / OUT) : clip === 'barra-loop' ? 0 : 1
      const m = smooth(0, 0.6, u)
      put(mix(landed, home, m), mix(small, natural, m), 1 - smooth(0.12, 0.56, u))
      left = clip === 'barra-loop' ? me.x - BAR.tail * unit() : me.x
      // Pousou, já pula: sem esperar o fim do gesto.
      if (u > 0.7 && clip !== 'barra-loop') {
        go('stand')
        cue.act('feliz')
      }
    }
    if (flat && finished && !tick) tick = time()
    if (finished && phase === 'stand' && !tick && t > 1.7) tick = time()
    if (tick && time() - tick > 1.5 && !told) {
      told = true
      opts.onDone?.()
    }
    canvas.style.transform = `translate(${(me.x - SIDE / 2).toFixed(2)}px, ${(me.y - SIDE * BAR.feet).toFixed(2)}px) scale(${me.k.toFixed(4)})`

    // ---- a barra
    const dpr = Math.min(2, devicePixelRatio)
    const [W, H] = [Math.round(w * dpr), Math.round(h * dpr)]
    if (under.width !== W || under.height !== H) {
      under.width = W
      under.height = H
    }
    pen.setTransform(dpr, 0, 0, dpr, 0, 0)
    pen.clearRect(0, 0, w, h)
    pen.imageSmoothingQuality = 'high'
    const r = BAR.tube * U
    const laid = flat ? 1 : phase === 'launch' ? smooth(0, 0.3, t) : phase === 'gather' ? 1 - smooth(0, 0.3, t) : phase === 'run' || phase === 'shine' ? 1 : 0
    if (laid && !(flat && tick)) {
      // O trilho: um tubo de vidro escuro, vazio, que se abre a partir dele.
      const open = phase === 'launch' && !flat && !opts.compact ? smooth(0, 0.45, t) : 1
      const [x0, x1] = [mix(home, a, open), mix(home, b, open)]
      const glass = pen.createLinearGradient(0, axis - r, 0, axis + r)
      glass.addColorStop(0, '#15100e')
      glass.addColorStop(0.7, '#231b18')
      glass.addColorStop(1, '#3a2c26')
      pen.globalAlpha = laid
      pen.fillStyle = glass
      pen.beginPath()
      pen.roundRect(x0, axis - r, Math.max(0, x1 - x0), 2 * r, r)
      pen.fill()
      pen.globalAlpha = 1
    }
    const live = flat ? !tick : phase === 'run' || phase === 'shine' || phase === 'gather' || (phase === 'land' && clip === 'barra-loop')
    const right = flat ? mix(a, b, ahead) : me.x - 0.8 * unit()
    if (live && right > left) {
      // A luz dela no fundo.
      pen.save()
      pen.shadowColor = `rgba(255, 105, 25, ${sad ? 0.12 : 0.5})`
      pen.shadowBlur = r * 1.7 * dpr
      pen.fillStyle = '#c9480d'
      pen.beginPath()
      pen.roundRect(left + 2, axis - r + 2, Math.max(2 * r, right - left) - 4, 2 * r - 4, r)
      pen.fill()
      pen.restore()
      paintTube(axis, right, flat ? U : unit())
      pen.globalCompositeOperation = 'source-atop'
      if (push > 0.02 && !flat) {
        // A luz que corre por dentro some antes do pescoço: ele tem a luz dele.
        const x = left - 2.2 * U + ((time() * 5.6 * U) % Math.max(7 * U, right - left + 4.4 * U))
        band(x, 1.25 * U, 0.34 * push * (1 - smooth(right - 2.1 * U, right - 0.9 * U, x)), w, h)
      }
      glow = phase === 'shine' ? mix(a - U, b + 1.2 * U, clamp(t / 0.5)) : -999
      if (phase === 'shine') band(glow, U, 0.85, w, h)
      pen.globalCompositeOperation = 'source-over'
    }
    // As gotas da arrancada, e uma ou outra que se solta da cauda.
    if (push > 0.7 && !flat && Math.random() < dt * 4 && drops.length < 8) drops.push({ x: me.x - 1.3 * U, y: axis - r, r: (0.03 + Math.random() * 0.04) * U, vx: -(1.2 + Math.random() * 2.2) * U, vy: -(1.4 + Math.random() * 1.5) * U, t: 0 })
    for (const d of drops) {
      d.t += dt
      d.vy += 8.8 * U * dt
      d.x += d.vx * dt
      d.y += d.vy * dt
      const size = d.r * (1 - smooth(0.4, 0.75, d.t))
      if (size < 0.3) continue
      const amber = pen.createRadialGradient(d.x - size * 0.3, d.y - size * 0.4, 0, d.x, d.y, size)
      amber.addColorStop(0, '#ffd9b0')
      amber.addColorStop(0.35, '#f06a18')
      amber.addColorStop(1, '#a82c05')
      pen.fillStyle = amber
      pen.beginPath()
      pen.arc(d.x, d.y, size, 0, 7)
      pen.fill()
    }
    while (drops.length && drops[0].t > 0.75) drops.shift()
    // Riscos de velocidade, atrás dele.
    if (push > 0.05 && !opts.compact && !flat)
      for (let i = 0; i < 4; i++) {
        const u = (time() * (0.9 + 0.17 * i) + i * 0.37) % 1
        const x = me.x - 2.4 * U - u * 2.6 * U
        pen.strokeStyle = `rgba(255, 204, 158, ${0.42 * push * Math.sin(u * Math.PI)})`
        pen.lineWidth = 1.3
        pen.beginPath()
        pen.moveTo(x, axis - (0.7 + 0.34 * i) * U)
        pen.lineTo(x - (0.44 + 0.14 * i) * U, axis - (0.7 + 0.34 * i) * U)
        pen.stroke()
      }
  }
  const fit = new ResizeObserver(() => {
    const n = Math.round(Math.min(760, SIDE * (opts.compact ? (host.clientHeight * 0.36) / (SIDE * BAR.unit) : 1) * Math.min(2, devicePixelRatio)))
    if (n && canvas.width !== n) canvas.width = canvas.height = n
  })
  fit.observe(host)
  const halt = pulse(frame)
  host.dataset.phase = phase

  return {
    /** Quanto já veio (0 a 1), e se a internet parou. */
    set(next: number, waiting: boolean) {
      share = clamp(next)
      sad = waiting
      host.toggleAttribute('data-waiting', waiting)
      if (phase === 'stand' && !finished) {
        ahead = share
        go(opts.still() ? 'run' : 'launch')
        if (!opts.still()) cue.act('barra')
      }
    },
    /** Acabou de verdade: enche, brilha, recolhe e pousa com o visto. */
    finish() {
      if (finished) return
      finished = true
      sad = false
      share = 1
      host.toggleAttribute('data-waiting', false)
    },
    state: () => ({ phase, share, ahead, sad, finished, x: me.x, k: me.k, cue: cue.state() }),
    stop() {
      halt()
      fit.disconnect()
      cue.stop()
      under.remove()
      canvas.remove()
    },
  }
}
export type CueRun = ReturnType<typeof cueRun>

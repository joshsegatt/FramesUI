// O Cue: o corpo filmado no Blender, em trechos com transparência, e o rosto desenhado ao vivo por cima (face.ts, life.mjs). Entra um
// gesto, repete o meio, sai pelo fim, sempre pelo repouso. O corpo anda a 30 quadros por segundo e os olhos no ritmo da tela: cada quadro
// do vídeo leva o seu rosto junto (requestVideoFrameCallback), então os olhos nunca escorregam na cara dele.
import still from '../assets/cue/cue-corpo.webp'
import motion from '../assets/cue/cue-rosto.json'
import { drawFace, eyesReady, screenOf, type CueScreen, type Over } from './face'
import { life, type Point } from './life.mjs'
import { pulse } from './pulse'
import { between, carry, clamp, CLIPS, FPS, HOLDS, poseFrom, smooth, type Act, type Pose } from './pose.mjs'

const SIZE = 480
const FADE = 150
const HURRY = 2.6
/** A faixa da cauda no quadro, em partes dele. */
const TAIL = { top: 0.49, tall: 0.155 }
/** Quanto o gesto deixa o olhar solto. */
const FREE: Record<Act, number> = { parado: 1, acena: 0.8, feliz: 0.5, pensa: 0.4, triste: 0.55, dorme: 0, come: 0.5, barra: 0.75 }

const poses = motion.gestos as Record<string, number[][]>
export const poseOf = (act: string, frame: number): Pose => poseFrom(poses[act][clamp(frame, 0, poses[act].length - 1)])

const files = Object.fromEntries(Object.entries(import.meta.glob('../assets/cue/*.webm', { eager: true, import: 'default' })).map(([k, url]) => [/cue-([\w-]+)\.webm$/.exec(k)![1], url]))
// No app a página é file://, e dali o fetch não lê o disco: o vídeo vem pelo endereço do app.
const address = (url: string) => (location.protocol === 'file:' ? `frames://art/${url.slice(url.lastIndexOf('/') + 1)}` : url)
const urls = new Map<string, Promise<string>>()
/** O trecho inteiro na memória, uma vez só: nenhum espera o disco no meio do gesto, e todos os Cues da tela usam o mesmo. */
function clipUrl(name: string) {
  let url = urls.get(name)
  if (!url) {
    url = fetch(address(files[name]))
      .then(r => (r.ok ? r.blob() : Promise.reject(new Error(`Cue: ${name} is missing`))))
      .then(b => URL.createObjectURL(b))
    url.catch(() => urls.delete(name))
    urls.set(name, url)
  }
  return url
}

export interface ActorOptions {
  /** Movimento reduzido: o gesto troca, mas nada se mexe. */
  still: () => boolean
  onAct?: (act: Act) => void
  /** Desenha dentro da tela dele, no lugar do rosto; devolve quanto do rosto fica escondido (0 a 1). */
  screen?: (g: CanvasRenderingContext2D, side: number, screen: CueScreen) => number
  mouth?: () => Over['mouth']
  /** A cara por cima do gesto, que entra e sai aos poucos. */
  mood?: () => Partial<Pose> | null
  /** Só na barra: até que ponto do quadro (0 a 1) a cauda filmada dá lugar à barra desenhada por quem chama. */
  cut?: () => number
  /** Um brilho que passa por ele: onde está, em partes do quadro. */
  glint?: () => number | null
}

export function actor(canvas: HTMLCanvasElement, opts: ActorOptions) {
  const g = canvas.getContext('2d')!
  const layer = () => {
    const c = document.createElement('canvas')
    c.width = c.height = SIZE
    return { c, g: c.getContext('2d')! }
  }
  const body = layer()
  const old = layer()
  const alive = life()
  const videos = new Map<string, HTMLVideoElement[]>()
  let now: HTMLVideoElement | null = null
  /** O trecho que toca; act é o gesto que está chegando, e os dois só diferem enquanto ele abre. */
  let clip = ''
  let act: Act = 'parado'
  let base: Act = 'parado'
  let next: Act | null = null
  let turn = 0
  let going = 0
  let waiting = 0
  let opening = false
  let ended = false
  let seen = true
  let dead = false
  let halt = () => {}
  let pose = poseOf('parado', 0)
  let was = pose
  let shown = pose
  let fade = 0
  let blend = FADE
  let petted = 0
  let free = 1
  let mood: Partial<Pose> | null = null
  let moody = 0
  let frames = 0

  const make = (src: string) => Object.assign(document.createElement('video'), { src, muted: true, playsInline: true, preload: 'auto' })
  /** Dois de cada: o que repete emenda no gêmeo já parado no primeiro quadro. */
  async function pair(name: string) {
    const url = await clipUrl(name)
    let two = videos.get(name)
    if (!two && !dead) videos.set(name, (two = [make(url), make(url)]))
    return two
  }
  const ready = (v: HTMLVideoElement) =>
    new Promise<void>((ok, fail) => {
      if (v.readyState >= 2) return ok()
      v.addEventListener('loadeddata', () => ok(), { once: true })
      v.addEventListener('error', () => fail(new Error('Cue: a clip does not play')), { once: true })
    })
  /** Guarda o quadro do vídeo com o rosto que é dele. */
  function take(v: HTMLVideoElement, time: number) {
    body.g.clearRect(0, 0, SIZE, SIZE)
    body.g.drawImage(v, 0, 0, SIZE, SIZE)
    const { start, frames: count, turn: lap } = CLIPS[clip]
    const i = Math.round(time * FPS)
    pose = poseOf(clip.split('-')[0], start + (lap ? i % lap : i))
    ended = i >= count - 1
  }
  function follow(v: HTMLVideoElement) {
    waiting = v.requestVideoFrameCallback((_, frame) => {
      if (v !== now || dead) return
      take(v, frame.mediaTime)
      follow(v)
    })
  }
  async function play(name: string): Promise<void> {
    // Enquanto um trecho abre, o que está na tela pode acabar, mas não escolhe o próximo: o repouso passaria na frente do pedido.
    const me = ++going
    opening = true
    try {
      const v = (await pair(name))?.[(turn ^= 1)]
      if (!v || me !== going || dead) return
      await ready(v)
      if (v.currentTime > 0) {
        v.currentTime = 0
        await new Promise(ok => v.addEventListener('seeked', ok, { once: true }))
      }
      if (me !== going || dead) return
      if (now) {
        old.g.clearRect(0, 0, SIZE, SIZE)
        old.g.drawImage(body.c, 0, 0)
        was = pose
        // A cauda filmada vai até a beira do quadro: fica só a parte que estava à vista.
        if (clip === 'barra-loop' && opts.cut) old.g.clearRect(0, TAIL.top * SIZE, clamp(opts.cut()) * SIZE, TAIL.tall * SIZE)
        fade = name === clip ? 0 : performance.now()
        // Dentro do mesmo gesto o corpo já está no lugar: mistura curta, senão os braços, que andam depressa, aparecem duas vezes.
        blend = name.split('-')[0] === clip.split('-')[0] ? 55 : FADE
        now.pause()
        // O vídeo volta a ser usado na volta seguinte: o aviso que ficou esperando nele correria junto com o novo, e eles se somariam.
        now.cancelVideoFrameCallback(waiting)
      }
      now = v
      clip = name
      take(v, 0)
      follow(v)
      v.playbackRate = next && /-(in|out)$/.test(name) ? HURRY : 1 // alguém espera: a saída é ligeira
      opening = false
      if (seen && !opts.still()) await v.play().catch(() => {})
    } catch (err) {
      // Um trecho que falta ou não abre não pode apagar o Cue: fica o repouso, ou o último quadro.
      console.error(err)
      if (me !== going || dead) return
      opening = false
      if (name !== 'parado') {
        base = 'parado'
        next = null
        return begin('parado')
      }
    }
  }
  function begin(a: Act): Promise<void> {
    act = a
    canvas.dataset.act = a
    opts.onAct?.(a)
    return play(!HOLDS.includes(a) ? a : opts.still() ? `${a}-loop` : `${a}-in`)
  }
  function follows() {
    if (/-(in|loop)$/.test(clip)) return play(next ? `${act}-out` : `${act}-loop`)
    const a = next ?? (HOLDS.includes(base) && base !== act ? base : 'parado')
    next = null
    return begin(a)
  }

  /** Desenha o corpo de uma pose como se estivesse noutra. */
  function carried(src: HTMLCanvasElement, from: Pose, to: Pose, w: number) {
    const m = carry(from, to)
    g.save()
    g.transform(m[0], m[1], m[2], m[3], m[4] * w, m[5] * w)
    g.drawImage(src, 0, 0, w, w)
    g.restore()
  }
  function draw(since: number) {
    const dt = Math.min(0.1, since)
    if (!seen || !canvas.width) return
    // Troca quando o último quadro já apareceu: antes disso, na saída apressada, os braços ficavam no meio do caminho.
    if (now && !opts.still() && (now.ended || ended) && !opening) void follows()
    const w = canvas.width
    const k = fade ? Math.min(1, (performance.now() - fade) / blend) : 1
    if (k === 1) fade = 0
    // De um gesto para outro os corpos se misturam, mas o rosto é um só e desliza de um para o outro.
    let p = k < 1 ? between(was, pose, smooth(0, 1, k)) : pose
    const over = opts.mood?.() ?? null
    if (over) mood = over
    moody += ((over ? 1 : 0) - moody) * (opts.still() ? 1 : 1 - Math.exp(-dt * 6))
    if (moody > 0.004 && mood) p = between(p, { ...p, ...mood }, moody)
    free += (FREE[act] * (1 - Math.min(1, p.dim * 3)) - free) * (1 - Math.exp(-dt * 9))
    const v: Over = opts.still() ? { x: 0, z: 0, lid: 1, joy: 0 } : alive.tick(dt, free, performance.now() < petted && act !== 'dorme')
    // Dormindo, nem pisca nem acorda antes de a tela clarear.
    if (p.dim > 0.25 || p.arc < -0.4) {
      v.lid = Math.min(v.lid, p.lid)
      v.joy = 0
    }
    g.clearRect(0, 0, w, w)
    g.imageSmoothingQuality = 'high'
    if (k < 1) {
      g.globalAlpha = 1 - k ** 3
      carried(old.c, was, p, w)
      g.globalAlpha = Math.min(1, k * 1.5)
      carried(body.c, pose, p, w)
      g.globalAlpha = 1
    } else g.drawImage(body.c, 0, 0, w, w)
    if (clip === 'barra-loop' && opts.cut) {
      // Só na faixa da cauda: o braço, que passa por cima, fica.
      const from = Math.max(0, opts.cut()) * w
      const wipe = g.createLinearGradient(from, 0, from + w * 0.12, 0)
      wipe.addColorStop(0, '#000')
      wipe.addColorStop(1, 'transparent')
      g.globalCompositeOperation = 'destination-out'
      g.fillStyle = wipe
      g.fillRect(-1, TAIL.top * w, from + w * 0.12 + 1, TAIL.tall * w)
      g.globalCompositeOperation = 'source-over'
    }
    const glint = opts.glint?.() ?? null
    if (glint !== null) {
      const r = w * 0.13
      const light = g.createLinearGradient(glint * w - r, 0, glint * w + r, r * 0.9)
      light.addColorStop(0, 'rgba(255, 240, 215, 0)')
      light.addColorStop(0.5, 'rgba(255, 240, 215, 0.6)')
      light.addColorStop(1, 'rgba(255, 240, 215, 0)')
      g.globalCompositeOperation = 'source-atop'
      g.fillStyle = light
      g.fillRect(0, 0, w, w)
      g.globalCompositeOperation = 'source-over'
    }
    const hidden = opts.screen?.(g, w, screenOf(w, p)) ?? 0
    drawFace(g, w, p, { ...v, mouth: opts.mouth?.(), hidden, css: canvas.clientWidth || undefined })
    shown = p
    frames++
    canvas.dataset.ready ??= ''
  }

  const watch = new IntersectionObserver(([e]) => {
    seen = e.isIntersecting
    if (!now || opts.still()) return
    if (seen) void now.play().catch(() => {})
    else now.pause()
  })
  watch.observe(canvas)
  // O corpo parado aparece logo: se um vídeo demorar ou faltar, ele já está lá.
  const first = new Image()
  first.src = still
  void Promise.all([eyesReady(), first.decode()])
    .then(() => !now && body.g.drawImage(first, 0, 0, SIZE, SIZE))
    .catch(err => console.error(err))
    .finally(() => !dead && (halt = pulse(draw)))
  void begin('parado')

  return {
    /**
     * Faz um gesto. Parado ou no meio de um gesto simples, começa já; preso num que fica, sai dele pelo fim antes. Um gesto simples não
     * muda o que ele estava fazendo: quem dormia volta a dormir depois do pulo.
     */
    act(a: Act) {
      if (HOLDS.includes(a) || a === 'parado') base = a
      if (a === act && HOLDS.includes(a) && !clip.endsWith('-out')) next = null
      else if (opts.still() || !HOLDS.includes(act) || clip.endsWith('-out')) {
        next = null
        void begin(a)
      } else {
        next = a
        if (now && clip.endsWith('-in')) now.playbackRate = HURRY
        if (clip.endsWith('-loop')) void play(`${act}-out`)
      }
    },
    /** Sai do gesto que fica pelo fim dele, sem pressa. */
    leave() {
      base = 'parado'
      next = null
      if (HOLDS.includes(act) && !clip.endsWith('-out')) void play(`${act}-out`)
    },
    /** A velocidade do trecho que toca. */
    pace(rate: number) {
      if (now && now.playbackRate !== rate) now.playbackRate = rate
    },
    /** Para onde olhar, a partir dos olhos dele; null: ninguém por perto. */
    look: (to: Point | null) => alive.look(to),
    /** A mão passando na tela dele: fecha os olhos de gosto. */
    pet: () => (petted = performance.now() + 420),
    /** O trecho na tela e a quantos segundos ele está. */
    at: () => ({ clip, time: now?.currentTime ?? 0 }),
    /** Para as provas. */
    state: () => ({ act, clip, next, frames, playing: !!now && !now.paused, pose: shown }),
    stop() {
      dead = true
      halt()
      watch.disconnect()
      for (const v of [...videos.values()].flat()) {
        v.pause()
        v.removeAttribute('src')
        v.load()
      }
    },
  }
}
export type Actor = ReturnType<typeof actor>

/** O canvas no tamanho da tela de quem olha: nítido em 2x, sem gastar mais do que o corpo filmado tem para dar. */
export function crisp(canvas: HTMLCanvasElement) {
  const o = new ResizeObserver(() => {
    const n = Math.round(Math.min(960, canvas.clientWidth * Math.min(2, devicePixelRatio)))
    if (n && canvas.width !== n) canvas.width = canvas.height = n
  })
  o.observe(canvas)
  return () => o.disconnect()
}

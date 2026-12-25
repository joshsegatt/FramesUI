// O Cue come uma foto que a pessoa solta na conversa: a foto voa até as mãos dele, entra na boca em três mordidas e ele mastiga de olhos
// fechados. É só o gesto: a foto já entrou na conversa, e nada espera por ele.
import type { Actor } from './actor'
import type { Over } from './face'
import { BOX, clamp, FACES, smooth } from './pose.mjs'

const [FLY, BITE, CHEW] = [720, 900, 1200]
const MOUTH = 0.5 - BOX.top // a altura da boca no lugar dele

export function biter(host: HTMLElement, cue: () => Actor | null) {
  let turn = 0
  let doing: '' | 'open' | 'bite' | 'chew' = ''
  let since = 0
  let clean = () => {}
  const set = (what: typeof doing) => {
    doing = what
    since = performance.now()
  }
  const end = () => {
    turn++
    set('')
    clean()
    clean = () => {}
  }
  /** As migalhas, com as cores da própria foto. */
  function crumbs(photo: HTMLImageElement, x: number, y: number) {
    const c = document.createElement('canvas')
    const g = c.getContext('2d', { willReadFrequently: true })!
    c.width = c.height = 4
    g.drawImage(photo, 0, 0, 4, 4)
    const px = g.getImageData(0, 0, 4, 4).data
    for (let i = 0; i < 5; i++) {
      const e = document.createElement('i')
      const n = Math.floor(Math.random() * 16) * 4
      const side = Math.random() < 0.5 ? -1 : 1
      const away = side * (30 + Math.random() * 34)
      e.className = 'cue-crumb'
      e.style.cssText = `left: ${x + side * 18}px; top: ${y + 3}px; background: rgb(${px[n]}, ${px[n + 1]}, ${px[n + 2]})`
      host.append(e)
      void e
        .animate(
          [
            { transform: 'none', easing: 'cubic-bezier(0.2, 0.6, 0.5, 1)' },
            { transform: `translate(${away * 0.45}px, ${-2 - Math.random() * 8}px)`, offset: 0.3, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
            { transform: `translate(${away}px, 66px)`, opacity: 1, offset: 0.86 },
            { transform: `translate(${away}px, 68px)`, opacity: 0 },
          ],
          { duration: 640 + Math.random() * 200 },
        )
        .finished.catch(() => {})
        .then(() => e.remove())
    }
  }
  async function eat(url: string) {
    end()
    const mine = turn
    const wait = async (ms: number) => {
      await new Promise(ok => setTimeout(ok, ms))
      return mine === turn
    }
    const photo = new Image()
    photo.src = url
    await photo.decode()
    const who = cue()
    if (mine !== turn || !who) return
    const side = host.clientWidth
    const ratio = clamp(photo.naturalWidth / photo.naturalHeight, 0.6, 1.7)
    const [h, w] = [side * 0.34, side * 0.34 * ratio]
    const k = (side * 0.142) / h
    const slot = document.createElement('div')
    slot.className = 'cue-bite'
    slot.style.cssText = `width: ${w}px; height: ${h}px; left: ${(side - w) / 2}px; top: ${side * MOUTH + 3 - h}px; --cut: ${Math.max(0, 50 - (side * 9.3) / (w * k)).toFixed(1)}%`
    slot.append(photo)
    host.append(slot)
    clean = () => slot.remove()
    who.act('come')
    who.look({ x: -0.9, y: -0.5 })
    set('open')
    slot.animate(
      [
        { transform: `translate(${-side * 0.9}px, ${-side * 0.16}px) rotate(-7deg)`, opacity: 0, easing: 'cubic-bezier(0.5, -0.25, 0.7, 0.6)' },
        { opacity: 1, offset: 0.2 },
        { transform: `translate(${-side * 0.3}px, ${-h * 0.62}px) rotate(5deg) scale(${(1 + k) / 2})`, offset: 0.62, easing: 'cubic-bezier(0.3, 0.4, 0.4, 1)' },
        { transform: `scale(${k})`, opacity: 1 },
      ],
      { duration: FLY, fill: 'forwards' },
    )
    if (!(await wait(FLY))) return
    who.look({ x: 0, y: 0.35 })
    set('bite')
    slot.dataset.in = ''
    const down = [0, 1, 2].flatMap(i => [
      { transform: `translateY(${i * 34}%)`, offset: i / 3 },
      { transform: `translateY(${(i + 1) * 34}%)`, offset: i / 3 + 0.12 },
    ])
    // O último quadro é obrigatório: sem ele a foto comida voltava inteira.
    photo.animate([...down, { transform: 'translateY(102%)', offset: 1 }], { duration: BITE, fill: 'forwards' })
    for (let i = 0; i < 3; i++) {
      if (!(await wait(i ? BITE / 3 : 90))) return
      crumbs(photo, side / 2, side * MOUTH)
    }
    if (!(await wait(BITE / 3 - 90))) return
    slot.remove()
    set('chew')
    who.look({ x: 0, y: 0 })
    if (await wait(CHEW)) end()
  }
  return {
    eat,
    end,
    mood: () => (doing === 'chew' ? FACES.joy : null),
    mouth: (): Over['mouth'] => {
      const t = (performance.now() - since) / 1000
      if (doing === 'open') return { mo: 1.45 * smooth(0, 0.18, t) }
      if (doing === 'bite') return { mo: 0.25 + 1.45 * Math.abs(Math.cos((t / 0.3) * Math.PI)) ** 1.4 }
      if (doing === 'chew') return { mo: 0, mw: 0.05 + 0.03 * Math.sin(t * 21), mb: 0.018 + 0.026 * Math.sin(t * 21 + 1.4) }
      return undefined
    },
  }
}

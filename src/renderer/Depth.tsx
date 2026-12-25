// O destaque do Início: a pessoa ou o objeto sai da moldura e continua se mexendo. Cada cena é um vídeo só, com a cor na metade de cima e
// o recorte de cada quadro (BiRefNet) na de baixo; o canvas desenha a cena inteira dentro da moldura e, acima dela, só o recorte. A luz
// da cena vai para o fundo da página num canvas de 32 por 18 (glow). Só gasta a placa quando há quadro novo, e nada quando `still`.
// Origem das cenas: assets/destaque/origem.json. Sem WebGL, fica a imagem parada na moldura.
import { useEffect, useRef, useState, type RefObject } from 'react'

export interface DepthScene {
  /** Vídeo empacotado: cor em cima, recorte embaixo (1280×704 cada). */
  video: string
  image: string
  /** Onde o assunto começa, em parte da altura: quando sobra altura, a cena sobe até ali e ele sai da moldura em qualquer largura. */
  top: number
}

const [W, H] = [1280, 704]
const FADE = 900
const RADIUS = 16
const VERT = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;v.y=1.-v.y;gl_Position=vec4(p,0.,1.);}'
const FRAG = `precision highp float;
varying vec2 v; uniform sampler2D a,b; uniform float fade,over,radius,topA,topB; uniform vec2 size;
vec4 look(sampler2D t, vec2 uv){ return vec4(texture2D(t,vec2(uv.x,uv.y*.5)).rgb, smoothstep(.3,.92,texture2D(t,vec2(uv.x,.5+uv.y*.5)).r)); }
void main(){
  vec2 px=v*size; float want=${W}./${H}., have=size.x/size.y; vec2 uv=v; float room=0.;
  if(have>want){ uv.y=v.y*want/have; room=1.-want/have; } else { float w=have/want; uv.x=v.x*w+(1.-w)*.86; }
  vec4 s=mix(look(a,vec2(uv.x,clamp(uv.y+min(topA,room),.002,.997))),look(b,vec2(uv.x,clamp(uv.y+min(topB,room),.002,.997))),fade);
  vec2 hf=vec2(size.x,size.y-over)*.5, c=px-vec2(hf.x,over+hf.y), q=abs(c)-hf+radius;
  float d=length(max(q,0.))+min(max(q.x,q.y),0.)-radius, inside=clamp(.5-d,0.,1.);
  float rim=clamp(1.5-abs(d+1.),0.,1.)*inside*(1.-s.a)*(px.y<over+radius*3.?.2:.08);
  float beyond=px.y<over+radius ? s.a*step(radius,px.x)*step(px.x,size.x-radius) : 0.;
  float al=max(inside,beyond);
  gl_FragColor=vec4((s.rgb+rim)*al,al);
}`

// No app instalado a página é file://, e o WebGL recusa vídeo do disco (outra origem): a cena vem pelo endereço do app, com CORS.
export const scene = (url: string) => (location.protocol === 'file:' ? `frames://art/${url.slice(url.lastIndexOf('/') + 1)}` : url)

// O vídeo que outra tela já está tocando (a última cena da instalação do motor): a Depth usa o mesmo elemento, e as duas mostram o mesmo
// quadro até a outra sair.
const lent = new Map<string, { video: HTMLVideoElement; taken: boolean }>()
/** Empresta o vídeo a quem for desenhar a mesma cena. Devolve o fim do empréstimo: se ninguém pegou, ele é solto ali. */
export function lend(url: string, video: HTMLVideoElement) {
  const loan = { video, taken: false }
  lent.set(url, loan)
  return () => {
    if (lent.get(url) === loan) lent.delete(url)
    if (!loan.taken) release(video)
  }
}
function release(video: HTMLVideoElement) {
  video.pause()
  video.removeAttribute('src')
  video.load()
}

export function Depth({ scenes, at, over, still, glow }: { scenes: DepthScene[]; at: number; over: number; still: boolean; glow: RefObject<HTMLCanvasElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [flat, setFlat] = useState(false)
  const now = useRef({ at, still })
  now.current = { at, still }

  useEffect(() => {
    const box = canvas.current
    const gl = box?.getContext('webgl', { premultipliedAlpha: true, alpha: true })
    if (!box || !gl) return setFlat(true)
    const prog = gl.createProgram()!
    for (const [type, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, code)
      gl.compileShader(s)
      gl.attachShader(prog, s)
    }
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return setFlat(true)
    gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const p = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(p)
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
    const at = Object.fromEntries(['a', 'b', 'fade', 'over', 'radius', 'topA', 'topB', 'size'].map(n => [n, gl.getUniformLocation(prog, n)]))

    const parts = scenes.map(s => {
      const loan = lent.get(s.video)
      if (loan) loan.taken = true
      const video = loan?.video ?? Object.assign(document.createElement('video'), { crossOrigin: 'anonymous', muted: true, loop: true, playsInline: true, preload: 'auto', src: scene(s.video) })
      const tex = gl.createTexture()!
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      // Até o primeiro quadro chegar: quase preto, sem recorte.
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([14, 14, 16, 255]))
      return { video, tex, top: s.top, sent: -1 }
    })
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let from = now.current.at
    let to = from
    let start = 0
    let seen = true
    let raf = 0
    let lit = 0
    const runs = () => seen && !document.hidden && !now.current.still && !motion.matches
    /** Manda o quadro à placa só quando ele mudou. */
    const send = (i: number) => {
      const x = parts[i]
      if (x.video.readyState < 2 || x.sent === x.video.currentTime) return false
      x.sent = x.video.currentTime
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, x.tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, x.video)
      return true
    }
    const draw = (time: number) => {
      raf = requestAnimationFrame(draw)
      if (!seen || document.hidden) return
      const go = runs()
      if (now.current.at !== to && !start && parts[now.current.at].video.readyState >= 2) {
        from = to
        to = now.current.at
        start = time
      }
      parts.forEach((x, i) => {
        const on = go && (i === to || (!!start && i === from))
        if (on && x.video.paused) void x.video.play().catch(() => {})
        else if (!on && !x.video.paused) x.video.pause()
      })
      const t = start ? Math.min(1, (time - start) / (motion.matches ? 1 : FADE)) : 1
      const dpr = Math.min(devicePixelRatio, 2)
      const w = Math.round(box.clientWidth * dpr)
      const h = Math.round(box.clientHeight * dpr)
      const sized = box.width !== w || box.height !== h
      if (sized) Object.assign(box, { width: w, height: h })
      let fresh = send(from)
      if (to !== from) fresh = send(to) || fresh
      if (!fresh && !sized && !start) return
      gl.viewport(0, 0, w, h)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, parts[to].tex)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, parts[from].tex)
      gl.uniform1i(at.a, 0)
      gl.uniform1i(at.b, 1)
      gl.uniform1f(at.fade, from === to ? 0 : t * t * (3 - 2 * t))
      gl.uniform1f(at.over, over * dpr)
      gl.uniform1f(at.radius, RADIUS * dpr)
      gl.uniform1f(at.topA, parts[from].top)
      gl.uniform1f(at.topB, parts[to].top)
      gl.uniform2f(at.size, w, h)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      if (start && t === 1) {
        from = to
        start = 0
      }
      const pen = glow.current?.getContext('2d')
      if (pen && parts[to].video.readyState >= 2 && time - lit > 120) {
        pen.globalAlpha = lit ? 0.25 : 1
        lit = time
        pen.drawImage(parts[to].video, 0, 0, W, H, 0, 0, pen.canvas.width, pen.canvas.height)
      }
    }
    raf = requestAnimationFrame(draw)
    const eye = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting
      if (!seen) parts.forEach(x => x.video.pause())
    })
    eye.observe(box)
    const hide = () => document.hidden && parts.forEach(x => x.video.pause())
    document.addEventListener('visibilitychange', hide)
    // O driver tirou o contexto (placa cheia, por exemplo): fica a imagem parada.
    const lost = () => setFlat(true)
    box.addEventListener('webglcontextlost', lost)
    return () => {
      cancelAnimationFrame(raf)
      eye.disconnect()
      document.removeEventListener('visibilitychange', hide)
      box.removeEventListener('webglcontextlost', lost)
      for (const x of parts) {
        // Ainda emprestado (a tela que emprestou continua aberta): quem solta é ela.
        const loan = [...lent.values()].find(l => l.video === x.video)
        if (loan) loan.taken = false
        else release(x.video)
        gl.deleteTexture(x.tex)
      }
    }
  }, [scenes, over, glow])

  return flat ? <img className="depth-flat" src={scenes[at].image} alt="" /> : <canvas ref={canvas} className="depth" aria-hidden="true" data-at={at} />
}

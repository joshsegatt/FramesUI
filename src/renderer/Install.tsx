// A instalação do motor (2026-12-26, rascunho aprovado pelo dono): a tela inteira é uma cena feita no app que se forma do ruído enquanto o
// motor instala, que é o que ele vai fazer depois. O número fica atrás da pessoa, o Cue é a barra, e no fim a cena encolhe para dentro da
// moldura do Início: o vídeo da última cena é o mesmo elemento lá e aqui (lend, em Depth.tsx), então nada troca de imagem no caminho.
// Todo número vem do install.mjs. Sem WebGL, fica a imagem parada com o número por cima; com movimento reduzido, nada se mexe.
import { useEffect, useRef, useState } from 'react'
import { num, tr } from '../i18n.mjs'
import { lend, scene as address } from './Depth'
import { SCENES } from './Home'
import { cueRun } from './cue/run'
import { pulse } from './cue/pulse'
import { clamp, mix, smooth } from './cue/pose.mjs'
import type { InstallStep } from './frames'

const [VW, VH] = [1280, 704]
/** A cena que o Início mostra depois da instalação, e a última daqui. */
export const LAST = 2
/** A ordem das cenas (índices de SCENES), e onde cada uma encosta na altura quando sobra (0 no alto, 1 no pé). */
const ORDER = [1, 3, 0, LAST]
const LOW: Record<number, number> = { 0: 0.5, 1: 1, 2: 0.42, 3: 0.6 }
/** O assunto fica à direita: numa janela mais estreita que o vídeo, é esse lado que continua à vista (o mesmo da Depth). */
const SIDE = 0.86
/** Passo que demora troca de cena para a tela não ficar parada, em segundos. */
const TURN = 26
/** O fim, em segundos depois de o motor ligar: o número some e a cena entra na moldura. */
const [LEAVE, SHRINK, OUT] = [0.9, 1.5, 2.85]

const VERT = '#version 300 es\nin vec2 p;out vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}'
const FRAG = `#version 300 es
precision highp float;
in vec2 v;out vec4 o;uniform sampler2D vid,num;uniform vec2 size;uniform vec4 view;uniform float form,time,seed,still,shade,ink;
float h(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float n2(vec2 p,float s){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(vec3(i,s)),h(vec3(i+vec2(1,0),s)),f.x),mix(h(vec3(i+vec2(0,1),s)),h(vec3(i+1.,s)),f.x),f.y);}
vec3 look(vec2 u,float l){float e=exp2(l)*.75/${VH}.;return textureLod(vid,vec2(u.x,clamp(u.y*.5,.002,.498-e*.5)),l).rgb;}
void main(){
  vec2 px=v*size,u=view.xy+v*view.zw;
  float body=smoothstep(.3,.92,textureLod(vid,vec2(u.x,clamp(.5+u.y*.5,.503,.998)),0.).r),near=textureLod(vid,vec2(u.x,clamp(.5+u.y*.5,.515,.985)),4.5).r;
  // A pessoa se forma primeiro e o fundo depois, em manchas.
  float field=n2(u*vec2(7.,4.)+seed*9.,seed)*.6+n2(u*vec2(19.,11.)-seed*5.,seed+3.)*.4;
  float k=smoothstep(0.,1.,form*1.98-.52*(1.-near)-.46*field);
  vec3 c=look(u,pow(1.-k,.85)*6.6);
  // O ruído: grão do tamanho do latente, que ferve devagar, do preto à brasa e ao creme.
  float t=mix(time*9.,seed,still),a=floor(t),f=fract(t);f=f*f*(3.-2.*f);
  vec2 cell=floor(px/max(2.,size.y/300.)),big=floor(px/max(6.,size.y/90.));
  float g=mix(h(vec3(cell,a)),h(vec3(cell,a+1.)),f),G=mix(h(vec3(big,a*.5+7.)),h(vec3(big,a*.5+7.5)),f),z=clamp(g*.68+G*.42-.06,0.,1.);
  vec3 noise=mix(vec3(.018,.012,.011),vec3(.40,.105,.018),smoothstep(.30,.80,z));noise=mix(noise,vec3(1.,.70,.40),smoothstep(.80,1.02,z)*.85);
  vec3 w=mix(c,c*.35+noise*(.60+1.25*dot(c,vec3(.3,.6,.1))),pow(1.-k,1.35)*.93);
  // A frente que revela acende como brasa.
  float edge=k*(1.-k)*4.;w+=vec3(1.,.36,.06)*edge*edge*smoothstep(.62,.98,g)*.85;
  // O número mora atrás da pessoa.
  w=mix(w,vec3(.965,.935,.895)*(.93+.07*g),texture(num,v).a*ink*(1.-body*smoothstep(.45,.95,k)));
  // O pé e o canto das palavras escurecem para a leitura.
  float down=smoothstep(.52,1.,v.y);w*=1.-shade*(.80*down*down+.42*smoothstep(.55,0.,v.x)*smoothstep(.35,.9,v.y));w*=1.-.22*shade*smoothstep(.16,0.,v.y);
  w+=(h(vec3(px,a))-.5)*.028*(.3+.7*shade);o=vec4(w,1.);
}`

/** O que a tela desenha: null sem WebGL 2. */
function painter(box: HTMLCanvasElement) {
  const gl = box.getContext('webgl2', { alpha: false, antialias: false })
  if (!gl) return null
  const prog = gl.createProgram()!
  for (const [type, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, code)
    gl.compileShader(s)
    gl.attachShader(prog, s)
  }
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null
  gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const p = gl.getAttribLocation(prog, 'p')
  gl.enableVertexAttribArray(p)
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
  const spots = new Map<string, WebGLUniformLocation | null>()
  const at = (n: string) => {
    if (!spots.has(n)) spots.set(n, gl.getUniformLocation(prog, n))
    return spots.get(n)!
  }
  const texture = (name: string, unit: number, mips: boolean) => {
    const t = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
    gl.uniform1i(at(name), unit)
    return (src: TexImageSource) => {
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src)
      if (mips) gl.generateMipmap(gl.TEXTURE_2D)
    }
  }
  return {
    video: texture('vid', 0, true),
    number: texture('num', 1, false),
    draw(w: number, h: number, view: number[], values: Record<string, number>) {
      if (box.width !== w || box.height !== h) Object.assign(box, { width: w, height: h })
      gl.viewport(0, 0, w, h)
      gl.uniform2f(at('size'), w, h)
      gl.uniform4f(at('view'), view[0], view[1], view[2], view[3])
      for (const n in values) gl.uniform1f(at(n), values[n])
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    end: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  }
}

/** O vídeo cobrindo a janela: a escala e onde começa, em px. */
function cover(w: number, h: number, low: number) {
  const k = Math.max(w / VW, h / VH)
  return { k, x: (w - VW * k) * SIDE, y: (h - VH * k) * low }
}

/** Onde a Depth do Início desenha o mesmo vídeo: a conta do shader dela, em px da janela. */
function inHome(frame: DOMRect, over: number, top: number) {
  const [w, h] = [frame.width, frame.height + over]
  const k = Math.max(w / VW, h / VH)
  const room = Math.max(0, 1 - h / (VH * k))
  return { k, x: frame.left + (w - VW * k) * SIDE, y: frame.top - over - Math.min(top, room) * VH * k }
}

interface Props {
  /** Título da hora: instalando, atualizando ou ligando. */
  phase: string
  /** Frase para quando o passo não tem conta. */
  note: string
  step: InstallStep | null
  /** Tudo instalado, o motor está ligando. */
  installed: boolean
  /** O motor ligou: o Início já está embaixo desta tela. */
  ready: boolean
  onDone: () => void
}

export function Install({ phase, note, step, installed, ready, onDone }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  const [flat, setFlat] = useState(false)
  const share = installed || ready ? 1 : (step?.share ?? 0)
  // Arredonda para baixo: 100 só com tudo instalado.
  const percent = Math.floor(share * 100)
  const now = useRef({ step, share, percent, installed, ready, onDone })
  now.current = { step, share, percent, installed, ready, onDone }

  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const box = canvas.current!
    const paint = painter(box)
    if (!paint) setFlat(true)
    const pen = document.createElement('canvas').getContext('2d')!
    const cue = cueRun(rail.current!, { still: () => still, compact: true })
    const clips = ORDER.map(i => Object.assign(document.createElement('video'), { crossOrigin: 'anonymous', src: address(SCENES[i].video), muted: true, loop: true, playsInline: true, preload: 'auto' }))
    // Parado não toca: o primeiro quadro precisa estar decodificado mesmo assim.
    if (still) for (const v of clips) v.currentTime = 0.05
    const back = lend(SCENES[LAST].video, clips.at(-1)!)
    let at = 0 // a cena na tela
    let form = 0 // o quanto ela já se formou
    let since = 0 // há quanto tempo ela está na tela
    let told = 0 // o passo da última troca
    let written = ''
    let sent = -1
    let open = 0 // tempo desde que o motor ligou
    let clock = 0
    let skip = false
    let over = false
    let home: { frame: DOMRect; look: ReturnType<typeof inHome> } | null = null

    const stop = pulse(dt => {
      const s = now.current
      const el = root.current
      if (!el || over) return
      if (s.ready) open += Math.min(dt, 0.1)
      // A 30 por segundo basta para o vídeo e o grão; a moldura do fim vai no ritmo da tela.
      skip = !skip
      if (skip && open < SHRINK) return void (clock += dt)
      const step = Math.min(0.15, clock + dt)
      clock = 0
      const [W, H] = [el.clientWidth, el.clientHeight]
      if (!W || !H) return

      // Passo novo, cena nova; passo demorado troca de cena de tempo em tempo. A última espera o motor ligar.
      since += step
      const n = s.step?.n ?? 1
      const last = ORDER.length - 1
      let want = at
      if (s.installed || s.ready) want = last
      else if (told && n !== told) want = Math.min(at + 1, last)
      else if (!still && since > TURN && n > 2) want = (at + 1) % ORDER.length
      if (want !== at) {
        // A de antes volta ao ruído, e a nova nasce dele.
        const next = clips[want]
        if (next.paused && !still) void next.play().catch(() => {})
        form -= step / 0.55
        if (form <= 0 || still) {
          clips[at].pause()
          at = want
          form = 0
          since = 0
          sent = -1
          told = n
        }
      } else {
        told ||= n
        // Passo sem medida continua onde está: a cena respira no ruído, mas não finge andar.
        const goal = s.installed || s.ready ? 1 : 0.06 + 0.94 * clamp(s.step?.part ?? 0) ** 0.8
        form = still ? goal : form + (goal - form) * (1 - Math.exp(-step * 2.2))
      }
      const v = clips[at]
      if (v.paused && !still) void v.play().catch(() => {})

      if (paint) {
        if (v.readyState >= 2 && v.currentTime !== sent) {
          sent = v.currentTime
          paint.video(v)
        }
        const key = `${s.percent}/${W}/${H}/${document.fonts.check('40px Anton')}`
        if (key !== written) {
          written = key
          write(pen, W, H, num(s.percent))
          paint.number(pen.canvas)
        }
        const c = cover(W, H, LOW[ORDER[at]])
        // Até 1920 de largura: numa tela 4K o grão não muda e a placa trabalha quatro vezes menos.
        const dpr = Math.min(devicePixelRatio, 2, Math.max(1, 1920 / W))
        const gone = smooth(LEAVE, SHRINK, open)
        paint.draw(Math.round(W * dpr), Math.round(H * dpr), [-c.x / (VW * c.k), -c.y / (VH * c.k), W / (VW * c.k), H / (VH * c.k)], { form: clamp(form), time: (performance.now() / 1000) % 600, seed: at + 1, still: still ? 1 : 0, shade: 1 - gone, ink: 1 - gone })

        if (open > SHRINK) {
          const frame = home?.frame ?? document.querySelector('.app[data-home] .opening')?.getBoundingClientRect()
          if (frame && !home) home = { frame, look: inHome(frame, 84, SCENES[LAST].top) }
          if (home) {
            const e = ease((open - SHRINK) / 1.15)
            const k = mix(1, home.look.k / c.k, e)
            // A cena vai para onde a do Início a desenha; o corte vai da janela inteira até a moldura.
            const [x, y] = [mix(0, home.look.x - (c.x * home.look.k) / c.k, e), mix(0, home.look.y - (c.y * home.look.k) / c.k, e)]
            const f = home.frame
            const cut = [mix(0, f.top, e) - y, W * k - mix(W, f.right, e) + x, H * k - mix(H, f.bottom, e) + y, mix(0, f.left, e) - x].map(q => `${Math.max(0, q / k).toFixed(2)}px`)
            box.style.transform = `translate(${x}px, ${y}px) scale(${k})`
            box.style.clipPath = `inset(${cut.join(' ')} round ${(16 * e) / k}px)`
          }
        }
      }
      cue.set(s.share, !!s.step?.halted && !s.installed)
      if (s.installed || s.ready) cue.finish()
      const words = 1 - smooth(LEAVE, SHRINK, open)
      el.style.setProperty('--words', words.toFixed(3))
      el.style.setProperty('--veil', (1 - smooth(SHRINK + 0.45, SHRINK + 1.05, open)).toFixed(3))
      el.style.setProperty('--scene', (home || !open ? 1 - smooth(OUT - 0.25, OUT, open) : 1 - smooth(SHRINK, OUT, open)).toFixed(3))
      if (open >= (still ? 0.6 : OUT)) {
        over = true
        s.onDone()
      }
    })
    return () => {
      stop()
      cue.stop()
      paint?.end()
      back() // o vídeo da última cena agora é do Início
      for (const v of clips.slice(0, -1)) {
        v.pause()
        v.removeAttribute('src')
        v.load()
      }
    }
  }, [])

  return (
    <div className="install" ref={root} data-ready={ready || undefined}>
      <canvas ref={canvas} className="install-scene" aria-hidden="true" hidden={flat} />
      {flat && (
        <>
          <img className="install-scene" src={SCENES[ORDER[Math.min(ORDER.length, step?.n ?? 1) - 1]].image} alt="" />
          <b className="install-num" aria-hidden="true">
            {num(percent)}%
          </b>
        </>
      )}
      <div className="install-brand" aria-hidden="true">
        <svg width="27" height="23.5" viewBox="0 0 176 153" fill="#ff802e">
          <path d="M44 0h132v44H46v109H0V44A44 44 0 0 1 44 0Z" />
          <path d="M60 60h108v40H60z" />
        </svg>
        <span className="brand-name">
          Frames<span>UI</span>
        </span>
      </div>
      <div className="install-words">
        <h1 role="status">{installed || ready || !step ? phase : step.label}</h1>
        <p>{ready ? tr('Everything is ready on this computer.') : (!installed && step?.detail) || note}</p>
      </div>
      <div className="install-rail cue-run" ref={rail} role="progressbar" aria-label={tr('Installation')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} />
    </div>
  )
}

const ease = (x: number) => {
  const k = clamp(x)
  return k * k * k * (k * (6 * k - 15) + 10)
}

/** O número gigante, que o shader põe atrás da pessoa. */
function write(pen: CanvasRenderingContext2D, W: number, H: number, text: string) {
  Object.assign(pen.canvas, { width: W, height: H })
  const tall = Math.min(H * 0.63, W * 0.46)
  const base = H * 0.125 + tall * 0.86
  const left = Math.max(20, Math.min(56, W * 0.034)) - tall * 0.03
  pen.fillStyle = '#fff'
  pen.letterSpacing = `${-tall * 0.012}px`
  pen.font = `400 ${tall}px Anton`
  pen.fillText(text, left, base)
  const w = pen.measureText(text).width
  pen.font = `400 ${tall * 0.32}px Anton`
  pen.fillText('%', left + w + tall * 0.05, base - tall * 0.545)
}

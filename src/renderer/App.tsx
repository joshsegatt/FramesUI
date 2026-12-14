import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import {
  CaretDown,
  Check,
  ClockCounterClockwise,
  Copy,
  DiceFive,
  DotsThree,
  DownloadSimple,
  FilmStrip,
  FolderSimple,
  Graph,
  Hash,
  House,
  Image as ImageIcon,
  Play,
  PuzzlePiece,
  Queue,
  SlidersHorizontal,
  SquareHalf,
  SquaresFour,
  Stack,
  Star,
  Stop,
  Trash,
  type Icon as PhosphorIcon,
  type IconWeight,
} from '@phosphor-icons/react'
import vitrine1 from './assets/vitrine/vitrine-1.jpg'
import vitrine2 from './assets/vitrine/vitrine-2.jpg'
import vitrine3 from './assets/vitrine/vitrine-3.jpg'
import arquitetura from './assets/styles/arquitetura.jpg'
import cinematico from './assets/styles/cinematico.jpg'
import ilustracao from './assets/styles/ilustracao.jpg'
import produto from './assets/styles/produto.jpg'
import realista from './assets/styles/realista.jpg'
import retrato from './assets/styles/retrato.jpg'
import { FlowEditor } from './flow/FlowEditor'
import { Galaxy } from './Galaxy'
import { Templates } from './Templates'
import { Extensions } from './Extensions'
import { Models } from './Models'
import { fitOf as fitOf_, modelName } from './fit'
import { newRun, onRunEvent, runState, type Run } from './queue'
import { Compare, UpscaleButton } from './Upscale'
import { VIDEO_SIZES } from '../engine/video.mjs'
import type { AppInfo, AppRequest, BootInfo, Entry, GenerateParams, ImageModel, MemorySetting, SavedParams, Status, UpdateState, VideoParams, VideoStatus, UpscaleInfo } from './frames'

type View = 'image' | 'video' | 'flow' | 'history' | 'favorites' | 'models' | 'templates' | 'settings' | 'extensions'

const FORMATS = [
  { key: '16:9', label: 'Widescreen', w: 18, h: 10, size: [1344, 768] },
  { key: '1:1', label: 'Quadrado', w: 14, h: 14, size: [1024, 1024] },
  { key: '4:5', label: 'Retrato', w: 12, h: 15, size: [896, 1152] },
  { key: '9:16', label: 'Vertical', w: 10, h: 18, size: [768, 1344] },
  { key: '4:3', label: 'Paisagem', w: 16, h: 12, size: [1152, 896] },
]

// Atalhos de estilo: acrescentam termos ao prompt na hora de gerar. As imagens foram geradas pelo motor (assets/styles/origem.json).
const STYLES = [
  { key: 'Foto realista', hint: 'Luz natural, 50 mm, detalhe alto', img: realista, add: 'photorealistic, natural light, 50mm photo, high detail', example: 'a woman reading by a window on a rainy afternoon' },
  { key: 'Cinemático', hint: 'Neon, névoa e grão de filme', img: cinematico, add: 'cinematic still, dramatic lighting, shallow depth of field, film grain', example: 'a lone figure in a long coat on a wet neon street at night' },
  { key: 'Produto', hint: 'Estúdio escuro, luz de recorte', img: produto, add: 'studio product photo, clean background, softbox lighting, sharp focus', example: 'a matte black wristwatch on a dark stone slab' },
  { key: 'Retrato', hint: '85 mm, pele detalhada', img: retrato, add: 'portrait photo, 85mm lens, soft light, detailed skin', example: 'close portrait of an elderly fisherman with a grey beard' },
  { key: 'Arquitetura', hint: 'Hora dourada, grande angular', img: arquitetura, add: 'architectural photography, wide angle, golden hour', example: 'a concrete modernist house with large glass windows in a pine forest' },
  { key: 'Ilustração', hint: 'Traço limpo, cores vivas', img: ilustracao, add: 'digital illustration, clean lines, vibrant colors', example: 'a fox sleeping under a giant mushroom in an autumn forest' },
]

// Vitrine de abertura: artes geradas pelo próprio motor (assets/vitrine/origem.json), em sequência lenta.
const VITRINE = [vitrine1, vitrine2, vitrine3]

const VIDEO_FORMATS = [
  { key: '16:9', label: 'Widescreen', w: 18, h: 10 },
  { key: '9:16', label: 'Vertical', w: 10, h: 18 },
  { key: '1:1', label: 'Quadrado', w: 14, h: 14 },
]
const VIDEO_TEMPLATE = 'video_wan2_2_5B_ti2v'
// Outros modelos de vídeo, pelo modo simples. Só licença que vale em qualquer país: a do MiniMax H3 exclui União Europeia,
// Reino Unido, Estados Unidos e Coreia do Sul, então ele fica só na galeria.
const VIDEO_APPS = [
  { name: 'video_ltx2_3_t2v', label: 'LTX 2.3 · texto para vídeo, com som' },
  { name: 'video_ltx2_3_i2v', label: 'LTX 2.3 · imagem para vídeo, com som' },
]

const SAMPLER_NAMES: Record<string, string> = {
  balanced: 'Equilibrado',
  detailed: 'Detalhado',
  creative: 'Criativo',
  fast: 'Rápido',
}

// O Electron prefixa os erros do processo principal; o usuário só precisa da mensagem.
const message = (err: unknown) => String(err instanceof Error ? err.message : err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
// Mesmo corte do styles.css: abaixo dele a lateral vira ícones e o painel desce para baixo do campo de texto.
const NARROW = '(max-width: 999px)'
function useNarrow() {
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW).matches)
  useEffect(() => {
    const m = matchMedia(NARROW)
    const on = () => setNarrow(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return narrow
}

// Nome do modelo para gente: arquivo vira nome legível; fluxo pronto já vem com o título.
const modelLabel = (m: string) => (/\.(safetensors|ckpt|gguf)$/i.test(m) ? modelName(m) : m)
// Nome de uma miniatura para o leitor de tela: começo do texto e quando foi gerada (várias têm o mesmo texto).
const thumbName = (e: Entry) => {
  const d = new Date(e.at)
  const what = e.prompt.slice(0, 60) || (e.kind === 'video' ? 'Vídeo' : 'Imagem')
  if (!e.at || Number.isNaN(d.getTime())) return what // entrada antiga sem data
  const today = d.toDateString() === new Date().toDateString()
  const time = { hour: '2-digit', minute: '2-digit', second: '2-digit' } as const
  const when = d.toLocaleString('pt-BR', today ? time : { day: '2-digit', month: '2-digit', ...time })
  return `${what}, ${today ? 'hoje às ' : ''}${when}`
}
// Nomes de uma lista de miniaturas, sem repetidos (imagens do mesmo lote saem no mesmo segundo): a segunda ganha "2", e assim por diante.
const thumbNames = (list: Entry[]) => {
  const seen = new Map<string, number>()
  return list.map(e => {
    const name = thumbName(e)
    const n = (seen.get(name) ?? 0) + 1
    seen.set(name, n)
    return n > 1 ? `${name}, ${n}` : name
  })
}
// Mensagem do motor quando o usuário cancela (client.mjs).
const CANCELED = 'Geração cancelada.'
const src = (e: Entry) => `frames://output/${encodeURIComponent(e.file)}`
const inputSrc = (name: string) => `frames://input/${encodeURIComponent(name)}`
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const gbs = (bytes: number) => `${(bytes / 2 ** 30).toFixed(1).replace('.', ',')} GB`
const gb = (n: number) => n.toFixed(1).replace('.', ',')
const snap = (n: number) => Math.max(512, Math.round(n / 64) * 64)

/** Miniatura de uma geração: vídeo toca ao passar o mouse. */
function Thumb({ e, style }: { e: Entry; style?: CSSProperties }) {
  // Ampliada tem dezenas de megapixels: a miniatura usa a original.
  if (e.kind !== 'video') return <img src={e.tool && e.startImage ? inputSrc(e.startImage) : src(e)} alt="" loading="lazy" style={style} />
  return (
    <video
      src={src(e)}
      muted
      loop
      playsInline
      preload="metadata"
      style={style}
      onMouseEnter={ev => ev.currentTarget.play().catch(() => {})}
      onMouseLeave={ev => {
        ev.currentTarget.pause()
        ev.currentTarget.currentTime = 0
      }}
    />
  )
}

// Troca de tela com transição do próprio navegador (some sozinha quando o movimento está reduzido).
const transition = (fn: () => void) => {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } }
  if (doc.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) return doc.startViewTransition(fn)
  fn()
}
// Troca de tela: só ela anima a área de trabalho inteira (styles.css, [data-vt='page']); trocar de resultado usa a revelação própria.
const pageTransition = (fn: () => void) => {
  const root = document.documentElement
  root.dataset.vt = 'page'
  const vt = transition(fn)
  if (vt) vt.finished.finally(() => delete root.dataset.vt)
  else delete root.dataset.vt
}

// Ícones: uma família só (Phosphor, duotone). A camada suave do duotone ganha o laranja nos itens ativos (styles.css).
function Icon({ children: Glyph, size = 18, weight = 'duotone' }: { children: PhosphorIcon; size?: number; weight?: IconWeight }) {
  return <Glyph size={size} weight={weight} aria-hidden="true" />
}

const icons = {
  home: House,
  history: ClockCounterClockwise,
  grid: SquaresFour,
  star: Star,
  models: Stack,
  image: ImageIcon,
  video: FilmStrip,
  flow: Graph,
  queue: Queue,
  folder: FolderSimple,
  play: Play,
  stop: Stop,
  copy: Copy,
  seed: Hash,
  dice: DiceFive,
  check: Check,
  more: DotsThree,
  trash: Trash,
  download: DownloadSimple,
  puzzle: PuzzlePiece,
  settings: SlidersHorizontal,
  caret: CaretDown,
  compare: SquareHalf,
} satisfies Record<string, PhosphorIcon>

// Modelo atual (fluxo pronto) no seletor: "tpl:<nome>"; checkpoint: o nome do arquivo.
const TPL = 'tpl:'

const MEMORY_MODES: { key: MemorySetting; label: string; text: string }[] = [
  { key: 'auto', label: 'Automático', text: 'Economia em placas de até 8 GB; Máxima qualidade nas maiores.' },
  { key: 'economy', label: 'Economia', text: 'Pesos do modelo em fp8: usa cerca de metade da memória, com perda pequena de detalhe.' },
  { key: 'max', label: 'Máxima qualidade', text: 'Pesos na precisão original. O que não cabe na placa fica na memória do PC, mais devagar.' },
]

export function App() {
  const [boot, setBoot] = useState<BootInfo | null>(null)
  const [bootError, setBootError] = useState('')
  const [phase, setPhase] = useState<'installing' | 'starting'>('starting')
  const [log, setLog] = useState('')
  // Primeira instalação: o passo em andamento e o que impede começar (falta de espaço, placa sem suporte).
  const [step, setStep] = useState<{ n: number; total: number; label: string } | null>(null)
  const [preflight, setPreflight] = useState<{ kind: 'disk' | 'gpu'; text: string }[]>([])
  const [update, setUpdate] = useState<UpdateState | null>(null)
  const [diagCopied, setDiagCopied] = useState(false)
  const [status, setStatus] = useState<Status | null>(null)

  const [view, setView] = useState<View>('image')
  const [level, setLevel] = useState<'basic' | 'advanced'>('basic')
  const [prompt, setPrompt] = useState('')
  const [style, setStyle] = useState('')
  const [negative, setNegative] = useState('')
  const [model, setModel] = useState('')
  const [format, setFormat] = useState('16:9')
  const [quality, setQuality] = useState<'draft' | 'full'>('full')
  const [steps, setSteps] = useState(25)
  const [batch, setBatch] = useState(1)
  const [cfg, setCfg] = useState(6)
  const [seed, setSeed] = useState('')
  const [sampler, setSampler] = useState('balanced')
  const [lora, setLora] = useState('')
  const [loraStrength, setLoraStrength] = useState(1)

  // Fila das abas Imagem e Vídeo. O palco acompanha a geração da aba até o usuário abrir outro resultado nela (away).
  const [runs, setRuns] = useState<Run[]>([])
  const [away, setAway] = useState<Run['view'] | null>(null)
  const awayRef = useRef(away)
  awayRef.current = away
  const busy = runs.length > 0
  const [now, setNow] = useState(0)
  const [error, setError] = useState('')
  const [history, setHistory] = useState<Entry[]>([])
  // Resultado na tela, um por aba: a imagem não aparece na aba Vídeo nem o vídeo na aba Imagem.
  const [shown, setShown] = useState<{ image: Entry | null; video: Entry | null }>({ image: null, video: null })
  const show = (e: Entry) => setShown(s => ({ ...s, [e.kind === 'video' ? 'video' : 'image']: e }))
  const [copied, setCopied] = useState(false)
  // Aviso de fim para o leitor de tela (a linha de status só fala no começo, a cada 25% e no fim).
  const [announce, setAnnounce] = useState('')
  // Excluir pede confirmação no próprio rodapé do resultado.
  const [confirmTrash, setConfirmTrash] = useState(false)
  // Fluxo pronto escolhido na galeria, entregue ao editor ao abrir a aba Fluxo.
  const [incoming, setIncoming] = useState<{ key: number; name: string; json: unknown } | null>(null)

  // Vídeo (Wan 2.2 5B)
  const [videoStatus, setVideoStatus] = useState<VideoStatus | null>(null)
  const [videoDl, setVideoDl] = useState<{ pct: number; index: number; count: number } | null>(null)
  const [vFormat, setVFormat] = useState('16:9')
  const [vQuality, setVQuality] = useState<'draft' | 'full'>('draft')
  const [vSeconds, setVSeconds] = useState(3)
  const [vSteps, setVSteps] = useState(20)
  // Imagem inicial: escolhida agora (bytes) ou reaproveitada de uma geração anterior (só o nome, já na pasta do motor).
  const [startImage, setStartImage] = useState<{ url: string; bytes: Uint8Array | null; name: string } | null>(null)

  // Modelos atuais da aba Imagem (fluxos prontos do motor) e a imagem de entrada (imagem para imagem).
  const [imageModels, setImageModels] = useState<ImageModel[]>([])
  const [modelDl, setModelDl] = useState<Record<string, { pct: number; index: number; count: number }>>({})
  const [inImage, setInImage] = useState<{ url: string; bytes: Uint8Array | null; name: string } | null>(null)
  const [strength, setStrength] = useState(0.6)
  const [memoryBusy, setMemoryBusy] = useState(false)
  // Ampliar: o modelo dele, a comparação com a original e a foto do PC aberta no palco.
  const [upscaler, setUpscaler] = useState<UpscaleInfo | null>(null)
  const [comparing, setComparing] = useState(true)
  const [photo, setPhoto] = useState<{ url: string; bytes: Uint8Array; name: string; width: number; height: number } | null>(null)
  // Extensão para abrir em destaque na tela Extensões (vinda do editor: "este fluxo precisa da extensão X").
  const [extFocus, setExtFocus] = useState<string | null>(null)
  // Modo App: um fluxo pronto aberto no modo simples, com os controles dele no painel.
  const [app, setApp] = useState<AppInfo | null>(null)
  const [appImages, setAppImages] = useState<Record<string, { url: string; bytes: Uint8Array | null; name: string }>>({})
  const [appFormat, setAppFormat] = useState('1:1')
  const [appSeconds, setAppSeconds] = useState(3)
  // "Pronto" já foi dito: sai da linha de status para não ser repetido ao voltar à tela.
  useEffect(() => {
    if (!announce) return
    const t = setTimeout(() => setAnnounce(''), 5000)
    return () => clearTimeout(t)
  }, [announce])
  // "Cancelado." é só um aviso: some sozinho para não ficar sobre o resultado.
  useEffect(() => {
    if (error !== CANCELED) return
    const t = setTimeout(() => setError(e => (e === CANCELED ? '' : e)), 4000)
    return () => clearTimeout(t)
  }, [error])
  const isVideo = view === 'video'
  const appActive = !!app && view === app.app
  // Sem resultado escolhido, a tela mostra o último desta aba (o título grande fica só para quem ainda não gerou nada).
  // No modo simples recém-aberto, nada: o palco mostra a capa do fluxo.
  // "?vitrine" no endereço mostra o Início como na primeira vez (o verify usa para provar a vitrine sem mexer no histórico).
  const firstLook = new URLSearchParams(location.search).has('vitrine')
  const current = (isVideo ? shown.video : shown.image) ?? (appActive || firstLook ? null : (history.find(e => (e.kind === 'video') === isVideo) ?? null))
  // Trocou o resultado na tela: a confirmação de excluir era do anterior.
  useEffect(() => {
    setConfirmTrash(false)
    setComparing(true)
  }, [current?.file])
  const narrow = useNarrow()
  // Aba Vídeo sem o modelo e sem vídeo escolhido: o aviso de baixar toma a tela (não há campo de texto).
  const videoGate = isVideo && !appActive && !videoStatus?.ready && !shown.video
  // Geração desta aba no palco: a que roda ou, se for de outra aba, a primeira que espera aqui.
  const live = away === view ? undefined : runs.find(r => r.view === view)
  const liveState = live && runState(runs, live, status?.engine ?? 'on', status?.flow ?? 0)
  const queued = runs.length + (status?.flow ?? 0)
  // Sem o motor pronto não há modelo para ajustar: o painel espera (antes mostrava "Nenhum modelo · instalado" na instalação).
  const showPanel = !!boot && (view === 'image' || (isVideo && (appActive || !!videoStatus?.ready)))
  // Janela estreita: o painel entra na área principal, embaixo do campo de texto, e a lateral fica só com ícones.
  const panelBeside = showPanel && !narrow

  // Primeira vez: confere disco e placa antes de baixar. Falta de espaço para; placa sem suporte pede o "seguir mesmo assim".
  const start = async (anyway = false) => {
    setBootError('')
    setPreflight([])
    if (!anyway) {
      try {
        const problems = await window.api.preflight()
        if (problems.length) return setPreflight(problems)
      } catch (err) {
        return setBootError(message(err))
      }
    }
    window.api
      .boot()
      .then(info => {
        setBoot(info)
        setModel(m => m || info.models[0] || '')
        // Placa pequena começa no Rascunho: menos pixels, cabe e termina.
        if (info.vramGb > 0 && info.vramGb <= 8) setQuality('draft')
      })
      .catch(err => setBootError(message(err)))
  }

  useEffect(() => {
    const off = [
      window.api.onPhase(setPhase),
      window.api.onBootInfo(info => setBoot(b => b && info)), // na abertura, quem entrega é o boot()
      window.api.onLog(setLog),
      window.api.onInstallStep(setStep),
      window.api.onUpdate(setUpdate),
      window.api.onRun(ev => setRuns(list => onRunEvent(list, ev))),
    ]
    window.api.updateState().then(u => u && setUpdate(u)).catch(() => {})
    start()
    window.api.history().then(setHistory)
    return () => off.forEach(fn => fn())
  }, [])

  useEffect(() => {
    if (!boot) return
    const read = () => window.api.status().then(setStatus).catch(() => {})
    read()
    const timer = setInterval(read, 3000)
    return () => clearInterval(timer)
  }, [boot])

  useEffect(() => {
    if (!boot) return
    window.api.videoStatus().then(setVideoStatus).catch(() => {})
    return window.api.onDownload(ev => {
      // Modelo novo no disco: a lista de modelos que o motor devolve já inclui ele.
      if ('done' in ev) window.api.boot().then(info => setBoot(b => (b ? { ...b, models: info.models } : b))).catch(() => {})
      if (ev.template !== VIDEO_TEMPLATE) return
      if ('received' in ev) setVideoDl({ pct: ev.total ? Math.floor((ev.received / ev.total) * 100) : 0, index: ev.index, count: ev.count })
      else {
        setVideoDl(null)
        if ('error' in ev) setError(ev.error)
        window.api.videoStatus().then(setVideoStatus).catch(() => {})
      }
    })
  }, [boot])

  // Modelos atuais: lista com o que falta baixar; o progresso de cada download vem pelo mesmo canal da galeria.
  useEffect(() => {
    if (!boot) return
    const load = () =>
      window.api
        .imageModels()
        .then(list => {
          setImageModels(list)
          // Sem checkpoint instalado: começa no primeiro modelo atual já baixado.
          // Versão que saiu da lista (troca de modo de memória) também não fica escolhida.
          setModel(m => (m.startsWith(TPL) && !list.some(t => TPL + t.name === m) ? '' : m) || boot.models[0] || (list.find(t => !t.missing) ? TPL + list.find(t => !t.missing)!.name : ''))
        })
        .catch(() => {})
        .then(() => window.api.upscaleInfo())
        .then(setUpscaler)
        .catch(() => {})
    load()
    return window.api.onDownload(ev => {
      if ('received' in ev) setModelDl(d => ({ ...d, [ev.template]: { pct: ev.total ? Math.floor((ev.received / ev.total) * 100) : 0, index: ev.index, count: ev.count } }))
      else {
        setModelDl(({ [ev.template]: _, ...rest }) => rest)
        load()
      }
    })
  }, [boot])

  // Baixar tudo no Modo App: ao terminar, o painel lê de novo o que ainda falta.
  useEffect(() => {
    if (!app) return
    const name = app.name
    return window.api.onDownload(ev => {
      if (ev.template === name && !('received' in ev)) window.api.appSpec(name).then(setApp).catch(() => {})
    })
  }, [app?.name]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!busy) return
    window.api.status().then(setStatus).catch(() => {}) // motor dormindo: a tela diz na hora que ele está acordando
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [busy])

  const go = (next: View) => pageTransition(() => setView(next))
  // Funções estáveis para o editor de nós: prévia ou rodapé que mudam aqui não redesenham o editor.
  const clearIncoming = useCallback(() => setIncoming(null), [])
  const needExtension = useCallback((id: string) => {
    setExtFocus(id)
    transition(() => setView('extensions'))
  }, [])
  const addSaved = useCallback((entries: Entry[]) => setHistory(list => [...entries, ...list.filter(e => !entries.some(n => n.file === e.file))]), [])

  const tplName = model.startsWith(TPL) ? model.slice(TPL.length) : null
  const tpl = tplName ? imageModels.find(t => t.name === tplName) : undefined
  const takesImage = tplName ? !!tpl?.img2img : !!model
  const appHas = (kind: AppInfo['controls'][number]['kind']) => !!app?.controls.some(c => c.kind === kind)
  const appReady =
    appActive &&
    app!.missing.length === 0 &&
    (!appHas('text') || prompt.trim().length > 0) &&
    app!.controls.filter(c => c.kind === 'image').every(c => appImages[c.id])
  const canGenerate = appActive
    ? !!boot && appReady
    : !!boot && prompt.trim().length > 0 && (isVideo ? !!videoStatus?.ready : !!model && (!tplName || tpl?.missing === 0))
  const chosenStyle = STYLES.find(s => s.key === style)
  const fmt = FORMATS.find(f => f.key === format)!
  const [outW, outH] = quality === 'draft' ? fmt.size.map(n => snap(n * 0.75)) : fmt.size

  /**
   * Gera com o que está na tela, ou (variação) com as configurações guardadas de um resultado e seed nova.
   * @param from resultado de origem da variação
   */
  async function generate(from?: Entry) {
    const saved = from?.params
    if (from ? !boot || !saved : !canGenerate) return
    setError('')
    setAnnounce('')
    const styled = chosenStyle ? `${prompt.trim()}, ${chosenStyle.add}` : prompt
    const ui = saved?.ui ?? { prompt, style }
    const run = crypto.randomUUID()
    const tab = (from ? from.kind === 'video' : isVideo) ? 'video' : 'image'
    const label = (from ? from.prompt : appActive && !appHas('text') ? '' : prompt.trim()) || (appActive ? app!.title : 'Geração')
    enqueue(newRun(run, tab, label))
    try {
      if (saved ? saved.kind === 'app' : appActive) {
        const request: Omit<AppRequest, 'images'> =
          saved?.kind === 'app'
            ? { ...saved.request, seed: null }
            : {
                template: app!.name,
                text: appHas('text') ? styled : '',
                negative,
                format: appHas('format') ? appFormat : undefined,
                seconds: appHas('duration') ? appSeconds : undefined,
                seed: seed === '' ? null : Number(seed),
              }
        const images: AppRequest['images'] =
          saved?.kind === 'app'
            ? (saved.request.images ?? {})
            : Object.fromEntries(Object.entries(appImages).map(([k, v]) => [k, v.bytes ? { bytes: v.bytes } : { name: v.name }]))
        finish(await window.api.runApp(run, request.template, { ...request, images, params: { kind: 'app', request, ui } }))
        return
      }
      if (saved ? saved.kind === 'video' : isVideo) {
        const request: Omit<VideoParams, 'image' | 'imageName' | 'params'> =
          saved?.kind === 'video'
            ? { ...saved.request, seed: null }
            : { prompt: styled, negative, format: vFormat, quality: vQuality, seconds: vSeconds, steps: vSteps, seed: seed === '' ? null : Number(seed) }
        const entry = await window.api.generateVideo(run, {
          ...request,
          image: from ? null : (startImage?.bytes ?? null),
          imageName: from ? (from.startImage ?? null) : startImage && !startImage.bytes ? startImage.name : null,
          params: { kind: 'video', request, ui },
        })
        finish([entry])
        return
      }
      const request: Omit<GenerateParams, 'params' | 'image' | 'imageName'> =
        saved?.kind === 'image'
          ? { ...saved.request, seed: null }
          : {
              model: tplName ? '' : model,
              template: tplName,
              strength,
              prompt: styled,
              negative,
              format,
              quality,
              steps,
              batch,
              cfg,
              sampler,
              seed: seed === '' ? null : Number(seed),
              lora: lora ? { name: lora, strength: loraStrength } : null,
            }
      // Imagem de entrada: a da tela (nova ou reaproveitada) ou, na variação, a mesma do resultado.
      const own = takesImage ? inImage : null
      const entries = await window.api.generate(run, {
        ...request,
        image: from ? null : (own?.bytes ?? null),
        imageName: from ? (from.startImage ?? null) : own && !own.bytes ? own.name : null,
        params: { kind: 'image', request, ui },
      })
      finish(entries)
    } catch (err) {
      setError(message(err))
    } finally {
      leave(run)
    }
  }

  // Entra na fila e o palco da aba passa a acompanhar.
  const enqueue = (run: Run) => {
    setRuns(list => [...list, run])
    setAway(null)
    if (run.view === 'image') closePhoto()
  }
  const leave = (id: string) => {
    setRuns(list => list.filter(r => r.id !== id))
    window.api.status().then(setStatus).catch(() => {}) // fila e VRAM logo após terminar
  }
  // Pronto: entra no histórico; só toma o palco se o usuário não abriu outro resultado enquanto isso.
  const finish = (entries: Entry[]) => {
    const [first] = entries
    addSaved(entries)
    if (awayRef.current !== (first.kind === 'video' ? 'video' : 'image')) transition(() => show(first))
    setAnnounce(first.kind === 'video' ? 'Pronto: vídeo gerado.' : first.tool ? 'Pronto: imagem ampliada.' : 'Pronto: imagem gerada.')
  }

  // Ampliar um resultado ou a foto do PC que está no palco.
  async function upscale(factor: 2 | 4, from: Entry | NonNullable<typeof photo>) {
    const saved = 'file' in from
    const run = crypto.randomUUID()
    setError('')
    setAnnounce('')
    // A foto fecha ao entrar na fila e o endereço dela deixa de valer: a prévia usa uma cópia.
    const image = saved ? src(from) : URL.createObjectURL(new Blob([from.bytes as BlobPart]))
    enqueue(newRun(run, 'image', `Ampliar ${factor}x: ${saved ? from.prompt : from.name}`, { title: 'Ampliando', image }))
    try {
      finish([await window.api.upscale(run, saved ? { factor, file: from.file } : { factor, image: from.bytes, name: from.name, width: from.width, height: from.height })])
    } catch (err) {
      setError(message(err))
    } finally {
      leave(run)
      if (!saved) URL.revokeObjectURL(image)
    }
  }
  async function openPhoto(file: File | undefined) {
    if (!file) return
    try {
      const bitmap = await createImageBitmap(file)
      const { width, height } = bitmap
      bitmap.close()
      closePhoto()
      setPhoto({ url: URL.createObjectURL(file), bytes: new Uint8Array(await file.arrayBuffer()), name: file.name, width, height })
      setAway('image')
      setError('')
    } catch {
      setError('Não consegui abrir essa imagem. Use PNG, JPG ou WEBP.')
    }
  }
  const closePhoto = () => {
    if (photo) URL.revokeObjectURL(photo.url)
    setPhoto(null)
  }
  const upscaleButton = (from: Entry | NonNullable<typeof photo>) => (
    <UpscaleButton
      width={from.width}
      height={from.height}
      info={upscaler}
      download={upscaler ? modelDl[upscaler.template] : undefined}
      onPick={factor => upscale(factor, from)}
      onDownload={() => upscaler && window.api.download(upscaler.template).catch(err => setError(message(err)))}
      onCancelDownload={() => upscaler && window.api.cancelDownload(upscaler.template)}
    />
  )

  // Devolve à tela todas as configurações de um resultado (inclusive a seed que saiu).
  function useSettings(entry: Entry) {
    const p: SavedParams | undefined = entry.params
    setSeed(String(entry.seed))
    if (!p) {
      setPrompt(entry.prompt)
      return
    }
    setPrompt(p.ui.prompt)
    setStyle(p.ui.style)
    setNegative(p.request.negative)
    if (p.kind === 'app') {
      openApp(p.request.template, p.request)
      return
    }
    if (p.kind === 'image') {
      const r = p.request
      setModel(r.template ? TPL + r.template : r.model)
      setStrength(r.strength ?? 0.6)
      setInImage(entry.startImage ? { url: `frames://input/${encodeURIComponent(entry.startImage)}`, bytes: null, name: entry.startImage } : null)
      setFormat(r.format)
      setQuality(r.quality)
      setSteps(r.steps)
      setBatch(r.batch)
      setCfg(r.cfg)
      setSampler(r.sampler)
      setLora(r.lora?.name ?? '')
      if (r.lora) setLoraStrength(r.lora.strength)
      if (view !== 'image') go('image')
    } else if (p.kind === 'video') {
      const r = p.request
      setVFormat(r.format)
      setVQuality(r.quality)
      setVSeconds(r.seconds)
      setVSteps(r.steps)
      setStartImage(entry.startImage ? { url: `frames://input/${encodeURIComponent(entry.startImage)}`, bytes: null, name: entry.startImage } : null)
      if (view !== 'video') go('video')
    }
  }

  // Leva o fluxo exato de um resultado para o editor de nós.
  async function openInFlow(entry: Entry) {
    try {
      const graph = await window.api.entryGraph(entry.file)
      if (!graph) return setError('Este resultado não tem o fluxo guardado.')
      setIncoming({ key: Date.now(), name: entry.prompt.slice(0, 40) || 'Resultado', json: graph })
      go('flow')
    } catch (err) {
      setError(message(err))
    }
  }

  const onPromptKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.repeat) generate() // tecla presa não enche a fila
  }

  function pickStyle(key: string) {
    const next = style === key ? '' : key
    setStyle(next)
    // Comece em segundos: com o prompt vazio, o card traz um exemplo pronto para gerar.
    const card = STYLES.find(s => s.key === next)
    if (card && !prompt.trim()) setPrompt(card.example)
  }

  async function copy(file: string) {
    try {
      await window.api.copy(file)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch (err) {
      setError(message(err))
    }
  }

  async function toggleFav(entry: Entry) {
    const list = await window.api.favorite(entry.file, !entry.fav)
    setHistory(list)
    const flip = (c: Entry | null) => (c && c.file === entry.file ? { ...c, fav: !entry.fav } : c)
    setShown(s => ({ image: flip(s.image), video: flip(s.video) }))
  }

  // Manda o resultado para a Lixeira do Windows (dá para recuperar de lá) e tira do histórico.
  async function trash(entry: Entry) {
    setConfirmTrash(false)
    // Tira da tela antes: um vídeo tocando segura o arquivo e o Windows recusaria mandar para a Lixeira.
    const before = shown
    const drop = (c: Entry | null) => (c?.file === entry.file ? null : c)
    setShown(s => ({ image: drop(s.image), video: drop(s.video) }))
    try {
      setHistory(await window.api.trash(entry.file))
    } catch (err) {
      setShown(before)
      setError(message(err))
    }
  }

  // Abre um fluxo pronto no modo simples (aba Imagem ou Vídeo). Com request: volta as configurações de um resultado.
  async function openApp(name: string, request?: Extract<SavedParams, { kind: 'app' }>['request']) {
    try {
      const info = await window.api.appSpec(name)
      const value = (kind: string) => info.controls.find(c => c.kind === kind)?.value
      setApp(info)
      setAppImages(
        Object.fromEntries(
          Object.entries(request?.images ?? {}).map(([k, v]) => [k, { url: `frames://input/${encodeURIComponent(v.name)}`, bytes: null, name: v.name }]),
        ),
      )
      setAppFormat(request?.format ?? String(value('format') ?? '1:1'))
      setAppSeconds(request?.seconds ?? Number(value('duration') ?? 3))
      setPrompt(request?.text ?? (prompt.trim() ? prompt : String(value('text') ?? '')))
      setNegative(request?.negative ?? String(value('negative') ?? ''))
      setStyle('')
      setError('')
      // Palco com a capa do fluxo, não com o resultado de outro modelo nem com a foto aberta.
      closePhoto()
      setShown(s => ({ ...s, [info.app]: null }))
      go(info.app)
    } catch (err) {
      setError(message(err))
    }
  }
  const closeApp = () => {
    for (const img of Object.values(appImages)) if (img.bytes) URL.revokeObjectURL(img.url)
    setApp(null)
    setAppImages({})
  }
  async function pickAppImage(id: string, file: File | undefined) {
    if (!file) return
    const old = appImages[id]
    if (old?.bytes) URL.revokeObjectURL(old.url)
    const bytes = new Uint8Array(await file.arrayBuffer())
    setAppImages(list => ({ ...list, [id]: { url: URL.createObjectURL(file), bytes, name: file.name } }))
  }

  async function openTemplate(name: string, title: string) {
    try {
      setIncoming({ key: Date.now(), name: title, json: await window.api.templateJson(name) })
      go('flow')
    } catch (err) {
      setError(message(err))
    }
  }

  async function pickStart(file: File | undefined) {
    if (!file) return
    if (startImage) URL.revokeObjectURL(startImage.url)
    setStartImage({ url: URL.createObjectURL(file), bytes: new Uint8Array(await file.arrayBuffer()), name: file.name })
  }
  const clearStart = () => {
    if (startImage) URL.revokeObjectURL(startImage.url)
    setStartImage(null)
  }
  async function pickIn(file: File | undefined) {
    if (!file) return
    if (inImage) URL.revokeObjectURL(inImage.url)
    setInImage({ url: URL.createObjectURL(file), bytes: new Uint8Array(await file.arrayBuffer()), name: file.name })
  }
  const clearIn = () => {
    if (inImage) URL.revokeObjectURL(inImage.url)
    setInImage(null)
  }

  // Ajustes: troca o modo de memória (o motor liga de novo nele).
  async function changeMemory(next: MemorySetting) {
    if (!boot || memoryBusy || busy || next === boot.memory.setting) return
    setMemoryBusy(true)
    setError('')
    try {
      setBoot(await window.api.setMemory(next))
    } catch (err) {
      setError(message(err))
    } finally {
      setMemoryBusy(false)
    }
  }

  // Cabe na placa? Download inteiro (modelo, texto e VAE) contra a memória da placa e do PC, os dois lidos do motor e do sistema.
  const fitOf = (bytes: number) => (boot ? fitOf_(bytes, boot.vramGb, boot.ramGb) : null)

  const open = (entry: Entry) => {
    setAway(entry.kind === 'video' ? 'video' : 'image')
    if (entry.kind !== 'video') closePhoto()
    show(entry)
    go(entry.kind === 'video' ? 'video' : 'image')
  }

  const favorites = history.filter(e => e.fav)
  const favNames = thumbNames(favorites.slice(0, 4))
  const recentNames = thumbNames(history.slice(0, 8))
  const thumbFor = (m: string) => {
    if (m.startsWith(TPL)) return `frames://template/${encodeURIComponent(`${m.slice(TPL.length)}-1.webp`)}`
    const made = history.find(e => e.model === m)
    return made ? src(made) : realista
  }
  const fill = (value: number, min: number, max: number) => ({ '--fill': `${((value - min) / (max - min)) * 100}%` }) as CSSProperties
  const homeActive = view === 'image' || view === 'video' || view === 'flow'
  const tabIndex = ['image', 'video', 'flow'].indexOf(view)

  // "Copiar diagnóstico": em Ajustes e na tela de erro do motor (quando mais se precisa dele, Ajustes nem abre).
  const diagButton = (
    <button
      className="btn"
      onClick={() =>
        window.api
          .diagnostics()
          .then(() => {
            setDiagCopied(true)
            setTimeout(() => setDiagCopied(false), 2000)
          })
          .catch(err => setError(message(err)))
      }
    >
      <Icon>{diagCopied ? icons.check : icons.copy}</Icon>
      {diagCopied ? 'Diagnóstico copiado' : 'Copiar diagnóstico'}
    </button>
  )

  const panel = (
      <aside className="panel" aria-label="Ajustes" hidden={!showPanel}>
        {/* Com um resultado na tela, o painel é o que vai sair na próxima vez (o que fez a imagem está na legenda). */}
        {(current || live) && <h2 className="panel-title">Próxima geração</h2>}
        {appActive ? (
          <>
            <div className="app-head">
              {app!.thumb && <img src={app!.thumb} alt="" />}
              <div>
                <b>{app!.title}</b>
                <small>{app!.summary}</small>
              </div>
            </div>
            <div className="app-links">
              <button className="link" onClick={() => openTemplate(app!.name, app!.title)}>
                Ver nós
              </button>
              <button className="link" onClick={closeApp}>
                Fechar fluxo
              </button>
            </div>

            {app!.missing.length > 0 && (
              <div className="app-missing" role="status">
                <p>
                  Faltam {app!.missing.length} {app!.missing.length === 1 ? 'arquivo' : 'arquivos'} deste fluxo · {gbs(app!.size)} no total
                </p>
                {fitOf(app!.size) && <small data-level={fitOf(app!.size)!.level}>{fitOf(app!.size)!.text}.</small>}
                {app!.name in modelDl ? (
                  <div className="dl" role="progressbar" aria-label={`Baixando ${app!.title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={modelDl[app!.name].pct}>
                    <span>
                      Arquivo {modelDl[app!.name].index} de {modelDl[app!.name].count} · {modelDl[app!.name].pct}%
                    </span>
                    <i style={{ width: `${modelDl[app!.name].pct}%` }} />
                    <button className="btn small" onClick={() => window.api.cancelDownload(app!.name)}>
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button className="btn small primary" onClick={() => window.api.download(app!.name).catch(err => setError(message(err)))}>
                    <Icon size={15}>{icons.download}</Icon>
                    Baixar tudo
                  </button>
                )}
              </div>
            )}

            {app!.controls
              .filter(c => c.kind === 'image')
              .map(c => (
                <div className="field" key={c.id}>
                  <span>{c.label}</span>
                  {appImages[c.id] ? (
                    <div className="start-img">
                      <img src={appImages[c.id].url} alt={c.label} />
                      <label className="btn small file">
                        Trocar
                        <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => pickAppImage(c.id, e.target.files?.[0])} />
                      </label>
                    </div>
                  ) : (
                    <label className="btn small file">
                      <Icon size={15}>{icons.image}</Icon>
                      Escolher imagem
                      <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => pickAppImage(c.id, e.target.files?.[0])} />
                    </label>
                  )}
                </div>
              ))}

            {appHas('format') && (
              <fieldset className="field">
                <legend>Formato</legend>
                <div className="formats">
                  {FORMATS.map(f => (
                    <button key={f.key} aria-pressed={appFormat === f.key} onClick={() => setAppFormat(f.key)} title={f.label}>
                      <i style={{ width: f.w, height: f.h }} />
                      {f.key}
                    </button>
                  ))}
                </div>
                <small>Mantém a quantidade de pixels do fluxo; muda só a proporção.</small>
              </fieldset>
            )}

            {appHas('duration') && (
              <label className="field">
                <span>
                  Duração <output>{appSeconds}s</output>
                </span>
                <input type="range" min={1} max={10} value={appSeconds} onChange={e => setAppSeconds(Number(e.target.value))} style={fill(appSeconds, 1, 10)} />
                <small>Mais segundos levam bem mais tempo para gerar.</small>
              </label>
            )}

            {appHas('negative') && (
              <label className="field">
                <span>Evitar</span>
                <textarea value={negative} onChange={e => setNegative(e.target.value)} rows={3} maxLength={5000} />
              </label>
            )}

            {appHas('seed') && (
              <div className="field">
                <span>Seed</span>
                <div className="with-action">
                  <input type="text" inputMode="numeric" value={seed} onChange={e => setSeed(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="Aleatória" aria-label="Seed" />
                  <button className="btn icon" onClick={() => setSeed(String(Math.floor(Math.random() * 2 ** 32)))} title="Sortear seed" aria-label="Sortear seed">
                    <Icon>{icons.dice}</Icon>
                  </button>
                </div>
                <small>O mesmo número repete o mesmo resultado.</small>
              </div>
            )}
          </>
        ) : isVideo ? (
          <>
            <div className="field">
              <span>Modelo</span>
              <label className="model-card">
                <img src={`frames://template/${VIDEO_TEMPLATE}-1.webp`} alt="" />
                <span>
                  <b>Wan 2.2 5B</b>
                  <small>Vídeo · texto e imagem para vídeo</small>
                </span>
                <Icon size={14}>{icons.caret}</Icon>
                <select value={VIDEO_TEMPLATE} onChange={e => openApp(e.target.value)} disabled={!boot} aria-label="Modelo de vídeo">
                  <option value={VIDEO_TEMPLATE}>Wan 2.2 5B · texto e imagem para vídeo</option>
                  {VIDEO_APPS.map(v => (
                    <option key={v.name} value={v.name}>{v.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <fieldset className="field">
              <legend>Formato</legend>
              <div className="formats three">
                {VIDEO_FORMATS.map(f => (
                  <button key={f.key} aria-pressed={vFormat === f.key} onClick={() => setVFormat(f.key)} title={f.label}>
                    <i style={{ width: f.w, height: f.h }} />
                    {f.key}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="field">
              <legend>
                Qualidade <output>{VIDEO_SIZES[vFormat][vQuality].join(' × ')}</output>
              </legend>
              <div className="tabs slide wide" style={{ '--i': vQuality === 'draft' ? 0 : 1, '--n': 2 } as CSSProperties}>
                <button aria-pressed={vQuality === 'draft'} onClick={() => setVQuality('draft')}>Rascunho</button>
                <button aria-pressed={vQuality === 'full'} onClick={() => setVQuality('full')}>Padrão</button>
              </div>
              <small>Padrão é 720p, o tamanho nativo do modelo, e demora bem mais.</small>
              {vQuality === 'full' && !!boot && boot.vramGb > 0 && boot.vramGb < 12 && (
                <small className="warn">Sua placa tem {boot.vramGb} GB: o 720p pode não caber. Prefira Rascunho ou menos segundos.</small>
              )}
            </fieldset>

            <fieldset className="field">
              <legend>
                Duração <output>{vSeconds}s</output>
              </legend>
              <div className="tabs slide wide" style={{ '--i': vSeconds - 2, '--n': 4 } as CSSProperties}>
                {[2, 3, 4, 5].map(s => (
                  <button key={s} aria-pressed={vSeconds === s} onClick={() => setVSeconds(s)}>
                    {s}s
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="field">
              <span>
                Passos <output>{vSteps}</output>
              </span>
              <input type="range" min={10} max={40} value={vSteps} onChange={e => setVSteps(Number(e.target.value))} style={fill(vSteps, 10, 40)} />
              <small>Mais passos, mais detalhe e mais tempo.</small>
            </label>

            <div className="field">
              <span>Imagem inicial</span>
              {startImage ? (
                <div className="start-img">
                  <img src={startImage.url} alt="Imagem inicial do vídeo" />
                  <button className="btn small" onClick={clearStart}>Remover</button>
                </div>
              ) : (
                <label className="btn small file">
                  <Icon size={15}>{icons.image}</Icon>
                  Escolher imagem
                  <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => pickStart(e.target.files?.[0])} />
                </label>
              )}
              <small>Opcional. Vira o primeiro quadro do vídeo.</small>
            </div>

            <label className="field">
              <span>Evitar</span>
              <textarea value={negative} onChange={e => setNegative(e.target.value)} placeholder="Vazio usa o padrão do modelo" rows={3} maxLength={5000} />
            </label>
          </>
        ) : (
          <>
        <div className="tabs slide wide" role="group" aria-label="Nível dos ajustes" style={{ '--i': level === 'basic' ? 0 : 1, '--n': 2 } as CSSProperties}>
          <button aria-pressed={level === 'basic'} onClick={() => setLevel('basic')}>Básico</button>
          <button aria-pressed={level === 'advanced'} onClick={() => setLevel('advanced')}>Avançado</button>
        </div>

        {level === 'basic' ? (
          <>
            <div className="field">
              <span>Modelo</span>
              <label className="model-card">
                <img src={thumbFor(model)} alt="" />
                <span>
                  <b>{tpl ? tpl.title : model && !tplName ? modelName(model) : 'Nenhum modelo'}</b>
                  <small>{tpl ? `${gbs(tpl.size)} · ${tpl.missing ? 'falta baixar' : 'instalado'}` : 'Imagem · instalado'}</small>
                </span>
                <Icon size={14}>{icons.caret}</Icon>
                {/* A lista nativa abre por cima do card: acessível pelo teclado e pelo leitor de tela. */}
                <select value={model} onChange={e => setModel(e.target.value)} disabled={!boot} aria-label="Modelo">
                  {!model && <option value="">Escolha um modelo</option>}
                  <optgroup label="No computador">
                    {imageModels
                      .filter(t => !t.missing)
                      .map(t => (
                        <option key={t.name} value={TPL + t.name}>{t.title}</option>
                      ))}
                    {boot?.models.map(m => (
                      <option key={m} value={m}>{modelName(m)}</option>
                    ))}
                  </optgroup>
                  {imageModels.some(t => t.missing) && (
                    <optgroup label="Para baixar">
                      {imageModels
                        .filter(t => t.missing)
                        .map(t => (
                          <option key={t.name} value={TPL + t.name}>
                            {t.title} · {gbs(t.size)}
                            {fitOf(t.size) ? ` · ${fitOf(t.size)!.text.split(':')[0]}` : ''}
                          </option>
                        ))}
                    </optgroup>
                  )}
                </select>
              </label>
              {tpl && fitOf(tpl.size) && <small className={fitOf(tpl.size)!.level === 'ok' ? undefined : 'warn'}>{fitOf(tpl.size)!.text}.</small>}
              {tpl?.note && <small>{tpl.note}.</small>}
              {tpl && tpl.missing > 0 &&
                (tplName && tplName in modelDl ? (
                  <div className="dl" role="progressbar" aria-label={`Baixando ${tpl.title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={modelDl[tplName].pct}>
                    <span>
                      Arquivo {modelDl[tplName].index} de {modelDl[tplName].count} · {modelDl[tplName].pct}%
                    </span>
                    <i style={{ width: `${modelDl[tplName].pct}%` }} />
                    <button className="btn small" onClick={() => window.api.cancelDownload(tplName)}>Cancelar</button>
                  </div>
                ) : (
                  <button className="btn small" onClick={() => tplName && window.api.download(tplName, true).catch(err => setError(message(err)))}>
                    <Icon size={15}>{icons.download}</Icon>
                    Baixar {gbs(tpl.size)}
                  </button>
                ))}
            </div>

            <fieldset className="field">
              <legend>Formato</legend>
              <div className="formats">
                {FORMATS.map(f => (
                  <button key={f.key} aria-pressed={format === f.key} onClick={() => setFormat(f.key)} title={f.label}>
                    <i style={{ width: f.w, height: f.h }} />
                    {f.key}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="field">
              <legend>
                Qualidade <output>{outW} × {outH}</output>
              </legend>
              <div className="tabs slide wide" style={{ '--i': quality === 'draft' ? 0 : 1, '--n': 2 } as CSSProperties}>
                <button aria-pressed={quality === 'draft'} onClick={() => setQuality('draft')}>Rascunho</button>
                <button aria-pressed={quality === 'full'} onClick={() => setQuality('full')}>Padrão</button>
              </div>
              <small>Rascunho usa cerca de metade dos pixels: mais rápido e cabe em placas menores.</small>
              {quality === 'full' && !!boot && boot.vramGb > 0 && boot.vramGb <= 6 && (
                <small className="warn">Sua placa tem {boot.vramGb} GB: no Padrão pode ficar lento ou faltar memória. Prefira Rascunho.</small>
              )}
            </fieldset>

            {!tplName && (
              <label className="field">
                <span>
                  Passos <output>{steps}</output>
                </span>
                <input type="range" min={10} max={50} value={steps} onChange={e => setSteps(Number(e.target.value))} style={fill(steps, 10, 50)} />
                <small>Mais passos, mais detalhe e mais tempo.</small>
              </label>
            )}

            <fieldset className="field">
              <legend>
                Quantidade <output>{batch}</output>
              </legend>
              <div className="tabs slide wide" style={{ '--i': batch - 1, '--n': 4 } as CSSProperties}>
                {[1, 2, 3, 4].map(n => (
                  <button key={n} aria-pressed={batch === n} onClick={() => setBatch(n)}>
                    {n}
                  </button>
                ))}
              </div>
            </fieldset>

            {takesImage && (
              <div className="field">
                <span>Imagem de entrada</span>
                {inImage ? (
                  <>
                    <div className="start-img">
                      <img src={inImage.url} alt="Imagem de entrada" />
                      <button className="btn small" onClick={clearIn}>Remover</button>
                    </div>
                    <span className="sub">
                      Força <output>{Math.round(strength * 100)}%</output>
                    </span>
                    <input type="range" min={5} max={100} value={Math.round(strength * 100)} onChange={e => setStrength(Number(e.target.value) / 100)} style={fill(strength * 100, 5, 100)} aria-label="Força da mudança" />
                    <small>Baixa mantém a imagem; alta muda quase tudo.</small>
                  </>
                ) : (
                  <>
                    <label className="btn small file">
                      <Icon size={15}>{icons.image}</Icon>
                      Escolher imagem
                      <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => pickIn(e.target.files?.[0])} />
                    </label>
                    <small>Opcional. O modelo parte dela em vez de partir do zero.</small>
                  </>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            {tplName ? (
              <p className="muted">Passos, CFG e amostrador vêm do fluxo deste modelo. Para mexer neles, abra o fluxo na aba Fluxo.</p>
            ) : (
              <label className="field">
                <span>
                  Fidelidade ao texto (CFG) <output>{cfg.toFixed(1).replace('.', ',')}</output>
                </span>
                <input type="range" min={1} max={15} step={0.5} value={cfg} onChange={e => setCfg(Number(e.target.value))} style={fill(cfg, 1, 15)} />
                <small>Alto segue o texto à risca; baixo dá mais liberdade ao modelo.</small>
              </label>
            )}

            <div className="field">
              <span>Seed</span>
              <div className="with-action">
                <input type="text" inputMode="numeric" value={seed} onChange={e => setSeed(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="Aleatória" aria-label="Seed" />
                <button className="btn icon" onClick={() => setSeed(String(Math.floor(Math.random() * 2 ** 32)))} title="Sortear seed" aria-label="Sortear seed">
                  <Icon>{icons.dice}</Icon>
                </button>
              </div>
              <small>O mesmo número repete a mesma imagem.</small>
            </div>

            {!tplName && (
              <>
                <label className="field">
                  <span>Amostrador</span>
                  <select value={sampler} onChange={e => setSampler(e.target.value)}>
                    {boot?.samplers.map(s => (
                      <option key={s} value={s}>{SAMPLER_NAMES[s] ?? s}</option>
                    ))}
                  </select>
                  <small>O método que transforma ruído em imagem. Equilibrado serve para quase tudo.</small>
                </label>

                <div className="field">
                  <span>LoRA</span>
                  {boot?.loras.length ? (
                    <>
                      <select value={lora} onChange={e => setLora(e.target.value)} aria-label="LoRA">
                        <option value="">Nenhum</option>
                        {boot.loras.map(l => (
                          <option key={l} value={l}>{modelName(l)}</option>
                        ))}
                      </select>
                      {lora && (
                        <>
                          <span className="sub">
                            Força <output>{loraStrength.toFixed(2).replace('.', ',')}</output>
                          </span>
                          <input type="range" min={0} max={2} step={0.05} value={loraStrength} onChange={e => setLoraStrength(Number(e.target.value))} style={fill(loraStrength, 0, 2)} aria-label="Força do LoRA" />
                        </>
                      )}
                    </>
                  ) : (
                    <div className="inline-empty">
                      <small>Nenhum LoRA instalado.</small>
                      <button className="btn small" onClick={() => window.api.openModelsFolder('loras')}>
                        <Icon size={15}>{icons.folder}</Icon>
                        Abrir pasta
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

            <label className="field">
              <span>Evitar</span>
              <textarea value={negative} onChange={e => setNegative(e.target.value)} placeholder="blurry, low quality" rows={3} maxLength={5000} />
            </label>
          </>
        )}
          </>
        )}
      </aside>
  )

  const nav = (key: View, label: string, icon: PhosphorIcon, onClick = () => go(key), active = view === key) => (
    <button className="nav-item" aria-current={active ? 'page' : undefined} onClick={onClick} aria-label={label} title={label}>
      <Icon>{icon}</Icon>
      <span className="nav-label">{label}</span>
    </button>
  )

  const gallery = (list: Entry[], empty: string) =>
    list.length ? (
      <ul className="tiles">
        {list.map(e => (
          <li key={e.file}>
            <button onClick={() => open(e)}>
              <Thumb e={e} style={{ aspectRatio: `${e.width} / ${e.height}` }} />
              <span>{e.prompt}</span>
              <small>
                {e.factor ? `ampliada ${e.factor}x · ` : ''}{e.width}×{e.height}{e.steps ? ` · ${e.steps} passos` : ''} · seed {e.seed} · {e.seconds}s
              </small>
            </button>
          </li>
        ))}
      </ul>
    ) : (
      <div className="empty">
        <Galaxy />
        <p>{empty}</p>
      </div>
    )

  return (
    <div className="app" data-view={view} data-panel={panelBeside || undefined}>
      {(view === 'image' || view === 'video') && boot && !videoGate && (
        // Primeira parada do Tab: vai direto ao campo de texto sem passar pela lateral.
        <button className="skip" onClick={() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus()}>
          Pular para o campo de texto
        </button>
      )}
      <aside className="side">
        <div className="brand">
          {/* Marca oficial (brand/frames-mark.svg). */}
          <svg width="28" height="28" viewBox="0 0 64 64" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="frames-rim" x1="8" y1="22" x2="42" y2="56" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#ffb47a" />
                <stop offset="0.55" stopColor="#ff6a1a" />
                <stop offset="1" stopColor="#e0480a" />
              </linearGradient>
            </defs>
            <rect x="23" y="7" width="34" height="34" rx="8.5" stroke="#fff" strokeOpacity=".26" strokeWidth="3.5" />
            <rect x="15.5" y="14.5" width="34" height="34" rx="8.5" fill="#0e0e11" stroke="#fff" strokeOpacity=".6" strokeWidth="3.5" />
            <rect x="8" y="22" width="34" height="34" rx="8.5" fill="#0e0e11" stroke="url(#frames-rim)" strokeWidth="4.5" />
          </svg>
          <span className="brand-name">Frames</span>
        </div>
        <nav aria-label="Seções">
          {nav(
            'image',
            'Início',
            icons.home,
            () => {
              setAway(null)
              closePhoto()
              transition(() => setShown({ image: null, video: null }))
              closeApp()
              go('image')
            },
            homeActive,
          )}
          {nav('templates', 'Fluxos prontos', icons.grid)}
          {nav('history', 'Histórico', icons.history)}
          {nav('favorites', 'Favoritos', icons.star)}
          {nav('models', 'Modelos', icons.models)}
          {nav('extensions', 'Extensões', icons.puzzle)}
          {nav('settings', 'Ajustes', icons.settings)}
        </nav>

        {favorites.length > 0 && (
          <section className="side-list" aria-label="Favoritos recentes">
            {/* Rótulo, não título: o título da tela vem primeiro para quem navega pelos títulos. */}
            <p className="side-list-title" aria-hidden="true">
              Favoritos
            </p>
            {favorites.slice(0, 4).map((e, i) => (
              <button key={e.file} onClick={() => open(e)} title={e.prompt} aria-label={favNames[i]}>
                <Thumb e={e} />
                <span>{e.prompt}</span>
              </button>
            ))}
          </section>
        )}

        {status && (
          <div className="disk">
            <span>Espaço livre em {status.disk}</span>
            <strong>{status.diskFreeGb} GB</strong>
          </div>
        )}
      </aside>

      <header className="top">
        <div className="tabs slide" role="group" aria-label="Modo" style={{ '--i': tabIndex, '--n': 3 } as CSSProperties} data-none={tabIndex < 0 || undefined}>
          {(['image', 'video', 'flow'] as const).map(key => (
            <button key={key} aria-pressed={view === key} onClick={() => go(key)} disabled={key === 'flow' && !boot}>
              <Icon>{icons[key]}</Icon>
              {{ image: 'Imagem', video: 'Vídeo', flow: 'Fluxo' }[key]}
            </button>
          ))}
        </div>
        {update && (
          // Atualização: baixa sozinha; pronta, instala ao fechar ou agora, com um clique.
          update.state === 'ready' ? (
            <button className="btn small update" onClick={() => window.api.updateInstall().catch(err => setError(message(err)))}>
              <Icon size={15}>{icons.download}</Icon>
              Reiniciar e atualizar para {update.version}
            </button>
          ) : (
            <span className="update-note" role="status">
              Baixando a versão {update.version} · {update.percent ?? 0}%
            </span>
          )
        )}
        <button className="reading" popoverTarget="queue" data-on={queued > 0 || undefined}>
          <Icon>{icons.queue}</Icon>
          Fila <b>{queued}</b>
        </button>
        {/* Fila das abas Imagem e Vídeo: clicar num pedido leva a ele; a da aba Fluxo tem o painel dela. */}
        <section className="queue-pop" id="queue" popover="auto" aria-label="Fila de gerações">
          {runs.length > 0 && (
            <ol>
              {runs.map(r => {
                const st = runState(runs, r, status?.engine ?? 'on', status?.flow ?? 0)
                return (
                  <li key={r.id} data-on={!!r.started || undefined}>
                    <button
                      className="queue-item"
                      title={r.label}
                      onClick={e => {
                        e.currentTarget.closest<HTMLElement>('[popover]')!.hidePopover()
                        setAway(null)
                        if (view !== r.view) go(r.view)
                      }}
                    >
                      <span className="queue-thumb">{r.preview ? <img src={r.preview} alt="" /> : <Icon>{icons[r.view]}</Icon>}</span>
                      <span className="queue-name">{r.label}</span>
                      <span className="queue-state">{r.progress ? `${st.title} passos` : st.title}</span>
                    </button>
                    <button className="btn small" onClick={() => window.api.cancel(r.id)} aria-label={`Cancelar: ${r.label}`}>
                      Cancelar
                    </button>
                  </li>
                )
              })}
            </ol>
          )}
          {!!status?.flow && (
            <button
              className="link"
              onClick={e => {
                e.currentTarget.closest<HTMLElement>('[popover]')!.hidePopover()
                go('flow')
              }}
            >
              {count(status.flow, 'execução', 'execuções')} na aba Fluxo: abrir
            </button>
          )}
          {!queued && <p>Nada na fila. Clique em Gerar quantas vezes quiser: um pedido roda e os outros esperam a vez aqui.</p>}
        </section>
      </header>

      <main className="work">
        {bootError ? (
          <div className="notice">
            <h1>O motor não ligou</h1>
            <p className="detail">{bootError}</p>
            <div className="notice-actions">
              <button className="btn" onClick={() => start()}>Tentar de novo</button>
              {diagButton}
            </div>
            <p className="muted">O diagnóstico vai para a área de transferência, sem a sua pasta nem o seu nome. Cole numa mensagem para quem te passou o Frames.</p>
          </div>
        ) : preflight.length ? (
          <div className="notice">
            <h1>{preflight.some(p => p.kind === 'disk') ? 'Falta espaço para instalar' : 'Sua placa de vídeo não tem suporte'}</h1>
            {preflight.map(p => (
              <p key={p.kind} className="detail">
                {p.text}
              </p>
            ))}
            {preflight.some(p => p.kind === 'disk') ? (
              <button className="btn" onClick={() => start()}>Tentar de novo</button>
            ) : (
              <button className="btn" onClick={() => start(true)}>Instalar mesmo assim</button>
            )}
          </div>
        ) : !boot ? (
          <div className="notice art">
            <Galaxy />
            <h1>{phase === 'installing' ? 'Instalando o motor' : 'Ligando o motor'}</h1>
            <p>{phase === 'installing' ? 'Só na primeira vez. São alguns GB de download.' : 'Leva alguns segundos.'}</p>
            {phase === 'installing' && step && (
              <div className="install-step">
                <b>
                  Passo {step.n} de {step.total} · {step.label}
                </b>
                <div className="bar" role="progressbar" aria-label="Instalação" aria-valuemin={0} aria-valuemax={step.total} aria-valuenow={step.n - 1}>
                  <i style={{ width: `${((step.n - 1) / step.total) * 100}%` }} />
                </div>
              </div>
            )}
            <p className="log">{log}</p>
          </div>
        ) : view === 'flow' ? (
          <FlowEditor
            models={boot.models}
            incoming={incoming}
            onIncomingDone={clearIncoming}
            onSaved={addSaved}
            onNeedExtension={needExtension}
          />
        ) : view === 'templates' ? (
          <Templates boot={boot} onUse={openApp} onNodes={openTemplate} onExtension={needExtension} />
        ) : videoGate ? (
          <div className="notice art">
            <Galaxy />
            {!videoStatus ? (
              <h1>Verificando o modelo de vídeo</h1>
            ) : !videoStatus.available ? (
              <>
                <h1>Vídeo indisponível</h1>
                <p>O fluxo de vídeo não veio com o motor instalado.</p>
              </>
            ) : (
              <>
                <h1>Baixe o modelo de vídeo</h1>
                <p>
                  O Frames gera vídeo com o Wan 2.2 5B: texto para vídeo e imagem para vídeo, no seu computador. É um download único de {gbs(videoStatus.size)}.
                </p>
                {videoDl ? (
                  <div className="dl" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={videoDl.pct}>
                    <span>
                      Baixando arquivo {videoDl.index} de {videoDl.count} · {videoDl.pct}%
                    </span>
                    <i style={{ width: `${videoDl.pct}%` }} />
                    <button className="btn small" onClick={() => window.api.cancelDownload(VIDEO_TEMPLATE)}>Cancelar</button>
                  </div>
                ) : (
                  <button className="btn primary" onClick={() => window.api.download(VIDEO_TEMPLATE).catch(err => setError(message(err)))}>
                    Baixar Wan 2.2 5B
                  </button>
                )}
                <p className="log">Arquivos que faltam: {videoStatus.missing.join(', ')}</p>
              </>
            )}
          </div>
        ) : view === 'history' ? (
          <section className="page">
            <header>
              <h1>Histórico</h1>
              <span>{count(history.length, 'imagem', 'imagens')}</span>
            </header>
            {gallery(history, 'Nada gerado ainda. As imagens que você criar aparecem aqui.')}
          </section>
        ) : view === 'favorites' ? (
          <section className="page">
            <header>
              <h1>Favoritos</h1>
              <span>{count(favorites.length, 'imagem', 'imagens')}</span>
            </header>
            {gallery(favorites, 'Marque uma imagem com a estrela e ela fica guardada aqui.')}
          </section>
        ) : view === 'extensions' ? (
          <Extensions boot={boot} onBoot={setBoot} focus={extFocus} onFocusDone={() => setExtFocus(null)} />
        ) : view === 'settings' ? (
          <section className="page settings">
            <header>
              <h1>Ajustes</h1>
              <span>
                {boot.gpu} · {boot.vramGb} GB na placa · {boot.ramGb} GB no PC
              </span>
            </header>
            <h2>Memória da placa de vídeo</h2>
            <div className="modes" role="radiogroup" aria-label="Modo de memória">
              {MEMORY_MODES.map(m => (
                <button key={m.key} role="radio" aria-checked={boot.memory.setting === m.key} onClick={() => changeMemory(m.key)} disabled={memoryBusy || busy}>
                  <b>{m.label}</b>
                  <small>{m.text}</small>
                </button>
              ))}
            </div>
            <p className="muted" role="status">
              {memoryBusy
                ? 'Ligando o motor de novo no modo escolhido…'
                : `Em uso agora: ${boot.memory.mode === 'economy' ? 'Economia' : 'Máxima qualidade'}${boot.memory.setting === 'auto' ? `, escolhido pela placa de ${boot.vramGb} GB` : ''}.`}
            </p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <h2>Algo deu errado?</h2>
            <p className="muted">Copia versões, placa, disco e os últimos erros, sem a sua pasta nem o seu nome. Nada é enviado: você cola onde quiser.</p>
            {diagButton}
          </section>
        ) : view === 'models' ? (
          <Models
            boot={boot}
            imageModels={imageModels}
            videoStatus={videoStatus}
            current={model}
            onBoot={setBoot}
            onRemoved={f => {
              // Era o modelo em uso: a aba Imagem passa para o próximo disponível.
              if (model === f.name || model === f.use) setModel('')
            }}
            onUse={use => {
              setModel(use)
              closeApp()
              go('image')
            }}
          />
        ) : (
          <>
            <h1 className="sr-only">{isVideo ? 'Vídeo' : 'Imagem'}</h1>
            {/* O leitor de tela ouve só o começo, cada quarto do caminho e o fim (o palco muda a cada passo e a cada segundo). */}
            <p className="sr-only" role="status">
              {live ? (live.progress ? `Gerando: ${Math.floor((live.progress.done / live.progress.total) * 4) * 25}%` : live.started ? 'Gerando' : liveState!.title) : announce}
            </p>
            <section className="stage" data-busy={!!live || undefined}>
              {live ? (
                <div className="running">
                  {!live.preview && <Galaxy />}
                  {live.preview && <img className="preview" src={live.preview} alt="Prévia da geração" />}
                  <div className="running-info">
                    <p className="count">
                      {live.progress ? (
                        <>
                          <b key={live.progress.done}>{live.progress.done}</b>
                          <span> / {live.progress.total}</span>
                        </>
                      ) : (
                        <span className="loading">{liveState!.title}</span>
                      )}
                    </p>
                    <p>
                      {[liveState!.detail, live.started && `${Math.max(0, Math.round((now - live.started) / 1000))}s`].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {!live.tool && (
                    <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={live.progress?.total ?? 1} aria-valuenow={live.progress?.done ?? 0}>
                      <i style={{ width: `${live.progress ? (live.progress.done / live.progress.total) * 100 : 0}%` }} />
                    </div>
                  )}
                </div>
              ) : photo && !isVideo ? (
                <figure className="result" key={photo.url}>
                  <img src={photo.url} alt={photo.name} />
                  <figcaption>
                    <p className="caption-prompt">{photo.name}</p>
                    <span className="caption-meta">
                      Sua foto · {photo.width}×{photo.height}
                    </span>
                    {upscaleButton(photo)}
                    <button className="btn small" onClick={closePhoto}>
                      Fechar foto
                    </button>
                  </figcaption>
                </figure>
              ) : current ? (
                <figure className="result" key={current.file}>
                  {current.kind === 'video' ? (
                    <video src={src(current)} controls autoPlay loop muted playsInline aria-label={current.prompt} />
                  ) : current.tool && current.startImage && comparing ? (
                    <Compare before={inputSrc(current.startImage)} after={src(current)} width={current.width} height={current.height} alt={current.prompt} />
                  ) : (
                    <img src={src(current)} alt={current.prompt} />
                  )}
                  <figcaption>
                    {/* De onde veio: o texto e o modelo que fizeram esta imagem (o painel ao lado é a próxima geração). */}
                    {current.prompt && (
                      <p className="caption-prompt" title={current.prompt}>
                        {current.prompt}
                      </p>
                    )}
                    <span className="caption-meta">
                      {current.model && `${modelLabel(current.model)} · `}
                      {current.factor && `ampliada ${current.factor}x · `}
                      {current.width}×{current.height}
                      {current.kind === 'video' && current.duration ? ` · ${current.duration}s de vídeo` : ''}
                      {current.steps ? ` · ${current.steps} passos` : ''} · seed {current.seed} · {current.seconds}s
                    </span>
                    {confirmTrash ? (
                      <span className="confirm" role="group" aria-label="Confirmar exclusão">
                        Mandar para a Lixeira? Dá para recuperar de lá.
                        <button className="btn small" onClick={() => setConfirmTrash(false)} autoFocus>
                          Cancelar
                        </button>
                        <button className="btn small primary" onClick={() => trash(current)}>
                          Excluir
                        </button>
                      </span>
                    ) : (
                      <>
                        {current.tool && current.startImage && (
                          <button className="btn small" aria-pressed={comparing} onClick={() => setComparing(c => !c)}>
                            <Icon size={15}>{icons.compare}</Icon>
                            Comparar
                          </button>
                        )}
                        {!current.tool && (
                          <button className="btn small" onClick={() => generate(current)} disabled={!current.params} title={current.params ? 'Gera de novo com tudo igual e seed nova' : 'Resultado antigo: sem configurações guardadas'}>
                            <Icon size={15}>{icons.dice}</Icon>
                            Variação
                          </button>
                        )}
                        <button className="btn small" aria-pressed={!!current.fav} onClick={() => toggleFav(current)}>
                          <Icon size={15} weight={current.fav ? 'fill' : 'duotone'}>
                            {icons.star}
                          </Icon>
                          {current.fav ? 'Favorita' : 'Favoritar'}
                        </button>
                        {!current.tool && (
                          <button className="btn small" onClick={() => useSettings(current)} title="Devolve ao painel tudo o que fez este resultado">
                            <Icon size={15}>{icons.seed}</Icon>
                            Usar configurações
                          </button>
                        )}
                        {current.kind !== 'video' && current.width > 0 && upscaleButton(current)}
                        <button className="btn small icon-only" popoverTarget="result-more" aria-label="Mais ações" title="Mais ações">
                          <Icon size={15}>{icons.more}</Icon>
                        </button>
                        {/* Menu nativo (popover): fecha com Esc ou clique fora; cada item fecha o menu ao agir. */}
                        <div className="menu" id="result-more" popover="auto">
                          {[
                            { label: 'Abrir no Fluxo', icon: icons.flow, act: () => openInFlow(current) },
                            current.kind !== 'video' && { label: copied ? 'Imagem copiada' : 'Copiar imagem', icon: copied ? icons.check : icons.copy, act: () => copy(current.file) },
                            { label: 'Mostrar na pasta', icon: icons.folder, act: () => window.api.reveal(current.file) },
                            { label: 'Excluir', icon: icons.trash, act: () => (setError(''), setConfirmTrash(true)), danger: true },
                          ]
                            .filter(i => !!i)
                            .map(i => (
                              <button
                                key={i.label}
                                className={i.danger ? 'danger' : undefined}
                                onClick={e => {
                                  ;(e.currentTarget.parentElement as HTMLElement).hidePopover()
                                  i.act()
                                }}
                              >
                                <Icon size={15}>{i.icon}</Icon>
                                {i.label}
                              </button>
                            ))}
                        </div>
                      </>
                    )}
                  </figcaption>
                </figure>
              ) : appActive ? (
                <div className="hero cover">
                  {app!.thumb && <img src={app!.thumb} alt="" />}
                  <h2>{app!.title}</h2>
                  {app!.summary && <p>{app!.summary}</p>}
                </div>
              ) : (
                <div className="hero">
                  {VITRINE.map((img, i) => (
                    <img key={img} src={img} alt="" className="slide" style={{ '--i': i, '--n': VITRINE.length } as CSSProperties} />
                  ))}
                  <h2>{isVideo ? 'Crie vídeos com IA, no seu computador.' : 'Crie imagens com IA, no seu computador.'}</h2>
                  <p>{isVideo ? 'Descreva a cena e o movimento. Uma imagem inicial no painel vira o primeiro quadro.' : 'Simples para começar. Para montar seu próprio fluxo de nós, use a aba Fluxo.'}</p>
                </div>
              )}
              {error && (
                // Cancelar foi escolha do usuário: aviso neutro, não erro.
                <p className={error === CANCELED ? 'error neutral' : 'error'} role={error === CANCELED ? 'status' : 'alert'}>
                  {error === CANCELED ? 'Cancelado.' : error}
                </p>
              )}
            </section>

            <div className="composer">
              <textarea
                value={prompt}
                onChange={e => setPrompt(e.target.value)}
                onKeyDown={onPromptKey}
                placeholder={isVideo ? 'Describe the scene and camera motion in English: a fox running through snow, slow tracking shot' : 'Describe the image in English: a lighthouse on a cliff at sunset'}
                aria-label="Descrição do que gerar"
                rows={2}
                maxLength={5000}
              />
              <div className="composer-row">
                <span className="hint">
                  {appActive && !appHas('text')
                    ? 'Este fluxo não usa texto: escolha a imagem no painel e gere'
                    : chosenStyle
                    ? `Estilo ${chosenStyle.key} acrescenta: ${chosenStyle.add}`
                    : appActive || (!isVideo && tplName)
                      ? 'Ctrl + Enter gera'
                      : 'Escreva em inglês: este modelo não entende português · Ctrl + Enter'}
                </span>
                {live && (
                  <button className="btn" onClick={() => window.api.cancel(live.id)}>
                    <Icon weight="fill">{icons.stop}</Icon>
                    Cancelar
                  </button>
                )}
                <button className="btn primary" onClick={() => generate()} disabled={!canGenerate}>
                  <Icon weight="fill">{icons.play}</Icon>
                  {runs.length ? `Gerar · ${runs.length} na fila` : 'Gerar'}
                </button>
              </div>
            </div>

            {narrow && panel}

            <section className="starts">
              <header>
                <h2>Comece em segundos</h2>
                <span>Escolha um estilo. Com o campo vazio, ele traz um exemplo pronto.</span>
                {!isVideo && (
                  <label className="btn small file">
                    <Icon size={15}>{icons.image}</Icon>
                    Ampliar uma foto sua
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      hidden
                      onChange={e => {
                        openPhoto(e.target.files?.[0])
                        e.target.value = '' // a mesma foto pode ser aberta de novo
                      }}
                    />
                  </label>
                )}
              </header>
              <div className="cards" role="group" aria-label="Estilo">
                {STYLES.map(s => (
                  <button key={s.key} className="card" aria-pressed={style === s.key} onClick={() => pickStyle(s.key)}>
                    <img src={s.img} alt="" />
                    <span>
                      <b>
                        {style === s.key && <Icon size={14} weight="bold">{icons.check}</Icon>}
                        {s.key}
                      </b>
                      <small>{s.hint}</small>
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {history.length > 0 && (
              <section className="recent">
                <header>
                  <h2>Recentes</h2>
                  <button className="link" onClick={() => go('history')}>Ver tudo</button>
                </header>
                <ul className="grid">
                  {history.slice(0, 8).map((e, i) => (
                    <li key={e.file}>
                      <button aria-pressed={current?.file === e.file} onClick={() => transition(() => open(e))} title={e.prompt} aria-label={recentNames[i]}>
                        <Thumb e={e} />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>

      {!narrow && panel}

      <footer className="foot">
        {boot ? (
          <>
            <span className="ready" data-engine={status?.engine ?? 'on'} title={status?.engine === 'asleep' ? 'Parado há alguns minutos, o motor liberou a memória do PC e da placa. Ele volta sozinho quando você gerar.' : undefined}>
              <i className="dot" />
              {{ on: 'GPU pronta', waking: 'Acordando o motor', asleep: 'Motor dormindo, memória livre' }[status?.engine ?? 'on']}
            </span>
            <span>{boot.gpu}</span>
            {status?.engine === 'on' && (
              <span>
                VRAM {gb(status.vramUsedGb)} / {boot.vramGb} GB
              </span>
            )}
            {boot.extensions.off.length + boot.extensions.refused.length > 0 && (
              <button className="link" onClick={() => go('extensions')}>
                O motor ligou sem uma extensão: ver o motivo
              </button>
            )}
            <span className="push">Concluídas: {history.length}</span>
            <span>Frames {boot.version}</span>
          </>
        ) : (
          !bootError && <span>{preflight.length ? 'Instalação parada' : phase === 'installing' ? 'Instalando o motor' : 'Ligando o motor'}</span>
        )}
      </footer>
    </div>
  )
}

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import {
  CaretDown,
  Check,
  CheckSquare,
  Copy,
  DiceFive,
  DotsThree,
  DownloadSimple,
  FilmStrip,
  FolderSimple,
  Graph,
  Hash,
  Image as ImageIcon,
  Images,
  PersonSimpleRun,
  PencilSimple,
  Play,
  Scissors,
  SelectionBackground,
  TextAa,
  Eye,
  Queue,
  Square,
  SquareHalf,
  Star,
  Stop,
  Trash,
  X,
  type Icon as PhosphorIcon,
  type IconWeight,
  Sparkle,
  SlidersHorizontal,
  ArrowRight,
  Plus,
  WarningCircle,
  LinkIcon,
} from '@phosphor-icons/react'
import analogico from './assets/styles/analogico.jpg'
import anime from './assets/styles/anime.jpg'
import cinema from './assets/styles/cinema.jpg'
import editorial from './assets/styles/editorial.jpg'
import mono from './assets/styles/mono.jpg'
import produto from './assets/styles/produto.jpg'
import { FlowEditor } from './flow/FlowEditor'
import { Carousel } from './Carousel'
import { Director } from './Director'
import { enterStudio, openFilm } from './film'
import { Editor, grayToAlpha, paintPng, type SelectWhat, type Stroke } from './Editor'
import { Mark3D } from './Mark3D'
import { NavIcon, type NavIconName } from './NavIcon'
import { Batch } from './Batch'
import { SoundPage } from './Sound'
import { CloudPage } from './Cloud'
import { Opening, SCENES, StudioRow, TemplateRow } from './Home'
import { Templates } from './Templates'
import { Extensions } from './Extensions'
import { Models } from './Models'
import { useFromTop } from './scroll'
import { asPng } from './photo'
import { type DeleteMany, facts, Gallery, inputSrc, modelLabel, shapeOf, src, Thumb } from './Gallery'
import { fitOf as fitOf_, gbs, modelName, size, starterOf } from './fit'
import { awayFrom, backTo, NO_AWAY, newRun, onRunEvent, runShare, runState, STAGES, type Away, type Run } from './queue'
// Modelo atual (fluxo pronto) no seletor: "tpl:<nome>"; checkpoint: o nome do arquivo.
import { cellOf, installedModels, liveRivals, MAX_COMPARE, settled, sharedSeed, toggleRival, TPL, type Slot } from './compare'
import { Compare, UpscaleButton, Wipe, type Upscaler } from './Upscale'
import { getLang, msg, num, setLang, tr, trn } from '../i18n.mjs'
import { canImprove, savedEnhance } from '../engine/enhance.mjs'
import { bestCount } from '../engine/best.mjs'
import { Guide, newGuide, type GuideState } from './Guide'
import { controlSize } from '../engine/control.mjs'
import { downloadText, halted, paceText } from '../engine/speed.mjs'
import { Cue } from './cue/Cue'
import { CueLoading, Download } from './cue/Download'
import { Install, LAST } from './Install'
import { setWorking } from './cue/pulse'
import { backTarget, versionsOf } from './versions'
import { VIDEO_SIZES } from '../engine/video.mjs'
import { MAX_REFS } from '../engine/reference.mjs'
import type { LoopFormat, LoopSize } from '../engine/animation.mjs'
import { LoopButton } from './Loop'
import { AgentChat, keptTurns, liveTurns, restoreTurns, type AgentTurn } from './AgentChat'
import { BackdropMenu, ExpandIcon, ExpandMenu, ExtendMenu, openMenu, RelightIcon, RelightMenu } from './Retouch'
import { changedView } from './changed'
import { AgentAsks } from './Agents'
import { confirmDelete, ConfirmHost } from './Confirm'
import { recipeLink, type Recipe } from '../engine/recipe.mjs'
import { Settings } from './Settings'
import { FileButton } from './FileButton'
import { Loras } from './Loras'
import type { AgentChatInfo, AppInfo, AppRequest, Backdrop, BatchView, BootInfo, Downloading, EditInfo, Entry, ExpandAnchor, ExpandFormat, GenerateParams, GuideFiles, GuideSource, Light, LightFrom, LoraPick, ImageModel, InstallStep, MemorySetting, ReferenceParams, RefImage, RefKind, SavedParams, Status, ToolInfo, ToolSource, UpdateState, VideoParams, VideoStatus, UpscaleInfo } from './frames'

type View = 'image' | 'video' | 'flow' | 'agent' | 'carousel' | 'sound' | 'cloud' | 'batch' | 'director' | 'history' | 'favorites' | 'models' | 'templates' | 'settings' | 'extensions'

const FORMATS = [
  { key: '16:9', label: msg('Widescreen'), w: 18, h: 10, size: [1344, 768] },
  { key: '1:1', label: msg('Square'), w: 14, h: 14, size: [1024, 1024] },
  { key: '4:5', label: msg('Portrait'), w: 12, h: 15, size: [896, 1152] },
  { key: '9:16', label: msg('Vertical'), w: 10, h: 18, size: [768, 1344] },
  { key: '4:3', label: msg('Landscape'), w: 16, h: 12, size: [1152, 896] },
]

// key fica como nasceu, em português: está guardada no histórico de cada resultado.
// Atalhos de estilo: acrescentam termos ao prompt na hora de gerar. As imagens foram geradas pelo motor (assets/styles/origem.json).
const STYLES = [
  { key: 'Editorial', label: msg('Editorial'), hint: msg('Soft directional light, medium format'), img: editorial, add: 'editorial fashion photography, soft directional light, medium format, natural skin texture', example: 'portrait of a woman with short platinum hair and freckles against an olive green wall' },
  { key: 'Cinema', label: msg('Cinema'), hint: msg('Anamorphic lens, film grain'), img: cinema, add: 'cinematic film still, anamorphic lens, dramatic lighting, shallow depth of field, film grain', example: 'a vintage silver coupe on a winding coastal road at sunset' },
  { key: 'Produto de estúdio', label: msg('Product'), hint: msg('Studio light, sharp focus'), img: produto, add: 'high-end product photography, studio lighting, clean background, sharp focus', example: 'an amber perfume bottle with a gold cap on a travertine ledge in hard sunlight' },
  { key: 'Analógico', label: msg('Analog'), hint: msg('35 mm film, grain and halation'), img: analogico, add: 'shot on 35mm analog film, Kodak Portra, film grain, halation, natural colors', example: 'a man in a long coat walking down a rainy Tokyo street at night' },
  { key: 'Anime', label: msg('Anime'), hint: msg('Hand-painted, cel shading'), img: anime, add: 'anime film still, hand-painted background, cel shading, vibrant colors', example: 'a girl with an orange scarf in the wind under a blue summer sky' },
  { key: 'Monocromático', label: msg('Monochrome'), hint: msg('Black and white, high contrast'), img: mono, add: 'black and white photography, high contrast, dramatic side light, fine grain', example: 'close portrait of an old fisherman with a white beard on a boat at sea' },
]


// Estilos de antes do desenho de 2026-12-16: guardados no histórico de resultados antigos (key). Não aparecem para escolher; o nome é a própria key.
const OLD_STYLES = [
  { key: 'Foto realista', add: 'photorealistic, natural light, 50mm photo, high detail' },
  { key: 'Cinemático', add: 'cinematic still, dramatic lighting, shallow depth of field, film grain' },
  { key: 'Produto', add: 'studio product photo, clean background, softbox lighting, sharp focus' },
  { key: 'Retrato', add: 'portrait photo, 85mm lens, soft light, detailed skin' },
  { key: 'Arquitetura', add: 'architectural photography, wide angle, golden hour' },
  { key: 'Ilustração', add: 'digital illustration, clean lines, vibrant colors' },
].map(s => ({ ...s, label: s.key, hint: '', img: '', example: '' }))

const VIDEO_FORMATS = [
  { key: '16:9', label: msg('Widescreen'), w: 18, h: 10 },
  { key: '9:16', label: msg('Vertical'), w: 10, h: 18 },
  { key: '1:1', label: msg('Square'), w: 14, h: 14 },
]
const VIDEO_TEMPLATE = 'video_wan2_2_5B_ti2v'
// Outros modelos de vídeo, pelo modo simples. Só licença que vale em qualquer país: a do MiniMax H3 exclui União Europeia,
// Reino Unido, Estados Unidos e Coreia do Sul, então ele fica só na galeria.
const VIDEO_APPS = [
  { name: 'video_ltx2_3_t2v', label: msg('LTX 2.3 · text to video, with sound') },
  { name: 'video_ltx2_3_i2v', label: msg('LTX 2.3 · image to video, with sound') },
  // Causal Forcing (Wan 2.1 1.3B destilado, Apache-2.0): 480p em 24 s contra 46 s do LTX na RTX 5070 Ti, até 5 s, sem som; segue menos o pedido.
  { name: 'video_causal_forcing_i2v', label: msg('Causal Forcing · fast image to video, 480p') },
]

const SAMPLER_NAMES: Record<string, string> = {
  balanced: msg('Balanced'),
  detailed: msg('Detailed'),
  creative: msg('Creative'),
  fast: msg('Fast'),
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

// Nome de uma miniatura para o leitor de tela: começo do texto e quando foi gerada (várias têm o mesmo texto).
const thumbName = (e: Entry) => {
  const d = new Date(e.at)
  const what = e.prompt.slice(0, 60) || (e.kind === 'video' ? tr('Video') : e.kind === 'audio' ? tr('Audio') : tr('Image'))
  if (!e.at || Number.isNaN(d.getTime())) return what // entrada antiga sem data
  const today = d.toDateString() === new Date().toDateString()
  const time = { hour: '2-digit', minute: '2-digit', second: '2-digit' } as const
  const when = d.toLocaleString(getLang(), today ? time : { day: '2-digit', month: '2-digit', ...time })
  return `${what}, ${today ? tr('today at {0}', when) : when}`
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
const CANCELED = msg('Generation canceled.')
const snap = (n: number) => Math.max(512, Math.round(n / 64) * 64)

// Troca de tela com transição do próprio navegador (some sozinha quando o movimento está reduzido).
const transition = (fn: () => void) => {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } }
  if (doc.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) return doc.startViewTransition(fn)
  fn()
}
// Troca de tela: só ela anima a área de trabalho inteira (styles.css, [data-vt='page']); trocar de resultado usa a revelação própria.
const pageTransition = (fn: () => void, side = 0) => {
  const root = document.documentElement
  root.dataset.vt = 'page'
  root.style.setProperty('--side-step', `${side * 22}px`)
  const vt = transition(fn)
  if (vt) vt.finished.finally(() => delete root.dataset.vt)
  else delete root.dataset.vt
}

// Ícones: uma família só (Phosphor, duotone). A camada suave do duotone ganha o laranja nos itens ativos (styles.css).
function Icon({ children: Glyph, size = 18, weight = 'duotone' }: { children: PhosphorIcon; size?: number; weight?: IconWeight }) {
  return <Glyph size={size} weight={weight} aria-hidden="true" />
}

const icons = {
  star: Star,
  image: ImageIcon,
  video: FilmStrip,
  flow: Graph,
  queue: Queue,
  folder: FolderSimple,
  play: Play,
  stop: Stop,
  copy: Copy,
  link: LinkIcon,
  seed: Hash,
  dice: DiceFive,
  check: Check,
  more: DotsThree,
  trash: Trash,
  download: DownloadSimple,
  caret: CaretDown,
  compare: SquareHalf,
  box: Square,
  boxOn: CheckSquare,
  cutout: Scissors,
  edit: PencilSimple,
  refs: Images,
  guide: PersonSimpleRun,
  expand: ExpandIcon,
  light: RelightIcon,
  remove: X,
  text: TextAa,
  backdrop: SelectionBackground,
  changed: Eye,
  sparkle: Sparkle,
  sliders: SlidersHorizontal,
  arrow: ArrowRight,
  plus: Plus,
  warn: WarningCircle,
} satisfies Record<string, PhosphorIcon>


/** Abas de cima, na ordem em que aparecem. */
/** O que o motor está fazendo antes de ligar. Atualizar não é instalar: quem já usa o app lia "Só na primeira vez". */
const PHASE = { installing: msg('Installing the engine'), updating: msg('Updating the engine'), starting: msg('Starting the engine') }
const TABS: ('image' | 'video' | 'flow' | 'director')[] = ['image', 'video', 'flow', 'director']


/** Foto do PC aberta na tela. */
type Photo = { url: string; bytes: Uint8Array; name: string; width: number; height: number }

/** Barra dupla de um pedido (total no fundo e o nó rodando no fio de baixo), em variáveis do CSS; sem medida do motor, nada. */
function shareProps(run: Run | undefined) {
  const share = run && runShare(run)
  return share ? { 'data-share': '', style: { '--total': share.total.toFixed(3), '--now': share.now.toFixed(3) } as CSSProperties } : {}
}

/** O maior vídeo de entrada, o mesmo de MAX_CLIP em main.mjs: conferido antes de ler o arquivo para a memória. */
const MAX_CLIP_MB = 500

/** Feito de um vídeo de entrada (fluxo pronto sem seed): refazer daria o mesmo resultado, então não há Variação. */
const fromClip = (e: Entry) => e.params?.kind === 'app' && Object.keys(e.params.request.images ?? {}).some(k => k.startsWith('video:'))

export function App() {
  const [boot, setBoot] = useState<BootInfo | null>(null)
  const [bootError, setBootError] = useState('')
  const [phase, setPhase] = useState<keyof typeof PHASE>('starting')
  const setupRan = useRef(false)
  if (phase !== 'starting') setupRan.current = true
  // A tela da instalação fica por cima até a cena entrar na moldura do Início (Install.tsx).
  const [settled, setSettled] = useState(false)
  const [log, setLog] = useState('')
  // Primeira instalação: o passo em andamento e o que impede começar (falta de espaço, placa sem suporte).
  const [step, setStep] = useState<InstallStep | null>(null)
  const [preflight, setPreflight] = useState<{ kind: 'disk' | 'gpu' | 'driver'; text: string }[]>([])
  const [update, setUpdate] = useState<UpdateState | null>(null)
  const [diagCopied, setDiagCopied] = useState(false)
  const [status, setStatus] = useState<Status | null>(null)

  const [view, setView] = useState<View>('image')
  const [level, setLevel] = useState<'basic' | 'advanced'>('basic')
  const [prompt, setPrompt] = useState('')
  const [style, setStyle] = useState('')
  // Comparar modelos fica atrás de um link até a pessoa abrir (ou já ter escolhido algum).
  const [compareOpen, setCompareOpen] = useState(false)
  const [negative, setNegative] = useState('')
  const [model, setModel] = useState('')
  // FramesUI Agent: a conversa e a imagem em que ele trabalha ficam aqui, para trocar de página sem perder.
  const [agentTurns, setAgentTurns] = useState<AgentTurn[]>([])
  // O que o agente faz enquanto pensa chega aqui, e não na página Agente: ela fecha quando a pessoa abre um resultado.
  useEffect(() => window.api.onAgentLive(ev => setAgentTurns(all => liveTurns(all, ev))), [])
  const [agentOpen, setAgentOpen] = useState<Entry | null>(null)
  // Lateral só com os ícones (botão ao lado da marca); lembrada entre aberturas.
  // O que o agente lembra e as conversas guardadas (data/frames-agent.json): a conversa volta ao abrir o app.
  const [agentMemory, setAgentMemory] = useState<string[]>([])
  const [agentChats, setAgentChats] = useState<AgentChatInfo[]>([])
  const [agentChatId, setAgentChatId] = useState<string>(() => crypto.randomUUID())
  const agentLoaded = useRef(false)
  useEffect(() => {
    window.api.agentChats().then(
      d => {
        setAgentMemory(d.memory)
        setAgentChats(d.chats)
        // Só retoma a última conversa se nenhuma começou enquanto a lista chegava (senão a nova seria gravada por cima da antiga).
        if (d.last) {
          const last = d.last
          setAgentTurns(t => {
            if (t.length) return t
            setAgentChatId(last.id)
            return restoreTurns(last.turns)
          })
        }
        agentLoaded.current = true
      },
      () => (agentLoaded.current = true),
    )
  }, [])
  // Guarda a conversa e a memória a cada mudança, com uma folga (o texto ao vivo muda muitas vezes por segundo).
  useEffect(() => {
    if (!agentLoaded.current) return
    const t = setTimeout(() => {
      const turns = keptTurns(agentTurns)
      const title = agentTurns.find(x => x.role === 'person')?.text.slice(0, 80) ?? ''
      void window.api
        .agentChatSave({ id: agentChatId, title, turns, memory: agentMemory })
        .then(() => window.api.agentChats())
        .then(d => setAgentChats(d.chats))
        .catch(() => {})
    }, 800)
    return () => clearTimeout(t)
  }, [agentTurns, agentMemory, agentChatId])
  // Tema que o Agente mandou para o Carrossel.
  const [carouselStart, setCarouselStart] = useState<{ brief: string; slides?: number; at: number } | null>(null)
  const [format, setFormat] = useState('16:9')
  const [quality, setQuality] = useState<'draft' | 'full'>('full')
  const [steps, setSteps] = useState(25)
  const [batch, setBatch] = useState(1)
  const [cfg, setCfg] = useState(6)
  const [seed, setSeed] = useState('')
  const [sampler, setSampler] = useState('balanced')
  // Cada modelo guarda as suas LoRAs: trocar de modelo não leva a LoRA de um para o outro.
  const [loras, setLoras] = useState<Record<string, LoraPick[]>>({})

  // Fila das abas Imagem e Vídeo. O palco acompanha a geração da aba até o usuário abrir outro resultado nela (away).
  const [runs, setRuns] = useState<Run[]>([])
  const [away, setAway] = useState<Away>(NO_AWAY)
  const awayRef = useRef(away)
  awayRef.current = away
  const busy = runs.length > 0
  const [now, setNow] = useState(0)
  const [error, setError] = useState('')
  const [history, setHistory] = useState<Entry[]>([])
  const historyNow = useRef(history)
  historyNow.current = history
  // Resultado na tela, um por aba: a imagem não aparece na aba Vídeo nem o vídeo na aba Imagem.
  const [shown, setShown] = useState<{ image: Entry | null; video: Entry | null }>({ image: null, video: null })
  const show = (e: Entry) => setShown(s => ({ ...s, [e.kind === 'video' ? 'video' : 'image']: e }))
  const [copied, setCopied] = useState(false)
  // Aviso curto no pé da tela (o menu que pediu já fechou): "Imagem copiada".
  const [toast, setToast] = useState('')
  // O que falhou fora do palco (Histórico, Agente): fica na tela até a pessoa fechar. O `error` só aparece no palco.
  const [alarm, setAlarm] = useState('')
  // Desfazer a última exclusão: fica um tempo na tela, e a exclusão seguinte toma o lugar.
  const [undo, setUndo] = useState<{ files: string[]; busy?: boolean } | null>(null)
  useEffect(() => {
    if (!undo || undo.busy) return
    const t = setTimeout(() => setUndo(null), 15_000)
    return () => clearTimeout(t)
  }, [undo])
  // Aviso de fim para o leitor de tela (a linha de status só fala no começo, a cada 25% e no fim).
  const [announce, setAnnounce] = useState('')
  // Excluir pede confirmação no próprio rodapé do resultado.
  const [confirmTrash, setConfirmTrash] = useState(false)
  // Fluxo pronto escolhido na galeria, entregue ao editor ao abrir a aba Fluxo.
  const [incoming, setIncoming] = useState<{ key: number; name: string; json: unknown } | null>(null)

  // Vídeo (Wan 2.2 5B)
  const [videoStatus, setVideoStatus] = useState<VideoStatus | null>(null)
  const [videoDl, setVideoDl] = useState<Downloading | null>(null)
  /** O modelo de vídeo acabou de chegar: a barra se recolhe e o Cue pousa antes de a aba abrir. */
  const [videoLanding, setVideoLanding] = useState(false)
  const [vFormat, setVFormat] = useState('16:9')
  const [vQuality, setVQuality] = useState<'draft' | 'full'>('draft')
  const [vSeconds, setVSeconds] = useState(3)
  const [vSteps, setVSteps] = useState(20)
  // Imagem inicial: escolhida agora (bytes) ou reaproveitada de uma geração anterior (só o nome, já na pasta do motor).
  const [startImage, setStartImage] = useState<{ url: string; bytes: Uint8Array | null; name: string } | null>(null)

  // Modelos atuais da aba Imagem (fluxos prontos do motor) e a imagem de entrada (imagem para imagem).
  const [imageModels, setImageModels] = useState<ImageModel[]>([])
  /** A foto que acabou de entrar na conversa: na tela vazia, o Cue a come. */
  const [agentSnack, setAgentSnack] = useState<{ url: string; at: number } | null>(null)
  const [modelDl, setModelDl] = useState<Record<string, Downloading>>({})
  const [inImage, setInImage] = useState<{ url: string; bytes: Uint8Array | null; name: string } | null>(null)
  // Primeira imagem com um clique: o modelo que está baixando e, pronto, já gera.
  const [firstModel, setFirstModel] = useState<string | null>(null)
  // Foto do Explorador sendo arrastada sobre a tela (a que sai do próprio app não conta).
  const [dragging, setDragging] = useState(false)
  const ownDrag = useRef(false)
  const [strength, setStrength] = useState(0.6)
  const [memoryBusy, setMemoryBusy] = useState(false)
  // Escrever em qualquer língua: ligado em Ajustes e com um modelo no PC que traduz.
  const [translate, setTranslate] = useState({ on: true, enhance: false, ready: false, best: false, sees: false })
  const [agentWeb, setAgentWeb] = useState(false)
  // A consulta à Wikipédia do agente: lida ao abrir Ajustes (o Agente pode ter mudado), sem acordar o motor.
  useEffect(() => {
    if (view === 'settings') window.api.agentWeb().then(setAgentWeb, () => {})
  }, [view])
  // Idioma escolhido em Ajustes ("auto": o do Windows). Trocar redesenha a tela na hora, sem perder o que está nela.
  const [langSetting, setLangSetting] = useState(window.api.lang.setting)
  // Ampliar: o modelo dele, a comparação com a original e a foto do PC aberta no palco.
  const [upscaler, setUpscaler] = useState<UpscaleInfo | null>(null)
  /** A música aberta pelo Histórico, na página Som. */
  const [soundOpen, setSoundOpen] = useState<Entry | null>(null)
  const goRef = useRef<(next: View) => void>(() => {})
  /** O lote rodando (página Lote), para a conta na lateral. */
  const [batchCount, setBatchCount] = useState('')
  useEffect(() => {
    const read = (b: BatchView | null) => setBatchCount(b?.state === 'running' ? `${num(b.done + b.failedCount)}/${num(b.total)}` : '')
    window.api.batchState().then(read, () => {})
    const offs = [window.api.onBatch(read), window.api.onBatchShow(() => goRef.current('batch'))]
    return () => offs.forEach(off => off())
  }, [])
  const [comparing, setComparing] = useState(true)
  // Versões do resultado aberto (src/renderer/versions.ts): a faixa embaixo da legenda e o Ctrl+Z da tela.
  const versionsRef = useRef<{ chain: Entry[]; next: Entry[] } | null>(null)
  useEffect(() => {
    const on = (e: globalThis.KeyboardEvent) => {
      const v = versionsRef.current
      const typing = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement
      if (!v || typing || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return
      const to = e.shiftKey ? v.next.at(-1) : v.chain.at(-2)
      if (!to) return
      e.preventDefault()
      openRef.current(to)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])
  // Segurar \ mostra a original de um resultado de ferramenta (como no Photoshop).
  const [peek, setPeek] = useState(false)
  useEffect(() => {
    const typing = (e: globalThis.KeyboardEvent) => e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement
    const down = (e: globalThis.KeyboardEvent) => e.key === '\\' && !e.repeat && !typing(e) && setPeek(true)
    const up = (e: globalThis.KeyboardEvent) => e.key === '\\' && setPeek(false)
    const blur = () => setPeek(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])
  // Remover fundo: o modelo dele e a imagem que espera o download (na primeira vez).
  const [cutter, setCutter] = useState<ToolInfo | null>(null)
  const [cutWait, setCutWait] = useState<{ from: Entry | Photo; downloading: boolean } | null>(null)
  const [photo, setPhoto] = useState<Photo | null>(null)
  // Editar: a imagem no palco com o pincel. url é uma cópia própria quando a imagem é uma foto do PC.
  const [editor, setEditor] = useState<EditInfo | null>(null)
  // Seleção por clique no Editar (SAM 3.1): baixada na primeira vez.
  const [picker, setPicker] = useState<{ template: string; size: number; missing: number } | null>(null)
  const moreButton = useRef<HTMLButtonElement>(null)
  const [editing, setEditing] = useState<{ from: Entry | Photo; url: string; strokes: Stroke[] } | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [editText, setEditText] = useState('')
  const [editCount, setEditCount] = useState(1)
  // Modo Texto do Editar: a frase exata, escrita na imagem e conferida (o campo de baixo vira o estilo dela).
  const [letterMode, setLetterMode] = useState(false)
  const [lettering, setLettering] = useState('')
  // A pintura da última edição: "Última pintura" pinta o mesmo lugar de novo, numa imagem do mesmo formato.
  const [lastPaint, setLastPaint] = useState<{ png: Uint8Array; ratio: number } | null>(null)
  // "O que mudou": a vista pronta do resultado aberto (endereço blob).
  const [changed, setChanged] = useState<{ file: string; url: string } | null>(null)
  // Extensão para abrir em destaque na tela Extensões (vinda do editor: "este fluxo precisa da extensão X").
  const [extFocus, setExtFocus] = useState<string | null>(null)
  // Modo App: um fluxo pronto aberto no modo simples, com os controles dele no painel.
  const [app, setApp] = useState<AppInfo | null>(null)
  const [appImages, setAppImages] = useState<Record<string, { url: string; bytes: Uint8Array | null; name: string }>>({})
  // Referências: até 3 fotos (personagem, estilo ou produto) que o FLUX.2 Klein segue na próxima imagem. url é a miniatura.
  const [refs, setRefs] = useState<{ id: string; url: string; ref: RefImage }[]>([])
  // Guiar por uma foto: a imagem nova segue o contorno, a profundidade ou a pose dela (só nos modelos com guide).
  const [guide, setGuide] = useState<GuideState | null>(null)
  const [guideFiles, setGuideFiles] = useState<GuideFiles | null>(null)
  // Comparar modelos: os outros modelos escolhidos (além do do painel) e a grade da última comparação.
  const [rivals, setRivals] = useState<string[]>([])
  const [lineup, setLineup] = useState<{ prompt: string; slots: Slot[] } | null>(null)
  // A grade está no palco; abrir um resultado dela (ou qualquer outro) só esconde, e "Voltar à comparação" traz de novo.
  const [lineupOpen, setLineupOpen] = useState(false)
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
    if (error !== tr(CANCELED)) return
    const t = setTimeout(() => setError(e => (e === tr(CANCELED) ? '' : e)), 4000)
    return () => clearTimeout(t)
  }, [error])
  const isVideo = view === 'video'
  const appActive = !!app && view === app.app
  // O que está no palco é só o que foi gerado agora ou escolhido; sem nada, é o Início (a cena do app). O resultado mais novo não entra
  // sozinho: ele está na fileira dos últimos resultados, e o botão Início leva sempre ao Início.
  const current = isVideo ? shown.video : shown.image
  // O Editar aberto tem o seu próprio Ctrl+Z (a pintura): as versões só andam com ele fechado.
  const versions = useMemo(() => (current && !isVideo ? versionsOf(history, current.file) : null), [current, isVideo, history])
  // Imagem parada: as ferramentas de imagem (Editar, Ampliar, Remover fundo, Referência, Copiar) não valem para vídeo nem GIF.
  const still = !!current && current.kind !== 'video' && current.tool !== 'loop'
  const link = recipeLink(current)
  // Trocou o resultado na tela: a confirmação de excluir era do anterior.
  useEffect(() => {
    setConfirmTrash(false)
    setCutWait(w => (w?.downloading ? w : null))
    setComparing(current?.tool === 'upscale') // o recorte e a edição abrem inteiros
  }, [current?.file])
  const narrow = useNarrow()
  // Aba Vídeo sem o modelo e sem vídeo escolhido: o aviso de baixar toma a tela (não há campo de texto).
  const videoGate = isVideo && !appActive && (!videoStatus?.ready || videoLanding) && !shown.video
  // Geração desta aba no palco: a que roda ou, se for de outra aba, a primeira que espera aqui.
  // Geração de agente de fora (MCP, id "agent-"): fica na fila e no Histórico, sem tomar o palco de quem está usando a janela.
  const live = (view === 'image' || view === 'video') && away[view] ? undefined : runs.find(r => r.view === view && !r.id.startsWith('agent-'))
  // Com o editor aberto, o texto e o botão são dele.
  const editOpen = !!editing && view === 'image' && !live
  // Só com um resultado aberto e nada por cima: nem foto do PC, nem Editar (o dele desfaz a pintura), nem comparação, nem
  // geração em andamento (a pintura de uma edição que falhar fica para tentar de novo). O editor de nós tem o seu Ctrl+Z.
  versionsRef.current = editing || photo || lineupOpen || live || view !== 'image' ? null : versions
  // A grade da comparação toma o palco da aba Imagem enquanto não for fechada nem trocada por outro resultado.
  const showLineup = lineupOpen && !!lineup && view === 'image' && !editOpen && !photo
  const liveState = live && runState(runs, live, status?.engine ?? 'on', status?.flow ?? 0)
  const queued = runs.length + (status?.flow ?? 0)
  // Sem o motor pronto não há modelo para ajustar: o painel espera (antes mostrava "Nenhum modelo · instalado" na instalação).
  const showPanel = !!boot && (view === 'image' || (isVideo && (appActive || !!videoStatus?.ready)))
  // Janela estreita: o painel entra na área principal, embaixo do campo de texto, e a lateral fica só com ícones.
  // O Início: nada no palco ainda. A cena do app ocupa a largura toda, e o painel vira uma folha que abre pelo botão Ajustes finos.
  const idle = showPanel && !videoGate && !showLineup && !live && !editOpen && !(photo && !isVideo) && !current && !appActive
  const panelBeside = showPanel && !narrow && !idle
  useEffect(() => {
    if (!idle) return setTuning(false)
    const close = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && !document.querySelector(':popover-open, dialog[open]') && setTuning(false)
    addEventListener('keydown', close)
    return () => removeEventListener('keydown', close)
  }, [idle])
  // A placa está gerando (aqui, no Fluxo ou no Lote): a arte do Início para, para não disputar com ela.
  const working = queued > 0
  useEffect(() => setWorking(working), [working])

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
        if (setupRan.current) setScene(LAST) // o Início abre na cena em que a instalação termina
        setBoot(info)
        setModel(m => m || info.models[0] || '')
        // Placa pequena começa no Rascunho: menos pixels, cabe e termina.
        if (info.vramGb > 0 && info.vramGb <= 8) setQuality('draft')
      })
      .catch(err => setBootError(message(err)))
  }

  // "Abrir no FramesUI": a receita que chegou por um link espera a lista de modelos e o sim da pessoa.
  const [arrived, setArrived] = useState<{ recipe: Recipe | null } | null>(null)
  const takeRecipe = () => void window.api.takeRecipe().then(got => got && setArrived(got)).catch(() => {})
  useEffect(() => {
    if (!arrived || !imageModels.length) return
    setArrived(null)
    void openRecipe(arrived.recipe)
  }, [arrived, imageModels])

  useEffect(() => {
    const off = [
      window.api.onPhase(setPhase),
      window.api.onBootInfo(info => setBoot(b => b && info)), // na abertura, quem entrega é o boot()
      window.api.onLog(setLog),
      window.api.onInstallStep(setStep),
      window.api.onUpdate(setUpdate),
      window.api.onRun(ev => setRuns(list => onRunEvent(list, ev))),
      // Geração pedida por um agente (MCP): entra na fila como as da janela, sem tirar a pessoa do que ela está vendo.
      window.api.onAgentRun(ev => setRuns(list => [...list, newRun(ev.run, ev.view, ev.label)])),
      window.api.onAgentDone(ev => agentDoneRef.current(ev)),
      window.api.onHistoryAdded(addSaved),
      window.api.onCloud(ev => 'error' in ev && setAlarm(ev.error)),
      window.api.onOpen(e => openRef.current(e)),
      window.api.onRecipe(takeRecipe),
    ]
    takeRecipe() // o link que abriu o app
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

  // Checkpoint ou LoRA posto na pasta pelo Explorador: ao voltar para a janela, as listas são lidas de novo.
  const booted = !!boot
  useEffect(() => {
    if (!booted) return
    const refresh = () =>
      window.api
        .modelLists()
        // Sem mudança, o mesmo objeto: senão cada volta à janela refaria tudo que depende de boot (até o editor de nós).
        .then(lists => lists && setBoot(b => (b && (b.models.join('\n') !== lists.models.join('\n') || b.loras.join('\n') !== lists.loras.join('\n')) ? { ...b, ...lists } : b)))
        .catch(() => {})
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [booted])

  useEffect(() => {
    if (!boot) return
    window.api.videoStatus().then(setVideoStatus).catch(() => {})
    return window.api.onDownload(ev => {
      // Modelo novo no disco: a lista de modelos que o motor devolve já inclui ele.
      if ('done' in ev) window.api.boot().then(info => setBoot(b => (b ? { ...b, models: info.models, loras: info.loras } : b))).catch(() => {})
      if (ev.template !== VIDEO_TEMPLATE) return
      if ('received' in ev) setVideoDl({ ...ev, pct: ev.total ? Math.floor((ev.received / ev.total) * 100) : 0 })
      else {
        setVideoDl(null)
        if ('done' in ev) setVideoLanding(true)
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
        .then(() => window.api.tools())
        .then(t => {
          setUpscaler(t.upscale)
          setCutter(t.cutout)
          setEditor(t.edit)
          setPicker(t.pick)
          setGuideFiles(t.guide)
        })
        .catch(() => {})
        .then(() => window.api.translator())
        .then(setTranslate)
        .catch(() => {})
    load()
    return window.api.onDownload(ev => {
      if ('received' in ev) setModelDl(d => ({ ...d, [ev.template]: { ...ev, pct: ev.total ? Math.floor((ev.received / ev.total) * 100) : 0 } }))
      else {
        setModelDl(({ [ev.template]: _, ...rest }) => rest)
        // Download do modelo escolhido na aba Imagem, ou do Editar, que parou: o motivo aparece, em vez de o botão só voltar.
        if ('error' in ev) {
          if (ev.template === tplRef.current || ev.template === editorRef.current || ev.template.startsWith('control:')) setError(ev.error)
          setFirstModel(f => (f === ev.template ? null : f))
          if (ev.template === cutterRef.current) {
            setError(ev.error)
            setCutWait(null)
          }
        }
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

  // Entre as abas de cima, a área de trabalho entra pelo lado para onde a peça desliza.
  // Cada troca de tela pedida conta: o que foi adiado para depois de uma transição (abrir um resultado dos Recentes) confere se a
  // pessoa não foi para outra tela nesse meio-tempo, para não puxá-la de volta.
  const [scene, setScene] = useState(0)
  const [tuning, setTuning] = useState(false)
  const [rolled, setRolled] = useState(false)
  const navSeq = useRef(0)
  useFromTop(view)
  const go = (next: View) => {
    navSeq.current++
    pageTransition(() => setView(next), Math.sign(TABS.findIndex(t => t === next) - TABS.findIndex(t => t === view)) * Number(TABS.some(t => t === next) && TABS.some(t => t === view)))
  }
  goRef.current = go
  // Funções estáveis para o editor de nós: prévia ou rodapé que mudam aqui não redesenham o editor.
  const clearIncoming = useCallback(() => setIncoming(null), [])
  const needExtension = useCallback((id: string) => {
    setExtFocus(id)
    navSeq.current++
    transition(() => setView('extensions'))
  }, [])
  const addSaved = useCallback((entries: Entry[]) => setHistory(list => [...entries, ...list.filter(e => !entries.some(n => n.file === e.file))]), [])

  const tplName = model.startsWith(TPL) ? model.slice(TPL.length) : null
  // Melhorar o prompt vale nos fluxos prontos medidos no eval:image (MEASURED em enhance.mjs).
  const improvable = !!tplName && canImprove(tplName)
  const cutterRef = useRef(cutter?.template)
  cutterRef.current = cutter?.template
  const editorRef = useRef(editor?.template)
  editorRef.current = editor?.template
  const tplRef = useRef(tplName)
  tplRef.current = tplName
  const tpl = tplName ? imageModels.find(t => t.name === tplName) : undefined
  const takesImage = tplName ? !!tpl?.img2img : !!model
  const appHas = (kind: AppInfo['controls'][number]['kind']) => !!app?.controls.some(c => c.kind === kind)
  const appReady =
    appActive &&
    app!.missing.length === 0 &&
    (!appHas('text') || prompt.trim().length > 0) &&
    app!.controls.filter(c => c.kind === 'image' || c.kind === 'video').every(c => appImages[c.id])
  // Com fotos de referência, quem gera é o FLUX.2 Klein (o mesmo do Editar), e não o modelo do seletor.
  const useRefs = view === 'image' && !appActive && level === 'basic' && refs.length > 0
  const guideShown = view === 'image' && !appActive && !useRefs && !!tpl?.guide
  const guideOn = guideShown && !!guide
  const canGenerate = appActive
    ? !!boot && appReady
    : !!boot && prompt.trim().length > 0 && (isVideo ? !!videoStatus?.ready : useRefs ? !!editor && !editor.missing : !!model && (!tplName || tpl?.missing === 0) && (!guideOn || guideFiles?.[guide!.kind].missing === 0))
  // Comparar: só na aba Imagem, sem fluxo aberto no modo simples e com o modelo do painel já no PC.
  const installed = installedModels(imageModels, boot?.models ?? [])
  const titleOf = (m: string) => (m.startsWith(TPL) ? (imageModels.find(t => TPL + t.name === m)?.title ?? m.slice(TPL.length)) : modelName(m))
  // Foto de guia ou de referência escolhida em outro lugar (um resultado, uma foto arrastada) e a tela no Início: a folha abre, porque é
  // nela que a foto aparece e que se diz o que guardar dela.
  const photos = refs.length + (guideOn ? 1 : 0)
  useEffect(() => {
    if (idle && photos) setTuning(true)
  }, [idle, photos])
  const others = !isVideo && !appActive && level === 'basic' && !useRefs && !guideOn ? liveRivals(rivals, installed, model) : []
  // Melhorar o prompt vai no pedido só quando a chave aparece: um modelo medido, sem Referências (outro caminho) e sem comparar
  // (os modelos lado a lado recebem o mesmo texto).
  const enhanceShown = improvable && !useRefs && others.length === 0
  // Melhor resultado: só no pedido comum da aba Imagem (Referências, o modo App e comparar seguem por outros caminhos).
  const bestShown = !isVideo && !appActive && !useRefs && others.length === 0
  const bestOn = bestShown && translate.best && translate.sees
  const loraKey = appActive ? `app:${app!.name}` : isVideo ? VIDEO_TEMPLATE : model
  const myLoras = loras[loraKey] ?? []
  const putLoras = (key: string, list: LoraPick[]) => setLoras(all => ({ ...all, [key]: list }))
  const loraField = (
    <Loras
      template={appActive ? app!.name : isVideo ? VIDEO_TEMPLATE : tplName}
      model={model}
      files={boot?.loras ?? []}
      value={myLoras}
      onChange={list => putLoras(loraKey, list)}
      prompt={prompt}
      onTrigger={words => setPrompt(p => (p.trim() ? `${p.trimEnd()}, ${words}` : words))}
    />
  )
  const fmt = FORMATS.find(f => f.key === format)!
  /** O tamanho que sai: o do formato ou, com a guia, o da foto dela. */
  const sizeAt = (draft: boolean) => {
    if (!guideOn) return draft ? fmt.size.map(n => snap(n * 0.75)) : fmt.size
    const { width, height } = controlSize(guide!.source.width, guide!.source.height, draft)
    return [width, height]
  }
  const guideField = guideShown && (
    <Guide
      value={guide}
      draft={quality === 'draft'}
      ready={tpl?.missing === 0}
      files={guideFiles}
      downloads={modelDl}
      gbs={gbs}
      onPick={f => void pickGuide(f)}
      onChange={patch => setGuide(g => g && { ...g, ...patch })}
      onRemove={() => clearGuide()}
      onError={err => setError(message(err))}
    />
  )
  // Estilo de um resultado antigo (antes de 2026-12-16): some dos cards, mas "Usar ajustes" repete o que ele acrescentava.
  const chosenStyle = STYLES.find(s => s.key === style) ?? OLD_STYLES.find(s => s.key === style)
  const [outW, outH] = quality === 'draft' ? fmt.size.map(n => snap(n * 0.75)) : fmt.size

  /**
   * Gera com o que está na tela, ou (variação) com as configurações guardadas de um resultado e seed nova.
   * @param from resultado de origem da variação
   */
  async function generate(from?: Entry) {
    const saved = from?.params
    if (from ? !boot || !saved : !canGenerate) return
    if (!from && others.length) return compare(others)
    setLineupOpen(false)
    setError('')
    setAnnounce('')
    const add = chosenStyle?.add ?? ''
    const ui = saved?.ui ?? { prompt, style }
    const run = crypto.randomUUID()
    const tab = (from ? from.kind === 'video' : isVideo) ? 'video' : 'image'
    const label = (from ? from.prompt : appActive && !appHas('text') ? '' : prompt.trim()) || (appActive ? app!.title : tr('Generation'))
    enqueue(newRun(run, tab, label))
    try {
      if (saved ? saved.kind === 'app' : appActive) {
        const request: Omit<AppRequest, 'images'> =
          saved?.kind === 'app'
            ? { ...saved.request, seed: null }
            : {
                template: app!.name,
                text: appHas('text') ? prompt.trim() : '',
                add,
                negative,
                format: appHas('format') ? appFormat : undefined,
                seconds: appHas('duration') ? Math.min(appSeconds, appMaxSeconds) : undefined,
                loras: myLoras,
                seed: seed === '' ? null : Number(seed),
              }
        const images: AppRequest['images'] =
          saved?.kind === 'app'
            ? (saved.request.images ?? {})
            : Object.fromEntries(Object.entries(appImages).map(([k, v]) => [k, v.bytes ? { bytes: v.bytes } : { name: v.name }]))
        finish(await window.api.runApp(run, request.template, { ...request, images, params: { kind: 'app', request, ui } }))
        return
      }
      if (saved ? saved.kind === 'reference' : useRefs) {
        // Variação: as mesmas fotos, que já estão na pasta de entrada do motor, e seed nova.
        const { refs: kept = [], ...base } = saved?.kind === 'reference' ? saved.request : { refs: [] }
        const request: Omit<ReferenceParams, 'params' | 'refs'> =
          saved?.kind === 'reference' ? { ...base, seed: null } as Omit<ReferenceParams, 'params' | 'refs'> : { prompt: prompt.trim(), add, format, quality, seed: seed === '' ? null : Number(seed) }
        const sent: RefImage[] = saved?.kind === 'reference' ? kept : refs.map(r => r.ref)
        finish(await window.api.reference(run, { ...request, refs: sent, params: { kind: 'reference', request, ui } }))
        return
      }
      if (saved ? saved.kind === 'video' : isVideo) {
        const request: Omit<VideoParams, 'image' | 'imageName' | 'params'> =
          saved?.kind === 'video'
            ? { ...saved.request, seed: null }
            : { prompt: prompt.trim(), add, negative, format: vFormat, quality: vQuality, seconds: vSeconds, steps: vSteps, loras: myLoras, seed: seed === '' ? null : Number(seed) }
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
              prompt: prompt.trim(),
              add,
              negative,
              format,
              quality,
              steps,
              batch,
              cfg,
              sampler,
              seed: seed === '' ? null : Number(seed),
              loras: myLoras,
              enhance: enhanceShown && translate.enhance && translate.ready,
              best: bestOn,
              guide: guideOn ? { ...guide!.source, kind: guide!.kind, strength: guide!.strength } : null,
            }
      // Imagem de entrada: a da tela (nova ou reaproveitada) ou, na variação, a mesma do resultado.
      const own = takesImage && !guideOn ? inImage : null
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

  /**
   * Comparar modelos: o pedido do painel em cada modelo, com a mesma seed e uma imagem de cada. Cada um é um pedido normal da
   * fila (o motor roda na ordem do clique) e entra no histórico; o palco mostra a grade em vez de um resultado só.
   */
  async function compare(rest: string[]) {
    setError('')
    setAnnounce('')
    const ui = { prompt, style }
    const seedNum = sharedSeed(seed)
    const own = takesImage ? inImage : null
    const slots: Slot[] = [model, ...rest].map(m => ({ model: m, run: crypto.randomUUID() }))
    const text = prompt.trim()
    setLineup({ prompt: text, slots })
    setLineupOpen(true)
    const settle = (run: string, patch: Partial<Slot>) =>
      setLineup(l => (l && l.slots.some(s => s.run === run) ? { ...l, slots: l.slots.map(s => (s.run === run ? { ...s, ...patch } : s)) } : l))
    const done = await Promise.all(
      slots.map(async ({ model: m, run }) => {
        const template = m.startsWith(TPL) ? m.slice(TPL.length) : null
        enqueue(newRun(run, 'image', `${titleOf(m)}: ${text}`))
        const request: Omit<GenerateParams, 'params' | 'image' | 'imageName'> = {
          model: template ? '' : m,
          template,
          strength,
          prompt: text,
          add: chosenStyle?.add ?? '',
          negative,
          format,
          quality,
          steps,
          batch: 1,
          cfg,
          sampler,
          seed: seedNum,
          loras: [], // a LoRA é de um modelo só
        }
        const takes = template ? !!imageModels.find(t => t.name === template)?.img2img : true
        try {
          const entries = await window.api.generate(run, {
            ...request,
            image: takes ? (own?.bytes ?? null) : null,
            imageName: takes && own && !own.bytes ? own.name : null,
            params: { kind: 'image', request, ui },
          })
          addSaved(entries)
          settle(run, { entry: entries[0] })
          return true
        } catch (err) {
          settle(run, { error: message(err) })
          return false
        } finally {
          leave(run)
        }
      }),
    )
    setAnnounce(done.every(Boolean) ? tr('Done: comparison ready.') : tr('Comparison finished with errors.'))
  }

  // Entra na fila e o palco da aba passa a acompanhar.
  const enqueue = (run: Run) => {
    setRuns(list => [...list, run])
    setAway(a => backTo(a, run.view))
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
    if (!awayRef.current[first.kind === 'video' ? 'video' : 'image']) transition(() => show(first))
    setAnnounce(first.kind === 'video' ? tr('Done: video generated.') : first.tool === 'edit' ? tr('Done: image edited.') : first.tool === 'cutout' ? tr('Done: background removed.') : first.tool === 'loop' ? tr('Done: animation ready.') : first.tool === 'expand' ? tr('Done: image expanded.') : first.tool === 'relight' ? tr('Done: light changed.') : first.tool === 'backdrop' ? tr('Done: new background.') : first.tool === 'frame' ? tr('Done: last frame saved.') : first.tool ? tr('Done: image upscaled.') : tr('Done: image generated.'))
  }

  // Agente de fora terminou: o resultado entra no histórico (Recentes), sem trocar o que está no palco; a falha fica com o agente.
  const agentDoneRef = useRef((_ev: { run: string; entries?: Entry[] }) => {})
  agentDoneRef.current = ev => {
    if (ev.entries?.length) addSaved(ev.entries)
    leave(ev.run)
  }

  // GIF ou WebP animado de um vídeo do histórico. A animação é uma imagem: o andamento e o resultado ficam na aba Imagem.
  async function makeLoop(from: Entry, format: LoopFormat, size: LoopSize) {
    const run = crypto.randomUUID()
    setError('')
    setAnnounce('')
    enqueue(newRun(run, 'image', tr('Animation: {0}', from.prompt), { title: format === 'gif' ? tr('Making the GIF') : tr('Making the animated WebP'), image: from.startImage ? inputSrc(from.startImage) : '' }))
    go('image')
    try {
      finish([await window.api.loop(run, { file: from.file, format, size })])
    } catch (err) {
      setError(message(err))
    } finally {
      leave(run)
    }
  }

  // O último quadro é uma imagem: o resultado abre na aba Imagem, de onde ele começa outro vídeo.
  async function saveLastFrame(from: Entry) {
    const run = crypto.randomUUID()
    setError('')
    setAnnounce('')
    enqueue(newRun(run, 'image', tr('Last frame: {0}', from.prompt), { title: tr('Saving the last frame'), image: from.startImage ? inputSrc(from.startImage) : '' }))
    go('image')
    try {
      finish([await window.api.lastFrame(run, { file: from.file })])
    } catch (err) {
      setError(message(err))
    } finally {
      leave(run)
    }
  }
  async function upscaleVideo(from: Entry, factor: 2 | 4, engine: Upscaler) {
    const run = crypto.randomUUID()
    setError('')
    setAnnounce('')
    enqueue(newRun(run, 'video', tr('Upscale {0}x: {1}', factor, from.prompt), { title: tr('Upscaling'), image: '' }))
    try {
      finish([await window.api.upscaleVideo(run, { file: from.file, factor, engine })])
    } catch (err) {
      setError(message(err))
    } finally {
      leave(run)
    }
  }
  // Estender: o resultado é outro vídeo, mais longo, na aba Vídeo.
  async function extend(from: Entry, prompt: string, seconds: number) {
    const run = crypto.randomUUID()
    setError('')
    setAnnounce('')
    enqueue(newRun(run, 'video', tr('Extend: {0}', prompt)))
    try {
      finish([await window.api.extend(run, { file: from.file, prompt, seconds })])
    } catch (err) {
      setError(message(err))
      // A junção falhou depois do pedaço pronto: ele entrou no Histórico sozinho.
      void window.api.history().then(setHistory).catch(() => {})
    } finally {
      leave(run)
    }
  }
  // Uma imagem do Histórico vira o primeiro quadro do próximo vídeo.
  async function useAsStart(from: Entry) {
    try {
      let blob = await (await fetch(src(from))).blob()
      // A ampliada passa do limite de envio, e o vídeo é bem menor que ela: vai reduzida.
      const full = await createImageBitmap(blob)
      const k = 2048 / Math.max(full.width, full.height)
      if (k < 1) {
        const c = new OffscreenCanvas(Math.round(full.width * k), Math.round(full.height * k))
        const g = c.getContext('2d')!
        g.imageSmoothingQuality = 'high'
        g.drawImage(full, 0, 0, c.width, c.height)
        blob = await c.convertToBlob({ type: 'image/png' })
      }
      full.close()
      await pickStart(new File([blob], from.file, { type: blob.type }))
      if (app?.app === 'video') closeApp()
      setPhoto(null)
      // Sem vídeo no palco e com os ajustes abertos: é lá que o primeiro quadro aparece.
      setShown(now => ({ ...now, video: null }))
      setTuning(true)
      go('video')
    } catch (err) {
      setError(message(err))
    }
  }

  // Ferramentas (Ampliar, Remover fundo) num resultado ou na foto do PC que está no palco.
  /** many: uma de várias (Editar com 2 ou 4 versões); quem chamou decide o erro e a foto no fim, se nenhuma deu certo. */
  async function useTool(from: Entry | Photo, title: string, label: string, call: (run: string, source: ToolSource) => Promise<Entry>, many = false): Promise<boolean> {
    const saved = 'file' in from
    const run = crypto.randomUUID()
    setLineupOpen(false)
    setError('')
    setAnnounce('')
    // A foto fecha ao entrar na fila e o endereço dela deixa de valer: a prévia usa uma cópia.
    const image = saved ? src(from) : URL.createObjectURL(new Blob([from.bytes as BlobPart]))
    enqueue(newRun(run, 'image', label, { title, image }))
    try {
      finish([await call(run, saved ? { file: from.file } : { image: from.bytes, name: from.name, width: from.width, height: from.height })])
      return true
    } catch (err) {
      if (many) return false
      setError(message(err))
      // Falhou ou foi cancelada: a foto do PC volta ao palco, em vez de sumir e precisar ser escolhida de novo. Só se a pessoa não
      // abriu outro resultado nesse meio-tempo (a aba Imagem ainda acompanha a fila): a foto antiga esconderia o escolhido.
      if (!saved && !awayRef.current.image) {
        setPhoto(now => now ?? { ...from, url: URL.createObjectURL(new Blob([from.bytes as BlobPart])) })
        setAway(a => awayFrom(a, 'image'))
      }
      return false
    } finally {
      leave(run)
      if (!saved) URL.revokeObjectURL(image)
    }
  }
  // Referências: foto do PC, resultado do histórico ou a foto aberta no palco. Começa como estilo; o papel muda no painel.
  // O painel só existe na aba Imagem, sem fluxo pronto aberto: escolher uma referência fecha o fluxo de imagem e vai para lá.
  const addRef = (url: string, ref: RefImage) => {
    clearGuide() // outro caminho: com Referências, quem gera é o Klein
    setRefs(list => (list.length >= MAX_REFS ? list : [...list, { id: crypto.randomUUID(), url, ref }]))
    setLevel('basic')
    if (app?.app === 'image') closeApp()
    if (view !== 'image') go('image')
  }
  const clearRefs = () =>
    setRefs(list => {
      for (const r of list) if (r.url.startsWith('blob:')) URL.revokeObjectURL(r.url)
      return []
    })
  const clearGuide = () => {
    if (guide?.url.startsWith('blob:')) URL.revokeObjectURL(guide.url)
    setGuide(null)
  }
  // A foto da guia: do PC, do Histórico ou a aberta no palco. Vale uma coisa só por vez: guia ou Referências.
  const putGuide = (url: string, source: GuideSource) => {
    clearRefs()
    clearGuide()
    setGuide(newGuide(url, source))
    setLevel('basic')
    if (app?.app === 'image') closeApp()
    if (view !== 'image') go('image')
  }
  async function pickGuide(file: File | undefined) {
    const p = file && (await readPhoto(file))
    if (p) putGuide(p.url, { image: p.bytes, width: p.width, height: p.height })
  }
  const useAsGuide = (from: Entry | Photo) =>
    'file' in from
      ? putGuide(src(from), { file: from.file, width: from.width, height: from.height })
      : putGuide(URL.createObjectURL(new Blob([from.bytes as BlobPart])), { image: from.bytes, width: from.width, height: from.height })
  async function pickRef(file: File | undefined) {
    const p = file && (await readPhoto(file))
    if (p) addRef(p.url, { kind: 'style', image: p.bytes, name: p.name, width: p.width, height: p.height })
  }
  const useAsRef = (from: Entry | Photo) =>
    'file' in from
      ? addRef(src(from), { kind: 'style', file: from.file })
      : addRef(URL.createObjectURL(new Blob([from.bytes as BlobPart])), { kind: 'style', image: from.bytes, name: from.name, width: from.width, height: from.height })
  const removeRef = (id: string) =>
    setRefs(list => {
      const gone = list.find(r => r.id === id)
      if (gone?.url.startsWith('blob:')) URL.revokeObjectURL(gone.url)
      return list.filter(r => r.id !== id)
    })
  const kindOf = (id: string, kind: RefKind) => setRefs(list => list.map(r => (r.id === id ? { ...r, ref: { ...r.ref, kind } } : r)))
  const nameOf = (from: Entry | Photo) => ('file' in from ? from.prompt : from.name)
  const upscale = (factor: 2 | 4, from: Entry | Photo, engine?: Upscaler) =>
    useTool(from, tr('Upscaling'), tr('Upscale {0}x: {1}', factor, nameOf(from)), (run, source) => window.api.upscale(run, { factor, ...(engine ? { engine } : {}), ...source }))
  /** Seleção pelo motor no Editar: a máscara cinza vira área pintada (alfa), pronta para a pintura. */
  async function selectIn(from: Entry | Photo, what: SelectWhat): Promise<string | null> {
    try {
      const source = 'file' in from ? { file: from.file } : { image: from.bytes, width: from.width, height: from.height }
      const gray = await window.api.select(typeof what === 'string' ? { ...source, what } : { ...source, what: 'point', x: what.x, y: what.y })
      const mask = await grayToAlpha(gray)
      if (!mask) setError(typeof what === 'string' ? tr('Nothing to select was found in this image.') : tr('No object found there. Try clicking closer to the middle of it.'))
      return mask
    } catch (err) {
      setError(message(err))
      return null
    }
  }
  const startEdit = (from: Entry | Photo) => {
    closeEdit()
    setError('')
    setEditText('')
    setLettering('')
    setEditing({ from, url: 'file' in from ? src(from) : URL.createObjectURL(new Blob([from.bytes as BlobPart])), strokes: [] })
    setAway(a => awayFrom(a, 'image'))
  }
  const closeEdit = () => {
    if (editing?.url.startsWith('blob:')) URL.revokeObjectURL(editing.url)
    setEditing(null)
  }
  // Com a seleção ainda rodando, Editar espera: a máscara chega depois e a edição sairia na imagem toda.
  const canEdit = !!editing && !selecting && (!!editText.trim() || (letterMode && !!lettering.trim())) && editor?.missing === 0
  async function runEdit() {
    if (!editing || !canEdit) return
    const { from, strokes } = editing
    const text = editText.trim()
    const words = letterMode ? lettering.trim() : ''
    const paint = await paintPng(strokes, from.width, from.height)
    if (paint) setLastPaint({ png: paint, ratio: from.width / from.height })
    // Várias versões: cada uma entra na fila com outra seed; basta uma dar certo para a pintura sair.
    const many = editCount > 1
    const runs = Array.from({ length: editCount }, () => useTool(from, words ? tr('Writing the text') : tr('Editing'), words ? tr('Text: {0}', words) : tr('Edit: {0}', text), (run, source) => window.api.edit(run, { ...source, text, paint, ...(words ? { lettering: words } : {}) }), many))
    const ok = (await Promise.all(runs)).some(Boolean)
    // Nenhuma das versões saiu: o aviso e a foto do PC voltam uma vez só.
    if (many && !ok) {
      setError(tr('The edit did not come out. Try again.'))
      if (!('file' in from) && !awayRef.current.image) setPhoto(now => now ?? { ...from, url: URL.createObjectURL(new Blob([from.bytes as BlobPart])) })
    }
    // Falhou ou foi cancelada: a pintura e o texto continuam lá para tentar de novo.
    if (ok)
      setEditing(now => {
        if (now?.from !== from) return now
        if (now.url.startsWith('blob:')) URL.revokeObjectURL(now.url) // a cópia da foto do PC não serve mais
        return null
      })
    else setAway(a => awayFrom(a, 'image'))
  }
  // Na primeira vez falta o modelo: a imagem espera o download e segue sozinha.
  const removeBackground = (from: Entry | Photo) => {
    if (cutter?.missing) return setCutWait({ from, downloading: false })
    setCutWait(null)
    void useTool(from, tr('Removing the background'), tr('Remove background: {0}', nameOf(from)), window.api.cutout)
  }
  useEffect(() => {
    if (cutWait?.downloading && cutter?.missing === 0) removeBackground(cutWait.from)
  }, [cutter]) // eslint-disable-line react-hooks/exhaustive-deps
  const cutNotice = cutWait && cutter && (
    <span className="confirm" role="group" aria-label={tr('Remove background')}>
      {cutWait.downloading ? (
        <>
          {modelDl[cutter.template] ? tr('Downloading the model · {0}%', modelDl[cutter.template].pct) + paceText(modelDl[cutter.template]) : tr('Starting the download…')}
          {modelDl[cutter.template] && (
            <button className="btn small" onClick={() => window.api.cancelDownload(cutter.template)}>
              {tr('Cancel')}
            </button>
          )}
        </>
      ) : (
        <>
          {tr('The first time, FramesUI downloads the model that removes backgrounds: {0}.', size(cutter.size))}
          <button className="btn small" onClick={() => setCutWait(null)} autoFocus>
            {tr('Cancel')}
          </button>
          <button
            className="btn small primary"
            onClick={() => {
              setCutWait({ ...cutWait, downloading: true })
              window.api.download(cutter.template).catch(err => (setError(message(err)), setCutWait(null)))
            }}
          >
            {tr('Download and remove')}
          </button>
        </>
      )}
    </span>
  )
  /** Lê e confere uma foto do PC (botão, arrastar ou colar); o que não dá para usar vira aviso na tela. */
  async function readPhoto(file: File): Promise<Photo | null> {
    try {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error(file.type)
      const bitmap = await createImageBitmap(file)
      const { width, height } = bitmap
      bitmap.close()
      setError('')
      return { url: URL.createObjectURL(file), bytes: new Uint8Array(await file.arrayBuffer()), name: file.name, width, height }
    } catch {
      setError(tr('I could not open this image. Use PNG, JPG or WEBP.'))
      return null
    }
  }
  async function openPhoto(file: File | undefined) {
    const got = file && (await readPhoto(file))
    if (!got) return
    closePhoto()
    closeEdit()
    setPhoto(got)
    setAway(a => awayFrom(a, 'image'))
  }
  const closePhoto = () => {
    if (photo) URL.revokeObjectURL(photo.url)
    setPhoto(null)
  }
  const editButton = (from: Entry | Photo) =>
    editor && (
      <button className="btn small" onClick={() => startEdit(from)} title={tr('Say what to change; painting the place is optional')}>
        <Icon size={15}>{icons.edit}</Icon>
        {tr('Edit')}
      </button>
    )
  // Fundo novo atrás de um recorte: cor, a foto desfocada ou um lugar descrito (Klein); a variação refaz a cena com outra seed.
  const backdrop = (from: Entry, kind: Backdrop, value: string) =>
    void useTool(from, tr('Changing the background'), tr('New background: {0}', nameOf(from)), run =>
      window.api.backdrop(run, { file: from.file, kind, ...(kind === 'color' ? { color: value } : kind === 'scene' ? { text: value } : {}) }),
    )
  const backdropAgain = (entry: Entry) => void useTool(entry, tr('Changing the background'), tr('New background: {0}', entry.prompt), run => window.api.backdrop(run, { again: entry.file }))
  /** Liga e desliga "O que mudou" no resultado aberto. */
  async function toggleChanged(entry: Entry) {
    if (changed?.file === entry.file) {
      URL.revokeObjectURL(changed.url)
      return setChanged(null)
    }
    try {
      const url = await changedView(src(entry), inputSrc(String(entry.changed)))
      setComparing(false)
      setChanged(now => {
        if (now) URL.revokeObjectURL(now.url)
        return { file: entry.file, url }
      })
    } catch {
      setError(tr('Could not show what changed in this edit.'))
    }
  }
  const editAgain = (entry: Entry) => void useTool(entry, tr('Editing'), tr('Edit: {0}', entry.prompt), run => window.api.edit(run, { again: entry.file }))
  // Expandir e Trocar a luz: o Klein refaz a imagem inteira; a variação usa a mesma original e o mesmo pedido.
  const expand = (from: Entry | Photo, format: ExpandFormat, text: string, anchor: ExpandAnchor) =>
    void useTool(from, tr('Expanding'), tr('Expand: {0}', nameOf(from)), (run, source) => window.api.expand(run, { ...source, format, text, anchor }))
  const relight = (from: Entry | Photo, light: Light | null, text: string, lightFrom: LightFrom | null) =>
    void useTool(from, tr('Changing the light'), tr('Relight: {0}', nameOf(from)), (run, source) => window.api.relight(run, { ...source, light, text, ...(lightFrom ? { from: lightFrom } : {}) }))
  const retouchAgain = (entry: Entry) =>
    void (entry.tool === 'expand'
      ? useTool(entry, tr('Expanding'), tr('Expand: {0}', entry.prompt), run => window.api.expand(run, { again: entry.file }))
      : useTool(entry, tr('Changing the light'), tr('Relight: {0}', entry.prompt), run => window.api.relight(run, { again: entry.file })))
  const retouchMenus = (from: Entry | Photo) =>
    editor && (
      <>
        <ExpandMenu
          key={`expand-${'file' in from ? from.file : from.url}`}
          id="expand"
          width={from.width}
          height={from.height}
          info={editor}
          download={modelDl[editor.template]}
          onDownload={() => window.api.download(editor.template, true).catch(err => setError(message(err)))}
          onCancelDownload={() => window.api.cancelDownload(editor.template)}
          onPick={(format, text, anchor) => expand(from, format, text, anchor)}
        />
        <RelightMenu
          key={`relight-${'file' in from ? from.file : from.url}`}
          id="relight"
          info={editor}
          download={modelDl[editor.template]}
          onDownload={() => window.api.download(editor.template, true).catch(err => setError(message(err)))}
          onCancelDownload={() => window.api.cancelDownload(editor.template)}
          onPick={(light, text, lightFrom) => relight(from, light, text, lightFrom)}
        />
      </>
    )
  const upscaleButton = (from: Entry | Photo) => {
    const film = 'file' in from && from.kind === 'video' ? from : null
    return (
      <UpscaleButton
        video={!!film}
        width={from.width}
        height={from.height}
        info={upscaler}
        downloads={modelDl}
        onPick={(factor, engine) => (film ? void upscaleVideo(film, factor, engine) : upscale(factor, from, engine))}
        onDownload={template => window.api.download(template).catch(err => setError(message(err)))}
        onCancelDownload={template => window.api.cancelDownload(template)}
      />
    )
  }

  // Devolve à tela todas as configurações de um resultado (inclusive a seed que saiu).
  function useSettings(entry: Pick<Entry, 'prompt' | 'seed' | 'params' | 'startImage'>, now = translate) {
    const p: SavedParams | undefined = entry.params
    setSeed(String(entry.seed))
    // As fotos de antes saem: um resultado sem referências volta a gerar com o modelo dele, e um com referências traz as suas.
    clearRefs()
    if (!p) {
      setPrompt(entry.prompt)
      return
    }
    setPrompt(p.ui.prompt)
    setStyle(p.ui.style)
    if (p.kind !== 'reference') setNegative(p.request.negative)
    if (p.kind === 'reference') {
      const r = p.request
      if (app?.app === 'image') closeApp()
      setFormat(r.format)
      setQuality(r.quality)
      setLevel('basic')
      setRefs((r.refs ?? []).map(ref => ({ id: crypto.randomUUID(), url: inputSrc(ref.imageName), ref })))
      if (view !== 'image') go('image')
      return
    }
    if (p.kind === 'app') {
      openApp(p.request.template, p.request)
      return
    }
    if (p.kind === 'image') {
      const r = p.request
      if (app?.app === 'image') closeApp() // senão Gerar rodaria o fluxo aberto, não o modelo deste resultado
      setModel(r.template ? TPL + r.template : r.model)
      setStrength(r.strength ?? 0.6)
      clearRefs() // senão Gerar iria pelo Klein, não por este modelo
      clearGuide()
      if (r.guide && 'imageName' in r.guide) {
        const { kind, strength, ...source } = r.guide
        setGuide({ ...newGuide(inputSrc(source.imageName), source), kind, strength })
      }
      setInImage(entry.startImage ? { url: `frames://input/${encodeURIComponent(entry.startImage)}`, bytes: null, name: entry.startImage } : null)
      setFormat(r.format)
      setQuality(r.quality)
      setSteps(r.steps)
      setBatch(r.batch)
      setCfg(r.cfg)
      setSampler(r.sampler)
      putLoras(r.template ? TPL + r.template : r.model, r.loras ?? (r.lora ? [r.lora] : []))
      // A chave Melhorar o prompt volta como estava no resultado: sem ela, o mesmo seed sai com outro texto.
      const enhance = savedEnhance(r)
      if (enhance !== null && enhance !== now.enhance) {
        setTranslate(t => ({ ...t, enhance }))
        window.api.setEnhance(enhance).catch(err => setError(message(err)))
      }
      // Melhor resultado também: com ele, a mesma seed dá as mesmas opções e a mesma escolhida.
      if (!!r.best !== now.best && now.sees) {
        const best = !!r.best
        setTranslate(t => ({ ...t, best }))
        window.api.setBest(best).catch(err => setError(message(err)))
      }
      if (view !== 'image') go('image')
    } else if (p.kind === 'video') {
      const r = p.request
      if (app?.app === 'video') closeApp()
      setVFormat(r.format)
      setVQuality(r.quality)
      setVSeconds(r.seconds)
      setVSteps(r.steps)
      putLoras(VIDEO_TEMPLATE, r.loras ?? [])
      setStartImage(entry.startImage ? { url: `frames://input/${encodeURIComponent(entry.startImage)}`, bytes: null, name: entry.startImage } : null)
      if (view !== 'video') go('video')
    }
  }

  async function openRecipe(r: Recipe | null) {
    if (!r) return setAlarm(tr('FramesUI could not read this link.'))
    // A mesma família em outra versão (inteira ou compacta, pela placa) serve.
    const found = imageModels.find(t => t.name === r.template) ?? imageModels.find(t => t.name === `${r.template}_int8` || `${t.name}_int8` === r.template)
    if (!found) return setAlarm(tr('This image was made with a model that is not in this version of FramesUI: {0}.', r.template))
    const yes = await confirmDelete({
      title: tr('Use the settings from this link?'),
      text: [
        r.prompt.length > 400 ? `${r.prompt.slice(0, 400)}…` : r.prompt,
        `${found.title} · ${r.format} · seed ${r.seed}`,
        tr('They replace what is in the Image tab. Nothing is generated until you click Generate.'),
      ],
      action: tr('Use settings'),
      safe: true,
    })
    if (!yes) return
    // O link que abriu o app chega antes das chaves guardadas: sem as de agora, Melhorar o prompt e Melhor resultado ficariam ligados.
    const now = await window.api.translator().catch(() => translate)
    setTranslate(now)
    const { prompt, style, seed, ...request } = r
    useSettings({
      prompt,
      seed,
      params: { kind: 'image', request: { ...request, model: '', template: found.name, seed, prompt, loras: [], enhance: false, best: false }, ui: { prompt, style } },
    }, now)
  }

  function copyLink(link: string) {
    if (link === 'long') return setAlarm(tr('This description is too long to fit in a link.'))
    window.api.copyText(link).then(
      () => {
        setToast(tr('Link copied. Whoever opens it sees the description.'))
        setTimeout(() => setToast(''), 3500)
      },
      err => setAlarm(message(err)),
    )
  }

  // Leva o fluxo exato de um resultado para o editor de nós.
  async function openInFlow(entry: Entry) {
    try {
      const graph = await window.api.entryGraph(entry.file)
      if (!graph) return setError(tr('This result has no saved workflow.'))
      setIncoming({ key: Date.now(), name: entry.prompt.slice(0, 40) || tr('Result'), json: graph })
      go('flow')
    } catch (err) {
      setError(message(err))
    }
  }

  const onPromptKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.repeat) void (editOpen ? runEdit() : idle ? press() : generate()) // tecla presa não enche a fila
  }

  // A ideia da cena que está no destaque vira o pedido. Sem quem traduza, vai em inglês, que é o que os modelos entendem.
  const idea = () => (anyLanguage ? tr(SCENES[scene].idea) : SCENES[scene].idea)
  const takeIdea = () => {
    setPrompt(idea())
    document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus()
  }
  // No Início o botão nunca fica apagado: sem texto, ele traz a ideia da cena; faltando outra coisa (o modelo, a guia), abre onde ela se resolve.
  const press = () => {
    if (canGenerate) return void generate()
    if (!prompt.trim()) return takeIdea()
    setTuning(true)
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
      setToast(tr('Image copied'))
      setTimeout(() => {
        setCopied(false)
        setToast('')
      }, 1800)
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

  // Salva o resultado na pasta da pessoa (Ajustes > Onde salvar), organizado por tipo e mês.
  async function saveResult(entry: Entry) {
    try {
      const saved = await window.api.saveResult(entry.file)
      const mark = (c: Entry | null) => (c && c.file === entry.file ? { ...c, saved } : c)
      setHistory(h => h.map(e => (e.file === entry.file ? { ...e, saved } : e)))
      setShown(s => ({ image: mark(s.image), video: mark(s.video) }))
      setAnnounce(tr('Saved in your results folder.'))
    } catch (err) {
      setError(message(err))
    }
  }

  async function undoTrash() {
    if (!undo || undo.busy) return
    setUndo({ ...undo, busy: true })
    try {
      const r = await window.api.trashUndo({ files: undo.files })
      setHistory(r.list)
      if (r.missing) setAlarm(trn(r.missing, '{0} result could not be brought back from the Recycle Bin.', '{0} results could not be brought back from the Recycle Bin.'))
      if (r.back) {
        setToast(trn(r.back, '{0} result is back in the History', '{0} results are back in the History'))
        setTimeout(() => setToast(''), 3000)
      }
    } catch (err) {
      setAlarm(message(err))
    } finally {
      setUndo(null)
    }
  }

  // Manda o resultado para a Lixeira do Windows (dá para recuperar de lá) e tira do histórico.
  async function trash(entry: Entry) {
    setConfirmTrash(false)
    // Tira da tela antes: um vídeo tocando segura o arquivo e o Windows recusaria mandar para a Lixeira.
    const before = shown
    const drop = (c: Entry | null) => (c?.file === entry.file ? null : c)
    setShown(s => ({ image: drop(s.image), video: drop(s.video) }))
    try {
      // O vídeo sai da página antes de pedir: espera a tela desenhar sem ele.
      await new Promise(done => requestAnimationFrame(() => setTimeout(done, 0)))
      setHistory(await window.api.trash(entry.file))
      setUndo({ files: [entry.file] })
    } catch (err) {
      setShown(before)
      setError(message(err))
    }
  }

  // Vários de uma vez (Selecionar, no Histórico e nos Favoritos), em partes. Saem da tela antes, como o de um só; o que não deu para
  // apagar volta com a lista do disco.
  const trashMany = useCallback<DeleteMany>(async (entries, copies, step) => {
    const files = entries.map(e => e.file)
    const going = new Set(files)
    const drop = (c: Entry | null) => (c && going.has(c.file) ? null : c)
    setAlarm('')
    setShown(s => ({ image: drop(s.image), video: drop(s.video) }))
    setAgentOpen(drop)
    setHistory(h => h.filter(e => !going.has(e.file)))
    const gone: string[] = []
    let failed = 0
    let kept = 0
    try {
      await new Promise(done => requestAnimationFrame(() => setTimeout(done, 0)))
      for (let i = 0; i < files.length; i += 20) {
        const part = files.slice(i, i + 20)
        const r = await window.api.trashMany({ files: part, copies })
        failed += r.failed.length
        kept += r.kept
        gone.push(...part.filter(f => !r.failed.includes(f)))
        if (!step(Math.min(files.length, i + 20))) break
      }
      if (failed || kept)
        setAlarm(
          [
            failed && trn(failed, '{0} result could not be deleted. It may be open in another program.', '{0} results could not be deleted. They may be open in another program.'),
            kept && trn(kept, '{0} copy in your results folder could not be deleted.', '{0} copies in your results folder could not be deleted.'),
          ]
            .filter(Boolean)
            .join(' '),
        )
    } catch (err) {
      setAlarm(message(err))
    } finally {
      await window.api.history().then(setHistory, () => {})
    }
    if (gone.length) setUndo({ files: gone })
  }, [])

  // Abre um fluxo pronto no modo simples (aba Imagem ou Vídeo). Com request: volta as configurações de um resultado.
  async function openApp(name: string, request?: Extract<SavedParams, { kind: 'app' }>['request']) {
    try {
      const info = await window.api.appSpec(name)
      const value = (kind: string) => info.controls.find(c => c.kind === kind)?.value
      setApp(info)
      if (request) putLoras(`app:${info.name}`, request.loras ?? [])
      setAppImages(
        Object.fromEntries(
          Object.entries(request?.images ?? {}).map(([k, v]) => [k, { url: `frames://input/${encodeURIComponent(v.name)}`, bytes: null, name: v.name }]),
        ),
      )
      setAppFormat(request?.format ?? String(value('format') ?? '1:1'))
      setAppSeconds(request?.seconds ?? Number(value('duration') ?? 3))
      setPrompt(request?.text ?? (prompt.trim() ? prompt : String(value('text') ?? '')))
      setNegative(request?.negative ?? String(value('negative') ?? ''))
      if (!request?.add) setStyle('') // resultado antigo: o estilo já está dentro do texto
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
    // O vídeo é conferido no processo principal: o navegador não abre todos os que o motor abre (HEVC de celular).
    const video = id.startsWith('video:')
    const bytes = video && file.size <= MAX_CLIP_MB * 2 ** 20 ? await file.arrayBuffer().catch(() => null) : null
    if (video && !bytes) return setError(tr('The video is invalid or too large (up to {0} MB).', MAX_CLIP_MB))
    const got = bytes ? { url: URL.createObjectURL(file), bytes: new Uint8Array(bytes), name: file.name } : await readPhoto(file)
    if (!got) return
    setError('')
    const old = appImages[id]
    if (old?.bytes) URL.revokeObjectURL(old.url)
    setAppImages(list => ({ ...list, [id]: got }))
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
    const got = file && (await readPhoto(file))
    if (!got) return
    if (startImage) URL.revokeObjectURL(startImage.url)
    setStartImage(got)
  }
  const clearStart = () => {
    if (startImage) URL.revokeObjectURL(startImage.url)
    setStartImage(null)
  }
  async function pickIn(file: File | undefined) {
    const got = file && (await readPhoto(file))
    if (!got) return
    if (inImage) URL.revokeObjectURL(inImage.url)
    setInImage(got)
  }
  const clearIn = () => {
    if (inImage) URL.revokeObjectURL(inImage.url)
    setInImage(null)
  }

  // A foto do palco vira o ponto de partida da próxima geração (o painel mostra ela e a força da mudança).
  const startFromPhoto = () => {
    if (inImage) URL.revokeObjectURL(inImage.url)
    clearGuide() // vale uma coisa só por vez: com a guia ligada, a imagem de entrada seria ignorada
    setInImage(photo)
    setPhoto(null)
    setLevel('basic')
  }

  // Arrastar ou colar uma foto: abre no palco, ou entra onde a aba pede uma imagem (primeiro quadro do vídeo, fluxo aberto).
  const appSlots = appActive ? app!.controls.filter(c => c.kind === 'image' || c.kind === 'video') : []
  const appMaxSeconds = (appActive && app!.controls.find(c => c.kind === 'duration')?.max) || 10
  const dropText = boot && view === 'agent'
    ? tr('Drop to give the photo to Cue')
    : !boot || (view !== 'image' && view !== 'video') || videoGate
    ? null
    : appSlots.length
      ? tr('Drop to use it in the workflow')
      : !isVideo
        ? tr('Drop to open the photo')
        : appActive
          ? null // este fluxo de vídeo não recebe imagem
          : tr('Drop to use it as the first frame')
  /** Foto do PC no Agente: redesenhada em PNG (de pé, sem os dados da câmera), entra no Histórico e fica aberta na conversa. */
  async function photoForAgent(file: File) {
    setAgentSnack(old => {
      if (old) URL.revokeObjectURL(old.url)
      return { url: URL.createObjectURL(file), at: Date.now() }
    })
    try {
      const entry = await window.api.agentPhoto({ name: file.name, image: await asPng(file) })
      addSaved([entry])
      setAgentOpen(entry)
    } catch (err) {
      setAlarm(message(err))
    }
  }
  const takePhoto = (file: File | undefined) => {
    if (!file || !dropText) return
    if (view === 'agent') return void photoForAgent(file)
    // Foto nova com o Editar aberto e pintado: a pintura se perderia sem a pessoa pedir.
    if (editOpen && editing?.strokes.length) return setError(tr('Close Edit before opening another photo, or the painting is lost.'))
    if (appSlots.length) void pickAppImage((appSlots.find(c => !appImages[c.id]) ?? appSlots[0]).id, file)
    else void (isVideo ? pickStart(file) : openPhoto(file))
  }
  const takeRef = useRef(takePhoto)
  takeRef.current = takePhoto
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find(f => f.type.startsWith('image/'))
      // Copiado com texto junto (Word, navegador) e o cursor num campo: cola o texto, como sempre.
      const typing = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement
      if (!file || (typing && e.clipboardData!.types.includes('text/plain'))) return
      takeRef.current(file)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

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

  async function changeLang(next: string) {
    try {
      const got = await window.api.setLang(next)
      setLang(got.lang)
      document.documentElement.lang = got.lang
      setError('')
      setLangSetting(got.setting)
      // O fluxo aberto vem com os textos prontos do processo principal.
      if (app) setApp(await window.api.appSpec(app.name))
    } catch (err) {
      setError(message(err))
    }
  }

  // Cabe na placa? Download inteiro (modelo, texto e VAE) contra a memória da placa e do PC, os dois lidos do motor e do sistema.
  const fitOf = (bytes: number) => (boot ? fitOf_(bytes, boot.vramGb, boot.ramGb) : null)

  /** stay: mostra o resultado sem trocar de tela (a pessoa já foi para outra depois do clique). */
  const open = (entry: Entry, stay = false) => {
    if (entry.kind === 'audio') {
      setSoundOpen({ ...entry })
      if (!stay) go('sound')
      return
    }
    setLineupOpen(false)
    setError('') // o erro de antes era de outro resultado
    setAway(a => awayFrom(a, entry.kind === 'video' ? 'video' : 'image'))
    if (entry.kind !== 'video') closeEdit()
    if (entry.kind !== 'video') closePhoto()
    show(entry)
    if (!stay) go(entry.kind === 'video' ? 'video' : 'image')
  }

  // Abrir com a transição do resultado: open roda só no quadro seguinte. Um clique em outra tela nesse intervalo vale mais.
  const openSoon = (entry: Entry) => {
    const at = navSeq.current
    transition(() => open(entry, navSeq.current !== at))
  }
  const openRef = useRef(open)
  openRef.current = open
  const openEntry = useCallback((e: Entry) => openRef.current(e), [])

  // Nenhum modelo de imagem no PC: um clique baixa o indicado para a placa e gera a primeira imagem quando ele chega.
  const starter = boot && !boot.models.length && imageModels.length > 0 && imageModels.every(t => t.missing) ? starterOf(imageModels, boot.vramGb, boot.ramGb) : undefined
  const starterFull = !!starter && !!status && status.diskFreeGb * 2 ** 30 < starter.size
  const beginWith = (name: string) => {
    setError('')
    setModel(TPL + name)
    if (!prompt.trim()) setPrompt((chosenStyle ?? STYLES[0]).example)
    setFirstModel(name)
    window.api.download(name, true).catch(err => {
      setError(message(err))
      setFirstModel(null)
    })
  }
  useEffect(() => {
    if (!firstModel || imageModels.find(t => t.name === firstModel)?.missing !== 0) return
    setFirstModel(null)
    // Na aba Vídeo, num fluxo aberto ou com outro modelo escolhido, a pessoa já está em outra coisa: o modelo só fica pronto.
    if (!isVideo && !appActive && tplName === firstModel) void generate()
  }, [firstModel, imageModels]) // eslint-disable-line react-hooks/exhaustive-deps

  // O modelo indicado para começar já traz um tradutor.
  const anyLanguage = getLang() === 'en' || (translate.on && (translate.ready || /z_image/.test(starter?.name ?? '')))
  const modeName = boot?.memory.mode === 'economy' ? tr('Economy') : tr('Maximum quality')
  const favorites = useMemo(() => history.filter(e => e.fav), [history])
  const favNames = thumbNames(favorites.slice(0, 4))
  const recents = history.slice(0, idle ? 14 : 8)
  const recentNames = thumbNames(recents)
  const thumbFor = (m: string) => {
    if (m.startsWith(TPL)) return `frames://template/${encodeURIComponent(`${m.slice(TPL.length)}-1.webp`)}`
    // A primeira imagem feita com ele (o histórico vem do mais novo): a miniatura não muda a cada geração.
    const made = history.findLast(e => e.model === m)
    return made ? src(made) : editorial
  }
  const fill = (value: number, min: number, max: number) => ({ '--fill': `${((value - min) / (max - min)) * 100}%` }) as CSSProperties
  const shape = (isVideo ? VIDEO_FORMATS.find(x => x.key === vFormat) : FORMATS.find(x => x.key === format)) ?? FORMATS[0]
  // A tela da instalação cobre o app: até o motor ligar, o teclado também não alcança o que está atrás dela.
  const opening = setupRan.current && !settled && !bootError && !preflight.length
  const covered = opening && !boot
  const homeActive = view === 'image' || view === 'video' || view === 'flow'
  const tabIndex = TABS.indexOf(view as (typeof TABS)[number])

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
      {diagCopied ? tr('Diagnostics copied') : tr('Copy diagnostics')}
    </button>
  )

  const starterCard = starter && !isVideo && !appActive && (
    <section className="starter" aria-label={tr('First image')}>
      <img src={`frames://template/${encodeURIComponent(`${starter.name}-1.webp`)}`} alt="" />
      <div>
        <h2>{tr('Make your first image with {0}', starter.title)}</h2>
        <p>
          {[tr('One download of {0}', gbs(starter.size)), fitOf(starter.size)?.text].filter(Boolean).join(' · ')}
        </p>
        {starterFull && <p className="warn">{tr('There is not enough space on {0}: {1} GB free.', status!.disk, num(status!.diskFreeGb))}</p>}
      </div>
      {starter.name in modelDl || firstModel ? (
        <Download
          label={tr('Downloading {0}', starter.title)}
          text={modelDl[starter.name] ? downloadText(modelDl[starter.name]) : tr('Starting the download…')}
          pct={modelDl[starter.name]?.pct ?? 0}
          waiting={!!modelDl[starter.name] && halted(modelDl[starter.name])}
          // Antes do primeiro aviso (motor acordando) ainda não há download para cancelar.
          onCancel={modelDl[starter.name] ? () => window.api.cancelDownload(starter.name) : undefined}
        >
          {firstModel && <small>{tr('The image starts on its own when it finishes. You can change the text until then.')}</small>}
        </Download>
      ) : (
        <button className="btn primary" onClick={() => beginWith(starter.name)} disabled={starterFull}>
          <Icon>{icons.download}</Icon>
          {tr('Download and generate')}
        </button>
      )}
    </section>
  )

  const panel = (
      <aside className="panel" aria-label={idle ? tr('Fine settings') : tr('Settings')} hidden={!showPanel} inert={idle && !tuning}>
        {/* Com um resultado na tela, o painel é o que vai sair na próxima vez (o que fez a imagem está na legenda). */}
        {!editOpen && (
          <h2 className="panel-title">
            {idle ? tr('Fine settings') : tr('Configuration')}
            {idle ? (
              <button className="icon-btn" onClick={() => setTuning(false)} aria-label={tr('Close')} title={tr('Close')}>
                <Icon>{icons.remove}</Icon>
              </button>
            ) : (
              <Icon>{icons.sliders}</Icon>
            )}
          </h2>
        )}
        {/* O painel é a próxima geração, não o resultado aberto: dito em uma linha, com o atalho para trazer as configurações dele. */}
        {!editOpen && !showLineup && current && !live && !photo && (
          <p className="panel-next">
            {isVideo ? tr('For the next video.') : tr('For the next image.')}{' '}
            {!current.tool && current.params && (
              <button className="link" onClick={() => useSettings(current)}>
                {tr('Use the ones from this result')}
              </button>
            )}
          </p>
        )}
        {editOpen && editor ? (
          <div className="field">
            <span>{tr('Model')}</span>
            <div className="model-card">
              <img src={thumbFor(TPL + editor.template)} alt="" />
              <span>
                <b>{editor.title}</b>
                <small>{`${gbs(editor.size)} · ${editor.missing ? tr('not downloaded') : tr('installed')}`}</small>
              </span>
            </div>
            {fitOf(editor.size) && <small className={fitOf(editor.size)!.level === 'ok' ? undefined : 'warn'}>{fitOf(editor.size)!.text}.</small>}
            {editor.missing > 0 &&
              (editor.template in modelDl ? (
                <Download label={tr('Downloading {0}', tr('Edit'))} text={downloadText(modelDl[editor.template])} pct={modelDl[editor.template].pct} waiting={halted(modelDl[editor.template])} onCancel={() => window.api.cancelDownload(editor.template)} />
              ) : (
                <button className="btn small" onClick={() => window.api.download(editor.template, true).catch(err => setError(message(err)))}>
                  <Icon size={15}>{icons.download}</Icon>
                  {tr('Download {0}', gbs(editor.toGet))}
                </button>
              ))}
            <small>{tr('What is outside the change keeps the pixels of the original. Text between quotes is written in the image as it is.')}</small>
            {/* Seleção por clique (SAM 3.1): um clique no objeto pinta ele inteiro. Baixa na primeira vez. */}
            {picker && picker.missing > 0 && (
              <div className="pick-download">
                <span>{tr('Click to select an object')}</span>
                {picker.template in modelDl ? (
                  <Download label={tr('Downloading {0}', tr('Click to select an object'))} text={downloadText(modelDl[picker.template])} pct={modelDl[picker.template].pct} waiting={halted(modelDl[picker.template])} onCancel={() => window.api.cancelDownload(picker.template)} />
                ) : (
                  <button className="btn small" onClick={() => window.api.download(picker.template, true).catch(err => setError(message(err)))}>
                    <Icon size={15}>{icons.download}</Icon>
                    {tr('Download {0}', gbs(picker.size))}
                  </button>
                )}
              </div>
            )}
          </div>
        ) : appActive ? (
          <>
            <div className="app-head">
              {app!.thumb && <img src={app!.thumb} alt="" />}
              <div>
                <b>{app!.title}</b>
                <small>{app!.summary}</small>
              </div>
            </div>
            <div className="app-links">
              <button className="btn small" onClick={() => openTemplate(app!.name, app!.title)}>
                <Icon size={15}>{icons.flow}</Icon>
                {tr('View nodes')}
              </button>
              <button className="btn small" onClick={closeApp}>
                <Icon size={15}>{icons.remove}</Icon>
                {tr('Close workflow')}
              </button>
            </div>

            {app!.note && <small className="app-license">{tr(app!.note)}.</small>}
            {app!.missing.length > 0 && (
              <div className="app-missing" role="status">
                <p>
                  {trn(app!.missing.length, '{0} file missing for this workflow · {1} in total', '{0} files missing for this workflow · {1} in total', gbs(app!.size))}
                </p>
                {fitOf(app!.size) && <small data-level={fitOf(app!.size)!.level}>{fitOf(app!.size)!.text}.</small>}
                {app!.name in modelDl ? (
                  <Download label={tr('Downloading {0}', app!.title)} text={downloadText(modelDl[app!.name])} pct={modelDl[app!.name].pct} waiting={halted(modelDl[app!.name])} onCancel={() => window.api.cancelDownload(app!.name)} />
                ) : (
                  <button className="btn small primary" onClick={() => window.api.download(app!.name).catch(err => setError(message(err)))}>
                    <Icon size={15}>{icons.download}</Icon>
                    {tr('Download all')}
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
                      <FileButton onFile={f => pickAppImage(c.id, f)}>
                        {tr('Change')}
                      </FileButton>
                    </div>
                  ) : (
                    <FileButton onFile={f => pickAppImage(c.id, f)}>
                      <Icon size={15}>{icons.image}</Icon>
                      {tr('Choose image')}
                    </FileButton>
                  )}
                </div>
              ))}

            {app!.controls
              .filter(c => c.kind === 'video')
              .map(c => (
                <div className="field" key={c.id}>
                  <span>{c.label}</span>
                  {appImages[c.id] ? (
                    <div className="start-img">
                      <video src={appImages[c.id].url} aria-label={appImages[c.id].name} preload="metadata" muted />
                      <FileButton accept="video/mp4,video/quicktime" onFile={f => pickAppImage(c.id, f)}>
                        {tr('Change')}
                      </FileButton>
                    </div>
                  ) : (
                    <FileButton accept="video/mp4,video/quicktime" onFile={f => pickAppImage(c.id, f)}>
                      <Icon size={15}>{icons.video}</Icon>
                      {tr('Choose video')}
                    </FileButton>
                  )}
                  {c.max && <small>{tr('This workflow uses the first {0} seconds.', c.max)}</small>}
                </div>
              ))}

            {appHas('format') && (
              <fieldset className="field">
                <legend>{tr('Format')}</legend>
                <div className="formats">
                  {FORMATS.map(f => (
                    <button key={f.key} aria-pressed={appFormat === f.key} onClick={() => setAppFormat(f.key)} title={tr(f.label)}>
                      <i style={{ width: f.w, height: f.h }} />
                      {f.key}
                    </button>
                  ))}
                </div>
                <small>{tr("Keeps the workflow's pixel count; only the proportion changes.")}</small>
              </fieldset>
            )}

            {appHas('duration') && (
              <label className="field">
                <span>
                  {tr('Duration')} <output>{Math.min(appSeconds, appMaxSeconds)}s</output>
                </span>
                {/* O teto vem do fluxo (o Causal Forcing para em 5 s); sem teto, 10. */}
                <input type="range" min={1} max={appMaxSeconds} value={Math.min(appSeconds, appMaxSeconds)} onChange={e => setAppSeconds(Number(e.target.value))} style={fill(Math.min(appSeconds, appMaxSeconds), 1, appMaxSeconds)} />
                <small>{tr('More seconds take much longer to generate.')}</small>
              </label>
            )}

            {appHas('negative') && (
              <label className="field">
                <span>{tr('Avoid')}</span>
                <textarea value={negative} onChange={e => setNegative(e.target.value)} rows={3} maxLength={5000} />
              </label>
            )}

            {appHas('seed') && (
              <div className="field">
                <span>{tr('Seed')}</span>
                <div className="with-action">
                  <input type="text" inputMode="numeric" value={seed} onChange={e => setSeed(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder={tr('Random')} aria-label={tr('Seed')} />
                  <button className="btn icon" onClick={() => setSeed(String(Math.floor(Math.random() * 2 ** 32)))} title={tr('Pick a random seed')} aria-label={tr('Pick a random seed')}>
                    <Icon>{icons.dice}</Icon>
                  </button>
                </div>
                <small>{tr('The same number repeats the same result.')}</small>
              </div>
            )}
            {loraField}
          </>
        ) : isVideo ? (
          <>
            <div className="field">
              <span>{tr('Model')}</span>
              <label className="model-card">
                <img src={`frames://template/${VIDEO_TEMPLATE}-1.webp`} alt="" />
                <span>
                  <b>Wan 2.2 5B</b>
                  <small>{tr('Video · text and image to video')}</small>
                </span>
                <Icon size={14}>{icons.caret}</Icon>
                <select value={VIDEO_TEMPLATE} onChange={e => openApp(e.target.value)} disabled={!boot} aria-label={tr('Video model')}>
                  <option value={VIDEO_TEMPLATE}>{tr('Wan 2.2 5B · text and image to video')}</option>
                  {VIDEO_APPS.map(v => (
                    <option key={v.name} value={v.name}>{tr(v.label)}</option>
                  ))}
                </select>
              </label>
            </div>

            <fieldset className="field">
              <legend>{tr('Format')}</legend>
              <div className="formats three">
                {VIDEO_FORMATS.map(f => (
                  <button key={f.key} aria-pressed={vFormat === f.key} onClick={() => setVFormat(f.key)} title={tr(f.label)}>
                    <i style={{ width: f.w, height: f.h }} />
                    {f.key}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="field">
              <legend>
                {tr('Quality')} <output>{VIDEO_SIZES[vFormat][vQuality].join(' × ')}</output>
              </legend>
              <div className="tabs slide wide" style={{ '--i': vQuality === 'draft' ? 0 : 1, '--n': 2 } as CSSProperties}>
                <button aria-pressed={vQuality === 'draft'} onClick={() => setVQuality('draft')}>{tr('Draft')}</button>
                <button aria-pressed={vQuality === 'full'} onClick={() => setVQuality('full')}>{tr('Standard')}</button>
              </div>
              <small>{tr("Standard is 720p, the model's native size, and takes much longer.")}</small>
              {vQuality === 'full' && !!boot && boot.vramGb > 0 && boot.vramGb < 12 && (
                <small className="warn">{tr('Your card has {0} GB: 720p may not fit. Prefer Draft or fewer seconds.', boot.vramGb)}</small>
              )}
            </fieldset>

            <fieldset className="field">
              <legend>
                {tr('Duration')} <output>{vSeconds}s</output>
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
                {tr('Steps')} <output>{vSteps}</output>
              </span>
              <input type="range" min={10} max={40} value={vSteps} onChange={e => setVSteps(Number(e.target.value))} style={fill(vSteps, 10, 40)} />
              <small>{tr('More steps, more detail and more time.')}</small>
            </label>

            <div className="field">
              <span>{tr('First frame')}</span>
              {startImage ? (
                <div className="start-img">
                  <img src={startImage.url} alt={tr('First frame of the video')} />
                  <button className="btn small" onClick={clearStart}>{tr('Remove')}</button>
                </div>
              ) : (
                <FileButton onFile={f => pickStart(f)}>
                  <Icon size={15}>{icons.image}</Icon>
                  {tr('Choose image')}
                </FileButton>
              )}
              <small>{tr('Optional. It becomes the first frame of the video.')}</small>
            </div>

            <label className="field">
              <span>{tr('Avoid')}</span>
              <textarea value={negative} onChange={e => setNegative(e.target.value)} placeholder={tr("Empty uses the model's default")} rows={3} maxLength={5000} />
            </label>
            {loraField}
          </>
        ) : (
          <>
        <div className="tabs slide wide" role="group" aria-label={tr('Settings level')} style={{ '--i': level === 'basic' ? 0 : 1, '--n': 2 } as CSSProperties}>
          <button aria-pressed={level === 'basic'} onClick={() => setLevel('basic')}>{tr('Basic')}</button>
          <button aria-pressed={level === 'advanced'} onClick={() => setLevel('advanced')}>{tr('Advanced')}</button>
        </div>
        {/* Seed fixa (veio de "Usar ajustes") fica à vista no Básico, onde o campo não aparece: senão toda geração repetiria a mesma. */}
        {level === 'basic' && !useRefs && !others.length && myLoras.length > 0 && (
          <div className="seed-chip" data-lora-chip>
            <span>{trn(myLoras.length, '{0} LoRA on', '{0} LoRAs on')}</span>
            <button className="btn small icon-only" onClick={() => putLoras(loraKey, [])} title={tr('Remove all LoRAs')} aria-label={tr('Remove all LoRAs')}>
              <Icon size={14}>{icons.remove}</Icon>
            </button>
          </div>
        )}
        {level === 'basic' && seed && (
          <div className="seed-chip">
            <span>{tr('Fixed seed: {0}', seed)}</span>
            <button className="btn small icon-only" onClick={() => setSeed('')} title={tr('Use a random seed')} aria-label={tr('Use a random seed')}>
              <Icon size={14}>{icons.remove}</Icon>
            </button>
          </div>
        )}

        {level === 'basic' ? (
          <>
            {/* Referências: com fotos aqui, o FLUX.2 Klein gera seguindo cada uma, e o seletor de modelo sai de cena. */}
            <fieldset className="field refs-field" data-empty={refs.length === 0 || undefined}>
              <legend>
                {tr('References')} {refs.length > 0 && <output>{`${refs.length}/${MAX_REFS}`}</output>}
              </legend>
              {refs.length > 0 && (
                <ul className="refs">
                  {refs.map((r, i) => (
                    <li key={r.id}>
                      <img src={r.url} alt={tr('Reference {0}', i + 1)} />
                      <select value={r.ref.kind} onChange={e => kindOf(r.id, e.target.value as RefKind)} aria-label={tr('What to keep from reference {0}', i + 1)}>
                        <option value="character">{tr('The person')}</option>
                        <option value="style">{tr('The style')}</option>
                        <option value="product">{tr('The product')}</option>
                      </select>
                      <button className="btn icon" onClick={() => removeRef(r.id)} title={tr('Remove')} aria-label={tr('Remove reference {0}', i + 1)}>
                        <Icon size={15}>{icons.remove}</Icon>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {refs.length < MAX_REFS && (
                <FileButton onFile={f => pickRef(f)}>
                  <Icon size={15}>{icons.refs}</Icon>
                  {refs.length ? tr('Add another photo') : tr('Add a photo')}
                </FileButton>
              )}
              <small>
                {refs.length
                  ? tr('FLUX.2 Klein generates this image, keeping from each photo what you chose.')
                  : tr('Optional. Keep a person, a style or a product from your photos in the new image.')}
              </small>
              {refs.length > 0 &&
                editor &&
                editor.missing > 0 &&
                (editor.template in modelDl ? (
                  <Download label={tr('Downloading {0}', editor.title)} text={downloadText(modelDl[editor.template])} pct={modelDl[editor.template].pct} waiting={halted(modelDl[editor.template])} onCancel={() => window.api.cancelDownload(editor.template)} />
                ) : (
                  <button className="btn small" onClick={() => window.api.download(editor.template, true).catch(err => setError(message(err)))}>
                    <Icon size={15}>{icons.download}</Icon>
                    {tr('Download {0}', gbs(editor.toGet))}
                  </button>
                ))}
            </fieldset>

            <div className="field" hidden={useRefs}>
              <span>{tr('Model')}</span>
              <label className="model-card">
                <img src={thumbFor(model)} alt="" />
                <span>
                  <b>{tpl ? tpl.title : model && !tplName ? modelName(model) : tr('No model')}</b>
                  <small>{tpl ? `${gbs(tpl.size)} · ${tpl.missing ? tr('not downloaded') : tr('installed')}` : model ? tr('Image · installed') : tr('Choose a model')}</small>
                </span>
                <Icon size={14}>{icons.caret}</Icon>
                {/* A lista nativa abre por cima do card: acessível pelo teclado e pelo leitor de tela. */}
                <select value={model} onChange={e => setModel(e.target.value)} disabled={!boot} aria-label={tr('Model')}>
                  {!model && <option value="">{tr('Choose a model')}</option>}
                  <optgroup label={tr('On this computer')}>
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
                    <optgroup label={tr('To download')}>
                      {imageModels
                        .filter(t => t.missing)
                        .map(t => (
                          <option key={t.name} value={TPL + t.name}>
                            {t.title} · {gbs(t.size)}
                            {fitOf(t.size) ? ` · ${fitOf(t.size)!.short}` : ''}
                          </option>
                        ))}
                    </optgroup>
                  )}
                </select>
              </label>
              {tpl && fitOf(tpl.size) && <small className={fitOf(tpl.size)!.level === 'ok' ? undefined : 'warn'}>{fitOf(tpl.size)!.text}.</small>}
              {tpl?.note && <small>{tr(tpl.note)}.</small>}
              {tpl && tpl.missing > 0 &&
                (tplName && tplName in modelDl ? (
                  <Download label={tr('Downloading {0}', tpl.title)} text={downloadText(modelDl[tplName])} pct={modelDl[tplName].pct} waiting={halted(modelDl[tplName])} onCancel={() => window.api.cancelDownload(tplName)} />
                ) : (
                  <button className="btn small" onClick={() => tplName && window.api.download(tplName, true).catch(err => setError(message(err)))}>
                    <Icon size={15}>{icons.download}</Icon>
                    {tr('Download {0}', gbs(tpl.size))}
                  </button>
                ))}
            </div>

            {/* Comparar: os outros modelos do PC entram ao lado, com o mesmo pedido e a mesma seed. */}
            {!useRefs && !guideOn && installed.includes(model) && installed.length > 1 && !compareOpen && others.length === 0 && (
              <button className="link compare-open" onClick={() => setCompareOpen(true)}>
                <Icon size={16} weight="bold">{icons.plus}</Icon>
                {tr('Compare models')}
              </button>
            )}
            {!useRefs && !guideOn && installed.includes(model) && installed.length > 1 && (compareOpen || others.length > 0) && (
              <fieldset className="field">
                <legend>
                  {tr('Compare with')} {others.length > 0 && <output>{trn(others.length + 1, '{0} model', '{0} models')}</output>}
                </legend>
                <div className="rivals">
                  {installed
                    .filter(m => m !== model)
                    .map(m => {
                      const on = others.includes(m)
                      return (
                        <button
                          key={m}
                          className="btn small"
                          aria-pressed={on}
                          disabled={!on && others.length >= MAX_COMPARE - 1}
                          onClick={() => setRivals(r => toggleRival(liveRivals(r, installed, model), m, model))}
                        >
                          <Icon size={15} weight={on ? 'fill' : 'regular'}>{on ? icons.boxOn : icons.box}</Icon>
                          {titleOf(m)}
                        </button>
                      )
                    })}
                </div>
                <small>{tr('Same text, format and seed in each model, one after the other. Up to {0} models.', MAX_COMPARE)}</small>
              </fieldset>
            )}

            {/* Com uma foto de guia, a imagem sai na proporção dela: a guia fica no lugar da proporção. */}
            {guideOn && guideField}
            <fieldset className="field" hidden={guideOn}>
              <legend>{tr('Aspect ratio')}</legend>
              <div className="formats">
                {FORMATS.map(f => (
                  <button key={f.key} aria-pressed={format === f.key} onClick={() => setFormat(f.key)} title={tr(f.label)}>
                    <i style={{ width: f.w, height: f.h }} />
                    {f.key}
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="field">
              <span>{tr('Resolution')}</span>
              <select value={quality} onChange={e => setQuality(e.target.value as typeof quality)}>
                <option value="full">{tr('{0} × {1} px · Standard', ...sizeAt(false).map(n => num(n)))}</option>
                <option value="draft">{tr('{0} × {1} px · Draft', ...sizeAt(true).map(n => num(n)))}</option>
              </select>
              {quality === 'draft' && <small>{tr('Draft uses about half the pixels: faster, and it fits smaller cards.')}</small>}
              {quality === 'full' && !!boot && boot.vramGb > 0 && boot.vramGb <= 6 && (
                <small className="warn">{tr('Your card has {0} GB: Standard may be slow or run out of memory. Prefer Draft.', boot.vramGb)}</small>
              )}
            </label>

            {!tplName && !useRefs && (
              <label className="field">
                <span>
                  {tr('Steps')} <output>{steps}</output>
                </span>
                <input type="range" min={10} max={50} value={steps} onChange={e => setSteps(Number(e.target.value))} style={fill(steps, 10, 50)} />
                <small>{tr('More steps, more detail and more time.')}</small>
              </label>
            )}

            <fieldset className="field" hidden={useRefs || bestOn}>
              <legend>
                {tr('Count')} <output>{batch}</output>
              </legend>
              <div className="tabs slide wide" style={{ '--i': batch - 1, '--n': 4 } as CSSProperties}>
                {[1, 2, 3, 4].map(n => (
                  <button key={n} aria-pressed={batch === n} onClick={() => setBatch(n)}>
                    {n}
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="field">
              <span>{tr('Style')}</span>
              <select value={style} onChange={e => pickStyle(e.target.value || style)} aria-label={tr('Style')}>
                <option value="">{tr('None')}</option>
                {OLD_STYLES.some(s => s.key === style) && <option value={style}>{style}</option>}
                {STYLES.map(s => (
                  <option key={s.key} value={s.key}>{tr(s.label)}</option>
                ))}
              </select>
            </label>

            {getLang() !== 'en' && (
              <div className="panel-switch">
                <label className="switch">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={translate.on}
                    onChange={e => {
                      const on = e.target.checked
                      setTranslate(t => ({ ...t, on }))
                      window.api.setTranslate(on).catch(err => setError(message(err)))
                    }}
                  />
                  <span className="track" aria-hidden="true" />
                  {tr('Translate prompt')}
                </label>
                <small>{translate.ready ? tr('Local translation to English.') : tr('No model on this computer can translate yet.')}</small>
              </div>
            )}

            {/* Melhorar o pedido: só nos modelos em que foi medido (enhance.mjs); o texto entre aspas fica como foi escrito. */}
            {enhanceShown && (
              <div className="panel-switch" data-enhance>
                <label className="switch">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={translate.enhance}
                    disabled={!translate.ready}
                    onChange={e => {
                      const on = e.target.checked
                      setTranslate(t => ({ ...t, enhance: on }))
                      window.api.setEnhance(on).catch(err => setError(message(err)))
                    }}
                  />
                  <span className="track" aria-hidden="true" />
                  {tr('Improve prompt')}
                </label>
                <small>{translate.ready ? tr('A local model writes the full description. Text in quotes stays as is.') : tr('No model on this computer can do this yet.')}</small>
              </div>
            )}

            {/* Melhor resultado (best.mjs): várias opções e o modelo de visão local deixa primeiro a mais fiel ao pedido. */}
            {bestShown && (
              <div className="panel-switch" data-best>
                <label className="switch">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={translate.best && translate.sees}
                    disabled={!translate.sees}
                    onChange={e => {
                      const on = e.target.checked
                      setTranslate(t => ({ ...t, best: on }))
                      window.api.setBest(on).catch(err => setError(message(err)))
                    }}
                  />
                  <span className="track" aria-hidden="true" />
                  {tr('Best result')}
                </label>
                <small>{translate.sees ? tr('Makes {0} options; a local model keeps the closest to your prompt first. Takes longer.', num(bestCount(boot?.vramGb ?? 0))) : tr('No model on this computer can do this yet.')}</small>
              </div>
            )}

            {!guideOn && guideField}

            {takesImage && !useRefs && !guideOn && (
              <div className="field">
                <span>{tr('Input image')}</span>
                {inImage ? (
                  <>
                    <div className="start-img">
                      <img src={inImage.url} alt={tr('Input image')} />
                      <button className="btn small" onClick={clearIn}>{tr('Remove')}</button>
                    </div>
                    <span className="sub">
                      {tr('Strength')} <output>{Math.round(strength * 100)}%</output>
                    </span>
                    <input type="range" min={5} max={100} value={Math.round(strength * 100)} onChange={e => setStrength(Number(e.target.value) / 100)} style={fill(strength * 100, 5, 100)} aria-label={tr('Strength of the change')} />
                    <small>{tr('Low keeps the image; high changes almost everything.')}</small>
                  </>
                ) : (
                  <>
                    <FileButton onFile={f => pickIn(f)}>
                      <Icon size={15}>{icons.image}</Icon>
                      {tr('Choose image')}
                    </FileButton>
                    <small>{tr('Optional. The model starts from it instead of from scratch.')}</small>
                  </>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            {tplName ? (
              <p className="muted">{tr("Steps, CFG and sampler come from this model's workflow. To change them, open the workflow in the Workflow tab.")}</p>
            ) : (
              <label className="field">
                <span>
                  {tr('Prompt adherence (CFG)')} <output>{num(cfg, 1)}</output>
                </span>
                <input type="range" min={1} max={15} step={0.5} value={cfg} onChange={e => setCfg(Number(e.target.value))} style={fill(cfg, 1, 15)} />
                <small>{tr('High follows the text closely; low gives the model more freedom.')}</small>
              </label>
            )}

            <div className="field">
              <span>{tr('Seed')}</span>
              <div className="with-action">
                <input type="text" inputMode="numeric" value={seed} onChange={e => setSeed(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder={tr('Random')} aria-label={tr('Seed')} />
                <button className="btn icon" onClick={() => setSeed(String(Math.floor(Math.random() * 2 ** 32)))} title={tr('Pick a random seed')} aria-label={tr('Pick a random seed')}>
                  <Icon>{icons.dice}</Icon>
                </button>
              </div>
              <small>{tr('The same number repeats the same image.')}</small>
            </div>

            {!tplName && (
              <>
                <label className="field">
                  <span>{tr('Sampler')}</span>
                  <select value={sampler} onChange={e => setSampler(e.target.value)}>
                    {boot?.samplers.map(s => (
                      <option key={s} value={s}>{tr(SAMPLER_NAMES[s] ?? s)}</option>
                    ))}
                  </select>
                  <small>{tr('The method that turns noise into an image. Balanced works for almost everything.')}</small>
                </label>
              </>
            )}

            {loraField}

            <label className="field">
              <span>{tr('Avoid')}</span>
              <textarea value={negative} onChange={e => setNegative(e.target.value)} placeholder="blurry, low quality" rows={3} maxLength={5000} />
            </label>
          </>
        )}
          </>
        )}
        {/* Abrir no editor de fluxo: o resultado aberto ou o fluxo pronto do modelo escolhido. */}
        {!editOpen && !appActive && !isVideo && (current || (tplName && tpl)) && (
          <button className="panel-flow" onClick={() => (current ? openInFlow(current) : tplName && tpl && openTemplate(tplName, tpl.title))}>
            <Icon>{icons.flow}</Icon>
            <span>{tr('Open in the workflow editor')}</span>
            <Icon size={16}>{icons.arrow}</Icon>
          </button>
        )}
      </aside>
  )

  // Clique da pessoa para outra área: o erro e a comparação de antes não vêm junto.
  const switchTo = (key: View) => {
    if (key !== view) {
      setError('')
      setLineupOpen(false)
    }
    go(key)
  }
  const nav = (key: View, label: string, icon: NavIconName, onClick = () => switchTo(key), active = view === key, count = '') => (
    <button className="nav-item" aria-current={active ? 'page' : undefined} onClick={onClick} title={label}>
      <NavIcon name={icon} />
      <span className="nav-label">{label}</span>
      {count && <span className="nav-count">{count}</span>}
    </button>
  )

  // A vista "O que mudou" é de um resultado só: abrir outro a solta.
  useEffect(() => {
    if (changed && changed.file !== current?.file) {
      URL.revokeObjectURL(changed.url)
      setChanged(null)
    }
  }, [current?.file]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      className="app"
      data-view={view}
      data-working={working || undefined}
      data-panel={panelBeside || undefined}
      data-home={idle || undefined}
      data-tuning={(idle && tuning) || undefined}
      onDragStart={() => (ownDrag.current = true)}
      onDragEnd={() => (ownDrag.current = false)}
      // O navegador não avisa o fim quando a miniatura arrastada saiu da tela; durante um arraste não há pointermove.
      onPointerMove={() => (ownDrag.current = false)}
      onDragOver={e => {
        if (ownDrag.current || !dropText || !e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={e => {
        if (!dragging) return
        e.preventDefault()
        setDragging(false)
        takePhoto(e.dataTransfer.files[0])
      }}
    >
      <AgentAsks />
      <ConfirmHost />
      {alarm && (
        <div className="toast alarm" role="alert">
          <span>{alarm}</span>
          <button className="btn small" onClick={() => setAlarm('')}>
            {tr('Close')}
          </button>
        </div>
      )}
      {undo && !toast && (
        <div className="toast undo" role="status">
          <Icon>{icons.check}</Icon>
          <span>{trn(undo.files.length, '{0} result moved to the Recycle Bin', '{0} results moved to the Recycle Bin')}</span>
          <button className="btn small" onClick={() => void undoTrash()} disabled={undo.busy} aria-busy={undo.busy}>
            {tr('Undo')}
          </button>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <Icon>{icons.check}</Icon>
          {toast}
        </div>
      )}
      {dragging && dropText && (
        <div className="flow-drop" aria-hidden="true">
          {dropText}
        </div>
      )}
      {(view === 'image' || view === 'video') && boot && !videoGate && (
        // Primeira parada do Tab: vai direto ao campo de texto sem passar pela lateral.
        <button className="skip" onClick={() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus()}>
          {tr('Skip to the text field')}
        </button>
      )}
      <aside className="side" inert={covered}>
        <nav aria-label={tr('Sections')}>
          {nav(
            'image',
            tr('Home'),
            'home',
            () => {
              setAway(NO_AWAY)
              closePhoto()
              closeEdit()
              transition(() => setShown({ image: null, video: null }))
              closeApp()
              go('image')
            },
            homeActive,
          )}
          {nav('agent', tr('Agent'), 'agent', () => {
            // Entrar no agente: ele trabalha na imagem que estava no palco, se ainda não tem uma.
            // Vídeo também (o agente faz GIF de um vídeo aberto).
            setAgentOpen(o => o ?? (current && current.tool !== 'loop' ? current : null))
            go('agent')
          })}
          {nav('carousel', tr('Carousel'), 'carousel')}
          {nav('sound', tr('Sound'), 'sound')}
          {nav('templates', tr('Templates'), 'templates')}
        </nav>
        <nav aria-label={tr('Library')}>
          {nav('history', tr('History'), 'history')}
          {nav('favorites', tr('Favorites'), 'favorites')}
          {nav('models', tr('Models'), 'models')}
        </nav>

        <div className="side-end">
          {/* O que se usa de vez em quando: um menu nativo ao lado do botão. */}
          <button className="nav-item" popoverTarget="side-more" aria-current={['cloud', 'batch', 'extensions'].includes(view) ? 'page' : undefined} title={tr('More')}>
            <NavIcon name="more" />
            <span className="nav-label">{tr('More')}</span>
            {batchCount && <span className="nav-count">{batchCount}</span>}
          </button>
          <nav className="menu side-more" id="side-more" popover="auto" aria-label={tr('More')} onClick={e => (e.target as Element).closest('button') && e.currentTarget.matches(':popover-open') && e.currentTarget.hidePopover()}>
            {nav('batch', tr('Batch'), 'batch', undefined, undefined, batchCount)}
            {nav('cloud', tr('Paid models'), 'cloud')}
            {nav('extensions', tr('Extensions'), 'extensions')}
          </nav>
          <nav aria-label={tr('Settings')}>{nav('settings', tr('Settings'), 'settings')}</nav>
        </div>
      </aside>

      <header className="top" inert={covered} data-rolled={rolled || undefined}>
        <div className="brand">
          {/* Marca oficial (brand/frames-mark.svg). */}
          <svg width="27" height="23.5" viewBox="0 0 176 153" fill="#ff802e" aria-hidden="true">
            <path d="M44 0h132v44H46v109H0V44A44 44 0 0 1 44 0Z" />
            <path d="M60 60h108v40H60z" />
          </svg>
          <span className="brand-name">
            Frames<span>UI</span>
          </span>
        </div>
        {/* Imagem, Vídeo, Fluxo e Studio (o modo Diretor, contornado: é outro modo): pílula no centro da janela; setas trocam o foco, Enter abre (abrir o Fluxo monta o editor). */}
        <div
          className="tabs slide mode"
          role="tablist"
          aria-label={tr('Mode')}
          style={{ '--i': tabIndex, '--n': TABS.length } as CSSProperties}
          data-none={tabIndex < 0 || undefined}
          onKeyDown={e => {
            const keys = { ArrowLeft: -1, ArrowRight: 1, Home: -9, End: 9 } as Record<string, number>
            if (!(e.key in keys)) return
            e.preventDefault()
            const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]:not(:disabled)')]
            const at = tabs.indexOf(document.activeElement as HTMLButtonElement)
            const step = keys[e.key]
            const next = Math.abs(step) === 9 ? (step < 0 ? 0 : tabs.length - 1) : (at + step + tabs.length) % tabs.length
            tabs[next]?.focus()
          }}
        >
          {TABS.map((key, k) => (
            <button
              key={key}
              role="tab"
              aria-selected={view === key}
              tabIndex={view === key || (tabIndex < 0 && k === 0) ? 0 : -1}
              onClick={() => switchTo(key)}
              disabled={key === 'flow' && !boot}
              data-studio={key === 'director' || undefined}
            >
              <NavIcon name={key} />
              {{ image: tr('Image'), video: tr('Video'), flow: tr('Workflow'), director: tr('Studio') }[key]}
            </button>
          ))}
        </div>
        {/* O lado direito: só usa o que sobra ao lado da pílula, e o que não cabe some por ordem (shell.css). */}
        <div className="top-end">
          {update && (
            // Atualização: baixa sozinha; pronta, instala ao fechar ou agora, com um clique.
            update.state === 'ready' ? (
              <button className="btn small update" onClick={() => window.api.updateInstall().catch(err => setError(message(err)))}>
                <Icon size={15}>{icons.download}</Icon>
                {tr('Restart and update to {0}', update.version)}
              </button>
            ) : (
              <span className="update-note" role="status">
                {tr('Downloading version {0} · {1}%', update.version, update.percent ?? 0)}
              </span>
            )
          )}
          {/* A placa: estado do motor, nome e memória de vídeo em uso. */}
          <footer className="foot">
            {boot ? (
              <>
                <span className="foot-gpu">
                  <span className="foot-name" title={boot.gpu}>
                    {/* Sem placa compatível o motor roda no processador, e o que ele chama de VRAM é a memória do PC. */}
                    {boot.gpu === 'cpu' ? tr('Processor') : boot.gpu.replace(/^(AMD|NVIDIA)\s+(GeForce\s+)?|\s+GPU$/gi, '')}
                  </span>
                  <span
                    className="ready"
                    data-engine={status?.engine ?? 'on'}
                    role="img"
                    aria-label={{ on: tr('GPU ready'), waking: tr('Waking the engine'), asleep: tr('Engine asleep, memory free') }[status?.engine ?? 'on']}
                    title={status?.engine === 'asleep' ? tr("Idle for a few minutes, the engine freed the PC's and the card's memory. It comes back on its own when you generate.") : { on: tr('GPU ready'), waking: tr('Waking the engine') }[status?.engine ?? 'on']}
                  >
                    <i className="dot" />
                  </span>
                </span>
                <span className="foot-vram">
                  {!status ? null : status.engine === 'on' ? (boot.gpu === 'cpu' ? tr('{0} / {1} GB of memory', num(status.vramUsedGb, 1), num(boot.vramGb)) : tr('{0} / {1} GB of VRAM', num(status.vramUsedGb, 1), num(boot.vramGb))) : status.engine === 'asleep' ? tr('Engine asleep, memory free') : tr('Waking the engine')}
                </span>
                <i className="foot-bar" aria-hidden="true">
                  <b style={{ width: `${Math.min(100, ((status?.engine === 'on' ? status.vramUsedGb : 0) / Math.max(1, boot.vramGb)) * 100)}%` }} />
                </i>
                {boot.extensions.off.length + boot.extensions.refused.length > 0 && (
                  <>
                    <button className="link" onClick={() => go('extensions')}>
                      {tr('The engine started without an extension: see why')}
                    </button>
                    <button className="icon-btn foot-warn" onClick={() => go('extensions')} aria-label={tr('The engine started without an extension: see why')} title={tr('The engine started without an extension: see why')}>
                      <Icon>{icons.warn}</Icon>
                    </button>
                  </>
                )}
              </>
            ) : (
              !bootError && <span className="foot-vram">{preflight.length ? tr('Installation paused') : tr(PHASE[phase])}</span>
            )}
          </footer>
          <button className="reading" popoverTarget="queue" data-on={queued > 0 || undefined} {...shareProps(runs.find(r => r.started))}>
            <Icon>{icons.queue}</Icon>
            {tr('Queue')} <b>{queued}</b>
          </button>
        </div>
        {/* Fila das abas Imagem e Vídeo: clicar num pedido leva a ele; a da aba Fluxo tem o painel dela. */}
        <section className="queue-pop" id="queue" popover="auto" aria-label={tr('Generation queue')}>
          {runs.length > 0 && (
            <ol>
              {runs.map(r => {
                const st = runState(runs, r, status?.engine ?? 'on', status?.flow ?? 0)
                return (
                  <li key={r.id} data-on={!!r.started || undefined} {...shareProps(r)}>
                    <button
                      className="queue-item"
                      title={r.label}
                      onClick={e => {
                        e.currentTarget.closest<HTMLElement>('[popover]')!.hidePopover()
                        setAway(a => backTo(a, r.view))
                        if (view !== r.view) go(r.view)
                      }}
                    >
                      <span className="queue-thumb">{r.preview ? <img src={r.preview} alt="" /> : <Icon>{icons[r.view]}</Icon>}</span>
                      <span className="queue-name">{r.label}</span>
                      <span className="queue-state">{r.progress && r.stage === 2 ? tr('{0} steps', st.title) : st.title}</span>
                    </button>
                    <button className="btn small" onClick={() => window.api.cancel(r.id)} aria-label={tr('Cancel: {0}', r.label)}>
                      {tr('Cancel')}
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
              {trn(status.flow, '{0} run in the Workflow tab: open', '{0} runs in the Workflow tab: open')}
            </button>
          )}
          {!queued && <p>{tr('Nothing in the queue. Click Generate as many times as you like: one request runs and the others wait their turn here.')}</p>}
        </section>
      </header>

      <main className="work" inert={covered} onScroll={e => setRolled(e.currentTarget.scrollTop > 40)}>
        {bootError ? (
          <div className="notice">
            <Cue mood="sorry" size={220} />
            <h1>{tr('The engine did not start')}</h1>
            <p className="detail">{bootError}</p>
            <div className="notice-actions">
              <button className="btn" onClick={() => start()}>{tr('Try again')}</button>
              {diagButton}
            </div>
            <p className="muted">{tr('The diagnostics go to the clipboard, without your folder or your name. Paste them in a message to whoever sent you FramesUI.')}</p>
          </div>
        ) : preflight.length ? (
          <div className="notice">
            <h1>{preflight.some(p => p.kind === 'disk') ? tr('Not enough space to install') : preflight.some(p => p.kind === 'driver') ? tr('Update your graphics card driver') : tr('Your graphics card is not supported')}</h1>
            {preflight.map(p => (
              <p key={p.kind} className="detail">
                {p.text}
              </p>
            ))}
            <div className="notice-actions">
              {preflight.some(p => p.kind !== 'gpu') && <button className="btn" onClick={() => start()}>{tr('Try again')}</button>}
              {!preflight.some(p => p.kind === 'disk') && <button className="btn" onClick={() => start(true)}>{tr('Install anyway')}</button>}
            </div>
          </div>
        ) : !boot ? (
          setupRan.current ? null : <div className="notice">
            <Cue mood="thinking" size={240} />
            <h1>{tr(PHASE.starting)}</h1>
            <p>{tr('It takes a few seconds.')}</p>
          </div>
        ) : view === 'flow' ? (
          <FlowEditor
            models={boot.models}
            incoming={incoming}
            onIncomingDone={clearIncoming}
            onSaved={addSaved}
            onNeedExtension={needExtension}
          />
        ) : view === 'agent' ? (
          <AgentChat
            asleep={status?.engine === 'asleep'}
            history={history}
            onPhoto={file => void photoForAgent(file)}
            snack={agentSnack}
            historyNow={() => historyNow.current}
            klein={editor}
            onDownloadKlein={() => editor && window.api.download(editor.template, true).catch(err => setAlarm(message(err)))}
            onStudio={film => {
              openFilm(film)
              go('director')
            }}
            onCloud={() => setView('cloud')}
            turns={agentTurns}
            setTurns={setAgentTurns}
            open={agentOpen}
            setOpen={entry => setAgentOpen(entry && (history.find(h => h.file === entry.file) ?? entry))}
            prefs={{ template: tplName, model: tplName ? '' : model }}
            runs={runs}
            enqueue={run => setRuns(list => [...list, run])}
            leave={leave}
            onResults={entries => {
              addSaved(entries)
              setAnnounce(entries[0]?.kind === 'video' ? tr('Done: video generated.') : tr('Done: image generated.'))
            }}
            // Conversa restaurada guarda só o essencial de cada resultado: na tela vai o registro inteiro do Histórico.
            onShow={entry => openEntry(history.find(h => h.file === entry.file) ?? entry)}
            // Desfazer pela conversa: a corrente de versões da imagem em que o plano está agora, com o que ele acabou de fazer.
            goBack={(to, from, made) => backTarget([...made, ...history], from, to)}
            openCarousel={(brief, slides) => {
              setCarouselStart({ brief, slides, at: Date.now() })
              go('carousel')
            }}
            memory={agentMemory}
            setMemory={setAgentMemory}
            chats={agentChats}
            chatId={agentChatId}
            onOpenChat={id =>
              void window.api.agentChat({ id }).then(ch => {
                if (!ch) return
                setAgentChatId(ch.id)
                setAgentTurns(restoreTurns(ch.turns))
              })
            }
            onNewChat={() => {
              setAgentChatId(crypto.randomUUID())
              setAgentTurns([])
            }}
            // Apagar a conversa aberta começa outra antes: senão a gravação de cada mudança a traria de volta.
            onDeleteChat={async id => {
              if (id === agentChatId || id === 'all') {
                setAgentChatId(crypto.randomUUID())
                setAgentTurns([])
              }
              try {
                await (id === 'all' ? window.api.agentChatsClear() : window.api.agentChatDelete({ id }))
                setAgentChats(all => (id === 'all' ? [] : all.filter(x => x.id !== id)))
              } catch (err) {
                setAlarm(message(err))
              }
            }}
            setError={setAlarm}
          />
        ) : view === 'carousel' ? (
          <Carousel
            start={carouselStart}
            onStarted={() => setCarouselStart(null)}
            history={history}
            klein={editor}
            enqueue={run => setRuns(list => [...list, run])}
            leave={leave}
            onResults={entries => {
              addSaved(entries)
              setAnnounce(tr('Done: image generated.'))
            }}
            onDownloadKlein={() => editor && window.api.download(editor.template, true).catch(err => setError(message(err)))}
          />
        ) : view === 'sound' ? (
          <SoundPage
            history={history}
            runs={runs}
            engine={status?.engine ?? 'on'}
            downloads={modelDl}
            opened={soundOpen}
            enqueue={run => setRuns(list => [...list, run])}
            leave={leave}
            onResults={entries => {
              addSaved(entries)
              setAnnounce(entries[0]?.kind === 'audio' ? tr('Done: song made.') : tr('Done: video generated.'))
            }}
            onOpenVideo={open}
          />
        ) : view === 'cloud' ? (
          <CloudPage history={history} onOpen={open} onFail={setAlarm} onResults={entries => (addSaved(entries), setAnnounce(tr('Done: image generated.')))} />
        ) : view === 'batch' ? (
          <Batch upscaler={upscaler} cutter={cutter} editor={editor} downloads={modelDl} />
        ) : view === 'director' ? (
          <Director
            history={history}
            klein={editor}
            onCloud={() => setView('cloud')}
            enqueue={run => setRuns(list => [...list, run])}
            leave={leave}
            onResults={entries => {
              addSaved(entries)
              setAnnounce(entries[0]?.kind === 'video' ? tr('Done: video generated.') : tr('Done: image generated.'))
            }}
            onDownloadKlein={() => editor && window.api.download(editor.template, true).catch(err => setError(message(err)))}
          />
        ) : view === 'templates' ? (
          <Templates boot={boot} onUse={openApp} onNodes={openTemplate} onExtension={needExtension} />
        ) : videoGate ? (
          <div className={videoDl || videoLanding ? 'notice' : 'notice art'}>
            {videoDl || videoLanding ? (
              <CueLoading share={(videoDl?.pct ?? 100) / 100} waiting={!!videoDl && halted(videoDl)} done={videoLanding} onDone={() => setVideoLanding(false)} />
            ) : (
              <Mark3D top={0.3} />
            )}
            {videoLanding ? (
              <h1 role="status">{tr('Video model ready')}</h1>
            ) : !videoStatus ? (
              <h1>{tr('Checking the video model')}</h1>
            ) : !videoStatus.available ? (
              <>
                <h1>{tr('Video unavailable')}</h1>
                <p>{tr('The video workflow did not come with the installed engine.')}</p>
              </>
            ) : (
              <>
                <h1>{tr('Download the video model')}</h1>
                <p>
                  {tr('FramesUI makes video with Wan 2.2 5B: text to video and image to video, on your computer. It is a single download of {0}.', gbs(videoStatus.size))}
                </p>
                {videoDl ? (
                  <div className="notice-load" role="progressbar" aria-label={tr('Downloading {0}', 'Wan 2.2 5B')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={videoDl.pct}>
                    <span>{downloadText(videoDl)}</span>
                    <button className="btn small" onClick={() => window.api.cancelDownload(VIDEO_TEMPLATE)}>{tr('Cancel')}</button>
                  </div>
                ) : (
                  <button className="btn primary" onClick={() => window.api.download(VIDEO_TEMPLATE).catch(err => setError(message(err)))}>
                    {tr('Download Wan 2.2 5B')}
                  </button>
                )}
                <p className="log">{tr('Missing files: {0}', videoStatus.missing.join(', '))}</p>
              </>
            )}
          </div>
        ) : view === 'history' ? (
          <Gallery key="history" title={tr('History')} list={history} empty={tr('Nothing generated yet. The images you create show up here.')} onOpen={openEntry} onDelete={trashMany} />
        ) : view === 'favorites' ? (
          <Gallery key="favorites" title={tr('Favorites')} list={favorites} empty={tr('Mark an image with the star and it stays saved here.')} onOpen={openEntry} onDelete={trashMany} />
        ) : view === 'extensions' ? (
          <Extensions boot={boot} onBoot={setBoot} focus={extFocus} onFocusDone={() => setExtFocus(null)} />
        ) : view === 'settings' ? (
          <Settings
            boot={boot}
            langSetting={langSetting}
            changeLang={next => void changeLang(next)}
            translate={translate}
            setTranslate={setTranslate}
            agentWeb={agentWeb}
            setAgentWeb={setAgentWeb}
            memoryBusy={memoryBusy}
            busy={busy}
            changeMemory={next => void changeMemory(next)}
            modeName={modeName}
            error={error}
            setError={setError}
            diagButton={diagButton}
            onRestored={now => {
              // O que veio do backup aparece sem reabrir o app; a memória entra aqui para a próxima gravação da conversa não a desfazer.
              setLang(now.lang)
              document.documentElement.lang = now.lang
              setLangSetting(now.setting)
              void window.api.history().then(setHistory, () => {})
              void window.api.agentChats().then(d => (setAgentMemory(d.memory), setAgentChats(d.chats)), () => {})
              void window.api.translator().then(setTranslate, () => {})
            }}
          />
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
            <h1 className="sr-only">{isVideo ? tr('Video') : tr('Image')}</h1>
            {/* O leitor de tela ouve só o começo, cada quarto do caminho e o fim (o palco muda a cada passo e a cada segundo). */}
            <p className="sr-only" role="status">
              {live ? (live.progress ? tr('Generating: {0}%', Math.floor((live.progress.done / live.progress.total) * 4) * 25) : live.started ? tr('Generating') : liveState!.title) : announce}
            </p>
            {/* Uma caixa só para o palco e o campo: no Início o campo fica em vidro por cima da cena; com um resultado, ela some (contents). */}
            <div className="front">
            <section className="stage" data-busy={!!live || undefined}>
              {/* A luz do próprio resultado atrás dele. */}
              {!live && !showLineup && !editOpen && !(photo && !isVideo) && current && current.tool !== 'cutout' && current.kind !== 'audio' && (current.kind === 'video' ? <video key={`luz-${current.file}`} className="stage-glow" src={src(current)} muted preload="metadata" aria-hidden="true" tabIndex={-1} /> : <img key={`luz-${current.file}`} className="stage-glow" src={current.tool === 'upscale' && current.startImage ? inputSrc(current.startImage) : src(current)} alt="" aria-hidden="true" />)}
              {showLineup ? (
                <div className="lineup" role="group" aria-label={tr('Comparison')} style={{ '--n': lineup!.slots.length } as CSSProperties}>
                  {lineup!.slots.map(slot => {
                    const cell = cellOf(slot, runs, history)
                    return (
                      <figure key={slot.run} data-kind={cell.kind}>
                        {cell.kind === 'done' ? (
                          <button className="lineup-pick" onClick={() => open(cell.entry)} title={tr('Open this result')}>
                            <img src={src(cell.entry)} alt={`${titleOf(slot.model)}: ${cell.entry.prompt}`} />
                          </button>
                        ) : cell.kind === 'running' && cell.preview ? (
                          <img className="preview" src={cell.preview} alt={tr('Generation preview')} />
                        ) : (
                          <div className="lineup-wait">
                            {cell.kind === 'failed' ? (
                              <p className="error-text">{cell.message}</p>
                            ) : cell.kind === 'gone' ? (
                              <p>{tr('That result is no longer in the history.')}</p>
                            ) : cell.kind === 'running' ? (
                              <p className="loading">{cell.total ? `${cell.done} / ${cell.total}` : tr('Generating')}</p>
                            ) : (
                              <p>{tr('In queue')}</p>
                            )}
                          </div>
                        )}
                        <figcaption>
                          <b>{titleOf(slot.model)}</b>
                          {cell.kind === 'done' && <span>{num(cell.entry.seconds)}s</span>}
                        </figcaption>
                      </figure>
                    )
                  })}
                  <button className="btn small lineup-close" onClick={() => setLineupOpen(false)}>
                    {tr('Close comparison')}
                  </button>
                </div>
              ) : live ? (
                <div className="running">
                  {!live.preview && <Mark3D />}
                  {live.preview && <img className="preview" src={live.preview} alt={tr('Generation preview')} />}
                  <div className="running-info">
                    <p className="count">
                      {live.progress && live.stage === 2 ? (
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
                    <ol className="stages">
                      {STAGES.map((name, i) => {
                        const state = !(live.started || live.translating) || i > live.stage ? undefined : i < live.stage ? 'done' : 'now'
                        const steps = i === 2 && state === 'now' && live.progress
                        return (
                          <li key={name} data-state={state} aria-current={state === 'now' ? 'step' : undefined}>
                            <i data-known={steps ? true : undefined} {...(steps && { role: 'progressbar', 'aria-label': tr(name), 'aria-valuemin': 0, 'aria-valuemax': steps.total, 'aria-valuenow': steps.done })}>
                              <b style={steps ? { width: `${(steps.done / steps.total) * 100}%` } : undefined} />
                            </i>
                            {tr(name)}
                          </li>
                        )
                      })}
                    </ol>
                  )}
                </div>
              ) : editOpen ? (
                <Editor
                  key={editing!.url}
                  url={editing!.url}
                  alt={nameOf(editing!.from)}
                  width={editing!.from.width}
                  height={editing!.from.height}
                  strokes={editing!.strokes}
                  onStrokes={strokes => setEditing(e => e && { ...e, strokes })}
                  onClose={closeEdit}
                  select={{ run: what => selectIn(editing!.from, what), pick: picker?.missing === 0 }}
                  onSelecting={setSelecting}
                  lastPaint={lastPaint && Math.abs(Math.log((lastPaint.ratio * editing!.from.height) / editing!.from.width)) < 0.01 ? lastPaint.png : null}
                />
              ) : photo && !isVideo ? (
                <figure className="result" key={photo.url}>
                  <img src={photo.url} alt={photo.name} />
                  <figcaption>
                    <p className="caption-prompt">{photo.name}</p>
                    <span className="caption-meta">
                      {tr('Your photo · {0}×{1}', photo.width, photo.height)}
                    </span>
                    {cutWait?.from === photo && cutNotice ? (
                      cutNotice
                    ) : (
                      <>
                        {editButton(photo)}
                        {upscaleButton(photo)}
                        {editor && (
                          <>
                            <button className="btn small" popoverTarget="expand" title={tr('More scene around the image. The original stays as it is.')}>
                              <Icon size={15}>{icons.expand}</Icon>
                              {tr('Expand')}
                            </button>
                            <button className="btn small" popoverTarget="relight" title={tr('The same image with other lighting.')}>
                              <Icon size={15}>{icons.light}</Icon>
                              {tr('Relight')}
                            </button>
                            {retouchMenus(photo)}
                          </>
                        )}
                        {cutter && (
                          <button className="btn small" onClick={() => removeBackground(photo)}>
                            <Icon size={15}>{icons.cutout}</Icon>
                            {tr('Remove background')}
                          </button>
                        )}
                        {takesImage && !appActive && (
                          <button className="btn small" onClick={startFromPhoto} title={tr('The next image starts from this photo')}>
                            <Icon size={15}>{icons.image}</Icon>
                            {tr('Use as input image')}
                          </button>
                        )}
                        {guideShown && (
                          <button className="btn small" onClick={() => useAsGuide(photo)} title={tr('The next image follows the outline, depth or pose of this photo')}>
                            <Icon size={15}>{icons.guide}</Icon>
                            {tr('Use as guide')}
                          </button>
                        )}
                        {refs.length < MAX_REFS && (
                          <button className="btn small" onClick={() => useAsRef(photo)} title={tr('The next image keeps a person, a style or a product from this photo')}>
                            <Icon size={15}>{icons.refs}</Icon>
                            {tr('Use as reference')}
                          </button>
                        )}
                        <button className="btn small" onClick={closePhoto}>
                          {tr('Close photo')}
                        </button>
                      </>
                    )}
                  </figcaption>
                </figure>
              ) : current ? (
                <figure className="result" key={current.file}>
                  {current.kind === 'video' ? (
                    <video src={src(current)} controls autoPlay loop muted={current.tool !== 'speak'} playsInline aria-label={current.prompt} />
                  ) : peek && current.tool && current.startImage ? (
                    // Segurando \: a original no lugar do resultado, para ver o que mudou num piscar (também com a comparação aberta).
                    <img src={inputSrc(current.startImage)} alt={`${tr('Original')}: ${current.prompt}`} data-peek />
                  ) : current.tool && current.startImage && comparing ? (
                    current.tool === 'upscale' ? (
                      <Compare before={inputSrc(current.startImage)} after={src(current)} label={tr('Upscaled')} width={current.width} height={current.height} alt={current.prompt} />
                    ) : (
                      <Wipe cutout={current.tool === 'cutout'} before={inputSrc(current.startImage)} after={src(current)} label={current.tool === 'cutout' ? tr('No background') : current.tool === 'edit' ? tr('Edited') : current.tool === 'relight' ? tr('New light') : tr('Result')} width={current.width} height={current.height} alt={current.prompt} />
                    )
                  ) : changed?.file === current.file ? (
                    <img src={changed.url} alt={`${tr('What changed')}: ${current.prompt}`} data-changed />
                  ) : (
                    <img src={src(current)} alt={current.prompt} data-cutout={current.tool === 'cutout' || undefined} data-loop={current.tool === 'loop' || undefined} />
                  )}
                  <figcaption>
                    {/* De onde veio: o texto e o modelo que fizeram esta imagem (o painel ao lado é a próxima geração). */}
                    {current.prompt && (
                      <p className="caption-prompt" title={current.prompt}>
                        {current.prompt}
                      </p>
                    )}
                    {current.english && (
                      <p className="caption-english" title={current.english}>
                        {current.enhanced ? tr('Improved prompt: {0}', current.english) : tr('In English: {0}', current.english)}
                      </p>
                    )}
                    {current.best && (
                      <p className="caption-best" title={current.best.checks.map((c, i) => `${current.best!.passed[i] ? '✓' : '✗'} ${c}`).join('\n')}>
                        {tr('Best of {0}: {1} of {2} checks passed', num(current.best.of), num(current.best.passed.filter(Boolean).length), num(current.best.checks.length))}
                      </p>
                    )}
                    <span className="caption-meta">
                      {current.model && `${modelLabel(current.model)} · `}
                      {facts(current)}
                      {current.saved && (
                        <>
                          {' · '}
                          <button className="link caption-saved" onClick={() => window.api.reveal(current.file)} title={tr('Saved in {0}. Click to show it in the folder.', current.saved)}>
                            <Icon size={13}>{icons.check}</Icon>
                            {tr('Saved')}
                          </button>
                        </>
                      )}
                    </span>
                    {current.lettering && (
                      // Modo Texto: o que o modelo de visão leu no resultado.
                      <span className="caption-check" data-ok={current.lettering.ok ?? undefined}>
                        {current.lettering.ok
                          ? tr('Text checked: it reads “{0}”.', current.lettering.read ?? '')
                          : current.lettering.ok === false
                            ? tr('It reads “{0}”, not “{1}”. Try Variation.', current.lettering.read ?? '', current.lettering.text)
                            : tr('Text not checked: no model that reads images on this computer.')}
                      </span>
                    )}
                    {versions && (versions.chain.length > 1 || versions.next.length > 0) && (
                      // Versões: a corrente de edições até aqui e as feitas a partir desta. Ctrl+Z volta uma, Ctrl+Shift+Z avança.
                      <nav className="versions" aria-label={tr('Versions')}>
                        {[...versions.chain, ...versions.next].map((e, i) => (
                          <button
                            key={e.file}
                            className="version"
                            aria-current={e.file === current.file ? 'true' : undefined}
                            onClick={() => e.file !== current.file && openEntry(e)}
                            title={i === 0 && !e.parent && !e.tool ? tr('Original') : e.prompt}
                          >
                            {/* Ampliada tem dezenas de megapixels: a miniatura usa a original, como a galeria. */}
                            <img src={e.tool === 'upscale' && e.startImage ? inputSrc(e.startImage) : src(e)} alt="" loading="lazy" />
                            <span>{i === 0 && !e.parent && !e.tool ? tr('Original') : i < versions.chain.length ? num(i + (versions.chain[0].parent || versions.chain[0].tool ? 1 : 0)) : '+'}</span>
                          </button>
                        ))}
                      </nav>
                    )}
                    {confirmTrash ? (
                      <span className="confirm" role="group" aria-label={tr('Confirm deletion')}>
                        {tr('Send to the Recycle Bin? You can restore it from there.')}
                        <button className="btn small" onClick={() => setConfirmTrash(false)} autoFocus>
                          {tr('Cancel')}
                        </button>
                        <button className="btn small primary" onClick={() => trash(current)}>
                          {tr('Delete')}
                        </button>
                      </span>
                    ) : cutNotice && cutWait?.from === current ? (
                      cutNotice
                    ) : (
                      <>
                        {lineup?.slots.some(s => s.entry?.file === current.file) && (
                          <button className="btn small" onClick={() => setLineupOpen(true)}>
                            <Icon size={15}>{icons.compare}</Icon>
                            {tr('Back to comparison')}
                          </button>
                        )}
                        {current.tool && current.tool !== 'expand' && current.tool !== 'speak' && current.tool !== 'cloud' && current.startImage && (
                          <button className="btn small" aria-pressed={comparing} onClick={() => setComparing(c => !c)} title={tr('Hold \\ to see the original')}>
                            <Icon size={15}>{icons.compare}</Icon>
                            {tr('Compare')}
                          </button>
                        )}
                        {still && current.tool !== 'cutout' && current.width > 0 && editButton(current)}
                        {still && current.tool === 'cutout' && (
                          <button className="btn small" onClick={e => openMenu('backdrop', e.currentTarget)} title={tr('A color, the original blurred, or a place you describe')}>
                            <Icon size={15}>{icons.backdrop}</Icon>
                            {tr('New background')}
                          </button>
                        )}
                        {current.tool === 'edit' && current.changed && (
                          <button className="btn small" aria-pressed={changed?.file === current.file} onClick={() => void toggleChanged(current)} title={tr('Lights up what the edit changed')}>
                            <Icon size={15}>{icons.changed}</Icon>
                            {tr('What changed')}
                          </button>
                        )}
                        {current.tool === 'backdrop' && current.backdrop?.kind === 'scene' && (
                          <button className="btn small" onClick={() => backdropAgain(current)} title={tr('Does the same again, with another result')}>
                            <Icon size={15}>{icons.dice}</Icon>
                            {tr('Variation')}
                          </button>
                        )}
                        {(current.tool === 'expand' || current.tool === 'relight') && (
                          <button className="btn small" onClick={() => retouchAgain(current)} title={tr('Does the same again, with another result')}>
                            <Icon size={15}>{icons.dice}</Icon>
                            {tr('Variation')}
                          </button>
                        )}
                        {current.tool === 'edit' && (
                          <button className="btn small" onClick={() => editAgain(current)} title={tr('Does the same edit again, with another result')}>
                            <Icon size={15}>{icons.dice}</Icon>
                            {tr('Variation')}
                          </button>
                        )}
                        {!current.tool && !fromClip(current) && (
                          <button className="btn small" onClick={() => generate(current)} disabled={!current.params} title={current.params ? tr('Generates again with everything the same and a new seed') : tr('Old result: no saved settings')}>
                            <Icon size={15}>{icons.dice}</Icon>
                            {tr('Variation')}
                          </button>
                        )}
                        {/* Salvar: na pasta da pessoa. Já salvo (o padrão, com o salvar automático), vira um aviso na ficha técnica. */}
                        {!current.saved && (
                          <button className="btn small" onClick={() => void saveResult(current)} title={tr('Save in your results folder')}>
                            <Icon size={15}>{icons.download}</Icon>
                            {tr('Save')}
                          </button>
                        )}
                        <button className="btn small" aria-pressed={!!current.fav} onClick={() => toggleFav(current)}>
                          <Icon size={15} weight={current.fav ? 'fill' : 'duotone'}>
                            {icons.star}
                          </Icon>
                          {current.fav ? tr('Favorited') : tr('Favorite')}
                        </button>
                        {(still || current.kind === 'video') && current.width > 0 && upscaleButton(current)}
                        {current.kind === 'video' && current.width > 0 && <LoopButton width={current.width} height={current.height} onPick={(format, size) => makeLoop(current, format, size)} />}
                        {current.kind === 'video' && <ExtendMenu key={`extend-${current.file}`} onPick={(prompt, seconds) => void extend(current, prompt, seconds)} />}
                        {still && current.tool !== 'cutout' && current.width > 0 && retouchMenus(current)}
                        {still && current.tool === 'cutout' && <BackdropMenu key={`backdrop-${current.file}`} id="backdrop" klein={editor} onPick={(kind, value) => backdrop(current, kind, value)} />}
                        <button ref={moreButton} className="btn small icon-only" popoverTarget="result-more" aria-label={tr('More actions')} title={tr('More actions')}>
                          <Icon size={15}>{icons.more}</Icon>
                        </button>
                        {/* Menu nativo (popover): fecha com Esc ou clique fora; cada item fecha o menu ao agir. */}
                        <div className="menu" id="result-more" popover="auto">
                          {[
                            editor && still && current.tool !== 'cutout' && current.width > 0 && { label: tr('Expand'), icon: icons.expand, act: () => openMenu('expand', moreButton.current) },
                            editor && still && current.tool !== 'cutout' && current.width > 0 && { label: tr('Relight'), icon: icons.light, act: () => openMenu('relight', moreButton.current) },
                            cutter && still && current.tool !== 'cutout' && { label: tr('Remove background'), icon: icons.cutout, act: () => removeBackground(current) },
                            still && current.tool === 'cutout' && { label: tr('New background'), icon: icons.backdrop, act: () => openMenu('backdrop', moreButton.current) },
                            still && current.width > 0 && refs.length < MAX_REFS && { label: tr('Use as reference'), icon: icons.refs, act: () => useAsRef(current) },
                            still && { label: tr('Use as first frame'), icon: icons.video, act: () => void useAsStart(current) },
                            current.kind === 'video' && videoStatus?.ready && { label: tr('Extend'), icon: icons.plus, act: () => openMenu('extend', moreButton.current) },
                            current.kind === 'video' && { label: tr('Save last frame'), icon: icons.image, act: () => void saveLastFrame(current) },
                            guideShown && still && current.width > 0 && { label: tr('Use as guide'), icon: icons.guide, act: () => useAsGuide(current) },
                            !current.tool && { label: tr('Use settings'), icon: icons.seed, act: () => useSettings(current) },
                            { label: tr('Open in Workflow'), icon: icons.flow, act: () => openInFlow(current) },
                            still && { label: copied ? tr('Image copied') : tr('Copy image'), icon: copied ? icons.check : icons.copy, act: () => copy(current.file) },
                            link && { label: tr('Copy link'), icon: icons.link, act: () => copyLink(link) },
                            { label: tr('Show in folder'), icon: icons.folder, act: () => window.api.reveal(current.file) },
                            { label: tr('Delete'), icon: icons.trash, act: () => (setError(''), setConfirmTrash(true)), danger: true },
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
                  {/* A descrição do fluxo (texto do motor) fica só no painel, em letra pequena. */}
                </div>
              ) : (
                <Opening video={isVideo} still={working} at={scene} onScene={setScene} />
              )}
              {error && (
                // Cancelar foi escolha do usuário: aviso neutro, não erro.
                <p className={error === tr(CANCELED) ? 'error neutral' : 'error'} role={error === tr(CANCELED) ? 'status' : 'alert'}>
                  {error === tr(CANCELED) ? tr('Canceled.') : error}
                </p>
              )}
            </section>

            {!idle && starterCard}

            <div className="composer">
              {editOpen && letterMode && (
                <input
                  className="lettering"
                  value={lettering}
                  onChange={e => setLettering(e.target.value)}
                  onKeyDown={e => {
                    if (e.key !== 'Enter') return
                    e.preventDefault()
                    void runEdit()
                  }}
                  maxLength={60}
                  spellCheck={false}
                  placeholder={tr('The exact text, e.g. CAFÉ ABERTO')}
                  aria-label={tr('Exact text to write in the image')}
                />
              )}
              <textarea
                spellCheck={false}
                value={editOpen ? editText : prompt}
                onChange={e => (editOpen ? setEditText : setPrompt)(e.target.value)}
                onKeyDown={onPromptKey}
                placeholder={
                  editOpen && letterMode ? tr('How the text looks (optional): neon sign, chalk on a blackboard, carved in wood') : editOpen ? tr('Say what to change: remove the bicycle, change the jacket to red') : anyLanguage
                    ? idle ? (isVideo ? tr('Describe the scene: {0}', idea()) : tr('Describe the image: {0}', idea())) : isVideo ? tr('Describe the scene and the camera movement: a fox running through the snow') : tr('Describe the image: a lighthouse on a cliff at sunset')
                    : isVideo ? 'Describe the scene and camera motion in English: a fox running through snow, slow tracking shot' : 'Describe the image in English: a lighthouse on a cliff at sunset'
                }
                aria-label={editOpen ? tr('What to change in the image') : tr('Description of what to generate')}
                rows={2}
                maxLength={5000}
              />
              <div className="composer-row">
                {/* Referências: a foto entra pelo campo de texto; a lista e o que guardar de cada uma ficam no painel. */}
                {/* No Avançado também: as referências vivem no Básico, então a foto escolhida volta o painel para lá. */}
                {!isVideo && !editOpen && !appActive && refs.length < MAX_REFS && (
                  <FileButton className="btn outline file composer-ref" onFile={f => (setLevel('basic'), setTuning(true), pickRef(f))}>
                    <Icon size={17} weight="bold">{icons.plus}</Icon>
                    {tr('Reference')}
                  </FileButton>
                )}
                {idle && (
                  <>
                    {isVideo && !startImage && (
                      <FileButton className="btn outline file" onFile={f => (setTuning(true), pickStart(f))}>
                        <Icon size={17} weight="bold">{icons.plus}</Icon>
                        {tr('First frame')}
                      </FileButton>
                    )}
                    {/* Com uma foto de guia a proporção é a dela. */}
                    {(isVideo || !guideOn) && (
                      <label className="pick">
                        <i style={{ width: shape.w, height: shape.h }} aria-hidden="true" />
                        <select value={shape.key} onChange={e => (isVideo ? setVFormat(e.target.value as typeof vFormat) : setFormat(e.target.value as typeof format))} aria-label={isVideo ? tr('Format') : tr('Aspect ratio')}>
                          {(isVideo ? VIDEO_FORMATS : FORMATS).map(x => (
                            <option key={x.key} value={x.key}>{x.key}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    {isVideo && (
                      <label className="pick">
                        <select value={vSeconds} onChange={e => setVSeconds(Number(e.target.value))} aria-label={tr('Duration')}>
                          {[2, 3, 4, 5].map(s => (
                            <option key={s} value={s}>{tr('{0} s', num(s))}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    {!isVideo && chosenStyle && (
                      <button className="btn small on" onClick={() => setStyle('')} title={tr('The {0} style adds: {1}', tr(chosenStyle.label), chosenStyle.add)} aria-label={tr('Remove the {0} style', tr(chosenStyle.label))}>
                        {tr(chosenStyle.label)}
                        <Icon size={13} weight="bold">{icons.remove}</Icon>
                      </button>
                    )}
                    <button className="btn small" aria-expanded={tuning} onClick={() => setTuning(o => !o)}>
                      <Icon size={16}>{icons.sliders}</Icon>
                      {tr('Fine settings')}
                    </button>
                    {!prompt && (
                      <button className="link take-idea" onClick={takeIdea}>
                        {tr('Use this idea')}
                      </button>
                    )}
                  </>
                )}
                <span className="hint">
                  {editOpen && letterMode
                    ? editing!.strokes.length ? tr('The text is read back and tried again when a letter comes out wrong') : tr('Paint where the text goes: a wall, a sign, a shirt')
                    : editOpen
                    ? editing!.strokes.length ? tr('Only what you painted changes') : tr('Paint the place if you want; without paint, the whole image can change')
                    : appActive && !appHas('text')
                    ? appHas('video')
                      ? tr('This workflow does not use text: choose the video in the panel and generate')
                      : tr('This workflow does not use text: choose the image in the panel and generate')
                    : idle && (getLang() === 'en' || anyLanguage)
                    ? ''
                    : chosenStyle && !idle
                    ? tr('The {0} style adds: {1}', tr(chosenStyle.label), chosenStyle.add)
                    : getLang() === 'en' || anyLanguage
                      ? tr('Ctrl + Enter')
                      : tr('Write in English: the models understand it best · Ctrl + Enter')}
                </span>
                {live && (
                  <button className="btn" onClick={() => window.api.cancel(live.id)}>
                    <Icon weight="fill">{icons.stop}</Icon>
                    {tr('Cancel')}
                  </button>
                )}
                {editOpen ? (
                  <>
                    <button className="btn small" aria-pressed={letterMode} onClick={() => setLetterMode(m => !m)} title={tr('Write a word or phrase in the image; it is read back and fixed when a letter comes out wrong')}>
                      <Icon size={15}>{icons.text}</Icon>
                      {tr('Text')}
                    </button>
                    {/* Quantas versões da mesma edição, cada uma com outra seed: aparecem lado a lado na faixa de versões. */}
                    <div className="tabs slide edit-count" role="group" aria-label={tr('How many versions')} style={{ '--i': [1, 2, 4].indexOf(editCount), '--n': 3 } as CSSProperties}>
                      {[1, 2, 4].map(n => (
                        <button key={n} aria-pressed={editCount === n} onClick={() => setEditCount(n)} title={trn(n, '{0} version', '{0} versions')}>
                          {num(n)}
                        </button>
                      ))}
                    </div>
                    <button className="btn primary" onClick={() => runEdit()} disabled={!canEdit}>
                      <Icon>{icons.edit}</Icon>
                      {editCount > 1 ? tr('Edit · {0} versions', editCount) : tr('Edit')}
                    </button>
                  </>
                ) : (
                <button className="btn primary" onClick={() => (idle ? press() : generate())} disabled={!canGenerate && !idle} title={idle ? tr('Ctrl + Enter') : undefined}>
                  <Icon weight="fill">{icons.sparkle}</Icon>
                  {others.length ? tr('Generate in {0} models', others.length + 1) : runs.length ? tr('Generate · {0} in queue', runs.length) : isVideo ? tr('Generate video') : tr('Generate image')}
                </button>
                )}
              </div>
            </div>

            </div>

            {idle && starterCard}
            {narrow && !idle && panel}
            {idle && <StudioRow still={working} onPick={key => (enterStudio(key), go('director'))} />}

            <section className="starts" hidden={editOpen}>
              <header>
                <h2>{tr('Styles')}</h2>
                <span>{tr('Pick a style. If the field is empty, it brings a ready-made example.')}</span>
                {!isVideo && (
                  <FileButton onFile={f => openPhoto(f)}>
                    <Icon size={15}>{icons.image}</Icon>
                    {tr('Open a photo of yours')}
                  </FileButton>
                )}
              </header>
              <div className="cards" role="group" aria-label={tr('Style')}>
                {STYLES.map(s => (
                  <button key={s.key} className="card" aria-pressed={style === s.key} onClick={() => pickStyle(s.key)}>
                    <img src={s.img} alt="" />
                    <span>
                      <b>
                        {style === s.key && <Icon size={14} weight="bold">{icons.check}</Icon>}
                        {tr(s.label)}
                      </b>
                      <small>{tr(s.hint)}</small>
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {history.length > 0 && (
              <section className="recent">
                <header>
                  <h2>{tr('Recent')}</h2>
                  <button className="link" onClick={() => go('history')}>{tr('See all')}</button>
                </header>
                <ul className="grid">
                  {recents.map((e, i) => (
                    <li key={e.file} style={{ '--r': shapeOf(e) } as CSSProperties}>
                      <button aria-pressed={current?.file === e.file} onClick={() => openSoon(e)} title={e.prompt} aria-label={recentNames[i]}>
                        <Thumb e={e} />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {idle && <TemplateRow boot={boot} onUse={openApp} onAll={() => go('templates')} />}
          </>
        )}
      </main>

      {(!narrow || idle) && panel}

      {opening && (
        <Install
          phase={boot ? tr('The engine is on') : tr(PHASE[phase])}
          note={phase !== 'starting' && step && step.n > 1 ? tr('Step {0} of {1}', step.n, step.total) : phase === 'installing' ? tr('Only the first time. It is a download of a few GB.') : phase === 'updating' ? tr('Your images, settings and models stay as they are. It can be a download of a few GB.') : tr('It takes a few seconds.')}
          step={step}
          installed={phase === 'starting'}
          ready={!!boot}
          onDone={() => setSettled(true)}
        />
      )}
    </div>
  )
}

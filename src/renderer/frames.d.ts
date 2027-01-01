export interface LangInfo {
  setting: string
  lang: string
}

export interface BootInfo {
  gpu: string
  vramGb: number
  ramGb: number
  models: string[]
  loras: string[]
  samplers: string[]
  version: string
  memory: { setting: MemorySetting; mode: 'economy' | 'max' }
  /** off: desligadas pelo modo seguro nesta abertura; refused: código diferente do revisado, não ligaram. */
  extensions: { off: string[]; refused: string[] }
}

/** Extensão da lista curada do Frames, com o estado neste computador. */
export interface ExtensionInfo {
  id: string
  title: string
  description: string
  notes: string[]
  repo: string
  license: string
  version: string
  date: string
  bytes: number
  nodes: number
  installed: boolean
  enabled: boolean
}

export type MemorySetting = import('../engine/run.mjs').MemorySetting

/** Modelo atual da aba Imagem (fluxo pronto do motor). size em bytes; missing: arquivos ainda não baixados. */
export interface ImageModel {
  name: string
  title: string
  size: number
  missing: number
  img2img: boolean
  /** Segue o texto do campo Evitar (os destilados o ignoram). */
  negative: boolean
  /** Aceita uma foto de guia (contorno, profundidade ou pose). */
  guide: boolean
  /** O que a licença do modelo limita, ou null (uso livre). */
  note: string | null
}

export type UpdateState = { state: 'available' | 'downloading' | 'ready'; version: string; percent?: number; back?: boolean }

export interface Entry {
  file: string
  prompt: string
  /** O que o modelo recebeu, quando o texto foi traduzido. */
  english?: string
  /** english é o pedido reescrito por Melhorar o pedido, não só traduzido. */
  enhanced?: boolean
  /** A placa encheu, e o app refez menor: menos imagens por vez, ou em Rascunho. */
  smaller?: ('fewer' | 'draft')[]
  /** A escolhida no Melhor resultado: os itens conferidos (passed na mesma ordem), entre quantas opções, e o texto pedido lido de volta. */
  best?: { of: number; checks: string[]; passed: boolean[]; text?: { want: string; read: string | null }[] }
  seed: number
  steps: number
  cfg: number
  width: number
  height: number
  model: string
  seconds: number
  at: number
  fav?: boolean
  kind?: 'video' | 'audio'
  /** Letra da música (kind audio). */
  lyrics?: string
  /** Feita por uma ferramenta a partir de startImage (não de um texto): sem variação nem configurações. */
  tool?: 'upscale' | 'cutout' | 'edit' | 'loop' | 'expand' | 'relight' | 'backdrop' | 'speak' | 'cloud' | 'photo' | 'frame' | 'extend'
  /** Modelo pago: quanto o OpenRouter cobrou, em dólares (null: ele não disse). */
  cost?: number | null
  /** Modelo pago: foram fotos ou um vídeo junto com o texto, e eles não ficam guardados. */
  sent?: boolean
  /** Fundo novo de um recorte: cor, a foto desfocada ou uma cena descrita. */
  backdrop?: { kind: Backdrop; color?: string; text?: string; english?: string }
  /** Expandir: o formato e o que a pessoa pediu para a área nova (english: o que foi ao modelo). */
  expand?: { format: ExpandFormat; text: string; english?: string }
  /** Trocar a luz: a luz pronta, ou a descrita pela pessoa. */
  light?: { name: Light | null; text: string; english?: string }
  startSize?: [number, number]
  factor?: 2 | 4
  duration?: number
  engine?: string
  params?: SavedParams
  startImage?: string | null
  /** Resultado do histórico de onde a ferramenta partiu (versões do Editar). */
  parent?: string
  /** Feito no caminho de um passo do Agente (o recorte antes do fundo novo): entra no Histórico, mas não é o resultado do passo. */
  byproduct?: boolean
  /** Carrossel: de qual carrossel e em que posição saiu. */
  carousel?: string
  slide?: number
  /** Filme do Modo Diretor e o plano dele (folhas e lugares não têm plano). */
  director?: string
  /** Filme montado com os cortes do studio: quantos ele tem. */
  cuts?: number
  /** Que pedaço de cada plano está no filme, para continuar num editor de vídeo. */
  timeline?: import('../engine/timeline.mjs').Timeline
  /** O som do filme feito pelo LTX: best, com o modelo inteiro; fast, o de 8 passos. Sem ele, os efeitos simples do Anime ou os planos como foram filmados. */
  sound?: import('../engine/filmsound.mjs').SoundWay
  /** As falas do filme montado e quando cada pedaço é dito, em segundos (o .srt). */
  captions?: { from: number; to: number; text: string }[]
  /** Golpe do Anime: o quadro do vídeo em que ele acerta. */
  contact?: number
  shot?: number
  /** O pedido pago que filmou o plano. */
  order?: string
  /** Onde ficou a cópia na pasta de resultados da pessoa (Salvar, ou salvar automaticamente). */
  saved?: string
  /** Editar: o que mudou (máscara cinza na pasta de entrada), para mostrar por cima do resultado. */
  changed?: string
  /** Modo Texto do Editar: a frase pedida, o que o modelo de visão leu (null: não conferido), se bate e quantas tentativas. */
  lettering?: { text: string; read: string | null; ok: boolean | null; tries: number }
}

/** Arquivo de modelo no disco: pasta do motor, tamanho real e se é da pasta do Frames (own) ou de outra instalação. */
export interface ModelFileInfo {
  folder: string
  name: string
  bytes: number
  own: boolean
  /** "ckpt" (checkpoint), "tpl:<fluxo>" (modelo atual da aba Imagem) ou null. */
  use: string | null
  /** Sem `use`: o fluxo pronto que o abre, no modo simples (app) ou nos nós, com o motivo. */
  open: { name: string; title: string; app: boolean; why: string | null } | null
  /** Nome amigável (o mesmo da aba Imagem), ou null: a interface usa o nome do arquivo. */
  title: string | null
  /** Para que serve, pelos fluxos que o usam (o objetivo da galeria) ou pela pasta. */
  objective: 'create' | 'edit' | 'video' | 'tools' | 'other'
  /** Capa de um fluxo que o usa, para a página Modelos. */
  art: string | null
  /** Fluxos prontos que usam este arquivo. */
  usedBy: string[]
  /** Desses, os que já estão baixados e param de funcionar sem ele. */
  breaks: string[]
}

/** Um fluxo pronto aberto no modo simples (Modo App). */
export interface AppInfo {
  name: string
  title: string
  summary: string
  thumb: string | null
  app: 'image' | 'video'
  size: number
  missing: string[]
  /** O que a licença dos modelos limita (inglês, para traduzir na tela), ou null. */
  note: string | null
  /** Copiar o movimento ou trocar a pessoa: pede a autorização de quem aparece. */
  people?: 'motion' | 'swap' | 'place'
  controls: { id: string; kind: 'text' | 'negative' | 'image' | 'video' | 'format' | 'duration' | 'seed'; label: string; value: unknown; min?: number; max?: number; note?: string }[]
}

/** O que o Modo App manda para gerar. images: id do controle -> imagem ou vídeo novo (bytes) ou de uma geração anterior (name). */
export interface AppRequest {
  template: string
  text: string
  /** Termos do estilo, em inglês. Resultados antigos já têm eles dentro do texto. */
  add?: string
  negative: string
  format?: string
  seconds?: number
  seed: number | null
  loras?: LoraPick[]
  images?: Record<string, { bytes?: Uint8Array | null; name?: string }>
}

/** Papel de uma foto nas Referências: a pessoa, o estilo ou o produto que a imagem nova mantém. */
// Das constantes do motor: uma lista só, para a tela e o processo principal não divergirem.
export type RefKind = (typeof import('../engine/reference.mjs').REF_KINDS)[number]
/** Formatos do Expandir e luzes do Trocar a luz (os mesmos de src/engine/expand.mjs e relight.mjs). */
export type ExpandFormat = (typeof import('../engine/expand.mjs').EXPAND_FORMATS)[number]
export type ExpandAnchor = (typeof import('../engine/expand.mjs').EXPAND_ANCHORS)[number]
export type LightFrom = (typeof import('../engine/relight.mjs').LIGHT_FROM)[number]
export type Light = import('../engine/relight.mjs').Light
/** Uma foto das Referências: do histórico (file), do PC (image, com tamanho) ou a mesma de antes (imageName, com tamanho). */
export type RefImage = { kind: RefKind } & ({ file: string } | { image: Uint8Array; name: string; width: number; height: number } | { imageName: string; width: number; height: number })
export interface ReferenceParams {
  prompt: string
  add?: string
  format: string
  quality: 'draft' | 'full'
  seed: number | null
  refs: RefImage[]
  /** A pessoa de uma foto do PC autorizou (só com o papel de pessoa). */
  consent?: boolean
  params?: SavedParams
}

/** Configurações da tela guardadas com cada resultado (para usar de novo ou variar). */
export type SavedParams =
  | { kind: 'app'; request: Omit<AppRequest, 'images'> & { images?: Record<string, { name: string }> }; ui: { prompt: string; style: string } }
  | { kind: 'reference'; request: Omit<ReferenceParams, 'params' | 'refs'> & { refs?: Extract<RefImage, { imageName: string }>[] }; ui: { prompt: string; style: string } }
  | { kind: 'image'; request: Omit<GenerateParams, 'params' | 'image' | 'imageName'>; ui: { prompt: string; style: string } }
  | { kind: 'video'; request: Omit<VideoParams, 'params' | 'image' | 'imageName'>; ui: { prompt: string; style: string } }

/** Um modelo de texto de Ajustes (src/engine/textmodels.mjs). download: o nome dele em frames:download, ou null sem endereço. */
export interface TextModelRow {
  id: string
  label: string
  size: number
  installed: boolean
  uses: ('agent' | 'carousel' | 'director')[]
  minVram: number
  download: string | null
}
/** ready: há no PC um modelo que traduz; writes: um que melhora o pedido; sees: um que olha as opções do Melhor resultado. */
export interface TranslateStatus {
  on: boolean
  enhance: boolean
  ready: boolean
  writes: boolean
  best: boolean
  sees: boolean
}

export interface TextModels {
  text: string
  prompt: string
  vram: number
  inUse: { agent: string | null; carousel: string | null; director: string | null; eyes: string | null; prompt: string | null }
  texts: TextModelRow[]
  /** O que traduz, melhora o pedido e escolhe o melhor resultado, enquanto não está no PC. */
  helper: TextModelRow | null
  /** Quem confere os quadros do Studio: só se baixa, a escolha é automática. */
  eyes: TextModelRow[]
  prompts: TextModelRow[]
}

export interface Status {
  /** asleep: parado há um tempo, memória liberada; waking: ligando de novo porque alguém pediu. */
  engine: 'on' | 'waking' | 'asleep'
  vramUsedGb: number
  /** Trabalhos no motor, de todas as abas. */
  queue: number
  /** Desses, as execuções da aba Fluxo. */
  flow: number
  diskFreeGb: number
  diskTotalGb: number
  disk: string
}

export interface LoraPick {
  name: string
  strength: number
}
/** As LoRAs do PC para um modelo (frames:loras). fits: pela forma das camadas do arquivo. */
export interface LoraInfo {
  supported: boolean
  max: number
  loras: { name: string; fits: 'fits' | 'other' | 'unknown'; trigger: string }[]
}

export interface GenerateParams {
  model: string
  prompt: string
  add?: string
  negative: string
  format: string
  steps: number
  cfg: number
  seed: number | null
  batch: number
  quality: 'draft' | 'full'
  sampler: string
  loras?: LoraPick[]
  /** A única LoRA de antes: só em resultados antigos do Histórico. */
  lora?: LoraPick | null
  /** Fluxo pronto (modelo atual); sem ele, usa o checkpoint em model. */
  template?: string | null
  /** Melhorar o prompt neste pedido (só vale nos fluxos medidos, canImprove). */
  enhance?: boolean
  /** Melhor resultado: 2 ou 4 opções (pela placa) e a mais fiel ao pedido primeiro. */
  best?: boolean
  strength?: number
  image?: Uint8Array | null
  imageName?: string | null
  /** Guiar por uma foto; no pedido guardado, sempre com imageName. */
  guide?: ({ kind: ControlKind; strength: number } & GuideSource) | null
  params?: SavedParams
}

export type ControlKind = import('../engine/control.mjs').ControlKind
/** A foto da guia: do Histórico, já enviada ou do PC, com o tamanho dela. */
export type GuideSource = { width: number; height: number } & ({ file: string } | { imageName: string } | { image: Uint8Array })
/** Por guia: o nome do download, quanto falta em bytes e em arquivos. */
export type GuideFiles = Record<ControlKind, { template: string; size: number; missing: number }>

export type FlowRun =
  /** texts: o que cada nó escreveu (Preview as Text, Show Text), pelo id dele. nodeErrors: nós que o motor recusou, rodando as outras saídas. */
  | { ok: true; results: { node: string; src: string }[]; texts: Record<string, string[]>; nodeErrors: Record<string, string>; saved: Entry[]; seconds: number }
  | { ok: false; message: string; nodeErrors: Record<string, string> }

/** Andamento de uma execução da fila do editor. */
export type FlowEvent = { run: string } & (
  | { type: 'queued' | 'start' }
  | { type: 'node'; node: string | null }
  | { type: 'stopped'; node: string }
  | { type: 'cached'; nodes: string[] }
  | { type: 'time'; node: string; ms: number }
  | { type: 'preview'; node: string; src: string }
  | { type: 'progress'; done: number; total: number }
)

export interface VideoStatus {
  available: boolean
  ready: boolean
  missing: string[]
  size: number
  template?: string
}

export interface VideoParams {
  prompt: string
  add?: string
  negative: string
  format: string
  quality: 'draft' | 'full'
  seconds: number
  steps: number
  loras?: LoraPick[]
  seed: number | null
  image: Uint8Array | null
  imageName?: string | null
  params?: SavedParams
}

export interface Template {
  name: string
  title: string
  description: string
  /** Primeira frase da descrição. */
  summary: string
  category: string
  /** Para que serve, na língua do Frames. */
  objective: 'create' | 'edit' | 'video' | 'tools' | 'other'
  /** Aba em que roda no modo simples; null: só nos nós (appReason diz por quê). */
  app: 'image' | 'video' | null
  appReason: string | null
  tags: string[]
  size: number
  thumb: string | null
  models: { name: string; directory: string; installed: boolean }[]
  inputs: string[]
}

export type DownloadEvent =
  | { template: string; file: string; index: number; count: number; received: number; total: number; speed: number | null }
  | { template: string; done: true }
  | { template: string; error: string }

/** O que há num link de modelo. sells: o autor deixa vender as imagens (null: o site não diz); more: arquivos que não couberam na lista. */
export interface ModelLink {
  site: string
  title: string
  by: string
  page: string
  license: string
  sells: boolean | null
  base: string
  words: string[]
  files: { id: string; label: string; size: number }[]
  pick: string
  more: number
  /** O arquivo escolhido. locked: o site pede login; folder: null quando nem o arquivo nem o site dizem. */
  file: { id: string; name: string; size: number; locked: boolean; folder: string | null; installed: boolean } | null
}

/** Download em andamento, como a tela guarda. */
export type Downloading = Extract<DownloadEvent, { received: number }> & { pct: number }

/** Ferramenta (Ampliar, Remover fundo, Editar): fluxo com os arquivos, tamanho do download e quantos faltam. */
/** Lote (src/engine/batch.mjs): a mesma ferramenta em todas as imagens de uma pasta. */
export interface BatchWork {
  tool: 'upscale' | 'cutout' | 'edit'
  factor?: 2 | 4
  engine?: 'seedvr2' | 'gan'
  text?: string
}
/** fit: quantas imagens cada escolha aceita (o limite de tamanho do resultado). thumbs: as primeiras, como data URL. */
export interface BatchFolder {
  folder: string
  images: number
  others: number
  broken: number
  more: number
  fit: { upscale2: number; upscale4: number; cutout: number; edit: number }
  thumbs: string[]
}
/** each: segundos por imagem, medidos neste lote. why: por que parou sozinho. */
export interface BatchView {
  id: string
  work: BatchWork
  folder: string
  to: string
  total: number
  done: number
  failedCount: number
  failed: { name: string; error: string }[]
  state: 'running' | 'stopped' | 'done'
  stopping: boolean
  why: string
  now: string
  each: number | null
  last: { name: string; src: string } | null
}
/** Modelos pagos (src/engine/cloud.mjs e cloudhost.mjs). */
export type CloudModel = import('../engine/cloud.mjs').CloudModel
export type CloudPrice = import('../engine/cloud.mjs').Price
export type CloudState = import('../engine/cloudhost.mjs').CloudState
export type AccountState = import('../engine/account.mjs').AccountState
export interface CloudAccount {
  limit: number | null
  left: number | null
  month: number | null
}
/** Página Som: o modelo da foto que fala e o da música (null: não veio com o motor). */
export interface SoundStatus {
  speak: ToolInfo | null
  music: ToolInfo | null
}
export interface ToolInfo {
  template: string
  size: number
  missing: number
}
/** title: nome do modelo; toGet: bytes que ainda faltam baixar (parte pode já ter vindo com outro modelo). */
export type EditInfo = ToolInfo & { title: string; toGet: number }
/** maxPixels: o maior resultado aceito; gan: o Ampliar leve (Real-ESRGAN); light: placa pequena, o leve vem primeiro. */
export type UpscaleInfo = ToolInfo & { maxPixels: number; maxVideoPixels: number; gan: ToolInfo | null; light: boolean }
/** Imagem que uma ferramenta recebe. file: do histórico; image: foto do PC. */
/** FramesUI Agent (src/engine/agent.mjs). from: 'open', o número de um passo anterior ou "r1".."r4" (resultado do pedido anterior). */
/** As ferramentas do Agente (TOOLS em agent.mjs; o teste confere que as duas listas andam juntas). */
export type AgentTool = 'image' | 'video' | 'edit' | 'upscale' | 'cutout' | 'expand' | 'relight' | 'ref' | 'text' | 'backdrop' | 'loop' | 'back' | 'carousel'
export interface AgentStep {
  tool: AgentTool
  from?: 'open' | number | string
  prompt?: string
  count?: number
  format?: string
  seconds?: number
  change?: string
  factor?: number
  text?: string
  light?: Light
  /** Referência: o que manter da imagem (ref). */
  kind?: 'character' | 'style' | 'product'
  /** Edição de uma coisa só: o que muda ("the cup", ou "pin 2"), achado pelo SAM na hora de rodar. */
  place?: string
  /** Referência com mais imagens: cada uma com o papel dela. */
  with?: { from: 'open' | number | string; kind: 'character' | 'style' | 'product' }[]
  /** Texto: as palavras exatas e como as letras ficam. */
  words?: string
  style?: string
  /** Fundo novo: cor (#rrggbb), a foto desfocada ou um lugar. */
  color?: string
  blur?: boolean
  scene?: string
  /** Voltar: a versão anterior ou a original. */
  to?: 'previous' | 'original'
  /** Carrossel: o tema e quantos slides. */
  brief?: string
  slides?: number
  /** A pessoa mudou o texto antes de rodar: pode estar no idioma dela (o passo traduz antes). */
  edited?: boolean
}
export type Backdrop = (typeof import('../engine/backdrop.mjs').BACKDROPS)[number]
export type CarouselFormat = keyof typeof import('../engine/carousel.mjs').CAROUSEL_FORMATS
export type SlideRole = import('../engine/carousel.mjs').SlideRole
export type TypeTheme = import('../engine/carousel.mjs').TypeTheme
export type BrandKit = import('../engine/carousel.mjs').BrandKit
export interface CarouselPlan {
  title: string
  caption: string
  hashtags: string[]
  /** O visual da série (em inglês), repetido no pedido de cada slide. */
  look: string
  /** A tipografia que o modelo escolheu pelo tema. */
  type: TypeTheme
  slides: { role: SlideRole; headline: string; body?: string; scene?: string; items?: string[]; stat?: string; columns?: { label: string; items: string[] }[] }[]
}
/** Um slide no documento: o plano dele, a imagem escolhida (arquivo do Histórico) e o texto como a pessoa deixou. */
export interface CarouselSlide {
  id: string
  role: SlideRole
  headline: string
  body?: string
  scene?: string
  /** Lista e passo a passo: os itens; número: a figura; comparação: os dois lados. */
  items?: string[]
  stat?: string
  columns?: { label: string; items: string[] }[]
  file?: string
  /** O modelo de visão achou este slide diferente da capa (e o motivo, em inglês); some quando a imagem é refeita. */
  odd?: string
  /** Slide em vídeo: o MP4 do Histórico, com o texto já gravado; videoKey é o texto e o visual de quando foi feito. */
  video?: string
  videoKey?: string
  /** Texto no alto, no meio ou embaixo; claro ou escuro sai sozinho do fundo. */
  place?: 'top' | 'middle' | 'bottom'
}
export type FilmFormat = '9:16' | '16:9'
export type ShotSize = 'wide' | 'medium' | 'close' | 'extreme_close' | 'over_shoulder'
export type Camera = 'static' | 'push_in' | 'pull_out' | 'pan_left' | 'pan_right' | 'tilt_up' | 'tilt_down' | 'tracking' | 'orbit' | 'handheld'
export type Trait = 'face' | 'skin' | 'eyes' | 'hair' | 'body' | 'hands' | 'outfit' | 'feet' | 'movement'
export interface FilmMember {
  id: string
  name: string
  look: string
  /** A ficha do personagem (src/engine/director.mjs, TRAITS); os filmes de antes dela não têm. */
  traits?: Partial<Record<Trait, string>>
  /** Como a voz soa (Drama curto). */
  voice?: string
  /** A foto da pessoa que guia a folha, na pasta de entrada do motor (personhost.mjs). */
  photo?: string
  /** O texto do roteiro que a foto trocou: volta quando ela é tirada. */
  before?: { look: string; traits?: Partial<Record<Trait, string>> }
}
export type StudioKind = 'cinema' | 'anime' | 'drama' | 'ad' | 'clip'
/** A música de um filme: enviada (audioName) ou do Histórico (audioFile), e onde o trecho começa. */
export interface FilmSong {
  title: string
  audioName?: string
  audioFile?: string
  start: number
  /** Segundos da música inteira. */
  length?: number
}
/** Personagem ou lugar salvo para usar em outros filmes, com a folha já feita. */
export interface FilmElement {
  id: string
  kind: 'cast' | 'places'
  name: string
  look: string
  traits?: Partial<Record<Trait, string>>
  /** Como a voz soa: vale no Drama curto. */
  voice?: string
  photo?: string
  before?: FilmMember["before"]
  sheet?: string
}
export interface FilmShot {
  seconds: number
  size: ShotSize
  camera: Camera
  place: string
  cast: string[]
  action: string
  beat: string
  after: 'cut' | 'continue'
  /** Drama: quem fala e o quê. Anúncio: o produto aparece. Clipe: quem canta canta neste plano. */
  line?: { who: string; text: string } | null
  product?: boolean
  sings?: boolean
  /** De onde a câmera olha (sem ele, na altura dos olhos), o que cada personagem sente (por id) e o modelo pago que filma. */
  angle?: Angle
  feel?: Record<string, Feel>
  by?: string
  /** Anime: o tempo da luta que o plano é (src/engine/montage.mjs). */
  fx?: Fx
  /** Anime: o último quadro do plano, em palavras. */
  end?: string
  /** Cinema: o instante mais forte do plano e o que ele causa, em inglês. */
  peak?: string
  /** O que o quadro tem de mostrar para a cena ser possível (sense.mjs), em inglês; nenhum: ainda não perguntado. */
  needs?: string[]
  /** As outras versões deste plano, guardadas a cada mudança, e o número da de agora (versionsOf em director.mjs). */
  versions?: FilmVersion[]
  back?: number
  take?: number
}
export type FilmVersion = import('../engine/director.mjs').Version
/** A peça do filme de que se fala no quadro. */
export type FilmPiece = import('../engine/filmchange.mjs').Piece
export type FilmChange = import('../engine/director.mjs').FilmChange
export type Fx = import('../engine/montage.mjs').Fx
export type FilmCost = import('../engine/cloudprice.mjs').FilmCost
export type CaptionStyle = 'outline' | 'box' | 'yellow' | 'word'
/** Uma legenda desenhada para a montagem; words: o destaque de cada palavra dela. */
export interface CaptionLayer {
  shot: number
  text: string
  png: Uint8Array
  words?: Uint8Array[]
}
/** Como o filme é montado (Anime e Drama curto) e o som dele (Anime e Cinema): plain junta os planos como saíram; captions false tira as legendas; captionStyle é o desenho delas; calm tira os clarões. */
export interface FilmCut {
  plain?: boolean
  captions?: boolean
  captionStyle?: CaptionStyle
  calm?: boolean
  /** O som do Anime e do Cinema; sem ele, o rápido, ou o simples no PC sem os modelos. No Cinema, o simples são os planos como foram filmados. */
  sound?: FilmSoundWay
  /** false: sem a música feita para o filme (a trilha escolhida pela pessoa não depende disto). */
  music?: boolean
  /** Outra tentativa do som do mesmo filme. */
  take?: number
  /** O grão de filme (grain.mjs), onde os planos são só juntados. */
  grain?: boolean
}
export type FilmSoundWay = import('../engine/filmsound.mjs').SoundWay | 'simple'
export type Angle = import('../engine/set.mjs').Angle
export type Feel = import('../engine/set.mjs').Feel
export type FilmSet = import('../engine/set.mjs').FilmSet
export type Tempo = import('../engine/set.mjs').Tempo
export interface FilmPlan {
  title: string
  logline: string
  genre: string
  look: string
  cast: FilmMember[]
  places: FilmMember[]
  shots: FilmShot[]
  /** Sem ele, o filme é do Cinema. */
  studio?: StudioKind
  /** O produto do Anúncio, descrito a partir da foto. */
  product?: string
  /** Câmera, lente e luz do filme inteiro. */
  set?: FilmSet
  /** O objeto que volta em vários planos e como ele é, em inglês (things.mjs); null: não há; sem ele: ainda não perguntado. */
  thing?: { name: string; look: string } | null
}
/** Um filme do Modo Diretor (src/engine/director.mjs): o roteiro e o que já foi feito de cada etapa, por id ou por plano. */
export interface FilmDoc {
  id: string
  idea: string
  format: FilmFormat
  seconds: number
  plan: FilmPlan
  /** Folha de cada personagem e imagem de cada lugar, por id. */
  sheets: Record<string, string>
  /** Primeiro quadro, aviso da conferência e vídeo de cada plano. */
  frames: (string | null)[]
  odd: (string | null)[]
  clips: (string | null)[]
  /** Os desenhos feitos de cada plano (takesOf em director.mjs). */
  takes?: import('../engine/director.mjs').Take[][]
  /** O vídeo de cada plano que saiu do lugar (o arquivo): o plano que continua dele ganha quadro novo. */
  strayed?: (string | null)[]
  /** O pedido pago que cada plano espera (cloud): o vídeo chega depois, até com o app fechado no meio. */
  orders?: (string | null)[]
  /** Anime: o desenho do fim de cada plano, com o que o fez (endOf em director.mjs). */
  ends?: { key: string; file: string | null }[]
  /** O que a pessoa aprovou ou recusou, e o que é de uma folha de antes, por arquivo (markShot em director.mjs). */
  marks?: import('../engine/director.mjs').Marks
  /** O melhor de três; nenhum é o bom de sempre, um vídeo por plano. */
  quality?: import('../engine/director.mjs').Quality
  /** Os quadros e vídeos que nenhum modelo conferiu, por arquivo (verdictOf em director.mjs). */
  unseen?: string[]
  /** O pedaço de cada vídeo que entra no filme, por arquivo (trim.mjs); sem ele, o vídeo inteiro. */
  trims?: Record<string, import('../engine/trim.mjs').Trim>
  /** No Clipe, o trecho da música em que foi filmado um vídeo que voltou ao filme fora dele, e aquele em que a pessoa o aprovou (director.mjs). */
  parts?: Record<string, { part: string; ok?: string }>
  /** Quanto dura cada vídeo de um modelo pago, pelo arquivo. */
  lengths?: Record<string, number>
  /** O que é foto ou vídeo da pessoa: os segundos do vídeo, 0 na foto (own.mjs). */
  own?: Record<string, number>
  /** Os vídeos da pessoa que a trilha cobre, sem o som deles (own.mjs). */
  covered?: string[]
  film?: string
  cut?: FilmCut
  /** O motor deste PC não tem a montagem: o filme saiu com os planos só juntados. */
  uncut?: boolean
  /** A foto do produto (Anúncio), na pasta de entrada do motor, e a música (o Clipe inteiro, ou a trilha dos outros). */
  product?: string
  song?: FilmSong | null
  seed: number
  at?: number
  /** Drama curto: o número deste episódio e o que aconteceu nos de antes; nenhum é o primeiro. */
  episode?: import('../engine/series.mjs').Episode
  /** O elemento salvo de cada personagem ou lugar deste filme (id do filme -> id do elemento). */
  elements?: Record<string, string>
}
export interface CarouselDoc {
  id: string
  title: string
  brief: string
  format: CarouselFormat
  caption: string
  hashtags: string[]
  slides: CarouselSlide[]
  /** O visual de todas as imagens (técnica, paleta, luz); documentos antigos não têm. */
  look?: string
  /** Seed base: o slide i usa seed + i, para refazer igual. */
  seed: number
  /** Nome da conta que aparece na prévia (sem @). */
  handle: string
  /** A tipografia: moderna (geist), clássica (serif), condensada (bold), elegante, editorial, ou a de um modelo pronto (luxe, paper, tech). */
  font: import('../engine/carousel-templates.mjs').SlideFont
  /** O modelo pronto (carousel-templates.mjs): cores, foto em cartão ou cobrindo, enfeites e contador. Sem ele, o desenho de antes. */
  template?: string
  /** O contador "1/10" no canto de cada slide (ligado se não disser). */
  counter?: boolean
  /** Usa o kit da marca (cores, tipografia e logo). */
  brand?: boolean
  /** As imagens formam uma paisagem contínua: cada slide continua o anterior. */
  panorama?: boolean
  at?: number
}
export interface AgentPlan {
  reply: string
  steps: AgentStep[]
  /** O pedido como o agente entendeu, no idioma da pessoa. */
  intent?: string
  /** Respostas para clicar, quando o agente pergunta antes de fazer. */
  ask?: string[]
  /** Uma preferência que a pessoa pediu para lembrar. */
  remember?: string
  /** Os pinos que estavam na imagem quando o plano foi feito ("pin 2" acha o objeto ali). */
  pins?: AgentPin[]
  /** O arquivo que "open" quer dizer, ou null. */
  open: string | null
  /** Os arquivos que "r1", "r2"... querem dizer. */
  recent?: (string | null)[]
  /** Quanto o modelo levou para planejar (ms) e qual modelo planejou. */
  ms?: number
  brain?: string
}
/** O que o agente está fazendo enquanto pensa, para a tela mostrar ao vivo (turn: a mensagem a que se refere). */
export type AgentLive = { turn: string } & (
  | { type: 'look'; title: string }
  | { type: 'text'; reply: string; steps: AgentStep[]; lookup: string | null }
  | { type: 'lookup'; query: string }
  | { type: 'found'; query: string; title: string | null; url: string | null }
  | { type: 'repair' }
  | { type: 'review'; reply: string }
)
export interface AgentInfo {
  /** Modelo de texto que pensa (null: nenhum instalado). */
  brain: string | null
  /** Enxerga imagem: olha a imagem aberta e confere o resultado. */
  sees: boolean
  /** Pode consultar a Wikipédia (Ajustes). */
  web: boolean
}
/** Pino numerado na imagem aberta: x e y de 0 a 1. */
export interface AgentPin {
  n: number
  x: number
  y: number
}
export interface AgentChatInfo {
  id: string
  title: string
  at: number
}
export interface AgentReview {
  ok: boolean
  reply: string
  next: string[]
  /** Quando não saiu o pedido: o pedido que conserta. */
  fix: string | null
}
export interface AgentMessage {
  role: 'person' | 'agent'
  text: string
}
export type ToolSource = { file: string } | { image: Uint8Array; name: string; width: number; height: number }

/** Andamento de um pedido das abas Imagem e Vídeo. start: saiu da fila e começou a rodar. */
export type RunEvent = { run: string } & ({ type: 'start' } | { type: 'translating'; improve?: boolean } | { type: 'checking'; best?: boolean; before?: boolean } | { type: 'stage'; stage: 'load' | 'finish' } | { type: 'progress'; done: number; total: number } | { type: 'node'; done: number; total: number; doing?: Phase } | { type: 'preview'; src: string })
/** Etapa do nó que o motor roda agora (phaseOf em src/engine/progress.mjs). */
export type Phase = 'load' | 'read' | 'see' | 'sample' | 'decode' | 'upscale' | 'video' | 'save'

type Unsubscribe = () => void
export type SetupProblem = 'drive' | 'moved' | 'disk' | 'locked' | 'folder' | 'driver' | 'gpu'

/** Um passo da instalação do motor. part: quanto dele já foi, medido (null: nada para medir agora); share: a instalação inteira; os dois de 0 a 1. */
export interface InstallStep {
  n: number
  total: number
  label: string
  part: number | null
  share: number
  /** A conta: "1,2 de 4,9 GB · 48 MB/s · 2 min". */
  detail: string
  /** A internet parou. */
  halted: boolean
}

/** FramesUI MCP: uma chamada de agente, para a lista em Ajustes. outcome: ok, denied, invalid ou error. */
export interface AgentActivity {
  at: number
  tool: string
  outcome: string
  ms: number
  message?: string
}
export interface AgentsState {
  on: boolean
  /** Agentes ligados agora. */
  links: number
  /** Como ligar um agente: a linha do Claude Code e o trecho de configuração, com os caminhos deste PC. */
  setup: { claude: string; json: string }
  /** O comando framesui (FramesUI CLI): se está instalado e em qual arquivo. */
  cli: { installed: boolean; file: string }
  activity: AgentActivity[]
}
/** Pedido do agente que só a pessoa decide. */
export interface AgentAsk {
  id: string
  risk: string
  title: string
  action: string
  detail: string
  /** De quem é a autorização pedida (data:); só nesse pedido. */
  photos: string[]
  /** Quantos arquivos do pedido não dá para mostrar (vídeo, formato que a janela não abre). */
  unseen: number
}

declare global {
  interface Window {
    api: {
      /** Idioma na abertura: o ajuste ("auto" ou um código) e o que vale agora. */
  lang: LangInfo
  setLang(setting: string): Promise<LangInfo>
  boot(): Promise<BootInfo>
  modelLists(): Promise<{ models: string[]; loras: string[] } | null>
  loras(of: { template?: string | null; model?: string }): Promise<LoraInfo>
      history(): Promise<Entry[]>
      status(): Promise<Status | null>
      /** run: id do pedido, dado pela interface (andamento em onRun, cancelar com cancel). */
      generate(run: string, params: GenerateParams): Promise<Entry[]>
      imageModels(): Promise<ImageModel[]>
      /** Tradução do pedido para o inglês: ligada em Ajustes e com um modelo no PC que traduz. */
      translator(): Promise<TranslateStatus>
      setTranslate(on: boolean): Promise<void>
      setEnhance(on: boolean): Promise<void>
      textModels(): Promise<TextModels>
      setTextModel(id: string): Promise<void>
      setPromptModel(id: string): Promise<void>
      setBest(on: boolean): Promise<void>
      setMemory(setting: MemorySetting): Promise<BootInfo>
      extensions(): Promise<ExtensionInfo[]>
      installExtension(id: string): Promise<{ list: ExtensionInfo[]; boot: BootInfo }>
      enableExtension(id: string, on: boolean): Promise<{ list: ExtensionInfo[]; boot: BootInfo }>
      removeExtension(id: string): Promise<{ list: ExtensionInfo[]; boot: BootInfo }>
      extensionsFor(types: string[]): Promise<ExtensionInfo[]>
      onExtension(cb: (ev: { id: string; step: string | null }) => void): Unsubscribe
      favorite(file: string, fav: boolean): Promise<Entry[]>
      cancel(run: string): Promise<void>
      catalog(): Promise<Record<string, unknown>>
      runFlow(prompt: Record<string, unknown>, opts: { run: string; targets?: string[] }): Promise<FlowRun>
      cancelRun(run: string): Promise<void>
      onFlow(cb: (ev: FlowEvent) => void): Unsubscribe
      openFlow(): Promise<{ name: string; bytes: Uint8Array } | null>
      templates(): Promise<Template[]>
      videoStatus(): Promise<VideoStatus>
      generateVideo(run: string, params: VideoParams): Promise<Entry>
      /** null: o motor instalado não trouxe o fluxo da ferramenta. */
      tools(): Promise<{ upscale: UpscaleInfo | null; cutout: ToolInfo | null; edit: EditInfo | null; pick: { template: string; size: number; missing: number }; guide: GuideFiles }>
      /** O mapa que a imagem vai seguir (PNG) e o nome da foto na pasta de entrada; map null: a pose não achou ninguém. */
      guideMap(input: { kind: ControlKind; draft?: boolean } & GuideSource): Promise<{ image: string; map: Uint8Array | null }>
      /** Máscara (PNG cinza, branco onde selecionou) do assunto, do fundo ou do objeto num ponto (x e y de 0 a 1). */
      select(input: { file?: string; image?: Uint8Array; width?: number; height?: number; what: 'subject' | 'background' | 'point'; x?: number; y?: number }): Promise<Uint8Array>
      accountState(): Promise<AccountState>
      accountCode(email: string): Promise<void>
      accountEnter(email: string, code: string): Promise<AccountState>
      accountLeave(): Promise<AccountState>
      accountDelete(): Promise<AccountState>
      onAccount(fn: (s: AccountState) => void): () => void
      cloudState(): Promise<CloudState>
      /** Abre o navegador e volta quando a conta liga. */
      cloudConnect(): Promise<CloudState>
      cloudStop(): Promise<void>
      cloudKey(key: string): Promise<CloudState>
      cloudDisconnect(): Promise<CloudState>
      cloudAccount(): Promise<CloudAccount>
      cloudLimits(): Promise<void>
      cloudModels(): Promise<CloudModel[]>
      cloudPrice(model: string): Promise<CloudPrice>
      /** Volta com as imagens; vídeo volta vazio e chega depois pelo Histórico. */
      cloudMake(run: string, input: { model: string; prompt: string; ratio: string; size: string; quality: string; count: number; seconds: number; photos: Uint8Array[]; clip?: Uint8Array; consent?: boolean }): Promise<Entry[]>
      cloudCancel(run: string): Promise<void>
      onCloud(fn: (ev: CloudState | { error: string }) => void): () => void
      soundStatus(): Promise<SoundStatus>
      /** Envia um áudio e devolve o nome dele no motor. */
      uploadAudio(bytes: Uint8Array): Promise<string>
      uploadVideo(bytes: Uint8Array): Promise<string>
      speak(run: string, input: ({ file: string } | { image: Uint8Array; name: string }) & { audioName?: string; audioFile?: string; start: number; seconds: number; prompt: string; format: string; quality: 'draft' | 'full'; seed?: number; consent?: boolean }): Promise<Entry>
      music(run: string, input: { style: string; lyrics: string; seconds: number; bpm?: number; key?: string; language?: string; seed?: number }): Promise<Entry>
      upscale(run: string, input: { factor: 2 | 4; engine?: 'seedvr2' | 'gan' } & ToolSource): Promise<Entry>
      cutout(run: string, input: ToolSource): Promise<Entry>
  expand(run: string, input: (ToolSource & { format: ExpandFormat; text: string; anchor?: ExpandAnchor }) | { again: string }): Promise<Entry>
  relight(run: string, input: (ToolSource & { light: Light | null; text: string; from?: LightFrom }) | { again: string }): Promise<Entry>
  /** FramesUI Agent: o pedido vira um plano (nada roda); cada passo confirmado roda na fila como a ação dele. */
  agentPlan(input: { request: string; open: string | null; history: AgentMessage[]; turn: string; recent: string[]; template: string | null; memory: string[]; pins: AgentPin[] }): Promise<AgentPlan>
  agentInfo(): Promise<AgentInfo>
  /** Foto do PC (PNG) para o Agente: entra no Histórico com tool 'photo'. */
  agentPhoto(input: { name: string; image: Uint8Array }): Promise<Entry>
  agentWeb(): Promise<boolean>
  setAgentWeb(on: boolean): Promise<void>
  agentSource(url: string): Promise<void>
  agentPick(input: { request: string; next: string; files: string[] }): Promise<{ best: number; why: string } | null>
  agentReview(input: { request: string; steps: string[]; files: string[]; turn: string }): Promise<AgentReview | null>
  /** O pedido é um filme? Se for, o começo dele: studio, formato, duração e perguntas (src/engine/filmchat.mjs). */
  agentFilm(input: { request: string; sure?: boolean; history?: AgentMessage[] }): Promise<import('../engine/filmchat.mjs').FilmStart>
  agentCancel(): Promise<void>
  agentStep(run: string, input: { step: AgentStep; source: string | null; template: string | null; model: string; extra?: { file: string; kind: string }[]; pins?: AgentPin[] }): Promise<Entry | Entry[]>
  /** Conversas do Agente guardadas no disco e o que ele lembra. */
  /** Pasta de resultados: onde fica, salvar automaticamente, por mês, quantos resultados ainda não estão lá. */
  library(): Promise<{ folder: string; custom: boolean; auto: boolean; byMonth: boolean; flow: boolean; unsaved: number }>
  setLibrary(input: { auto?: boolean; byMonth?: boolean; flow?: boolean; reset?: boolean }): Promise<void>
  libraryPick(): Promise<string | null>
  libraryOpen(): Promise<void>
  saveResult(name: string): Promise<string>
  /** Guarda a legenda (.srt), a capa ou a pasta para um editor de vídeo (project) ao lado do filme, na pasta de resultados. Devolve onde ficou. */
  filmFile(input: { film: string; kind: 'captions' | 'cover' | 'project'; image?: Uint8Array }): Promise<string>
  saveAll(): Promise<number>
  agentChats(): Promise<{ memory: string[]; chats: AgentChatInfo[]; last: { id: string; turns: unknown[] } | null }>
  agentChat(input: { id: string }): Promise<{ id: string; turns: unknown[] } | null>
  agentChatSave(input: { id: string; title: string; turns: unknown[]; memory: string[] }): Promise<void>
  agentChatDelete(input: { id: string }): Promise<void>
  agentChatsClear(): Promise<void>
      /** paint: PNG com branco onde mudar, ou null para a imagem toda; again: edição para refazer com outra seed. */
      edit(run: string, input: (ToolSource & { text: string; lettering?: string; paint: Uint8Array | null }) | { again: string }): Promise<Entry>
      /** Fundo novo atrás de um recorte do Histórico (Remover fundo). */
      backdrop(run: string, input: { file: string; kind: Backdrop; color?: string; text?: string } | { again: string }): Promise<Entry>
  reference(run: string, input: ReferenceParams): Promise<Entry[]>
  /** O último quadro de um vídeo do Histórico, como imagem. */
  lastFrame(run: string, input: { file: string }): Promise<Entry>
  /** Um vídeo do Histórico 2x ou 4x maior, com o som dele. */
  upscaleVideo(run: string, input: { file: string; factor?: 2 | 4; exact?: '1440p'; engine?: 'seedvr2' | 'gan' }): Promise<Entry>
  /** Continua um vídeo do Histórico; os dois saem num arquivo só. */
  extend(run: string, input: { file: string; prompt: string; seconds: number }): Promise<Entry>
  loop(run: string, input: { file: string; format: 'gif' | 'webp'; size: 'small' | 'medium' | 'large' }): Promise<Entry>
  /** Carrossel: o plano do modelo local (src/engine/carousel.mjs). */
  carouselPlan(input: { brief: string; slides: number; format: CarouselFormat; anchors: RefKind[]; panorama?: boolean; template?: string }): Promise<CarouselPlan>
  /** A imagem de um slide, na fila: a capa (do Histórico) e as fotos-âncora como referência. */
  carouselSlide(run: string, input: { carousel: string; slide: number; scene: string; look?: string; place?: 'top' | 'middle' | 'bottom'; total?: number; consent?: boolean; format: CarouselFormat; seed?: number; cover?: string; scenes?: string[]; anchors?: (ToolSource & { kind: RefKind })[]; open?: boolean; template?: string }): Promise<Entry[]>
  carousels(): Promise<CarouselDoc[]>
  carouselSave(input: { doc: CarouselDoc }): Promise<void>
  carouselDelete(input: { id: string }): Promise<void>
  /** Os slides prontos (com o texto) numa pasta que a pessoa escolhe; null se ela desistiu. */
  carouselExport(input: { title: string; slides: Uint8Array[]; caption: string; ext: 'jpg' | 'png'; zip?: boolean; videos?: { at: number; file: string }[] }): Promise<string | null>
  /** Um slide vira vídeo curto (LTX-2.3), com a camada do texto por cima de cada quadro. */
  carouselVideo(run: string, input: { carousel: string; slide: number; file: string; overlay: Uint8Array; scene: string; look?: string; format: CarouselFormat; seed?: number }): Promise<Entry>
  /** Cada slide comparado com a capa pelo modelo de visão; null sem modelo que vê no PC. */
  carouselCheck(input: { cover: string; slides: string[]; look?: string }): Promise<{ file: string; same: boolean; why: string }[] | null>
  /** Modo Diretor: o roteiro do modelo local (src/engine/director.mjs). */
  /** elements: os escolhidos com @ (só o id conta: o resto vem do arquivo). */
  directorPlan(input: { idea: string; format: FilmFormat; seconds: number; elements?: { id: string }[]; studio?: StudioKind; product?: string; song?: FilmSong; tempo?: Tempo; set?: FilmSet; chat?: boolean; before?: { plan: FilmPlan; episode: import('../engine/series.mjs').Episode } }): Promise<FilmPlan>
  /** O modelo de vídeo do studio: o tamanho e quantos arquivos faltam. */
  directorNeeds(input: { studio: StudioKind }): Promise<{ template: string; size: number; missing: number; better?: boolean } | null>
  directorSound(): Promise<{ template: string; size: number; missing: number; fits: boolean } | null>
  /** Folha (id), lugar (id) ou primeiro quadro de um plano (shot), na fila; from: o vídeo do plano anterior, que continua neste. */
  directorStill(run: string, input: { film: string; plan: FilmPlan; format: FilmFormat; id?: string; shot?: number; sheets?: Record<string, string>; from?: string; end?: boolean; product?: string; seed?: number }): Promise<Entry>
  /** O quadro conferido contra as folhas pelo modelo que vê; null sem modelo que vê no PC. */
  /** Confere o primeiro quadro (frame: elenco e lugar) ou o último quadro do vídeo (clip: o lugar). place: reprovou pelo lugar. */
  /** O que cada plano precisa mostrar para ser possível (sense.mjs); null sem modelo ou sem resposta que sirva. */
  directorChange(input: { plan: FilmPlan; piece: FilmPiece; words: string }): Promise<{ said: string; shot?: Partial<FilmShot>; member?: Partial<Pick<FilmMember, 'look' | 'traits'>>; film?: FilmChange; ask?: undefined; other?: undefined } | { ask: string; said?: undefined; shot?: undefined; member?: undefined; film?: undefined; other?: undefined } | { other: true; ask?: undefined; said?: undefined; shot?: undefined; member?: undefined; film?: undefined }>
  directorPerson(input: { bytes: Uint8Array; member: { look: string }; consent: boolean }): Promise<Required<Pick<FilmMember, 'photo' | 'look' | 'traits'>>>
  directorSense(input: { plan: FilmPlan }): Promise<{ needs: string[][] | null; thing?: FilmPlan['thing'] } | null>
  directorCheck(input: { plan: FilmPlan; shot: number; frame?: string; clip?: string; end?: boolean; sheets: Record<string, string>; product?: string }): Promise<{ ok: boolean; why: string; place?: boolean; product?: boolean; gone?: boolean; sense?: boolean; faults: number; grave: boolean; unsure: boolean; flaws: ('people' | 'hand' | 'weapon' | 'loose')[] } | null>
  directorClip(run: string, input: { film: string; plan: FilmPlan; format: FilmFormat; shot: number; frame: string; end?: string; song?: FilmSong | null; seed?: number }): Promise<Entry>
  directorOwnPhoto(input: { name: string; image: Uint8Array; consent: boolean }): Promise<Entry>
  directorOwnVideo(run: string, input: { name: string; video: Uint8Array; format: FilmFormat; from?: number; at?: number; consent: boolean }): Promise<Entry & { frame: Entry }>
  directorFilm(run: string, input: { film: string; title: string; clips: string[]; trims?: { shot: number; from: number; to: number }[]; covered?: number[]; studio?: StudioKind; song?: FilmSong | null; grain?: boolean; cut?: { plan: FilmPlan; calm?: boolean; sound?: FilmSoundWay; music?: boolean; take?: number; captions?: CaptionLayer[] } }): Promise<Entry>
  /** Filma um plano num modelo pago; volta quando o pedido foi aceito. cost: o preço que a pessoa viu, o teto. */
  /** Quanto o filme já custou nos modelos pagos, o que está a caminho e o teto dele (null: sem teto). */
  filmCost(film: string): Promise<FilmCost>
  filmCap(film: string, cap: number | null): Promise<FilmCost>
  directorCloud(input: { film: string; plan: FilmPlan; format: FilmFormat; shot: number; order: string; sheets: Record<string, string>; product?: string; pictures: Uint8Array[]; cost: number }): Promise<void>
  directorOrders(orders: string[]): Promise<Record<string, { state: 'making' | 'ready' | 'lost'; file?: string; seconds?: number; pct?: number | null; paused?: string | null; sending?: boolean; loose?: boolean }>>
  films(): Promise<FilmDoc[]>
  filmSave(input: { doc: FilmDoc }): Promise<void>
  filmDelete(input: { id: string }): Promise<void>
  onFilmNew(fn: () => void): () => void
  /** Um agente de fora pede uma etapa de um filme, ou uma peça dela (only: o id da folha ou o número do plano). */
  onFilmAsk(fn: (ask: { ask: string; id: string; step: 'cast' | 'storyboard' | 'videos' | 'edit'; only?: string }) => void): () => void
  filmReply(input: { ask?: string; made?: number; done?: boolean; error?: string }): Promise<void>
  elements(): Promise<FilmElement[]>
  elementSave(input: { element: Omit<FilmElement, 'id'> & { id?: string } }): Promise<FilmElement>
  elementDelete(input: { id: string }): Promise<void>
  carouselBrand(): Promise<BrandKit | null>
  carouselBrandSave(input: { kit: BrandKit }): Promise<BrandKit>
  agents(): Promise<AgentsState>
  setAgents(on: boolean): Promise<AgentsState>
  /** Instala ou tira o framesui.cmd. */
  cliInstall(on: boolean): Promise<AgentsState>
  agentAnswer(id: string, ok: boolean): Promise<void>
      uploadImage(bytes: Uint8Array): Promise<string>
      entryGraph(file: string): Promise<Record<string, unknown> | null>
      templateJson(name: string): Promise<unknown>
      appSpec(name: string): Promise<AppInfo>
      modelFiles(): Promise<ModelFileInfo[]>
      /** Pastas de outros programas; models null: a pasta não está mais no PC. */
      otherModels(): Promise<{ root: string; models: number | null }[]>
      /** null: a pessoa fechou o seletor. */
      addOtherModels(): Promise<BootInfo | null>
      removeOtherModels(root: string): Promise<BootInfo>
      removeModel(folder: string, name: string): Promise<BootInfo | null>
      runApp(run: string, name: string, input: Omit<AppRequest, 'template'> & { params?: SavedParams; consent?: boolean }): Promise<Entry[]>
      /** simple: só os arquivos que a aba Imagem usa do fluxo. */
      download(name: string, simple?: boolean): Promise<void>
      cancelDownload(name: string): Promise<void>
      saveFlow(name: string, content: unknown, kind?: 'frames' | 'comfy' | 'api'): Promise<string | null>
      /** Modelos que um fluxo aberto lista e o PC não tem: os que dá para baixar (com o tamanho, quando o servidor diz) e os que não. */
      flowModels(models: { name: string; url: string; directory: string }[]): Promise<{ files: { name: string; directory: string; size: number | null }[]; manual: string[] }>
      flowDownload(models: { name: string; url: string; directory: string }[]): Promise<void>
      /** O que há num link do Hugging Face ou do Civitai, sem baixar; pick: qual arquivo; folder: a pasta que a pessoa escolheu. */
      readLink(input: { link: string; pick?: string; folder?: string }): Promise<ModelLink>
      linkDownload(input: { link: string; pick?: string; folder?: string }): Promise<{ name: string; folder: string; installed: boolean }>
      linkOpen(url: string): Promise<void>
      /** Abre a licença do app ou os créditos do que ele usa. */
      legal(which: 'license' | 'notices'): Promise<void>
      support(): Promise<void>
      reveal(file: string): Promise<void>
      /** Manda o resultado para a Lixeira e devolve o histórico sem ele. */
      trash(file: string): Promise<Entry[]>
      /** Tela que quebrou (Crash.tsx): vai para o registro local. */
      screenError(input: { text: string }): Promise<void>
      /** Até 50 por vez. failed: os que continuam no Histórico; kept: cópias da pasta de resultados que não saíram. */
      trashMany(input: { files: string[]; copies: boolean }): Promise<{ failed: string[]; kept: number }>
      /** Traz de volta o que acabou de ser apagado; missing: os que não deram para trazer da Lixeira. */
      trashUndo(input: { files: string[] }): Promise<{ back: number; missing: number; list: Entry[] }>
      /** As fotos de partida do que acabou de ser apagado vão para a Lixeira; held: as que a tela ainda usa. */
      trashInputs(input: { held: string[] }): Promise<void>
      /** A fila acabou com fotos à espera: hora de dizer de novo o que a tela usa. */
      onInputsReady(cb: () => void): () => void
      /** null: a pessoa fechou a escolha da pasta ou parou. */
      batchState(): Promise<BatchView | null>
      batchPick(): Promise<BatchFolder | null>
      /** Volta quando o lote acaba ou para; o andamento vem em onBatch. */
      batchStart(work: BatchWork): Promise<BatchView | null>
      batchResume(input: { failed?: boolean }): Promise<BatchView | null>
      batchStop(): Promise<void>
      batchClear(): Promise<void>
      batchOpen(): Promise<void>
      onBatch(fn: (b: BatchView | null) => void): () => void
      onBatchShow(fn: () => void): () => void
      backupMake(): Promise<{ folder: string; results: number; bytes: number } | null>
      backupPick(): Promise<{ at: number; results: number; chats: number; documents: number } | null>
      backupRestore(): Promise<{ results: number; chats: number; documents: number; lang: string; setting: string } | null>
      backupStop(): Promise<void>
      backupOpen(): Promise<void>
      onBackupStep(fn: (s: { done: number; total: number }) => void): () => void
      copy(file: string): Promise<void>
      /** Copia o texto pelo processo principal (a página não tem permissão de área de transferência). */
      copyText(text: string): Promise<void>
      /** A receita que chegou por um link (recipe.mjs), uma vez só; recipe null: o link está estragado. */
      takeRecipe(): Promise<{ recipe: import('../engine/recipe.mjs').Recipe | null; model: string | null } | null>
      onRecipe(fn: () => void): () => void
      openModelsFolder(kind: 'checkpoints' | 'loras'): Promise<void>
      onPhase(cb: (phase: 'installing' | 'updating' | 'starting') => void): Unsubscribe
      /** O motor ligou de novo sem alguma extensão. */
      onBootInfo(cb: (info: BootInfo) => void): Unsubscribe
      /** Passo da primeira instalação (1 a 4). */
      onInstallStep(cb: (s: InstallStep) => void): Unsubscribe
      /** Atualização do app: baixando ou pronta para instalar ao reiniciar. */
      onUpdate(cb: (u: UpdateState | null) => void): Unsubscribe
      /** O que impede a primeira instalação (falta de espaço bloqueia; placa sem suporte deixa seguir). */
      preflight(): Promise<{ kind: SetupProblem; text: string }[]>
      /** take: a pasta de outra conta do Windows é da pessoa. forget: começar noutro disco. O app abre de novo. */
      dataFolder(what: 'take' | 'forget'): Promise<void>
      /** Copia o diagnóstico para a área de transferência (sem a pasta nem o nome do usuário) e devolve o texto. */
      diagnostics(): Promise<string>
      updateState(): Promise<UpdateState | null>
      updateInstall(): Promise<void>
      updateOptions(): Promise<{ auto: boolean }>
      setAutoUpdate(on: boolean): Promise<void>
      updateDownload(): Promise<void>
      updateSkip(): Promise<void>
      updateNews(): Promise<void>
      /** A versão publicada antes desta; null quando não há para qual voltar. */
      updatePrevious(): Promise<string | null>
      updateBack(version: string): Promise<void>
      onRun(cb: (ev: RunEvent) => void): Unsubscribe
      onAgentRun(cb: (ev: { run: string; view: 'image' | 'video'; label: string }) => void): Unsubscribe
      onAgentDone(cb: (ev: { run: string; entries?: Entry[]; error?: string }) => void): Unsubscribe
      /** Só depois de a página ser recarregada: resultado de um pedido feito antes. */
      onHistoryAdded(cb: (entries: Entry[]) => void): () => void
      onAgentAsk(cb: (ask: AgentAsk) => void): Unsubscribe
      onAgentAskDone(cb: (ev: { id: string }) => void): Unsubscribe
      onAgentLinks(cb: (links: number) => void): Unsubscribe
      onAgentActivity(cb: (item: AgentActivity) => void): Unsubscribe
  onAgentLive(cb: (ev: AgentLive) => void): Unsubscribe
      /** Clique no aviso do Windows: abre o resultado. */
      onOpen(cb: (entry: Entry) => void): Unsubscribe
      onDownload(cb: (d: DownloadEvent) => void): Unsubscribe
    }
  }
}

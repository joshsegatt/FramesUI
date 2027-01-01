import {
  type FinalConnectionState,
  type OnConnectEnd,
  addEdge,
  Background,
  BackgroundVariant,
  Handle,
  MiniMap,
  NodeResizer,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useEdgesState,
  useNodeConnections,
  useNodesState,
  useReactFlow,
  useReactFlowStoreApi,
  useViewportStore,
  type Connection,
  type Edge,
  type EdgeChangeset,
  type Node,
  type NodeChangeset,
  type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/base.css'
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowSquareIn,
  ArrowsCounterClockwise,
  CaretRight,
  CornersOut,
  DiceFive,
  Export,
  FloppyDisk,
  FolderOpen,
  Minus,
  Play,
  Plus,
  X,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react'
import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { txt2img } from '../../engine/client.mjs'
import type { Entry, ExtensionInfo } from '../frames'
import {
  portFor,
  activeInputs,
  compatible,
  defaultValues,
  fromPrompt,
  inputType,
  nodeHeight,
  parseCatalog,
  toPrompt,
  type Catalog,
  type FlowEdge,
  type FlowNode,
  type InputDef,
  type NodeDef,
  feeds,
  isPass,
  keepChoice,
  SWITCH,
} from './graph.mjs'
import { embedded, flatten, FRAMES_FORMAT, importFlow, missingTypes, readFlowFile, reviveFlow, toFramesFile, type FlowGroup, type Imported } from './import.mjs'
import { makeSub, openSub } from './fold.mjs'
import { dropPort, namePort, plug, type Side } from './ports.mjs'
import { copySubs, IN, isEnd, NEW, putAt, reseed, subAt, usedSubs, withSubs, type Flow, type Graph, type Sub } from './subgraph.mjs'
import { toApi, toWorkflow } from './export.mjs'
import { templateModels } from '../../engine/templates.mjs'
import { find, indexed } from './find.mjs'
import { arrange, dropTab, framed, lookOf, MAX_TABS, readTab, readTabs, writeTab, writeTabs, type Doc, type Look } from './look.mjs'
import { confirmDelete } from '../Confirm'
import { size } from '../fit'
import { Mark3D } from '../Mark3D'
import './flow.css'
import { getLang, msg, num, tr, trn } from '../../i18n.mjs'
import { FileButton } from '../FileButton'
import { message } from '../message'

type Status = 'running' | 'done' | 'error'
// ms: tempo da última execução; cached: veio pronto de uma execução anterior.
// mode: 2 silenciado, 4 pulado (como no ComfyUI).
type Live = { status?: Status; error?: string; peek?: string; images?: string[]; texts?: string[]; ms?: number; cached?: boolean }
type FData = { type: string; values: Record<string, unknown>; mode?: number; io?: FlowNode['io']; renaming?: boolean } & Live & Look
type FNode = Node<FData, 'frames'>
type GData = { title: string; color: string }
type GNode = Node<GData, 'fgroup'>
type AnyNode = FNode | GNode

// Folga do enquadramento em pixels (no React Flow 13 número é pixel, não fração); em cima e embaixo ficam as barras e o aviso.
const FIT_PADDING = { top: 76, bottom: 76, left: 32, right: 32 }
/** Dentro de um subgrafo, a trilha ocupa mais uma linha em cima. */
const fitPadding = () => (document.querySelector('.flow-crumbs') ? { ...FIT_PADDING, top: 124 } : FIT_PADDING)
// Fluxo que não cabe inteiro: ao abrir, o começo a 90% (texto com pelo menos 11 px); no botão "Ajustar à tela", a 60%, que mostra mais.
const START = 0.9
const START_WIDE = 0.6
/** Enquadra o fluxo pela regra de `framed`; false quando ainda não dá (sem nós, ou a tela do editor sem tamanho). */
function useFrame() {
  const flow = useReactFlow()
  const { viewportStore } = useReactFlowStoreApi()
  return (zoom: number, duration: number) => {
    const boxes = flow.getNodes().map(n => flow.getNodesBounds([n]))
    const { width, height } = viewportStore.getState()
    if (!boxes.length || !width || !height) return false
    const padding = fitPadding()
    const room = { width: width - padding.left - padding.right, height: height - padding.top - padding.bottom }
    void flow.fitBounds(framed(boxes, room, zoom), { padding, duration })
    return true
  }
}

// Nomes simples, traduzidos, para os nós e campos mais usados; o resto vem do motor, em inglês.
const TITLES: Record<string, string> = {
  CheckpointLoaderSimple: msg('Load model'),
  CLIPTextEncode: msg('Prompt text'),
  KSampler: msg('Sampler'),
  KSamplerAdvanced: msg('Advanced sampler'),
  EmptyLatentImage: msg('Empty image'),
  VAEDecode: msg('Decode image'),
  VAEEncode: msg('Encode image'),
  SaveImage: msg('Save image'),
  PreviewImage: msg('Preview image'),
  LoadImage: msg('Load image'),
  LoadVideo: msg('Load video'),
  LoadAudio: msg('Load sound'),
  LoraLoader: 'LoRA',
  ImageScale: msg('Resize image'),
  ImageScaleBy: msg('Resize by factor'),
  LatentUpscale: msg('Upscale latent'),
  LatentUpscaleBy: msg('Upscale latent by factor'),
  UpscaleModelLoader: msg('Load upscale model'),
  ImageUpscaleWithModel: msg('Upscale with model'),
  ControlNetLoader: msg('Load ControlNet'),
  ControlNetApply: msg('Apply ControlNet'),
  ConditioningCombine: msg('Combine conditioning'),
  VAELoader: msg('Load VAE'),
  CLIPSetLastLayer: msg('CLIP final layer'),
  ImageInvert: msg('Invert image'),
  Note: msg('Note'),
  MarkdownNote: msg('Note'),
  Reroute: msg('Reroute'),
  SetNode: msg('Set by name'),
  GetNode: msg('Get by name'),
  [SWITCH]: msg('First available'),
}
const LABELS: Record<string, string> = {
  ckpt_name: msg('model'),
  text: msg('text'),
  steps: msg('steps'),
  cfg: 'CFG',
  sampler_name: msg('sampler'),
  scheduler: msg('scheduler'),
  denoise: msg('strength'),
  width: msg('width'),
  height: msg('height'),
  batch_size: msg('count'),
  filename_prefix: msg('file prefix'),
  model: msg('model'),
  positive: msg('positive'),
  negative: msg('negative'),
  latent_image: msg('latent'),
  samples: msg('latent'),
  images: msg('images'),
  image: msg('image'),
  lora_name: 'LoRA',
  strength_model: msg('model strength'),
  strength_clip: msg('CLIP strength'),
  upscale_method: msg('method'),
  scale_by: msg('factor'),
}
const TYPE_NAMES: Record<string, string> = {
  MODEL: msg('model'),
  CONDITIONING: msg('conditioning'),
  LATENT: msg('latent'),
  IMAGE: msg('image'),
  MASK: msg('mask'),
}
// Cor por tipo de ligação: deixa ver de longe o que pode ligar em quê.
const TYPE_COLORS: Record<string, string> = {
  MODEL: '#f2a65a',
  CLIP: '#f2d45a',
  VAE: '#ef6f6c',
  CONDITIONING: '#e8b99a',
  LATENT: '#e48fc6',
  IMAGE: '#62b8f0',
  MASK: '#7fd98a',
  CONTROL_NET: '#5ad1c4',
  INT: '#b9c3d6',
  FLOAT: '#b9c3d6',
  STRING: '#c9d6b9',
  BOOLEAN: '#d6c3b9',
  COMBO: '#c3b9d6',
}
const color = (type: string) => TYPE_COLORS[type.split(',')[0]] ?? '#9b9ba1'
const title = (def: NodeDef) => (TITLES[def.type] ? tr(TITLES[def.type]) : def.title)
/** Nota: texto no canvas, sem portas de saída. A borda de saída de um subgrafo também não tem, mas não é nota. */
const isNote = (def: NodeDef | undefined) => !!def?.virtual && !def.outputs.length && !isEnd(def.type)
// "formato.codec" mostra só "codec"; "values.a" mostra "a".
const label = (name: string) => LABELS[name] ? tr(LABELS[name]) : name.split('.').pop()!.replace(/_/g, ' ')



// Dentro de um nó: catálogo, mudança de campo e execução até ele. Estável: nós não redesenham quando o fluxo muda em outro lugar.
const Ctx = createContext<{
  catalog: Catalog
  setValue: (id: string, name: string, value: unknown) => void
  runTo: (id: string) => void
  setLook: (ids: Set<string>, patch: Partial<Look>) => void
  rename: (id: string, on: boolean) => void
  toggleRandom: (id: string, name: string) => void
  setGroup: (id: string, patch: Partial<GData>) => void
  commit: () => void
  /** Escolher numa lista longa, com busca. */
  choose: (c: Choice) => void
  enter: (id: string) => void
  /** Outro nome para uma porta do subgrafo aberto; null tira a porta. */
  setPort: (side: Side, k: number, name: string | null) => void
}>(null!)

// Cores de grupo: tons apagados que não brigam com o laranja do sistema.
const GROUP_COLORS = ['#8a8a94', '#5e8fb8', '#6fa77a', '#c08a52', '#b87a9e', '#a89a5e']

function RawField({ value, onSet, ...rest }: { value: unknown; onSet: (v: unknown) => void; className: string; disabled: boolean; 'aria-label': string }) {
  // Valor de um campo especial do motor (curva, recorte...), editado como texto JSON.
  const shown = JSON.stringify(value ?? null)
  const [text, setText] = useState(shown)
  useEffect(() => setText(shown), [shown])
  return (
    <textarea
      {...rest}
      rows={2}
      value={text}
      onChange={e => setText(e.target.value)}
      onBlur={() => {
        try {
          onSet(JSON.parse(text))
        } catch {
          setText(shown) // texto inválido: volta ao valor anterior
        }
      }}
    />
  )
}

type Media = 'image' | 'video' | 'audio'
const MEDIA: Record<Media, { node: string; accept: string; send: (bytes: Uint8Array) => Promise<string> }> = {
  image: { node: 'LoadImage', accept: 'image/png,image/jpeg,image/webp', send: bytes => window.api.uploadImage(bytes) },
  video: { node: 'LoadVideo', accept: 'video/mp4,video/quicktime,video/webm', send: bytes => window.api.uploadVideo(bytes) },
  audio: { node: 'LoadAudio', accept: 'audio/*', send: bytes => window.api.uploadAudio(bytes) },
}
/** O campo do nó que recebe um arquivo deste tipo. */
const mediaField = (def: NodeDef | undefined, kind: Media) => def?.inputs.find(i => i.widget?.upload === kind)?.name

/** Campo de imagem, vídeo ou som: lista do que está na pasta de entrada, o arquivo escolhido e o botão para escolher um do computador. */
function MediaField({ kind, value, options, onSet }: { kind: Media; value: string; options: string[]; onSet: (v: string) => void }) {
  const [broken, setBroken] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => setBroken(false), [value])
  const pick = async (file: File | undefined) => {
    if (!file) return
    try {
      onSet(await MEDIA[kind].send(new Uint8Array(await file.arrayBuffer())))
      setErr('')
    } catch (e) {
      setErr(message(e))
    }
  }
  const shown = { src: `frames://input/${encodeURIComponent(value)}`, onError: () => setBroken(true) }
  return (
    <div className="fnode-image">
      {!value || broken ? (
        <p className="fnode-image-missing">
          {value ? tr('"{0}" is not on this computer. Choose a file of yours.', value) : kind === 'image' ? tr('Choose an image.') : tr('Choose a file.')}
        </p>
      ) : kind === 'image' ? (
        <img {...shown} alt={tr('Input image')} />
      ) : kind === 'video' ? (
        <video {...shown} className="nodrag" controls muted preload="metadata" aria-label={tr('Input video')} />
      ) : (
        <audio {...shown} className="nodrag" controls preload="metadata" aria-label={tr('Input audio')} />
      )}
      <div className="fnode-image-row">
        <select className="nodrag nowheel" value={value} onChange={e => onSet(e.target.value)} aria-label={tr('File')}>
          {!options.includes(value) && <option value={value}>{value || tr('No file')}</option>}
          {options.map(o => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
        <FileButton className="btn small file nodrag" accept={MEDIA[kind].accept} onFile={f => pick(f)}>
          {tr('Choose')}
        </FileButton>
      </div>
      {err && <small className="fnode-image-error">{err}</small>}
    </div>
  )
}

/** Lista maior que isto abre com busca, no lugar da lista do sistema. */
const LONG = 12
type Choice = { label: string; options: string[]; value: string; onPick: (v: string) => void }

function Widget({ id, input, value, random, step }: { id: string; input: InputDef; value: unknown; random?: boolean; step?: 1 | -1 }) {
  const { setValue, toggleRandom, choose } = useContext(Ctx)
  const w = input.widget!
  const set = (v: unknown) => setValue(id, input.name, v)
  const common = { className: 'nodrag nowheel', 'aria-label': label(input.name) }
  const v = value ?? w.default
  if (w.kind === 'combo' && w.upload) return <MediaField kind={w.upload} value={String(v ?? '')} options={w.options ?? []} onSet={set} />
  if (w.kind === 'combo') {
    const options = w.options ?? []
    if (options.length > LONG)
      return (
        <button {...common} className="fnode-choose nodrag" aria-haspopup="dialog" title={String(v ?? '')} onClick={() => choose({ label: label(input.name), options, value: String(v ?? ''), onPick: set })}>
          {String(v ?? '') || tr('None available')}
        </button>
      )
    return (
      <select {...common} value={String(v ?? '')} onChange={e => set(e.target.value)}>
        {!options.includes(String(v ?? '')) && <option value={String(v ?? '')}>{String(v ?? '') || tr('None available')}</option>}
        {options.map(o => (
          <option key={o} value={o}>{o}</option>
        ))}
      </select>
    )
  }
  if (w.kind === 'bool') return <input {...common} type="checkbox" checked={!!v} onChange={e => set(e.target.checked)} />
  if (w.kind === 'color') return <input {...common} type="color" value={String(v ?? '#000000')} onChange={e => set(e.target.value)} />
  if (w.kind === 'raw') return <RawField {...common} disabled={false} value={v} onSet={set} />
  if (w.kind === 'text') {
    return w.multiline ? (
      <textarea {...common} rows={3} value={String(v ?? '')} onChange={e => set(e.target.value)} />
    ) : (
      <input {...common} type="text" value={String(v ?? '')} onChange={e => set(e.target.value)} />
    )
  }
  const number = (
    <input
      {...common}
      type="number"
      min={w.min}
      max={w.max}
      step={w.step}
      value={String(v ?? '')}
      onChange={e => set(e.target.value === '' ? '' : w.kind === 'int' ? Math.round(Number(e.target.value)) : Number(e.target.value))}
    />
  )
  if (!w.control) return number
  return (
    <span className="fnode-seed">
      {number}
      <button className="nodrag" aria-pressed={!!random} onClick={() => toggleRandom(id, input.name)} title={step ? (step > 0 ? tr('Goes up by one on every run. Click to keep this one.') : tr('Goes down by one on every run. Click to keep this one.')) : random ? tr('A new seed on every run. Click to keep this one.') : tr('Always this seed. Click for a new one on every run.')} aria-label={tr('New seed on every run')}>
        {step ? <b aria-hidden="true">{step > 0 ? '+1' : '−1'}</b> : <DiceFive size={16} weight={random ? 'fill' : 'regular'} aria-hidden="true" />}
      </button>
    </span>
  )
}

/** Um nome sendo trocado: Enter ou sair do campo guarda, Esc desiste, vazio volta ao nome de sempre. `onDone` sem nada: ficou como estava. */
function NameField({ value, label, onDone }: { value: string; label: string; onDone: (next?: string) => void }) {
  const quit = useRef(false)
  return (
    <input
      className="fnode-name nodrag"
      autoFocus
      defaultValue={value}
      maxLength={60}
      aria-label={label}
      spellCheck={false}
      onFocus={e => e.target.select()}
      onKeyDown={e => {
        if (e.key === 'Escape') quit.current = true
        if (e.key === 'Escape' || e.key === 'Enter') e.currentTarget.blur()
      }}
      onBlur={e => {
        const next = e.target.value.trim()
        onDone(quit.current || next === value ? undefined : next)
      }}
    />
  )
}

/** O nome de uma porta na borda do subgrafo aberto: clicar troca, e o × tira a porta. */
function PortName({ side, k, name }: { side: Side; k: number; name: string }) {
  const { setPort } = useContext(Ctx)
  const [naming, setNaming] = useState(false)
  if (naming) return <NameField value={name} label={tr('Name of {0}', name)} onDone={next => (setNaming(false), next !== undefined && setPort(side, k, next))} />
  return (
    <>
      <button className="fnode-port-name nodrag" onClick={() => setNaming(true)} title={tr('Rename')} aria-label={tr('Rename {0}', name)}>
        {name}
      </button>
      <button className="fnode-port-drop nodrag" onClick={() => setPort(side, k, null)} title={tr('Remove')} aria-label={tr('Remove {0}', name)}>
        <X size={12} weight="bold" aria-hidden="true" />
      </button>
    </>
  )
}

/** Tempo de um nó na última execução: "0,4 s", "12 s" ou "1 min 5 s". */
const duration = (ms: number) => {
  if (ms < 10_000) return `${num(ms / 1000, 1)} s`
  const s = Math.round(ms / 1000)
  return s < 60 ? `${s} s` : tr('{0} min {1} s', Math.floor(s / 60), s % 60)
}

const AUDIO = /^data:audio\/|\.(flac|mp3|wav|opus|ogg)$/i

const FramesNode = memo(function FramesNode({ id, data, selected }: NodeProps<FNode>) {
  const { catalog, runTo, rename, setLook, enter } = useContext(Ctx)
  const name = (next?: string) => {
    if (next !== undefined) setLook(new Set([id]), { title: next || undefined })
    rename(id, false)
  }
  // Só as ligações deste nó: ligar ou desligar outro nó não redesenha este.
  const conns = useNodeConnections({ handleType: 'target' })
  const connected = useMemo(() => new Set(conns.map(c => (c.targetHandle ?? '').slice(2))), [conns])
  const outside = useMemo(() => new Set(conns.filter(c => c.source === IN).map(c => (c.targetHandle ?? '').slice(2))), [conns])
  const def = catalog[data.type]
  if (data.type === 'Reroute') {
    return (
      <div className="freroute" data-selected={selected || undefined} title={tr('Reroute')}>
        <Handle type="target" position={Position.Left} id="i:in" />
        <Handle type="source" position={Position.Right} id="o0" />
      </div>
    )
  }
  if (isNote(def)) return <NoteNode id={id} text={String(data.values.text ?? '')} selected={selected} />
  if (!def) {
    return (
      <div className="fnode" data-status="error">
        <header>{data.type}</header>
        <p className="fnode-msg">{tr('The installed engine does not have this node.')}</p>
      </div>
    )
  }
  const inputs = activeInputs(def.inputs, data.values, connected)
  const links = inputs.filter(i => i.link)
  const widgets = inputs.filter(i => i.widget && !i.computed)
  const end = isEnd(data.type)
  return (
    <div className="fnode" data-sub={def.sub || undefined} data-end={end || undefined} data-status={data.status} data-selected={selected || undefined} data-output={def.outputNode || undefined} data-mode={MODES[data.mode ?? 0]} data-tint={data.color ? '' : undefined} data-collapsed={data.collapsed || undefined} style={data.color ? ({ '--tint': data.color } as CSSProperties) : undefined}>
      <header title={[data.title && title(def), def.description].filter(Boolean).join('\n') || undefined} onDoubleClick={() => !def.sub && !end && rename(id, true)}>
        {data.collapsed && (
          <button className="fnode-open nodrag" onClick={() => setLook(new Set([id]), { collapsed: undefined })} title={tr('Expand')} aria-label={tr('Expand {0}', data.title ?? title(def))}>
            <CaretRight size={12} weight="bold" aria-hidden="true" />
          </button>
        )}
        {data.renaming ? <NameField value={data.title ?? title(def)} label={tr('Node name')} onDone={name} /> : <span>{data.title ?? title(def)}</span>}
        {data.mode === 4 && <small className="fnode-mode" title={tr('Skipped: the input passes straight to the output. Ctrl+B turns it back on.')}>{tr('Skipped')}</small>}
        {data.mode === 2 && <small className="fnode-mode" title={tr('Muted: it does not run, nor what needs it. Ctrl+M turns it back on.')}>{tr('Muted')}</small>}
        {data.status === 'running' && <i className="fnode-run" aria-label={tr('Running')} />}
        {def.sub && (
          <button className="fnode-open enter nodrag" onClick={() => enter(id)} title={tr('Open subgraph')} aria-label={tr('Open subgraph {0}', data.title ?? title(def))}>
            <ArrowSquareIn size={16} weight="duotone" aria-hidden="true" />
          </button>
        )}
        {!def.virtual && (
          <button className="fnode-play nodrag" onClick={() => runTo(id)} title={tr('Run up to here')} aria-label={tr('Run up to {0}', title(def))}>
            <svg width="12" height="12" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M6.5 4.5v11l9-5.5z" fill="currentColor" />
            </svg>
          </button>
        )}
      </header>
      {/* Recolhido: todos os pontos juntos no meio da borda, para as ligações continuarem no lugar. */}
      {data.collapsed && (
        <div className="fnode-folded" aria-hidden="true">
          {inputs.filter(i => i.link || inputType(i)).map(i => (
            <Handle key={i.name} type="target" position={Position.Left} id={`i:${i.name}`} isConnectable={false} />
          ))}
          {def.outputs.map((_, n) => (
            <Handle key={n} type="source" position={Position.Right} id={`o${n}`} isConnectable={false} />
          ))}
        </div>
      )}
      {!data.collapsed && (links.length > 0 || def.outputs.length > 0) && (
        <div className="fnode-io">
          <ul>
            {links.map((i, k) => (
              <li key={i.name} className="fnode-port in" data-new={(end && i.name === NEW) || undefined}>
                <Handle type="target" position={Position.Left} id={`i:${i.name}`} style={{ '--c': color(i.link!) } as CSSProperties} />
                {!end ? (i.label ?? label(i.name)) : i.name === NEW ? tr('New output') : <PortName side="outputs" k={k} name={i.label ?? label(i.name.toLowerCase())} />}
                {i.optional && !end && <small>{tr('optional')}</small>}
              </li>
            ))}
          </ul>
          <ul>
            {def.outputs.map((o, n) => (
              <li key={end ? o.name : n} className="fnode-port out" data-new={(end && o.name === NEW) || undefined}>
                {end ? (
                  o.name === NEW ? tr('New input') : <PortName side="inputs" k={n} name={o.label ?? label(o.name.toLowerCase())} />
                ) : (
                  o.label ?? (TYPE_NAMES[o.type] && !def.sub ? tr(TYPE_NAMES[o.type]) : label(o.name.toLowerCase()))
                )}
                <Handle type="source" position={Position.Right} id={`o${n}`} style={{ '--c': color(o.type) } as CSSProperties} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {!data.collapsed && widgets.length > 0 && (
        <div className="fnode-fields">
          {widgets.map(i => {
            const type = inputType(i)
            return (
              <label key={i.name} className="fnode-field" data-kind={i.widget!.upload ?? i.widget!.kind}>
                {/* Todo campo também aceita ligação (menos os especiais sem ponto), como no ComfyUI. */}
                {type && <Handle type="target" position={Position.Left} id={`i:${i.name}`} style={{ '--c': color(type) } as CSSProperties} />}
                <span>{i.label ?? label(i.name)}</span>
                {connected.has(i.name) ? <em className="fnode-linked">{outside.has(i.name) ? tr('set outside the subgraph') : tr('comes from another node')}</em> : <Widget id={id} input={i} value={data.values[i.name]} random={data.random?.includes(i.name)} step={data.step?.[i.name]} />}
              </label>
            )
          })}
        </div>
      )}
      {data.collapsed ? null : data.peek ? (
        <div className="fnode-images">
          <img src={data.peek} alt={tr('Preview of the image being generated')} />
        </div>
      ) : data.images?.length ? (
        <div className="fnode-images">
          {data.images.map((src, n) =>
            AUDIO.test(src) ? (
              <div key={n} className="fnode-audio">
                <audio src={src} controls className="nodrag" aria-label={tr('Node audio')} />
                {src.startsWith('frames://output/') && (
                  <button className="link nodrag" onClick={() => void window.api.reveal(decodeURIComponent(src.slice(16)))}>
                    {tr('Show in folder')}
                  </button>
                )}
              </div>
            ) :
            /\.(mp4|webm|mov)($|\?)/i.test(src) ? (
              <video key={n} src={src} controls loop muted playsInline aria-label={tr('Node video')} />
            ) : (
              <img key={n} src={src} alt={tr('Node result')} />
            ),
          )}
        </div>
      ) : def.outputNode && widgets.length === 0 && !data.texts ? (
        <p className="fnode-msg">{tr('The result shows up here after you run.')}</p>
      ) : null}
      {!data.collapsed && data.texts && (
        <div className="fnode-images">
          {data.texts.map((text, n) => (
            <pre key={n} className="fnode-text nodrag nowheel" tabIndex={0} aria-label={tr('Node text')}>{text}</pre>
          ))}
        </div>
      )}
      {data.status === 'error' && data.error && <p className="fnode-msg error">{data.error}</p>}
      {!data.collapsed && (data.cached || data.ms !== undefined) && (
        <p className="fnode-time" data-cached={data.cached || undefined}>
          {data.cached ? tr('Reused from the previous run') : duration(data.ms!)}
        </p>
      )}
    </div>
  )
})

const MODES: Record<number, string | undefined> = { 2: 'mute', 4: 'bypass' }

/** Nota: texto livre no canvas, como a do ComfyUI. Não vai ao motor. */
function NoteNode({ id, text, selected }: { id: string; text: string; selected: boolean }) {
  const { setValue } = useContext(Ctx)
  return (
    <div className="fnote" data-selected={selected || undefined}>
      <header>{tr('Note')}</header>
      <textarea className="nodrag nowheel" rows={5} value={text} placeholder={tr('Write a note')} onChange={e => setValue(id, 'text', e.target.value)} aria-label={tr('Note')} spellCheck={false} />
    </div>
  )
}

/** Grupo: arrasta pelo título (e leva os nós de dentro), redimensiona pelos cantos quando selecionado. */
const GroupNode = memo(function GroupNode({ id, data, selected }: NodeProps<GNode>) {
  const { setGroup, commit } = useContext(Ctx)
  const next = GROUP_COLORS[(GROUP_COLORS.indexOf(data.color) + 1) % GROUP_COLORS.length]
  return (
    <div className="fgroup" style={{ '--g': data.color } as CSSProperties} data-selected={selected || undefined}>
      <NodeResizer isVisible={selected} minWidth={180} minHeight={90} onResizeStart={commit} lineClassName="fgroup-line" handleClassName="fgroup-handle" />
      <header className="fgroup-header">
        <input className="nodrag" value={data.title} onChange={e => setGroup(id, { title: e.target.value.slice(0, 60) })} aria-label={tr('Group name')} spellCheck={false} />
        <button className="fgroup-color nodrag" style={{ '--n': next } as CSSProperties} onClick={() => setGroup(id, { color: next })} title={tr('Change color')} aria-label={tr('Change group color')} />
      </header>
    </div>
  )
})

const nodeTypes = { frames: FramesNode, fgroup: GroupNode }

const isFrames = (n: AnyNode): n is FNode => n.type === 'frames'
const toNodes = (list: FlowNode[]): FNode[] => list.map(n => ({ id: n.id, type: 'frames', position: n.position, ...(isEnd(n.type) ? { deletable: false } : {}), data: { type: n.type, values: n.values, ...(n.mode ? { mode: n.mode } : {}), ...(n.io ? { io: n.io } : {}), ...lookOf(n) } }))
const toGroups = (list: FlowGroup[]): GNode[] =>
  // zIndex bem baixo: mesmo selecionado (o React Flow sobe 1000), o grupo fica atrás dos nós.
  list.map(g => ({ id: g.id, type: 'fgroup', position: { x: g.x, y: g.y }, width: g.w, height: g.h, zIndex: -1001, dragHandle: '.fgroup-header', data: { title: g.title, color: g.color } }))
// Tipo que sai de uma porta; de um reroute, Set ou Get, o tipo do que entra nele (qualquer, sem nada ligado).
const outType = (catalog: Catalog, nodes: AnyNode[], e: { source: string | null; sourceHandle?: string | null }, edges: { source: string; target: string; sourceHandle?: string | null }[] = [], depth = 0): string => {
  const src = nodes.find(n => n.id === e.source)
  if (!src || !isFrames(src)) return ''
  if (isPass(src.data.type) || src.data.type === SWITCH) {
    const into = feeds({ id: src.id, ...src.data }, nodes.filter(isFrames).map(n => ({ id: n.id, ...n.data })), edges)
    return (into && depth < 50 && outType(catalog, nodes, into, edges, depth + 1)) || '*'
  }
  return catalog[src.data.type]?.outputs[Number((e.sourceHandle ?? 'o0').slice(1))]?.type || ''
}
const styled = (catalog: Catalog, nodes: AnyNode[], edges: FlowEdge[]): Edge[] => edges.map(e => ({ ...e, style: { stroke: color(outType(catalog, nodes, e, edges)) } }))
const plainNodes = (nodes: AnyNode[]): FlowNode[] => nodes.filter(isFrames).map(n => ({ id: n.id, type: n.data.type, position: n.position, values: n.data.values, ...(n.data.mode ? { mode: n.data.mode } : {}), ...(n.data.io ? { io: n.data.io } : {}), ...lookOf(n.data) }))
const plainGroups = (nodes: AnyNode[]): FlowGroup[] =>
  nodes
    .filter((n): n is GNode => n.type === 'fgroup')
    .map(g => ({ id: g.id, title: g.data.title, color: g.data.color, x: g.position.x, y: g.position.y, w: g.measured?.width ?? g.width ?? 300, h: g.measured?.height ?? g.height ?? 200 }))
const plainEdges = (edges: Edge[]): FlowEdge[] =>
  edges.map(e => ({ id: e.id, source: e.source, sourceHandle: e.sourceHandle ?? 'o0', target: e.target, targetHandle: e.targetHandle ?? '' }))

/** Caixa de um nó já medido (largura padrão enquanto não mede). */
const boxOf = (n: AnyNode) => ({ x: n.position.x, y: n.position.y, w: n.measured?.width ?? n.width ?? 300, h: n.measured?.height ?? n.height ?? 120 })

function defaultFlow(catalog: Catalog, models: string[]) {
  const graph = fromPrompt(txt2img({ ckpt: models[0] ?? '', prompt: 'a lighthouse on a cliff at sunset, crashing waves, cinematic photo', negative: 'blurry, low quality', seed: 42 }), catalog)
  // 4 colunas em vez de 5 (Salvar embaixo de Decodificar): o fluxo padrão cabe inteiro na tela sem afastar abaixo de 60%.
  const decode = graph.nodes.find(n => n.type === 'VAEDecode')
  const save = graph.nodes.find(n => n.type === 'SaveImage')
  if (decode && save) save.position = { x: decode.position.x, y: decode.position.y + nodeHeight(catalog.VAEDecode) + 32 }
  return { ...graph, groups: [] as FlowGroup[] }
}

/** O nó pode ser pulado (4) ou silenciado (2)? Dos que só existem no editor, o Get só silenciado e o Primeiro disponível dos dois jeitos. */
const canMode = (catalog: Catalog, type: string, mode: 2 | 4) => !catalog[type]?.virtual || type === SWITCH || (type === 'GetNode' && mode === 2)

/** O fluxo de uma aba; sem nada guardado, o padrão. */
const loadFlow = (id: string, catalog: Catalog, models: string[]): Doc => {
  const kept = readTab(localStorage, id)
  return kept ? { ...kept, ...reviveFlow(kept, catalog) } : { ...defaultFlow(catalog, models), name: '', dirty: false }
}

/**
 * O fluxo inteiro com os subgrafos, e onde a pessoa está nele. A tela mostra um plano só (o de `path`: os nós por onde ela entrou), e o
 * que está na tela é que vale para ele; `flow` guarda o resto. `live` é o que as execuções mostraram, pelo id já aberto ("12:7"), e muda
 * no lugar: a execução guarda o dela e acerta o fluxo certo em qualquer aba. `views`: a posição da tela em cada plano já visto.
 */
type Book = { flow: Flow; path: string[]; live: Map<string, Live>; views: Map<string, { x: number; y: number; zoom: number }> }
const bookOf = ({ nodes, edges, groups, subs = [] }: Graph & { subs?: Sub[] }): Book => ({ flow: { nodes, edges, groups, subs }, path: [], live: new Map(), views: new Map() })
const planeNodes = (g: Graph): AnyNode[] => [...toGroups(g.groups), ...toNodes(g.nodes)]
const catalogIn = (catalog: Catalog, { flow, path }: Book) => withSubs(catalog, flow.subs, subAt(flow, path))
/** O fluxo inteiro, com o que está na tela no lugar. */
const wholeOf = ({ nodes, edges, book }: Snapshot): Flow => putAt(book.flow, book.path, { nodes: plainNodes(nodes), edges: plainEdges(edges), groups: plainGroups(nodes) })
/** O começo do id aberto dos nós deste plano: "" na raiz, "12:" dentro do nó 12. */
const prefixOf = (path: string[]) => [...path, ''].join(':')

const NOTHING: Live = { status: undefined, error: undefined, peek: undefined, images: undefined, texts: undefined, ms: undefined, cached: undefined }
/** O que um subgrafo mostra: a soma dos nós de dentro e o resultado de "Executar até aqui" nele. */
function sumLive(live: Map<string, Live>, id: string): Live | undefined {
  const all = [...live].filter(([k]) => k === id || k.startsWith(`${id}:`)).map(([, v]) => v)
  const inside = all.filter(v => v !== live.get(id))
  if (!all.length) return
  const list = (of: (v: Live) => string[] | undefined) => {
    const out = all.flatMap(v => of(v) ?? [])
    return out.length ? out : undefined
  }
  const times = inside.flatMap(v => v.ms ?? [])
  return {
    status: (['error', 'running', 'done'] as const).find(s => all.some(v => v.status === s)),
    error: all.find(v => v.status === 'error')?.error,
    peek: all.find(v => v.peek)?.peek,
    images: list(v => v.images),
    texts: list(v => v.texts),
    ms: times.length ? times.reduce((a, b) => a + b, 0) : undefined,
    cached: (inside.length > 0 && inside.every(v => v.cached)) || undefined,
  }
}
const same = (a: unknown, b: unknown) => a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]))
/** Os nós com o que as execuções mostraram. Os que não mudam continuam o mesmo objeto e não redesenham. */
function dress(nodes: AnyNode[], { flow, path, live }: Book): AnyNode[] {
  const subs = new Set(flow.subs.map(s => s.id))
  let changed = false
  const next = nodes.map((n): AnyNode => {
    if (!isFrames(n)) return n
    const id = prefixOf(path) + n.id
    const got: Live = { ...NOTHING, ...(subs.has(n.data.type) ? sumLive(live, id) : live.get(id)) }
    if ((Object.keys(NOTHING) as (keyof Live)[]).every(k => same(got[k], n.data[k]))) return n
    changed = true
    return { ...n, data: { ...n.data, ...got } }
  })
  return changed ? next : nodes
}
const newId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

type MenuItem = { label: string; keys?: string; run: () => void; danger?: boolean } | 'line' | 'colors'
/** Menu do botão direito. Setas andam, Esc e clicar fora fecham. x e y são do editor, não da janela. */
function FlowMenu({ x, y, items, onColor, onClose }: { x: number; y: number; items: MenuItem[]; onColor: (c?: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState({ x, y })
  useLayoutEffect(() => {
    const m = box.current!
    const room = m.parentElement!
    // Perto da borda, o menu volta para dentro.
    setAt({ x: Math.max(8, Math.min(x, room.clientWidth - m.offsetWidth - 8)), y: Math.max(8, Math.min(y, room.clientHeight - m.offsetHeight - 8)) })
    m.querySelector('button')?.focus()
  }, [x, y])
  useEffect(() => {
    const out = (e: Event) => !box.current?.contains(e.target as globalThis.Node) && onClose()
    window.addEventListener('pointerdown', out, true)
    window.addEventListener('wheel', out, true)
    window.addEventListener('blur', onClose)
    return () => {
      window.removeEventListener('pointerdown', out, true)
      window.removeEventListener('wheel', out, true)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') return e.preventDefault(), onClose()
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const all = [...box.current!.querySelectorAll('button')]
    all[(all.indexOf(document.activeElement as HTMLButtonElement) + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus()
  }
  const pick = (fn: () => void) => () => (onClose(), fn())
  return (
    <div ref={box} className="flow-menu context" role="menu" style={{ left: at.x, top: at.y }} onKeyDown={onKey} onContextMenu={e => e.preventDefault()}>
      {items.map((i, n) =>
        i === 'line' ? (
          <hr key={n} />
        ) : i === 'colors' ? (
          <div key={n} className="flow-colors" role="group" aria-label={tr('Color')}>
            <button role="menuitem" className="none" onClick={pick(() => onColor(undefined))} title={tr('No color')} aria-label={tr('No color')} />
            {GROUP_COLORS.slice(1).map((c, k) => (
              <button key={c} role="menuitem" style={{ background: c }} onClick={pick(() => onColor(c))} aria-label={tr('Color {0}', k + 1)} />
            ))}
          </div>
        ) : (
          <button key={n} role="menuitem" className={i.danger ? 'danger' : undefined} onClick={pick(i.run)}>
            <span>{i.label}</span>
            {i.keys && <kbd>{i.keys}</kbd>}
          </button>
        ),
      )}
    </div>
  )
}

/** Ligação solta no vazio: a ponta presa, o tipo dela e o lado do nó novo que vai receber. */
type Loose = { node: string; handle: string; type: string; side: 'input' | 'output' }

/** Janela de escolher com busca: setas e Enter escolhem, Esc fecha, e o foco volta para onde estava. */
function Finder<T>({ label, placeholder, search, head, empty, start = 0, row, onPick, onClose }: { label: string; placeholder: string; search: (query: string) => T[]; head: (query: string, found: number) => string; empty: string; start?: number; row: (item: T) => { key: string; name: string; hint?: string }; onPick: (item: T) => void; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(start)
  const list = useMemo(() => search(query.trim()), [query, search])
  const at = useRef<HTMLLIElement>(null)
  useEffect(() => void at.current?.scrollIntoView({ block: 'nearest' }), [active, list])
  // Lido antes de a caixa de busca tomar o foco.
  const [from] = useState(() => document.activeElement)
  useEffect(
    () => () => {
      if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true })
    },
    [from],
  )

  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowDown') setActive(a => Math.min(a + 1, list.length - 1))
    else if (e.key === 'ArrowUp') setActive(a => Math.max(a - 1, 0))
    else if (e.key === 'Enter' && list[active] !== undefined) onPick(list[active])
    else return
    e.preventDefault()
  }

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-label={label} onMouseDown={e => e.stopPropagation()} onKeyDown={onKey}>
        <input
          autoFocus
          placeholder={placeholder}
          value={query}
          onChange={e => {
            setQuery(e.target.value)
            setActive(0)
          }}
          aria-label={placeholder}
        />
        <p className="palette-head">{head(query.trim(), list.length)}</p>
        <ul role="listbox">
          {list.map((item, n) => {
            const { key, name, hint } = row(item)
            return (
              <li key={key} ref={n === active ? at : undefined} role="option" aria-selected={n === active}>
                <button onMouseMove={() => setActive(n)} onClick={() => onPick(item)}>
                  <b>{name}</b>
                  {hint && <small>{hint}</small>}
                </button>
              </li>
            )
          })}
          {!list.length && <li className="palette-empty">{empty}</li>}
        </ul>
      </div>
    </div>
  )
}

const MAX_FOUND = 80
function Palette({ catalog, loose, onPick, onClose }: { catalog: Catalog; loose?: Loose; onPick: (def: NodeDef) => void; onClose: () => void }) {
  // Com uma ligação na mão, só os nós em que ela encaixa.
  const nodes = useMemo(
    () =>
      Object.values(catalog)
        .filter(d => !d.hidden && (!loose || portFor(d, loose.type, loose.side)))
        .sort((a, b) => title(a).localeCompare(title(b), getLang()))
        .map(d => indexed(d, [`${title(d)} ${d.title}`, (d.aliases ?? []).join(' '), d.type, d.category], d.type in TITLES ? 2 : 0)),
    [catalog, loose],
  )
  const search = useCallback((q: string) => (q ? find(nodes, q).slice(0, MAX_FOUND) : nodes.map(n => n.item).filter(d => d.type in TITLES)), [nodes])
  return (
    <Finder
      label={tr('Add node')}
      placeholder={tr('Search {0} nodes', nodes.length)}
      search={search}
      head={(q, n) => (q ? (n === MAX_FOUND ? tr('More than 80 results') : trn(n, '{0} result', '{0} results')) : loose ? tr('Most used that fit this connection') : tr('Most used'))}
      empty={tr('No node with that name.')}
      row={d => ({ key: d.type, name: title(d), hint: d.category.replace(/\//g, ' › ') })}
      onPick={onPick}
      onClose={onClose}
    />
  )
}

function Choose({ label, options, value, onPick, onClose }: Choice & { onClose: () => void }) {
  const search = useMemo(() => {
    const list = options.map(o => indexed(o, [o]))
    return (q: string) => (q ? find(list, q) : options)
  }, [options])
  return (
    <Finder
      label={label}
      placeholder={tr('Search in {0}', label)}
      search={search}
      head={(_, n) => trn(n, '{0} option', '{0} options')}
      empty={tr('Nothing with that name.')}
      start={Math.max(0, options.indexOf(value))}
      row={o => ({ key: o, name: o })}
      onPick={o => {
        onPick(o)
        onClose()
      }}
      onClose={onClose}
    />
  )
}

// Mesma família de ícones do resto do app (Phosphor, duotone).
function Icon({ of: Glyph }: { of: PhosphorIcon }) {
  return <Glyph size={17} weight="duotone" aria-hidden="true" />
}

type ModelRef = { name: string; url: string; directory: string }
type Incoming = { key: number; name: string; json: unknown } | null
type EditorProps = {
  catalog: Catalog
  models: string[]
  onSaved: (entries: Entry[]) => void
  incoming: Incoming
  onIncomingDone: () => void
  onNeedExtension: (id: string) => void
}
type Run = { id: string; label: string; state: 'waiting' | 'running' | 'done' | 'error' | 'canceled'; progress?: { done: number; total: number }; text?: string; thumb?: string }

// A fila do editor fica fora do componente: trocar de aba desmonta o editor, e as execuções seguem rodando no motor.
// Sem isso, voltar à aba mostrava a fila vazia, sem "Cancelar tudo" nem o resultado do que terminou.
let runList: Run[] = []
const runListeners = new Set<() => void>()
const runStore = {
  get: () => runList,
  set: (fn: (list: Run[]) => Run[]) => {
    const next = fn(runList)
    if (next === runList) return
    runList = next
    runListeners.forEach(l => l())
  },
  subscribe: (l: () => void) => {
    runListeners.add(l)
    return () => void runListeners.delete(l)
  },
}
/** De que fluxo é cada execução (`live` em Book). */
const runLive = new Map<string, Map<string, Live>>()
/** Muda o que as execuções mostram destes nós (e dos que já mostram algo), esteja o fluxo à vista, noutra aba, noutro plano ou com o editor fechado. */
function patchLive(live: Map<string, Live>, ids: string[], fn: (id: string, l: Live) => Live | null) {
  for (const id of new Set([...live.keys(), ...ids])) {
    const patch = fn(id, live.get(id) ?? {})
    if (patch) live.set(id, { ...live.get(id), ...patch })
  }
  if (live === screen?.live()) screen.redraw()
}
// Andamento das execuções: posição na fila, nó em execução, tempo de cada nó e o que veio reaproveitado.
window.api.onFlow(ev => {
  if (ev.type === 'start') return runStore.set(list => list.map(r => (r.id === ev.run ? { ...r, state: 'running' } : r)))
  if (ev.type === 'progress') return runStore.set(list => list.map(r => (r.id === ev.run ? { ...r, progress: { done: ev.done, total: ev.total } } : r)))
  const live = runLive.get(ev.run)
  if (!live) return
  if (ev.type === 'node') patchLive(live, ev.node ? [ev.node] : [], (id, l) => (id === ev.node ? { status: 'running' } : l.status === 'running' || l.peek ? { status: l.status === 'running' ? 'done' : l.status, peek: undefined } : null))
  else if (ev.type === 'preview') patchLive(live, [ev.node], id => (id === ev.node ? { peek: ev.src } : null))
  else if (ev.type === 'stopped') patchLive(live, [], (_, l) => (l.status === 'running' ? { status: undefined, peek: undefined } : null))
  else if (ev.type === 'time') patchLive(live, [ev.node], id => (id === ev.node ? { ms: ev.ms, cached: false } : null))
  else if (ev.type === 'cached') {
    const hit = new Set(ev.nodes)
    patchLive(live, ev.nodes, id => (hit.has(id) ? { cached: true, ms: undefined, status: 'done' } : null))
  }
})

// Zoom em %, com aproximar, afastar e ajustar. Componente à parte: só ele redesenha a cada passo de zoom.
function ZoomControls() {
  const zoom = useViewportStore(s => Math.round(s.transform[2] * 100))
  const flow = useReactFlow()
  const frame = useFrame()
  return (
    <div className="flow-zoom" role="group" aria-label="Zoom">
      <button className="btn icon" onClick={() => flow.zoomOut({ duration: 200 })} aria-label={tr('Zoom out')} title={tr('Zoom out')}>
        <Icon of={Minus} />
      </button>
      <button className="flow-zoom-value" onClick={() => flow.zoomTo(1, { duration: 300 })} title={tr('Back to 100%')} aria-label={tr('Zoom {0}%. Back to 100%', zoom)}>
        {zoom}%
      </button>
      <button className="btn icon" onClick={() => flow.zoomIn({ duration: 200 })} aria-label={tr('Zoom in')} title={tr('Zoom in')}>
        <Icon of={Plus} />
      </button>
      <button className="btn icon" onClick={() => frame(START_WIDE, 400)} aria-label={tr('Fit to screen')} title={tr('Fit to screen')}>
        <Icon of={CornersOut} />
      </button>
    </div>
  )
}
const minimapColor = (n: Node) => (n.type === 'fgroup' ? 'rgb(255 255 255 / 0.04)' : n.selected ? '#ff6a1a' : '#6a6a74')
type Snapshot = { nodes: AnyNode[]; edges: Edge[]; book: Book }
type Need = { list: ModelRef[]; files: { name: string; size: number | null }[]; manual: string[]; got?: string; error?: string } | null
/** Uma aba que não está à vista: fica como estava, com os resultados, o desfazer e a posição da tela. */
type Parked = Snapshot & { name: string; dirty: boolean; past: Snapshot[]; future: Snapshot[]; view?: { x: number; y: number; zoom: number }; need: Need; needs: ExtensionInfo[] }
type Note = { kind: 'error' | 'ok'; text: string } | null
type Clip = { nodes: AnyNode[]; edges: Edge[]; subs: Sub[] }
/** Fora do componente, como a fila: sair da página Fluxo desmonta o editor, e a aba aberta espera aqui com as outras. */
const parked = new Map<string, Parked>()
const clip: { current: Clip | null } = { current: null }
/** O editor na tela; sem ele, todo fluxo está em `parked`. */
let screen: { live: () => Map<string, Live>; need: () => Need; redraw: () => void; setNeed: (fn: (n: Need) => Need) => void; setNeeds: (list: ExtensionInfo[]) => void; setNote: (note: Note) => void } | null = null
/** O aviso do que falta é do fluxo que o pediu (`live` diz qual), à vista ou não. */
function tellFlow(live: Map<string, Live>, need: (n: Need) => Need, needs?: ExtensionInfo[]) {
  if (live === screen?.live()) {
    screen.setNeed(need)
    if (needs) screen.setNeeds(needs)
  } else for (const p of parked.values()) if (p.book.live === live) Object.assign(p, { need: need(p.need), needs: needs ?? p.needs })
}
/** Confere o que falta no PC. Leva segundos: pergunta o tamanho ao servidor. */
const lookFor = (live: Map<string, Live>, list: ModelRef[]) =>
  window.api
    .flowModels(list)
    .then(r => tellFlow(live, m => (m?.got ? m : r.files.length || r.manual.length ? { list, files: r.files, manual: r.manual } : null)))
    .catch(() => {})
/** O fluxo que está baixando os modelos dele: um por vez. */
let pulling: Map<string, Live> | null = null
window.api.onDownload(d => {
  if (d.template !== 'flow' || !pulling) return
  if ('done' in d) {
    // O que só baixa à mão continua na tela.
    tellFlow(pulling, m => (m?.manual.length ? { ...m, files: [], got: undefined } : null))
    if (pulling === screen?.live()) screen.setNote({ kind: 'ok', text: tr('Models downloaded. The workflow is ready to run.') })
    // Outra aba pode esperar pelos mesmos arquivos.
    const open: [Map<string, Live>, Need][] = [...parked.values()].map(p => [p.book.live, p.need])
    if (screen) open.push([screen.live(), screen.need()])
    for (const [live, need] of open) if (need && live !== pulling) void lookFor(live, need.list)
    pulling = null
  } else if ('error' in d) {
    tellFlow(pulling, m => m && { ...m, got: undefined, error: d.error })
    pulling = null
  } else tellFlow(pulling, m => m && { ...m, error: undefined, got: tr('Downloading file {0} of {1} · {2}%', d.index, d.count, d.total ? Math.floor((d.received / d.total) * 100) : 0) })
})

// Nó de saída temporário para "Executar até aqui" num nó que não é de saída.
const UNTIL = 'frames_ate_aqui'
const HISTORY = 100
const MAX_TIMES = 50

/** A barra da esquerda perde os nomes dos botões quando, neste idioma, encostaria na do Executar. */
function fitBar(bar: HTMLDivElement) {
  const host = bar.parentElement!
  const right = host.querySelector<HTMLElement>('.flow-bar.right')!
  const fit = () => {
    delete bar.dataset.tight
    if (bar.offsetWidth + right.offsetWidth + 36 > host.clientWidth) bar.dataset.tight = ''
  }
  const eye = new ResizeObserver(fit)
  eye.observe(host)
  eye.observe(right)
  return () => eye.disconnect()
}

/** Um fluxo como a aba o mostra, sem nada feito nele ainda. */
const parkedOf = (d: Doc, base: Catalog): Parked => {
  const list = planeNodes(d)
  const book = bookOf(d)
  return { nodes: list, edges: styled(catalogIn(base, book), list, d.edges), book, name: d.name, dirty: !!d.dirty, past: [], future: [], need: null, needs: [] }
}
/** A aba guardada: a que esperava em `parked`, com o desfazer dela; senão, a do navegador. Se um nó que faltava chegou (a extensão entrou), é a do navegador que o acorda. */
const tabFlow = (id: string, base: Catalog, models: string[]): Parked => {
  const p = parked.get(id)
  const woke = p && ((f: Flow) => [f.nodes, ...f.subs.map(s => s.nodes)].flat().some(n => n.io && n.type in base))(wholeOf(p))
  return p && !woke ? p : parkedOf(loadFlow(id, base, models), base)
}
/** As abas do navegador e as que não couberam nele, que só existem aqui. */
const openTabs = () => {
  const kept = readTabs(localStorage)
  return { ...kept, tabs: [...kept.tabs, ...[...parked].filter(([id]) => !kept.tabs.some(t => t.id === id)).map(([id, p]) => ({ id, name: p.name, dirty: p.dirty }))] }
}

function Editor({ catalog: base, models, onSaved, incoming, onIncomingDone, onNeedExtension }: EditorProps) {
  const opened = useMemo(openTabs, [])
  const initial = useMemo(() => tabFlow(opened.active, base, models), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [tabs, setTabs] = useState(opened.tabs)
  const [tab, setTab] = useState(opened.active)
  const [dirty, setDirty] = useState(initial.dirty)
  const [menu, setMenu] = useState<{ x: number; y: number; clientX: number; clientY: number; on: 'nodes' | 'pane' } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  const [book, setBook] = useState(initial.book)
  // Com os subgrafos do fluxo como nós, e as bordas do que está aberto.
  const catalog = useMemo(() => catalogIn(base, book), [base, book])
  const [nodes, setNodes, onNodesChange] = useNodesState<AnyNode>(initial.nodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initial.edges)
  const [name, setName] = useState(initial.name)
  const [choice, setChoice] = useState<Choice | null>(null)
  const [palette, setPalette] = useState<{ x: number; y: number; loose?: Loose } | null>(null)
  const [dragging, setDragging] = useState(false)
  const runs = useSyncExternalStore(runStore.subscribe, runStore.get)
  const setRuns = runStore.set
  const [note, setNote] = useState<Note>(null)
  // Extensões da lista do Frames que trazem nós que faltam no fluxo aberto.
  const [needs, setNeeds] = useState(initial.needs)
  // Modelos que o fluxo aberto lista (com o endereço) e o PC não tem; o andamento do download, quando baixando.
  const [need, setNeed] = useState(initial.need)
  const [saveMenu, setSaveMenu] = useState(false)
  const flow = useReactFlow()
  const frame = useFrame()
  const wrap = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)

  // A aba aberta fica à vista na fila que rola, também quando a janela encolhe.
  useEffect(() => {
    const show = new ResizeObserver(() => void strip.current?.querySelector('[data-on]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' }))
    show.observe(strip.current!)
    return () => show.disconnect()
  }, [tab, tabs.length])

  // Estado atual sempre à mão para atalhos e desfazer, sem recriar funções a cada mudança.
  const now = useRef<Snapshot>({ nodes, edges, book })
  now.current = { nodes, edges, book }
  useLayoutEffect(() => setNodes(list => dress(list, book)), [book, setNodes])

  // Enquadra só quando os nós esperados já existem no React Flow e foram medidos (antes disso não têm largura).
  const fitWhenMeasured = (ids: string[], tries = 0) => {
    const ns = flow.getNodes()
    const ready = ns.length === ids.length && ns.every(n => ids.includes(n.id) && n.measured?.width)
    if ((ready || tries > 60) && frame(START, tries ? 300 : 0)) return
    if (tries <= 60) requestAnimationFrame(() => fitWhenMeasured(ids, tries + 1))
  }
  useEffect(() => {
    if (!initial.view) fitWhenMeasured(initial.nodes.map(n => n.id))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Guarda o fluxo a cada mudança (posições, valores, ligações, grupos e nome).
  useEffect(() => {
    const t = setTimeout(() => keep(tab, { name, dirty, nodes, edges, book }), 400)
    return () => clearTimeout(t)
  }, [nodes, edges, book, name, dirty, tab]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => writeTabs(localStorage, tabs.map(t => t.id), tab), [tabs, tab])
  const full = useRef(false)
  /** Guarda uma aba no navegador; se não couber, avisa uma vez. */
  const keep = (id: string, d: Snapshot & { name: string; dirty: boolean }) => {
    const ok = writeTab(localStorage, id, { name: d.name, dirty: d.dirty, ...wholeOf(d) })
    if (!ok && !full.current) setNote({ kind: 'error', text: tr('There is no room to keep this workflow for next time. Save it to a file, or close some tabs.') })
    full.current = !ok
  }

  // Desfazer e refazer: foto do fluxo antes de cada mudança. Mudanças seguidas no mesmo campo viram uma só.
  const past = useRef(initial.past)
  const future = useRef(initial.future)
  const lastCommit = useRef({ at: 0, key: '' })
  const commit = useCallback((key = '') => {
    setDirty(true)
    const t = Date.now()
    const same = key && key === lastCommit.current.key && t - lastCommit.current.at < 1500
    // Uma ação só pode gerar vários avisos seguidos (Delete apaga nós e ligações): conta como uma.
    if (!same && t - lastCommit.current.at > 40) {
      past.current.push(now.current)
      if (past.current.length > HISTORY) past.current.shift()
      future.current = []
    }
    lastCommit.current = { at: t, key }
  }, [])
  const travel = (from: typeof past, to: typeof past) => {
    const snap = from.current.pop()
    if (!snap) return
    to.current.push(now.current)
    // Desfazer mexe na edição, não no que a execução mostrou: status, imagens e tempos ficam como estão (`dress`).
    setBook(snap.book)
    setNodes(dress(snap.nodes, snap.book))
    // O que volta pode estar noutro plano: a tela vai junto.
    if (prefixOf(snap.book.path) !== prefixOf(book.path)) fitWhenMeasured(snap.nodes.map(n => n.id))
    setEdges(snap.edges)
    setDirty(true)
    lastCommit.current = { at: 0, key: '' }
  }
  const undo = () => travel(past, future)
  const redo = () => travel(future, past)

  const changeNodes = (changes: NodeChangeset<AnyNode>) => {
    if (changes.toArray().some(c => c.type === 'remove')) commit()
    onNodesChange(changes)
  }
  const changeEdges = (changes: EdgeChangeset<Edge>) => {
    if (changes.toArray().some(c => c.type === 'remove')) commit()
    onEdgesChange(changes)
  }

  // Grupos levam junto os nós que estão dentro deles quando arrastados.
  const carry = useRef<{ id: string; from: { x: number; y: number }; nodes: { id: string; x: number; y: number }[] }[]>([])
  const onNodeDragStart = (_e: unknown, _n: AnyNode, dragged: AnyNode[]) => {
    commit()
    const moving = new Set(dragged.map(n => n.id))
    carry.current = dragged
      .filter(n => n.type === 'fgroup')
      .map(g => {
        const b = boxOf(g)
        const inside = now.current.nodes.filter(n => {
          if (!isFrames(n) || moving.has(n.id)) return false
          const c = boxOf(n)
          return c.x >= b.x && c.y >= b.y && c.x + c.w / 2 <= b.x + b.w && c.y + 20 <= b.y + b.h
        })
        return { id: g.id, from: { ...g.position }, nodes: inside.map(n => ({ id: n.id, ...n.position })) }
      })
  }
  const onNodeDrag = (_e: unknown, _n: AnyNode, dragged: AnyNode[]) => {
    if (!carry.current.length) return
    const moves = new Map<string, { x: number; y: number }>()
    for (const c of carry.current) {
      const g = dragged.find(n => n.id === c.id)
      if (!g) continue
      const dx = g.position.x - c.from.x
      const dy = g.position.y - c.from.y
      for (const n of c.nodes) moves.set(n.id, { x: n.x + dx, y: n.y + dy })
    }
    setNodes(list => list.map(n => (moves.has(n.id) ? { ...n, position: moves.get(n.id)! } : n)))
  }

  const ctx = useMemo(
    () => ({
      catalog,
      commit,
      choose: setChoice,
      setValue: (id: string, field: string, value: unknown) => {
        commit(`${id}:${field}`)
        setNodes(list =>
          list.map(n => {
            if (n.id !== id || !isFrames(n)) return n
            const values = { ...n.data.values, [field]: value }
            return { ...n, data: { ...n.data, values: catalog[n.data.type]?.inputs[0]?.own && field !== 'choice' ? keepChoice(values) : values } }
          }),
        )
      },
      setGroup: (id: string, patch: Partial<GData>) => {
        commit(`${id}:grupo`)
        setNodes(list => list.map(n => (n.id === id && n.type === 'fgroup' ? { ...n, data: { ...n.data, ...patch } } : n)))
      },
      runTo: (id: string) => runRef.current(id),
      enter: (id: string) => goRef.current([...now.current.book.path, id]),
      setPort: (side: Side, k: number, name: string | null) => portRef.current(side, k, name),
      setLook: (ids: Set<string>, patch: Partial<Look>) => {
        commit()
        setNodes(list => list.map(n => (ids.has(n.id) && isFrames(n) ? { ...n, data: { ...n.data, ...patch } } : n)))
      },
      rename: (id: string, on: boolean) => setNodes(list => list.map(n => (n.id === id && isFrames(n) ? { ...n, data: { ...n.data, renaming: on || undefined } } : n))),
      toggleRandom: (id: string, field: string) => {
        commit()
        setNodes(list =>
          list.map(n => {
            if (n.id !== id || !isFrames(n)) return n
            const was = n.data.random ?? []
            const random = was.includes(field) ? was.filter(r => r !== field) : [...was, field]
            const { [field]: _, ...step } = n.data.step ?? {}
            return { ...n, data: { ...n.data, random: random.length ? random : undefined, step } }
          }),
        )
      },
    }),
    [catalog, commit, setNodes],
  )

  const isValidConnection = (c: Connection | Edge) => {
    const dst = nodes.find(n => n.id === c.target)
    if (!dst || !isFrames(dst)) return false
    const def = catalog[dst.data.type]
    const linkedHere = new Set(edges.filter(e => e.target === dst.id).map(e => (e.targetHandle ?? '').slice(2)))
    const inp = def && activeInputs(def.inputs, dst.data.values, linkedHere).find(i => `i:${i.name}` === c.targetHandle)
    const out = outType(catalog, nodes, c, edges)
    const accepts = inp && inputType(inp)
    // Da ponta nova de uma borda à da outra não passa nada.
    if (isNew(c.source, c.sourceHandle) && isNew(c.target, c.targetHandle)) return false
    return c.source !== c.target && !!out && !!accepts && compatible(out, accepts)
  }

  /** O ponto que faz uma porta nova, numa das bordas do subgrafo aberto. */
  const isNew = (id: string | null, handle?: string | null) => {
    const def = id && isEnd(id) ? catalog[id] : undefined
    return !!def && (handle === `i:${NEW}` || handle === `o${def.outputs.length - 1}`)
  }
  /** O fluxo com as portas do subgrafo aberto mudadas: a definição, os nós que a usam e as ligações deste plano. */
  const showPorts = (whole: Flow, next: Flow) => {
    if (next === whole) return
    commit()
    const book = { ...now.current.book, flow: next }
    const [was, is] = [subAt(whole, book.path)!, subAt(next, book.path)!]
    // Quase sempre só as ligações mudam: os nós que não mudam não redesenham.
    const changed = new Map(is.nodes.filter((n, k) => n !== was.nodes[k]).map(n => [n.id, n]))
    setBook(book)
    setNodes(list => list.map(n => (changed.has(n.id) && isFrames(n) ? { ...n, data: { ...n.data, values: changed.get(n.id)!.values, random: changed.get(n.id)!.random, step: changed.get(n.id)!.step } } : n)))
    setEdges(styled(catalogIn(base, book), planeNodes(is), is.edges))
  }
  const setPort = (side: Side, k: number, name: string | null) => {
    const whole = wholeOf(now.current)
    showPorts(whole, name === null ? dropPort(whole, book.path, side, k) : namePort(whole, book.path, side, k, name))
  }
  const portRef = useRef(setPort)
  portRef.current = setPort

  const onConnect = (c: Connection) => {
    if (isNew(c.source, c.sourceHandle) || isNew(c.target, c.targetHandle)) {
      const whole = wholeOf(now.current)
      const next = plug(whole, book.path, { source: c.source, sourceHandle: c.sourceHandle!, target: c.target, targetHandle: c.targetHandle! }, catalog, outType(catalog, nodes, c, edges))
      return void (next && showPorts(whole, next))
    }
    commit()
    // Cada entrada recebe uma ligação só: a nova substitui a antiga.
    setEdges(list =>
      addEdge(
        { ...c, id: `${c.source}:${c.sourceHandle}-${c.target}:${c.targetHandle}`, style: { stroke: color(outType(catalog, nodes, c, edges)) } },
        list.filter(e => !(e.target === c.target && e.targetHandle === c.targetHandle)),
      ),
    )
  }

  /** A ponta de um fio levada a outro ponto; no vazio, o fio sai. */
  const onReconnect = (old: Edge, c: Connection) => {
    if (old.source === c.source && old.sourceHandle === c.sourceHandle && old.target === c.target && old.targetHandle === c.targetHandle) return
    onConnect(c)
    // Num ponto novo do subgrafo, as portas é que mudaram, e a de antes fica.
    if (!isNew(c.source, c.sourceHandle) && !isNew(c.target, c.targetHandle)) setEdges(list => list.filter(e => e.id !== old.id))
  }
  /** O vazio é o fundo e o que está num grupo, não um nó: a biblioteca desenha os nós dentro do fundo. */
  const onVoid = (e: globalThis.MouseEvent | TouchEvent) => {
    // No toque, o alvo do evento é onde o dedo começou.
    const at = 'changedTouches' in e ? document.elementFromPoint(e.changedTouches[0].clientX, e.changedTouches[0].clientY) : (e.target as Element | null)
    return !!at?.closest?.('.react-flow__pane') && !at.closest('.react-flow__node-frames')
  }
  const onReconnectEnd = (e: globalThis.MouseEvent | TouchEvent, old: Edge, _: unknown, end: FinalConnectionState) => {
    // Perto de um ponto, a ponta gruda nele mesmo com o mouse no fundo.
    if (end.toHandle || !onVoid(e)) return
    commit()
    setEdges(list => list.filter(c => c.id !== old.id))
  }
  // Soltou a ligação no fundo: a busca abre ali, e o nó escolhido já entra ligado.
  const onConnectEnd: OnConnectEnd = (e, end) => {
    if (end.toHandle || !end.fromNode || !end.fromHandle?.id || isNew(end.fromNode.id, end.fromHandle.id) || !onVoid(e)) return
    const { clientX: x, clientY: y } = 'changedTouches' in e ? e.changedTouches[0] : e
    const [node, handle, out] = [end.fromNode.id, end.fromHandle.id, end.fromHandle.type === 'source']
    const src = nodes.find(n => n.id === node)
    const def = src && isFrames(src) ? catalog[src.data.type] : undefined
    const input = def && !out ? activeInputs(def.inputs, (src as FNode).data.values, new Set(edges.filter(c => c.target === node).map(c => (c.targetHandle ?? '').slice(2)))).find(i => `i:${i.name}` === handle) : undefined
    const type = out ? outType(catalog, nodes, { source: node, sourceHandle: handle }, edges) : input && inputType(input)
    if (type) setPalette({ x, y, loose: { node, handle, type, side: out ? 'input' : 'output' } })
  }

  const openPalette = (clientX?: number, clientY?: number) => {
    const box = wrap.current!.getBoundingClientRect()
    setPalette({ x: clientX ?? box.left + box.width / 2, y: clientY ?? box.top + box.height / 2 })
  }

  /** Arquivos soltos ou colados: num nó que abre aquele tipo, entram nele; com um fluxo dentro, ele abre; os outros viram o nó que os abre. */
  const takeFiles = async (files: File[], at: { x: number; y: number }, over?: string) => {
    const spot = flow.screenToFlowPosition(at)
    const { live, path } = now.current.book
    /** O envio espera o motor ligar: enquanto isso, a pessoa pode ter ido a outro fluxo. */
    const send = async (kind: Media, bytes: Uint8Array) => {
      const value = await MEDIA[kind].send(bytes)
      if (now.current.book.live !== live || now.current.book.path !== path) throw new Error(tr('Another workflow was opened before the file was ready. Drop it again.'))
      return value
    }
    for (const [k, file] of files.entries()) {
      const kind = (['image', 'video', 'audio'] as const).find(m => file.type.startsWith(`${m}/`))
      try {
        const bytes = new Uint8Array(await file.arrayBuffer())
        const node = kind && !k ? now.current.nodes.find(n => n.id === over) : undefined
        const field = kind && node && isFrames(node) ? mediaField(catalog[node.data.type], kind) : undefined
        const def = kind && base[MEDIA[kind].node]
        const own = kind && mediaField(def, kind)
        if (field) ctx.setValue(node!.id, field, await send(kind!, bytes))
        else if (!def || !own || embedded(bytes)) openBytes(file.name, bytes)
        else {
          const value = await send(kind, bytes)
          commit()
          const fresh: FNode = { id: `n${Date.now().toString(36)}${k}`, type: 'frames', position: { x: spot.x + k * 340, y: spot.y }, selected: true, data: { type: def.type, values: { ...defaultValues(def), [own]: value } } }
          setNodes(list => [...list.map(n => (k ? n : { ...n, selected: false })), fresh])
        }
      } catch (err) {
        setNote({ kind: 'error', text: message(err) })
      }
    }
  }

  const addNode = (def: NodeDef) => {
    commit()
    const at = flow.screenToFlowPosition(palette ?? { x: 0, y: 0 })
    // Puxada de uma entrada, a ligação chega pela direita do nó novo (300 de largura).
    if (palette?.loose) at.x -= palette.loose.side === 'output' ? 300 : 0
    const id = `n${Date.now().toString(36)}`
    setNodes(list => [...list.map(n => ({ ...n, selected: false })), { id, type: 'frames', position: at, selected: true, data: { type: def.type, values: defaultValues(def) } }])
    const loose = palette?.loose
    const port = loose && portFor(def, loose.type, loose.side)
    if (loose && port) {
      const [source, sourceHandle, target, targetHandle] = loose.side === 'input' ? [loose.node, loose.handle, id, port] : [id, port, loose.node, loose.handle]
      const type = loose.side === 'input' ? loose.type : def.outputs[Number(port.slice(1))].type
      setEdges(list => addEdge({ id: `${source}:${sourceHandle}-${target}:${targetHandle}`, source, sourceHandle, target, targetHandle, style: { stroke: color(type) } }, list.filter(e => !(e.target === target && e.targetHandle === targetHandle))))
    }
    setPalette(null)
  }

  // Copiar, recortar, colar e duplicar, com as ligações entre os nós copiados. Vai também à área de transferência do Windows, como texto:
  // dá para colar noutra janela, numa mensagem ou num arquivo.
  const realPicked = () => now.current.nodes.filter(n => n.selected && !isEnd(n.id))
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const copy = () => {
    const picked = realPicked()
    if (!picked.length) return false
    const ids = new Set(picked.map(n => n.id))
    clip.current = { nodes: picked, edges: now.current.edges.filter(e => ids.has(e.source) && ids.has(e.target)), subs: usedSubs(plainNodes(picked), wholeOf(now.current).subs) }
    return true
  }
  const paste = (offset?: { x: number; y: number }, c: Clip | null = clip.current) => {
    if (!c?.nodes.length) return
    commit()
    // Onde colar: onde está o mouse; sem mouse no editor, um pouco abaixo e à direita do original.
    const minX = Math.min(...c.nodes.map(n => n.position.x))
    const minY = Math.min(...c.nodes.map(n => n.position.y))
    const at = offset ? { x: minX + offset.x, y: minY + offset.y } : pointer.current ? flow.screenToFlowPosition(pointer.current) : { x: minX + 40, y: minY + 40 }
    const tag = Date.now().toString(36)
    const rename = new Map(c.nodes.map((n, i) => [n.id, `${n.type === 'fgroup' ? 'g' : 'n'}${tag}${i}`]))
    const { subs, typeOf } = copySubs(plainNodes(c.nodes), c.subs, () => crypto.randomUUID())
    if (subs.length) setBook(b => ({ ...b, flow: { ...b.flow, subs: [...b.flow.subs, ...subs] } }))
    const fresh = c.nodes.map(n => ({
      ...n,
      id: rename.get(n.id)!,
      position: { x: n.position.x - minX + at.x, y: n.position.y - minY + at.y },
      selected: true,
      ...(isFrames(n) ? { data: { ...n.data, ...NOTHING, type: typeOf(n.data.type) } } : {}),
    })) as AnyNode[]
    const links = c.edges.map(e => {
      const source = rename.get(e.source)!
      const target = rename.get(e.target)!
      return { ...e, id: `${source}:${e.sourceHandle}-${target}:${e.targetHandle}`, source, target, selected: false }
    })
    // Grupos ficam atrás dos nós: entram no começo da lista.
    setNodes(list => [...fresh.filter(n => n.type === 'fgroup'), ...list.map(n => ({ ...n, selected: false })), ...fresh.filter(isFrames)])
    setEdges(list => [...list, ...links])
  }
  /** Texto colado: nós copiados aqui entram neste fluxo; um fluxo inteiro abre como um arquivo. */
  const pasteText = (text: string) => {
    let json
    try {
      json = JSON.parse(text)
    } catch {
      return false
    }
    if (json?.format !== FRAMES_FORMAT || !json.part) {
      if (!json || typeof json !== 'object' || !(Array.isArray(json.nodes) || Object.values(json).some(n => typeof (n as { class_type?: unknown })?.class_type === 'string'))) return false
      openJson(tr('Pasted workflow'), json)
      return true
    }
    try {
      const got = importFlow(json, base, { folded: true })
      const list = planeNodes(got)
      paste(undefined, { nodes: list, edges: styled(withSubs(base, got.subs), list, got.edges), subs: got.subs })
    } catch (err) {
      setNote({ kind: 'error', text: message(err) })
    }
    return true
  }
  const removeSelected = () => {
    const gone = new Set(realPicked().map(n => n.id))
    if (!gone.size) return
    commit()
    setNodes(list => list.filter(n => !gone.has(n.id)))
    setEdges(list => list.filter(e => !gone.has(e.source) && !gone.has(e.target)))
  }

  const groupSelected = () => {
    const picked = now.current.nodes.filter(n => n.selected && isFrames(n))
    if (!picked.length) return
    commit()
    const boxes = picked.map(boxOf)
    const x = Math.min(...boxes.map(b => b.x)) - 24
    const y = Math.min(...boxes.map(b => b.y)) - 56
    const w = Math.max(...boxes.map(b => b.x + b.w)) - x + 24
    const h = Math.max(...boxes.map(b => b.y + b.h)) - y + 24
    const [group] = toGroups([{ id: `g${Date.now().toString(36)}`, title: tr('Group'), color: GROUP_COLORS[1], x, y, w, h }])
    setNodes(list => [{ ...group, selected: true }, ...list.map(n => ({ ...n, selected: false }))])
  }

  /** Troca o plano da tela, com os `picked` selecionados. O que as execuções mostraram segue cada nó para o id novo (`moved`, já aberto). */
  const replacePlane = (plane: Graph, subs: Sub[], picked: Set<string>, moved: [string, string][]) => {
    const found = moved.flatMap(([from, to]) => [...book.live].filter(([k]) => k === from || k.startsWith(`${from}:`)).map(([k, v]): [string, Live] => [to + k.slice(from.length), v.status === 'running' ? { ...v, status: undefined } : v]))
    for (const [id, live] of found) book.live.set(id, live)
    const next = { ...book, flow: { ...book.flow, subs } }
    const list = planeNodes(plane).map(n => ({ ...n, selected: picked.has(n.id) }))
    setBook(next)
    setNodes(dress(list, next))
    setEdges(styled(catalogIn(base, next), list, plane.edges))
  }
  /** Os selecionados viram um subgrafo, no lugar deles. */
  const foldSelected = () => {
    const picked = realPicked()
    if (!picked.some(isFrames)) return
    commit()
    const { nodes, edges } = now.current
    const host = `n${Date.now().toString(36)}`
    const { plane, subs } = makeSub(wholeOf(now.current), book.path, new Set(picked.map(n => n.id)), catalog, e => outType(catalog, nodes, e, edges), { name: tr('Subgraph'), host, newId: () => crypto.randomUUID() })
    const at = prefixOf(book.path)
    replacePlane(plane, subs, new Set([host]), picked.map(n => [at + n.id, `${at}${host}:${n.id}`]))
  }
  /** O subgrafo se desfaz, e os nós de dentro voltam para este plano. */
  const unfoldNode = (id: string) => {
    const open = openSub(wholeOf(now.current), book.path, id, catalog, () => crypto.randomUUID())
    if (!open) return
    commit()
    const at = prefixOf(book.path)
    replacePlane(open.plane, open.subs, new Set(open.ids.values()), [...open.ids].map(([was, is]) => [`${at}${id}:${was}`, at + is]))
  }

  // Duplo clique numa ligação: um ponto de passagem (reroute) no meio dela, para arrumar o caminho.
  const rerouteEdge = (e: React.MouseEvent, edge: Edge) => {
    commit()
    const id = `r${Date.now().toString(36)}`
    const at = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })
    const stroke = edge.style?.stroke
    setNodes(list => [...list.map(n => ({ ...n, selected: false })), { id, type: 'frames', position: { x: at.x - 12, y: at.y - 9 }, data: { type: 'Reroute', values: {} } }])
    setEdges(list => [
      ...list.filter(x => x.id !== edge.id),
      { id: `${edge.source}:${edge.sourceHandle}-${id}:i:in`, source: edge.source, sourceHandle: edge.sourceHandle, target: id, targetHandle: 'i:in', style: { stroke } },
      { id: `${id}:o0-${edge.target}:${edge.targetHandle}`, source: id, sourceHandle: 'o0', target: edge.target, targetHandle: edge.targetHandle, style: { stroke } },
    ])
  }

  // Ctrl+B pula e Ctrl+M silencia os nós selecionados; se todos já estão assim, voltam ao normal.
  const toggleMode = (mode: 2 | 4) => {
    const picked = now.current.nodes.filter((n): n is FNode => n.selected === true && isFrames(n) && canMode(catalog, n.data.type, mode))
    if (!picked.length) return
    commit()
    const ids = new Set(picked.map(n => n.id))
    const off = picked.every(n => n.data.mode === mode)
    patchNodes(n => (ids.has(n.id) ? { mode: off ? undefined : mode } : null))
  }

  /** Põe este fluxo no lugar do que está na tela. */
  const show = (d: Doc) => {
    commit()
    const next = bookOf(d)
    const list = planeNodes(d)
    setBook(next)
    setNodes(list)
    setEdges(styled(catalogIn(base, next), list, d.edges))
    setName(d.name)
    fitWhenMeasured(list.map(n => n.id))
    return next
  }

  /** Vai a um plano do fluxo: entra num subgrafo ou volta. Não é mudança: não entra no desfazer nem conta como não salvo. */
  const goTo = (path: string[]) => {
    book.views.set(prefixOf(book.path), flow.getViewport())
    const whole = wholeOf(now.current)
    const inside = subAt(whole, path)
    if (path.length && !inside) return
    const next = { ...book, flow: whole, path }
    // De volta, o subgrafo de onde a pessoa saiu fica selecionado.
    const list = planeNodes(inside ?? whole).map(n => (n.id === book.path[path.length] ? { ...n, selected: true } : n))
    setBook(next)
    setNodes(list)
    setEdges(styled(catalogIn(base, next), list, (inside ?? whole).edges))
    setMenu(null)
    setPalette(null)
    const view = book.views.get(prefixOf(path))
    if (view) void flow.setViewport(view)
    else fitWhenMeasured(list.map(n => n.id))
  }
  const goRef = useRef(goTo)
  goRef.current = goTo
  /** Os nomes dos subgrafos por onde a pessoa entrou. */
  const crumbs = book.path.map((id, k) => {
    const host = (subAt(book.flow, book.path.slice(0, k)) ?? book.flow).nodes.find(n => n.id === id)
    return host?.title ?? book.flow.subs.find(s => s.id === host?.type)?.name ?? ''
  })

  // Abas de fluxo. A que sai da vista fica em `parked` e segue recebendo os resultados do que ela pôs para rodar.
  const park = () => {
    parked.set(tab, { ...now.current, name, dirty, past: past.current, future: future.current, view: flow.getViewport(), need, needs })
    keep(tab, { name, dirty, ...now.current })
    setTabs(list => list.map(t => (t.id === tab ? { ...t, name, dirty } : t)))
  }
  // Sair da página guarda a aba aberta como a troca de aba guarda, com a mudança que ainda ia para o navegador.
  const parkRef = useRef(park)
  parkRef.current = park
  const needNow = useRef(need)
  needNow.current = need
  useLayoutEffect(() => {
    screen = {
      live: () => now.current.book.live,
      need: () => needNow.current,
      redraw: () => setNodes(list => dress(list, now.current.book)),
      setNeed,
      setNeeds,
      setNote,
    }
    return () => {
      parkRef.current()
      screen = null
    }
  }, [setNodes])
  // De volta à página: a extensão ou o modelo que faltava pode ter chegado por outra tela.
  useEffect(() => {
    parked.delete(opened.active)
    const { live } = initial.book
    const missing = initial.needs.length ? missingTypes(wholeOf(initial), base) : []
    if (initial.needs.length) void (missing.length ? window.api.extensionsFor(missing) : Promise.resolve([])).then(list => tellFlow(live, m => m, list), () => {})
    if (initial.need && live !== pulling) void lookFor(live, initial.need.list)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const bring = (id: string, p: Parked) => {
    parked.delete(id)
    setTab(id)
    setBook(p.book)
    setNodes(p.nodes)
    setEdges(p.edges)
    setName(p.name)
    setDirty(p.dirty)
    past.current = p.past
    future.current = p.future
    lastCommit.current = { at: 0, key: '' }
    setNeed(p.need)
    setNeeds(p.needs)
    setNote(null)
    setMenu(null)
    if (p.view) void flow.setViewport(p.view)
    else fitWhenMeasured(p.nodes.map(n => n.id))
  }
  const switchTab = (id: string) => {
    if (id === tab) return
    park()
    bring(id, tabFlow(id, base, models))
  }
  const addTab = (d: Doc) => {
    park()
    const id = newId()
    setTabs(list => [...list, { id, name: d.name, dirty: false }])
    const p = parkedOf(d, base)
    bring(id, p)
    return p.book
  }
  const newTab = () => {
    if (tabs.length >= MAX_TABS) return setNote({ kind: 'error', text: tr('You have {0} workflows open, the most there can be. Close one first.', String(MAX_TABS)) })
    addTab({ ...defaultFlow(base, models), name: '' })
  }
  const closeTab = async (id: string) => {
    const t = id === tab ? { name, dirty } : tabs.find(x => x.id === id)
    if (!t) return
    if (t.dirty) {
      const yes = await confirmDelete({ title: tr('Close “{0}”?', t.name || tr('Untitled')), text: [tr('It has changes that are not in a file. They will be lost.'), tr('What you already made stays in the History.')], action: tr('Close') })
      if (!yes) return
    }
    closeRef.current(id)
  }
  // A pergunta pode demorar: fecha com as abas de agora, não com as de quando ela abriu.
  const closeNow = (id: string) => {
    const at = tabs.findIndex(x => x.id === id)
    if (at < 0) return
    const rest = tabs.filter(x => x.id !== id)
    if (!rest.length) rest.push({ id: newId(), name: '', dirty: false })
    if (id === tab) {
      const next = rest[Math.min(at, rest.length - 1)]
      bring(next.id, tabFlow(next.id, base, models))
    }
    setTabs(rest)
    parked.delete(id)
    dropTab(localStorage, id)
  }
  const closeRef = useRef(closeNow)
  closeRef.current = closeNow

  const resetFlow = () => {
    show({ ...defaultFlow(base, models), name: '' })
    setNote(null)
    setNeeds([])
    setNeed(null)
  }

  // Abre um fluxo já lido (arquivo, imagem ou fluxo pronto da galeria).
  const openJson = (flowName: string, json: unknown) => {
    try {
      const got: Imported = importFlow(json, base, { folded: true })
      const doc = { nodes: got.nodes, edges: got.edges, groups: got.groups, subs: got.subs, name: flowName }
      // Fluxo aberto entra numa aba nova. Na aba em que ninguém mexeu, ou sem lugar para mais uma, entra nesta (e dá para desfazer).
      const untouched = !dirty && !name && !past.current.length
      const here = untouched || tabs.length >= MAX_TABS
      const { live } = here ? show(doc) : addTab(doc)
      if (here) setDirty(false)
      const missing = missingTypes(got, base)
      setNeeds([])
      if (missing.length) window.api.extensionsFor(missing).then(list => tellFlow(live, m => m, list)).catch(() => {})
      // O .json do ComfyUI traz o endereço de cada modelo nos nós: o que falta no PC pode ser baixado daqui.
      setNeed(null)
      const list = got.kind === 'comfy' ? (templateModels(json) as ModelRef[]) : []
      if (list.length) void lookFor(live, list)
      // Sem o nome do motor na tela: o formato é dito pelo tipo de arquivo.
      const from = { frames: tr('FramesUI workflow'), comfy: tr('Imported workflow'), 'comfy-api': tr('Imported workflow (API format)') }[got.kind]
      setNote({ kind: missing.length ? 'error' : 'ok', text: [trn(got.nodes.length, '{1} opened: {0} node.', '{1} opened: {0} nodes.', from), ...got.warnings].join(' ') })
    } catch (err) {
      setNote({ kind: 'error', text: message(err) })
    }
  }

  // Bytes de um arquivo (janela de abrir ou arrastar e soltar): .frames, .json do ComfyUI ou imagem .png com fluxo.
  const openBytes = (file: string, bytes: Uint8Array) => {
    try {
      openJson(file.replace(/\.\w+$/, ''), readFlowFile(file, bytes))
    } catch (err) {
      setNote({ kind: 'error', text: message(err) })
    }
  }

  useEffect(() => {
    if (!incoming) return
    openJson(incoming.name, incoming.json)
    onIncomingDone()
  }, [incoming?.key]) // eslint-disable-line react-hooks/exhaustive-deps

  const openFile = async () => {
    try {
      const file = await window.api.openFlow()
      if (file) openBytes(file.name, new Uint8Array(file.bytes))
    } catch (err) {
      setNote({ kind: 'error', text: message(err) })
    }
  }

  /** O que impede o fluxo de rodar: o nó que o motor não tem vem antes das entradas soltas. Leva a vista ao primeiro com erro deste plano. */
  const tellErrors = (errors: Record<string, string>, nodes: FlowNode[]) => {
    const gone = nodes.filter(n => errors[n.id] && !base[n.type])
    const lacking = [...new Set(gone.map(n => errors[n.id]))]
    setNote({ kind: 'error', text: errors[''] ?? (lacking.slice(0, 3).join(' ') || tr('Some nodes have missing inputs. They are marked in red.')) })
    const here = prefixOf(book.path)
    const ids = new Set((gone.length ? gone.map(n => n.id) : Object.keys(errors)).flatMap(id => (id && id.startsWith(here) ? [id.slice(here.length).split(':')[0]] : [])))
    const first = now.current.nodes.find(n => ids.has(n.id))
    if (!first) return
    const box = flow.getNodesBounds([first.id])
    void flow.setCenter(box.x + box.width / 2, box.y + box.height / 2, { zoom: Math.max(flow.getZoom(), START_WIDE), duration: 250 })
  }

  // kind: o formato do FramesUI (o nome do fluxo passa a ser o do arquivo) ou, para levar ao ComfyUI (sem o nome dele na tela), o .json do editor dele ou o pedido de API.
  const saveFile = async (kind: 'frames' | 'comfy' | 'api' = 'frames') => {
    setSaveMenu(false)
    try {
      const whole = wholeOf(now.current)
      let content: unknown = toFramesFile(name, whole.nodes, whole.edges, whole.groups, whole.subs)
      if (kind === 'comfy') content = toWorkflow(whole.nodes, whole.edges, whole.groups, base, whole.subs)
      if (kind === 'api') {
        const { nodes, edges } = flatten(whole)
        const { prompt, errors } = toApi(nodes, edges, base)
        if (Object.keys(errors).length) {
          tellErrors(errors, nodes)
          patchLive(book.live, Object.keys(errors), id => (errors[id] ? { status: 'error', error: errors[id] } : null))
          return
        }
        content = prompt
      }
      const saved = await window.api.saveFlow(name || tr('Workflow'), content, kind)
      if (!saved) return
      if (kind === 'frames') {
        setName(saved)
        setDirty(false)
      }
      setNote({ kind: 'ok', text: kind === 'frames' ? tr('Saved as {0}.frames', saved) : tr('Saved as {0}.json', saved) })
    } catch (err) {
      setNote({ kind: 'error', text: message(err) })
    }
  }

  // Baixar os modelos que faltam: o andamento chega pelo mesmo canal dos outros downloads.
  const downloadModels = () => {
    if (!need) return
    if (pulling) return setNote({ kind: 'error', text: tr('Another workflow is downloading its models. Wait for it to finish.') })
    const { live } = book
    pulling = live
    setNeed({ ...need, error: undefined, got: tr('Downloading') })
    window.api.flowDownload(need.list).catch(err => {
      tellFlow(live, m => m && { ...m, got: undefined, error: message(err) })
      if (pulling === live) pulling = null
    })
  }

  // Muda só os nós que mudam de fato: os outros mantêm o mesmo objeto e não redesenham.
  const patchNodes = useCallback(
    (fn: (n: FNode) => Partial<FData> | null) =>
      setNodes(list => {
        let changed = false
        const next = list.map((n): AnyNode => {
          if (!isFrames(n)) return n
          const patch = fn(n)
          if (!patch) return n
          changed = true
          return { ...n, data: { ...n.data, ...patch } }
        })
        return changed ? next : list // nada mudou: mesma lista, o React Flow não reprocessa
      }),
    [setNodes],
  )

  // Executar: entra na fila do motor; dá para continuar editando e executar de novo enquanto roda.
  const counter = useRef(0)
  /** Vezes que o Executar põe na fila; a caixa vazia enquanto a pessoa digita vale 1. */
  const [times, setTimes] = useState('1')
  const repeat = Math.min(MAX_TIMES, Math.max(1, Math.floor(Number(times)) || 1))
  const runAll = () => {
    for (let i = 0; i < repeat; i++) void run(undefined, i)
  }
  async function run(target?: string, turn = 0) {
    const { path, live } = book
    const whole = wholeOf(now.current)
    const picked = target ? nodes.find(n => n.id === target) : undefined
    const def = picked && isFrames(picked) ? catalog[picked.data.type] : undefined
    if (target && !def) return
    const at = prefixOf(path) + target
    const until = prefixOf(path) + UNTIL
    // Até um nó que não é de saída: uma saída temporária ligada a ele faz o motor rodar só o caminho até ali.
    const image = def?.outputs.findIndex(o => o.type === 'IMAGE') ?? -1
    const probe = !!def?.outputs.length && !def.outputNode
    const ask = (w: Flow, goals: string[] = []) => {
      const g = subAt(w, path) ?? w
      const end = { id: UNTIL, type: image >= 0 ? 'PreviewImage' : 'PreviewAny', position: { x: 0, y: 0 }, values: {} }
      const link = { id: UNTIL, source: target!, sourceHandle: `o${Math.max(0, image)}`, target: UNTIL, targetHandle: image >= 0 ? 'i:images' : 'i:source' }
      const { nodes, edges } = flatten(probe ? putAt(w, path, { ...g, nodes: [...g.nodes, end], edges: [...g.edges, link] }) : w)
      return { nodes, ...toPrompt(nodes, edges, base, goals) }
    }
    // Onde a execução termina. Num subgrafo, também nas saídas que ele tem dentro.
    let goals: string[] | undefined
    let needed: Set<string> | null = null
    if (target) {
      const first = ask(whole, [at])
      goals = [...(probe ? [until] : []), ...(def!.sub ? first.nodes.filter(n => n.id.startsWith(`${at}:`) && base[n.type]?.outputNode).map(n => n.id) : def!.outputNode ? [at] : [])].filter(g => g in first.prompt)
      if ((picked as FNode).data.mode || !goals.length) {
        setNote({ kind: 'error', text: tr('This node is skipped or muted, so it does not run.') })
        return
      }
      needed = upstream(goals, first.prompt)
    }
    // Seed nova em cada execução, nos campos marcados.
    // Da segunda vez em diante, sem nenhum marcado, todas mudam: com a mesma seed, o motor devolveria o mesmo resultado.
    const seeded = reseed(whole, catalog, needed, turn > 0, Math.random, turn)
    const { prompt, errors, nodes: asked } = ask(seeded, goals)
    // Até um nó: só importam os erros do que esse nó precisa.
    const relevant = Object.fromEntries(Object.entries(errors).filter(([id]) => !needed || needed.has(id)))
    patchLive(live, Object.keys(relevant), (id, l) => (relevant[id] ? { status: 'error', error: relevant[id] } : l.status === 'error' ? { status: undefined, error: undefined } : null))
    if (Object.keys(relevant).length) {
      tellErrors(relevant, asked)
      return
    }
    // Só com o pedido aceito: o que não roda não troca a seed que a pessoa fixou.
    // O campo que anda de um em um já mostra o valor da próxima.
    const after = reseed(seeded, catalog, needed, false, null, 1)
    if (after !== whole) {
      setBook({ ...book, flow: after })
      const values = new Map((subAt(after, path) ?? after).nodes.map(n => [n.id, n.values]))
      patchNodes(n => (values.has(n.id) && values.get(n.id) !== n.data.values ? { values: values.get(n.id) } : null))
    }
    const request: Record<string, unknown> = needed ? Object.fromEntries(Object.entries(prompt).filter(([id]) => needed.has(id))) : prompt
    // Na fila, o começo do texto do fluxo diz mais que o nome ("Sem título").
    const text = Object.values(prompt)
      .flatMap(n => Object.entries((n as { inputs: Record<string, unknown> }).inputs))
      .find(([k, v]) => (k === 'text' || k === 'prompt') && typeof v === 'string' && v.trim().length > 2)?.[1] as string | undefined
    let label = text ? text.trim().replace(/\s+/g, ' ').slice(0, 80) : name || tr('Untitled')
    if (def) label = tr('Up to {0} · {1}', title(def), label)
    const id = `r${Date.now().toString(36)}${++counter.current}`
    runLive.set(id, live)
    // Ordem de chegada; das terminadas, só as 2 últimas continuam na lista.
    setRuns(list => {
      const keep = new Set(list.filter(r => r.state !== 'waiting' && r.state !== 'running').slice(-2).map(r => r.id))
      return [...list.filter(r => r.state === 'waiting' || r.state === 'running' || keep.has(r.id)), { id, label, state: 'waiting' }]
    })
    setNote(null)
    const finish = (patch: Partial<Run>) => setRuns(list => list.map(r => (r.id === id ? { ...r, ...patch, progress: undefined } : r)))
    try {
      const res = await window.api.runFlow(request, { run: id, targets: goals })
      const here = live === screen?.live() ? screen : null // o editor de agora, que pode não ser o que pediu
      if (!res.ok) {
        const canceled = res.message === tr('Generation canceled.')
        finish({ state: canceled ? 'canceled' : 'error', text: canceled ? tr('Canceled') : res.message })
        if (!canceled) {
          patchLive(live, Object.keys(res.nodeErrors), n => (res.nodeErrors[n] ? { status: 'error', error: res.nodeErrors[n] } : null))
          here?.setNote({ kind: 'error', text: res.message })
        }
        return
      }
      const byNode: Record<string, string[]> = {}
      for (const r of res.results) (byNode[r.node === until ? at : r.node] ??= []).push(r.src)
      const refused = Object.keys(res.nodeErrors).length > 0
      if (refused) here?.setNote({ kind: 'error', text: tr('The engine refused some nodes and ran the rest. They are marked in red.') })
      // O que "Executar até aqui" mostrou num subgrafo sai quando ele roda de novo; a saída temporária não é nó de ninguém.
      const ran = Object.keys(request)
      for (const k of live.keys()) if (k === until || ran.some(r => r.startsWith(`${k}:`))) live.delete(k)
      patchLive(live, [...ran.filter(r => r !== until), ...Object.keys(byNode), ...Object.keys(res.nodeErrors), ...(target ? [at] : [])], (n, l) => {
        if (n in res.nodeErrors) return { status: 'error', error: res.nodeErrors[n] }
        const images = byNode[n] ?? l.images
        const texts = res.texts[n === at && probe ? until : n] // texto: só o desta execução
        if (n in request || byNode[n]) return { status: n in request && (!refused || l.status === 'running') ? 'done' : l.status, images, texts }
        return target && n === at ? { images, texts } : null
      })
      // Só imagem vira miniatura (prévias chegam como data:image; áudio, 3D e vídeo ficam sem).
      const thumb = res.results.find(r => /^data:image\/|\.(png|jpe?g|webp|gif)$/i.test(r.src))?.src
      finish({ state: 'done', thumb, text: [tr('Done in {0} s', res.seconds), res.saved.length && tr('{0} in the history', res.saved.length)].filter(Boolean).join(' · ') })
      if (res.saved.length) onSaved(res.saved)
    } catch (err) {
      finish({ state: 'error', text: message(err) })
    } finally {
      runLive.delete(id)
    }
  }
  const runRef = useRef(run)
  runRef.current = run

  const active = runs.filter(r => r.state === 'waiting' || r.state === 'running')
  const selectAll = () => setNodes(list => list.map(n => (n.selected ? n : { ...n, selected: true })))

  /** Os selecionados que têm nome, cor e recolher (notas e reroutes não). */
  const realSelected = () => now.current.nodes.filter((n): n is FNode => !!n.selected && isFrames(n) && n.data.type !== 'Reroute' && !isEnd(n.data.type) && !isNote(catalog[n.data.type]))
  const toggleCollapse = () => {
    const real = realSelected()
    if (real.length) ctx.setLook(new Set(real.map(n => n.id)), { collapsed: real.every(n => n.data.collapsed) ? undefined : true })
  }
  // Menu do botão direito: num nó fora da seleção, ele passa a ser o selecionado.
  const openMenu = (e: MouseEvent | React.MouseEvent, on: 'nodes' | 'pane', node?: AnyNode) => {
    e.preventDefault()
    if (node && !node.selected) setNodes(list => list.map(n => (!!n.selected === (n.id === node.id) ? n : { ...n, selected: n.id === node.id })))
    const box = wrap.current!.getBoundingClientRect()
    setMenu({ x: e.clientX - box.left, y: e.clientY - box.top, clientX: e.clientX, clientY: e.clientY, on })
  }
  const menuItems = (): MenuItem[] => {
    const at = { x: menu!.clientX, y: menu!.clientY }
    const picked = nodes.filter(n => n.selected && !isEnd(n.id))
    // As bordas de um subgrafo não têm ações próprias.
    if (menu!.on === 'pane' || !picked.length)
      return [
        { label: tr('Add node'), keys: '/', run: () => openPalette(at.x, at.y) },
        ...(clip.current ? [{ label: tr('Paste'), keys: 'Ctrl+V', run: () => ((pointer.current = at), paste()) }] : []),
        { label: tr('Select all'), keys: 'Ctrl+A', run: selectAll },
        'line',
        { label: tr('New workflow'), run: newTab },
        { label: tr('Fit to screen'), run: () => void frame(START_WIDE, 400) },
      ]
    const real = realSelected()
    const all = (is: (n: FNode) => boolean) => real.length > 0 && real.every(is)
    const move = (how: 'left' | 'top' | 'row' | 'column') => () => {
      commit()
      const to = arrange(picked.map(n => ({ id: n.id, ...boxOf(n) })), how)
      setNodes(list => list.map(n => (to.has(n.id) ? { ...n, position: to.get(n.id)! } : n)))
    }
    const one = picked.length === 1 ? real[0] : undefined
    const items: MenuItem[] = []
    // Set, Get e Primeiro disponível não vão ao motor: não rodam sozinhos.
    const runs = real.some(n => !catalog[n.data.type]?.virtual)
    if (one && catalog[one.data.type]?.sub) items.push({ label: tr('Open subgraph'), run: () => ctx.enter(one.id) }, ...(one.data.mode ? [] : [{ label: tr('Unpack subgraph'), run: () => unfoldNode(one.id) }]))
    if (one) items.push(...(runs ? [{ label: tr('Run up to here'), run: () => void run(one.id) }] : []), { label: tr('Rename'), run: () => ctx.rename(one.id, true) })
    if (real.length)
      items.push(
        { label: all(n => !!n.data.collapsed) ? tr('Expand') : tr('Collapse'), keys: 'Alt+C', run: toggleCollapse },
        ...(real.some(n => canMode(catalog, n.data.type, 4)) ? [{ label: all(n => n.data.mode === 4) ? tr('Stop skipping') : tr('Skip'), keys: 'Ctrl+B', run: () => toggleMode(4) }] : []),
        ...(real.some(n => canMode(catalog, n.data.type, 2)) ? [{ label: all(n => n.data.mode === 2) ? tr('Unmute') : tr('Mute'), keys: 'Ctrl+M', run: () => toggleMode(2) }] : []),
        'colors',
        'line',
      )
    if (picked.length > 1)
      items.push(
        { label: tr('Align to the left'), run: move('left') },
        { label: tr('Align to the top'), run: move('top') },
        { label: tr('Arrange in a row'), run: move('row') },
        { label: tr('Arrange in a column'), run: move('column') },
        'line',
      )
    if (picked.some(isFrames)) items.push({ label: tr('Group'), keys: 'Ctrl+G', run: groupSelected }, { label: tr('Make a subgraph'), keys: 'Ctrl+Shift+E', run: foldSelected })
    items.push(
      { label: tr('Copy'), keys: 'Ctrl+C', run: () => void document.execCommand('copy') },
      { label: tr('Duplicate'), keys: 'Ctrl+D', run: () => void (copy() && paste({ x: 40, y: 40 })) },
      { label: tr('Delete'), keys: 'Del', run: removeSelected, danger: true },
    )
    return items
  }

  // Copiar, recortar e colar chegam como eventos do navegador, que trazem a área de transferência do Windows (e valem também pelo menu).
  useEffect(() => {
    const elsewhere = (e: ClipboardEvent) => (e.target as HTMLElement).closest?.('input, textarea, select') || palette || choice || document.querySelector('dialog[open]')
    const onCopy = (e: ClipboardEvent) => {
      if (elsewhere(e) || !getSelection()?.isCollapsed) return // texto escolhido na tela, como o de um nó ou o aviso de erro
      if (!copy()) return
      const { nodes, edges, subs } = clip.current!
      e.clipboardData!.setData('text/plain', JSON.stringify({ ...toFramesFile('', plainNodes(nodes), plainEdges(edges), plainGroups(nodes), subs), part: true }))
      e.preventDefault()
      if (e.type === 'cut') removeSelected()
    }
    const onPaste = (e: ClipboardEvent) => {
      if (elsewhere(e)) return
      const files = [...e.clipboardData!.files]
      const picked = realPicked()
      const box = wrap.current!.getBoundingClientRect()
      if (files.length) void takeFiles(files, pointer.current ?? { x: box.x + box.width / 2, y: box.y + box.height / 2 }, picked.length === 1 ? picked[0].id : undefined)
      else if (!pasteText(e.clipboardData!.getData('text/plain'))) return
      e.preventDefault()
    }
    document.addEventListener('copy', onCopy)
    document.addEventListener('cut', onCopy)
    document.addEventListener('paste', onPaste)
    return () => {
      document.removeEventListener('copy', onCopy)
      document.removeEventListener('cut', onCopy)
      document.removeEventListener('paste', onPaste)
    }
  })

  // Atalhos: Ctrl+Enter executa; Ctrl+Z/Y desfaz e refaz; Ctrl+D duplica;
  // Ctrl+A seleciona tudo; Ctrl+G agrupa; Ctrl+Shift+E faz um subgrafo; Ctrl+B pula e Ctrl+M silencia nós; Ctrl+O abre; Ctrl+S salva; "/" abre a busca de nós.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = !!(e.target as HTMLElement).closest('input, textarea, select')
      const mod = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      if (document.querySelector('dialog[open]')) return // a pergunta de fechar é que está valendo
      if (mod && e.key === 'Enter') e.repeat || runAll() // segurado, encheria a fila
      else if (mod && k === 'o') openFile()
      else if (mod && k === 's') saveFile()
      else if (typing || palette || choice) return // dentro de um campo, os atalhos de texto são do próprio campo
      else if (mod && k === 'z' && !e.shiftKey) undo()
      else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) redo()
      else if (mod && k === 'd') copy() && paste({ x: 40, y: 40 })
      else if (mod && k === 'a') selectAll()
      else if (mod && k === 'g') groupSelected()
      else if (mod && e.shiftKey && k === 'e') foldSelected()
      else if (mod && k === 'b') toggleMode(4)
      else if (mod && k === 'm') toggleMode(2)
      else if (e.altKey && k === 'c') toggleCollapse()
      else if (e.key === '/') openPalette()
      else if (e.key === 'Escape' && book.path.length && !e.defaultPrevented && !saveMenu) goTo(book.path.slice(0, -1))
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <Ctx.Provider value={ctx}>
      <div className="flow-tabs" role="tablist" aria-label={tr('Open workflows')} ref={strip} onWheel={e => (e.currentTarget.scrollLeft += e.deltaY)}>
        {tabs.map(t => {
          const on = t.id === tab
          const shown = (on ? name : t.name) || tr('Untitled')
          return (
            <div key={t.id} className="flow-tab" data-on={on || undefined} onMouseDown={e => e.button === 1 && e.preventDefault()} onAuxClick={e => e.button === 1 && void closeTab(t.id)}>
              <button role="tab" aria-selected={on} onClick={() => switchTab(t.id)} title={shown}>
                <span>{shown}</span>
                {(on ? dirty : t.dirty) && <i role="img" title={tr('Not saved to a file')} aria-label={tr('Not saved to a file')} />}
              </button>
              <button className="flow-tab-close" onClick={() => void closeTab(t.id)} aria-label={tr('Close {0}', shown)} title={tr('Close')}>
                <X size={12} weight="bold" aria-hidden="true" />
              </button>
            </div>
          )
        })}
        <button className="flow-tab-new" onClick={newTab} aria-label={tr('New workflow')} title={tr('New workflow')}>
          <Plus size={14} weight="bold" aria-hidden="true" />
        </button>
      </div>
      <div
        className="flow"
        ref={wrap}
        onMouseMove={e => (pointer.current = { x: e.clientX, y: e.clientY })}
        onMouseLeave={() => (pointer.current = null)}
        onDoubleClick={e => {
          if ((e.target as HTMLElement).classList.contains('react-flow__pane')) openPalette(e.clientX, e.clientY)
        }}
        onDragOver={e => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={e => {
          if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) setDragging(false)
        }}
        onDrop={async e => {
          e.preventDefault()
          setDragging(false)
          const over = (e.target as HTMLElement).closest<HTMLElement>('.react-flow__node')?.dataset.id
          await takeFiles([...e.dataTransfer.files], { x: e.clientX, y: e.clientY }, over)
        }}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          defaultViewport={initial.view}
          nodeTypes={nodeTypes}
          onNodesChange={changeNodes}
          onEdgesChange={changeEdges}
          onConnect={onConnect}
          onConnectEnd={onConnectEnd}
          onReconnect={onReconnect}
          onReconnectEnd={onReconnectEnd}
          reconnectRadius={14}
          onNodeDragStart={onNodeDragStart}
          onNodeDrag={onNodeDrag}
          onEdgeDoubleClick={rerouteEdge}
          onNodeDoubleClick={(e, n) => isFrames(n) && catalog[n.data.type]?.sub && !(e.target as Element).closest('input, textarea, select, button, audio, video, pre') && goTo([...book.path, n.id])}
          onNodeContextMenu={(e, n) => openMenu(e, 'nodes', n)}
          onSelectionContextMenu={e => openMenu(e, 'nodes')}
          onPaneContextMenu={e => openMenu(e, 'pane')}
          isValidConnection={isValidConnection}
          deleteKeyCode={['Delete', 'Backspace']}
          // Shift ou Ctrl + arrastar no fundo desenha a seleção; Ctrl + clique soma à seleção.
          selectionKeyCode={['Shift', 'Control', 'Meta']}
          multiSelectionKeyCode={['Control', 'Meta']}
          selectionMode={SelectionMode.Partial}
          zoomOnDoubleClick={false}
          minZoom={0.1}
          maxZoom={2}
          proOptions={{ hideAttribution: true }}
        >
          {/* Grade como a do ComfyUI: linhas finas a cada 16 px e mais marcadas a cada 80, para os nós se destacarem do fundo. */}
          <Background id="grade-fina" variant={BackgroundVariant.Lines} gap={16} lineWidth={1} color="#1b1c21" />
          <Background id="grade-forte" variant={BackgroundVariant.Lines} gap={80} lineWidth={1} color="#2a2c32" />
          <MiniMap className="flow-minimap" nodeColor={minimapColor} nodeStrokeWidth={0} nodeBorderRadius={6} bgColor="#0b0b0d" maskColor="rgb(0 0 0 / 0.55)" pannable zoomable ariaLabel={tr('Workflow minimap')} />
          <Panel position="bottom-left">
            <ZoomControls />
          </Panel>
        </ReactFlow>

        <div className="flow-bar left" ref={fitBar}>
          <input className="flow-name nodrag" value={name} placeholder={tr('Untitled')} onChange={e => (setName(e.target.value.slice(0, 80)), setDirty(true))} aria-label={tr('Workflow name')} spellCheck={false} />
          {/* Janela estreita: os rótulos somem (flow.css) e fica o ícone, com o nome no aria-label e na dica. */}
          <button className="btn" onClick={openFile} title={tr('Open (Ctrl+O)')} aria-label={tr('Open')}>
            <Icon of={FolderOpen} />
            <span className="lbl">{tr('Open')}</span>
          </button>
          <button className="btn" onClick={() => saveFile()} title={tr('Save (Ctrl+S)')} aria-label={tr('Save')}>
            <Icon of={FloppyDisk} />
            <span className="lbl">{tr('Save')}</span>
          </button>
          <div className="flow-menu-wrap" onBlur={e => !e.currentTarget.contains(e.relatedTarget as globalThis.Node | null) && setSaveMenu(false)} onKeyDown={e => e.key === 'Escape' && setSaveMenu(false)}>
            <button className="btn" onClick={() => setSaveMenu(o => !o)} aria-expanded={saveMenu} aria-haspopup="menu" title={tr('Save in another format')}>
              <Icon of={Export} />
              <span className="lbl">{tr('Export')}</span>
            </button>
            {saveMenu && (
              <div className="flow-menu" role="menu">
                <button role="menuitem" autoFocus onClick={() => saveFile('comfy')}>
                  <b>{tr('Workflow (.json)')}</b>
                  <small>{tr('Opens in other node editors, with notes, groups and skipped nodes.')}</small>
                </button>
                <button role="menuitem" onClick={() => saveFile('api')}>
                  <b>{tr('API format (.json)')}</b>
                  <small>{tr('Only what the engine runs, for scripts and the engine API.')}</small>
                </button>
              </div>
            )}
          </div>
          <span className="flow-sep" />
          <button className="btn icon" onClick={undo} title={tr('Undo (Ctrl+Z)')} aria-label={tr('Undo')}>
            <Icon of={ArrowCounterClockwise} />
          </button>
          <button className="btn icon" onClick={redo} title={tr('Redo (Ctrl+Y)')} aria-label={tr('Redo')}>
            <Icon of={ArrowClockwise} />
          </button>
          <button className="btn" onClick={() => openPalette()} title={tr('Add node (/)')} aria-label={tr('Add node')}>
            <Icon of={Plus} />
            <span className="lbl">{tr('Add node')}</span>
          </button>
          <button className="btn" onClick={resetFlow} title={tr('Replaces this with the default workflow (you can undo)')} aria-label={tr('Default workflow')}>
            <Icon of={ArrowsCounterClockwise} />
            <span className="lbl">{tr('Default workflow')}</span>
          </button>
        </div>

        {book.path.length > 0 && (
          <nav className="flow-crumbs" aria-label={tr('Where you are in the workflow')}>
            <button className="btn icon" onClick={() => goTo(book.path.slice(0, -1))} title={tr('Back (Esc)')} aria-label={tr('Back')}>
              <Icon of={ArrowLeft} />
            </button>
            <ol>
              {[name || tr('Untitled'), ...crumbs].map((c, k) => (
                <li key={k}>
                  {k > 0 && <CaretRight size={11} weight="bold" aria-hidden="true" />}
                  <button onClick={() => k < book.path.length && goTo(book.path.slice(0, k))} aria-current={k === book.path.length ? 'location' : undefined} title={c}>
                    {c}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        )}

        <div className="flow-bar right">
          {active.length > 0 && (
            <button className="btn" onClick={() => active.forEach(r => void window.api.cancelRun(r.id))} title={tr("Cancels everything in the editor's queue")}>
              {tr('Cancel all')}
            </button>
          )}
          <label className="flow-times" title={tr('How many times to run')}>
            <span aria-hidden="true">×</span>
            <input type="number" min={1} max={MAX_TIMES} value={times} onChange={e => setTimes(e.target.value)} onBlur={() => setTimes(String(repeat))} aria-label={tr('How many times to run')} />
          </label>
          <button className="btn primary" onClick={runAll} title={tr('Run (Ctrl+Enter). You can run again while it is running: it joins the queue.')}>
            <Play size={18} weight="fill" aria-hidden="true" />
            {active.length ? tr('Run · {0} in queue', active.length) : tr('Run')}
          </button>
        </div>

        {runs.length > 0 && (
          <section className="flow-queue" aria-label={tr('Run queue')}>
            <header>
              <b>{tr('Queue')}</b>
              {runs.some(r => r.state !== 'waiting' && r.state !== 'running') && (
                <button className="link" onClick={() => setRuns(list => list.filter(r => r.state === 'waiting' || r.state === 'running'))}>
                  {tr('Clear')}
                </button>
              )}
            </header>
            <ol>
              {runs.map((r, i) => (
                <li key={r.id} data-state={r.state}>
                  <span className="flow-queue-thumb">{r.thumb && <img src={r.thumb} alt="" />}</span>
                  <span className="flow-queue-name" title={r.label}>
                    {r.label}
                  </span>
                  <span className="flow-queue-state" role="status">
                    {r.state === 'waiting'
                      ? tr('In queue · number {0}', active.findIndex(a => a.id === r.id) + 1)
                      : r.state === 'running'
                        ? r.progress
                          ? tr('{0} / {1} steps', r.progress.done, r.progress.total)
                          : tr('Running')
                        : r.text}
                  </span>
                  {(r.state === 'waiting' || r.state === 'running') && (
                    <button className="btn small" onClick={() => window.api.cancelRun(r.id)} aria-label={tr('Cancel run {0}', i + 1)}>
                      {tr('Cancel')}
                    </button>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}

        {(needs.length > 0 || need) && (
          <div className="flow-need" role="alert">
            {need && need.files.length > 0 && (
              <p>
                <span>
                  {trn(need.files.length, 'This workflow uses {0} model that is not on this computer.', 'This workflow uses {0} models that are not on this computer.')}
                  {need.files.every(f => f.size) && <small> {size(need.files.reduce((a, f) => a + (f.size ?? 0), 0))}</small>}
                  {need.error && <small className="flow-need-error">{need.error}</small>}
                  {need.got && <small>{need.got}</small>}
                </span>
                {need.got ? (
                  <button className="btn small" onClick={() => window.api.cancelDownload('flow')}>
                    {tr('Cancel')}
                  </button>
                ) : (
                  <button className="btn small primary" onClick={downloadModels}>
                    {tr('Download')}
                  </button>
                )}
              </p>
            )}
            {need && need.manual.length > 0 && (
              <p>
                <span>{tr('Not downloaded from here (only .safetensors from Hugging Face): {0}. Put them in the models folder.', need.manual.join(', '))}</span>
              </p>
            )}
            {needs.map(x => (
              <p key={x.id}>
                <span>
                  {x.installed ? tr('This workflow needs the extension {0}, which is off.', x.title) : tr('This workflow needs the extension {0}.', x.title)}
                </span>
                <button className="btn small primary" onClick={() => onNeedExtension(x.id)}>
                  {x.installed ? tr('Turn on') : tr('Install')}
                </button>
              </p>
            ))}
          </div>
        )}
        {note && (
          <p className="flow-note" data-kind={note.kind} role={note.kind === 'error' ? 'alert' : 'status'}>
            {note.text}
          </p>
        )}
        {!nodes.length && <p className="flow-hint">
          {tr('Drop or paste a file to open or add it · "/" adds a node · Shift + drag selects · Ctrl+G groups · Ctrl+B skips · Ctrl+M mutes · Right-click opens the menu')}
        </p>}
        {dragging && (
          <div className="flow-drop" aria-hidden="true">
            {tr('Drop to open or add')}
          </div>
        )}

        {menu && <FlowMenu x={menu.x} y={menu.y} items={menuItems()} onColor={c => ctx.setLook(new Set(realSelected().map(n => n.id)), { color: c })} onClose={closeMenu} />}
        {palette && <Palette catalog={base} loose={palette.loose} onPick={addNode} onClose={() => setPalette(null)} />}
        {choice && <Choose {...choice} onClose={() => setChoice(null)} />}
      </div>
    </Ctx.Provider>
  )
}

/** Tudo o que estes nós precisam para rodar, eles juntos: sobe pelas ligações do pedido, já sem reroutes, Set e Get. */
function upstream(goals: string[], prompt: Record<string, { inputs: Record<string, unknown> }>) {
  const seen = new Set(goals)
  // O conjunto cresce enquanto é percorrido.
  for (const id of seen) for (const v of Object.values(prompt[id]?.inputs ?? {})) if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'string') seen.add(v[0])
  return seen
}

export const FlowEditor = memo(function FlowEditor({ models, onSaved, incoming, onIncomingDone, onNeedExtension }: Omit<EditorProps, 'catalog'>) {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    window.api
      .catalog()
      .then(info => setCatalog(parseCatalog(info)))
      .catch(err => setError(message(err)))
  }, [])
  if (error) return <p className="flow-loading">{tr("I could not read the engine's nodes: {0}", error)}</p>
  if (!catalog)
    return (
      <div className="flow-loading">
        <Mark3D top={0.42} />
        <p>{tr("Reading the engine's nodes…")}</p>
      </div>
    )
  return (
    <ReactFlowProvider>
      <Editor catalog={catalog} models={models} onSaved={onSaved} incoming={incoming} onIncomingDone={onIncomingDone} onNeedExtension={onNeedExtension} />
    </ReactFlowProvider>
  )
})

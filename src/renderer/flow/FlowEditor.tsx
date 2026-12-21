import {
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
  ArrowsCounterClockwise,
  CornersOut,
  Export,
  FloppyDisk,
  FolderOpen,
  Minus,
  Play,
  Plus,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react'
import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { txt2img } from '../../engine/client.mjs'
import type { Entry, ExtensionInfo } from '../frames'
import {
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
} from './graph.mjs'
import { importFlow, readFlowFile, toFramesFile, type FlowGroup, type Imported } from './import.mjs'
import { toApi, toWorkflow } from './export.mjs'
import { templateModels } from '../../engine/templates.mjs'
import { size } from '../fit'
import { Mark3D } from '../Mark3D'
import './flow.css'
import { getLang, msg, num, tr, trn } from '../../i18n.mjs'
import { FileButton } from '../FileButton'

type Status = 'running' | 'done' | 'error'
// ms: tempo da última execução; cached: veio pronto de uma execução anterior.
// mode: 2 silenciado, 4 pulado (como no ComfyUI).
type FData = { type: string; values: Record<string, unknown>; mode?: number; io?: FlowNode['io']; status?: Status; error?: string; images?: string[]; ms?: number; cached?: boolean }
type FNode = Node<FData, 'frames'>
type GData = { title: string; color: string }
type GNode = Node<GData, 'fgroup'>
type AnyNode = FNode | GNode

const STORE = 'frames.flow.v2'
// Folga do enquadramento em pixels (no React Flow 13 número é pixel, não fração); em cima e embaixo ficam as barras e o aviso.
const FIT_PADDING = { top: 76, bottom: 76, left: 32, right: 32 }
// Ao abrir, o enquadramento não afasta além de 90%: o texto dos nós fica com pelo menos 11 px (a 67% tinha 8 e não se lia). Fluxo maior: o minimapa mostra o resto.
const FIT = { padding: FIT_PADDING, minZoom: 0.9 }
// O botão "Ajustar à tela" mostra o fluxo inteiro, até 60% (abaixo disso o texto fica com menos de 8 px).
const FIT_ALL = { padding: FIT_PADDING, minZoom: 0.6 }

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
// "formato.codec" mostra só "codec"; "values.a" mostra "a".
const label = (name: string) => LABELS[name] ? tr(LABELS[name]) : name.split('.').pop()!.replace(/_/g, ' ')

// O Electron prefixa os erros do processo principal; o usuário só precisa da mensagem.
const message = (err: unknown) => String(err instanceof Error ? err.message : err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')


// Dentro de um nó: catálogo, mudança de campo e execução até ele. Estável: nós não redesenham quando o fluxo muda em outro lugar.
const Ctx = createContext<{
  catalog: Catalog
  setValue: (id: string, name: string, value: unknown) => void
  runTo: (id: string) => void
  setGroup: (id: string, patch: Partial<GData>) => void
  commit: () => void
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

/** Campo de imagem: lista do que está na pasta de entrada, miniatura e botão para escolher uma imagem do computador. */
function ImageField({ value, options, onSet }: { value: string; options: string[]; onSet: (v: string) => void }) {
  const [broken, setBroken] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => setBroken(false), [value])
  const pick = async (file: File | undefined) => {
    if (!file) return
    try {
      onSet(await window.api.uploadImage(new Uint8Array(await file.arrayBuffer())))
      setErr('')
    } catch (e) {
      setErr(message(e))
    }
  }
  return (
    <div className="fnode-image">
      {value && !broken ? (
        <img src={`frames://input/${encodeURIComponent(value)}`} alt={tr('Input image')} onError={() => setBroken(true)} />
      ) : (
        <p className="fnode-image-missing">{value ? tr('"{0}" is not on this computer. Choose an image of yours.', value) : tr('Choose an image.')}</p>
      )}
      <div className="fnode-image-row">
        <select className="nodrag nowheel" value={value} onChange={e => onSet(e.target.value)} aria-label={tr('Image')}>
          {!options.includes(value) && <option value={value}>{value || tr('No image')}</option>}
          {options.map(o => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
        <FileButton className="btn small file nodrag" onFile={f => pick(f)}>
          {tr('Choose')}
        </FileButton>
      </div>
      {err && <small className="fnode-image-error">{err}</small>}
    </div>
  )
}

function Widget({ id, input, value }: { id: string; input: InputDef; value: unknown }) {
  const { setValue } = useContext(Ctx)
  const w = input.widget!
  const set = (v: unknown) => setValue(id, input.name, v)
  const common = { className: 'nodrag nowheel', 'aria-label': label(input.name) }
  const v = value ?? w.default
  if (w.kind === 'combo' && w.upload === 'image') return <ImageField value={String(v ?? '')} options={w.options ?? []} onSet={set} />
  if (w.kind === 'combo') {
    const options = w.options ?? []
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
  return (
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
}

/** Tempo de um nó na última execução: "0,4 s", "12 s" ou "1 min 5 s". */
const duration = (ms: number) => {
  if (ms < 10_000) return `${num(ms / 1000, 1)} s`
  const s = Math.round(ms / 1000)
  return s < 60 ? `${s} s` : tr('{0} min {1} s', Math.floor(s / 60), s % 60)
}

const FramesNode = memo(function FramesNode({ id, data, selected }: NodeProps<FNode>) {
  const { catalog, runTo } = useContext(Ctx)
  // Só as ligações deste nó: ligar ou desligar outro nó não redesenha este.
  const conns = useNodeConnections({ handleType: 'target' })
  const connected = useMemo(() => new Set(conns.map(c => (c.targetHandle ?? '').slice(2))), [conns])
  const def = catalog[data.type]
  if (data.type === 'Reroute') {
    return (
      <div className="freroute" data-selected={selected || undefined} title={tr('Reroute')}>
        <Handle type="target" position={Position.Left} id="i:in" />
        <Handle type="source" position={Position.Right} id="o0" />
      </div>
    )
  }
  if (def?.virtual) return <NoteNode id={id} text={String(data.values.text ?? '')} selected={selected} />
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
  const widgets = inputs.filter(i => i.widget)
  return (
    <div className="fnode" data-status={data.status} data-selected={selected || undefined} data-output={def.outputNode || undefined} data-mode={MODES[data.mode ?? 0]}>
      <header title={def.description || undefined}>
        <span>{title(def)}</span>
        {data.mode === 4 && <small className="fnode-mode" title={tr('Skipped: the input passes straight to the output. Ctrl+B turns it back on.')}>{tr('Skipped')}</small>}
        {data.mode === 2 && <small className="fnode-mode" title={tr('Muted: it does not run, nor what needs it. Ctrl+M turns it back on.')}>{tr('Muted')}</small>}
        {data.status === 'running' && <i className="fnode-run" aria-label={tr('Running')} />}
        <button className="fnode-play nodrag" onClick={() => runTo(id)} title={tr('Run up to here')} aria-label={tr('Run up to {0}', title(def))}>
          <svg width="12" height="12" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M6.5 4.5v11l9-5.5z" fill="currentColor" />
          </svg>
        </button>
      </header>
      {(links.length > 0 || def.outputs.length > 0) && (
        <div className="fnode-io">
          <ul>
            {links.map(i => (
              <li key={i.name} className="fnode-port in">
                <Handle type="target" position={Position.Left} id={`i:${i.name}`} style={{ '--c': color(i.link!) } as CSSProperties} />
                {label(i.name)}
                {i.optional && <small>{tr('optional')}</small>}
              </li>
            ))}
          </ul>
          <ul>
            {def.outputs.map((o, n) => (
              <li key={n} className="fnode-port out">
                {TYPE_NAMES[o.type] ? tr(TYPE_NAMES[o.type]) : label(o.name.toLowerCase())}
                <Handle type="source" position={Position.Right} id={`o${n}`} style={{ '--c': color(o.type) } as CSSProperties} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {widgets.length > 0 && (
        <div className="fnode-fields">
          {widgets.map(i => {
            const type = inputType(i)
            return (
              <label key={i.name} className="fnode-field" data-kind={i.widget!.upload ?? i.widget!.kind}>
                {/* Todo campo também aceita ligação (menos os especiais sem ponto), como no ComfyUI. */}
                {type && <Handle type="target" position={Position.Left} id={`i:${i.name}`} style={{ '--c': color(type) } as CSSProperties} />}
                <span>{label(i.name)}</span>
                {connected.has(i.name) ? <em className="fnode-linked">{tr('comes from another node')}</em> : <Widget id={id} input={i} value={data.values[i.name]} />}
              </label>
            )
          })}
        </div>
      )}
      {data.images?.length ? (
        <div className="fnode-images">
          {data.images.map((src, n) =>
            /\.(mp4|webm|mov)($|\?)/i.test(src) ? (
              <video key={n} src={src} controls loop muted playsInline aria-label={tr('Node video')} />
            ) : (
              <img key={n} src={src} alt={tr('Node result')} />
            ),
          )}
        </div>
      ) : def.outputNode && widgets.length === 0 ? (
        <p className="fnode-msg">{tr('The image shows up here after you run.')}</p>
      ) : null}
      {data.status === 'error' && data.error && <p className="fnode-msg error">{data.error}</p>}
      {(data.cached || data.ms !== undefined) && (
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
const toNodes = (list: FlowNode[]): FNode[] => list.map(n => ({ id: n.id, type: 'frames', position: n.position, data: { type: n.type, values: n.values, ...(n.mode ? { mode: n.mode } : {}), ...(n.io ? { io: n.io } : {}) } }))
const toGroups = (list: FlowGroup[]): GNode[] =>
  // zIndex bem baixo: mesmo selecionado (o React Flow sobe 1000), o grupo fica atrás dos nós.
  list.map(g => ({ id: g.id, type: 'fgroup', position: { x: g.x, y: g.y }, width: g.w, height: g.h, zIndex: -1001, dragHandle: '.fgroup-header', data: { title: g.title, color: g.color } }))
// Tipo que sai de uma porta; de um reroute, o tipo do que entra nele (qualquer, sem nada ligado).
const outType = (catalog: Catalog, nodes: AnyNode[], e: { source: string | null; sourceHandle?: string | null }, edges: { source: string; target: string; sourceHandle?: string | null }[] = [], depth = 0): string => {
  const src = nodes.find(n => n.id === e.source)
  if (!src || !isFrames(src)) return ''
  if (src.data.type === 'Reroute') {
    const into = edges.find(x => x.target === src.id)
    return (into && depth < 50 && outType(catalog, nodes, into, edges, depth + 1)) || '*'
  }
  return catalog[src.data.type]?.outputs[Number((e.sourceHandle ?? 'o0').slice(1))]?.type || ''
}
const styled = (catalog: Catalog, nodes: AnyNode[], edges: FlowEdge[]): Edge[] => edges.map(e => ({ ...e, style: { stroke: color(outType(catalog, nodes, e, edges)) } }))
const plainNodes = (nodes: AnyNode[]): FlowNode[] => nodes.filter(isFrames).map(n => ({ id: n.id, type: n.data.type, position: n.position, values: n.data.values, ...(n.data.mode ? { mode: n.data.mode } : {}), ...(n.data.io ? { io: n.data.io } : {}) }))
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

function loadFlow(catalog: Catalog, models: string[]): { nodes: FlowNode[]; edges: FlowEdge[]; groups: FlowGroup[]; name: string } {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null')
    if (saved?.nodes?.length) return { nodes: saved.nodes, edges: saved.edges ?? [], groups: saved.groups ?? [], name: saved.name && saved.name !== 'Sem título' ? saved.name : '' } // sem nome era guardado assim até a 0.3.0
  } catch {
    // fluxo salvo corrompido: começa do fluxo padrão
  }
  return { ...defaultFlow(catalog, models), name: '' }
}

function Palette({ catalog, onPick, onClose }: { catalog: Catalog; onPick: (def: NodeDef) => void; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    const defs = Object.values(catalog)
    if (!q) return defs.filter(d => d.type in TITLES)
    return defs
      .filter(d => `${title(d)} ${d.title} ${d.type} ${d.category}`.toLowerCase().includes(q))
      .sort((a, b) => Number(!(a.type in TITLES)) - Number(!(b.type in TITLES)) || title(a).localeCompare(title(b), getLang()))
      .slice(0, 80)
  }, [query, catalog])

  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowDown') setActive(a => Math.min(a + 1, list.length - 1))
    else if (e.key === 'ArrowUp') setActive(a => Math.max(a - 1, 0))
    else if (e.key === 'Enter' && list[active]) onPick(list[active])
    else return
    e.preventDefault()
  }

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-label={tr('Add node')} onMouseDown={e => e.stopPropagation()} onKeyDown={onKey}>
        <input
          autoFocus
          placeholder={tr('Search {0} nodes', Object.keys(catalog).length)}
          value={query}
          onChange={e => {
            setQuery(e.target.value)
            setActive(0)
          }}
          aria-label={tr('Search node')}
        />
        <p className="palette-head">
          {query.trim() ? (list.length === 80 ? tr('More than 80 results') : trn(list.length, '{0} result', '{0} results')) : tr('Most used')}
        </p>
        <ul role="listbox">
          {list.map((d, n) => (
            <li key={d.type} role="option" aria-selected={n === active}>
              <button onMouseEnter={() => setActive(n)} onClick={() => onPick(d)}>
                <b>{title(d)}</b>
                <small>{d.category.replace(/\//g, ' › ')}</small>
              </button>
            </li>
          ))}
          {!list.length && <li className="palette-empty">{tr('No node with that name.')}</li>}
        </ul>
      </div>
    </div>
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
window.api.onFlow(ev => {
  if (ev.type === 'start') runStore.set(list => list.map(r => (r.id === ev.run ? { ...r, state: 'running' } : r)))
  else if (ev.type === 'progress') runStore.set(list => list.map(r => (r.id === ev.run ? { ...r, progress: { done: ev.done, total: ev.total } } : r)))
})

// Zoom em %, com aproximar, afastar e ajustar. Componente à parte: só ele redesenha a cada passo de zoom.
function ZoomControls() {
  const zoom = useViewportStore(s => Math.round(s.transform[2] * 100))
  const flow = useReactFlow()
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
      <button className="btn icon" onClick={() => flow.fitView({ ...FIT_ALL, duration: 400 })} aria-label={tr('Fit to screen')} title={tr('Fit to screen')}>
        <Icon of={CornersOut} />
      </button>
    </div>
  )
}
const minimapColor = (n: Node) => (n.type === 'fgroup' ? 'rgb(255 255 255 / 0.04)' : n.selected ? '#ff6a1a' : '#6a6a74')
type Snapshot = { nodes: AnyNode[]; edges: Edge[] }

// Nó de saída temporário para "Executar até aqui" num nó que não é de saída.
const UNTIL = 'frames_ate_aqui'
const HISTORY = 100

function Editor({ catalog, models, onSaved, incoming, onIncomingDone, onNeedExtension }: EditorProps) {
  const initial = useMemo(() => loadFlow(catalog, models), [catalog, models])
  const [nodes, setNodes, onNodesChange] = useNodesState<AnyNode>([...toGroups(initial.groups), ...toNodes(initial.nodes)])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(styled(catalog, toNodes(initial.nodes), initial.edges))
  const [name, setName] = useState(initial.name)
  const [palette, setPalette] = useState<{ x: number; y: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const runs = useSyncExternalStore(runStore.subscribe, runStore.get)
  const setRuns = runStore.set
  const [note, setNote] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null)
  // Extensões da lista do Frames que trazem nós que faltam no fluxo aberto.
  const [needs, setNeeds] = useState<ExtensionInfo[]>([])
  // Modelos que o fluxo aberto lista (com o endereço) e o PC não tem; o andamento do download, quando baixando.
  const [need, setNeed] = useState<{ list: ModelRef[]; files: { name: string; size: number | null }[]; manual: string[]; got?: string; error?: string } | null>(null)
  const [saveMenu, setSaveMenu] = useState(false)
  const flow = useReactFlow()
  const wrap = useRef<HTMLDivElement>(null)

  // Estado atual sempre à mão para atalhos e desfazer, sem recriar funções a cada mudança.
  const now = useRef({ nodes, edges })
  now.current = { nodes, edges }

  // Enquadra só quando os nós esperados já existem no React Flow e foram medidos (antes disso não têm largura).
  const fitWhenMeasured = (ids: string[], tries = 0) => {
    const ns = flow.getNodes()
    const ready = ns.length === ids.length && ns.every(n => ids.includes(n.id) && n.measured?.width)
    if (ready || tries > 60) flow.fitView({ ...FIT, duration: tries ? 300 : 0 })
    else requestAnimationFrame(() => fitWhenMeasured(ids, tries + 1))
  }
  useEffect(() => fitWhenMeasured([...initial.groups.map(g => g.id), ...initial.nodes.map(n => n.id)]), []) // eslint-disable-line react-hooks/exhaustive-deps

  // Guarda o fluxo a cada mudança (posições, valores, ligações, grupos e nome).
  useEffect(() => {
    const t = setTimeout(() => localStorage.setItem(STORE, JSON.stringify({ name, nodes: plainNodes(nodes), edges: plainEdges(edges), groups: plainGroups(nodes) })), 400)
    return () => clearTimeout(t)
  }, [nodes, edges, name])

  // Desfazer e refazer: foto do fluxo antes de cada mudança. Mudanças seguidas no mesmo campo viram uma só.
  const past = useRef<Snapshot[]>([])
  const future = useRef<Snapshot[]>([])
  const lastCommit = useRef({ at: 0, key: '' })
  const commit = useCallback((key = '') => {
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
    // Desfazer mexe na edição, não no que a execução mostrou: status, imagens e tempos ficam como estão.
    const live = new Map(now.current.nodes.map(n => [n.id, n]))
    setNodes(
      snap.nodes.map(n => {
        const cur = live.get(n.id)
        if (!isFrames(n) || !cur || !isFrames(cur)) return n
        const { status, error, images, ms, cached } = cur.data
        return { ...n, data: { ...n.data, status, error, images, ms, cached } }
      }),
    )
    setEdges(snap.edges)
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
      setValue: (id: string, field: string, value: unknown) => {
        commit(`${id}:${field}`)
        setNodes(list => list.map(n => (n.id === id && isFrames(n) ? { ...n, data: { ...n.data, values: { ...n.data.values, [field]: value } } } : n)))
      },
      setGroup: (id: string, patch: Partial<GData>) => {
        commit(`${id}:grupo`)
        setNodes(list => list.map(n => (n.id === id && n.type === 'fgroup' ? { ...n, data: { ...n.data, ...patch } } : n)))
      },
      runTo: (id: string) => runRef.current(id),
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
    return c.source !== c.target && !!out && !!accepts && compatible(out, accepts)
  }

  const onConnect = (c: Connection) => {
    commit()
    // Cada entrada recebe uma ligação só: a nova substitui a antiga.
    setEdges(list =>
      addEdge(
        { ...c, id: `${c.source}:${c.sourceHandle}-${c.target}:${c.targetHandle}`, style: { stroke: color(outType(catalog, nodes, c, edges)) } },
        list.filter(e => !(e.target === c.target && e.targetHandle === c.targetHandle)),
      ),
    )
  }

  const openPalette = (clientX?: number, clientY?: number) => {
    const box = wrap.current!.getBoundingClientRect()
    setPalette({ x: clientX ?? box.left + box.width / 2, y: clientY ?? box.top + box.height / 2 })
  }

  const addNode = (def: NodeDef) => {
    commit()
    const at = flow.screenToFlowPosition(palette ?? { x: 0, y: 0 })
    const id = `n${Date.now().toString(36)}`
    setNodes(list => [...list.map(n => ({ ...n, selected: false })), { id, type: 'frames', position: at, selected: true, data: { type: def.type, values: defaultValues(def) } }])
    setPalette(null)
  }

  // Copiar, recortar, colar e duplicar (área de transferência do próprio editor; leva as ligações entre os nós copiados).
  const clip = useRef<Snapshot | null>(null)
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const copy = () => {
    const picked = now.current.nodes.filter(n => n.selected)
    if (!picked.length) return false
    const ids = new Set(picked.map(n => n.id))
    clip.current = { nodes: picked, edges: now.current.edges.filter(e => ids.has(e.source) && ids.has(e.target)) }
    return true
  }
  const paste = (offset?: { x: number; y: number }) => {
    const c = clip.current
    if (!c?.nodes.length) return
    commit()
    // Onde colar: onde está o mouse; sem mouse no editor, um pouco abaixo e à direita do original.
    const minX = Math.min(...c.nodes.map(n => n.position.x))
    const minY = Math.min(...c.nodes.map(n => n.position.y))
    const at = offset ? { x: minX + offset.x, y: minY + offset.y } : pointer.current ? flow.screenToFlowPosition(pointer.current) : { x: minX + 40, y: minY + 40 }
    const tag = Date.now().toString(36)
    const rename = new Map(c.nodes.map((n, i) => [n.id, `${n.type === 'fgroup' ? 'g' : 'n'}${tag}${i}`]))
    const fresh = c.nodes.map(n => ({
      ...n,
      id: rename.get(n.id)!,
      position: { x: n.position.x - minX + at.x, y: n.position.y - minY + at.y },
      selected: true,
      ...(isFrames(n) ? { data: { ...n.data, status: undefined, error: undefined, images: undefined, ms: undefined, cached: undefined } } : {}),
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
  const removeSelected = () => {
    const gone = new Set(now.current.nodes.filter(n => n.selected).map(n => n.id))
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
    const picked = now.current.nodes.filter((n): n is FNode => n.selected === true && isFrames(n) && !catalog[n.data.type]?.virtual)
    if (!picked.length) return
    commit()
    const ids = new Set(picked.map(n => n.id))
    const off = picked.every(n => n.data.mode === mode)
    patchNodes(n => (ids.has(n.id) ? { mode: off ? undefined : mode } : null))
  }

  // Cada fluxo aberto ganha um número: resultados de execuções de um fluxo anterior não caem nos nós deste.
  const generation = useRef(0)
  const runGeneration = useRef(new Map<string, number>())
  const show = (graph: { nodes: FlowNode[]; edges: FlowEdge[]; groups: FlowGroup[] }, flowName: string) => {
    commit()
    generation.current++
    const next = [...toGroups(graph.groups), ...toNodes(graph.nodes)]
    setNodes(next)
    setEdges(styled(catalog, next, graph.edges))
    setName(flowName)
    fitWhenMeasured(next.map(n => n.id))
  }

  const resetFlow = () => {
    show(defaultFlow(catalog, models), '')
    setNote(null)
    setNeeds([])
    setNeed(null)
  }

  // Abre um fluxo já lido (arquivo, imagem ou fluxo pronto da galeria).
  const openJson = (flowName: string, json: unknown) => {
    try {
      const got: Imported = importFlow(json, catalog)
      show(got, flowName)
      const missing = [...new Set(got.nodes.map(n => n.type).filter(t => !(t in catalog)))]
      setNeeds([])
      if (missing.length) window.api.extensionsFor(missing).then(setNeeds).catch(() => {})
      // O .json do ComfyUI traz o endereço de cada modelo nos nós: o que falta no PC pode ser baixado daqui.
      setNeed(null)
      const list = got.kind === 'comfy' ? (templateModels(json) as ModelRef[]) : []
      // A conferência leva segundos (pergunta o tamanho ao servidor): se outro fluxo abriu nesse meio-tempo, a resposta é descartada.
      const gen = generation.current
      if (list.length)
        window.api
          .flowModels(list)
          .then(r => gen === generation.current && setNeed(r.files.length || r.manual.length ? { list, files: r.files, manual: r.manual } : null))
          .catch(() => {})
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
      openJson(file.replace(/\.(frames|json|png)$/i, ''), readFlowFile(file, bytes))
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

  // kind: o formato do FramesUI (o nome do fluxo passa a ser o do arquivo) ou, para levar ao ComfyUI (sem o nome dele na tela), o .json do editor dele ou o pedido de API.
  const saveFile = async (kind: 'frames' | 'comfy' | 'api' = 'frames') => {
    setSaveMenu(false)
    try {
      const list = plainNodes(nodes)
      const links = plainEdges(edges)
      let content: unknown = toFramesFile(name, list, links, plainGroups(nodes))
      if (kind === 'comfy') content = toWorkflow(list, links, plainGroups(nodes), catalog)
      if (kind === 'api') {
        const { prompt, errors } = toApi(list, links, catalog)
        if (Object.keys(errors).length) {
          setNote({ kind: 'error', text: errors[''] ?? tr('Some nodes have missing inputs. They are marked in red.') })
          patchNodes(n => (errors[n.id] ? { status: 'error', error: errors[n.id] } : null))
          return
        }
        content = prompt
      }
      const saved = await window.api.saveFlow(name || tr('Workflow'), content, kind)
      if (!saved) return
      if (kind === 'frames') setName(saved)
      setNote({ kind: 'ok', text: kind === 'frames' ? tr('Saved as {0}.frames', saved) : tr('Saved as {0}.json', saved) })
    } catch (err) {
      setNote({ kind: 'error', text: message(err) })
    }
  }

  // Baixar os modelos que faltam: o andamento chega pelo mesmo canal dos outros downloads.
  useEffect(
    () =>
      window.api.onDownload(d => {
        if (d.template !== 'flow') return
        if ('done' in d) {
          // O que só baixa à mão continua na tela.
          setNeed(m => (m?.manual.length ? { ...m, files: [], got: undefined } : null))
          setNote({ kind: 'ok', text: tr('Models downloaded. The workflow is ready to run.') })
        } else if ('error' in d) setNeed(m => m && { ...m, got: undefined, error: d.error })
        else setNeed(m => m && { ...m, error: undefined, got: tr('Downloading file {0} of {1} · {2}%', d.index, d.count, d.total ? Math.floor((d.received / d.total) * 100) : 0) })
      }),
    [],
  )
  const downloadModels = () => {
    if (!need) return
    setNeed({ ...need, error: undefined, got: tr('Downloading') })
    window.api.flowDownload(need.list).catch(err => setNeed(m => m && { ...m, got: undefined, error: message(err) }))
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

  // Andamento das execuções: posição na fila, nó em execução, tempo de cada nó e o que veio reaproveitado.
  useEffect(
    () =>
      window.api.onFlow(ev => {
        // Execução de um fluxo que já não está aberto: só a fila se atualiza, os nós não.
        // Começo e andamento de cada execução vão para a fila em runStore (vale mesmo com o editor fechado).
        const current = runGeneration.current.get(ev.run) === generation.current
        if (ev.type === 'start' || ev.type === 'progress' || !current) return
        else if (ev.type === 'node') patchNodes(n => (n.id === ev.node ? { status: 'running' } : n.data.status === 'running' ? { status: 'done' } : null))
        else if (ev.type === 'stopped') patchNodes(n => (n.data.status === 'running' ? { status: undefined } : null))
        else if (ev.type === 'time') patchNodes(n => (n.id === ev.node ? { ms: ev.ms, cached: false } : null))
        else if (ev.type === 'cached') {
          const hit = new Set(ev.nodes)
          patchNodes(n => (hit.has(n.id) ? { cached: true, ms: undefined, status: 'done' } : null))
        }
      }),
    [patchNodes],
  )

  // Executar: entra na fila do motor; dá para continuar editando e executar de novo enquanto roda.
  const counter = useRef(0)
  async function run(target?: string) {
    // Até um nó: o caminho até ele entra no pedido mesmo sem nó de saída nenhum depois dele.
    const { prompt, errors } = toPrompt(plainNodes(nodes), plainEdges(edges), catalog, target ? [target] : [])
    // Até um nó: só importam os erros do que esse nó precisa.
    const needed = target ? ancestors(target, edges) : null
    const relevant = Object.fromEntries(Object.entries(errors).filter(([id]) => !needed || needed.has(id)))
    patchNodes(n => (relevant[n.id] ? { status: 'error', error: relevant[n.id] } : n.data.status === 'error' ? { status: undefined, error: undefined } : null))
    if (Object.keys(relevant).length) {
      setNote({ kind: 'error', text: relevant[''] ?? tr('Some nodes have missing inputs. They are marked in red.') })
      return
    }
    const picked = target ? nodes.find(n => n.id === target) : undefined
    if (picked && isFrames(picked) && picked.data.mode) {
      setNote({ kind: 'error', text: tr('This node is skipped or muted, so it does not run.') })
      return
    }
    let request: Record<string, unknown> = prompt
    let targets: string[] | undefined
    // Na fila, o começo do texto do fluxo diz mais que o nome ("Sem título").
    const text = Object.values(prompt)
      .flatMap(n => Object.entries((n as { inputs: Record<string, unknown> }).inputs))
      .find(([k, v]) => (k === 'text' || k === 'prompt') && typeof v === 'string' && v.trim().length > 2)?.[1] as string | undefined
    let label = text ? text.trim().replace(/\s+/g, ' ').slice(0, 80) : name || tr('Untitled')
    if (target) {
      const node = nodes.find(n => n.id === target)
      const def = node && isFrames(node) ? catalog[node.data.type] : undefined
      if (!def) return
      label = tr('Up to {0} · {1}', title(def), label)
      const only = Object.fromEntries(Object.entries(prompt).filter(([id]) => needed!.has(id)))
      if (def.outputNode) {
        request = only
        targets = [target]
      } else {
        // Nó que não é de saída: uma saída temporária ligada a ele faz o motor rodar só o caminho até ali.
        const image = def.outputs.findIndex(o => o.type === 'IMAGE')
        request = { ...only, [UNTIL]: image >= 0 ? { class_type: 'PreviewImage', inputs: { images: [target, image] } } : { class_type: 'PreviewAny', inputs: { source: [target, 0] } } }
        targets = [UNTIL]
      }
    }
    const id = `r${Date.now().toString(36)}${++counter.current}`
    const gen = generation.current
    runGeneration.current.set(id, gen)
    // Ordem de chegada; das terminadas, só as 2 últimas continuam na lista.
    setRuns(list => {
      const keep = new Set(list.filter(r => r.state !== 'waiting' && r.state !== 'running').slice(-2).map(r => r.id))
      return [...list.filter(r => r.state === 'waiting' || r.state === 'running' || keep.has(r.id)), { id, label, state: 'waiting' }]
    })
    setNote(null)
    const finish = (patch: Partial<Run>) => setRuns(list => list.map(r => (r.id === id ? { ...r, ...patch, progress: undefined } : r)))
    try {
      const res = await window.api.runFlow(request, { run: id, targets })
      const here = gen === generation.current
      if (!res.ok) {
        const canceled = res.message === tr('Generation canceled.')
        finish({ state: canceled ? 'canceled' : 'error', text: canceled ? tr('Canceled') : res.message })
        if (!canceled && here) {
          patchNodes(n => (res.nodeErrors[n.id] ? { status: 'error', error: res.nodeErrors[n.id] } : null))
          setNote({ kind: 'error', text: res.message })
        }
        return
      }
      const byNode: Record<string, string[]> = {}
      for (const r of res.results) (byNode[r.node === UNTIL ? target! : r.node] ??= []).push(r.src)
      if (here) patchNodes(n => (n.id in request || byNode[n.id] ? { status: n.id in request ? 'done' : n.data.status, images: byNode[n.id] ?? n.data.images } : null))
      // Só imagem vira miniatura (prévias chegam como data:image; áudio, 3D e vídeo ficam sem).
      const thumb = res.results.find(r => /^data:image\/|\.(png|jpe?g|webp|gif)$/i.test(r.src))?.src
      finish({ state: 'done', thumb, text: [tr('Done in {0}s', res.seconds), res.saved.length && tr('{0} in the history', res.saved.length)].filter(Boolean).join(' · ') })
      if (res.saved.length) onSaved(res.saved)
    } catch (err) {
      finish({ state: 'error', text: message(err) })
    } finally {
      runGeneration.current.delete(id)
    }
  }
  const runRef = useRef(run)
  runRef.current = run

  const active = runs.filter(r => r.state === 'waiting' || r.state === 'running')
  const selectAll = () => setNodes(list => list.map(n => (n.selected ? n : { ...n, selected: true })))

  // Atalhos: Ctrl+Enter executa; Ctrl+Z/Y desfaz e refaz; Ctrl+C/X/V/D copia, recorta, cola e duplica;
  // Ctrl+A seleciona tudo; Ctrl+G agrupa; Ctrl+B pula e Ctrl+M silencia nós; Ctrl+O abre; Ctrl+S salva; "/" abre a busca de nós.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = !!(e.target as HTMLElement).closest('input, textarea, select')
      const mod = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      if (mod && e.key === 'Enter') run()
      else if (mod && k === 'o') openFile()
      else if (mod && k === 's') saveFile()
      else if (typing || palette) return // dentro de um campo, os atalhos de texto são do próprio campo
      else if (mod && k === 'z' && !e.shiftKey) undo()
      else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) redo()
      else if (mod && (k === 'c' || k === 'x')) {
        if (!copy()) return // nada selecionado: deixa copiar texto normalmente (ex.: o aviso de erro)
        if (k === 'x') removeSelected()
      }
      else if (mod && k === 'v') paste()
      else if (mod && k === 'd') copy() && paste({ x: 40, y: 40 })
      else if (mod && k === 'a') selectAll()
      else if (mod && k === 'g') groupSelected()
      else if (mod && k === 'b') toggleMode(4)
      else if (mod && k === 'm') toggleMode(2)
      else if (e.key === '/') openPalette()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <Ctx.Provider value={ctx}>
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
          const file = e.dataTransfer.files[0]
          if (file) openBytes(file.name, new Uint8Array(await file.arrayBuffer()))
        }}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={changeNodes}
          onEdgesChange={changeEdges}
          onConnect={onConnect}
          onNodeDragStart={onNodeDragStart}
          onNodeDrag={onNodeDrag}
          onEdgeDoubleClick={rerouteEdge}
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

        <div className="flow-bar left">
          <input className="flow-name nodrag" value={name} placeholder={tr('Untitled')} onChange={e => setName(e.target.value.slice(0, 80))} aria-label={tr('Workflow name')} spellCheck={false} />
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

        <div className="flow-bar right">
          {active.length > 0 && (
            <button className="btn" onClick={() => active.forEach(r => void window.api.cancelRun(r.id))} title={tr("Cancels everything in the editor's queue")}>
              {tr('Cancel all')}
            </button>
          )}
          <button className="btn primary" onClick={() => run()} title={tr('Run (Ctrl+Enter). You can run again while it is running: it joins the queue.')}>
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
        <p className="flow-hint">
          {tr('Drop a workflow to open it · "/" adds a node · Shift + drag selects · Ctrl+G groups · Ctrl+B skips · Ctrl+M mutes · Ctrl+Z undoes')}
        </p>
        {dragging && (
          <div className="flow-drop" aria-hidden="true">
            {tr('Drop to open the workflow')}
          </div>
        )}

        {palette && <Palette catalog={catalog} onPick={addNode} onClose={() => setPalette(null)} />}
      </div>
    </Ctx.Provider>
  )
}

/** Tudo o que um nó precisa para rodar: ele e os nós que alimentam suas entradas, subindo pelas ligações. */
function ancestors(id: string, edges: Edge[]) {
  const into = new Map<string, string[]>()
  for (const e of edges) into.set(e.target, [...(into.get(e.target) ?? []), e.source])
  const seen = new Set<string>([id])
  const queue = [id]
  while (queue.length) for (const src of into.get(queue.pop()!) ?? []) if (!seen.has(src)) seen.add(src), queue.push(src)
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

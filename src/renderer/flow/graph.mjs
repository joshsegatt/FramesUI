// @ts-check
// Lógica pura do editor de nós: catálogo do motor, grafo do editor <-> pedido do motor.
// Sem React e sem Electron, para rodar nos testes com `node --test`.
import { tr } from '../../i18n.mjs'
import { rebrand } from '../../engine/templates.mjs'

/**
 * @typedef {{ kind: 'int' | 'float' | 'text' | 'bool' | 'combo' | 'color' | 'raw', accepts: string, default: unknown, min?: number, max?: number, step?: number,
 *   multiline?: boolean, options?: string[], control?: boolean, socketless?: boolean, upload?: 'image' | 'video' | 'audio' }} Widget
 * @typedef {{ type: string, names: string[], min: number }} Grow
 * @typedef {{ name: string, label?: string, optional: boolean, link?: string, widget?: Widget, dynamic?: Record<string, InputDef[]>, grow?: Grow, own?: boolean, computed?: boolean, rows?: boolean }} InputDef
 * own: lista cujas opções a pessoa escreve no próprio nó (`ownOptions`); computed: valor que o app calcula, sem campo na tela;
 * rows: quantas linhas de campos o nó tem, que o motor conta sozinho pelos campos (não vai no pedido).
 * @typedef {{ name: string, label?: string, type: string }} OutputDef
 * @typedef {{ type: string, title: string, category: string, description: string, outputNode: boolean, inputs: InputDef[], outputs: OutputDef[], virtual?: boolean, sub?: boolean, aliases?: string[], hidden?: boolean }} NodeDef
 * @typedef {Record<string, NodeDef>} Catalog
 * Modo do nó, como no ComfyUI: 2 silenciado (não roda), 4 pulado (a entrada passa direto para a saída do mesmo tipo).
 * io: o que veio no arquivo do nó que o motor não tem: os tipos das portas (pulado, ele ainda passa a entrada adiante), quais
 * entradas são campos, os valores e as propriedades (o pacote dele), para nada se perder ao salvar e valer quando ele for instalado.
 * @typedef {{ id: string, type: string, position: { x: number, y: number }, values: Record<string, unknown>, mode?: number,
 *   io?: { inputs: Record<string, string>, outputs: string[], fields?: string[], widgets?: unknown, names?: string[], properties?: unknown } } & import('./look.mjs').Look} FlowNode
 * @typedef {{ id: string, source: string, sourceHandle: string, target: string, targetHandle: string }} FlowEdge
 * @typedef {Record<string, { class_type: string, inputs: Record<string, unknown> }>} Prompt
 */

// O motor fala em nome próprio em textos (rebrand: FramesUI) e no prefixo padrão dos arquivos. O prefixo continua Frames_ (de
// propósito: quem atualiza não perde a sequência dos nomes).
const prefix = (/** @type {unknown} */ s) => String(s ?? '').replace(/ComfyUI/g, 'Frames')

/** O tipo de uma entrada; a que repete o de outra ("igual ao que entra") diz quais aceita. */
const typeOf = (/** @type {any} */ spec) =>
  Array.isArray(spec?.[0]) ? 'COMBO' : String((spec?.[0] === 'COMFY_MATCHTYPE_V3' ? spec[1]?.template?.allowed_types : spec?.[0]) ?? '*')

/**
 * Uma entrada do catálogo. Nomes aninhados seguem o motor: "formato.codec" dentro de um combo dinâmico,
 * "values.a" num campo que cresce.
 * @param {string} name @param {boolean} optional @param {any} spec
 * @returns {InputDef}
 */
function parseInput(name, optional, spec) {
  const [type, opts = {}] = Array.isArray(spec) ? spec : [spec]
  const base = { name, optional }
  // image_upload e os outros: lista de arquivos da pasta de entrada do motor, com botão para enviar um novo.
  const kind = /** @type {const} */ (['image', 'video', 'audio']).find(k => opts[`${k}_upload`])
  const upload = kind ? { upload: kind } : {}
  if (Array.isArray(type)) return { ...base, widget: { kind: 'combo', accepts: 'COMBO', options: type.map(String), default: opts.default ?? type[0] ?? '', ...upload } }
  if (type === 'COMBO') {
    const options = (opts.options ?? []).map(String)
    return { ...base, widget: { kind: 'combo', accepts: 'COMBO', options, default: opts.default ?? options[0] ?? '', ...upload } }
  }
  if (type === 'COMFY_DYNAMICCOMBO_V3') {
    // Combo cuja opção escolhida revela campos próprios.
    const options = opts.options ?? []
    const keys = options.map((/** @type {any} */ o) => String(o.key))
    const dynamic = Object.fromEntries(options.map((/** @type {any} */ o) => [String(o.key), parseInputs(o.inputs ?? {}, undefined, `${name}.`)]))
    return { ...base, widget: { kind: 'combo', accepts: 'COMBO', options: keys, default: opts.default ?? keys[0] ?? '' }, dynamic }
  }
  if (type === 'COMFY_AUTOGROW_V3') {
    // Número variável de entradas iguais: aparece uma livre a mais conforme se liga.
    const t = opts.template ?? {}
    const names = t.names ?? Array.from({ length: t.max ?? 10 }, (_, i) => `${t.prefix ?? ''}${i}`)
    const tmpl = Object.values({ ...t.input?.required, ...t.input?.optional })[0]
    return { ...base, grow: { type: tmpl ? typeOf(tmpl) : '*', names: names.map((/** @type {string} */ n) => `${name}.${n}`), min: t.min ?? 1 } }
  }
  if (type === 'COMFY_DYNAMICGROUP_V3') {
    // Linhas com os mesmos campos ("loras.0.strength"): o número de linhas é um combo que revela os campos delas.
    const [min, max] = [opts.min ?? 0, opts.max ?? 20]
    const keys = Array.from({ length: max - min + 1 }, (_, i) => String(min + i))
    const row = (/** @type {number} */ k) => parseInputs(opts.template ?? {}, undefined, `${name}.${k}.`)
    const dynamic = Object.fromEntries(keys.map(n => [n, Array.from({ length: Number(n) }, (_, k) => row(k)).flat()]))
    return { ...base, rows: true, widget: { kind: 'combo', accepts: 'COMBO', options: keys, default: keys[0], socketless: true }, dynamic }
  }
  // O que o visor de 3D do ComfyUI escreve (câmera, luz): vazio, o motor usa o padrão dele.
  if (type === 'LOAD_3D' && name === 'viewport_state') return { ...base, widget: { kind: 'raw', accepts: type, default: {}, socketless: true } }
  if (type === 'COMFY_MATCHTYPE_V3') return { ...base, link: typeOf(spec) }
  if (opts.forceInput) return { ...base, link: String(type) }
  // Limites do motor podem passar do inteiro seguro do JavaScript (seed até 2^64).
  const clamp = (/** @type {unknown} */ n) => (typeof n === 'number' ? Math.max(Math.min(n, Number.MAX_SAFE_INTEGER), -Number.MAX_SAFE_INTEGER) : undefined)
  if (type === 'INT' || type === 'FLOAT') {
    const min = clamp(opts.min)
    const max = clamp(opts.max)
    const step = typeof opts.step === 'number' ? opts.step : type === 'INT' ? 1 : 0.01
    // control_after_generate: o editor do ComfyUI guarda um valor extra logo depois ("randomize"), que precisa ser pulado ao importar.
    // Inteiro chamado seed ganha esse valor lá mesmo quando o nó não pede.
    const control = !!(opts.control_after_generate ?? (type === 'INT' && (name === 'seed' || name === 'noise_seed')))
    return { ...base, widget: { kind: type === 'INT' ? 'int' : 'float', accepts: type, default: clamp(opts.default) ?? min ?? 0, min, max, step, control } }
  }
  if (type === 'STRING') return { ...base, widget: { kind: 'text', accepts: 'STRING', default: prefix(opts.default), multiline: !!opts.multiline } }
  if (type === 'BOOLEAN') return { ...base, widget: { kind: 'bool', accepts: 'BOOLEAN', default: !!opts.default } }
  // Campos especiais do motor (cor, curva, recorte...): têm valor próprio, não são ligação.
  if ('socketless' in opts || 'default' in opts) {
    return { ...base, widget: { kind: type === 'COLOR' ? 'color' : 'raw', accepts: String(type), default: opts.default ?? null, socketless: !!opts.socketless } }
  }
  return { ...base, link: String(type) }
}

/**
 * @param {{ required?: Record<string, any>, optional?: Record<string, any> }} specs
 * @param {{ required?: string[], optional?: string[] } | undefined} order
 * @param {string} prefix
 * @returns {InputDef[]}
 */
function parseInputs(specs, order, prefix = '') {
  /** @type {InputDef[]} */
  const inputs = []
  for (const section of /** @type {const} */ (['required', 'optional'])) {
    const sec = specs?.[section] ?? {}
    for (const id of order?.[section] ?? Object.keys(sec)) if (id in sec) inputs.push(parseInput(`${prefix}${id}`, section === 'optional', sec[id]))
  }
  return inputs
}

const note = (/** @type {string} */ type) => ({ type, title: 'Note', category: 'utils', description: '', outputNode: false, virtual: true, inputs: [{ name: 'text', optional: true, widget: { kind: /** @type {const} */ ('text'), accepts: 'STRING', default: '', multiline: true, socketless: true } }], outputs: [] })
const nameField = { name: 'name', optional: true, widget: { kind: /** @type {const} */ ('text'), accepts: 'STRING', default: '', socketless: true } }
/** O nó da rgthree que entrega a primeira entrada que tem alguma coisa: `runnable` escolhe, sem a extensão. */
export const SWITCH = 'Any Switch (rgthree)'
/** Nós que só existem no editor, como no ComfyUI: nota, ponto de passagem das ligações e a ligação por nome. Nunca vão ao motor. @type {Catalog} */
export const VIRTUAL = {
  Note: note('Note'),
  MarkdownNote: note('MarkdownNote'),
  Reroute: { type: 'Reroute', title: 'Reroute', category: 'utils', description: '', outputNode: false, virtual: true, inputs: [{ name: 'in', optional: false, link: '*' }], outputs: [{ name: '', type: '*' }] },
  // Os mesmos nomes de tipo da KJNodes, a extensão que os criou: os fluxos que os usam abrem sem ela.
  SetNode: { type: 'SetNode', title: 'Set by name', category: 'utils', description: '', outputNode: false, virtual: true, inputs: [{ name: 'value', optional: false, link: '*' }, nameField], outputs: [{ name: '*', type: '*' }] },
  GetNode: { type: 'GetNode', title: 'Get by name', category: 'utils', description: '', outputNode: false, virtual: true, inputs: [nameField], outputs: [{ name: '*', type: '*' }] },
  [SWITCH]: { type: SWITCH, title: 'First available', category: 'utils', description: '', outputNode: false, virtual: true, inputs: [{ name: 'any', optional: true, grow: { type: '*', names: Array.from({ length: 50 }, (_, i) => `any_${String(i + 1).padStart(2, '0')}`), min: 2 } }], outputs: [{ name: '*', type: '*' }] },
}

/**
 * A ligação que alimenta um nó de passagem (reroute, Set, Get), ou undefined se nada chega nele. Um Get recebe o que entra no Set de mesmo nome.
 * @template {{ source: string, target: string, sourceHandle?: string | null }} E
 * @param {{ id: string, type: string, values: Record<string, unknown> }} node @param {{ id: string, type: string, values: Record<string, unknown> }[]} nodes @param {E[]} edges
 */
export function feeds(node, nodes, edges) {
  const { name } = node.values
  const id = node.type !== 'GetNode' ? node.id : name && nodes.find(n => n.type === 'SetNode' && n.values.name === name)?.id
  return id ? edges.find(e => e.target === id) : undefined
}
/** Nó por onde a ligação só passa. @param {string | undefined} type */
export const isPass = type => type === 'Reroute' || type === 'SetNode' || type === 'GetNode'

/** Nó de um serviço que cobra: manda o pedido e as imagens à empresa dele. @param {any} def a definição do motor */
export const isPaid = def => !!def?.api_node || String(def?.python_module ?? '').startsWith('comfy_api_nodes')

/** O tipo de uma saída que repete o do que entra: os que a entrada do mesmo grupo aceita. @param {any} input @param {unknown} group */
const matched = (input, group) => {
  const specs = Object.values({ ...input?.required, ...input?.optional })
  return typeOf(specs.find(s => s[0] === 'COMFY_MATCHTYPE_V3' && s[1]?.template?.template_id === group))
}

/**
 * Converte o /object_info do motor no catálogo do editor.
 * @param {Record<string, any>} info
 * @returns {Catalog}
 */
export function parseCatalog(info) {
  /** @type {Catalog} */
  const catalog = {}
  for (const [type, def] of Object.entries(info)) {
    catalog[type] = {
      type,
      title: rebrand(def.display_name || type),
      category: String(def.category ?? ''),
      description: rebrand(def.description),
      ...(def.search_aliases?.length ? { aliases: def.search_aliases.map(rebrand) } : {}),
      // Obsoleto, ou de um serviço que cobra e que o app não usa: o fluxo que já tem um continua abrindo, mas a busca não oferece.
      ...(def.deprecated || isPaid(def) ? { hidden: true } : {}),
      outputNode: !!def.output_node,
      inputs: parseInputs(def.input ?? {}, def.input_order),
      outputs: (def.output ?? []).map((/** @type {unknown} */ t, /** @type {number} */ i) => ({
        name: String(def.output_name?.[i] ?? t),
        type: Array.isArray(t) ? 'COMBO' : t === 'COMFY_MATCHTYPE_V3' ? matched(def.input, def.output_matchtypes?.[i]) : String(t),
      })),
    }
  }
  // O motor não diz que a lista deste é a que a pessoa escreve no nó: lá quem sabe é a tela.
  if (catalog.CustomCombo?.inputs[0]?.name === 'choice') catalog.CustomCombo.inputs[0].own = true
  for (const [type, def] of Object.entries(VIRTUAL)) catalog[type] ??= def
  return catalog
}

/** Os textos dos campos de opção do Custom Combo, na ordem, até o último preenchido. @param {Record<string, unknown>} values @returns {string[]} */
function ownOptions(values) {
  const last = Math.max(0, ...Object.keys(values).flatMap(k => (/^option\d+$/.test(k) && values[k] ? Number(k.slice(6)) : [])))
  return Array.from({ length: Math.min(last, 1000) }, (_, k) => String(values[`option${k + 1}`] ?? ''))
}

/** A escolha do Custom Combo depois de a lista mudar: a mesma, se ainda está nela; senão, a primeira. @param {Record<string, unknown>} values */
export function keepChoice(values) {
  const options = ownOptions(values).filter(Boolean)
  return options.includes(String(values.choice)) ? values : { ...values, choice: options[0] ?? '' }
}

/**
 * As entradas que existem agora num nó: campos revelados pela opção escolhida em cada combo dinâmico,
 * e, num campo que cresce, as entradas ligadas mais uma livre.
 * @param {InputDef[]} inputs @param {Record<string, unknown>} values @param {Set<string>} [connected]
 * @returns {InputDef[]}
 */
export function activeInputs(inputs, values, connected = new Set()) {
  /** @type {InputDef[]} */
  const out = []
  for (const input of inputs) {
    if (input.grow) {
      const { names, min, type } = input.grow
      const last = names.reduce((at, n, k) => (connected.has(n) ? k : at), -1)
      const count = Math.min(names.length, Math.max(min, last + 2))
      names.slice(0, count).forEach((name, k) => out.push({ name, optional: input.optional || k >= min, link: type }))
      continue
    }
    if (input.own) {
      const options = ownOptions(values)
      const { own, ...choice } = input
      const text = { kind: /** @type {const} */ ('text'), accepts: 'STRING', default: '', socketless: true }
      // A posição vai ao motor contada na lista inteira, com os campos vazios do meio, como o ComfyUI conta.
      const index = options.length ? options.indexOf(String(values[input.name] ?? '')) : 0
      out.push(
        { ...choice, widget: { .../** @type {Widget} */ (input.widget), options: options.filter(Boolean) } },
        { name: 'index', optional: true, computed: true, widget: { kind: 'int', accepts: 'INT', default: index, socketless: true } },
        ...[...options, ''].map((_, k) => ({ name: `option${k + 1}`, optional: true, widget: text })),
      )
      continue
    }
    out.push(input)
    if (input.dynamic) out.push(...activeInputs(input.dynamic[String(values[input.name] ?? input.widget?.default)] ?? [], values, connected))
  }
  return out
}

/** Valores iniciais dos campos de um nó (inclusive os revelados pelas opções padrão). @param {NodeDef} def */
export const defaultValues = def => Object.fromEntries(activeInputs(def.inputs, {}).flatMap(i => (i.widget && !i.computed ? [[i.name, i.widget.default]] : [])))

/** Tipo que uma entrada aceita por ligação, ou nada (campo sem ponto de ligação). @param {InputDef} i */
export const inputType = i => i.link ?? (i.widget && !i.widget.socketless ? i.widget.accepts : undefined)

/**
 * Dois tipos se ligam quando são iguais, quando um deles é "*" (qualquer), ou quando as listas "A,B" deles têm algum em comum.
 * @param {string} out @param {string} input
 */
export const compatible = (out, input) => out === '*' || input === '*' || out.split(',').some(t => input.split(',').includes(t))

/**
 * O ponto de um nó novo em que uma ligação solta no vazio entra, ou null se nenhum serve: o do mesmo tipo antes do que aceita qualquer um.
 * @param {NodeDef} def @param {string} type o tipo na ponta que já está presa @param {'input' | 'output'} side o lado do nó novo
 */
export function portFor(def, type, side) {
  const ports =
    side === 'output'
      ? def.outputs.map((o, k) => ({ id: `o${k}`, type: o.type }))
      : activeInputs(def.inputs, defaultValues(def)).flatMap(i => {
          const accepts = inputType(i)
          return accepts ? [{ id: `i:${i.name}`, type: accepts }] : []
        })
  const fits = ports.filter(p => (side === 'output' ? compatible(p.type, type) : compatible(type, p.type)))
  return (fits.find(p => p.type !== '*') ?? fits[0])?.id ?? null
}

/**
 * O grafo que de fato roda: sem notas, com cada reroute, Set e Get trocado pelo que entra nele, cada nó pulado (modo 4) trocado
 * pela entrada que corresponde a cada saída, e sem os nós silenciados (modo 2) nem os que precisam deles numa entrada
 * obrigatória (como o ComfyUI, que roda só as saídas que ainda fecham).
 * @param {FlowNode[]} nodes @param {FlowEdge[]} edges @param {Catalog} catalog
 * @returns {{ nodes: FlowNode[], edges: FlowEdge[] }}
 */
export function runnable(nodes, edges, catalog) {
  const byId = new Map(nodes.map(n => [n.id, n]))
  const isSwitch = (/** @type {string} */ id) => byId.get(id)?.type === SWITCH
  // O "Primeiro disponível" fica até o fim: só depois de saber quem está desligado dá para escolher a entrada dele.
  const isVirtual = (/** @type {string} */ id) => !!catalog[byId.get(id)?.type ?? '']?.virtual && !isSwitch(id)
  /** @param {FlowEdge} e @returns {FlowEdge | null} */
  const upstream = e => {
    const seen = new Set()
    let cur = e
    for (let via = byId.get(cur.source); via && isPass(via.type); via = byId.get(cur.source)) {
      if (via.type === 'GetNode' && via.mode === 2) return cur // silenciado: fica como origem desligada, e quem precisa dele não roda
      if (seen.has(cur.source)) return null // passagens em círculo
      seen.add(cur.source)
      const into = feeds(via, nodes, edges)
      if (!into) return null
      cur = { ...e, source: into.source, sourceHandle: into.sourceHandle }
    }
    return cur
  }
  let es = edges.filter(e => !isVirtual(e.target)).flatMap(e => upstream(e) ?? [])
  /** Entradas de um nó agora, com o que está ligado nele. @param {FlowNode} n */
  const inputsOf = n => {
    const def = catalog[n.type]
    return def ? activeInputs(def.inputs, n.values, new Set(es.filter(e => e.target === n.id).map(e => e.targetHandle.slice(2)))) : []
  }
  for (const b of nodes.filter(n => n.mode === 4 && !isVirtual(n.id))) {
    const into = es.filter(e => e.target === b.id)
    // Como no ComfyUI: a entrada na mesma posição da saída, se ela serve à saída e a quem recebe; depois, das ligadas, a do tipo exato de
    // quem recebe e a primeira que serve. Assim o negativo não vira o positivo. Lá as portas só de ligação vêm antes dos campos.
    const portsOf = (/** @type {FlowNode | undefined} */ n) => {
      if (!n || !catalog[n.type]) return Object.entries(n?.io?.inputs ?? {})
      const inputs = inputsOf(n)
      return [...inputs.filter(i => i.link), ...inputs.filter(i => !i.link)].flatMap(i => /** @type {[string, string][]} */ (inputType(i) ? [[i.name, inputType(i)]] : []))
    }
    const ports = portsOf(b)
    es = es.flatMap(e => {
      if (e.target === b.id) return []
      if (e.source !== b.id) return [e]
      const k = Number(e.sourceHandle.slice(1))
      const type = catalog[b.type]?.outputs[k]?.type ?? b.io?.outputs[k]
      const wired = (/** @type {string} */ name) => into.find(i => i.targetHandle === `i:${name}`)
      const wants = portsOf(nodes.find(n => n.id === e.target)).find(p => `i:${p[0]}` === e.targetHandle)?.[1] ?? type
      const first = (/** @type {(t: string) => boolean} */ fits) => ports.flatMap(p => (fits(p[1]) && wired(p[0])) || [])[0]
      const src = !type ? undefined : ports[k] && compatible(ports[k][1], type) && compatible(ports[k][1], wants) ? wired(ports[k][0]) : (first(t => t === wants) ?? first(t => compatible(t, wants) && compatible(t, type)))
      // Uma porta de qualquer tipo não muda o que chega por ela: a imagem que entra não serve ao texto de quem recebe.
      const from = byId.get(src?.source ?? '')
      const at = Number(src?.sourceHandle.slice(1))
      const comes = (catalog[from?.type ?? '']?.outputs[at]?.type ?? from?.io?.outputs[at]) || '*'
      return src && compatible(comes, wants ?? '*') ? [{ ...e, source: src.source, sourceHandle: src.sourceHandle }] : []
    })
  }
  const live = nodes.filter(n => n.mode !== 4 && !isVirtual(n.id))
  const off = new Set(nodes.filter(n => n.mode === 2 && (n.type === 'GetNode' || !isVirtual(n.id))).map(n => n.id))
  for (let grew = true; grew; ) {
    grew = false
    for (const n of live) {
      if (off.has(n.id)) continue
      const inputs = inputsOf(n)
      const into = isSwitch(n.id) ? es.filter(e => e.target === n.id) : []
      const needs = (into.length > 0 && into.every(e => off.has(e.source))) || es.some(e => {
        if (e.target !== n.id || !off.has(e.source)) return false
        const input = inputs.find(i => `i:${i.name}` === e.targetHandle)
        return !!input && !input.optional && !input.widget
      })
      if (needs) off.add(n.id), (grew = true)
    }
  }
  es = es.filter(e => !off.has(e.source) && !off.has(e.target))
  /** A ligação sem os "Primeiro disponível" no caminho, ou nada se nenhum entrega. @param {FlowEdge} e @param {Set<string>} [seen] @returns {FlowEdge | null} */
  const picked = (e, seen = new Set()) => {
    if (!isSwitch(e.source)) return e
    if (seen.has(e.source)) return null // em círculo
    seen.add(e.source)
    for (const i of es.filter(i => i.target === e.source).sort((a, b) => (a.targetHandle < b.targetHandle ? -1 : 1))) {
      const from = picked(i, seen)
      if (from) return { ...e, source: from.source, sourceHandle: from.sourceHandle }
    }
    return null
  }
  return { nodes: live.filter(n => !off.has(n.id) && !isSwitch(n.id)), edges: es.filter(e => !isSwitch(e.target)).flatMap(e => picked(e) ?? []) }
}

/** Um valor escrito serve numa porta que só tem ligação? O motor aceita o número no lugar dela. @param {string} type @param {unknown} value */
export const takes = (type, value) => {
  const kinds = { number: ['INT', 'FLOAT', '*'], boolean: ['BOOLEAN', '*'], string: ['STRING', '*'] }[/** @type {string} */ (typeof value)]
  return !!kinds && type.split(',').some(t => kinds.includes(t))
}

/** No pedido ao motor, lista quer dizer ligação: o valor que é uma lista vai embrulhado. @param {unknown} value */
const wrap = value => (Array.isArray(value) ? { __value__: value } : value)
const unwrap = (/** @type {any} */ value) => (Array.isArray(value?.__value__) ? value.__value__ : value)

/**
 * Converte o grafo do editor no pedido que o motor executa. Só entram os nós que levam a um nó de saída;
 * nó solto e incompleto no canto do canvas não impede a execução. roots: nós que também contam como fim do caminho (rodar até um nó
 * que não é de saída, num galho sem saída nenhuma).
 * @param {FlowNode[]} graphNodes @param {FlowEdge[]} graphEdges @param {Catalog} catalog @param {string[]} [roots]
 * @returns {{ prompt: Prompt, errors: Record<string, string> }}
 */
export function toPrompt(graphNodes, graphEdges, catalog, roots = []) {
  const { nodes, edges } = runnable(graphNodes, graphEdges, catalog)
  /** @type {Record<string, string>} */
  const errors = {}
  const byId = new Map(nodes.map(n => [n.id, n]))
  const outputs = nodes.filter(n => catalog[n.type]?.outputNode || roots.includes(n.id))
  if (!outputs.length) return { prompt: {}, errors: { '': tr('Add an output node, such as Save image.') } }

  // Caminha para trás a partir das saídas.
  const needed = new Set(outputs.map(n => n.id))
  const queue = [...needed]
  while (queue.length) {
    const id = /** @type {string} */ (queue.pop())
    for (const e of edges) if (e.target === id && !needed.has(e.source)) needed.add(e.source), queue.push(e.source)
  }

  /** @type {Prompt} */
  const prompt = {}
  for (const id of needed) {
    const node = byId.get(id)
    const def = node && catalog[node.type]
    if (!node || !def) {
      if (node) errors[id] = tr('The engine does not have the node "{0}".', node.type)
      continue
    }
    /** @type {Record<string, unknown>} */
    const inputs = {}
    // O valor escrito também conta como ligado: num campo que cresce, é ele que faz a porta existir.
    const connected = new Set([...edges.filter(e => e.target === id).map(e => e.targetHandle.slice(2)), ...Object.keys(node.values)])
    for (const input of activeInputs(def.inputs, node.values, connected)) {
      if (input.rows) continue
      // Campo também aceita ligação: com ligação, o valor vem do outro nó.
      const edge = edges.find(e => e.target === id && e.targetHandle === `i:${input.name}`)
      if (edge) inputs[input.name] = [edge.source, Number(edge.sourceHandle.slice(1))]
      else if (input.widget) inputs[input.name] = wrap((input.computed ? undefined : node.values[input.name]) ?? input.widget.default)
      else if (input.link && takes(input.link, node.values[input.name])) inputs[input.name] = node.values[input.name]
      else if (!input.optional) errors[id] ??= tr('The input "{0}" is not connected.', input.name)
    }
    prompt[id] = { class_type: node.type, inputs }
  }
  return { prompt, errors }
}

/**
 * Altura aproximada de um nó desenhado (cabeçalho, portas, campos), para empilhar sem sobrepor.
 * @param {NodeDef | undefined} def
 */
export function nodeHeight(def) {
  if (!def) return 120
  const active = activeInputs(def.inputs, {})
  const ports = Math.max(active.filter(i => i.link).length, def.outputs.length)
  const fields = active.filter(i => i.widget && !i.computed)
  const multiline = fields.filter(i => i.widget?.kind === 'text' && i.widget.multiline).length
  // O campo que mostra o arquivo escolhido: a imagem ou o vídeo ocupa até 220, o som só a barra dele.
  const media = fields.reduce((sum, i) => sum + (!i.widget?.upload ? 0 : i.widget.upload === 'audio' ? 50 : 230), 0)
  return media + 40 + (ports ? ports * 26 + 16 : 0) + (fields.length ? fields.length * 36 + 20 : 0) + multiline * 60 + (def.outputNode ? 220 : 0)
}

/** O tamanho em que o editor desenha um nó. @param {Pick<FlowNode, 'type' | 'collapsed'>} n @param {NodeDef | undefined} def */
export function drawnSize(n, def) {
  if (n.type === 'Reroute') return { w: 24, h: 18 }
  if (def?.virtual && !def.outputs.length) return { w: 300, h: 150 }
  return { w: 300, h: n.collapsed ? 40 : nodeHeight(def) }
}

/**
 * Monta o grafo do editor a partir de um pedido do motor, com os nós em colunas pela profundidade.
 * @param {Prompt} prompt @param {Catalog} catalog
 * @returns {{ nodes: FlowNode[], edges: FlowEdge[] }}
 */
export function fromPrompt(prompt, catalog) {
  /** @type {FlowEdge[]} */
  const edges = []
  for (const [target, { inputs }] of Object.entries(prompt)) {
    for (const [name, value] of Object.entries(inputs)) {
      if (Array.isArray(value) && typeof value[0] === 'string' && value[0] in prompt) {
        edges.push({ id: `${value[0]}:${value[1]}-${target}:${name}`, source: value[0], sourceHandle: `o${value[1]}`, target, targetHandle: `i:${name}` })
      }
    }
  }
  /** @type {FlowNode[]} */
  const nodes = Object.entries(prompt).map(([id, { class_type, inputs }]) => {
    const def = catalog[class_type]
    /** @type {Record<string, unknown>} */
    const values = def ? defaultValues(def) : {}
    for (const [name, value] of Object.entries(inputs)) if (!Array.isArray(value)) values[name] = unwrap(value)
    for (const { name, widget } of def?.inputs.filter(i => i.rows) ?? []) {
      const rows = Object.keys(inputs).flatMap(k => (k.startsWith(`${name}.`) ? [Number(k.split('.')[1]) + 1] : []))
      values[name] = String(Math.max(Number(widget?.default), ...rows))
    }
    return { id, type: class_type, position: { x: 0, y: 0 }, values }
  })
  return { nodes: layout(nodes, edges, catalog), edges }
}

/**
 * Põe os nós em colunas pela profundidade no grafo, empilhados sem sobrepor.
 * @param {FlowNode[]} nodes @param {FlowEdge[]} edges @param {Catalog} catalog
 * @returns {FlowNode[]}
 */
export function layout(nodes, edges, catalog) {
  /** @type {Map<string, number>} */
  const depth = new Map()
  /** @type {(id: string, seen?: Set<string>) => number} */
  const depthOf = (id, seen = new Set()) => {
    if (depth.has(id)) return /** @type {number} */ (depth.get(id))
    if (seen.has(id)) return 0 // ciclo: o motor recusa depois; aqui só evita laço infinito
    seen.add(id)
    /** @type {number[]} */
    const parents = edges.filter(e => e.target === id).map(e => depthOf(e.source, seen))
    /** @type {number} */
    const d = parents.length ? Math.max(...parents) + 1 : 0
    depth.set(id, d)
    return d
  }
  /** @type {Map<number, number>} */
  const rowY = new Map()
  return nodes.map(n => {
    const d = depthOf(n.id)
    const y = rowY.get(d) ?? 0
    rowY.set(d, y + nodeHeight(catalog[n.type]) + 32)
    return { ...n, position: { x: d * 340, y } }
  })
}


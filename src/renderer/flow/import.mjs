// @ts-check
// Abrir fluxos: formato do Frames, fluxo do editor do ComfyUI (.json, com subgrafos) e pedido de API do ComfyUI,
// inclusive embutidos numa imagem .png. Puro e sem Buffer, para rodar no navegador e nos testes.
import { activeInputs, defaultValues, fromPrompt, inputType, layout } from './graph.mjs'
import { lookOf } from './look.mjs'
import { onlySends, VALUES, wireEverywhere } from './everywhere.mjs'
import { IN, isEnd, OUT, unfold, withoutLoops, withSubs } from './subgraph.mjs'
import { untangle } from './untangle.mjs'
import { tr, trn } from '../../i18n.mjs'

/** @typedef {import('./graph.mjs').Catalog} Catalog */
/** @typedef {import('./graph.mjs').FlowNode} FlowNode */
/** @typedef {import('./graph.mjs').FlowEdge} FlowEdge */
/** @typedef {import('./subgraph.mjs').Sub} Sub */
/** Grupo: retângulo com nome e cor que junta nós (não vai ao motor). @typedef {{ id: string, title: string, color: string, x: number, y: number, w: number, h: number }} FlowGroup */
/** @typedef {{ nodes: FlowNode[], edges: FlowEdge[], groups: FlowGroup[], subs: Sub[], warnings: string[], kind: 'frames' | 'comfy' | 'comfy-api' }} Imported */

export const FRAMES_FORMAT = 'frames-flow'

/**
 * Conteúdo do arquivo de fluxo do Frames.
 * @param {string} name @param {FlowNode[]} nodes @param {FlowEdge[]} edges @param {FlowGroup[]} [groups] @param {Sub[]} [subs]
 */
export const toFramesFile = (name, nodes, edges, groups = [], subs = []) => ({ format: FRAMES_FORMAT, version: 1, name, nodes, edges, groups, ...(subs.length ? { subs } : {}) })

/** Grupos que vieram num arquivo: só os de forma válida. @param {unknown} list @returns {FlowGroup[]} */
const cleanGroups = list =>
  (Array.isArray(list) ? list : [])
    .filter(g => g && [g.x, g.y, g.w, g.h].every(n => Number.isFinite(n)))
    .map((g, i) => ({ id: String(g.id ?? `g${i}`), title: String(g.title ?? tr('Group')).replace(/ComfyUI/g, 'FramesUI'), color: /^#[0-9a-f]{3,8}$/i.test(g.color) ? g.color : '#8a8a94', x: g.x, y: g.y, w: g.w, h: g.h }))

/**
 * Textos guardados num PNG (blocos tEXt e iTXt sem compressão), por palavra-chave.
 * @param {Uint8Array} bytes
 * @returns {Record<string, string>}
 */
export function pngText(bytes) {
  /** @type {Record<string, string>} */
  const out = {}
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (bytes.length < 8 || sig.some((b, i) => bytes[i] !== b)) return out
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const latin1 = new TextDecoder('latin1')
  const utf8 = new TextDecoder('utf-8')
  let at = 8
  while (at + 12 <= bytes.length) {
    const size = view.getUint32(at)
    const type = latin1.decode(bytes.subarray(at + 4, at + 8))
    const data = bytes.subarray(at + 8, Math.min(at + 8 + size, bytes.length))
    if (type === 'tEXt' || type === 'iTXt') {
      const zero = data.indexOf(0)
      if (zero > 0) {
        const key = latin1.decode(data.subarray(0, zero))
        if (type === 'tEXt') out[key] = latin1.decode(data.subarray(zero + 1))
        else if (data[zero + 1] === 0) {
          // iTXt: palavra\0, compressão, método, idioma\0, palavra traduzida\0, texto UTF-8
          const lang = data.indexOf(0, zero + 3)
          const trans = lang < 0 ? -1 : data.indexOf(0, lang + 1)
          if (trans > 0) out[key] = utf8.decode(data.subarray(trans + 1))
        }
      }
    }
    if (type === 'IEND') break
    at += 12 + size
  }
  return out
}

/**
 * Lê o JSON de um arquivo de fluxo. Numa imagem, prefere o fluxo do editor e cai no pedido de API.
 * @param {string} name @param {Uint8Array} bytes
 * @returns {unknown}
 */
export function readFlowFile(name, bytes) {
  const inside = embedded(bytes)
  if (inside) return inside
  // Imagem, vídeo e som têm bytes zerados logo no começo; texto, nunca.
  if (bytes.subarray(0, 64).includes(0)) throw new Error(tr('"{0}" does not contain a workflow.', name))
  try {
    return JSON.parse(new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, ''))
  } catch {
    throw new Error(tr('"{0}" is not a valid workflow file.', name))
  }
}

/** Arquivo maior que isto não é lido atrás de um fluxo. */
const MAX_SEARCH = 300 * 2 ** 20
/**
 * O fluxo que o motor grava dentro do que gera: num PNG, nos textos dele; em WebP, MP4, WebM, MOV, FLAC e MP3, como um texto JSON inteiro
 * no meio dos dados, que é achado pela forma, sem precisar entender cada formato. O do editor vale mais que o pedido ao motor.
 * @param {Uint8Array} bytes @returns {any}
 */
export function embedded(bytes) {
  const { workflow, prompt } = pngText(bytes)
  for (const text of [workflow, prompt]) {
    try {
      const got = JSON.parse(text)
      if (got && typeof got === 'object') return got
    } catch {} // não tem, ou outro programa guardou ali um texto comum
  }
  if (bytes.length > MAX_SEARCH || !bytes.subarray(0, 64).includes(0)) return null
  let request = null
  for (let at = bytes.indexOf(0x7b); at >= 0; at = bytes.indexOf(0x7b, at + 1)) {
    const end = bytes[at + 1] === 0x22 ? closing(bytes, at) : 0
    if (!end) continue
    try {
      const got = JSON.parse(new TextDecoder().decode(bytes.subarray(at, end)))
      if (Array.isArray(got.nodes) && Array.isArray(got.links)) return got
      const parts = Object.values(got)
      if (parts.length && parts.every(n => typeof n?.class_type === 'string')) request ??= got
      at = end - 1
    } catch {} // parecia JSON e não era
  }
  return request
}

/** Onde fecha a chave aberta em `from`, ou 0. Byte de controle não existe em JSON: num trecho de imagem ou som, a busca para logo. @param {Uint8Array} b @param {number} from */
export function closing(b, from) {
  let depth = 0
  let quoted = false
  for (let i = from; i < b.length; i++) {
    const c = b[i]
    if (c < 0x20 && c !== 9 && c !== 10 && c !== 13) return 0
    if (quoted) {
      if (c === 0x5c) i++
      else if (c === 0x22) quoted = false
    } else if (c === 0x22) quoted = true
    else if (c === 0x7b) depth++
    else if (c === 0x7d && !--depth) return i + 1
  }
  return 0
}

/**
 * @typedef {{ id: string, origin_id: string, origin_slot: number, target_id: string, target_slot: number, type?: string }} Link
 * @typedef {{ id: string, type: string, title?: string, color?: string, flags?: { collapsed?: boolean }, pos?: any, size?: any, mode?: number, inputs?: { name: string, label?: string, localized_name?: string, type?: string, link?: unknown, widget?: unknown }[],
 *   outputs?: { name: string, label?: string, type?: string }[], widgets_values?: unknown, widgets_values_named?: unknown, properties?: any, overrides?: Record<string, unknown> }} UiNode
 */

/** @param {any[] | undefined} links @returns {Link[]} */
const normalizeLinks = links =>
  (links ?? []).map(l => {
    const [id, origin_id, origin_slot, target_id, target_slot, type] = Array.isArray(l) ? l : [l.id, l.origin_id, l.origin_slot, l.target_id, l.target_slot, l.type]
    return {
      id: String(id),
      // -10 e -20 são a entrada e a saída de um subgrafo.
      origin_id: origin_id === -10 ? IN : String(origin_id),
      origin_slot: Number(origin_slot),
      target_id: target_id === -20 ? OUT : String(target_id),
      target_slot: Number(target_slot),
      type,
    }
  })

/**
 * Uma porta de subgrafo lida do arquivo: `raw` é o nome de lá, que pode se repetir; `made`, a que nasceu de um campo promovido.
 * @typedef {{ name: string, raw: string, type: string, label?: string, made?: boolean }} FilePort
 */
/** @param {any[] | undefined} list @returns {FilePort[]} */
function portsOf(list) {
  const used = new Set()
  return (list ?? []).map((p, k) => {
    const raw = String(p?.name ?? '')
    const base = raw || `port_${k + 1}`
    let name = base
    for (let n = 2; used.has(name); n++) name = `${base}_${n}`
    used.add(name)
    const label = typeof p?.label === 'string' && p.label && p.label !== raw ? p.label.slice(0, 60).replace(/ComfyUI/g, 'FramesUI') : ''
    return { name, raw, type: String(p?.type ?? '*'), ...(label ? { label } : {}) }
  })
}

const POWER = 'Power Lora Loader (rgthree)'

/**
 * Um subgrafo próprio para cada nó que promove linhas do Power Lora Loader e o divide com outros: as linhas viram nós de dentro
 * (`powerLoras`), e com um só para todos valeriam as do último.
 * @param {any} workflow @param {Map<string, any>} defs
 */
function ownLoras(workflow, defs) {
  /** @type {{ graph: any, inside: string[] }[]} */
  const list = [{ graph: workflow, inside: [] }, ...[...defs].map(([id, graph]) => ({ graph, inside: [id] }))]
  /** @type {Map<string, number>} */
  const uses = new Map()
  const count = (/** @type {any} */ graph) => graph.nodes.forEach((/** @type {any} */ n) => uses.set(n.type, (uses.get(n.type) ?? 0) + 1))
  list.forEach(l => count(l.graph))
  // A lista cresce: a cópia também pode ter um destes dentro.
  for (const { graph, inside } of list)
    for (const host of graph.nodes) {
      const def = defs.get(host.type)
      const proxy = host.properties?.proxyWidgets
      // Dentro de si mesmo (arquivo estragado) a cópia nunca acabaria.
      if (!def || !Array.isArray(proxy) || inside.includes(host.type) || (uses.get(host.type) ?? 0) < 2) continue
      if (!proxy.some(p => Array.isArray(p) && def.nodes.some((/** @type {any} */ n) => n.id === String(p[0]) && n.type === POWER))) continue
      const copy = { ...structuredClone(def), id: crypto.randomUUID() }
      // O que se contém passa a conter a cópia, e sai em `withoutLoops` como sairia do original.
      for (const n of copy.nodes) if (n.type === host.type) n.type = copy.id
      uses.set(host.type, (uses.get(host.type) ?? 0) - 1)
      count(copy)
      list.push({ graph: copy, inside: [...inside, host.type, copy.id] })
      defs.set(copy.id, copy)
      host.type = copy.id
    }
}

/**
 * Acerta os subgrafos de um fluxo antes de ler os nós (muda o que recebe): as portas ganham nomes únicos, cada nó de subgrafo passa a
 * usar esses nomes e guarda em `overrides` os valores dele, e o campo promovido do jeito antigo (`proxyWidgets`) vira uma entrada, como
 * o ComfyUI de hoje faz ao abrir.
 * @param {any} workflow @param {Map<string, any>} defs @param {Catalog} catalog
 */
function settleSubgraphs(workflow, defs, catalog) {
  for (const g of [workflow, ...defs.values()]) {
    g.nodes = (g.nodes ?? []).map((/** @type {any} */ n) => ({ ...n, id: String(n.id) }))
    // Sobra de ligação refeita: quando outra chega à mesma entrada, vale a que o nó diz ter.
    const links = normalizeLinks(g.links)
    const taken = new Map(g.nodes.flatMap((/** @type {any} */ n) => (n.inputs ?? []).map((/** @type {any} */ i, /** @type {number} */ k) => [`${n.id}:${k}`, String(i?.link)])))
    const ids = new Set(links.map(l => l.id))
    g.links = links.filter(l => {
      const own = taken.get(`${l.target_id}:${l.target_slot}`)
      return !own || own === l.id || !ids.has(own)
    })
  }
  ownLoras(workflow, defs)
  for (const d of defs.values()) Object.assign(d, { inputs: portsOf(d.inputs), outputs: portsOf(d.outputs) })

  /** A entrada do subgrafo que alimenta este campo de um nó de dentro; se ninguém alimenta, uma nova. @param {any} def @param {string} id @param {string} field */
  const portOf = (def, id, field) => {
    const known = (/** @type {FilePort[]} */ list) => list.find(p => p.raw === field || p.name === field) ?? list.find(p => p.label === field)
    if (id === '-1') return known(def.inputs)?.name
    const node = def.nodes.find((/** @type {any} */ n) => n.id === id)
    // "$$…" e a prévia de vídeo não são campos: são a imagem do nó de dentro, que aqui já aparece no de fora. O "controle após gerar" é o
    // dado da seed.
    if (!node || /^\$\$|^video-preview$|^control_(after|before)_generate$/.test(field)) return
    const inner = defs.get(node.type) && known(defs.get(node.type).inputs)
    const name = defs.has(node.type) ? inner?.name : field
    if (!name) return
    // O valor de um PrimitiveNode é o dos campos que ele alimenta.
    /** @type {{ target_id: string, target_slot: number }[]} */
    let to = def.links.filter((/** @type {Link} */ l) => l.origin_id === id && l.target_id !== OUT)
    if (node.type !== 'PrimitiveNode') {
      node.inputs ??= []
      let at = node.inputs.findIndex((/** @type {any} */ i) => i.name === name)
      // Sem `widget`: a lista de campos do arquivo é que diz de quem é cada valor (`namesOf`).
      if (at < 0) at = node.inputs.push({ name }) - 1
      const link = def.links.find((/** @type {Link} */ l) => l.target_id === id && l.target_slot === at)
      if (link) return link.origin_id === IN ? def.inputs[link.origin_slot]?.name : undefined
      to = [{ target_id: id, target_slot: at }]
    }
    if (!to.length) return
    const input = catalog[node.type] && activeInputs(catalog[node.type].inputs, {}).find(i => i.name === name)
    const k = def.inputs.length
    def.inputs = portsOf([...def.inputs, { name: field, type: inner?.type ?? (input && inputType(input)) ?? '*' }]).map((p, n) => (n < k ? def.inputs[n] : { ...p, made: true }))
    for (const t of to) def.links.push({ id: `p${k}-${t.target_id}-${t.target_slot}`, origin_id: IN, origin_slot: k, target_id: t.target_id, target_slot: t.target_slot })
    return def.inputs[k].name
  }

  /** De que porta é cada uma que o nó mostra: pelo nome, e pela posição só quando ele mostra todas. @param {any[] | undefined} shown @param {FilePort[]} ports */
  const match = (shown, ports) => {
    const free = [...ports]
    return (shown ?? ports).map((s, k) => {
      const at = free.findIndex(p => p.raw === s.name)
      return at >= 0 ? free.splice(at, 1)[0].name : shown?.length === ports.length ? ports[k].name : ''
    })
  }
  const seen = new Set()
  /** @param {any} graph */
  const visit = graph => {
    for (const host of graph.nodes) {
      const def = defs.get(host.type)
      if (!def) continue
      if (!seen.has(def)) seen.add(def), visit(def)
      const own = def.inputs.filter((/** @type {FilePort} */ p) => !p.made)
      host.inputs = match(host.inputs, own).map((name, k) => ({ ...host.inputs?.[k], name }))
      const outs = match(host.outputs, def.outputs).map(name => def.outputs.findIndex((/** @type {FilePort} */ p) => p.name === name))
      for (const l of graph.links) if (l.origin_id === host.id && outs[l.origin_slot] >= 0) l.origin_slot = outs[l.origin_slot]
      host.outputs = def.outputs

      // O valor que está no nó vence o de dentro.
      const wv = Array.isArray(host.widgets_values) ? host.widgets_values : []
      /** @type {[string | undefined, unknown][]} */
      const values = []
      const proxy = host.properties?.proxyWidgets
      const named = host.widgets_values_named
      if (Array.isArray(proxy)) {
        for (const [i, entry] of proxy.entries()) {
          if (!Array.isArray(entry)) continue
          const [id, field] = entry.map(String)
          const loader = def.nodes.find((/** @type {any} */ n) => n.id === id && n.type === POWER)
          // As linhas dela viram outros nós (`powerLoras`): o valor já entra no de dentro.
          if (loader) loader.overrides = { ...loader.overrides, ...(wv[i] == null ? {} : { [field]: wv[i] }) }
          else values.push([portOf(def, id, field), wv[i]])
        }
      } else if (named && typeof named === 'object') {
        // Dos nomes sai só a ordem, como em `namesOf`.
        const keys = Object.keys(named)
        for (const p of own) if (Object.hasOwn(named, p.raw)) values.push([p.name, wv.length === keys.length ? wv[keys.indexOf(p.raw)] : named[p.raw]])
      } else {
        const fields = own.filter((/** @type {FilePort} */ _, /** @type {number} */ k) => {
          const l = def.links.find((/** @type {Link} */ l) => l.origin_id === IN && l.origin_slot === k)
          return !!def.nodes.find((/** @type {any} */ n) => n.id === l?.target_id)?.inputs?.[l.target_slot]?.widget
        })
        if (fields.length === wv.length) fields.forEach((/** @type {FilePort} */ p, /** @type {number} */ k) => values.push([p.name, wv[k]]))
      }
      host.overrides = Object.fromEntries(values.filter(([name, v]) => name && v != null))
    }
  }
  visit(workflow)
}

/** Botões da rgthree que só existem na tela: ligam e desligam outros nós, e o estado já está salvo em cada um deles. */
const CONTROLS = /^(Fast (Groups )?(Muter|Bypasser)|Fast Actions Button|Mute \/ Bypass (Relay|Repeater)|Random Unmuter|Node Collector|Bookmark|Label) \(rgthree\)$/

/**
 * O Power Lora Loader da rgthree vira os carregadores de LoRA do motor, em fila: a LoRA desligada fica pulada. Como lá, sem CLIP
 * ligado só o modelo muda, sem modelo ligado nenhuma entra, e o nome do arquivo vale também sem a pasta.
 * @param {UiNode} node @param {Link[]} links @param {Catalog} catalog @returns {{ nodes: UiNode[], links: Link[] }}
 */
function powerLoras(node, links, catalog) {
  /** @param {string} name */
  const into = name => links.find(l => l.target_id === node.id && node.inputs?.[l.target_slot]?.name === name)
  const model = into('model')
  const clip = into('clip')
  const rest = links.filter(l => l.target_id !== node.id && l.origin_id !== node.id)
  const outs = links.filter(l => l.origin_id === node.id)
  const type = clip ? 'LoraLoader' : 'LoraLoaderModelOnly'
  const files = catalog[type]?.inputs.find(i => i.name === 'lora_name')?.widget?.options ?? []
  const bare = (/** @type {string} */ f) => (f.split(/[\\/]/).pop() ?? f).replace(/\.[^.]+$/, '')
  const rows = Object.values(node.widgets_values ?? {})
    .filter(v => v && typeof v === 'object' && 'lora' in v)
    .map((v, k) => /** @type {any} */ ({ ...v, .../** @type {any} */ (node.overrides?.[`lora_${k + 1}`]) }))
    .filter(v => typeof v.lora === 'string' && v.lora && v.lora !== 'None')
  const nodes = !model ? [] : rows.map((v, k) => {
    const file = files.includes(v.lora) ? v.lora : files.find(f => bare(f) === bare(v.lora)) ?? v.lora
    const strength = Number(v.strength ?? 1)
    return /** @type {UiNode} */ ({
      id: k ? `${node.id}~${k + 1}` : node.id,
      type,
      title: bare(v.lora),
      color: node.color,
      // Recolhidas, uma debaixo da outra: cabem no lugar do nó de antes.
      flags: { collapsed: rows.length > 1 },
      pos: [Number(node.pos?.[0]) || 0, (Number(node.pos?.[1]) || 0) + k * 48],
      mode: node.mode === 2 || node.mode === 4 ? node.mode : v.on ? 0 : 4,
      inputs: [{ name: 'model' }, { name: 'clip' }],
      widgets_values: [file, strength, ...(clip ? [Number(v.strengthTwo ?? strength)] : [])],
    })
  })
  const last = nodes[nodes.length - 1]?.id
  const source = [model, clip]
  return {
    nodes,
    links: [
      ...rest,
      ...nodes.flatMap((n, k) => source.flatMap((src, slot) => (src ? [k ? { ...src, id: `${src.id}~${k + 1}`, origin_id: nodes[k - 1].id, origin_slot: slot, target_id: n.id, target_slot: slot } : { ...src, target_id: n.id, target_slot: slot }] : []))),
      // Sem nenhuma LoRA para aplicar, o que entra passa direto.
      ...outs.flatMap(o => { const src = source[o.origin_slot]; return !src ? [] : [last ? { ...o, origin_id: last } : { ...o, origin_id: src.origin_id, origin_slot: src.origin_slot }] }),
    ],
  }
}

/** Os números da mxToolkit: a ordem em que o arquivo guarda os campos e, por saída, o inteiro, o decimal e a chave que diz qual vale. */
const MX = /** @type {Record<string, { fields: string[], outs: string[][] }>} */ ({
  mxSeed: { fields: ['X'], outs: [['X']] },
  mxSlider: { fields: ['Xi', 'Xf', 'isfloatX'], outs: [['Xi', 'Xf', 'isfloatX']] },
  mxSlider2D: { fields: ['Xi', 'Xf', 'Yi', 'Yf', 'isfloatX', 'isfloatY'], outs: [['Xi', 'Xf', 'isfloatX'], ['Yi', 'Yf', 'isfloatY']] },
})

/**
 * Seed e sliders da mxToolkit viram números do motor, um para cada saída. A seed dela só muda no clique: fica fixa.
 * @param {UiNode} node @param {Link[]} links @returns {{ nodes: UiNode[], links: Link[] }}
 */
function mxNumbers(node, links) {
  const { fields, outs } = MX[node.type]
  const read = (/** @type {string} */ f) => Number(node.overrides?.[f] ?? /** @type {any} */ (node.widgets_values)?.[fields.indexOf(f)]) || 0
  const used = outs.map(([int, float, isFloat]) => (isFloat && read(isFloat) > 0 ? float : int))
  const title = node.title && node.title !== node.type ? node.title : node.type === 'mxSeed' ? 'Seed' : ''
  const nodes = used.map((field, k) => {
    const float = field === outs[k][1]
    return /** @type {UiNode} */ ({
      ...node,
      id: k ? `${node.id}~${k + 1}` : node.id,
      type: float ? 'PrimitiveFloat' : 'PrimitiveInt',
      title: outs.length < 2 ? title || undefined : title ? `${title} (${'XY'[k]})` : 'XY'[k],
      pos: [Number(node.pos?.[0]) || 0, (Number(node.pos?.[1]) || 0) + k * 150],
      inputs: [{ name: 'value' }],
      overrides: undefined,
      widgets_values: float ? [read(field)] : [read(field), 'fixed'],
    })
  })
  return {
    nodes,
    links: links.flatMap(l => {
      if (l.origin_id === node.id) return nodes[l.origin_slot] ? [{ ...l, origin_id: nodes[l.origin_slot].id, origin_slot: 0 }] : []
      if (l.target_id !== node.id) return [l]
      const k = used.indexOf(node.inputs?.[l.target_slot]?.name ?? '')
      return k < 0 ? [] : [{ ...l, target_id: nodes[k].id, target_slot: 0 }]
    }),
  }
}

/**
 * Remove o que o editor do Frames não tem como nó, refazendo as ligações em volta. Notas, reroutes e nós pulados ou
 * silenciados ficam como estão (o editor mostra; `runnable` resolve ao rodar).
 * @param {UiNode[]} nodes @param {Link[]} links @param {Catalog} catalog @param {{ notes: number, controls: number, stops: number }} left quantos ficaram de fora
 */
function simplify(nodes, links, catalog, left) {
  // Os PrimitiveNode primeiro: o valor deles precisa estar no nó de destino antes de ele virar outro.
  // O Combo Clone da Use Everywhere é a mesma coisa para um campo de lista.
  const spreads = (/** @type {UiNode} */ n) => n.type === 'PrimitiveNode' || (n.type === 'Combo Clone' && !links.some(l => l.target_id === n.id))
  for (const node of [...nodes].sort((a, b) => Number(spreads(b)) - Number(spreads(a)))) {
    const drop = () => {
      nodes = nodes.filter(n => n !== node)
      links = links.filter(l => l.origin_id !== node.id && l.target_id !== node.id)
    }
    const outs = links.filter(l => l.origin_id === node.id)
    if (spreads(node)) {
      // Valor que o editor do ComfyUI espalha em campos de outros nós.
      const value = Array.isArray(node.widgets_values) ? node.widgets_values[0] : undefined
      for (const o of outs) {
        const target = nodes.find(n => n.id === o.target_id)
        const name = target?.inputs?.[o.target_slot]?.name
        if (target && name) target.overrides = { ...target.overrides, [name]: value }
      }
      drop()
    } else if (!(node.type in catalog) && /Note$/.test(node.type)) {
      left.notes++
      drop()
    } else if (node.type === 'Reroute (rgthree)' || node.type === 'mxReroute') {
      node.type = 'Reroute'
    } else if (node.type === 'mxStop') {
      // Lá ele para a execução até a pessoa mandar continuar; pulado, só passa.
      if (node.mode !== 4) left.stops++
      node.type = 'Reroute'
    } else if (Object.hasOwn(MX, node.type) && 'PrimitiveInt' in catalog && 'PrimitiveFloat' in catalog) {
      const made = mxNumbers(node, links)
      nodes = nodes.flatMap(n => (n === node ? made.nodes : [n]))
      links = made.links
    } else if (Object.hasOwn(VALUES, node.type) && VALUES[node.type].type in catalog) {
      const { type, field, title } = VALUES[node.type]
      if (!node.title || node.title === node.type) node.title = title
      const { [field]: value, ...overrides } = node.overrides ?? {}
      Object.assign(node, { type, overrides: value === undefined ? overrides : { ...overrides, value }, inputs: node.inputs?.map(i => (i.name === field ? { ...i, name: 'value' } : i)) })
    } else if (node.type === 'Seed (rgthree)' && 'PrimitiveInt' in catalog) {
      // -1 é "sorteie a cada execução"; -2 e -3 (somar e tirar 1 da última) também mudam a cada vez, e a última não vem no arquivo.
      const seed = Number(node.overrides?.seed ?? /** @type {any} */ (node.widgets_values)?.[0] ?? 0) || 0
      const draw = seed < 0 && seed >= -3
      const { seed: _, ...overrides } = node.overrides ?? {}
      Object.assign(node, { type: 'PrimitiveInt', overrides, widgets_values: [draw ? 0 : seed, draw ? 'randomize' : 'fixed'], inputs: node.inputs?.map(i => (i.name === 'seed' ? { ...i, name: 'value' } : i)) })
      if (!node.title || node.title === 'Seed (rgthree)') node.title = 'Seed'
    } else if (node.type === 'Power Lora Loader (rgthree)' && 'LoraLoader' in catalog) {
      const made = powerLoras(node, links, catalog)
      nodes = nodes.flatMap(n => (n === node ? made.nodes : [n]))
      links = made.links
    } else if (CONTROLS.test(node.type)) {
      left.controls++
      drop()
    }
  }
  return { nodes, links }
}

const CONTROL = 'control_after_generate'
const CONTROL_WORDS = ['fixed', 'increment', 'decrement', 'randomize']

/**
 * De que campo é cada valor de widgets_values, quando o arquivo diz: a lista só tem a ordem, e a extensão pode ter mudado os campos desde
 * que o fluxo foi salvo. Do arquivo com nomes sai só a ordem: ferramenta que troca um valor costuma trocar só o da lista.
 * @param {UiNode} n @returns {string[] | undefined}
 */
function namesOf({ widgets_values: wv, widgets_values_named: named, inputs }) {
  if (!Array.isArray(wv)) return
  const keys = named && typeof named === 'object' ? Object.keys(named) : []
  if (keys.length && keys.length === wv.length) return keys
  // Sem os nomes, as entradas do nó, que nos arquivos de antes disso já listam todos os campos. Só quando a conta fecha: nos mais antigos
  // aparecem só alguns, e a lista fora de ordem (o campo revelado antes do combo dele) não serve.
  const fields = (inputs ?? []).filter(i => i.widget).map(i => i.name)
  let extra = wv.length - fields.length
  /** @type {string[]} */
  const names = []
  for (const f of fields) {
    if (fields.indexOf(f.slice(0, f.lastIndexOf('.'))) > fields.indexOf(f)) return
    names.push(f)
    if (extra > 0 && /(^|[._])seed$/.test(f) && CONTROL_WORDS.includes(wv[names.length])) {
      names.push(CONTROL)
      extra--
    }
  }
  return fields.length && !extra ? names : undefined
}

/** Todos os campos que um nó pode ter, com os de cada opção. @param {import('./graph.mjs').InputDef[]} inputs @returns {string[]} */
const fieldNames = inputs => inputs.flatMap(i => [i.name, ...Object.values(i.dynamic ?? {}).flatMap(fieldNames)])

/**
 * Os campos de um nó a partir do que o ComfyUI guarda (widgets_values), e as seeds que ele sorteia a cada execução.
 * @param {import('./graph.mjs').NodeDef} def @param {unknown} wv @param {string[]} [names] de quem é cada valor (`namesOf`)
 * @returns {{ values: Record<string, unknown>, random: string[], step: Record<string, 1 | -1> }}
 */
function readWidgets(def, wv, names) {
  const values = defaultValues(def)
  /** @type {string[]} */
  const random = []
  /** @type {Record<string, 1 | -1>} */
  const step = {}
  if (Array.isArray(wv) && def.inputs[0]?.own) {
    // A escolha, a posição dela (que o app calcula, e a primeira versão do nó não guardava) e as opções, uma por campo.
    if (wv.length) values[def.inputs[0].name] = wv[0]
    wv.slice(typeof wv[1] === 'number' ? 2 : 1).forEach((v, k) => v && (values[`option${k + 1}`] = String(v)))
  } else if (Array.isArray(wv)) {
    // Na ordem dos campos, entrando nos campos revelados por cada combo dinâmico logo depois dele.
    // Depois de uma seed vem o "controle após gerar" ("randomize"), que não vai ao motor.
    // Com os nomes, cada campo pega o valor dele. O que não está no arquivo pega o da vez se ninguém mais é dono (campo que mudou de nome);
    // senão é campo novo, e fica no padrão.
    const known = names && new Set(fieldNames(def.inputs))
    const taken = (/** @type {number} */ k) => !!names && (known?.has(names[k]) || names[k].includes(CONTROL))
    // Fluxo salvo sem esse valor depois da seed (pelo FramesUI de antes ou por outra ferramenta): o que vem ali já é do campo seguinte.
    // No começo do ComfyUI ele era sim ou não: vale quando o campo seguinte não é desse tipo.
    const control = (/** @type {number} */ k, /** @type {import('./graph.mjs').InputDef | undefined} */ next) =>
      !(names && known?.has(names[k])) && (CONTROL_WORDS.includes(wv[k]) || (typeof wv[k] === 'boolean' && next?.widget?.kind !== 'bool'))
    let i = 0
    /** @param {import('./graph.mjs').InputDef[]} list */
    const walk = list => {
      for (const [n, input] of list.entries()) {
        const at = names?.indexOf(input.name) ?? -1
        if (input.widget && (at >= 0 || (i < wv.length && !taken(i)))) {
          if (at >= 0) i = at
          values[input.name] = wv[i++]
          if (input.widget.control && control(i, list.slice(n + 1).find(f => f.widget))) {
            const after = wv[i++]
            if (['randomize', 'increment', 'decrement'].includes(after)) random.push(input.name)
            if (after === 'increment' || after === 'decrement') step[input.name] = after === 'increment' ? 1 : -1
          }
        }
        if (input.dynamic) walk(input.dynamic[String(values[input.name] ?? input.widget?.default)] ?? [])
      }
    }
    walk(def.inputs)
  } else if (wv && typeof wv === 'object') Object.assign(values, wv)
  return { values, random, step }
}

/** @param {Record<string, unknown>} values */
function cleanPrefix(values) {
  // Sem subpasta nem o nome do motor nos arquivos gerados ("video/ComfyUI"): a tela e o histórico leem direto da pasta de
  // saída. Prompts e nomes de modelo ficam como estão.
  if (typeof values.filename_prefix === 'string') values.filename_prefix = (values.filename_prefix.split(/[\\/]/).pop() || 'Frames').replace(/ComfyUI/g, 'Frames')
  return values
}

/**
 * O nó que faltava quando o fluxo foi aberto e que o motor agora tem (a extensão foi instalada): os valores guardados do arquivo
 * entram nos campos. @param {FlowNode} n @param {Catalog} catalog @returns {FlowNode}
 */
export function revive(n, catalog) {
  const def = catalog[n.type]
  if (!def || !n.io) return n
  const { io, ...rest } = n
  const { values, random, step } = readWidgets(def, io.widgets, io.names)
  return { ...rest, values: cleanPrefix({ ...values, ...n.values }), ...lookOf({ ...n, random, step }) }
}

/** O subgrafo de onde um nó veio (`flatten` põe o caminho dele no id: "12:7"), ou vazio. @param {string} id */
const scopeOf = id => id.slice(0, id.lastIndexOf(':') + 1)

/**
 * Acerta os Set e Get de um fluxo aberto. O nome de um Set só é único dentro do subgrafo dele, e aqui tudo fica num plano só: o repetido ganha
 * um número, e cada Get segue o Set que lia (o do próprio subgrafo, senão o do mais perto entre os de fora). A entrada do Set se chama
 * `value`; num arquivo de antes de o editor ter o Set, ela tinha o nome do tipo.
 * @param {FlowNode[]} nodes @param {FlowEdge[]} edges @returns {{ nodes: FlowNode[], edges: FlowEdge[] }}
 */
export function settleNames(nodes, edges) {
  const sets = nodes.filter(n => n.type === 'SetNode')
  if (!sets.length) return { nodes, edges }
  const used = new Set(sets.map(n => n.values.name))
  const seen = new Set()
  /** @type {Map<string, unknown>} */
  const names = new Map()
  for (const { id, values } of sets) {
    let name = values.name
    if (name && seen.has(name)) for (let k = 2; used.has(name); k++) name = `${values.name} ${k}`
    seen.add(name)
    used.add(name)
    names.set(id, name)
  }
  for (const g of nodes.filter(n => n.type === 'GetNode' && n.values.name)) {
    // Primeiro os que o cercam, do mais perto ao mais longe; sem nenhum, o que está mais para dentro do mesmo subgrafo que ele.
    const near = (/** @type {FlowNode} */ n) => {
      const own = scopeOf(n.id)
      if (g.id.startsWith(own)) return own.length
      let shared = scopeOf(g.id)
      while (!own.startsWith(shared)) shared = scopeOf(shared.slice(0, -1))
      return shared.length - 1e6
    }
    const set = sets.filter(n => n.values.name === g.values.name).sort((a, b) => near(b) - near(a))[0]
    if (set) names.set(g.id, names.get(set.id))
  }
  return {
    nodes: nodes.map(n => (names.has(n.id) && names.get(n.id) !== n.values.name ? { ...n, values: { ...n.values, name: names.get(n.id) } } : n)),
    edges: edges.map(e => (e.targetHandle !== 'i:value' && names.has(e.target) ? { ...e, targetHandle: 'i:value' } : e)),
  }
}

/** @param {any[] | undefined} groups @returns {FlowGroup[]} */
const comfyGroups = groups =>
  cleanGroups(
    (Array.isArray(groups) ? groups : []).map(g => {
      const [x, y, w, h] = Array.isArray(g?.bounding) ? g.bounding.map(Number) : []
      return { id: `g${g?.id ?? ''}`, title: g?.title, color: g?.color, x, y, w, h }
    }),
  ).map((g, i) => ({ ...g, id: `g${i}` }))

/** Onde ficam as bordas de um subgrafo: no lugar que o arquivo diz ou, sem ele, dos dois lados dos nós. @param {any} def @param {FlowNode[]} nodes @returns {FlowNode[]} */
export function endsOf(def, nodes) {
  const xs = nodes.map(n => n.position.x)
  const y = nodes.length ? Math.min(...nodes.map(n => n.position.y)) : 0
  const at = (/** @type {any} */ box, /** @type {number} */ x) => (Array.isArray(box) && Number.isFinite(box[0]) && Number.isFinite(box[1]) ? { x: box[0], y: box[1] } : { x, y })
  // A borda aqui é larga como um nó: a da entrada anda para a esquerda, para não ficar em cima do primeiro.
  const left = nodes.length ? Math.min(...xs) - 360 : 0
  const from = at(def.inputNode?.bounding, left)
  return [
    { id: IN, type: IN, position: { x: Math.min(from.x, left), y: from.y }, values: {} },
    { id: OUT, type: OUT, position: at(def.outputNode?.bounding, nodes.length ? Math.max(...xs) + 360 : 720), values: {} },
  ]
}

/**
 * Abre espaço onde os nós daqui, maiores que os de lá, ficariam um em cima do outro: no plano de fora e em cada subgrafo.
 * @param {Pick<import('./subgraph.mjs').Flow, 'nodes' | 'edges' | 'groups' | 'subs'>} flow @param {any} workflow @param {Map<string, any>} defs @param {Catalog} catalog
 */
function spread(flow, workflow, defs, catalog) {
  /** @param {{ nodes: FlowNode[], groups: FlowGroup[] }} plane @param {any} graph @param {Catalog} known */
  const lay = (plane, graph, known) => {
    const file = new Map((graph?.nodes ?? []).map((/** @type {any} */ n) => [String(n.id), n]))
    // O tamanho de lá não conta o título, que fica acima da posição. Recolhido, só o título aparece.
    const size = (/** @type {FlowNode} */ n) => {
      const end = n.type === IN ? graph?.inputNode : n.type === OUT ? graph?.outputNode : null
      const [w, h] = (end ? [end.bounding?.[2], end.bounding?.[3]] : [file.get(n.id)?.size?.[0], file.get(n.id)?.size?.[1]]).map(Number)
      return !(w > 0 && h > 0) ? null : n.collapsed ? { w: Math.min(w, 160), h: 1 } : { w, h }
    }
    return untangle(plane.nodes, plane.groups, size, n => known[n.type])
  }
  return { ...flow, ...lay(flow, workflow, withSubs(catalog, flow.subs)), subs: flow.subs.map(s => ({ ...s, ...lay(s, defs.get(s.id), withSubs(catalog, flow.subs, s)) })) }
}

/** A seed marcada para mudar a cada execução passa do campo de dentro para o nó do subgrafo, que é quem manda no valor. @param {import('./subgraph.mjs').Flow} flow */
function raiseRandom({ nodes, subs }) {
  // As de dentro primeiro. A lista do arquivo não tem ordem: repete até nada mais subir.
  for (let moved = true; moved; ) {
    moved = false
    for (const s of subs)
      for (const e of s.edges) {
        const n = e.source === IN ? s.nodes.find(n => n.id === e.target) : undefined
        const field = e.targetHandle.slice(2)
        if (!n?.random?.includes(field)) continue
        moved = true
        const { [field]: by, ...step } = n.step ?? {}
        Object.assign(n, { random: n.random.filter(r => r !== field), step })
        const port = s.inputs[Number(e.sourceHandle.slice(1))].name
        for (const host of [nodes, ...subs.map(o => o.nodes)].flat()) if (host.type === s.id) Object.assign(host, { random: [...new Set([...(host.random ?? []), port])] }, by ? { step: { ...host.step, [port]: by } } : {})
      }
  }
  for (const n of [nodes, ...subs.map(s => s.nodes)].flat()) {
    if (!n.random?.length) delete n.random
    if (!Object.keys(n.step ?? {}).length) delete n.step
  }
}

/**
 * Converte um fluxo do editor do ComfyUI (o .json que ele salva) no grafo do Frames, com os subgrafos dobrados.
 * @param {any} file @param {Catalog} catalog
 * @returns {Imported}
 */
export function fromWorkflow(file, catalog) {
  const workflow = structuredClone(file)
  /** @type {Map<string, any>} */
  const defs = new Map((workflow.definitions?.subgraphs ?? []).map((/** @type {any} */ s) => [s.id, s]))
  settleSubgraphs(workflow, defs, catalog)
  const left = { notes: 0, controls: 0, stops: 0 }
  const missing = new Set()
  let lost = 0

  /** Um plano do fluxo (o de fora ou o de dentro de um subgrafo). @param {any} graph @returns {{ nodes: FlowNode[], edges: FlowEdge[], groups: FlowGroup[] }} */
  const read = graph => {
    // Cada transmissão só alcança o subgrafo em que está.
    const wired = wireEverywhere(graph, graph.nodes, graph.links, catalog)
    const { nodes: ui, links } = simplify(wired.nodes, wired.links, catalog, left)
    /** @type {FlowNode[]} */
    const nodes = ui.map(n => {
      const sub = defs.get(n.type)
      const def = sub ? undefined : catalog[n.type]
      if (!def && !sub) missing.add(n.type)
      const names = namesOf(n)
      const { values, random, step } = def ? readWidgets(def, n.widgets_values, names) : { values: {}, random: [], step: {} }
      Object.assign(values, n.overrides)
      cleanPrefix(values)
      const pos = Array.isArray(n.pos) ? n.pos : n.pos ? [n.pos[0], n.pos[1]] : [0, 0]
      // O nome só quando a pessoa trocou: o padrão aparece traduzido.
      const plain = n.type === 'Reroute' || (!!def?.virtual && !def.outputs.length)
      const named = typeof n.title === 'string' && n.title !== n.type && n.title !== (sub?.name ?? def?.title) && !plain ? n.title.replace(/ComfyUI/g, 'FramesUI') : undefined
      const look = lookOf({ title: named, color: n.color, collapsed: !!n.flags?.collapsed && !plain, random, step })
      // Lá também: Set pulado ou silenciado e Get pulado entregam o valor do mesmo jeito.
      const mode = (n.mode === 2 && n.type !== 'SetNode') || (n.mode === 4 && n.type !== 'SetNode' && n.type !== 'GetNode') ? { mode: n.mode } : {}
      // Nó que o motor não tem: guarda o que o arquivo diz dele (`io` em graph.mjs).
      const ins = (n.inputs ?? []).filter(i => i.name)
      const io = def || sub ? {} : { io: { inputs: Object.fromEntries(ins.map(i => [i.name, String(i.type ?? '*')])), outputs: (n.outputs ?? []).map(o => String(o.type ?? '*')), fields: ins.filter(i => i.widget).map(i => i.name), widgets: n.widgets_values, ...(names ? { names } : {}), properties: n.properties } }
      return { id: n.id, type: n.type, position: { x: Number(pos[0]) || 0, y: Number(pos[1]) || 0 }, values, ...mode, ...io, ...look }
    })

    const byId = new Map(ui.map(n => [n.id, n]))
    /** @type {FlowEdge[]} */
    const edges = []
    for (const l of links) {
      // A entrada do reroute não tem nome no ComfyUI, e a do Set tem o nome do tipo.
      const target = byId.get(l.target_id)
      const name = l.target_id === OUT ? graph.outputs?.[l.target_slot]?.name : target?.type === 'Reroute' ? 'in' : target?.type === 'SetNode' ? 'value' : target?.inputs?.[l.target_slot]?.name
      if (!name || !(byId.has(l.origin_id) || (l.origin_id === IN && graph.inputs?.[l.origin_slot]))) {
        lost++
        continue
      }
      edges.push({ id: `${l.origin_id}:${l.origin_slot}-${l.target_id}:${name}`, source: l.origin_id, sourceHandle: `o${l.origin_slot}`, target: l.target_id, targetHandle: `i:${name}` })
    }
    return { ...settleNames(nodes, edges), groups: comfyGroups(graph.groups) }
  }

  const root = read(workflow)
  /** @type {Sub[]} */
  const subs = [...defs.values()].map(d => {
    const { nodes, edges, groups } = read(d)
    const ports = (/** @type {FilePort[]} */ list) => list.map(({ name, type, label }) => ({ name, type, ...(label ? { label } : {}) }))
    return { id: String(d.id), name: String(d.name ?? tr('Subgraph')).slice(0, 60).replace(/ComfyUI/g, 'FramesUI'), inputs: ports(d.inputs), outputs: ports(d.outputs), nodes: [...endsOf(d, nodes), ...nodes], edges, groups }
  })
  const flow = withoutLoops({ ...root, subs })
  raiseRandom(flow)

  /** @type {string[]} */
  const warnings = []
  if (flow.nodes.length < root.nodes.length || flow.subs.some((s, i) => s !== subs[i])) warnings.push(tr('A subgraph that contained itself was left out.'))
  if (left.controls) warnings.push(trn(left.controls, '{0} control that skips or mutes other nodes was left out; those nodes stay as they were saved.', '{0} controls that skip or mute other nodes were left out; those nodes stay as they were saved.'))
  if (left.stops) warnings.push(trn(left.stops, '{0} pause was left out; the workflow runs to the end without stopping there.', '{0} pauses were left out; the workflow runs to the end without stopping there.'))
  if (left.notes) warnings.push(trn(left.notes, '{0} note was left out.', '{0} notes were left out.'))
  if (lost) warnings.push(trn(lost, '{0} connection could not be restored.', '{0} connections could not be restored.'))
  if (missing.size) warnings.push(tr('The installed engine does not have: {0}.', [...missing].join(', ')))
  return { ...spread(flow, workflow, defs, catalog), warnings, kind: 'comfy' }
}

/** Os nós e ligações que rodam, com todo subgrafo aberto e cada Set e Get valendo só no dele. @param {Pick<import('./subgraph.mjs').Flow, 'nodes' | 'edges' | 'subs'>} flow */
export function flatten({ nodes, edges, subs }) {
  if (!subs.length) return { nodes, edges }
  const open = unfold(nodes, edges, subs)
  return settleNames(open.nodes, open.edges)
}

/**
 * O fluxo com todo subgrafo aberto em nós normais. As posições vêm de planos diferentes: reorganiza tudo para não sobrepor (e aí os
 * grupos não batem mais). @param {Imported} flow @param {Catalog} catalog @returns {Imported}
 */
function opened(flow, catalog) {
  if (!flow.subs.length) return flow
  const { nodes, edges } = flatten(flow)
  return { ...flow, nodes: layout(nodes, edges, catalog), edges, groups: [], subs: [] }
}

/** Subgrafos que vieram num arquivo do Frames: só os de forma válida. @param {unknown} list @returns {Sub[]} */
const cleanSubs = list =>
  (Array.isArray(list) ? list : [])
    .filter(s => typeof s?.id === 'string' && [s.nodes, s.edges, s.inputs, s.outputs].every(Array.isArray))
    .map(s => ({ ...s, name: String(s.name ?? '').slice(0, 60), groups: cleanGroups(s.groups) }))

/**
 * Um fluxo guardado pelo Frames (arquivo ou aba) pronto para o editor: os nós que faltavam e o motor agora tem voltam, e os nomes de
 * Set e Get se acertam. @param {{ nodes: any[], edges: any[], groups?: unknown, subs?: unknown }} kept @param {Catalog} catalog
 */
export function reviveFlow(kept, catalog) {
  /** @param {any} g */
  const wake = g => settleNames(g.nodes.map((/** @type {any} */ { title, color, collapsed, random, step, ...n }) => revive({ ...n, ...lookOf({ title, color, collapsed, random, step }) }, catalog)), g.edges)
  return withoutLoops({ ...wake(kept), groups: cleanGroups(kept.groups), subs: cleanSubs(kept.subs).map(s => ({ ...s, ...wake(s) })) })
}

/** Os tipos de nó que o motor não tem, também dentro dos subgrafos. @param {import('./subgraph.mjs').Flow} flow @param {Catalog} catalog */
export function missingTypes({ nodes, subs }, catalog) {
  const own = new Set(subs.map(s => s.id))
  return [...new Set([nodes, ...subs.map(s => s.nodes)].flat().map(n => n.type))].filter(t => !(t in catalog) && !own.has(t) && !isEnd(t))
}

/** O pedido de API sem a Use Everywhere: nele as ligações já estão prontas. @param {Record<string, any>} prompt @param {Catalog} catalog */
const withoutEverywhere = (prompt, catalog) =>
  Object.fromEntries(
    Object.entries(prompt).flatMap(([id, n]) => {
      if (onlySends(n.class_type)) return []
      const to = Object.hasOwn(VALUES, n.class_type) ? VALUES[n.class_type] : undefined
      return [[id, to && to.type in catalog ? { ...n, class_type: to.type, inputs: { value: n.inputs?.[to.field] } } : n]]
    }),
  )

/**
 * Reconhece o formato e monta o grafo do editor. `folded`: com os subgrafos dobrados, para o editor; sem ele, já abertos em nós normais,
 * para quem só quer o que roda.
 * @param {unknown} json @param {Catalog} catalog @param {{ folded?: boolean }} [how]
 * @returns {Imported}
 */
export function importFlow(json, catalog, { folded } = {}) {
  const flow = readFlow(json, catalog)
  return folded ? flow : opened(flow, catalog)
}

/** @param {unknown} json @param {Catalog} catalog @returns {Imported} */
function readFlow(json, catalog) {
  const data = /** @type {any} */ (json)
  if (data?.format === FRAMES_FORMAT && Array.isArray(data.nodes) && Array.isArray(data.edges)) {
    const flow = reviveFlow(data, catalog)
    const missing = missingTypes(flow, catalog)
    return { ...flow, warnings: missing.length ? [tr('The installed engine does not have: {0}.', missing.join(', '))] : [], kind: 'frames' }
  }
  if (Array.isArray(data?.nodes)) return fromWorkflow(data, catalog)
  const values = data && typeof data === 'object' ? Object.values(data) : []
  if (values.length && values.every(v => v && typeof v === 'object' && typeof v.class_type === 'string')) {
    const { nodes, edges } = fromPrompt(withoutEverywhere(data, catalog), catalog)
    const missing = [...new Set(nodes.map(n => n.type).filter(t => !(t in catalog)))]
    return { nodes, edges, groups: [], subs: [], warnings: missing.length ? [tr('The installed engine does not have: {0}.', missing.join(', '))] : [], kind: 'comfy-api' }
  }
  throw new Error(tr('This file is not a workflow that FramesUI recognizes.'))
}

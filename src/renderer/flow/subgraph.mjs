// @ts-check
// Subgrafos: um grupo de nós dobrado num nó só, como no ComfyUI. A definição (`Sub`) fica guardada à parte e o nó aponta para ela pelo
// tipo. No editor ela é mais um tipo do catálogo (`withSubs`); para rodar, os nós de dentro voltam ao lugar do nó dobrado (`unfold`).
// Puro, para rodar nos testes.
import { activeInputs } from './graph.mjs'
import { freshSeeds } from './look.mjs'
import { tr } from '../../i18n.mjs'

/** @typedef {import('./graph.mjs').Catalog} Catalog */
/** @typedef {import('./graph.mjs').FlowNode} FlowNode */
/** @typedef {import('./graph.mjs').FlowEdge} FlowEdge */
/** @typedef {{ name: string, type: string, label?: string }} Port */
/** @typedef {{ nodes: FlowNode[], edges: FlowEdge[], groups: import('./import.mjs').FlowGroup[] }} Graph */
/** Os nós de dentro, mais dois que são as bordas: IN (de onde saem as entradas) e OUT (onde chegam as saídas). @typedef {Graph & { id: string, name: string, inputs: Port[], outputs: Port[] }} Sub */
/** @typedef {Graph & { subs: Sub[] }} Flow */

export const IN = 'IN'
export const OUT = 'OUT'
/** O último ponto das bordas do plano aberto: ligar nele faz uma porta nova (`ports.mjs`). */
export const NEW = '+'
/** As bordas de um subgrafo: não se apagam, copiam nem rodam. @param {string} type */
export const isEnd = type => type === IN || type === OUT
/** Mais fundo que isto, não abre: um subgrafo que se contém nunca acabaria. */
const MAX_DEPTH = 8

export const slot = (/** @type {string} */ handle) => Number(handle.slice(1))
export const edgeId = (/** @type {Omit<FlowEdge, 'id'>} */ e) => `${e.source}:${slot(e.sourceHandle)}-${e.target}:${e.targetHandle.slice(2)}`

/** As definições usadas a partir destes nós, cada uma antes das que ela usa. @param {FlowNode[]} nodes @param {Sub[]} subs @returns {Sub[]} */
export function usedSubs(nodes, subs) {
  const byId = new Map(subs.map(s => [s.id, s]))
  const seen = new Set()
  /** @type {Sub[]} */
  const out = []
  const visit = (/** @type {FlowNode[]} */ list) => {
    for (const n of list) {
      const s = byId.get(n.type)
      if (!s || seen.has(s.id)) continue
      seen.add(s.id)
      visit(s.nodes)
      out.unshift(s)
    }
  }
  visit(nodes)
  return out
}

/** O fluxo sem os nós que fariam um subgrafo conter a si mesmo (só um arquivo estragado tem). @param {Flow} flow @returns {Flow} */
export function withoutLoops(flow) {
  const byId = new Map(flow.subs.map(s => [s.id, s]))
  /** @type {Map<string, Sub>} */
  const done = new Map()
  /** @template {Graph} G @param {G} graph @param {string[]} inside @returns {G} */
  const clean = (graph, inside) => {
    const nodes = graph.nodes.filter(n => !inside.includes(n.type))
    for (const n of nodes) {
      const s = byId.get(n.type)
      if (s && !done.has(s.id)) done.set(s.id, clean(s, [...inside, s.id]))
    }
    if (nodes.length === graph.nodes.length) return graph
    const ids = new Set(nodes.map(n => n.id))
    return { ...graph, nodes, edges: graph.edges.filter(e => ids.has(e.source) && ids.has(e.target)) }
  }
  const root = clean(flow, [])
  return { ...root, subs: flow.subs.map(s => done.get(s.id) ?? s) }
}

/**
 * O catálogo com cada subgrafo como um nó: a entrada que leva a um campo de dentro aparece como esse campo, com o valor de lá.
 * @param {Catalog} catalog @param {Sub[]} subs @param {Sub} [open] o que está aberto na tela, para as bordas dele
 * @returns {Catalog}
 */
export function withSubs(catalog, subs, open) {
  if (!subs.length) return catalog
  const out = { ...catalog }
  // As de dentro primeiro: o campo pode vir de um subgrafo dentro do outro.
  for (const s of usedSubs(subs.map(s => /** @type {FlowNode} */ ({ type: s.id })), subs).reverse()) {
    const byId = new Map(s.nodes.map(n => [n.id, n]))
    /** Os campos de dentro que a entrada k alimenta. @param {number} k */
    const fed = k =>
      s.edges.filter(e => e.source === IN && slot(e.sourceHandle) === k).flatMap(e => {
        const n = byId.get(e.target)
        const linked = new Set(s.edges.filter(x => x.target === e.target).map(x => x.targetHandle.slice(2)))
        const input = n && out[n.type] && activeInputs(out[n.type].inputs, n.values, linked).find(i => `i:${i.name}` === e.targetHandle)
        return input ? [{ input, value: n.values[input.name] }] : []
      })
    out[s.id] = {
      type: s.id,
      title: s.name,
      category: '',
      description: '',
      outputNode: false,
      sub: true,
      inputs: s.inputs.map(({ name, type, label }, k) => {
        const to = fed(k)
        // A mesma entrada pode ir também a uma ligação: basta um campo para ela ser campo.
        const { input, value } = to.find(t => t.input.widget) ?? to[0] ?? {}
        const base = { name, ...(label ? { label } : {}) }
        if (input?.widget) return { ...base, optional: true, widget: { ...input.widget, default: value ?? input.widget.default } }
        return { ...base, optional: to.length > 0 && to.every(t => t.input.optional), link: type }
      }),
      outputs: s.outputs,
    }
  }
  if (open) {
    const end = { category: '', description: '', outputNode: false, virtual: true }
    out[IN] = { ...end, type: IN, title: tr('Subgraph inputs'), inputs: [], outputs: [...open.inputs, { name: NEW, type: '*' }] }
    out[OUT] = { ...end, type: OUT, title: tr('Subgraph outputs'), inputs: [...open.outputs, { name: NEW, type: '*', label: undefined }].map(({ name, type, label }) => ({ name, ...(label ? { label } : {}), optional: true, link: type })), outputs: [] }
  }
  return out
}

/**
 * O valor que uma entrada do subgrafo já traz de dentro: o do primeiro campo que ela alimenta.
 * @param {Sub} sub @param {string} name @param {Map<string, Sub>} byId @param {number} [depth] @returns {unknown}
 */
function valueInside(sub, name, byId, depth = 0) {
  if (depth > MAX_DEPTH) return
  for (const e of sub.edges) {
    if (e.source !== IN || sub.inputs[slot(e.sourceHandle)]?.name !== name) continue
    const n = sub.nodes.find(n => n.id === e.target)
    const field = e.targetHandle.slice(2)
    const inner = n && byId.get(n.type)
    const value = n?.values[field] ?? (inner && valueInside(inner, field, byId, depth + 1))
    if (value !== undefined) return value
  }
}

/**
 * Os nós e ligações com cada subgrafo aberto no lugar do nó dele. O id de um nó de dentro leva o caminho: "12:7". O subgrafo pulado ou
 * silenciado fica inteiro, com os tipos das portas, e `runnable` o trata como qualquer nó.
 * @param {FlowNode[]} nodes @param {FlowEdge[]} edges @param {Sub[]} subs @param {number} [depth] @param {string} [only] abre só este nó
 * @returns {{ nodes: FlowNode[], edges: FlowEdge[] }}
 */
export function unfold(nodes, edges, subs, depth = 0, only) {
  const byId = new Map(subs.map(s => [s.id, s]))
  for (const host of nodes) {
    const sub = byId.get(host.type)
    if (!sub || depth > MAX_DEPTH || (only && host.id !== only)) continue
    if (host.mode) {
      const io = { inputs: Object.fromEntries(sub.inputs.map(p => [p.name, p.type])), outputs: sub.outputs.map(p => p.type) }
      nodes = nodes.map(n => (n === host ? { ...n, io } : n))
      continue
    }
    const outer = (/** @type {Port | undefined} */ port) => port && edges.find(e => e.target === host.id && e.targetHandle === `i:${port.name}`)
    // Entrada sem ligação de fora: o valor que está no nó vence o de dentro.
    /** @type {Map<string, { values: Record<string, unknown>, random: string[], step: Record<string, 1 | -1> }>} */
    const given = new Map()
    for (const e of sub.edges) {
      const port = e.source === IN ? sub.inputs[slot(e.sourceHandle)] : undefined
      if (!port || outer(port)) continue
      const to = given.get(e.target) ?? { values: {}, random: [], step: {} }
      const field = e.targetHandle.slice(2)
      if (host.values[port.name] !== undefined) to.values[field] = host.values[port.name]
      // A mesma entrada pode ir a um campo e a uma porta sem campo (uma conta): a porta recebe o valor do campo.
      else if (sub.nodes.find(n => n.id === e.target)?.values[field] === undefined) {
        const value = valueInside(sub, port.name, byId)
        if (value !== undefined) to.values[field] = value
      }
      if (host.random?.includes(port.name)) to.random.push(field)
      if (host.step?.[port.name]) to.step[field] = host.step[port.name]
      given.set(e.target, to)
    }
    const filled = sub.nodes.filter(n => !isEnd(n.id)).map(n => {
      const to = given.get(n.id)
      if (!to) return n
      const random = [...new Set([...(n.random ?? []), ...to.random])]
      return { ...n, values: { ...n.values, ...to.values }, ...(random.length ? { random, step: { ...n.step, ...to.step } } : {}) }
    })
    // A entrada sem nada ligado fora já virou valor: sem tirar a ligação dela, um subgrafo aqui dentro esperaria por ela e perderia o valor.
    const inner = unfold(filled, sub.edges.filter(e => e.source !== IN || outer(sub.inputs[slot(e.sourceHandle)])), subs, depth + 1)
    const at = (/** @type {string} */ id) => (isEnd(id) ? id : `${host.id}:${id}`)
    const inside = inner.edges.map(e => ({ ...e, source: at(e.source), target: at(e.target) }))
    /** Quem está do outro lado da borda. @param {FlowEdge} e @param {{ source: string, sourceHandle: string } | undefined} from */
    const join = (e, from) => (from ? [{ ...e, source: from.source, sourceHandle: from.sourceHandle }] : [])
    const from = (/** @type {FlowEdge | undefined} */ e) => (e?.source === IN ? outer(sub.inputs[slot(e.sourceHandle)]) : e)
    edges = [
      ...edges.filter(e => e.source !== host.id && e.target !== host.id),
      ...inside.filter(e => e.target !== OUT).flatMap(e => join(e, from(e))),
      ...edges.filter(e => e.source === host.id).flatMap(e => join(e, from(inside.find(i => i.target === OUT && i.targetHandle === `i:${sub.outputs[slot(e.sourceHandle)]?.name}`)))),
    ]
    nodes = [...nodes.filter(n => n !== host), ...inner.nodes.map(n => ({ ...n, id: at(n.id) }))]
  }
  return { nodes, edges: depth ? edges : edges.map(e => ({ ...e, id: edgeId(e) })) }
}

/** O subgrafo em que se chega entrando nestes nós, ou nada na raiz. @param {Flow} flow @param {string[]} path @returns {Sub | undefined} */
export function subAt(flow, path) {
  /** @type {Sub | undefined} */
  let at
  for (const id of path) {
    const type = (at ?? flow).nodes.find(n => n.id === id)?.type
    at = flow.subs.find(s => s.id === type)
    if (!at) return
  }
  return at
}

/** O fluxo com o que está na tela no lugar dele. @param {Flow} flow @param {string[]} path @param {Graph} view @returns {Flow} */
export function putAt(flow, path, view) {
  const sub = subAt(flow, path)
  const next = sub ? { ...flow, subs: flow.subs.map(s => (s === sub ? { ...s, ...view } : s)) } : { ...view, subs: flow.subs }
  return { ...next, subs: usedSubs(next.nodes, next.subs) }
}

/**
 * Cópias das definições que estes nós usam, com id próprio: mudar o colado não muda o original, como no ComfyUI.
 * @param {FlowNode[]} nodes @param {Sub[]} subs @param {() => string} newId @returns {{ subs: Sub[], typeOf: (type: string) => string }}
 */
export function copySubs(nodes, subs, newId) {
  const used = usedSubs(nodes, subs)
  const ids = new Map(used.map(s => [s.id, newId()]))
  const typeOf = (/** @type {string} */ type) => ids.get(type) ?? type
  return { subs: used.map(s => ({ ...s, id: typeOf(s.id), nodes: s.nodes.map(n => ({ ...n, type: typeOf(n.type) })) })), typeOf }
}

/**
 * Seed nova em cada execução, também dentro dos subgrafos. Devolve o fluxo com elas, ou o mesmo se nada muda.
 * @param {Flow} flow @param {Catalog} catalog com os subgrafos (`withSubs`) @param {Set<string> | null} only ids já abertos ("12:7") que vão rodar
 * @param {boolean} [all] sem nenhum campo marcado, todas as seeds @param {(() => number) | null} [dice] @param {number} [turn] como em `freshSeeds` @returns {Flow}
 */
export function reseed(flow, catalog, only, all = false, dice = Math.random, turn = 0) {
  const byId = new Map(flow.subs.map(s => [s.id, s]))
  // Uma lista só, para "nenhum marcado" valer pelo fluxo todo: cada nó entra como "definição|id".
  const wanted = new Set()
  /** @param {Graph} graph @param {string} key @param {string} path @returns {boolean} */
  const walk = (graph, key, path) =>
    graph.nodes.map(n => {
      const s = byId.get(n.type)
      const runs = s && !n.mode ? walk(s, s.id, `${path}${n.id}:`) : !only || only.has(path + n.id)
      if (runs) wanted.add(`${key}|${n.id}`)
      return runs
    }).some(Boolean)
  walk(flow, '', '')
  const list = [flow, ...flow.subs].flatMap(g => g.nodes.map(n => ({ ...n, id: `${'id' in g ? g.id : ''}|${n.id}` })))
  const seeds = freshSeeds(list, catalog, wanted, dice, all, turn)
  if (!seeds.size) return flow
  const fill = (/** @type {FlowNode[]} */ nodes, /** @type {string} */ key) => nodes.map(n => (seeds.has(`${key}|${n.id}`) ? { ...n, values: { ...n.values, ...seeds.get(`${key}|${n.id}`) } } : n))
  return { ...flow, nodes: fill(flow.nodes, ''), subs: flow.subs.map(s => ({ ...s, nodes: fill(s.nodes, s.id) })) }
}

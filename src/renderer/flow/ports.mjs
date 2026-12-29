// @ts-check
// As entradas e saídas de um subgrafo já feito: nova, outro nome e tirar. A definição é uma só, então a mudança vale para todos os nós
// que a usam, em qualquer plano do fluxo. Puro, para rodar nos testes.
import { activeInputs, inputType, isPass, SWITCH } from './graph.mjs'
import { edgeId, IN, NEW, OUT, slot, subAt } from './subgraph.mjs'

/** @typedef {import('./graph.mjs').FlowEdge} FlowEdge */
/** @typedef {import('./graph.mjs').FlowNode} FlowNode */
/** @typedef {import('./subgraph.mjs').Flow} Flow */
/** @typedef {import('./subgraph.mjs').Sub} Sub */
/** @typedef {'inputs' | 'outputs'} Side */

/** Os nós que usam esta definição, em todos os planos. @param {Flow} flow @param {Sub} sub */
const hostsOf = (flow, sub) => [flow, ...flow.subs].flatMap(g => g.nodes).filter(n => n.type === sub.id)

/**
 * O fluxo com a definição trocada, e com os nós que a usam e as ligações deles acertados.
 * @param {Flow} flow @param {Sub} was @param {Sub} now @param {(n: FlowNode) => FlowNode} host @param {(e: FlowEdge, hosts: Set<string>) => FlowEdge[]} [edge] @returns {Flow}
 */
function change(flow, was, now, host, edge = e => [e]) {
  /** @template {import('./subgraph.mjs').Graph} G @param {G} g @returns {G} */
  const fix = g => {
    const ids = new Set(g.nodes.filter(n => n.type === was.id).map(n => n.id))
    return ids.size ? { ...g, nodes: g.nodes.map(n => (ids.has(n.id) ? host(n) : n)), edges: g.edges.flatMap(e => edge(e, ids)) } : g
  }
  return { ...fix(flow), subs: flow.subs.map(s => fix(s === was ? now : s)) }
}

/** O nó com um campo a mais (ou a menos) entre os que mudam a cada execução. @param {FlowNode} n @param {string} field @param {boolean} on @param {1 | -1} [by] anda de um em um, em vez de sortear @returns {FlowNode} */
function dice(n, field, on, by) {
  const { random = [], step: { [field]: _, ...others } = {}, ...rest } = n
  const next = [...random.filter(r => r !== field), ...(on ? [field] : [])]
  const step = on && by ? { ...others, [field]: by } : others
  return next.length ? { ...rest, random: next, ...(Object.keys(step).length ? { step } : {}) } : rest
}

/**
 * Uma ligação feita no ponto "nova" de uma das bordas do subgrafo aberto: a porta passa a existir. O campo que ela alimenta sai com o valor
 * que tinha. Nada, se a ligação não é dessas.
 * @param {Flow} flow @param {string[]} path @param {Omit<FlowEdge, 'id'>} e @param {import('./graph.mjs').Catalog} catalog o do plano aberto (`withSubs`)
 * @param {string} type o tipo do que passa na ligação @returns {Flow | null}
 */
export function plug(flow, path, e, catalog, type) {
  const sub = subAt(flow, path)
  const [input, output] = [e.source === IN && slot(e.sourceHandle) === sub?.inputs.length, e.target === OUT && e.targetHandle === `i:${NEW}`]
  if (!sub || input === output) return null
  const ports = input ? sub.inputs : sub.outputs
  const node = sub.nodes.find(n => n.id === (input ? e.target : e.source))
  if (!node) return null
  const def = catalog[node.type]
  const field = e.targetHandle.slice(2)
  const linked = new Set(sub.edges.filter(x => x.target === e.target).map(x => x.targetHandle.slice(2)))
  const to = input ? def && activeInputs(def.inputs, node.values, linked).find(i => i.name === field) : undefined
  const from = input ? undefined : def?.outputs[slot(e.sourceHandle)]
  const kind = (input ? to && inputType(to) : type) || '*'
  // Reroute, Set e Primeiro disponível não dizem o que passa neles: o nome é o do tipo.
  const loose = isPass(node.type) || node.type === SWITCH
  const own = loose ? undefined : input ? field : from?.name
  const want = own && own !== '*' ? own : kind === '*' ? 'value' : input ? kind.toLowerCase() : kind
  let name = want
  for (let k = 1; ports.some(p => p.name === name); k++) name = `${want}_${k}`
  const label = to?.label ?? from?.label
  const port = { name, type: kind, ...(label ? { label } : {}) }
  const edge = input ? e : { ...e, targetHandle: `i:${name}` }
  const edges = [...sub.edges.filter(x => !(x.target === edge.target && x.targetHandle === edge.targetHandle)), { ...edge, id: edgeId(edge) }]
  if (!input) return change(flow, sub, { ...sub, outputs: [...ports, port], edges }, n => n)
  const value = to?.widget ? node.values[field] : undefined
  const random = !!node.random?.includes(field)
  const nodes = random ? sub.nodes.map(n => (n === node ? dice(n, field, false) : n)) : sub.nodes
  return change(flow, sub, { ...sub, inputs: [...ports, port], edges, nodes }, n => dice(value === undefined ? n : { ...n, values: { ...n.values, [name]: value } }, name, random, node.step?.[field]))
}

/** O nome que aparece na porta; vazio volta ao dela. As ligações seguem o nome de dentro, que não muda. @param {Flow} flow @param {string[]} path @param {Side} side @param {number} k @param {string} label @returns {Flow} */
export function namePort(flow, path, side, k, label) {
  const sub = subAt(flow, path)
  if (!sub?.[side][k]) return flow
  const { name, type } = sub[side][k]
  return change(flow, sub, { ...sub, [side]: sub[side].map((p, i) => (i === k ? { name, type, ...(label ? { label } : {}) } : p)) }, n => n)
}

/**
 * Tira uma porta, com as ligações dela dentro e fora. Se um nó só usa o subgrafo, o valor que estava nele vai para o campo de dentro;
 * com mais de um, cada um tinha o seu, e fica o de dentro.
 * @param {Flow} flow @param {string[]} path @param {Side} side @param {number} k @returns {Flow}
 */
export function dropPort(flow, path, side, k) {
  const sub = subAt(flow, path)
  const port = sub?.[side][k]
  if (!sub || !port) return flow
  const input = side === 'inputs'
  /** As ligações que saem de uma lista de portas valem pela posição: a que saiu some, as de depois andam. @param {FlowEdge} e @returns {FlowEdge[]} */
  const shift = e => {
    const at = slot(e.sourceHandle)
    if (at === k) return []
    const next = at > k ? { ...e, sourceHandle: `o${at - 1}` } : e
    return [next === e ? e : { ...next, id: edgeId(next) }]
  }
  const into = (/** @type {FlowEdge} */ e) => e.targetHandle !== `i:${port.name}`
  const edges = sub.edges.flatMap(e => (input ? (e.source === IN ? shift(e) : [e]) : e.target !== OUT || into(e) ? [e] : []))
  const hosts = hostsOf(flow, sub)
  let nodes = sub.nodes
  if (input && hosts.length === 1) {
    const value = hosts[0].values[port.name]
    for (const e of sub.edges.filter(e => e.source === IN && slot(e.sourceHandle) === k && e.target !== OUT)) {
      const field = e.targetHandle.slice(2)
      nodes = nodes.map(n => (n.id !== e.target ? n : dice(value === undefined ? n : { ...n, values: { ...n.values, [field]: value } }, field, !!n.random?.includes(field) || !!hosts[0].random?.includes(port.name), n.step?.[field] ?? hosts[0].step?.[port.name])))
    }
  }
  return change(
    flow,
    sub,
    { ...sub, [side]: sub[side].filter((_, i) => i !== k), edges, nodes },
    n => {
      if (!input) return n
      const { [port.name]: _, ...values } = n.values
      return dice({ ...n, values }, port.name, false)
    },
    (e, ids) => (input ? (ids.has(e.target) && !into(e) ? [] : [e]) : ids.has(e.source) ? shift(e) : [e]),
  )
}

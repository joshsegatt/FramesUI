// @ts-check
// Salvar para o ComfyUI: o .json do editor dele (com notas, reroutes, grupos e nós pulados ou silenciados) e o pedido de
// API (o que o motor executa). Puro, para rodar no navegador e nos testes; a volta é `fromWorkflow` em import.mjs.
import { activeInputs, inputType, nodeHeight, toPrompt } from './graph.mjs'

/** @typedef {import('./graph.mjs').Catalog} Catalog */
/** @typedef {import('./graph.mjs').FlowNode} FlowNode */
/** @typedef {import('./graph.mjs').FlowEdge} FlowEdge */
/** @typedef {import('./graph.mjs').InputDef} InputDef */
/** @typedef {import('./import.mjs').FlowGroup} FlowGroup */

/**
 * Valores dos campos na ordem que o editor do ComfyUI guarda: a dos campos, entrando nos revelados por cada combo dinâmico
 * logo depois dele, e com o "controle após gerar" depois de cada seed.
 * @param {InputDef[]} inputs @param {Record<string, unknown>} values @param {string[]} [random] as seeds sorteadas a cada execução
 */
function widgetValues(inputs, values, random = []) {
  /** @type {unknown[]} */
  const out = []
  /** @param {InputDef[]} list */
  const walk = list => {
    for (const input of list) {
      if (input.widget) {
        out.push(values[input.name] ?? input.widget.default)
        if (input.widget.control) out.push(random.includes(input.name) ? 'randomize' : 'fixed')
      }
      if (input.dynamic) walk(input.dynamic[String(values[input.name] ?? input.widget?.default)] ?? [])
    }
  }
  walk(inputs)
  return out
}

/**
 * O fluxo no formato do editor do ComfyUI (versão 0.4). Os ids viram números, como ele espera.
 * @param {FlowNode[]} nodes @param {FlowEdge[]} edges @param {FlowGroup[]} groups @param {Catalog} catalog
 */
export function toWorkflow(nodes, edges, groups, catalog) {
  const num = new Map(nodes.map((n, i) => [n.id, i + 1]))
  const kept = edges.filter(e => num.has(e.source) && num.has(e.target))
  /** Entradas de cada nó como o ComfyUI lista: as de ligação e os campos que recebem ligação. @type {Map<string, { name: string, comfy: string, type: string, widget?: boolean }[]>} */
  const slots = new Map(
    nodes.map(n => {
      const def = catalog[n.type]
      if (n.type === 'Reroute') return [n.id, [{ name: 'in', comfy: '', type: '*' }]]
      if (n.type === 'SetNode') return [n.id, [{ name: 'value', comfy: '*', type: '*' }]]
      if (!def) {
        // Nó que o motor não tem: as entradas do arquivo, na ordem dele, e as que só a ligação conhece.
        const names = new Set([...Object.keys(n.io?.inputs ?? {}), ...kept.filter(e => e.target === n.id).map(e => e.targetHandle.slice(2))])
        return [n.id, [...names].map(name => ({ name, comfy: name, type: n.io?.inputs[name] ?? '*', widget: !!n.io?.fields?.includes(name) }))]
      }
      const linked = new Set(kept.filter(e => e.target === n.id).map(e => e.targetHandle.slice(2)))
      return [n.id, activeInputs(def.inputs, n.values, linked).filter(i => i.link || linked.has(i.name)).map(i => ({ name: i.name, comfy: i.name, type: inputType(i) ?? '*', widget: !!i.widget }))]
    }),
  )
  const outType = (/** @type {FlowNode} */ n, /** @type {number} */ k) => catalog[n.type]?.outputs[k]?.type ?? n.io?.outputs[k] ?? '*'
  const links = kept.flatMap((e, i) => {
    const source = /** @type {FlowNode} */ (nodes.find(n => n.id === e.source))
    const slot = (slots.get(e.target) ?? []).findIndex(s => `i:${s.name}` === e.targetHandle)
    if (slot < 0) return []
    const k = Number(e.sourceHandle.slice(1))
    return [{ id: i + 1, edge: e, row: [i + 1, num.get(e.source), k, num.get(e.target), slot, outType(source, k)] }]
  })
  const list = nodes.map((n, order) => {
    const def = catalog[n.type]
    const inputs = (slots.get(n.id) ?? []).map(s => ({
      name: s.comfy,
      type: s.type,
      ...(s.widget ? { widget: { name: s.name } } : {}),
      link: links.find(l => l.edge.target === n.id && l.edge.targetHandle === `i:${s.name}`)?.id ?? null,
    }))
    const outputs = (def?.outputs ?? n.io?.outputs.map(type => ({ name: type, type })) ?? []).map((o, k) => ({
      name: o.name,
      type: o.type,
      links: links.filter(l => l.edge.source === n.id && l.edge.sourceHandle === `o${k}`).map(l => l.id),
      slot_index: k,
    }))
    const virtual = def?.virtual
    return {
      id: num.get(n.id),
      type: n.type,
      pos: [Math.round(n.position.x), Math.round(n.position.y)],
      size: n.type === 'Reroute' ? [75, 26] : virtual && !def.outputs.length ? [400, 160] : [300, nodeHeight(def)],
      flags: n.collapsed ? { collapsed: true } : {},
      ...(n.title ? { title: n.title } : {}),
      ...(n.color ? { color: n.color, bgcolor: n.color } : {}),
      order,
      mode: n.mode === 2 || n.mode === 4 ? n.mode : 0,
      inputs,
      outputs,
      properties: n.type === 'Reroute' ? { showOutputText: false, horizontal: false } : n.type === 'SetNode' ? { previousName: n.values.name ?? '' } : virtual ? {} : (!def && n.io?.properties) || { 'Node name for S&R': n.type },
      widgets_values: n.type === 'Reroute' ? [] : def ? widgetValues(def.inputs, n.values, n.random) : n.io?.widgets ?? n.values,
    }
  })
  return {
    last_node_id: nodes.length,
    last_link_id: links.length,
    nodes: list,
    links: links.map(l => l.row),
    groups: groups.map((g, i) => ({ id: i + 1, title: g.title, bounding: [g.x, g.y, g.w, g.h].map(Math.round), color: g.color, font_size: 24, flags: {} })),
    config: {},
    extra: { ds: { scale: 1, offset: [0, 0] } },
    version: 0.4,
  }
}

/**
 * O pedido de API: o que o motor executa (sem notas, reroutes, Set e Get, nem nós pulados ou silenciados).
 * @param {FlowNode[]} nodes @param {FlowEdge[]} edges @param {Catalog} catalog
 */
export const toApi = (nodes, edges, catalog) => toPrompt(nodes, edges, catalog)

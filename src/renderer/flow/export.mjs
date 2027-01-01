// @ts-check
// Salvar para o ComfyUI: o .json do editor dele (com notas, reroutes, grupos e nós pulados ou silenciados) e o pedido de
// API (o que o motor executa). Puro, para rodar no navegador e nos testes; a volta é `fromWorkflow` em import.mjs.
import { activeInputs, inputType, nodeHeight, takes, toPrompt } from './graph.mjs'
import { IN, isEnd, OUT, usedSubs, withSubs } from './subgraph.mjs'

/** @typedef {import('./graph.mjs').Catalog} Catalog */
/** @typedef {import('./graph.mjs').FlowNode} FlowNode */
/** @typedef {import('./graph.mjs').FlowEdge} FlowEdge */
/** @typedef {import('./graph.mjs').InputDef} InputDef */
/** @typedef {import('./import.mjs').FlowGroup} FlowGroup */
/** @typedef {import('./subgraph.mjs').Sub} Sub */

/**
 * Valores dos campos na ordem que o editor do ComfyUI guarda: a dos campos, entrando nos revelados por cada combo dinâmico
 * logo depois dele, e com o "controle após gerar" depois de cada seed.
 * @param {InputDef[]} inputs @param {Record<string, unknown>} values @param {string[]} [random] as seeds que mudam a cada execução @param {Record<string, 1 | -1>} [step] dessas, as que andam de uma em uma
 */
function widgetValues(inputs, values, random = [], step = {}) {
  /** @type {unknown[]} */
  const out = []
  /** @param {InputDef[]} list */
  const walk = list => {
    for (const input of list) {
      if (input.own) {
        walk(activeInputs([input], values))
        continue
      }
      if (input.widget) {
        const value = (input.computed ? undefined : values[input.name]) ?? input.widget.default
        out.push(input.rows ? Number(value) : value)
        if (input.widget.control) out.push(!random.includes(input.name) ? 'fixed' : !step[input.name] ? 'randomize' : step[input.name] > 0 ? 'increment' : 'decrement')
      }
      if (input.dynamic) walk(input.dynamic[String(values[input.name] ?? input.widget?.default)] ?? [])
    }
  }
  walk(inputs)
  return out
}

/**
 * O fluxo com o que cada nó de subgrafo manda escrito também dentro: a seed sorteada, que o ComfyUI marca no campo de dentro, e, quando
 * só um nó usa o subgrafo, os valores, que as versões antigas dele leem de lá. Nós do mesmo subgrafo que sorteiam seeds diferentes
 * ganham cada um o seu: com um só, a seed fixa de um passaria a mudar.
 * @param {FlowNode[]} list @param {Sub[]} subs de fora para dentro @returns {{ nodes: FlowNode[], used: Sub[] }}
 */
function lowered(list, subs) {
  // Cópias: um nó pode mudar de subgrafo.
  const nodes = list.map(n => ({ ...n }))
  /** @type {Sub[]} */
  const used = []
  for (const s of subs) {
    /** @type {Map<string, FlowNode[]>} */
    const groups = new Map()
    for (const n of [nodes, ...used.map(d => d.nodes)].flat()) {
      if (n.type !== s.id) continue
      const key = s.inputs.filter(p => n.random?.includes(p.name)).map(p => `${p.name}${n.step?.[p.name] ?? ''}`).join('\n')
      groups.set(key, [...(groups.get(key) ?? []), n])
    }
    for (const hosts of groups.values()) {
      const id = hosts === [...groups.values()][0] ? s.id : crypto.randomUUID()
      const inside = new Map(s.nodes.map(n => [n.id, { ...n, values: { ...n.values } }]))
      for (const e of s.edges) {
        const port = e.source === IN ? s.inputs[Number(e.sourceHandle.slice(1))]?.name : undefined
        const n = inside.get(e.target)
        if (!port || !n || isEnd(n.id)) continue
        const field = e.targetHandle.slice(2)
        if (hosts.length === 1 && hosts[0].values[port] !== undefined) n.values[field] = hosts[0].values[port]
        if (hosts[0].random?.includes(port)) Object.assign(n, { random: [...(n.random ?? []), field] }, hosts[0].step?.[port] ? { step: { ...n.step, [field]: hosts[0].step[port] } } : {})
      }
      for (const h of hosts) h.type = id
      used.push({ ...s, id, nodes: [...inside.values()] })
    }
  }
  return { nodes, used }
}

/**
 * O fluxo no formato do editor do ComfyUI (versão 0.4), com os subgrafos dobrados. Os ids viram números, como ele espera, e nenhum se
 * repete entre os planos.
 * @param {FlowNode[]} list @param {FlowEdge[]} edges @param {FlowGroup[]} groups @param {Catalog} catalog @param {Sub[]} [subs]
 */
export function toWorkflow(list, edges, groups, catalog, subs = []) {
  const { nodes, used } = lowered(list, usedSubs(list, subs))
  const all = withSubs(catalog, used)
  const last = { node: 0, link: 0 }
  const root = plane(nodes, edges, groups, all, last)
  const inner = used.map(s => {
    // As portas do plano, para as ligações das bordas terem tipo.
    const { links, ...rest } = plane(s.nodes, s.edges, s.groups, withSubs(catalog, used, s), last)
    /** @param {import('./subgraph.mjs').Port[]} ports @param {number} end o lado da ligação que é a borda */
    const side = (ports, end) =>
      ports.map(({ name, type, label }, k) => ({ id: `${s.id}:${end}:${k}`, name, type, linkIds: links.filter(l => l[end] === (end === 1 ? -10 : -20) && l[end + 1] === k).map(l => l[0]), ...(label ? { label } : {}) }))
    const bounding = (/** @type {string} */ id, /** @type {number} */ ports) => {
      const { x, y } = s.nodes.find(n => n.id === id)?.position ?? { x: 0, y: 0 }
      return [Math.round(x), Math.round(y), 160, 40 + ports * 20]
    }
    return {
      id: s.id,
      version: 1,
      state: { lastGroupId: s.groups.length, lastNodeId: 0, lastLinkId: 0, lastRerouteId: 0 },
      revision: 0,
      config: {},
      name: s.name,
      inputNode: { id: -10, bounding: bounding(IN, s.inputs.length) },
      outputNode: { id: -20, bounding: bounding(OUT, s.outputs.length) },
      inputs: side(s.inputs, 1),
      outputs: side(s.outputs, 3),
      widgets: [],
      ...rest,
      links: links.map(([id, origin_id, origin_slot, target_id, target_slot, type]) => ({ id, origin_id, origin_slot, target_id, target_slot, type })),
      extra: {},
    }
  })
  for (const d of inner) Object.assign(d.state, { lastNodeId: last.node, lastLinkId: last.link })
  return {
    last_node_id: last.node,
    last_link_id: last.link,
    ...root,
    ...(inner.length ? { definitions: { subgraphs: inner } } : {}),
    config: {},
    extra: { ds: { scale: 1, offset: [0, 0] } },
    version: 0.4,
  }
}

/**
 * O valor escrito numa porta que só recebe ligação (a de uma conta) não tem campo onde ficar no arquivo do ComfyUI: vai num nó de valor
 * ligado a ela, dobrado ao lado. @param {FlowNode[]} all @param {FlowEdge[]} edges @param {Catalog} catalog
 */
function withValues(all, edges, catalog) {
  /** @type {FlowNode[]} */
  const nodes = []
  /** @type {FlowEdge[]} */
  const links = []
  for (const n of all) {
    const def = catalog[n.type]
    if (!def || def.sub || def.virtual) continue
    const linked = new Set(edges.filter(e => e.target === n.id).map(e => e.targetHandle.slice(2)))
    const ports = activeInputs(def.inputs, n.values, new Set([...linked, ...Object.keys(n.values)])).filter(i => !i.widget && i.link && !linked.has(i.name) && takes(i.link, n.values[i.name]))
    ports.forEach((port, k) => {
      const value = n.values[port.name]
      const whole = Number.isInteger(value) && /\*|\bINT\b/.test(/** @type {string} */ (port.link))
      const type = typeof value === 'number' ? (whole ? 'PrimitiveInt' : 'PrimitiveFloat') : typeof value === 'boolean' ? 'PrimitiveBoolean' : 'PrimitiveStringMultiline'
      if (!catalog[type]) return
      const id = `${n.id}=${port.name}`
      nodes.push({ id, type, position: { x: n.position.x - 340, y: n.position.y + k * 60 }, values: { value }, collapsed: true })
      links.push({ id: `${id}-`, source: id, sourceHandle: 'o0', target: n.id, targetHandle: `i:${port.name}` })
    })
  }
  return { all: [...all, ...nodes], edges: [...edges, ...links] }
}

/**
 * Um plano: o fluxo ou o de dentro de um subgrafo, em que -10 e -20 são as bordas.
 * @param {FlowNode[]} list @param {FlowEdge[]} wires @param {FlowGroup[]} groups @param {Catalog} catalog @param {{ node: number, link: number }} last
 */
function plane(list, wires, groups, catalog, last) {
  const { all, edges } = withValues(list, wires, catalog)
  const nodes = all.filter(n => !isEnd(n.id))
  const num = new Map(all.map(n => [n.id, n.id === IN ? -10 : n.id === OUT ? -20 : ++last.node]))
  const kept = edges.filter(e => num.has(e.source) && num.has(e.target))
  /** Entradas de cada nó como o ComfyUI lista: as de ligação e os campos que recebem ligação. @type {Map<string, { name: string, comfy: string, type: string, widget?: boolean, label?: string }[]>} */
  const slots = new Map(
    all.map(n => {
      const def = catalog[n.type]
      if (n.type === 'Reroute') return [n.id, [{ name: 'in', comfy: '', type: '*' }]]
      if (n.type === 'SetNode') return [n.id, [{ name: 'value', comfy: '*', type: '*' }]]
      if (!def) {
        // Nó que o motor não tem: as entradas do arquivo, na ordem dele, e as que só a ligação conhece.
        const names = new Set([...Object.keys(n.io?.inputs ?? {}), ...kept.filter(e => e.target === n.id).map(e => e.targetHandle.slice(2))])
        return [n.id, [...names].map(name => ({ name, comfy: name, type: n.io?.inputs[name] ?? '*', widget: !!n.io?.fields?.includes(name) }))]
      }
      const linked = new Set(kept.filter(e => e.target === n.id).map(e => e.targetHandle.slice(2)))
      return [n.id, activeInputs(def.inputs, n.values, linked).filter(i => i.link || linked.has(i.name) || def.sub).map(i => ({ name: i.name, comfy: i.name, type: inputType(i) ?? '*', widget: !!i.widget || (def.sub && n.values[i.name] !== undefined), label: i.label }))]
    }),
  )
  const outType = (/** @type {FlowNode} */ n, /** @type {number} */ k) => catalog[n.type]?.outputs[k]?.type ?? n.io?.outputs[k] ?? '*'
  const links = kept.flatMap(e => {
    const source = /** @type {FlowNode} */ (all.find(n => n.id === e.source))
    const slot = (slots.get(e.target) ?? []).findIndex(s => `i:${s.name}` === e.targetHandle)
    if (slot < 0) return []
    const k = Number(e.sourceHandle.slice(1))
    const id = ++last.link
    return [{ id, edge: e, row: /** @type {[number, number, number, number, number, string]} */ ([id, num.get(e.source), k, num.get(e.target), slot, outType(source, k)]) }]
  })
  const out = nodes.map((n, order) => {
    const def = catalog[n.type]
    const inputs = (slots.get(n.id) ?? []).map(s => ({
      name: s.comfy,
      type: s.type,
      ...(s.label ? { label: s.label } : {}),
      ...(s.widget ? { widget: { name: s.name } } : {}),
      link: links.find(l => l.edge.target === n.id && l.edge.targetHandle === `i:${s.name}`)?.id ?? null,
    }))
    const outputs = (def?.outputs ?? n.io?.outputs.map(type => ({ name: type, type })) ?? []).map((o, k) => ({
      name: o.name,
      type: o.type,
      ...('label' in o && o.label ? { label: o.label } : {}),
      links: links.filter(l => l.edge.source === n.id && l.edge.sourceHandle === `o${k}`).map(l => l.id),
      slot_index: k,
    }))
    const virtual = def?.virtual
    // No subgrafo, os campos vão pelo nome da entrada, sem o "controle após gerar": quem o tem é o campo de dentro.
    const named = def?.sub ? Object.fromEntries(def.inputs.filter(i => i.widget || n.values[i.name] !== undefined).map(i => [i.name, n.values[i.name] ?? i.widget?.default])) : null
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
      properties: n.type === 'Reroute' ? { showOutputText: false, horizontal: false } : n.type === 'SetNode' ? { previousName: n.values.name ?? '' } : virtual || named ? {} : (!def && n.io?.properties) || { 'Node name for S&R': n.type },
      ...(named ? { widgets_values_named: named } : {}),
      widgets_values: n.type === 'Reroute' ? [] : named ? Object.values(named) : def ? widgetValues(def.inputs, n.values, n.random, n.step) : n.io?.widgets ?? n.values,
    }
  })
  return {
    nodes: out,
    links: links.map(l => l.row),
    groups: groups.map((g, i) => ({ id: i + 1, title: g.title, bounding: [g.x, g.y, g.w, g.h].map(Math.round), color: g.color, font_size: 24, flags: {} })),
  }
}

/**
 * O pedido de API: o que o motor executa (sem notas, reroutes, Set e Get, nem nós pulados ou silenciados).
 * @param {FlowNode[]} nodes @param {FlowEdge[]} edges @param {Catalog} catalog
 */
export const toApi = (nodes, edges, catalog) => toPrompt(nodes, edges, catalog)

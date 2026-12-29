// @ts-check
// O que cada nó tem além do que roda (nome, cor, recolhido, seed nova a cada execução), alinhar e as abas de fluxo no navegador.
// Puro, para rodar nos testes.

/** @typedef {import('./graph.mjs').FlowNode} FlowNode */
/** @typedef {import('./graph.mjs').Catalog} Catalog */
/** @typedef {{ title?: string, color?: string, collapsed?: boolean, random?: string[], step?: Record<string, 1 | -1> }} Look */
// random: os campos que mudam a cada execução. step: desses, os que andam de um em um em vez de sortear ("increment" e "decrement" no ComfyUI).

/** Só os campos de forma válida: o arquivo pode ter vindo de qualquer lugar. @param {any} n @returns {Look} */
export function lookOf(n) {
  const title = typeof n?.title === 'string' ? n.title.trim().slice(0, 60) : ''
  const random = Array.isArray(n?.random) ? n.random.filter((/** @type {unknown} */ r) => typeof r === 'string') : []
  const step = Object.fromEntries(Object.entries(n?.step ?? {}).filter(([k, by]) => random.includes(k) && Math.abs(/** @type {number} */ (by)) === 1))
  return {
    ...(title ? { title } : {}),
    ...(typeof n?.color === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(n.color) ? { color: n.color } : {}),
    ...(n?.collapsed === true ? { collapsed: true } : {}),
    ...(random.length ? { random } : {}),
    ...(Object.keys(step).length ? { step } : {}),
  }
}

/** Campos de seed de um nó, também os revelados por um combo. @param {import('./graph.mjs').InputDef[]} inputs @returns {import('./graph.mjs').InputDef[]} */
const seeds = inputs => inputs.flatMap(i => [...(i.widget?.control ? [i] : []), ...Object.values(i.dynamic ?? {}).flatMap(seeds)])

/**
 * Seed nova nos campos marcados, antes de rodar: a que aparece no nó é a do resultado. Devolve só os nós que mudam.
 * @param {FlowNode[]} nodes @param {Catalog} catalog @param {Set<string> | null} only só os nós que vão rodar
 * @param {(() => number) | null} [dice] de 0 a 1; null: só os que andam de um em um @param {boolean} [all] sem nenhum campo marcado, todas as seeds (rodar várias vezes)
 * @param {number} [turn] quantos passos andam os que vão de um em um @returns {Map<string, Record<string, number>>}
 */
export function freshSeeds(nodes, catalog, only, dice = Math.random, all = false, turn = 0) {
  const out = new Map()
  const every = all && !nodes.some(n => n.random?.length && (!only || only.has(n.id)))
  for (const n of nodes) {
    if ((!every && !n.random?.length) || (only && !only.has(n.id))) continue
    const fields = seeds(catalog[n.type]?.inputs ?? []).filter(i => (n.step?.[i.name] ? turn : dice && (every || n.random?.includes(i.name))))
    const next = (/** @type {import('./graph.mjs').InputDef} */ { name, widget }) => {
      const by = n.step?.[name]
      if (by) return Math.min(widget?.max ?? Infinity, Math.max(widget?.min ?? 0, Number(n.values[name] ?? widget?.default ?? 0) + by * turn))
      // Até 2^32, como no resto do app: cabe em todo gerador do motor.
      return Math.floor(/** @type {() => number} */ (dice)() * Math.min(widget?.max ?? Infinity, 2 ** 32 - 1))
    }
    if (fields.length) out.set(n.id, Object.fromEntries(fields.map(i => [i.name, next(i)])))
  }
  return out
}

/** @typedef {{ id: string, x: number, y: number, w: number, h: number }} Box */
/**
 * Alinhar pela esquerda ou pelo topo, ou pôr em linha ou coluna na ordem em que estão.
 * @param {Box[]} boxes @param {'left' | 'top' | 'row' | 'column'} how @returns {Map<string, { x: number, y: number }>}
 */
export function arrange(boxes, how) {
  const x = Math.min(...boxes.map(b => b.x))
  const y = Math.min(...boxes.map(b => b.y))
  if (how === 'left' || how === 'top') return new Map(boxes.map(b => [b.id, how === 'left' ? { x, y: b.y } : { x: b.x, y }]))
  const out = new Map()
  let at = how === 'row' ? x : y
  for (const b of [...boxes].sort((a, c) => (how === 'row' ? a.x - c.x : a.y - c.y))) {
    out.set(b.id, how === 'row' ? { x: at, y } : { x, y: at })
    at += (how === 'row' ? b.w : b.h) + 40
  }
  return out
}

// Abas: a lista numa chave e cada fluxo na dele, para uma mudança regravar só o fluxo aberto.
const LIST = 'frames.flow.tabs'
const ONE = 'frames.flow.v2' // até a 0.17.0 havia um fluxo só
const keyOf = (/** @type {string} */ id) => `frames.flow.tab.${id}`
/** Abaixo disto o texto dos nós fica com menos de 8 px. */
const WHOLE = 0.6
/**
 * O que mostrar ao enquadrar: o fluxo inteiro, se couber com 60% ou mais; senão o começo dele, neste zoom. Centralizar o que não cabe
 * deixava os primeiros nós atrás da barra.
 * @param {{ x: number, y: number, width: number, height: number }[]} boxes os nós (pelo menos um)
 * @param {{ width: number, height: number }} room o espaço livre na tela, sem as barras @param {number} zoom
 */
export function framed(boxes, room, zoom) {
  const x = Math.min(...boxes.map(b => b.x))
  const w = Math.max(...boxes.map(b => b.x + b.width)) - x
  const bottom = Math.max(...boxes.map(b => b.y + b.height))
  const y = Math.min(...boxes.map(b => b.y))
  if (room.width >= w * WHOLE && room.height >= (bottom - y) * WHOLE) return { x, y, width: w, height: bottom - y }
  const width = Math.min(w, room.width / zoom)
  // O alto dos nós que aparecem, não o do fluxo: o canto do desenho pode estar vazio.
  const top = Math.min(...boxes.filter(b => b.x <= x + width).map(b => b.y))
  return { x, y: top, width, height: Math.min(bottom - top, room.height / zoom) }
}

export const MAX_TABS = 12

/** @typedef {{ name: string, dirty?: boolean, nodes: FlowNode[], edges: import('./graph.mjs').FlowEdge[], groups: import('./import.mjs').FlowGroup[], subs?: import('./subgraph.mjs').Sub[] }} Doc */
/** @typedef {{ id: string, name: string, dirty: boolean }} Tab */
/** @typedef {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>} Store */

/** @param {Store} store @param {string} key @returns {Doc | null} */
const readDoc = (store, key) => {
  try {
    const d = JSON.parse(store.getItem(key) ?? 'null')
    // Sem nome era guardado como "Sem título" até a 0.3.0.
    return Array.isArray(d?.nodes) && d.nodes.length ? { name: d.name && d.name !== 'Sem título' ? String(d.name) : '', dirty: d.dirty === true, nodes: d.nodes, edges: d.edges ?? [], groups: d.groups ?? [], ...(Array.isArray(d.subs) && d.subs.length ? { subs: d.subs } : {}) } : null
  } catch {
    return null // estragado: fica de fora, as outras abas abrem
  }
}
/** @param {Store} store @param {string} id */
export const readTab = (store, id) => readDoc(store, keyOf(id))
/** Falso quando não coube (o navegador guarda uns 5 MB). @param {Store} store @param {string} id @param {Doc} doc */
export function writeTab(store, id, doc) {
  try {
    store.setItem(keyOf(id), JSON.stringify(doc))
    return true
  } catch {
    return false
  }
}
/** @param {Store} store @param {string} id */
export const dropTab = (store, id) => store.removeItem(keyOf(id))
/** @param {Store} store @param {string[]} ids @param {string} active */
export function writeTabs(store, ids, active) {
  try {
    store.setItem(LIST, JSON.stringify({ ids, active }))
  } catch {
    // sem espaço: a lista de antes continua valendo
  }
}
/** As abas da última vez; o fluxo único de antes das abas vira a primeira. @param {Store} store @returns {{ tabs: Tab[], active: string }} */
export function readTabs(store) {
  /** @type {any} */
  let list = null
  try {
    list = JSON.parse(store.getItem(LIST) ?? 'null')
  } catch {
    // lista estragada: começa de novo
  }
  const ids = Array.isArray(list?.ids) ? list.ids.filter((/** @type {unknown} */ i) => typeof i === 'string').slice(0, MAX_TABS) : []
  /** @type {Tab[]} */
  const tabs = ids.flatMap((/** @type {string} */ id) => {
    const d = readTab(store, id)
    return d ? [{ id, name: d.name, dirty: !!d.dirty }] : []
  })
  if (!tabs.length) {
    const old = readDoc(store, ONE)
    // Não se sabe se foi salvo em arquivo: conta como não salvo, para nada tomar o lugar dele sem perguntar.
    if (old && writeTab(store, 't1', { ...old, dirty: true })) store.removeItem(ONE)
    tabs.push({ id: 't1', name: old?.name ?? '', dirty: !!old })
  }
  return { tabs, active: tabs.some(t => t.id === list?.active) ? list.active : tabs[0].id }
}

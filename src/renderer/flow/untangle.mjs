// @ts-check
// Um fluxo do ComfyUI chega com posições pensadas para os nós de lá, menores que os daqui. Só quando isso poria um nó em cima de outro,
// o espaço que falta é aberto: quem vem depois anda para a direita e para baixo, e o que estava alinhado continua alinhado. Puro e testado.
import { drawnSize } from './graph.mjs'

/** @typedef {import('./graph.mjs').FlowNode} FlowNode @typedef {import('./graph.mjs').NodeDef} NodeDef @typedef {import('./import.mjs').FlowGroup} FlowGroup */
/** @typedef {{ x: number, y: number, w: number, h: number }} Box */

/** O espaço entre dois nós: o do arquivo, até este tanto (cabe o nome de um grupo no meio), e nunca menos que o mínimo. */
const MAX_GAP = 90
const MIN_GAP = 16

const meets = (/** @type {Box} */ a, /** @type {Box} */ b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const covers = (/** @type {Box} */ g, /** @type {Box} */ b) => {
  const [x, y] = [b.x + b.w / 2, b.y + b.h / 2]
  return x >= g.x && x <= g.x + g.w && y >= g.y && y <= g.y + g.h
}

/**
 * Um nó, ou um grupo em volta dos nós dele (os índices).
 * @typedef {{ old: Box, w: number, h: number, inside?: number[] }} Item
 */

/**
 * Onde cada um começa e termina num eixo. Ninguém anda menos que quem vem antes, então ninguém troca de lugar.
 * @param {Item[]} items @param {'x' | 'y'} at @param {'w' | 'h'} size @param {(i: number, j: number) => boolean} apart i termina antes de j começar, e os dois não podem se encostar
 */
function along(items, at, size, apart) {
  const start = items.map(i => i.old[at])
  /** @type {(i: number) => number} */
  const end = i => {
    const { old, inside } = items[i]
    if (!inside) return start[i] + items[i][size]
    // O grupo continua em volta dos nós dele, com a folga que tinha.
    return Math.max(start[i] + old[size], ...inside.map(n => end(n) + Math.max(10, Math.min(40, old[at] + old[size] - items[n].old[at] - items[n].old[size]))))
  }
  const order = items.map((_, i) => i).sort((a, b) => items[a].old[at] - items[b].old[at])
  let most = 0
  for (const [k, j] of order.entries()) {
    for (const i of order.slice(0, k)) {
      const gap = items[j].old[at] - items[i].old[at] - items[i].old[size]
      if (gap >= 0 && apart(i, j)) most = Math.max(most, end(i) + Math.max(MIN_GAP, Math.min(MAX_GAP, gap)) - items[j].old[at])
    }
    start[j] = items[j].old[at] + most
  }
  return { start, end: items.map((_, i) => end(i)) }
}

/**
 * @param {FlowNode[]} nodes @param {FlowGroup[]} groups
 * @param {(n: FlowNode) => { w: number, h: number } | null} sizeInFile o tamanho dele no arquivo; null: não diz
 * @param {(n: FlowNode) => NodeDef | undefined} defOf
 * @returns {{ nodes: FlowNode[], groups: FlowGroup[] }}
 */
export function untangle(nodes, groups, sizeInFile, defOf) {
  /** @type {Item[]} */
  const drawn = nodes.map(n => {
    const now = drawnSize(n, defOf(n))
    return { old: { ...n.position, ...now, ...sizeInFile(n) }, ...now }
  })
  const now = drawn.map(d => ({ ...d.old, w: d.w, h: d.h }))
  // O que já estava um em cima do outro no arquivo, a pessoa pôs assim.
  if (!drawn.some((a, i) => drawn.some((b, j) => j > i && meets(now[i], now[j]) && !meets(a.old, b.old)))) return { nodes, groups }
  const items = [...drawn, ...groups.map(g => ({ old: g, w: g.w, h: g.h, inside: drawn.flatMap((d, i) => (covers(g, d.old) ? [i] : [])) }))]
  const x = along(items, 'x', 'w', (i, j) => items[i].old.y < items[j].old.y + items[j].old.h && items[j].old.y < items[i].old.y + items[i].old.h)
  const y = along(items, 'y', 'h', (i, j) => x.start[i] < x.end[j] && x.start[j] < x.end[i])
  return {
    nodes: nodes.map((n, i) => ({ ...n, position: { x: x.start[i], y: y.start[i] } })),
    groups: groups.map((g, k) => {
      const i = nodes.length + k
      return { ...g, x: x.start[i], y: y.start[i], w: x.end[i] - x.start[i], h: y.end[i] - y.start[i] }
    }),
  }
}

// @ts-check
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { drawnSize, parseCatalog } from '../src/renderer/flow/graph.mjs'
import { importFlow } from '../src/renderer/flow/import.mjs'
import { withSubs } from '../src/renderer/flow/subgraph.mjs'
import { untangle } from '../src/renderer/flow/untangle.mjs'

const catalog = parseCatalog(JSON.parse(readFileSync(new URL('./fixtures/catalog.json', import.meta.url), 'utf8')))
/** @typedef {{ x: number, y: number, w: number, h: number }} Box */
const meets = (/** @type {Box} */ a, /** @type {Box} */ b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const node = (/** @type {string} */ id, /** @type {number} */ x, /** @type {number} */ y) => ({ id, type: 'x', position: { x, y }, values: {} })
const group = (/** @type {Box} */ box) => ({ id: 'g', title: 'g', color: '#fff', ...box })
// Sem definição, o nó daqui mede 300 x 120.
const small = () => ({ w: 200, h: 50 })

test('fluxos de verdade: nenhum nó em cima de outro que o arquivo não tenha posto assim', () => {
  const dir = new URL('./fixtures/comfy/', import.meta.url)
  for (const f of readdirSync(dir).filter(f => f.endsWith('.json'))) {
    const file = JSON.parse(readFileSync(new URL(f, dir), 'utf8'))
    const flow = importFlow(file, catalog, { folded: true })
    const known = withSubs(catalog, flow.subs)
    for (const [k, plane] of [flow, ...flow.subs].entries()) {
      const source = k ? file.definitions.subgraphs.find((/** @type {any} */ s) => s.id === flow.subs[k - 1].id) : file
      const old = new Map(source.nodes.map((/** @type {any} */ n) => [String(n.id), { x: n.pos[0], y: n.pos[1], w: n.size[0], h: n.size[1] }]))
      const now = plane.nodes.filter(n => old.has(n.id)).map(n => ({ id: n.id, ...n.position, ...drawnSize(n, known[n.type]) }))
      for (const [i, a] of now.entries()) for (const b of now.slice(i + 1)) assert.ok(!meets(a, b) || meets(/** @type {any} */ (old.get(a.id)), /** @type {any} */ (old.get(b.id))), `${f}: ${a.id} em cima de ${b.id}`)
    }
  }
})

test('o que cabe fica onde estava; o que não cabe anda, alinhado, e o grupo vai junto', () => {
  const far = [node('a', 0, 0), node('b', 400, 0)]
  assert.deepEqual(untangle(far, [], small, () => undefined).nodes, far)
  // Duas colunas de dois: a da direita anda inteira, e a linha de baixo também.
  const got = untangle([node('a', 0, 0), node('b', 0, 90), node('c', 220, 0), node('d', 220, 90)], [group({ x: 210, y: -40, w: 220, h: 200 })], small, () => undefined)
  const at = Object.fromEntries(got.nodes.map(n => [n.id, n.position]))
  assert.deepEqual([at.a, at.b.x, at.c.y, at.d.x, at.d.y], [{ x: 0, y: 0 }, 0, 0, at.c.x, at.b.y])
  assert.ok(at.c.x >= 316 && at.b.y >= 136)
  const [g] = got.groups
  assert.ok(g.x <= at.c.x && g.x + g.w >= at.c.x + 300 && g.y <= 0 && g.y + g.h >= at.d.y + 120)
})

test('nó posto em cima de outro no arquivo continua lá, e grupos não se cobrem', () => {
  const piled = [node('a', 0, 0), node('b', 20, 10)]
  assert.deepEqual(untangle(piled, [], small, () => undefined).nodes, piled)
  const got = untangle([node('a', 0, 0), node('b', 210, 0), node('c', 0, 130)], [group({ x: -10, y: -40, w: 430, h: 100 }), group({ x: -10, y: 80, w: 430, h: 110 })], small, () => undefined)
  assert.ok(!meets(got.groups[0], got.groups[1]))
})

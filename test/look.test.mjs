// O que o editor guarda além do que roda: nome, cor, recolhido e seed nova; alinhar; as abas no navegador.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { toWorkflow } from '../src/renderer/flow/export.mjs'
import { parseCatalog, toPrompt } from '../src/renderer/flow/graph.mjs'
import { importFlow, toFramesFile } from '../src/renderer/flow/import.mjs'
import { arrange, dropTab, freshSeeds, lookOf, MAX_TABS, readTab, readTabs, writeTab, writeTabs } from '../src/renderer/flow/look.mjs'

const catalog = parseCatalog(JSON.parse(readFileSync(new URL('./fixtures/catalog.json', import.meta.url), 'utf8')))
const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/comfy/image_sdxl_simple.json', import.meta.url), 'utf8'))
const looks = nodes => nodes.map(lookOf)
/** localStorage de mentira, com limite de tamanho. */
const memory = (max = Infinity) => {
  const m = new Map()
  return {
    getItem: k => m.get(k) ?? null,
    removeItem: k => void m.delete(k),
    setItem: (k, v) => {
      if ([...m].reduce((a, [key, x]) => a + (key === k ? 0 : x.length), v.length) > max) throw new Error('QuotaExceededError')
      m.set(k, v)
    },
    keys: () => [...m.keys()],
  }
}

test('nome, cor, recolhido e seed nova: vão e voltam pelo .frames e pelo ComfyUI, sem mudar o que roda', () => {
  const got = importFlow(fixture(), catalog)
  const sampler = got.nodes.find(n => catalog[n.type]?.inputs.some(i => i.widget?.control))
  const seed = catalog[sampler.type].inputs.find(i => i.widget?.control).name
  const nodes = got.nodes.map(({ title, color, collapsed, random, ...n }) => (n.id === sampler.id ? { ...n, title: 'Meu amostrador', color: '#223344', collapsed: true, random: [seed] } : n))
  const frames = importFlow(JSON.parse(JSON.stringify(toFramesFile('x', nodes, got.edges, got.groups))), catalog)
  assert.deepEqual(looks(frames.nodes), looks(nodes))
  const wf = JSON.parse(JSON.stringify(toWorkflow(nodes, got.edges, got.groups, catalog)))
  const saved = wf.nodes.find(n => n.title === 'Meu amostrador')
  assert.equal(saved.flags.collapsed, true)
  assert.ok(saved.widgets_values.includes('randomize'))
  assert.ok(!wf.nodes.some(n => n !== saved && (n.widgets_values ?? []).includes?.('randomize')), 'só a seed marcada')
  const back = importFlow(wf, catalog)
  assert.deepEqual(looks(back.nodes), looks(nodes))
  assert.deepEqual(toPrompt(nodes, got.edges, catalog), toPrompt(got.nodes, got.edges, catalog), 'a aparência não muda o pedido')
})

test('arquivo estranho: aparência de tipo errado fica de fora', () => {
  assert.deepEqual(lookOf({ title: 3, color: 'url(x)', collapsed: 'sim', random: 'seed' }), {})
  assert.deepEqual(lookOf({ title: '  ', color: '#12', random: [1, 'seed'] }), { random: ['seed'] })
  assert.deepEqual(lookOf(null), {})
  assert.equal(lookOf({ title: 'a'.repeat(200) }).title.length, 60)
})

test('seed nova: só nos campos marcados e nos nós que vão rodar, dentro do limite do campo', () => {
  const cat = { K: { inputs: [{ name: 'seed', widget: { control: true, max: 2 ** 64 } }, { name: 'steps', widget: {} }] }, P: { inputs: [{ name: 's', widget: { control: true, max: 10 } }] } }
  const nodes = [{ id: '1', type: 'K', values: {}, random: ['seed', 'steps'] }, { id: '2', type: 'P', values: {}, random: ['s'] }, { id: '3', type: 'K', values: {} }, { id: '4', type: 'sumiu', values: {}, random: ['seed'] }]
  const all = freshSeeds(nodes, cat, null, () => 0.999999999)
  assert.deepEqual([...all.keys()], ['1', '2'])
  assert.deepEqual(Object.keys(all.get('1')), ['seed'], 'steps não é seed')
  assert.ok(Number.isSafeInteger(all.get('1').seed) && all.get('1').seed < 2 ** 32 && all.get('2').s < 10)
  assert.deepEqual([...freshSeeds(nodes, cat, new Set(['2'])).keys()], ['2'])
})

test('alinhar e pôr em linha ou coluna, na ordem em que estão', () => {
  const b = [{ id: 'b', x: 300, y: 50, w: 100, h: 80 }, { id: 'a', x: 10, y: 90, w: 200, h: 40 }]
  assert.deepEqual(Object.fromEntries(arrange(b, 'left')), { b: { x: 10, y: 50 }, a: { x: 10, y: 90 } })
  assert.deepEqual(Object.fromEntries(arrange(b, 'top')), { b: { x: 300, y: 50 }, a: { x: 10, y: 50 } })
  assert.deepEqual(Object.fromEntries(arrange(b, 'row')), { a: { x: 10, y: 50 }, b: { x: 250, y: 50 } })
  assert.deepEqual(Object.fromEntries(arrange(b, 'column')), { b: { x: 10, y: 50 }, a: { x: 10, y: 170 } })
})

test('abas: guardam, voltam, e o fluxo único de antes vira a primeira', () => {
  const doc = name => ({ name, dirty: true, nodes: [{ id: '1', type: 'K', position: { x: 0, y: 0 }, values: {} }], edges: [], groups: [] })
  const s = memory()
  assert.deepEqual(readTabs(s), { tabs: [{ id: 't1', name: '', dirty: false }], active: 't1' }, 'primeira vez')
  s.setItem('frames.flow.v2', JSON.stringify({ ...doc('Antigo'), dirty: undefined }))
  assert.equal(readTabs(s).tabs[0].name, 'Antigo')
  assert.equal(readTab(s, 't1').name, 'Antigo')
  assert.equal(s.getItem('frames.flow.v2'), null, 'depois de guardado no lugar novo')
  writeTab(s, 'b', doc('B'))
  writeTabs(s, ['t1', 'b', 'perdida'], 'b')
  assert.deepEqual(readTabs(s), { tabs: [{ id: 't1', name: 'Antigo', dirty: true }, { id: 'b', name: 'B', dirty: true }], active: 'b' })
  dropTab(s, 'b')
  assert.equal(readTabs(s).active, 't1', 'a aberta sumiu: a primeira')
  s.setItem('frames.flow.tab.t1', '{estragado')
  assert.equal(readTabs(s).tabs.length, 1, 'aba estragada não impede abrir')
  s.setItem('frames.flow.tabs', 'null')
  assert.equal(readTabs(s).tabs[0].id, 't1')
  const many = Array.from({ length: 20 }, (_, i) => `m${i}`)
  for (const id of many) writeTab(s, id, doc(id))
  writeTabs(s, many, 'm0')
  assert.equal(readTabs(s).tabs.length, MAX_TABS)
})

test('sem espaço no navegador: diz que não coube e o fluxo antigo não se perde', () => {
  const s = memory(400)
  const old = { name: 'Antigo', nodes: [{ id: '1', type: 'K', values: { t: 'x'.repeat(280) } }], edges: [], groups: [] }
  s.setItem('frames.flow.v2', JSON.stringify(old))
  readTabs(s)
  assert.ok(s.getItem('frames.flow.v2'), 'não coube no lugar novo: fica no antigo')
  assert.equal(writeTab(s, 'z', { ...old, name: 'z' }), false)
})

test('rodar várias vezes: sem nenhuma seed marcada, all sorteia as que vão ao motor', async () => {
  const { freshSeeds } = await import('../src/renderer/flow/look.mjs')
  const field = (name, control) => ({ name, optional: false, widget: { kind: 'int', accepts: 'INT', default: 0, ...(control ? { control } : {}) } })
  const catalog = /** @type {any} */ ({ K: { inputs: [field('seed', true), field('steps')] }, S: { inputs: [field('steps')] } })
  const node = (id, type, more) => /** @type {any} */ ({ id, type, position: { x: 0, y: 0 }, values: {}, ...more })
  const list = [node('1', 'K'), node('2', 'S'), node('3', 'K')]
  assert.equal(freshSeeds(list, catalog, null, () => 0.5).size, 0)
  assert.deepEqual([...freshSeeds(list, catalog, null, () => 0.5, true)], [['1', { seed: 2147483647 }], ['3', { seed: 2147483647 }]])
  // Com uma marcada, a escolha da pessoa vale: só ela muda.
  assert.deepEqual([...freshSeeds([node('1', 'K', { random: ['seed'] }), node('3', 'K')], catalog, null, () => 0.5, true).keys()], ['1'])
})

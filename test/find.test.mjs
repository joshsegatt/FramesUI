// @ts-check
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { find, indexed } from '../src/renderer/flow/find.mjs'
import { parseCatalog } from '../src/renderer/flow/graph.mjs'
import { flatten, fromWorkflow } from '../src/renderer/flow/import.mjs'
import { toWorkflow } from '../src/renderer/flow/export.mjs'
import { dropPort, plug } from '../src/renderer/flow/ports.mjs'
import { IN, reseed } from '../src/renderer/flow/subgraph.mjs'

const list = [
  indexed('LoraLoader', ['Load LoRA', 'lora apply lora', 'LoraLoader', 'model/loaders'], 2),
  indexed('CLIPTextEncode', ['CLIP Text Encode (Prompt)', 'prompt positive prompt', 'CLIPTextEncode', 'conditioning']),
  indexed('KSampler', ['KSampler', 'sampler denoise', 'KSampler', 'sampling'], 2),
  indexed('KSamplerSelect', ['KSamplerSelect', '', 'KSamplerSelect', 'sampling/samplers']),
]
test('busca de nós: ordem livre, apelido, erro de digitação e o nome exato na frente', () => {
  assert.equal(find(list, 'lora loader')[0], 'LoraLoader')
  assert.equal(find(list, 'positive')[0], 'CLIPTextEncode')
  assert.deepEqual(['ksampelr', 'ksamplr', 'smapler'].map(q => find(list, q)[0]), ['KSampler', 'KSampler', 'KSampler'])
  assert.deepEqual(find(list, 'ksampler'), ['KSampler', 'KSamplerSelect'])
  assert.deepEqual(find(list, 'vae'), [])
})

test('busca de modelos: pedaços do nome do arquivo', () => {
  const files = ['wan2.2_ti2v_5B_fp16.safetensors', 'flux-2-klein-4b-fp8.safetensors', 'z_image_turbo_bf16.safetensors'].map(f => indexed(f, [f]))
  assert.deepEqual(['klein fp8', '5b wan2.2', 'turbo z'].map(q => find(files, q)), [['flux-2-klein-4b-fp8.safetensors'], ['wan2.2_ti2v_5B_fp16.safetensors'], ['z_image_turbo_bf16.safetensors']])
})

const catalog = parseCatalog({
  Seeded: { input: { required: { seed: ['INT', { default: 0, min: 0, max: 9, control_after_generate: true }] } }, output: ['INT'], search_aliases: ['dice'] },
  Old: { deprecated: true },
  Paid: { python_module: 'comfy_api_nodes.nodes_x' },
})
test('nó obsoleto ou de serviço pago fica no catálogo, fora da busca', () => {
  assert.deepEqual([catalog.Seeded.hidden, catalog.Old.hidden, catalog.Paid.hidden, catalog.Seeded.aliases], [undefined, true, true, ['dice']])
})

test('a seed que sobe ou desce um a cada execução abre, roda e volta ao arquivo assim', () => {
  const file = (/** @type {string} */ after) => ({ nodes: [{ id: 1, type: 'Seeded', pos: [0, 0], size: [200, 80], widgets_values: [4, after] }], links: [] })
  const run = (/** @type {string} */ after, /** @type {number} */ turn, dice = null) => reseed(fromWorkflow(file(after), catalog), catalog, null, false, dice, turn).nodes[0].values.seed
  assert.deepEqual([run('increment', 0), run('increment', 1), run('increment', 9), run('decrement', 1), run('decrement', 9), run('fixed', 1), run('randomize', 1)], [4, 5, 9, 3, 0, 4, 4])
  for (const after of ['increment', 'decrement', 'randomize', 'fixed']) {
    const flow = fromWorkflow(file(after), catalog)
    assert.deepEqual(toWorkflow(flow.nodes, flow.edges, flow.groups, catalog, flow.subs).nodes[0].widgets_values, [4, after])
  }
})

test('a seed que soma um continua somando quando a porta dela sai, volta e o subgrafo se desfaz', () => {
  const inner = { id: 5, type: 'Seeded', pos: [0, 0], size: [200, 80], inputs: [{ name: 'seed', type: 'INT', widget: { name: 'seed' }, link: 1 }], widgets_values: [4, 'increment'] }
  const sub = { id: 's', name: 's', inputs: [{ name: 'seed', type: 'INT' }], outputs: [], nodes: [inner], links: [{ id: 1, origin_id: -10, origin_slot: 0, target_id: 5, target_slot: 0, type: 'INT' }], inputNode: { bounding: [-300, 0, 100, 60] }, outputNode: { bounding: [400, 0, 100, 60] } }
  const flow = fromWorkflow({ nodes: [{ id: 1, type: 's', pos: [0, 0], size: [200, 80], inputs: [], widgets_values: [] }], links: [], definitions: { subgraphs: [sub] } }, catalog)
  assert.deepEqual(flow.nodes[0].step, { seed: 1 })
  assert.ok(flow.subs[0].nodes.every(n => !('step' in n)), 'o passo ficou também no campo de dentro')
  assert.deepEqual(flatten(flow).nodes[0].step, { seed: 1 })
  const dropped = dropPort(flow, ['1'], 'inputs', 0)
  const seeded = (/** @type {typeof flow | typeof dropped} */ f) => f.subs[0].nodes.find(n => n.type === 'Seeded')
  assert.deepEqual([seeded(dropped)?.step, dropped.nodes[0].step], [{ seed: 1 }, undefined])
  const back = plug(dropped, ['1'], { source: IN, sourceHandle: 'o0', target: '5', targetHandle: 'i:seed' }, catalog, 'INT')
  assert.deepEqual([back?.nodes[0].step, back && seeded(/** @type {any} */ (back))?.step], [{ seed: 1 }, undefined])
})

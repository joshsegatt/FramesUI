import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { nodesToRun, phaseOf, tally } from '../src/engine/progress.mjs'
import { parseCatalog, toPrompt } from '../src/renderer/flow/graph.mjs'
import { importFlow } from '../src/renderer/flow/import.mjs'

test('phaseOf: a etapa pelo tipo do nó', () => {
  const cases = {
    KSampler: 'sample',
    SamplerCustomAdvanced: 'sample',
    KSamplerSelect: null,
    CLIPTextEncode: 'read',
    TextEncodeQwenImageEdit: 'read',
    VAEEncode: 'see',
    VAEDecode: 'decode',
    VAEDecodeTiled: 'decode',
    SaveImage: 'save',
    PreviewImage: 'save',
    CreateVideo: 'video',
    SaveVideo: 'video',
    SaveAnimatedWEBP: 'video',
    FramesSaveGIF: 'video',
    ImageUpscaleWithModel: 'upscale',
    UpscaleModelLoader: 'load',
    LatentUpscaleBy: null,
    CheckpointLoaderSimple: 'load',
    UNETLoader: 'load',
    CLIPLoader: 'load',
    // A entrada da pessoa não é "abrindo o modelo".
    LoadImage: null,
    LoadVideo: null,
    EmptyLatentImage: null,
    WanImageToVideo: null,
    '': null,
  }
  for (const [type, want] of Object.entries(cases)) assert.equal(phaseOf(type), want, type)
  assert.equal(phaseOf(/** @type {any} */ (undefined)), null)
})

const known = { SaveImage: { output_node: true }, PreviewImage: { output_node: true }, KSampler: { output_node: false } }

test('nodesToRun: a saída e o que ela precisa; nó solto não conta', () => {
  const graph = {
    1: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'a.safetensors' } },
    2: { class_type: 'CLIPTextEncode', inputs: { text: 'fox', clip: ['1', 1] } },
    3: { class_type: 'EmptyLatentImage', inputs: { width: 512, height: 512, batch_size: 1 } },
    4: { class_type: 'KSampler', inputs: { model: ['1', 0], positive: ['2', 0], negative: ['2', 0], latent_image: ['3', 0], seed: 1 } },
    5: { class_type: 'VAEDecode', inputs: { samples: ['4', 0], vae: ['1', 2] } },
    6: { class_type: 'SaveImage', inputs: { images: ['5', 0], filename_prefix: 'Frames' } },
    // Solto: o motor não roda.
    7: { class_type: 'LoraLoaderModelOnly', inputs: { model: ['1', 0], lora_name: 'x', strength_model: 1 } },
  }
  assert.deepEqual([...nodesToRun(graph, known)].sort(), ['1', '2', '3', '4', '5', '6'])
  // Sem catálogo: todos.
  assert.equal(nodesToRun(graph).size, 7)
  assert.equal(nodesToRun(graph, {}).size, 7)
  // Lista de valores que parece ligação mas aponta para id que não existe no pedido não puxa nada.
  const odd = { 1: { class_type: 'SaveImage', inputs: { images: ['9', 0], sizes: [512, 768] } } }
  assert.deepEqual([...nodesToRun(odd, known)], ['1'])
})

test('nodesToRun: fluxos prontos de verdade do motor, convertidos como a aba Imagem faz, com o catálogo real', () => {
  const raw = JSON.parse(readFileSync(new URL('./fixtures/catalog.json', import.meta.url), 'utf8'))
  const catalog = parseCatalog(raw)
  for (const name of ['image_sdxl_simple.json', 'image_z_image_turbo.json', 'templates-character_sheet.json']) {
    const { nodes, edges } = importFlow(JSON.parse(readFileSync(new URL(`./fixtures/comfy/${name}`, import.meta.url), 'utf8')), catalog)
    const { prompt } = toPrompt(nodes, edges, catalog)
    const ids = Object.keys(prompt)
    const run = nodesToRun(prompt, raw)
    // Toda saída do pedido entra, e todo nó que entra é a saída ou alimenta uma.
    const outs = ids.filter(id => raw[prompt[id].class_type]?.output_node)
    assert.ok(outs.length > 0, `${name}: sem saída`)
    for (const id of outs) assert.ok(run.has(id), `${name}: saída ${id} fora`)
    assert.ok(run.size > outs.length && run.size <= ids.length, `${name}: ${run.size} de ${ids.length}`)
    // Cada nó contado tem um caminho até uma saída.
    const feeds = new Map(ids.map(id => [id, Object.values(prompt[id].inputs ?? {}).filter(v => Array.isArray(v) && prompt[String(v[0])]).map(v => String(v[0]))]))
    const reach = new Set(outs)
    for (let grew = true; grew; ) {
      grew = false
      for (const id of [...reach]) for (const src of feeds.get(id) ?? []) if (!reach.has(src)) (reach.add(src), (grew = true))
    }
    assert.deepEqual([...run].sort(), [...reach].sort(), name)
  }
})

test('tally: o nó termina quando o motor passa para o seguinte; cache chega de uma vez', () => {
  const t = tally(new Set(['1', '2', '3', '4']))
  assert.deepEqual(t.state(), { done: 0, total: 4 })
  assert.deepEqual(t.cached(['1', 2]), { done: 2, total: 4 })
  assert.deepEqual(t.executing('3'), { done: 2, total: 4 }) // começou, não terminou
  // Nó expandido pelo motor (fora da lista) não conta, mas fecha o anterior.
  assert.deepEqual(t.executing('3.0.1'), { done: 3, total: 4 })
  assert.deepEqual(t.executing('4'), { done: 3, total: 4 })
  assert.deepEqual(t.executing(null), { done: 4, total: 4 })
  // Repetido não conta duas vezes.
  assert.deepEqual(t.cached(['1', '4']), { done: 4, total: 4 })
  assert.deepEqual(t.executing(null), { done: 4, total: 4 })
})

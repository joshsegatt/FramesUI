import assert from 'node:assert/strict'
import test from 'node:test'
import { againIfPassing, engineError, OUT_OF_MEMORY, passingError, txt2img } from '../src/engine/client.mjs'
import { memoryArgs, memoryMode } from '../src/engine/run.mjs'

test('falta de memória na placa vira instrução; outros erros mantêm a mensagem do nó', () => {
  const oom = engineError({ node_id: '3', node_type: 'KSampler', exception_type: 'torch.OutOfMemoryError', exception_message: 'HIP out of memory. Tried to allocate 2.00 GiB' })
  assert.equal(oom.message, OUT_OF_MEMORY)
  assert.equal(oom.nodeErrors['3'], OUT_OF_MEMORY)
  const other = engineError({ node_id: '5', node_type: 'VAEDecode', exception_message: 'shape mismatch' })
  assert.match(other.message, /VAEDecode: shape mismatch/)
})

test('modo de memória: automático vai para Economia só em placa de até 8 GB', () => {
  assert.equal(memoryMode('auto', 8), 'economy')
  assert.equal(memoryMode('auto', 16), 'max')
  assert.equal(memoryMode('auto', 0), 'max', 'placa ainda desconhecida')
  assert.equal(memoryMode('economy', 24), 'economy')
  assert.equal(memoryMode('max', 6), 'max')
  assert.ok(memoryArgs('economy').includes('--fp8_e4m3fn-unet'))
  assert.deepEqual(memoryArgs('max'), [])
  // AMD no Windows: metade da placa de folga, até 8 GB; NVIDIA e placa desconhecida ficam como estavam.
  assert.deepEqual(memoryArgs('max', 'AMD Radeon RX 9070', 16), ['--vram-headroom', '8'])
  assert.deepEqual(memoryArgs('economy', 'AMD Radeon RX 7600', 8).slice(-2), ['--vram-headroom', '2'], 'placa de 8 GB: folga de 2 GB')
  assert.deepEqual(memoryArgs('max', 'AMD Radeon RX 7900 XTX', 24), ['--vram-headroom', '8'])
  assert.deepEqual(memoryArgs('max', 'NVIDIA GeForce RTX 4060', 8), [])
  assert.deepEqual(memoryArgs('max', 'AMD Radeon RX 9070', 0), [])
})

test('txt2img liga todos os nós a nós que existem', () => {
  const graph = txt2img({ ckpt: 'm.safetensors', prompt: 'um gato', seed: 7 })
  for (const [id, node] of Object.entries(graph)) {
    for (const [name, value] of Object.entries(node.inputs)) {
      if (Array.isArray(value)) assert.ok(value[0] in graph, `${id}.${name} aponta para "${value[0]}", que não existe`)
    }
  }
  assert.equal(graph.sampler.inputs.seed, 7)
  assert.equal(graph.pos.inputs.text, 'um gato')
})

test('parsePreview lê prévia simples (evento 1, JPEG)', async () => {
  const { parsePreview } = await import('../src/engine/client.mjs')
  const buf = new ArrayBuffer(11)
  const view = new DataView(buf)
  view.setUint32(0, 1)
  view.setUint32(4, 1)
  new Uint8Array(buf, 8).set([0xff, 0xd8, 0xff])
  const p = parsePreview(buf)
  assert.equal(p?.mime, 'image/jpeg')
  assert.deepEqual([...p.bytes], [0xff, 0xd8, 0xff])
})

test('parsePreview lê prévia com metadados (evento 4) e o prompt_id', async () => {
  const { parsePreview } = await import('../src/engine/client.mjs')
  const meta = Buffer.from(JSON.stringify({ prompt_id: 'abc', image_type: 'image/png' }))
  const buf = new ArrayBuffer(8 + meta.length + 2)
  const view = new DataView(buf)
  view.setUint32(0, 4)
  view.setUint32(4, meta.length)
  new Uint8Array(buf, 8).set(meta)
  new Uint8Array(buf, 8 + meta.length).set([1, 2])
  const p = parsePreview(buf)
  assert.equal(p?.promptId, 'abc')
  assert.equal(p?.mime, 'image/png')
  assert.deepEqual([...p.bytes], [1, 2])
})

test('parsePreview ignora outros eventos e pacotes curtos ou cortados', async () => {
  const { parsePreview } = await import('../src/engine/client.mjs')
  const other = new ArrayBuffer(12)
  new DataView(other).setUint32(0, 3)
  assert.equal(parsePreview(other), null)
  assert.equal(parsePreview(new ArrayBuffer(4)), null)
  const cut = new ArrayBuffer(10)
  new DataView(cut).setUint32(0, 4)
  new DataView(cut).setUint32(4, 999)
  assert.equal(parsePreview(cut), null)
})

test('txt2img com LoRA põe o LoRA entre o modelo e o resto do grafo', () => {
  const graph = txt2img({ ckpt: 'm.safetensors', prompt: 'x', seed: 1, batch: 3, lora: { name: 'estilo.safetensors', strength: 0.8 } })
  assert.deepEqual(graph.lora.inputs.model, ['ckpt', 0])
  assert.deepEqual(graph.sampler.inputs.model, ['lora', 0])
  assert.deepEqual(graph.pos.inputs.clip, ['lora', 1])
  assert.deepEqual(graph.neg.inputs.clip, ['lora', 1])
  assert.equal(graph.lora.inputs.strength_model, 0.8)
  assert.equal(graph.latent.inputs.batch_size, 3)
  for (const [id, node] of Object.entries(graph)) {
    for (const [name, value] of Object.entries(node.inputs)) {
      if (Array.isArray(value)) assert.ok(value[0] in graph, `${id}.${name} aponta para "${value[0]}", que não existe`)
    }
  }
})

test('txt2img sem LoRA não cria o nó', () => {
  const graph = txt2img({ ckpt: 'm.safetensors', prompt: 'x', seed: 1 })
  assert.equal('lora' in graph, false)
  assert.deepEqual(graph.sampler.inputs.model, ['ckpt', 0])
})

test('prova na AMD: placa simulada menor e folga escolhida', async () => {
  const { simulatedCard } = await import('../src/engine/run.mjs')
  assert.deepEqual(simulatedCard(16, '8'), { vramGb: 8, reserve: 8 })
  assert.deepEqual(simulatedCard(16, undefined), { vramGb: 16, reserve: 0 }, 'sem a variável, a placa de verdade')
  assert.deepEqual(simulatedCard(8, '12'), { vramGb: 8, reserve: 0 }, 'não simula placa maior que a real')
  assert.deepEqual(memoryArgs('max', 'AMD Radeon RX 9070', 8), ['--vram-headroom', '2'], 'placa de 8 GB: folga de 2 GB (medida na RX 9070 simulada)')
  assert.deepEqual(memoryArgs('max', 'AMD Radeon RX 9070', 12), ['--vram-headroom', '6'], 'de 12 GB: metade, a melhor medida')
  assert.deepEqual(memoryArgs('max', 'AMD Radeon RX 9070', 16), ['--vram-headroom', '8'])
  assert.deepEqual(memoryArgs('max', 'AMD Radeon RX 9070', 8, { headroom: 1.5, reserve: 8 }), ['--vram-headroom', '1.5', '--reserve-vram', '8'])
  assert.deepEqual(memoryArgs('max', 'NVIDIA GeForce RTX 5070 Ti', 16, { headroom: 2 }), [], 'na NVIDIA não há folga')
})

test('erro do motor na troca de modelo (IndexError em free_memory) roda de novo uma vez só', async () => {
  // O erro como veio da RX 9070 (2026-12-16), Juggernaut e depois Anima.
  const seen = { node_id: '3', node_type: 'KSampler', exception_type: 'IndexError', exception_message: 'list index out of range', traceback: ['  File "comfy/sampler_helpers.py", line 201, in prepare_sampling\n', '  File "comfy/model_management.py", line 917, in free_memory\n    if current_loaded_models[i].model.is_dynamic() and for_dynamic:\n'] }
  assert.equal(passingError(seen), true)
  assert.equal(engineError(seen).passing, true)
  assert.equal(passingError({ ...seen, traceback: ['  File "nodes.py", in load\n'] }), false, 'outro IndexError não se repete')
  assert.equal(passingError({ exception_type: 'RuntimeError', exception_message: 'x', traceback: ['in free_memory'] }), false)
  let n = 0
  const passing = () => Object.assign(new Error('x'), { passing: true })
  assert.equal(await againIfPassing(async () => (++n === 1 ? Promise.reject(passing()) : 'ok')), 'ok')
  assert.equal(n, 2)
  n = 0
  await assert.rejects(againIfPassing(async () => (n++, Promise.reject(passing()))))
  assert.equal(n, 2, 'só uma vez a mais')
  n = 0
  await assert.rejects(againIfPassing(async () => (n++, Promise.reject(new Error('outro')))))
  assert.equal(n, 1, 'outro erro não se repete')
  n = 0
  const ctrl = new AbortController()
  ctrl.abort()
  await assert.rejects(againIfPassing(async () => (n++, Promise.reject(passing())), ctrl.signal))
  assert.equal(n, 1, 'cancelado não repete')
})

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { txt2img } from '../src/engine/client.mjs'
import { compatible, fromPrompt, parseCatalog, toPrompt } from '../src/renderer/flow/graph.mjs'

// Recorte real do /object_info do motor.
const catalog = parseCatalog(JSON.parse(readFileSync(new URL('./fixtures/catalog.json', import.meta.url), 'utf8')))

test('catálogo separa ligações de campos e lê limites e opções', () => {
  const ks = catalog.KSampler
  assert.equal(ks.inputs.find(i => i.name === 'model')?.link, 'MODEL')
  const seed = ks.inputs.find(i => i.name === 'seed')?.widget
  assert.equal(seed?.kind, 'int')
  assert.ok((seed?.max ?? 0) <= Number.MAX_SAFE_INTEGER, 'seed de 2^64 vira inteiro seguro')
  assert.equal(ks.inputs.find(i => i.name === 'sampler_name')?.widget?.kind, 'combo')
  assert.ok(ks.inputs.find(i => i.name === 'sampler_name')?.widget?.options?.includes('euler'))
  assert.deepEqual(catalog.CheckpointLoaderSimple.outputs.map(o => o.type), ['MODEL', 'CLIP', 'VAE'])
  assert.equal(catalog.SaveImage.outputNode, true)
  assert.equal(catalog.CLIPTextEncode.inputs.find(i => i.name === 'text')?.widget?.multiline, true)
})

test('catálogo não mostra o nome do motor', () => {
  const text = JSON.stringify(catalog)
  assert.equal(/ComfyUI/.test(text), false)
  assert.equal(catalog.SaveImage.inputs.find(i => i.name === 'filename_prefix')?.widget?.default, 'Frames')
  assert.match(catalog.SaveImage.description, /FramesUI/, 'nos textos, o nome do app é FramesUI')
})

test('ida e volta: pedido do motor -> editor -> pedido igual', () => {
  const prompt = txt2img({ ckpt: 'juggernautXL_v8Rundiffusion.safetensors', prompt: 'a fox', negative: 'blurry', seed: 42 })
  const { nodes, edges } = fromPrompt(prompt, catalog)
  assert.equal(nodes.length, 7)
  assert.equal(edges.length, 9)
  const back = toPrompt(nodes, edges, catalog)
  assert.deepEqual(back.errors, {})
  assert.deepEqual(back.prompt, prompt)
})

test('layout põe cada nó numa coluna depois dos que o alimentam', () => {
  const { nodes } = fromPrompt(txt2img({ ckpt: 'm', prompt: 'x', seed: 1 }), catalog)
  const x = Object.fromEntries(nodes.map(n => [n.id, n.position.x]))
  assert.ok(x.ckpt < x.pos && x.pos < x.sampler && x.sampler < x.decode && x.decode < x.save)
})

test('nó solto e incompleto fica fora do pedido; entrada obrigatória faltando acusa o nó', () => {
  const { nodes, edges } = fromPrompt(txt2img({ ckpt: 'm', prompt: 'x', seed: 1 }), catalog)
  const loose = { id: 'solto', type: 'VAEDecode', position: { x: 0, y: 0 }, values: {} }
  const ok = toPrompt([...nodes, loose], edges, catalog)
  assert.equal('solto' in ok.prompt, false)
  assert.deepEqual(ok.errors, {})

  const cut = edges.filter(e => !(e.target === 'decode' && e.targetHandle === 'i:vae'))
  const bad = toPrompt(nodes, cut, catalog)
  assert.match(bad.errors.decode, /vae/)
})

test('sem nó de saída o editor avisa antes de chamar o motor', () => {
  const { errors } = toPrompt([{ id: 'a', type: 'EmptyLatentImage', position: { x: 0, y: 0 }, values: {} }], [], catalog)
  assert.match(errors[''], /Save image/)
})

test('compatibilidade de tipos', () => {
  assert.ok(compatible('MODEL', 'MODEL'))
  assert.ok(compatible('IMAGE', '*'))
  assert.ok(compatible('INT', 'INT,FLOAT'))
  assert.equal(compatible('MODEL', 'CLIP'), false)
})

test('layout não sobrepõe nós da mesma coluna', async () => {
  const { nodeHeight } = await import('../src/renderer/flow/graph.mjs')
  const { nodes } = fromPrompt(txt2img({ ckpt: 'm', prompt: 'x', seed: 1 }), catalog)
  const byCol = new Map()
  for (const n of nodes) byCol.set(n.position.x, [...(byCol.get(n.position.x) ?? []), n])
  for (const col of byCol.values()) {
    col.sort((a, b) => a.position.y - b.position.y)
    for (let i = 1; i < col.length; i++) {
      assert.ok(col[i].position.y >= col[i - 1].position.y + nodeHeight(catalog[col[i - 1].type]), `${col[i].id} sobrepõe ${col[i - 1].id}`)
    }
  }
})

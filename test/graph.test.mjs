import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { txt2img } from '../src/engine/client.mjs'
import { toWorkflow } from '../src/renderer/flow/export.mjs'
import { runnable, compatible, defaultValues, feeds, fromPrompt, parseCatalog, portFor, toPrompt } from '../src/renderer/flow/graph.mjs'
import { importFlow } from '../src/renderer/flow/import.mjs'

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

// Fluxo padrão (txt2img) com mais um ramo: Decodificar -> Inverter -> Salvar.
function withBranch(mode) {
  const { nodes, edges } = fromPrompt(txt2img({ ckpt: 'm.safetensors', prompt: 'a fox', seed: 3 }), catalog)
  const decode = nodes.find(n => n.type === 'VAEDecode')
  const extra = [
    { id: 'inv', type: 'ImageInvert', position: { x: 0, y: 0 }, values: {}, ...(mode ? { mode } : {}) },
    { id: 'save2', type: 'SaveImage', position: { x: 0, y: 0 }, values: { filename_prefix: 'b' } },
  ]
  const links = [
    { id: 'a', source: decode.id, sourceHandle: 'o0', target: 'inv', targetHandle: 'i:image' },
    { id: 'b', source: 'inv', sourceHandle: 'o0', target: 'save2', targetHandle: 'i:images' },
  ]
  return { nodes: [...nodes, ...extra], edges: [...edges, ...links], decode }
}

test('nó silenciado não roda, nem o que depende dele; o resto do fluxo roda', () => {
  const { nodes, edges } = withBranch(2)
  const { prompt, errors } = toPrompt(nodes, edges, catalog)
  assert.deepEqual(errors, {})
  assert.equal('inv' in prompt, false)
  assert.equal('save2' in prompt, false)
  assert.ok(Object.values(prompt).some(n => n.class_type === 'SaveImage'), 'o Salvar do ramo principal roda')
})

test('nó pulado: a saída vem da entrada do mesmo tipo', () => {
  const { nodes, edges, decode } = withBranch(4)
  const { prompt, errors } = toPrompt(nodes, edges, catalog)
  assert.deepEqual(errors, {})
  assert.equal('inv' in prompt, false)
  assert.deepEqual(prompt.save2.inputs.images, [decode.id, 0])
})

test('reroutes encadeados levam a ligação à origem; reroute em círculo não trava', () => {
  const { nodes, edges, decode } = withBranch()
  const r = id => ({ id, type: 'Reroute', position: { x: 0, y: 0 }, values: {} })
  const chain = edges.filter(e => e.id !== 'b').concat([
    { id: 'r1', source: 'inv', sourceHandle: 'o0', target: 'ra', targetHandle: 'i:in' },
    { id: 'r2', source: 'ra', sourceHandle: 'o0', target: 'rb', targetHandle: 'i:in' },
    { id: 'r3', source: 'rb', sourceHandle: 'o0', target: 'save2', targetHandle: 'i:images' },
  ])
  const { prompt } = toPrompt([...nodes, r('ra'), r('rb')], chain, catalog)
  assert.deepEqual(prompt.save2.inputs.images, ['inv', 0])
  assert.deepEqual(prompt.inv.inputs.image, [decode.id, 0])
  assert.equal('ra' in prompt || 'rb' in prompt, false)
  const loop = edges.filter(e => e.id !== 'b').concat([
    { id: 'x1', source: 'ra', sourceHandle: 'o0', target: 'rb', targetHandle: 'i:in' },
    { id: 'x2', source: 'rb', sourceHandle: 'o0', target: 'ra', targetHandle: 'i:in' },
    { id: 'x3', source: 'rb', sourceHandle: 'o0', target: 'save2', targetHandle: 'i:images' },
  ])
  const looped = toPrompt([...nodes, r('ra'), r('rb')], loop, catalog)
  assert.match(looped.errors.save2, /images/)
})

test('nota fica no editor e não vai ao motor', () => {
  const { nodes, edges } = withBranch()
  const { prompt, errors } = toPrompt([...nodes, { id: 'memo', type: 'Note', position: { x: 0, y: 0 }, values: { text: 'oi' } }], edges, catalog)
  assert.deepEqual(errors, {})
  assert.equal('memo' in prompt, false)
})

test('rodar até um nó que não é de saída: o caminho até ele entra, mesmo sem saída depois dele', () => {
  const at = { x: 0, y: 0 }
  const nodes = [
    { id: 'a', type: 'EmptyLatentImage', position: at, values: {} },
    { id: 'v', type: 'VAELoader', position: at, values: { vae_name: 'x.safetensors' } },
    { id: 'd', type: 'VAEDecode', position: at, values: {} },
  ]
  const edges = [
    { id: 'e1', source: 'a', sourceHandle: 'o0', target: 'd', targetHandle: 'i:samples' },
    { id: 'e2', source: 'v', sourceHandle: 'o0', target: 'd', targetHandle: 'i:vae' },
  ]
  // Antes: sem saída nenhuma, o pedido saía vazio (só a saída temporária, ligada a um nó que não estava nele).
  const alone = toPrompt(nodes, edges, catalog, ['d'])
  assert.deepEqual(Object.keys(alone.prompt).sort(), ['a', 'd', 'v'])
  assert.deepEqual(alone.errors, {})
  // Com uma saída em outro galho: o galho do nó entra também.
  const more = [...nodes, { id: 'l2', type: 'EmptyImage', position: at, values: {} }, { id: 's', type: 'SaveImage', position: at, values: {} }]
  const other = toPrompt(more, [...edges, { id: 'e3', source: 'l2', sourceHandle: 'o0', target: 's', targetHandle: 'i:images' }], catalog, ['d'])
  assert.ok('d' in other.prompt && 'a' in other.prompt && 'v' in other.prompt)
  // Sem alvo, continua pedindo uma saída.
  assert.match(toPrompt(nodes, edges, catalog).errors[''], /Save image/)
})

test('ligação solta no vazio: o ponto do nó novo que ela encaixa, o do mesmo tipo antes do que aceita qualquer um', async () => {
  const { portFor, VIRTUAL } = await import('../src/renderer/flow/graph.mjs')
  const widget = accepts => ({ kind: 'int', accepts, default: 0 })
  const def = (inputs, outputs) => ({ type: 'X', title: 'X', category: '', description: '', outputNode: false, inputs, outputs: outputs.map(type => ({ name: type, type })) })
  const mix = def([{ name: 'any', optional: false, link: '*' }, { name: 'n', optional: false, widget: widget('INT') }, { name: 'image', optional: false, link: 'IMAGE' }], ['MASK', 'IMAGE'])
  // De uma saída: procura uma entrada; de uma entrada: procura uma saída.
  assert.equal(portFor(mix, 'IMAGE', 'input'), 'i:image')
  assert.equal(portFor(mix, 'INT', 'input'), 'i:n')
  assert.equal(portFor(mix, 'LATENT', 'input'), 'i:any')
  assert.equal(portFor(mix, 'IMAGE', 'output'), 'o1')
  assert.equal(portFor(mix, 'IMAGE,MASK', 'output'), 'o0')
  assert.equal(portFor(mix, 'LATENT', 'output'), null)
  assert.equal(portFor(def([], []), '*', 'input'), null)
  assert.equal(portFor(VIRTUAL.Note, 'IMAGE', 'input'), null)
  assert.equal(portFor(VIRTUAL.Reroute, 'IMAGE', 'input'), 'i:in')
  // Campo sem ponto de ligação e entrada que cresce.
  assert.equal(portFor(def([{ name: 's', optional: false, widget: { ...widget('INT'), socketless: true } }], []), 'INT', 'input'), null)
  assert.equal(portFor(def([{ name: 'v', optional: false, grow: { type: 'IMAGE', names: ['v.a', 'v.b'], min: 1 } }], []), 'IMAGE', 'input'), 'i:v.a')
})

test('Set e Get: em círculo não trava; Get silenciado desliga quem precisa dele e solta só a entrada opcional', () => {
  const n = (id, type, name, more = {}) => ({ id, type, position: { x: 0, y: 0 }, values: { name }, ...more })
  const { nodes, edges, decode } = withBranch()
  const wired = from => edges.filter(e => e.id !== 'b').concat([
    { id: 'x1', source: from, sourceHandle: 'o0', target: 's', targetHandle: 'i:value' },
    { id: 'x2', source: 'g', sourceHandle: 'o0', target: 'save2', targetHandle: 'i:images' },
  ])
  const set = n('s', 'SetNode', 'a')
  assert.match(toPrompt([...nodes, set, n('g', 'GetNode', 'a')], wired('g'), catalog).errors.save2, /images/)
  assert.deepEqual(toPrompt([...nodes, set, n('g', 'GetNode', 'a')], wired(decode.id), catalog).prompt.save2.inputs.images, [decode.id, 0])
  const muted = toPrompt([...nodes, set, n('g', 'GetNode', 'a', { mode: 2 })], wired(decode.id), catalog)
  assert.deepEqual(muted.errors, {})
  assert.equal('save2' in muted.prompt, false)
  assert.ok(Object.keys(muted.prompt).length > 0, 'o resto do fluxo continua rodando')
  assert.equal(feeds(n('g', 'GetNode', ''), [n('s', 'SetNode', '')], wired(decode.id)), undefined)
})

/** @param {string} id @param {string} type @param {Record<string, unknown>} [values] @param {number} [mode] */
const at = (id, type, values = {}, mode) => ({ id, type, position: { x: 0, y: 0 }, values: { ...defaultValues(known[type]), ...values }, ...(mode ? { mode } : {}) })
/** @param {string} source @param {number} out @param {string} target @param {string} input */
const wire = (source, out, target, input) => ({ id: `${source}${out}${target}${input}`, source, sourceHandle: `o${out}`, target, targetHandle: `i:${input}` })
const same = (/** @type {string} */ allowed_types) => ['COMFY_MATCHTYPE_V3', { template: { template_id: 't', allowed_types } }]
// As formas que o motor usa nestes nós, sem os campos que não contam aqui.
const known = {
  ...catalog,
  ...parseCatalog({
    ControlNetApplyAdvanced: { input: { required: { positive: ['CONDITIONING'], negative: ['CONDITIONING'], control_net: ['CONTROL_NET'], image: ['IMAGE'], strength: ['FLOAT', { default: 1 }] } }, output: ['CONDITIONING', 'CONDITIONING'] },
    PreviewAny: { input: { required: { source: ['*', {}] } }, output: ['STRING'], output_node: true },
    ImageBlur: { input: { required: { image: same('IMAGE,MASK'), blur_radius: ['INT', { default: 1 }] } }, output: ['COMFY_MATCHTYPE_V3'], output_matchtypes: ['t'] },
    Any: { input: { required: { model: ['MODEL'], value: ['*'] } }, output: ['*'] },
    Loop: { input: { required: {} }, output: ['COMFY_MATCHTYPE_V3'], output_matchtypes: [null] },
    Batch: { input: { required: { images: ['COMFY_AUTOGROW_V3', { template: { input: { required: { image: same('IMAGE,MASK') } }, prefix: 'image', min: 1 } }] } }, output: ['IMAGE'] },
    Boxes: { input: { required: { editor_state: ['BOXES', { default: [], socketless: true }] } }, output: ['IMAGE'], output_node: true },
    View3D: { input: { required: { viewport_state: ['LOAD_3D', {}] } }, output: [], output_node: true },
    LoadLoraModel: { input: { required: { model: ['MODEL'], loras: ['COMFY_DYNAMICGROUP_V3', { min: 1, max: 20, template: { required: { lora_name: ['COMBO', { options: ['a', 'b'] }], strength: ['FLOAT', { default: 1 }] } } }] } }, output: ['MODEL'] },
  }),
}

test('nó pulado: cada saída recebe a entrada da mesma posição, e o negativo não vira o positivo', () => {
  const nodes = [at('p', 'CLIPTextEncode', { text: 'cat' }), at('n', 'CLIPTextEncode', { text: 'ugly' }), at('c', 'ControlNetApplyAdvanced', {}, 4), at('k', 'KSampler'), at('v', 'VAEDecode'), at('s', 'SaveImage')]
  const edges = [wire('p', 0, 'c', 'positive'), wire('n', 0, 'c', 'negative'), wire('c', 0, 'k', 'positive'), wire('c', 1, 'k', 'negative'), wire('k', 0, 'v', 'samples'), wire('v', 0, 's', 'images')]
  const { k } = toPrompt(nodes, edges, known).prompt
  assert.deepEqual([k.inputs.positive, k.inputs.negative], [['p', 0], ['n', 0]])
  // A entrada que corresponde está solta: nada passa, em vez de ir a outra.
  const loose = toPrompt(nodes, edges.filter(e => e.source !== 'n'), known).prompt.k
  assert.deepEqual([loose.inputs.positive, loose.inputs.negative], [['p', 0], undefined])
})

test('nó pulado que aceita qualquer tipo, ou que repete o que entra, deixa passar', () => {
  const text = [at('t', 'CLIPTextEncode'), at('a', 'PreviewAny', {}, 4), at('b', 'PreviewAny')]
  assert.deepEqual(toPrompt(text, [wire('t', 0, 'a', 'source'), wire('a', 0, 'b', 'source')], known).prompt.b.inputs.source, ['t', 0])
  // A imagem passa pela porta de qualquer tipo, mas não serve ao texto de quem recebe: fica o texto escrito no nó.
  const photo = runnable([at('i', 'LoadImage'), at('a', 'PreviewAny', {}, 4), at('t', 'CLIPTextEncode', { text: 'um farol' })], [wire('i', 0, 'a', 'source'), wire('a', 0, 't', 'text')], known)
  assert.deepEqual(photo.edges, [])
  const blur = toPrompt([at('i', 'LoadImage'), at('x', 'ImageBlur', {}, 4), at('s', 'SaveImage')], [wire('i', 0, 'x', 'image'), wire('x', 0, 's', 'images')], known)
  assert.deepEqual([blur.errors, blur.prompt.s.inputs.images], [{}, ['i', 0]])
})

test('nó pulado com saída de qualquer tipo entrega o que serve a quem recebe', () => {
  const nodes = [at('u', 'CheckpointLoaderSimple'), at('i', 'LoadImage'), at('a', 'Any', {}, 4), at('s', 'SaveImage')]
  const { prompt } = toPrompt(nodes, [wire('u', 0, 'a', 'model'), wire('i', 0, 'a', 'value'), wire('a', 0, 's', 'images')], known)
  assert.deepEqual(prompt.s.inputs.images, ['i', 0])
})

test('a saída que repete o tipo do que entra liga no que a entrada aceita', () => {
  const out = known.ImageBlur.outputs[0].type
  assert.equal(out, 'IMAGE,MASK')
  assert.ok(compatible(out, 'IMAGE') && compatible(out, 'MASK') && compatible(out, out) && !compatible(out, 'LATENT'))
  assert.equal(known.Loop.outputs[0].type, '*')
  assert.ok(portFor(known.Batch, 'IMAGE', 'input'), 'na lista que cresce também')
  assert.equal(portFor(known.SaveImage, out, 'input'), 'i:images')
})

test('valor que é uma lista vai embrulhado ao motor, onde lista quer dizer ligação, e volta', () => {
  const boxes = [{ x: 1, y: 2 }]
  const { prompt } = toPrompt([at('b', 'Boxes', { editor_state: boxes })], [], known)
  assert.deepEqual(prompt.b.inputs, { editor_state: { __value__: boxes } })
  assert.deepEqual(fromPrompt(prompt, known).nodes[0].values.editor_state, boxes)
})

test('o que o visor de 3D escreve não é uma ligação que falta', () => {
  assert.deepEqual(toPrompt([at('v', 'View3D')], [], known), { prompt: { v: { class_type: 'View3D', inputs: { viewport_state: {} } } }, errors: {} })
})

test('linhas de LoRA: cada uma com os campos dela, sem a conta no pedido, e de volta', () => {
  const nodes = [at('m', 'CheckpointLoaderSimple'), at('l', 'LoadLoraModel', { loras: 2, 'loras.1.lora_name': 'b', 'loras.1.strength': 0.5 })]
  const edges = [wire('m', 0, 'l', 'model')]
  const { prompt, errors } = toPrompt(nodes, edges, known, ['l'])
  assert.deepEqual(errors, {})
  assert.deepEqual(prompt.l.inputs, { model: ['m', 0], 'loras.0.lora_name': 'a', 'loras.0.strength': 1, 'loras.1.lora_name': 'b', 'loras.1.strength': 0.5 })
  assert.deepEqual(fromPrompt(prompt, known).nodes.find(n => n.id === 'l')?.values.loras, '2')
  // No .json do ComfyUI a conta é um número, antes dos campos.
  const file = toWorkflow(nodes, edges, [], known, [])
  assert.deepEqual(file.nodes.find((/** @type {any} */ n) => n.type === 'LoadLoraModel').widgets_values, [2, 'a', 1, 'b', 0.5])
  assert.equal(importFlow(file, known).nodes.find(n => n.type === 'LoadLoraModel')?.values['loras.1.lora_name'], 'b')
})

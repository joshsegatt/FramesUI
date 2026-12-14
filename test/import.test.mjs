import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { txt2img } from '../src/engine/client.mjs'
import { parseCatalog, toPrompt } from '../src/renderer/flow/graph.mjs'
import { importFlow, pngText, readFlowFile, toFramesFile } from '../src/renderer/flow/import.mjs'

// Catálogo e fluxos reais: recorte do /object_info do motor e modelos que vêm com ele.
const catalog = parseCatalog(JSON.parse(readFileSync(new URL('./fixtures/catalog.json', import.meta.url), 'utf8')))
const fixture = name => JSON.parse(readFileSync(new URL(`./fixtures/comfy/${name}`, import.meta.url), 'utf8'))

/** Toda ligação aponta para nós e portas que existem. */
function assertEdgesValid(nodes, edges) {
  const byId = new Map(nodes.map(n => [n.id, n]))
  for (const e of edges) {
    const src = byId.get(e.source)
    const dst = byId.get(e.target)
    assert.ok(src && dst, `ligação ${e.id} aponta para nó inexistente`)
    const out = catalog[src.type]?.outputs[Number(e.sourceHandle.slice(1))]
    const inp = catalog[dst.type]?.inputs.find(i => `i:${i.name}` === e.targetHandle)
    if (catalog[src.type]) assert.ok(out, `${e.id}: saída inexistente`)
    if (catalog[dst.type]) assert.ok(inp, `${e.id}: entrada inexistente`)
  }
}

test('fluxo simples do ComfyUI: nós, ligações e valores dos campos', () => {
  const { nodes, edges, warnings, kind } = importFlow(fixture('image_sdxl_simple.json'), catalog)
  assert.equal(kind, 'comfy')
  assert.equal(nodes.length, 7, 'a nota fica de fora')
  assert.ok(warnings.some(w => /note/.test(w)))
  assertEdgesValid(nodes, edges)
  const ks = nodes.find(n => n.type === 'KSampler')
  // widgets_values: [seed, "randomize", 25, 7, "dpmpp_2m", "karras", 1]: o "randomize" é pulado.
  assert.equal(ks.values.seed, 812045847300606)
  assert.equal(ks.values.steps, 25)
  assert.equal(ks.values.cfg, 7)
  assert.equal(ks.values.sampler_name, 'dpmpp_2m')
  assert.equal(ks.values.scheduler, 'karras')
  assert.equal(ks.values.denoise, 1)
  const { errors } = toPrompt(nodes, edges, catalog)
  assert.deepEqual(errors, {})
})

test('fluxo com subgrafo: o grupo vira nós normais, ligados por dentro e por fora', () => {
  const wf = fixture('image_z_image_turbo.json')
  const subId = wf.definitions.subgraphs[0].id
  const { nodes, edges, warnings } = importFlow(wf, catalog)
  assert.equal(nodes.some(n => n.type === subId), false, 'nó do subgrafo foi aberto')
  assert.ok(nodes.some(n => n.type === 'KSampler') && nodes.some(n => n.type === 'UNETLoader'))
  assertEdgesValid(nodes, edges)
  // A imagem do VAE de dentro chega ao Salvar imagem de fora.
  const save = nodes.find(n => n.type === 'SaveImage')
  const decode = nodes.find(n => n.type === 'VAEDecode')
  assert.ok(edges.some(e => e.source === decode.id && e.target === save.id))
  const { errors } = toPrompt(nodes, edges, catalog)
  assert.deepEqual(errors, {}, `avisos: ${warnings.join(' | ')}`)
  // Reorganizado: nenhum par de nós na mesma posição.
  assert.equal(new Set(nodes.map(n => `${n.position.x},${n.position.y}`)).size, nodes.length)
})

test('passagem (Reroute) some e a ligação vai direto da origem ao destino', () => {
  const { nodes, edges } = importFlow(fixture('templates-character_sheet.json'), catalog)
  assert.equal(nodes.some(n => n.type === 'Reroute'), false)
  const stitch = nodes.find(n => n.type === 'ImageStitch')
  const into = edges.filter(e => e.target === stitch.id).map(e => `${e.source}>${e.targetHandle}`).sort()
  assert.deepEqual(into, ['5>i:image2', '7>i:image1'])
})

test('pedido de API do ComfyUI (o que fica dentro das imagens do Frames) também abre', () => {
  const prompt = txt2img({ ckpt: 'm.safetensors', prompt: 'a fox', seed: 3 })
  const { nodes, edges, kind } = importFlow(prompt, catalog)
  assert.equal(kind, 'comfy-api')
  assert.deepEqual(toPrompt(nodes, edges, catalog).prompt, prompt)
})

test('grupos do ComfyUI viram grupos do Frames (posição, tamanho, nome e cor)', () => {
  const { groups } = importFlow(fixture('image_sdxl_simple.json'), catalog)
  assert.deepEqual(groups, [
    { id: 'g0', title: 'Prompt', color: '#3f789e', x: 520, y: 200, w: 430, h: 570 },
    { id: 'g1', title: 'Image Size', color: '#3f789e', x: 520, y: 800, w: 420, h: 260 },
  ])
})

test('formato do Frames: salvar e abrir devolve o mesmo grafo, com os grupos', () => {
  const { nodes, edges, groups } = importFlow(fixture('image_sdxl_simple.json'), catalog)
  const file = JSON.parse(JSON.stringify(toFramesFile('meu fluxo', nodes, edges, groups)))
  const back = importFlow(file, catalog)
  assert.equal(back.kind, 'frames')
  assert.deepEqual(back.nodes, nodes)
  assert.deepEqual(back.edges, edges)
  assert.deepEqual(back.groups, groups)
  // Grupo com forma inválida num arquivo não entra.
  assert.deepEqual(importFlow({ ...file, groups: [{ title: 'x', x: 'a' }] }, catalog).groups, [])
})

test('campo ligado a outro nó vai ao motor como ligação, não como valor', () => {
  const { nodes, edges } = importFlow(txt2img({ ckpt: 'm', prompt: 'x', seed: 1 }), catalog)
  const linked = [...edges, { id: 'w', source: 'latent', sourceHandle: 'o0', target: 'save', targetHandle: 'i:filename_prefix' }]
  assert.deepEqual(toPrompt(nodes, linked, catalog).prompt.save.inputs.filename_prefix, ['latent', 0])
})

test('arquivo que não é fluxo dá erro claro', () => {
  assert.throws(() => importFlow({ ola: 1 }, catalog), /not a workflow/)
  assert.throws(() => readFlowFile('x.json', new TextEncoder().encode('{quebrado')), /not a valid workflow file/)
})

/** PNG mínimo com blocos de texto (CRC não é conferido na leitura). */
function png(chunks) {
  const parts = [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])]
  for (const [type, data] of [...chunks, ['IEND', new Uint8Array()]]) {
    const head = new Uint8Array(8)
    new DataView(head.buffer).setUint32(0, data.length)
    head.set(new TextEncoder().encode(type), 4)
    parts.push(head, data, new Uint8Array(4))
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) out.set(p, at), (at += p.length)
  return out
}

test('lê o fluxo embutido numa imagem PNG (tEXt e iTXt)', () => {
  const enc = s => new TextEncoder().encode(s)
  const join = (...a) => Uint8Array.from(a.flatMap(x => [...x]))
  const prompt = JSON.stringify(txt2img({ ckpt: 'm', prompt: 'ação', seed: 9 }))
  const bytes = png([
    ['tEXt', join(enc('prompt'), [0], enc(prompt.replace(/[^\x00-\xff]/g, '?')))],
    ['iTXt', join(enc('workflow'), [0, 0, 0], [0], [0], enc(JSON.stringify(fixture('image_sdxl_simple.json'))))],
  ])
  const text = pngText(bytes)
  assert.ok('prompt' in text && 'workflow' in text)
  // Com os dois, vale o fluxo do editor.
  assert.ok(Array.isArray(readFlowFile('img.png', bytes).nodes))
  assert.throws(() => readFlowFile('vazia.png', png([])), /does not contain a workflow/)
})

test('subgrafo que mostra só parte das entradas: casa pelo nome, não pela posição', () => {
  // Subgrafo com 2 entradas (latent, image); o nó mostra só "image", na posição 0.
  const wf = {
    nodes: [
      { id: 1, type: 'LoadImage', inputs: [], outputs: [{ name: 'IMAGE', type: 'IMAGE' }], widgets_values: ['a.png', 'image'] },
      { id: 2, type: 'sub', inputs: [{ name: 'image', type: 'IMAGE', link: 10 }], outputs: [{ name: 'IMAGE', type: 'IMAGE' }] },
      { id: 3, type: 'SaveImage', inputs: [{ name: 'images', type: 'IMAGE', link: 11 }], widgets_values: ['x'] },
    ],
    links: [
      [10, 1, 0, 2, 0, 'IMAGE'],
      [11, 2, 0, 3, 0, 'IMAGE'],
    ],
    definitions: {
      subgraphs: [
        {
          id: 'sub',
          inputs: [{ name: 'latent' }, { name: 'image' }],
          outputs: [{ name: 'IMAGE' }],
          nodes: [
            { id: 5, type: 'PreviewImage', inputs: [{ name: 'images', type: 'IMAGE', link: 20 }] },
            { id: 6, type: 'ImageInvert', inputs: [{ name: 'image', type: 'IMAGE', link: 21 }] },
            { id: 7, type: 'ImageInvert', inputs: [{ name: 'image', type: 'IMAGE', link: 23 }] },
          ],
          links: [
            { id: 20, origin_id: -10, origin_slot: 1, target_id: 5, target_slot: 0 },
            { id: 21, origin_id: -10, origin_slot: 1, target_id: 6, target_slot: 0 },
            { id: 22, origin_id: 6, origin_slot: 0, target_id: -20, target_slot: 0 },
            // "latent" (posição 0) não aparece no nó: não pode herdar a ligação de "image", que está na posição 0 de fora.
            { id: 23, origin_id: -10, origin_slot: 0, target_id: 7, target_slot: 0 },
          ],
        },
      ],
    },
  }
  const { edges } = importFlow(wf, catalog)
  const pairs = edges.map(e => `${e.source}>${e.target}`).sort()
  assert.deepEqual(pairs, ['1>2:5', '1>2:6', '2:6>3'])
})

test('sem o nome do motor: título de grupo e prefixo de arquivo viram Frames; nome de arquivo de modelo não muda', () => {
  const wf = {
    nodes: [
      { id: 1, type: 'SaveImage', inputs: [{ name: 'images', type: 'IMAGE' }], widgets_values: ['video/ComfyUI'] },
      { id: 2, type: 'CheckpointLoaderSimple', inputs: [], outputs: [], widgets_values: ['ComfyUI_modelo.safetensors'] },
    ],
    links: [],
    groups: [{ id: 1, title: 'ComfyUI Step 1', bounding: [0, 0, 100, 100], color: '#3f789e' }],
  }
  const got = importFlow(wf, catalog)
  assert.equal(got.nodes.find(n => n.type === 'SaveImage').values.filename_prefix, 'Frames')
  assert.equal(got.nodes.find(n => n.type === 'CheckpointLoaderSimple').values.ckpt_name, 'ComfyUI_modelo.safetensors')
  assert.equal(got.groups[0].title, 'FramesUI Step 1')
})

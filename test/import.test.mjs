import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { txt2img } from '../src/engine/client.mjs'
import { activeInputs, parseCatalog, toPrompt } from '../src/renderer/flow/graph.mjs'
import { toWorkflow } from '../src/renderer/flow/export.mjs'
import { embedded, importFlow, pngText, readFlowFile, settleNames, toFramesFile } from '../src/renderer/flow/import.mjs'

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
    const linked = new Set(edges.filter(x => x.target === e.target).map(x => x.targetHandle.slice(2)))
    const inp = catalog[dst.type] && activeInputs(catalog[dst.type].inputs, dst.values, linked).find(i => `i:${i.name}` === e.targetHandle)
    if (catalog[src.type]) assert.ok(out, `${e.id}: saída inexistente`)
    if (catalog[dst.type]) assert.ok(inp, `${e.id}: entrada inexistente`)
  }
}

test('fluxo simples do ComfyUI: nós, ligações e valores dos campos', () => {
  const { nodes, edges, warnings, kind } = importFlow(fixture('image_sdxl_simple.json'), catalog)
  assert.equal(kind, 'comfy')
  assert.equal(nodes.length, 8, 'a nota entra no editor')
  const memo = nodes.find(n => n.type === 'MarkdownNote')
  assert.match(String(memo.values.text), /^Guide: \[Subgraph\]/)
  assert.equal(warnings.some(w => /note/.test(w)), false)
  assertEdgesValid(nodes, edges)
  const ks = nodes.find(n => n.type === 'KSampler')
  // widgets_values: [seed, "randomize", 25, 7, "dpmpp_2m", "karras", 1]: o "randomize" é pulado.
  assert.equal(ks.values.seed, 812045847300606)
  assert.equal(ks.values.steps, 25)
  assert.equal(ks.values.cfg, 7)
  assert.equal(ks.values.sampler_name, 'dpmpp_2m')
  assert.equal(ks.values.scheduler, 'karras')
  assert.equal(ks.values.denoise, 1)
  const { prompt, errors } = toPrompt(nodes, edges, catalog)
  assert.deepEqual(errors, {})
  assert.equal(memo.id in prompt, false, 'a nota não vai ao motor')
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

test('passagem (Reroute) fica no editor e, ao rodar, a ligação vai direto da origem ao destino', () => {
  const { nodes, edges } = importFlow(fixture('templates-character_sheet.json'), catalog)
  const reroutes = nodes.filter(n => n.type === 'Reroute')
  assert.ok(reroutes.length > 0)
  assertEdgesValid(nodes, edges)
  // Toda passagem recebe a sua ligação (a entrada dela não tem nome no ComfyUI).
  for (const r of reroutes) assert.ok(edges.some(e => e.target === r.id && e.targetHandle === 'i:in'), `reroute ${r.id} sem entrada`)
  const { prompt } = toPrompt(nodes, edges, catalog)
  const stitch = nodes.find(n => n.type === 'ImageStitch')
  assert.deepEqual(prompt[stitch.id].inputs.image1, ['7', 0])
  assert.deepEqual(prompt[stitch.id].inputs.image2, ['5', 0])
  for (const r of reroutes) assert.equal(r.id in prompt, false)
})

test('nó pulado e silenciado do ComfyUI: ficam no editor com o modo, e rodam como no ComfyUI', () => {
  const wf = fixture('image_sdxl_simple.json')
  const decode = wf.nodes.find(n => n.type === 'VAEDecode')
  const save = wf.nodes.find(n => n.type === 'SaveImage')
  // Um nó a mais entre decodificar e salvar, pulado: a imagem passa direto.
  const inv = { id: 900, type: 'ImageInvert', mode: 4, pos: [0, 0], inputs: [{ name: 'image', type: 'IMAGE', link: 901 }], outputs: [{ name: 'IMAGE', type: 'IMAGE', links: [902] }] }
  const toSave = wf.links.find(l => (Array.isArray(l) ? l[3] : l.target_id) === save.id)
  const links = wf.links.filter(l => l !== toSave).concat([[901, decode.id, 0, 900, 0, 'IMAGE'], [902, 900, 0, save.id, 0, 'IMAGE']])
  const skipped = importFlow({ ...wf, nodes: [...wf.nodes, inv], links }, catalog)
  assert.equal(skipped.nodes.find(n => n.id === '900').mode, 4)
  const p = toPrompt(skipped.nodes, skipped.edges, catalog)
  assert.deepEqual(p.errors, {})
  assert.equal('900' in p.prompt, false)
  assert.deepEqual(p.prompt[String(save.id)].inputs.images, [String(decode.id), 0])
  // Silenciado: não roda, nem o Salvar que depende só dele; sem outra saída, o editor pede uma.
  const muted = importFlow({ ...wf, nodes: [...wf.nodes, { ...inv, mode: 2 }], links }, catalog)
  const q = toPrompt(muted.nodes, muted.edges, catalog)
  assert.deepEqual(q.prompt, {})
  assert.ok(q.errors[''])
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

test('salvar para o ComfyUI e abrir de novo devolve o mesmo fluxo (notas, reroutes, modos e grupos)', async () => {
  const { toWorkflow, toApi } = await import('../src/renderer/flow/export.mjs')
  for (const name of ['image_sdxl_simple.json', 'templates-character_sheet.json']) {
    const got = importFlow(fixture(name), catalog)
    const nodes = got.nodes.map((n, i) => (i === 1 ? { ...n, mode: 4 } : i === 2 ? { ...n, mode: 2 } : n))
    const wf = JSON.parse(JSON.stringify(toWorkflow(nodes, got.edges, got.groups, catalog)))
    assert.equal(wf.version, 0.4)
    assert.ok(wf.nodes.every(n => Number.isInteger(n.id)) && wf.links.every(l => l.length === 6))
    const back = importFlow(wf, catalog)
    assert.equal(back.kind, 'comfy')
    assert.deepEqual(back.warnings, [])
    const id = new Map(nodes.map((n, i) => [n.id, String(i + 1)]))
    assert.deepEqual(
      back.nodes.map(n => [n.type, n.values, n.mode]),
      nodes.map(n => [n.type, n.values, n.mode]),
    )
    const key = e => `${e.source}:${e.sourceHandle}>${e.target}:${e.targetHandle}`
    assert.deepEqual(back.edges.map(key).sort(), got.edges.map(e => key({ ...e, source: id.get(e.source), target: id.get(e.target) })).sort())
    assert.deepEqual(back.groups.map(g => g.title), got.groups.map(g => g.title))
    // O pedido de API é o mesmo que rodaria no editor.
    assert.deepEqual(toApi(nodes, got.edges, catalog), toPrompt(nodes, got.edges, catalog))
  }
})

test('nó de uma extensão que não está no PC: valores, portas e pacote voltam inteiros no arquivo, e valem quando ela é instalada', async () => {
  const { toWorkflow } = await import('../src/renderer/flow/export.mjs')
  const wf = {
    nodes: [
      { id: 1, type: 'LoadImage', pos: [0, 0], inputs: [], outputs: [{ name: 'IMAGE', type: 'IMAGE', links: [1] }, { name: 'MASK', type: 'MASK', links: [] }], widgets_values: ['a.png', 'image'] },
      { id: 2, type: 'FarExtNode', pos: [400, 0], properties: { cnr_id: 'far-ext', ver: '1.2.3' }, inputs: [{ name: 'mask', type: 'MASK', link: null }, { name: 'image', type: 'IMAGE', link: 1 }, { name: 'amount', type: 'INT', widget: { name: 'amount' }, link: null }], outputs: [{ name: 'IMAGE', type: 'IMAGE', links: [2] }], widgets_values: [7, 'randomize', 'nearest'] },
      { id: 3, type: 'SaveImage', pos: [800, 0], inputs: [{ name: 'images', type: 'IMAGE', link: 2 }], outputs: [], widgets_values: ['x'] },
    ],
    links: [[1, 1, 0, 2, 1, 'IMAGE'], [2, 2, 0, 3, 0, 'IMAGE']],
  }
  const got = importFlow(wf, catalog)
  // Passa também pelo arquivo do FramesUI, como a aba guardada.
  const kept = importFlow(JSON.parse(JSON.stringify(toFramesFile('x', got.nodes, got.edges))), catalog)
  const out = JSON.parse(JSON.stringify(toWorkflow(kept.nodes, kept.edges, [], catalog)))
  const far = out.nodes.find(n => n.type === 'FarExtNode')
  assert.deepEqual(far.widgets_values, [7, 'randomize', 'nearest'])
  assert.deepEqual(far.properties, { cnr_id: 'far-ext', ver: '1.2.3' })
  assert.deepEqual(far.inputs.map(i => [i.name, i.type, i.widget?.name]), [['mask', 'MASK', undefined], ['image', 'IMAGE', undefined], ['amount', 'INT', 'amount']])
  assert.deepEqual(far.outputs.map(o => o.type), ['IMAGE'])
  assert.deepEqual(out.links.map(l => l.slice(1)), [[1, 0, 2, 1, 'IMAGE'], [2, 0, 3, 0, 'IMAGE']])
  // Extensão instalada depois: os valores do arquivo entram nos campos.
  const widget = (kind, extra) => ({ kind, accepts: 'INT', default: 0, ...extra })
  const withExt = { ...catalog, FarExtNode: { type: 'FarExtNode', title: 'Far', category: '', description: '', outputNode: false, inputs: [{ name: 'image', optional: false, link: 'IMAGE' }, { name: 'amount', optional: false, widget: widget('int', { control: true }) }, { name: 'mode', optional: false, widget: widget('text') }], outputs: [{ name: 'IMAGE', type: 'IMAGE' }] } }
  const node = importFlow(JSON.parse(JSON.stringify(toFramesFile('x', kept.nodes, kept.edges))), withExt).nodes.find(n => n.type === 'FarExtNode')
  assert.deepEqual([node.values, node.random, node.io], [{ amount: 7, mode: 'nearest' }, ['amount'], undefined])
  // Um nó de salvar que faltava também perde a subpasta e o nome do motor no prefixo, como os outros.
  const saver = { FarSaver: { ...withExt.FarExtNode, type: 'FarSaver', inputs: [{ name: 'filename_prefix', optional: false, widget: widget('text') }] } }
  const io = { inputs: {}, outputs: [], widgets: ['video/ComfyUI'] }
  assert.equal(importFlow(toFramesFile('x', [{ id: '1', type: 'FarSaver', position: { x: 0, y: 0 }, values: {}, io }], []), { ...catalog, ...saver }).nodes[0].values.filename_prefix, 'Frames')
})

test('nó pulado de uma extensão que não está no PC: a entrada ainda passa para a saída do mesmo tipo', () => {
  const wf = fixture('image_sdxl_simple.json')
  const decode = wf.nodes.find(n => n.type === 'VAEDecode')
  const save = wf.nodes.find(n => n.type === 'SaveImage')
  const ext = { id: 900, type: 'SomeMissingUpscaler', mode: 4, pos: [0, 0], inputs: [{ name: 'image', type: 'IMAGE', link: 901 }], outputs: [{ name: 'IMAGE', type: 'IMAGE', links: [902] }], widgets_values: [2] }
  const toSave = wf.links.find(l => (Array.isArray(l) ? l[3] : l.target_id) === save.id)
  const links = wf.links.filter(l => l !== toSave).concat([[901, decode.id, 0, 900, 0, 'IMAGE'], [902, 900, 0, save.id, 0, 'IMAGE']])
  const got = importFlow({ ...wf, nodes: [...wf.nodes, ext], links }, catalog)
  const { prompt, errors } = toPrompt(got.nodes, got.edges, catalog)
  assert.deepEqual(errors, {})
  assert.deepEqual(prompt[String(save.id)].inputs.images, [String(decode.id), 0])
  // O formato do FramesUI guarda os tipos das portas: abrir de novo roda igual.
  const again = importFlow(JSON.parse(JSON.stringify(toFramesFile('x', got.nodes, got.edges))), catalog)
  assert.deepEqual(toPrompt(again.nodes, again.edges, catalog).prompt, prompt)
})

test('Set e Get da KJNodes e botões da rgthree: abrem sem as extensões, e a ligação por nome chega ao motor', () => {
  const wf = structuredClone(fixture('image_sdxl_simple.json'))
  const decode = wf.nodes.find(n => n.type === 'VAEDecode')
  const save = wf.nodes.find(n => n.type === 'SaveImage')
  const toSave = wf.links.find(l => (Array.isArray(l) ? l[3] : l.target_id) === save.id)
  const extra = [
    { id: 900, type: 'SetNode', title: 'Set_foto', flags: { collapsed: true }, pos: [0, 0], inputs: [{ name: 'IMAGE', type: 'IMAGE', link: 901 }], outputs: [{ name: '*', type: '*', links: [] }], widgets_values: ['foto'] },
    { id: 901, type: 'GetNode', title: 'Get_foto', pos: [0, 0], inputs: [], outputs: [{ name: 'IMAGE', type: 'IMAGE', links: [902] }], widgets_values: ['foto'] },
    { id: 902, type: 'Reroute (rgthree)', pos: [0, 0], inputs: [{ name: '', type: '*', link: 902 }], outputs: [{ name: '', type: '*', links: [903] }] },
    { id: 903, type: 'Fast Groups Bypasser (rgthree)', pos: [0, 0], outputs: [{ name: 'OPT_CONNECTION', type: '*', links: null }] },
    { id: 904, type: 'Mute / Bypass Repeater (rgthree)', pos: [0, 0], inputs: [{ name: '', type: '*', link: 904 }] },
  ]
  const links = wf.links.filter(l => l !== toSave).concat([[901, decode.id, 0, 900, 0, 'IMAGE'], [902, 901, 0, 902, 0, 'IMAGE'], [903, 902, 0, save.id, 0, 'IMAGE'], [904, decode.id, 0, 904, 0, '*']])
  const { nodes, edges, warnings } = importFlow({ ...wf, nodes: [...wf.nodes, ...extra], links }, catalog)
  assertEdgesValid(nodes, edges)
  assert.deepEqual(warnings, ['2 controls that skip or mute other nodes were left out; those nodes stay as they were saved.'])
  const set = nodes.find(n => n.type === 'SetNode')
  assert.deepEqual([set.values.name, set.title, set.collapsed], ['foto', 'Set_foto', true])
  const { prompt, errors } = toPrompt(nodes, edges, catalog)
  assert.deepEqual(errors, {})
  assert.deepEqual(prompt[String(save.id)].inputs.images, [String(decode.id), 0])
  assert.equal(Object.values(prompt).some(n => /SetNode|GetNode|Reroute/.test(n.class_type)), false)
  // Salvo para o ComfyUI e aberto de novo: o mesmo pedido.
  const back = importFlow(JSON.parse(JSON.stringify(toWorkflow(nodes, edges, [], catalog))), catalog)
  assert.equal(Object.keys(toPrompt(back.nodes, back.edges, catalog).prompt).length, Object.keys(prompt).length)
  assert.deepEqual(toPrompt(back.nodes, back.edges, catalog).errors, {})
  // Sem o Set de mesmo nome, o erro aparece em quem espera a imagem.
  set.values.name = 'outra'
  assert.match(toPrompt(nodes, edges, catalog).errors[String(save.id)], /images/)
})

test('Set de mesmo nome em dois subgrafos: cada Get segue o seu, e isso sobrevive a exportar e abrir de novo', () => {
  const n = (id, type, name) => ({ id, type, position: { x: 0, y: 0 }, values: { name } })
  const got = settleNames([n('1', 'SetNode', 'm'), n('9:1', 'SetNode', 'm'), n('9:4:1', 'SetNode', 'm'), n('5', 'SetNode', 'm 2'), n('8:1', 'SetNode', 'so'), n('9:4:2', 'GetNode', 'm'), n('9:5:2', 'GetNode', 'm'), n('7:2', 'GetNode', 'm'), n('novo', 'GetNode', 'so'), n('x', 'GetNode', 'nada')], [])
  assert.deepEqual(got.nodes.map(x => x.values.name), ['m', 'm 3', 'm 4', 'm 2', 'so', 'm 4', 'm 3', 'm', 'so', 'nada'])
  assert.deepEqual(settleNames(got.nodes, []).nodes, got.nodes, 'abrir de novo não muda nada')
  const sub = (id, color) => ({
    id, inputs: [], outputs: [{ name: 'IMAGE', type: 'IMAGE' }],
    nodes: [
      { id: 1, type: 'EmptyImage', pos: [0, 0], outputs: [{ name: 'IMAGE', type: 'IMAGE', links: [1] }], widgets_values: [64, 64, 1, color] },
      { id: 2, type: 'SetNode', pos: [0, 0], inputs: [{ name: 'IMAGE', type: 'IMAGE', link: 1 }], outputs: [{ name: '*', type: '*' }], widgets_values: ['foto'] },
      { id: 3, type: 'GetNode', pos: [0, 0], outputs: [{ name: 'IMAGE', type: 'IMAGE', links: [2] }], widgets_values: ['foto'] },
    ],
    links: [{ id: 1, origin_id: 1, origin_slot: 0, target_id: 2, target_slot: 0, type: 'IMAGE' }, { id: 2, origin_id: 3, origin_slot: 0, target_id: -20, target_slot: 0, type: 'IMAGE' }],
  })
  const wf = {
    nodes: [10, 20].flatMap(k => [
      { id: k, type: `sub${k}`, pos: [0, 0], outputs: [{ name: 'IMAGE', type: 'IMAGE', links: [k] }] },
      { id: k + 1, type: 'SaveImage', pos: [0, 0], inputs: [{ name: 'images', type: 'IMAGE', link: k }], widgets_values: [`Frames_${k}`] },
    ]),
    links: [[10, 10, 0, 11, 0, 'IMAGE'], [20, 20, 0, 21, 0, 'IMAGE']],
    definitions: { subgraphs: [sub('sub10', 111), sub('sub20', 222)] },
  }
  // Que imagem chega em cada Salvar, pela cor.
  const colors = flow => {
    const { prompt, errors } = toPrompt(flow.nodes, flow.edges, catalog)
    assert.deepEqual(errors, {})
    return Object.values(prompt).filter(x => x.class_type === 'SaveImage').map(x => [x.inputs.filename_prefix, prompt[x.inputs.images[0]].inputs.color]).sort()
  }
  const want = [['Frames_10', 111], ['Frames_20', 222]]
  const flow = importFlow(wf, catalog)
  assert.deepEqual(colors(flow), want)
  assert.deepEqual(colors(importFlow(JSON.parse(JSON.stringify(toWorkflow(flow.nodes, flow.edges, [], catalog))), catalog)), want)
})

test('.frames salvo antes de o editor ter o Set: a ligação entra na entrada dele', () => {
  const at = { position: { x: 0, y: 0 } }
  const nodes = [
    { id: 'a', type: 'EmptyImage', values: { width: 64, height: 64, batch_size: 1, color: 5 }, ...at },
    { id: 's', type: 'SetNode', values: {}, io: { inputs: { IMAGE: 'IMAGE' }, outputs: ['*'], fields: [], widgets: ['foto'] }, ...at },
    { id: 'g', type: 'GetNode', values: {}, io: { inputs: {}, outputs: ['IMAGE'], fields: [], widgets: ['foto'] }, ...at },
    { id: 'v', type: 'SaveImage', values: { filename_prefix: 'Frames' }, ...at },
  ]
  const edges = [
    { id: '1', source: 'a', sourceHandle: 'o0', target: 's', targetHandle: 'i:IMAGE' },
    { id: '2', source: 'g', sourceHandle: 'o0', target: 'v', targetHandle: 'i:images' },
  ]
  const got = importFlow(toFramesFile('velho', nodes, edges), catalog)
  assertEdgesValid(got.nodes, got.edges)
  assert.deepEqual(toPrompt(got.nodes, got.edges, catalog).prompt.v.inputs.images, ['a', 0])
})

test('rgthree sem a extensão: Seed, Power Lora Loader e Any Switch viram o que o motor tem', () => {
  const cat = structuredClone(catalog)
  cat.LoraLoader.inputs.find(i => i.name === 'lora_name').widget.options = ['estilo\\um.safetensors', 'dois.safetensors']
  const wf = (loras, { clip = true, mode = 0, seed = -1, first = 0 } = {}) => ({
    nodes: [
      { id: 1, type: 'CheckpointLoaderSimple', pos: [0, 0], outputs: [{ name: 'MODEL', type: 'MODEL' }, { name: 'CLIP', type: 'CLIP' }, { name: 'VAE', type: 'VAE' }], widgets_values: ['x.safetensors'] },
      { id: 2, type: 'Power Lora Loader (rgthree)', mode, pos: [300, 0], inputs: [{ name: 'model', type: 'MODEL' }, { name: 'clip', type: 'CLIP' }], outputs: [{ name: 'MODEL', type: 'MODEL' }, { name: 'CLIP', type: 'CLIP' }], widgets_values: [{}, { type: 'PowerLoraLoaderHeaderWidget' }, ...loras, {}, ''] },
      { id: 3, type: 'Seed (rgthree)', pos: [0, 0], outputs: [{ name: 'SEED', type: 'INT' }], widgets_values: [seed, '', '', ''] },
      { id: 4, type: 'CLIPTextEncode', pos: [0, 0], inputs: [{ name: 'clip', type: 'CLIP' }], outputs: [{ name: 'CONDITIONING', type: 'CONDITIONING' }], widgets_values: ['a'] },
      { id: 5, type: 'EmptyLatentImage', mode: first, pos: [0, 0], outputs: [{ name: 'LATENT', type: 'LATENT' }], widgets_values: [512, 512, 1] },
      { id: 6, type: 'EmptyLatentImage', pos: [0, 0], outputs: [{ name: 'LATENT', type: 'LATENT' }], widgets_values: [768, 768, 1] },
      { id: 7, type: 'Any Switch (rgthree)', pos: [0, 0], inputs: ['any_01', 'any_02', 'any_03'].map(name => ({ name, type: 'LATENT' })), outputs: [{ name: '*', type: 'LATENT' }] },
      { id: 8, type: 'KSampler', pos: [0, 0], inputs: ['model', 'positive', 'negative', 'latent_image', 'seed'].map(name => ({ name, type: '*' })), outputs: [{ name: 'LATENT', type: 'LATENT' }], widgets_values: [1, 'fixed', 20, 8, 'euler', 'simple', 1] },
      { id: 9, type: 'VAEDecode', pos: [0, 0], inputs: [{ name: 'samples' }, { name: 'vae' }], outputs: [{ name: 'IMAGE', type: 'IMAGE' }] },
      { id: 10, type: 'SaveImage', pos: [0, 0], inputs: [{ name: 'images' }], widgets_values: ['Frames'] },
    ],
    links: [[1, 1, 0, 2, 0, 'MODEL'], ...(clip ? [[2, 1, 1, 2, 1, 'CLIP'], [3, 2, 1, 4, 0, 'CLIP']] : [[3, 1, 1, 4, 0, 'CLIP']]), [4, 2, 0, 8, 0, 'MODEL'], [5, 4, 0, 8, 1, 'C'], [6, 4, 0, 8, 2, 'C'],
      [7, 5, 0, 7, 0, 'LATENT'], [8, 6, 0, 7, 1, 'LATENT'], [9, 7, 0, 8, 3, 'LATENT'], [10, 3, 0, 8, 4, 'INT'], [11, 8, 0, 9, 0, 'LATENT'], [12, 1, 2, 9, 1, 'VAE'], [13, 9, 0, 10, 0, 'IMAGE']],
  })
  const run = (...a) => {
    const flow = importFlow(wf(...a), cat)
    assert.deepEqual(flow.warnings, [])
    assertEdgesValid(flow.nodes, flow.edges)
    const { prompt, errors } = toPrompt(flow.nodes, flow.edges, cat)
    assert.deepEqual(errors, {})
    return { flow, prompt, k: prompt['8'].inputs }
  }
  const rows = [{ on: true, lora: 'um.safetensors', strength: 0.5, strengthTwo: null }, { on: false, lora: 'x.safetensors', strength: 1 }, { on: true, lora: 'dois', strength: 1, strengthTwo: 0.2 }, { on: true, lora: 'None', strength: 1 }]
  const a = run(rows)
  assert.deepEqual(a.k.model, ['2~3', 0])
  assert.deepEqual(a.prompt['4'].inputs.clip, ['2~3', 1])
  assert.deepEqual(a.prompt['2~3'].inputs, { model: ['2', 0], clip: ['2', 1], lora_name: 'dois.safetensors', strength_model: 1, strength_clip: 0.2 })
  assert.deepEqual(a.prompt['2'].inputs, { model: ['1', 0], clip: ['1', 1], lora_name: 'estilo\\um.safetensors', strength_model: 0.5, strength_clip: 0.5 })
  assert.equal(a.flow.nodes.filter(n => n.type === 'LoraLoader').length, 3, 'a desligada fica no editor, pulada')
  // A seed sorteada, e o primeiro latente que existe.
  assert.deepEqual(a.k.seed, ['3', 0])
  assert.deepEqual(a.flow.nodes.find(n => n.id === '3').random, ['value'])
  assert.deepEqual(a.k.latent_image, ['5', 0])
  assert.deepEqual(run(rows, { first: 2 }).k.latent_image, ['6', 0], 'silenciado o primeiro, vale o segundo')
  assert.deepEqual(run(rows, { first: 4 }).k.latent_image, ['6', 0], 'pulado sem nada para passar, também')
  assert.equal(run(rows, { seed: 77 }).prompt['3'].inputs.value, 77)
  assert.equal(run(rows, { clip: false }).prompt['2'].class_type, 'LoraLoaderModelOnly')
  assert.deepEqual(run([]).k.model, ['1', 0])
  assert.deepEqual(run(rows, { mode: 4 }).k.model, ['1', 0])
  // Exportar e abrir de novo dá o mesmo pedido.
  const again = importFlow(JSON.parse(JSON.stringify(toWorkflow(a.flow.nodes, a.flow.edges, [], cat))), cat)
  const types = p => Object.values(p).map(n => n.class_type).sort()
  assert.deepEqual(types(toPrompt(again.nodes, again.edges, cat).prompt), types(a.prompt))
})

test('mxToolkit sem a extensão: Seed, sliders, Stop e Reroute viram o que o motor tem', () => {
  const wf = (stop = 0) => ({
    nodes: [
      { id: 1, type: 'CheckpointLoaderSimple', pos: [0, 0], outputs: [{ name: 'MODEL', type: 'MODEL' }, { name: 'CLIP', type: 'CLIP' }, { name: 'VAE', type: 'VAE' }], widgets_values: ['x.safetensors'] },
      { id: 2, type: 'CLIPTextEncode', pos: [0, 0], inputs: [{ name: 'clip', type: 'CLIP' }], outputs: [{ name: 'CONDITIONING', type: 'CONDITIONING' }], widgets_values: ['a'] },
      { id: 3, type: 'mxSlider2D', title: 'Tamanho', pos: [10, 20], outputs: [{ name: '', type: 'INT' }, { name: '', type: 'INT' }], widgets_values: [768, 768, 1024, 1024, 0, 0] },
      { id: 4, type: 'EmptyLatentImage', pos: [0, 0], inputs: [{ name: 'width' }, { name: 'height' }], outputs: [{ name: 'LATENT', type: 'LATENT' }], widgets_values: [512, 512, 1] },
      { id: 5, type: 'mxSeed', pos: [0, 0], outputs: [{ name: '', type: 'INT' }], widgets_values: [42913598] },
      // O slider com casas decimais guarda o inteiro arredondado também.
      { id: 6, type: 'mxSlider', title: 'Guidance', pos: [0, 0], outputs: [{ name: '', type: 'FLOAT' }], widgets_values: [3, 3.5, 1] },
      { id: 7, type: 'mxSlider', pos: [0, 0], inputs: [{ name: 'Xi', link: null }, { name: 'Xf', link: null }, { name: 'isfloatX', link: null }], outputs: [{ name: '', type: 'INT' }], widgets_values: [9, 9, 0] },
      { id: 8, type: 'KSampler', pos: [0, 0], inputs: ['model', 'positive', 'negative', 'latent_image', 'seed', 'cfg', 'steps'].map(name => ({ name, type: '*' })), outputs: [{ name: 'LATENT', type: 'LATENT' }], widgets_values: [1, 'fixed', 20, 8, 'euler', 'simple', 1] },
      { id: 9, type: 'mxReroute', pos: [0, 0], inputs: [{ name: '', type: '*' }], outputs: [{ name: '', type: 'LATENT' }] },
      { id: 10, type: 'VAEDecode', pos: [0, 0], inputs: [{ name: 'samples' }, { name: 'vae' }], outputs: [{ name: 'IMAGE', type: 'IMAGE' }] },
      { id: 11, type: 'mxStop', mode: stop, pos: [0, 0], inputs: [{ name: 'In', type: 'IMAGE' }], outputs: [{ name: 'IMAGE', type: 'IMAGE' }] },
      { id: 12, type: 'SaveImage', pos: [0, 0], inputs: [{ name: 'images' }], widgets_values: ['Frames'] },
    ],
    links: [[1, 1, 0, 8, 0, 'MODEL'], [2, 1, 1, 2, 0, 'CLIP'], [3, 2, 0, 8, 1, 'C'], [4, 2, 0, 8, 2, 'C'], [5, 3, 0, 4, 0, 'INT'], [6, 3, 1, 4, 1, 'INT'], [7, 4, 0, 8, 3, 'LATENT'], [8, 5, 0, 8, 4, 'INT'],
      [9, 6, 0, 8, 5, 'FLOAT'], [10, 7, 0, 8, 6, 'INT'], [11, 8, 0, 9, 0, 'LATENT'], [12, 9, 0, 10, 0, 'LATENT'], [13, 1, 2, 10, 1, 'VAE'], [14, 10, 0, 11, 0, 'IMAGE'], [15, 11, 0, 12, 0, 'IMAGE']],
  })
  const flow = importFlow(wf(), catalog)
  assert.deepEqual(flow.warnings, ['1 pause was left out; the workflow runs to the end without stopping there.'])
  assertEdgesValid(flow.nodes, flow.edges)
  const { prompt, errors } = toPrompt(flow.nodes, flow.edges, catalog)
  assert.deepEqual(errors, {})
  const value = ([id, slot]) => [prompt[id].class_type, prompt[id].inputs.value, slot]
  assert.deepEqual(['width', 'height'].map(k => value(prompt['4'].inputs[k])), [['PrimitiveInt', 768, 0], ['PrimitiveInt', 1024, 0]])
  assert.deepEqual(['seed', 'cfg', 'steps'].map(k => value(prompt['8'].inputs[k])), [['PrimitiveInt', 42913598, 0], ['PrimitiveFloat', 3.5, 0], ['PrimitiveInt', 9, 0]])
  assert.deepEqual([prompt['10'].inputs.samples, prompt['12'].inputs.images], [['8', 0], ['10', 0]])
  assert.deepEqual(['3', '3~2', '5', '6', '7'].map(id => flow.nodes.find(n => n.id === id).title), ['Tamanho (X)', 'Tamanho (Y)', 'Seed', 'Guidance', undefined])
  assert.equal(flow.nodes.some(n => n.random), false, 'a seed dela só muda no clique')
  assert.deepEqual(importFlow(wf(4), catalog).warnings, [], 'pulado, o Stop não parava')
  // Um PrimitiveNode que escolhe o decimal vale igual antes ou depois do slider no arquivo.
  for (const add of ['push', 'unshift']) {
    const fed = wf()
    Object.assign(fed.nodes.find(n => n.id === 6), { inputs: [{ name: 'isfloatX' }], widgets_values: [3, 3.5, 0] })
    fed.nodes[add]({ id: 20, type: 'PrimitiveNode', pos: [0, 0], outputs: [{ name: 'INT', type: 'INT' }], widgets_values: [1, 'fixed'] })
    fed.links.push([16, 20, 0, 6, 0, 'INT'])
    const got = importFlow(fed, catalog)
    assert.deepEqual([got.nodes.find(n => n.id === '6')].map(n => [n.type, n.values.value]), [['PrimitiveFloat', 3.5]], add)
  }
  // Exportar e abrir de novo dá os mesmos valores.
  const back = importFlow(JSON.parse(JSON.stringify(toWorkflow(flow.nodes, flow.edges, [], catalog))), catalog)
  const again = toPrompt(back.nodes, back.edges, catalog)
  assert.deepEqual(again.errors, {})
  const numbers = p => Object.values(p).filter(n => /^Primitive/.test(n.class_type)).map(n => n.inputs.value).sort()
  assert.deepEqual(numbers(again.prompt), numbers(prompt))
})

test('Use Everywhere sem a extensão: o que ela transmite vira ligação normal, pelas mesmas regras', () => {
  const cat = { ...catalog, PrimitiveString: { ...catalog.PrimitiveStringMultiline, type: 'PrimitiveString' } }
  const ue = (id, type, link, more = {}) => ({ id, type, pos: [0, 0], inputs: [link].flat().map(l => ({ name: 'anything', type: '*', link: l })), ...more })
  const rules = (more = {}) => ({ properties: { ue_properties: { version: '7.5', widget_ue_connectable: {}, input_ue_unconnectable: {}, ...more } } })
  const sampler = (id, more = {}) => ({ id, type: 'KSampler', pos: [0, 0], inputs: [['model', 'MODEL'], ['positive', 'CONDITIONING'], ['negative', 'CONDITIONING'], ['latent_image', 'LATENT']].map(([name, type]) => ({ name, type, link: null })), outputs: [{ name: 'LATENT', type: 'LATENT' }], widgets_values: [1, 'fixed', 20, 8, 'euler', 'simple', 1], ...more })
  const base = (senders, more = {}) => ({
    nodes: [
      { id: 1, type: 'CheckpointLoaderSimple', pos: [0, 0], outputs: [{ name: 'MODEL', type: 'MODEL' }, { name: 'CLIP', type: 'CLIP' }, { name: 'VAE', type: 'VAE' }], widgets_values: ['x.safetensors'] },
      { id: 2, type: 'CLIPTextEncode', pos: [0, 0], inputs: [{ name: 'clip', type: 'CLIP', link: null }], outputs: [{ name: 'CONDITIONING', type: 'CONDITIONING' }], widgets_values: ['a'] },
      { id: 3, type: 'CLIPTextEncode', pos: [0, 0], inputs: [{ name: 'clip', type: 'CLIP', link: null }], outputs: [{ name: 'CONDITIONING', type: 'CONDITIONING' }], widgets_values: ['b'] },
      { id: 4, type: 'EmptyLatentImage', pos: [0, 0], outputs: [{ name: 'LATENT', type: 'LATENT' }], widgets_values: [512, 512, 1] },
      sampler(5),
      { id: 6, type: 'VAEDecode', pos: [0, 0], inputs: [{ name: 'samples', type: 'LATENT', link: 1 }, { name: 'vae', type: 'VAE', link: null }], outputs: [{ name: 'IMAGE', type: 'IMAGE' }] },
      { id: 7, type: 'SaveImage', pos: [0, 0], inputs: [{ name: 'images', type: 'IMAGE', link: 2 }], widgets_values: ['Frames'] },
      ...senders,
    ],
    links: [[1, 5, 0, 6, 0, 'LATENT'], [2, 6, 0, 7, 0, 'IMAGE'], [3, 1, 0, 20, 0, '*'], [4, 1, 1, 20, 1, 'CLIP'], [5, 1, 2, 20, 2, 'VAE'], [6, 2, 0, 21, 0, 'CONDITIONING'], [7, 3, 0, 21, 1, 'CONDITIONING'], [8, 4, 0, 22, 0, 'LATENT']].filter(l => senders.some(n => n.id === l[3]) || l[0] < 3),
    ...more,
  })
  const into = (flow, id) => Object.fromEntries(flow.edges.filter(e => e.target === id).map(e => [e.targetHandle.slice(2), `${e.source}.${e.sourceHandle.slice(1)}`]))
  const triple = ue(20, 'Anything Everywhere3', [3, 4, 5])
  const prompts = ue(21, 'Prompts Everywhere', [6, 7])
  const latent = (more, mode) => ue(22, 'Anything Everywhere', 8, { ...more, mode: mode ?? 0 })

  // O arquivo antigo inteiro: roda sem sobrar nó nem aviso.
  const old = base([triple, prompts, latent({ properties: { group_restricted: false, color_restricted: false } }), { id: 23, type: 'Seed Everywhere', pos: [0, 0], outputs: [{ name: 'INT', type: 'INT' }], widgets_values: [77, 'randomize'] }])
  old.nodes[4].inputs.push({ name: 'seed', type: 'INT', link: null, widget: { name: 'seed' } })
  // Resto de uma execução: a entrada não aponta para ela.
  old.links.push([90, 3, 0, 5, 1, 'CONDITIONING'], [91, 99, 0, 5, 9, 'INT'])
  const flow = importFlow(old, cat)
  assert.deepEqual(flow.warnings, [])
  assert.deepEqual(into(flow, '5'), { model: '1.0', positive: '2.0', negative: '3.0', latent_image: '4.0', seed: '23.0' })
  assert.deepEqual([into(flow, '2'), into(flow, '3'), into(flow, '6')], [{ clip: '1.1' }, { clip: '1.1' }, { samples: '5.0', vae: '1.2' }])
  assert.deepEqual(flow.nodes.filter(n => Number(n.id) > 7).map(n => [n.id, n.type, n.title, n.values.value, n.random]), [['23', 'PrimitiveInt', 'Seed', 77, ['value']]])
  const { prompt, errors } = toPrompt(flow.nodes, flow.edges, cat)
  assert.deepEqual([errors, prompt['5'].inputs.seed], [{}, ['23', 0]])

  // As regras de quem recebe: cada caso é o nó que transmite, o que muda no sampler e se ele liga.
  const group = { groups: [{ title: 'Alta', bounding: [-50, -50, 400, 400] }] }
  const far = { pos: [900, 900] }
  for (const [name, sender, to, reaches, more] of [
    ['sem regra', rules(), {}, true],
    ['título', rules({ title_regex: 'KSam' }), {}, true],
    ['título trocado', rules({ title_regex: 'KSam' }), { title: 'Outro' }, false],
    ['título ao contrário', rules({ title_regex: 'KSam', title_regex_invert: true }), {}, false],
    ['entrada', rules({ input_regex: '^samples$' }), {}, false],
    ['regra inválida não filtra', rules({ title_regex: '(' }), {}, true],
    ['mesma cor', { ...rules({ color_restricted: 1 }), color: '#222' }, { color: '#222' }, true],
    ['outra cor', { ...rules({ color_restricted: 1 }), color: '#222' }, {}, false],
    ['só fora da cor', { ...rules({ color_restricted: 2 }), color: '#222' }, {}, true],
    ['mesmo grupo', rules({ group_restricted: 1 }), {}, true, group],
    ['fora do grupo', rules({ group_restricted: 1 }), far, false, group],
    ['só fora do grupo', rules({ group_restricted: 2 }), far, true, group],
    ['nome do grupo', rules({ group_regex: 'Alta' }), {}, true, group],
    ['nome de outro grupo', rules({ group_regex: 'Baixa' }), {}, false, group],
    ['entrada que não aceita', rules(), rules({ input_ue_unconnectable: { latent_image: true } }), false],
    ['nó que não aceita', rules(), { properties: { rejects_ue_links: true } }, false],
  ]) {
    const wf = base([latent(sender)], more)
    Object.assign(wf.nodes[4], to)
    assert.equal(into(importFlow(wf, cat), '5').latent_image, reaches ? '4.0' : undefined, name)
  }
  assert.equal(into(importFlow(base([latent({}, 4)]), cat), '5').latent_image, undefined, 'quem transmite está pulado')

  // Duas transmissões: empate não liga nada, e a regra ou a prioridade decide.
  const two = more => {
    const wf = base([latent(), ue(24, 'Anything Everywhere', 9, more), { id: 25, type: 'EmptyLatentImage', pos: [0, 0], outputs: [{ name: 'LATENT', type: 'LATENT' }], widgets_values: [64, 64, 1] }])
    wf.links.push([9, 25, 0, 24, 0, 'LATENT'])
    return into(importFlow(wf, cat), '5').latent_image
  }
  assert.deepEqual([two(), two(rules({ title_regex: 'KSampler' })), two(rules({ priority: 50 })), two(rules({ priority: 1 }))], [undefined, '25.0', '25.0', '4.0'])

  // Nó comum que transmite as próprias saídas, menos a desligada; campo só recebe se a pessoa deixou.
  const own = base([])
  Object.assign(own.nodes[0], { properties: { ue_convert: true, ue_properties: { version: '7.5', output_not_broadcasting: { VAE: true } } } })
  const sent = importFlow(own, cat)
  assert.deepEqual([into(sent, '5').model, into(sent, '2').clip, into(sent, '6').vae, sent.nodes.some(n => n.id === '1')], ['1.0', '1.1', undefined, true])
  const text = allow => {
    const wf = base([{ id: 26, type: 'Simple String', pos: [0, 0], outputs: [{ name: 'stringout', type: 'STRING' }], widgets_values: ['um gato'] }, ue(27, 'Anything Everywhere', 10)])
    wf.links.push([10, 26, 0, 27, 0, 'STRING'])
    wf.nodes[1].inputs.push({ name: 'text', type: 'STRING', link: null, widget: { name: 'text' } })
    wf.nodes[1].properties = { ue_properties: { version: '7.5', widget_ue_connectable: allow } }
    const got = importFlow(wf, cat)
    return [into(got, '2').text, got.nodes.find(n => n.id === '26').values.value]
  }
  assert.deepEqual([text({ text: true }), text({})], [['26.0', 'um gato'], [undefined, 'um gato']])

  // O Combo Clone guarda o valor de uma lista: transmitido ou ligado, vai para o campo.
  const list = base([{ id: 29, type: 'Combo Clone', pos: [0, 0], outputs: [{ name: 'comboout', type: 'COMBO' }], widgets_values: ['dpmpp_2m'] }, ue(31, 'Anything Everywhere', 13, rules({ input_regex: 'sampler' }))])
  list.links.push([13, 29, 0, 31, 0, 'COMBO'])
  list.nodes[4].inputs.push({ name: 'sampler_name', type: 'COMBO', link: null, widget: { name: 'sampler_name' } })
  const chosen = importFlow(list, cat)
  assert.deepEqual([chosen.nodes.find(n => n.id === '5').values.sampler_name, chosen.nodes.some(n => n.id === '29')], ['dpmpp_2m', false])

  // O vídeo da VideoHelperSuite recusa o VAE.
  const video = base([triple])
  video.nodes.push({ id: 28, type: 'VHS_VideoCombine', pos: [0, 0], inputs: [{ name: 'images', type: 'IMAGE', link: null }, { name: 'vae', type: 'VAE', link: null }] })
  assert.deepEqual(into(importFlow(video, cat), '28'), {})

  // Dentro de um subgrafo só alcança o próprio subgrafo, e chega à saída dele.
  const inner = { id: 'sub', inputs: [{ name: 'model', type: 'MODEL' }], outputs: [{ name: 'LATENT', type: 'LATENT' }], nodes: [sampler(1), ue(2, 'Anything Everywhere', 1), ue(3, 'Anything Everywhere', 2)], links: [{ id: 1, origin_id: -10, origin_slot: 0, target_id: 2, target_slot: 0, type: 'MODEL' }, { id: 2, origin_id: 1, origin_slot: 0, target_id: 3, target_slot: 0, type: 'LATENT' }] }
  const nested = base([], { definitions: { subgraphs: [inner] } })
  nested.nodes[5].inputs[0].link = 11
  nested.nodes.push({ id: 30, type: 'sub', pos: [0, 0], inputs: [{ name: 'model', type: 'MODEL', link: 12 }], outputs: [{ name: 'LATENT', type: 'LATENT' }] })
  nested.links = [nested.links[1], [11, 30, 0, 6, 0, 'LATENT'], [12, 1, 0, 30, 0, 'MODEL']]
  const opened = importFlow(nested, cat)
  assert.deepEqual([into(opened, '30:1'), into(opened, '6'), into(opened, '5')], [{ model: '1.0' }, { samples: '30:1.0' }, {}])

  // No pedido de API as ligações já vieram prontas.
  const api = importFlow({ 1: { class_type: 'Seed Everywhere', inputs: { seed: 5 } }, 2: { class_type: 'Anything Everywhere', inputs: { anything: ['1', 0] } }, 3: { class_type: 'KSampler', inputs: { seed: ['1', 0] } } }, cat)
  assert.deepEqual([api.nodes.map(n => n.type).sort(), into(api, '3'), api.nodes.find(n => n.id === '1').values.value, api.warnings], [['KSampler', 'PrimitiveInt'], { seed: '1.0' }, 5, []])
})

test('campo de extensão que mudou de lugar desde que o fluxo foi salvo: cada valor vai para o campo dele', () => {
  const node = (required, order) => ({ input: { required }, input_order: { required: order }, output: ['IMAGE'] })
  const int = ['INT', { default: 1 }]
  // Hoje: um campo novo no começo, e steps e size trocados de lugar.
  const now = parseCatalog({ Far: node({ fresh: ['STRING', { default: 'novo' }], size: int, seed: ['INT', { default: 0 }], steps: int, mode: ['STRING', { default: 'padrão' }] }, ['fresh', 'size', 'seed', 'steps', 'mode']) })
  const names = ['steps', 'seed', 'control_after_generate', 'size', 'mode']
  const wv = [20, 7, 'randomize', 512, 'anime']
  const open = (more, catalog = now) => importFlow({ nodes: [{ id: 1, type: 'Far', pos: [0, 0], inputs: [], outputs: [], widgets_values: wv, ...more }], links: [] }, catalog)
  const right = { fresh: 'novo', size: 512, seed: 7, steps: 20, mode: 'anime' }
  const inputs = names.filter(n => n !== 'control_after_generate').map(name => ({ name, type: '*', widget: { name }, link: null }))
  // Os nomes do arquivo de hoje dizem só a ordem: o valor é o da lista, porque há ferramenta que troca só ela.
  const named = Object.fromEntries(names.map((n, i) => [n, n === 'steps' ? 99 : wv[i]]))
  for (const more of [{ widgets_values_named: named }, { inputs }]) {
    const { values, random } = open(more).nodes[0]
    assert.deepEqual([values, random], [right, ['seed']])
    // A extensão instalada só depois de abrir o fluxo, e o arquivo do FramesUI no meio do caminho.
    const { nodes, edges } = open(more, catalog)
    const later = importFlow(JSON.parse(JSON.stringify(toFramesFile('x', nodes, edges))), now).nodes[0]
    assert.deepEqual([later.values, later.random], [right, ['seed']])
  }
  // O nome do valor depois da seed varia.
  assert.deepEqual(open({ widgets_values_named: { steps: 20, seed: 7, fixed: 'randomize', size: 512, mode: 'anime' } }).nodes[0].random, ['seed'])
  // Campo que só mudou de nome: o valor é o do lugar dele.
  const renamed = parseCatalog({ Far: node({ steps: int, seed: ['INT', { default: 0 }], size: int, style: ['STRING', { default: 'padrão' }] }, ['steps', 'seed', 'size', 'style']) })
  assert.deepEqual(open({ widgets_values_named: named }, renamed).nodes[0].values, { steps: 20, seed: 7, size: 512, style: 'anime' })
  // Lista que não cobre todos os valores não diz nada: fica a posição, como antes.
  assert.equal(open({ inputs: inputs.slice(1) }).nodes[0].values.fresh, 20)
})

test('seed que não avisa do valor extra: o ComfyUI guarda do mesmo jeito, e o campo seguinte não pega "randomize"', () => {
  const now = parseCatalog({ Noise: { input: { required: { seed: ['INT', { default: 1 }], noise: ['STRING', { default: '' }], other: ['INT', { default: 1, control_after_generate: false }], last: ['STRING', { default: '' }] } }, output: ['IMAGE'] } })
  const open = wv => importFlow({ nodes: [{ id: 1, type: 'Noise', pos: [0, 0], widgets_values: wv }], links: [] }, now)
  const { nodes, edges } = open([5, 'randomize', 'a', 2, 'b'])
  assert.deepEqual([nodes[0].values, nodes[0].random], [{ seed: 5, noise: 'a', other: 2, last: 'b' }, ['seed']])
  assert.deepEqual(toWorkflow(nodes, edges, [], now).nodes[0].widgets_values, [5, 'randomize', 'a', 2, 'b'])
  // Arquivo exportado pelo FramesUI de antes, sem esse valor.
  assert.deepEqual(open([5, 'a', 2, 'b']).nodes[0].values, { seed: 5, noise: 'a', other: 2, last: 'b' })
  // Nesse arquivo, o sim ou não depois da seed é do campo; nos primeiros do ComfyUI, com um número a seguir, é o valor extra.
  const flag = parseCatalog({ Flag: { input: { required: { seed: ['INT', {}], enabled: ['BOOLEAN', {}], amount: ['INT', { default: 1 }] } }, output: [] } })
  const read = (type, wv, from) => importFlow({ nodes: [{ id: 1, type, pos: [0, 0], widgets_values: wv }], links: [] }, from).nodes[0].values
  assert.deepEqual(read('Flag', [5, true, 9], flag), { seed: 5, enabled: true, amount: 9 })
  assert.deepEqual(read('Flag', [5, 'fixed', true, 9], flag), { seed: 5, enabled: true, amount: 9 })
  assert.equal(read('KSampler', [5, true, 30, 7, 'euler', 'normal', 1], catalog).steps, 30)
})

test('fluxo dentro de vídeo, som ou WebP: achado no meio dos dados; o do editor vale mais, e arquivo sem fluxo é recusado', () => {
  const flow = JSON.stringify(fixture('image_sdxl_simple.json'))
  const request = JSON.stringify(txt2img({ ckpt: 'm', prompt: 'uma "chave" { aberta', seed: 9 }))
  const noise = Buffer.from(Array.from({ length: 4000 }, (_, i) => (i * 37 + (i >> 3)) % 256))
  const file = (/** @type {string[]} */ ...texts) => new Uint8Array(Buffer.concat([Buffer.from([0, 0, 0, 24]), noise, Buffer.from('{"{"a\0'), ...texts.flatMap(t => [Buffer.from(t), Buffer.from([0]), noise])]))
  assert.ok(Array.isArray(readFlowFile('a.mp4', file(request, flow)).nodes))
  assert.deepEqual(readFlowFile('a.webp', file('prompt:' + request)), JSON.parse(request))
  const plain = new Uint8Array(png([['tEXt', [...Buffer.from('prompt\0a red fox')]]]))
  assert.equal(embedded(plain), null, 'texto comum de outro programa não é fluxo')
  assert.throws(() => readFlowFile('a.png', plain), /does not contain a workflow/)
  assert.throws(() => readFlowFile('a.mp3', file('{"title":"nada"}')), /does not contain a workflow/)
  assert.throws(() => readFlowFile('a.json', new TextEncoder().encode('{ruim')), /not a valid workflow/)
})

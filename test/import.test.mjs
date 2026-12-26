import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { txt2img } from '../src/engine/client.mjs'
import { activeInputs, parseCatalog, toPrompt } from '../src/renderer/flow/graph.mjs'
import { toWorkflow } from '../src/renderer/flow/export.mjs'
import { importFlow, pngText, readFlowFile, settleNames, toFramesFile } from '../src/renderer/flow/import.mjs'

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

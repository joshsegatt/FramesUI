import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { asMeasured } from '../src/engine/image.mjs'
import { toWorkflow } from '../src/renderer/flow/export.mjs'
import { makeSub, openSub } from '../src/renderer/flow/fold.mjs'
import { dropPort, namePort, plug } from '../src/renderer/flow/ports.mjs'
import { nodeHeight, parseCatalog, toPrompt } from '../src/renderer/flow/graph.mjs'
import { flatten, importFlow, missingTypes, reviveFlow, toFramesFile } from '../src/renderer/flow/import.mjs'
import { copySubs, IN, OUT, putAt, reseed, subAt, usedSubs, withSubs } from '../src/renderer/flow/subgraph.mjs'

const catalog = parseCatalog(JSON.parse(readFileSync(new URL('./fixtures/catalog.json', import.meta.url), 'utf8')))
const json = x => JSON.parse(JSON.stringify(x))
const link = (id, origin_id, origin_slot, target_id, target_slot, type) => ({ id, origin_id, origin_slot, target_id, target_slot, type })
const image = links => [{ name: 'IMAGE', type: 'IMAGE', links }]
const field = (name, l) => ({ name, type: 'INT', widget: { name }, link: l })

/** Um subgrafo com outro dentro: a largura e a cor são campos do nó de fora, com valor próprio, e a imagem sai invertida. */
const doc = (host = {}) => ({
  nodes: [
    { id: 1, type: 'quadro', pos: [0, 0], mode: 0, inputs: [{ ...field('width', null), label: 'Largura' }, field('color', null)], outputs: image([1]), widgets_values: [160, 255], widgets_values_named: { width: 160, color: 255 }, ...host },
    { id: 2, type: 'SaveImage', pos: [400, 0], mode: 0, inputs: [{ name: 'images', type: 'IMAGE', link: 1 }], widgets_values: ['Frames'] },
  ],
  links: [[1, 1, 0, 2, 0, 'IMAGE']],
  definitions: {
    subgraphs: [
      { id: 'inverte', name: 'Inverte', inputs: [{ name: 'image', type: 'IMAGE' }], outputs: [{ name: 'IMAGE', type: 'IMAGE' }], nodes: [{ id: 20, type: 'ImageInvert', pos: [0, 0], inputs: [{ name: 'image', type: 'IMAGE', link: 1 }], outputs: image([2]) }], links: [link(1, -10, 0, 20, 0, 'IMAGE'), link(2, 20, 0, -20, 0, 'IMAGE')] },
      {
        id: 'quadro', name: 'Quadro', inputs: [{ name: 'width', type: 'INT', label: 'Largura' }, { name: 'color', type: 'INT' }], outputs: [{ name: 'IMAGE', type: 'IMAGE' }],
        nodes: [
          { id: 10, type: 'EmptyImage', pos: [0, 0], inputs: [field('width', 1), field('color', 2)], outputs: image([3]), widgets_values: [64, 96, 1, 0] },
          { id: 11, type: 'inverte', pos: [400, 0], inputs: [{ name: 'image', type: 'IMAGE', link: 3 }], outputs: image([4]) },
        ],
        links: [link(1, -10, 0, 10, 0, 'INT'), link(2, -10, 1, 10, 1, 'INT'), link(3, 10, 0, 11, 0, 'IMAGE'), link(4, 11, 0, -20, 0, 'IMAGE')],
      },
    ],
  },
})
const folded = (file = doc()) => importFlow(file, catalog, { folded: true })
const ask = flow => {
  const { nodes, edges } = flatten(flow)
  return toPrompt(nodes, edges, catalog)
}
const WANT = {
  2: { class_type: 'SaveImage', inputs: { images: ['1:11:20', 0], filename_prefix: 'Frames' } },
  '1:11:20': { class_type: 'ImageInvert', inputs: { image: ['1:10', 0] } },
  '1:10': { class_type: 'EmptyImage', inputs: { width: 160, height: 96, batch_size: 1, color: 255 } },
}

test('subgrafo dobrado: um nó só, com os campos de dentro, e o valor dele vence o de dentro', () => {
  const flow = folded()
  assert.deepEqual(flow.nodes.map(n => n.type), ['quadro', 'SaveImage'])
  const def = withSubs(catalog, flow.subs).quadro
  assert.equal(def.title, 'Quadro')
  assert.deepEqual(def.inputs.map(i => [i.name, i.label, i.widget?.kind, i.widget?.default]), [['width', 'Largura', 'int', 64], ['color', undefined, 'int', 0]])
  assert.deepEqual(ask(flow), { prompt: WANT, errors: {} })
  // Quem só quer o que roda recebe os nós de sempre, sem nenhum em cima do outro.
  const open = importFlow(doc(), catalog)
  assert.deepEqual(toPrompt(open.nodes, open.edges, catalog), { prompt: WANT, errors: {} })
  assert.equal(new Set(open.nodes.map(n => `${n.position.x},${n.position.y}`)).size, 3)
  // Sem valor no nó, vale o de dentro.
  assert.equal(ask(folded(doc({ widgets_values: [], widgets_values_named: undefined }))).prompt['1:10'].inputs.width, 64)
})

test('a mesma entrada num campo e numa conta: a conta recebe o número, o de dentro ou o que a pessoa pôs no nó', () => {
  // Como no fluxo pronto do SCAIL-2: "length" vai ao campo de um nó e à porta "values.b" de uma conta, sem nada ligado do lado de fora.
  const file = (width, host = {}) => ({
    nodes: [
      { id: 1, type: 'conta', pos: [0, 0], inputs: [field('length', null)], outputs: image([1]), widgets_values: [], ...host },
      { id: 2, type: 'SaveImage', pos: [400, 0], inputs: [{ name: 'images', type: 'IMAGE', link: 1 }], widgets_values: ['Frames'] },
    ],
    links: [[1, 1, 0, 2, 0, 'IMAGE']],
    definitions: {
      subgraphs: [{
        id: 'conta', name: 'Conta', inputs: [{ name: 'length', type: 'INT' }], outputs: [{ name: 'IMAGE', type: 'IMAGE' }],
        nodes: [
          { id: 10, type: 'EmptyImage', pos: [0, 0], inputs: [field('width', 1), field('height', 4)], outputs: image([3]), widgets_values: [width, 96, 1, 0] },
          { id: 11, type: 'ComfyMathExpression', pos: [0, 0], inputs: [{ name: 'values.a', type: 'FLOAT,INT,BOOLEAN', link: 5 }, { name: 'values.b', type: 'FLOAT,INT,BOOLEAN', link: 2 }], outputs: [{ name: 'FLOAT', type: 'FLOAT', links: [] }, { name: 'INT', type: 'INT', links: [4] }], widgets_values: ['b * 2'] },
        ],
        links: [link(1, -10, 0, 10, 0, 'INT'), link(2, -10, 0, 11, 1, 'FLOAT,INT,BOOLEAN'), link(3, 10, 0, -20, 0, 'IMAGE'), link(4, 11, 1, 10, 1, 'INT'), link(5, -10, 0, 11, 0, 'FLOAT,INT,BOOLEAN')],
      }],
    },
  })
  const sent = flow => {
    const { prompt, errors } = ask(flow)
    assert.deepEqual(errors, {})
    return [prompt['1:10'].inputs.width, prompt['1:11'].inputs['values.b'], prompt['1:10'].inputs.height[0]]
  }
  const flow = folded(file(81))
  assert.deepEqual(sent(flow), [81, 81, '1:11'])
  flow.nodes.find(n => n.id === '1').values.length = 33
  assert.deepEqual(sent(flow), [33, 33, '1:11'])
  // Desfeito em nós normais e guardado num arquivo, a conta continua com o número.
  const { nodes, edges } = flatten(flow)
  const back = importFlow(json(toFramesFile('x', nodes, edges)), catalog)
  assert.equal(toPrompt(back.nodes, back.edges, catalog).prompt['1:11'].inputs['values.b'], 33)
  // No arquivo do ComfyUI ela não tem campo: o número vai num nó de valor ligado à porta.
  const comfy = importFlow(json(toWorkflow(nodes, edges, [], catalog)), catalog)
  const { prompt, errors } = toPrompt(comfy.nodes, comfy.edges, catalog)
  assert.deepEqual(errors, {})
  const sum = Object.values(prompt).find(n => n.class_type === 'ComfyMathExpression')
  for (const port of ['values.a', 'values.b']) assert.deepEqual(prompt[sum.inputs[port][0]], { class_type: 'PrimitiveInt', inputs: { value: 33 } })
})

test('subgrafo pulado passa a entrada adiante, e silenciado não roda', () => {
  const muted = ask(folded(doc({ mode: 2 })))
  assert.deepEqual(muted.prompt, {})
  const skipped = folded()
  skipped.subs = skipped.subs.map(s => (s.id === 'quadro' ? { ...s, nodes: s.nodes.map(n => (n.id === '11' ? { ...n, mode: 4 } : n)) } : s))
  assert.deepEqual(ask(skipped).prompt[2].inputs.images, ['1:10', 0])
})

test('subgrafo continua dobrado no arquivo do FramesUI, no do ComfyUI e na aba guardada', () => {
  const flow = folded()
  for (const file of [toFramesFile('x', flow.nodes, flow.edges, flow.groups, flow.subs), toWorkflow(flow.nodes, flow.edges, flow.groups, catalog, flow.subs)]) {
    const back = folded(json(file))
    assert.equal(back.nodes.length, 2)
    assert.equal(back.subs.length, 2)
    assert.deepEqual(back.warnings, [])
    const { prompt, errors } = ask(back)
    assert.deepEqual(errors, {})
    assert.deepEqual(Object.values(prompt).find(n => n.class_type === 'EmptyImage').inputs, WANT['1:10'].inputs)
    assert.equal(withSubs(catalog, back.subs)[back.nodes[0].type].inputs[0].label, 'Largura')
  }
  const kept = reviveFlow(json(flow), catalog)
  assert.deepEqual(ask(kept), ask(flow))
  // No ComfyUI: bordas -10 e -20, ligações em objeto e nenhum id repetido entre os planos.
  const wf = toWorkflow(flow.nodes, flow.edges, flow.groups, catalog, flow.subs)
  const [quadro, inverte] = wf.definitions.subgraphs
  assert.deepEqual([quadro.id, inverte.id], ['quadro', 'inverte'])
  assert.deepEqual(quadro.links.filter(l => l.origin_id === -10).map(l => l.origin_slot), [0, 1])
  assert.equal(inverte.links.filter(l => l.target_id === -20).length, 1)
  const ids = [wf, quadro, inverte].flatMap(g => g.nodes.map(n => n.id))
  assert.equal(new Set(ids).size, ids.length)
  assert.deepEqual(wf.nodes[0].widgets_values_named, { width: 160, color: 255 })
  // Versão antiga dele lê o valor do campo de dentro.
  assert.deepEqual(quadro.nodes[0].widgets_values, [160, 96, 1, 255])
})

test('campo promovido do jeito antigo (proxyWidgets) vira campo do nó, e a prévia e o controle da seed não', () => {
  const file = doc({ inputs: [], widgets_values: [160, 48], widgets_values_named: undefined, properties: { proxyWidgets: [['10', 'width'], ['10', 'height'], ['10', '$$canvas-image-preview'], ['10', 'control_after_generate']] } })
  const flow = folded(file)
  const def = withSubs(catalog, flow.subs).quadro
  assert.deepEqual(def.inputs.map(i => i.name), ['width', 'color', 'height'])
  const { width, height } = ask(flow).prompt['1:10'].inputs
  assert.deepEqual([width, height], [160, 48])
})

test('dois nós do mesmo subgrafo: cada um com os seus valores, e a seed sorteada é a do nó', () => {
  const flow = folded()
  flow.nodes = [{ ...flow.nodes[0], id: '7', values: { width: 32 }, random: ['color'] }, ...flow.nodes, { ...flow.nodes[1], id: '8' }]
  flow.edges = [...flow.edges, { id: 'x', source: '7', sourceHandle: 'o0', target: '8', targetHandle: 'i:images' }]
  const { prompt } = ask(flow)
  assert.deepEqual([prompt['1:10'].inputs.width, prompt['7:10'].inputs.width, prompt['7:10'].inputs.color], [160, 32, 0])
  const seeded = { ...catalog, EmptyImage: { ...catalog.EmptyImage, inputs: catalog.EmptyImage.inputs.map(i => (i.name === 'color' ? { ...i, widget: { ...i.widget, control: true } } : i)) } }
  const next = reseed(flow, withSubs(seeded, flow.subs), null, false, () => 0.5)
  const after = ask(next).prompt
  assert.ok(after['7:10'].inputs.color > 0)
  assert.equal(after['1:10'].inputs.color, 255, 'o outro nó não muda')
  assert.equal(reseed(flow, withSubs(seeded, flow.subs), new Set(['1:10'])), flow, 'fora do que vai rodar, nada muda')
})

test('dois nós do mesmo subgrafo, só um sorteando a seed: exportar e abrir de novo não solta a seed fixa do outro', () => {
  const flow = folded()
  const twin = (id, random) => ({ ...flow.nodes[0], id, ...(random ? { random } : {}) })
  const cat = { ...catalog, EmptyImage: { ...catalog.EmptyImage, inputs: catalog.EmptyImage.inputs.map(i => (i.name === 'color' ? { ...i, widget: { ...i.widget, control: true } } : i)) } }
  const nodes = [twin('1', ['color']), twin('2'), twin('3', ['color'])]
  const wf = json(toWorkflow(nodes, [], [], cat, flow.subs))
  assert.equal(wf.definitions.subgraphs.filter(s => s.name === 'Quadro').length, 2, 'os dois que sorteiam dividem um')
  const back = importFlow(wf, cat, { folded: true })
  assert.deepEqual(back.nodes.map(n => n.random), [['color'], undefined, ['color']])
  assert.deepEqual(nodes.map(n => n.type), ['quadro', 'quadro', 'quadro'], 'o fluxo na tela não muda')
})

test('dois nós do mesmo subgrafo com a LoRA promovida: cada um com a sua força', () => {
  const cat = structuredClone(catalog)
  cat.LoraLoaderModelOnly ??= { ...cat.LoraLoader, type: 'LoraLoaderModelOnly', inputs: cat.LoraLoader.inputs.filter(i => !/clip/.test(i.name)) }
  const model = l => [{ name: 'model', type: 'MODEL', link: l }]
  const host = (id, strength) => ({ id, type: 'l', pos: [0, 0], inputs: model(id), outputs: [{ name: 'MODEL', type: 'MODEL' }], widgets_values: [{ on: true, lora: 'a.safetensors', strength }], properties: { proxyWidgets: [['5', 'lora_1']] } })
  const file = hosts => ({
    nodes: [{ id: 9, type: 'CheckpointLoaderSimple', pos: [0, 0], outputs: [{ name: 'MODEL', type: 'MODEL' }], widgets_values: ['x'] }, ...hosts],
    links: hosts.map(h => [h.id, 9, 0, h.id, 0, 'MODEL']),
    definitions: { subgraphs: [{ id: 'l', name: 'L', inputs: [{ name: 'model', type: 'MODEL' }], outputs: [{ name: 'MODEL', type: 'MODEL' }], nodes: [{ id: 5, type: 'Power Lora Loader (rgthree)', pos: [0, 0], inputs: model(1), outputs: [{ name: 'MODEL', type: 'MODEL' }], widgets_values: [{}, { on: true, lora: 'a.safetensors', strength: 1 }] }], links: [link(1, -10, 0, 5, 0, 'MODEL'), link(2, 5, 0, -20, 0, 'MODEL')] }] },
  })
  const strengths = f => importFlow(f, cat).nodes.filter(n => /^LoraLoader/.test(n.type)).map(n => n.values.strength_model).sort()
  assert.deepEqual(strengths(file([host(1, 0.2), host(2, 0.8)])), [0.2, 0.8])
  // O que não promove nada fica com a força de dentro.
  assert.deepEqual(strengths(file([host(1, 0.2), { ...host(2), widgets_values: [], properties: {} }])), [0.2, 1])
  assert.equal(importFlow(file([host(1, 0.2)]), cat, { folded: true }).subs[0].id, 'l')
  // Estragado, com ele dentro de si mesmo: não trava.
  const loop = file([host(1, 0.2), host(2, 0.8)])
  loop.definitions.subgraphs[0].nodes.push(host(6, 0.5))
  assert.deepEqual(strengths(loop), [0.2, 0.8])
})

test('entrar, mudar e voltar: a mudança fica no subgrafo certo, e o que ninguém usa sai', () => {
  const flow = folded()
  const inside = subAt(flow, ['1', '11'])
  assert.equal(inside.id, 'inverte')
  assert.deepEqual(inside.nodes.slice(0, 2).map(n => n.id), [IN, OUT])
  assert.equal(subAt(flow, ['1', 'nada']), undefined)
  const at = subAt(flow, ['1'])
  const next = putAt(flow, ['1'], { ...at, nodes: at.nodes.map(n => (n.id === '10' ? { ...n, values: { ...n.values, height: 48 } } : n)) })
  assert.equal(ask(next).prompt['1:10'].inputs.height, 48)
  assert.equal(ask(flow).prompt['1:10'].inputs.height, 96, 'o de antes continua inteiro, para o desfazer')
  assert.deepEqual(putAt(flow, ['1'], { ...at, nodes: at.nodes.filter(n => n.id !== '11') }).subs.map(s => s.id), ['quadro'])
  // Colado, vira outro subgrafo, com o de dentro também copiado.
  let k = 0
  const { subs, typeOf } = copySubs([flow.nodes[0]], flow.subs, () => `novo${++k}`)
  assert.deepEqual(subs.map(s => s.id), ['novo1', 'novo2'])
  assert.equal(typeOf('quadro'), 'novo1')
  assert.ok(subs[0].nodes.some(n => n.type === 'novo2'))
  assert.equal(usedSubs([flow.nodes[1]], flow.subs).length, 0)
})

test('ligação velha que sobrou no arquivo: vale a que o nó diz ter', () => {
  const file = doc()
  const sub = file.definitions.subgraphs[1]
  sub.nodes.push({ id: 13, type: 'PrimitiveInt', pos: [0, 0], outputs: [{ name: 'INT', type: 'INT', links: [9] }], widgets_values: [4, 'fixed'] })
  sub.links.push(link(9, 13, 0, 10, 0, 'INT'))
  assert.equal(ask(folded(file)).prompt['1:10'].inputs.width, 160)
})

test('arquivo estragado: subgrafo que se contém não trava, e o que falta no motor é dito uma vez', () => {
  const loop = doc()
  loop.definitions.subgraphs[0].nodes.push({ id: 21, type: 'quadro', pos: [0, 0] })
  const flow = folded(loop)
  assert.equal(flow.warnings.length, 1)
  assert.deepEqual(ask(flow), { prompt: WANT, errors: {} })
  const odd = doc()
  odd.definitions.subgraphs[1].nodes.push({ id: 12, type: 'NoDeFora', pos: [0, 0] })
  assert.deepEqual(missingTypes(folded(odd), catalog), ['NoDeFora'])
  assert.deepEqual(folded({ ...json(toFramesFile('x', [], [])), subs: [{ id: 'x' }, null] }).subs, [])
})

test('o MOSS Image da aba Imagem segue sem o que vem ligado do lado de fora, até ser medido', () => {
  const file = doc()
  assert.equal(asMeasured('image_z_image_turbo', file), file)
  assert.equal(ask(folded(asMeasured('image_moss_image_t2i', file))).prompt['1:10'].inputs.width, 64)
})

/** O pedido com os ids trocados pelo conteúdo: diz se dois fluxos fazem a mesma coisa. */
const same = flow => {
  const { prompt, errors } = ask(flow)
  const tell = id => ({ type: prompt[id].class_type, inputs: Object.fromEntries(Object.entries(prompt[id].inputs).map(([k, v]) => [k, Array.isArray(v) ? [tell(v[0]), v[1]] : v]).sort()) })
  const used = new Set(Object.values(prompt).flatMap(n => Object.values(n.inputs)).filter(Array.isArray).map(v => v[0]))
  return { errors, size: Object.keys(prompt).length, roots: Object.keys(prompt).filter(id => !used.has(id)).map(tell) }
}
const typeOf = flow => e => withSubs(catalog, flow.subs)[flow.nodes.find(n => n.id === e.source).type]?.outputs[Number(e.sourceHandle.slice(1))]?.type
const ids = () => {
  let k = 0
  return () => `novo${k++ || ''}`
}
/** O fluxo com o plano de `path` trocado. */
const put = (flow, path, { plane, subs }) => putAt({ ...flow, subs }, path, plane)
const fold = (flow, picked, path = [], host = 'h') => {
  const at = subAt(flow, path) ?? flow
  const newId = ids()
  return put(flow, path, makeSub(flow, path, new Set(picked), withSubs(catalog, flow.subs, subAt(flow, path)), typeOf({ ...at, subs: flow.subs }), { name: 'Novo', host, newId: () => `${host}-${newId()}` }))
}
const undo = (flow, host, path = []) => {
  const newId = ids()
  return put(flow, path, openSub(flow, path, host, withSubs(catalog, flow.subs), () => `d-${newId()}`))
}
const sample = name => importFlow(JSON.parse(readFileSync(new URL(`./fixtures/comfy/${name}.json`, import.meta.url), 'utf8')), catalog)

test('fazer um subgrafo e desfazer: em qualquer corte de um fluxo real, o que roda é o mesmo', () => {
  const flow = sample('image_sdxl_simple')
  const want = same(flow)
  assert.ok(flow.nodes.length > 5 && want.size > 5)
  // Cada nó sozinho, cada par de vizinhos e metades alternadas.
  const all = flow.nodes.map(n => n.id)
  const cuts = [...all.map(id => [id]), ...all.map((id, k) => [id, all[(k + 1) % all.length]]), all.filter((_, k) => k % 2), all.slice(0, 5), all]
  for (const cut of cuts) {
    const folded = fold(flow, cut)
    assert.equal(folded.nodes.length, all.length - cut.length + 1)
    assert.deepEqual(same(folded), want, `dobrado: ${cut}`)
    // Guardado, exportado para o ComfyUI e aberto de novo.
    assert.deepEqual(same(importFlow(json(toFramesFile('x', folded.nodes, folded.edges, folded.groups, folded.subs)), catalog, { folded: true })), want)
    assert.deepEqual(same(importFlow(json(toWorkflow(folded.nodes, folded.edges, folded.groups, catalog, folded.subs)), catalog, { folded: true })), want, `exportado: ${cut}`)
    const plane = undo(folded, 'h')
    assert.deepEqual(same(plane), want, `desfeito: ${cut}`)
    const spots = g => Object.fromEntries(g.nodes.map(n => [n.id, n.position]))
    assert.deepEqual(spots(plane), spots(flow), 'cada nó volta com o id e o lugar dele')
  }
})

test('as portas do subgrafo novo: uma por origem, sem nome repetido, e o campo ligado continua campo', () => {
  const node = (id, type, values = {}) => ({ id, type, position: { x: 0, y: 0 }, values })
  const edge = (source, k, target, name) => ({ id: `${source}:${k}-${target}:${name}`, source, sourceHandle: `o${k}`, target, targetHandle: `i:${name}` })
  const flow = {
    nodes: [node('n', 'PrimitiveInt', { value: 32 }), node('a', 'EmptyImage', { width: 1, height: 2, batch_size: 1, color: 0 }), node('b', 'EmptyImage', { width: 3, height: 4, batch_size: 1, color: 0 }), node('s', 'SaveImage', { filename_prefix: 'x' }), node('t', 'SaveImage', { filename_prefix: 'y' }), node('u', 'SaveImage', { filename_prefix: 'z' })],
    edges: [edge('n', 0, 'a', 'width'), edge('n', 0, 'b', 'width'), edge('a', 0, 's', 'images'), edge('a', 0, 't', 'images'), edge('b', 0, 'u', 'images')],
    groups: [{ id: 'g', title: 'G', color: '#fff', x: -20, y: -40, w: 10, h: 10 }],
    subs: [],
  }
  const next = fold(flow, ['a', 'b', 'g'])
  assert.deepEqual(next.subs[0].inputs, [{ name: 'width', type: 'INT' }])
  assert.deepEqual(next.subs[0].outputs, [{ name: 'IMAGE', type: 'IMAGE' }, { name: 'IMAGE_1', type: 'IMAGE' }])
  assert.equal(withSubs(catalog, next.subs)['h-novo'].inputs[0].widget?.kind, 'int')
  assert.deepEqual([next.groups.length, next.subs[0].groups.length, next.nodes.at(-1).position], [0, 1, { x: -20, y: -40 }])
  assert.deepEqual(same(next), same(flow))
  // Sem a ligação de fora, o valor escrito no nó vai junto ao desfazer.
  const loose = { ...next, nodes: next.nodes.map(n => (n.id === 'h' ? { ...n, values: { width: 77 } } : n)), edges: next.edges.filter(e => e.target !== 'h') }
  assert.deepEqual(undo(loose, 'h').nodes.filter(n => n.type === 'EmptyImage').map(n => n.values.width), [77, 77])
})

test('desfeito, nenhum nó cai em cima de outro: os da direita e os de baixo abrem espaço', () => {
  const flow = folded()
  const under = { ...flow.nodes[1], id: '3', position: { x: 0, y: 260 } }
  const plane = undo({ ...flow, nodes: [...flow.nodes, under] }, '1')
  const all = withSubs(catalog, flow.subs)
  const box = n => ({ ...n.position, w: 300, h: nodeHeight(all[n.type]) })
  for (const a of plane.nodes) for (const b of plane.nodes) if (a !== b) assert.ok(((p, q) => p.x >= q.x + q.w || q.x >= p.x + p.w || p.y >= q.y + q.h || q.y >= p.y + p.h)(box(a), box(b)), `${a.type} em cima de ${b.type}`)
  assert.deepEqual(plane.nodes.find(n => n.id === '2').position, { x: 800, y: 0 })
})

test('desfazer um de dois iguais: o outro fica, e os ids e os nomes de Set e Get não se misturam', () => {
  const flow = folded()
  const twin = { ...flow, nodes: [...flow.nodes, { ...flow.nodes[0], id: '10' }] }
  const plane = undo(twin, '1')
  assert.deepEqual(plane.nodes.map(n => n.id), ['2', '10', '10_2', '11'])
  assert.deepEqual(plane.nodes.map(n => n.type).sort(), ['EmptyImage', 'SaveImage', 'inverte', 'quadro'])
  assert.deepEqual(same(plane), same(twin))
  // Um Set dentro e outro fora com o mesmo nome; e um Get de cada lado da seleção.
  const node = (id, type, values = {}) => ({ id, type, position: { x: 0, y: 0 }, values })
  const edge = (source, target, name) => ({ id: `${source}:0-${target}:${name}`, source, sourceHandle: 'o0', target, targetHandle: `i:${name}` })
  const color = (id, n) => node(id, 'EmptyImage', { width: 8, height: 8, batch_size: 1, color: n })
  const named = {
    nodes: [color('a', 1), node('sa', 'SetNode', { name: 'x' }), node('ga', 'GetNode', { name: 'x' }), node('1', 'SaveImage', { filename_prefix: 'fora' }), node('gb', 'GetNode', { name: 'x' }), node('2', 'SaveImage', { filename_prefix: 'dentro' })],
    edges: [edge('a', 'sa', 'value'), edge('ga', '1', 'images'), edge('gb', '2', 'images')],
    groups: [],
    subs: [],
  }
  for (const cut of [['a', 'sa'], ['gb', '2'], ['sa'], ['ga']]) {
    const f = fold(named, cut)
    assert.deepEqual(same(f), same(named), `${cut}`)
    assert.deepEqual(same(undo(f, 'h')), same(named), `desfeito: ${cut}`)
  }
  const inner = { id: 'z', name: 'Z', inputs: [], outputs: [], groups: [], nodes: [color('b', 2), node('sb', 'SetNode', { name: 'x' }), node('gc', 'GetNode', { name: 'x' }), node('3', 'SaveImage', { filename_prefix: 'z' })], edges: [edge('b', 'sb', 'value'), edge('gc', '3', 'images')] }
  const both = { ...named, nodes: [...named.nodes, node('h', 'z')], subs: [inner] }
  assert.deepEqual(same(undo(both, 'h')), same(both))
})

test('Set e Get com o mesmo nome em vários níveis: dobrar e desfazer não troca quem lê de quem', () => {
  const node = (id, type, values = {}) => ({ id, type, position: { x: 0, y: 0 }, values })
  const edge = (source, target, name) => ({ id: `${source}:0-${target}:${name}`, source, sourceHandle: 'o0', target, targetHandle: `i:${name}` })
  const set = (k, color) => ({ nodes: [node(`c${k}`, 'EmptyImage', { width: 8, height: 8, batch_size: 1, color }), node(`s${k}`, 'SetNode', { name: 'x' })], edges: [edge(`c${k}`, `s${k}`, 'value')] })
  const get = k => ({ nodes: [node(`g${k}`, 'GetNode', { name: 'x' }), node(`o${k}`, 'SaveImage', { filename_prefix: k })], edges: [edge(`g${k}`, `o${k}`, 'images')] })
  const join = (...parts) => ({ nodes: parts.flatMap(p => p.nodes), edges: parts.flatMap(p => p.edges), groups: [] })
  const host = (id, type) => ({ nodes: [node(id, type)], edges: [] })
  const sub = (id, ...parts) => ({ id, name: id, inputs: [], outputs: [], ...join(...parts) })
  // Três níveis, "lê" usado em dois lugares, e "outro" com o seu Set.
  const flow = { ...join(set('0', 0), get('raiz'), host('m', 'meio'), host('l', 'le'), host('k', 'outro')), subs: [sub('meio', set('1', 1), get('meio'), host('n', 'le'), host('q', 'so')), sub('le', get('le')), sub('so', get('so'), host('z', 'le')), sub('outro', set('2', 2), get('outro'))] }
  const colors = f => same(f).roots.map(r => [r.inputs.filename_prefix, r.inputs.images[0].inputs.color].join()).sort()
  const want = colors(flow)
  assert.deepEqual(want, ['le,0', 'le,1', 'le,1', 'meio,1', 'outro,2', 'raiz,0', 'so,1'])
  assert.deepEqual(colors(undo(flow, 'm')), want, 'o caso do Get num subgrafo mais para dentro')
  for (const h of ['m', 'l', 'k']) assert.deepEqual(colors(undo(flow, h)), want, `desfeito: ${h}`)
  for (const h of ['n', 'q']) assert.deepEqual(colors(undo(flow, h, ['m'])), want, `desfeito dentro: ${h}`)
  // Cada nó sozinho, em cada plano, dobrado e desfeito.
  for (const path of [[], ['m'], ['m', 'q'], ['k']])
    for (const n of (subAt(flow, path) ?? flow).nodes) {
      const f = fold(flow, [n.id], path)
      assert.deepEqual(colors(f), want, `dobrado: ${path}/${n.id}`)
      assert.deepEqual(colors(undo(f, 'h', path)), want, `desfeito: ${path}/${n.id}`)
      assert.deepEqual(colors(importFlow(json(toFramesFile('x', f.nodes, f.edges, f.groups, f.subs)), catalog, { folded: true })), want)
    }
  // Um Set que só existe dentro não ganha outro nome ao sair.
  assert.deepEqual(undo({ ...join(host('k', 'outro')), subs: flow.subs }, 'k').nodes.filter(n => n.type === 'SetNode').map(n => n.values.name), ['x'])
  // O mesmo subgrafo duas vezes, com o Set dobrado e o Get fora: cada um lê o dele.
  const twice = { nodes: [node('a', 'par', { color: 5 }), node('b', 'par', { color: 6 })], edges: [], groups: [], subs: [{ ...sub('par', set('p', 1), get('par')), inputs: [{ name: 'color', type: 'INT' }] }] }
  twice.subs[0].nodes.push(node(IN, IN), node(OUT, OUT))
  twice.subs[0].edges.push({ id: 'IN:0-cp:color', source: IN, sourceHandle: 'o0', target: 'cp', targetHandle: 'i:color' })
  assert.deepEqual(colors(twice), ['par,5', 'par,6'])
  assert.deepEqual(colors(fold(twice, ['sp'], ['a'])), ['par,5', 'par,6'])
  assert.deepEqual(colors(fold(twice, ['cp', 'sp'], ['a'])), ['par,5', 'par,6'])
})

test('o valor do nó de fora chega ao campo de um subgrafo dentro do outro, solto ou ligado', () => {
  const file = doc()
  const [flip, frame] = file.definitions.subgraphs
  // "fundo" embrulha o "quadro" e só repassa a largura.
  file.definitions.subgraphs.push({ id: 'fundo', name: 'Fundo', inputs: [{ name: 'width', type: 'INT' }], outputs: [{ name: 'IMAGE', type: 'IMAGE' }], nodes: [{ id: 30, type: 'quadro', pos: [0, 0], inputs: [field('width', 1), field('color', null)], outputs: image([2]), widgets_values: [] }], links: [link(1, -10, 0, 30, 0, 'INT'), link(2, 30, 0, -20, 0, 'IMAGE')] })
  assert.ok(flip && frame)
  Object.assign(file.nodes[0], { type: 'fundo', inputs: [field('width', null)], widgets_values: [320], widgets_values_named: { width: 320 } })
  assert.equal(ask(folded(file)).prompt['1:30:10'].inputs.width, 320)
  file.nodes[0].inputs[0].link = 9
  file.nodes.push({ id: 3, type: 'PrimitiveInt', pos: [0, 0], outputs: [{ name: 'INT', type: 'INT', links: [9] }], widgets_values: [4, 'fixed'] })
  file.links.push([9, 3, 0, 1, 0, 'INT'])
  assert.deepEqual(ask(folded(file)).prompt['1:30:10'].inputs.width, ['3', 0])
})

test('porta nova, outro nome e tirar: vale em todo lugar que usa o subgrafo, e o resto continua ligado', () => {
  const node = (id, type, values = {}, more = {}) => ({ id, type, position: { x: 0, y: 0 }, values, ...more })
  const edge = (source, k, target, name) => ({ id: `${source}:${k}-${target}:${name}`, source, sourceHandle: `o${k}`, target, targetHandle: `i:${name}` })
  const par = {
    id: 'par', name: 'Par', groups: [],
    inputs: [{ name: 'width', type: 'INT' }, { name: 'color', type: 'INT' }],
    outputs: [{ name: 'A', type: 'IMAGE' }, { name: 'B', type: 'IMAGE' }],
    nodes: [node(IN, IN), node(OUT, OUT), node('v', 'EmptyImage', { width: 8, height: 32, batch_size: 1, color: 1 }), node('i', 'ImageInvert')],
    edges: [edge(IN, 0, 'v', 'width'), edge(IN, 1, 'v', 'color'), edge('v', 0, 'i', 'image'), edge('v', 0, OUT, 'A'), edge('i', 0, OUT, 'B')],
  }
  const save = (id, from, k) => ({ nodes: [node(id, 'SaveImage', { filename_prefix: id })], edges: [edge(from, k, id, 'images')] })
  const graph = (...parts) => ({ nodes: parts.flatMap(p => p.nodes), edges: parts.flatMap(p => p.edges), groups: [] })
  const host = (id, width, color) => ({ nodes: [node(id, 'par', { width, color })], edges: [] })
  // "Par" na raiz e dentro de outro subgrafo.
  const flow = { ...graph(host('a', 10, 11), save('a1', 'a', 0), save('a2', 'a', 1), { nodes: [node('f', 'fora')], edges: [] }), subs: [{ id: 'fora', name: 'Fora', inputs: [], outputs: [], ...graph(host('b', 20, 21), save('b1', 'b', 0), save('b2', 'b', 1)) }, par] }
  const at = f => withSubs(catalog, f.subs, subAt(f, ['a']))
  const said = f => same(f).roots.map(r => {
    const [x] = r.inputs.images ?? []
    const v = x?.type === 'ImageInvert' ? x.inputs.image[0] : x
    return `${r.inputs.filename_prefix} ${x?.type ?? '-'} ${v ? [v.inputs.width, v.inputs.height, v.inputs.color] : ''}`
  }).sort()
  const want = ['a1 EmptyImage 10,32,11', 'a2 ImageInvert 10,32,11', 'b1 EmptyImage 20,32,21', 'b2 ImageInvert 20,32,21']
  assert.deepEqual(said(flow), want)

  // Entrada nova num campo: os dois nós ganham o campo com o valor de dentro, e cada um muda o seu.
  const wide = plug(flow, ['a'], edge(IN, 2, 'v', 'height'), at(flow), '*')
  assert.deepEqual(wide.subs[1].inputs.at(-1), { name: 'height', type: 'INT' })
  assert.deepEqual([wide.nodes[0].values.height, wide.subs[0].nodes[0].values.height], [32, 32])
  assert.deepEqual(said(wide), want)
  wide.nodes[0].values.height = 64
  assert.deepEqual(said(wide), want.map(w => (w.startsWith('a') ? w.replace('32', '64') : w)))
  assert.equal(flow.subs[1].inputs.length, 2, 'o de antes não muda: é o que o desfazer guarda')

  // Ligação comum, ou de uma ponta nova à outra: não é porta.
  assert.equal(plug(flow, ['a'], edge(IN, 0, 'v', 'height'), at(flow), 'INT'), null)
  assert.equal(plug(flow, ['a'], edge(IN, 2, OUT, '+'), at(flow), '*'), null)
  assert.equal(plug(flow, [], edge('a', 0, 'a1', 'images'), catalog, 'IMAGE'), null)

  // Saída nova: nome sem repetir, no fim da lista.
  const more = plug(flow, ['a'], edge('i', 0, OUT, '+'), at(flow), 'IMAGE')
  const again = plug(more, ['a'], edge('v', 0, OUT, '+'), at(more), 'IMAGE')
  assert.deepEqual(again.subs[1].outputs.slice(2), [{ name: 'IMAGE', type: 'IMAGE' }, { name: 'IMAGE_1', type: 'IMAGE' }])
  assert.deepEqual(said(again), want)

  // O nome é só o que aparece; vazio volta ao de antes.
  const named = namePort(namePort(flow, ['a'], 'inputs', 0, 'Largura da cena'), ['a'], 'outputs', 1, 'Negativo')
  assert.equal(at(named).par.inputs[0].label, 'Largura da cena')
  assert.equal(at(named).par.outputs[1].label, 'Negativo')
  assert.deepEqual(said(named), want)
  const back = importFlow(json(toWorkflow(named.nodes, named.edges, [], catalog, named.subs)), catalog, { folded: true })
  assert.deepEqual(back.subs.find(s => s.name === 'Par').inputs[0], { name: 'width', type: 'INT', label: 'Largura da cena' })
  assert.deepEqual(namePort(named, ['a'], 'inputs', 0, '').subs[1].inputs[0], { name: 'width', type: 'INT' })

  // Tirar a primeira saída: a segunda anda de lugar e continua ligada, nos dois planos; quem usava a tirada fica solto.
  const less = dropPort(flow, ['a'], 'outputs', 0)
  for (const [g, id] of [[less, 'a'], [less.subs[0], 'b']]) assert.deepEqual(g.edges.map(e => [e.sourceHandle, e.target]), [['o0', `${id}2`]])
  assert.deepEqual(less.subs[1].edges.map(e => `${e.sourceHandle} ${e.target} ${e.targetHandle}`), ['o0 v i:width', 'o1 v i:color', 'o0 i i:image', `o0 ${OUT} i:B`])
  // Tirar a primeira entrada, com dois nós usando: vale o de dentro, e a outra segue com o de cada um.
  const plain = dropPort(flow, ['a'], 'inputs', 0)
  assert.deepEqual(said(plain), want.map(w => w.replace(/[12]0,/, '8,')))
  assert.deepEqual([plain.nodes[0].values, plain.subs[0].nodes[0].values], [{ color: 11 }, { color: 21 }])
  // Com um nó só, o valor dele vai para dentro: nada muda no que roda.
  const lone = { ...graph(host('a', 10, 11), save('a1', 'a', 0), save('a2', 'a', 1)), subs: [par] }
  assert.deepEqual(said(dropPort(dropPort(lone, ['a'], 'inputs', 0), ['a'], 'inputs', 0)), said(lone))
  // Porta que não existe: nada acontece.
  assert.equal(dropPort(flow, ['a'], 'inputs', 9), flow)
  assert.equal(namePort(flow, [], 'inputs', 0, 'x'), flow)
})

test('porta nova num campo que sorteia a seed: quem sorteia passa a ser o nó de fora, e volta ao tirar', () => {
  const [seed] = ['noise_seed', 'seed'].filter(name => catalog.KSampler.inputs.some(i => i.name === name))
  const node = (id, type, values = {}, more = {}) => ({ id, type, position: { x: 0, y: 0 }, values, ...more })
  const flow = { nodes: [node('h', 's')], edges: [], groups: [], subs: [{ id: 's', name: 'S', inputs: [], outputs: [], groups: [], edges: [], nodes: [node(IN, IN), node(OUT, OUT), node('k', 'KSampler', { [seed]: 7 }, { random: [seed] })] }] }
  const next = plug(flow, ['h'], { source: IN, sourceHandle: 'o0', target: 'k', targetHandle: `i:${seed}` }, withSubs(catalog, flow.subs, flow.subs[0]), '*')
  assert.deepEqual([next.nodes[0].values, next.nodes[0].random, next.subs[0].nodes[2].random], [{ [seed]: 7 }, [seed], undefined])
  next.nodes[0].values[seed] = 9
  const back = dropPort(next, ['h'], 'inputs', 0)
  assert.deepEqual([back.nodes[0].values, back.nodes[0].random, back.subs[0].nodes[2].values[seed], back.subs[0].nodes[2].random], [{}, undefined, 9, [seed]])
})

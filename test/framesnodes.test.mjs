import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { loopPrompt } from '../src/engine/animation.mjs'
import { panoramaPrompt, withOverlay } from '../src/engine/carousel.mjs'
import { editPlan, editPrompt } from '../src/engine/edit.mjs'
import { FRAMES_NODES, framesNodes, withFramesCrop } from '../src/engine/framesnodes.mjs'
import { relightPrompt } from '../src/engine/relight.mjs'

// Os nós como o Frames Engine os descreve no /object_info (tirado do motor da branch, com a lista de arquivos do LoadImage
// trocada por um exemplo): o pedido do app tem de bater com as entradas de cada um.
const known = JSON.parse(readFileSync(new URL('./fixtures/frames-nodes.json', import.meta.url), 'utf8'))
const all = framesNodes(known)
const none = framesNodes({ ImageCrop: {}, LoadImage: {} })

/** Cada nó do pedido que o catálogo conhece recebe todas as entradas obrigatórias e só entradas que existem. */
function fitsCatalog(/** @type {Record<string, { class_type: string, inputs: Record<string, unknown> }>} */ graph) {
  for (const [id, node] of Object.entries(graph)) {
    const def = known[node.class_type]
    if (!def) continue
    const required = Object.keys(def.input.required ?? {})
    const allowed = new Set([...required, ...Object.keys(def.input.optional ?? {})])
    for (const name of required) assert.ok(name in node.inputs, `${id} (${node.class_type}) sem a entrada ${name}`)
    for (const name of Object.keys(node.inputs)) assert.ok(allowed.has(name), `${id} (${node.class_type}) com a entrada ${name}, que não existe`)
  }
}
const types = (/** @type {Record<string, { class_type: string }>} */ g) => Object.values(g).map(n => n.class_type)

test('framesNodes: só os nós do Frames que o catálogo tem', () => {
  assert.deepEqual([...all].sort(), [...FRAMES_NODES].sort())
  assert.equal(none.size, 0)
  assert.deepEqual([...framesNodes({ FramesCrop: {}, ImageCrop: {} })], ['FramesCrop'])
  // Herdado do objeto não conta.
  assert.equal(framesNodes(Object.create({ FramesSaveGIF: {} })).size, 0)
})

const plan = editPlan(1344, 768, null)
const crops = {
  edit: () => editPrompt({ image: 'a.png', mask: null, room: null, encoder: 'e', text: 'make the cup red', seed: 1, plan }),
  relight: () => relightPrompt({ image: 'a.png', encoder: 'e', light: 'studio', text: '', seed: 2, width: 1344, height: 768 }),
  panorama: () => panoramaPrompt({ scenes: ['dunes', 'the beach', 'the pier'], encoder: 'e', seed: 3, format: '4:5' }),
}
for (const [name, make] of Object.entries(crops)) {
  test(`withFramesCrop: ${name} recorta com o FramesCrop no Frames Engine, com as mesmas entradas`, () => {
    const before = make()
    const after = withFramesCrop(make(), all)
    assert.ok(types(before).includes('ImageCrop'))
    assert.ok(!types(after).includes('ImageCrop'))
    for (const [id, node] of Object.entries(before)) {
      assert.deepEqual(after[id].inputs, node.inputs)
      assert.equal(after[id].class_type, node.class_type === 'ImageCrop' ? 'FramesCrop' : node.class_type)
    }
    fitsCatalog(after)
  })
  test(`withFramesCrop: ${name} fica igual no ComfyUI`, () => assert.deepEqual(withFramesCrop(make(), none), make()))
}

test('loopPrompt: o GIF sai do FramesSaveGIF com o tempo pela duração do vídeo', () => {
  const g = loopPrompt({ file: 'a.mp4', format: 'gif', width: 480, height: 270, gifNode: true, seconds: 5.04 })
  assert.deepEqual(g.save, { class_type: 'FramesSaveGIF', inputs: { images: ['scale', 0], filename_prefix: 'Frames_loop', fps: 24, seconds: 5.04 } })
  assert.ok(!types(g).includes('PreviewImage'))
  fitsCatalog(g)
  // Sem a duração (ou uma que não serve), 24 quadros por segundo, como o GIF montado no app.
  for (const seconds of [null, 0, -3, undefined]) assert.equal(loopPrompt({ file: 'a.mp4', format: 'gif', width: 480, height: 270, gifNode: true, seconds }).save.inputs.seconds, 0)
})

test('loopPrompt: sem o nó, o GIF continua saindo em quadros para o app montar; o WebP não muda', () => {
  const plain = loopPrompt({ file: 'a.mp4', format: 'gif', width: 320, height: 176 })
  assert.deepEqual(types(plain), ['LoadVideo', 'GetVideoComponents', 'ImageScale', 'PreviewImage'])
  assert.deepEqual(loopPrompt({ file: 'a.mp4', format: 'gif', width: 320, height: 176, gifNode: false, seconds: 4 }), plain)
  const webp = loopPrompt({ file: 'a.mp4', format: 'webp', width: 480, height: 264 })
  assert.deepEqual(loopPrompt({ file: 'a.mp4', format: 'webp', width: 480, height: 264, gifNode: true, seconds: 4 }), webp)
  fitsCatalog(webp)
})

const video = () => ({
  decode: { class_type: 'VAEDecode', inputs: {} },
  create: { class_type: 'CreateVideo', inputs: { images: ['decode', 0], audio: ['sound', 0], fps: 24 } },
})

test('withOverlay: no Frames Engine a camada entra num nó só, com a transparência do LoadImage', () => {
  const prompt = video()
  assert.equal(withOverlay(prompt, 'frames_texto_1.png', true), true)
  assert.deepEqual(prompt.textOn, { class_type: 'FramesLayerOnFrames', inputs: { images: ['decode', 0], layer: ['textLayer', 0], mask: ['textLayer', 1] } })
  assert.deepEqual(prompt.textLayer, { class_type: 'LoadImage', inputs: { image: 'frames_texto_1.png' } })
  assert.ok(!('textAlpha' in prompt))
  assert.deepEqual(prompt.create.inputs, { images: ['textOn', 0], fps: 24 })
  fitsCatalog(prompt)
})

test('withOverlay: no ComfyUI, os três nós de antes', () => {
  const prompt = video()
  assert.equal(withOverlay(prompt, 'frames_texto_1.png'), true)
  assert.deepEqual(types(prompt).slice(2), ['LoadImage', 'InvertMask', 'ImageCompositeMasked'])
  assert.deepEqual(prompt.create.inputs, { images: ['textOn', 0], fps: 24 })
  fitsCatalog(prompt)
})

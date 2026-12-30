import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { brainGraph } from '../src/engine/agent.mjs'
import { appSpec } from '../src/engine/app.mjs'
import { readGuard, SWAP_FRAMES, SWAP_TEMPLATE, swapLength, swapPrompt } from '../src/engine/swap.mjs'

const read = (/** @type {string} */ f) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'))
const build = (/** @type {any} */ p) => swapPrompt(read(`comfy/${SWAP_TEMPLATE}.json`), read('catalog.json'), { image: 'foto.png', photo: { width: 768, height: 1344 }, video: 'cena.mp4', wide: true, frames: 60, rate: 24, text: 'a bald man in a studio', seed: 5, ...p })
const only = (/** @type {any} */ g, /** @type {string} */ type) => Object.values(g).filter((/** @type {any} */ n) => n.class_type === type).map((/** @type {any} */ n) => n.inputs)
/** Toda ligação aponta para um nó que está no pedido. @param {any} g */
const whole = g => Object.values(g).every((/** @type {any} */ n) => Object.values(n.inputs).every(v => !Array.isArray(v) || v[0] in g))

test('trocar a pessoa: um vídeo curto é uma parte só, com o texto, a seed e o som dele', () => {
  const { prompt, width, height, seconds } = build({})
  assert.deepEqual([width, height, seconds], [896, 512, 57 / 24])
  assert.equal(only(prompt, 'WanSCAILToVideo').length, 1)
  assert.equal(only(prompt, 'SaveVideo').length, 1)
  assert.ok(whole(prompt))
  assert.equal(only(prompt, 'SamplerCustom')[0].noise_seed, 5)
  assert.ok(only(prompt, 'CLIPTextEncode').some(i => i.text === 'a bald man in a studio'))
  for (const frames of [60, 145]) {
    const texts = only(build({ frames }).prompt, 'CLIPTextEncode').map(i => i.text)
    assert.deepEqual([...new Set(texts)].sort(), ['', 'a bald man in a studio', 'human'], 'nada do exemplo do fluxo fica')
  }
  const masks = only(build({ frames: 145 }).prompt, 'SCAIL2ColoredMask')
  assert.deepEqual(masks.map(i => [i.sort_by, i.object_indices]), [['area', '0'], ['area', '0']], 'só a pessoa maior muda, nas duas partes')
  assert.deepEqual(only(prompt, 'Video Slice')[0].duration, 57.5 / 24)
  assert.ok(only(prompt, 'GetVideoComponents').every(i => prompt[i.video[0]].class_type === 'Video Slice'), 'o vídeo inteiro abriria na memória')
  assert.ok(prompt[only(prompt, 'CreateVideo')[0].audio[0]].class_type === 'GetVideoComponents')
})

test('trocar a pessoa: um vídeo longo são duas partes que repetem 5 quadros, sem passar do que ele tem', () => {
  const { prompt, seconds } = build({ frames: 145 })
  assert.equal(seconds, 145 / 24)
  assert.ok(whole(prompt))
  const parts = only(prompt, 'WanSCAILToVideo').map(i => prompt[prompt[i.pose_video[0]].inputs.input[0]].inputs)
  assert.deepEqual(parts.map(i => [i.batch_index, i.length]).sort((a, b) => a[0] - b[0]), [[0, 81], [76, 69]])
  assert.deepEqual([3, 60, 90, 100, 101, 145, 900].map(swapLength), [5, 57, 81, 81, 101, 145, SWAP_FRAMES])
})

test('trocar a pessoa: a foto entra inteira e recortada sobre a cena desfocada, em pé ou deitada', () => {
  for (const [wide, photo, at] of /** @type {const} */ ([[true, { width: 768, height: 1344 }, [603, 0, 585, 1024]], [false, { width: 1600, height: 900 }, [0, 1216, 1024, 576]]])) {
    const { prompt } = build({ wide, photo })
    const [put] = only(prompt, 'ImageCompositeMasked')
    const size = prompt[put.source[0]].inputs
    assert.deepEqual([put.x, put.y, size['resize_type.width'], size['resize_type.height']], at)
    // Nem o modelo nem quem acha a pessoa olham a foto como veio, com o fundo dela.
    const sees = [only(prompt, 'WanSCAILToVideo')[0].reference_image, only(prompt, 'CLIPVisionEncode')[0].image]
    assert.ok(sees.every(link => prompt[link[0]].class_type === 'ImageCompositeMasked'))
    assert.ok(only(prompt, 'RemoveBackground').every(i => prompt[i.image[0]].class_type === 'LoadImage'))
  }
})

test('trocar a pessoa abre no modo simples e pede a autorização de quem aparece', () => {
  const spec = appSpec(read(`comfy/${SWAP_TEMPLATE}.json`), read('catalog.json'))
  assert.equal(spec.unsupported, null)
  assert.equal(spec.people, 'swap')
  assert.deepEqual(spec.controls.map(c => c.id.replace(/:.*/, '')), ['text', 'image', 'video', 'seed'])
  assert.equal(spec.controls[2].frames, SWAP_FRAMES)
})

test('trocar a pessoa: criança, cena íntima e resposta que não diz nada não passam', () => {
  assert.equal(readGuard('{"age": "34", "intimate": false}'), 'ok')
  assert.equal(readGuard('```json\n{"age": 20, "intimate": false}\n```'), 'ok')
  assert.equal(readGuard('{"age": 19, "intimate": false}'), 'child')
  assert.equal(readGuard('{"age": "about 12", "intimate": false}'), null)
  assert.equal(readGuard('{"age": 15, "intimate": false}'), 'child')
  assert.equal(readGuard('{"age": 0, "intimate": false}'), 'child')
  assert.equal(readGuard('{"age": 30, "intimate": true}'), 'intimate')
  for (const bad of ['', 'I cannot tell', '{"intimate": false}', '{"age": 30}']) assert.equal(readGuard(bad), null)
})

test('o modelo que vê abre só o trecho pedido de um vídeo', () => {
  const g = brainGraph('m', 't', 's', 'p', { images: [{ file: 'v.mp4', folder: 'input', frame: 3, lasts: 2 }, { file: 'w.mp4', folder: 'input', frame: 3 }] })
  assert.equal(g.slice1.inputs.duration, 2)
  assert.deepEqual([g.parts1.inputs.video[0], g.parts2.inputs.video[0]], ['slice1', 'video2'])
})

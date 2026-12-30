import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { brainGraph } from '../src/engine/agent.mjs'
import { appSpec } from '../src/engine/app.mjs'
import { headBox } from '../src/engine/person.mjs'
import { EYES } from '../src/engine/agent.mjs'
import { boxesPrompt, GUARD_MODEL, isCropped, maskBox, onScreen, placePhoto, readGuard, readTextGuard, SWAP_FRAMES, SWAP_TEMPLATE, swapLength, swapPrompt } from '../src/engine/swap.mjs'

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
  assert.deepEqual(masks.map(i => [i.sort_by, i.object_indices]), [['area', '0']], 'só a pessoa maior muda')
  const long = build({ frames: 145 }).prompt
  assert.ok(masks.every(i => long[i.ref_track_data[0]].class_type === 'MaskComposite') && only(long, 'SAM3_VideoTrack').length === 1, 'na foto, vale o recorte dela')
  // Seguida uma vez só, no vídeo inteiro: a segunda parte não escolhe outra pessoa.
  assert.equal(long[long[only(long, 'SAM3_VideoTrack')[0].images[0]].inputs.input[0]].class_type, 'GetVideoComponents')
  const cuts = only(long, 'WanSCAILToVideo').map(i => [long[i.pose_video_mask[0]].inputs, long[long[i.pose_video[0]].inputs.input[0]].inputs])
  assert.ok(cuts.every(([mask, picture]) => mask.batch_index === picture.batch_index && mask.length === picture.length) && cuts[0][0].batch_index !== cuts[1][0].batch_index, 'a máscara é dos mesmos quadros')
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
    const [mask] = only(prompt, 'MaskComposite')
    assert.deepEqual([mask.x, mask.y, only(prompt, 'SolidMask')[0].width, only(prompt, 'SolidMask')[0].height], [put.x, put.y, ...(wide ? [1792, 1024] : [1024, 1792])], 'a máscara fica onde a foto foi colada')
    const sees = [only(prompt, 'WanSCAILToVideo')[0].reference_image, only(prompt, 'CLIPVisionEncode')[0].image]
    assert.ok(sees.every(link => prompt[link[0]].class_type === 'ImageCompositeMasked'))
    assert.ok(only(prompt, 'RemoveBackground').every(i => prompt[i.image[0]].class_type === 'LoadImage'))
  }
})

// As caixas e as posições medidas na placa, com vídeos de verdade.
test('trocar a pessoa: ela entra no tamanho e no lugar de quem está no vídeo', () => {
  const tall = { width: 512, height: 896 }
  const wide = { width: 896, height: 512 }
  const near = (/** @type {number[]} */ got, /** @type {number[]} */ want, by = 3) => assert.ok(got.every((v, i) => Math.abs(v - want[i]) <= by), `${got} no lugar de ${want}`)
  // Corpo inteiro: a foto sai do quadro embaixo, e o que sobra é cortado antes.
  const body = placePhoto({ width: 768, height: 1344 }, tall, { from: [212, 61, 596, 1317], to: [195, 316, 354, 874], feet: true })
  near([body.x, body.y, body.width, body.height], [190, 578, 682, 1194])
  near([body.crop.x, body.crop.y, body.crop.width, body.crop.height], [0, 0, 768, 1344])
  // De perto, pela cabeça: a foto passa do quadro em cima e embaixo, e a posição nunca é negativa.
  const face = placePhoto({ width: 896, height: 1152 }, wide, { from: [247, 138, 677, 714], to: [294, 0, 673, 448], feet: false })
  near([face.x, face.y, face.width, face.height], [248, 0, 1394, 1024])
  near([face.crop.x, face.crop.y, face.crop.width, face.crop.height], [0, 138, 896, 658])
  // À esquerda do quadro, o corte tira a parte de fora.
  const left = placePhoto({ width: 1000, height: 1000 }, wide, { from: [400, 100, 600, 900], to: [0, 50, 100, 450], feet: true })
  assert.deepEqual([left.x, left.crop.x > 0], [0, true])
  // Uma caixa sem sentido não some com a pessoa: a foto entra inteira.
  assert.deepEqual(placePhoto({ width: 768, height: 1344 }, wide, { from: [0, 0, 5, 5], to: [0, 0, 800, 500], feet: true }), placePhoto({ width: 768, height: 1344 }, wide))
  const { prompt } = build({ photo: { width: 896, height: 1152 }, match: { from: [247, 138, 677, 714], to: [294, 0, 673, 448], feet: false } })
  const [put] = only(prompt, 'ImageCompositeMasked')
  assert.ok(whole(prompt) && put.x >= 0 && put.y >= 0)
  const { image: _, ...cut } = only(prompt, 'ImageCrop')[0]
  const { mask: __, ...marked } = only(prompt, 'CropMask')[0]
  assert.deepEqual(cut, marked, 'a foto e o recorte dela são cortados no mesmo lugar')
})

test('trocar a pessoa: achar a pessoa na máscara, na borda e no quadro cortado no centro', () => {
  const data = new Uint8Array(6 * 4 * 4)
  for (const [x, y] of [[2, 1], [3, 2]]) data[(y * 6 + x) * 4] = 255
  assert.deepEqual(maskBox({ data, width: 6, height: 4 }), [2, 1, 4, 3])
  assert.equal(maskBox({ data: new Uint8Array(96), width: 6, height: 4 }), null)
  assert.ok(isCropped([0, 0, 10, 512], { width: 896, height: 512 }) && !isCropped([0, 0, 10, 480], { width: 896, height: 512 }))
  // 1920x1080 vira 910x512, e o corte tira 7 de cada lado.
  assert.deepEqual(onScreen([960, 540, 1920, 1080], { width: 1920, height: 1080 }, { width: 896, height: 512 }).map(Math.round), [448, 256, 903, 512])
  assert.deepEqual(headBox('{"head": [250, 100, 750, 600]}', { width: 1000, height: 1000 }), [250, 100, 750, 600])
  assert.equal(headBox('nada', { width: 1000, height: 1000 }), null)
  const g = boxesPrompt({ image: 'a.png', video: 'b.mp4', wide: true, rate: 24 })
  assert.ok(whole(g) && g.who.class_type === 'PreviewImage' && g.photo.class_type === 'PreviewImage')
})

test('trocar a pessoa abre no modo simples e pede a autorização de quem aparece', () => {
  const spec = appSpec(read(`comfy/${SWAP_TEMPLATE}.json`), read('catalog.json'))
  assert.equal(spec.unsupported, null)
  assert.equal(spec.people, 'swap')
  assert.deepEqual(spec.controls.map(c => c.id.replace(/:.*/, '')), ['text', 'image', 'video', 'seed'])
  assert.equal(spec.controls[2].frames, SWAP_FRAMES)
})

test('trocar a pessoa: criança, cena íntima e resposta que não diz nada não passam', () => {
  assert.ok(EYES.some(([file]) => file === GUARD_MODEL.name), 'quem confere tem de ser um modelo que o app sabe usar')
  assert.equal(readGuard('{"age": "34", "intimate": false}'), 'ok')
  assert.equal(readGuard('```json\n{"age": 20, "intimate": false}\n```'), 'ok')
  assert.equal(readGuard('{"age": 19, "intimate": false}'), 'child')
  assert.equal(readGuard('{"age": "about 12", "intimate": false}'), null)
  assert.equal(readGuard('{"age": 15, "intimate": false}'), 'child')
  assert.equal(readGuard('{"age": 0, "intimate": false}'), 'child')
  assert.equal(readGuard('{"age": 30, "intimate": true}'), 'intimate')
  assert.deepEqual(['{"minor": false, "intimate": false}', '{"minor": true, "intimate": false}', '{"minor": false, "intimate": true}'].map(readTextGuard), ['ok', 'child', 'intimate'])
  for (const bad of ['', 'fine', '{"minor": false}', '{"minor": "no", "intimate": false}', 'null']) assert.equal(readTextGuard(bad), null)
  for (const bad of ['', 'null', 'I cannot tell', '{"intimate": false}', '{"age": 30}']) assert.equal(readGuard(bad), null)
})

test('o modelo que vê abre só o trecho pedido de um vídeo', () => {
  const g = brainGraph('m', 't', 's', 'p', { images: [{ file: 'v.mp4', folder: 'input', frame: 3, lasts: 2 }, { file: 'w.mp4', folder: 'input', frame: 3 }] })
  assert.equal(g.slice1.inputs.duration, 2)
  assert.deepEqual([g.parts1.inputs.video[0], g.parts2.inputs.video[0]], ['slice1', 'video2'])
})

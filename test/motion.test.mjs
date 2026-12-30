import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { appSpec, clipUse } from '../src/engine/app.mjs'
import { MOTION_FRAMES, MOTION_TEMPLATE, motionPrompt } from '../src/engine/motion.mjs'

const read = (/** @type {string} */ f) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'))
const build = (/** @type {any} */ p) => motionPrompt(read(`comfy/${MOTION_TEMPLATE}.json`), read('catalog.json'), { image: 'foto.png', video: 'danca.mp4', frames: 200, rate: 25, text: 'an old man on a pier', seed: 5, ...p })
const only = (/** @type {any} */ g, /** @type {string} */ type) => Object.values(g).filter((/** @type {any} */ n) => n.class_type === type).map((/** @type {any} */ n) => n.inputs)

test('copiar o movimento: a foto, o vídeo, os textos e a seed entram, e só um vídeo é salvo', () => {
  const { prompt, width, height, seconds } = build({})
  assert.deepEqual([width, height, seconds, only(prompt, 'WanAnimate2ToVideo')[0].length], [480, 832, 81 / 25, 81])
  assert.equal(only(prompt, 'LoadImage')[0].image, 'foto.png')
  assert.equal(only(prompt, 'LoadVideo')[0].file, 'danca.mp4')
  assert.equal(only(prompt, 'SamplerCustom')[0].noise_seed, 5)
  assert.equal(only(prompt, 'SaveVideo').length, 1)
  assert.equal(only(prompt, 'ImageStitch').length + only(prompt, 'PreviewAny').length, 0, 'nada além do vídeo roda')
  const texts = only(prompt, 'CLIPTextEncode').map(i => i.text)
  assert.ok(texts.includes('an old man on a pier') && texts.includes('A person moves exactly like the person in the video.'))
  const reads = only(prompt, 'GetVideoComponents').map(i => i.video[0])
  assert.ok(reads.length > 1 && reads.every(id => prompt[id].class_type === 'Video Slice'), 'o vídeo inteiro abriria na memória')
  assert.equal(only(prompt, 'Video Slice')[0].duration, 81.5 / 25)
})

test('copiar o movimento: o tamanho é múltiplo de 16 em todo lugar, e nunca mais quadros do que o vídeo tem', () => {
  const { prompt } = build({ frames: 75, wide: true })
  assert.equal(only(prompt, 'WanAnimate2ToVideo')[0].length, 73)
  for (const i of only(prompt, 'ResizeImageMaskNode')) assert.deepEqual([i['resize_type.width'], i['resize_type.height']], [832, 480])
  assert.equal(only(build({ frames: 3 }).prompt, 'WanAnimate2ToVideo')[0].length, 5)
})

test('copiar o movimento abre no modo simples: descrição, quem se move, o vídeo e a seed', () => {
  const spec = appSpec(read(`comfy/${MOTION_TEMPLATE}.json`), read('catalog.json'))
  assert.equal(spec.unsupported, null)
  assert.deepEqual(spec.controls.map(c => c.id.replace(/:.*/, '')), ['text', 'image', 'video', 'seed'])
  // A conta da memória usa os mesmos quadros do pedido: um vídeo de 60 por segundo abre 1,35 s, e não 3,4.
  const use = spec.controls[2]
  assert.equal(use.frames, MOTION_FRAMES)
  assert.deepEqual(clipUse({ seconds: 10, frames: 600, picture: 10 }, use), { rate: 60, lasts: 1.35 })
  assert.equal(clipUse({ seconds: 10, frames: 150, picture: 10 }, use).lasts, 5.4)
  assert.equal(clipUse({ seconds: 2, frames: 60, picture: 2 }, use).lasts, 2)
  assert.equal(clipUse({ seconds: 0, frames: 0, picture: 0 }, {}).lasts, Infinity)
})

test('o Wan Animate 2 completo, que pede outros passos, continua nos nós', () => {
  const full = JSON.parse(JSON.stringify(read(`comfy/${MOTION_TEMPLATE}.json`)).replaceAll('wan_animate_2_distill_int8', 'wan_animate_2_int8'))
  const spec = appSpec(full, read('catalog.json'))
  assert.match(String(spec.unsupported), /makes a new video/)
  assert.ok(!spec.people)
})

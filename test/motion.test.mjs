import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { MOTION_TEMPLATE, motionPrompt } from '../src/engine/motion.mjs'

const read = (/** @type {string} */ f) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'))
const build = (/** @type {any} */ p) => motionPrompt(read(`comfy/${MOTION_TEMPLATE}.json`), read('catalog.json'), { image: 'foto.png', video: 'danca.mp4', frames: 200, who: 'an old man', place: 'a pier', movement: 'A person waves.', seed: 5, ...p })
const only = (/** @type {any} */ g, /** @type {string} */ type) => Object.values(g).filter((/** @type {any} */ n) => n.class_type === type).map((/** @type {any} */ n) => n.inputs)

test('copiar o movimento: a foto, o vídeo, os textos e a seed entram, e só um vídeo é salvo', () => {
  const { prompt, width, height, length } = build({})
  assert.deepEqual([width, height, length], [480, 832, 81])
  assert.equal(only(prompt, 'LoadImage')[0].image, 'foto.png')
  assert.equal(only(prompt, 'LoadVideo')[0].file, 'danca.mp4')
  assert.equal(only(prompt, 'SamplerCustom')[0].noise_seed, 5)
  assert.equal(only(prompt, 'SaveVideo').length, 1)
  assert.equal(only(prompt, 'ImageStitch').length + only(prompt, 'PreviewAny').length, 0, 'nada além do vídeo roda')
  const texts = only(prompt, 'CLIPTextEncode').map(i => i.text)
  assert.ok(texts.includes('Character appearance description: an old man\nBackground description: a pier') && texts.includes('A person waves.'))
})

test('copiar o movimento: o tamanho é múltiplo de 16 em todo lugar, e nunca mais quadros do que o vídeo tem', () => {
  const { prompt, length } = build({ frames: 75, wide: true })
  assert.equal(length, 73)
  for (const i of only(prompt, 'ResizeImageMaskNode')) assert.deepEqual([i['resize_type.width'], i['resize_type.height']], [832, 480])
  assert.equal(build({ frames: 3 }).length, 5)
})

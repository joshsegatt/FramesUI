import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { appSpec } from '../src/engine/app.mjs'
import { PLACE_FRAMES, PLACE_TEMPLATE, placeLength, placePrompt } from '../src/engine/place.mjs'

const read = (/** @type {string} */ f) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'))
const build = (/** @type {any} */ p) => placePrompt(read(`comfy/${PLACE_TEMPLATE}.json`), read('catalog.json'), { video: 'cena.mp4', wide: false, frames: 200, rate: 24, text: 'a snowy forest at dusk.', seed: 5, ...p })
const only = (/** @type {any} */ g, /** @type {string} */ type) => Object.values(g).filter((/** @type {any} */ n) => n.class_type === type).map((/** @type {any} */ n) => n.inputs)

test('trocar o lugar: o vídeo, o texto e a seed vão no pedido, sem nada do exemplo do fluxo', () => {
  const { prompt, width, height, seconds } = build({})
  assert.deepEqual([width, height, seconds], [480, 864, PLACE_FRAMES / 24])
  assert.ok(Object.values(prompt).every(n => Object.values(n.inputs).every(v => !Array.isArray(v) || v[0] in prompt)), 'toda ligação aponta para um nó do pedido')
  const [guide] = only(prompt, 'BerniniConditioning')
  assert.deepEqual([guide.width, guide.height, guide.length], [480, 864, PLACE_FRAMES])
  assert.ok(!Object.keys(guide).some(k => /^reference_/.test(k)) && !only(prompt, 'LoadImage').length, 'a foto do exemplo não entra')
  const { text } = prompt[guide.positive[0]].inputs
  assert.match(text, /with this one: a snowy forest at dusk\. Keep the clothes/)
  assert.ok(!/studio backdrop/.test(JSON.stringify(prompt)))
  assert.equal(only(prompt, 'LoadVideo')[0].file, 'cena.mp4')
  assert.deepEqual(only(prompt, 'SamplerCustom').filter(i => i.add_noise).map(i => i.noise_seed), [5])
  assert.equal(only(prompt, 'SaveVideo').length, 1)
  assert.deepEqual([build({ wide: true }).width, build({ wide: true }).height], [864, 480])
})

test('trocar o lugar: só o trecho usado é aberto, no ritmo e com o som do vídeo', () => {
  const { prompt } = build({ frames: 60, rate: 30 })
  assert.deepEqual(only(prompt, 'Video Slice'), [{ ...only(prompt, 'Video Slice')[0], start_time: 0, duration: 57.5 / 30 }])
  assert.ok(only(prompt, 'GetVideoComponents').every(i => prompt[i.video[0]].class_type === 'Video Slice'))
  const [film] = only(prompt, 'CreateVideo')
  assert.ok([film.audio, film.fps].every(link => prompt[link[0]].class_type === 'GetVideoComponents'))
  assert.deepEqual([1, 60, 73, 75, 900].map(placeLength), [5, 57, 73, 73, PLACE_FRAMES])
})

test('trocar o lugar abre no modo simples, sem foto, e pede a autorização de quem aparece', () => {
  const spec = appSpec(read(`comfy/${PLACE_TEMPLATE}.json`), read('catalog.json'))
  assert.equal(spec.unsupported, null)
  assert.equal(spec.people, 'place')
  assert.deepEqual(spec.controls.map(c => c.id.replace(/:.*/, '')), ['text', 'video', 'seed'])
  assert.equal(spec.controls[1].frames, PLACE_FRAMES)
})

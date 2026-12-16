import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { modelTitle, objectiveOf, rebrand, stageOf, summaryOf, templateModels } from '../src/engine/templates.mjs'

const fixture = name => JSON.parse(readFileSync(new URL(`./fixtures/comfy/${name}.json`, import.meta.url), 'utf8'))

test('nome curto do modelo: sem "text to image" e sem colchetes, igual em toda tela', () => {
  assert.equal(modelTitle('FLUX.2 [Klein] 4B: Text to Image'), 'FLUX.2 Klein 4B')
  assert.equal(modelTitle('Z-Image-Turbo Int8 text-to-image'), 'Z-Image-Turbo Int8')
  assert.equal(modelTitle('Wan 2.2 5B Image to Video'), 'Wan 2.2 5B')
  assert.equal(modelTitle('Text to Image'), 'Text to Image', 'nada sobra: fica o título')
})

test('objetivo pela categoria do motor e por receber imagem', () => {
  assert.equal(objectiveOf('Image', false), 'create')
  assert.equal(objectiveOf('Image', true), 'edit')
  assert.equal(objectiveOf('Characters & Avatars', false), 'edit')
  assert.equal(objectiveOf('Video', true), 'video')
  assert.equal(objectiveOf('Image Tools', true), 'tools')
  assert.equal(objectiveOf('Audio', false), 'other')
})

test('resumo: a primeira frase, cortada em 140 caracteres', () => {
  assert.equal(summaryOf('Gera imagens. Usa o modelo X.'), 'Gera imagens.')
  const long = summaryOf(`${'a'.repeat(200)}.`)
  assert.equal(long.length, 138)
  assert.ok(long.endsWith('…'))
})

test('nome do motor nunca aparece: vira FramesUI', () => {
  assert.equal(rebrand('Saves to your ComfyUI output folder.'), 'Saves to your FramesUI output folder.')
  assert.equal(rebrand(undefined), '')
})

test('modelos que o fluxo pede, inclusive dentro de subgrafos, sem repetir', () => {
  const models = templateModels(fixture('image_qwen_image_2_1_turbo_t2i'))
  assert.ok(models.length >= 3)
  assert.equal(new Set(models.map(m => m.name)).size, models.length)
  assert.ok(models.every(m => m.name && m.url.startsWith('https://') && m.directory))
})

test('etapa pela classe do nó: amostrador carrega, decodificar e salvar finalizam', () => {
  assert.equal(stageOf('KSampler'), 'load')
  assert.equal(stageOf('SamplerCustomAdvanced'), 'load')
  assert.equal(stageOf('KSamplerSelect'), null)
  assert.equal(stageOf('VAEDecode'), 'finish')
  assert.equal(stageOf('SaveImage'), 'finish')
  assert.equal(stageOf('CLIPTextEncode'), null)
})

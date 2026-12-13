import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { imagePrompt, usedModels } from '../src/engine/image.mjs'

// Fluxos prontos reais do motor e o catálogo real dele (recorte).
const info = JSON.parse(readFileSync(new URL('./fixtures/catalog.json', import.meta.url), 'utf8'))
const fixture = name => JSON.parse(readFileSync(new URL(`./fixtures/comfy/${name}.json`, import.meta.url), 'utf8'))
const base = { prompt: 'um farol na neblina', negative: 'borrado', width: 1152, height: 896, batch: 2, seed: 1234 }
const byType = (prompt, t) => Object.entries(prompt).filter(([, n]) => n.class_type === t)

test('Z-Image Turbo (subgrafo, sem negativo próprio): texto, tamanho, lote e seed', () => {
  const { prompt, negative, steps } = imagePrompt(fixture('image_z_image_turbo'), info, base)
  assert.equal(negative, false, 'o negativo do Z-Image é o positivo zerado: não recebe texto')
  const texts = byType(prompt, 'CLIPTextEncode').map(([, n]) => n.inputs.text)
  assert.ok(texts.includes('um farol na neblina'))
  assert.ok(!texts.includes('borrado'), 'texto negativo não vai parar no positivo')
  const [[, latent]] = byType(prompt, 'EmptySD3LatentImage')
  assert.deepEqual([latent.inputs.width, latent.inputs.height, latent.inputs.batch_size], [1152, 896, 2])
  assert.equal(byType(prompt, 'KSampler')[0][1].inputs.seed, 1234)
  assert.equal(byType(prompt, 'SaveImage')[0][1].inputs.filename_prefix, 'Frames')
  assert.ok(steps > 0)
})

test('SDXL: negativo próprio recebe o texto', () => {
  const { prompt, negative } = imagePrompt(fixture('image_sdxl_simple'), info, base)
  assert.equal(negative, true)
  const texts = byType(prompt, 'CLIPTextEncode').map(([, n]) => n.inputs.text)
  assert.deepEqual(texts.sort(), ['borrado', 'um farol na neblina'])
})

test('imagem de entrada: redimensiona, codifica pelo VAE do modelo e usa a força como denoise', () => {
  const { prompt } = imagePrompt(fixture('image_z_image_turbo'), info, { ...base, image: 'minha.png', strength: 0.4 })
  assert.equal(byType(prompt, 'EmptySD3LatentImage').length, 0, 'latente vazio sai')
  const [[, sampler]] = byType(prompt, 'KSampler')
  assert.equal(sampler.inputs.denoise, 0.4)
  assert.deepEqual(sampler.inputs.latent_image, ['frames_batch', 0], 'lote de 2 repete a imagem codificada')
  assert.equal(prompt.frames_in.inputs.image, 'minha.png')
  assert.deepEqual([prompt.frames_scale.inputs.width, prompt.frames_scale.inputs.height], [1152, 896])
  const [[, decode]] = byType(prompt, 'VAEDecode')
  assert.deepEqual(prompt.frames_enc.inputs.vae, decode.inputs.vae, 'mesmo VAE da saída')
})

test('Qwen Image 2.1: o texto vai direto, sem o modelo que reescreve a descrição (nem o download dele)', () => {
  const template = fixture('image_qwen_image_2_1_turbo_t2i')
  const { prompt } = imagePrompt(template, info, base)
  assert.equal(byType(prompt, 'TextEncodeQwenImage21')[0][1].inputs.prompt, 'um farol na neblina')
  for (const skipped of ['TextGenerateV2', 'PreviewAny', 'ComfySwitchNode']) assert.equal(byType(prompt, skipped).length, 0, skipped)
  const [[, latent]] = byType(prompt, 'EmptyLatentImage')
  assert.deepEqual([latent.inputs.width, latent.inputs.height, latent.inputs.batch_size], [1152, 896, 2])
  assert.equal(byType(prompt, 'SaveImageAdvanced')[0][1].inputs.filename_prefix, 'Frames')
  const files = ['qwen_image_2.1_turbo_int8_convrot.safetensors', 'qwen3vl_8b_int8_convrot.safetensors', 'qwen_image_2.1_vae_bf16.safetensors']
  const all = [...files, 'qwen3.5_9b_qwen_image_2.1_pe_t2i.int8_convrot.safetensors'].map(name => ({ name }))
  assert.deepEqual(usedModels(prompt, all).map(m => m.name), files)
})

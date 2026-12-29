import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { imagePrompt, lighterSwaps, samplerOf, usedModels, withBranch, withLighter } from '../src/engine/image.mjs'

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

test('Klein do Editar (fp8) serve à aba Imagem quando a versão inteira não está no PC', () => {
  const disk = new Set(['diffusion_models/flux-2-klein-4b-fp8.safetensors', 'text_encoders/qwen_3_4b_fp8_mixed.safetensors'])
  const swaps = lighterSwaps((folder, file) => disk.has(`${folder}/${file}`))
  assert.deepEqual(swaps, { 'flux-2-klein-4b.safetensors': 'flux-2-klein-4b-fp8.safetensors', 'qwen_3_4b.safetensors': 'qwen_3_4b_fp8_mixed.safetensors' })
  // Com a inteira no PC, vale a inteira.
  disk.add('diffusion_models/flux-2-klein-4b.safetensors')
  assert.deepEqual(Object.keys(lighterSwaps((folder, file) => disk.has(`${folder}/${file}`))), ['qwen_3_4b.safetensors'])
  // Troca só os campos dos nós (também dentro de subgrafos); a lista de downloads fica com o endereço da inteira.
  const template = {
    nodes: [{ type: 'UNETLoader', widgets_values: ['flux-2-klein-4b.safetensors', 'default'], properties: { models: [{ name: 'flux-2-klein-4b.safetensors', url: 'https://x/flux-2-klein-4b.safetensors' }] } }],
    definitions: { subgraphs: [{ nodes: [{ type: 'CLIPLoader', widgets_values: ['qwen_3_4b.safetensors', 'flux2', 'default'] }] }] },
  }
  const out = withLighter(template, swaps)
  assert.equal(out.nodes[0].widgets_values[0], 'flux-2-klein-4b-fp8.safetensors')
  assert.equal(out.nodes[0].properties.models[0].name, 'flux-2-klein-4b.safetensors')
  assert.equal(out.definitions.subgraphs[0].nodes[0].widgets_values[0], 'qwen_3_4b_fp8_mixed.safetensors')
  assert.equal(template.nodes[0].widgets_values[0], 'flux-2-klein-4b.safetensors')
  assert.equal(withLighter(template, {}), template)
})
test('Klein da aba Imagem: sem o base no PC e com o destilado (ou o fp8 do Editar), liga o caminho destilado', () => {
  const template = { nodes: [{ id: 9, mode: 0 }, { id: 75, mode: 0 }, { id: 77, mode: 4 }, { id: 78, mode: 4 }, { id: 76, mode: 0 }] }
  const modes = (/** @type {any} */ t) => Object.fromEntries(t.nodes.map((/** @type {any} */ n) => [n.id, n.mode]))
  const fp8 = (/** @type {string} */ folder, /** @type {string} */ file) => `${folder}/${file}` === 'diffusion_models/flux-2-klein-4b-fp8.safetensors'
  assert.deepEqual(modes(withBranch('image_flux2_klein_text_to_image', template, fp8)), { 9: 4, 75: 4, 77: 0, 78: 0, 76: 0 })
  // Com o base no PC, ou sem nenhum dos dois, fica como veio; outro fluxo nunca muda.
  assert.equal(withBranch('image_flux2_klein_text_to_image', template, (_, f) => f === 'flux-2-klein-base-4b.safetensors' || f === 'flux-2-klein-4b-fp8.safetensors'), template)
  assert.equal(withBranch('image_flux2_klein_text_to_image', template, () => false), template)
  assert.equal(withBranch('image_z_image_turbo', template, fp8), template)
})
test('versão da placa: NVFP4 só nas RTX 50; leitor de texto em 4 bits só nas NVIDIA de até 8 GB e só no Z-Image', async () => {
  const { cardKinds, cardSwaps, forCard, swapFiles } = await import('../src/engine/image.mjs')
  assert.deepEqual(cardKinds('NVIDIA GeForce RTX 5070 Ti', 16), ['fp4', 'any'])
  assert.deepEqual(cardKinds('NVIDIA GeForce RTX 5060', 8), ['fp4', 'small', 'any'])
  assert.deepEqual(cardKinds('NVIDIA GeForce RTX 4060', 8), ['small', 'any'])
  assert.deepEqual(cardKinds('NVIDIA GeForce RTX 3090', 24), ['any'])
  assert.deepEqual(cardKinds('AMD Radeon RX 9070', 16), ['any'])
  assert.deepEqual(cardKinds('AMD Radeon RX 7600', 8), ['any'], 'NVFP4 e o leitor de 4 bits ficam de fora da AMD até a prova numa delas')
  const all = () => true
  assert.deepEqual(cardSwaps(['fp4'], all), { 'z_image_turbo_int8_convrot.safetensors': 'z_image_turbo_nvfp4.safetensors', 'seedvr2_3b_int8_convrot.safetensors': 'seedvr2_3b_nvfp4.safetensors' })
  assert.deepEqual(cardSwaps(['fp4'], () => false), {}, 'sem a versão no disco, nada troca')
  assert.equal(cardSwaps(['small'], all, 'image_z_image_turbo_int8')['qwen_3_4b_fp8_mixed.safetensors'], 'qwen_3_4b_fp4_mixed.safetensors')
  assert.equal(cardSwaps(['small'], all, 'image_flux2_klein_image_edit_4b_distilled')['qwen_3_4b_fp8_mixed.safetensors'], undefined, 'o Editar não foi provado com ele')
  assert.equal(cardSwaps(['small'], all)['qwen_3_4b_fp8_mixed.safetensors'], undefined)
  const m = { name: 'z_image_turbo_int8_convrot.safetensors', url: 'https://huggingface.co/x', directory: 'diffusion_models' }
  assert.equal(forCard(m, ['fp4']).name, 'z_image_turbo_nvfp4.safetensors')
  assert.match(forCard(m, ['fp4']).url, /^https:\/\/huggingface\.co\/Comfy-Org\//)
  assert.equal(forCard(m, []), m)
  const graph = { model: { class_type: 'UNETLoader', inputs: { unet_name: 'seedvr2_3b_int8_convrot.safetensors', x: ['a', 0] } } }
  assert.equal(swapFiles(graph, { 'seedvr2_3b_int8_convrot.safetensors': 'seedvr2_3b_nvfp4.safetensors' }).model.inputs.unet_name, 'seedvr2_3b_nvfp4.safetensors')
  assert.equal(graph.model.inputs.unet_name, 'seedvr2_3b_int8_convrot.safetensors', 'o pedido original não muda')
})

test('versão da placa: o leitor de texto int8 do vídeo Wan vale em toda placa, só no vídeo', async () => {
  const { cardKinds, cardSwaps, forCard } = await import('../src/engine/image.mjs')
  const all = () => true
  assert.equal(cardSwaps(cardKinds('AMD Radeon RX 9070', 16), all, 'video_wan2_2_5B_ti2v')['umt5_xxl_fp8_e4m3fn_scaled.safetensors'], 'umt5_xxl_int8_convrot.safetensors')
  assert.equal(cardSwaps(cardKinds('AMD Radeon RX 9070', 16), all, 'image_z_image_turbo_int8')['umt5_xxl_fp8_e4m3fn_scaled.safetensors'], undefined, 'fora do vídeo, nada troca')
  const m = forCard({ name: 'umt5_xxl_fp8_e4m3fn_scaled.safetensors', url: 'x', directory: 'text_encoders' }, cardKinds('NVIDIA GeForce RTX 3060', 12), 'video_wan2_2_5B_ti2v')
  assert.equal(m.name, 'umt5_xxl_int8_convrot.safetensors', 'quem ainda não tem o vídeo já baixa o int8')
})

test('Mage-Flow: o leitor de texto bf16 vira o Qwen3-VL 4B fp8 que o Agente já baixou', () => {
  const disk = new Set(['text_encoders/qwen3vl_4b_fp8_scaled.safetensors'])
  const swaps = lighterSwaps((folder, file) => disk.has(`${folder}/${file}`))
  assert.equal(swaps['qwen3vl_4b_bf16.safetensors'], 'qwen3vl_4b_fp8_scaled.safetensors')
  const template = { nodes: [{ type: 'CLIPLoader', widgets_values: ['qwen3vl_4b_bf16.safetensors', 'mage', 'default'] }] }
  assert.deepEqual(withLighter(template, swaps).nodes[0].widgets_values, ['qwen3vl_4b_fp8_scaled.safetensors', 'mage', 'default'])
  disk.add('text_encoders/qwen3vl_4b_bf16.safetensors')
  assert.equal(lighterSwaps((folder, file) => disk.has(`${folder}/${file}`))['qwen3vl_4b_bf16.safetensors'], undefined, 'com o bf16 no PC, vale o bf16')
})

test('Mage-Flow Turbo na aba Imagem: o nó de texto entrega o latente; tamanho e lote vão nele, e imagem de entrada é recusada', () => {
  const info = JSON.parse(readFileSync(new URL('./fixtures/catalog.json', import.meta.url), 'utf8'))
  const template = JSON.parse(readFileSync(new URL('./fixtures/comfy/image_mage_flow_turbo_t2i_int8.json', import.meta.url), 'utf8'))
  const { prompt } = imagePrompt(template, info, { prompt: 'um farol', width: 1024, height: 1280, batch: 2, seed: 5 })
  const [text] = Object.values(prompt).filter(n => n.class_type === 'TextEncodeMageFlowEdit')
  assert.equal(text.inputs.prompt, 'um farol')
  assert.deepEqual([text.inputs.width, text.inputs.height, text.inputs.batch_size], [1024, 1280, 2])
  assert.throws(() => imagePrompt(template, info, { prompt: 'x', width: 1024, height: 1024, batch: 1, seed: 1, image: 'a.png' }), /does not accept an input image/)
})

test('com CFG 1 o motor não calcula o negativo: o texto dele não conta', () => {
  const flow = fixture('image_sdxl_simple')
  const text = JSON.stringify(flow)
  const { prompt } = imagePrompt(flow, info, base)
  for (const [, n] of byType(prompt, 'KSampler')) n.inputs.cfg = 1
  assert.equal(samplerOf(prompt)?.negative, undefined)
  assert.ok(samplerOf(imagePrompt(JSON.parse(text), info, base).prompt)?.negative)
})

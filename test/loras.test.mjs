import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { appPrompt, appSpec } from '../src/engine/app.mjs'
import { txt2img } from '../src/engine/client.mjs'
import { imagePrompt } from '../src/engine/image.mjs'
import { addLoras, loraFit, loraShapes, lorasOf, loraTarget, MAX_LORAS, modelShapes, readTensors, triggerOf } from '../src/engine/loras.mjs'
import { videoPrompt } from '../src/engine/video.mjs'

const info = JSON.parse(readFileSync(new URL('./fixtures/catalog.json', import.meta.url), 'utf8'))
const fixture = name => JSON.parse(readFileSync(new URL(`./fixtures/comfy/${name}.json`, import.meta.url), 'utf8'))
const base = { prompt: 'x', width: 1024, height: 1024, batch: 1, seed: 1 }
const two = [{ name: 'a.safetensors', strength: 0.8 }, { name: 'b.safetensors', strength: 0.5 }]
/** Quem lê uma saída. */
const reading = (prompt, id, slot) => Object.entries(prompt).filter(([, n]) => Object.values(n.inputs).some(v => Array.isArray(v) && v[0] === id && v[1] === slot)).map(([k]) => k)

test('lista do pedido: a nova, a única de antes, repetida, força fora da faixa, vazia e o limite', () => {
  assert.deepEqual(lorasOf({ lora: { name: 'a', strength: 0 } }), [{ name: 'a', strength: 0 }])
  assert.deepEqual(lorasOf({ loras: [{ name: 'a' }, { name: 'b', strength: 9 }, { name: 'a', strength: 0.3 }] }), [{ name: 'a', strength: 0.3 }, { name: 'b', strength: 2 }])
  assert.deepEqual(lorasOf({ loras: [], lora: { name: 'a' } }), [], 'a lista vazia vale: a pessoa tirou')
  for (const v of [undefined, null, {}, { lora: null }, { loras: [null, {}] }]) assert.deepEqual(lorasOf(v), [])
  assert.equal(lorasOf({ loras: Array.from({ length: 20 }, (_, i) => ({ name: `l${i}` })) }).length, MAX_LORAS)
})

for (const name of ['image_z_image_turbo', 'image_mage_flow_turbo_t2i_int8', 'image_qwen_image_2_1_turbo_t2i']) {
  test(`${name}: duas LoRAs em fila só no modelo de difusão`, () => {
    const { prompt } = imagePrompt(fixture(name), info, base)
    const { id, folder } = loraTarget(prompt)
    assert.equal(folder, 'diffusion_models')
    const before = reading(prompt, id, 0)
    assert.ok(before.length)
    assert.equal(addLoras(prompt, two), true)
    assert.deepEqual(reading(prompt, id, 0), ['frames_lora1'], 'ninguém mais lê o modelo sem LoRA')
    assert.deepEqual(prompt.frames_lora2.inputs, { model: ['frames_lora1', 0], lora_name: 'b.safetensors', strength_model: 0.5 })
    assert.equal(prompt.frames_lora2.class_type, 'LoraLoaderModelOnly')
    assert.deepEqual(reading(prompt, 'frames_lora2', 0).sort(), before.sort())
  })
}

test('checkpoint: a LoRA passa também pelo texto, positivo e negativo', () => {
  const prompt = txt2img({ ckpt: 'm.safetensors', prompt: 'x', seed: 1 })
  addLoras(prompt, two)
  assert.deepEqual(prompt.frames_lora1.inputs, { model: ['ckpt', 0], clip: ['ckpt', 1], lora_name: 'a.safetensors', strength_model: 0.8, strength_clip: 0.8 })
  assert.deepEqual(prompt.pos.inputs.clip, ['frames_lora2', 1])
  assert.deepEqual(prompt.neg.inputs.clip, ['frames_lora2', 1])
  assert.deepEqual(prompt.sampler.inputs.model, ['frames_lora2', 0])
  assert.deepEqual(prompt.decode.inputs.vae, ['ckpt', 2], 'o VAE continua o do modelo')
  for (const [id, n] of Object.entries(prompt)) for (const v of Object.values(n.inputs)) if (Array.isArray(v)) assert.ok(v[0] in prompt, `${id} aponta para ${v[0]}, que não existe`)
})

test('LoRA que mexe no modelo de texto: só ela passa pelo leitor de texto', () => {
  const { prompt } = imagePrompt(fixture('image_z_image_turbo'), info, base)
  addLoras(prompt, [two[0], { ...two[1], text: true }])
  assert.equal(prompt.frames_lora1.class_type, 'LoraLoaderModelOnly')
  assert.equal(prompt.frames_lora2.class_type, 'LoraLoader')
  assert.equal(prompt[prompt.frames_lora2.inputs.clip[0]].class_type, 'CLIPLoader')
  for (const n of Object.values(prompt)) if (n.class_type === 'CLIPTextEncode') assert.deepEqual(n.inputs.clip, ['frames_lora2', 1])
})

test('vídeo: Wan 2.2 5B, Causal Forcing e LTX-2.3 (com a LoRA do próprio fluxo depois das da pessoa)', () => {
  const wan = videoPrompt(fixture('video_wan2_2_5B_ti2v'), info, { prompt: 'x', seed: 1 }).prompt
  assert.equal(addLoras(wan, two), true)
  assert.deepEqual(reading(wan, 'frames_lora2', 0).length > 0, true)
  for (const name of ['video_causal_forcing_i2v', 'video_ltx2_3_t2v']) {
    const { prompt } = appPrompt(appSpec(fixture(name), info), { text: 'x', seed: 1 })
    const target = loraTarget(prompt)
    assert.ok(target, name)
    addLoras(prompt, two)
    assert.deepEqual(reading(prompt, target.id, 0), ['frames_lora1'], name)
  }
})

test('sem LoRA nada muda; dois modelos no mesmo pedido são recusados sem mexer nele', () => {
  const { prompt } = imagePrompt(fixture('image_z_image_turbo'), info, base)
  const before = structuredClone(prompt)
  assert.equal(addLoras(prompt, []), true)
  assert.deepEqual(prompt, before)
  const id = loraTarget(prompt).id
  prompt.other = structuredClone(prompt[id])
  prompt.ks = { class_type: 'KSampler', inputs: { model: ['other', 0] } }
  const split = structuredClone(prompt)
  assert.equal(loraTarget(prompt), null)
  assert.equal(addLoras(prompt, two), false)
  assert.deepEqual(prompt, split)
  assert.equal(loraTarget({}), null)
})

const t = (shape, dtype = 'F32') => ({ dtype, shape })
/** LoRA de camadas [nome, entrada, saída]. */
const lora = (layers, down = 'lora_A.weight', up = 'lora_B.weight') => Object.fromEntries(layers.flatMap(([k, i, o]) => [[`${k}.${down}`, t([8, i])], [`${k}.${up}`, t([o, 8])]]))
// Recortes das formas reais: Z-Image (3840, 30 blocos), FLUX.1 (3072, 38 blocos simples) e FLUX.2 Klein (3072, 20).
const zimage = { 'layers.29.attention.qkv.weight': t([11520, 3840], 'I8'), 'layers.29.attention.out.weight': t([3840, 3840], 'I8'), 'layers.29.feed_forward.w1.weight': t([10240, 3840], 'I8'), 'layers.29.attention_norm1.weight': t([3840]) }
const zimage4bit = { 'layers.29.attention.qkv.weight': t([11520, 1920], 'U8'), 'layers.29.attention.out.weight': t([3840, 1920], 'U8'), 'layers.29.feed_forward.w1.weight': t([10240, 1920], 'U8') }
const flux = (blocks, out) => ({ 'double_blocks.4.img_attn.qkv.weight': t([9216, 3072]), 'double_blocks.4.img_attn.proj.weight': t([3072, 3072]), [`single_blocks.${blocks - 1}.linear1.weight`]: t([out, 3072]) })
const fit = (l, m) => loraFit(loraShapes(l), modelShapes(m))

test('de qual modelo é: formas iguais servem, com q, k e v separados, em int8 e em 4 bits, com nomes de outro programa', () => {
  const layers = [['diffusion_model.layers.0.attention.to_q', 3840, 3840], ['diffusion_model.layers.29.attention.to_v', 3840, 3840], ['diffusion_model.layers.29.feed_forward.w1', 3840, 10240]]
  assert.equal(fit(lora(layers), zimage), 'fits')
  assert.equal(fit(lora(layers), zimage4bit), 'fits')
  assert.equal(fit(lora(layers.map(([k, ...r]) => [k.replaceAll('.', '_').replace('diffusion_model', 'lora_unet'), ...r]), 'lora_down.weight', 'lora_up.weight'), zimage), 'fits')
  assert.equal(fit(lora([['unet.a.attn.processor.to_q', 3840, 3840]], 'lora.down.weight', 'lora.up.weight'), zimage), 'fits')
  assert.equal(fit(lora(layers), flux(20, 27648)), 'other')
})

test('FLUX.1 no FLUX.2 Klein: a mesma largura, mas blocos demais', () => {
  const flux1 = lora([['transformer.single_transformer_blocks.37.attn.to_q', 3072, 3072], ['transformer.single_transformer_blocks.0.attn.to_k', 3072, 3072]])
  assert.equal(fit(flux1, flux(38, 21504)), 'fits')
  assert.equal(fit(flux1, flux(20, 27648)), 'other')
  assert.equal(fit(lora([['transformer.single_transformer_blocks.0.proj_mlp', 3072, 12288]]), flux(38, 21504)), 'fits', 'o MLP que o arquivo junta com q, k e v')
})

test('modelos da mesma largura (3072): Mage-Flow, Klein e Wan 5B não se confundem, nem com LoRA só de atenção', () => {
  const mage = { 'transformer_blocks.11.attn.to_q.weight': t([3072, 3072], 'I8') }
  const wan = { 'blocks.29.self_attn.q.weight': t([3072, 3072]), 'blocks.29.cross_attn.k.weight': t([3072, 3072]) }
  const klein = flux(20, 27648)
  const made = {
    mage: lora([['diffusion_model.transformer_blocks.11.attn.to_q', 3072, 3072]]),
    wan: lora([['diffusion_model.blocks.9.self_attn.q', 3072, 3072]]),
    klein: lora([['transformer.single_transformer_blocks.3.attn.to_out', 3072, 3072], ['transformer.transformer_blocks.4.attn.to_q', 3072, 3072]]),
  }
  for (const [name, model] of Object.entries({ mage, wan, klein })) for (const [from, l] of Object.entries(made)) assert.equal(fit(l, model), from === name ? 'fits' : 'other', `${from} no ${name}`)
})

test('checkpoint: só as camadas do modelo de difusão contam; SD 1.5 não serve no SDXL', () => {
  const sdxl = { 'model.diffusion_model.input_blocks.8.1.transformer_blocks.9.attn2.to_k.weight': t([1280, 2048]), 'model.diffusion_model.input_blocks.8.1.transformer_blocks.9.attn2.to_q.weight': t([1280, 1280]), 'conditioner.embedders.0.x.11.weight': t([1280, 768]) }
  assert.equal(fit(lora([['lora_unet_down_blocks_2_attentions_1_transformer_blocks_9_attn2_to_k', 2048, 1280]], 'lora_down.weight', 'lora_up.weight'), sdxl), 'fits')
  assert.equal(fit(lora([['lora_unet_down_blocks_2_attentions_1_transformer_blocks_0_attn2_to_k', 768, 1280]], 'lora_down.weight', 'lora_up.weight'), sdxl), 'other')
})

test('sem como saber: outro formato, só texto e modelo sem camadas; e o texto é reconhecido', () => {
  assert.equal(fit({ 'x.hada_w1_a': t([8, 8]) }, zimage), 'unknown')
  const te = lora([['text_encoders.transformer.model.layers.0.mlp.up_proj', 3840, 15360]])
  assert.equal(fit(te, zimage), 'unknown')
  assert.equal(loraShapes(te).text, true)
  assert.equal(loraShapes(lora([['lora_te1_text_model_encoder_layers_0_mlp_fc1', 768, 3072]], 'lora_down.weight', 'lora_up.weight')).text, true)
  assert.equal(loraShapes(lora([['transformer.text_fusion.layerwise_blocks.0.attn.to_k', 2560, 2560]])).text, false, 'text_fusion é do modelo de difusão do Krea')
  assert.equal(fit(lora([['a.0.b', 3840, 3840]]), {}), 'unknown')
})

test('cabeçalho: lê o arquivo de verdade; cortado, vazio, sem existir ou .ckpt devolve null sem quebrar', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-loras-'))
  const write = (name, head, len = head.length) => {
    const size = Buffer.alloc(8)
    size.writeBigUInt64LE(BigInt(len))
    writeFileSync(path.join(dir, name), Buffer.concat([size, Buffer.from(head)]))
    return path.join(dir, name)
  }
  try {
    const good = readTensors(write('a.safetensors', JSON.stringify({ __metadata__: { 'modelspec.trigger_phrase': '  dark\n brush ' }, 'a.lora_A.weight': t([8, 4]) })))
    assert.deepEqual(Object.keys(good.tensors), ['a.lora_A.weight'])
    assert.equal(triggerOf(good.meta), 'dark brush')
    assert.equal(triggerOf({}), '')
    assert.equal(readTensors(write('b.safetensors', '{"a":', 900)), null)
    assert.equal(readTensors(write('c.safetensors', 'nada aqui')), null)
    assert.equal(readTensors(write('d.safetensors', '{}', 2 ** 40)), null)
    writeFileSync(path.join(dir, 'e.safetensors'), '')
    assert.equal(readTensors(path.join(dir, 'e.safetensors')), null)
    assert.equal(readTensors(path.join(dir, 'nada.safetensors')), null)
    assert.equal(readTensors(path.join(dir, 'x.ckpt')), null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

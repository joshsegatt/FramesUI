import assert from 'node:assert/strict'
import { test } from 'node:test'
import { licenseOf, limitOf } from '../src/engine/licenses.mjs'

const use = (/** @type {string} */ f) => licenseOf(f)?.use ?? null

test('licença pelo nome do arquivo: só o que foi lido, em toda precisão', () => {
  for (const f of ['z_image_turbo_int8_convrot.safetensors', 'z_image_turbo_nvfp4.safetensors', 'flux-2-klein-4b-fp8.safetensors', 'wan2.2_ti2v_5B_fp16.safetensors', 'wan2.2_t2v_high_noise_14B_fp8_scaled.safetensors', 'qwen_image_2512_fp8_e4m3fn.safetensors', 'qwen_image_edit_2511_int8_convrot.safetensors', 'seedvr2_3b_int8_convrot.safetensors']) assert.equal(use(f), 'free', f)
  for (const f of ['anima-base-v1.0.safetensors', 'qwen_image_2.1_turbo_int8_convrot.safetensors', 'flux1-dev-fp8.safetensors', 'flux1-krea-dev_fp8_scaled.safetensors', 'flux-2-klein-9b-fp8.safetensors', 'flux2_dev_fp8mixed.safetensors', 'flux1-dev-Q4_K_S.gguf']) assert.equal(use(f), 'none', f)
  for (const f of ['ltx-2.3-22b-dev-fp8.safetensors', 'ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors', 'ltx-2-19b-dev.safetensors', 'krea2_turbo_int8_convrot.safetensors', 'sub/ltx-2.3-22b-dev-fp8.safetensors']) assert.equal(use(f), 'limited', f)
  // Sem leitura, sem selo: de terceiro, parecido ou desconhecido.
  for (const f of ['juggernautXL_v8Rundiffusion.safetensors', 'z_image_turbo_meu_estilo_fp8.safetensors', 'mage_flow_edit_turbo_int8_convrot.safetensors', 'animagine-xl.safetensors', 'ltx-video-2b-v0.9.5.safetensors', '']) assert.equal(use(f), null, f)
})

test('licença de um fluxo: a que mais limita entre os arquivos', () => {
  assert.equal(limitOf(['z_image_turbo_nvfp4.safetensors', 'juggernaut.safetensors']), null)
  assert.match(limitOf(['ltx-2.3-22b-dev-fp8.safetensors'])?.text ?? '', /10 million/)
  assert.match(limitOf(['ltx-2.3-22b-dev-fp8.safetensors', 'krea2_turbo.safetensors'])?.text ?? '', /1 million/)
  assert.equal(limitOf(['krea2_turbo.safetensors', 'anima-base-v1.0.safetensors'])?.use, 'none')
  // MiniMax H3 e derivados: onde a licença não vale, o resto dela não importa.
  for (const f of ['minimax_h3_fl2va_pruned_int8_convrot.safetensors', 'fastvideo_fasth3_8step_v2_pruned_int8_convrot.safetensors', 'fasth3_omniref_8step_pruned_int8_convrot.safetensors', 'pika_h3_flex_fl2va_v1_bf16.safetensors', 'h3_image_character_swap_v1.safetensors', 'qwen3vl_32b_minimax_h3_int8_convrot.safetensors', 'p-image-oss_lora_bf16.safetensors']) assert.match(limitOf(['anima-base-v1.0.safetensors', f])?.text ?? '', /European Union/, f)
})

test('licença: a nota da aba Imagem e o selo da página Modelos não se contradizem', async () => {
  const { LICENSE_NOTES } = await import('../src/engine/image.mjs')
  assert.equal(licenseOf('krea2_turbo_int8_convrot.safetensors')?.text, LICENSE_NOTES.image_krea2_turbo_t2i_int8)
  assert.equal(licenseOf('anima-base-v1.0.safetensors')?.text, LICENSE_NOTES.image_anima_base_v1)
  assert.equal(licenseOf('qwen_image_2.1_turbo_int8_convrot.safetensors')?.text, LICENSE_NOTES.image_qwen_image_2_1_turbo_t2i)
})

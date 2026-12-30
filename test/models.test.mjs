import assert from 'node:assert/strict'
import test from 'node:test'
import { fileObjective } from '../src/engine/models.mjs'
import { makerOf, sealsOf } from '../src/renderer/makers.ts'

test('para que serve um arquivo: o objetivo mais comum dos fluxos que o usam, ou a pasta', () => {
  assert.equal(fileObjective('diffusion_models', ['video', 'video', 'edit']), 'video')
  // Empate: criar vem antes de editar (Krea-2: texto para imagem e referência de estilo).
  assert.equal(fileObjective('diffusion_models', ['create', 'edit']), 'create')
  assert.equal(fileObjective('diffusion_models', ['edit']), 'edit')
  // Pasta de ferramenta é ferramenta, mesmo usada por um fluxo de vídeo.
  assert.equal(fileObjective('upscale_models', ['video']), 'tools')
  assert.equal(fileObjective('background_removal', []), 'tools')
  // Sem fluxo: checkpoint solto cria imagem (a aba Imagem usa); o resto não se explica.
  assert.equal(fileObjective('checkpoints', []), 'create')
  assert.equal(fileObjective('diffusion_models', []), 'other')
})

test('quem fez o modelo, pelo nome do arquivo (os dois PCs de prova)', () => {
  const cases = [
    ['diffusion_models', 'flux-2-klein-4b-fp8.safetensors', 'Black Forest Labs'],
    ['vae', 'flux2-vae.safetensors', 'Black Forest Labs'],
    ['text_encoders', 'qwen3vl_8b_int8_convrot.safetensors', 'Qwen'],
    ['vae', 'qwen_image_vae.safetensors', 'Qwen'],
    ['diffusion_models', 'z_image_turbo_int8_convrot.safetensors', 'Alibaba Tongyi'],
    ['diffusion_models', 'wan2.2_ti2v_5B_fp16.safetensors', 'Alibaba Tongyi'],
    ['diffusion_models', 'ltx-2.3-22b-dev-fp8.safetensors', 'Lightricks'],
    ['detection', 'sam3.1_multiplex_fp16.safetensors', 'Meta'],
    ['diffusion_models', 'krea2_turbo_int8_convrot.safetensors', 'Krea'],
    ['diffusion_models', 'seedvr2_3b_int8_convrot.safetensors', 'ByteDance'],
    ['text_encoders', 'umt5_xxl_fp8_e4m3fn_scaled.safetensors', 'Google'],
    ['text_encoders', 'clip_l.safetensors', 'OpenAI'],
    ['checkpoints', 'sd_xl_base_1.0.safetensors', 'Stability AI'],
    // Modelo de texto que leva no nome o modelo que ele serve: vale quem fez o modelo de texto.
    ['text_encoders', 'mistral_3_small_flux2_fp8.safetensors', 'Mistral AI'],
    ['text_encoders', 'qwen3.5_9b_flux3_prompt_upsampler_w4a8.safetensors', 'Qwen'],
    ['text_encoders', 'gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors', 'Google Gemma'],
    ['text_encoders', 't5-base.safetensors', 'Google'],
    ['loras', 'uso-flux1-projector-v1.safetensors', undefined],
    ['model_patches', 'uso-flux1-projector-v1.safetensors', 'ByteDance'],
    // https://huggingface.co/fofr/comfyui/blob/main/unet/kolors.fp16.safetensors
    ['unet', 'kolors.fp16.safetensors', 'Kolors'],
    // https://huggingface.co/Comfy-Org/LongCat-Image/blob/main/split_files/diffusion_models/longcat_image_bf16.safetensors
    ['diffusion_models', 'longcat_image_bf16.safetensors', 'LongCat'],
  ]
  for (const [folder, file, maker] of cases) assert.equal(makerOf(folder, file)?.name, maker, file)
  // Nome que não diz quem fez: sem marca, nada inventado.
  for (const [folder, file] of [['checkpoints', 'juggernautXL_v8Rundiffusion.safetensors'], ['vae', 'ae.safetensors'], ['background_removal', 'birefnet.safetensors'], ['diffusion_models', 'anima-base-v1.0.safetensors'], ['diffusion_models', 'moss_image_sft_int8_convrot.safetensors']]) {
    assert.equal(makerOf(folder, file), null, file)
  }
  // LoRA é de quem treinou, não da família.
  assert.equal(makerOf('loras', 'krea2_darkbrush.safetensors'), null)
  assert.equal(makerOf('loras', 'kolors.fp16.safetensors'), null)
  assert.equal(makerOf('loras', 'longcat_image_bf16.safetensors'), null)
  // "swan" e "samurai" não são Wan nem SAM.
  assert.equal(makerOf('checkpoints', 'swan_lake_xl.safetensors'), null)
  assert.equal(makerOf('checkpoints', 'samurai_v2.safetensors'), null)
})

test('selos pelo nome: precisão e versão rápida', () => {
  assert.deepEqual(sealsOf('flux-2-klein-4b-fp8.safetensors'), [{ kind: 'precision', text: 'FP8' }])
  assert.deepEqual(sealsOf('z_image_turbo_int8_convrot.safetensors'), [{ kind: 'precision', text: 'INT8' }, { kind: 'variant', text: 'Turbo' }])
  assert.deepEqual(sealsOf('umt5_xxl_fp8_e4m3fn_scaled.safetensors'), [{ kind: 'precision', text: 'FP8' }])
  assert.deepEqual(sealsOf('qwen3.5_9b_w4a8_gptq.safetensors'), [{ kind: 'precision', text: '4-bit' }])
  assert.deepEqual(sealsOf('seedvr2_ema_vae_fp16.safetensors'), [{ kind: 'precision', text: 'FP16' }])
  assert.deepEqual(sealsOf('wan2.2_lightning_4steps_lora.safetensors'), [{ kind: 'variant', text: 'Distilled' }])
  assert.deepEqual(sealsOf('flux1-dev-Q4_K_S.gguf'), [{ kind: 'precision', text: 'GGUF' }])
  assert.deepEqual(sealsOf('juggernautXL_v8Rundiffusion.safetensors'), [])
})

test('pastas de outras instalações: base_path e "pasta: caminho" de cada seção', async () => {
  const { extraModelDirs } = await import('../src/engine/models.mjs')
  const path = await import('node:path')
  const yaml = ['comfyui:', '  base_path: D:/ComfyUI', '  checkpoints: models/checkpoints', '  loras: models/loras', 'a1111:', '  base_path: E:/sd', '  checkpoints: models/Stable-diffusion', '  vae: |', '    models/VAE'].join('\n')
  assert.deepEqual(extraModelDirs(yaml, 'checkpoints'), [path.resolve('D:/ComfyUI', 'models/checkpoints'), path.resolve('E:/sd', 'models/Stable-diffusion')])
  assert.deepEqual(extraModelDirs(yaml, 'loras'), [path.resolve('D:/ComfyUI', 'models/loras')])
  assert.deepEqual(extraModelDirs(yaml, 'vae'), [path.resolve('E:/sd', 'models/VAE')], 'lista com |')
  // O exemplo do ComfyUI: lista no meio da seção, linha vazia, caminho completo e a pasta seguinte ainda lida.
  const full = path.resolve('/outros/clip') // completo no Windows e no Linux
  const list = ['comfyui:', '    base_path: D:/ComfyUI/', '    text_encoders: |', '        models/text_encoders/', '', `        ${full}`, '    clip: models/clip/', '    vae: models/vae/'].join('\r\n')
  assert.deepEqual(extraModelDirs(list, 'text_encoders'), [path.resolve('D:/ComfyUI/models/text_encoders'), full])
  assert.deepEqual(extraModelDirs(list, 'clip'), [path.resolve('D:/ComfyUI/models/clip')])
  assert.deepEqual(extraModelDirs(list, 'vae'), [path.resolve('D:/ComfyUI/models/vae')], 'a lista de outra pasta não vaza')
  assert.deepEqual(extraModelDirs('', 'checkpoints'), [])
})
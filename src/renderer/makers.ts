// Quem fez cada modelo e o que o nome do arquivo diz dele (precisão, versão rápida), para a página Modelos.
// Só pelo nome do arquivo, que é o que o disco tem: sem regra que case, não há marca (a página mostra o ícone da categoria).
// As marcas são as oficiais de cada empresa, na versão de uma cor, do lobe-icons (MIT, src/renderer/makers/LICENSE); as marcas
// continuam das empresas (NOTICE.md).

export interface Maker {
  /** Arquivo em src/renderer/makers, sem .svg. */
  icon: string
  /** Nome da empresa ou do laboratório, igual em todo idioma. */
  name: string
}

/** Pastas em que o nome do arquivo diz quem fez o modelo. LoRA é de quem treinou, não da família do modelo: fica sem marca. */
const WITH_MAKER = ['checkpoints', 'diffusion_models', 'unet', 'text_encoders', 'clip', 'vae', 'upscale_models', 'controlnet', 'model_patches', 'clip_vision', 'background_removal', 'geometry_estimation', 'detection', 'frame_interpolation', 'optical_flow']

// A primeira regra que casa vale: as mais específicas vêm antes (Qwen-Image é Qwen; Wan e Z-Image são do Tongyi, da Alibaba).
// Modelos de texto primeiro: o nome do arquivo costuma levar também o modelo que ele serve (mistral_3_small_flux2 é da Mistral,
// gemma4-...-ltx é Gemma, qwen3.5_..._flux3_prompt_upsampler é Qwen), e USO é da ByteDance, mesmo sendo sobre o FLUX.
const RULES: [RegExp, Maker][] = [
  [/mistral|ministral|pixtral/i, { icon: 'mistral', name: 'Mistral AI' }],
  [/gemma/i, { icon: 'gemma', name: 'Google Gemma' }],
  [/(^|[^a-z])u?mt5|t5[-_]?xxl|t5[-_]?v1|(^|[^a-z])t5[-_]base/i, { icon: 'google', name: 'Google' }],
  [/qwen/i, { icon: 'qwen', name: 'Qwen' }],
  [/(^|[^a-z])uso[-_]/i, { icon: 'bytedance', name: 'ByteDance' }],
  [/flux|klein|kontext/i, { icon: 'bfl', name: 'Black Forest Labs' }],
  [/(^|[^a-z])wan[-_]?\d|z[-_]image/i, { icon: 'alibaba', name: 'Alibaba Tongyi' }],
  [/ltx/i, { icon: 'lightricks', name: 'Lightricks' }],
  [/(^|[^a-z])sam[-_]?\d|segment[-_]?anything/i, { icon: 'meta', name: 'Meta' }],
  [/krea/i, { icon: 'krea', name: 'Krea' }],
  [/hunyuan/i, { icon: 'hunyuan', name: 'Tencent Hunyuan' }],
  [/seedvr|seedream|seededit|bagel/i, { icon: 'bytedance', name: 'ByteDance' }],
  [/fibo|bria/i, { icon: 'briaai', name: 'Bria' }],
  [/cosmos|nvidia|(^|[^a-z])sana[-_]/i, { icon: 'nvidia', name: 'NVIDIA' }],
  [/ideogram/i, { icon: 'ideogram', name: 'Ideogram' }],
  [/trellis|(^|[^a-z])phi[-_]?\d/i, { icon: 'microsoft', name: 'Microsoft' }],
  [/ace[-_]?step|step1x|stepfun/i, { icon: 'stepfun', name: 'StepFun' }],
  [/deepseek|janus/i, { icon: 'deepseek', name: 'DeepSeek' }],
  [/cogvideo|cogview|(^|[^a-z])glm/i, { icon: 'zhipu', name: 'Zhipu AI' }],
  [/clip[-_]?l\b|clip[-_]vit|openai/i, { icon: 'openai', name: 'OpenAI' }],
  [/sd[-_]?xl|sd[-_]?3|sd[-_]?1[._-]?5|v1-5|stable[-_]?(diffusion|audio|cascade)|stability/i, { icon: 'stability', name: 'Stability AI' }],
  [/kolors/i, { icon: 'kolors', name: 'Kolors' }],
  [/longcat/i, { icon: 'longcat', name: 'LongCat' }],
]

/** Quem fez o modelo, pelo nome do arquivo; null quando o nome não diz (ou é LoRA). */
export function makerOf(folder: string, file: string): Maker | null {
  if (!WITH_MAKER.includes(folder)) return null
  const name = file.split(/[\\/]/).pop() ?? file
  return RULES.find(([re]) => re.test(name))?.[1] ?? null
}

/** Selo que o nome do arquivo justifica. kind: precisão dos pesos ou versão (rápida, destilada). */
export interface Seal {
  kind: 'precision' | 'variant'
  /** Precisão: igual em todo idioma (FP8, INT8). Versão: texto em inglês que a tela traduz. */
  text: string
}

const PRECISION: [RegExp, string][] = [
  [/nvfp4|(^|[^a-z])fp4/i, 'FP4'],
  [/fp8|e4m3|e5m2/i, 'FP8'],
  [/int8|(^|[^a-z])w8a8/i, 'INT8'],
  [/w4a8|w4a16|gptq|awq|int4|(^|[^a-z])nf4/i, '4-bit'],
  [/bf16/i, 'BF16'],
  [/fp16|f16/i, 'FP16'],
  [/fp32|f32/i, 'FP32'],
  [/\.gguf$|(^|[^a-z])q[2-8](_k|_0|_1)/i, 'GGUF'],
]

/** Os selos de um arquivo, pelo nome: a precisão e, se houver, a versão rápida. */
export function sealsOf(file: string): Seal[] {
  const name = file.split(/[\\/]/).pop() ?? file
  const seals: Seal[] = []
  const precision = PRECISION.find(([re]) => re.test(name))
  if (precision) seals.push({ kind: 'precision', text: precision[1] })
  if (/turbo/i.test(name)) seals.push({ kind: 'variant', text: 'Turbo' })
  else if (/lightning|distill|(^|[^a-z0-9])[48][-_]?steps?/i.test(name)) seals.push({ kind: 'variant', text: 'Distilled' })
  return seals
}

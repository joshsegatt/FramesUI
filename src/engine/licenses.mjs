// @ts-check
// O que a licença do modelo deixa fazer com o resultado, pelo nome do arquivo. Só entra o que foi lido na página de quem fez o modelo
// (Hugging Face, 2026-12-26); arquivo que não está aqui fica sem selo, porque um palpite errado custa caro a quem vende o resultado.
import { msg } from '../i18n.mjs'

/** @typedef {{ use: 'free' | 'limited' | 'none', short: string, text: string }} License */

/** @type {License} */
const FREE = { use: 'free', short: msg('Commercial use'), text: msg('Commercial use allowed') }
/** @type {License} */
const NONE = { use: 'none', short: msg('Non-commercial'), text: msg('License for non-commercial use only') }
/** @type {License} */
const UNDER_10M = { use: 'limited', short: msg('Commercial use with limits'), text: msg('Commercial use allowed for those earning less than US$ 10 million a year') }
/** @type {License} */
const UNDER_1M = { use: 'limited', short: msg('Commercial use with limits'), text: msg('Commercial use allowed for those earning less than US$ 1 million a year') }
/** @type {License} */
const REGIONS = { use: 'none', short: msg('Not in every country'), text: msg('The license does not allow use in the European Union, the United Kingdom, South Korea or the United States') }

// O que limita vale também para o que foi feito em cima do modelo: basta o nome começar assim.
/** @type {[RegExp, License][]} */
const LIMITS = [
  // LTX-2, 2.3 (LICENSE-2) e 2.5 (LICENSE-2_x): o mesmo limite. O LTX-Video de antes (ltx-video-2b) tem outra licença, uma por versão.
  [/^ltx-?2([-_.]|$)/, UNDER_10M],
  // MiniMax H3 (licença de 2026-08-02) e o que foi feito dele: FastH3, Pika H3 Flex, P-Image-OSS.
  [/(^|_)(minimax_h3|fasth3|pika_h3)([-_.]|$)|^h3_image|^p-image-oss/, REGIONS],
  [/^krea-?_?2/, UNDER_1M],
  [/^anima[-_]/, NONE],
  [/^qwen[-_]image[-_]2\.1/, NONE],
  [/^flux[-_.]?1[-_](krea[-_])?dev/, NONE],
  [/^flux[-_.]?2[-_](dev|klein[-_](base[-_])?9b)/, NONE],
]
// O que libera só vale para o arquivo do próprio fabricante: o nome inteiro, tirando a precisão. Uma variação de terceiro pode ter outra licença.
const FREE_FILES = [
  /^z_image(_turbo)?$/,
  /^flux-2-klein-(base-)?4b$/,
  /^flux1-schnell$/,
  /^wan2\.2_(ti2v_5b|[ti]2v_(high|low)_noise_14b)$/,
  /^wan2\.1_t2v_1\.3b$/,
  /^qwen_image(_2512|_edit_2509|_edit_2511)?$/,
  /^seedvr2_3b$/,
]
const PRECISION = /[-_](nvfp4|fp4|fp8|fp16|fp32|bf16|int8|w4a8|gptq|convrot|mixed|scaled|e4m3fn)(?=[-_]|$)/g

/** A licença de um arquivo de modelo, ou null quando ninguém a leu. @param {string} file @returns {License | null} */
export function licenseOf(file) {
  const name = (file.split(/[\\/]/).pop() ?? file).toLowerCase().replace(/\.(safetensors|gguf|sft)$/, '')
  const limit = LIMITS.find(([re]) => re.test(name))
  if (limit) return limit[1]
  const base = name.replace(PRECISION, '')
  return FREE_FILES.some(re => re.test(base)) ? FREE : null
}

/** A licença que mais limita entre os arquivos de um fluxo, ou null quando nenhum limita. @param {string[]} files @returns {License | null} */
export function limitOf(files) {
  const all = files.map(licenseOf)
  return all.find(l => l === REGIONS) ?? all.find(l => l?.use === 'none') ?? all.find(l => l === UNDER_1M) ?? all.find(l => l?.use === 'limited') ?? null
}

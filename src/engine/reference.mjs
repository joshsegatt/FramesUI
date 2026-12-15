// @ts-check
// Referências: gerar uma imagem nova guiada por fotos (personagem, estilo ou produto). Modelo: FLUX.2 Klein 4B, o mesmo do Editar
// (Apache-2.0: uso comercial liberado; o Krea-2, que tem fluxo pronto de estilo, limita o uso comercial pela receita de quem usa).
// Cada foto entra como uma referência (ReferenceLatent) nos dois lados, o do texto e o vazio, e a geração parte do zero no tamanho
// pedido. O texto diz ao modelo o papel de cada foto ("image 1", "image 2"...), na ordem em que entram.

import { EDIT_STEPS } from './edit.mjs'

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */
/** @typedef {'character' | 'style' | 'product'} RefKind */

export const REF_KINDS = /** @type {const} */ (['character', 'style', 'product'])
/** Fotos por pedido: mais que isso pesa na memória e o modelo passa a misturar as referências. */
export const MAX_REFS = 3

/** Lado maior de cada foto ao entrar: perto de 1 milhão de pixels, o tamanho com que o Klein foi treinado. */
const REF_PIXELS = 1024 * 1024
const by32 = (/** @type {number} */ n) => Math.max(32, Math.round(n / 32) * 32)

/** Tamanho com que uma foto entra como referência, mantendo a proporção. @param {number} width @param {number} height */
export function refSize(width, height) {
  const scale = Math.sqrt(REF_PIXELS / (width * height))
  return { width: by32(width * scale), height: by32(height * scale) }
}

/**
 * O texto que vai ao modelo: o pedido da pessoa e o papel de cada foto.
 * @param {string} ask o que a pessoa escreveu (já em inglês) @param {RefKind[]} kinds na ordem das fotos
 */
export function referenceText(ask, kinds) {
  const text = ask.trim().replace(/[.\s]+$/, '')
  /** @param {RefKind} kind @param {string} which */
  // Escolhido em 2026-12-15 com 3 seeds por caso numa RTX 5070 Ti: "the same person as in" deixava uma seed em três com outro
  // rosto; pedir a identidade em detalhe (idade, pele) segurou o rosto nas três. "Its colors... but not its content" perdia a noite
  // e a chuva de uma foto de cinema; pedir hora do dia, clima e clima da cena trouxe o estilo inteiro.
  const role = (kind, which) =>
    kind === 'character'
      ? `${which.charAt(0).toUpperCase()}${which.slice(1)} shows a person. Show this exact same person, with the same face, age, skin texture, hair, facial hair and eyes.`
      : kind === 'product'
        ? `The product is exactly the product from ${which}, with the same shape, colors and label.`
        : `Render it in the same style as ${which}: the same color palette, lighting, time of day, weather, mood and technique.`
  const roles = kinds.map((k, i) => [k, role(k, `image ${i + 1}`)])
  // A identidade vem antes do pedido: depois dele, o modelo já tinha decidido o rosto em uma seed em três.
  const first = roles.filter(([k]) => k === 'character').map(([, r]) => r)
  const after = roles.filter(([k]) => k !== 'character').map(([, r]) => r)
  return [...first, `${text.charAt(0).toUpperCase()}${text.slice(1)}.`, ...after].join(' ')
}

/**
 * Pedido ao motor.
 * @param {{ refs: { image: string, kind: RefKind, width: number, height: number }[], encoder: string, text: string, seed: number, width: number, height: number }} p
 *   refs: fotos na pasta de entrada, com o tamanho delas; text: o pedido já em inglês; width e height: a imagem que sai (múltiplos de 32)
 * @returns {Prompt}
 */
export function referencePrompt({ refs, encoder, text, seed, width, height }) {
  if (!refs.length || refs.length > MAX_REFS) throw new Error(`From 1 to ${MAX_REFS} reference images.`)
  /** @type {Prompt} */
  const graph = {
    model: { class_type: 'UNETLoader', inputs: { unet_name: 'flux-2-klein-4b-fp8.safetensors', weight_dtype: 'default' } },
    clip: { class_type: 'CLIPLoader', inputs: { clip_name: encoder, type: 'flux2', device: 'default' } },
    vae: { class_type: 'VAELoader', inputs: { vae_name: 'flux2-vae.safetensors' } },
    text: { class_type: 'CLIPTextEncode', inputs: { clip: ['clip', 0], text: referenceText(text, refs.map(r => r.kind)) } },
    none: { class_type: 'ConditioningZeroOut', inputs: { conditioning: ['text', 0] } },
  }
  let [yes, no] = ['text', 'none']
  refs.forEach((r, i) => {
    const id = `ref${i + 1}`
    const size = refSize(r.width, r.height)
    graph[`${id}In`] = { class_type: 'LoadImage', inputs: { image: r.image } }
    graph[`${id}Fit`] = { class_type: 'ImageScale', inputs: { image: [`${id}In`, 0], upscale_method: 'lanczos', ...size, crop: 'disabled' } }
    graph[`${id}Latent`] = { class_type: 'VAEEncode', inputs: { pixels: [`${id}Fit`, 0], vae: ['vae', 0] } }
    graph[`${id}Yes`] = { class_type: 'ReferenceLatent', inputs: { conditioning: [yes, 0], latent: [`${id}Latent`, 0] } }
    graph[`${id}No`] = { class_type: 'ReferenceLatent', inputs: { conditioning: [no, 0], latent: [`${id}Latent`, 0] } }
    ;[yes, no] = [`${id}Yes`, `${id}No`]
  })
  return {
    ...graph,
    start: { class_type: 'EmptyFlux2LatentImage', inputs: { width, height, batch_size: 1 } },
    noise: { class_type: 'RandomNoise', inputs: { noise_seed: seed } },
    sampler: { class_type: 'KSamplerSelect', inputs: { sampler_name: 'euler' } },
    steps: { class_type: 'Flux2Scheduler', inputs: { steps: EDIT_STEPS, width, height } },
    guide: { class_type: 'CFGGuider', inputs: { model: ['model', 0], positive: [yes, 0], negative: [no, 0], cfg: 1 } },
    run: { class_type: 'SamplerCustomAdvanced', inputs: { noise: ['noise', 0], guider: ['guide', 0], sampler: ['sampler', 0], sigmas: ['steps', 0], latent_image: ['start', 0] } },
    decode: { class_type: 'VAEDecode', inputs: { samples: ['run', 0], vae: ['vae', 0] } },
    save: { class_type: 'SaveImage', inputs: { images: ['decode', 0], filename_prefix: 'Frames_ref' } },
  }
}

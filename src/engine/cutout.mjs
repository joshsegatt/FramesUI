// @ts-check
// Remover fundo com o BiRefNet: devolve a imagem com fundo transparente. O arquivo vem do fluxo pronto do motor.

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */

export const CUTOUT_TEMPLATE = 'utility_birefnet_remove_background'
export const CUTOUT_MODEL = 'BiRefNet'

/** Pedido do motor. O modelo marca o assunto; o nó que junta a transparência espera o contrário, o fundo. @param {string} image nome na pasta de entrada do motor @returns {Prompt} */
export const cutoutPrompt = image => ({
  in: { class_type: 'LoadImage', inputs: { image } },
  model: { class_type: 'LoadBackgroundRemovalModel', inputs: { bg_removal_name: 'birefnet.safetensors' } },
  subject: { class_type: 'RemoveBackground', inputs: { bg_removal_model: ['model', 0], image: ['in', 0], resolution: 1024 } },
  background: { class_type: 'InvertMask', inputs: { mask: ['subject', 0] } },
  cut: { class_type: 'JoinImageWithAlpha', inputs: { image: ['in', 0], alpha: ['background', 0] } },
  save: { class_type: 'SaveImage', inputs: { images: ['cut', 0], filename_prefix: 'Frames_cutout' } },
})

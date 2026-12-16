// @ts-check
// Seleção no Editar: o motor devolve a máscara (branco onde selecionou) e a tela a usa como pintura.
// Assunto e fundo: a máscara do BiRefNet, o mesmo modelo do Remover fundo (já baixado por quem usou a ferramenta).
// Objeto: o SAM 3.1 com o ponto clicado (nó nativo do motor, SAM3_Detect). Licença SAM da Meta: uso comercial permitido, com o
// texto dela junto (NOTICE.md) e as proibições dela (uso militar, partes sancionadas). Escolha do dono em 2026-12-16.

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */

/** O modelo da seleção por clique, como o fluxo de referência do motor (blueprints/Image Segmentation (SAM3).json) o pede. */
export const PICK_MODEL = {
  name: 'sam3.1_multiplex_fp16.safetensors',
  url: 'https://huggingface.co/Comfy-Org/sam3.1/resolve/main/checkpoints/sam3.1_multiplex_fp16.safetensors',
  directory: 'checkpoints',
}
/** Nome com que o download aparece na tela (o mesmo canal dos fluxos prontos). */
export const PICK_TOOL = 'select_sam3'
export const PICK_SIZE = 1_751_000_000

/** A máscara volta como imagem cinza na pasta temporária (nada vai para a pasta de resultados). */
const preview = (/** @type {[string, number]} */ mask) => ({
  gray: { class_type: 'MaskToImage', inputs: { mask } },
  out: { class_type: 'PreviewImage', inputs: { images: ['gray', 0] } },
})

/**
 * Assunto ou fundo, pelo BiRefNet. @param {string} image nome na pasta de entrada do motor @param {'subject' | 'background'} what
 * @returns {Prompt}
 */
export const subjectPrompt = (image, what) => ({
  in: { class_type: 'LoadImage', inputs: { image } },
  model: { class_type: 'LoadBackgroundRemovalModel', inputs: { bg_removal_name: 'birefnet.safetensors' } },
  subject: { class_type: 'RemoveBackground', inputs: { bg_removal_model: ['model', 0], image: ['in', 0], resolution: 1024 } },
  ...(what === 'background' ? { other: { class_type: 'InvertMask', inputs: { mask: ['subject', 0] } }, ...preview(['other', 0]) } : preview(['subject', 0])),
})

/**
 * O objeto num ponto, pelo SAM 3.1. x e y em pixels da imagem.
 * @param {string} image @param {number} x @param {number} y @returns {Prompt}
 */
export const pickPrompt = (image, x, y) => ({
  in: { class_type: 'LoadImage', inputs: { image } },
  model: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: PICK_MODEL.name } },
  point: { class_type: 'PrimitiveString', inputs: { value: JSON.stringify([{ x: Math.round(x), y: Math.round(y) }]) } },
  find: { class_type: 'SAM3_Detect', inputs: { model: ['model', 0], image: ['in', 0], positive_coords: ['point', 0], threshold: 0.5, refine_iterations: 2, individual_masks: false } },
  ...preview(['find', 0]),
})

/**
 * A coisa descrita em texto (em inglês, "the cup"), pelo SAM 3.1: o modelo de texto dele vem no mesmo arquivo. É o que o Agente
 * usa para pintar só o que muda numa edição.
 * @param {string} image @param {string} text @returns {Prompt}
 */
export const findPrompt = (image, text) => ({
  in: { class_type: 'LoadImage', inputs: { image } },
  model: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: PICK_MODEL.name } },
  what: { class_type: 'CLIPTextEncode', inputs: { clip: ['model', 1], text } },
  find: { class_type: 'SAM3_Detect', inputs: { model: ['model', 0], image: ['in', 0], conditioning: ['what', 0], threshold: 0.5, refine_iterations: 2, individual_masks: false } },
  ...preview(['find', 0]),
})

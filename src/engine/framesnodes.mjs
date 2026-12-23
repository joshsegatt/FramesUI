// @ts-check
// Os nós do Frames Engine (frames_nodes/ no motor): fazem num nó só o que o app montava com vários nós ou fora do motor, com o
// mesmo resultado (os testes do motor comparam cada um com o caminho antigo). O app pergunta ao catálogo do motor (/object_info)
// se eles existem: no ComfyUI não existem, e o pedido sai do jeito de antes.
// - FramesCrop: o ImageCrop que o ComfyUI marcou como obsoleto, com as mesmas entradas, que não muda sem aviso.
// - FramesLayerOnFrames: a camada do texto em cada quadro do vídeo do Carrossel, sem copiar o vídeo inteiro várias vezes.
// - FramesSaveGIF: o GIF do app (encodeGif, byte a byte), sem mandar cada quadro para fora do motor como PNG.
// - FramesMeasureShots e FramesEditFilm: a montagem do Studio (montage.mjs). Sem os dois, os planos são só juntados, como antes.

export const FRAMES_NODES = /** @type {const} */ (['FramesCrop', 'FramesLayerOnFrames', 'FramesSaveGIF', 'FramesMeasureShots', 'FramesEditFilm'])
/** @typedef {typeof FRAMES_NODES[number]} FramesNode */

/**
 * Quais nós do Frames o motor tem, pelo catálogo (/object_info).
 * @param {Record<string, unknown>} known @returns {Set<FramesNode>}
 */
export const framesNodes = known => new Set(FRAMES_NODES.filter(n => Object.hasOwn(known, n)))

/** O motor monta o filme com os cortes do Studio? @param {Set<FramesNode>} has */
export const canEdit = has => has.has('FramesMeasureShots') && has.has('FramesEditFilm')

/**
 * Troca o ImageCrop pelo FramesCrop (as mesmas entradas e o mesmo recorte) quando o motor tem. Muda o pedido.
 * @param {Record<string, { class_type: string, inputs: Record<string, unknown> }>} graph @param {Set<FramesNode>} has
 */
export function withFramesCrop(graph, has) {
  if (!has.has('FramesCrop')) return graph
  for (const node of Object.values(graph)) if (node.class_type === 'ImageCrop') node.class_type = 'FramesCrop'
  return graph
}

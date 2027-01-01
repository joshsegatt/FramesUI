// @ts-check
// Foto ou vídeo da própria pessoa num plano do Studio. A foto vira o primeiro quadro, e o plano é filmado a partir dela; o vídeo entra como
// está, com o som, só acertado ao formato do filme. O documento guarda em `own` o que é dela (arquivo -> segundos, 0 na foto): mudar o texto,
// o visual ou uma folha não tira nem marca como velho o que nenhum modelo fez.

/** @typedef {Record<string, { class_type: string, inputs: Record<string, any> }>} Prompt */
/** @typedef {{ own?: Record<string, number>, covered?: string[] }} Owned */

/** Quanto de um vídeo entra, em segundos: a montagem abre o plano inteiro na memória. */
export const MAX_OWN = 20
/** O passo do começo escolhido: múltiplo dele, a soma dos pedaços é exata e nenhum quadro some na emenda. */
export const OWN_STEP = 0.25

/** @param {Owned} doc @param {string | null | undefined} file */
export const isOwn = (doc, file) => !!file && doc.own?.[file] !== undefined
/** A trilha toca por cima deste vídeo da pessoa, sem o som dele: o app não sabe se há fala ou só vento. @param {Owned} doc @param {string | null | undefined} file */
export const isCovered = (doc, file) => !!file && !!doc.covered?.includes(file)
/** @template {Owned & { film?: string }} D @param {D} doc @param {string} file @param {boolean} covered @returns {D} */
export const withCovered = (doc, file, covered) => ({ ...doc, covered: [...(doc.covered ?? []).filter(f => f !== file), ...(covered ? [file] : [])], film: undefined })
/**
 * A trilha da pessoa divide o filme com o som dos vídeos dela? Só onde os planos são juntados e nenhum som é feito para o filme.
 * @param {{ plan: { studio?: string }, song?: unknown, uncut?: boolean, cut?: { sound?: string, plain?: boolean } }} doc uncut: o motor não tem a montagem
 * @param {boolean} makes este PC faz o som do filme: sem os modelos, o escolhido em outro PC não vale
 */
export const songGivesWay = ({ plan, song, cut, uncut }, makes) => !!song && (plan.studio === 'ad' || (plan.studio === 'anime' && !!(cut?.plain || uncut)) || ((plan.studio ?? 'cinema') === 'cinema' && (!makes || (cut?.sound ?? 'simple') === 'simple')))

/**
 * Os pedaços em que o vídeo é aberto, para um 4K de celular não encher a memória do PC.
 * @param {{ width: number, height: number, frames: number, picture: number }} info do mp4Info @param {number} from
 * @returns {{ start: number, duration: number }[]}
 */
export function ownParts({ width, height, frames, picture }, from) {
  const seconds = Math.min(MAX_OWN, picture - from)
  // Quatro bytes por cor de cada ponto, até 1,5 GB por vez.
  const second = width * height * 12 * (frames / picture || 60)
  const step = [4, 2, 1, 0.5].find(s => second * s <= 1.5e9) ?? OWN_STEP
  const count = Math.max(1, Math.ceil((seconds - Math.min(0.5, step)) / step))
  return Array.from({ length: count }, (_, i) => ({ start: from + i * step, duration: i < count - 1 ? step : seconds - i * step }))
}

/**
 * Um pedaço no tamanho do filme: cobre o quadro inteiro, e at (0 a 1) diz que lado fica quando a forma é outra.
 * @param {string} file na pasta de entrada do motor @param {{ start: number, duration: number }} part
 * @param {{ width: number, height: number }} from @param {readonly number[]} to @param {number} at @param {string} tag @param {boolean} first guarda também o primeiro quadro
 * @returns {Prompt}
 */
export function ownPrompt(file, part, from, [width, height], at, tag, first) {
  const k = Math.max(width / from.width, height / from.height)
  const [w, h] = [Math.max(width, Math.round(from.width * k)), Math.max(height, Math.round(from.height * k))]
  return {
    film: { class_type: 'LoadVideo', inputs: { file } },
    part: { class_type: 'Video Slice', inputs: { video: ['film', 0], start_time: part.start, duration: part.duration, strict_duration: false } },
    in: { class_type: 'GetVideoComponents', inputs: { video: ['part', 0] } },
    sized: { class_type: 'ImageScale', inputs: { image: ['in', 0], upscale_method: 'lanczos', width: w, height: h, crop: 'disabled' } },
    cut: { class_type: 'ImageCrop', inputs: { image: ['sized', 0], width, height, x: Math.round((w - width) * at), y: Math.round((h - height) * at) } },
    made: { class_type: 'CreateVideo', inputs: { images: ['cut', 0], fps: ['in', 2] } },
    save: { class_type: 'SaveVideo', inputs: { video: ['made', 0], filename_prefix: `Frames_part_${tag}`, format: 'auto', codec: 'auto' } },
    ...(first
      ? {
          one: { class_type: 'ImageFromBatch', inputs: { image: ['cut', 0], batch_index: 0, length: 1 } },
          still: { class_type: 'SaveImage', inputs: { images: ['one', 0], filename_prefix: `Frames_own_${tag}` } },
        }
      : {}),
  }
}

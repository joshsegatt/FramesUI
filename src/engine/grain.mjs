// O grão de filme do Studio: uma textura que se mexe, igual em todos os planos, posta no filme já juntado. É gosto, por isso vem desligado.
// A força saiu de 0,03 e 0,05 postas nos mesmos planos (2026-12-30): com 0,05 o rosto fica sujo. O arquivo fica de 3 a 5 vezes maior.
// Igualar a cor dos planos foi testado junto e ficou de fora: o que não estragava a luz de cada cena também não se via.
import { onVideo } from './upscale.mjs'

/** @typedef {import('./upscale.mjs').Prompt} Prompt */
export const GRAIN = 0.03

/**
 * O pedido de uma parte do filme (videoParts). Cada parte tem a seed dela, senão o mesmo grão voltaria a cada parte.
 * @param {string} file na pasta de resultados @param {{ start: number, duration: number }} part @param {number} seed @param {string} tag @returns {Prompt}
 */
export const grainPrompt = (file, part, seed, tag) =>
  onVideo(
    {
      grain: { class_type: 'ImageAddNoise', inputs: { image: ['in', 0], seed, strength: GRAIN } },
      save: { class_type: 'SaveVideo', inputs: { images: ['grain', 0] } },
    },
    file,
    part,
    tag,
  )

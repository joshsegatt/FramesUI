// @ts-check
// Faltou memória na placa: o mesmo pedido, menor, em vez de um erro. Primeiro menos imagens por vez, depois o Rascunho; o resultado
// guarda o que mudou, para a tela dizer. Puro.
import { outOfMemory } from './client.mjs'

/** @typedef {'fewer' | 'draft'} Smaller */
/** O próximo pedido a tentar, ou null quando não há menor. @param {any} input */
export function smallerAsk(input) {
  const batch = Math.round(Number(input?.batch)) || 1
  // No Melhor resultado quem decide a quantidade é a placa (best.mjs): ali só o tamanho diminui.
  const change = batch > 1 && !input.best ? { batch: Math.floor(batch / 2) } : input?.quality !== 'draft' ? { quality: 'draft' } : null
  if (!change) return null
  /** @type {Smaller} */
  const what = 'batch' in change ? 'fewer' : 'draft'
  const params = input.params?.request ? { ...input.params, request: { ...input.params.request, ...change } } : input.params
  return { ...input, ...change, params, smaller: [...new Set([...(input.smaller ?? []), what])] }
}

/**
 * Faz; se a placa encher, faz de novo menor.
 * @template T @param {any} input @param {AbortSignal} signal @param {(input: any) => Promise<T>} make @returns {Promise<T>}
 */
export async function makeSmaller(input, signal, make) {
  for (let ask = { ...input, smaller: undefined }; ; ) {
    try {
      return await make(ask)
    } catch (err) {
      const next = signal.aborted || !outOfMemory(err) ? null : smallerAsk(ask)
      if (!next) throw err
      ask = next
    }
  }
}

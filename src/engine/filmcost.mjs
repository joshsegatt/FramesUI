// @ts-check
// Quanto cada filme do Studio já custou nos modelos pagos, e o teto que a pessoa pôs (<userData>/film-costs.json, com os vídeos a caminho).
// O pedido é anotado antes de sair, então dois seguidos não passam do teto; só sai da conta o que o OpenRouter recusou de verdade.
// Apagar o vídeo do Histórico não devolve o dinheiro.
import { readFileSync } from 'node:fs'
import { tr } from '../i18n.mjs'
import { filmCost, overCap } from './cloudprice.mjs'
import { writeWhole } from './history.mjs'

/** @typedef {import('./cloudprice.mjs').Book} Book @typedef {import('./cloudprice.mjs').Paid} Paid */

/** @param {string} file */
export function filmBook(file) {
  /** @returns {Book} */
  const read = () => {
    try {
      const b = JSON.parse(readFileSync(file, 'utf8'))
      return { caps: { ...b?.caps }, paid: { ...b?.paid } }
    } catch (err) {
      // Ainda sem conta, ou arquivo estragado. Arquivo preso por outro programa não é conta vazia: o pedido pago não sai.
      if (err instanceof SyntaxError || /** @type {NodeJS.ErrnoException} */ (err).code === 'ENOENT') return { caps: {}, paid: {} }
      throw err
    }
  }
  /** @param {(b: Book) => void} change */
  const write = change => {
    const b = read()
    change(b)
    writeWhole(file, JSON.stringify(b))
  }
  return {
    read,
    /** @param {string} film @param {number | null} cap */
    setCap: (film, cap) => write(b => void (cap === null ? delete b.caps[film] : (b.caps[film] = cap))),
    /**
     * Anota o pedido, ou recusa se ele passar do teto.
     * @param {string} once @param {Paid} row @param {Parameters<typeof filmCost>[2]} history @param {Set<string>} live
     */
    take: (once, row, history, live) =>
      write(b => {
        delete b.paid[once]
        if (overCap(filmCost(b, row.film, history, live), row.cost)) throw new Error(tr('This would pass the spending limit of the film. Nothing was charged.'))
        b.paid[once] = row
      }),
    /** Recusado de verdade: não custou nada. @param {string} once */
    free: once => write(b => void delete b.paid[once]),
    /** O que o vídeo custou; null: o OpenRouter não disse, e vale o preço aceito. @param {string} order @param {number | null} cost */
    settle: (order, cost) =>
      write(b => {
        for (const p of Object.values(b.paid)) if (p.order === order) Object.assign(p, { done: true, cost: cost ?? p.cost })
      }),
  }
}

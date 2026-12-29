// @ts-check
// Busca do editor: nós pelo nome, pelo tipo, pela categoria ou pelo apelido que o motor dá a eles, e a mesma conta para as listas de
// modelos. Palavras em qualquer ordem, e um erro de digitação em cada uma. Puro e testado.

const plain = (/** @type {string} */ s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
/** "KSamplerSelect" e "wan2.2_ti2v" em palavras. @param {string} s */
const wordsOf = s => plain(s.replace(/([a-z\d])([A-Z])/g, '$1 $2')).split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** Uma letra a mais, a menos, trocada ou fora de lugar. @param {string} a @param {string} b */
function nearly(a, b) {
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const [x, y] = [a.slice(i), b.slice(i)]
  return x.slice(1) === y || x === y.slice(1) || x.slice(1) === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
}

/** Quanto uma palavra casa com um texto: 0, nada. @param {string} word @param {{ text: string, words: string[] }} at */
function match(word, { text, words }) {
  if (words.includes(word)) return 4
  if (words.some(w => w.startsWith(word))) return 3
  if (text.includes(word)) return 2
  // O começo da palavra já vale: quem digita ainda não terminou.
  return word.length > 3 && words.some(w => nearly(word, w) || (w.length > word.length && nearly(word, w.slice(0, word.length)))) ? 1 : 0
}

/**
 * Um item pronto para a busca. O que vem antes em `texts` pesa mais: o nome, depois os apelidos, depois o resto.
 * @template T @param {T} item @param {string[]} texts @param {number} [boost] desempate: o mais usado na frente
 */
export const indexed = (item, texts, boost = 0) => ({ item, boost, at: texts.map(t => ({ text: plain(t), words: wordsOf(t) })) })

/** Os que casam com todas as palavras, o melhor primeiro; a ordem de antes decide o empate. @template T @param {ReturnType<typeof indexed<T>>[]} list @param {string} query @returns {T[]} */
export function find(list, query) {
  const words = plain(query).split(/[^\p{L}\p{N}.]+/u).filter(Boolean)
  const whole = words.join(' ')
  return list
    .flatMap(({ item, boost, at }) => {
      let score = boost
      for (const w of words) {
        const best = Math.max(...at.map((t, k) => match(w, t) * (at.length - k)))
        if (!best) return []
        score += best
      }
      return [{ item, score: score + (at[0].text === whole ? 100 : at[0].text.startsWith(whole) ? 5 : 0) }]
    })
    .sort((a, b) => b.score - a.score)
    .map(f => f.item)
}

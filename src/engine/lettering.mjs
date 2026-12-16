// @ts-check
// Modo Texto do Editar: a pessoa pinta a placa e digita a frase exata; o Klein escreve, o modelo de visão lê o que saiu e, se a
// grafia não bate, o FramesUI tenta de novo com outra seed (até MAX_TRIES) e fica com a mais próxima.
// O pedido segue o guia de prompts do GPT-Image da OpenAI (conferido em 2026-12-16) para texto exato: o texto entre aspas, dito que é
// literal, quantas vezes aparece e "nenhum outro texto". O estilo vem da pessoa. O guia sugere soletrar palavra incomum; no Klein, a
// grafia "O-l-á" saiu com os hífens na placa (2026-12-16), então ficou de fora: quem acerta a grafia é a leitura com outra tentativa.

/** Tentativas no máximo (a primeira e mais duas). */
export const MAX_TRIES = 3
/** Frase mais longa que o modo Texto aceita: placa, letreiro, capa; texto corrido o modelo erra. */
export const MAX_LETTERING = 60

/**
 * O pedido ao Klein, em duas partes: ask, a ordem (o Editar completa com "na imagem 1, no lugar da imagem 2"), e rules, o que vem
 * depois. style: como a pessoa quer o texto (já em inglês), por exemplo "neon sign" ou "chalk on the board". O texto exato nunca é
 * traduzido.
 * @param {string} text @param {string} [style]
 */
export function letteringPrompt(text, style = '') {
  const exact = text.replace(/\s+/g, ' ').trim().replace(/"/g, '”')
  const how = style.trim().replace(/[.\s]+$/, '')
  return {
    ask: `Write the text "${exact}" ${how ? `as ${how}` : 'in clean, legible lettering that fits the surface, light and perspective of the scene'}`,
    rules: `The text must read exactly "${exact}", verbatim, with the same capital letters, accents and punctuation. It appears once. Add no other letters, words, numbers or logos.`,
  }
}

/** Regras para o modelo de visão ler o texto do recorte. */
export const readSystem = `You read text in images. Answer with ONE JSON object and nothing else: {"text": "<every letter you can read in the image, exactly as written, in reading order>"}. Keep capital letters, accents and punctuation as they appear. If there is no readable text, answer {"text": ""}. Do not guess letters you cannot see and do not fix spelling.`
export const readPrompt = 'Read the text in this image.'

/** O texto lido na resposta do modelo, ou null se ela não serve. @param {unknown} answer */
export function readText(answer) {
  const raw = String(answer ?? '').replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
  const m = /"text"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(raw)
  if (!m) return null
  try {
    return JSON.parse(`"${m[1]}"`)
  } catch {
    return m[1]
  }
}

/** Para comparar: sem espaço e pontuação, em maiúsculas (a letra do letreiro muda a caixa); acentos ficam. @param {string} s */
const plain = s => s.normalize('NFC').toLocaleUpperCase().replace(/[^\p{L}\p{N}]/gu, '')

/** Distância de edição entre duas palavras (letras trocadas, a mais ou a menos). @param {string[]} a @param {string[]} b */
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]
}

/**
 * Quão perto o texto lido está do pedido, de 0 a 1 (1: igual). O texto lido pode ter mais coisa da cena (outra placa): conta o
 * melhor trecho dele do tamanho do pedido.
 * @param {string} want @param {string} read
 */
export function textScore(want, read) {
  const a = [...plain(want)]
  const b = [...plain(read)]
  if (!a.length) return 1
  if (!b.length) return 0
  let best = distance(a, b)
  for (let i = 0; i + a.length <= b.length; i++) best = Math.min(best, distance(a, b.slice(i, i + a.length)))
  return Math.max(0, 1 - best / a.length)
}

/** Saiu certo: todas as letras e números do pedido, na ordem. @param {string} want @param {string} read */
export const textOk = (want, read) => textScore(want, read) === 1

// @ts-check
// Pasta de resultados da pessoa: o que o FramesUI gera vai para uma pasta que ela escolhe (por padrão, Imagens\FramesUI), separado
// por tipo (imagens, vídeos, GIFs), por mês e com nomes que dizem o que é ("2026-12-16 14-03-22 raposa na neve.png"). A pasta interna do
// motor (<FRAMES_HOME>/data/output) continua sendo a do Histórico, das miniaturas e das ferramentas: a da pessoa é uma cópia, que no
// mesmo disco é um link do Windows (não ocupa espaço a mais) e em outro disco é uma cópia de verdade. Apagar do Histórico não apaga
// a cópia: o arquivo da pasta escolhida é da pessoa.

import path from 'node:path'

/** @typedef {'image' | 'video' | 'gif' | 'audio'} LibraryKind */
/** O que a pasta precisa saber de um resultado. @typedef {{ file: string, prompt?: string, kind?: 'video' | 'audio', tool?: string, at?: number }} LibraryEntry */

/** O pedaço de arquivo que um pedido Range quer (null: o arquivo todo). @param {string | null} header @param {number} size */
export const rangeOf = (header, size) => {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '')
  if (!m || (!m[1] && !m[2]) || !size) return null
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
  return start <= end ? { start, end } : null
}

/** Tipo do resultado: áudio, vídeo, GIF/WebP animado (Fazer GIF) ou imagem. @param {LibraryEntry} e @returns {LibraryKind} */
export const kindOf = e => (e.kind ? e.kind : e.tool === 'loop' ? 'gif' : 'image')

/** Caracteres que o Windows não aceita num nome de arquivo, e nomes reservados. */
const BAD = /[<>:"/\\|?*\x00-\x1f]/g
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i

/**
 * O começo do pedido como parte de um nome de arquivo: as primeiras palavras, sem pontuação que o Windows recusa, até 60 letras.
 * @param {string} [prompt]
 */
export function slug(prompt = '') {
  const words = prompt.replace(BAD, ' ').replace(/[“”«»'".,;!?()[\]{}]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 8).join(' ')
  const cut = words.length > 60 ? words.slice(0, 60).replace(/\s+\S*$/, '') : words
  const clean = cut.replace(/[. ]+$/, '')
  return clean && !RESERVED.test(clean) ? clean : ''
}

const two = (/** @type {number} */ n) => String(n).padStart(2, '0')

/**
 * Onde a cópia vai: <pasta>/<tipo>/<ano-mês>/<data hora> <pedido>.<ext>. names: o nome de cada pasta de tipo (no idioma do app).
 * @param {string} root @param {LibraryEntry} e @param {{ names: Record<LibraryKind, string>, byMonth: boolean, at?: Date }} o
 */
export function libraryPath(root, e, { names, byMonth, at = new Date(e.at ?? Date.now()) }) {
  const ext = path.extname(e.file).toLowerCase() || '.png'
  const day = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`
  const time = `${two(at.getHours())}-${two(at.getMinutes())}-${two(at.getSeconds())}`
  const about = slug(e.prompt)
  const name = `${day} ${time}${about ? ` ${about}` : ''}${ext}`
  return path.join(root, names[kindOf(e)], ...(byMonth ? [`${at.getFullYear()}-${two(at.getMonth() + 1)}`] : []), name)
}

/** Nome livre: "nome (2).png", "nome (3).png"… quando o primeiro já existe. @param {string} want @param {(p: string) => boolean} exists */
export function freeName(want, exists) {
  if (!exists(want)) return want
  const ext = path.extname(want)
  const base = want.slice(0, want.length - ext.length)
  for (let n = 2; ; n++) if (!exists(`${base} (${n})${ext}`)) return `${base} (${n})${ext}`
}

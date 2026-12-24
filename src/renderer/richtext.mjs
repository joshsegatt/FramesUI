// @ts-check
// O texto do Agente na tela: um Markdown bem pequeno (parágrafo, lista, negrito e código), lido também pela metade, enquanto o
// modelo escreve. Só devolve dados: quem desenha é o AgentParts.tsx, com elementos do React, então nada do modelo vira HTML.

/** @typedef {{ text: string, bold?: boolean, code?: boolean }} Piece */
/** @typedef {{ kind: 'p' | 'ul' | 'ol', lines: Piece[][], start?: number }} Block */

/**
 * As partes de uma linha. Marca aberta e não fechada: com o texto ainda chegando, já vale; com o texto pronto, fica como foi escrita.
 * @param {string} line @param {boolean} [live] @returns {Piece[]}
 */
export function pieces(line, live = false) {
  /** @type {Piece[]} */
  const out = []
  let plain = ''
  const flush = () => {
    if (plain) out.push({ text: plain })
    plain = ''
  }
  for (let i = 0; i < line.length; ) {
    const mark = line.startsWith('**', i) ? '**' : line[i] === '`' ? '`' : ''
    if (mark) {
      const end = line.indexOf(mark, i + mark.length)
      const inside = line.slice(i + mark.length, end < 0 ? undefined : end)
      // "** " não abre negrito, e "****" não tem nada dentro.
      if (inside.trim() && !/^\s/.test(inside) && (end >= 0 || live)) {
        flush()
        // Fechando agora: o primeiro * do par que falta não aparece.
        out.push(mark === '`' ? { text: inside, code: true } : { text: end < 0 ? inside.replace(/\*$/, '') : inside, bold: true })
        i = end < 0 ? line.length : end + mark.length
        continue
      }
      // A marca que acabou de chegar, sem nada depois: espera.
      if (live && end < 0 && !inside) break
      plain += mark
      i += mark.length
      continue
    }
    // Um * sozinho no fim do texto que chega é o começo de um **.
    if (live && line[i] === '*' && i === line.length - 1) break
    plain += line[i++]
  }
  flush()
  return out
}

/** Os blocos do texto. @param {string} text @param {boolean} [live] o texto ainda está chegando @returns {Block[]} */
export function blocks(text, live = false) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n')
  /** @type {Block[]} */
  const out = []
  let fresh = true
  lines.forEach((raw, k) => {
    const last = live && k === lines.length - 1
    const line = raw.trim()
    if (!line) {
      fresh = true
      return
    }
    // O marcador da lista chegou antes do texto dela: espera, para não piscar um "-" solto.
    if (last && /^([-*•]|\d{1,2}[.)]?)$/.test(line) && !/^\d+$/.test(line)) return
    const item = /^(?:[-*•]|(\d{1,2})[.)])\s+(.+)$/.exec(line)
    const title = /^#{1,4}\s+(.+)$/.exec(line)
    const kind = item ? (item[1] ? 'ol' : 'ul') : 'p'
    const parts = title ? [{ text: title[1].replace(/\*\*/g, ''), bold: true }] : pieces(item ? item[2] : line, last)
    if (!parts.length) return
    const before = out[out.length - 1]
    // Lista com linha em branco entre os itens continua a mesma lista; parágrafo novo só com a linha em branco (ou um título).
    if (before?.kind === kind && (kind !== 'p' || (!fresh && !title))) before.lines.push(parts)
    else out.push({ kind, lines: [parts], ...(item?.[1] ? { start: Number(item[1]) } : {}) })
    fresh = !!title
  })
  return out
}

/** O mesmo texto sem as marcas, para copiar e para a memória da conversa. @param {string} text */
export const plainText = text =>
  blocks(text)
    .map(b => b.lines.map((l, i) => `${b.kind === 'ul' ? '- ' : b.kind === 'ol' ? `${(b.start ?? 1) + i}. ` : ''}${l.map(p => p.text).join('')}`).join('\n'))
    .join('\n\n')

/**
 * Quanto do texto mostrar agora. O modelo entrega aos trancos; a tela anda num passo que acompanha: quanto mais falta, mais rápido,
 * e nunca fica mais que uns 0,3 s atrás. @param {number} shown @param {number} total @param {number} seconds desde o último quadro
 */
export const nextShown = (shown, total, seconds) => Math.min(total, shown + Math.max(45 * seconds, (total - shown) * Math.min(1, 7 * seconds)))

/** Corta no fim de uma palavra, para nenhuma aparecer pela metade; chinês e japonês, sem espaço, vão letra a letra. @param {string} text @param {number} at */
export function wordCut(text, at) {
  const n = Math.floor(at)
  if (n >= text.length) return text
  const cut = text.slice(0, n)
  if (/[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]$/.test(cut)) return cut
  const end = cut.search(/\s\S*$/)
  // Depois de uma palavra de outra língua no meio do chinês, corta nela.
  const wide = Math.max(...['\u3002', '\uff0c', '\u3001'].map(c => cut.lastIndexOf(c)))
  return cut.slice(0, Math.max(end, wide + 1, 0))
}

/** Onde dois textos deixam de ser iguais: um texto trocado (o plano corrigido) recomeça dali. @param {string} a @param {string} b */
export function sharedStart(a, b) {
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  return i
}

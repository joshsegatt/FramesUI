// Versões de um resultado: a corrente de edições (Original → Edição 1 → Edição 2) que o histórico guarda em parent.
// Pura: o teste lê sem o navegador.

interface Versioned {
  file: string
  parent?: string
  kind?: string
}

/**
 * A corrente até este resultado (do mais antigo ao atual) e as versões feitas a partir dele.
 * O quadro e o GIF guardam o vídeo de onde saíram, mas não são versões dele: a faixa é de imagens.
 * Só o que ainda está no histórico entra; um laço (arquivo que aponta para si) para a subida.
 */
export function versionsOf<E extends Versioned>(history: E[], file: string): { chain: E[]; next: E[] } {
  const byFile = new Map(history.map(e => [e.file, e]))
  const chain: E[] = []
  const seen = new Set<string>()
  const kind = byFile.get(file)?.kind
  for (let at = byFile.get(file); at && at.kind === kind && !seen.has(at.file); at = at.parent ? byFile.get(at.parent) : undefined) {
    seen.add(at.file)
    chain.unshift(at)
  }
  // O histórico vem do mais novo: as versões seguintes saem na ordem em que foram feitas.
  const next = history.filter(e => e.parent === file && e.kind === kind).reverse()
  return { chain, next }
}

/** A versão para onde "voltar" leva a partir de `from` (a anterior ou a original da corrente); null quando não há. */
export function backTarget<E extends Versioned>(history: E[], from: E | null, to: 'previous' | 'original'): E | null {
  if (!from) return null
  const { chain } = versionsOf(history, from.file)
  const target = to === 'original' ? chain[0] : chain.at(-2)
  return target && target.file !== from.file ? target : null
}

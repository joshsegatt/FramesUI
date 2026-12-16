// Versões de um resultado: a corrente de edições (Original → Edição 1 → Edição 2) que o histórico guarda em parent.
// Pura: o teste lê sem o navegador.

interface Versioned {
  file: string
  parent?: string
}

/**
 * A corrente até este resultado (do mais antigo ao atual) e as versões feitas a partir dele.
 * Só o que ainda está no histórico entra; um laço (arquivo que aponta para si) para a subida.
 */
export function versionsOf<E extends Versioned>(history: E[], file: string): { chain: E[]; next: E[] } {
  const byFile = new Map(history.map(e => [e.file, e]))
  const chain: E[] = []
  const seen = new Set<string>()
  for (let at = byFile.get(file); at && !seen.has(at.file); at = at.parent ? byFile.get(at.parent) : undefined) {
    seen.add(at.file)
    chain.unshift(at)
  }
  // O histórico vem do mais novo: as versões seguintes saem na ordem em que foram feitas.
  const next = history.filter(e => e.parent === file).reverse()
  return { chain, next }
}

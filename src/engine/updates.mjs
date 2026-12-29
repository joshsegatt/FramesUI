// @ts-check
// Versões do app: qual é a mais nova e para qual dá para voltar. Puro.

/** A primeira versão que não se atualiza sozinha: voltar a uma mais antiga não adiantaria, ela traria a nova de volta ao fechar. */
export const FIRST_BACK = '0.34.0'

const parts = (/** @type {string} */ v) => (/^v?(\d+)\.(\d+)\.(\d+)$/.exec(v) ?? []).slice(1).map(Number)
/** Negativo: a é mais antiga que b. @param {string} a @param {string} b */
export function compareVersions(a, b) {
  const [x, y] = [parts(a), parts(b)]
  return x.map((n, i) => n - y[i]).find(d => d) ?? 0
}

/**
 * A versão publicada logo antes desta, sem rascunho nem teste; null quando não há.
 * @param {unknown} releases a lista do GitHub @param {string} current @param {string} [first]
 */
export function previousOf(releases, current, first = FIRST_BACK) {
  const older = (Array.isArray(releases) ? releases : [])
    .filter(r => r && !r.draft && !r.prerelease && parts(String(r.tag_name)).length === 3)
    .map(r => String(r.tag_name).replace(/^v/, ''))
    .filter(v => compareVersions(v, current) < 0 && compareVersions(v, first) >= 0)
  return older.sort(compareVersions).at(-1) ?? null
}

// @ts-check
// Consulta à Wikipédia do FramesUI Agent, só com "Consultar a Wikipédia" ligado em Ajustes (desligado por padrão). Sai do PC só o
// termo de busca, para um endereço fixo (en.wikipedia.org); nada da pessoa, do histórico ou da imagem. A resposta é o resumo do
// artigo, cortado, que volta ao modelo de texto como fato para o plano.

/** De onde vem o resumo: a Wikipédia em inglês, porque o modelo escreve as descrições em inglês. */
export const WIKI_HOST = 'en.wikipedia.org'
/** Quem pergunta, como a Wikipédia pede a clientes automáticos (sem dado da pessoa). */
export const WIKI_AGENT = 'FramesUI (https://github.com/joshsegatt/FramesUI)'
/** No máximo, caracteres do resumo que voltam ao modelo: o bastante para um fato, curto para um modelo pequeno. */
export const WIKI_MAX = 900

/**
 * O que o modelo pediu, pronto para buscar: uma linha, sem nada além de palavras.
 * @param {unknown} query @returns {string}
 */
export const cleanQuery = query =>
  String(query ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)

/**
 * Busca o artigo que melhor responde ao termo e devolve o resumo. null: nada encontrado.
 * @param {string} query
 * @param {{ fetch?: typeof fetch, signal?: AbortSignal, timeout?: number }} [opts]
 * @returns {Promise<{ title: string, extract: string, url: string } | null>}
 */
export async function lookup(query, { fetch: get = fetch, signal, timeout = 8000 } = {}) {
  const q = cleanQuery(query)
  if (!q) return null
  const stop = AbortSignal.timeout(timeout)
  const opts = { headers: { 'Api-User-Agent': WIKI_AGENT, 'User-Agent': WIKI_AGENT, Accept: 'application/json' }, signal: signal ? AbortSignal.any([signal, stop]) : stop }
  const found = await get(`https://${WIKI_HOST}/w/rest.php/v1/search/page?q=${encodeURIComponent(q)}&limit=1`, opts)
  if (!found.ok) throw new Error(`Wikipedia answered ${found.status}.`)
  const key = (await found.json())?.pages?.[0]?.key
  if (typeof key !== 'string' || !key) return null
  const page = await get(`https://${WIKI_HOST}/api/rest_v1/page/summary/${encodeURIComponent(key)}`, opts)
  if (page.status === 404) return null
  if (!page.ok) throw new Error(`Wikipedia answered ${page.status}.`)
  const data = await page.json()
  const extract = String(data?.extract ?? '').replace(/\s+/g, ' ').trim()
  if (!extract || data?.type === 'disambiguation') return null
  const title = String(data?.title ?? key.replace(/_/g, ' ')).slice(0, 200)
  return { title, extract: extract.length > WIKI_MAX ? `${extract.slice(0, WIKI_MAX).replace(/\s+\S*$/, '')}…` : extract, url: `https://${WIKI_HOST}/wiki/${encodeURIComponent(key)}` }
}

/** Só endereço de artigo da Wikipédia abre fora do app (a fonte que o agente mostra). @param {unknown} url */
export function isWikiUrl(url) {
  try {
    const u = new URL(String(url))
    return u.protocol === 'https:' && u.hostname === WIKI_HOST && u.pathname.startsWith('/wiki/') && !u.username && !u.password && !u.port
  } catch {
    return false
  }
}

// @ts-check
// "Abrir no FramesUI": a receita de uma imagem dentro de um link. O link é uma página da documentação (site/open.md) e a receita vai
// depois do #, que o navegador não manda ao servidor; a página abre framesui://open?..., e o app mostra o pedido e espera o sim. Abrir
// um link nunca gera, baixa nem lê arquivo: só preenche a aba Imagem. Tudo que chega é texto de fora, conferido campo a campo.

export const OPEN_PAGE = 'https://joshsegatt.github.io/FramesUI/open'
export const SCHEME = 'framesui'
/** O Windows e os navegadores cortam endereço de programa perto de 2.000 letras. */
export const MAX_LINK = 1900
/** As chaves de IMAGE_SIZES (o teste confere): importar image.mjs levaria o conversor de fluxos para a abertura da tela. */
export const FORMATS = ['16:9', '1:1', '4:5', '9:16', '4:3']
const SAMPLERS = ['balanced', 'detailed', 'creative', 'fast']

/**
 * @typedef {{ template: string, prompt: string, negative: string, style: string, seed: number, format: string, quality: 'draft' | 'full',
 *   steps: number, cfg: number, batch: number, sampler: string }} Recipe
 */

/**
 * O link de um resultado. null: não dá para refazer só com a receita (checkpoint da pessoa, foto de entrada, guia, LoRA ou ferramenta).
 * 'long': o pedido não cabe num link.
 * @param {any} entry @returns {string | 'long' | null}
 */
export function recipeLink(entry) {
  const p = entry?.params
  const r = p?.request
  if (entry?.tool || p?.kind !== 'image' || !r?.template || entry.startImage || r.guide || r.lora || r.loras?.length) return null
  // Traduzido ou melhorado: vai o texto que o modelo leu, já com o estilo. Outro PC pode traduzir de outro jeito.
  const sent = entry.english ?? ''
  // Melhor resultado: a escolhida é uma de 2 ou 4 com a mesma seed, e as de um lote de 2 são as primeiras do de 4.
  const batch = r.best ? 4 : (r.batch ?? 1)
  const q = new URLSearchParams({ t: r.template, p: sent || p.ui.prompt, s: String(entry.seed), f: r.format, q: r.quality, n: String(r.steps), c: String(r.cfg), b: String(batch), m: r.sampler })
  if (!sent && p.ui.style) q.set('y', p.ui.style)
  if (r.negative) q.set('x', r.negative)
  const text = q.toString()
  return text.length > MAX_LINK ? 'long' : `${OPEN_PAGE}#${text}`
}

/**
 * A receita de um endereço framesui://open?... (o que o navegador entrega ao app). null: não é um link destes, ou está estragado.
 * @param {unknown} link @returns {Recipe | null}
 */
export function readRecipe(link) {
  if (typeof link !== 'string' || link.length > MAX_LINK + 100) return null
  let url
  try {
    url = new URL(link)
  } catch {
    return null
  }
  if (url.protocol !== `${SCHEME}:` || url.hostname !== 'open') return null
  const q = url.searchParams
  // eslint-disable-next-line no-control-regex
  const text = (/** @type {string} */ k) => (q.get(k) ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim()
  /** @param {string} k @param {number} min @param {number} max @param {number} otherwise */
  const number = (k, min, max, otherwise) => {
    const n = Number(q.get(k) || NaN)
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : otherwise
  }
  const template = text('t')
  const prompt = text('p')
  const seed = Number(q.get('s') || NaN)
  if (!/^[\w.-]{1,100}$/.test(template) || !prompt || !Number.isSafeInteger(seed) || seed < 0) return null
  return {
    template,
    prompt,
    negative: text('x'),
    style: text('y').slice(0, 40),
    seed,
    format: FORMATS.includes(text('f')) ? text('f') : '1:1',
    quality: q.get('q') === 'draft' ? 'draft' : 'full',
    steps: Math.round(number('n', 1, 60, 25)),
    cfg: number('c', 0, 15, 6),
    batch: Math.round(number('b', 1, 4, 1)),
    sampler: SAMPLERS.includes(text('m')) ? text('m') : 'balanced',
  }
}

/** O link no meio do que o Windows passa ao abrir o programa. @param {string[]} argv */
export const linkIn = argv => argv.find(a => a.toLowerCase().startsWith(`${SCHEME}://`))

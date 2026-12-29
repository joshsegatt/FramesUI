// @ts-check
// Modelos pagos, na conta da própria pessoa no OpenRouter: uma chave só abre os modelos de imagem e vídeo dos fabricantes.
// Regras deste arquivo, que o resto do app não pode furar:
// - a chave só vai para o endereço do OpenRouter (sameHost), no cabeçalho, nunca em endereço, log, erro nem na interface;
// - pedido que custa dinheiro nunca é repetido sozinho; vídeo leva Idempotency-Key e fica anotado até ser buscado (cloudhost.mjs);
// - todo pedido vai com data_collection "deny": só fornecedores que não treinam com o que recebem;
// - preço na tela é o da lista do OpenRouter; quando ela não dá para calcular antes, diz isso, sem inventar.
// Documentação lida em 2026-12-23: openrouter.ai/docs (images, video-generation, oauth, api-keys, errors-and-debugging).
import { createHash, randomBytes } from 'node:crypto'
import { tr } from '../i18n.mjs'

export const CLOUD = 'https://openrouter.ai'
/** Fotos por imagem: o que o modelo aceita, até aqui (20 dos 70 da lista aceitam 14 ou mais em 2026-12-28). */
export const MAX_REFS = 16
/** O modelo de vídeo que não aceita primeiro quadro (o Muse Video 2) recebe as fotos como referência; a lista não diz quantas cabem. */
export const MAX_VIDEO_REFS = 4
/**
 * Os únicos que recebem um vídeo dentro do pedido (documentação do OpenRouter, 2026-12-28). Os outros pedem um endereço público, e o app não
 * publica o vídeo de ninguém.
 */
const TAKES_CLIP = /^google\/gemini-omni-/
/** Limite de gasto sugerido na página do OpenRouter ao ligar; a pessoa muda lá. */
export const FIRST_LIMIT = 10
const MAX_BYTES = 80 * 2 ** 20

/**
 * price: em dólares. each: por imagem ou por segundo de vídeo, por resolução ("" vale para as outras); photo: por foto enviada; min: o
 * mínimo do pedido. Modelo com qualidade tem também a chave "high_1k". about: conta aproximada, não um teto. wide: quantas vezes o preço no 21:9 e no 9:21. null: cobrado pelo uso, sem
 * conta antes.
 * @typedef {{ each: Record<string, number>, photo: number | null, min: number, about?: boolean, wide?: number } | null} Price
 * @typedef {{ id: string, name: string, kind: 'image' | 'video', about: string, ratios: string[], sizes: string[], qualities: string[], refs: number, count: number, durations: number[], first: boolean, last?: boolean, needsImage: boolean, audio: boolean, clip?: boolean, price: Price }} CloudModel
 */

/** @param {unknown} v @returns {string[]} */
const texts = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string') : [])
/** Serve para fazer uma imagem a partir de texto: fora os que só tiram fundo, ampliam, editam, vetorizam ou fazem panorama. */
const OTHER_JOB = /remove-background|upscale|vector|panorama|-edit$|styles|avatar/

/** @param {any} raw a resposta de /api/v1/images/models @returns {CloudModel[]} */
export function imageModels(raw) {
  return (Array.isArray(raw?.data) ? raw.data : []).flatMap((/** @type {any} */ m) => {
    if (typeof m?.id !== 'string' || typeof m.name !== 'string' || OTHER_JOB.test(m.id)) return []
    const s = m.supported_parameters ?? {}
    if (!texts(m.architecture?.input_modalities).includes('text')) return []
    return [{ id: m.id, name: m.name, kind: /** @type {const} */ ('image'), about: String(m.description ?? ''), ratios: texts(s.aspect_ratio?.values).filter(r => r !== 'auto'), sizes: texts(s.resolution?.values), qualities: texts(s.quality?.values).filter(q => q !== 'auto'), refs: Math.min(MAX_REFS, Number(s.input_references?.max) || 0), count: Math.min(4, Number(s.n?.max) || 1), durations: [], first: false, needsImage: false, audio: false, price: null }]
  })
}
/** @param {any} raw a resposta de /api/v1/videos/models @returns {CloudModel[]} */
export function videoModels(raw) {
  return (Array.isArray(raw?.data) ? raw.data : []).flatMap((/** @type {any} */ m) => {
    if (typeof m?.id !== 'string' || typeof m.name !== 'string' || OTHER_JOB.test(m.id)) return []
    const needs = texts(m.required_input_modalities)
    if (needs.some(n => n !== 'text' && n !== 'image')) return []
    const first = texts(m.supported_frame_images).includes('first_frame')
    // A lista de vídeos diz o que entra em `input_modalities: [{ type }]`; a de imagens, em `architecture`.
    const takes = texts(Array.isArray(m.input_modalities) ? m.input_modalities.map((/** @type {any} */ x) => x?.type) : m.architecture?.input_modalities)
    const durations = (Array.isArray(m.supported_durations) ? m.supported_durations : []).filter((/** @type {unknown} */ d) => typeof d === 'number' && d > 0).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b)
    return [{ id: m.id, name: m.name, kind: /** @type {const} */ ('video'), about: String(m.description ?? ''), ratios: texts(m.supported_aspect_ratios), sizes: texts(m.supported_resolutions), qualities: texts(m.supported_qualities), refs: first || !takes.includes('image') ? 0 : MAX_VIDEO_REFS, count: 1, durations, first, last: first && texts(m.supported_frame_images).includes('last_frame'), needsImage: needs.includes('image'), audio: m.generate_audio === true, clip: TAKES_CLIP.test(m.id) && takes.includes('video') && texts(m.supported_tasks).includes('generate'), price: videoPrice(m.pricing_skus, m.generate_audio === true, texts(m.supported_resolutions)) }]
  })
}

/**
 * Os Seedance cobram por token, e a conta é a do fabricante: largura x altura x 24 quadros por segundo / 1024. Pixels de cada tamanho, com
 * 2% de folga: a largura exata muda um pouco com o formato.
 * @type {Record<string, number>}
 */
const PIXELS = { '480p': 864 * 496, '720p': 1280 * 720, '1080p': 1920 * 1088, '4k': 3840 * 2160 }
/** O 21:9 e o 9:21 deles têm até 31% mais pixels (1680x720, 2520x1080). */
const WIDE = 1.32
const tokensPerSecond = (/** @type {string} */ size) => (PIXELS[size] * 24 * 1.02) / 1024

/** Uma linha do preço, na chave do tamanho e, quando há, na da qualidade com o tamanho. O tamanho sozinho fica com a mais cara. @param {Record<string, number>} each @param {string} size @param {string | undefined} quality @param {number} usd */
function put(each, size, quality, usd) {
  each[size] = Math.max(each[size] ?? 0, usd)
  if (quality) each[`${quality.toLowerCase()}_${size}`] = Math.max(each[`${quality.toLowerCase()}_${size}`] ?? 0, usd)
}

/**
 * Preço por segundo: das linhas que cobram o segundo pronto ou, sem elas, das que cobram por token (os Seedance).
 * @param {Record<string, string> | null | undefined} skus @param {boolean} audio @param {string[]} [sizes] @returns {Price}
 */
export function videoPrice(skus, audio, sizes = []) {
  /** @type {Record<string, number>} */
  const each = {}
  for (const [key, value] of Object.entries(skus ?? {})) {
    const m = /^(?:(cents)_per_(?:video_)?(?:output_second|second_output)|duration_seconds|video_output_seconds)(_with_audio|_without_audio)?(?:_(low|high))?(?:_(\d+[pk]))?$/i.exec(key)
    const usd = Number(value) / (m?.[1] ? 100 : 1)
    if (!m || !Number.isFinite(usd) || usd < 0) continue
    if (m[2] && (m[2] === '_with_audio') !== audio) continue
    put(each, (m[4] ?? '').toLowerCase(), m[3], usd)
  }
  const token = Number(skus?.[audio ? 'video_tokens' : 'video_tokens_without_audio'] ?? skus?.video_tokens)
  const known = sizes.map(s => s.toLowerCase())
  const byToken = !Object.keys(each).length && token > 0 && known.length > 0 && known.every(s => PIXELS[s])
  if (byToken) for (const s of known) each[s] = (Number(skus?.[`video_tokens_${s}`]) || token) * tokensPerSecond(s)
  const cents = (/** @type {string} */ k) => Math.max(0, Number(skus?.[k]) || 0) / 100
  return Object.keys(each).length ? { each, photo: cents('cents_per_image_input'), min: cents('minimum_cents_per_generation'), ...(byToken ? { wide: WIDE } : {}) } : null
}
/**
 * Quantos tokens cada imagem do Google gasta, tirados do preço por imagem que ele publica (lido em 2026-12-29). OpenAI, Microsoft, MiniMax e
 * Tencent não publicam esse número: ali a tela mostra quanto custou a última.
 * @type {Record<string, Record<string, number>>}
 */
const IMAGE_TOKENS = {
  'google/gemini-nano-banana-3': { '1k': 1120, '2k': 1680, '4k': 3780, '8k': 11340 },
  'google/gemini-nano-banana-2.1': { '1k': 1120, '2k': 1680, '4k': 3780 },
  'google/gemini-3.1-flash-image': { 512: 750, '1k': 1120, '2k': 1680, '4k': 2520 },
  'google/gemini-3.1-flash-lite-image': { '1k': 1120 },
  'google/gemini-3-pro-image': { '1k': 1120, '2k': 1120, '4k': 2000 },
  'google/gemini-2.5-flash-image': { '': 1290 },
}
/** Os FLUX.2 cobram por megapixel e não deixam escolher o tamanho: saem com 1 a 1,9 megapixel, conforme o formato. */
const MOST_MEGAPIXELS = 2

/**
 * Preço por imagem, das ofertas de um modelo: o maior entre os fornecedores e as qualidades ("low_1k", "high_1k"), porque não dá para
 * saber qual vai atender. É um teto: o cobrado vem na resposta. Por token, só com a conta do fabricante, e aí é aproximado (ele também
 * cobra o que o modelo pensa). @param {any} raw @param {string} [id] @returns {Price}
 */
export function imagePrice(raw, id = '') {
  /** @type {Record<string, number>} */
  const each = {}
  /** Só as linhas sem qualidade: valem para qualquer uma. @type {Record<string, number>} */
  const plain = {}
  /** null: a foto é cobrada por token ou por tamanho, e a conta com foto não dá para fazer antes. @type {number | null} */
  let photo = 0
  let about = false
  for (const e of Array.isArray(raw?.endpoints) ? raw.endpoints : []) {
    const all = Array.isArray(e?.pricing) ? e.pricing : []
    const out = all.filter((/** @type {any} */ p) => p?.billable === 'output_image')
    if (!out.length || out.some((/** @type {any} */ p) => typeof p.cost_usd !== 'number')) return null
    if (out.every((/** @type {any} */ p) => p.unit === 'token') && IMAGE_TOKENS[id]) {
      for (const [size, tokens] of Object.entries(IMAGE_TOKENS[id])) for (const p of out) put(each, size, undefined, p.cost_usd * tokens)
      about = true
      photo = null
      continue
    }
    if (out.some((/** @type {any} */ p) => p.unit === 'megapixel')) {
      if (out.some((/** @type {any} */ p) => p.variant || (p.unit !== 'image' && p.unit !== 'megapixel'))) return null
      put(each, '', undefined, out.reduce((/** @type {number} */ sum, /** @type {any} */ p) => sum + p.cost_usd * (p.unit === 'megapixel' ? MOST_MEGAPIXELS : 1), 0))
      photo = null
      continue
    }
    if (out.some((/** @type {any} */ p) => p.unit !== 'image')) return null
    for (const p of out) {
      const [, quality, size = ''] = /^(?:(low|medium|high|xhigh|max)(?:_|$))?(?:.*?(\d+(?:\.\d+)?k|\d{3}))?$/i.exec(String(p.variant ?? '')) ?? []
      put(each, size.toLowerCase(), quality, p.cost_usd)
      if (!quality) put(plain, size.toLowerCase(), undefined, p.cost_usd)
    }
    for (const p of all) if (/^input_(image|reference)$/.test(p?.billable) && p.cost_usd > 0 && photo !== null) photo = p.unit === 'image' ? Math.max(photo, p.cost_usd) : null
  }
  // Um fornecedor pode ter preço sem tamanho ou sem qualidade e outro com: o teto de cada linha conta os dois.
  for (const key of Object.keys(each)) {
    const [size, quality] = key.split('_').reverse()
    each[key] = Math.max(each[key], ...(quality ? [plain[size] ?? 0, plain[''] ?? 0, each[`${quality}_`] ?? 0] : [each[''] ?? 0]))
  }
  return Object.keys(each).length ? { each, photo, min: 0, ...(about ? { about } : {}) } : null
}
/** O pedido de ligar a conta (OAuth com PKCE): o verificador fica no app e só o resumo dele vai ao navegador. @param {string} base @param {string} back */
export function connectRequest(base, back) {
  const verifier = randomBytes(32).toString('base64url')
  const state = randomBytes(16).toString('base64url')
  const url = new URL('/auth', base)
  for (const [k, v] of Object.entries({ callback_url: back, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state, key_label: 'FramesUI', limit: String(FIRST_LIMIT) })) url.searchParams.set(k, v)
  return { url: url.href, verifier, state }
}
export const looksLikeKey = (/** @type {unknown} */ v) => typeof v === 'string' && /^sk-or-[\w-]{16,200}$/.test(v)

/** O endereço é do OpenRouter? A chave não vai a nenhum outro. @param {string} base @param {unknown} url */
export function sameHost(base, url) {
  try {
    return new URL(String(url)).origin === new URL(base).origin
  } catch {
    return false
  }
}

/** O que dizer de cada recusa. @param {number} status @param {any} body */
export function cloudError(status, body) {
  const said = String(body?.error?.message ?? '').replace(/sk-or-[\w-]+/g, '***').replace(/\s+/g, ' ').slice(0, 300)
  if (status === 401) return tr('OpenRouter did not accept the key. Connect again.')
  if (status === 402) return tr('Not enough credit in your OpenRouter account, or the limit of this key was reached.')
  if (status === 403 && (body?.error?.metadata?.reasons || /moderat|policy|flagged/i.test(said))) return tr('The provider refused this request because of its content rules.')
  if (status === 429) return tr('Too many requests at once. Wait a little and try again.')
  if (status === 404 || status === 503) return tr('No provider that keeps your data out of training can run this model now. Try another one.')
  return tr('OpenRouter answered with an error: {0}', said || String(status))
}

/**
 * Fala com o OpenRouter. fetcher: trocado nos testes. @param {string} base @param {string | null} key
 * @param {typeof fetch} [fetcher]
 */
export function cloudClient(base, key, fetcher = fetch) {
  /** @param {string} at @param {{ method?: string, body?: unknown, signal?: AbortSignal, headers?: Record<string, string>, seconds?: number }} [o] */
  const send = async (at, o = {}) => {
    const url = new URL(at, base).href
    if (!sameHost(base, url)) throw new Error(tr('Invalid request.'))
    const late = AbortSignal.timeout((o.seconds ?? 60) * 1000)
    try {
      // redirect "manual": o cabeçalho com a chave não segue para outro endereço.
      return await fetcher(url, {
        method: o.method ?? 'GET',
        redirect: 'manual',
        signal: o.signal ? AbortSignal.any([o.signal, late]) : late,
        headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(o.body ? { 'Content-Type': 'application/json' } : {}), ...o.headers },
        ...(o.body ? { body: JSON.stringify(o.body) } : {}),
      })
    } catch (err) {
      if (o.signal?.aborted) throw new Error(tr('Generation canceled.'))
      if (late.aborted) throw Object.assign(new Error(tr('OpenRouter took too long to answer. If the request was charged, it shows in your OpenRouter activity.')), { unsure: true })
      // Nem chegou a ligar: nada foi pedido. Caiu no meio de um pedido pago: ele pode ter sido aceito, e quem chama precisa saber.
      const never = /ENOTFOUND|ECONNREFUSED|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH/.test(String(/** @type {any} */ (err)?.cause?.code))
      if (o.method === 'POST' && !never) throw Object.assign(new Error(tr('The connection dropped before the answer. If the request was charged, it shows in your OpenRouter activity.')), { unsure: true })
      throw new Error(tr('Could not reach OpenRouter. Check your internet connection.'), { cause: err })
    }
  }
  /** @param {string} at @param {Parameters<typeof send>[1]} [o] @param {boolean} [status] a resposta traz o andamento: o erro dela é o do vídeo, não o do pedido */
  const json = async (at, o, status = false) => {
    const res = await send(at, o)
    const body = /** @type {any} */ (await res.json().catch(() => null))
    // Erro que acontece durante a geração vem com 200 e o motivo no corpo.
    if (!res.ok || (body?.error && !(status && typeof body.status === 'string'))) throw Object.assign(new Error(cloudError(res.ok ? Number(body.error.code) || 500 : res.status, body)), { status: res.ok ? Number(body.error.code) || 500 : res.status })
    if (!body) throw Object.assign(new Error(tr('OpenRouter answered with something the app does not understand.')), { unsure: true })
    return body
  }
  return {
    images: () => json('/api/v1/images/models').then(imageModels),
    videos: () => json('/api/v1/videos/models').then(videoModels),
    price: (/** @type {string} */ id) => json(`/api/v1/images/models/${id.split('/').map(encodeURIComponent).join('/')}/endpoints`).then(raw => imagePrice(raw, id)),
    trade: async (/** @type {string} */ code, /** @type {string} */ verifier) => {
      const got = await json('/api/v1/auth/keys', { method: 'POST', body: { code, code_verifier: verifier, code_challenge_method: 'S256' } })
      if (!looksLikeKey(got.key)) throw new Error(tr('OpenRouter answered with something the app does not understand.'))
      return String(got.key)
    },
    account: async () => {
      const { data } = await json('/api/v1/key')
      const n = (/** @type {unknown} */ v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
      return { limit: n(data?.limit), left: n(data?.limit_remaining), month: n(data?.usage_monthly) }
    },
    /** @param {ReturnType<typeof imageBody>} body @param {AbortSignal} signal */
    async image(body, signal) {
      const got = await json('/api/v1/images', { method: 'POST', body, signal, seconds: 600 })
      const files = (Array.isArray(got.data) ? got.data : []).flatMap((/** @type {any} */ d) => (typeof d?.b64_json === 'string' && d.b64_json.length < MAX_BYTES * 1.4 ? [Buffer.from(d.b64_json, 'base64')] : []))
      return { files, cost: typeof got.usage?.cost === 'number' ? got.usage.cost : null }
    },
    /** @param {ReturnType<typeof videoBody>} body @param {string} once a mesma para o mesmo pedido, quando a resposta de antes se perdeu */
    async video(body, once) {
      const got = await json('/api/v1/videos', { method: 'POST', body, headers: { 'Idempotency-Key': once }, seconds: 'task' in body ? 300 : 60 })
      if (typeof got.id !== 'string') throw Object.assign(new Error(tr('OpenRouter answered with something the app does not understand.')), { unsure: true })
      // O vídeo já foi aceito: sem um endereço de acompanhar que sirva, vale o padrão dele.
      return { id: got.id, poll: sameHost(base, got.polling_url) ? String(got.polling_url) : new URL(`/api/v1/videos/${encodeURIComponent(got.id)}`, base).href }
    },
    /** @param {string} poll */
    async look(poll) {
      const got = await json(poll, undefined, true)
      const cost = typeof got.usage?.cost === 'number' ? got.usage.cost : null
      if (['failed', 'cancelled', 'expired'].includes(got.status)) return { state: /** @type {const} */ ('failed'), cost, why: String(got.error?.message ?? got.error ?? got.status_detail ?? '').replace(/sk-or-[\w-]+/g, '***').slice(0, 300) }
      if (got.status !== 'completed') return { state: /** @type {const} */ ('making'), pct: typeof got.progress === 'number' ? Math.min(100, Math.max(0, got.progress)) : null }
      return { state: /** @type {const} */ ('ready'), cost, file: String(got.unsigned_urls?.[0] ?? '') }
    },
    /** @param {string} url */
    async fetchVideo(url) {
      if (!sameHost(base, url)) throw new Error(tr('OpenRouter answered with something the app does not understand.'))
      let res = await send(url, { seconds: 600 })
      // O arquivo pode morar em outro endereço: segue até lá sem a chave, e só por https.
      const to = res.status >= 300 && res.status < 400 ? new URL(res.headers.get('location') ?? '', url) : null
      if (to) {
        if (to.protocol !== 'https:' && !sameHost(base, to.href)) throw new Error(tr('OpenRouter answered with something the app does not understand.'))
        res = await fetcher(to.href, { signal: AbortSignal.timeout(600_000) })
      }
      if (!res.ok) throw Object.assign(new Error(cloudError(res.status, null)), { status: res.status })
      if (Number(res.headers.get('content-length')) > MAX_BYTES * 10) throw Object.assign(new Error(tr('The video is too large.')), { final: true })
      return Buffer.from(await res.arrayBuffer())
    },
  }
}

const provider = /** @type {const} */ ({ data_collection: 'deny' })
const picture = (/** @type {Uint8Array} */ jpg) => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${Buffer.from(jpg).toString('base64')}` } })
/** Só JPEG: a tela redesenha a foto antes, e assim local, câmera e fluxo gravados no arquivo não saem do PC. @param {unknown} v @returns {v is Uint8Array} */
export const cleanPicture = v => v instanceof Uint8Array && v.length > 4 && v.length < 12 * 2 ** 20 && v[0] === 0xff && v[1] === 0xd8 && !Buffer.from(v.subarray(0, 4096)).includes('Exif')

/** @param {CloudModel} m @param {{ prompt: string, ratio?: string, size?: string, quality?: string, count?: number, pictures?: Uint8Array[] }} p */
export function imageBody(m, p) {
  return {
    model: m.id,
    prompt: p.prompt,
    response_format: /** @type {const} */ ('b64_json'),
    ...(p.ratio && m.ratios.includes(p.ratio) ? { aspect_ratio: p.ratio } : {}),
    ...(p.size && m.sizes.includes(p.size) ? { resolution: p.size } : {}),
    ...(p.quality && m.qualities.includes(p.quality) ? { quality: p.quality } : {}),
    ...(m.count > 1 ? { n: Math.min(m.count, Math.max(1, Math.round(p.count ?? 1))) } : {}),
    ...(p.pictures?.length ? { input_references: p.pictures.slice(0, m.refs).map(picture) } : {}),
    provider,
  }
}
/** @param {CloudModel} m @param {{ prompt: string, ratio?: string, size?: string, quality?: string, seconds?: number, first?: Uint8Array | null, last?: Uint8Array | null, pictures?: Uint8Array[], clip?: Uint8Array | null }} p first: o primeiro quadro; last: onde o vídeo termina, só junto com o primeiro; clip: o vídeo de referência, já limpo (clip.mjs), no lugar dele; pictures: referências, só no modelo sem primeiro quadro */
export function videoBody(m, p) {
  const clip = m.clip && p.clip ? p.clip : null
  const seconds = m.durations.includes(Number(p.seconds)) ? Number(p.seconds) : m.durations[0]
  return {
    model: m.id,
    prompt: p.prompt,
    ...(p.ratio && m.ratios.includes(p.ratio) ? { aspect_ratio: p.ratio } : {}),
    ...(p.size && m.sizes.includes(p.size) ? { resolution: p.size } : {}),
    ...(p.quality && m.qualities.includes(p.quality) ? { quality: p.quality } : {}),
    ...(seconds ? { duration: seconds } : {}),
    // Com som, porque o preço mostrado é o com som.
    ...(m.audio ? { generate_audio: true } : {}),
    ...(p.first && !clip ? { frame_images: [{ ...picture(p.first), frame_type: 'first_frame' }, ...(m.last && p.last ? [{ ...picture(p.last), frame_type: 'last_frame' }] : [])] } : {}),
    // Com frame_images o OpenRouter ignora as referências: vai uma coisa ou a outra.
    // Sem o task, o modelo trataria o vídeo como o que é para mudar, e não como referência.
    ...(clip ? { task: 'generate', input_references: [{ type: 'video_url', video_url: { url: `data:video/mp4;base64,${Buffer.from(clip).toString('base64')}` } }] } : {}),
    ...(!clip && !p.first && m.refs && p.pictures?.length ? { input_references: p.pictures.slice(0, m.refs).map(picture) } : {}),
    provider,
  }
}

/** Tipo de um arquivo recebido, pelo começo dele: nada que não seja imagem ou vídeo conhecido vai para a pasta. @param {Uint8Array} b */
export function mediaType(b) {
  const at = (/** @type {number} */ i, /** @type {string} */ s) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0))
  if (at(1, 'PNG\r\n')) return 'png'
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg'
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'webp'
  if (at(4, 'ftyp')) return 'mp4'
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'webm'
  return null
}

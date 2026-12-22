// @ts-check
// Modelo por link: a pessoa cola o endereço de uma página do Hugging Face ou do Civitai e o app diz o que há ali (arquivos,
// tamanho, licença, para qual modelo foi feito) antes de baixar. Tudo vem da API pública dos dois sites e do próprio arquivo; o
// que eles não dizem não aparece.
// - A pasta vem do cabeçalho do arquivo, lido pela internet sem baixar os pesos (folderOf): no Civitai, "Checkpoint" muitas vezes é
//   só o modelo de difusão, que não abre em checkpoints. Conferido em 2026-12-22 com os arquivos dos PCs de prova.
// - Só .safetensors: os outros formatos podem levar código.
// - O endereço de baixar é montado aqui ou vem da API do site, nunca do texto colado, e passa por checkModelFile.
// - Arquivo que pede conta (licença a aceitar no Hugging Face, login no Civitai) é avisado antes: o app não guarda conta nem chave.

import path from 'node:path'
import { tr } from '../i18n.mjs'

export const HF = 'https://huggingface.co'
export const CIVITAI = 'https://civitai.com'
export const LINK_HOSTS = ['huggingface.co', 'civitai.com']
/** Pastas que a tela oferece, na ordem dela. */
export const LINK_FOLDERS = ['checkpoints', 'diffusion_models', 'loras', 'text_encoders', 'vae', 'controlnet', 'upscale_models', 'embeddings', 'clip_vision', 'model_patches', 'latent_upscale_models', 'background_removal', 'detection', 'geometry_estimation', 'frame_interpolation', 'optical_flow']
/** Arquivos mostrados de um link (há repositórios com centenas). */
export const MAX_FILES = 300
const TIMEOUT = 20_000

/**
 * @typedef {{ site: 'huggingface', repo: string, rev: string, path: string, exact: boolean }} HfLink exact: o link é de um arquivo
 * @typedef {{ site: 'civitai', model: number | null, version: number | null, file: number | null, want: Record<string, string> }} CivitaiLink
 * @typedef {{ id: string, label: string, name: string, size: number, url: string, sha256?: string, hint: string | null, base?: string, words?: string[] }} LinkFile
 *   id: o arquivo dentro do link; label: o que a lista mostra; name: como fica no disco; hint: pasta que o site sugere
 * @typedef {{ site: string, title: string, by: string, page: string, license: string, sells: boolean | null, base: string, words: string[],
 *   files: LinkFile[], pick: string, more: number }} LinkInfo
 *   pick: o arquivo já escolhido, ou vazio quando a pessoa precisa escolher; sells: o autor deixa vender as imagens feitas (null: o site não diz); more: arquivos que não couberam na lista
 * @typedef {{ hf?: string, civitai?: string, signal?: AbortSignal }} Opts endereços dos sites: só os testes mudam
 */

/** @param {string} s */
const decode = s => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}
/** @param {unknown} v */
const id = v => (/^\d{1,12}$/.test(String(v ?? '')) ? Number(v) : null)
const NAME = /^[\w-][\w.-]{0,95}$/

/**
 * Lê o que foi colado. Aceita sem https:// e o nome solto "autor/modelo" do Hugging Face.
 * @param {string} text @returns {HfLink | CivitaiLink}
 */
export function parseLink(text) {
  const raw = String(text ?? '').trim()
  const bad = () => new Error(tr('Paste the link of a model page or file on Hugging Face or Civitai.'))
  const bare = /^[\w-][\w.-]*\/[\w-][\w.-]*$/.test(raw) && !/^(www\.)?(huggingface\.co|hf\.co|civitai\.\w+)\//i.test(raw)
  let url
  try {
    url = new URL(bare ? `${HF}/${raw}` : /^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch {
    throw bad()
  }
  const host = url.hostname.replace(/^www\./, '')
  const parts = url.pathname.split('/').filter(Boolean).map(decode)
  if (host === 'huggingface.co' || host === 'hf.co') {
    if (['datasets', 'spaces', 'collections', 'papers', 'docs', 'blog'].includes(parts[0])) throw new Error(tr('That Hugging Face page is not a model page.'))
    const [owner, repo, kind, rev = 'main', ...rest] = parts
    if (!NAME.test(owner ?? '') || !NAME.test(repo ?? '')) throw bad()
    const file = ['blob', 'resolve', 'raw'].includes(kind) && rest.length > 0
    return { site: 'huggingface', repo: `${owner}/${repo}`, rev: file || kind === 'tree' ? rev : 'main', path: file || kind === 'tree' ? rest.join('/') : '', exact: file }
  }
  if (/^civitai\.(com|red|green)$/.test(host)) {
    const at = parts[0] === 'api' ? parts.slice(parts[1] === 'v1' ? 2 : 1) : parts
    const want = Object.fromEntries(['type', 'format', 'size', 'fp'].flatMap(k => (url.searchParams.get(k) ? [[k, String(url.searchParams.get(k))]] : [])))
    const version = at[0] === 'download' && at[1] === 'models' ? id(at[2]) : at[0] === 'model-versions' ? id(at[1]) : at[0] === 'models' ? id(url.searchParams.get('modelVersionId')) : null
    const model = at[0] === 'models' ? id(at[1]) : null
    if (!version && !model) throw bad()
    return { site: 'civitai', model, version, file: id(url.searchParams.get('fileId')), want }
  }
  throw bad()
}

/** Nome que o Windows aceita, sem caminho e curto (a tela e a lista do motor usam o nome inteiro). @param {string} name */
export function safeName(name) {
  const stem = path.posix
    .basename(name.replaceAll('\\', '/'))
    .replace(/\.safetensors$/i, '')
    .replace(/[<>:"|?*\p{Cc}\p{Cf}]/gu, '_')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .slice(0, 140)
    .trim()
  return `${!stem || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(stem) ? `model_${stem}` : stem}.safetensors`
}

/** Nome que não diz de qual modelo é ("model", "diffusion_pytorch_model", "pytorch_lora_weights"): ganha o do repositório. */
const GENERIC = /^((diffusion_pytorch_model|pytorch_lora_weights|adapter_model).*|(model|lora|vae)([._-](fp\d+|bf\d+|non_ema))*)$/i
/** Pedaço de um modelo dividido: sozinho não abre. */
const SHARD = /-\d{5}-of-\d{5}\.safetensors$/i

/** Pasta que o caminho no repositório diz ("split_files/vae/ae.safetensors"). @param {string} file */
export function pathFolder(file) {
  const dirs = file.toLowerCase().split('/').slice(0, -1).reverse()
  /** @type {Record<string, string>} */
  const alias = { unet: 'diffusion_models', transformer: 'diffusion_models', clip: 'text_encoders', text_encoder: 'text_encoders', text_encoder_2: 'text_encoders', lora: 'loras', controlnets: 'controlnet', checkpoint: 'checkpoints' }
  for (const d of dirs) {
    const f = alias[d] ?? d
    if (LINK_FOLDERS.includes(f)) return f
  }
  return null
}

/** Pasta pelo tipo que o Civitai dá ao arquivo e ao modelo. @param {string} model @param {string} file */
export function civitaiFolder(model, file) {
  /** @type {Record<string, string>} */
  const byFile = { VAE: 'vae', 'Text Encoder': 'text_encoders', CLIPVision: 'clip_vision', 'Diffusion Model': 'diffusion_models', 'Enhancement LoRA': 'loras' }
  /** @type {Record<string, string>} */
  const byModel = { Checkpoint: 'checkpoints', LORA: 'loras', LoCon: 'loras', DoRA: 'loras', VAE: 'vae', Controlnet: 'controlnet', Upscaler: 'upscale_models', TextualInversion: 'embeddings' }
  return byFile[file] ?? byModel[model] ?? null
}

/**
 * A pasta do arquivo pelas camadas que ele tem; null quando elas não dizem (a pessoa escolhe).
 * @param {string[]} keys nomes das camadas
 */
export function folderOf(keys) {
  const some = (/** @type {RegExp} */ re) => keys.some(k => re.test(k))
  if (some(/[._](lora_(up|down|[AB])|lora\.(up|down)|hada_w\d_[ab]|lokr_w\d(_[ab])?|dora_scale)([._]|$)/)) return 'loras'
  if (keys.length <= 8 && some(/^(emb_params|clip_[lg]|string_to_param.*|t5xxl)$/)) return 'embeddings'
  if (some(/^(control_model\.|controlnet_|control_layers\.|control_\w*blocks\.)|^input_hint_block\./)) return some(/^(controlnet_|control_model\.|input_hint_block\.)/) ? 'controlnet' : 'model_patches'
  if (some(/^model\.diffusion_model\./)) return some(/^(first_stage_model|cond_stage_model|conditioner|text_encoders|vae)\./) ? 'checkpoints' : 'diffusion_models'
  if (some(/^(text_model\.(encoder|embeddings)\.|encoder\.block\.\d+\.layer\.|shared\.weight$|(model\.)?(language_model\.)?(model\.)?(layers\.\d+\.self_attn\.|embed_tokens\.))/)) return 'text_encoders'
  if (some(/^(vision_model\.|visual\.transformer\.)/)) return 'clip_vision'
  if (some(/^(diffusion_model\.|net\.)?(double_blocks|single_blocks|single_transformer_blocks|transformer_blocks|joint_blocks|input_blocks|down_blocks|blocks|layers)\.\d+\./)) return 'diffusion_models'
  if (some(/^(vae\.|first_stage_model\.)?decoder\.(conv_in|conv1|mid|middle|up|head)[._]/)) return 'vae'
  if (some(/^(conv_first|model\.\d+\.(weight|sub\.)|body\.\d+\.|relative_position_index_SA)/)) return 'upscale_models'
  return null
}

/** Lê da API de um site; o erro diz o que houve. @param {string} url @param {string} site @param {AbortSignal} [signal] @returns {Promise<any>} */
async function api(url, site, signal) {
  const stop = AbortSignal.timeout(TIMEOUT)
  let res
  try {
    res = await fetch(url, { signal: signal ? AbortSignal.any([signal, stop]) : stop, headers: { accept: 'application/json' } })
    if (res.ok) return await res.json()
  } catch {
    signal?.throwIfAborted()
    throw new Error(tr('{0} did not answer. Check your internet connection and try again.', site))
  }
  // O Hugging Face responde 401 tanto para o que não existe quanto para o que é privado.
  if ([400, 401, 403, 404, 410].includes(res.status)) throw new Error(tr('{0} has no public model at this link. It may be private or have been removed.', site))
  throw new Error(tr('{0} answered with an error ({1}). Try again in a few minutes.', site, res.status))
}

/** @param {unknown} v */
const text = v => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, 200) : '')
/** Palavras de ativação sem a vírgula que sobra no fim. @param {unknown[]} list */
const wordsOf = list => list.map(w => text(w).replace(/[\s,]+$/, '')).filter(Boolean).slice(0, 20)

/** @param {HfLink} link @param {Opts} opts @returns {Promise<LinkInfo>} */
async function huggingFace(link, { hf = HF, signal }) {
  const j = await api(`${hf}/api/models/${link.repo}/revision/${encodeURIComponent(link.rev)}?blobs=true`, 'Hugging Face', signal)
  const repo = NAME.test(String(j.id ?? '').split('/')[0]) && NAME.test(String(j.id).split('/')[1] ?? '') ? String(j.id) : link.repo // o nome pode ter mudado
  // A versão de agora, fixa: o arquivo não troca no meio do download nem ao continuar depois.
  const rev = /^[0-9a-f]{40}$/.test(j.sha) ? j.sha : link.rev
  /** @type {{ path: string, size: number, sha256?: string }[]} */
  const all = (Array.isArray(j.siblings) ? j.siblings : []).map((/** @type {any} */ s) => ({ path: String(s.rfilename), size: Number(s.lfs?.size ?? s.size) || 0, sha256: /^[0-9a-f]{64}$/i.test(s.lfs?.sha256) ? s.lfs.sha256 : undefined }))
  const inside = all.filter(f => (link.exact ? f.path === link.path : !link.path || f.path.startsWith(`${link.path.replace(/\/$/, '')}/`)))
  if (link.exact && !inside.length) throw new Error(tr('That file is not in the repository anymore.'))
  const models = inside.filter(f => /\.safetensors$/i.test(f.path))
  const whole = models.filter(f => !SHARD.test(f.path))
  if (!whole.length) throw new Error(models.length ? tr('This model is split into several parts, a format FramesUI does not open. Look for a version in a single .safetensors file.') : tr('There is no .safetensors file at this link. FramesUI only downloads that format, because the others can carry code.'))
  const files = whole
    .sort((a, b) => a.path.localeCompare(b.path, 'en', { numeric: true }))
    .map(f => {
      const stem = path.posix.basename(f.path).replace(/\.safetensors$/i, '')
      return {
        id: f.path,
        label: f.path,
        name: safeName(GENERIC.test(stem) ? `${repo.split('/')[1]}_${stem}` : stem),
        size: f.size,
        url: `${hf}/${repo}/resolve/${encodeURIComponent(rev)}/${f.path.split('/').map(encodeURIComponent).join('/')}`,
        sha256: f.sha256,
        hint: pathFolder(f.path),
      }
    })
  const card = j.cardData ?? {}
  return {
    site: 'Hugging Face',
    title: repo.split('/')[1],
    by: repo.split('/')[0],
    page: `${HF}/${repo}`,
    license: text(card.license === 'other' ? card.license_name || 'other' : [card.license].flat()[0]),
    sells: null,
    base: text([card.base_model].flat()[0]),
    words: wordsOf([card.instance_prompt]),
    files: files.slice(0, MAX_FILES),
    // Vários arquivos (o modelo em várias precisões, peças): a pessoa escolhe; adivinhar baixaria gigabytes à toa.
    pick: files.length === 1 ? files[0].id : '',
    more: Math.max(0, files.length - MAX_FILES),
  }
}

/** @param {CivitaiLink} link @param {Opts} opts @returns {Promise<LinkInfo>} */
async function civit(link, { civitai = CIVITAI, signal }) {
  let model = link.model
  if (!model) model = id((await api(`${civitai}/api/v1/model-versions/${link.version}`, 'Civitai', signal)).modelId)
  const j = await api(`${civitai}/api/v1/models/${model}`, 'Civitai', signal)
  /** @type {any[]} */
  const versions = Array.isArray(j.modelVersions) ? j.modelVersions : []
  /** @type {(LinkFile & { version: number, main: boolean, meta: Record<string, string> })[]} */
  const files = versions.flatMap(v =>
    (Array.isArray(v.files) ? v.files : [])
      .filter((/** @type {any} */ f) => /\.safetensors$/i.test(f.name) && f.type !== 'Training Data' && f.virusScanResult !== 'Danger' && id(f.id) && id(v.id))
      .map((/** @type {any} */ f) => ({
        id: String(f.id),
        label: `${text(v.name)} · ${text(f.name)}`,
        name: safeName(String(f.name)),
        size: Math.round(Number(f.sizeKB) * 1024) || 0,
        // Montado aqui: o que a resposta traz de endereço não é usado.
        url: `${civitai}/api/download/models/${v.id}?fileId=${f.id}`,
        sha256: /^[0-9a-f]{64}$/i.test(f.hashes?.SHA256) ? f.hashes.SHA256.toLowerCase() : undefined,
        hint: civitaiFolder(String(j.type), String(f.type)),
        base: text(v.baseModel),
        words: wordsOf(Array.isArray(v.trainedWords) ? v.trainedWords : []),
        version: v.id,
        main: !!f.primary,
        meta: { type: String(f.type), ...Object.fromEntries(Object.entries(f.metadata ?? {}).map(([k, x]) => [k, String(x)])) },
      })),
  )
  if (!files.length) throw new Error(tr('There is no .safetensors file at this link. FramesUI only downloads that format, because the others can carry code.'))
  const near = link.version ? files.filter(f => f.version === link.version) : files.filter(f => f.version === files[0].version)
  if (!near.length) throw new Error(tr('That version has no .safetensors file, or it was removed.'))
  const wanted = near.filter(f => Object.entries(link.want).every(([k, v]) => f.meta[k]?.toLowerCase() === v.toLowerCase()))
  const chosen = (link.file && near.find(f => f.id === String(link.file))) || wanted.find(f => f.main) || wanted[0] || near.find(f => f.main) || near[0]
  // Muitas versões: a do link e as mais novas.
  const shown = [...files.filter(f => f.version === chosen.version), ...files.filter(f => f.version !== chosen.version)]
  const allowed = j.allowCommercialUse === undefined ? null : [j.allowCommercialUse].flat().map(String)
  return {
    site: 'Civitai',
    title: text(j.name),
    by: text(j.creator?.username),
    page: `${CIVITAI}/models/${model}?modelVersionId=${chosen.version}`,
    license: '',
    sells: allowed && allowed.some(x => /^(Image|Sell)$/i.test(x)),
    base: chosen.base ?? '',
    words: chosen.words ?? [],
    files: shown.slice(0, MAX_FILES).map(({ version: _v, main: _m, meta: _t, ...f }) => f),
    pick: chosen.id,
    more: Math.max(0, shown.length - MAX_FILES),
  }
}

/** O que há num link. @param {string} link @param {Opts} [opts] @returns {Promise<LinkInfo>} */
export const readLink = async (link, opts = {}) => {
  const at = parseLink(link)
  return at.site === 'huggingface' ? huggingFace(at, opts) : civit(at, opts)
}

const HEAD = 2 ** 20
const MAX_HEAD = 32 * 2 ** 20
/**
 * O cabeçalho de um .safetensors na internet, sem os pesos. locked: o site só entrega a quem entrou na conta; keys null: não deu
 * para ler (a pasta fica por conta da pessoa).
 * @param {string} url @param {AbortSignal} [signal] @returns {Promise<{ locked: boolean, keys: string[] | null }>}
 */
export async function peekFile(url, signal) {
  const stop = AbortSignal.timeout(TIMEOUT)
  const both = signal ? AbortSignal.any([signal, stop]) : stop
  /** @param {number} from @param {number} to */
  const part = async (from, to) => {
    const res = await fetch(url, { headers: { range: `bytes=${from}-${to}` }, signal: both })
    if (res.status !== 206) {
      await res.body?.cancel().catch(() => {}) // sem pedaços, viria o arquivo inteiro
      return { status: res.status, body: null }
    }
    return { status: 206, body: Buffer.from(await res.arrayBuffer()) }
  }
  try {
    const first = await part(0, HEAD - 1)
    if (first.status === 401 || first.status === 403) return { locked: true, keys: null }
    if (!first.body || first.body.length < 10) return { locked: false, keys: null }
    const len = Number(first.body.readBigUInt64LE(0))
    if (len < 2 || len > MAX_HEAD) return { locked: false, keys: null }
    let body = first.body.subarray(8, 8 + len)
    if (body.length < len) {
      const rest = await part(8 + body.length, 7 + len)
      if (!rest.body) return { locked: false, keys: null }
      body = Buffer.concat([body, rest.body])
    }
    return { locked: false, keys: Object.keys(JSON.parse(body.toString('utf8'))).filter(k => k !== '__metadata__') }
  } catch {
    signal?.throwIfAborted()
    return { locked: false, keys: null }
  }
}

/** Página de um dos dois sites, para o botão de abrir no navegador. @param {unknown} url */
export function isLinkPage(url) {
  try {
    const u = new URL(String(url))
    return u.protocol === 'https:' && LINK_HOSTS.includes(u.hostname) && !u.username && !u.password && !u.port
  } catch {
    return false
  }
}

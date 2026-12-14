// @ts-check
// Baixa arquivos de modelo para a pasta do motor: só de hosts permitidos, retomando de onde parou.
import { closeSync, createWriteStream, existsSync, mkdirSync, openSync, readSync, renameSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { tr } from '../i18n.mjs'

// Pastas de modelo que o motor conhece; nada fora delas é gravado.
export const MODEL_DIRS = new Set([
  'checkpoints', 'diffusion_models', 'unet', 'text_encoders', 'clip', 'clip_vision', 'vae', 'vae_approx', 'loras',
  'controlnet', 'upscale_models', 'latent_upscale_models', 'audio_encoders', 'model_patches', 'style_models', 'embeddings',
  'background_removal', 'geometry_estimation', 'detection', 'frame_interpolation', 'optical_flow',
])

export const ALLOWED_HOSTS = ['huggingface.co']

/**
 * @typedef {{ name: string, url: string, directory: string }} ModelFile
 * @typedef {{ received: number, total: number }} Progress
 */

/**
 * Confere um arquivo pedido: endereço https de host permitido, pasta conhecida e nome sem caminho.
 * @param {ModelFile} file @param {string[]} [hosts]
 */
export function checkModelFile(file, hosts = ALLOWED_HOSTS) {
  let url
  try {
    url = new URL(file.url)
  } catch {
    throw new Error(tr('Invalid address for {0}.', file.name))
  }
  const local = url.hostname === '127.0.0.1' && hosts.includes('127.0.0.1') // só nos testes
  if ((url.protocol !== 'https:' && !local) || !hosts.includes(url.hostname)) throw new Error(tr('Downloads from {0} are not allowed.', url.hostname))
  if (!MODEL_DIRS.has(file.directory)) throw new Error(tr('Unknown model folder: {0}.', file.directory))
  if (!file.name || file.name !== path.basename(file.name) || !/\.(safetensors|gguf|ckpt|pt|pth|bin)$/i.test(file.name)) throw new Error(tr('Invalid file name: {0}.', file.name))
  return url
}

/**
 * Confere se um .safetensors está inteiro: cabeçalho JSON válido e tamanho que bate com os dados que ele declara.
 * Outros formatos passam (sem formato conhecido para conferir).
 * @param {string} file
 */
export function checkSafetensors(file) {
  if (!file.toLowerCase().replace(/\.part$/, '').endsWith('.safetensors')) return
  const size = statSync(file).size
  const fd = openSync(file, 'r')
  try {
    const head = Buffer.alloc(8)
    if (readSync(fd, head, 0, 8, 0) < 8) throw new Error('vazio')
    const len = Number(head.readBigUInt64LE(0))
    if (len <= 1 || len > 100 * 2 ** 20 || 8 + len > size) throw new Error('cabeçalho')
    const json = Buffer.alloc(len)
    readSync(fd, json, 0, len, 8)
    const meta = JSON.parse(json.toString('utf8'))
    // O maior fim de dado declarado precisa caber no arquivo.
    let end = 0
    for (const [k, v] of Object.entries(meta)) if (k !== '__metadata__') end = Math.max(end, /** @type {any} */ (v).data_offsets?.[1] ?? 0)
    if (8 + len + end > size) throw new Error('dados')
  } catch {
    throw new Error(tr('The file {0} arrived corrupted.', path.basename(file)))
  } finally {
    closeSync(fd)
  }
}

/**
 * Baixa um arquivo para <models>/<pasta>/<nome>. Grava em ".part" e só renomeia no fim; se o ".part" existir,
 * continua do ponto em que parou (Range). Pode rodar de novo: arquivo completo não é baixado outra vez.
 * @param {ModelFile} file @param {string} modelsDir
 * @param {{ onProgress?: (p: Progress) => void, signal?: AbortSignal, hosts?: string[] }} [opts]
 * @returns {Promise<string>} caminho final
 */
export async function downloadModel(file, modelsDir, { onProgress = () => {}, signal, hosts } = {}) {
  const url = checkModelFile(file, hosts)
  const dir = path.join(modelsDir, file.directory)
  const dest = path.join(dir, file.name)
  if (existsSync(dest)) {
    const size = statSync(dest).size
    onProgress({ received: size, total: size })
    return dest
  }
  mkdirSync(dir, { recursive: true })
  const part = `${dest}.part`
  const have = existsSync(part) ? statSync(part).size : 0
  const res = await fetch(url, { headers: have ? { range: `bytes=${have}-` } : {}, signal, redirect: 'follow' })
  // 416: não há mais nada depois do que já está no .part (ele chegou inteiro, mas não foi renomeado).
  if (res.status === 416 && have) {
    await res.body?.cancel()
    return finish(part, dest)
  }
  if (!res.ok || !res.body) throw new Error(tr('The server answered {0} for {1}.', res.status, file.name))
  // 206: o servidor aceitou continuar; 200: mandou o arquivo inteiro de novo.
  const resumed = res.status === 206
  const start = resumed ? have : 0
  const total = start + Number(res.headers.get('content-length') ?? 0)
  let received = start
  onProgress({ received, total })
  const body = Readable.fromWeb(/** @type {any} */ (res.body))
  body.on('data', chunk => {
    received += chunk.length
    onProgress({ received, total })
  })
  await pipeline(body, createWriteStream(part, { flags: resumed ? 'a' : 'w' }), { signal })
  if (total && statSync(part).size !== total) throw new Error(tr('The download of {0} is incomplete. Try again to continue.', file.name))
  return finish(part, dest)
}

/** Confere o .part e o promove a arquivo final. @param {string} part @param {string} dest */
function finish(part, dest) {
  try {
    checkSafetensors(part)
  } catch (err) {
    rmSync(part, { force: true }) // corrompido: o próximo download começa do zero
    throw err
  }
  renameSync(part, dest)
  return dest
}

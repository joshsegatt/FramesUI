// @ts-check
// Modelos de outro programa no mesmo PC (Modelos > Modelos de outro programa): a pessoa escolhe a pasta dele e o motor passa a ler os
// modelos de lá, sem copiar nem apagar nada. O que foi escolhido fica num arquivo no formato que o motor lê (extra_model_paths.yaml),
// separado do que a pessoa pode ter escrito à mão, que continua valendo.
import { readdirSync, statSync } from 'node:fs'
import path from 'node:path'

/** Os dois arquivos: o escrito à mão, que o app nunca muda, e o das pastas escolhidas. @param {string} home */
export const otherModelFiles = home => [path.join(home, 'extra_model_paths.yaml'), path.join(home, 'data', 'frames-other-models.yaml')]

/** O nome sem maiúscula, traço nem espaço: "Stable-diffusion" e "StableDiffusion" são a mesma pasta. @param {string} name */
const plain = name => name.toLowerCase().replace(/[^a-z0-9]/g, '')
/** Como os outros programas chamam cada pasta do motor, além do nome dela. @type {Record<string, string[]>} */
const ALSO = {
  checkpoints: ['stablediffusion'],
  diffusion_models: ['unet'],
  loras: ['lora', 'lycoris'],
  text_encoders: ['textencoder', 'clip'],
  upscale_models: ['esrgan', 'realesrgan'],
}
const FOLDERS = ['checkpoints', 'diffusion_models', 'loras', 'text_encoders', 'vae', 'upscale_models', 'controlnet', 'model_patches', 'clip_vision', 'background_removal', 'geometry_estimation', 'detection', 'frame_interpolation', 'optical_flow', 'latent_upscale_models', 'embeddings']
const FOLDER_OF = new Map(FOLDERS.flatMap(f => [plain(f), ...(ALSO[f] ?? [])].map(n => /** @type {const} */ ([n, f]))))
const MODEL_FILE = /\.(safetensors|ckpt|pt2?|bin|pth|pkl|sft)$/i

/** Disco trancado ou rede fora do ar respondem com outros erros além de "não existe": para o app, a pasta não está lá. @param {string} dir */
const isFolder = dir => {
  try {
    return statSync(dir).isDirectory()
  } catch {
    return false
  }
}

/** As pastas de modelo que há numa pasta escolhida, seja a do programa, seja a de modelos dele. @param {string} root @returns {Record<string, string[]>} caminhos a partir de root */
export function foldersIn(root) {
  /** @type {Record<string, string[]>} */
  const found = {}
  for (const at of ['', 'models', 'ComfyUI', 'ComfyUI/models']) {
    /** @type {string[]} */
    let names = []
    try {
      names = readdirSync(path.join(root, at))
    } catch {
      continue
    }
    for (const name of names) {
      const folder = FOLDER_OF.get(plain(name))
      const dir = at ? `${at}/${name}` : name
      if (folder && isFolder(path.join(root, dir))) (found[folder] ??= []).push(dir)
    }
  }
  return found
}

/** Uma parte do arquivo por pasta escolhida. @param {string} yaml */
const parts = yaml => yaml.split(/^(?=\S)/m).filter(p => p.trim())
const BASE = /^ {2}base_path: '(.*)'$/m
/** @param {string} part */
const rootOf = part => (BASE.exec(part)?.[1] ?? '').replaceAll("''", "'")
/** @param {string} a @param {string} b */
const same = (a, b) => path.relative(a, b) === ''

/** As pastas escolhidas. @param {string} yaml */
export const rootsIn = yaml => parts(yaml).map(rootOf).filter(Boolean)
/** @param {string} yaml @param {string} root */
export const withoutRoot = (yaml, root) => parts(yaml).filter(p => !same(rootOf(p), root)).join('')
/** Escolher de novo a mesma pasta lê de novo o que há nela. @param {string} yaml @param {string} root @param {Record<string, string[]>} found */
export function withRoot(yaml, root, found) {
  const kept = withoutRoot(yaml, root)
  const used = parts(kept).map(p => Number(/^other_(\d+)/.exec(p)?.[1]) || 0)
  const lists = Object.entries(found).map(([folder, dirs]) => `  ${folder}: |\n${dirs.map(d => `    ${d}\n`).join('')}`)
  return `${kept}other_${Math.max(0, ...used) + 1}:\n  base_path: '${root.replaceAll("'", "''")}'\n${lists.join('')}`
}

/** Quantos modelos há numa pasta escolhida; null: a pasta não está mais lá (HD externo desligado). @param {string} root */
export function countModels(root) {
  if (!isFolder(root)) return null
  let n = 0
  for (const dir of Object.values(foldersIn(root)).flat()) {
    try {
      n += readdirSync(path.join(root, dir), { recursive: true }).filter(f => MODEL_FILE.test(String(f))).length
    } catch {
      // Pasta sem permissão de leitura: o motor também não a lê.
    }
  }
  return n
}

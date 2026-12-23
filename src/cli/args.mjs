// @ts-check
// FramesUI CLI, a parte pura: ler a linha de comando, o tamanho de uma imagem do disco e o atalho framesui.cmd. Testada em
// test/cli.test.mjs; quem fala com o app é src/cli/main.mjs. Texto em inglês, como o log e o protocolo.
import { parseArgs } from 'node:util'

/** Erro de uso: a CLI mostra a ajuda curta e sai com 2. */
export class UsageError extends Error {}

export const HELP = `Usage: framesui <command> [options]

Make images and videos with the FramesUI app on this computer. FramesUI opens if it is closed.

Commands:
  image "prompt"             Generate images (--model, --format, --count 1-4, --seed, --draft, --best, --negative, --image file, --lora)
  video "prompt"             Generate a video with the Video tab model (--image file, --seconds 2-5, --format, --seed)
  upscale <file>             Upscale an image 2x or 4x (--factor 2|4, --fast)
  cutout <file>              Remove the background (transparent PNG)
  edit <file> "change"       Edit an image by saying what to change
  history [text]             Find results, newest first (--limit, --favorites, --kind image|video|audio)
  models                     The image models and what is missing
  loras                      The LoRAs made for a model (--model)
  status                     Engine state, video memory, queue and free disk

<file> is an image on disk (PNG, JPG or WEBP) or the name of a FramesUI result.
Use - as the prompt to read it from standard input, for text that comes from elsewhere:
  Get-Content prompt.txt | framesui image -

--lora takes the name, or part of it, with an optional strength from 0 to 2, and can repeat:
  framesui image "a castle" --lora darkbrush:0.8 --lora grain

Options for every command:
  --out <folder>             Copy the results to this folder
  --json                     Print JSON, for scripts
  --help, --version

Downloads, deletions and setting changes are not done here: they ask the person in the FramesUI window.`

/** Opções que todo comando aceita. @type {Record<string, { type: 'string' | 'boolean', short?: string, multiple?: boolean }>} */
const COMMON = {
  out: { type: 'string' },
  json: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
}
/** @type {Record<string, { options: Record<string, { type: 'string' | 'boolean', short?: string, multiple?: boolean }>, min: number, max: number }>} */
const COMMANDS = {
  image: { options: { model: { type: 'string' }, format: { type: 'string' }, count: { type: 'string' }, seed: { type: 'string' }, draft: { type: 'boolean' }, best: { type: 'boolean' }, negative: { type: 'string' }, image: { type: 'string' }, lora: { type: 'string', multiple: true } }, min: 1, max: Infinity },
  video: { options: { image: { type: 'string' }, seconds: { type: 'string' }, format: { type: 'string' }, seed: { type: 'string' }, negative: { type: 'string' } }, min: 1, max: Infinity },
  upscale: { options: { factor: { type: 'string' }, fast: { type: 'boolean' } }, min: 1, max: 1 },
  cutout: { options: {}, min: 1, max: 1 },
  edit: { options: {}, min: 2, max: Infinity },
  history: { options: { limit: { type: 'string' }, favorites: { type: 'boolean' }, kind: { type: 'string' } }, min: 0, max: Infinity },
  models: { options: {}, min: 0, max: 0 },
  loras: { options: { model: { type: 'string' } }, min: 0, max: 0 },
  status: { options: {}, min: 0, max: 0 },
}
export const FORMATS = ['16:9', '1:1', '4:5', '9:16', '4:3']

/** Número inteiro dentro de um intervalo, ou erro de uso com o nome da opção. @param {string | undefined} text @param {string} name @param {number} min @param {number} max */
function whole(text, name, min, max) {
  if (text === undefined) return undefined
  const n = Number(text)
  if (!Number.isInteger(n) || n < min || n > max) throw new UsageError(`--${name} must be a whole number from ${min} to ${max}.`)
  return n
}

/** "nome:0.8" ou só "nome" (força 1). Só o que vem depois do último ":" e é número conta como força. @param {string} text */
function loraOf(text) {
  const m = /^(.+):([^:\\/]*)$/.exec(text)
  const strength = m ? (m[2].trim() ? Number(m[2]) : NaN) : 1
  if (!text.trim() || !(strength >= 0 && strength <= 2)) throw new UsageError('--lora must be a name, or name:strength with a strength from 0 to 2.')
  return { name: m ? m[1] : text, strength }
}

/**
 * A linha de comando (sem o executável e o script) vira o pedido: o comando, o texto e as opções conferidas.
 * @param {string[]} argv
 * @returns {{ command: 'help' | 'version' } | { command: string, words: string[], out?: string, json: boolean, options: Record<string, unknown> }}
 */
export function readCommand(argv) {
  const [first, ...rest] = argv
  if (!first || first === '--help' || first === '-h' || first === 'help') return { command: 'help' }
  if (first === '--version' || first === '-v') return { command: 'version' }
  const spec = Object.hasOwn(COMMANDS, first) ? COMMANDS[first] : null
  if (!spec) throw new UsageError(`Unknown command: ${first}`)
  let parsed
  try {
    parsed = parseArgs({ args: rest, options: { ...COMMON, ...spec.options }, allowPositionals: true, strict: true })
  } catch (err) {
    throw new UsageError(/** @type {Error} */ (err).message.replace(/\. To specify a positional.*$/s, '.'))
  }
  const v = /** @type {Record<string, any>} */ (parsed.values)
  if (v.help) return { command: 'help' }
  const words = parsed.positionals
  if (words.length < spec.min) throw new UsageError(first === 'edit' ? 'edit needs a file and what to change.' : `${first} needs ${spec.min === 1 && first !== 'image' && first !== 'video' ? 'a file' : 'a prompt'}.`)
  if (words.length > spec.max) throw new UsageError(`Too many arguments for ${first}: put the prompt in quotes.`)
  if (v.format !== undefined && !FORMATS.includes(v.format)) throw new UsageError(`--format must be one of ${FORMATS.join(', ')}.`)
  if (v.kind !== undefined && v.kind !== 'image' && v.kind !== 'video' && v.kind !== 'audio') throw new UsageError('--kind must be image, video or audio.')
  if (v.best && v.count !== undefined) throw new UsageError('--best picks the number of options by the card: use it without --count.')
  if (v.factor !== undefined && v.factor !== '2' && v.factor !== '4') throw new UsageError('--factor must be 2 or 4.')
  /** @type {Record<string, unknown>} */
  const options = {
    ...v,
    count: whole(v.count, 'count', 1, 4),
    seed: whole(v.seed, 'seed', 0, Number.MAX_SAFE_INTEGER),
    limit: whole(v.limit, 'limit', 1, 50),
    lora: v.lora?.map(loraOf),
    factor: v.factor === undefined ? undefined : Number(v.factor),
    seconds: v.seconds === undefined ? undefined : Number(v.seconds),
  }
  if (options.seconds !== undefined && !(Number(options.seconds) >= 2 && Number(options.seconds) <= 5)) throw new UsageError('--seconds must be from 2 to 5.')
  for (const key of ['out', 'json', 'help']) delete options[key]
  for (const key of Object.keys(options)) if (options[key] === undefined) delete options[key]
  return { command: first, words, out: v.out, json: !!v.json, options }
}

/**
 * Orientação do EXIF de um JPEG (o APP1 "Exif"): 1 a 8, ou 1 sem a marca. De 5 a 8 a foto aparece de pé, com largura e altura
 * trocadas, e é assim que a janela e o motor a leem.
 * @param {Buffer} b @param {number} start o começo do APP1, depois do tamanho @param {number} end
 */
function exifOrientation(b, start, end) {
  if (b.toString('ascii', start, start + 6) !== 'Exif\0\0') return 1
  const tiff = start + 6
  if (tiff + 8 > end) return 1
  const little = b.toString('ascii', tiff, tiff + 2) === 'II'
  const u16 = (/** @type {number} */ at) => (little ? b.readUInt16LE(at) : b.readUInt16BE(at))
  const u32 = (/** @type {number} */ at) => (little ? b.readUInt32LE(at) : b.readUInt32BE(at))
  const ifd = tiff + u32(tiff + 4)
  if (ifd + 2 > end) return 1
  const count = u16(ifd)
  for (let n = 0; n < count; n++) {
    const entry = ifd + 2 + n * 12
    if (entry + 12 > end) return 1
    if (u16(entry) === 0x0112) {
      const value = u16(entry + 8)
      return value >= 1 && value <= 8 ? value : 1
    }
  }
  return 1
}

/**
 * Largura e altura de um PNG, JPG ou WEBP, lidas do cabeçalho; null se não for nenhum deles. No JPEG, como a foto aparece
 * (a rotação do EXIF): é o tamanho que a janela e o motor usam.
 * @param {Uint8Array} bytes @returns {{ width: number, height: number } | null}
 */
export function imageSize(bytes) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length)
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    // JPEG: o primeiro quadro (SOF0 a SOF15, menos DHT, JPG e DAC) traz a altura e a largura.
    let i = 2
    let orientation = 1
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null
      const marker = b[i + 1]
      if (marker === 0xff) {
        i++
        continue
      }
      const length = b.readUInt16BE(i + 2)
      if (marker === 0xe1 && orientation === 1) orientation = exifOrientation(b, i + 4, Math.min(b.length, i + 2 + length))
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const [width, height] = [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]
        return orientation >= 5 ? { width: height, height: width } : { width, height }
      }
      i += 2 + length
    }
    return null
  }
  if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const kind = b.toString('ascii', 12, 16)
    if (kind === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) }
    if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
    if (kind === 'VP8L') {
      const bits = b.readUInt32LE(21)
      return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) }
    }
  }
  return null
}

/**
 * O comando framesui do Linux (~/.local/bin): o mesmo que o .cmd, num script do sh. Aspas simples protegem tudo; uma aspa simples
 * no caminho vira '\''.
 * @param {{ exe: string, script: string, dir: string, appPath?: string }} p
 */
export function shShim({ exe, script, dir, appPath }) {
  const q = (/** @type {string} */ s) => `'${s.replaceAll("'", "'\\''")}'`
  const env = [`ELECTRON_RUN_AS_NODE=1`, `FRAMES_MCP_DIR=${q(dir)}`, ...(appPath ? [`FRAMES_MCP_APP=${q(appPath)}`] : [])]
  return `#!/bin/sh\n${env.join(' ')} exec ${q(exe)} ${q(script)} "$@"\n`
}

/**
 * O framesui.cmd que Ajustes instala numa pasta do PATH: roda a CLI com o executável do FramesUI em modo Node. As pastas do
 * perfil entram como %LOCALAPPDATA%, %APPDATA% e %USERPROFILE% (o cmd lê o arquivo na página de código do console, e um nome
 * como "José" estragaria o caminho); se ainda sobrar letra fora do ASCII, o arquivo troca para UTF-8 e volta no fim. Um % de
 * verdade no caminho vira %% (o cmd leria como variável).
 * Limite de todo .cmd (o do npm também): quem chama pelo cmd com texto de fora entre aspas pode ter um & lido como outro
 * comando, porque o cmd separa a linha antes de o arquivo rodar. Por isso a CLI aceita o pedido pela entrada padrão ("-").
 * @param {{ exe: string, script: string, dir: string, appPath?: string, env: Record<string, string | undefined> }} p
 */
export function cmdShim({ exe, script, dir, appPath, env }) {
  const vars = ['LOCALAPPDATA', 'APPDATA', 'USERPROFILE'].filter(k => env[k])
  /** @param {string} p */
  const short = p => {
    for (const k of vars) {
      const base = /** @type {string} */ (env[k]).replace(/[\\/]+$/, '')
      if (p.toLowerCase() === base.toLowerCase() || p.toLowerCase().startsWith(`${base.toLowerCase()}\\`)) return `%${k}%${p.slice(base.length).replaceAll('%', '%%')}`
    }
    return p.replaceAll('%', '%%')
  }
  const lines = [
    'set "ELECTRON_RUN_AS_NODE=1"',
    `set "FRAMES_MCP_DIR=${short(dir)}"`,
    ...(appPath ? [`set "FRAMES_MCP_APP=${short(appPath)}"`] : []),
    `"${short(exe)}" "${short(script)}" %*`,
  ]
  // eslint-disable-next-line no-control-regex
  const ascii = lines.every(l => /^[\x00-\x7f]*$/.test(l))
  const body = ascii
    ? ['@echo off', 'setlocal', ...lines, 'exit /b %ERRORLEVEL%']
    : ['@echo off', 'for /f "tokens=2 delims=:." %%c in (\'chcp\') do set "FRAMES_CP=%%c"', 'chcp 65001 >nul', 'setlocal', ...lines, 'set "FRAMES_EXIT=%ERRORLEVEL%"', 'chcp %FRAMES_CP% >nul', 'exit /b %FRAMES_EXIT%']
  return `${body.join('\r\n')}\r\n`
}

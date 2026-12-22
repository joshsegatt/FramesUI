// @ts-check
// FramesUI CLI: o comando framesui no terminal. Usa o FramesUI aberto pelo mesmo caminho da ponte do MCP (src/mcp/connect.mjs: o
// pipe deste perfil e o token de Ajustes) e chama as mesmas ferramentas (tools/call), então a fila, os limites e o que pede o sim
// da pessoa na janela são os da janela e dos agentes. Roda com o executável do FramesUI em modo Node (o framesui.cmd que Ajustes
// instala) ou com o Node (npm run cli, com o app já aberto). Saída: 0 deu certo; 1 a ferramenta falhou; 2 uso errado; 3 sem
// ligação com o app.
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { text as readStdin } from 'node:stream/consumers'
import os from 'node:os'
import path from 'node:path'
import { connectApp } from '../mcp/connect.mjs'
import { readLines, writeLine } from '../mcp/link.mjs'
import { HELP, imageSize, readCommand, UsageError } from './args.mjs'

// Pasta de configurações do FramesUI: %APPDATA%\frames no Windows, ~/.config/frames no Linux (o padrão do Electron).
const dir = process.env.FRAMES_MCP_DIR || (process.env.APPDATA ? path.join(process.env.APPDATA, 'frames') : process.platform === 'win32' ? '' : path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'frames'))
const tty = process.stderr.isTTY
// FRAMES_TEST_PROGRESS: a prova (verify:cli) lê o andamento sem terminal, uma linha por passo.
const lines = !tty && !!process.env.FRAMES_TEST_PROGRESS
/** Uma linha de andamento no lugar da anterior (só no terminal; em arquivo ou pipe, nada). @param {string} text */
const status = text => (tty ? process.stderr.write(`\r\x1b[2K${text}`) : lines && process.stderr.write(`progress: ${text}\n`))
const clearStatus = () => tty && process.stderr.write('\r\x1b[2K')

class ToolError extends Error {}
class LinkError extends Error {}

/** @type {import('node:net').Socket | null} */
let socket = null
let nextId = 0
/** @type {Map<number, { resolve: (v: any) => void, reject: (e: Error) => void, progress?: (text: string) => void }>} */
const pending = new Map()

async function open() {
  try {
    socket = await connectApp({ dir, appPath: process.env.FRAMES_MCP_APP, note: text => process.stderr.write(`${text}\n`) })
  } catch (err) {
    throw new LinkError(/** @type {Error} */ (err).message)
  }
  readLines(
    socket,
    msg => {
      const m = /** @type {any} */ (msg)
      if (m?.method === 'notifications/progress') {
        for (const p of pending.values()) if (p.progress && m.params?.progressToken === tokenOf(p)) p.progress(String(m.params?.message ?? ''))
        return
      }
      const waiting = pending.get(m?.id)
      if (!waiting) return
      pending.delete(m.id)
      if (m.error) waiting.reject(new ToolError(String(m.error.message)))
      else waiting.resolve(m.result)
    },
    err => socket?.destroy(err),
  )
  socket.on('close', () => {
    for (const p of pending.values()) p.reject(new LinkError('FramesUI closed before answering.'))
    pending.clear()
  })
}
/** Marca de pedido que para com Ctrl+C (src/engine/mcp.mjs): agentes que desistem por tempo não perdem a geração. */
const CANCELABLE = 'framesui/cancelable'
/** O token de andamento de um pedido é o próprio id. @param {any} p */
const tokenOf = p => p.token

/**
 * Chama uma ferramenta e devolve o resultado lido (o texto JSON da resposta). Erro da ferramenta vira ToolError com a mensagem.
 * @param {string} name @param {Record<string, unknown>} args @param {boolean} [watch] mostrar o andamento
 */
async function call(name, args, watch = false) {
  if (!socket) await open()
  const id = ++nextId
  const entry = { resolve: /** @type {(v: any) => void} */ (() => {}), reject: /** @type {(e: Error) => void} */ (() => {}), progress: watch ? status : undefined, token: id }
  const result = await new Promise((resolve, reject) => {
    entry.resolve = resolve
    entry.reject = reject
    pending.set(id, entry)
    writeLine(/** @type {import('node:net').Socket} */ (socket), { jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args, ...(watch ? { _meta: { progressToken: id, [CANCELABLE]: true } } : {}) } })
  }).finally(clearStatus)
  const text = /** @type {any} */ (result)?.content?.find((/** @type {any} */ c) => c.type === 'text')?.text ?? ''
  if (/** @type {any} */ (result)?.isError) throw new ToolError(text || 'FramesUI could not do that.')
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

// Ctrl+C: o app para a geração deste pedido (notifications/cancelled) antes de a CLI sair, com 130 e sem outra mensagem.
let canceling = false
process.on('SIGINT', () => {
  canceling = true
  clearStatus()
  if (socket && !socket.destroyed) for (const id of pending.keys()) writeLine(socket, { jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: id, reason: 'Canceled in the terminal.' } })
  process.stderr.write('Canceled.\n')
  setTimeout(() => process.exit(130), 200)
})

/**
 * A imagem de entrada: arquivo do disco (bytes em base64, com nome e tamanho) ou o nome de um resultado do FramesUI.
 * @param {string} source @returns {Record<string, unknown>}
 */
function sourceOf(source) {
  if (!existsSync(source)) {
    if (/[\\/]/.test(source)) throw new UsageError(`File not found: ${source}`)
    return { file: source }
  }
  const bytes = readFileSync(source)
  const size = imageSize(bytes)
  if (!size) throw new UsageError(`Use a PNG, JPG or WEBP image: ${source}`)
  return { image: bytes.toString('base64'), name: path.basename(source), ...size }
}

/** Só os bytes, para imagem de entrada de gerar (o app lê o tamanho). @param {string} file */
function bytesOf(file) {
  if (!existsSync(file)) throw new UsageError(`File not found: ${file}`)
  const bytes = readFileSync(file)
  if (!imageSize(bytes)) throw new UsageError(`Use a PNG, JPG or WEBP image: ${file}`)
  return bytes.toString('base64')
}

/**
 * O modelo de imagem: o pedido por --model (nome ou parte do título) ou o primeiro instalado da lista do app.
 * @param {string | undefined} wanted
 */
async function pickModel(wanted) {
  const list = /** @type {{ name: string, title: string, missing: number }[]} */ (await call('image_models', {}))
  const ready = list.filter(m => !m.missing)
  if (!wanted) {
    if (!ready.length) throw new ToolError('No image model is installed yet. Download one in FramesUI (Home or the Image tab).')
    return ready[0]
  }
  const w = wanted.toLowerCase()
  const found = list.find(m => m.name.toLowerCase() === w) ?? list.find(m => m.title.toLowerCase().includes(w) || m.name.toLowerCase().includes(w))
  if (!found) throw new UsageError(`No image model matches "${wanted}". See: framesui models`)
  if (found.missing) throw new ToolError(`${found.title} is not installed yet: download it in FramesUI first.`)
  return found
}

/**
 * As LoRAs pedidas, pelo nome do arquivo ou parte dele. As feitas para o modelo vêm antes; avisa quando a achada é de outro.
 * @param {{ name: string, strength: number }[]} wanted @param {string} template
 */
async function pickLoras(wanted, template) {
  const { supported, max, loras } = /** @type {any} */ (await call('loras_list', { template }))
  if (!supported) throw new UsageError('This model does not take LoRAs.')
  if (wanted.length > max) throw new UsageError(`Up to ${max} LoRAs at a time.`)
  const list = /** @type {{ name: string, fits: string }[]} */ ([...loras].sort((a, b) => Number(b.fits === 'fits') - Number(a.fits === 'fits')))
  return wanted.map(({ name, strength }) => {
    const w = name.toLowerCase()
    const found = list.find(l => l.name.toLowerCase() === w) ?? list.find(l => l.name.toLowerCase().includes(w))
    if (!found) throw new UsageError(`No LoRA matches "${name}". See: framesui loras`)
    if (found.fits === 'other') process.stderr.write(`${found.name} was made for another model: it will probably change nothing.\n`)
    return { name: found.name, strength }
  })
}

/**
 * Entradas do histórico com o arquivo: copia para --out (se pedido) e devolve o que mostrar.
 * @param {any} result @param {string | undefined} out
 */
function finish(result, out) {
  const entries = /** @type {any[]} */ ([result].flat().filter(e => e && typeof e === 'object' && e.file))
  if (out) {
    mkdirSync(out, { recursive: true })
    for (const e of entries) {
      const to = path.join(out, path.basename(e.file))
      copyFileSync(e.path, to)
      e.copy = path.resolve(to)
    }
  }
  return entries
}

/** Linha de um resultado no terminal. @param {any} e */
const line = e => `${e.copy ?? e.path}  ${[e.model, e.width && e.height ? `${e.width}x${e.height}` : '', e.seed ? `seed ${e.seed}` : '', e.seconds ? `${e.seconds}s` : ''].filter(Boolean).join(' · ')}`

/** @param {string[]} argv */
async function main(argv) {
  const cmd = readCommand(argv)
  if (cmd.command === 'help') return void process.stdout.write(`${HELP}\n`)
  if (cmd.command === 'version') {
    // A versão do pacote, sem abrir o app; no app instalado, o package.json fica dentro do app.asar (o modo Node do executável lê).
    for (const file of [path.join(import.meta.dirname, '..', '..', 'package.json'), path.join(import.meta.dirname, '..', '..', 'package.json').replace(`app.asar.unpacked${path.sep}`, `app.asar${path.sep}`)]) {
      try {
        return void process.stdout.write(`FramesUI ${JSON.parse(readFileSync(file, 'utf8')).version}\n`)
      } catch {
        // o seguinte
      }
    }
    if (!socket) await open()
    const id = ++nextId
    const info = await new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      writeLine(/** @type {any} */ (socket), { jsonrpc: '2.0', id, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'framesui-cli', version: '1' } } })
    })
    return void process.stdout.write(`FramesUI ${/** @type {any} */ (info)?.serverInfo?.version ?? ''}\n`)
  }
  const { command, words, out, json, options: o } = /** @type {Exclude<ReturnType<typeof readCommand>, { command: 'help' | 'version' }>} */ (cmd)
  // "-" no lugar do texto: o pedido vem da entrada padrão (texto de fora nunca passa pela linha do cmd, que leria um & como outro comando).
  const slot = command === 'edit' ? 1 : 0
  if ((command === 'image' || command === 'video' || command === 'edit') && words[slot] === '-' && words.length === slot + 1) {
    words[slot] = (await readStdin(process.stdin)).trim()
    if (!words[slot]) throw new UsageError('The prompt from standard input is empty.')
  }
  /** @param {unknown} value @param {(v: any) => string} text */
  const print = (value, text) => process.stdout.write(`${json ? JSON.stringify(value, null, 2) : text(value)}\n`)
  /** @param {any} result */
  const results = result => print(finish(result, out), list => list.map(line).join('\n'))

  if (command === 'image') {
    const model = await pickModel(/** @type {string | undefined} */ (o.model))
    if (!json) process.stderr.write(`${model.title}\n`)
    const loras = o.lora ? await pickLoras(/** @type {{ name: string, strength: number }[]} */ (o.lora), model.name) : []
    return results(
      await call(
        'image_generate',
        {
          prompt: words.join(' '),
          template: model.name,
          ...(o.format ? { format: o.format } : {}),
          ...(o.count ? { batch: o.count } : {}),
          ...(o.seed !== undefined ? { seed: o.seed } : {}),
          ...(o.draft ? { quality: 'draft' } : {}),
          ...(o.best ? { best: true } : {}),
          ...(loras.length ? { loras } : {}),
          ...(o.negative ? { negative: o.negative } : {}),
          ...(o.image ? { image: bytesOf(String(o.image)) } : {}),
        },
        true,
      ),
    )
  }
  if (command === 'video')
    return results(
      await call(
        'video_generate',
        {
          prompt: words.join(' '),
          ...(o.format ? { format: o.format } : {}),
          ...(o.seconds ? { seconds: o.seconds } : {}),
          ...(o.seed !== undefined ? { seed: o.seed } : {}),
          ...(o.negative ? { negative: o.negative } : {}),
          ...(o.image ? { image: bytesOf(String(o.image)) } : {}),
        },
        true,
      ),
    )
  if (command === 'upscale') return results(await call('tools_upscale', { ...sourceOf(words[0]), ...(o.factor ? { factor: o.factor } : {}), ...(o.fast ? { engine: 'gan' } : {}) }, true))
  if (command === 'cutout') return results(await call('tools_cutout', sourceOf(words[0]), true))
  if (command === 'edit') return results(await call('tools_edit', { ...sourceOf(words[0]), text: words.slice(1).join(' ') }, true))
  if (command === 'history') {
    const found = await call('history_search', {
      ...(words.length ? { query: words.join(' ') } : {}),
      ...(o.limit ? { limit: o.limit } : {}),
      ...(o.favorites ? { favorites: true } : {}),
      ...(o.kind ? { kind: o.kind } : {}),
    })
    finish(found.entries, out)
    return print(found, f => (f.entries.length ? `${f.entries.map(line).join('\n')}\n${f.entries.length} of ${f.total}` : 'Nothing found.'))
  }
  if (command === 'models')
    return print(await call('image_models', {}), list => list.map((/** @type {any} */ m) => `${m.missing ? '  ' : '* '}${m.title}  (${m.name})${m.missing ? `  ${m.missing} file(s) to download` : ''}`).join('\n'))
  if (command === 'loras') {
    const model = await pickModel(/** @type {string | undefined} */ (o.model))
    const found = /** @type {any} */ (await call('loras_list', { template: model.name }))
    const note = /** @type {Record<string, string>} */ ({ fits: '* ', unknown: '? ', other: '  ' })
    return print(found, f => `${model.title}\n${!f.supported ? 'This model does not take LoRAs.' : f.loras.map((/** @type {any} */ l) => `${note[l.fits]}${l.name}${l.trigger ? `  (${l.trigger})` : ''}`).join('\n') || 'No LoRA on this computer.'}`)
  }
  if (command === 'status')
    return print(await call('engine_status', {}), s => `Engine: ${s.engine}  Video memory in use: ${Number(s.vramUsedGb).toFixed(1)} GB  Queue: ${s.queue}  Free disk: ${s.diskFreeGb} GB (${s.disk})`)
}

/**
 * Sai depois que a saída terminou de ser escrita: no terminal do Windows (e em pipe no Linux e no Mac) a escrita é assíncrona, e
 * process.exit logo depois de um write grande cortava a resposta com o código 0 (um --json de 500 KB chegava pela metade).
 * Escrita vazia: o aviso dela só vem depois de tudo o que foi escrito antes.
 * @param {number} code
 */
function exitWhenWritten(code) {
  let left = 2
  const done = () => void (--left === 0 && process.exit(code))
  process.stdout.write('', done)
  process.stderr.write('', done)
}

main(process.argv.slice(2)).then(
  () => {
    socket?.end()
    exitWhenWritten(0)
  },
  err => {
    if (canceling) return
    clearStatus()
    const code = err instanceof UsageError ? 2 : err instanceof LinkError ? 3 : 1
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n${code === 2 ? 'See: framesui --help\n' : ''}`)
    exitWhenWritten(code)
  },
)

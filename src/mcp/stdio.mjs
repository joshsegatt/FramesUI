// @ts-check
// Ponte do FramesUI MCP: o agente (Claude Code, Claude Desktop, Cursor…) abre este arquivo com o próprio executável do FramesUI
// em modo Node (ELECTRON_RUN_AS_NODE=1) e fala MCP pelo stdin/stdout. A ponte só repassa as linhas ao FramesUI aberto, pelo pipe
// de src/mcp/link.mjs, depois de provar o token; quem responde é o servidor dentro do app (src/engine/mcp.mjs).
// FramesUI fechado: a ponte abre o app e espera. MCP desligado em Ajustes (sem token): responde dizendo como ligar.
// Ambiente (o trecho pronto em Ajustes já traz): FRAMES_MCP_DIR, a pasta de configurações do FramesUI; FRAMES_MCP_APP, só rodando
// do código, a pasta do app.
import { connectApp } from './connect.mjs'
import { readLines, writeLine } from './link.mjs'

const dir = process.env.FRAMES_MCP_DIR ?? ''
const WAIT_MS = Number(process.env.FRAMES_MCP_WAIT_MS) || 120_000 // o app abrindo pela primeira vez pode levar um tempo

/** @param {unknown} msg */
const out = msg => process.stdout.write(`${JSON.stringify(msg)}\n`)
/** @param {string} text */
const note = text => process.stderr.write(`[framesui-mcp] ${text}\n`)

/** Pedidos enviados ao app que ainda não voltaram: se o app fechar, cada um recebe um erro. @type {Set<unknown>} */
const waiting = new Set()
/** @type {import('node:net').Socket | null} */
let link = null
/** @type {Promise<import('node:net').Socket> | null} */
let linking = null
/** @type {unknown[]} */
const queue = []

/** Liga ao app (abrindo-o se preciso), prova o token e repassa ao agente o que o app responde. */
async function connect() {
  const socket = await connectApp({ dir, appPath: process.env.FRAMES_MCP_APP, waitMs: WAIT_MS, note })
  readLines(
    socket,
    msg => {
      const id = /** @type {{ id?: unknown }} */ (msg)?.id
      waiting.delete(id)
      out(msg)
    },
    err => {
      note(err.message)
      socket.destroy()
    },
  )
  socket.on('close', () => {
    if (link === socket) link = null
    for (const id of waiting)
      out({
        jsonrpc: '2.0',
        id,
        error: { code: -32000, message: 'FramesUI closed before answering.' },
      })
    waiting.clear()
  })
  return socket
}

/**
 * Sem o app ligado, a ponte ainda responde o começo da conversa (o agente mostra o motivo em vez de "falhou ao ligar").
 * @param {any} msg @param {string} reason
 */
function answerAlone(msg, reason) {
  if (msg?.id === undefined) return
  if (msg.method === 'initialize')
    return out({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: msg.params?.protocolVersion ?? '2025-06-18',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'framesui', title: 'FramesUI', version: '0' },
        instructions: reason,
      },
    })
  if (msg.method === 'tools/list') return out({ jsonrpc: '2.0', id: msg.id, result: { tools: [] } })
  if (msg.method === 'ping') return out({ jsonrpc: '2.0', id: msg.id, result: {} })
  out({ jsonrpc: '2.0', id: msg.id, error: { code: -32000, message: reason } })
}

async function flush() {
  if (!link) {
    linking ??= connect().finally(() => (linking = null))
    try {
      link = await linking
    } catch (err) {
      const reason = /** @type {Error} */ (err).message
      note(reason)
      for (const msg of queue.splice(0)) answerAlone(msg, reason)
      return
    }
  }
  for (const msg of queue.splice(0)) {
    const id = /** @type {{ id?: unknown }} */ (msg)?.id
    if (id !== undefined) waiting.add(id)
    writeLine(link, msg)
  }
}

let input = ''
// Caractere de vários bytes partido entre dois pedaços: o decodificador junta as metades.
process.stdin.setEncoding('utf8')
process.stdin.on('data', chunk => {
  input += chunk
  let end
  while ((end = input.indexOf('\n')) >= 0) {
    const line = input.slice(0, end).trim()
    input = input.slice(end + 1)
    if (!line) continue
    try {
      queue.push(JSON.parse(line))
    } catch {
      out({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error.' },
      })
    }
  }
  void flush()
})
process.stdin.on('end', () => {
  link?.end()
  process.exit(0)
})

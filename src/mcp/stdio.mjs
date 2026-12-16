// @ts-check
// Ponte do FramesUI MCP: o agente (Claude Code, Claude Desktop, Cursor…) abre este arquivo com o próprio executável do FramesUI
// em modo Node (ELECTRON_RUN_AS_NODE=1) e fala MCP pelo stdin/stdout. A ponte só repassa as linhas ao FramesUI aberto, pelo pipe
// de src/mcp/link.mjs, depois de provar o token; quem responde é o servidor dentro do app (src/engine/mcp.mjs).
// FramesUI fechado: a ponte abre o app e espera. MCP desligado em Ajustes (sem token): responde dizendo como ligar.
// Ambiente (o trecho pronto em Ajustes já traz): FRAMES_MCP_DIR, a pasta de configurações do FramesUI; FRAMES_MCP_APP, só rodando
// do código, a pasta do app.
import { spawn } from 'node:child_process'
import net from 'node:net'
import { openLink, pipeName, readLines, readToken, writeLine } from './link.mjs'

const dir = process.env.FRAMES_MCP_DIR ?? ''
const WAIT_MS = Number(process.env.FRAMES_MCP_WAIT_MS) || 120_000 // o app abrindo pela primeira vez pode levar um tempo
const OFF = 'FramesUI MCP is off. Turn on "Outside agents (MCP)" in FramesUI Settings, then restart this connection.'

/** @param {unknown} msg */
const out = msg => process.stdout.write(`${JSON.stringify(msg)}\n`)
/** @param {string} text */
const note = text => process.stderr.write(`[framesui-mcp] ${text}\n`)

/** Pedidos enviados ao app que ainda não voltaram: se o app fechar, cada um recebe um erro. @type {Set<unknown>} */
const waiting = new Set()
/** @type {net.Socket | null} */
let link = null
/** @type {Promise<net.Socket> | null} */
let linking = null
/** @type {unknown[]} */
const queue = []

/** @param {string} name */
const tryConnect = name =>
  /** @type {Promise<net.Socket>} */ (
    new Promise((resolve, reject) => {
      const socket = net.connect(name)
      socket.once('connect', () => resolve(socket))
      socket.once('error', reject)
    })
  )

/** Abre o FramesUI (sem o modo Node) e solta: ele segue aberto depois que o agente sair. */
function launchApp() {
  // O mesmo perfil: a pasta de configurações é a do token (e a trava de um FramesUI só vale por perfil).
  const args = [...(process.env.FRAMES_MCP_APP ? [process.env.FRAMES_MCP_APP] : []), `--user-data-dir=${dir}`]
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  delete env.FRAMES_MCP_DIR
  delete env.FRAMES_MCP_APP
  note('FramesUI is not open: opening it.')
  spawn(process.execPath, args, { detached: true, stdio: 'ignore', env }).unref()
}

/** Liga ao app (abrindo-o se preciso) e prova o token. */
async function connect() {
  if (!dir) throw new Error('FRAMES_MCP_DIR is not set: copy the setup from FramesUI Settings.')
  const token = readToken(dir)
  if (!token) throw new Error(OFF)
  const name = pipeName(dir)
  let socket
  try {
    socket = await tryConnect(name)
  } catch {
    launchApp()
    const until = Date.now() + WAIT_MS
    while (!socket) {
      if (Date.now() > until) throw new Error('FramesUI did not open in time. Open it and try again.')
      await new Promise(r => setTimeout(r, 500))
      socket = await tryConnect(name).catch(() => null)
    }
  }
  await openLink(socket, token)
  socket.on('error', () => {})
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

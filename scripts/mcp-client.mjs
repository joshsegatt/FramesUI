import { spawn } from 'node:child_process'

/** Cliente MCP mínimo por stdio, como um agente. */
export function client(command, args, env) {
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...env } })
  let buffer = ''
  let stderr = ''
  let id = 0
  const pending = new Map()
  /** O que chega sem ser resposta: o andamento. @type {any[]} */
  const notes = []
  child.stdout.on('data', chunk => {
    buffer += chunk
    let end
    while ((end = buffer.indexOf('\n')) >= 0) {
      const msg = JSON.parse(buffer.slice(0, end))
      buffer = buffer.slice(end + 1)
      if (msg.method) notes.push(msg)
      pending.get(msg.id)?.(msg)
      pending.delete(msg.id)
    }
  })
  child.stderr.on('data', d => (stderr += d))
  /** @param {string} method @param {unknown} [params] @param {number} [seconds] */
  const ask = (method, params, seconds = 60) =>
    new Promise((resolve, reject) => {
      const n = ++id
      const timer = setTimeout(() => reject(new Error(`Sem resposta a ${method} em ${seconds}s. stderr: ${stderr}`)), seconds * 1000)
      pending.set(n, msg => {
        clearTimeout(timer)
        resolve(msg)
      })
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, ...(params ? { params } : {}) })}\n`)
    })
  /** @param {string} name @param {unknown} args @param {number} [seconds] */
  const tool = async (name, args = {}, seconds) => {
    const reply = await ask('tools/call', { name, arguments: args }, seconds)
    if (reply.error) throw new Error(`${name}: ${reply.error.message}`)
    return reply.result
  }
  return { ask, tool, notes, notify: (method) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method })}\n`), close: () => child.stdin.end(), child }
}

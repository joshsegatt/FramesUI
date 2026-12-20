import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { acceptLink, dropToken, MAX_LINE, newToken, openLink, pipeName, readLines, readToken, writeLine } from '../src/mcp/link.mjs'

const dir = mkdtempSync(path.join(tmpdir(), 'frames-link-'))
after(() => rmSync(dir, { recursive: true, force: true }))
let n = 0
const freshPipe = () => `${pipeName(dir)}-test-${process.pid}-${n++}`

/** Servidor de teste: fecha tudo no fim (pipe aberto segura o teste). */
async function listen(onSocket) {
  const name = freshPipe()
  const sockets = new Set()
  const server = net.createServer(socket => {
    sockets.add(socket)
    socket.on('error', () => {})
    onSocket(socket)
  })
  await new Promise(resolve => server.listen(name, resolve))
  const close = () => {
    for (const s of sockets) s.destroy()
    return new Promise(resolve => server.close(resolve))
  }
  return { name, close }
}
/** Servidor que aceita com este token; first: o resultado da primeira ligação. */
async function serve(token) {
  /** @type {(v: string) => void} */
  let settle = () => {}
  const first = new Promise(resolve => (settle = resolve))
  const srv = await listen(socket =>
    acceptLink(socket, token).then(
      () => {
        readLines(
          socket,
          msg => writeLine(socket, { echo: msg }),
          () => socket.destroy(),
        )
        settle('ok')
      },
      err => settle(err.message),
    ),
  )
  return { ...srv, first }
}
/** @param {string} name */
const connect = name =>
  new Promise((resolve, reject) => {
    const s = net.connect(name, () => resolve(s))
    s.once('error', reject)
    after(() => s.destroy())
  })

test('token: novo, lido de volta, e apagado ao desligar', () => {
  const token = newToken(dir)
  assert.match(token, /^[0-9a-f]{64}$/)
  assert.equal(readToken(dir), token)
  assert.ok(statSync(path.join(dir, 'mcp-token')).isFile())
  dropToken(dir)
  assert.equal(readToken(dir), null)
})

test('nome do pipe: por perfil, sem a pasta no nome', () => {
  const a = pipeName('C:\\Users\\ana\\AppData\\Roaming\\frames', 'win32')
  assert.match(a, /^\\\\\.\\pipe\\framesui-mcp-[0-9a-f]{16}$/)
  assert.equal(a, pipeName('c:\\users\\ana\\appdata\\roaming\\frames', 'win32'))
  assert.notEqual(a, pipeName('C:\\Users\\bia\\AppData\\Roaming\\frames', 'win32'))
  assert.ok(!a.includes('ana'))
})

test('mesmo token: liga e as mensagens passam depois do aperto de mão', async () => {
  const token = newToken(dir)
  const srv = await serve(token)
  const socket = await connect(srv.name)
  await openLink(socket, token)
  const reply = await new Promise(resolve => {
    readLines(socket, resolve, () => {})
    writeLine(socket, { jsonrpc: '2.0', id: 1, method: 'ping' })
  })
  assert.deepEqual(reply, { echo: { jsonrpc: '2.0', id: 1, method: 'ping' } })
  assert.equal(await srv.first, 'ok')
  socket.destroy()
  await srv.close()
})

test('ponte com token errado: o FramesUI fecha e ela não passa', async () => {
  const srv = await serve(newToken(dir))
  const socket = await connect(srv.name)
  // A ponte já percebe que o outro lado não conhece o token dela.
  await assert.rejects(openLink(socket, 'f'.repeat(64)), /not this FramesUI/)
  await srv.close()
})

test('cliente que não segue o protocolo: recusado, sem resposta com prova', async () => {
  const srv = await serve(newToken(dir))
  const socket = await connect(srv.name)
  const got = []
  socket.on('data', d => got.push(String(d)))
  writeLine(socket, { jsonrpc: '2.0', id: 1, method: 'tools/list' })
  assert.equal(await srv.first, 'Unknown client.')
  assert.deepEqual(got, [])
  await srv.close()
})

test('cliente que manda prova errada: recusado', async () => {
  const token = newToken(dir)
  const srv = await serve(token)
  const socket = await connect(srv.name)
  await new Promise(resolve => {
    readLines(
      socket,
      () => resolve(),
      () => {},
    )
    writeLine(socket, { hello: 'framesui-mcp/1', nonce: 'a'.repeat(64) })
  })
  writeLine(socket, { proof: 'b'.repeat(64) })
  assert.equal(await srv.first, 'Wrong token.')
  await srv.close()
})

test('FramesUI falso (abriu o pipe antes, sem o token): a ponte recusa e não entrega prova', async () => {
  const token = newToken(dir)
  const sent = []
  const fake = await listen(socket => {
    readLines(
      socket,
      msg => {
        sent.push(msg)
        if (sent.length === 1) writeLine(socket, { nonce: 'c'.repeat(64), proof: 'd'.repeat(64) })
      },
      () => {},
    )
  })
  const socket = await connect(fake.name)
  await assert.rejects(openLink(socket, token), /not this FramesUI/)
  await new Promise(r => setTimeout(r, 100))
  assert.equal(sent.length, 1, 'a ponte não deveria mandar a prova dela a quem não provou primeiro')
  assert.ok(!JSON.stringify(sent).includes(token))
  await fake.close()
})

test('mensagem enorme sem fim de linha: a leitura para', async () => {
  let error = ''
  const srv = await listen(socket =>
    readLines(
      socket,
      () => {},
      err => (error = err.message),
    ),
  )
  const socket = await connect(srv.name)
  const chunk = 'x'.repeat(2 ** 20)
  for (let i = 0; i <= MAX_LINE / chunk.length; i++) socket.write(chunk)
  for (let i = 0; i < 100 && !error; i++) await new Promise(r => setTimeout(r, 50))
  assert.equal(error, 'Message too large.')
  socket.destroy()
  await srv.close()
})

test('caractere de vários bytes partido entre dois pedaços: chega inteiro', async () => {
  /** @type {unknown[]} */
  const got = []
  const srv = await listen(socket => readLines(socket, msg => got.push(msg), () => {}))
  const socket = await connect(srv.name)
  socket.setNoDelay(true)
  const bytes = Buffer.from('{"prompt":"café 日本"}\n')
  const cut = bytes.indexOf(Buffer.from('é')) + 1 // no meio do é
  socket.write(bytes.subarray(0, cut))
  await new Promise(r => setTimeout(r, 100))
  socket.write(bytes.subarray(cut))
  for (let i = 0; i < 40 && !got.length; i++) await new Promise(r => setTimeout(r, 25))
  assert.deepEqual(got, [{ prompt: 'café 日本' }])
  socket.destroy()
  await srv.close()
})
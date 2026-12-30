import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import test from 'node:test'
import { runGraph } from '../src/engine/client.mjs'

// Motor simulado: HTTP (/prompt, /history, /view) e WebSocket mínimo (só texto, do servidor para o cliente).
function fakeEngine({ onPrompt, history, capture = () => {}, gone = false }) {
  const sockets = new Set()
  const sendAll = obj => {
    const data = Buffer.from(JSON.stringify(obj))
    const head = data.length < 126 ? Buffer.from([0x81, data.length]) : Buffer.from([0x81, 126, data.length >> 8, data.length & 255])
    for (const s of sockets) s.write(Buffer.concat([head, data]))
  }
  const srv = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x')
    if (req.method === 'POST' && url.pathname === '/prompt') {
      let raw = ''
      for await (const chunk of req) raw += chunk
      capture(JSON.parse(raw))
      const id = await onPrompt({ sendAll, sockets })
      if (typeof id === 'object') return res.writeHead(id.status).end(id.body) // resposta crua (erro interno)
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ prompt_id: id }))
    }
    if (url.pathname.startsWith('/history/')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify(history(url.pathname.slice(9))))
    }
    if (url.pathname.startsWith('/api/jobs/')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end('{}')
    }
    if (url.pathname === '/view') {
      if (gone) return res.writeHead(404).end('404: Not Found')
      res.writeHead(200)
      return res.end(Buffer.from('png'))
    }
    res.writeHead(404).end()
  })
  srv.on('upgrade', (req, socket) => {
    const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`)
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', () => {})
  })
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok({ srv, url: `http://127.0.0.1:${srv.address().port}`, sockets })))
}

const done = id => ({ [id]: { status: { status_str: 'success', completed: true }, outputs: { 9: { images: [{ filename: 'a.png', subfolder: '', type: 'output' }] } } } })
const sleep = ms => new Promise(r => setTimeout(r, ms))
const within = (p, ms) => Promise.race([p, sleep(ms).then(() => Promise.reject(new Error(`travou: não terminou em ${ms} ms`)))])

test('fim avisado antes da resposta do pedido não trava (motor reaproveitou o resultado)', async () => {
  const eng = await fakeEngine({
    onPrompt: async ({ sendAll }) => {
      sendAll({ type: 'execution_success', data: { prompt_id: 'p1' } })
      await sleep(50)
      return 'p1'
    },
    history: done,
  })
  try {
    let queued
    const out = await within(runGraph(eng.url, {}, undefined, undefined, undefined, id => (queued = id)), 3000)
    assert.equal(out[0].filename, 'a.png')
    assert.equal(queued, 'p1', 'informa o id do trabalho assim que o motor aceita')
  } finally {
    for (const s of eng.sockets) s.destroy()
    eng.srv.closeAllConnections()
    eng.srv.close()
  }
})

test('pedido aceito com um nó recusado: o resto roda e quem pediu fica sabendo qual', async () => {
  const answer = { prompt_id: 'p2', node_errors: { 7: { errors: [{ message: 'Bad file', details: 'file' }] } } }
  const eng = await fakeEngine({
    onPrompt: async ({ sendAll }) => {
      setTimeout(() => sendAll({ type: 'execution_success', data: { prompt_id: 'p2' } }), 30)
      return { status: 200, body: JSON.stringify(answer) }
    },
    history: done,
  })
  try {
    let refused
    const out = await within(runGraph(eng.url, {}, undefined, undefined, undefined, undefined, { onRefused: n => (refused = n) }), 3000)
    assert.equal(out[0].filename, 'a.png')
    assert.deepEqual(refused, { 7: 'Bad file: file' })
  } finally {
    for (const s of eng.sockets) s.destroy()
    eng.srv.closeAllConnections()
    eng.srv.close()
  }
})

test('saídas: só imagens por padrão; áudio e 3D só para quem pede, e texto nunca vira arquivo', async () => {
  const outputs = {
    9: { images: [{ filename: 'a.png', subfolder: '', type: 'output' }] },
    10: { audio: [{ filename: 'som.flac', subfolder: 'audio', type: 'output' }] },
    11: { '3d': [{ filename: 'peça.glb', subfolder: '3d', type: 'output' }] },
    12: { text: ['um texto'] },
  }
  const eng = await fakeEngine({
    onPrompt: async ({ sendAll }) => {
      setTimeout(() => sendAll({ type: 'execution_success', data: { prompt_id: 'p1' } }), 20)
      return 'p1'
    },
    history: id => ({ [id]: { status: { status_str: 'success', completed: true }, outputs } }),
  })
  try {
    const plain = await within(runGraph(eng.url, {}), 3000)
    assert.deepEqual(plain.map(f => [f.filename, f.kind]), [['a.png', 'images']])
    const all = await within(runGraph(eng.url, {}, undefined, undefined, undefined, undefined, { kinds: ['images', 'audio', '3d', 'text'] }), 3000)
    assert.deepEqual(all.map(f => [f.node, f.filename, f.kind, f.subfolder]), [['9', 'a.png', 'images', ''], ['10', 'som.flac', 'audio', 'audio'], ['11', 'peça.glb', '3d', '3d']])
  } finally {
    for (const s of eng.sockets) s.destroy()
    eng.srv.closeAllConnections()
    eng.srv.close()
  }
})

test('fim avisado antes de o motor guardar o resultado: espera ele aparecer, sem perder a imagem', async () => {
  let asked = 0
  const eng = await fakeEngine({
    onPrompt: async ({ sendAll }) => {
      setTimeout(() => sendAll({ type: 'execution_success', data: { prompt_id: 'p1' } }), 30)
      return 'p1'
    },
    history: id => (++asked < 3 ? {} : done(id)),
  })
  try {
    const out = await within(runGraph(eng.url, {}), 3000)
    assert.equal(out[0]?.filename, 'a.png')
  } finally {
    for (const s of eng.sockets) s.destroy()
    eng.srv.closeAllConnections()
    eng.srv.close()
  }
})

test('conexão caiu no meio: confere no histórico do motor e entrega o resultado', async () => {
  let finished = false
  const eng = await fakeEngine({
    onPrompt: async ({ sockets }) => {
      setTimeout(() => {
        for (const s of sockets) s.destroy() // queda da conexão
        setTimeout(() => (finished = true), 300)
      }, 50)
      return 'p2'
    },
    history: id => (finished ? done(id) : {}),
  })
  try {
    const out = await within(runGraph(eng.url, {}), 5000)
    assert.equal(out[0].filename, 'a.png')
  } finally {
    for (const s of eng.sockets) s.destroy()
    eng.srv.closeAllConnections()
    eng.srv.close()
  }
})

test('cancelar um trabalho que ainda espera na fila encerra a espera (o motor não avisa nada)', async () => {
  let body
  const eng = await fakeEngine({ onPrompt: async ({ req }) => 'p5', history: () => ({}), capture: b => (body = b) })
  try {
    const ctrl = new AbortController()
    const running = runGraph(eng.url, { 9: {} }, undefined, undefined, undefined, () => setTimeout(() => ctrl.abort(), 50), { targets: ['9'], signal: ctrl.signal })
    await assert.rejects(within(running, 3000), /Generation canceled/)
    assert.deepEqual(body.partial_execution_targets, ['9'], 'só os nós pedidos rodam')
  } finally {
    for (const s of eng.sockets) s.destroy()
    eng.srv.closeAllConnections()
    eng.srv.close()
  }
})

test('erro interno do motor sem JSON vira mensagem legível', async () => {
  const eng = await fakeEngine({ onPrompt: async () => ({ status: 500, body: 'Internal Server Error' }), history: done })
  try {
    await assert.rejects(within(runGraph(eng.url, {}), 3000), /The engine refused the request \(500\)/)
  } finally {
    for (const s of eng.sockets) s.destroy()
    eng.srv.closeAllConnections()
    eng.srv.close()
  }
})

test('conexão caiu e o trabalho falhou: o erro do motor chega ao usuário', async () => {
  const eng = await fakeEngine({
    onPrompt: async ({ sockets }) => {
      setTimeout(() => sockets.forEach(s => s.destroy()), 50)
      return 'p3'
    },
    history: id => ({
      [id]: { status: { status_str: 'error', completed: false, messages: [['execution_error', { node_id: '3', node_type: 'KSampler', exception_message: 'sem memória' }]] }, outputs: {} },
    }),
  })
  try {
    await assert.rejects(within(runGraph(eng.url, {}), 5000), /sem memória/)
  } finally {
    for (const s of eng.sockets) s.destroy()
    eng.srv.closeAllConnections()
    eng.srv.close()
  }
})

test('cancelado antes de começar (motor ainda acordando): o pedido nem chega ao motor', async () => {
  let asked = false
  const eng = await fakeEngine({ onPrompt: () => ((asked = true), 'p9'), history: () => ({}) })
  const ctrl = new AbortController()
  ctrl.abort()
  try {
    await assert.rejects(runGraph(eng.url, {}, undefined, undefined, undefined, undefined, { signal: ctrl.signal }), /Generation canceled/)
    await sleep(50)
    assert.equal(asked, false)
  } finally {
    eng.srv.close()
  }
})

test('conexão caiu e a pessoa cancelou: para de conferir o histórico na hora', async () => {
  const eng = await fakeEngine({
    onPrompt: async ({ sockets }) => {
      setTimeout(() => {
        for (const s of sockets) s.destroy() // queda da conexão; o trabalho nunca aparece no histórico
      }, 50)
      return 'p9'
    },
    history: () => ({}),
  })
  try {
    const ctrl = new AbortController()
    const running = runGraph(eng.url, {}, undefined, undefined, undefined, () => setTimeout(() => ctrl.abort(), 400), { signal: ctrl.signal })
    await assert.rejects(within(running, 3000), /Generation canceled/)
  } finally {
    for (const s of eng.sockets) s.destroy()
    eng.srv.closeAllConnections()
    eng.srv.close()
  }
})
test('o arquivo do resultado sumiu da pasta: é erro, e não uma imagem com o texto do 404 dentro', async () => {
  const eng = await fakeEngine({
    onPrompt: async ({ sendAll }) => {
      setTimeout(() => sendAll({ type: 'execution_success', data: { prompt_id: 'p3' } }), 30)
      return 'p3'
    },
    history: done,
    gone: true,
  })
  try {
    await assert.rejects(within(runGraph(eng.url, {}), 3000), /The engine lost this job/)
  } finally {
    for (const s of eng.sockets) s.destroy()
    eng.srv.closeAllConnections()
    eng.srv.close()
  }
})

// O motor de mentira das provas que rodam sem placa, sem motor e sem modelo (verify:smoke, também no GitHub): responde ao app como o de
// verdade, com o catálogo que os testes já usam, e "gera" sempre a mesma figura e o mesmo vídeo. O app liga este arquivo como ligaria o main.py
// (fake-home.mjs o põe no lugar dele), então a instalação conferida, o processo, a porta, a fila e o WebSocket são os caminhos reais.
const { createHash, randomUUID } = require('node:crypto')
const { appendFileSync, copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const { crc32 } = require('node:zlib')

const arg = name => process.argv[process.argv.indexOf(name) + 1]
const data = arg('--base-directory')
const catalog = JSON.parse(readFileSync(path.join(__dirname, 'catalog.json'), 'utf8'))
const outputs = {}
/** As listas de pastas de outros programas que o app entrega ao ligar, já em [pasta do motor, caminho]. */
const outside = process.argv.filter(a => a.endsWith('.yaml')).flatMap(file => {
  let base = ''
  let folder = ''
  return readFileSync(file, 'utf8').split('\n').flatMap(line => {
    if (line.startsWith('  base_path: ')) base = line.slice(14, -1).replaceAll("''", "'")
    else if (/^ {2}\w+: \|$/.test(line)) folder = line.trim().slice(0, -3)
    else if (line.startsWith('    ')) return [[folder, path.join(base, line.trim())]]
    return []
  })
})
const modelsIn = folder => [path.join(data, 'models', folder), ...outside.filter(([f]) => f === folder).map(([, dir]) => dir)].flatMap(dir => (existsSync(dir) ? readdirSync(dir, { recursive: true }).filter(f => /\.\w+$/.test(f)) : []))
// Os checkpoints de fora entram também na lista do nó, de onde o app os lê.
const names = catalog.CheckpointLoaderSimple.input.required.ckpt_name
const list = Array.isArray(names[0]) ? names[0] : names[1].options
list.push(...modelsIn('checkpoints').filter(n => !list.includes(n) && outside.length))
const clients = new Map()
let count = 0

/** Um quadro do WebSocket (os daqui têm menos de 64 KB): 1 é texto, 2 é binário. */
const frame = (id, kind, body) => {
  const head = body.length < 126 ? Buffer.from([0x80 | kind, body.length]) : Buffer.from([0x80 | kind, 126, body.length >> 8, body.length & 255])
  clients.get(id)?.write(Buffer.concat([head, body]))
}
const tell = (id, type, info) => frame(id, 1, Buffer.from(JSON.stringify({ type, data: info })))
/** A prévia do passo, como o motor manda: evento 1, formato 2 (PNG) e a imagem. */
const PEEK = Buffer.concat([Buffer.from([0, 0, 0, 1, 0, 0, 0, 2]), readFileSync(path.join(__dirname, 'figure.png'))])

/** O arquivo com o pedido dentro, como o motor grava: num texto do PNG, ou numa caixa no fim do MP4. */
function withRequest(file, prompt) {
  const bytes = readFileSync(file)
  const size = n => Buffer.from([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255])
  const text = Buffer.from(JSON.stringify(prompt))
  if (file.endsWith('.mp4')) return Buffer.concat([bytes, size(text.length + 8), Buffer.from('free'), text])
  const chunk = Buffer.concat([Buffer.from('tEXtprompt\0'), text])
  return Buffer.concat([bytes.subarray(0, 33), size(chunk.length - 4), chunk, size(crc32(chunk)), bytes.subarray(33)])
}

const wait = ms => new Promise(r => setTimeout(r, ms))
async function run(id, client, prompt) {
  // A placa cheia: full.json, que a prova escreve, diz até quantos pixels (de todas as imagens do pedido) cabem.
  const full = path.join(__dirname, 'full.json')
  const asks = Object.entries(prompt).find(([, n]) => /^Empty.*Latent/.test(n.class_type))
  if (asks && existsSync(full)) {
    const [node, { class_type, inputs }] = asks
    if (inputs.width * inputs.height * (inputs.batch_size ?? 1) > JSON.parse(readFileSync(full, 'utf8')).pixels) return await wait(1500), tell(client, 'execution_error', { prompt_id: id, node_id: node, node_type: class_type, exception_type: 'torch.OutOfMemoryError', exception_message: 'Allocation on device' })
  }
  for (const [node, { class_type }] of Object.entries(prompt)) {
    tell(client, 'executing', { node, prompt_id: id })
    if (/Sampler(?!Select)/.test(class_type)) for (let value = 1; value <= 4; value++) {
      await wait(150)
      tell(client, 'progress', { value, max: 4, node, prompt_id: id })
      frame(client, 2, PEEK)
    }
    // O modelo de texto: a primeira resposta de answers.json cujo pedaço está no pedido (a prova escreve o arquivo).
    if (class_type === 'PreviewAny' && prompt.write) {
      const asked = JSON.stringify(prompt)
      const file = path.join(__dirname, 'answers.json')
      const say = (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []).find(a => asked.includes(a.has))?.say ?? ''
      ;(outputs[id] ??= {})[node] = { text: [say] }
    }
    // As medidas dos planos de um filme: todos são o vídeo de mentira.
    if (class_type === 'FramesMeasureShots') (outputs[id] ??= {})[node] = { text: [JSON.stringify(JSON.parse(prompt[node].inputs.files).map(() => ({ frames: 73, fps: 24, width: 480, height: 264, motion: Array(73).fill(0), focus: Array(73).fill([0.5, 0.5]), sound: null })))] }
    if (class_type === 'PreviewAudio') {
      copyFileSync(path.join(__dirname, 'figure.flac'), path.join(data, 'output', 'fake.flac'))
      ;(outputs[id] ??= {})[node] = { audio: [{ filename: 'fake.flac', subfolder: '', type: 'output' }] }
    }
    // Os quadros que o app lê de volta (o Editar compara o antes e o depois): preview-<nó>.png, que a prova escreve no tamanho pedido.
    const peek = path.join(__dirname, `preview-${node}.png`)
    if (class_type === 'PreviewImage' && existsSync(peek)) {
      const filename = `peek_${++count}_${node}.png`
      copyFileSync(peek, path.join(data, 'output', filename))
      ;(outputs[id] ??= {})[node] = { images: [{ filename, subfolder: '', type: 'temp' }] }
    }
    const kind = class_type === 'SaveVideo' ? 'mp4' : /^SaveImage/.test(class_type) ? 'png' : null
    if (!kind) continue
    const filename = `Frames_${String(++count).padStart(5, '0')}_.${kind}`
    writeFileSync(path.join(data, 'output', filename), withRequest(path.join(__dirname, `figure.${kind}`), prompt))
    ;(outputs[id] ??= {})[node] = { images: [{ filename, subfolder: '', type: 'output' }] }
  }
  tell(client, 'execution_success', { prompt_id: id })
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const [, first, second = ''] = url.pathname.split('/').map(decodeURIComponent)
  const json = (body, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  if (first === 'system_stats') return json({ system: {}, devices: [{ name: 'cuda:0 NVIDIA GeForce RTX 5070 Ti : native', vram_total: 16 * 2 ** 30, vram_free: 15 * 2 ** 30 }] })
  if (first === 'object_info') return json(second ? { [second]: catalog[second] } : catalog)
  if (first === 'queue') return json({ queue_running: [], queue_pending: [] })
  if (first === 'history') return json(outputs[second] ? { [second]: { outputs: outputs[second] } } : {})
  if (first === 'models') {
    return json(modelsIn(path.basename(second)))
  }
  if (first === 'view') return res.end(readFileSync(path.join(data, 'output', path.basename(url.searchParams.get('filename')))))
  if (first === 'free') return json({})
  // A foto que o app manda para a pasta de entrada: o primeiro arquivo do formulário.
  if (first === 'upload') {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    const start = body.indexOf('\r\n\r\n') + 4
    const name = /filename="([^"]+)"/.exec(body.toString('latin1', 0, start))[1]
    writeFileSync(path.join(data, 'input', path.basename(name)), body.subarray(start, body.indexOf(`\r\n${body.toString('latin1', 0, body.indexOf('\r\n'))}`, start)))
    return json({ name })
  }
  if (first === 'prompt') {
    let body = ''
    for await (const chunk of req) body += chunk
    const { prompt, client_id } = JSON.parse(body)
    const id = `fake-${randomUUID()}`
    appendFileSync(path.join(__dirname, 'asked.jsonl'), `${JSON.stringify(prompt)}\n`) // o que cada prova quiser conferir
    json({ prompt_id: id, node_errors: {} })
    return run(id, client_id, prompt)
  }
  // O que falta aqui aparece no registro do app, em vez de passar por resposta vazia.
  console.log(`fake engine: no answer for ${req.method} ${url.pathname}`)
  json({}, 404)
})
server.on('upgrade', (req, socket) => {
  const id = new URL(req.url, 'http://localhost').searchParams.get('clientId')
  const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`)
  clients.set(id, socket)
  socket.on('error', () => {}).on('data', () => {}).on('close', () => clients.delete(id))
})
server.listen(Number(arg('--port')), '127.0.0.1')

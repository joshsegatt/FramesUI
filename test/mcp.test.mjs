import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ActionError, bytes, createActions, int, obj, oneOf, orNull, str } from '../src/engine/actions.mjs'
import { createMcpServer, fromWire, hints, MCP_VERSIONS, progressText, toJsonSchema, toolName, toolsFrom, unsafeTarget } from '../src/engine/mcp.mjs'

/** Registro pequeno com um de cada risco, como o do main. */
function registry() {
  const actions = createActions()
  const seen = []
  actions.define({
    name: 'image.generate',
    description: 'Generate images.',
    risk: 'create',
    input: obj({ prompt: str(), batch: int(1, 4), image: orNull(bytes) }, ['prompt']),
    handler: input => (seen.push(input), [{ file: 'Frames_00001_.png' }]),
  })
  actions.define({
    name: 'models.download',
    description: 'Download a model.',
    risk: 'download',
    input: obj({ name: str(200) }, ['name']),
    handler: () => 'baixou',
  })
  actions.define({
    name: 'history.trash',
    description: 'Trash a result.',
    risk: 'destructive',
    input: obj({ file: str(300) }, ['file']),
    handler: () => 'apagou',
  })
  actions.define({
    name: 'flow.open',
    description: 'Open a file dialog.',
    risk: 'read',
    ui: true,
    input: obj(),
    handler: () => 'abriu',
  })
  actions.define({
    name: 'engine.boot',
    description: 'Start the engine.',
    risk: 'read',
    input: obj(),
    handler: () => 'ligou',
  })
  actions.define({
    name: 'tools.upscale',
    description: 'Upscale.',
    risk: 'create',
    input: obj({ factor: oneOf([2, 4]) }),
    handler: () => 'ampliou',
  })
  return { actions, seen }
}
/** Servidor como o do main: confirmação da janela por uma função, e a atividade anotada. */
function server({ allow = false } = {}) {
  const { actions, seen } = registry()
  const log = []
  const asked = []
  const mcp = createMcpServer({
    defs: () => actions.list(),
    tips: { 'image.generate': 'Call image_models first.' },
    call: (name, input) =>
      actions.call(name, input, {
        origin: 'mcp',
        confirm: def => {
          asked.push(def.name)
          return allow
        },
      }),
    onCall: (tool, outcome) => log.push(`${tool}:${outcome}`),
    version: '0.7.0',
  })
  const ask = (method, params, id = 1) => mcp.handle({ jsonrpc: '2.0', id, method, params })
  return { ask, mcp, seen, log, asked }
}

test('nome da ferramenta: sem ponto (a API do Claude não aceita)', () => {
  assert.equal(toolName('image.generate'), 'image_generate')
  assert.equal(toolName('models.cancel-download'), 'models_cancel-download')
  for (const name of Object.keys(hints(['1:1']))) assert.match(toolName(name), /^[a-zA-Z0-9_-]{1,64}$/)
})

test('schema: bytes viram base64, o resto igual', () => {
  const schema = toJsonSchema(
    obj(
      {
        prompt: str(10),
        image: orNull(bytes),
        n: int(1, 4),
        kind: oneOf(['a', 'b']),
      },
      ['prompt'],
    ),
  )
  assert.deepEqual(schema.properties.image, {
    type: ['string', 'null'],
    contentEncoding: 'base64',
    description: 'Base64 of the file bytes.',
  })
  assert.deepEqual(schema.properties.prompt, { type: 'string', maxLength: 10 })
  assert.deepEqual(schema.required, ['prompt'])
  assert.equal(schema.additionalProperties, false)
  assert.ok(!JSON.stringify(schema).includes('"bytes"'), 'o tipo bytes não existe em JSON Schema')
  assert.ok(!('required' in toJsonSchema(obj({ a: str() }))), 'lista vazia de obrigatórios fica de fora')
})

test('entrada: base64 vira bytes só onde o schema pede, também em lista e mapa', () => {
  const schema = obj({
    image: orNull(bytes),
    text: str(),
    refs: { type: 'array', items: obj({ image: bytes }) },
    images: {
      type: 'object',
      additionalProperties: obj({ bytes: orNull(bytes) }),
    },
  })
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47])
  const b64 = png.toString('base64')
  const out = /** @type {any} */ (
    fromWire(schema, {
      image: `data:image/png;base64,${b64}`,
      text: b64,
      refs: [{ image: b64 }],
      images: { 12: { bytes: b64 } },
    })
  )
  assert.ok(out.image instanceof Uint8Array && Buffer.from(out.image).equals(png))
  assert.equal(out.text, b64)
  assert.ok(out.refs[0].image instanceof Uint8Array)
  assert.ok(out.images['12'].bytes instanceof Uint8Array)
  assert.equal(/** @type {any} */ (fromWire(schema, { image: 'não é base64!' })).image, 'não é base64!')
})

test('initialize: versão do agente quando conhecida, a mais nova quando não', async () => {
  const { ask } = server()
  const a = await ask('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'teste', version: '1' },
  })
  assert.equal(a.result.protocolVersion, '2025-03-26')
  assert.deepEqual(a.result.capabilities, { tools: { listChanged: false } })
  assert.equal(a.result.serverInfo.name, 'framesui')
  const b = await ask('initialize', { protocolVersion: '1999-01-01' })
  assert.equal(b.result.protocolVersion, MCP_VERSIONS[0])
  assert.match(JSON.stringify(a), /FramesUI/)
  assert.doesNotMatch(JSON.stringify(a), /comfy/i)
})

test('tools/list: ações do registro, sem as da janela e as internas, com risco nas anotações', async () => {
  const { ask } = server()
  const { result } = await ask('tools/list')
  const names = result.tools.map(t => t.name)
  assert.deepEqual(names.sort(), ['history_trash', 'image_generate', 'models_download', 'tools_upscale'])
  const gen = result.tools.find(t => t.name === 'image_generate')
  assert.equal(gen.description, 'Generate images. Call image_models first.')
  assert.equal(gen.annotations.readOnlyHint, false)
  const trash = result.tools.find(t => t.name === 'history_trash')
  assert.equal(trash.annotations.destructiveHint, true)
  assert.match(trash.description, /allow it in the FramesUI window/)
})

test('tools/call: criar passa direto, com base64 virando bytes', async () => {
  const { ask, seen, log } = server()
  const reply = await ask('tools/call', {
    name: 'image_generate',
    arguments: {
      prompt: 'um farol',
      image: Buffer.from('oi').toString('base64'),
    },
  })
  assert.equal(reply.result.isError, false)
  assert.deepEqual(JSON.parse(reply.result.content[0].text), [{ file: 'Frames_00001_.png' }])
  assert.ok(seen[0].image instanceof Uint8Array)
  assert.deepEqual(log, ['image_generate:ok'])
})

test('tools/call: baixar e apagar perguntam na janela; negado não roda', async () => {
  const { ask, asked, log } = server({ allow: false })
  const down = await ask('tools/call', {
    name: 'models_download',
    arguments: { name: 'flux' },
  })
  assert.equal(down.result.isError, true)
  assert.match(down.result.content[0].text, /needs the person to allow it/)
  const trash = await ask('tools/call', {
    name: 'history_trash',
    arguments: { file: 'a.png' },
  })
  assert.equal(trash.result.isError, true)
  assert.deepEqual(asked, ['models.download', 'history.trash'])
  assert.deepEqual(log, ['models_download:denied', 'history_trash:denied'])
})

test('tools/call: permitido na janela, roda', async () => {
  const { ask } = server({ allow: true })
  const reply = await ask('tools/call', {
    name: 'models_download',
    arguments: { name: 'flux' },
  })
  assert.deepEqual(reply.result, {
    content: [{ type: 'text', text: '"baixou"' }],
    isError: false,
  })
})

test('tools/call: entrada fora do schema volta como erro da ferramenta, com o motivo', async () => {
  const { ask, seen, log } = server()
  const reply = await ask('tools/call', {
    name: 'image_generate',
    arguments: { prompt: 'x', batch: 9, extra: 1 },
  })
  assert.equal(reply.result.isError, true)
  assert.match(reply.result.content[0].text, /batch: must be at most 4/)
  assert.match(reply.result.content[0].text, /extra: not allowed/)
  assert.equal(seen.length, 0)
  assert.deepEqual(log, ['image_generate:invalid'])
})

test('ferramenta escondida, da janela ou que não existe: erro do protocolo, nada roda', async () => {
  const { ask } = server()
  for (const name of ['flow_open', 'engine_boot', 'nada_disso', 'image.generate']) {
    const reply = await ask('tools/call', { name, arguments: {} })
    assert.equal(reply.error.code, -32602, name)
  }
})

test('erro da ação: o texto vai ao agente', async () => {
  const actions = createActions()
  actions.define({
    name: 'image.generate',
    description: 'x',
    risk: 'create',
    input: obj(),
    handler: () => {
      throw new Error('Choose a model from the list.')
    },
  })
  const mcp = createMcpServer({
    defs: () => actions.list(),
    tips: {},
    call: (n, i) => actions.call(n, i, { origin: 'mcp' }),
    version: '1',
  })
  const reply = await mcp.handle({
    jsonrpc: '2.0',
    id: 7,
    method: 'tools/call',
    params: { name: 'image_generate', arguments: {} },
  })
  assert.deepEqual(reply, {
    jsonrpc: '2.0',
    id: 7,
    result: {
      content: [{ type: 'text', text: 'Choose a model from the list.' }],
      isError: true,
    },
  })
})

test('ferramenta extra do main: roda sem o registro e devolve imagem', async () => {
  const mcp = createMcpServer({
    defs: () => [],
    tips: {},
    extra: [
      {
        name: 'history_image',
        description: 'See a result.',
        risk: 'read',
        inputSchema: { type: 'object' },
        run: () => [{ type: 'image', data: 'AAAA', mimeType: 'image/jpeg' }],
      },
    ],
    call: () => Promise.reject(new ActionError('unknown', 'no')),
    version: '1',
  })
  const list = await mcp.handle({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/list',
  })
  assert.deepEqual(list.result.tools[0].annotations, {
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
  })
  assert.ok(!('run' in list.result.tools[0]))
  const got = await mcp.handle({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: { name: 'history_image', arguments: { file: 'a.png' } },
  })
  assert.deepEqual(got.result.content, [{ type: 'image', data: 'AAAA', mimeType: 'image/jpeg' }])
})

test('protocolo: notificação sem resposta, método desconhecido, pedido inválido e ping', async () => {
  const { mcp, ask } = server()
  assert.equal(await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null)
  assert.equal((await ask('resources/list')).error.code, -32601)
  assert.equal((await mcp.handle([1, 2])).error.code, -32600)
  assert.equal((await mcp.handle({ jsonrpc: '2.0', id: 3 })).error.code, -32600)
  assert.deepEqual(await ask('ping', undefined, 9), {
    jsonrpc: '2.0',
    id: 9,
    result: {},
  })
})

test('alvo do agente: o nome que a pessoa vê é o que a ação usa', () => {
  // O ataque achado na revisão de segurança: o cartão mostra o primeiro nome, o caminho resolvido aponta para outro.
  assert.match(unsafeTarget('models.remove', { folder: 'diffusion_models', name: `sd15.safetensors${' '.repeat(200)}/../flux1-dev.safetensors` }), /not a plain/)
  assert.match(unsafeTarget('models.remove', { folder: 'checkpoints', name: '../vae/x.safetensors' }), /not a plain/)
  assert.match(unsafeTarget('history.trash', { file: 'Frames_00001_.png/../Frames_00042_.png' }), /only a file name/)
  assert.match(unsafeTarget('history.trash', { file: 'Frames_00001_.png ' }), /no spaces/)
  assert.match(unsafeTarget('models.remove', { folder: 'loras', name: 'gpt‮gnp.safetensors' }), /hidden or control/)
  assert.match(unsafeTarget('models.download', { name: 'image​_flux' }), /hidden or control/)
  assert.match(unsafeTarget('models.download', { name: 'a/b' }), /without folders/)
  // O que vale continua passando: subpasta de modelo, nome de fluxo, arquivo do histórico, texto livre no prompt.
  assert.equal(unsafeTarget('models.remove', { folder: 'checkpoints', name: 'SDXL\\juggernaut.safetensors' }), null)
  assert.equal(unsafeTarget('models.download', { name: 'image_z_image_turbo_int8' }), null)
  assert.equal(unsafeTarget('history.trash', { file: 'Frames_00001_.png' }), null)
  assert.equal(unsafeTarget('image.generate', { prompt: 'a/b ../c ‮', template: 'x' }), null)
})

test('toolsFrom: dicas não se repetem e escondidos ficam de fora', () => {
  const tools = toolsFrom(
    [
      { name: 'history.list', description: 'All.', risk: 'read', input: obj() },
      {
        name: 'models.download',
        description: 'Get.',
        risk: 'download',
        input: obj(),
      },
    ],
    {
      'models.download': 'Needs the person to allow it in the FramesUI window.',
    },
  )
  assert.deepEqual(
    tools.map(t => t.name),
    ['models_download'],
  )
  assert.equal(tools[0].description, 'Get. Needs the person to allow it in the FramesUI window.')
})

test('andamento: com progressToken, cada passo vira notifications/progress subindo; sem token, nada', async () => {
  const { actions } = registry()
  const sent = []
  const mcp = createMcpServer({
    defs: () => actions.list(),
    tips: {},
    notify: msg => sent.push(msg),
    call: async (_name, _input, opts) => {
      opts?.progress?.('Loading the model')
      opts?.progress?.('Step 1 of 8')
      return [{ file: 'Frames_00002_.png' }]
    },
    version: '1',
  })
  const reply = await mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'image_generate', arguments: { prompt: 'x' }, _meta: { progressToken: 'p3' } } })
  assert.equal(reply.result.isError, false)
  assert.deepEqual(sent, [
    { jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken: 'p3', progress: 1, message: 'Loading the model' } },
    { jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken: 'p3', progress: 2, message: 'Step 1 of 8' } },
  ])
  sent.length = 0
  await mcp.handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'image_generate', arguments: { prompt: 'x' } } })
  assert.deepEqual(sent, [])
})

test('cancelar: notifications/cancelled para o pedido da CLI em andamento; sem a marca ou depois de responder, nada', async () => {
  const { actions } = registry()
  const stopped = []
  let finish = () => {}
  const mcp = createMcpServer({
    defs: () => actions.list(),
    tips: {},
    call: (_name, _input, opts) => {
      opts?.onCancel(() => stopped.push('parou'))
      return new Promise(resolve => (finish = () => resolve([{ file: 'Frames_00003_.png' }])))
    },
    version: '1',
  })
  // Sem a marca (um agente com prazo próprio): desistir não joga a geração fora.
  const agent = mcp.handle({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'image_generate', arguments: { prompt: 'x' } } })
  await new Promise(r => setImmediate(r))
  const finishAgent = finish
  const pending = mcp.handle({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'image_generate', arguments: { prompt: 'x' }, _meta: { 'framesui/cancelable': true } } })
  await new Promise(r => setImmediate(r))
  assert.equal(await mcp.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 8 } }), null)
  assert.deepEqual(stopped, [], 'pedido sem a marca não cancela')
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 9 } })
  assert.deepEqual(stopped, ['parou'])
  finish()
  finishAgent()
  await Promise.all([pending, agent])
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 9 } })
  assert.deepEqual(stopped, ['parou'], 'pedido já respondido não cancela de novo')
})

test('texto do andamento: o passo, carregar, traduzir, conferir e terminar; a prévia não', () => {
  assert.equal(progressText({ type: 'progress', done: 3, total: 8 }), 'Step 3 of 8')
  assert.equal(progressText({ type: 'start' }), 'Loading the model')
  assert.equal(progressText({ type: 'translating' }), 'Translating the prompt')
  assert.equal(progressText({ type: 'checking' }), 'Checking the result')
  assert.equal(progressText({ type: 'checking', best: true }), 'Choosing the best option')
  assert.equal(progressText({ type: 'stage', stage: 'finish' }), 'Finishing')
  assert.equal(progressText({ type: 'stage', stage: 'load' }), null)
  assert.equal(progressText({ type: 'preview' }), null)
  assert.equal(progressText({ type: 'progress', done: 1, total: 0 }), null)
})

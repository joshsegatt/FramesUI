import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { ActionError, bool, bytes, check, createActions, fromArgs, int, list, obj, oneOf, orNull, policy, str } from '../src/engine/actions.mjs'

test('filmar num modelo pago é só pela janela: agente de fora, linha de comando e o Agente não gastam o dinheiro de ninguém', () => {
  const block = /name: 'director\.cloud',[^)]*?input:/s.exec(readFileSync('src/engine/shoothost.mjs', 'utf8'))?.[0] ?? ''
  assert.match(block, /ui: true/)
})
test('schema: tipos, limites, obrigatórios e campos a mais', () => {
  const s = obj({ prompt: str(10), seed: orNull(int(0)), batch: int(1, 4), image: orNull(bytes), quality: oneOf(['draft', 'full']), tags: list(str(5), 2) }, ['prompt'])
  assert.deepEqual(check(s, { prompt: 'raposa', seed: null, batch: 2, image: new Uint8Array(3), quality: 'draft', tags: ['a'] }), [])
  assert.deepEqual(check(s, {}), ['input.prompt: required'])
  assert.deepEqual(check(s, { prompt: 'x'.repeat(11) }), ['input.prompt: must have at most 10 characters'])
  assert.deepEqual(check(s, { prompt: 'x', batch: 5 }), ['input.batch: must be at most 4'])
  assert.deepEqual(check(s, { prompt: 'x', batch: 1.5 }), ['input.batch: expected integer, got number'])
  assert.deepEqual(check(s, { prompt: 'x', seed: -1 }), ['input.seed: must be at least 0'])
  assert.deepEqual(check(s, { prompt: 'x', quality: 'ultra' }), ['input.quality: must be one of "draft", "full"'])
  assert.deepEqual(check(s, { prompt: 'x', image: 'base64' }), ['input.image: expected bytes or null, got string'])
  assert.deepEqual(check(s, { prompt: 'x', tags: ['a', 'b', 'c'] }), ['input.tags: must have at most 2 items'])
  assert.deepEqual(check(s, { prompt: 'x', tags: ['longo demais'] }), ['input.tags[0]: must have at most 5 characters'])
  assert.deepEqual(check(s, { prompt: 'x', extra: 1 }), ['input.extra: not allowed'])
  assert.deepEqual(check(s, { prompt: 'x', seed: undefined }), [], 'campo undefined é o mesmo que ausente')
  assert.deepEqual(check(s, null), ['input: expected object, got null'])
  assert.deepEqual(check(obj({ n: int() }), { n: NaN }), ['input.n: expected integer, got number'])
  assert.deepEqual(check(obj({ n: { type: 'number' } }), { n: Infinity }), ['input.n: must be a finite number'])
  assert.deepEqual(check(obj({ on: bool }), { on: 'sim' }), ['input.on: expected boolean, got string'])
  assert.deepEqual(check(orNull(oneOf(['a'])), null), [], 'enum que aceita null')
})

test('argumentos do canal viram a entrada da ação', () => {
  assert.deepEqual(fromArgs(['file', 'fav'], ['a.png', true]), { file: 'a.png', fav: true })
  assert.deepEqual(fromArgs(['...'], [{ prompt: 'x', seed: 1 }]), { prompt: 'x', seed: 1 })
  assert.deepEqual(fromArgs(['name', '...'], ['tpl', { text: 'oi' }]), { name: 'tpl', text: 'oi' })
  assert.deepEqual(fromArgs(['...'], [undefined]), {})
  assert.deepEqual(fromArgs(['name', 'simple'], ['tpl']), { name: 'tpl' })
  const image = new Uint8Array(2)
  assert.equal(/** @type {any} */ (fromArgs(['...'], [{ image }])).image, image, 'os bytes passam sem cópia')
})

test('política: a janela pode tudo; agentes leem e criam, e o resto pede a pessoa', () => {
  for (const risk of ['read', 'create', 'download', 'destructive', 'system']) assert.equal(policy('ui', /** @type {any} */ (risk)), 'allow')
  for (const origin of ['mcp', 'agent']) {
    assert.equal(policy(/** @type {any} */ (origin), 'read'), 'allow')
    assert.equal(policy(/** @type {any} */ (origin), 'create'), 'allow')
    for (const risk of ['download', 'destructive', 'system']) assert.equal(policy(/** @type {any} */ (origin), /** @type {any} */ (risk)), 'confirm')
  }
})

/** Registro com uma ação de cada risco, que devolvem a entrada. */
const sample = (/** @type {any} */ opts) => {
  const actions = createActions(opts)
  const input = obj({ name: str(20) }, ['name'])
  actions.define({ name: 'history.list', description: 'List results.', risk: 'read', input: obj(), handler: () => 'lista' })
  actions.define({ name: 'image.generate', description: 'Generate.', risk: 'create', input, handler: (i, ctx) => ({ i, origin: ctx.origin }) })
  actions.define({ name: 'models.download', description: 'Download.', risk: 'download', input, handler: i => `baixou ${i.name}` })
  actions.define({ name: 'flow.open', description: 'Open dialog.', risk: 'system', input: obj(), ui: true, handler: () => 'aberto' })
  return actions
}

test('registro: definição errada não entra', () => {
  const actions = sample()
  const base = { description: 'x', risk: 'read', input: obj(), handler: () => {} }
  assert.throws(() => actions.define({ ...base, name: 'Sem Ponto' }), /area\.verb/)
  assert.throws(() => actions.define({ ...base, name: 'history.list' }), /twice/)
  assert.throws(() => actions.define({ ...base, name: 'a.b', risk: /** @type {any} */ ('maybe') }), /risk/)
  assert.throws(() => actions.define({ ...base, name: 'a.c', description: ' ' }), /description/)
  assert.throws(() => actions.define({ ...base, name: 'a.d', input: str() }), /object schema/)
  assert.deepEqual(
    actions.list().map(a => a.name),
    ['history.list', 'image.generate', 'models.download', 'flow.open'],
  )
  assert.equal('handler' in actions.list()[0], false, 'a lista não leva o código')
})

test('registro: agente com entrada errada é barrado; a janela segue e o contrato avisa', async () => {
  /** @type {[string, string[]][]} */
  const seen = []
  const actions = sample({ onContract: (/** @type {string} */ n, /** @type {string[]} */ e) => seen.push([n, e]) })
  await assert.rejects(actions.call('image.generate', { name: 5 }, { origin: 'mcp' }), (/** @type {ActionError} */ err) => err instanceof ActionError && err.code === 'invalid' && /expected string/.test(err.message))
  assert.deepEqual(seen, [])
  assert.deepEqual(await actions.call('image.generate', { name: 5 }), { i: { name: 5 }, origin: undefined })
  assert.deepEqual(seen, [['image.generate', ['input.name: expected string, got integer']]])
  await assert.rejects(actions.call('nada.aqui', {}), (/** @type {ActionError} */ err) => err.code === 'unknown')
})

test('registro: baixar pede confirmação de agente; sem quem confirme, nega', async () => {
  const actions = sample()
  assert.equal(await actions.call('models.download', { name: 'klein' }), 'baixou klein', 'a janela não pergunta de novo')
  await assert.rejects(actions.call('models.download', { name: 'klein' }, { origin: 'agent' }), (/** @type {ActionError} */ err) => err.code === 'denied')
  await assert.rejects(actions.call('models.download', { name: 'klein' }, { origin: 'mcp', confirm: () => false }), (/** @type {ActionError} */ err) => err.code === 'denied')
  /** @type {unknown[]} */
  const asked = []
  const ok = await actions.call('models.download', { name: 'klein' }, { origin: 'mcp', confirm: (def, input) => (asked.push(def.name, input), true) })
  assert.equal(ok, 'baixou klein')
  assert.deepEqual(asked, ['models.download', { name: 'klein' }])
  assert.equal(await actions.call('history.list', {}, { origin: 'mcp' }), 'lista', 'ler não pergunta')
})

test('registro: o sim de um agente de fora à autorização de quem aparece só abre a pergunta na janela', async () => {
  const actions = createActions()
  actions.define({ name: 'app.run', description: 'x', risk: 'create', input: obj({ consent: bool }), handler: () => 'gerou' })
  await assert.rejects(actions.call('app.run', { consent: true }, { origin: 'mcp' }), (/** @type {ActionError} */ err) => err.code === 'denied')
  await assert.rejects(actions.call('app.run', { consent: true }, { origin: 'mcp', confirm: () => false }), (/** @type {ActionError} */ err) => err.code === 'denied')
  assert.equal(await actions.call('app.run', { consent: true }, { origin: 'mcp', confirm: () => true }), 'gerou')
  assert.equal(await actions.call('app.run', {}, { origin: 'mcp' }), 'gerou', 'sem a autorização, quem recusa é a ação')
  assert.equal(await actions.call('app.run', { consent: true }), 'gerou', 'na janela, a pessoa já marcou')
})

test('registro: ação só da janela não sai para agentes', async () => {
  const actions = sample()
  assert.equal(await actions.call('flow.open', {}), 'aberto')
  await assert.rejects(actions.call('flow.open', {}, { origin: 'mcp', confirm: () => true }), (/** @type {ActionError} */ err) => err.code === 'denied')
})

/** O processo principal: main.mjs e as partes dele em src/engine/*host.mjs, que registram ações com o mesmo action(). */
const mainSide = () => {
  const engine = new URL('../src/engine/', import.meta.url)
  const hosts = readdirSync(engine).filter(f => f.endsWith('host.mjs')).map(f => new URL(f, engine))
  return [new URL('../src/main.mjs', import.meta.url), ...hosts].map(f => readFileSync(f, 'utf8')).join('\n')
}

test('todo canal da interface passa pelo registro de ações', () => {
  const main = mainSide()
  const preload = readFileSync(new URL('../src/preload.cjs', import.meta.url), 'utf8')
  const used = new Set([...preload.matchAll(/(?:invoke|call)\('(frames:[\w-]+)'/g)].map(m => m[1]))
  assert.ok(used.size > 40, `canais lidos do preload: ${used.size}`)
  const registered = new Set([...main.matchAll(/^\s*(?:createA|a)ction\(\s*'(frames:[\w-]+)'/gm)].map(m => m[1]))
  for (const channel of used) assert.ok(registered.has(channel), `canal fora do registro: ${channel}`)
  assert.deepEqual([...main.matchAll(/^handle(?:Create)?\('frames:/gm)], [], 'nenhum canal registrado direto, sem passar pelo registro')
  // Nomes das ações: um por canal, sem repetir.
  const names = [...main.matchAll(/^\s*(?:createA|a)ction\(\s*'frames:[\w-]+',\s*\{\s*name:\s*'([\w.-]+)'/gm)].map(m => m[1])
  assert.equal(names.length, registered.size, 'toda ação com name logo depois do canal')
  assert.equal(new Set(names).size, names.length, 'nome de ação repetido')
  // Nome que o registro recusa derruba o app ao abrir: tem que falhar aqui, não na janela.
  const registry = createActions()
  for (const name of names) assert.doesNotThrow(() => registry.define({ name, description: 'x', risk: 'read', input: { type: 'object' }, handler: () => {} }), `nome de ação inválido em main.mjs: ${name}`)
})

test('ação com mais de um argumento não passa pela ponte de um argumento só (call)', () => {
  const main = mainSide()
  const preload = readFileSync(new URL('../src/preload.cjs', import.meta.url), 'utf8')
  const single = new Set([...preload.matchAll(/call\('(frames:[\w-]+)'/g)].map(m => m[1]))
  const many = [...main.matchAll(/^\s*action\(\s*'(frames:[\w-]+)',\s*\{[^\n]*?args: \[([^\]]*)\]/gm)].filter(m => m[2].split(',').length > 1).map(m => m[1])
  assert.ok(many.includes('frames:cloud-make'), 'o teste não achou as ações de dois argumentos')
  assert.deepEqual(many.filter(c => single.has(c)), [])
})

test('modelo pago só pela janela: nenhuma ação cloud.* chega a agente de fora', () => {
  const main = mainSide()
  const defs = [...main.matchAll(/name: 'cloud\.[^\n]*/g)].map(m => m[0])
  assert.ok(defs.length >= 9)
  for (const d of defs) assert.match(d, /ui: true/)
})

test('a tela manda um objeto só para ações que leem o objeto inteiro (args "..."), não para as que leem um campo', () => {
  // O Carrossel mandava { doc } e { id } para ações com args ['doc'] e ['id']: o documento chegava dentro de outro e nunca era
  // salvo, sem erro na tela. A ponte (call) passa um argumento só; a ação com um nome de campo o lê como o próprio valor.
  const main = mainSide()
  const preload = readFileSync(new URL('../src/preload.cjs', import.meta.url), 'utf8')
  const types = readFileSync(new URL('../src/renderer/frames.d.ts', import.meta.url), 'utf8')
  const channelOf = new Map([...preload.matchAll(/^\s*(\w+): call\('(frames:[\w-]+)'\)/gm)].map(m => [m[1], m[2]]))
  const takesObject = new Set([...types.matchAll(/^\s*(\w+)\(input: \{/gm)].map(m => m[1]))
  const oneField = new Set([...main.matchAll(/action\(\s*'(frames:[\w-]+)',\s*\{[^}]*?args: \['(\w+)'\]/g)].map(m => m[1]))
  const wrong = [...takesObject].filter(name => oneField.has(channelOf.get(name) ?? ''))
  assert.ok(takesObject.has('carouselSave') && channelOf.get('carouselSave') === 'frames:carousel-save', 'o teste lê os nomes')
  assert.deepEqual(wrong, [])
})

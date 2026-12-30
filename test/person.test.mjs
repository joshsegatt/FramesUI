import assert from 'node:assert/strict'
import { copyFileSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { castText, keepSaved, personPhoto, readDirector, readElement } from '../src/engine/director.mjs'
import { filmState } from '../src/engine/filmhost.mjs'
import { createMcpServer, filmTexts, unsafeTarget } from '../src/engine/mcp.mjs'
import { personHost } from '../src/engine/personhost.mjs'
import { headIn, personPrompt, readFace, readHead, readPerson, readWorn, showsFace, withHead, withoutPhoto, withPhoto, withWorn } from '../src/engine/person.mjs'

const SEEN = { people: 1, look: 'a retired pilot in his sixties', face: 'square face, gray beard', skin: 'light olive skin', eyes: 'dark brown almond eyes', hair: 'short gray hair', body: 'average build' }
const PHOTO = 'frames_pessoa_1766900000000_a1b2c3.jpg'

test('a foto lida: só o que ela decide, e a roupa continua a do roteiro', () => {
  const read = /** @type {any} */ (readPerson(`<think>x</think> ${JSON.stringify({ ...SEEN, outfit: 'a blue shirt' })}`))
  assert.equal(read.look, SEEN.look)
  assert.deepEqual(Object.keys(read.traits), ['face', 'skin', 'eyes', 'hair', 'body'])
  assert.match(personPrompt({ look: 'a pilot' }), /this character is: a pilot/)
})

test('a foto que não serve: sem ninguém, com mais de um, ou resposta pela metade', () => {
  assert.deepEqual(readPerson(JSON.stringify({ people: 0 })), { people: 0 })
  assert.deepEqual(readPerson(JSON.stringify({ ...SEEN, people: 3 })), { people: 3 })
  assert.equal(readPerson(JSON.stringify({ ...SEEN, eyes: '' })), null)
  assert.equal(readPerson(JSON.stringify({ ...SEEN, look: 'a naked man' })), null)
  assert.equal(readPerson('no idea'), null)
  assert.equal(readPerson(undefined), null)
})

test('só a foto guardada com autorização entra no filme, e ela segue no elemento salvo', () => {
  assert.ok(personPhoto(PHOTO))
  for (const bad of ['frames_imagem_1_a.jpg', `../${PHOTO}`, `x/${PHOTO}`, 'frames_pessoa_1.exe', '', undefined, 7]) assert.ok(!personPhoto(bad), String(bad))
  const plan = (/** @type {unknown} */ photo) => readDirector(JSON.stringify({ look: 'soft light', cast: [{ id: 'c1', name: 'Ana', look: 'a woman', photo }], places: [{ id: 'p1', name: 'Street', look: 'a street' }], shots: ['Ana waits on the curb', 'Ana walks away'].map(action => ({ seconds: 4, size: 'medium', camera: 'static', place: 'p1', cast: ['c1'], action, beat: 'x' })) }), { seconds: 0 }).plan
  const ok = plan(PHOTO)
  assert.ok(ok, 'o roteiro da prova vale')
  assert.equal(ok.cast[0].photo, PHOTO)
  assert.ok(!('photo' in (plan('../segredo.png')?.cast[0] ?? {})))
  const saved = readElement({ kind: 'cast', name: 'Ana', look: 'a woman', photo: PHOTO }).element
  assert.equal(saved?.photo, PHOTO)
  assert.ok(!('photo' in (readElement({ kind: 'places', name: 'Rua', look: 'a street', photo: PHOTO }).element ?? {})))
  assert.equal(keepSaved(/** @type {any} */ (plan(undefined)), [/** @type {any} */ (saved)]).cast[0].photo, PHOTO)
  assert.ok(castText(ok.cast[0], ok.look).includes('three times side by side'))
})

test('de costas, no escuro ou estátua não vira personagem; de lado, coberto ou resposta que não serve passa', () => {
  const face = (/** @type {unknown} */ statue, /** @type {unknown} */ said) => readFace(JSON.stringify({ statue, face: said }))
  assert.deepEqual([face(true, 'clear'), face(false, 'turned away'), face(false, 'Too dark')], ['statue', 'hidden', 'hidden'])
  assert.deepEqual([face(false, 'clear'), face(false, 'covered'), face('no', undefined), readFace(''), readFace(undefined), readFace('null')], [null, null, null, null, null, null])
})

test('óculos e careca vêm da pergunta à parte e acertam a ficha, sem dizer as duas coisas', () => {
  assert.deepEqual(readWorn('{"glasses": "Black round frames", "bald": false}'), { glasses: 'black round frames', bald: false })
  for (const none of ['none', '<None>', 'None.', 'no glasses']) assert.equal(readWorn(JSON.stringify({ glasses: none, bald: true }))?.glasses, '', none)
  for (const bad of ['', undefined, '{"glasses": true, "bald": false}', '{"glasses": "none"}', '{"glasses": "", "bald": false}']) assert.equal(readWorn(bad), null, String(bad))
  const face = (/** @type {string} */ said, glasses = 'thin gold frames') => withWorn({ face: said, hair: 'short hair' }, { glasses, bald: false }).face
  const on = 'wearing glasses, thin gold frames'
  assert.equal(face('square face, no glasses, gray beard'), `${on}, square face, gray beard`)
  assert.equal(face('square face, no glasses or facial hair'), `${on}, square face, no facial hair`)
  assert.equal(face('square face, no marks or glasses.'), `${on}, square face, no marks`)
  assert.equal(face('no glasses'), on)
  assert.equal(face('square face, black glasses'), 'square face, black glasses', 'a ficha já diz')
  assert.equal(face('square face, no glasses', ''), 'square face, no glasses')
  assert.ok(face('x'.repeat(160)).startsWith(on) && face('x'.repeat(160)).length === 160)
  assert.equal(withWorn({ face: 'a', hair: 'short gray hair' }, { glasses: '', bald: true }).hair, 'bald head')
  assert.equal(withWorn({ face: 'a', hair: 'bald head, gray sides' }, { glasses: '', bald: true }).hair, 'bald head, gray sides')
  const same = { face: 'a', hair: 'b' }
  assert.equal(withWorn(same, null), same)
  assert.equal(withWorn(same, { glasses: 'black frame with gold logo', bald: false }), same, 'o filme recusaria a ficha')
})

test('a cabeça sai da foto sem a roupa, e caixa que não serve é recusada', () => {
  const photo = { width: 1000, height: 1500 }
  const c = /** @type {any} */ (readHead('{"head": [300, 100, 700, 400]}', photo))
  assert.deepEqual(c, { x: 252, y: 105, width: 496, height: 441 })
  const edge = /** @type {any} */ (readHead('[0, 0, 1000, 700]', photo))
  assert.deepEqual([edge.x, edge.y, edge.width], [0, 0, 1000])
  for (const bad of ['', undefined, '{"head": null}', '[700, 100, 300, 400]', '[0, 0, 20, 20]', '[0, 0, 1200, 900]', '[0, 400, 1000, 500]']) assert.equal(readHead(bad, photo), null, String(bad))
})

test('a cabeça vai no nome da foto, que continua sendo uma foto autorizada, e só vale dentro dela', () => {
  const head = { x: 252, y: 105, width: 496, height: 441 }
  const named = withHead(PHOTO, head)
  assert.ok(personPhoto(named) && named !== PHOTO)
  assert.deepEqual(headIn(named, { width: 1000, height: 1500 }), head)
  assert.equal(headIn(named, { width: 700, height: 1500 }), null, 'outra imagem com o mesmo nome')
  assert.equal(headIn(PHOTO, { width: 1000, height: 1500 }), null)
})

test('a cabeça entra só onde foi medida: uma pessoa, plano médio ou fechado, fora do Anime', () => {
  const at = (/** @type {any} */ s, studio = 'drama') => showsFace(/** @type {any} */ ({ studio }), /** @type {any} */ ({ size: 'close', cast: ['c1'], ...s }))
  assert.deepEqual([at({}), at({ size: 'medium' }), at({ size: 'wide' }), at({ cast: ['c1', 'c2'] }), at({ cast: [] }), at({}, 'anime')], [true, true, false, false, false, false])
})

test('o que o app leu na foto não vai ao agente, e a roupa do roteiro vai', () => {
  const traits = { face: 'long face', skin: 'olive skin', eyes: 'gray eyes', hair: 'white hair', body: 'slim build', outfit: 'a wetsuit' }
  const cast = [{ id: 'c1', name: 'Ana', look: 'a diver in her sixties', traits, photo: PHOTO }, { id: 'c2', name: 'Rui', look: 'a sailor', traits }]
  const [ana, rui] = filmState({ id: 'f', format: '9:16', plan: { title: 'x', shots: [], places: [], cast }, sheets: {}, frames: [], clips: [], odd: [] }, () => false).plan.cast
  assert.deepEqual(ana.traits, { outfit: 'a wetsuit' })
  assert.doesNotMatch(JSON.stringify(ana), /sixties/)
  assert.deepEqual(rui, cast[1], 'quem não veio de uma foto vai inteiro')
})

test('tirar a foto devolve o texto do roteiro, também depois de outra foto e de passar pelos Elementos', () => {
  const script = { id: 'c1', name: 'Ana', look: 'a young diver', traits: { face: 'round face', hair: 'long red hair', outfit: 'a wetsuit' } }
  const read = (/** @type {string} */ hair) => ({ photo: PHOTO, look: 'a woman in her sixties', traits: { face: 'long face', skin: 'olive skin', eyes: 'gray eyes', hair, body: 'slim' } })
  const put = (/** @type {any} */ m, /** @type {any} */ change) => JSON.parse(JSON.stringify({ ...m, ...change, traits: { ...m.traits, ...change.traits } }))
  const twice = put(put(script, withPhoto(script, read('white hair'))), withPhoto(put(script, withPhoto(script, read('white hair'))), read('no hair')))
  assert.equal(twice.traits.hair, 'no hair')
  assert.deepEqual(put(twice, withoutPhoto(twice)), script)
  const saved = /** @type {any} */ (readElement({ ...twice, kind: 'cast' }).element)
  const film = keepSaved(/** @type {any} */ ({ cast: [{ id: 'c1', name: 'Ana', look: 'x' }], places: [] }), [saved]).cast[0]
  assert.deepEqual(put(film, withoutPhoto(film)), script)
  assert.doesNotMatch(JSON.stringify(filmState({ id: 'f', format: '9:16', plan: { shots: [], places: [], cast: [twice] }, sheets: {}, frames: [], clips: [], odd: [] }, () => false)), /sixties|before/)
  const { before: _, ...old } = twice
  assert.deepEqual(put(old, withoutPhoto(old)).traits, { outfit: 'a wetsuit' }, 'foto de antes de o texto ser guardado')
})

test('o que a conferência viu de quem veio de uma foto não vai ao agente', () => {
  const doc = (/** @type {string | undefined} */ photo) => ({ id: 'f', format: '9:16', plan: { title: 'x', shots: [{ cast: ['c1'] }], places: [], cast: [{ id: 'c1', name: 'Ana', look: 'a diver', photo }] }, sheets: {}, frames: ['q.png'], clips: [null], odd: ['Ana: the sheet has white hair'] })
  const problem = (/** @type {string | undefined} */ photo) => filmState(doc(photo), () => true).shots[0].problem
  assert.doesNotMatch(problem(PHOTO), /white hair/)
  assert.match(problem(undefined), /white hair/)
})

test('o texto de um resultado de filme não vai ao agente, nem nas cópias dele', () => {
  const all = /** @type {any[]} */ ([{ file: 'folha', director: 'f' }, { file: 'grande', tool: 'upscale', parent: 'folha' }, { file: 'maior', tool: 'upscale', parent: 'grande' }, { file: 'editada', tool: 'edit', parent: 'folha' }, { file: 'comum' }, { file: 'recorte', tool: 'cutout', parent: 'comum' }, { file: 'orfa', tool: 'cutout', parent: 'apagada' }, { file: 'copia', kind: 'video', prompt: 'a man' }, { file: 'plano', kind: 'video', prompt: 'a man', director: 'f' }, { file: 'gif', tool: 'loop', prompt: 'a man' }, { file: 'sea', kind: 'video', prompt: 'sea' }, { file: 'quadro', tool: 'frame', prompt: 'sea' }, { file: 'solto', tool: 'frame', prompt: 'gone' }, { file: 'fluxo', prompt: 'a man' }, { file: 'estendido', tool: 'extend', parent: 'plano', prompt: 'she runs' }, { file: 'nova', at: 9 }, { file: 'reusada', tool: 'upscale', parent: 'nova', at: 5 }, { file: 'a', tool: 'upscale', parent: 'b', at: 7 }, { file: 'b', tool: 'cutout', parent: 'a', at: 8 }])
  const hidden = all.filter(filmTexts(all)).map(e => e.file)
  assert.deepEqual(hidden, ['folha', 'grande', 'maior', 'orfa', 'copia', 'plano', 'gif', 'solto', 'fluxo', 'reusada', 'a', 'b'])
})

test('um agente de fora sabe que há uma foto, mas não o nome dela, e não a usa em campo nenhum', () => {
  const plan = { title: 'x', shots: [], places: [], cast: [{ id: 'c1', name: 'Ana', look: 'a diver', photo: PHOTO }] }
  const state = filmState({ id: 'f', format: '9:16', plan, sheets: {}, frames: [], clips: [], odd: [] }, () => false)
  assert.ok(!JSON.stringify(state).includes(PHOTO) && state.plan.cast[0].photo === true)
  assert.equal(plan.cast[0].photo, PHOTO, 'o filme não muda')
  for (const input of [{ imageName: PHOTO }, { imageName: PHOTO.toUpperCase() }, { imageName: `${PHOTO}.` }, { refs: [{ imageName: PHOTO }] }, { guide: { imageName: PHOTO } }, { images: { 'image:1': { name: PHOTO } } }, { plan }])
    assert.match(String(unsafeTarget('image.generate', input)), /not available to agents/)
  assert.equal(unsafeTarget('image.generate', { prompt: 'a person in frames', imageName: 'frames_inicio_1.png', bytes: new Uint8Array(9) }), null)
  // O nome curto que o Windows dá ao mesmo arquivo.
  const longName = (/** @type {string} */ s) => (s.toUpperCase() === 'FRAMES~2.JPG' ? PHOTO : s)
  for (const name of ['FRAMES~2.JPG', 'x/../frames~2.jpg', 'FRAMES~2.JPG [input]']) assert.match(String(unsafeTarget('image.generate', { imageName: name }, longName)), /not available/, name)
  assert.equal(unsafeTarget('image.generate', { imageName: 'FRAMES~1.PNG', prompt: 'about ~2 meters' }, longName), null)
})

test('o nome da foto não volta ao agente, nem no pedido ao motor de uma folha nem num erro', async () => {
  const named = withHead(PHOTO, { x: 1, y: 2, width: 300, height: 400 })
  const reply = async (/** @type {() => any} */ run) => {
    const extra = [{ name: 'graph', description: 'x', risk: /** @type {const} */ ('read'), inputSchema: { type: 'object' }, run }]
    const mcp = createMcpServer({ defs: () => [], tips: {}, extra, call: async () => null, version: '1' })
    return JSON.stringify(await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'graph', arguments: {} } }))
  }
  const seen = await reply(() => [{ type: 'text', text: JSON.stringify({ in: { image: named }, seed: 3 }) }])
  assert.ok(!seen.includes('frames_pessoa') && !seen.includes('rosto') && seen.includes('photo of a person') && seen.includes('seed'), seen)
  assert.doesNotMatch(await reply(() => { throw new Error(`missing ${PHOTO}`) }), /frames_pessoa/)
})

test('foto sem ninguém: cada pergunta uma vez só, a foto é recusada e não fica no disco', async () => {
  const inputDir = mkdtempSync(path.join(os.tmpdir(), 'pessoa-'))
  try {
    /** @type {any} */
    let use
    let head = 'There is no person in the image.'
    let face = '{"statue": true, "face": "clear"}'
    /** @type {string[]} */
    const asked = []
    personHost(/** @type {any} */ ({
      inputDir,
      boot: async () => {},
      agentBrain: async () => ({ name: 'x', type: 'x', label: 'x', sees: true }),
      askBrain: async (/** @type {any} */ _brain, /** @type {string} */ system) => {
        asked.push(system)
        return system.startsWith('You find the head') ? head : system.startsWith('You check one photo') ? face : system.startsWith('You look at one photo') ? '{"glasses": "round frames", "bald": false}' : JSON.stringify(SEEN)
      },
      track: () => ({ signal: new AbortController().signal, queued: () => {}, done: () => {} }),
      uploadImage: async (/** @type {any} */ _bytes, /** @type {string} */ prefix) => {
        copyFileSync('src/renderer/assets/styles/editorial.jpg', path.join(inputDir, `${prefix}_1_a.jpg`))
        return `${prefix}_1_a.jpg`
      },
      writeLog: () => {},
      action: (/** @type {string} */ _channel, /** @type {any} */ _info, /** @type {any} */ run) => (use = run),
    }))
    await assert.rejects(use({ bytes: new Uint8Array(3), member: { look: 'a pilot' }, consent: true }))
    assert.equal(asked.length, 2, 'estátua: para na segunda pergunta')
    face = '{"statue": false, "face": "clear"}'
    asked.length = 0
    await assert.rejects(use({ bytes: new Uint8Array(3), member: { look: 'a pilot' }, consent: true }))
    assert.equal(asked.length, 3)
    assert.equal(new Set(asked).size, 3)
    assert.deepEqual(readdirSync(inputDir), [])
    head = '{"head": [300, 100, 700, 500]}'
    const used = await use({ bytes: new Uint8Array(3), member: { look: 'a pilot' }, consent: true })
    assert.deepEqual(readdirSync(inputDir), [used.photo])
    assert.match(used.traits.face, /^wearing glasses, round frames/)
  } finally {
    rmSync(inputDir, { recursive: true, force: true })
  }
})

test('app fechado no meio da leitura: a foto que não virou personagem sai na abertura seguinte, e só ela', () => {
  const inputDir = mkdtempSync(path.join(os.tmpdir(), 'pessoa-'))
  try {
    for (const f of [PHOTO, 'frames_pessoa_lendo_1_a.jpg', 'frames_inicio_1.png']) writeFileSync(path.join(inputDir, f), 'x')
    personHost(/** @type {any} */ ({ inputDir, action: () => {} }))
    assert.deepEqual(readdirSync(inputDir).sort(), ['frames_inicio_1.png', PHOTO])
  } finally {
    rmSync(inputDir, { recursive: true, force: true })
  }
})

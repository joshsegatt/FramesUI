import assert from 'node:assert/strict'
import { test } from 'node:test'
import { castText, keepSaved, personPhoto, readDirector, readElement } from '../src/engine/director.mjs'
import { filmState } from '../src/engine/filmhost.mjs'
import { unsafeTarget } from '../src/engine/mcp.mjs'
import { headIn, personPrompt, readHead, readPerson, showsFace, withHead } from '../src/engine/person.mjs'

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

test('um agente de fora sabe que há uma foto, mas não o nome dela, e não a usa em campo nenhum', () => {
  const plan = { title: 'x', shots: [], places: [], cast: [{ id: 'c1', name: 'Ana', look: 'a diver', photo: PHOTO }] }
  const state = filmState({ id: 'f', format: '9:16', plan, sheets: {}, frames: [], clips: [], odd: [] }, () => false)
  assert.ok(!JSON.stringify(state).includes(PHOTO) && state.plan.cast[0].photo === true)
  assert.equal(plan.cast[0].photo, PHOTO, 'o filme não muda')
  for (const input of [{ imageName: PHOTO }, { imageName: PHOTO.toUpperCase() }, { imageName: `${PHOTO}.` }, { refs: [{ imageName: PHOTO }] }, { guide: { imageName: PHOTO } }, { images: { 'image:1': { name: PHOTO } } }, { plan }])
    assert.match(String(unsafeTarget('image.generate', input)), /not available to agents/)
  assert.equal(unsafeTarget('image.generate', { prompt: 'a person in frames', imageName: 'frames_inicio_1.png', bytes: new Uint8Array(9) }), null)
})

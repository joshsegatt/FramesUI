import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { duplicateShot, editShot, endText, frameText, motionText, readDirector, readFlawsCheck } from '../src/engine/director.mjs'
import { addsPeople, checkSensePrompt, coversMouth, readNeed, readSense, readSenseCheck, sensePrompt } from '../src/engine/sense.mjs'

/** @param {any[]} shots @param {string} [look] @returns {any} */
const film = (shots, look = 'a diver in his twenties') => ({
  title: 'x', logline: 'x', genre: 'action', look: '35mm film',
  cast: [{ id: 'c1', name: 'Elias', look, traits: { face: 'thin', skin: 'pale', eyes: 'brown', hair: 'short', outfit: 'black wetsuit' } }, { id: 'c2', name: 'Ana', look: 'a woman diver' }],
  places: [{ id: 'p1', name: 'Sea', look: 'a dark ocean floor' }],
  shots: shots.map(s => ({ seconds: 3, size: 'medium', camera: 'static', place: 'p1', cast: ['c1'], beat: '', after: 'cut', action: 'Elias swims', ...s })),
})
const say = (/** @type {any[]} */ ...shots) => JSON.stringify({ shots })

test('readSense: quem está debaixo d’água respira, em todo plano, e os dois quando são dois', () => {
  const plan = film([{}, { cast: ['c1', 'c2'] }, { cast: [] }])
  const [one, two, none] = readSense(say({ air: 'water' }, { air: 'water' }, { air: 'water' }), plan) ?? []
  assert.match(one[0], /^Elias wears a diving mask/)
  assert.match(two[0], /^Elias and Ana both wear a diving mask/)
  assert.deepEqual(none, [])
})
test('readSense: sereia, robô e peixe não ganham máscara, mesmo que o modelo diga água', () => {
  for (const look of ['a mermaid with a silver tail', 'an old robot', 'an old octopus']) assert.deepEqual(readSense(say({ air: 'water' }), film([{}], look)), [[]])
})
test('readSense: veículo que anda tem quem dirija, mesmo que o modelo diga nobody; o vazio de propósito, não', () => {
  const car = (/** @type {string} */ action, /** @type {any} */ driver) => readSense(say({ air: 'normal', vehicle: 'the rally car', driver }), film([{ action, cast: [] }]))?.[0] ?? []
  assert.match(car('the rally car leaps over a crest', 'nobody')[0], /^a driver is clearly visible inside the rally car/)
  assert.match(car('the rally car leaps over a crest', 'a rally driver in a helmet')[0], /^a rally driver in a helmet/)
  for (const a of ['a haunted rally car rolls down the hill', 'the empty rally car rolls away', 'the rally car starts by itself', 'a toy rally car rolls']) assert.deepEqual(car(a, 'a driver'), [])
})
test('readSense: cada veículo com a frase dele; o piloto de um avião visto de longe não entra', () => {
  const of = (/** @type {string} */ vehicle, driver = 'Elias') => readSense(say({ vehicle, driver }), film([{ action: 'it races past' }]))?.[0]
  assert.match(String(of('a red motorcycle')), /handlebars/)
  assert.match(String(of('a black horse')), /saddle of the black horse and holds the reins/)
  assert.match(String(of('a fishing boat')), /on board the fishing boat/)
  assert.deepEqual(of('a steam train', 'an engineer'), [])
  assert.match(String(of('a small plane')), /Elias/)
})
test('readSense: a última chave esquecida é fechada; número de planos errado ou lixo: null', () => {
  assert.equal(readSense(say({ air: 'space' }).slice(0, -1), film([{}]))?.[0].length, 1)
  assert.equal(readSense(say({ air: 'space' }, {}), film([{}])), null)
  for (const bad of ['', 'no', '{}', null, '{"shots": 3}']) assert.equal(readSense(bad, film([{}])), null)
})
test('readSense: item estranho sai (outra língua, letras, comprido) e o item nunca é instrução inteira', () => {
  for (const gear of ['a sign with the word STOP', 'x'.repeat(80), 'null', 7]) assert.deepEqual(readSense(say({ gear }), film([{}])), [[]])
})
test('o pedido do quadro leva a lista logo depois da ação, também no close; motorista fica fora do close', () => {
  const needs = ['Elias wears a diving mask over the eyes', "a driver is clearly visible inside the car, in the driver's seat"]
  const wide = film([{ needs }])
  assert.match(frameText(wide, wide.shots[0], true), /Elias swims\. Essential, clearly visible: Elias wears a diving mask over the eyes\. a driver/)
  const close = film([{ needs, size: 'close' }])
  assert.match(frameText(close, close.shots[0], true), /Essential, clearly visible: Elias wears a diving mask over the eyes\./)
  assert.doesNotMatch(frameText(close, close.shots[0], true), /driver/)
  // Sem a lista, o pedido é o de antes, letra por letra.
  const bare = film([{}])
  assert.equal(frameText(bare, bare.shots[0], true), frameText(film([{ needs: [] }]), film([{ needs: [] }]).shots[0], true))
  assert.match(endText({ ...wide, studio: 'anime' }, { ...wide.shots[0], end: 'Elias floats up toward the light' }, true), /diving mask/)
})
test('com motorista de fora do elenco, a conta de gente não vale, nem no pedido nem na conferência', () => {
  const plan = film([{ needs: ['a driver is clearly visible inside the car'] }, { needs: ['Elias wears a mask over the eyes'] }])
  assert.doesNotMatch(frameText(plan, plan.shots[0], true), /Exactly one figure/)
  assert.match(frameText(plan, plan.shots[1], true), /Exactly one figure/)
  const two = '{"people": 2, "extra_hand": false}'
  assert.deepEqual(readFlawsCheck(two, plan, plan.shots[0]), [])
  assert.deepEqual(readFlawsCheck(two, plan, plan.shots[1]), ['people'])
  assert.equal(addsPeople(undefined, ['Elias']), false)
})
test('mudar a ação, o elenco ou o lugar pede a lista de novo; a fala e os segundos, não', () => {
  const doc = { plan: film([{ needs: ['Elias wears a mask'] }]), frames: [null], odd: [null], clips: [null] }
  for (const change of [{ action: 'Elias walks' }, { cast: [] }, { place: 'p2' }]) assert.equal(editShot(doc, 0, change).plan.shots[0].needs, undefined)
  assert.deepEqual(editShot(doc, 0, { seconds: 4 }).plan.shots[0].needs, ['Elias wears a mask'])
  assert.deepEqual(duplicateShot(doc, 0).plan.shots[1].needs, ['Elias wears a mask'])
})
test('a lista volta do disco com o filme, e o modelo do roteiro não a escreve', () => {
  const plan = film([{ needs: ['Elias wears a mask over the eyes', 3, 'x'] }, {}])
  assert.deepEqual(readDirector(JSON.stringify(plan), { seconds: 0 }).plan?.shots.map(s => s.needs), [['Elias wears a mask over the eyes'], undefined])
  assert.equal(readDirector(JSON.stringify(plan), { seconds: 6, lenient: true }).plan?.shots[0].needs, undefined)
})
test('readSenseCheck: "Items" com maiúscula, item partido em dois, fora do quadro e lixo', () => {
  assert.deepEqual(readSenseCheck('```json\n{"Items": ["yes", "no"], "Why": ""}\n```', ['a mask']), ['a mask'])
  assert.deepEqual(readSenseCheck('{"items": ["outside"]}', ['a mask']), [])
  assert.deepEqual(readSenseCheck('{"items": ["yes", "no"]}', ['a', 'b']), ['b'])
  assert.equal(readSenseCheck('{"items": ["no"]}', ['a', 'b']), null)
  assert.equal(readSenseCheck('{"items": []}', ['a']), null)
})
test('com o respirador na boca, a emoção fica nos olhos; o capacete de vidro não cobre a boca', () => {
  const water = film([{ feel: { c1: 'joy' }, needs: readSense(say({ air: 'water' }), film([{}]))?.[0] }])
  for (const text of [frameText(water, water.shots[0], true), motionText(water, water.shots[0])]) {
    assert.match(text, /seen only in the eyes/)
    assert.doesNotMatch(text, /open smile/)
  }
  for (const needs of [undefined, readSense(say({ air: 'space' }), film([{}]))?.[0]]) assert.match(frameText(film([{ needs, feel: { c1: 'joy' } }]), film([{ needs, feel: { c1: 'joy' } }]).shots[0], true), /open smile/)
  const both = readSense(say({ air: 'water' }), film([{ cast: ['c1', 'c2'] }]))?.[0]
  assert.ok(coversMouth(both, 'Elias') && coversMouth(both, 'Ana') && !coversMouth(both, 'Bia'))
})
test('a pergunta da conferência olha só o que decide, e o pedido diz quem está em cada plano', () => {
  assert.match(checkSensePrompt(["a driver is clearly visible inside the car, in the driver's seat, with both hands on the steering wheel"]), /^1\. A person is inside the car, even if only a dark shape behind the glass\./)
  assert.match(sensePrompt(film([{ cast: [] }])), /Seen: nobody from the cast/)
})
test('eval:sense: todo quadro do gabarito existe', () => {
  const dir = new URL('./sense-evals/', import.meta.url)
  for (const c of JSON.parse(readFileSync(new URL('gold.json', dir), 'utf8')).cases) assert.ok(readFileSync(new URL(`gold/${c.picture}`, dir)).length > 1000)
})
test('readNeed: a tela sabe o que cada frase pede e de quem é, e quem dirige sem ser do elenco fica sem nome', () => {
  const names = ['Elias', 'Ana']
  const of = (/** @type {any} */ said, /** @type {any} */ shot = {}) => readNeed(/** @type {any} */ (readSense(say(said), film([shot])))[0][0], names)
  assert.deepEqual(of({ air: 'water' }, { cast: ['c1', 'c2'] }), { what: 'water', who: ['Elias', 'Ana'] })
  for (const air of ['space', 'smoke']) assert.deepEqual(of({ air }), { what: air, who: ['Elias'] })
  assert.deepEqual(of({ vehicle: 'the rally car', driver: 'Elias' }), { what: 'driver', who: ['Elias'] })
  assert.deepEqual(of({ vehicle: 'the rally car', driver: 'a rally driver who wears a helmet' }), { what: 'driver', who: [] })
  assert.deepEqual(readNeed('Ana Maria is on board the boat, steering it', ['Ana', 'Ana Maria']), { what: 'driver', who: ['Ana Maria'] })
  const gear = { 'a welding mask': 'welding', 'a climbing harness and a rope': 'harness', 'surgical gloves and a surgical mask': 'surgery', 'a beekeeper veil and gloves': 'bees', 'a parachute pack on the back': 'parachute', 'a racing helmet': 'helmet', 'a high-visibility vest': 'gear' }
  for (const [g, what] of Object.entries(gear)) assert.deepEqual(of({ gear: g }), { what, who: ['Elias'] })
})

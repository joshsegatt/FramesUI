// @ts-check
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { frameText, readDirector, withThing } from '../src/engine/director.mjs'
import { cleanThing, comesBack, readThing, shows, thingPrompt, thingText } from '../src/engine/things.mjs'

const BUS = { name: 'bus', look: 'a small old city bus, faded green paint, a white roof and one dented front corner' }
const film = (/** @type {string[]} */ actions, /** @type {any} */ more = {}) => /** @type {any} */ ({
  title: 'x', logline: 'x', genre: 'drama', look: 'soft light',
  cast: [{ id: 'c1', name: 'Ana', look: 'a woman', traits: { face: 'round face', hands: 'small hands' } }],
  places: [{ id: 'p1', name: 'Street', look: 'a wet street with a bus stop' }],
  shots: actions.map(action => ({ seconds: 4, size: 'wide', camera: 'static', place: 'p1', cast: ['c1'], action, beat: 'x', after: 'cut' })), ...more,
})
const STORY = ['Ana runs to the bus stop', 'The old bus stops in front of Ana', 'Ana looks at the bus and waves her hand', 'The street is empty, the bus is far away, her hand falls']

test('acha a palavra que volta: o objeto, no singular, sem gente, corpo nem lugar', () => {
  assert.deepEqual(comesBack(film(STORY)), ['bus'])
  assert.ok(!comesBack(film(['Ana waits at the bus stop', 'Ana leaves the bus stop'])).includes('bus'))
  assert.deepEqual(comesBack(film(['She opens the red boxes', 'He carries a box'])), ['box'])
  assert.deepEqual(comesBack(film(['Ana runs in the rain', 'Ana smiles'])), [])
  // Os casos da medida: o objeto certo está entre as palavras em todos.
  for (const c of JSON.parse(readFileSync('test/things-evals/cases.json', 'utf8'))) if (c.want) assert.ok(comesBack(film(c.shots.map((/** @type {string[]} */ s) => s[1]))).includes(c.want), c.name)
})

test('está à vista só quando a ação o mostra', () => {
  for (const a of ['The bus arrives', 'Two buses pass', 'the bus door opens', 'She leans on the old green bus.']) assert.ok(shows(BUS, a), a)
  for (const a of ['She waits at the bus stop', 'She waits for the bus', 'There is no bus', 'Ana sits inside the bus', 'The sound of the bus fades', 'the busy street', 'She rings a bell where the bus was']) assert.ok(!shows(BUS, a), a)
})

test('a resposta do modelo só vale para uma palavra da lista, em inglês e sem letras na imagem', () => {
  const plan = film(STORY)
  const read = (/** @type {any} */ j) => readThing(typeof j === 'string' ? j : JSON.stringify(j), ['bus'], plan)
  assert.deepEqual(read({ thing: 'Bus', look: `${BUS.look}.` }), BUS)
  assert.deepEqual(read(`<think>x</think>\n{"thing": "buses", "look": "${BUS.look}"} ok`), BUS)
  for (const j of ['nothing', { thing: null, look: '' }, { thing: 'car', look: BUS.look }, { thing: 'bus', look: 'old' }, { thing: 'bus', look: 'um ônibus velho e verde com a pintura gasta e o teto branco' }, { thing: 'bus', look: 'a green bus with the number 12 in white letters' }]) assert.equal(read(j), null, JSON.stringify(j))
  assert.match(thingPrompt(plan, ['bus']), /Shot 4: The street.*\nWords that come back: bus\./)
})

test('o quadro ganha a descrição só no plano em que o objeto aparece; sem ele, o pedido fica igual', () => {
  const plan = film(STORY, { thing: BUS })
  const said = plan.shots.map((/** @type {any} */ s) => frameText(plan, s, true).includes(`The bus, the same one in every shot of the film: ${BUS.look}.`))
  assert.deepEqual(said, [false, true, true, true])
  for (const thing of [undefined, null]) for (const s of plan.shots) assert.equal(frameText({ ...plan, thing }, s, true), frameText(film(STORY), s, true))
  assert.equal(frameText(plan, plan.shots[0], true), frameText(film(STORY), plan.shots[0], true))
  // Rosto fechado não ganha a descrição, que abriria a câmera; o detalhe e a mão ganham.
  const at = (/** @type {any} */ change) => frameText(plan, { ...plan.shots[1], ...change }, true).includes(BUS.look)
  assert.deepEqual([at({ size: 'close' }), at({ size: 'close', action: 'Her hand touches the bus' }), at({ size: 'extreme_close' })], [false, true, true])
  // A cor que a pessoa escreveu neste plano vence a da descrição.
  assert.equal(thingText(plan, 'A bright red bus arrives'), '')
  assert.notEqual(thingText(plan, 'A green bus arrives beside a red car'), '')
  assert.notEqual(thingText(plan, 'Ana passes the red door the bus hides'), '')
  assert.equal(thingText({ ...plan, thing: { ...BUS, look: 'an old bus covered in green paint' } }, 'A red bus arrives'), '')
})

test('o objeto fica no filme gravado, e o que saiu do elenco descrito não é perguntado de novo', () => {
  const back = (/** @type {any} */ thing) => readDirector(JSON.stringify(film(STORY, { thing })), {}).plan
  assert.deepEqual(back(BUS)?.thing, BUS)
  assert.equal(back(null)?.thing, null)
  assert.ok(!('thing' in (back(undefined) ?? { thing: 1 })))
  assert.equal(cleanThing({ name: 'bus', look: '' }), undefined)
  assert.deepEqual(cleanThing({ name: 'bus', look: 'red bus' }), { name: 'bus', look: 'red bus' }, 'o texto curto da pessoa vale')
  // Um roteiro novo com o violino no elenco; no Anúncio ele seria o produto, que já tem a descrição da foto.
  const violin = { id: 'v', name: 'Old Violin', look: 'a worn wooden violin with a red strap' }
  const traits = { face: 'round face', skin: 'light skin', eyes: 'brown eyes', hair: 'short black hair', outfit: 'gray coat' }
  const base = film(['Ana lifts the violin to her chin', 'Ana plays the violin with her eyes closed', 'Ana lowers the violin and bows'])
  const made = (/** @type {any} */ studio) => {
    const r = readDirector(JSON.stringify({ ...base, cast: [{ ...base.cast[0], traits }, violin], shots: base.shots.map((/** @type {any} */ s, /** @type {number} */ i) => ({ ...s, size: ['wide', 'medium', 'close'][i], product: true })), product: 'x' }), { seconds: 12, studio, lenient: true })
    assert.ok(r.plan, JSON.stringify(r.errors))
    return r.plan.thing
  }
  assert.deepEqual(made('cinema'), { name: 'violin', look: violin.look })
  assert.equal(made('ad'), undefined)
})

test('mudar a descrição marca só os quadros em que ele aparece, sem apagar nada', () => {
  const doc = /** @type {any} */ ({ plan: film(STORY, { thing: BUS }), sheets: {}, frames: ['a', 'b', 'c', 'd'], clips: [null, null, null, null], odd: [null, null, null, null], film: 'f' })
  for (const thing of [{ ...BUS, look: 'a red double-decker bus' }, null]) {
    const now = withThing(doc, thing)
    assert.deepEqual(now.plan.thing, thing)
    assert.deepEqual(now.frames, doc.frames)
    assert.deepEqual(Object.keys(now.marks ?? {}).sort(), ['b', 'c', 'd'])
    assert.equal(now.film, undefined)
  }
})

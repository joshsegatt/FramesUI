// @ts-check
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { frameText, readDirector, withEnd, withThing } from '../src/engine/director.mjs'
import { cleanThing, comesBack, findThing, readThing, shows, thingPrompt, thingText } from '../src/engine/things.mjs'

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

test('a resposta do modelo: o app escreve a frase, e o que não serve volta com o motivo', async () => {
  const plan = film(STORY)
  const good = { thing: 'Bus', kind: 'old city bus', color: 'faded green', mark: 'a white roof.' }
  const read = (/** @type {any} */ j, /** @type {any} */ of = plan) => readThing(typeof j === 'string' ? j : JSON.stringify(j), ['bus'], of)
  const look = 'a faded green old city bus with a white roof'
  assert.deepEqual(read(good), { thing: { name: 'bus', look } })
  assert.deepEqual(read(`<think>x</think>\n${JSON.stringify({ ...good, thing: 'buses' })} ok`), { thing: { name: 'bus', look } })
  assert.equal(read({ ...good, kind: '', color: 'orange', mark: 'black side panels' }).thing?.look, 'an orange bus with black side panels')
  assert.deepEqual(read({ thing: null }), { thing: null })
  assert.match(String(read('nothing').errors), /one JSON object/)
  // As respostas que deixaram a bicicleta de seis cores (medida de 2026-12-28).
  for (const [change, why] of /** @type {[any, RegExp][]} */ ([
    [{ thing: 'car' }, /one of: bus/], [{ color: 'dark' }, /plain color/], [{ color: undefined }, /plain color/], [{ mark: 'roof' }, /"mark" must be/], [{ kind: 'standard city bus' }, /"standard" does not say/],
    [{ mark: 'a visible open door' }, /changes from shot to shot/], [{ mark: 'a white roof and the number 7' }, /no writing/], [{ mark: 'uma faixa branca com a porta' }, /in English/],
  ])) assert.match(String(read({ ...good, ...change }).errors), why)
  // A cor que a história já deu.
  const red = film(['The old red bus arrives', 'Ana looks at the bus'])
  assert.match(String(read(good, red).errors), /must be red/)
  assert.ok(read({ ...good, color: 'dark red' }, red).thing)
  assert.match(thingPrompt(plan, ['bus']), /Shot 4: The street.*\nWords that come back: bus\./)

  const asked = /** @type {string[]} */ ([])
  const answers = [{ ...good, color: 'dark' }, good]
  assert.deepEqual(await findThing(plan, async (_s, prompt) => (asked.push(prompt), JSON.stringify(answers[asked.length - 1]))), { name: 'bus', look })
  assert.match(asked[1], /had these problems, fix them: "color"/)
  let times = 0
  assert.equal(await findThing(plan, async () => (times++, 'no')), null)
  assert.equal(times, 3, 'três respostas ruins: o quadro sai como antes')
  assert.equal(await findThing(film(['Ana runs', 'Ana smiles']), async () => assert.fail('nada volta: não pergunta')), null)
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
  // Nas costas, o pedido é o de um filme sem descrição, letra por letra.
  const guitar = { ...plan, thing: { name: 'guitar', look: 'a dark brown acoustic guitar with a light cream pickguard' } }
  const behind = { ...plan.shots[1], action: 'Marcus walks out with the guitar on his back' }
  assert.equal(frameText(guitar, behind, true), frameText({ ...plan, thing: null }, behind, true))
  assert.match(thingText(guitar, 'Marcus steps back and lifts the guitar'), /pickguard\.$/)
  assert.match(thingText(guitar, 'Marcus finds the guitar on the back of the truck'), /pickguard\.$/, 'o fundo de uma coisa não são as costas de alguém')
  // A cor que a pessoa escreveu neste plano vence a da descrição.
  assert.equal(thingText(plan, 'A bright red bus arrives'), '')
  assert.notEqual(thingText(plan, 'A green bus arrives beside a red car'), '')
  assert.equal(thingText(plan, 'A cream bus arrives'), '')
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

test('o objeto só no desenho do fim: o vídeo fica velho, o quadro não, e o plano pago não é filmado de novo', () => {
  const shot = (/** @type {any} */ o) => ({ seconds: 3, size: 'wide', camera: 'static', place: 'p1', cast: ['c1'], action: 'Ana shows her empty hands', beat: '', after: 'cut', end: 'Ana holds the sword', ...o })
  const doc = /** @type {any} */ ({ format: '16:9', sheets: { c1: 'ana.png', p1: 'p.png' }, frames: ['a', 'b', 'c'], clips: ['x', 'y', 'z'], odd: [null, null, null], film: 'f',
    plan: { studio: 'anime', look: 'anime', cast: [{ id: 'c1', name: 'Ana', look: 'a girl' }], places: [{ id: 'p1', name: 'Temple', look: 'a temple' }], shots: [shot({}), shot({ end: 'Ana smiles' }), shot({ end: 'Ana lifts the sword', by: 'a/b' })], thing: { name: 'sword', look: 'a red sword with a white grip' } } })
  const made = [0, 1, 2].reduce((d, i) => withEnd(d, i, `end${i}.png`), doc)
  const now = withThing(made, { name: 'sword', look: 'a blue sword with a white grip' })
  assert.deepEqual(now.marks, { x: 'old' })
  assert.deepEqual([now.clips, now.frames], [made.clips, made.frames])
  // Digitar mais uma letra não tira a marca.
  assert.deepEqual(withThing(now, { name: 'sword', look: 'a blue sword with a white grip!' }).marks, { x: 'old' })
})

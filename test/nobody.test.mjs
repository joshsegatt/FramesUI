// O roteiro que põe um objeto no elenco e o plano que é de um lugar vazio (dois erros do filme da violinista, 2026-12-25).
import assert from 'node:assert/strict'
import test from 'node:test'
import { frameText, isThing, motionText, nobodyIn, readDirector, readFlawsCheck } from '../src/engine/director.mjs'

/** @param {string} look @param {any} [traits] @returns {any} */
const member = (look, traits) => ({ id: 'c1', name: 'X', look, ...(traits ? { traits } : {}) })
test('isThing: objeto não é personagem; gente, bicho, robô e objeto que fala são', () => {
  for (const look of ['a classic wooden violin', 'an old red car', 'a silver sword', 'a glowing glass orb', 'a bottle of wine', 'a wooden door with iron hinges', 'a tall lamp in the corner']) assert.ok(isThing(member(look)), look)
  for (const look of ['a passionate woman violinist in her twenties', 'an old blacksmith with a hammer', 'a small robot shaped like a lamp', 'a ginger cat', 'a talking teapot', 'a courier on a red bike', 'a violin player', 'a masked thief', 'a giant carnivorous plant', 'a clownfish', 'a lonely fisherman', 'an archaeologist', 'a cheerful toy with button eyes', 'a clockmaker in his sixties'])
    assert.ok(!isThing(member(look)), look)
  assert.ok(isThing(member('something wooden and curved', { hands: 'no hands, held by Lia', feet: 'no feet', eyes: 'f-holes' })))
  assert.ok(!isThing(member('a thin pale figure', { hands: 'no gloves', feet: 'no shoes' })))
})

const traits = { face: 'oval face', skin: 'pale skin', eyes: 'green eyes', hair: 'long black hair', outfit: 'a white dress' }
/** @param {any} [more] @param {any[]} [cast] */
const script = (more = {}, cast) =>
  JSON.stringify({
    title: 'Luz', logline: 'x', genre: 'fantasy', look: '35mm film, deep blue',
    cast: cast ?? [{ id: 'c1', name: 'Violino', look: 'a classic wooden violin', traits: { ...traits, hands: 'no hands' } }, { id: 'c2', name: 'Lia', look: 'a woman in her twenties', traits }],
    places: [{ id: 'p1', name: 'Telhado', look: 'a wet concrete rooftop at night' }],
    shots: [
      { seconds: 4, size: 'wide', camera: 'static', place: 'p1', cast: ['c2', 'c1'], action: 'Lia sprints across the rooftop and raises the violin', beat: 'a', after: 'cut' },
      { seconds: 4, size: 'close', camera: 'static', place: 'p1', cast: ['c2'], action: 'Lia opens her eyes as light floods her face', beat: 'b', after: 'cut' },
      { seconds: 4, size: 'wide', camera: 'pull_out', place: 'p1', cast: [], action: 'the storm stops over the empty rooftop where Lia stood', beat: 'c', after: 'cut' },
    ],
    ...more,
  })
test('readDirector: o violino sai do elenco e dos planos, e os outros ids continuam ligados', () => {
  const { plan, errors } = readDirector(script(), { seconds: 12, lenient: true })
  assert.equal(errors, undefined)
  assert.deepEqual(plan?.cast.map(c => [c.id, c.name]), [['c1', 'Lia']])
  assert.deepEqual(plan?.shots.map(s => s.cast), [['c1'], ['c1'], []])
})
test('readDirector: num filme já começado nada sai, para as folhas não trocarem de dono', () => {
  const { plan } = readDirector(script(), { seconds: 0 })
  assert.deepEqual(plan?.cast.map(c => c.name), ['Violino', 'Lia'])
})
test('readDirector: o objeto que tem fala no Drama fica', () => {
  const j = JSON.parse(script())
  j.cast = j.cast.map((/** @type {any} */ c) => ({ ...c, voice: 'a low warm voice' }))
  j.shots = j.shots.map((/** @type {any} */ s, /** @type {number} */ i) => ({ ...s, line: i < 2 ? { who: i ? 'c2' : 'c1', text: 'Toque de novo.' } : null }))
  assert.equal(readDirector(JSON.stringify(j), { seconds: 12, lenient: true, studio: 'drama' }).plan?.cast.length, 2)
})

/** @param {any} shot @param {string} [place] @returns {any} */
const film = (shot, place = 'a wet rooftop at night') => ({ title: 'x', logline: '', genre: 'fantasy', look: 'film', cast: [{ id: 'c1', name: 'Lia', look: 'a woman' }], places: [{ id: 'p1', name: 'T', look: place }], shots: [{ seconds: 3, size: 'wide', camera: 'static', place: 'p1', cast: [], beat: '', after: 'cut', ...shot }] })
test('nobodyIn: lugar sem ninguém, dito ou não; com gente na ação, multidão ou motorista, não', () => {
  const is = (/** @type {any} */ shot, /** @type {string} */ place = undefined) => nobodyIn(film(shot, place).shots[0], film(shot, place))
  for (const action of ['a final lightning flash illuminates the empty rooftop where Lia stood', 'waves crash over the abandoned pier', 'the last candle goes out and smoke curls up', 'every window of the skyline lights up at once']) assert.ok(is({ action }), action)
  for (const action of ['a man in a hood waits on the empty rooftop', "a hand drops the violin", 'Lia is a tiny dot far away', 'someone knocks over the lamp', 'she disappears into the fog']) assert.ok(!is({ action }), action)
  assert.ok(!is({ action: 'the bus roars past', needs: ['a bus driver is clearly visible inside the bus'] }))
  assert.ok(!is({ action: 'fireworks explode' }, 'a crowded square full of people'))
  assert.ok(!is({ action: 'the empty street shines', cast: ['c1'] }))
})
test('o plano vazio pede e confere que não há ninguém', () => {
  const empty = film({ action: 'lightning hits the empty rooftop' })
  assert.match(frameText(empty, empty.shots[0]), /Nobody is in the picture/)
  assert.match(motionText(empty, empty.shots[0]), /nobody comes in/)
  assert.deepEqual(readFlawsCheck('{"people": 1, "extra_hand": false}', empty, empty.shots[0]), ['people'])
  assert.deepEqual(readFlawsCheck('{"people": 0, "extra_hand": false}', empty, empty.shots[0]), [])
  const gone = film({ action: 'a flash lights the empty rooftop where Lia stood, and the rain stops' })
  assert.match(frameText(gone, gone.shots[0]), /empty rooftop, and the rain stops\./)
  const near = film({ action: 'rain fills the cracked bowl', size: 'extreme_close' })
  assert.match(frameText(near, near.shots[0]), /Nobody is in the picture/)
  const man = film({ action: 'a man waits under the rain' })
  assert.doesNotMatch(frameText(man, man.shots[0]), /Nobody is in/)
  assert.deepEqual(readFlawsCheck('{"people": 1, "extra_hand": false}', man, man.shots[0]), [])
})

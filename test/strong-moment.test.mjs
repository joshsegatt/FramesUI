// @ts-check
import assert from 'node:assert/strict'
import test from 'node:test'
import { cinemaCaption } from '../src/engine/cinema.mjs'
import { cloudText, frameText, motionText } from '../src/engine/director.mjs'

const film = (/** @type {any} */ shot, /** @type {any} */ more = {}) => /** @type {any} */ ({
  look: 'gritty 16mm film.',
  cast: [
    { id: 'c1', name: 'Lia', look: 'a girl', traits: { face: 'oval face', hair: 'dark ponytail', outfit: 'gray hoodie', movement: 'walks with long, steady steps' } },
    { id: 'c2', name: 'Rui', look: 'a man', traits: { face: 'square face', hair: 'short hair', outfit: 'brown coat' } },
  ],
  places: [{ id: 'p1', name: 'House', look: 'an old house' }],
  shots: [{ seconds: 4, size: 'wide', camera: 'static', place: 'p1', cast: ['c1'], action: 'Lia sprints down the hall', after: 'cut', ...shot }],
  ...more,
})
const moves = (/** @type {any} */ shot, /** @type {any} */ more) => (p => motionText(p, p.shots[0]))(film(shot, more))
const card = (/** @type {any} */ shot, /** @type {any} */ more) => (p => JSON.parse(cinemaCaption(p, p.shots[0])))(film(shot, more))
const doers = (/** @type {any} */ j) => j.events.map((/** @type {any} */ e) => e.contained_actions[0]?.action ?? '')

test('o auge, o ângulo e o que precisa aparecer vão a todo modelo de vídeo, também num plano fechado', () => {
  const strong = { peak: 'the wall bursts behind her.', angle: 'low', needs: ['Lia wears a full breathing mask'] }
  for (const size of ['wide', 'medium', 'close']) {
    const p = film({ ...strong, size })
    for (const text of [motionText(p, p.shots[0]), cloudText(p, p.shots[0], /** @type {any} */ ({ first: true }), []), cinemaCaption(p, p.shots[0])]) {
      assert.match(text, /the wall bursts behind her/)
      assert.match(text, /low angle/)
      assert.match(text, /full breathing mask/)
      assert.ok(!/undefined|\.\.|  /.test(text), text)
    }
  }
  // Num rosto não cabe o motorista de um carro.
  assert.ok(!moves({ size: 'close', needs: ['A driver sits at the wheel'] }).includes('driver'))
})

test('o jeito de andar da ficha não contradiz a ação, e o que desaba não é proibido', () => {
  assert.doesNotMatch(moves({}), /steady steps/)
  assert.match(moves({ action: 'Lia walks down the hall' }), /steady steps/)
  assert.match(moves({ action: 'Lia waits by the door' }), /steady steps/)
  assert.doesNotMatch(moves({ peak: 'the ceiling falls' }), /never change/)
  assert.match(moves({ peak: 'the ceiling falls' }), /stays in this same place/)
  assert.match(moves({}), /never change/)
})

test('a ficha do FastPAN2 leva a emoção e dá a ação a quem a faz', () => {
  const two = card({ cast: ['c1', 'c2'], action: 'Rui slams the door while Lia watches', peak: 'the glass of the door bursts', feel: { c1: 'fear' } })
  assert.match(two.events[0].event_description, /Lia is [^.]*fear/)
  assert.deepEqual(doers(two).map((/** @type {string} */ a) => a.match(/Subject\d/)?.[0]), ['Subject2', undefined, 'Subject2'])
  assert.match(doers(card({ action: 'She opens the door' }))[0], /Subject1/)
  assert.doesNotMatch(doers(card({ cast: ['c1', 'c2'], action: 'Luiza opens the door' }))[0], /Subject/)
})

test('o plano só para numa pose quando termina em corte', () => {
  const last = (/** @type {string} */ after) => JSON.stringify(card({ peak: 'the wall bursts', after }).events[2])
  assert.match(last('cut'), /still pose/)
  assert.doesNotMatch(last('continue'), /still pose|holds/)
})

test('o plano fechado do produto, ou sem ninguém, não pede um rosto', () => {
  const ad = { studio: 'ad', product: 'a red bottle' }
  for (const [shot, more, want] of /** @type {[any, any, RegExp][]} */ ([[{ cast: [], product: true }, ad, /close-up[^.]*the product/i], [{ cast: ['c1'], product: true }, ad, /close-up[^.]*the product/i], [{ cast: [] }, {}, /close-up[^.]*the subject/i]])) {
    const p = film({ size: 'close', action: 'The bottle turns slowly', ...shot }, more)
    for (const text of [frameText(p, p.shots[0], false, !!shot.product), motionText(p, p.shots[0]), cinemaCaption(p, p.shots[0])]) {
      assert.match(text, want)
      assert.doesNotMatch(text, /close-up[^.]*\bface\b|whole head/i)
    }
  }
  assert.match(moves({ size: 'close' }), /face of Lia fills/)
})

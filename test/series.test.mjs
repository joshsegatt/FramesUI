import assert from 'node:assert/strict'
import { test } from 'node:test'
import { directorPrompt } from '../src/engine/director.mjs'
import { asEpisode, carried, episodeText, MAX_PAST, nextEpisode, readPast, retold } from '../src/engine/series.mjs'

const shot = (/** @type {any} */ s) => ({ seconds: 4, size: 'medium', camera: 'static', place: 'p1', cast: ['c1'], action: 'Helena opens the letter', beat: 'Ela lê a carta', after: 'cut', ...s })
const before = /** @type {any} */ ({
  title: 'A carta', logline: 'Helena descobre quem é o pai.', genre: 'drama', look: 'warm 35mm film', studio: 'drama', set: { light: 'blinds' },
  thing: { name: 'letter', look: 'a yellow letter with a red wax seal' },
  cast: [{ id: 'c1', name: 'Helena', look: 'a woman in her forties', traits: { hair: 'long black hair' }, voice: 'low and calm' }, { id: 'c2', name: 'Rui', look: 'a tall man' }],
  places: [{ id: 'p1', name: 'Sala', look: 'an old living room' }],
  shots: [shot({}), shot({ cast: ['c2'], line: { who: 'c2', text: 'Você não devia ter lido isso.' } })],
})
const doc = { plan: before, sheets: { c1: 'helena.png', p1: 'sala.png' }, elements: { c1: 'e1' } }

test('o episódio seguinte sabe o número dele e o que já aconteceu', () => {
  const two = nextEpisode(doc)
  assert.deepEqual(two, { n: 2, past: [{ title: 'A carta', story: 'Helena descobre quem é o pai.' }] })
  const three = nextEpisode({ plan: { ...before, title: 'O pai', logline: 'Rui foge.' }, episode: two })
  assert.equal(three.n, 3)
  assert.deepEqual(three.past.map(p => p.title), ['A carta', 'O pai'])
  let far = /** @type {any} */ ({ plan: before })
  for (let i = 0; i < 12; i++) far = { plan: before, episode: nextEpisode(far) }
  assert.deepEqual([far.episode.n, far.episode.past.length], [13, MAX_PAST])
  assert.deepEqual(readPast([null, { title: 'x' }, { story: 3 }, { story: 'ok' }]), [{ title: '', story: 'ok' }])
  assert.deepEqual(readPast('x'), [])
})

test('o pedido leva a história e a última fala, com o número certo de cada episódio', () => {
  const text = episodeText(before, { n: 4, past: [{ title: 'Dois', story: 'b' }, { title: 'Três', story: 'c' }] })
  assert.match(text, /episode 4 of a series/)
  assert.match(text, /Episode 2, "Dois": b\nEpisode 3, "Três": c/)
  assert.match(text, /Ela lê a carta \(Rui: "Você não devia ter lido isso\."\)/)
  assert.ok(directorPrompt('x', '9:16', 30, [], text).includes(text))
})

test('ninguém muda de um episódio para o outro: ficha, voz, visual, luz, objeto e folha são os de antes', () => {
  const plan = /** @type {any} */ ({
    ...before, title: 'O pai', look: 'cold blue digital', set: undefined, thing: undefined,
    cast: [{ id: 'c1', name: 'Marta', look: 'a new neighbor' }, { id: 'c2', name: 'helena', look: 'a blonde girl', traits: { hair: 'blonde' }, voice: 'loud' }],
    places: [{ id: 'p1', name: 'Rua', look: 'a street' }, { id: 'p2', name: 'Sala', look: 'a modern room' }],
    shots: [shot({ cast: ['c2'], action: 'Helena burns the letter' })],
  })
  const made = asEpisode(plan, before)
  assert.equal(made.look, before.look)
  assert.deepEqual(made.set, before.set)
  assert.deepEqual(made.thing, before.thing)
  assert.deepEqual(made.cast[1], { id: 'c2', name: 'helena', look: 'a woman in her forties', traits: { hair: 'long black hair' }, voice: 'low and calm' })
  assert.equal(made.cast[0].look, 'a new neighbor')
  assert.equal(made.places[1].look, 'an old living room')
  assert.deepEqual(carried(made, doc), { sheets: { c2: 'helena.png', p2: 'sala.png' }, elements: { c2: 'e1' } })
  assert.deepEqual(asEpisode({ ...plan, set: { light: 'spot' } }, before).set, { light: 'spot' }, 'a luz escolhida agora vence')
  assert.equal(asEpisode({ ...plan, shots: [shot({ action: 'Helena runs' })] }, before).thing, undefined)
})

test('o que o episódio novo repete volta ao modelo com o plano e o momento', () => {
  const told = shot({ action: 'Helena opens the yellow envelope beside the kitchen window' })
  const last = { ...before, shots: [told, before.shots[1]] }
  assert.equal(retold({ ...before, shots: [told, shot({ action: 'Rui comes in', line: before.shots[1].line })] }, last).length, 2, 'a ação e a fala')
  assert.match(retold(last, last)[0], /^Shot 1 repeats a moment of the last episode/)
  assert.notEqual(retold(last, last, true)[0], retold(last, last)[0], 'a segunda vez é dita de outro jeito: o mesmo pedido traria a mesma resposta')
  assert.doesNotMatch([...retold(last, last), ...retold(last, last, true)].join(' '), /yellow envelope/, 'a ação citada era copiada')
  // Os dois casos reais: a cena muda repetida palavra por palavra ganha uma fala e continua repetida; o gesto com outra fala é outro momento.
  const real = (/** @type {any} */ was, /** @type {any} */ now) => retold({ ...before, shots: [shot(now)] }, { ...before, shots: [shot(was)] }).length
  const door = 'Mateo stands in the hallway, staring at the closed wooden door, his hand trembling as he reaches for the handle'
  assert.equal(real({ action: door }, { action: door, line: { who: 'c1', text: 'Lucía, abre la puerta.' } }), 1)
  assert.equal(real({ action: 'Helena looks up sharply, her expression hardening', line: { who: 'c1', text: 'Você está me traindo?' } }, { action: 'Helena looks up sharply, her expression hardening as she speaks', line: { who: 'c1', text: 'Você quer comprar meu silêncio?' } }), 0)
  // Um gesto curto volta com outra fala, e é outro momento; a mesma cena inteira com outra fala, não.
  const gesture = shot({ action: 'Helena looks up sharply, her expression hardening', line: { who: 'c1', text: 'Quem é você?' } })
  const old = { ...before, shots: [gesture, { ...told, line: { who: 'c1', text: 'Enfim.' } }] }
  const later = (/** @type {any} */ s) => retold({ ...before, shots: [s] }, old).length
  assert.equal(later({ ...gesture, line: { who: 'c1', text: 'Então foi você.' } }), 0)
  assert.equal(later({ ...gesture, line: null }), 1)
  assert.equal(later({ ...told, line: { who: 'c1', text: 'Outra carta.' } }), 1)
  assert.deepEqual(retold({ ...before, shots: [shot({ action: 'Rui slams the front door and leaves' })] }, last), [])
})

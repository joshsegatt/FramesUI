// @ts-check
import assert from 'node:assert/strict'
import test from 'node:test'
import { clipDue, dropOwn, editKept, editShot, fitClips, moveShot, pickVersion, restyle, versionsOf, withOwn, withProduct, withSheet, withSong } from '../src/engine/director.mjs'
import { isCovered, MAX_OWN, ownParts, ownPrompt, songGivesWay, withCovered } from '../src/engine/own.mjs'
import { filmLength, trimOf } from '../src/engine/trim.mjs'

const shot = (/** @type {any} */ s) => ({ seconds: 3, size: 'medium', camera: 'static', place: 'p1', cast: ['c1'], action: 'x', beat: '', after: 'cut', ...s })
const film = (/** @type {any[]} */ ...shots) =>
  /** @type {any} */ ({ plan: { look: 'a', cast: [{ id: 'c1' }], places: [{ id: 'p1' }], shots: shots.map(shot) }, sheets: { c1: 'c.png', p1: 'p.png' }, frames: ['1.png', '2.png', '3.png'], odd: [null, 'torto', null], clips: ['1.mp4', '2.mp4', '3.mp4'], film: 'filme.mp4' })

test('a chave de baixar a música aparece só onde o filme a usa, e segue o vídeo', () => {
  const of = (/** @type {string | undefined} */ studio, /** @type {any} */ more = {}) => ({ plan: { studio }, song: {}, ...more })
  for (const [doc, makes, want] of /** @type {[any, boolean, boolean][]} */ ([
    [of('ad'), true, true], [of(undefined), true, true], [of('cinema', { cut: { sound: 'simple' } }), true, true],
    [of('cinema', { cut: { sound: 'fast' } }), true, false], [of('cinema', { cut: { sound: 'fast' } }), false, true],
    [of('anime'), true, false], [of('anime', { cut: { plain: true } }), true, true], [of('anime', { uncut: true }), true, true],
    [of('drama'), true, false], [of('clip'), true, false], [{ plan: { studio: 'ad' }, song: null }, true, false],
  ])) assert.equal(songGivesWay(doc, makes), want, JSON.stringify([doc, makes]))
  const on = withCovered(film({}, {}, {}), '2.mp4', true)
  assert.deepEqual([isCovered(on, '2.mp4'), isCovered(on, '1.mp4'), isCovered(on, null), on.film], [true, false, false, undefined])
  assert.deepEqual([moveShot(on, 1, 0).covered, withCovered(withCovered(on, '2.mp4', true), '2.mp4', false).covered], [['2.mp4'], []])
})

test('o vídeo da pessoa vira o plano, cortado no tempo do roteiro, e o de antes fica guardado', () => {
  const doc = withOwn(film({}, {}, {}), 1, { frame: 'eu.png', clip: 'eu.mp4', seconds: 8 })
  assert.deepEqual([doc.frames[1], doc.clips[1], doc.odd[1], doc.film], ['eu.png', 'eu.mp4', null, undefined])
  assert.deepEqual(trimOf(doc, 1), [0, 3])
  assert.equal(filmLength(doc), 9)
  const before = versionsOf(doc, 1).find(v => v.clip === '2.mp4')
  assert.ok(before)
  assert.equal(pickVersion(doc, 1, before.n).clips[1], '2.mp4')
  // Mais curto que o plano: entra inteiro, e o filme conta o tempo dele.
  const short = withOwn(film({}, {}, {}), 1, { frame: 'eu.png', clip: 'eu.mp4', seconds: 1.5 })
  assert.equal(trimOf(short, 1), null)
  assert.equal(filmLength(short), 7.5)
})

test('a foto vira o primeiro quadro: o vídeo sai para ser filmado a partir dela', () => {
  const doc = withOwn(film({}, {}, {}), 1, { frame: 'eu.png' })
  assert.deepEqual([doc.frames[1], doc.clips[1]], ['eu.png', null])
})

test('o que é da pessoa não some nem fica velho quando o filme muda', () => {
  const doc = withOwn(film({}, {}, {}), 1, { frame: 'eu.png', clip: 'eu.mp4', seconds: 3 })
  assert.equal(editShot(doc, 1, { action: 'y' }).clips[1], 'eu.mp4')
  assert.equal(editKept(doc, 1, { cast: [] }).clips[1], 'eu.mp4')
  const sheet = withSheet(doc, 'c1', 'nova.png')
  assert.deepEqual([clipDue(sheet, 0), clipDue(sheet, 1)], [true, false])
  const look = restyle(doc, 'outro visual')
  assert.deepEqual([look.frames, look.clips], [[null, 'eu.png', null], [null, 'eu.mp4', null]])
  const clip = { ...doc, plan: { ...doc.plan, studio: 'clip', shots: doc.plan.shots.map((/** @type {any} */ s) => ({ ...s, sings: true })) } }
  assert.deepEqual(withSong(clip, null).clips, [null, 'eu.mp4', null])
  // Com a foto, o texto novo pede outro vídeo, mas a foto fica.
  const photo = { ...withOwn(film({}, {}, {}), 1, { frame: 'eu.png' }), clips: ['1.mp4', 'novo.mp4', '3.mp4'] }
  const next = editShot(photo, 1, { action: 'y' })
  assert.deepEqual([next.frames[1], next.clips[1]], ['eu.png', null])
})

test('um plano que continuava do anterior passa a cortar, e movido também', () => {
  const doc = withOwn(film({ after: 'continue' }, {}, {}), 1, { frame: 'eu.png', clip: 'eu.mp4', seconds: 3 })
  assert.equal(doc.plan.shots[0].after, 'cut')
  const chain = withOwn(film({}, { after: 'continue' }, {}), 0, { frame: 'eu.png', clip: 'eu.mp4', seconds: 3 })
  // [eu, a→b] vira [a, eu, b]: a não continua no vídeo da pessoa.
  const moved = moveShot(chain, 0, 1)
  assert.deepEqual([moved.plan.shots[0].after, moved.clips[1], moved.frames[1]], ['cut', 'eu.mp4', 'eu.png'])
  // A pessoa mandou continuar: aí o plano é feito do último quadro do anterior.
  assert.equal(editShot(doc, 0, { after: 'continue' }).clips[1], null)
})

test('tirar devolve o plano ao modelo e solta o que continuava dele', () => {
  const doc = dropOwn({ ...withOwn(film({}, { after: 'continue' }, {}), 1, { frame: 'eu.png', clip: 'eu.mp4', seconds: 3 }), frames: ['1.png', 'eu.png', 'fim.png'], clips: ['1.mp4', 'eu.mp4', '3.mp4'] }, 1)
  assert.deepEqual([doc.frames, doc.clips], [['1.png', null, null], ['1.mp4', null, null]])
  assert.ok(versionsOf(doc, 1).some(v => v.clip === 'eu.mp4'))
})

test('os pedaços cobrem o trecho inteiro sem sobra nem buraco, e um 4K vai em pedaços menores', () => {
  for (const [width, height, fps, picture, from] of [[1920, 1080, 30, 9.37, 0], [3840, 2160, 60, 47.2, 12.25], [640, 360, 24, 0.6, 0], [1080, 1920, 29.97, 20.3, 0.25]]) {
    const parts = ownParts({ width, height, picture, frames: Math.round(picture * fps) }, from)
    let at = from
    for (const p of parts) {
      assert.ok(Math.abs(p.start - at) < 1e-9 && p.duration > 0)
      assert.ok(width * height * 12 * fps * p.duration < 4e9, `${width}x${height}: ${p.duration} s de uma vez`)
      at += p.duration
    }
    assert.ok(Math.abs(at - from - Math.min(MAX_OWN, picture - from)) < 1e-9)
  }
})

test('o corte no formato do filme fica dentro da imagem, do lado escolhido', () => {
  for (const at of [0, 0.5, 1])
    for (const [width, height] of [[1080, 1920], [1920, 1080], [1280, 704], [333, 777]]) {
      const g = ownPrompt('v.mp4', { start: 0, duration: 1 }, { width, height }, [1280, 704], at, 't', true)
      const [s, c] = [g.sized.inputs, g.cut.inputs]
      assert.ok(s.width >= 1280 && s.height >= 704 && c.x >= 0 && c.y >= 0 && c.x + 1280 <= s.width && c.y + 704 <= s.height)
      assert.ok(Math.abs(s.width / s.height / (width / height) - 1) < 0.01)
      if (at === 1) assert.equal(c.y + 704, s.height)
    }
  assert.equal(ownPrompt('v.mp4', { start: 4, duration: 4 }, { width: 100, height: 100 }, [1280, 704], 0, 't', false).still, undefined)
})

test('com o vídeo da pessoa, os planos mudos ganham silêncio', () => {
  const [a, b] = fitClips([{ file: 'a', width: 1280, height: 704, duration: 3, audio: false }, { file: 'eu', width: 1280, height: 704, duration: 2, audio: true, cloud: true }])
  assert.deepEqual([a.silent, b.silent], [3, undefined])
})

test('outro produto: no plano que parte da foto da pessoa, é o vídeo que fica velho, e a recusa não vira aprovação', () => {
  const doc = { ...withOwn(film({}, { product: true }, {}), 1, { frame: 'eu.png' }), clips: ['1.mp4', '2b.mp4', '3.mp4'], marks: { '2b.mp4': 'no' } }
  const next = withProduct(/** @type {any} */ (doc), { file: 'b.png' })
  assert.deepEqual([next.marks, clipDue(next, 1)], [{ '2b.mp4': 'old' }, true])
})

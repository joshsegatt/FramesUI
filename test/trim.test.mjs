// @ts-check
import assert from 'node:assert/strict'
import test from 'node:test'
import { fitClips, joinPrompt, keepVersion, moveShot, pickVersion } from '../src/engine/director.mjs'
import { wholeEdit } from '../src/engine/filmsound.mjs'
import { captionsOf, cutFilm, editSeconds, FX_KEYS } from '../src/engine/montage.mjs'
import { filmLength, fitTrim, onWhole, shotLength, trimFacts, trimOf, withTrim } from '../src/engine/trim.mjs'

const shot = (/** @type {any} */ s) => ({ seconds: 5, size: 'medium', camera: 'static', place: 'p1', cast: ['c1'], action: 'x', beat: '', after: 'cut', ...s })
const film = (/** @type {any[]} */ ...shots) => /** @type {any} */ ({ plan: { shots: shots.map(shot) }, frames: ['1.png', '2.png', '3.png'], odd: [null, null, null], clips: ['1.mp4', '2.mp4', '3.mp4'], film: 'filme.mp4' })

test('o corte cabe no vídeo, nunca some e o vídeo inteiro não é um corte', () => {
  assert.deepEqual(fitTrim([1.234, 3.456], 5), [1.23, 3.46])
  assert.equal(fitTrim([0, 5], 5), null)
  assert.deepEqual(fitTrim([-2, 90], 5), null)
  assert.deepEqual(fitTrim([3, 90], 5), [3, 5])
  assert.deepEqual(fitTrim([4.9, 5], 5), [4.5, 5])
  assert.deepEqual(fitTrim([2, 1], 5), [2, 2.5])
  for (const bad of [null, 'x', [], [1], [NaN, 2], [1, 2, 3].slice(0, 1)]) assert.equal(fitTrim(bad, 5), null)
  assert.equal(fitTrim([0, 0.3], 0.4), null)
  // Pedido depois do último quadro (o som era mais longo): fica o fim da imagem.
  assert.deepEqual(fitTrim([5.1, 5.6], 5), [4.5, 5])
})

test('o corte é do vídeo: vai com ele para outra posição, volta com a versão e não passa ao refeito', () => {
  let doc = withTrim(film({}, {}, {}), 1, [1, 3.5])
  assert.equal(doc.film, undefined)
  assert.equal(shotLength(doc, 1), 2.5)
  assert.equal(filmLength(doc), 12.5)
  assert.deepEqual(trimOf(moveShot(doc, 1, 0), 0), [1, 3.5])
  // Refeito: nasce inteiro, e a versão de antes volta cortada como estava.
  const again = { ...keepVersion(doc, 1), clips: ['1.mp4', 'novo.mp4', '3.mp4'] }
  assert.equal(trimOf(again, 1), null)
  assert.deepEqual(trimOf(pickVersion(again, 1, 1), 1), [1, 3.5])
  doc = withTrim(doc, 1, null)
  assert.equal(filmLength(doc), 15)
  assert.equal(withTrim({ ...doc, clips: [null, null, null] }, 0, [1, 2]).trims?.['null'], undefined)
})

/** Medidas de um plano de alguns segundos, com uma fala e um golpe. @param {number} seconds @param {number} fps @param {number} [contact] @returns {any} */
const facts = (seconds, fps, contact) => {
  const n = Math.round(seconds * fps)
  return { fps, frames: n, width: 704, height: 1280, motion: Array.from({ length: n }, (_, i) => (Math.abs(i - n / 2) < 2 ? 0.08 : 0.004 + (i % 7) * 0.002)), focus: Array.from({ length: n }, () => [0.6, 0.3]), sound: Array.from({ length: Math.round(seconds * 50) }, (_, i) => (i > 60 && i < 130 ? 0.1 + (i % 5) * 0.01 : 0.002)), ...(contact === undefined ? {} : { contact }) }
}

test('a montagem de qualquer corte fica dentro dele, no drama e na luta', () => {
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let round = 0; round < 400; round++) {
    const fps = [16, 24, 25][round % 3]
    const studio = round % 2 ? 'drama' : 'anime'
    const plan = /** @type {any} */ ({ studio, cast: [], places: [], shots: [0, 1, 2].map(i => shot(studio === 'drama' ? { line: i < 2 ? { who: 'c1', text: 'Ninguém me ouviu gritar.' } : null } : { fx: [...FX_KEYS, undefined][Math.floor(rnd() * 5)] })) })
    const whole = plan.shots.map(() => facts(5, fps, studio === 'anime' && rnd() < 0.5 ? 10 + Math.floor(rnd() * 60) : undefined))
    const trims = plan.shots.map(() => (rnd() < 0.8 ? fitTrim([rnd() * 4.8, rnd() * 5], 5) : null))
    const edit = onWhole(cutFilm(plan, whole.map((/** @type {any} */ f, /** @type {number} */ i) => trimFacts(f, trims[i])), { captions: captionsOf(plan) }), trims)
    const said = JSON.stringify({ round, trims })
    for (const s of edit.steps) {
      const [a, b] = trims[s.src] ?? [0, 5]
      assert.ok(Number.isInteger(s.n) && s.n > 0 && s.from <= s.to + 1e-9, said + JSON.stringify(s))
      assert.ok(s.from >= a - 1 / fps && s.to <= b + 1 / fps, said + JSON.stringify(s))
    }
    for (const s of edit.sounds) {
      const [a, b] = trims[s.src] ?? [0, 5]
      assert.ok(s.seconds > 0 && s.at >= 0 && s.from >= a - 1 / fps && s.from + s.seconds <= b + 0.06, said + JSON.stringify(s))
    }
    for (const c of edit.captions) assert.ok(c.to > c.from && c.from >= 0, said)
  }
})

test('o som do Cinema conta o tempo dos pedaços', () => {
  const trims = [fitTrim([1, 3], 5), null]
  const edit = onWhole(wholeEdit([facts(5, 24), facts(5, 24)].map((f, i) => trimFacts(f, trims[i]))), trims)
  assert.equal(editSeconds(edit), 7)
  assert.deepEqual([edit.steps[0].from, edit.steps[0].to, edit.steps[1].from], [1, 3, 0])
})

test('juntar: só o plano cortado passa pelo corte, com a voz e o tamanho dele', () => {
  const trim = /** @type {[number, number]} */ ([1, 3])
  const plain = joinPrompt(['a.mp4', 'b.mp4'])
  assert.ok(!JSON.stringify(plain).includes('Video Slice'))
  const cut = joinPrompt([{ file: 'a.mp4', trim }, 'b.mp4'])
  assert.deepEqual(cut.cut0.inputs, { video: ['shot0', 0], start_time: 1, duration: 2, strict_duration: false })
  assert.deepEqual([cut.join.inputs['videos.video0'], cut.join.inputs['videos.video1']], [['cut0', 0], ['shot1', 0]])
  // Outro tamanho e mudo num filme com som: o que é acertado é o pedaço.
  const mixed = joinPrompt(fitClips([{ file: 'a.mp4', width: 704, height: 1280, duration: 5, audio: true }, { file: 'b.mp4', width: 720, height: 1280, duration: 2, audio: false, trim }]))
  assert.deepEqual([mixed.parts1.inputs.video, mixed.quiet1.inputs.duration], [['cut1', 0], 2])
  // As vozes por cima da trilha também são só as do pedaço.
  const song = { audio: 's.mp3', start: 0, seconds: 7, voices: true }
  const under = joinPrompt([{ file: 'a.mp4', trim }, { file: 'b.mp4', silent: 2, trim }, 'c.mp4'], song)
  assert.deepEqual(under.said0.inputs, { audio: ['voice0', 0], start_index: 1, duration: 2 })
  assert.deepEqual([under.voices1.inputs.audio1, under.voices1.inputs.audio2, under.voices2.inputs.audio1, under.mix.inputs.audio1], [['said0', 0], ['voice1', 0], ['voices1', 0], ['voices2', 0]])
})

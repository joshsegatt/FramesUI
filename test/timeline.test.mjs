// @ts-check
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { mp4Info } from '../src/engine/mp4.mjs'
import { editTimeline, joinedTimeline, timelineXml } from '../src/engine/timeline.mjs'

const media = (/** @type {any} */ m = {}) => ({ name: '01.mp4', url: 'file://localhost/C:/a/01.mp4', seconds: 5, width: 1280, height: 704, channels: 0, ...m })
const numbers = (/** @type {string} */ xml, /** @type {string} */ tag) => [...xml.matchAll(new RegExp(`<${tag}>(\\d+)</${tag}>`, 'g'))].map(m => Number(m[1]))

test('planos juntados: cada corte no seu lugar, sem somar o erro do arredondamento', () => {
  const t = joinedTimeline(Array.from({ length: 9 }, (_, i) => ({ file: `${i}.mp4`, from: i, seconds: 1.02 })), 24)
  assert.equal(t.pieces.reduce((n, p) => n + p.n, 0), Math.round(9 * 1.02 * 24))
  assert.deepEqual(t.pieces[2], { file: '2.mp4', from: 2, n: 24 })
})

test('montagem: o que segue direto é um corte só, e a tela preta não tem vídeo', () => {
  const steps = [{ src: 0, from: 0, to: 1, n: 24 }, { src: 0, from: 1, to: 2, n: 24, zoom: [1.2, 1.2] }, { src: 1, from: 0.5, to: 1, n: 12 }, { src: 0, from: 3, to: 3, n: 6 }, { src: 0, from: 0, to: 0, n: 10, flash: 'black' }]
  const t = editTimeline(/** @type {any} */ ({ fps: 24, steps }), ['a.mp4', 'b.mp4'])
  assert.deepEqual(t.pieces, [{ file: 'a.mp4', from: 0, n: 48 }, { file: 'b.mp4', from: 0.5, n: 12 }, { file: 'a.mp4', from: 3, n: 6 }, { file: null, from: 0, n: 10 }])
})

test('o XML: posições em quadros, som do filme ligado, som dos planos desligado e nome seguro', () => {
  const timeline = { fps: 24, pieces: [{ file: 'a', from: 1, n: 48 }, { file: null, from: 0, n: 10 }, { file: 'b', from: 4.9, n: 24 }, { file: 'a', from: 0, n: 12 }] }
  const film = media({ name: 'film.mp4', seconds: 94 / 24, channels: 2 })
  const xml = timelineXml({ title: 'Mar & "Sal" <3', width: 1280, height: 704, timeline, media: { a: media({ channels: 1 }), b: media({ name: '02.mp4' }) }, film })
  assert.match(xml, /<name>Mar &#38; &#34;Sal&#34; &#60;3<\/name>/)
  const [video, audio] = [xml.slice(xml.indexOf('<video><format>'), xml.indexOf('\n<audio>')), xml.slice(xml.indexOf('\n<audio>'))]
  assert.deepEqual(numbers(video, 'start'), [0, 58, 82])
  assert.deepEqual(numbers(video, 'end'), [48, 82, 94])
  // O segundo passaria do fim do vídeo de 5 s: recua até caber.
  assert.deepEqual(numbers(video, 'in'), [24, 96, 0])
  assert.deepEqual(numbers(video, 'out'), [72, 120, 12])
  assert.equal(audio.match(/<track>/g)?.length, 3)
  assert.equal(audio.match(/<enabled>TRUE/g)?.length, 2)
  assert.equal(audio.match(/<enabled>FALSE/g)?.length, 2)
  // Cada arquivo é descrito uma vez.
  assert.equal(xml.match(/<pathurl>/g)?.length, 3)
  assert.match(timelineXml({ title: 'x', width: 1, height: 1, timeline: { ...timeline, fps: 30000 / 1001 }, media: {}, film }), /<timebase>30<\/timebase><ntsc>TRUE/)
})

test('vídeo de outro ritmo: o lugar é contado no filme e o pedaço, no vídeo', () => {
  const xml = timelineXml({ title: 'x', width: 1, height: 1, timeline: { fps: 24, pieces: [{ file: 'a', from: 1, n: 24 }] }, media: { a: media({ fps: 16.004 }) }, film: media({ fps: 24 }) })
  assert.deepEqual([numbers(xml, 'start'), numbers(xml, 'end'), numbers(xml, 'in'), numbers(xml, 'out')], [[0], [24], [16], [32]])
  assert.match(xml, /<pathurl>[^<]+<\/pathurl><rate><timebase>16<\/timebase><ntsc>FALSE<\/ntsc><\/rate><duration>80</)
})

test('vídeo mudo não tem canal de som', () => {
  assert.equal(mp4Info(readFileSync('src/renderer/assets/studio/camera-static.mp4'))?.channels, 0)
})

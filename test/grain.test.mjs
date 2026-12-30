import assert from 'node:assert/strict'
import test from 'node:test'
import { GRAIN, grainPrompt } from '../src/engine/grain.mjs'

test('grão: entra em cada parte do filme, com a seed da parte, e o vídeo sai dele', () => {
  const g = grainPrompt('filme.mp4', { start: 2, duration: 2 }, 5, 'abc')
  assert.deepEqual(g.grain.inputs, { image: ['in', 0], seed: 5, strength: GRAIN })
  assert.deepEqual([g.film.inputs.file, g.part.inputs.start_time, g.made.inputs.images, g.save.inputs.video, g.save.inputs.filename_prefix], ['filme.mp4 [output]', 2, ['grain', 0], ['made', 0], 'Frames_part_abc'])
})

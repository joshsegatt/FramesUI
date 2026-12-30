import assert from 'node:assert/strict'
import test from 'node:test'
import { outOfMemory } from '../src/engine/client.mjs'
import { expectedSeconds, filmingSeconds } from '../src/engine/pace.mjs'
import { makeSmaller, smallerAsk } from '../src/engine/smaller.mjs'

const done = (/** @type {number} */ at, /** @type {number} */ seconds, more = {}) => /** @type {any} */ ({ file: `${at}.png`, at, seed: at, seconds, steps: 8, width: 1000, height: 1000, params: { kind: 'image', request: { template: 'z', format: '1:1' } }, ...more })
const ask = { key: 'image:z', format: '1:1', pixels: 1_000_000 }

test('tempo: só com dois resultados parecidos, pelo meio deles, e do mesmo modelo', () => {
  assert.equal(expectedSeconds([], ask), null)
  assert.equal(expectedSeconds([done(1, 4)], ask), null)
  assert.equal(expectedSeconds([done(3, 4), done(2, 40), done(1, 5)], ask), 5, 'a que abriu o modelo não puxa a conta')
  assert.equal(expectedSeconds([done(2, 4), done(1, 4)], { ...ask, key: 'image:outro' }), null)
  assert.equal(expectedSeconds([done(2, 4, { tool: 'upscale' }), done(1, 4, { tool: 'edit' })], ask), null)
})

test('tempo: acompanha o trabalho, e as imagens de um pedido só contam como um', () => {
  // Cada imagem do pedido é anotada num instante quase igual, às vezes no milissegundo seguinte.
  const pair = [done(9001, 8), done(9000, 8, { file: 'b.png', seed: 9001 }), done(1, 8), done(1, 8, { file: 'c.png' })]
  assert.equal(expectedSeconds(pair, { ...ask, count: 2 }), 8)
  assert.equal(expectedSeconds(pair, ask), 4)
  assert.equal(expectedSeconds([done(2, 10), done(1, 10)], { ...ask, count: 4 }), null, 'longe demais do que já foi feito')
  const clips = [done(2, 60, { duration: 5, params: { kind: 'app', request: { template: 'v', format: '16:9' } } }), done(1, 60, { duration: 5, params: { kind: 'app', request: { template: 'v', format: '16:9' } } })]
  assert.equal(expectedSeconds(clips, { key: 'app:v', format: '16:9', pixels: 0, duration: 3 }), 36)
  assert.equal(expectedSeconds(clips, { key: 'app:v', format: '9:16', pixels: 0, duration: 3 }), null)
})

test('faltou memória: menos imagens, depois rascunho, depois desiste; o pedido guardado acompanha', async () => {
  const full = Object.assign(new Error('cheia'), { full: true })
  assert.equal(outOfMemory(full), true)
  assert.equal(outOfMemory(new Error('outro')), false)
  const seen = /** @type {any[]} */ ([])
  const signal = new AbortController().signal
  const input = { batch: 4, quality: 'full', params: { kind: 'image', request: { batch: 4, quality: 'full', seed: 1 } } }
  const made = await makeSmaller(input, signal, async i => {
    seen.push([i.batch, i.quality])
    if (i.quality !== 'draft') throw full
    return i
  })
  assert.deepEqual(seen, [[4, 'full'], [2, 'full'], [1, 'full'], [1, 'draft']])
  assert.deepEqual(made.smaller, ['fewer', 'draft'])
  assert.deepEqual(made.params.request, { batch: 1, quality: 'draft', seed: 1 })
  assert.equal(input.batch, 4, 'o pedido de quem chamou não muda')
  await assert.rejects(makeSmaller({ quality: 'draft' }, signal, async () => { throw full }), /cheia/)
  let tries = 0
  await assert.rejects(makeSmaller(input, signal, async () => { tries++; throw new Error('outro erro') }), /outro erro/)
  assert.equal(tries, 1)
  await assert.rejects(makeSmaller(input, AbortSignal.abort(), async () => { tries++; throw full }), /cheia/)
  assert.equal(tries, 2, 'cancelado não tenta de novo')
  assert.deepEqual(smallerAsk({ best: true, batch: 4 }), { best: true, batch: 4, quality: 'draft', params: undefined, smaller: ['draft'] })
})

test('filmar planos: só os do Studio, do mesmo nível e do modelo mais recente, pela duração', () => {
  const shot = (/** @type {any} */ more) => /** @type {any} */ ({ kind: 'video', file: 'x', director: 'f', shot: 0, model: 'FastPAN2', width: 1280, height: 704, duration: 3, seconds: 60, seed: 1, at: 1, ...more })
  const small = { width: 832, height: 480, seconds: 24 }
  const list = [shot({}), shot({ seconds: 66 }), shot(small), shot(small), shot({ tool: 'cloud', seconds: 900 }), shot({ shot: undefined, seconds: 900 }), shot({ model: 'Wan 2.2 5B', seconds: 900 })]
  assert.equal(filmingSeconds(list, { draft: false, duration: 10 }), 210)
  assert.equal(filmingSeconds(list, { studio: 'ad', draft: true, duration: 10 }), 80)
  assert.equal(filmingSeconds(list.slice(1), { draft: false, duration: 10 }), null, 'um só não é medida')
  assert.equal(filmingSeconds(list, { studio: 'drama', draft: false, duration: 10 }), null)
})

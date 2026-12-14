import assert from 'node:assert/strict'
import test, { mock } from 'node:test'
import { downloadText, paceText, speedometer } from '../src/engine/speed.mjs'

const GB = 1e9
test('texto do download: velocidade e tempo que falta', () => {
  assert.equal(downloadText({ index: 1, count: 3, received: GB, total: 4 * GB, speed: 50e6 }), 'File 1 of 3 · 25% · 50\u00a0MB/s · 1\u00a0min\u00a0left')
  assert.equal(paceText({ received: 0, total: 9 * GB, speed: 1.2e6 }), ' · 1.2\u00a0MB/s · 2\u00a0h\u00a05\u00a0min\u00a0left')
  assert.equal(paceText({ received: 0, total: GB, speed: null }), '', 'ainda medindo')
  assert.equal(paceText({ received: 1, total: GB, speed: 0 }), ' · waiting for the connection')
  assert.equal(paceText({ received: 0, total: 0, speed: 0 }), ' · waiting for the connection', 'sem resposta do servidor')
  assert.equal(paceText({ received: GB, total: GB, speed: 0 }), '', 'terminado')
})

test('velocímetro: média dos últimos segundos, contando só o que chegou agora', () => {
  mock.timers.enable({ apis: ['setInterval'] })
  const said = []
  const m = speedometer(p => said.push(p.speed))
  m.onProgress({ received: 5 * GB, total: 9 * GB }) // retomado: os 5 GB de antes não são velocidade
  for (let s = 1; s <= 8; s++) {
    if (s <= 2) m.onProgress({ received: 5 * GB + s * 1e6, total: 9 * GB })
    mock.timers.tick(1000)
  }
  m.stop()
  mock.timers.reset()
  assert.deepEqual(said.slice(0, 3), [null, null, 1e6])
  assert.equal(said.at(-1), 0, 'sem nada chegando por 5 segundos')
})

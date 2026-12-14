import assert from 'node:assert/strict'
import test from 'node:test'
import { rightVersions } from '../src/engine/image.mjs'
import { fitOf } from '../src/renderer/fit.ts'

const GB = 2 ** 30
const level = (gb, vram, ram) => fitOf(gb * GB, vram, ram)?.level

test('cabe na placa: o motor carrega por partes, então o download pode passar do tamanho dela', () => {
  assert.equal(level(11.3, 8, 32), 'ok', 'Z-Image em 8 GB (medido)')
  assert.equal(level(16.9, 8, 32), 'ok', 'Wan 2.2 5B em 8 GB (medido)')
  assert.match(fitOf(11.3 * GB, 8, 32).text, /one part at a time/)
  assert.doesNotMatch(fitOf(5 * GB, 8, 32).text, /parte/)
  assert.equal(level(16.9, 8, 16), 'slow', 'pouca memória no PC para guardar o resto')
  assert.equal(level(14, 8, 16), 'slow')
  assert.equal(level(20, 8, 32), 'slow')
  assert.equal(level(44, 16, 32), 'slow', 'LTX 2.3 em 16 GB (medido)')
  assert.equal(level(50, 16, 32), 'no')
  assert.equal(level(20, 24, 16), 'ok', 'inteiro na placa não depende da memória do PC')
  assert.equal(fitOf(5 * GB, 0, 32), null, 'placa desconhecida não promete nada')
})

test('versão certa do modelo: compacta na placa comum, inteira quando cabe ou em Máxima qualidade', () => {
  const pair = (full, compact) => [{ name: 'image_z_image_turbo_int8', size: 11.3 * GB, missing: compact }, { name: 'outro', size: GB, missing: 1 }, { name: 'image_z_image_turbo', size: 19.4 * GB, missing: full }]
  const names = (...a) => rightVersions(...a).map(m => m.name)
  assert.deepEqual(names(pair(3, 3), 16, 'auto'), ['image_z_image_turbo_int8', 'outro'])
  assert.deepEqual(names(pair(3, 3), 24, 'auto'), ['outro', 'image_z_image_turbo'])
  assert.deepEqual(names(pair(3, 3), 16, 'max'), ['outro', 'image_z_image_turbo'])
  assert.deepEqual(names(pair(3, 3), 24, 'economy'), ['image_z_image_turbo_int8', 'outro'])
  assert.equal(names(pair(0, 0), 16, 'auto').length, 3, 'a que já foi baixada não some')
})

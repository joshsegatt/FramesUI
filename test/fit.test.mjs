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

test('primeiro modelo indicado: nunca um de licença que limita o uso comercial, mesmo sendo o menor', async () => {
  const { LICENSE_NOTES } = await import('../src/engine/image.mjs')
  const { RESTRICTED, starterOf } = await import('../src/renderer/fit.ts')
  assert.deepEqual(Object.keys(LICENSE_NOTES).sort(), [...RESTRICTED].sort(), 'as duas listas andam juntas')
  const list = [
    { name: 'image_anima_base_v1', size: 5.4 * GB },
    { name: 'image_z_image_turbo_int8', size: 11.3 * GB },
    { name: 'image_flux2_klein_text_to_image', size: 15.9 * GB },
  ]
  assert.equal(starterOf(list, 16, 32)?.name, 'image_z_image_turbo_int8')
  assert.equal(starterOf(list, 4, 8)?.name, 'image_z_image_turbo_int8', 'nada cabe bem: o menor de uso livre, não o Anima')
})
test('primeiro modelo em placa de até 8 GB: o FLUX.2 Klein (os arquivos do Editar), que já serve às ferramentas', async () => {
  const { starterOf } = await import('../src/renderer/fit.ts')
  const list = [
    { name: 'image_z_image_turbo_int8', size: 11.3 * GB },
    { name: 'image_flux2_klein_text_to_image', size: 9.4 * GB },
  ]
  assert.equal(starterOf(list, 8, 16)?.name, 'image_flux2_klein_text_to_image')
  assert.equal(starterOf(list, 6, 16)?.name, 'image_flux2_klein_text_to_image')
  assert.equal(starterOf(list, 12, 32)?.name, 'image_z_image_turbo_int8', 'placa maior: o Z-Image, como antes')
})

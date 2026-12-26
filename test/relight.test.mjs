// @ts-check
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { graphInFile, withTextOf } from '../src/engine/history.mjs'
import { carryLight } from '../src/engine/relight.mjs'

/** Imagem de 4 bytes por pixel. @param {number} width @param {number} height @param {(x: number, y: number) => number} value */
const pic = (width, height, value) => ({ width, height, data: Uint8Array.from({ length: width * height * 4 }, (_, i) => (i % 4 === 3 ? 255 : value((i >> 2) % width, Math.floor((i >> 2) / width)))) })
const at = (/** @type {{ data: Uint8Array | Buffer, width: number }} */ p, /** @type {number} */ x, /** @type {number} */ y) => p.data[(y * p.width + x) * 4]

test('a luz nova vai para a foto inteira com o detalhe da original', () => {
  // Riscas de um pixel, que somem ao diminuir, e a luz nova com metade do brilho.
  const photo = pic(90, 60, x => (x % 2 ? 140 : 100))
  const out = carryLight(photo, pic(30, 20, () => 60))
  assert.deepEqual([out.width, out.height, out.data.length], [90, 60, 90 * 60 * 4])
  assert.ok(at(out, 45, 30) - at(out, 44, 30) > 14, 'as riscas voltaram')
  assert.ok(at(out, 45, 30) - at(out, 44, 30) < 26, 'com a força da luz nova, que é metade')
  let sum = 0
  for (let i = 0; i < out.data.length; i += 4) sum += out.data[i]
  assert.ok(Math.abs(sum / (90 * 60) - 60) < 1.5, 'o brilho médio é o da luz nova')
})

test('sem luz nova a foto volta igual, e tamanhos que não dividem certo não falham', () => {
  const photo = pic(97, 61, (x, y) => 40 + x + y)
  const same = carryLight(photo, pic(97, 61, (x, y) => 40 + x + y))
  assert.deepEqual([...same.data], [...photo.data])
  assert.equal(carryLight(photo, pic(32, 32, () => 0)).data.length, 97 * 61 * 4)
})

test('o resultado regravado guarda o pedido ao motor', () => {
  const block = (/** @type {string} */ type, /** @type {string} */ text) => {
    const b = Buffer.alloc(12 + text.length)
    b.writeUInt32BE(text.length)
    b.write(type + text, 4, 'latin1')
    return b
  }
  const png = (/** @type {Buffer[]} */ ...inside) => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), block('IHDR', 'x'.repeat(13)), ...inside, block('IEND', '')])
  const graph = { 1: { class_type: 'SaveImage', inputs: {} } }
  const made = withTextOf(png(block('tEXt', `prompt\0${JSON.stringify(graph)}`), block('IDAT', 'a')), png(block('IDAT', 'grande')))
  assert.deepEqual(graphInFile(made), graph)
  assert.equal(made.toString('latin1').split('IDAT').length, 2)
  assert.ok(made.includes('grande'))
})

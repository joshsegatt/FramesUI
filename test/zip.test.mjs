import assert from 'node:assert/strict'
import test from 'node:test'
import { crc32, zipStore } from '../src/engine/zip.mjs'

/** Lê um zip sem compressão de volta pelo diretório central: nome, conteúdo e CRC de cada arquivo. */
function readZip(zip) {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
  const end = zip.length - 22
  assert.equal(v.getUint32(end, true), 0x06054b50, 'fim do diretório central no lugar')
  const count = v.getUint16(end + 10, true)
  let at = v.getUint32(end + 16, true)
  const out = []
  for (let i = 0; i < count; i++) {
    assert.equal(v.getUint32(at, true), 0x02014b50)
    const crc = v.getUint32(at + 16, true)
    const size = v.getUint32(at + 20, true)
    const nameLen = v.getUint16(at + 28, true)
    const local = v.getUint32(at + 42, true)
    const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLen))
    assert.equal(v.getUint32(local, true), 0x04034b50)
    const skip = 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true)
    const data = zip.subarray(local + skip, local + skip + size)
    out.push({ name, data, crc, utf8: (v.getUint16(at + 8, true) & 0x0800) !== 0 })
    at += 46 + nameLen
  }
  return out
}

test('zip: CRC-32 do zip (o valor de referência de "123456789")', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926)
  assert.equal(crc32(new Uint8Array()), 0)
})

test('zip: os arquivos voltam inteiros, na ordem, com nome em UTF-8', () => {
  const files = [
    { name: '01.jpg', data: Uint8Array.from([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]) },
    { name: '02.jpg', data: new Uint8Array(5000).map((_, i) => i % 251) },
    { name: 'legenda é.txt', data: new TextEncoder().encode('Três dicas.\n\n#plantas') },
  ]
  const back = readZip(zipStore(files, new Date(2026, 11, 18, 10, 30)))
  assert.deepEqual(back.map(f => f.name), files.map(f => f.name))
  back.forEach((f, i) => {
    assert.deepEqual([...f.data], [...files[i].data])
    assert.equal(f.crc, crc32(files[i].data))
    assert.ok(f.utf8)
  })
})

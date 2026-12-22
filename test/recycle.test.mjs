import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { readIndex, restoreFiles } from '../src/engine/recycle.mjs'

const index = (/** @type {string} */ from, /** @type {number} */ at, version = 2) => {
  const name = Buffer.from(`${from}\0`, 'utf16le')
  const head = Buffer.alloc(version === 2 ? 28 : 24)
  head.writeBigInt64LE(BigInt(version), 0)
  head.writeBigInt64LE((BigInt(at) + 11_644_473_600_000n) * 10_000n, 16)
  if (version === 2) head.writeUInt32LE(name.length / 2, 24)
  return Buffer.concat([head, version === 2 ? name : Buffer.concat([name, Buffer.alloc(520 - name.length)])])
}
const folder = (/** @type {import('node:test').TestContext} */ t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-bin-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
/** Põe na Lixeira de mentira, no formato do sistema. @param {string} bin @param {string} id @param {string} from @param {number} at @param {string} text */
const bin = (bin, id, from, at, text) => {
  if (process.platform === 'win32') {
    writeFileSync(path.join(bin, `$I${id}.png`), index(from, at))
    writeFileSync(path.join(bin, `$R${id}.png`), text)
  } else {
    for (const d of ['info', 'files']) mkdirSync(path.join(bin, d), { recursive: true })
    writeFileSync(path.join(bin, 'info', `${id}.trashinfo`), `[Trash Info]\nPath=${from.split('/').map(encodeURIComponent).join('/')}\nDeletionDate=${new Date(at).toISOString().slice(0, 19)}\n`)
    writeFileSync(path.join(bin, 'files', id), text)
  }
}

test('índice da Lixeira: versões 1 e 2, com acento, e o que não é índice', () => {
  for (const v of [1, 2]) assert.deepEqual(readIndex(index('D:\\Usuário\\árvore 1.png', 1_766_000_000_000, v)), { from: 'D:\\Usuário\\árvore 1.png', at: 1_766_000_000_000 })
  assert.equal(readIndex(Buffer.alloc(10)), null)
  assert.equal(readIndex(Buffer.alloc(600, 9)), null)
})

test('desfazer: volta o apagado por último, não grava por cima e diz o que não voltou', t => {
  const dir = folder(t)
  const trash = path.join(dir, 'bin')
  mkdirSync(trash)
  const [a, b, c] = ['maçã.png', 'b.png', 'c.png'].map(f => path.join(dir, 'out', f))
  bin(trash, 'OLD', a, 1_766_000_000_000, 'velho')
  bin(trash, 'NEW', a, 1_766_000_100_000, 'novo')
  bin(trash, 'BBB', b, 1_766_000_000_000, 'da lixeira')
  mkdirSync(path.join(dir, 'out'))
  writeFileSync(b, 'já está aqui')
  assert.deepEqual([...restoreFiles([a, b, c], trash)], [a, b])
  assert.equal(readFileSync(a, 'utf8'), 'novo')
  assert.equal(readFileSync(b, 'utf8'), 'já está aqui')
  assert.equal(existsSync(c), false)
  // O velho continua na Lixeira; o que voltou saiu dela.
  rmSync(a)
  assert.deepEqual([...restoreFiles([a], trash)], [a])
  assert.equal(readFileSync(a, 'utf8'), 'velho')
})

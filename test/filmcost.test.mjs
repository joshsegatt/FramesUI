import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { filmCost, overCap } from '../src/engine/cloudprice.mjs'
import { filmBook } from '../src/engine/filmcost.mjs'

const none = new Set()
const withBook = fn => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'frames-custo-'))
  try {
    const file = path.join(folder, 'film-costs.json')
    fn(filmBook(file), file)
  } finally {
    rmSync(folder, { recursive: true })
  }
}
const row = (order, cost, film = 'f1') => ({ film, order, cost })

test('teto: o pedido a caminho já conta, e o que passaria não é anotado', () =>
  withBook(book => {
    const live = new Set(['a', 'b'])
    book.setCap('f1', 1)
    book.take('k1', row('a', 0.6), [], live)
    assert.throws(() => book.take('k2', row('b', 0.6), [], live))
    assert.deepEqual(filmCost(book.read(), 'f1', [], live), { spent: 0, waiting: 0.6, doubt: 0, cap: 1 })
    book.take('k2', row('b', 0.4), [], live) // chega ao teto certinho
    assert.throws(() => book.take('k3', row('c', 0.01), [], live))
    book.take('k4', row('d', 5, 'f2'), [], live) // outro filme, sem teto
    book.setCap('f1', null)
    book.take('k3', row('c', 0.01), [], live)
  }))

test('custo real no lugar do aceito, recusa devolve, falha sem cobrança vale zero, e sem resposta fica o aceito', () =>
  withBook(book => {
    for (const [k, o] of [['k1', 'a'], ['k2', 'b'], ['k3', 'c'], ['k4', 'd'], ['k5', 'e']]) book.take(k, row(o, 1), [], none)
    book.settle('a', 0.8)
    book.settle('b', 0)
    book.settle('c', null)
    book.free('k4')
    // e: sem resposta e fora da lista de espera; pode ter sido cobrado, então conta.
    assert.deepEqual(filmCost(book.read(), 'f1', [], none), { spent: 2.8, waiting: 0, doubt: 1, cap: null })
  }))

test('o mesmo pedido mandado de novo com a mesma chave conta uma vez', () =>
  withBook(book => {
    book.setCap('f1', 1)
    book.take('k1', row('a', 0.7), [], none)
    book.take('k1', row('b', 0.7), [], none)
    assert.equal(filmCost(book.read(), 'f1', [], none).spent, 0.7)
    book.settle('b', 0.5)
    assert.equal(filmCost(book.read(), 'f1', [], none).spent, 0.5)
  }))

test('filme de antes: vale o que o Histórico guarda, sem contar duas vezes; apagar o vídeo não devolve', () =>
  withBook(book => {
    const history = [{ director: 'f1', order: 'antigo', cost: 0.3 }, { director: 'f1', order: 'a', cost: 0.5 }, { director: 'f2', order: 'z', cost: 9 }, { director: 'f1' }, { cost: 4 }, { director: 'f1', order: 'b', cost: -5 }, { director: 'f1', order: 'c', cost: 'x' }]
    book.take('k1', row('a', 0.6), history, none)
    book.settle('a', 0.5)
    assert.equal(filmCost(book.read(), 'f1', history, none).spent, 0.8)
    assert.equal(filmCost(book.read(), 'f1', [], none).spent, 0.5)
    book.setCap('f1', 1)
    assert.throws(() => book.take('k2', row('b', 0.3), history, none))
  }))

test('teto zero não deixa pagar nada; centavos de arredondamento não barram; arquivo estragado não trava', () =>
  withBook((book, file) => {
    book.setCap('f1', 0)
    assert.throws(() => book.take('k', row('a', 0.01), [], none))
    assert.equal(overCap({ spent: 0.1 + 0.2, waiting: 0, doubt: 0, cap: 0.3 }, 0), 0)
    writeFileSync(file, '{ quebrado')
    assert.deepEqual(book.read(), { caps: {}, paid: {} })
    book.setCap('f1', 2)
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).caps.f1, 2)
  }))

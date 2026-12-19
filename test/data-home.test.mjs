// A pasta de dados (framesHome/pickHome): a Frames que já existe ganha do disco com mais espaço, senão uma atualização
// (ou a instalação do motor ao lado ocupando o disco) faria o app abrir numa pasta vazia, sem histórico nem motor.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pickHome } from '../src/engine/install.mjs'

const GB = 2 ** 30
const C = { root: 'C:\\', free: 50 * GB }
const D = { root: 'D:\\', free: 400 * GB }
const E = { root: 'E:\\', free: 900 * GB }
/** Disco falso: só estes arquivos e pastas existem. @param {string[][]} parts */
const disk = (...parts) => {
  const files = new Set(parts.map(p => path.join(...p)))
  return (/** @type {string} */ file) => files.has(file)
}
const home = (/** @type {{ root: string }} */ d) => path.join(d.root, 'Frames')

test('PC novo: Frames no disco com mais espaço', () => {
  assert.equal(pickHome([C, D, E], disk()), home(E))
  assert.equal(pickHome([C], disk()), home(C))
  assert.equal(pickHome([], disk()), home(C), 'sem disco nenhum lido: C:')
})

test('a Frames que já existe ganha de um disco com mais espaço', () => {
  assert.equal(pickHome([C, D, E], disk([D.root, 'Frames', 'data', 'frames-history.json'])), home(D), 'histórico em D:, E: com mais espaço')
  assert.equal(pickHome([C, D, E], disk([C.root, 'Frames', 'engine'])), home(C), 'só o ComfyUI em C:')
  assert.equal(pickHome([C, D, E], disk([C.root, 'Frames', 'engine-frames'])), home(C), 'só o Frames Engine em C:')
  assert.equal(pickHome([C, D, E], disk([C.root, 'Frames', 'data'])), home(C), 'só os dados em C:')
})

test('duas Frames: a com histórico; no empate, o disco com mais espaço', () => {
  assert.equal(pickHome([C, D, E], disk([C.root, 'Frames', 'data', 'frames-history.json'], [E.root, 'Frames', 'engine'])), home(C), 'histórico vale mais que motor')
  assert.equal(pickHome([C, D, E], disk([C.root, 'Frames', 'engine'], [D.root, 'Frames', 'engine'])), home(D))
})

test('pasta Frames vazia ou com outro nome não conta', () => {
  assert.equal(pickHome([C, D, E], disk([C.root, 'Frames'], [C.root, 'Frames-switch', 'data'])), home(E))
})

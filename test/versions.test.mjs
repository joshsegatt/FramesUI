import assert from 'node:assert/strict'
import test from 'node:test'
import { backTarget, versionsOf } from '../src/renderer/versions.ts'

test('versões: a corrente de edições; o quadro e o GIF de um vídeo não entram na faixa dele', () => {
  const list = [
    { file: 'gif', parent: 'v' },
    { file: 'quadro-editado', parent: 'quadro' },
    { file: 'quadro', parent: 'v' },
    { file: 'v2', parent: 'v', kind: 'video' },
    { file: 'v', kind: 'video' },
  ]
  const names = f => {
    const { chain, next } = versionsOf(list, f)
    return [chain.map(e => e.file), next.map(e => e.file)]
  }
  assert.deepEqual(names('v'), [['v'], ['v2']])
  assert.deepEqual(names('v2'), [['v', 'v2'], []])
  assert.deepEqual(names('quadro'), [['quadro'], ['quadro-editado']])
  assert.equal(backTarget(list, list[1], 'original')?.file, 'quadro')
  assert.equal(backTarget(list, list[2], 'previous'), null)
})

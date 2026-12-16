import assert from 'node:assert/strict'
import test from 'node:test'
import { starterOf } from '../src/renderer/fit.ts'
import { search } from '../src/renderer/search.ts'

test('busca: todas as palavras, sem acento nem maiúscula', () => {
  const list = ['Uma raposa vermelha na neve', 'Farol ao pôr do sol', 'raposa e farol']
  const find = q => search(list, q, x => x)
  assert.deepEqual(find('NEVE raposa'), [list[0]])
  assert.deepEqual(find('por do sol'), [list[1]])
  assert.deepEqual(find('raposa'), [list[0], list[2]])
  assert.deepEqual(find('raposa gato'), [])
  assert.equal(find('  '), list, 'sem busca, a mesma lista')
})

test('primeira imagem: o modelo indicado cabe na placa; sem nenhum que caiba, o menor de uso livre', () => {
  const GB = 2 ** 30
  const list = [{ name: 'image_anima_base_v1', size: 5.4 * GB }, { name: 'image_z_image_turbo_int8', size: 11.3 * GB }, { name: 'outro', size: 3 * GB }]
  assert.equal(starterOf(list, 16, 32).name, 'image_z_image_turbo_int8')
  assert.equal(starterOf(list, 8, 32).name, 'image_z_image_turbo_int8')
  assert.equal(starterOf(list, 4, 16).name, 'outro', 'o Anima cabe, mas a licença dele não permite uso comercial')
  assert.equal(starterOf(list, 2, 4).name, 'outro')
  assert.equal(starterOf([], 16, 32), undefined)
})

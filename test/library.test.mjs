import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { freeName, kindOf, libraryPath, slug } from '../src/engine/library.mjs'

const names = { image: 'Imagens', video: 'Vídeos', gif: 'GIFs' }
const at = new Date(2026, 11, 16, 14, 3, 22)

test('pasta de resultados: separada por tipo e mês, com data, hora e o começo do pedido', () => {
  assert.equal(libraryPath('D:/FramesUI', { file: 'Frames_00518_.png', prompt: 'uma raposa na neve, 4 opções' }, { names, byMonth: true, at }), path.join('D:/FramesUI', 'Imagens', '2026-12', '2026-12-16 14-03-22 uma raposa na neve 4 opções.png'))
  assert.equal(libraryPath('D:/FramesUI', { file: 'Frames_00012.mp4', prompt: 'ondas', kind: 'video' }, { names, byMonth: false, at }), path.join('D:/FramesUI', 'Vídeos', '2026-12-16 14-03-22 ondas.mp4'))
  assert.equal(libraryPath('D:/x', { file: 'Frames_loop_00001_.gif', prompt: 'ondas', tool: 'loop' }, { names, byMonth: true, at }), path.join('D:/x', 'GIFs', '2026-12', '2026-12-16 14-03-22 ondas.gif'))
  assert.equal(kindOf({ file: 'a.webp', tool: 'loop' }), 'gif', 'WebP animado vai com os GIFs')
})

test('pasta de resultados: nome que o Windows aceita, mesmo com pedido estranho', () => {
  assert.equal(slug('a "neon" sign: OPEN / 24h?'), 'a neon sign OPEN 24h')
  assert.equal(slug('CON'), '', 'nome reservado do Windows sai')
  assert.equal(slug(''), '')
  assert.ok(slug('palavra '.repeat(30)).length <= 60)
  assert.equal(libraryPath('C:/r', { file: 'x.png', prompt: '' }, { names, byMonth: false, at }), path.join('C:/r', 'Imagens', '2026-12-16 14-03-22.png'))
})

test('pasta de resultados: nome repetido ganha (2), (3)', () => {
  const have = new Set(['a.png', 'a (2).png'])
  assert.equal(freeName('a.png', p => have.has(p)), 'a (3).png')
  assert.equal(freeName('b.png', p => have.has(p)), 'b.png')
})

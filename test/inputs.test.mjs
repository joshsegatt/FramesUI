import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inputsIn, usedIn } from '../src/engine/inputs.mjs'

test('os arquivos de partida são achados em qualquer lugar do documento', () => {
  const person = 'frames_pessoa_1798600000000_a1b2c3_rosto-1-2-3-4.png'
  const found = inputsIn({
    startImage: 'frames_editar_1798600000000_a1b2c3.jpg',
    graph: { 1: { inputs: { image: 'frames_pintura_1.png [input]' } } },
    url: 'frames://input/frames_guia_1_b1.webp',
    text: JSON.stringify({ image: 'frames_imagem_1.jpeg' }), // um fluxo guardado como texto, com as aspas escapadas
    cast: [{ photo: person }],
    song: { audioName: 'frames_audio_1.m4a' },
    bytes: new Uint8Array(3),
  })
  assert.deepEqual([...found].sort(), ['frames_audio_1.m4a', 'frames_editar_1798600000000_a1b2c3.jpg', 'frames_guia_1_b1.webp', 'frames_imagem_1.jpeg', person, 'frames_pintura_1.png'].sort())
})

test('o que ainda é usado vale escrito em qualquer caixa', () => {
  assert.deepEqual([...usedIn({ a: 'FRAMES_Imagem_1.PNG', b: ['frames_imagem_1.png'] })], ['frames_imagem_1.png'])
})

test('resultado, arquivo da pessoa e valor vazio não são arquivos de partida', () => {
  for (const v of ['Frames_00001_.png', 'minha foto.jpg', '../../frames_.. /x.png', '', null, undefined, {}]) assert.deepEqual([...inputsIn(v)], [])
})

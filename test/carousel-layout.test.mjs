import assert from 'node:assert/strict'
import test from 'node:test'
import { fit, ink, layout, luminance, margin, wrap } from '../src/renderer/carousel/layout.ts'

// Cada letra mede 0,55 do tamanho (perto da Geist): basta para provar a quebra e o encaixe.
const measure = (text, size) => text.length * size * 0.55

test('texto do carrossel: quebra por palavra e corta com hífen a palavra que não cabe', () => {
  assert.deepEqual(wrap('três hábitos para manhãs melhores', 300, 40, 800, measure), ['três hábitos', 'para manhãs', 'melhores'])
  const long = wrap('Donaudampfschifffahrtsgesellschaft', 200, 40, 800, measure)
  assert.ok(long.length > 1 && long.slice(0, -1).every(l => l.endsWith('-')), 'palavra alemã comprida quebra com hífen')
  assert.ok(long.every(l => measure(l, 40) <= 200 || l.length <= 3))
})

test('texto do carrossel: o maior tamanho que cabe; não coube, avisa em vez de vazar', () => {
  const ok = fit('Salve para amanhã', 900, 110, 50, 3, 800, measure)
  assert.equal(ok.tooLong, false)
  assert.ok(ok.lines.length <= 3)
  const big = fit('uma frase muito comprida '.repeat(12), 900, 110, 50, 3, 800, measure)
  assert.equal(big.tooLong, true)
})

test('texto do carrossel: dentro da margem segura; a capa dentro do recorte 3:4 do perfil', () => {
  const W = 1080
  const H = 1350
  const cover = layout({ role: 'cover', headline: '3 hábitos para manhãs melhores', place: 'top', width: W, height: H, measure })
  const crop = (H - (W * 4) / 3) / 2
  assert.ok(cover.box.y >= margin(W, H) + crop - 1, 'o título da capa não fica na faixa que o perfil corta')
  const point = layout({ role: 'point', headline: '1. Beba água', body: 'O corpo acorda com sede: um copo antes do café ajuda.', place: 'bottom', width: W, height: H, measure })
  assert.ok(point.box.y + point.box.h <= H - margin(W, H))
  assert.ok(point.body && point.body.size < point.head.size)
})

test('texto do carrossel: claro no fundo escuro, escuro no claro, e degradê quando nenhum dos dois lê bem', () => {
  assert.deepEqual(ink(luminance(10, 10, 20)), { color: '#ffffff', scrim: false })
  assert.deepEqual(ink(luminance(245, 240, 230)), { color: '#111111', scrim: false })
  assert.equal(ink(luminance(128, 128, 128)).scrim, true, 'cinza do meio: nenhum dos dois chega a 7:1')
  // Folhagem: média do meio, muito detalhe. Texto branco com degradê, nunca escuro por cima do detalhe.
  assert.deepEqual(ink(luminance(150, 170, 120), 0.2), { color: '#ffffff', scrim: true })
  assert.deepEqual(ink(luminance(245, 240, 230), 0.2), { color: '#ffffff', scrim: true }, 'claro mas agitado: também branco com degradê')
  assert.deepEqual(ink(luminance(10, 10, 20), 0.2), { color: '#ffffff', scrim: true })
})

test('capa quadrada: o título fica dentro do recorte 3:4 que o perfil mostra (corta dos lados)', () => {
  const square = layout({ role: 'cover', headline: 'Regue com sabedoria no verão', place: 'bottom', width: 1080, height: 1080, measure })
  const crop = (1080 - (1080 * 3) / 4) / 2
  assert.ok(square.box.x >= crop, 'começa depois do corte da esquerda')
  assert.ok(square.box.x + square.box.w <= 1080 - crop, 'termina antes do corte da direita')
  const point = layout({ role: 'point', headline: 'Regue cedo', place: 'top', width: 1080, height: 1080, measure })
  assert.ok(point.box.w > square.box.w, 'só a capa estreita')
})

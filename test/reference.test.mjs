import assert from 'node:assert/strict'
import test from 'node:test'
import { MAX_REFS, referencePrompt, referenceText, refSize } from '../src/engine/reference.mjs'

test('referências: a identidade vem antes do pedido; estilo e produto depois, cada um com o número da sua foto', () => {
  const text = referenceText('the person fishing on a small boat on a lake.', ['style', 'character', 'product'])
  assert.ok(text.startsWith('Image 2 shows a person. Show this exact same person'), text)
  assert.ok(text.includes('The person fishing on a small boat on a lake. Render it in the same style as image 1'), text)
  assert.ok(text.endsWith('The product is exactly the product from image 3, with the same shape, colors and label.'), text)
  assert.ok(!/mask|white/i.test(text), 'palavras que o Klein entende errado (ver edit.mjs)')
})

test('referências: cada foto entra perto de 1 milhão de pixels, na proporção dela e em múltiplos de 32', () => {
  assert.deepEqual(refSize(1280, 704), { width: 1376, height: 768 })
  assert.deepEqual(refSize(720, 926), { width: 896, height: 1152 })
})

test('referências: o pedido encadeia as fotos nos dois lados e gera do zero no tamanho pedido', () => {
  const g = referencePrompt({
    refs: [
      { image: 'a.png', kind: 'character', width: 1024, height: 1024 },
      { image: 'b.jpg', kind: 'style', width: 2048, height: 1024 },
    ],
    encoder: 'qwen_3_4b_fp8_mixed.safetensors',
    text: 'a man reading',
    seed: 7,
    width: 1216,
    height: 832,
  })
  assert.deepEqual(g.ref2Yes.inputs.conditioning, ['ref1Yes', 0])
  assert.deepEqual(g.ref2No.inputs.conditioning, ['ref1No', 0])
  assert.deepEqual(g.guide.inputs.positive, ['ref2Yes', 0])
  assert.deepEqual(g.guide.inputs.negative, ['ref2No', 0])
  assert.deepEqual([g.start.inputs.width, g.start.inputs.height], [1216, 832])
  assert.equal(g.noise.inputs.noise_seed, 7)
  assert.equal(g.ref1In.inputs.image, 'a.png')
  assert.equal(g.model.inputs.unet_name, 'flux-2-klein-4b-fp8.safetensors')
  assert.equal(g.save.class_type, 'SaveImage')
  assert.throws(() => referencePrompt({ refs: [], encoder: 'x', text: 't', seed: 1, width: 64, height: 64 }), /From 1/)
  const many = Array.from({ length: MAX_REFS + 1 }, () => ({ image: 'a.png', kind: /** @type {const} */ ('style'), width: 64, height: 64 }))
  assert.throws(() => referencePrompt({ refs: many, encoder: 'x', text: 't', seed: 1, width: 64, height: 64 }), /From 1/)
})

test('quatro fotos: o estilo nunca fica na quarta posição, e o papel de cada foto acompanha', () => {
  const ref = (/** @type {any} */ kind, /** @type {string} */ image) => ({ image, kind, width: 1024, height: 1024 })
  const g = /** @type {any} */ (referencePrompt({ refs: [ref('character', 'a'), ref('character', 'b'), ref('product', 'c'), ref('style', 'd')], encoder: 'e', text: 'x', seed: 1, width: 1024, height: 1024 }))
  assert.deepEqual([1, 2, 3, 4].map(i => g[`ref${i}In`].inputs.image), ['a', 'b', 'd', 'c'])
  assert.match(JSON.stringify(g), /product from image 4/)
  assert.match(JSON.stringify(g), /same style as image 3/)
  const asked = (/** @type {any} */ last) => JSON.stringify(referencePrompt({ refs: [ref('character', 'a'), ref('character', 'b'), ref('product', 'c'), ref(last, 'd')], encoder: 'e', text: 'the mug from image 3 as in Photo 4, 3 cups, image 30', seed: 1, width: 1024, height: 1024 }))
  assert.match(asked('style'), /he mug from image 4 as in Photo 3, 3 cups, image 30/)
  assert.match(asked('product'), /he mug from image 3 as in Photo 4, 3 cups, image 30/)
})

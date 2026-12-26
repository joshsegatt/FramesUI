import assert from 'node:assert/strict'
import { test } from 'node:test'
import { IMAGE_SIZES } from '../src/engine/image.mjs'
import { FORMATS, linkIn, MAX_LINK, OPEN_PAGE, readRecipe, recipeLink } from '../src/engine/recipe.mjs'

const entry = (over = {}, request = {}) => ({
  file: 'Frames_1_.png', prompt: 'x', seed: 1125899906842624,
  params: { kind: 'image', ui: { prompt: 'a red fox & "snow" #1 — ação', style: 'Cinema' }, request: { template: 'image_z_image_turbo_int8', format: '4:5', quality: 'draft', steps: 8, cfg: 1.5, batch: 2, sampler: 'fast', negative: 'blur, 100%', ...request } },
  ...over,
})
const app = link => link.replace(`${OPEN_PAGE}#`, 'framesui://open?')

test('a receita vai no link e volta igual', () => {
  assert.deepEqual(readRecipe(app(recipeLink(entry()))), {
    template: 'image_z_image_turbo_int8', prompt: 'a red fox & "snow" #1 — ação', negative: 'blur, 100%', style: 'Cinema', seed: 1125899906842624,
    format: '4:5', quality: 'draft', steps: 8, cfg: 1.5, batch: 2, sampler: 'fast',
  })
})

test('pedido traduzido: vai o texto que o modelo leu, sem somar o estilo outra vez', () => {
  const got = readRecipe(app(recipeLink(entry({ english: 'a red fox, cinematic film still' }))))
  assert.equal(got.prompt, 'a red fox, cinematic film still')
  assert.equal(got.style, '')
})

test('Melhor resultado: a escolhida pode ser qualquer uma das opções, então o link pede todas', () => {
  assert.equal(readRecipe(app(recipeLink(entry({}, { best: true, batch: 1 })))).batch, 4)
})

test('o que depende de arquivo da pessoa não vira link, e pedido comprido avisa', () => {
  for (const e of [entry({ tool: 'edit' }), entry({ startImage: 'a.png' }), entry({}, { template: null }), entry({}, { guide: { kind: 'pose' } }), entry({}, { loras: [{ name: 'a' }] }), entry({ params: undefined }), { params: { kind: 'video', request: {} } }, null])
    assert.equal(recipeLink(e), null)
  assert.equal(recipeLink(entry({ english: 'a'.repeat(MAX_LINK) })), 'long')
})

test('link de fora: só os campos conhecidos, dentro dos limites', () => {
  const base = 'framesui://open?t=image_x&p=cat&s=1'
  assert.deepEqual(readRecipe(`${base}&n=99999&c=-4&b=50&f=__proto__&m=evil&q=x&run=1&image=C:/a.png`), {
    template: 'image_x', prompt: 'cat', negative: '', style: '', seed: 1, format: '1:1', quality: 'full', steps: 60, cfg: 0, batch: 4, sampler: 'balanced',
  })
  assert.equal(readRecipe('framesui://open?t=image_x&s=1&p=cat%00%E2%80%AEtac').prompt, 'cattac')
  for (const bad of ['framesui://run?t=a&p=b&s=1', 'https://open?t=a&p=b&s=1', 'framesui://open?t=../../x&p=b&s=1', 'framesui://open?t=a&s=1', 'framesui://open?t=a&p=b', 'framesui://open?t=a&p=b&s=1.5', 'framesui://open?t=a&p=b&s=-1', 'framesui://', '', null, `${base}${'a'.repeat(3000)}`])
    assert.equal(readRecipe(bad), null, String(bad).slice(0, 60))
})

test('os formatos do link são os da aba Imagem', () => assert.deepEqual(FORMATS, Object.keys(IMAGE_SIZES)))

test('acha o link no que o Windows passa ao programa', () => {
  assert.equal(linkIn(['app.exe', '--', 'framesui://open?t=a']), 'framesui://open?t=a')
  assert.equal(linkIn(['app.exe', '.']), undefined)
})

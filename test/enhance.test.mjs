import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canImprove, enhanceGraph, enhanceSystem, familyOf, readEnhanced, savedEnhance } from '../src/engine/enhance.mjs'

test('familyOf: o jeito de escrever vem da família do fluxo', () => {
  assert.equal(familyOf('image_z_image_turbo_int8'), 'zimage')
  assert.equal(familyOf('image_krea2_turbo_t2i_int8'), 'zimage')
  assert.equal(familyOf('image_qwen_image_2_1_turbo_t2i'), 'qwen')
  assert.equal(familyOf('image_flux2_klein_text_to_image'), 'flux2')
  assert.equal(familyOf('image_anima_base_v1'), 'other')
})

test('enhanceGraph: o texto entre aspas não passa pelo modelo', () => {
  const g = enhanceGraph('qwen3vl_4b_fp8_scaled.safetensors', 'krea2', 'placa escrito "BOM DIA" na porta', 'flux2')
  assert.equal(g.write.inputs.prompt, 'Request: placa escrito [T1] na porta\nDescription:')
  assert.equal(g.write.inputs.sampling_mode, 'off')
  assert.match(g.rules.inputs.value, /30 to 80 words/)
  assert.notEqual(enhanceSystem('zimage'), enhanceSystem('flux2'))
})

test('readEnhanced: devolve as aspas e tira o que sobra em volta', () => {
  const src = 'sign that says "OPEN" on a door'
  const got = readEnhanced('Description: A weathered wooden door with a small sign that reads [T1] in bold red letters, warm morning light, realistic photo.', src)
  assert.equal(got, 'A weathered wooden door with a small sign that reads "OPEN" in bold red letters, warm morning light, realistic photo.')
})

test('readEnhanced recusa o que não dá para usar', () => {
  const src = 'a "SALE" poster'
  assert.equal(readEnhanced('', src), null)
  assert.equal(readEnhanced('A bright orange retail poster with large bold letters, studio light, flat design.', src), null, 'perdeu o texto')
  assert.equal(readEnhanced('A poster with [T1] and [T2] in bold letters on an orange background, flat design.', src), null, 'inventou um texto')
  assert.equal(readEnhanced('一张橙色的海报，上面写着 [T1]，大号粗体字，平面设计风格，明亮的灯光。', src), null, 'outro alfabeto')
  assert.equal(readEnhanced(Array.from({ length: 300 }, () => 'word').join(' ') + ' [T1]', src), null, 'comprido demais')
  assert.equal(readEnhanced('Red fox.', 'a red fox sleeping in deep fresh snow under a pine tree at dawn'), null, 'curto demais')
})

test('as regras da reescrita não usam pedidos do banco do eval:image como exemplo (a medição ficaria viciada)', async () => {
  const { readFileSync } = await import('node:fs')
  const { cases } = JSON.parse(readFileSync(new URL('./image-evals/prompts.json', import.meta.url), 'utf8'))
  const rules = ['zimage', 'qwen', 'flux2', 'other'].map(f => enhanceSystem(/** @type {any} */ (f)).toLowerCase()).join('\n')
  for (const c of cases) {
    const words = c.prompt.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, ' ').split(/\s+/).filter(Boolean)
    // Qualquer sequência de 4 palavras do pedido (ignorando as muito comuns no começo) que apareça nas regras.
    for (let i = 0; i + 4 <= words.length; i++) {
      const run = words.slice(i, i + 4).join(' ')
      if (/^(a|an|the|of|in|on|with|and) /.test(run) && words.length > 4) continue
      assert.ok(!rules.includes(run), `caso ${c.id}: "${run}" está nas regras`)
    }
  }
})

test('canImprove: só os fluxos medidos', () => {
  assert.equal(canImprove('image_z_image_turbo_int8'), true)
  assert.equal(canImprove('image_z_image_turbo'), true)
  assert.equal(canImprove('image_flux2_klein_text_to_image'), true)
  assert.equal(canImprove('image_krea2_turbo_t2i_int8'), false, 'ainda não medido')
  assert.equal(canImprove('image_qwen_image_2_1_turbo_t2i'), false, 'ainda não medido')
})

test('savedEnhance: Usar configurações volta a chave do resultado', () => {
  assert.equal(savedEnhance({ template: 'image_z_image_turbo_int8', enhance: true }), true)
  assert.equal(savedEnhance({ template: 'image_z_image_turbo_int8', enhance: false }), false)
  assert.equal(savedEnhance({ template: 'image_flux2_klein_text_to_image' }), false, 'resultado de antes da chave: sem reescrita')
  assert.equal(savedEnhance({ template: 'image_krea2_turbo_t2i_int8', enhance: false }), null, 'fluxo sem a chave: não mexe')
  assert.equal(savedEnhance({ template: '', enhance: true }), null, 'modelo solto: não mexe')
})

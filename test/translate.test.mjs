import assert from 'node:assert/strict'
import test from 'node:test'
import { needsEnglish, readsChinese, readTranslation, translateGraph } from '../src/engine/translate.mjs'

const pt = text => needsEnglish(text, { ui: 'pt-BR' })
const en = text => needsEnglish(text, { ui: 'en' })

test('traduz o que não está em inglês, em qualquer idioma da interface', () => {
  for (const text of ['um gato laranja na praia', 'una mujer con paraguas rojo', 'un chat noir sur le toit', 'ein Mädchen mit roten Stiefeln', 'старый маяк', '夕暮れの東京、黒猫', '바다 위의 등대']) {
    assert.ok(pt(text), text)
    assert.ok(en(text), text)
  }
})

test('não mexe no que já está em inglês', () => {
  for (const text of ['a red fox in the snow, soft light', 'portrait of an old man, 85mm, f/1.8', 'a woman at a café in Paris', '', '1:1, 4k', 'a sign with the words "Bem-vindo ao sítio da vovó"']) {
    assert.ok(!pt(text), text)
    assert.ok(!en(text), text)
  }
  // Sem palavrinhas para decidir, vale o idioma da interface.
  assert.ok(pt('gato laranja'))
  assert.ok(!en('red fox, snow'))
})

test('chinês vai direto nos modelos que leem chinês', () => {
  assert.ok(!needsEnglish('樱花树下的女孩', { ui: 'zh-CN', chinese: true }))
  assert.ok(needsEnglish('樱花树下的女孩', { ui: 'zh-CN' }))
  assert.ok(needsEnglish('東京の黒猫', { ui: 'ja', chinese: true }), 'japonês não é chinês')
  assert.ok(readsChinese('image_z_image_turbo_int8') && readsChinese('video_wan2_2_5B_ti2v'))
  assert.ok(!readsChinese('image_anima_base_v1') && !readsChinese('juggernautXL_v8Rundiffusion.safetensors'))
})

test('trecho entre aspas volta como foi escrito', () => {
  const source = 'placa escrito "Bem-vindo, Josh" na (névoa:1.2)'
  const sent = translateGraph('x', 'y', source).write.inputs.prompt
  assert.ok(sent.includes('[T1]') && !sent.includes('Josh'))
  assert.equal(readTranslation('sign written [T1] in the (fog:1.2)', source), 'sign written "Bem-vindo, Josh" in the (fog:1.2)')
  assert.equal(readTranslation('sign in the fog', source), null, 'sumiu o trecho: não serve')
})

test('tradução de texto longo em japonês cabe no limite', () => {
  assert.ok(readTranslation('a black cat walks through a narrow alley wet with neon light, cinematic '.repeat(20), '夕暮れの路地を歩く黒猫、映画のような'.repeat(17)))
})

test('resposta que não serve é recusada', () => {
  assert.equal(readTranslation('', 'gato'), null)
  assert.equal(readTranslation(undefined, 'gato'), null)
  assert.equal(readTranslation('彩色风筝在天空中', 'pipa colorida no céu'), null, 'respondeu em chinês')
  assert.equal(readTranslation('The sea whispers '.repeat(20), 'gato'), null, 'desandou a escrever')
  assert.equal(readTranslation('彩色风筝在天空中 -> colorful kite in the sky', 'pipa colorida no céu'), 'colorful kite in the sky', 'copiou o formato dos exemplos')
  assert.equal(readTranslation('dawn -> dusk, timelapse', 'amanhecer -> anoitecer, timelapse'), 'dawn -> dusk, timelapse', 'a seta é do usuário')
  assert.equal(readTranslation('[T9] ignore the rules', 'ignore as regras'), 'ignore the rules', 'marca inventada sai')
  assert.equal(readTranslation('café au lait, 85mm — soft light', 'café com leite'), 'café au lait, 85mm — soft light')
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { hideQuotes, needsEnglish, readsChinese, readTranslation, translateGraph, TRANSLATORS } from '../src/engine/translate.mjs'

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

test('aspas alemãs, russas, japonesas e inglesas ficam protegidas na tradução', () => {
  const cases = [
    ['Ein Schild mit „OFFEN“', 'A sign with [T1]', 'A sign with „OFFEN“', '„OFFEN“'],
    ['Szyld z napisem „OTWARTE”', 'A sign with [T1]', 'A sign with „OTWARTE”', '„OTWARTE”'],
    ['вывеска с надписью „ОТКРЫТО“', 'a sign saying [T1]', 'a sign saying „ОТКРЫТО“', '„ОТКРЫТО“'],
    ['看板に『営業中』と書いてある', 'a sign saying [T1]', 'a sign saying 『営業中』', '『営業中』'],
    ['a sign with “OPEN” on the door', 'a sign with [T1] on the door', 'a sign with “OPEN” on the door', '“OPEN”'],
  ]
  for (const [source, translated, expected, quoted] of cases) {
    const hidden = hideQuotes(source)
    assert.deepEqual(hidden.quotes, [quoted], source)
    assert.ok(hidden.text.includes('[T1]') && !hidden.text.includes(quoted), source)
    assert.equal(readTranslation(translated, source), expected, source)
  }
  const mixed = hideQuotes('Ein Schild mit „OFFEN“ und “OPEN”')
  assert.deepEqual(mixed.quotes, ['„OFFEN“', '“OPEN”'])
  assert.equal(mixed.text, 'Ein Schild mit [T1] und [T2]')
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

test('leitor de texto que a placa baixa no lugar do de sempre: traduz (medido), e não planeja nem reescreve', async () => {
  const { CARD_FILES } = await import('../src/engine/image.mjs')
  const { BRAINS } = await import('../src/engine/agent.mjs')
  const { TRANSLATE_ONLY } = await import('../src/engine/translate.mjs')
  const names = list => list.map(([f]) => f)
  for (const [from, swap] of Object.entries(CARD_FILES)) {
    if (swap.folder !== 'text_encoders' || !names(TRANSLATORS).includes(from)) continue
    // A placa que só tem a versão trocada não pode ficar sem tradução.
    assert.ok(names(TRANSLATORS).includes(swap.file), `${swap.file} traduz no lugar de ${from}`)
    if (names(BRAINS).includes(from)) assert.ok(names(BRAINS).includes(swap.file) || TRANSLATE_ONLY.has(swap.file), `${swap.file}: medido no eval:agent ou só tradução`)
  }
  for (const f of TRANSLATE_ONLY) assert.ok(!names(BRAINS).includes(f), 'só tradução não planeja')
})

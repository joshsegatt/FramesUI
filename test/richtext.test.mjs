import assert from 'node:assert/strict'
import test from 'node:test'
import { peekPlan, readPlan } from '../src/engine/agent.mjs'
import { blocks, nextShown, pieces, plainText, sharedStart, wordCut } from '../src/renderer/richtext.mjs'

const flat = list => list.map(b => `${b.kind}:${b.lines.map(l => l.map(p => (p.bold ? `<b>${p.text}</b>` : p.code ? `<c>${p.text}</c>` : p.text)).join('')).join('|')}`)

test('resposta: parágrafos, listas, negrito e código', () => {
  assert.deepEqual(flat(blocks('Duas coisas:\n- **Ampliar**: mais nítida\n- **Expandir**: mais cena\n\nQual?')), ['p:Duas coisas:', 'ul:<b>Ampliar</b>: mais nítida|<b>Expandir</b>: mais cena', 'p:Qual?'])
  assert.deepEqual(flat(blocks('3. três\n\n4. quatro')), ['ol:três|quatro'])
  assert.equal(blocks('3. três')[0].start, 3)
  assert.deepEqual(flat(blocks('## Título\ntexto')), ['p:<b>Título</b>', 'p:texto'])
  assert.deepEqual(flat(blocks('uma\nduas\n\ntrês')), ['p:uma|duas', 'p:três'])
  assert.deepEqual(flat(blocks('use `Ctrl+V`')), ['p:use <c>Ctrl+V</c>'])
})

test('resposta: o que não é marca fica como foi escrito, e nada vira HTML', () => {
  for (const s of ['2 ** 3', '5 * 4 = 20', 'um ** aberto', '-5 graus', '1.5 segundo', '****', '<img src=x onerror=alert(1)>', '16:9 ou 9:16']) assert.deepEqual(flat(blocks(s)), [`p:${s}`], s)
  assert.deepEqual(blocks(''), [])
  assert.deepEqual(blocks(null), [])
})

test('ao vivo: nenhuma marca pela metade aparece, em nenhum ponto do texto', () => {
  const text = 'Faço:\n- **Ampliar**: até `4x`\n- **Recortar**\n\n1. um\n2. dois'
  for (let i = 0; i <= text.length; i++) {
    const seen = blocks(text.slice(0, i), true).flatMap(b => b.lines.flat()).map(p => p.text)
    assert.ok(!seen.some(t => /[*`]/.test(t)), `${i}: ${JSON.stringify(seen)}`)
    assert.ok(!seen.some(t => /^[-*]$|^\d\.$/.test(t.trim())), `${i}: ${JSON.stringify(seen)}`)
  }
  assert.deepEqual(blocks(text, true), blocks(text))
  assert.deepEqual(pieces('um **dois', true), [{ text: 'um ' }, { text: 'dois', bold: true }])
})

test('copiar: sem as marcas, com a lista', () => {
  assert.equal(plainText('Oi:\n- **a**\n- `b`\n\n2. x\n3. y'), 'Oi:\n\n- a\n- b\n\n2. x\n3. y')
})

test('o texto anda sem parar, chega ao fim e nunca passa dele', () => {
  let at = 0
  let frames = 0
  while (at < 600) {
    const next = nextShown(at, 600, 1 / 60)
    assert.ok(next > at && next <= 600)
    at = next
    if (++frames > 200) assert.fail('demorou demais')
  }
  assert.ok(frames > 30, 'apareceu de uma vez')
  assert.equal(nextShown(10, 10, 1), 10)
})

test('corte em palavra inteira; chinês e japonês, letra a letra', () => {
  assert.equal(wordCut('uma raposa vermelha', 7), 'uma')
  assert.equal(wordCut('uma raposa', 99), 'uma raposa')
  assert.equal(wordCut('raposa', 3), '')
  assert.equal(wordCut('我会生成四张图', 3), '我会生')
  assert.equal(sharedStart('Vou gerar', 'Vou ampliar'), 4)
})

test('a resposta de uma pergunta guarda as linhas; a do modelo desarrumada sai limpa', () => {
  const s = { lang: 'English', open: null, video: true }
  const read = readPlan(JSON.stringify({ intent: 'x', reply: 'Two  things: \n\n\n\n - **a** \n- b', steps: [] }), s)
  assert.equal(read.plan.reply, 'Two things:\n\n- **a**\n- b')
  assert.equal(peekPlan('{"reply":"a\\n- b').reply, 'a\n- b')
  assert.equal(peekPlan('{"reply":"a\\').reply, 'a')
  assert.ok(readPlan(JSON.stringify({ reply: 'x'.repeat(9000), steps: [] }), s).plan.reply.length <= 1200)
})

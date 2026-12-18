import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bestCount, checklistPrompt, checklistSystem, MAX_CHECKS, optionScore, pickBest, readChecklist, wantedText } from '../src/engine/best.mjs'

test('bestCount: 2 opções nas placas menores, 4 a partir de 12 GB', () => {
  assert.equal(bestCount(6), 2)
  assert.equal(bestCount(8), 2)
  assert.equal(bestCount(12), 4)
  assert.equal(bestCount(16), 4)
  assert.equal(bestCount(0), 4, 'placa ainda não lida: o motor decide pela memória livre')
})

test('readChecklist: o ] esquecido no fim (visto com pedido em português) ainda dá a lista; texto solto não', () => {
  assert.deepEqual(readChecklist('{"checks": ["three cups", "the cups are blue", "a wooden table", "a photo"}'), ['three cups', 'the cups are blue', 'a wooden table', 'a photo'])
  assert.deepEqual(readChecklist('{"checks": ["a \\"quoted\\" sign", "a dog"}'), ['a "quoted" sign', 'a dog'])
  assert.equal(readChecklist('{"items": ["a dog"}'), null)
  assert.equal(readChecklist('{"checks": "a dog"}'), null)
})

test('readChecklist: lê a lista, tira repetidos e vazios, limita o tamanho', () => {
  assert.deepEqual(readChecklist('{"checks": ["a kayak", " the kayak is  orange ", "a kayak", "", 3]}'), ['a kayak', 'the kayak is orange'])
  assert.deepEqual(readChecklist('<think>hmm</think>Sure: {"checks": ["two ducks"]}'), ['two ducks'])
  const long = JSON.stringify({ checks: Array.from({ length: 12 }, (_, i) => `item ${i}`) })
  assert.equal(readChecklist(long)?.length, MAX_CHECKS)
  assert.equal(readChecklist('{"checks": []}'), null)
  assert.equal(readChecklist('{"items": ["a"]}'), null)
  assert.equal(readChecklist('no json'), null)
  assert.equal(readChecklist(undefined), null)
})

test('checklistPrompt: o pedido vai como dado, entre aspas de JSON', () => {
  assert.equal(checklistPrompt('a "SALE" sign'), 'Request: "a \\"SALE\\" sign"\nAnswer with the JSON object only.')
})

test('wantedText: o texto entre aspas, sem elas', () => {
  assert.deepEqual(wantedText('placa escrito "BOM DIA" e «fechado»'), ['BOM DIA', 'fechado'])
  assert.deepEqual(wantedText('sem texto'), [])
})

test('optionScore: parte dos itens confirmados, com o texto lido na média quando há texto pedido', () => {
  assert.equal(optionScore({ checks: [true, true, false, true] }, [], null), 0.75)
  assert.equal(optionScore({ checks: [true, true] }, ['OPEN'], 'OPEN'), 1)
  assert.equal(optionScore({ checks: [true, true] }, ['OPEN'], 'OPFN'), (1 + 0.75) / 2)
  assert.equal(optionScore({ checks: [true, true] }, ['OPEN'], null), 0.5, 'texto pedido que não aparece vale 0')
  assert.equal(optionScore(null, [], null), null, 'juiz fora do formato: fora da disputa')
})

test('pickBest: maior nota; empate vai para rosto e mãos, depois a primeira', () => {
  assert.deepEqual(pickBest([{ score: 0.5 }, { score: 0.75 }, { score: 0.6 }]), { index: 1, picked: true })
  assert.deepEqual(pickBest([{ score: 1, people: 3 }, { score: 1, people: 5 }]), { index: 1, picked: true })
  assert.deepEqual(pickBest([{ score: 1 }, { score: 1 }]), { index: 0, picked: true })
  assert.deepEqual(pickBest([{ score: null }, { score: 0.2 }]), { index: 1, picked: true })
  assert.deepEqual(pickBest([{ score: null }, { score: null }]), { index: 0, picked: false })
})

test('as regras da lista não usam pedidos nem itens do banco do eval:image (a medição ficaria viciada)', () => {
  const { cases } = JSON.parse(readFileSync(new URL('./image-evals/prompts.json', import.meta.url), 'utf8'))
  const rules = checklistSystem.toLowerCase()
  const words = (/** @type {string} */ s) => s.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, ' ').split(/\s+/).filter(Boolean)
  for (const c of cases) {
    const w = words(c.prompt)
    for (let i = 0; i + 4 <= w.length; i++) {
      const run = w.slice(i, i + 4).join(' ')
      if (/^(a|an|the|of|in|on|with|and) /.test(run) && w.length > 4) continue
      assert.ok(!rules.includes(run), `caso ${c.id}: "${run}" está nas regras`)
    }
    // O assunto de cada caso: o primeiro item da lista dele, quando tem palavra própria (não "a person").
    const subject = c.checks[0].toLowerCase()
    if (words(subject).length >= 2 && !/person|people|man|woman|text|photo/.test(subject)) assert.ok(!rules.includes(`"${subject}"`), `caso ${c.id}: o item "${subject}" está nas regras`)
  }
})

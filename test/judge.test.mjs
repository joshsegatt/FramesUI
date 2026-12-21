import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { caseScore, compareRuns, goldAgreement, goldMismatch, judgePrompt, readScore, summarize } from '../src/engine/judge.mjs'

test('readScore lê a resposta do juiz', () => {
  const got = readScore('<think>hmm</think>```json\n{"checks": [true, false, "yes"], "people": 4, "why": "the  sign is  blurry"}\n```', 3)
  assert.deepEqual(got, { checks: [true, false, true], people: 4, why: 'the sign is blurry' })
})

test('readScore: sem pessoa, nota alta demais e itens a mais', () => {
  assert.deepEqual(readScore('{"checks": [true, true, true], "people": 9}', 2), { checks: [true, true], people: 5, why: '' })
  assert.deepEqual(readScore('{"checks": [false], "people": null}', 1), { checks: [false], people: null, why: '' })
})

test('readScore recusa resposta fora do formato', () => {
  assert.equal(readScore('looks good', 2), null)
  assert.equal(readScore('{"checks": [true]}', 2), null, 'menos respostas que itens')
  assert.equal(readScore('{"checks": "yes"}', 1), null)
})

test('caseScore: itens e texto lido no total; rostos e mãos à parte', () => {
  const c = { id: 1, tag: 'text', prompt: 'x', checks: ['a', 'b', 'c', 'd'], text: ['OPEN', 'SALE'], people: true }
  const s = caseScore(c, { checks: [true, true, true, false], people: 3 }, 'OPEN NOW')
  assert.deepEqual(s, { match: 3.75, text: 2.5, total: 3.13, people: 3 })
})

test('caseScore: sem texto pedido, o total são os itens', () => {
  assert.deepEqual(caseScore({ id: 2, tag: 'simple', prompt: 'x', checks: ['a', 'b'] }, { checks: [true, false], people: 2 }, null), { match: 2.5, total: 2.5 })
  const none = caseScore({ id: 3, tag: 'faces', prompt: 'x', checks: ['a person'], people: true }, { checks: [false], people: null })
  assert.equal(none.people, undefined, 'sem ninguém na imagem, people não conta')
})

test('summarize e compareRuns', () => {
  const before = [
    { id: 1, tag: 'text', score: { match: 5, text: 4, total: 4.5 } },
    { id: 2, tag: 'simple', score: { match: 5, total: 5, people: 5 } },
    { id: 3, tag: 'simple', score: null },
  ]
  const sum = summarize(before)
  assert.equal(sum.judged, 2)
  assert.equal(sum.text, 4)
  assert.equal(sum.byTag.simple, 5)
  const after = [
    { id: 1, tag: 'text', score: { match: 5, text: 2, total: 3.5 } },
    { id: 2, tag: 'simple', score: { match: 5, total: 5, people: 1 } },
  ]
  const cmp = compareRuns({ summary: sum, results: before }, { summary: summarize(after), results: after })
  assert.equal(cmp.worse, true)
  assert.equal(cmp.delta.text, -2)
  assert.deepEqual(cmp.changed, [{ id: 1, before: 4.5, after: 3.5 }])
  assert.equal(compareRuns({ summary: sum, results: before }, { summary: sum, results: before }).worse, false)
  // people cai e não barra (sem gabarito); julgado a menos barra.
  const ppl = [before[0], { ...before[1], score: { match: 5, total: 5, people: 1 } }, before[2]]
  assert.equal(compareRuns({ summary: sum, results: before }, { summary: summarize(ppl), results: ppl }).worse, false)
  const lost = [before[0], { ...before[1], score: null }, before[2]]
  const lostCmp = compareRuns({ summary: sum, results: before }, { summary: summarize(lost), results: lost })
  assert.equal(lostCmp.delta.judged, -1)
  assert.equal(lostCmp.worse, true)
})

test('goldAgreement: pega o errado, aceita o certo e a meta', () => {
  const gold = [{ id: 1, checks: [true, false, null] }, { id: 2, checks: [true, false] }, { id: 3, checks: [false] }]
  const results = [
    { id: 1, judged: { checks: [true, true, false] } },
    { id: 2, judged: { checks: [true, false] } },
    { id: 3, judged: null },
  ]
  const got = goldAgreement(gold, results)
  assert.deepEqual(got, { caught: 1, wrong: 2, accepted: 2, right: 2, unjudged: 1, missing: 0, ok: false, misses: ['#1 item 2: should be no'] })
  assert.equal(goldAgreement(gold.slice(1, 2), results).ok, true)
})

test('goldAgreement: rodada parcial não passa na meta (o caso sem resultado conta e reprova)', () => {
  const gold = [{ id: 1, checks: [true, false] }, { id: 2, checks: [true] }]
  const one = goldAgreement(gold, [{ id: 1, judged: { checks: [true, false] } }])
  assert.equal(one.missing, 1)
  assert.equal(one.ok, false, 'só o caso 1, todo certo, não mede o juiz')
  assert.equal(goldAgreement(gold, []).ok, false, 'nenhum resultado não passa')
  assert.equal(goldAgreement(gold, [{ id: 1, judged: { checks: [true, false] } }, { id: 2, judged: { checks: [true] } }]).ok, true)
})

test('goldMismatch: o gabarito vale só para as imagens rotuladas', () => {
  const gold = [{ id: 1, sha256: 'aa' }, { id: 2, sha256: 'bb' }, { id: 3 }]
  assert.deepEqual(goldMismatch(gold.slice(0, 2), { 1: 'aa', 2: 'bb' }), [])
  assert.deepEqual(goldMismatch(gold.slice(0, 2), { 1: 'aa', 2: 'cc' }), [2], 'outra imagem com a mesma seed')
  assert.deepEqual(goldMismatch(gold.slice(0, 2), { 1: 'aa' }), [2], 'imagem que falta')
  assert.deepEqual(goldMismatch(gold, { 1: 'aa', 2: 'bb', 3: 'x' }), [3], 'caso sem impressão no gabarito não passa')
  const real = JSON.parse(readFileSync(new URL('./image-evals/judge-gold.json', import.meta.url), 'utf8'))
  assert.ok(real.cases.every((/** @type {any} */ c) => /^[0-9a-f]{64}$/.test(c.sha256)), 'todo caso do gabarito tem a impressão da imagem rotulada')
})

test('o gabarito do juiz bate com o banco de pedidos', () => {
  const { cases } = JSON.parse(readFileSync(new URL('./image-evals/prompts.json', import.meta.url), 'utf8'))
  const gold = JSON.parse(readFileSync(new URL('./image-evals/judge-gold.json', import.meta.url), 'utf8'))
  for (const g of gold.cases) assert.equal(g.checks.length, cases.find((/** @type {any} */ c) => c.id === g.id)?.checks.length, `gabarito ${g.id}`)
})

test('o banco de pedidos do eval:image está inteiro', () => {
  const { cases } = JSON.parse(readFileSync(new URL('./image-evals/prompts.json', import.meta.url), 'utf8'))
  assert.ok(cases.length >= 100)
  const ids = new Set()
  for (const c of cases) {
    assert.ok(!ids.has(c.id), `id ${c.id} repetido`)
    ids.add(c.id)
    assert.ok(c.prompt && c.tag && ['parti', 'frames'].includes(c.source), `caso ${c.id}`)
    assert.ok(Array.isArray(c.checks) && c.checks.length > 0 && c.checks.length <= 8, `caso ${c.id}: itens`)
    if (c.text) assert.ok(c.text.every((/** @type {string} */ t) => c.prompt.includes(t)), `caso ${c.id}: o texto está no pedido`)
    if (c.format) assert.ok(['16:9', '1:1', '4:5', '9:16', '4:3'].includes(c.format), `caso ${c.id}: formato`)
  }
  assert.match(judgePrompt(cases[0].prompt, cases[0].checks), /1\. /)
})

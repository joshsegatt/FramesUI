import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { caseScore, compareRuns, judgePrompt, readScore, summarize } from '../src/engine/judge.mjs'

test('readScore lê a resposta do juiz', () => {
  const got = readScore('<think>hmm</think>```json\n{"checks": [true, false, "yes"], "people": 4, "look": 5, "why": "the  sign is  blurry"}\n```', 3)
  assert.deepEqual(got, { checks: [true, false, true], people: 4, look: 5, why: 'the sign is blurry' })
})

test('readScore: sem pessoa, nota alta demais e itens a mais', () => {
  assert.deepEqual(readScore('{"checks": [true, true, true], "people": null, "look": 9}', 2), { checks: [true, true], people: null, look: 5, why: '' })
})

test('readScore recusa resposta fora do formato', () => {
  assert.equal(readScore('looks good', 2), null)
  assert.equal(readScore('{"checks": [true], "look": 4}', 2), null, 'menos respostas que itens')
  assert.equal(readScore('{"checks": [true, true]}', 2), null, 'sem nota de qualidade')
  assert.equal(readScore('{"checks": "yes", "look": 4}', 1), null)
  assert.equal(readScore('{"checks": [true], "look": "great"}', 1), null)
})

test('caseScore: itens, texto lido, gente e qualidade', () => {
  const c = { id: 1, tag: 'text', prompt: 'x', checks: ['a', 'b', 'c', 'd'], text: ['OPEN', 'SALE'], people: true }
  const s = caseScore(c, { checks: [true, true, true, false], people: 3, look: 4 }, 'OPEN NOW')
  assert.equal(s.match, 3.75)
  assert.equal(s.text, 2.5, 'OPEN lido, SALE não')
  assert.equal(s.people, 3)
  assert.equal(s.total, 3.31)
})

test('caseScore: sem texto pedido nem gente, só itens e qualidade', () => {
  const s = caseScore({ id: 2, tag: 'simple', prompt: 'x', checks: ['a', 'b'] }, { checks: [true, true], people: 2, look: 3 }, null)
  assert.deepEqual(s, { match: 5, look: 3, total: 4 })
})

test('caseScore: caso com gente em que o juiz não viu ninguém não ganha nem perde em people', () => {
  const s = caseScore({ id: 3, tag: 'faces', prompt: 'x', checks: ['a person'], people: true }, { checks: [false], people: null, look: 4 })
  assert.equal(s.people, undefined)
  assert.equal(s.total, 2)
})

test('summarize e compareRuns', () => {
  const before = [
    { id: 1, tag: 'text', score: { match: 5, text: 4, look: 4, total: 4.33 } },
    { id: 2, tag: 'simple', score: { match: 5, look: 5, total: 5 } },
    { id: 3, tag: 'simple', score: null },
  ]
  const sum = summarize(before)
  assert.equal(sum.judged, 2)
  assert.equal(sum.text, 4)
  assert.equal(sum.byTag.simple, 5)
  const after = [
    { id: 1, tag: 'text', score: { match: 5, text: 2, look: 4, total: 3.67 } },
    { id: 2, tag: 'simple', score: { match: 5, look: 5, total: 5 } },
  ]
  const cmp = compareRuns({ summary: sum, results: before }, { summary: summarize(after), results: after })
  assert.equal(cmp.worse, true)
  assert.equal(cmp.delta.text, -2)
  assert.deepEqual(cmp.changed, [{ id: 1, before: 4.33, after: 3.67 }])
  assert.equal(compareRuns({ summary: sum, results: before }, { summary: sum, results: before }).worse, false)
  // A média não muda, mas um caso deixou de ser julgado: queda.
  const lost = [before[0], { ...before[1], score: null }, before[2]]
  const lostCmp = compareRuns({ summary: sum, results: before }, { summary: summarize(lost), results: lost })
  assert.equal(lostCmp.delta.judged, -1)
  assert.equal(lostCmp.worse, true)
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

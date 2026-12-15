import assert from 'node:assert/strict'
import test from 'node:test'
import { check } from '../src/engine/actions.mjs'
import { defineTool, withDefaults } from '../src/engine/tools/tool.mjs'

const base = {
  id: 'relight',
  title: 'Change the light',
  description: 'Relight an image.',
  templates: ['image_qwen_image_edit_2509_relight'],
  result: /** @type {const} */ ('image'),
  build: (/** @type {any} */ t, /** @type {any} */ v) => ({ ...t, v }),
  controls: /** @type {any[]} */ ([
    { id: 'image', kind: 'image', label: 'Image', required: true },
    { id: 'text', kind: 'text', label: 'Light', max: 300 },
    { id: 'mood', kind: 'choice', label: 'Mood', options: [{ value: 'warm', label: 'Warm' }, { value: 'cold', label: 'Cold' }], value: 'warm' },
    { id: 'strength', kind: 'number', label: 'Strength', min: 0, max: 1, step: 0.05, value: 0.6 },
    { id: 'keep-face', kind: 'toggle', label: 'Keep the face', value: true },
    { id: 'seed', kind: 'seed', label: 'Seed' },
  ]),
}

test('ferramenta: o schema da ação sai dos controles', () => {
  const tool = defineTool(base)
  assert.deepEqual(tool.input.required, ['image'])
  assert.deepEqual(check(tool.input, { image: { file: 'Frames_00001_.png' }, text: 'golden hour', mood: 'cold', strength: 0.3, 'keep-face': false, seed: 7 }), [])
  assert.deepEqual(check(tool.input, { image: { bytes: new Uint8Array(4), name: 'foto.png' } }), [])
  assert.deepEqual(check(tool.input, {}), ['input.image: required'])
  assert.deepEqual(check(tool.input, { image: { file: 'a.png' }, mood: 'neon' }), ['input.mood: must be one of "warm", "cold"'])
  assert.deepEqual(check(tool.input, { image: { file: 'a.png' }, strength: 2 }), ['input.strength: must be at most 1'])
  assert.deepEqual(check(tool.input, { image: { file: 'a.png' }, text: 'x'.repeat(301) }), ['input.text: must have at most 300 characters'])
  assert.deepEqual(check(tool.input, { image: { file: 'a.png' }, brush: 1 }), ['input.brush: not allowed'])
  assert.ok(Object.isFrozen(tool))
})

test('ferramenta: o que não veio ganha o padrão; seed vazia sorteia', () => {
  const tool = defineTool(base)
  assert.deepEqual(withDefaults(tool, { image: { file: 'a.png' }, seed: null }, () => 0.5), { image: { file: 'a.png' }, mood: 'warm', strength: 0.6, 'keep-face': true, seed: 2 ** 31 })
  assert.equal(withDefaults(tool, { seed: 9 }).seed, 9)
})

test('ferramenta mal escrita não entra', () => {
  const bad = (/** @type {any} */ change) => () => defineTool({ ...base, ...change })
  assert.throws(bad({ id: 'Trocar Luz' }), /lowercase/)
  assert.throws(bad({ description: '' }), /description/)
  assert.throws(bad({ templates: [] }), /template/)
  assert.throws(bad({ result: 'gif' }), /unknown result/)
  assert.throws(bad({ build: null }), /build/)
  assert.throws(bad({ controls: [base.controls[0], base.controls[0]] }), /repeated/)
  assert.throws(bad({ controls: [{ id: 'x', kind: 'slider', label: 'X' }] }), /unknown control kind/)
  assert.throws(bad({ controls: [{ id: 'x', kind: 'text', label: ' ' }] }), /label/)
  assert.throws(bad({ controls: [{ id: 'x', kind: 'choice', label: 'X', options: [{ value: 'a', label: 'A' }], value: 'b' }] }), /default among/)
  assert.throws(bad({ controls: [{ id: 'x', kind: 'number', label: 'X', min: 0, max: 1, value: 3 }] }), /between/)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { compareVersions, previousOf } from '../src/engine/updates.mjs'

const release = (/** @type {string} */ tag_name, more = {}) => ({ tag_name, draft: false, prerelease: false, ...more })

test('versões: a ordem é de número, não de texto', () => {
  assert.ok(compareVersions('0.9.0', '0.10.0') < 0)
  assert.ok(compareVersions('v1.0.0', '0.99.9') > 0)
  assert.equal(compareVersions('0.34.0', 'v0.34.0'), 0)
})

test('voltar: a publicada logo antes, sem rascunho, sem teste e nunca antes da primeira que não se atualiza sozinha', () => {
  const list = [release('v0.36.0'), release('v0.35.2', { draft: true }), release('v0.35.1', { prerelease: true }), release('v0.35.0'), release('v0.34.0'), release('v0.33.0'), release('beta'), null]
  assert.equal(previousOf(list, '0.36.0'), '0.35.0')
  assert.equal(previousOf(list, '0.35.0'), '0.34.0')
  assert.equal(previousOf(list, '0.34.0'), null)
  assert.equal(previousOf({ message: 'rate limit' }, '0.36.0'), null)
})

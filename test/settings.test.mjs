import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_SETTINGS, parseSettings } from '../src/engine/settings.mjs'

const LANGS = { en: 'English', 'pt-BR': 'Português' }

test('ajustes: o que veio certo vale, o resto volta ao padrão', () => {
  const s = parseSettings(JSON.stringify({ memory: 'economy', vramGb: 16, gpu: 'RX 9070', lang: 'pt-BR', translate: false, mcp: true, agentWeb: true }), LANGS)
  assert.deepEqual(s, { memory: 'economy', vramGb: 16, gpu: 'RX 9070', lang: 'pt-BR', translate: false, mcp: true, agentWeb: true })
  const odd = parseSettings(JSON.stringify({ memory: 'turbo', vramGb: 'muito', lang: 'xx', mcp: 'sim', agentWeb: 1 }), LANGS)
  assert.deepEqual(odd, DEFAULT_SETTINGS)
})

test('ajustes: arquivo estragado ou idioma com nome herdado não quebram nada', () => {
  assert.deepEqual(parseSettings('{"memory": "eco', LANGS), DEFAULT_SETTINGS)
  assert.deepEqual(parseSettings('null', LANGS), DEFAULT_SETTINGS)
  assert.equal(parseSettings(JSON.stringify({ lang: 'toString' }), LANGS).lang, 'auto')
  assert.equal(parseSettings(JSON.stringify({ lang: '__proto__' }), LANGS).lang, 'auto')
})

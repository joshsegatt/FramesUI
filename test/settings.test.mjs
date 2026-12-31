import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_SETTINGS, parseSettings } from '../src/engine/settings.mjs'

const LANGS = { en: 'English', 'pt-BR': 'Português' }

test('ajustes: o que veio certo vale, o resto volta ao padrão', () => {
  const s = parseSettings(JSON.stringify({ memory: 'economy', vramGb: 16, gpu: 'RX 9070', lang: 'pt-BR', translate: false, mcp: true, agentWeb: true }), LANGS)
  assert.deepEqual(s, { memory: 'economy', vramGb: 16, gpu: 'RX 9070', lang: 'pt-BR', translate: false, enhance: false, textModel: 'auto', promptModel: 'auto', best: false, mcp: true, agentWeb: true, library: '', autoSave: true, byMonth: true, flowInCopies: false, autoUpdate: false, skipUpdate: '' })
  const odd = parseSettings(JSON.stringify({ memory: 'turbo', vramGb: 'muito', lang: 'xx', mcp: 'sim', agentWeb: 1, autoUpdate: 'sim', skipUpdate: 3 }), LANGS)
  assert.deepEqual(odd, DEFAULT_SETTINGS)
})

test('ajustes: arquivo estragado ou idioma com nome herdado não quebram nada', () => {
  assert.deepEqual(parseSettings('{"memory": "eco', LANGS), DEFAULT_SETTINGS)
  assert.deepEqual(parseSettings('null', LANGS), DEFAULT_SETTINGS)
  assert.equal(parseSettings(JSON.stringify({ lang: 'toString' }), LANGS).lang, 'auto')
  assert.equal(parseSettings(JSON.stringify({ lang: '__proto__' }), LANGS).lang, 'auto')
})

test('ajustes: a pasta de resultados só aceita um caminho de disco; salvar automático e por mês ligados por padrão', () => {
  // Caminho absoluto do sistema em que roda: C:\ ou \\servidor no Windows, /home/... no Linux.
  const win = process.platform === 'win32'
  const folder = win ? 'D:\\Fotos\\FramesUI' : '/home/maria/Imagens/FramesUI'
  const s = parseSettings(JSON.stringify({ library: folder, autoSave: false, byMonth: false }), LANGS)
  assert.equal(s.library, folder)
  assert.equal(s.autoSave, false)
  assert.equal(s.byMonth, false)
  assert.equal(parseSettings(JSON.stringify({ library: '../../Windows' }), LANGS).library, '', 'caminho relativo não serve')
  if (win) assert.equal(parseSettings(JSON.stringify({ library: '\\\\nas\\fotos' }), LANGS).library, '\\\\nas\\fotos', 'pasta de rede serve')
  else assert.equal(parseSettings(JSON.stringify({ library: 'D:\\Fotos' }), LANGS).library, '', 'caminho do Windows não serve no Linux')
  assert.equal(DEFAULT_SETTINGS.autoSave, true)
})

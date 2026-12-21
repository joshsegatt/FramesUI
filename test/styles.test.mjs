import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

// Todo o CSS da interface vira um arquivo só no build, e nele vale uma @keyframes (e uma @property) por nome: duas "spin" (uma
// girando o anel, outra a borda do palco) deixaram o anel das Extensões e o do nó rodando no Fluxo parados sem erro nenhum.
const root = path.resolve('src/renderer')
const sheets = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter(f => f.endsWith('.css'))
  .map(f => ({ file: f, text: readFileSync(path.join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '') }))

/** @param {RegExp} re */
const twice = re => {
  const seen = new Map()
  for (const { file, text } of sheets) for (const [, name] of text.matchAll(re)) seen.set(name, [...(seen.get(name) ?? []), file])
  return [...seen].filter(([, files]) => files.length > 1).map(([name, files]) => `${name}: ${files.join(', ')}`)
}

test('o CSS da interface foi achado', () => {
  assert.ok(sheets.some(s => s.file === 'styles.css') && sheets.some(s => s.file === 'loading.css'), sheets.map(s => s.file).join(', '))
})

test('cada @keyframes tem um nome só no app inteiro', () => {
  assert.deepEqual(twice(/@keyframes\s+([\w-]+)/g), [])
})

test('cada @property tem um nome só no app inteiro', () => {
  assert.deepEqual(twice(/@property\s+(--[\w-]+)/g), [])
})

test('toda animação usada existe', () => {
  const defined = new Set(sheets.flatMap(s => [...s.text.matchAll(/@keyframes\s+([\w-]+)/g)].map(m => m[1])))
  const words = new Set(['none', 'infinite', 'linear', 'both', 'forwards', 'backwards', 'alternate', 'reverse', 'paused', 'running', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'normal'])
  const missing = []
  for (const { file, text } of sheets)
    for (const [, value] of text.matchAll(/animation(?:-name)?\s*:\s*([^;}]+)/g))
      for (const part of value.split(','))
        for (const token of part.trim().split(/\s+/))
          if (/^[a-z][\w-]*$/i.test(token) && !words.has(token) && !defined.has(token)) missing.push(`${token} (${file})`)
  assert.deepEqual(missing, [])
})

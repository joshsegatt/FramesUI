// O app instalado só tem o que está em build.files: um import novo que fica de fora deixa o app sem abrir, e nada que roda do código
// percebe. Segue os imports de cada programa que o Node ou o Electron abre direto.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const files = JSON.parse(readFileSync('package.json', 'utf8')).build.files

/** @param {string[]} entries @returns {Set<string>} tudo o que eles puxam, em caminhos do repositório */
function reached(entries) {
  const seen = new Set()
  const todo = [...entries]
  for (let file = todo.pop(); file; file = todo.pop()) {
    if (seen.has(file)) continue
    assert.ok(existsSync(file), `${file} não existe`)
    seen.add(file)
    if (!/\.[cm]?js$/.test(file)) continue
    // Os comentários saem: os de tipo também dizem import('...').
    const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    for (const m of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\(\s*|\bnew URL\(\s*)['"](\.{1,2}\/[^'"]+\.(?:[cm]?js|json))['"]/g)) todo.push(path.posix.join(path.posix.dirname(file), m[1]))
  }
  return seen
}

test('todo arquivo que o app instalado importa vai no pacote', () => {
  const all = reached(['src/main.mjs', 'src/preload.cjs', 'src/mcp/stdio.mjs', 'src/cli/main.mjs'])
  assert.ok(all.size > 40 && all.has('src/renderer/flow/import.mjs'), `os imports não foram seguidos: ${all.size}`)
  const packed = (/** @type {string} */ f) => files.some((/** @type {string} */ p) => (p.endsWith('/**') ? f.startsWith(p.slice(0, -2)) : p === f))
  assert.deepEqual([...all].filter(f => !packed(f)), [])
})

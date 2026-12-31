// @ts-check
// O que a janela importa do motor roda no navegador, onde não há Buffer nem process: usar um deles ao carregar deixa a tela preta.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'

test('os módulos do motor que a janela importa carregam sem o Node', () => {
  const files = /** @type {string[]} */ (readdirSync('src/renderer', { recursive: true })).filter(f => /\.(tsx?|mjs)$/.test(f)).map(f => path.join('src/renderer', f))
  const used = new Set(files.flatMap(f => [...readFileSync(f, 'utf8').matchAll(/^import (?!type).*from '(\.[^']*\/engine\/[^']+\.mjs)'/gm)].map(m => pathToFileURL(path.resolve(path.dirname(f), m[1])).href)))
  assert.ok(used.size > 5, `só achou ${used.size}`)
  const code = `delete globalThis.Buffer; delete globalThis.process; for (const f of ${JSON.stringify([...used])}) await import(f).catch(e => { throw new Error(f + ': ' + e.message) })`
  execFileSync(process.execPath, ['--input-type=module', '-e', code], { stdio: 'pipe' })
})

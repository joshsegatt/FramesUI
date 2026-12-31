// @ts-check
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = (/** @type {string} */ f) => readFileSync(new URL(`../.github/${f}`, import.meta.url), 'utf8')

test('a leitura do PR não dá a chave a código de fora, nem escrita a quem tem a chave', () => {
  const flow = read('workflows/review.yml').replace(/^\s*#.*$/gm, '')
  const [head, reader, writer] = flow.split(/^  (?:read|comment):$/m)
  assert.ok(head && reader && writer)
  assert.doesNotMatch(flow, /pull_request_target|workflow_run/)
  assert.match(head, /^permissions: \{\}$/m)
  assert.match(reader, /if: github\.event\.pull_request\.head\.repo\.full_name == github\.repository/)
  // Cada leitura gasta: nada começa sozinho num PR novo ou num push.
  assert.match(head, /types: \[labeled\]$/m)
  assert.match(reader, /github\.event\.label\.name == 'review'/)
  assert.match(reader, /persist-credentials: false/)
  assert.doesNotMatch(reader, /write|github\.token/)
  assert.doesNotMatch(writer, /MISTRAL|checkout/)
  for (const [, ref] of flow.matchAll(/uses: \S+@(\S+)/g)) assert.match(ref, /^[0-9a-f]{40}$/)
})

test('o revisor só lê, e cada pacote dele tem versão e sha256', () => {
  const run = read('review/read.sh')
  assert.match(run, /--enabled-tools read_file --approval-policy ask/)
  assert.doesNotMatch(run, /--(?:auto-approve|yolo|trust|add-dir)/)
  assert.match(run, /--max-turns \d+ --max-price 0\.\d+ --time-limit \d+/)
  assert.match(run, /--require-hashes --no-deps/)
  assert.match(read('review/config.toml'), /outside_workdir = "deny"/)
  const packs = read('review/requirements.txt').replace(/^#.*$/gm, '').split(/\n(?=\S)/).map(p => p.trim()).filter(Boolean)
  assert.ok(packs.length > 50)
  for (const p of packs) assert.match(p, /^[\w.-]+==\S+ \\\n\s+--hash=sha256:[0-9a-f]{64}/, p.slice(0, 80))
})

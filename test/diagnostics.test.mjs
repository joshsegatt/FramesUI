import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { appendLog, diagnosticText, readTail, redact } from '../src/engine/diagnostics.mjs'

test('log local: linhas com data, últimas n, e troca para .1 acima de 1 MB', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-log-'))
  const file = path.join(dir, 'logs', 'frames.log')
  assert.deepEqual(readTail(file, 5), [])
  appendLog(file, 'primeira')
  appendLog(file, 'erro com\nduas linhas')
  const tail = readTail(file, 5)
  assert.equal(tail.length, 2)
  assert.match(tail[0], /^\d{4}-\d\d-\d\dT.* primeira$/)
  assert.match(tail[1], /erro com ⏎ duas linhas$/)
  writeFileSync(file, 'x'.repeat(1024 * 1024 + 1))
  appendLog(file, 'depois da troca')
  assert.equal(readFileSync(`${file}.1`, 'utf8').length, 1024 * 1024 + 1)
  assert.equal(readTail(file, 5).length, 1)
})

test('diagnóstico sem a pasta nem o nome do usuário', () => {
  const homedir = 'C:\\Users\\Maria'
  const text = diagnosticText(
    {
      app: '0.2.0', engine: 'v0.48.0', electron: '39.8.10', os: 'Windows 11 Pro 10.0.26300', gpu: 'NVIDIA GeForce RTX 4060', vramGb: 8, ramGb: 32,
      home: 'C:\\Users\\Maria\\Frames', freeGb: 120, memory: 'Automático (Economia)', extensions: [],
      log: ['2026-12-11T10:00:00.000Z Erro em C:/Users/Maria/Frames/engine', '2026-12-11T10:00:01.000Z usuário Maria'],
    },
    homedir,
  )
  assert.doesNotMatch(text, /Maria/)
  assert.match(text, /Data folder: ~\\Frames/)
  assert.match(text, /Erro em ~\/Frames\/engine/)
  assert.match(text, /Extensions on: none/)
  assert.equal(redact('nada a esconder', ''), 'nada a esconder')
})

test('diagnóstico sem nome com acento, barra dobrada do Python nem nome curto do Windows', () => {
  const homedir = 'C:\\Users\\André'
  const log = [
    "FileNotFoundError: 'C:\\\\Users\\\\André\\\\.cache\\\\huggingface\\\\x.bin'",
    'uv: erro em C:\\Users\\JOSHSE~1\\AppData\\Local\\Temp\\build.py',
    'usuário André abriu o app',
  ].join('\n')
  const out = redact(log, homedir)
  assert.doesNotMatch(out, /André|JOSHSE/)
  assert.match(out, /C:\\\\Users\\\\<user>\\\\.cache/)
  assert.match(out, /C:\\Users\\<user>\\AppData/)
  // Sem pasta de usuário conhecida, ainda tira o trecho de pasta.
  assert.doesNotMatch(redact('em C:/Users/Bia/Frames', ''), /Bia/)
})

test('diagnóstico: nome com espaço sai inteiro, também no caminho com barra dobrada do Python', () => {
  const homedir = 'C:\\Users\\Maria Silva'
  const out = redact('File "C:\\\\Users\\\\Maria Silva\\\\x.py" e C:/Users/Maria Silva/y e Maria Silva', homedir)
  assert.doesNotMatch(out, /Maria|Silva/)
})

test('diagnóstico no Linux: a pasta /home/<nome> e o nome solto saem', () => {
  const out = redact('erro em /home/maria/Frames/engine; abriu maria; outro /home/bia/x', '/home/maria')
  assert.doesNotMatch(out, /maria|bia/)
  assert.match(out, /erro em ~\/Frames\/engine/)
  assert.match(out, /\/home\/<user>\/x/)
})

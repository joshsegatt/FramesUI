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

test('diagnóstico sem o que a pessoa pediu nem os caminhos dela; os da pasta de dados, do Windows e dos programas ficam', () => {
  const homedir = 'C:\\Users\\Maria Silva'
  const log = [
    "2026-12-31T10:00:00.000Z frames:batch: ENOENT: no such file or directory, open 'D:\\Clientes\\Casamento da Ana\\véu 2.png'",
    '2026-12-31T10:00:01.000Z frames:batch: could not read D:/Clientes/Casamento da Ana/a.png again',
    '2026-12-31T10:00:02.000Z Library: \\\\servidor\\fotos\\Ana\\b.png and C:\\Users\\Maria Silva\\Pictures\\Ana\\c.png',
    '2026-12-31T10:00:03.000Z Agent: could not find "the bride, in "white"": no mask',
    '2026-12-31T10:00:04.000Z MCP: image_generate error in 3 ms: prompt: "a noiva nua" is too long',
    '2026-12-31T10:00:05.000Z Director: shot 2 frame checked: off (hands, the bride (Ana) holds a gun) (Qwen3-VL 8B).',
    '2026-12-31T10:00:06.000Z File "E:\\\\Frames\\\\engine-frames\\\\main.py", line 3, in E:/Frames/data/output/Frames_00001_.png',
    '2026-12-31T10:00:07.000Z C:\\Windows\\System32\\nvml.dll, C:\\Program Files\\NVIDIA\\smi.exe, C:\\Users\\Maria Silva\\AppData\\Local\\uv\\x.whl',
    '2026-12-31T10:00:08.000Z https://huggingface.co/a/b.safetensors 12/20 steps',
    '2026-12-31T10:00:09.000Z E:\\Frames Antigo\\Ana\\d.png',
    "2026-12-31T10:00:10.000Z frames:batch-start: EPERM: operation not permitted, scandir 'D:\\Fotos da Ana d'água' again",
    '2026-12-31T10:00:11.000Z frames:director-plan: This film will not be made: it shows my ex Ana naked',
    '2026-12-31T10:00:12.000Z MCP: film_write error in 3 ms: This film will not be made: revenge on Ana',
    '2026-12-31T10:00:13.000Z Carousel: no valid plan: slide 2 "Ana" is too long.',
  ]
  const out = redact(log.join('\n'), homedir, 'E:\\Frames').split('\n')
  assert.doesNotMatch(out.join('\n'), /Ana|noiva|bride|white|Clientes|servidor|Maria|Silva|Antigo/i)
  assert.match(out[0], /open '<path>'$/)
  assert.match(out[1], /could not read <path> again$/)
  assert.match(out[3], /Agent: could not find "…": no mask$/)
  assert.match(out[4], /MCP: image_generate error in 3 ms: prompt: "…" is too long$/)
  assert.match(out[5], /shot 2 frame checked: off \(…\)/)
  assert.equal(out[6], log[6])
  assert.match(out[7], /C:\\Windows\\System32\\nvml\.dll, C:\\Program Files\\NVIDIA\\smi\.exe, ~\\AppData\\Local\\uv\\x\.whl$/)
  assert.equal(out[8], log[8])
  assert.match(out[10], /scandir '<path>' again$/)
  // Apóstrofo seguido de espaço ou número dentro do nome não é o fim dele; aspas de outra coisa depois continuam de fora.
  for (const [line, want] of [
    ["scandir 'D:\\Fotos d' Ana Paula' again", "scandir '<path>' again"],
    ["scandir 'D:\\Fotos d'2027 da Ana' again", "scandir '<path>' again"],
    ["scandir 'D:\\Fotos d' Ana d'água' again", "scandir '<path>' again"],
    ["rename 'D:\\Ana Um' -> 'D:\\Ana Dois'", "rename '<path>' -> '<path>'"],
    ["open 'D:\\Ana Um' failed: 'utf-8' codec", "open '<path>' failed: 'utf-8' codec"],
    ['{"file":"D:\\Ana Um","kind":"image"}', '{"file":"<path>","kind":"image"}'],
  ])
    assert.equal(redact(line, 'C:\\Users\\Maria', 'E:\\Frames'), want)
  assert.equal(redact("scandir '/home/maria/Ana Paula' and '/home/maria/.cache/uv'", '/home/maria', '/home/maria/Frames'), "scandir '<path>' and '~/.cache/uv'")
  assert.equal(redact("open 'C:\\Users\\Maria Silva\\Pictures\\Fotos da Ana Paula'", homedir, 'E:\\Frames'), "open '<path>'")
  assert.equal(redact("open 'C:\\Users\\Maria Silva\\AppData\\Local\\uv\\x.whl'", homedir, 'E:\\Frames'), "open '~\\AppData\\Local\\uv\\x.whl'")
  assert.match(out[11], /frames:director-plan: This film will not be made: …$/)
  // A pasta de dados dentro da pasta da pessoa fica, sem o nome dela.
  assert.equal(redact('erro em C:\\Users\\Maria Silva\\Frames\\data\\x.json', homedir, 'C:\\Users\\Maria Silva\\Frames'), 'erro em ~\\Frames\\data\\x.json')
})

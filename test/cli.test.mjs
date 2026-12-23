import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import net from 'node:net'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { cmdShim, imageSize, readCommand, UsageError } from '../src/cli/args.mjs'
import { acceptLink, newToken, pipeName, readLines, writeLine } from '../src/mcp/link.mjs'

test('CLI: comando, texto e opções conferidas', () => {
  assert.deepEqual(readCommand(['image', 'a', 'fox', '--format', '4:5', '--count', '2', '--seed', '7', '--draft', '--out', 'saida', '--json']), {
    command: 'image',
    words: ['a', 'fox'],
    out: 'saida',
    json: true,
    options: { format: '4:5', count: 2, seed: 7, draft: true },
  })
  assert.deepEqual(readCommand(['upscale', 'foto.png', '--factor', '4', '--fast']).options, { factor: 4, fast: true })
  assert.deepEqual(readCommand(['image', 'a', 'fox', '--best']).options, { best: true })
  assert.deepEqual(readCommand(['image', 'a', '--lora', 'brush:0.8', '--lora', 'sub\\grain', '--lora', 'v1:x:0']).options, { lora: [{ name: 'brush', strength: 0.8 }, { name: 'sub\\grain', strength: 1 }, { name: 'v1:x', strength: 0 }] })
  for (const bad of ['brush:3', 'brush:-1', 'brush:forte', 'brush:', '']) assert.throws(() => readCommand(['image', 'a', '--lora', bad]), UsageError, bad)
  assert.deepEqual(readCommand(['loras', '--model', 'krea']).options, { model: 'krea' })
  assert.throws(() => readCommand(['image', 'a', 'fox', '--best', '--count', '2']), /without --count/)
  assert.deepEqual(readCommand(['history']).words, [])
  assert.deepEqual(readCommand(['history', 'raposa', '--kind', 'video', '--limit', '5']).options, { kind: 'video', limit: 5 })
  assert.equal(readCommand(['status']).command, 'status')
})

test('CLI: ajuda e versão', () => {
  for (const argv of [[], ['--help'], ['-h'], ['help'], ['image', '--help']]) assert.equal(readCommand(argv).command, 'help')
  assert.equal(readCommand(['--version']).command, 'version')
})

test('CLI: uso errado diz o que está errado', () => {
  const wrong = (/** @type {string[]} */ argv, /** @type {RegExp} */ why) => assert.throws(() => readCommand(argv), e => e instanceof UsageError && why.test(e.message))
  wrong(['paint'], /Unknown command: paint/)
  wrong(['image'], /image needs a prompt/)
  wrong(['upscale'], /upscale needs a file/)
  wrong(['edit', 'foto.png'], /edit needs a file and what to change/)
  wrong(['upscale', 'a.png', 'b.png'], /Too many arguments/)
  wrong(['image', 'x', '--format', '2:1'], /--format must be one of/)
  wrong(['image', 'x', '--count', '5'], /--count must be a whole number from 1 to 4/)
  wrong(['image', 'x', '--seed=-1'], /--seed must be a whole number/)
  wrong(['image', 'x', '--seed', '-1'], /--seed/)
  wrong(['upscale', 'a.png', '--factor', '3'], /--factor must be 2 or 4/)
  wrong(['video', 'x', '--seconds', '9'], /--seconds must be from 2 to 5/)
  wrong(['history', '--kind', 'song'], /--kind must be image, video or audio/)
  wrong(['image', 'x', '--steps', '9'], /Unknown option '--steps'/)
  wrong(['models', 'extra'], /Too many arguments/)
  for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) wrong([name], /Unknown command/)
})

test('tamanho da imagem: PNG, JPG e WEBP pelo cabeçalho; outro arquivo, null', () => {
  const png = Buffer.alloc(33)
  png.writeUInt32BE(0x89504e47, 0)
  png.writeUInt32BE(640, 16)
  png.writeUInt32BE(480, 20)
  assert.deepEqual(imageSize(png), { width: 640, height: 480 })
  // JPEG: SOI, um APP0 curto e o SOF0 com altura 300 e largura 200.
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x2c, 0x00, 0xc8, 0x03, 0, 0, 0, 0, 0, 0])
  assert.deepEqual(imageSize(jpg), { width: 200, height: 300 })
  const webp = Buffer.alloc(32)
  webp.write('RIFF', 0, 'ascii')
  webp.write('WEBP', 8, 'ascii')
  webp.write('VP8X', 12, 'ascii')
  webp.writeUIntLE(1023, 24, 3)
  webp.writeUIntLE(767, 27, 3)
  assert.deepEqual(imageSize(webp), { width: 1024, height: 768 })
  assert.equal(imageSize(Buffer.from('não é imagem')), null)
})

test('JPEG de celular: a rotação do EXIF troca largura e altura, como a janela e o motor leem', () => {
  /** JPEG com um APP1 Exif (orientação n, em big ou little endian) e o SOF0 de 4032×3024. @param {number} n @param {boolean} little */
  const photo = (n, little) => {
    const tiff = Buffer.alloc(26)
    tiff.write(little ? 'II' : 'MM', 0, 'ascii')
    const u16 = (/** @type {number} */ v, /** @type {number} */ at) => (little ? tiff.writeUInt16LE(v, at) : tiff.writeUInt16BE(v, at))
    u16(42, 2)
    little ? tiff.writeUInt32LE(8, 4) : tiff.writeUInt32BE(8, 4)
    u16(1, 8) // uma entrada
    u16(0x0112, 10)
    u16(3, 12) // SHORT
    little ? tiff.writeUInt32LE(1, 14) : tiff.writeUInt32BE(1, 14)
    u16(n, 18)
    const app1 = Buffer.concat([Buffer.from('Exif\0\0', 'ascii'), tiff])
    const head = Buffer.from([0xff, 0xe1, 0, 0])
    head.writeUInt16BE(app1.length + 2, 2)
    const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, 0x0b, 0xd0, 0x0f, 0xc0, 0x03, 0, 0, 0, 0, 0, 0])
    return Buffer.concat([Buffer.from([0xff, 0xd8]), head, app1, sof])
  }
  assert.deepEqual(imageSize(photo(1, false)), { width: 4032, height: 3024 })
  assert.deepEqual(imageSize(photo(3, true)), { width: 4032, height: 3024 })
  assert.deepEqual(imageSize(photo(6, false)), { width: 3024, height: 4032 })
  assert.deepEqual(imageSize(photo(8, true)), { width: 3024, height: 4032 })
})

test('framesui.cmd: modo Node, pasta do perfil e os argumentos; perfil como %APPDATA% e afins', () => {
  const env = { LOCALAPPDATA: 'C:\\Users\\José\\AppData\\Local', APPDATA: 'C:\\Users\\José\\AppData\\Roaming', USERPROFILE: 'C:\\Users\\José' }
  const shim = cmdShim({
    exe: 'C:\\Users\\José\\AppData\\Local\\Programs\\FramesUI\\FramesUI.exe',
    script: 'C:\\Users\\José\\AppData\\Local\\Programs\\FramesUI\\resources\\app.asar.unpacked\\src\\cli\\main.mjs',
    dir: 'C:\\Users\\José\\AppData\\Roaming\\frames',
    env,
  })
  assert.ok(!/José/.test(shim), 'o nome com acento não pode ficar no arquivo')
  assert.match(shim, /^@echo off\r\nsetlocal\r\n/)
  assert.match(shim, /set "ELECTRON_RUN_AS_NODE=1"\r\n/)
  assert.match(shim, /set "FRAMES_MCP_DIR=%APPDATA%\\frames"\r\n/)
  assert.match(shim, /"%LOCALAPPDATA%\\Programs\\FramesUI\\FramesUI.exe" "%LOCALAPPDATA%\\Programs\\FramesUI\\resources\\app.asar.unpacked\\src\\cli\\main.mjs" %\*\r\n/)
  assert.ok(!shim.includes('FRAMES_MCP_APP'), 'app instalado não leva a pasta do código')
  assert.ok(!shim.includes('chcp'), 'tudo em ASCII: sem trocar a página de código')
  // Instalado fora do perfil numa pasta com acento: troca para UTF-8 e volta a página de código no fim.
  const odd = cmdShim({ exe: 'D:\\Programas\\Ação\\FramesUI.exe', script: 'D:\\Programas\\Ação\\cli.mjs', dir: 'C:\\Users\\ana\\AppData\\Roaming\\frames', appPath: 'D:\\código', env: { APPDATA: 'C:\\Users\\ana\\AppData\\Roaming' } })
  assert.match(odd, /chcp 65001 >nul/)
  assert.match(odd, /chcp %FRAMES_CP% >nul\r\nexit \/b %FRAMES_EXIT%\r\n$/)
  assert.match(odd, /set "FRAMES_MCP_APP=D:\\código"/)
  // % de verdade no caminho: dobrado, senão o cmd lê como variável.
  const pct = cmdShim({ exe: 'D:\\100%x\\FramesUI.exe', script: 'D:\\100%x\\cli.mjs', dir: 'C:\\p%TEMP%\\frames', env: {} })
  assert.match(pct, /"D:\\100%%x\\FramesUI.exe" "D:\\100%%x\\cli.mjs" %\*/)
  assert.match(pct, /set "FRAMES_MCP_DIR=C:\\p%%TEMP%%\\frames"/)
})

test('framesui.cmd de verdade: roda o script com os argumentos e devolve o código de saída', { skip: process.platform !== 'win32' }, () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-cli-'))
  const script = path.join(dir, 'eco.mjs')
  writeFileSync(script, 'console.log(JSON.stringify({ args: process.argv.slice(2), node: process.env.ELECTRON_RUN_AS_NODE, dir: process.env.FRAMES_MCP_DIR })); process.exit(3)\n')
  // Pasta com % e espaço: o cmd não pode trocar nada no caminho.
  const odd = path.join(dir, '100%PATH% a')
  mkdirSync(odd)
  const file = path.join(dir, 'framesui.cmd')
  writeFileSync(file, cmdShim({ exe: process.execPath, script, dir: path.join(odd, 'perfil'), env: {} }))
  const out = spawnSync('cmd.exe', ['/d', '/c', file, 'image', 'a red boat', '--json'], { encoding: 'utf8' })
  assert.equal(out.status, 3)
  assert.deepEqual(JSON.parse(out.stdout), { args: ['image', 'a red boat', '--json'], node: '1', dir: path.join(odd, 'perfil') })
})

test('CLI de verdade: "-" lê o pedido da entrada padrão; Unknown command sai com 2', () => {
  const main = path.resolve('src/cli/main.mjs')
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-cli-sem-app-'))
  // Sem app nem token: o pedido é lido primeiro e a falta de ligação vem depois, com 3.
  const run = (/** @type {string[]} */ args, /** @type {string} */ input) => spawnSync(process.execPath, [main, ...args], { input, encoding: 'utf8', env: { ...process.env, FRAMES_MCP_DIR: dir } })
  const empty = run(['image', '-'], '   \n')
  assert.equal(empty.status, 2)
  assert.match(empty.stderr, /The prompt from standard input is empty/)
  const off = run(['image', '-'], 'a "quoted" prompt & more\n')
  assert.equal(off.status, 3)
  assert.match(off.stderr, /MCP and CLI are off/)
  const unknown = run(['constructor'], '')
  assert.equal(unknown.status, 2)
  const version = run(['--version'], '')
  assert.equal(version.status, 0)
  assert.match(version.stdout, /^FramesUI \d+\.\d+\.\d+/)
})

test('CLI de verdade: resposta grande por pipe chega inteira antes de sair (no Linux e no Mac o pipe é assíncrono)', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-cli-grande-'))
  const token = newToken(dir)
  // O app de mentira: aceita o token e responde a lista de modelos com uns 2 MB.
  const models = Array.from({ length: 20_000 }, (_, i) => ({ name: `model_${i}`, title: `Model number ${i} with a long title`, missing: i % 3 }))
  const sockets = new Set()
  const server = net.createServer(socket => {
    sockets.add(socket)
    socket.on('error', () => {})
    acceptLink(socket, token).then(() =>
      readLines(
        socket,
        (/** @type {any} */ msg) => writeLine(socket, { jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: JSON.stringify(models) }] } }),
        () => socket.destroy(),
      ),
    )
  })
  await new Promise(resolve => server.listen(pipeName(dir), () => resolve(undefined)))
  try {
    const child = spawn(process.execPath, [path.resolve('src/cli/main.mjs'), 'models', '--json'], { env: { ...process.env, FRAMES_MCP_DIR: dir } })
    let out = ''
    child.stdout.setEncoding('utf8').on('data', chunk => (out += chunk))
    const code = await new Promise(resolve => child.on('close', resolve))
    assert.equal(code, 0)
    assert.equal(JSON.parse(out).length, models.length, `chegaram ${out.length} caracteres`)
  } finally {
    for (const s of sockets) s.destroy()
    await new Promise(resolve => server.close(() => resolve(undefined)))
  }
})

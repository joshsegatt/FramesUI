import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { deflateRawSync } from 'node:zlib'
import { unpacked, watchDisk } from '../src/engine/install.mjs'
import { gitPart, openSize, overall, uvReader, WEIGHTS, zipIndex } from '../src/engine/installpace.mjs'

test('a instalação inteira: os pesos somam 1 e a conta só cresce de um passo ao outro', () => {
  assert.ok(Math.abs(WEIGHTS.reduce((a, b) => a + b, 0) - 1) < 1e-9)
  let last = -1
  for (const n of [1, 2, 3, 4]) for (const part of [0, 0.5, 1]) {
    const now = overall(n, part)
    assert.ok(now >= last, `passo ${n}, ${part}`)
    last = now
  }
  assert.equal(overall(1, 0), 0)
  assert.ok(Math.abs(overall(4, 1) - 1) < 1e-9)
  assert.equal(overall(3, 7), overall(3, 1)) // medida fora da faixa não estoura
  assert.equal(overall(3, -1), overall(3, 0))
})

test('git: a porcentagem do que veio e do que foi escrito; o resto não é andamento', () => {
  assert.ok(Math.abs(/** @type {number} */ (gitPart('Receiving objects:  50% (600/1200), 12.10 MiB | 8.01 MiB/s')) - 0.45) < 1e-9)
  assert.equal(gitPart('Receiving objects: 100% (1200/1200), 24.10 MiB | 8.01 MiB/s, done.'), 0.9)
  assert.equal(gitPart('Updating files: 100% (900/900), done.'), 1)
  for (const line of ["Cloning into 'C:\\Frames\\engine-frames'...", 'remote: Counting objects: 100% (1200/1200), done.', 'fatal: unable to access']) assert.equal(gitPart(line), null)
})

test('uv: anda pelos bytes que ele anuncia, na ordem de verdade', () => {
  // A saída do uv 0.13.12 neste PC, instalando numpy, pillow e aiohttp.
  const read = uvReader()
  assert.equal(read('Using Python 3.13.18 environment at: v'), null)
  assert.equal(read('Resolved 11 packages in 310ms')?.part, 0.05)
  read('Downloading numpy (12.0MiB)')
  read('Downloading pillow (6.9MiB)')
  const one = read(' Downloaded pillow')
  assert.ok(one && Math.abs(one.part - (0.05 + 0.75 * (6.9 / 18.9))) < 1e-6)
  assert.equal(Math.round((one?.got ?? 0) / 2 ** 20), 7)
  const all = read(' Downloaded numpy')
  assert.ok(all && Math.abs(all.part - 0.8) < 1e-6)
  assert.equal(read('Prepared 11 packages in 5.93s')?.part, 0.85)
  assert.equal(read(' + numpy==2.5.5'), null)
  assert.equal(read('Installed 11 packages in 189ms')?.part, 1)
})

test('uv: pacote anunciado depois, linha repetida e pacote que ele não anunciou não fazem voltar nem estourar', () => {
  const read = uvReader()
  read('Resolved 3 packages in 1ms')
  read('Downloading a (10.0MiB)')
  const before = read(' Downloaded a')?.part ?? 0
  const late = read('Downloading torch (2.7GiB)')
  assert.ok(late && late.part >= before)
  const odd = read(' Downloaded nunca-anunciado')
  assert.ok(odd === null || odd.part >= before)
  for (let i = 0; i < 5; i++) assert.ok((read(' Downloaded torch')?.part ?? 0) <= 0.85)
})

/** Um zip de verdade, com um arquivo comprimido e um guardado. @param {[string, Buffer, boolean][]} files */
function zip(files) {
  const [bodies, index] = [/** @type {Buffer[]} */ ([]), /** @type {Buffer[]} */ ([])]
  let at = 0
  for (const [name, data, squeeze] of files) {
    const packed = squeeze ? deflateRawSync(data) : data
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50, 0)
    head.writeUInt32LE(packed.length, 18)
    head.writeUInt32LE(data.length, 22)
    head.writeUInt16LE(name.length, 26)
    const row = Buffer.alloc(46)
    row.writeUInt32LE(0x02014b50, 0)
    row.writeUInt32LE(packed.length, 20)
    row.writeUInt32LE(data.length, 24)
    row.writeUInt16LE(name.length, 28)
    row.writeUInt32LE(at, 42)
    bodies.push(head, Buffer.from(name), packed)
    index.push(row, Buffer.from(name))
    at += 30 + name.length + packed.length
  }
  const list = Buffer.concat(index)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt32LE(list.length, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...bodies, list, end])
}

test('pacote .whl: o tamanho aberto vem do índice do zip, não do arquivo comprimido', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-whl-'))
  try {
    const file = path.join(dir, 'torch-1.0-py3-none-any.whl')
    writeFileSync(file, zip([['a.bin', Buffer.alloc(3_000_000, 7), true], ['b.bin', Buffer.alloc(120_000, 1), false]]))
    writeFileSync(path.join(dir, 'want.in'), 'torch') // o resto da pasta não conta
    assert.ok(statSync(file).size < 200_000)
    assert.equal(unpacked(dir), 3_120_000)
    // Pacote cortado ou que não é zip: não conta, e não derruba a instalação.
    writeFileSync(path.join(dir, 'ruim.whl'), Buffer.alloc(90_000, 3))
    assert.equal(unpacked(dir), 3_120_000)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  assert.equal(zipIndex(Buffer.alloc(100), 100), null)
  assert.equal(openSize(Buffer.alloc(0)), 0)
})

test('disco: conta só o que apareceu depois de começar, sem voltar quando a pasta temporária muda de lugar', async () => {
  const cache = mkdtempSync(path.join(os.tmpdir(), 'frames-cache-'))
  /** @type {number[]} */
  const seen = []
  let stop = () => {}
  // Espera pelo valor, com limite, em vez de um tempo fixo: em computador
  // ocupado 90 ms passam sem o contador rodar, sem nada estar errado. Se o
  // limite acabar, a conferência seguinte falha mostrando o que veio.
  /** @param {() => boolean} ok */
  const until = async ok => {
    for (let i = 0; i < 250 && !ok(); i++) await new Promise(r => setTimeout(r, 20))
  }
  try {
    mkdirSync(path.join(cache, 'archive-v0', 'antigo'), { recursive: true })
    writeFileSync(path.join(cache, 'archive-v0', 'antigo', 'x'), Buffer.alloc(900_000))
    stop = watchDisk(cache, 1_000_000, part => seen.push(part), 20)
    await until(() => seen.length > 1)
    assert.ok(seen.length > 1 && seen.every(p => p === 0), 'o cache antigo não é andamento')
    mkdirSync(path.join(cache, '.tmpAb1', 'torch'), { recursive: true })
    writeFileSync(path.join(cache, '.tmpAb1', 'torch', 'c.dll'), Buffer.alloc(400_000))
    await until(() => seen.at(-1) === 0.4)
    assert.equal(seen.at(-1), 0.4)
    rmSync(path.join(cache, '.tmpAb1'), { recursive: true })
    // Aqui o valor não pode mudar: não há o que esperar, só dar um tempo
    // curto para ele mudar se fosse mudar.
    await new Promise(r => setTimeout(r, 90))
    assert.equal(seen.at(-1), 0.4)
    mkdirSync(path.join(cache, 'archive-v0', 'novo'))
    writeFileSync(path.join(cache, 'archive-v0', 'novo', 'c.dll'), Buffer.alloc(3_000_000))
    await until(() => seen.at(-1) === 1)
    assert.equal(seen.at(-1), 1, 'mais que o esperado não passa do inteiro')
  } finally {
    stop()
    rmSync(cache, { recursive: true, force: true })
  }
  const end = seen.length
  await new Promise(r => setTimeout(r, 60))
  assert.equal(seen.length, end, 'parou de contar')
})

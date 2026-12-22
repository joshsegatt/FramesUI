import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fits, imageSize, isCut, MAX_STREAK, parseBatch, planItems, runBatch, scanFolder, StopBatch } from '../src/engine/batch.mjs'

/** Só o começo de cada formato, com o tamanho pedido. */
const png = (w, h) => {
  const b = Buffer.alloc(33)
  b.writeUInt32BE(0x89504e47, 0)
  b.writeUInt32BE(w, 16)
  b.writeUInt32BE(h, 20)
  return b
}
/** @param {{ turn?: number, little?: boolean, pad?: number }} [o] turn: orientação do EXIF; pad: bloco grande antes do tamanho */
const jpg = (w, h, { turn = 0, little = true, pad = 0 } = {}) => {
  const parts = [Buffer.from([0xff, 0xd8])]
  const block = (mark, body) => {
    const head = Buffer.from([0xff, mark, 0, 0])
    head.writeUInt16BE(body.length + 2, 2)
    parts.push(head, body)
  }
  if (turn) {
    const t = Buffer.alloc(26)
    t.write(little ? 'II' : 'MM', 0, 'latin1')
    const [u16, u32] = little ? ['writeUInt16LE', 'writeUInt32LE'] : ['writeUInt16BE', 'writeUInt32BE']
    t[u16](42, 2)
    t[u32](8, 4)
    t[u16](1, 8)
    t[u16](0x0112, 10)
    t[u16](3, 12)
    t[u32](1, 14)
    t[u16](turn, 18)
    block(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t]))
  }
  for (let left = pad; left > 0; left -= 60_000) block(0xe2, Buffer.alloc(Math.min(60_000, left)))
  block(0xc4, Buffer.alloc(20)) // tabela de Huffman: C4 não é tamanho
  const sof = Buffer.alloc(15)
  sof[0] = 8
  sof.writeUInt16BE(h, 1)
  sof.writeUInt16BE(w, 3)
  block(0xc2, sof)
  parts.push(Buffer.from([0xff, 0xda, 0, 2]), Buffer.alloc(20))
  return Buffer.concat(parts)
}
const webp = (kind, w, h) => {
  const b = Buffer.alloc(40)
  b.write('RIFF', 0, 'latin1')
  b.write('WEBP', 8, 'latin1')
  b.write(kind, 12, 'latin1')
  if (kind === 'VP8X') (b.writeUIntLE(w - 1, 24, 3), b.writeUIntLE(h - 1, 27, 3))
  else if (kind === 'VP8L') b.writeUInt32LE((((h - 1) << 14) | (w - 1)) >>> 0, 21)
  else (b.writeUInt16LE(w, 26), b.writeUInt16LE(h, 28))
  return b
}

test('tamanho de PNG, JPEG e WEBP pelo começo do arquivo, com a foto já girada', () => {
  for (const [b, w, h] of [
    [png(640, 480), 640, 480],
    [jpg(4000, 3000), 4000, 3000],
    [jpg(4000, 3000, { turn: 1 }), 4000, 3000],
    [jpg(4000, 3000, { turn: 3 }), 4000, 3000],
    [jpg(4000, 3000, { turn: 6 }), 3000, 4000],
    [jpg(4000, 3000, { turn: 8, little: false }), 3000, 4000],
    [webp('VP8X', 5000, 70), 5000, 70],
    [webp('VP8L', 16384, 3), 16384, 3],
    [webp('VP8 ', 800, 600), 800, 600],
  ])
    assert.deepEqual(imageSize(b), { width: w, height: h })
  for (const b of [Buffer.alloc(0), Buffer.alloc(200), Buffer.from('GIF89a'.padEnd(60, 'x')), jpg(10, 10).subarray(0, 30), png(0, 5), webp('ABCD', 1, 1)]) assert.equal(imageSize(b), null)
  // EXIF cortado ou absurdo não derruba a leitura.
  const bad = jpg(40, 30, { turn: 6 })
  bad.writeUInt32LE(0xffffff, 16)
  assert.deepEqual(imageSize(bad), { width: 40, height: 30 })
})

test('arquivo que acaba antes da imagem é percebido, mesmo com miniatura inteira no começo', () => {
  const end = Buffer.from([0xff, 0xd9])
  const whole = Buffer.concat([jpg(10, 10), end])
  // Miniatura com fim próprio dentro de um bloco: não vale como o fim da foto.
  const thumb = Buffer.concat([whole.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, 6, 1, 2, 0xff, 0xd9]), jpg(10, 10).subarray(2)])
  const riff = webp('VP8X', 9, 8)
  riff.writeUInt32LE(32, 4)
  const doc = Buffer.concat([png(4, 4), Buffer.from('\0\0\0\0IEND\xaeB`\x82', 'latin1')])
  assert.deepEqual([whole, Buffer.concat([thumb, end]), Buffer.concat([whole, Buffer.from('sobra')]), riff, doc].map(isCut), [false, false, false, false, false])
  assert.deepEqual([jpg(10, 10), thumb, riff.subarray(0, 36), png(4, 4), Buffer.alloc(4)].map(isCut), [true, true, true, true, true])
})

test('lê só as imagens da própria pasta, na ordem do Explorador, e conta o que ficou de fora', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-lote-'))
  try {
    mkdirSync(path.join(dir, 'dentro.png'))
    writeFileSync(path.join(dir, 'foto 10.jpg'), jpg(20, 10))
    writeFileSync(path.join(dir, 'foto 2.JPG'), jpg(20, 10, { turn: 6, pad: 200_000 }))
    writeFileSync(path.join(dir, 'a.webp'), webp('VP8X', 9, 8))
    writeFileSync(path.join(dir, 'falsa.png'), 'isto não é uma imagem, só tem o nome')
    writeFileSync(path.join(dir, 'vazia.jpg'), '')
    writeFileSync(path.join(dir, 'notas.txt'), 'x')
    const r = await scanFolder(dir)
    assert.deepEqual(r.images.map(i => [i.name, i.width, i.height]), [['a.webp', 9, 8], ['foto 2.JPG', 10, 20], ['foto 10.jpg', 20, 10]])
    assert.deepEqual([r.others, r.broken, r.more], [1, 2, 0])
    await assert.rejects(scanFolder(path.join(dir, 'nada')))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('o limite de tamanho é o do resultado de cada ferramenta', () => {
  const photo = { width: 4000, height: 3000 } // 12 MP
  assert.deepEqual([fits(photo, { tool: 'upscale', factor: 2 }), fits(photo, { tool: 'upscale', factor: 4 }), fits(photo, { tool: 'edit' }), fits(photo, { tool: 'cutout' })], [true, false, true, true])
  assert.equal(fits({ width: 10_000, height: 6000 }, { tool: 'edit' }), false)
})

test('originais com o mesmo nome e outra extensão não viram o mesmo resultado', () => {
  assert.deepEqual(planItems(['a.jpg', 'A.png', 'a (2).webp', 'b.c.jpeg']).map(i => i.out), ['a.png', 'A (2).png', 'a (2) (2).png', 'b.c.png'])
})

const batch = n => ({ id: 'x', from: 'C:/de', to: 'C:/para', work: { tool: 'cutout' }, items: planItems(Array.from({ length: n }, (_, i) => `${i}.png`)), state: 'stopped', why: '', at: 1 })
const states = b => b.items.map(i => i.status[0]).join('')
/** @param {any} b @param {(name: string) => void} one @param {AbortSignal} [signal] */
const go = async (b, one, signal = new AbortController().signal) => {
  const saved = []
  await runBatch(b, { one: async i => one(i.name), save: () => saved.push(states(b)), tell: () => {}, signal })
  return saved
}

test('uma imagem que falha não para as outras, e cada passo fica gravado', async () => {
  const b = batch(4)
  const saved = await go(b, name => {
    if (name === '1.png') throw new Error('não deu')
  })
  assert.equal(states(b), 'dfdd')
  assert.deepEqual([b.state, b.items[1].error, saved.includes('dfww')], ['done', 'não deu', true])
  // De novo, só a que falhou.
  b.items[1].status = 'wait'
  const did = []
  await go(b, name => did.push(name))
  assert.deepEqual([did, states(b), b.items[1].error], [['1.png'], 'dddd', undefined])
})

test('parar deixa a imagem da vez para depois, sem contar como falha', async () => {
  const b = batch(3)
  const ctrl = new AbortController()
  await go(b, name => {
    if (name === '1.png') {
      ctrl.abort()
      throw new Error('Generation canceled.')
    }
  }, ctrl.signal)
  assert.deepEqual([states(b), b.state, b.why], ['dww', 'stopped', ''])
  await go(b, () => {})
  assert.deepEqual([states(b), b.state], ['ddd', 'done'])
})

test('falhas seguidas ou um erro que não é da imagem param o lote com o motivo', async () => {
  const b = batch(MAX_STREAK + 3)
  await go(b, () => {
    throw new Error('sem motor')
  })
  assert.deepEqual([states(b), b.state, b.why], ['f'.repeat(MAX_STREAK) + 'www', 'stopped', 'sem motor'])
  const c = batch(3)
  await go(c, name => {
    if (name === '1.png') throw new StopBatch('disco cheio')
  })
  assert.deepEqual([states(c), c.state, c.why], ['dww', 'stopped', 'disco cheio'])
  // Falhas espalhadas não param.
  const d = batch(12)
  await go(d, name => {
    if (parseInt(name) % 2) throw new Error('x')
  })
  assert.equal(d.state, 'done')
})

test('o lote gravado volta parado, e um arquivo estragado ou com caminho nos nomes não volta', () => {
  const b = batch(2)
  b.state = 'running'
  assert.equal(parseBatch(JSON.stringify(b))?.state, 'stopped')
  // As cópias que ficaram na entrada do motor: só nomes que o app dá.
  assert.deepEqual(parseBatch(JSON.stringify({ ...b, left: ['frames_fundo_1_ab.jpg', '../x', 'example.png', 'frames_/../y', 3] }))?.left, ['frames_fundo_1_ab.jpg'])
  b.items.forEach(i => (i.status = 'done'))
  assert.equal(parseBatch(JSON.stringify(b))?.state, 'done')
  for (const bad of ['', '{', 'null', '[]', JSON.stringify({ ...b, work: { tool: 'rm' } }), JSON.stringify({ ...b, items: [{ ...b.items[0], name: '../x.png' }] }), JSON.stringify({ ...b, items: [{ ...b.items[0], out: '..' }] })]) assert.equal(parseBatch(bad), null)
})

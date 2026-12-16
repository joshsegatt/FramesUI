import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { readEntries, recoverCut, writeEntries } from '../src/engine/history.mjs'

const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-history-'))
after(() => rmSync(dir, { recursive: true, force: true }))
const out = path.join(dir, 'output')
const file = path.join(dir, 'frames-history.json')
mkdirSync(out)

const graph = {
  1: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'modelo.safetensors' } },
  2: { class_type: 'CLIPTextEncode', inputs: { text: 'a red fox, coração' } },
  3: { class_type: 'KSampler', inputs: { seed: 42, steps: 25, cfg: 6, positive: ['2', 0] } },
  4: { class_type: 'CreateVideo', inputs: { width: 832, height: 480, length: 49, fps: 24 } },
}
const block = (type, data) => {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(data.length)
  head.write(type, 4, 'latin1')
  return Buffer.concat([head, data, Buffer.alloc(4)])
}
/** PNG como o motor grava: tamanho no cabeçalho e o pedido num texto (latin1: acento vai escapado no JSON). */
const png = g => {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(1344, 0)
  ihdr.writeUInt32BE(768, 4)
  const json = JSON.stringify(g).replace(/[\u0080-￿]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), block('IHDR', ihdr), block('tEXt', Buffer.from(`prompt\0${json}`, 'latin1')), block('IEND', Buffer.alloc(0))])
}
/** Pedaço de MP4 com as etiquetas do motor: chave "prompt" e o bloco "data" com o JSON. */
const mp4 = g => {
  const json = Buffer.from(JSON.stringify(g))
  const size = Buffer.alloc(4)
  size.writeUInt32BE(json.length + 16)
  return Buffer.concat([Buffer.from('ftypkeys\0\0\0\x0emdtaprompt\0\0\0\x0fmdtaencoder\0\0\0\0ilst\0\0\0\0\0\0\0\x01', 'latin1'), size, Buffer.from('data\0\0\0\x01\0\0\0\0', 'latin1'), json, Buffer.from('\0\0\0\x20\0\0\0\x02resto')])
}
const save = (name, bytes, seconds) => {
  writeFileSync(path.join(out, name), bytes)
  utimesSync(path.join(out, name), seconds, seconds)
}
const entry = n => ({ file: `Frames_${n}.png`, prompt: 'x', seed: 1, steps: 1, cfg: 1, width: 1, height: 1, model: '', seconds: 1, at: 2_000_000 + n, fav: n === 0 })

test('histórico passa de 500 itens sem perder nenhum, nem os favoritos', () => {
  const list = Array.from({ length: 1200 }, (_, n) => entry(n))
  for (const e of list) writeFileSync(path.join(out, e.file), '')
  writeEntries(file, list)
  const back = readEntries(file, out)
  assert.equal(back.length, 1200)
  assert.equal(back[0].fav, true)
  assert.ok(!existsSync(`${file}.new`))
  // Arquivo apagado do disco sai da lista.
  rmSync(path.join(out, 'Frames_7.png'))
  assert.equal(readEntries(file, out).length, 1199)
})

test('histórico estragado é guardado ao lado em vez de sumir', () => {
  writeFileSync(file, '[{"file":"Frames_1.p')
  assert.deepEqual(readEntries(file, out), [])
  assert.equal(readFileSync(`${file}.bad`, 'utf8'), '[{"file":"Frames_1.p')
})

test('o que o limite antigo cortou volta, lido de dentro dos arquivos', () => {
  const list = Array.from({ length: 500 }, (_, n) => entry(n))
  save('Frames_antiga.png', png(graph), 1000)
  save('Frames_video_1_.mp4', mp4(graph), 1500)
  save('Frames_sem_pedido.png', Buffer.from('nada'), 1000)
  save('trilha.png', png(graph), 1000) // de outro programa que usa o mesmo motor
  save('Frames_nova.png', png(graph), 3000) // mais nova que o corte: não foi o limite que tirou
  const back = recoverCut(list, out, 'Fluxo')
  assert.deepEqual(back.map(e => e.file), ['Frames_video_1_.mp4', 'Frames_antiga.png'])
  const { graph: g, ...image } = back[1]
  assert.deepEqual(image, { file: 'Frames_antiga.png', prompt: 'a red fox, coração', seed: 42, steps: 25, cfg: 6, width: 1344, height: 768, model: 'modelo.safetensors', seconds: 0, at: 1_000_000 })
  assert.deepEqual(g, graph)
  assert.deepEqual([back[0].kind, back[0].width, back[0].height, back[0].duration], ['video', 832, 480, 2])
  assert.deepEqual(recoverCut([...list, ...back], out, ''), [], 'de novo, nada a fazer')
  // Histórico estragado (vazio): volta tudo o que tem o pedido dentro do arquivo.
  assert.deepEqual(recoverCut([], out, '').map(e => e.file), ['Frames_nova.png', 'Frames_video_1_.mp4', 'Frames_antiga.png'])
})

test('configurações da tela no histórico: só objeto simples e pequeno', async () => {
  const { keepParams } = await import('../src/engine/history.mjs')
  assert.deepEqual(keepParams({ kind: 'image', ui: { prompt: 'a' } }), { kind: 'image', ui: { prompt: 'a' } })
  assert.equal(keepParams(null), undefined)
  assert.equal(keepParams([1, 2]), undefined)
  assert.equal(keepParams({ big: 'x'.repeat(20_001) }), undefined)
})
test('PNG com transparência: pelo tipo de cor do cabeçalho', async () => {
  const { pngHasAlpha } = await import('../src/engine/history.mjs')
  const png = type => Uint8Array.from({ length: 33 }, (_, i) => (i === 0 ? 0x89 : i === 25 ? type : 0))
  assert.equal(pngHasAlpha(png(6)), true, 'cor com alfa')
  assert.equal(pngHasAlpha(png(4)), true, 'cinza com alfa')
  assert.equal(pngHasAlpha(png(2)), false, 'cor sem alfa')
  assert.equal(pngHasAlpha(Uint8Array.from([0xff, 0xd8])), false, 'JPG')
})

test('versões: a corrente até o resultado e as feitas a partir dele, só com o que está no histórico', async () => {
  const { versionsOf } = await import('../src/renderer/versions.ts')
  // Do mais novo ao mais velho, como o histórico.
  const h = [{ file: 'e3', parent: 'e1' }, { file: 'e2', parent: 'e1' }, { file: 'e1', parent: 'a' }, { file: 'a' }, { file: 'x', parent: 'sumiu' }, { file: 'l', parent: 'l' }]
  assert.deepEqual(versionsOf(h, 'e2').chain.map(e => e.file), ['a', 'e1', 'e2'])
  assert.deepEqual(versionsOf(h, 'e1').next.map(e => e.file), ['e2', 'e3'], 'na ordem em que foram feitas')
  assert.deepEqual(versionsOf(h, 'x').chain.map(e => e.file), ['x'], 'origem que saiu do histórico')
  assert.deepEqual(versionsOf(h, 'l').chain.map(e => e.file), ['l'], 'laço não trava')
  assert.deepEqual(versionsOf(h, 'nada').chain, [])
})

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { bareMp4, MAX_CLIP_MB, readyClip } from '../src/engine/clip.mjs'
import { videoBody, videoModels } from '../src/engine/cloud.mjs'
import { mp4Info } from '../src/engine/mp4.mjs'

const mp4 = readFileSync('src/renderer/assets/vitrine/chuva.mp4')
const box = (/** @type {string} */ type, /** @type {Buffer} */ body) => {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(body.length + 8)
  head.write(type, 4, 'latin1')
  return Buffer.concat([head, body])
}
/** O mesmo vídeo com uma caixa a mais dentro de outra, com os tamanhos de fora e as posições acertados. @param {string[]} way @param {Buffer} extra */
const nested = (way, extra) => {
  const out = Buffer.from(mp4)
  let [from, to] = [0, out.length]
  for (const type of way) {
    let at = from
    while (out.toString('latin1', at + 4, at + 8) !== type) at += out.readUInt32BE(at)
    const size = out.readUInt32BE(at)
    out.writeUInt32BE(size + extra.length, at)
    ;[from, to] = [at + 8, at + size]
  }
  const all = Buffer.concat([out.subarray(0, to), extra, out.subarray(to)])
  const i = all.indexOf('stco', 0, 'latin1')
  for (let k = 0; k < all.readUInt32BE(i + 8); k++) all.writeUInt32BE(all.readUInt32BE(i + 12 + k * 4) + extra.length, i + 12 + k * 4)
  return all
}
/** O mesmo vídeo com uma caixa a mais no fim do moov, como um celular grava. O índice vem antes da imagem, então as posições andam junto. @param {Buffer} extra */
const withMoov = extra => {
  const at = mp4.indexOf('moov', 0, 'latin1') - 4
  const size = mp4.readUInt32BE(at)
  const moov = Buffer.concat([mp4.subarray(at, at + size), extra])
  moov.writeUInt32BE(moov.length)
  for (let i = moov.indexOf('stco', 0, 'latin1'); i > 0; i = moov.indexOf('stco', i + 4, 'latin1')) {
    for (let k = 0; k < moov.readUInt32BE(i + 8); k++) moov.writeUInt32BE(moov.readUInt32BE(i + 12 + k * 4) + extra.length, i + 12 + k * 4)
  }
  return Buffer.concat([mp4.subarray(0, at), moov, mp4.subarray(at + size)])
}

test('o vídeo sai sem lugar, data nem aparelho, e com o mesmo tamanho e a mesma imagem', () => {
  const dirty = Buffer.concat([withMoov(Buffer.concat([box('udta', Buffer.from('+38.7223-009.1393/SM-S938B')), box('meta', Buffer.from('com.apple.quicktime.location'))])), box('sefd', Buffer.from('SM-S938B')), Buffer.from('SM-')])
  const bare = /** @type {Uint8Array} */ (bareMp4(dirty))
  assert.ok(bare)
  assert.equal(bare.length, dirty.length)
  const text = Buffer.from(bare).toString('latin1')
  for (const secret of ['+38.7223', 'SM-', 'com.apple', 'udta', 'Lavf', 'x264']) assert.ok(!text.includes(secret), secret)
  assert.deepEqual(mp4Info(bare), mp4Info(dirty))
  assert.equal(dirty.includes('+38.7223'), true, 'o arquivo da pessoa não muda')
})

test('o que a câmera escreve entre os quadros e dentro deles também não sai', () => {
  // Câmera de carro: um bloco com o GPS que nenhuma trilha usa.
  const dash = Buffer.concat([mp4, box('mdat', Buffer.from('freeGPS N3843.33 W00908.35'))])
  const bare = /** @type {Uint8Array} */ (bareMp4(dash))
  assert.ok(bare && !Buffer.from(bare).includes('N3843'))
  assert.deepEqual(mp4Info(bare), mp4Info(mp4))
  // Texto livre dentro do primeiro quadro: no lugar do que o x264 grava, o que uma câmera gravaria.
  const inside = Buffer.from(mp4)
  const at = inside.indexOf('x264 - core', 0, 'latin1')
  assert.ok(at > inside.indexOf('mdat', 0, 'latin1'), 'o texto está na imagem')
  inside.write('GPS-SEGREDO', at, 'latin1')
  assert.ok(!Buffer.from(/** @type {Uint8Array} */ (bareMp4(inside))).includes('GPS-SEGREDO'))
  // Caixa dentro de caixa, em cada nível que fica.
  for (const way of [['moov'], ['moov', 'trak'], ['moov', 'trak', 'edts'], ['moov', 'trak', 'mdia'], ['moov', 'trak', 'mdia', 'minf'], ['moov', 'trak', 'mdia', 'minf', 'dinf'], ['moov', 'trak', 'mdia', 'minf', 'stbl']]) {
    const deep = nested(way, box('uuid', Buffer.from('0123456789abcdefGPS-SEGREDO')))
    const got = bareMp4(deep)
    assert.ok(got && !Buffer.from(got).includes('GPS-SEGREDO'), way.join('/'))
    assert.deepEqual(mp4Info(got), mp4Info(mp4))
  }
  // Sem a descrição da imagem não há como abrir os quadros.
  const blank = Buffer.from(mp4)
  blank.write('free', blank.indexOf('stsd', 0, 'latin1'), 'latin1')
  assert.equal(bareMp4(blank), null)
  // Trilha que não diz que é imagem, e tabela que aponta para fora do arquivo.
  const mute = Buffer.from(mp4)
  mute.write('free', mute.indexOf('hdlr', 0, 'latin1'), 'latin1')
  assert.equal(bareMp4(mute), null)
  const wild = Buffer.from(mp4)
  wild.writeUInt32BE(0xfffffff0, wild.indexOf('stco', 0, 'latin1') + 12)
  assert.equal(bareMp4(wild), null)
  // Imagem que não se sabe abrir por dentro.
  const odd = Buffer.from(mp4)
  odd.write('mp4v', odd.indexOf('avc1', odd.indexOf('stsd', 0, 'latin1'), 'latin1'), 'latin1')
  assert.equal(bareMp4(odd), null)
})

test('trilha de dados, arquivo que não é MP4, longo ou grande demais: recusado', () => {
  const data = box('trak', Buffer.concat([box('tkhd', Buffer.alloc(84)), box('mdia', box('hdlr', Buffer.from('\0\0\0\0\0\0\0\0metaGPS\0\0\0\0\0\0\0\0', 'latin1')))]))
  assert.equal(bareMp4(withMoov(data)), null)
  assert.throws(() => readyClip(withMoov(data)), /cannot be sure/)
  assert.throws(() => readyClip(Buffer.from('<html>')), /MP4/)
  assert.throws(() => readyClip(Buffer.concat([mp4, Buffer.alloc(MAX_CLIP_MB * 2 ** 20)])), /up to 10 seconds/)
  assert.ok(readyClip(mp4))
  // Baixado pela metade, com o índice no começo.
  const at = mp4.indexOf('moov', 0, 'latin1') - 4
  const moov = mp4.subarray(at, at + mp4.readUInt32BE(at))
  const half = Buffer.concat([box('ftyp', Buffer.from('isom')), moov, box('mdat', Buffer.alloc(5000, 7)).subarray(0, 2000)])
  assert.ok(mp4Info(half), 'o índice ainda se lê')
  assert.equal(bareMp4(half), null)
  assert.throws(() => readyClip(half), /MP4/)
})

test('só o modelo que recebe vídeo dentro do pedido o leva, como referência e sem o primeiro quadro', () => {
  const list = videoModels(JSON.parse(readFileSync('test/fixtures/cloud-models.json', 'utf8')).videos)
  assert.deepEqual(list.filter(m => m.clip).map(m => m.id), ['google/gemini-omni-1.2-flash'])
  const jpg = Uint8Array.from([255, 216, 255, 224, 0])
  const ask = { prompt: 'x', seconds: 8, first: jpg, clip: mp4 }
  const body = /** @type {any} */ (videoBody(/** @type {any} */ (list.find(m => m.clip)), ask))
  assert.equal(body.task, 'generate')
  assert.equal(body.frame_images, undefined)
  assert.deepEqual(body.input_references.map((/** @type {any} */ r) => r.type), ['video_url'])
  assert.ok(body.input_references[0].video_url.url.startsWith('data:video/mp4;base64,'))
  const other = /** @type {any} */ (videoBody(/** @type {any} */ (list.find(m => m.id === 'alibaba/wan-3.0')), ask))
  assert.equal(other.task, undefined)
  assert.equal(other.input_references, undefined)
  assert.equal(other.frame_images.length, 1)
})

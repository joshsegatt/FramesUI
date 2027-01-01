// @ts-check
// A cópia que sai do Histórico não leva o pedido nem o fluxo (clean.mjs), e continua a mesma imagem, com a marca de origem.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crc32, deflateSync } from 'node:zlib'
import { withoutRequest } from '../src/engine/clean.mjs'
import { withOrigin } from '../src/engine/origin.mjs'
import { embedded } from '../src/renderer/flow/import.mjs'

const request = JSON.stringify({ 3: { class_type: 'CLIPTextEncode', inputs: { text: 'segredo "da" Ana {1' } } })
const flow = JSON.stringify({ nodes: [{ id: 1, type: 'Note', widgets_values: ['segredo'] }], links: [] })
const SECRET = /segredo|class_type|"nodes"/
const be = (/** @type {number} */ n) => Buffer.from([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255])
const chunk = (/** @type {string} */ type, /** @type {Buffer} */ data) => Buffer.concat([be(data.length), Buffer.from(type), data, be(crc32(Buffer.concat([Buffer.from(type), data])))])
const image = [chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0])), chunk('IDAT', deflateSync(Buffer.from([0, 128]))), chunk('IEND', Buffer.alloc(0))]
const sign = Buffer.from('\x89PNG\r\n\x1a\n', 'latin1')

test('PNG: saem o pedido, o fluxo e os textos das extensões; ficam a imagem e a marca de origem', () => {
  const texts = [chunk('tEXt', Buffer.from(`prompt\0${request}`)), chunk('iTXt', Buffer.from(`workflow\0\0\0\0\0${flow}`)), chunk('tEXt', Buffer.from('parameters\0segredo, steps: 4')), chunk('zTXt', Buffer.from('x\0\0y')), chunk('eXIf', Buffer.from('segredo'))]
  const made = withOrigin(Buffer.concat([sign, image[0], ...texts, image[1], image[2]]), 'generated')
  assert.ok(embedded(made), 'o do Histórico tem')
  const copy = withoutRequest(made)
  assert.doesNotMatch(Buffer.from(copy).toString('latin1'), SECRET)
  assert.equal(embedded(copy), null)
  assert.deepEqual(Buffer.from(copy), Buffer.from(withOrigin(Buffer.concat([sign, ...image]), 'generated')))
  assert.equal(withoutRequest(copy), copy, 'sem nada a tirar, é o mesmo objeto: a cópia continua sendo um link')
})

test('PNG animado: o pedido e o fluxo, que o motor põe num bloco só dele depois da imagem, saem também', () => {
  const made = Buffer.concat([sign, image[0], image[1], chunk('comf', Buffer.from(`prompt\0${request}`)), chunk('comf', Buffer.from(`workflow\0${flow}`)), image[2]])
  assert.deepEqual(Buffer.from(withoutRequest(made)), Buffer.concat([sign, ...image]))
})

test('vídeo e som: o texto vira espaços e nada muda de lugar, nem o que só parece um pedido', () => {
  const noise = Buffer.from(Array.from({ length: 4000 }, (_, i) => (i * 37 + (i >> 3)) % 256))
  const other = '{"title":"meu filme"}'
  // O Video Combine guarda os dois num JSON só, com o pedido como texto.
  const both = JSON.stringify({ prompt: request, workflow: JSON.parse(flow) })
  for (const text of [request, flow, both]) {
    const made = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), noise, Buffer.from(text), Buffer.from([0]), noise, Buffer.from(other), noise])
    const copy = Buffer.from(withoutRequest(made))
    assert.equal(copy.length, made.length)
    assert.doesNotMatch(copy.toString('latin1'), SECRET)
    const at = made.indexOf(text)
    assert.ok(copy.subarray(0, at).equals(made.subarray(0, at)) && copy.subarray(at + text.length).equals(made.subarray(at + text.length)))
    assert.ok(copy.includes(other))
  }
})

test('JPEG e WebP: sai o Exif, onde o pedido vai; o tamanho e o aviso do WebP acompanham', () => {
  const part = (/** @type {number} */ mark, /** @type {string} */ text) => Buffer.concat([Buffer.from([0xff, mark, (text.length + 2) >> 8, (text.length + 2) & 255]), Buffer.from(text)])
  const jpeg = (/** @type {Buffer[]} */ ...more) => Buffer.concat([Buffer.from([0xff, 0xd8]), part(0xe0, 'JFIF\0x'), ...more, part(0xdb, 'q'), Buffer.from([0xff, 0xda, 0, 2, 1, 2, 0xff, 0xd9])])
  const made = jpeg(part(0xe1, `Exif\0\0${request}`), part(0xfe, 'segredo'), part(0xe1, 'http://ns.adobe.com/xap/1.0/\0<x/>'))
  assert.deepEqual(Buffer.from(withoutRequest(made)), jpeg(part(0xe1, 'http://ns.adobe.com/xap/1.0/\0<x/>')))

  const riff = (/** @type {string} */ type, /** @type {Buffer} */ data) => Buffer.concat([Buffer.from(type), Buffer.from(be(data.length)).reverse(), data, Buffer.alloc(data.length % 2)])
  const webp = (/** @type {number} */ flags, /** @type {Buffer[]} */ ...more) => {
    const body = Buffer.concat([Buffer.from('WEBP'), riff('VP8X', Buffer.from([flags, 0, 0, 0, 0, 0, 0, 0, 0, 0])), riff('ANMF', Buffer.from('abc')), ...more])
    return Buffer.concat([Buffer.from('RIFF'), Buffer.from(be(body.length)).reverse(), body])
  }
  const xmp = riff('XMP ', Buffer.from('<x/>'))
  assert.deepEqual(Buffer.from(withoutRequest(webp(8 | 4 | 2, riff('EXIF', Buffer.from(`prompt:${request}`)), xmp))), webp(4 | 2, xmp))
})

test('GIF: sai o comentário inteiro, mesmo partido em blocos; a imagem, a repetição e a marca de origem ficam', () => {
  const blocks = (/** @type {Buffer} */ data) => Buffer.concat([...Array.from({ length: Math.ceil(data.length / 255) }, (_, i) => data.subarray(i * 255, (i + 1) * 255)).flatMap(p => [Buffer.from([p.length]), p]), Buffer.from([0])])
  const comment = Buffer.concat([Buffer.from([0x21, 0xfe]), blocks(Buffer.from(JSON.stringify({ prompt: request, workflow: JSON.parse(flow), more: 'x'.repeat(400) })))])
  const loop = Buffer.concat([Buffer.from([0x21, 0xff, 11]), Buffer.from('NETSCAPE2.0'), Buffer.from([3, 1, 0, 0, 0])])
  // Uma tabela de cores na imagem e outra no arquivo, e o byte que abre um comentário dentro dos dados da imagem.
  const frame = Buffer.concat([Buffer.from([0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0x80, 9, 9, 9, 8, 8, 8, 2]), blocks(Buffer.from([0x21, 0xfe, 0x3b, 0]))])
  const made = (/** @type {Buffer[]} */ ...more) => Buffer.from(withOrigin(Buffer.concat([Buffer.from('GIF89a'), Buffer.from([1, 0, 1, 0, 0x80, 0, 0, 1, 2, 3, 4, 5, 6]), loop, ...more, frame, ...more, Buffer.from([0x3b])]), 'generated'))
  assert.deepEqual(Buffer.from(withoutRequest(made(comment))), made())
  const clean = made()
  assert.equal(withoutRequest(clean), clean)
})

test('arquivo assinado pelo fabricante não é mexido', () => {
  const told = chunk('tEXt', Buffer.from(`prompt\0${request}`))
  const signature = chunk('caBX', Buffer.from('\0\0\0\x40jumb\0\0\0\x1ejumdc2pa\0\x11\0\x10\x80\0\0\xaa\0\x38\x9b\x71\x03c2pa\0', 'latin1'))
  const made = Buffer.concat([sign, image[0], signature, told, image[1], image[2]])
  assert.equal(withoutRequest(made), made)
  // Quem só escreve o nome da assinatura no pedido não a tem: o pedido sai, e a marca de origem entra.
  const named = Buffer.concat([sign, image[0], chunk('tEXt', Buffer.from(`prompt\0${request.replace('segredo', 'segredo jumdc2pa c2pa.claim')}`)), image[1], image[2]])
  assert.doesNotMatch(Buffer.from(withoutRequest(named)).toString('latin1'), SECRET)
  assert.notEqual(withOrigin(named, 'generated'), named)
})

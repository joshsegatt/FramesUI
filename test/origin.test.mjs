import assert from 'node:assert/strict'
import test from 'node:test'
import { boxes } from '../src/engine/mp4.mjs'
import { fromPhoto, needsConsent, originOf, withOrigin } from '../src/engine/origin.mjs'
import { crc32 } from '../src/engine/zip.mjs'

const bytes = (/** @type {(string | number[])[]} */ ...parts) => Uint8Array.from(parts.flatMap(p => (typeof p === 'string' ? [...p].map(c => c.charCodeAt(0)) : p)))
const text = (/** @type {Uint8Array} */ b) => Buffer.from(b).toString('latin1')
const GENERATED = /digitalsourcetype\/trainedAlgorithmicMedia/

test('marca de origem: cada formato ganha a dele, no lugar certo, e o resto do arquivo não muda', () => {
  const png = bytes('\x89PNG\r\n\x1a\n', [0, 0, 0, 13], 'IHDR', Array(17).fill(1), [0, 0, 0, 0], 'IEND', [1, 2, 3, 4])
  const p = withOrigin(png, 'generated')
  const size = (p[33] << 24) | (p[34] << 16) | (p[35] << 8) | p[36]
  const chunk = p.subarray(37, 41 + size)
  assert.match(text(chunk), /^iTXtXML:com\.adobe\.xmp\0/)
  assert.equal(new DataView(p.buffer).getUint32(41 + size), crc32(chunk))
  assert.deepEqual([...p.subarray(0, 33), ...p.subarray(45 + size)], [...png])

  const jpg = bytes([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0x4a, 0x46, 0xff, 0xdb, 0, 2, 0xff, 0xd9])
  const j = withOrigin(jpg, 'composite')
  assert.deepEqual([...j.subarray(0, 10)], [...jpg.subarray(0, 8), 0xff, 0xe1], 'logo depois do JFIF')
  const len = (j[10] << 8) | j[11]
  assert.match(text(j.subarray(12, 10 + len)), /^http:\/\/ns\.adobe\.com\/xap\/1\.0\/\0[^]*compositeWithTrainedAlgorithmicMedia/)
  assert.deepEqual([...j.subarray(10 + len)], [...jpg.subarray(8)])

  const webp = bytes('RIFF', [18, 0, 0, 0], 'WEBPVP8X', [10, 0, 0, 0], [2, 0, 0, 0, 9, 0, 0, 9, 0, 0])
  const w = withOrigin(webp, 'generated')
  assert.equal(new DataView(w.buffer).getUint32(4, true), w.length - 8)
  assert.equal(w[20], 6, 'a animação continua, com o XMP avisado')
  assert.equal(text(w.subarray(30, 34)), 'XMP ')

  const gif = bytes('GIF89a', [1, 0, 1, 0, 0, 0, 0, 0x3b])
  const g = withOrigin(gif, 'generated')
  assert.equal(text(g.subarray(13, 27)), '\x21\xff\x0bXMP DataXMP')
  assert.deepEqual([...g.subarray(-4)], [1, 0, 0, 0x3b])

  const mp4 = bytes([0, 0, 0, 12], 'ftypisom', [0, 0, 0, 9], 'mdat', [7])
  const m = withOrigin(mp4, 'generated')
  assert.deepEqual([...m.subarray(0, mp4.length)], [...mp4])
  assert.deepEqual([...boxes(new DataView(m.buffer), 0, m.length)].map(b => [b.type, b.to]), [['ftyp', 12], ['mdat', 21], ['uuid', m.length]])

  const mp3 = bytes('ID3', [4, 0, 0, 0, 0, 0, 3], 'abc', [0xff, 0xfb])
  const a = withOrigin(mp3, 'generated')
  const tag = (a[6] << 21) | (a[7] << 14) | (a[8] << 7) | a[9]
  assert.equal(text(a.subarray(10, 14)), 'PRIV')
  assert.equal(text(a.subarray(10 + tag - 3)), 'abc\xff\xfb')

  for (const marked of [p, w, g, m, a]) {
    assert.match(text(marked), GENERATED)
    assert.equal(withOrigin(marked, 'enhanced'), marked, 'uma vez só')
  }
})

test('marca de origem: arquivo assinado por um fabricante, desconhecido ou vazio passa como está', () => {
  // Quatro letras soltas no meio da imagem comprimida não são uma assinatura.
  assert.match(text(withOrigin(bytes([0, 0, 0, 12], 'ftypisom', [0, 0, 0, 12], 'mdatc2pa'), 'generated')), GENERATED)
  for (const b of [bytes([0, 0, 0, 12], 'ftypisom', 'jumdc2pa', [0, 0x11, 0, 0x10, 0x80, 0, 0, 0xaa, 0, 0x38, 0x9b, 0x71], 'c2pa.claim.v2'), bytes('RIFF', [4, 0, 0, 0], 'WEBPVP8 '), bytes([1, 2, 3]), new Uint8Array(0)]) assert.equal(withOrigin(b, 'generated'), b)
})

test('marca de origem: a foto da pessoa não vira imagem de IA por ser recortada ou ampliada', () => {
  /** @type {Record<string, { tool?: string, parent?: string }>} */
  const list = { 'foto.png': { tool: 'photo' }, 'feita.png': {}, 'editada.png': { tool: 'edit' }, 'recorte.png': { tool: 'cutout' } }
  const of = (/** @type {{ tool?: string, parent?: string }} */ e) => originOf(e, f => list[f])
  assert.equal(of({ tool: 'photo' }), null)
  assert.equal(of({}), 'generated')
  assert.equal(of({ tool: 'cloud' }), 'generated')
  assert.equal(of({ tool: 'edit' }), 'composite')
  assert.equal(of({ tool: 'upscale' }), 'enhanced')
  assert.equal(of({ tool: 'upscale', parent: 'foto.png' }), 'enhanced')
  assert.equal(of({ tool: 'upscale', parent: 'recorte.png' }), 'enhanced')
  assert.equal(of({ tool: 'cutout', parent: 'feita.png' }), 'generated')
  assert.equal(of({ tool: 'cutout', parent: 'editada.png' }), 'composite')
  assert.equal(of({ tool: 'cutout', parent: 'sumiu.png' }), 'generated')
  // Uma ferramenta depois da outra não apaga o começo.
  Object.assign(list, { 'r1.png': { tool: 'cutout', parent: 'foto.png' }, 'r2.png': { tool: 'upscale', parent: 'r1.png' }, 'e2.png': { tool: 'upscale', parent: 'editada.png' }, 'volta.png': { tool: 'upscale', parent: 'volta.png' } })
  assert.equal(of({ tool: 'cutout', parent: 'r2.png' }), 'enhanced')
  assert.equal(of({ tool: 'cutout', parent: 'e2.png' }), 'composite')
  assert.equal(of(list['volta.png']), 'generated')
})

test('o quadro e o GIF de um vídeo da pessoa não são de IA; de um vídeo gerado, são', () => {
  /** @type {Record<string, { tool?: string, parent?: string }>} */
  const list = { 'meu.mp4': { tool: 'photo' }, 'feito.mp4': {}, 'quadro.png': { tool: 'frame', parent: 'meu.mp4' } }
  const of = (/** @type {{ tool?: string, parent?: string }} */ e) => originOf(e, f => list[f])
  for (const tool of ['frame', 'loop']) {
    assert.equal(of({ tool, parent: 'meu.mp4' }), null)
    assert.equal(of({ tool, parent: 'feito.mp4' }), 'generated')
    assert.equal(of({ tool }), 'generated', 'de antes de guardar o vídeo')
  }
  assert.equal(of({ tool: 'upscale', parent: 'quadro.png' }), 'enhanced')
})

test('quem aparece continua em cena: a autorização segue a foto pelas ferramentas', () => {
  /** @type {Record<string, { tool?: string, parent?: string }>} */
  const list = { 'foto.png': { tool: 'photo' }, 'feita.png': {}, 'corte.png': { tool: 'cutout', parent: 'foto.png' } }
  const from = (/** @type {{ tool?: string, parent?: string }} */ e) => fromPhoto(e, f => list[f])
  for (const tool of ['edit', 'relight', 'expand', 'backdrop', 'upscale', 'frame', 'extend']) {
    assert.equal(from({ tool, parent: 'foto.png' }), true, tool)
    assert.equal(from({ tool, parent: 'corte.png' }), true, tool)
    assert.equal(from({ tool, parent: 'feita.png' }), false, tool)
    assert.equal(from({ tool, parent: 'apagada.png' }), true, 'sem saber, pergunta')
  }
  assert.equal(from({ tool: 'edit' }), true, 'foto aberta do PC')
  list['volta.png'] = { tool: 'edit', parent: 'volta.png' }
  assert.equal(from(list['volta.png']), true, 'cadeia que dá a volta também não diz de onde veio')
  assert.equal(from({}), false)
  assert.equal(from({ tool: 'cloud' }), false)
})

test('autorização: vale de onde a foto veio, e um agente de fora não escapa mandando só o nome dela', () => {
  /** @type {Record<string, { tool?: string, parent?: string }>} */
  const list = { 'foto.png': { tool: 'photo' }, 'feita.png': {}, 'recorte.png': { tool: 'cutout' } }
  const needs = (/** @type {Parameters<typeof needsConsent>[0]} */ ask) => needsConsent(ask, f => list[f])
  for (const origin of ['ui', 'agent', 'mcp']) {
    assert.equal(needs({ origin }), true, 'bytes do PC')
    assert.equal(needs({ origin, consent: 'true' }), true, 'só o sim de verdade')
    assert.equal(needs({ origin, consent: true }), false)
    assert.equal(needs({ origin, entry: list['feita.png'] }), false)
  }
  assert.equal(needs({ origin: 'mcp', reuse: true }), true)
  assert.equal(needs({ origin: 'ui', reuse: true }), false, 'a variação já foi autorizada')
  for (const f of ['foto.png', 'recorte.png']) {
    assert.equal(needs({ origin: 'mcp', entry: list[f] }), true)
    assert.equal(needs({ origin: 'ui', entry: list[f] }), true)
    assert.equal(needs({ origin: 'agent', entry: list[f] }), false, 'a pessoa pôs a foto na conversa')
  }
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseText } from '../src/engine/client.mjs'
import { cleanQuery, isWikiUrl, lookup, WIKI_HOST, WIKI_MAX } from '../src/engine/wiki.mjs'

/** Resposta falsa da Wikipédia, guardando o que foi pedido. @param {Record<string, { status?: number, body: unknown }>} routes */
const fake = routes => {
  /** @type {{ url: string, headers: Record<string, string> }[]} */
  const asked = []
  /** @type {typeof fetch} */
  const get = async (url, init) => {
    asked.push({ url: String(url), headers: /** @type {any} */ (init?.headers) })
    const hit = Object.entries(routes).find(([k]) => String(url).includes(k))?.[1]
    const status = hit?.status ?? (hit ? 200 : 404)
    return /** @type {Response} */ (/** @type {unknown} */ ({ ok: status < 300, status, json: async () => hit?.body ?? {} }))
  }
  return { get, asked }
}

test('lookup: busca, lê o resumo e devolve título, texto cortado e endereço do artigo', async () => {
  const { get, asked } = fake({
    '/search/page': { body: { pages: [{ key: 'Sagrada_Família' }] } },
    '/page/summary/': { body: { type: 'standard', title: 'Sagrada Família', extract: `Basilica. ${'word '.repeat(400)}` } },
  })
  const found = await lookup('Sagrada\nFamília', { fetch: get })
  assert.equal(found?.title, 'Sagrada Família')
  assert.ok((found?.extract.length ?? 0) <= WIKI_MAX + 1)
  assert.ok(found?.extract.endsWith('…'))
  assert.equal(found?.url, 'https://en.wikipedia.org/wiki/Sagrada_Fam%C3%ADlia')
  // Só o termo vai, codificado, para o endereço fixo; sem dado da pessoa no cabeçalho.
  assert.ok(asked.every(a => a.url.startsWith(`https://${WIKI_HOST}/`)))
  assert.match(asked[0].url, /q=Sagrada%20Fam%C3%ADlia&limit=1$/)
  assert.match(asked[0].headers['Api-User-Agent'], /^FramesUI \(https:\/\/github\.com\//)
})

test('lookup: nada achado, página de desambiguação e termo vazio dão null; erro do servidor é erro', async () => {
  assert.equal(await lookup('x', { fetch: fake({ '/search/page': { body: { pages: [] } } }).get }), null)
  const dis = fake({ '/search/page': { body: { pages: [{ key: 'Mercury' }] } }, '/page/summary/': { body: { type: 'disambiguation', extract: 'Mercury may refer to' } } })
  assert.equal(await lookup('Mercury', { fetch: dis.get }), null)
  assert.equal(await lookup('   ', { fetch: fake({}).get }), null)
  await assert.rejects(lookup('x', { fetch: fake({ '/search/page': { status: 503, body: {} } }).get }), /503/)
})

test('cleanQuery e isWikiUrl: uma linha curta, e só artigo da Wikipédia abre fora do app', () => {
  assert.equal(cleanQuery(' a\r\nb\t c '), 'a b c')
  assert.equal(cleanQuery('x'.repeat(300)).length, 120)
  assert.ok(isWikiUrl('https://en.wikipedia.org/wiki/Gaud%C3%AD'))
  for (const bad of ['http://en.wikipedia.org/wiki/X', 'https://en.wikipedia.org.evil.com/wiki/X', 'https://evil.com/?https://en.wikipedia.org/wiki/X', 'https://en.wikipedia.org/w/index.php', 'https://user@en.wikipedia.org/wiki/X', 'javascript:alert(1)', 'https://en.wikipedia.org:8443/wiki/X'])
    assert.equal(isWikiUrl(bad), false, bad)
})

test('parseText: o texto que o motor manda enquanto o modelo escreve', () => {
  const node = Buffer.from('write')
  const text = Buffer.from('{"reply":"Vou é')
  const buf = Buffer.alloc(8 + node.length + text.length)
  buf.writeUInt32BE(3, 0)
  buf.writeUInt32BE(node.length, 4)
  node.copy(buf, 8)
  text.copy(buf, 8 + node.length)
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length)
  assert.deepEqual(parseText(ab), { node: 'write', text: '{"reply":"Vou é' })
  const preview = new ArrayBuffer(16)
  new DataView(preview).setUint32(0, 1)
  assert.equal(parseText(preview), null)
})

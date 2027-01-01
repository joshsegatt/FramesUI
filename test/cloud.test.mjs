import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { cleanPicture, cloudClient, cloudError, imageBody, imageModels, imagePrice, looksLikeKey, mediaType, sameHost, videoBody, videoModels, videoPrice } from '../src/engine/cloud.mjs'
import { costOf, spending } from '../src/engine/cloudprice.mjs'
import { createCloud } from '../src/engine/cloudhost.mjs'

const real = JSON.parse(readFileSync(new URL('./fixtures/cloud-models.json', import.meta.url), 'utf8'))
const KEY = 'sk-or-v1-0123456789abcdef0123456789abcdef'
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])
const wait = ms => new Promise(r => setTimeout(r, ms))
const until = async (what, fn, ms = 4000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(10)) if (fn()) return
  assert.fail(`não aconteceu: ${what}`)
}

test('listas de verdade: só o que faz imagem ou vídeo a partir de texto', () => {
  const [images, videos] = [imageModels(real.images), videoModels(real.videos)]
  assert.ok(images.length >= 3 && videos.length >= 3)
  for (const m of [...images, ...videos]) assert.ok(!/remove-background|upscale|vector|avatar/.test(m.id), m.id)
  const veo = videos.find(m => m.id === 'google/veo-3.1-lite')
  assert.deepEqual(veo.durations, [...veo.durations].sort((a, b) => a - b))
  assert.equal(veo.first, true)
  assert.deepEqual([imageModels(null), videoModels({ data: 'x' }), imageModels({ data: [null, {}, { id: 1 }] })], [[], [], []])
})
test('preço: por segundo, por imagem, teto das qualidades, foto à parte; sem conta possível é null', () => {
  assert.deepEqual(videoPrice({ duration_seconds_with_audio: '0.40', duration_seconds_with_audio_4k: '0.60', duration_seconds_without_audio: '0.20' }, true)?.each, { '': 0.4, '4k': 0.6 })
  assert.equal(videoPrice({ video_tokens: '0.0000047' }, true), null)
  const cents = videoPrice({ cents_per_video_output_second_720p: '3', cents_per_image_input: '1', minimum_cents_per_generation: '20' }, true)
  assert.ok(Math.abs(costOf(cents, '720p', 10, 1) - 0.31) < 1e-9)
  assert.equal(costOf(cents, '720p', 1), 0.2, 'o mínimo do pedido')
  const image = imagePrice({ endpoints: [{ pricing: [{ billable: 'output_image', unit: 'image', cost_usd: 0.01, variant: 'low_1k' }, { billable: 'output_image', unit: 'image', cost_usd: 0.03, variant: 'high_1k' }, { billable: 'output_image', unit: 'image', cost_usd: 0.09, variant: 'high_1.5k' }, { billable: 'input_image', unit: 'image', cost_usd: 0.002 }] }] })
  assert.equal(costOf(image, '1K', 2), 0.06)
  assert.equal(costOf(image, '1.5K', 1, 1), 0.092)
  assert.equal(costOf(image, '', 1), 0.09, 'sem tamanho, o mais caro')
  assert.equal(imagePrice({ endpoints: [{ pricing: [{ billable: 'output_image', unit: 'token', cost_usd: 0.00003 }] }] }), null)
  assert.equal(costOf(null, '1K', 1), null)
})
test('pedido: só o que o modelo aceita, e sempre com fornecedor que não treina', () => {
  const [m] = imageModels({ data: [{ id: 'a/b', name: 'B', architecture: { input_modalities: ['text', 'image'] }, supported_parameters: { aspect_ratio: { values: ['1:1'] }, resolution: { values: ['1K'] }, n: { max: 10 }, input_references: { max: 2 } } }] })
  const body = imageBody(m, { prompt: 'x', ratio: '9:99', size: '1K', count: 50, pictures: [JPG, JPG, JPG] })
  assert.equal(body.aspect_ratio, undefined)
  assert.equal(body.n, 4)
  assert.equal(body.input_references.length, 2)
  const refs = (/** @type {number} */ max) => imageModels({ data: [{ id: 'a/b', name: 'B', architecture: { input_modalities: ['text', 'image'] }, supported_parameters: { input_references: { max } } }] })[0].refs
  assert.deepEqual([refs(1), refs(14), refs(16), refs(20)], [1, 14, 16, 16], 'o que o modelo aceita, até o nosso teto')
  assert.deepEqual(body.provider, { data_collection: 'deny' })
  const [v] = videoModels({ data: [{ id: 'a/v', name: 'V', supported_durations: [8, 4], supported_frame_images: ['first_frame'] }] })
  const clip = videoBody(v, { prompt: 'x', seconds: 5, first: JPG })
  assert.equal(clip.duration, 4)
  assert.equal(clip.frame_images[0].frame_type, 'first_frame')
  assert.equal(videoBody(v, { prompt: 'x', first: JPG, last: JPG }).frame_images.length, 1, 'modelo sem último quadro')
  const [ends] = videoModels({ data: [{ id: 'a/e', name: 'E', supported_durations: [4], supported_frame_images: ['first_frame', 'last_frame'] }] })
  assert.deepEqual(videoBody(ends, { prompt: 'x', first: JPG, last: JPG }).frame_images.map(f => f.frame_type), ['first_frame', 'last_frame'])
  assert.ok(!('frame_images' in videoBody(ends, { prompt: 'x', last: JPG })))
  assert.deepEqual(clip.provider, { data_collection: 'deny' })
})
test('meus gastos: por mês e por modelo, só o que é pago e tem custo', () => {
  const at = (/** @type {number} */ month) => new Date(2026, month, 15).getTime()
  const e = (/** @type {string} */ model, /** @type {number | null} */ cost, /** @type {number} */ month, tool = 'cloud') => ({ tool, model, cost, at: at(month) })
  const got = spending([e('A', 0.1, 10), e('B', 0.5, 11), e('A', 0.2, 11), e('A', 0.2, 11), e('C', null, 11), e('D', 9, 11, 'edit')])
  assert.deepEqual(got.map(m => [new Date(m.at).getMonth(), Number(m.total.toFixed(2)), m.models.map(x => [x.name, x.count])]), [[11, 0.9, [['B', 1], ['A', 2]]], [10, 0.1, [['A', 1]]]])
  assert.deepEqual(spending([]), [])
})

test('foto sai sem os dados da câmera; arquivo recebido é reconhecido pelo conteúdo', () => {
  assert.equal(cleanPicture(JPG), true)
  assert.equal(cleanPicture(Buffer.concat([JPG, Buffer.from('Exif\0\0')])), false)
  assert.equal(cleanPicture(PNG), false)
  assert.equal(cleanPicture('x'), false)
  assert.deepEqual([PNG, JPG, Buffer.from('<svg onload=x>'), Buffer.from('MZ')].map(mediaType), ['png', 'jpg', null, null])
})
test('a chave nunca aparece no erro nem vai a outro endereço', async () => {
  assert.ok(!cloudError(500, { error: { message: `bad ${KEY}` } }).includes(KEY))
  assert.equal(sameHost('https://openrouter.ai', 'https://openrouter.ai.evil.com/x'), false)
  assert.equal(sameHost('https://openrouter.ai', 'http://openrouter.ai/x'), false)
  assert.equal(looksLikeKey('sk-ant-123456789012345678'), false)
  const seen = []
  const c = cloudClient('https://openrouter.ai', KEY, async (url, o) => {
    seen.push([String(url), JSON.stringify(o?.headers ?? {})])
    if (String(url).startsWith('https://openrouter.ai')) return new Response(null, { status: 302, headers: { location: 'https://storage.example/v.mp4' } })
    return new Response('video')
  })
  assert.equal(String(await c.fetchVideo('https://openrouter.ai/api/v1/videos/1/content')), 'video')
  assert.ok(seen[0][1].includes(KEY) && !seen[1][1].includes(KEY))
  for (const [url] of seen) assert.ok(!url.includes(KEY))
  await assert.rejects(c.look('https://evil.example/poll'))
  await assert.rejects(c.fetchVideo('https://evil.example/v'))
  assert.equal(seen.length, 2, 'nenhum pedido saiu para o endereço de fora')
})
test('pedido pago não se repete sozinho, e erro com resposta 200 é erro', async () => {
  let n = 0
  const c = cloudClient('https://openrouter.ai', KEY, async () => (n++, new Response(JSON.stringify({ error: { code: 402, message: 'x' } }))))
  await assert.rejects(c.image({}, new AbortController().signal), e => e.status === 402)
  assert.equal(n, 1)
  const off = cloudClient('https://openrouter.ai', KEY, async () => (n++, Promise.reject(new TypeError('fetch failed'))))
  await assert.rejects(off.image({}, new AbortController().signal))
  assert.equal(n, 2)
})

/** Um OpenRouter de mentira, com o PKCE conferido de verdade. */
async function fake() {
  const s = { codes: new Map(), asked: [], jobs: new Map(), down: false, bad: false }
  const server = createServer(async (req, res) => {
    let text = ''
    for await (const c of req) text += c
    const url = new URL(req.url, 'http://x')
    const out = (status, body) => (res.writeHead(status, { 'content-type': 'application/json' }), res.end(JSON.stringify(body)))
    s.asked.push({ at: url.pathname, auth: req.headers.authorization, once: req.headers['idempotency-key'], body: text })
    if (s.down) return req.socket.destroy()
    if (url.pathname === '/api/v1/auth/keys') {
      await s.slow
      const b = JSON.parse(text)
      const ok = s.codes.get(b.code) === createHash('sha256').update(b.code_verifier).digest('base64url')
      s.codes.delete(b.code)
      return ok ? out(200, { key: KEY, user_id: 'u' }) : out(403, { error: { code: 403, message: 'Invalid code or code_verifier' } })
    }
    if (req.headers.authorization !== `Bearer ${KEY}` || s.bad) return out(401, { error: { code: 401, message: 'no' } })
    if (url.pathname === '/api/v1/key') return out(200, { data: { label: 'x', limit: 10, limit_remaining: 7.5, usage_monthly: 2.5 } })
    if (url.pathname === '/api/v1/videos') {
      if (s.lose) return req.socket.destroy() // aceito, e a resposta se perde
      if (s.busy) return out(409, { error: { code: 409, message: 'in progress' } })
      if (s.refuse) return out(402, { error: { code: 402, message: 'x' } })
      s.jobs.set('v1', 0)
      if (s.oddPoll) return out(202, { id: 'v1', polling_url: 'https://evil.example/v1' })
      return out(202, { id: 'v1', polling_url: `${s.base}/api/v1/videos/v1`, status: 'pending' })
    }
    if (url.pathname === '/api/v1/videos/v1') {
      if (s.failed) return out(200, { id: 'v1', status: 'failed', error: { message: 'content policy' } })
      if (s.gone) return out(404, { error: { code: 404 } })
      const n = s.jobs.get('v1')
      s.jobs.set('v1', n + 1)
      return out(200, n < 2 ? { status: 'in_progress', progress: 40 } : { status: 'completed', unsigned_urls: [`${s.base}/api/v1/videos/v1/content?index=0`], usage: { cost: 0.25 } })
    }
    if (url.pathname === '/api/v1/videos/v1/content') return res.end('VIDEO')
    out(404, { error: { code: 404 } })
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  s.base = `http://127.0.0.1:${server.address().port}`
  s.close = () => (server.closeAllConnections(), server.close())
  return s
}
const seal = { lock: t => Buffer.from([...Buffer.from(t)].map(b => b ^ 90)), open: b => String(Buffer.from([...b].map(x => x ^ 90))) }
const setup = (s, more = {}) => {
  const folder = more.folder ?? mkdtempSync(path.join(os.tmpdir(), 'frames-cloud-'))
  const got = { pages: [], videos: [], fails: [], states: [] }
  const cloud = createCloud({ base: s.base, folder, seal, everyMs: 15, openPage: u => got.pages.push(u), onChange: x => got.states.push(x), onVideo: (b, a, c) => got.videos.push([String(b), a, c]), onFail: (a, w, c, note) => got.fails.push([a, w, c, note]), ...more })
  return { cloud, got, folder }
}

test('ligar pelo navegador: estado errado não serve, o código certo guarda a chave cifrada', async () => {
  const s = await fake()
  const { cloud, got, folder } = setup(s)
  try {
    const done = cloud.connect()
    await until('página aberta', () => got.pages.length)
    const url = new URL(got.pages[0])
    const p = url.searchParams
    assert.equal(url.origin, s.base)
    assert.equal(p.get('code_challenge_method'), 'S256')
    s.codes.set('certo', p.get('code_challenge'))
    const back = q => fetch(`${p.get('callback_url').replace('localhost', '127.0.0.1')}?${new URLSearchParams(q)}`)
    assert.equal((await back({ code: 'certo', state: 'outro' })).status, 400)
    assert.equal(cloud.state().connected, false)
    const res = await back({ code: 'certo', state: p.get('state') })
    assert.ok(!(await res.text()).includes(KEY))
    assert.deepEqual([(await done).connected, (await done).kept], [true, true])
    assert.ok(!readFileSync(path.join(folder, 'cloud-key.bin')).includes(KEY))
    assert.ok(!JSON.stringify(got.states).includes(KEY), 'a interface nunca recebe a chave')
    assert.deepEqual(await cloud.account(), { limit: 10, left: 7.5, month: 2.5 })
    assert.equal(setup(s, { folder }).cloud.state().connected, true, 'volta ligada ao reabrir')
    cloud.disconnect()
    assert.equal(existsSync(path.join(folder, 'cloud-key.bin')), false)
    await assert.rejects(async () => cloud.account())
  } finally {
    cloud.close(), s.close(), rmSync(folder, { recursive: true })
  }
})
test('ligar: recusar no navegador, código falso e cancelar terminam com o motivo e sem chave', async () => {
  const s = await fake()
  const { cloud, got, folder } = setup(s)
  try {
    for (const q of [{}, { code: 'falso' }]) {
      const done = assert.rejects(cloud.connect())
      await until('página', () => got.pages.length)
      const p = new URL(got.pages.pop()).searchParams
      await fetch(`${p.get('callback_url').replace('localhost', '127.0.0.1')}?${new URLSearchParams({ ...q, state: p.get('state') })}`)
      await done
    }
    const done = assert.rejects(cloud.connect())
    cloud.stopConnecting()
    await done
    assert.deepEqual([cloud.state().connected, cloud.state().connecting], [false, false])
    await assert.rejects(cloud.useKey('sk-ant-0123456789012345'))
    await assert.rejects(cloud.useKey('sk-or-v1-errada0123456789012'))
    assert.deepEqual(readdirSync(folder), [])
  } finally {
    cloud.close(), s.close(), rmSync(folder, { recursive: true })
  }
})
test('sem a cifra do sistema, a chave não vai para o disco', async () => {
  const s = await fake()
  const { cloud, folder } = setup(s, { seal: null })
  try {
    const st = await cloud.useKey(` ${KEY}\n`)
    assert.deepEqual([st.connected, st.kept], [true, false])
    assert.deepEqual(readdirSync(folder), [])
  } finally {
    cloud.close(), s.close(), rmSync(folder, { recursive: true })
  }
})
test('chave estragada no disco: volta desligado, sem travar', async () => {
  const s = await fake()
  const folder = mkdtempSync(path.join(os.tmpdir(), 'frames-cloud-'))
  writeFileSync(path.join(folder, 'cloud-key.bin'), 'lixo')
  const { cloud } = setup(s, { folder, seal: { ...seal, open: () => { throw new Error('x') } } })
  assert.equal(cloud.state().connected, false)
  cloud.close(), s.close(), rmSync(folder, { recursive: true })
})
test('vídeo pago não se perde: rede fora, conta desligada e app fechado', async () => {
  const s = await fake()
  const first = setup(s, { everyMs: 100_000 })
  const { folder } = first
  let second
  try {
    await first.cloud.useKey(KEY)
    await first.cloud.video('r1', { model: 'a/v', prompt: 'x' }, { prompt: 'um barco', model: 'a/v', name: 'V' })
    assert.ok(s.asked.find(a => a.at === '/api/v1/videos').once?.length > 20)
    first.cloud.close() // o app fecha aqui
    s.down = true
    second = setup(s, { folder })
    await until('rede fora avisada', () => second.cloud.state().jobs[0]?.paused)
    s.down = false
    s.bad = true
    await until('conta recusada avisada', () => /Connect again|de novo/.test(second.cloud.state().jobs[0]?.paused ?? ''))
    s.bad = false
    await until('vídeo entregue', () => second.got.videos.length)
    assert.deepEqual([second.got.videos.length, second.got.videos[0][0], second.got.videos[0][1].prompt, second.got.videos[0][2]], [1, 'VIDEO', 'um barco', 0.25])
    assert.equal(s.asked.filter(a => a.at === '/api/v1/videos').length, 1, 'um pedido só')
    await until('lista limpa', () => !existsSync(path.join(folder, 'cloud-jobs.json')))
    assert.ok(!readdirSync(folder).some(f => readFileSync(path.join(folder, f)).includes(KEY)))
  } finally {
    first.cloud.close(), second?.cloud.close(), s.close(), rmSync(folder, { recursive: true })
  }
})

test('a pasta de dados não está lá: o vídeo pago espera por ela, e nada novo é pago', async () => {
  const s = await fake()
  const first = setup(s, { everyMs: 100_000 })
  const { folder } = first
  try {
    await first.cloud.useKey(KEY)
    await first.cloud.video('r1', { model: 'm', prompt: 'p' }, { model: 'm', name: 'M', prompt: 'p' })
    first.cloud.close()
    const sent = s.asked.length
    const away = setup(s, { folder, away: true })
    await away.cloud.look()
    await new Promise(r => setTimeout(r, 120))
    assert.equal(s.asked.length, sent, 'nenhuma pergunta sai, então nada chega na pasta errada')
    assert.equal(away.cloud.state().jobs.length, 1)
    let taken = 0
    await assert.rejects(away.cloud.video('r2', { model: 'm', prompt: 'q' }, { model: 'm', name: 'M', prompt: 'q' }, { take: () => taken++, free: () => {} }), /before paying/)
    await assert.rejects(away.cloud.image('r3', { model: 'm', prompt: 'q' }, { model: 'm', name: 'M', prompt: 'q' }), /before paying/)
    assert.deepEqual([taken, s.asked.length], [0, sent], 'nem entra na conta do filme')
    away.cloud.close()
    const back = setup(s, { folder })
    await until('o vídeo chega com a pasta de volta', () => back.got.videos.length)
    back.cloud.close()
  } finally {
    s.close(), rmSync(folder, { recursive: true })
  }
})

test('vídeo que não coube no disco continua anotado', async () => {
  const s = await fake()
  let full = true
  const saved = []
  const { cloud, folder } = setup(s, { onVideo: b => { if (full) throw new Error('disco cheio'); saved.push(b) } })
  try {
    await cloud.useKey(KEY)
    await cloud.video('r1', {}, { prompt: 'x', model: 'a/v', name: 'V' })
    await until('disco cheio avisado', () => cloud.state().jobs[0]?.paused === 'disco cheio')
    full = false
    await until('guardado', () => saved.length === 1)
  } finally {
    cloud.close(), s.close(), rmSync(folder, { recursive: true })
  }
})

test('pedido de vídeo sem resposta: avisa, e o mesmo pedido volta com a mesma chave; recusado ou aceito, chave nova', async () => {
  const s = await fake()
  const { cloud, folder } = setup(s, { everyMs: 100_000 })
  const keys = () => s.asked.filter(a => a.at === '/api/v1/videos').map(a => a.once)
  const asked = { prompt: 'x', model: 'a/v', name: 'V' }
  try {
    await cloud.useKey(KEY)
    s.lose = true
    const lost = cloud.video('r1', { prompt: 'x' }, asked)
    assert.deepEqual(cloud.state().jobs.map(j => [j.id, j.kind, j.sending]), [['r1', 'video', true]], 'aparece desde o envio, e fechar agora pergunta')
    await assert.rejects(cloud.video('r1', { prompt: 'x' }, asked), 'o mesmo clique não sai duas vezes')
    await assert.rejects(lost, e => e.unsure === true)
    assert.equal(cloud.state().jobs.length, 0)
    assert.ok(!readFileSync(path.join(folder, 'cloud-doubt.json'), 'utf8').includes('"x"'), 'o texto do pedido não fica no disco')
    s.lose = false
    s.refuse = true
    await assert.rejects(cloud.video('r2', { prompt: 'outro' }, asked), e => e.status === 402)
    s.refuse = false
    await cloud.video('r3', { prompt: 'x' }, asked)
    await cloud.video('r4', { prompt: 'x' }, asked)
    const [a, b, c, d] = keys()
    assert.equal(a, c, 'o pedido em dúvida volta com a chave dele')
    assert.equal(new Set([a, b, d]).size, 3, 'os outros, cada um com a sua')
    assert.equal(existsSync(path.join(folder, 'cloud-doubt.json')), false)
  } finally {
    cloud.close(), s.close(), rmSync(folder, { recursive: true })
  }
})
test('o pedido em dúvida nunca vira outra cobrança: em andamento, recusa na segunda vez, prazo vencido e conta trocada', async () => {
  const s = await fake()
  const { cloud, folder } = setup(s, { everyMs: 100_000 })
  const file = path.join(folder, 'cloud-doubt.json')
  const asked = { prompt: 'x', model: 'a/v', name: 'V' }
  const freed = []
  const hold = { take: () => {}, free: k => freed.push(k) }
  const ask = run => cloud.video(run, { prompt: 'x' }, asked, hold)
  const keys = () => s.asked.filter(a => a.at === '/api/v1/videos').map(a => a.once)
  const age = ms => writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(readFileSync(file, 'utf8'))).map(([k, d]) => [k, { ...d, at: d.at - ms }]))))
  try {
    await cloud.useKey(KEY)
    s.lose = true
    await assert.rejects(ask('r1'))
    const first = readFileSync(file, 'utf8')
    s.lose = false
    s.busy = true
    await assert.rejects(ask('r2'), e => e.unsure === true && /not charged twice/.test(e.message))
    s.busy = false
    s.refuse = true
    await assert.rejects(ask('r3'), e => e.status === 402)
    assert.equal(readFileSync(file, 'utf8'), first, 'o prazo conta do primeiro envio')
    assert.equal(new Set(keys()).size, 1)
    assert.deepEqual(freed, [], 'continua na conta do filme')
    s.refuse = false
    age(25 * 3600_000)
    await assert.rejects(ask('r4'), /may have been charged/)
    assert.equal(keys().length, 3, 'depois do prazo, nada sai sem a pessoa saber')
    s.lose = true
    await assert.rejects(ask('r5'))
    assert.equal(new Set(keys()).size, 2, 'pediu de novo, sabendo: chave nova')
    s.lose = false
    cloud.disconnect()
    await cloud.useKey(KEY)
    await assert.rejects(ask('r6'), /may have been charged/)
    await ask('r7')
    assert.equal(existsSync(file), false)
  } finally {
    cloud.close(), s.close(), rmSync(folder, { recursive: true })
  }
})
test('conta do filme: recebe a chave antes de o pedido sair; a recusa dela segura o pedido, e só a do OpenRouter devolve', async () => {
  const s = await fake()
  const { cloud, folder } = setup(s, { everyMs: 100_000 })
  const asked = { prompt: 'x', model: 'a/v', name: 'V', film: 'f1', order: 'o1' }
  const log = []
  const hold = { take: k => log.push(['take', k, s.asked.filter(a => a.at === '/api/v1/videos').length]), free: k => log.push(['free', k]) }
  try {
    await cloud.useKey(KEY)
    await assert.rejects(cloud.video('r0', { prompt: 'x' }, asked, { ...hold, take: () => { throw new Error('teto') } }), /teto/)
    assert.deepEqual([s.asked.filter(a => a.at === '/api/v1/videos').length, cloud.state().jobs.length, existsSync(path.join(folder, 'cloud-doubt.json'))], [0, 0, false])
    s.refuse = true
    await assert.rejects(cloud.video('r1', { prompt: 'x' }, asked, hold))
    assert.deepEqual([log.map(l => l[0]), log[0][2], log[0][1] === log[1][1]], [['take', 'free'], 0, true])
    s.refuse = false
    s.lose = true
    await assert.rejects(cloud.video('r2', { prompt: 'x' }, asked, hold))
    s.lose = false
    await cloud.video('r3', { prompt: 'x' }, asked, hold)
    assert.deepEqual([log.slice(2).map(l => l[0]), log[2][1] === log[3][1]], [['take', 'take'], true], 'sem resposta: fica na conta, e volta com a mesma chave')
    assert.equal(cloud.state().jobs[0].order, 'o1')
  } finally {
    cloud.close(), s.close(), rmSync(folder, { recursive: true })
  }
})
test('a lista dos vídeos pagos presa por outro programa não é lista vazia, e pedido em dúvida que não se lê não deixa pagar', async () => {
  const s = await fake()
  const folder = mkdtempSync(path.join(os.tmpdir(), 'frames-cloud-'))
  // Uma pasta no lugar do arquivo não abre, como o arquivo preso.
  mkdirSync(path.join(folder, 'cloud-jobs.json'))
  assert.throws(() => setup(s, { folder }), /cloud-jobs.json/)
  rmSync(path.join(folder, 'cloud-jobs.json'), { recursive: true })
  const { cloud } = setup(s, { folder, everyMs: 100_000 })
  try {
    await cloud.useKey(KEY)
    mkdirSync(path.join(folder, 'cloud-doubt.json'))
    await assert.rejects(cloud.video('r1', { prompt: 'x' }, { prompt: 'x', model: 'a/v', name: 'V' }), /cloud-doubt.json/)
    assert.equal(s.asked.filter(a => a.at === '/api/v1/videos').length, 0)
  } finally {
    cloud.close(), s.close(), rmSync(folder, { recursive: true })
  }
})
test('disco que falha: o que não saiu não fica na tela nem no teto; o aceito guarda a chave até a lista ser gravada', async () => {
  const s = await fake()
  const { cloud, folder } = setup(s, { everyMs: 20 })
  const asked = { prompt: 'x', model: 'a/v', name: 'V' }
  const log = []
  const hold = { take: () => log.push('take'), free: () => log.push('free') }
  const doubt = path.join(folder, 'cloud-doubt.json')
  try {
    await cloud.useKey(KEY)
    mkdirSync(`${doubt}.new`) // a gravação falha, e a leitura não
    await assert.rejects(cloud.video('r1', { prompt: 'x' }, asked, hold))
    assert.deepEqual([log, cloud.state().jobs.length, s.asked.filter(a => a.at === '/api/v1/videos').length], [['take', 'free'], 0, 0])
    rmSync(`${doubt}.new`, { recursive: true })
    const jobs = path.join(folder, 'cloud-jobs.json')
    mkdirSync(`${jobs}.new`)
    await cloud.video('r2', { prompt: 'x' }, asked, hold)
    assert.deepEqual([existsSync(doubt), existsSync(jobs), cloud.state().jobs[0].loose], [true, false, true], 'fechado agora, o mesmo pedido volta com a mesma chave, e o app pergunta antes')
    rmSync(`${jobs}.new`, { recursive: true })
    await until('a lista gravada', () => existsSync(jobs) && !existsSync(doubt))
    assert.equal(cloud.state().jobs[0]?.loose, undefined)
  } finally {
    cloud.close(), s.close(), rmSync(folder, { recursive: true })
  }
})
test('vídeo antigo: rede fora não tira da lista; só o servidor dizendo que não tem, e com aviso', async () => {
  const s = await fake()
  const folder = mkdtempSync(path.join(os.tmpdir(), 'frames-cloud-'))
  const old = Date.now() - 72 * 3600_000
  writeFileSync(path.join(folder, 'cloud-key.bin'), seal.lock(KEY))
  writeFileSync(path.join(folder, 'cloud-jobs.json'), JSON.stringify([{ id: 'v1', poll: `${s.base}/api/v1/videos/v1`, at: old, asked: { prompt: 'x', model: 'a/v', name: 'V' } }]))
  s.down = true
  const { cloud, got } = setup(s, { folder })
  try {
    await until('rede fora avisada', () => cloud.state().jobs[0]?.paused)
    assert.equal(got.fails.length, 0)
    s.down = false
    s.gone = true
    await until('avisado', () => got.fails.length === 1)
    assert.equal(cloud.state().jobs.length, 0)
  } finally {
    cloud.close(), s.close(), rmSync(folder, { recursive: true })
  }
})
test('vídeo aceito com endereço de fora é acompanhado no do OpenRouter; arquivo que não serve não é baixado sem parar', async () => {
  const s = await fake()
  s.oddPoll = true
  const { cloud, got, folder } = setup(s, { onVideo: () => { throw Object.assign(new Error('não abre'), { final: true }) } })
  try {
    await cloud.useKey(KEY)
    await cloud.video('r1', {}, { prompt: 'x', model: 'a/v', name: 'V' })
    await until('fim com motivo', () => got.fails.length === 1)
    await wait(80)
    assert.equal(s.asked.filter(a => a.at.endsWith('/content')).length, 1)
    assert.deepEqual([got.fails[0][1], cloud.state().jobs.length], ['não abre', 0])
  } finally {
    cloud.close(), s.close(), rmSync(folder, { recursive: true })
  }
})
test('ligar: recusa sem o estado (como o OpenRouter manda) termina logo; cancelar durante a troca não liga', async () => {
  const s = await fake()
  const { cloud, got, folder } = setup(s)
  try {
    const no = assert.rejects(cloud.connect())
    await until('página', () => got.pages.length)
    await fetch(new URL(got.pages.pop()).searchParams.get('callback_url').replace('localhost', '127.0.0.1') + '?error=access_denied')
    await no
    let go
    s.slow = new Promise(r => (go = r))
    const canceled = assert.rejects(cloud.connect())
    await until('página', () => got.pages.length)
    const p = new URL(got.pages.pop()).searchParams
    s.codes.set('certo', p.get('code_challenge'))
    const page = fetch(`${p.get('callback_url').replace('localhost', '127.0.0.1')}?code=certo&state=${p.get('state')}`)
    await until('trocando', () => s.asked.some(a => a.at === '/api/v1/auth/keys'))
    cloud.stopConnecting()
    await canceled
    go()
    await page.catch(() => {})
    await wait(50)
    assert.deepEqual([cloud.state().connected, readdirSync(folder)], [false, []])
  } finally {
    cloud.close(), s.close(), rmSync(folder, { recursive: true })
  }
})
test('preço é teto: linha "_high", fornecedor sem tamanho e foto cobrada por token', () => {
  assert.equal(videoPrice({ cents_per_output_second_high_720p: '9', cents_per_output_second_720p: '3' }, false)?.each['720p'], 0.09)
  const out = (cost_usd, variant) => ({ billable: 'output_image', unit: 'image', cost_usd, variant })
  const mixed = imagePrice({ endpoints: [{ pricing: [out(0.1)] }, { pricing: [out(0.04, '1k'), { billable: 'input_image', unit: 'token', cost_usd: 0.00001 }] }] })
  assert.equal(costOf(mixed, '1K', 1), 0.1)
  assert.equal(costOf(mixed, '1K', 1, 1), null, 'com foto, não dá para saber antes')
  const [v] = videoModels({ data: [{ id: 'a/v', name: 'V', supported_durations: [4], generate_audio: true }] })
  assert.equal(videoBody(v, { prompt: 'x', seconds: 4 }).generate_audio, true)
})

test('preço por token e por megapixel: a conta do fabricante, a qualidade escolhida e nada inventado', () => {
  const near = (/** @type {number | null} */ got, /** @type {number} */ want) => assert.ok(got !== null && Math.abs(got - want) < 0.0006, `${got} e não ${want}`)
  // A página do Seedance 2.5 anuncia US$ 0,231 por segundo em 720p; o nosso tem 2% de folga.
  const skus = { video_tokens: '0.0000107', video_tokens_1080p: '0.0000117', video_tokens_without_audio: '0.0000107', video_tokens_1080p_with_video_input: '0.000007' }
  const seedance = videoPrice(skus, true, ['720p', '1080p'])
  near(costOf(seedance, '720p', 1), 0.231 * 1.02)
  near(costOf(seedance, '1080p', 1), 0.5843)
  for (const wide of ['21:9', '9:21']) assert.ok((costOf(seedance, '720p', 1, 0, '', wide) ?? 0) >= (1680 * 720 * 24 * 0.0000107) / 1024, 'o 21:9 tem mais pixels')
  assert.equal(videoPrice(skus, true, ['720p', '3K']), null, 'tamanho que a conta não conhece')
  const token = (/** @type {number} */ cost_usd) => ({ endpoints: [{ pricing: [{ billable: 'output_image', unit: 'token', cost_usd }] }] })
  const nano = imagePrice(token(0.00003), 'google/gemini-nano-banana-3')
  near(costOf(nano, '4K', 1), 0.1134)
  assert.equal(nano?.about, true)
  assert.equal(costOf(nano, '1K', 1, 1), null)
  assert.equal(imagePrice(token(0.00003), 'openai/gpt-image-2'), null)
  const mega = (/** @type {number} */ cost_usd, unit = 'megapixel') => ({ billable: 'output_image', unit, cost_usd })
  near(costOf(imagePrice({ endpoints: [{ pricing: [mega(0.014, 'image'), mega(0.001)] }, { pricing: [mega(0.014)] }] }), '', 1), 0.028)
  // Um fornecedor com qualidade e outro sem: a qualidade escolhida não esconde o mais caro.
  const image = (/** @type {number} */ cost_usd, variant = '') => ({ billable: 'output_image', unit: 'image', cost_usd, variant })
  const two = imagePrice({ endpoints: [{ pricing: [image(0.04, 'low_1k'), image(0.2, 'high_1k')] }, { pricing: [image(0.06, '1k')] }] })
  assert.deepEqual([costOf(two, '1K', 1, 0, 'low'), costOf(two, '1K', 1, 0, 'high'), costOf(two, '1K', 1)], [0.06, 0.2, 0.2])
  const sizeless = imagePrice({ endpoints: [{ pricing: [image(0.01, 'low'), image(0.2, 'high')] }] })
  assert.deepEqual([costOf(sizeless, '', 1, 0, 'low'), costOf(sizeless, '1K', 1, 0, 'low'), costOf(sizeless, '1K', 1)], [0.01, 0.01, 0.2])
  const flux = videoPrice({ cents_per_second_output_low_720p: '10', cents_per_second_output_high_720p: '12' }, false)
  assert.deepEqual([costOf(flux, '720p', 1, 0, 'low'), costOf(flux, '720p', 1, 0, 'high'), costOf(flux, '720p', 1)], [0.1, 0.12, 0.12])
  const [m] = imageModels({ data: [{ id: 'a/q', name: 'Q', architecture: { input_modalities: ['text'] }, supported_parameters: { quality: { values: ['auto', 'low'] } } }] })
  assert.deepEqual([m.qualities, imageBody(m, { prompt: 'x', quality: 'low' }).quality, imageBody(m, { prompt: 'x', quality: 'max' }).quality], [['low'], 'low', undefined])
})

test('vídeo que o fornecedor recusou no meio (200 com status e motivo) sai da lista com o motivo', async () => {
  const s = await fake()
  s.failed = true
  const { cloud, got, folder } = setup(s)
  try {
    await cloud.useKey(KEY)
    await cloud.video('r1', {}, { prompt: 'x', model: 'a/v', name: 'V' })
    await until('fim com motivo', () => got.fails.length === 1)
    assert.match(got.fails[0][1], /content policy/)
    assert.match(got.fails[0][3], /did not say whether it was charged/)
    assert.equal(got.fails[0][2], null, 'sem o valor, não é de graça')
    assert.equal(cloud.state().jobs.length, 0)
  } finally {
    cloud.close(), s.close(), rmSync(folder, { recursive: true })
  }
})

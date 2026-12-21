import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { checkModelFile, downloadModel, fetchFile } from '../src/engine/download.mjs'

// Um .safetensors válido de ~50 KB: cabeçalho JSON + dados (o download confere o formato no fim).
const PAYLOAD = Buffer.from(Array.from({ length: 50_000 }, (_, i) => i % 251))
const HEADER = Buffer.from(JSON.stringify({ w: { dtype: 'U8', shape: [PAYLOAD.length], data_offsets: [0, PAYLOAD.length] } }))
const LEN = Buffer.alloc(8)
LEN.writeBigUInt64LE(BigInt(HEADER.length))
const DATA = Buffer.concat([LEN, HEADER, PAYLOAD])

/**
 * Servidor local que entende Range, como o Hugging Face.
 * @param {{ data?: Buffer, ranges?: boolean, hook?: (n: number, res: any, body: Buffer) => boolean | void }} [o] hook: trata o pedido n por conta própria (true) para imitar defeitos
 */
async function server({ data = DATA, ranges = true, hook } = {}) {
  const seen = { asked: [], etag: '"v1"', data }
  const srv = createServer((req, res) => {
    const m = ranges && /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '')
    seen.asked.push(req.headers.range ?? '')
    const from = m ? Number(m[1]) : 0
    if (from >= seen.data.length) return res.writeHead(416).end() // nada depois desse ponto
    const to = m && m[2] ? Math.min(Number(m[2]) + 1, seen.data.length) : seen.data.length
    const body = seen.data.subarray(from, to)
    const head = { 'content-length': body.length, etag: seen.etag, ...(m ? { 'content-range': `bytes ${from}-${to - 1}/${seen.data.length}` } : {}) }
    if (hook?.(seen.asked.length, { res, head, req }, body)) return
    res.writeHead(m ? 206 : 200, head)
    res.end(body)
  })
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok))
  return { srv, seen, url: `http://127.0.0.1:${srv.address().port}/m.safetensors` }
}
/** Modelo de mentira com o tamanho pedido. */
function model(size) {
  const body = Buffer.alloc(size)
  for (let i = 0; i < size; i += 4) body.writeUInt32LE((i * 2654435761) >>> 0, i)
  const header = Buffer.from(JSON.stringify({ w: { dtype: 'U8', shape: [size], data_offsets: [0, size] } }))
  const len = Buffer.alloc(8)
  len.writeBigUInt64LE(BigInt(header.length))
  return Buffer.concat([len, header, body])
}
/** Roda com uma pasta temporária e o servidor, e limpa tudo. */
async function lab(options, job) {
  const s = await server(options)
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-dl-'))
  const dest = path.join(dir, 'vae', 'm.safetensors')
  mkdirSync(path.dirname(dest), { recursive: true })
  const get = (opts = {}) => downloadModel({ name: 'm.safetensors', url: s.url, directory: 'vae' }, dir, { hosts: ['127.0.0.1'], pause: 5, ...opts })
  try {
    await job({ ...s, dir, dest, part: `${dest}.part`, get })
  } finally {
    s.srv.closeAllConnections()
    s.srv.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

test('baixa, mostra progresso e grava só no fim', async () => {
  const { srv, url } = await server()
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-dl-'))
  try {
    let last
    const dest = await downloadModel({ name: 'm.safetensors', url, directory: 'vae' }, dir, { hosts: ['127.0.0.1'], onProgress: p => (last = p) })
    assert.deepEqual(readFileSync(dest), DATA)
    assert.equal(existsSync(`${dest}.part`), false)
    assert.deepEqual(last, { received: DATA.length, total: DATA.length })
  } finally {
    srv.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('retoma do ponto em que parou', async () => {
  const { srv, url } = await server()
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-dl-'))
  try {
    const part = path.join(dir, 'vae', 'm.safetensors.part')
    await import('node:fs').then(fs => fs.mkdirSync(path.dirname(part), { recursive: true }))
    writeFileSync(part, DATA.subarray(0, 20_000)) // download interrompido
    let first
    const dest = await downloadModel({ name: 'm.safetensors', url, directory: 'vae' }, dir, { hosts: ['127.0.0.1'], onProgress: p => (first ??= p) })
    assert.equal(first.received, 20_000, 'começa do que já tinha')
    assert.deepEqual(readFileSync(dest), DATA)
  } finally {
    srv.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('.part completo que não foi renomeado (servidor responde 416) vira o arquivo final', async () => {
  const { srv, url } = await server()
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-dl-'))
  try {
    const part = path.join(dir, 'vae', 'm.safetensors.part')
    await import('node:fs').then(fs => fs.mkdirSync(path.dirname(part), { recursive: true }))
    writeFileSync(part, DATA) // baixou tudo e o app fechou antes de renomear
    const dest = await downloadModel({ name: 'm.safetensors', url, directory: 'vae' }, dir, { hosts: ['127.0.0.1'] })
    assert.deepEqual(readFileSync(dest), DATA)
    assert.equal(existsSync(part), false)
  } finally {
    srv.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('arquivo grande vem em várias conexões e sai igual', () =>
  lab({ data: model(80 * 2 ** 20) }, async ({ get, seen, dest, part }) => {
    await get()
    assert.ok(readFileSync(dest).equals(seen.data))
    assert.ok(seen.asked.length >= 4, `pedidos: ${seen.asked.length}`)
    assert.equal(existsSync(part) || existsSync(`${part}.json`), false)
  }))

test('internet ruim: conexões cortadas, servidor ocupado e conexão muda não param o download', () => {
  const data = model(80 * 2 ** 20)
  return lab(
    {
      data,
      hook: (n, { res, head }, body) => {
        if (n === 1 || n % 5 === 0) return (res.writeHead(503).end(), true)
        if (n % 5 === 1) return (res.writeHead(206, head), res.write(body.subarray(0, body.length >> 1), () => res.destroy()), true) // corta no meio
        if (n === 4) return (res.writeHead(206, head), res.write(body.subarray(0, 1000)), true) // abre e nunca mais fala
      },
    },
    async ({ get, dest, seen }) => {
      const steps = []
      await get({ stall: 150, onProgress: p => steps.push(p.received) })
      assert.ok(readFileSync(dest).equals(seen.data))
      assert.equal(steps.at(-1), seen.data.length)
      assert.ok(steps.every((v, i) => !i || v >= steps[i - 1]), 'o progresso nunca volta')
    }
  )
})

test('parar no meio e continuar depois só baixa o que falta', () =>
  lab({ data: model(80 * 2 ** 20) }, async ({ get, dest, part, seen }) => {
    const ctrl = new AbortController()
    let at = 0
    await assert.rejects(get({ signal: ctrl.signal, onProgress: p => ((at = p.received), p.received > 30 * 2 ** 20 && ctrl.abort()) }))
    assert.ok(existsSync(part) && existsSync(`${part}.json`))
    let first
    await get({ onProgress: p => (first ??= p.received) })
    assert.equal(first, at, 'continua exatamente do que já tinha')
    assert.ok(readFileSync(dest).equals(seen.data))
  }))

test('cancelar logo no começo rejeita e não promove o .part incompleto (antes saía um arquivo de 0 bytes sem erro)', () =>
  lab({ data: model(8 * 2 ** 20) }, async ({ get, dest, part, seen }) => {
    const ctrl = new AbortController()
    await assert.rejects(get({ signal: ctrl.signal, onProgress: () => ctrl.abort() }))
    assert.ok(!existsSync(dest), 'nada de arquivo final')
    assert.ok(existsSync(part) && existsSync(`${part}.json`), 'o que veio fica para continuar')
    await get()
    assert.ok(readFileSync(dest).equals(seen.data), 'continuar depois termina igual ao do servidor')
  }))

test('arquivo que mudou no servidor começa de novo, sem misturar as versões', () =>
  lab({ data: model(40 * 2 ** 20) }, async ({ get, dest, seen }) => {
    const ctrl = new AbortController()
    await assert.rejects(get({ signal: ctrl.signal, onProgress: p => p.received > 10 * 2 ** 20 && ctrl.abort() }))
    seen.etag = '"v2"'
    seen.data = Buffer.from(seen.data)
    seen.data.fill(7, 1000)
    let first
    await get({ onProgress: p => (first ??= p.received) })
    assert.equal(first, 0)
    assert.ok(readFileSync(dest).equals(seen.data))
  }))

test('versão nova menor que o .part não deixa sobra no fim', () =>
  lab({ data: model(40 * 2 ** 20) }, async ({ get, dest, part, seen }) => {
    const ctrl = new AbortController()
    await assert.rejects(get({ signal: ctrl.signal, onProgress: p => p.received > 10 * 2 ** 20 && ctrl.abort() }))
    assert.ok(existsSync(part))
    seen.etag = '"v2"'
    seen.data = model(2 ** 20)
    await get()
    assert.ok(readFileSync(dest).equals(seen.data))
  }))

test('internet lenta: o progresso anda sem esperar 1 MB por conexão', () => {
  const data = model(200_000)
  return lab(
    {
      data,
      hook: (n, { res, head }, body) => {
        if (n === 1) return
        res.writeHead(206, head)
        let at = 0
        const t = setInterval(() => {
          res.write(body.subarray(at, (at += 20_000)))
          if (at >= body.length) clearInterval(t), res.end()
        }, 200)
        return true
      },
    },
    async ({ get }) => {
      const steps = []
      await get({ onProgress: p => steps.push(p.received) })
      assert.ok(steps.length >= 4, `avisos: ${steps}`)
    }
  )
})

test('servidor sem pedaços: baixa inteiro por uma conexão', () =>
  lab({ ranges: false }, async ({ get, dest }) => {
    await get()
    assert.deepEqual(readFileSync(dest), DATA)
  }))

test('erro que não passa (404) para na hora; sem internet, desiste e guarda o que veio', async () => {
  await lab({ hook: (_n, { res }) => (res.writeHead(404).end(), true) }, ({ get, seen }) => assert.rejects(get(), /404/).then(() => assert.equal(seen.asked.length, 1)))
  await lab({ data: model(40 * 2 ** 20), hook: (n, { res }) => (n > 2 ? (res.destroy(), true) : undefined) }, async ({ get, part }) => {
    await assert.rejects(get({ giveUp: 200 }), /connection dropped/)
    assert.ok(existsSync(part) && existsSync(`${part}.json`))
  })
})

test('recusa host, pasta e nome fora do permitido', () => {
  const ok = { name: 'a.safetensors', url: 'https://huggingface.co/x/a.safetensors', directory: 'vae' }
  assert.ok(checkModelFile(ok))
  assert.throws(() => checkModelFile({ ...ok, url: 'https://exemplo.com/a.safetensors' }), /not allowed/)
  assert.throws(() => checkModelFile({ ...ok, url: 'http://huggingface.co/a.safetensors' }), /not allowed/)
  assert.throws(() => checkModelFile({ ...ok, directory: '../../Windows' }), /Unknown model folder/)
  assert.throws(() => checkModelFile({ ...ok, name: '../a.safetensors' }), /Invalid file name/)
  assert.throws(() => checkModelFile({ ...ok, name: 'a.exe' }), /Invalid file name/)
})

test('safetensors: aceita arquivo inteiro e recusa cortado ou com lixo', async () => {
  const { checkSafetensors } = await import('../src/engine/download.mjs')
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-st-'))
  const make = (data, header = { w: { dtype: 'F32', shape: [2], data_offsets: [0, 8] } }) => {
    const json = Buffer.from(JSON.stringify(header))
    const len = Buffer.alloc(8)
    len.writeBigUInt64LE(BigInt(json.length))
    return Buffer.concat([len, json, data])
  }
  try {
    const ok = path.join(dir, 'ok.safetensors')
    writeFileSync(ok, make(Buffer.alloc(8)))
    checkSafetensors(ok)
    const cut = path.join(dir, 'cut.safetensors')
    writeFileSync(cut, make(Buffer.alloc(4)))
    assert.throws(() => checkSafetensors(cut), /corrupted/)
    const junk = path.join(dir, 'junk.safetensors')
    writeFileSync(junk, Buffer.from('<html>erro do servidor</html>'))
    assert.throws(() => checkSafetensors(junk), /corrupted/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('PyPI: versão do servidor (ETag) diferente entre os pedaços; com o sha256 conferido no fim, o download passa', () =>
  // O PyPI responde com uma ETag no começo do arquivo e outra no resto (o arquivo grande fica guardado em partes no servidor).
  lab({ data: model(80 * 2 ** 20), hook: (n, { req, head }) => void (!/^bytes=0-/.test(req.headers.range ?? '') && (head.etag = '"outra"')) }, async ({ seen, url, dest }) => {
    const sha256 = createHash('sha256').update(seen.data).digest('hex')
    await fetchFile(url, dest, { sha256, pause: 5 })
    assert.ok(readFileSync(dest).equals(seen.data))
    rmSync(dest)
    // sha256 errado: recusa e não deixa nada pela metade; sem sha256, a ETag diferente continua parando o download.
    await assert.rejects(fetchFile(url, dest, { sha256: '0'.repeat(64), pause: 5 }), /corrupted|corrompido/)
    assert.equal(existsSync(dest) || existsSync(`${dest}.part`), false)
    await assert.rejects(fetchFile(url, dest, { pause: 5 }), /changed|mudou/)
  }))

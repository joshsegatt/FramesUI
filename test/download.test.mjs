import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { checkModelFile, downloadModel } from '../src/engine/download.mjs'

// Um .safetensors válido de ~50 KB: cabeçalho JSON + dados (o download confere o formato no fim).
const PAYLOAD = Buffer.from(Array.from({ length: 50_000 }, (_, i) => i % 251))
const HEADER = Buffer.from(JSON.stringify({ w: { dtype: 'U8', shape: [PAYLOAD.length], data_offsets: [0, PAYLOAD.length] } }))
const LEN = Buffer.alloc(8)
LEN.writeBigUInt64LE(BigInt(HEADER.length))
const DATA = Buffer.concat([LEN, HEADER, PAYLOAD])

/** Servidor local que entende Range, como o Hugging Face. */
async function server() {
  const srv = createServer((req, res) => {
    const m = /bytes=(\d+)-/.exec(req.headers.range ?? '')
    const from = m ? Number(m[1]) : 0
    if (from >= DATA.length) return res.writeHead(416).end() // nada depois desse ponto
    res.writeHead(m ? 206 : 200, { 'content-length': DATA.length - from })
    res.end(DATA.subarray(from))
  })
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok))
  return { srv, url: `http://127.0.0.1:${srv.address().port}/m.safetensors` }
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

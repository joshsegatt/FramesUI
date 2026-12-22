import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { checkModelFile, downloadModel, fetchFile, fileHash, MODEL_DIRS } from '../src/engine/download.mjs'
import { civitaiFolder, folderOf, isLinkPage, LINK_FOLDERS, LINK_HOSTS, parseLink, pathFolder, peekFile, readLink, safeName } from '../src/engine/link.mjs'
import { unsafeTarget } from '../src/engine/mcp.mjs'

const hf = (repo, rev = 'main', file = '', exact = false) => ({ site: 'huggingface', repo, rev, path: file, exact })
const cv = (model, version, file = null, want = {}) => ({ site: 'civitai', model, version, file, want })

test('lê os links do Hugging Face e do Civitai', () => {
  for (const [text, want] of [
    ['https://huggingface.co/Comfy-Org/Z-Image-Turbo', hf('Comfy-Org/Z-Image-Turbo')],
    ['  huggingface.co/a/b/ ', hf('a/b')],
    ['https://hf.co/a/b?library=diffusers#x', hf('a/b')],
    ['a-1/b.c_d', hf('a-1/b.c_d')],
    ['https://huggingface.co/a/b/blob/main/split_files/vae/ae.safetensors', hf('a/b', 'main', 'split_files/vae/ae.safetensors', true)],
    ['https://huggingface.co/a/b/resolve/v1.0/x%20y.safetensors?download=true', hf('a/b', 'v1.0', 'x y.safetensors', true)],
    ['https://huggingface.co/a/b/tree/main/loras', hf('a/b', 'main', 'loras')],
    ['https://huggingface.co/a/b/tree/refs%2Fpr%2F3', hf('a/b', 'refs/pr/3')],
    ['https://huggingface.co/a/b/discussions/4', hf('a/b')],
    ['https://civitai.com/models/264290/nome-do-modelo', cv(264290, null)],
    ['https://www.civitai.com/models/264290?modelVersionId=1558543', cv(264290, 1558543)],
    ['https://civitai.red/models/264290', cv(264290, null)],
    ['https://civitai.com/api/download/models/1558543?type=Model&format=SafeTensor&fp=fp16&fileId=9', cv(null, 1558543, 9, { type: 'Model', format: 'SafeTensor', fp: 'fp16' })],
    ['https://civitai.com/api/v1/model-versions/77', cv(null, 77)],
  ])
    assert.deepEqual(parseLink(text), want, text)
})

test('recusa o que não é página de modelo dos dois sites', () => {
  const bad = ['', '   ', 'gato', 'https://example.com/a/b', 'https://huggingface.co.evil.com/a/b', 'https://evil.com/huggingface.co/a/b', 'https://huggingface.co@evil.com/a/b', 'https://huggingface.co', 'https://huggingface.co/a', 'https://huggingface.co/datasets/a/b', 'https://huggingface.co/spaces/a/b', 'https://civitai.com/user/x', 'https://civitai.com/models/abc', 'https://civitai.com.evil.com/models/1', 'file:///C:/x.safetensors', 'javascript:alert(1)', 'https://huggingface.co/a%2F..%2Fx/b', '../..', undefined]
  for (const text of bad) assert.throws(() => parseLink(text), Error, String(text))
})

test('nome do arquivo: sem caminho, sem o que o Windows recusa', () => {
  assert.equal(safeName('../../Windows/evil.safetensors'), 'evil.safetensors')
  assert.equal(safeName('..\\..\\evil.safetensors'), 'evil.safetensors')
  assert.equal(safeName('a:b?*"<>|.safetensors'), 'a_b______.safetensors')
  assert.equal(safeName('CON.safetensors'), 'model_CON.safetensors')
  assert.equal(safeName('....safetensors'), 'model_.safetensors')
  assert.equal(safeName('gato\u202Exe.safetensors'), 'gato_xe.safetensors')
  assert.equal(safeName('Estilo [LoRA] - Pony V6 XL.safetensors'), 'Estilo [LoRA] - Pony V6 XL.safetensors')
  assert.ok(safeName(`${'x'.repeat(400)}.safetensors`).length < 160)
  for (const n of ['../a', 'CON', 'a:b', '....', 'x'.repeat(400)]) assert.doesNotThrow(() => checkModelFile({ name: safeName(`${n}.safetensors`), url: 'https://civitai.com/x', directory: 'loras' }, LINK_HOSTS))
})

test('a pasta sai das camadas do arquivo', () => {
  for (const [keys, want] of [
    [['diffusion_model.layers.0.adaLN_modulation.0.lora_A.weight'], 'loras'],
    [['lora_te1_text_model_encoder_layers_0_mlp_fc1.lora_down.weight', 'lora_unet_x.alpha'], 'loras'],
    [['lora_unet_x.hada_w1_a'], 'loras'],
    [['lora_unet_x.lokr_w1'], 'loras'],
    [['first_stage_model.decoder.conv_in.weight', 'model.diffusion_model.time_embed.2.weight'], 'checkpoints'],
    [['model.diffusion_model.double_blocks.0.img_attn.qkv.weight'], 'diffusion_models'],
    [['cap_embedder.0.weight', 'layers.0.attention.qkv.weight'], 'diffusion_models'],
    [['double_blocks.0.img_attn.norm.key_norm.scale'], 'diffusion_models'],
    [['blocks.0.self_attn.q.weight', 'patch_embedding.weight'], 'diffusion_models'],
    [['model.embed_tokens.weight', 'model.layers.0.self_attn.q_proj.weight'], 'text_encoders'],
    [['encoder.block.0.layer.0.SelfAttention.k.weight', 'shared.weight'], 'text_encoders'],
    [['text_model.embeddings.token_embedding.weight'], 'text_encoders'],
    [['decoder.conv_in.weight', 'encoder.norm_out.weight'], 'vae'],
    [['bb.layers.0.blocks.0.attn.relative_position_index', 'decoder.decoder_block1.conv_in.weight'], null], // o BiRefNet não é um VAE
    [['controlnet_cond_embedding.conv_in.weight', 'down_blocks.0.resnets.0.conv1.weight'], 'controlnet'],
    [['control_model.input_blocks.0.0.weight'], 'controlnet'],
    [['clip_g', 'clip_l'], 'embeddings'],
    [['emb_params'], 'embeddings'],
    [['conv_first.weight', 'body.0.rdb1.conv1.weight'], 'upscale_models'],
    [['coisa.que.ninguem.conhece'], null],
    [[], null],
  ])
    assert.equal(folderOf(keys), want, keys[0])
  for (const f of LINK_FOLDERS) assert.ok(MODEL_DIRS.has(f), f)
  assert.equal(pathFolder('split_files/vae/ae.safetensors'), 'vae')
  assert.equal(pathFolder('unet/diffusion_pytorch_model.safetensors'), 'diffusion_models')
  assert.equal(pathFolder('loras.safetensors'), null)
  assert.equal(civitaiFolder('Checkpoint', 'VAE'), 'vae')
  assert.equal(civitaiFolder('DoRA', 'Model'), 'loras')
  assert.equal(civitaiFolder('Poses', 'Archive'), null)
})

/** Um .safetensors pequeno com estas camadas. */
function tensors(keys, size = 4000) {
  const head = Buffer.from(JSON.stringify(Object.fromEntries(keys.map((k, i) => [k, { dtype: 'U8', shape: [i ? 0 : size], data_offsets: i ? [size, size] : [0, size] }]))))
  const len = Buffer.alloc(8)
  len.writeBigUInt64LE(BigInt(head.length))
  return Buffer.concat([len, head, Buffer.alloc(size, 7)])
}
const sha = b => createHash('sha256').update(b).digest('hex')

/** Os dois sites, de mentira. routes: caminho -> { json } | { status } | { data, ranges, etag } */
async function site(routes, job) {
  const seen = []
  const srv = createServer((req, res) => {
    const where = decodeURIComponent(req.url ?? '')
    seen.push(where)
    const r = routes[where]
    if (!r) return void res.writeHead(404).end('{}')
    if (r.status) return void res.writeHead(r.status).end('{"error":"x"}')
    if (r.json) return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(r.json))
    const m = r.ranges !== false && /bytes=(\d+)-(\d+)/.exec(req.headers.range ?? '')
    if (!m) return void res.writeHead(200, { 'content-length': r.data.length }).end(r.data)
    const to = Math.min(Number(m[2]) + 1, r.data.length)
    res.writeHead(206, { 'content-range': `bytes ${m[1]}-${to - 1}/${r.data.length}`, etag: r.etag?.() ?? '"1"' }).end(r.data.subarray(Number(m[1]), to))
  })
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok))
  const url = `http://127.0.0.1:${srv.address().port}`
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-link-'))
  try {
    await job({ url, dir, seen, opts: { hf: `${url}/hf`, civitai: `${url}/civitai` } })
  } finally {
    srv.closeAllConnections()
    srv.close()
    rmSync(dir, { recursive: true, force: true })
  }
}
const COMMIT = 'a'.repeat(40)

test('Hugging Face: arquivos, licença, versão fixa e o que fica de fora', async () => {
  const json = {
    id: 'ana/estilo',
    sha: COMMIT,
    siblings: [
      { rfilename: 'README.md', size: 10 },
      { rfilename: 'modelo.ckpt', size: 10 },
      { rfilename: 'loras/b.safetensors', size: 5, lfs: { size: 2000, sha256: 'b'.repeat(64) } },
      { rfilename: 'unet/diffusion_pytorch_model.fp16.safetensors', size: 7 },
      { rfilename: 'text_encoder/model-00001-of-00002.safetensors', size: 7 },
    ],
    cardData: { license: 'other', license_name: 'minha-licenca', base_model: ['ana/base'], instance_prompt: 'estilo ana, ' },
  }
  await site({ '/hf/api/models/ana/estilo/revision/main?blobs=true': { json } }, async ({ url, opts }) => {
    const i = await readLink('ana/estilo', opts)
    assert.deepEqual(i.files.map(f => [f.id, f.name, f.size, f.hint]), [
      ['loras/b.safetensors', 'b.safetensors', 2000, 'loras'],
      ['unet/diffusion_pytorch_model.fp16.safetensors', 'estilo_diffusion_pytorch_model.fp16.safetensors', 7, 'diffusion_models'],
    ])
    assert.equal(i.pick, '') // vários: a pessoa escolhe
    assert.equal(i.files[0].url, `${url}/hf/ana/estilo/resolve/${COMMIT}/loras/b.safetensors`)
    assert.equal(i.files[0].sha256, 'b'.repeat(64))
    assert.deepEqual([i.license, i.base, i.words, i.sells], ['minha-licenca', 'ana/base', ['estilo ana'], null])
    assert.equal((await readLink('https://huggingface.co/ana/estilo/blob/main/loras/b.safetensors', opts)).pick, 'loras/b.safetensors')
    assert.equal((await readLink('https://huggingface.co/ana/estilo/tree/main/unet', opts)).files.length, 1)
    await assert.rejects(readLink('https://huggingface.co/ana/estilo/blob/main/sumiu.safetensors', opts), /not in the repository/)
    await assert.rejects(readLink('https://huggingface.co/ana/estilo/blob/main/modelo.ckpt', opts), /no \.safetensors/)
    await assert.rejects(readLink('https://huggingface.co/ana/estilo/tree/main/text_encoder', opts), /split into several parts/)
  })
})

const civitai = {
  id: 5,
  name: 'Estilo',
  type: 'LORA',
  creator: { username: 'ana' },
  allowCommercialUse: ['Image'],
  modelVersions: [
    { id: 20, name: 'v2', baseModel: 'Pony', trainedWords: ['zorg, ', 'zug'], files: [{ id: 200, name: 'estilo.safetensors', sizeKB: 1.5, type: 'Model', primary: true, hashes: { SHA256: 'C'.repeat(64) }, downloadUrl: 'https://evil.com/x' }, { id: 201, name: 'dados.zip', type: 'Training Data' }] },
    { id: 10, name: 'v1', baseModel: 'SDXL 1.0', files: [{ id: 100, name: '../estilo.safetensors', sizeKB: 1, type: 'Model', metadata: { fp: 'fp16' } }, { id: 101, name: 'cheio.safetensors', sizeKB: 2, type: 'Model', primary: true, metadata: { fp: 'fp32' } }, { id: 102, name: 'mau.safetensors', sizeKB: 2, type: 'Model', virusScanResult: 'Danger' }] },
    { id: 30, name: 'v0', files: [{ id: 300, name: 'velho.ckpt', type: 'Model' }] },
  ],
}

test('Civitai: versão do link, arquivo principal e endereço montado pelo app', async () => {
  await site({ '/civitai/api/v1/models/5': { json: civitai }, '/civitai/api/v1/model-versions/10': { json: { modelId: 5 } } }, async ({ url, opts }) => {
    const top = await readLink('https://civitai.com/models/5', opts)
    assert.deepEqual([top.pick, top.base, top.words, top.sells, top.by], ['200', 'Pony', ['zorg', 'zug'], true, 'ana'])
    assert.equal(top.files[0].url, `${url}/civitai/api/download/models/20?fileId=200`) // nunca o endereço que veio na resposta
    assert.equal(top.files[0].sha256, 'c'.repeat(64))
    assert.equal(top.files[0].size, 1536)
    assert.deepEqual(top.files.map(f => f.id), ['200', '100', '101'])
    assert.equal(top.files[1].name, 'estilo.safetensors')
    const pick = async link => (await readLink(link, opts)).pick
    assert.equal(await pick('https://civitai.com/models/5?modelVersionId=10'), '101')
    assert.equal(await pick('https://civitai.com/api/download/models/10'), '101')
    assert.equal(await pick('https://civitai.com/api/download/models/10?fp=fp16'), '100')
    assert.equal(await pick('https://civitai.com/api/download/models/10?fileId=100'), '100')
    await assert.rejects(pick('https://civitai.com/models/5?modelVersionId=30'), /That version has no/)
  })
})

test('site fora do ar, link morto e resposta que não é JSON viram mensagens claras', async () => {
  await site({ '/civitai/api/v1/models/2': { status: 503 }, '/civitai/api/v1/models/3': { data: Buffer.from('<html>') }, '/hf/api/models/a/b/revision/main?blobs=true': { status: 401 } }, async ({ opts }) => {
    await assert.rejects(readLink('https://civitai.com/models/1', opts), /no public model/)
    await assert.rejects(readLink('https://civitai.com/models/2', opts), /503/)
    await assert.rejects(readLink('https://civitai.com/models/3', opts), /did not answer/)
    await assert.rejects(readLink('a/b', opts), /no public model/)
  })
  await assert.rejects(readLink('a/b', { hf: 'http://127.0.0.1:1' }), /did not answer/)
})

test('o cabeçalho é lido sem baixar o arquivo', async () => {
  const small = tensors(['decoder.conv_in.weight'])
  const big = tensors(Array.from({ length: 20_000 }, (_, i) => `double_blocks.${i}.img_attn.qkv.weight`), 3 * 2 ** 20)
  await site({ '/a': { data: small }, '/grande': { data: big }, '/inteiro': { data: big, ranges: false }, '/login': { status: 401 }, '/lixo': { data: Buffer.alloc(5000, 1) } }, async ({ url, seen }) => {
    assert.deepEqual(await peekFile(`${url}/a`), { locked: false, keys: ['decoder.conv_in.weight'] })
    assert.equal((await peekFile(`${url}/grande`)).keys.length, 20_000) // passa do primeiro MB: segundo pedido
    assert.equal(seen.filter(s => s === '/grande').length, 2)
    assert.deepEqual(await peekFile(`${url}/inteiro`), { locked: false, keys: null })
    assert.deepEqual(await peekFile(`${url}/login`), { locked: true, keys: null })
    assert.deepEqual(await peekFile(`${url}/lixo`), { locked: false, keys: null })
  })
})

test('download do link: confere o sha256, e o arquivo trocado não fica no disco', async () => {
  const data = tensors(['x.lora_A.weight'], 300_000)
  await site({ '/m': { data } }, async ({ url, dir }) => {
    const file = { name: 'm.safetensors', url: `${url}/m`, directory: 'loras' }
    const opts = { hosts: ['127.0.0.1'], pause: 5 }
    await assert.rejects(downloadModel(file, dir, { ...opts, sha256: 'd'.repeat(64) }), /corrupted/)
    assert.ok(!existsSync(path.join(dir, 'loras/m.safetensors')) && !existsSync(path.join(dir, 'loras/m.safetensors.part')))
    assert.equal(sha(readFileSync(await downloadModel(file, dir, { ...opts, sha256: sha(data).toUpperCase() }))), sha(data))
  })
})

test('continuar pelo sha256 quando outro servidor entrega o mesmo arquivo; outro sha256 começa do zero', async () => {
  const data = tensors(['x.lora_A.weight'], 300_000)
  let n = 0
  await site({ '/m': { data, etag: () => `"${n++}"` } }, async ({ url, dir }) => {
    const dest = path.join(dir, 'm.safetensors')
    /** Deixa um download pela metade e continua: devolve quanto ele aproveitou. */
    const resume = async sum => {
      const half = Buffer.alloc(data.length)
      data.copy(half, 0, 0, 200_000)
      writeFileSync(`${dest}.part`, half)
      writeFileSync(`${dest}.part.json`, JSON.stringify({ total: data.length, etag: '"velha"', sha256: sum, todo: [{ at: 200_000, end: data.length }] }))
      let first
      await fetchFile(`${url}/m`, dest, { sha256: sha(data), pause: 5, onProgress: p => (first ??= p) })
      assert.equal(sha(readFileSync(dest)), sha(data))
      rmSync(dest)
      return first.received
    }
    assert.equal(await resume(sha(data)), 200_000)
    assert.equal(await resume('e'.repeat(64)), 0)
  })
})

test('o fluxo aberto continua só com o Hugging Face; o navegador só abre os dois sites', () => {
  assert.throws(() => checkModelFile({ name: 'a.safetensors', url: 'https://civitai.com/api/download/models/1', directory: 'loras' }))
  assert.ok(isLinkPage('https://civitai.com/models/5?modelVersionId=1'))
  for (const u of ['http://civitai.com/x', 'https://civitai.com.evil.com/x', 'https://a:b@huggingface.co/x', 'file:///c:/x', 'https://huggingface.co:8443/x', null]) assert.ok(!isLinkPage(u), String(u))
})

test('agente: link com caractere escondido não chega ao cartão', () => {
  assert.equal(unsafeTarget('models.link-download', { link: 'https://huggingface.co/a/b', pick: 'loras/b.safetensors', folder: 'loras' }), null)
  assert.match(unsafeTarget('models.link-download', { link: 'https://huggingface.co/a/b\u202E' }) ?? '', /hidden/)
  assert.match(unsafeTarget('models.link-download', { link: 'a/b', pick: 'x\u200B' }) ?? '', /hidden/)
})

test('o sha256 guardado de um arquivo do PC é refeito quando o arquivo muda, mesmo com o mesmo tamanho', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-hash-'))
  try {
    const file = path.join(dir, 'a.safetensors')
    const sum = text => createHash('sha256').update(text).digest('hex')
    writeFileSync(file, 'um')
    assert.equal(await fileHash(file), sum('um'))
    assert.equal(await fileHash(file), sum('um'))
    writeFileSync(file, 'ze')
    utimesSync(file, new Date(), new Date(Date.now() + 5000))
    assert.equal(await fileHash(file), sum('ze'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

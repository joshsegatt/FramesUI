import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { ENGINES, torchArgs, wheelSha, wheelsIn } from '../src/engine/install.mjs'

test('AMD RX 9070 usa ROCm com o alvo da placa', () => {
  const args = torchArgs(['AMD Radeon RX 9070'], 'win32')
  assert.ok(args.includes('torch[device-gfx1201]==2.13.0+rocm10.0.0'))
  assert.ok(args.includes('https://stable.repo.amd.com/rocm/whl-next/'))
})

test('AMD fora da tabela instala todos os alvos', () => {
  assert.ok(torchArgs(['AMD Radeon RX 6800 XT'], 'win32').includes('torch[device-all]==2.13.0+rocm10.0.0'))
})

test('NVIDIA usa CUDA, mesmo com vídeo integrado AMD', () => {
  const args = torchArgs(['AMD Radeon(TM) Graphics', 'NVIDIA GeForce RTX 3050'])
  assert.ok(args.includes('https://download.pytorch.org/whl/cu130'))
  assert.ok(!args.some(a => a.includes('rocm')))
})

test('sem placa conhecida no Windows usa o PyTorch padrão (no Linux, o do processador: linux.test.mjs)', () => {
  assert.deepEqual(torchArgs([], 'win32').map(a => a.split('==')[0]), ['torch', 'torchvision', 'torchaudio'])
})

test('o motor só instala versões exatas, conferidas pelo sha256, e a lista é a da versão dele', () => {
  const [head, ...rest] = readFileSync('src/engine/engine-libs.txt', 'utf8').trim().split(/\n(?=\S)/)
  assert.equal(head, `# Frames Engine ${ENGINES.frames.tag}`, 'trocou a tag: node scripts/engine-libs.mjs')
  assert.ok(rest.length > 60)
  for (const lib of rest) assert.match(lib, /^[a-z0-9-]+==[\w.]+( ; [^\\]+)?( \\\n {4}--hash=sha256:[0-9a-f]{64})+$/)
  assert.ok(!rest.some(l => /^(torch|torchvision|torchaudio)==/.test(l)), 'o PyTorch depende da placa')
  for (const gpu of ['NVIDIA GeForce RTX 5070 Ti', 'NVIDIA GeForce GTX 1060', 'AMD Radeon RX 9070', ''])
    for (const os of /** @type {NodeJS.Platform[]} */ (['win32', 'linux'])) assert.equal(torchArgs([gpu], os).filter(a => /^torch\w*(\[[\w-]+\])?==\d/.test(a)).length, 3, `${gpu} ${os}`)
})

test('as ações do GitHub são presas por commit: uma tag pode ser movida', () => {
  for (const f of readdirSync('.github/workflows')) for (const [, at] of readFileSync(`.github/workflows/${f}`, 'utf8').matchAll(/uses: \S+@(\S+)/g)) assert.match(at, /^[0-9a-f]{40}$/, f)
})

test('primeira instalação: avisa falta de espaço e placa sem suporte antes de baixar', async () => {
  const { checkSetup, NEED_GB } = await import('../src/engine/install.mjs')
  const GB = 2 ** 30
  assert.deepEqual(checkSetup({ freeBytes: 200 * GB, drive: 'D:\\', gpus: ['AMD Radeon RX 9070'] }), [])
  assert.deepEqual(checkSetup({ freeBytes: 200 * GB, drive: 'D:\\', gpus: ['NVIDIA GeForce RTX 4060'] }), [])
  const tight = checkSetup({ freeBytes: (NEED_GB - 1) * GB, drive: 'C:\\', gpus: ['NVIDIA GeForce RTX 3060'] })
  assert.deepEqual(tight.map(p => p.kind), ['disk'])
  assert.match(tight[0].text, /C:\\ has 24 GB/)
  // Intel, AMD antiga e PC sem placa: aviso de placa (dá para seguir).
  for (const gpus of [['Intel(R) UHD Graphics 770'], ['AMD Radeon RX 6800 XT'], []]) {
    assert.deepEqual(checkSetup({ freeBytes: 200 * GB, drive: 'D:\\', gpus }).map(p => p.kind), ['gpu'])
  }
  // Notebook com NVIDIA e vídeo integrado Intel: tem suporte.
  assert.deepEqual(checkSetup({ freeBytes: 200 * GB, drive: 'D:\\', gpus: ['Intel(R) Iris(R) Xe Graphics', 'NVIDIA GeForce RTX 4050 Laptop GPU'] }), [])
})

test('pacotes do PyTorch: só os .whl da lista do uv, sem o código-fonte', () => {
  const lock = `[[packages]]
name = "filelock"
sdist = { url = "https://files.pythonhosted.org/a/filelock-4.tar.gz", hashes = {} }
wheels = [{ url = "https://files.pythonhosted.org/a/filelock-4-py3-none-any.whl", hashes = {} }]

[[packages]]
name = "torch"
wheels = [{ url = "https://download-r2.pytorch.org/whl/cu130/torch-2.14.1%2Bcu130-cp313-cp313-win_amd64.whl", hashes = {} }]
`
  assert.deepEqual(wheelsIn(lock).map(u => u.split('/').at(-1)), ['filelock-4-py3-none-any.whl', 'torch-2.14.1%2Bcu130-cp313-cp313-win_amd64.whl'])
})

test('pacote do PyTorch: o sha256 da lista do uv acompanha o endereço', () => {
  const url = 'https://files.pythonhosted.org/packages/5b/52/ff/torch-2.16.0-cp313-cp313-manylinux_2_28_x86_64.whl'
  const lock = `wheels = [{ url = "${url}", upload-time = 2026-12-17T15:31:30Z, size = 547190759, hashes = { sha256 = "4c4330ee8de55bd59ba1eef3b77fa1c3d4c5c9599e0ab57c9d26276e9e30b85e" } }]\nwheels = [{ url = "https://x/other.whl", hashes = {} }]`
  assert.equal(wheelSha(lock, url), '4c4330ee8de55bd59ba1eef3b77fa1c3d4c5c9599e0ab57c9d26276e9e30b85e')
  assert.equal(wheelSha(lock, 'https://x/other.whl'), undefined)
})

test('NVIDIA antiga (Maxwell, Pascal, Volta) recebe o PyTorch do CUDA 12.6; as novas, o do 13', () => {
  const index = (/** @type {string[]} */ ...gpus) => torchArgs(gpus).at(-1)?.split('/').at(-1)
  for (const n of ['NVIDIA GeForce GTX 1060 6GB', 'NVIDIA GeForce GTX 1080 Ti', 'NVIDIA GeForce GTX 970', 'NVIDIA GeForce GTX 750 Ti', 'NVIDIA GeForce GT 1030', 'NVIDIA GeForce MX150', 'NVIDIA GeForce 940MX', 'NVIDIA GeForce 930M', 'NVIDIA GeForce GTX 860M', 'NVIDIA TITAN Xp', 'NVIDIA TITAN V', 'NVIDIA GeForce GTX TITAN X', 'NVIDIA Quadro P2000', 'Tesla P40 NVIDIA', 'NVIDIA Corporation GP104']) assert.equal(index(n), 'cu126', n)
  for (const n of ['NVIDIA GeForce GTX 1650', 'NVIDIA GeForce GTX 1660 SUPER', 'NVIDIA GeForce RTX 2060', 'NVIDIA GeForce RTX 3050', 'NVIDIA GeForce RTX 5070 Ti', 'NVIDIA GeForce MX450', 'NVIDIA TITAN RTX', 'NVIDIA Quadro RTX 4000', 'NVIDIA RTX A2000', 'NVIDIA Corporation GB203 [GeForce RTX 5070 Ti]']) assert.equal(index(n), 'cu130', n)
  // Vídeo integrado do lado não conta; com uma placa nova no PC, vale a nova.
  assert.equal(index('Intel(R) UHD Graphics 630', 'NVIDIA GeForce GTX 1050'), 'cu126')
  assert.equal(index('NVIDIA GeForce GTX 1080', 'NVIDIA GeForce RTX 5070 Ti'), 'cu130')
})

test('driver da NVIDIA velho: avisa antes de baixar, com o mínimo de cada placa', async () => {
  const { checkSetup } = await import('../src/engine/install.mjs')
  const kinds = (/** @type {string} */ gpu, /** @type {string | undefined} */ driver) => checkSetup({ freeBytes: 200 * 2 ** 30, drive: 'D:\\', gpus: [gpu], driver }).map(p => p.kind)
  assert.deepEqual(kinds('NVIDIA GeForce RTX 4060', '566.36'), ['driver'])
  assert.deepEqual(kinds('NVIDIA GeForce RTX 4060', '580.88'), [])
  assert.deepEqual(kinds('NVIDIA GeForce GTX 1060', '566.36'), [])
  assert.deepEqual(kinds('NVIDIA GeForce GTX 1060', '472.12'), ['driver'])
  // Sem conseguir ler a versão, não inventa problema.
  assert.deepEqual(kinds('NVIDIA GeForce RTX 4060', ''), [])
  assert.deepEqual(kinds('NVIDIA GeForce RTX 4060', undefined), [])
  assert.match(checkSetup({ freeBytes: 200 * 2 ** 30, drive: 'D:\\', gpus: ['NVIDIA GeForce RTX 4060'], driver: '566.36' })[0].text, /566\.36.*580/)
})

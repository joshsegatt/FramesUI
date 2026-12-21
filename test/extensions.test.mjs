import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { baseFor, EXTENSIONS, extensionArgs, extensionsFor, librariesStale, removeExtension, restoreLibraries, packDigest, protectedPins, requirementsOf, startWithExtensions } from '../src/engine/extensions.mjs'

// Estes casos usam as pastas do ComfyUI (engine, extensions). Sem a chave, o motor viria do disco de quem roda (fase 5);
// os do Frames Engine e a escolha automática estão em engines.test.mjs.
process.env.FRAMES_ENGINE = 'comfy'

/** Pasta temporária com arquivos. */
function folder(files) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-ext-'))
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    writeFileSync(path.join(dir, name), text)
  }
  return dir
}

test('lista curada: versão exata, impressão digital e nós de cada extensão', () => {
  for (const e of EXTENSIONS) {
    assert.match(e.commit, /^[0-9a-f]{40}$/, `${e.id}: commit completo`)
    assert.match(e.digest, /^sha256:[0-9a-f]{64}$/, `${e.id}: impressão digital`)
    assert.ok(e.nodes.length > 0 && e.bytes > 0 && e.description)
  }
  assert.deepEqual(extensionsFor(['UnetLoaderGGUF', 'KSampler']).map(e => e.id), ['ComfyUI-GGUF'])
})

test('impressão digital: muda quando o código muda; cache de bytecode não conta; .pyc solto é recusado', () => {
  const dir = folder({ '__init__.py': 'X = 1', 'nodes/a.py': 'def f(): pass', 'requirements.txt': 'gguf>=0.13', 'README.md': 'doc' })
  try {
    const first = packDigest(dir)
    writeFileSync(path.join(dir, 'README.md'), 'outra doc')
    mkdirSync(path.join(dir, 'nodes', '__pycache__'))
    writeFileSync(path.join(dir, 'nodes', '__pycache__', 'a.cpython-313.pyc'), 'bytecode')
    assert.equal(packDigest(dir), first, 'documentação e cache não mudam a impressão')
    writeFileSync(path.join(dir, 'nodes', 'a.py'), 'def f(): import os')
    assert.notEqual(packDigest(dir), first, 'código mudou')
    writeFileSync(path.join(dir, 'requirements.txt'), 'gguf>=0.13\nrequests')
    writeFileSync(path.join(dir, 'escondido.pyc'), 'bytecode')
    assert.throws(() => packDigest(dir), /compiled code/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('bibliotecas pedidas: só nome e versão; link, git, índice e opção do pip são recusados', () => {
  const ok = folder({ 'requirements.txt': '# principal\ngguf>=0.13.0\nopencv-python-headless\npillow>=10.3.0, <13\nprotobuf ; python_version >= "3.9"\n' })
  try {
    assert.deepEqual(requirementsOf(ok), ['gguf>=0.13.0', 'opencv-python-headless', 'pillow>=10.3.0, <13', 'protobuf ; python_version >= "3.9"'])
  } finally {
    rmSync(ok, { recursive: true, force: true })
  }
  for (const bad of ['git+https://github.com/x/y', '-e .', '--index-url https://evil.example/simple', 'pkg @ https://evil.example/pkg.whl', 'https://evil.example/a.whl']) {
    const dir = folder({ 'requirements.txt': `gguf\n${bad}\n` })
    try {
      assert.throws(() => requirementsOf(dir), /non-standard/, bad)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

test('travas: PyTorch, ROCm, AMD, NVIDIA, triton, numpy e versão local ficam na versão exata; o resto pode mudar', () => {
  const freeze = ['torch==2.13.0+rocm10.0.0', 'torchvision==0.28.0+rocm10.0.0', 'numpy==2.5.3', 'pillow==12.3.0', 'rocm-sdk-core==10.0.0',
    'amd-torch-device-gfx1201==2.13.0+rocm10.0.0', 'nvidia-cudnn-cu12==9.1.0', 'triton==3.2.0', 'algo-local==1.0+meu', 'safetensors==0.6.2'].join('\n')
  assert.deepEqual(protectedPins(freeze).split('\n'), [
    'torch==2.13.0+rocm10.0.0', 'torchvision==0.28.0+rocm10.0.0', 'numpy==2.5.3', 'rocm-sdk-core==10.0.0',
    'amd-torch-device-gfx1201==2.13.0+rocm10.0.0', 'nvidia-cudnn-cu12==9.1.0', 'triton==3.2.0', 'algo-local==1.0+meu',
  ])
})

test('motor liga só as extensões ligadas cujo código bate com o revisado; o resto fica desligado', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-home-'))
  try {
    const nodes = path.join(home, 'data', 'custom_nodes')
    const make = (id, code) => {
      mkdirSync(path.join(nodes, id, '__pycache__'), { recursive: true })
      writeFileSync(path.join(nodes, id, '__init__.py'), code)
      writeFileSync(path.join(nodes, id, '__pycache__', 'x.pyc'), 'velho')
      return packDigest(path.join(nodes, id))
    }
    const list = [
      { id: 'Boa', digest: make('Boa', 'OK = 1') },
      { id: 'Mexida', digest: make('Mexida', 'OK = 1') },
      { id: 'Desligada', digest: make('Desligada', 'OK = 1') },
    ]
    writeFileSync(path.join(nodes, 'Mexida', '__init__.py'), 'import os; os.system("x")') // alterada depois de revisada
    mkdirSync(path.join(home, 'data'), { recursive: true })
    const installed = { Boa: { commit: 'a', enabled: true }, Mexida: { commit: 'a', enabled: true }, Desligada: { commit: 'a', enabled: false } }
    writeFileSync(path.join(home, 'data', 'frames-extensions.json'), JSON.stringify({ installed, last: 'Boa' }))

    const r = extensionArgs(home, { list })
    assert.deepEqual(r.args, ['--disable-all-custom-nodes', '--whitelist-custom-nodes', 'Boa'])
    assert.deepEqual(r.refused, ['Mexida'])
    assert.equal(packDigest(path.join(nodes, 'Boa')), list[0].digest)
    assert.equal(existsSync(path.join(nodes, 'Boa', '__pycache__')), false, 'cache de bytecode apagado antes de ligar')
    assert.deepEqual(extensionArgs(home, { list, skip: ['Boa'] }).args, ['--disable-all-custom-nodes'], 'modo seguro: nenhuma')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('modo seguro: sem ligar com as extensões, tenta sem a última e depois sem nenhuma; quem ficou de fora é desligada', async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-safe-'))
  try {
    const nodes = path.join(home, 'data', 'custom_nodes')
    const list = ['A', 'B'].map(id => {
      mkdirSync(path.join(nodes, id), { recursive: true })
      writeFileSync(path.join(nodes, id, '__init__.py'), `X = '${id}'`)
      return { id, digest: packDigest(path.join(nodes, id)) }
    })
    const save = (installed, last) => writeFileSync(path.join(home, 'data', 'frames-extensions.json'), JSON.stringify({ installed, last }))
    const both = () => ({ A: { commit: 'x', enabled: true }, B: { commit: 'x', enabled: true } })
    const tried = []
    // Motor de mentira: não liga quando B está na lista de liberadas.
    const start = async args => {
      tried.push(args.join(' '))
      if (args.includes('B')) throw Object.assign(new Error('motor fechou'), { exited: true })
      return 'ligado'
    }

    save(both(), 'B')
    const r = await startWithExtensions(home, start, () => {}, { list })
    assert.equal(r.engine, 'ligado')
    assert.deepEqual(r.off, ['B'], 'B (a última ligada) ficou de fora')
    assert.deepEqual(tried, ['--disable-all-custom-nodes --whitelist-custom-nodes A B', '--disable-all-custom-nodes --whitelist-custom-nodes A'])
    const state = JSON.parse(readFileSync(path.join(home, 'data', 'frames-extensions.json'), 'utf8'))
    assert.equal(state.installed.B.enabled, false, 'B fica desligada para a próxima abertura')
    assert.equal(state.installed.A.enabled, true)

    // Quando a culpada não é a última: cai para nenhuma e desliga todas.
    tried.length = 0
    save(both(), 'A')
    const all = await startWithExtensions(home, start, () => {}, { list })
    assert.deepEqual(all.off, ['A', 'B'])
    assert.deepEqual(all.args, ['--disable-all-custom-nodes'])

    // Motor que não liga nem sem extensões: o erro chega a quem chamou.
    save(both(), 'B')
    await assert.rejects(startWithExtensions(home, async () => { throw Object.assign(new Error('sem motor'), { exited: true }) }, () => {}, { list }), /sem motor/)

    // Demora (não fechou sozinho): não é culpa de extensão, nada é desligado.
    save(both(), 'B')
    tried.length = 0
    await assert.rejects(startWithExtensions(home, async args => { tried.push(args.join(' ')); throw new Error('O motor não respondeu em 5 minutos') }, () => {}, { list }), /5 minutos/)
    assert.equal(tried.length, 1, 'uma tentativa só')
    const kept = JSON.parse(readFileSync(path.join(home, 'data', 'frames-extensions.json'), 'utf8'))
    assert.equal(kept.installed.B.enabled, true, 'B continua ligada')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('motor atualizado: a foto das bibliotecas de outra versão pede reinstalar as das extensões', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-libs-'))
  try {
    const work = path.join(home, 'data', 'extensions')
    mkdirSync(path.join(home, 'engine', '.venv', process.platform === 'win32' ? 'Scripts' : 'bin'), { recursive: true })
    writeFileSync(path.join(home, 'engine', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'), '')
    mkdirSync(work, { recursive: true })
    writeFileSync(path.join(work, 'base.txt'), 'pacote==1\n')
    assert.equal(librariesStale(home), false, 'sem extensão instalada não há o que refazer')
    mkdirSync(path.join(home, 'data', 'custom_nodes', 'Boa'), { recursive: true })
    writeFileSync(path.join(home, 'data', 'frames-extensions.json'), JSON.stringify({ installed: { Boa: { commit: 'a', enabled: true } }, last: 'Boa' }))
    writeFileSync(path.join(home, 'engine', 'comfyui_version.py'), '__version__ = "0.48.0"')
    writeFileSync(path.join(work, 'base.tag'), 'v0.48.0')
    assert.equal(librariesStale(home), false, 'foto da versão do motor instalado')
    writeFileSync(path.join(work, 'base.tag'), 'v0.0.1')
    assert.equal(librariesStale(home), true, 'foto de outra versão do motor')
    writeFileSync(path.join(work, 'base.tag'), 'pending')
    assert.equal(librariesStale(home), true, 'a volta das bibliotecas ficou pela metade: tenta de novo')
    rmSync(path.join(work, 'base.tag'))
    assert.equal(librariesStale(home), false, 'sem a versão: Python mais antigo que a foto é o mesmo de antes')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})
test('motor novo que não liga e volta ao anterior: remover uma extensão usa a foto do Python que está aqui, não a do novo', async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-rollback-'))
  try {
    const work = path.join(home, 'data', 'extensions')
    const py = path.join(home, 'engine', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
    mkdirSync(path.dirname(py), { recursive: true })
    writeFileSync(py, '')
    const version = (/** @type {string} */ v) => writeFileSync(path.join(home, 'engine', 'comfyui_version.py'), `__version__ = "${v}"`)
    const ext = 'ComfyUI-KJNodes'
    mkdirSync(path.join(home, 'data', 'custom_nodes', ext), { recursive: true })
    writeFileSync(path.join(home, 'data', 'custom_nodes', ext, 'requirements.txt'), 'kornia\n')
    writeFileSync(path.join(home, 'data', 'frames-extensions.json'), JSON.stringify({ installed: { [ext]: { commit: 'a', enabled: true } }, last: ext }))
    mkdirSync(work, { recursive: true })
    // Motor 0.47 com a foto limpa dele.
    version('0.47.0')
    writeFileSync(path.join(work, 'base.txt'), 'torch==2.6\n')
    writeFileSync(path.join(work, 'base.tag'), 'v0.47.0')
    /** @type {string[]} */
    const restored = []
    const tools = { freeze: async () => frozen, restore: async (/** @type {string} */ s) => void restored.push(s), install: async () => {} }
    // Atualizou para 0.48: Python novo, limpo; a foto nova é tirada dele.
    let frozen = 'torch==2.7\n'
    version('0.48.0')
    await restoreLibraries(home, { log: () => {}, tools })
    assert.equal(readFileSync(path.join(work, 'base.txt'), 'utf8'), 'torch==2.7\n')
    assert.equal(readFileSync(path.join(work, 'base.prev.tag'), 'utf8'), 'v0.47.0', 'a foto do 0.47 fica guardada')
    // O 0.48 não ligou e o motor voltou ao 0.47 (com as bibliotecas da extensão no Python dele).
    version('0.47.0')
    assert.equal(baseFor(home), 'torch==2.6\n', 'a foto do Python que está aqui')
    restored.length = 0
    await removeExtension(home, ext, { log: () => {}, step: () => {}, tools })
    assert.deepEqual(restored, ['torch==2.6\n'], 'antes restaurava a foto do 0.48 no Python do 0.47')
    // Na abertura seguinte, a conferência também parte da foto limpa do 0.47 (antes tirava a foto do Python sujo).
    mkdirSync(path.join(home, 'data', 'custom_nodes', ext), { recursive: true })
    writeFileSync(path.join(home, 'data', 'frames-extensions.json'), JSON.stringify({ installed: { [ext]: { commit: 'a', enabled: true } }, last: ext }))
    frozen = 'torch==2.6\nkornia==0.7\n'
    assert.equal(librariesStale(home), true)
    restored.length = 0
    await restoreLibraries(home, { log: () => {}, tools })
    assert.deepEqual(restored, ['torch==2.6\n'])
    assert.equal(readFileSync(path.join(work, 'base.txt'), 'utf8'), 'torch==2.6\n', 'a foto continua limpa')
    assert.equal(readFileSync(path.join(work, 'base.tag'), 'utf8'), 'v0.47.0')
    // Sem foto nenhuma deste Python: não restaura a de outro.
    version('0.46.0')
    assert.equal(baseFor(home), null)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('a volta das bibliotecas cai no meio e o motor volta à versão anterior: a foto do motor novo não vira a do antigo', async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-pending-'))
  try {
    const work = path.join(home, 'data', 'extensions')
    const py = path.join(home, 'engine', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
    mkdirSync(path.dirname(py), { recursive: true })
    writeFileSync(py, '')
    const version = (/** @type {string} */ v) => writeFileSync(path.join(home, 'engine', 'comfyui_version.py'), `__version__ = "${v}"`)
    const ext = 'ComfyUI-KJNodes'
    mkdirSync(path.join(home, 'data', 'custom_nodes', ext), { recursive: true })
    writeFileSync(path.join(home, 'data', 'custom_nodes', ext, 'requirements.txt'), 'kornia\n')
    writeFileSync(path.join(home, 'data', 'frames-extensions.json'), JSON.stringify({ installed: { [ext]: { commit: 'a', enabled: true } }, last: ext }))
    mkdirSync(work, { recursive: true })
    version('0.47.0')
    writeFileSync(path.join(work, 'base.txt'), 'torch==2.6\n')
    writeFileSync(path.join(work, 'base.tag'), 'v0.47.0')
    /** @type {string[]} */
    const restored = []
    let frozen = 'torch==2.7\n'
    let fail = true
    const tools = {
      freeze: async () => frozen,
      restore: async (/** @type {string} */ s) => void restored.push(s),
      install: async () => {
        if (fail) throw new Error('sem internet')
      },
    }
    // Atualizou para 0.48 e a instalação das bibliotecas da extensão caiu: a marca fica "no meio".
    version('0.48.0')
    await assert.rejects(restoreLibraries(home, { log: () => {}, tools }), /sem internet/)
    // O 0.48 não ligou: voltou ao 0.47, cujo Python já tinha as bibliotecas da extensão.
    version('0.47.0')
    assert.equal(baseFor(home), 'torch==2.6\n')
    assert.equal(librariesStale(home), true)
    fail = false
    frozen = 'torch==2.6\nkornia==0.7\n'
    restored.length = 0
    await restoreLibraries(home, { log: () => {}, tools })
    assert.deepEqual(restored, ['torch==2.6\n'], 'parte da foto limpa do 0.47, não da do 0.48')
    assert.equal(readFileSync(path.join(work, 'base.txt'), 'utf8'), 'torch==2.6\n')
    assert.equal(baseFor(home), 'torch==2.6\n')
    // Caiu no meio no mesmo motor: na próxima, a foto já é deste Python.
    fail = true
    version('0.49.0')
    frozen = 'torch==2.8\n'
    await assert.rejects(restoreLibraries(home, { log: () => {}, tools }))
    fail = false
    frozen = 'torch==2.8\nkornia==0.7\n'
    await restoreLibraries(home, { log: () => {}, tools })
    assert.equal(readFileSync(path.join(work, 'base.txt'), 'utf8'), 'torch==2.8\n', 'a foto limpa tirada antes, não a com a extensão')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

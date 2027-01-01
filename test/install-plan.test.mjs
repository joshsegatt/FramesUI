import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, openSync, closeSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { activateStaged, ENGINE_TAG, enginePaths, ENGINES, engineVersion, fetchEngine, hasStarted, install, installPlan, markStarted, rollbackEngine } from '../src/engine/install.mjs'
import { startEngine } from '../src/engine/run.mjs'

// Estes casos usam as pastas do ComfyUI (engine, extensions). Sem a chave, o motor viria do disco de quem roda (fase 5);
// os do Frames Engine e a escolha automática estão em engines.test.mjs.
process.env.FRAMES_ENGINE = 'comfy'

const pythonOf = dir => path.join(dir, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
/** Pasta de motor falsa: código com a versão pedida e, se quiser, o marcador do Frames. */
function engineAt(dir, version, marker = version) {
  mkdirSync(path.dirname(pythonOf(dir)), { recursive: true })
  writeFileSync(pythonOf(dir), '')
  writeFileSync(path.join(dir, 'main.py'), '')
  writeFileSync(path.join(dir, 'comfyui_version.py'), `__version__ = "${version.slice(1)}"\n`)
  if (marker) writeFileSync(path.join(dir, '.frames-installed'), marker)
}

test('lê a versão do código do motor', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-ver-'))
  try {
    engineAt(path.join(home, 'engine'), 'v0.47.2')
    assert.equal(engineVersion(path.join(home, 'engine')), 'v0.47.2')
    assert.equal(engineVersion(path.join(home, 'nada')), null)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('plano: pronto, retomar, do zero e trocar de versão', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-plan-'))
  const engine = path.join(home, 'engine')
  try {
    assert.equal(installPlan(home), 'fresh')
    engineAt(engine, ENGINE_TAG, null) // código certo, instalação não terminou
    assert.equal(installPlan(home), 'resume')
    writeFileSync(path.join(engine, '.frames-installed'), ENGINE_TAG)
    assert.equal(installPlan(home), 'ready')
    // O bug antigo: marcador com a versão nova sobre código antigo contava como instalado.
    engineAt(engine, 'v0.40.0', ENGINE_TAG)
    assert.equal(installPlan(home), 'upgrade')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('troca de versão guarda a anterior e volta para ela se a nova falhar', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-swap-'))
  const engine = path.join(home, 'engine')
  try {
    engineAt(engine, 'v0.40.0')
    engineAt(`${engine}.next`, ENGINE_TAG)
    activateStaged(home)
    assert.equal(engineVersion(engine), ENGINE_TAG)
    assert.equal(engineVersion(`${engine}.old`), 'v0.40.0')

    assert.equal(rollbackEngine(home), true)
    assert.equal(engineVersion(engine), 'v0.40.0')
    assert.equal(readFileSync(path.join(engine, '.frames-installed'), 'utf8'), 'v0.40.0')
    assert.equal(rollbackEngine(home), false, 'sem anterior guardada, não há para onde voltar')
    // A próxima abertura não tenta a mesma versão de novo; uma versão diferente da que falhou, sim.
    assert.equal(installPlan(home), 'held')
    writeFileSync(`${engine}.failed-version`, 'v0.41.0')
    assert.equal(installPlan(home), 'upgrade')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('não ativa uma versão preparada incompleta', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-bad-'))
  const engine = path.join(home, 'engine')
  try {
    engineAt(engine, 'v0.40.0')
    mkdirSync(`${engine}.next`) // download interrompido
    assert.throws(() => activateStaged(home), /was not ready/)
    assert.equal(engineVersion(engine), 'v0.40.0', 'a atual continua no lugar')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('app fechado entre as duas trocas de nome: a versão pronta entra no lugar, ou volta a de antes, sem baixar de novo', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-cut-'))
  const engine = path.join(home, 'engine')
  try {
    engineAt(`${engine}.old`, 'v0.40.0')
    engineAt(`${engine}.next`, ENGINE_TAG)
    assert.equal(installPlan(home), 'ready')
    assert.equal(engineVersion(`${engine}.old`), 'v0.40.0', 'a de antes continua guardada, para o caso de a nova não ligar')
    // A nova não chegou a ficar pronta: a de antes volta e segue funcionando enquanto a outra é preparada.
    renameSync(engine, `${engine}.next`)
    rmSync(path.join(`${engine}.next`, '.frames-installed'))
    assert.equal(installPlan(home), 'upgrade')
    assert.equal(engineVersion(engine), 'v0.40.0')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('a troca que não consegue pôr a nova no lugar devolve a que funcionava', { skip: process.platform !== 'win32' && 'só o Windows segura a pasta de um arquivo aberto' }, () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-busy-'))
  const engine = path.join(home, 'engine')
  engineAt(engine, 'v0.40.0')
  engineAt(`${engine}.next`, ENGINE_TAG)
  const held = openSync(path.join(`${engine}.next`, 'main.py'), 'r')
  try {
    assert.throws(() => activateStaged(home))
    assert.equal(engineVersion(engine), 'v0.40.0')
  } finally {
    closeSync(held)
    rmSync(home, { recursive: true, force: true })
  }
})

test('troca parada no meio com a pasta presa: a de antes volta e serve, e depois de solta a nova entra sem baixar', { skip: process.platform !== 'win32' && 'só o Windows segura a pasta de um arquivo aberto' }, async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-held-'))
  const engine = path.join(home, 'engine')
  engineAt(`${engine}.old`, 'v0.40.0')
  engineAt(`${engine}.next`, ENGINE_TAG)
  const held = openSync(path.join(`${engine}.next`, 'main.py'), 'r')
  /** @type {string[]} */
  const lines = []
  const log = (/** @type {string} */ l) => void lines.push(l)
  try {
    assert.equal(installPlan(home), 'upgrade', 'a de antes volta e serve enquanto a nova está presa')
    assert.equal(engineVersion(engine), 'v0.40.0')
    await install({ home, log })
    assert.equal(engineVersion(engine), 'v0.40.0')
    assert.match(lines.join(), /staying on v0\.40\.0/)
  } finally {
    closeSync(held)
  }
  // Solta: a nova já pronta entra, sem baixar nada (o único aviso é o do fim).
  lines.length = 0
  await install({ home, log })
  assert.equal(installPlan(home), 'ready')
  assert.deepEqual(lines, [`ComfyUI ${ENGINE_TAG} installed in ${home}`])
  rmSync(home, { recursive: true, force: true })
})

test('Python do motor que sumiu: a instalação se refaz, e ligar sem ele falha na hora, não em 5 minutos', async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-nopy-'))
  const engine = path.join(home, 'engine')
  try {
    engineAt(engine, ENGINE_TAG)
    assert.equal(installPlan(home), 'ready')
    rmSync(pythonOf(engine))
    assert.equal(installPlan(home), 'resume')
    await assert.rejects(startEngine({ home, log: () => {} }), /ENOENT/)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('git clone cortado: o que sobrou sai sozinho e o código novo só aparece inteiro; pasta que não é um clone fica', async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-half-'))
  const { engine } = enginePaths(home)
  const { repo, commit, tag } = ENGINES.comfy
  const from = path.join(home, 'origem')
  const git = (...args) => execFileSync('git', ['-C', from, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { encoding: 'utf8', stdio: 'pipe' }).trim()
  try {
    mkdirSync(from)
    git('init', '-q')
    writeFileSync(path.join(from, 'main.py'), '')
    git('add', '.')
    git('commit', '-qm', 'um')
    git('tag', tag)
    Object.assign(ENGINES.comfy, { repo: pathToFileURL(from).href, commit: git('rev-parse', 'HEAD') })
    for (const left of [['.git/HEAD'], ['.git/index.lock', 'main.py', 'comfyui_version.py'], ['.git/HEAD', 'main.py']]) {
      for (const f of left) {
        mkdirSync(path.dirname(path.join(engine, f)), { recursive: true })
        writeFileSync(path.join(engine, f), f.endsWith('version.py') ? `__version__ = "${tag.slice(1)}"` : 'resto')
      }
      // O código de mentira não tem versão: chegar a esta mensagem é ter baixado de novo.
      await assert.rejects(install({ home, log: () => {} }), /The downloaded code is version ,/)
      assert.equal(readFileSync(path.join(engine, 'main.py'), 'utf8'), '', left.join())
      rmSync(engine, { recursive: true })
    }
    Object.assign(ENGINES.comfy, { repo: pathToFileURL(path.join(home, 'nada')).href })
    await assert.rejects(fetchEngine(home, engine, () => {}))
    assert.equal(existsSync(engine), false)
    mkdirSync(engine)
    writeFileSync(path.join(engine, 'meu.txt'), 'da pessoa')
    await assert.rejects(install({ home, log: () => {} }), /exists but is incomplete/)
    assert.equal(existsSync(path.join(engine, 'meu.txt')), true)
  } finally {
    Object.assign(ENGINES.comfy, { repo, commit })
    rmSync(home, { recursive: true, force: true })
  }
})

test('Windows reinstalado: o motor cujo Python de base sumiu é instalado de novo, em vez de passar por pronto', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-base-'))
  const engine = path.join(home, 'engine')
  const cfg = path.join(engine, '.venv', 'pyvenv.cfg')
  try {
    engineAt(engine, ENGINE_TAG)
    writeFileSync(cfg, `home = ${home}\nversion_info = 3.13.5\n`)
    assert.equal(installPlan(home), 'ready')
    writeFileSync(cfg, `home = ${path.join(home, 'uv', 'python')}\r\nversion_info = 3.13.5\r\n`)
    assert.equal(installPlan(home), 'resume')
    // A versão segurada também não serve sem ele: a nova é tentada de novo.
    engineAt(engine, 'v0.40.0')
    writeFileSync(`${engine}.failed-version`, ENGINE_TAG)
    assert.equal(installPlan(home), 'upgrade')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('o motor que já ligou aqui não é trocado pelo de antes quando uma vez não liga', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-started-'))
  const engine = path.join(home, 'engine')
  try {
    engineAt(engine, ENGINE_TAG)
    engineAt(`${engine}.old`, 'v0.40.0')
    markStarted(home)
    assert.equal(rollbackEngine(home), false)
    assert.deepEqual([engineVersion(engine), hasStarted(home)], [ENGINE_TAG, true])
    // A marca é da versão: a próxima ainda não ligou.
    writeFileSync(path.join(engine, '.frames-started'), `v0.40.0 ${os.hostname()}`)
    assert.equal(hasStarted(home), false)
    // E deste PC: a pasta de dados levada a outro não prova que o motor liga lá.
    writeFileSync(path.join(engine, '.frames-started'), `${ENGINE_TAG} outro-pc`)
    assert.equal(rollbackEngine(home), true)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('a versão nova já pronta, mas sem o Python de base (Windows reinstalado), não entra no lugar da que funciona', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-nopy-'))
  const engine = path.join(home, 'engine')
  try {
    engineAt(`${engine}.old`, 'v0.40.0')
    engineAt(`${engine}.next`, ENGINE_TAG)
    writeFileSync(path.join(`${engine}.next`, '.venv', 'pyvenv.cfg'), `home = ${path.join(home, 'sumiu')}\n`)
    installPlan(home) // termina a troca parada no meio
    assert.equal(engineVersion(engine), 'v0.40.0')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('trocar de versão sem internet deixa o motor de antes, e tenta de novo na próxima abertura', async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-offline-'))
  const engine = path.join(home, 'engine')
  const git = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'url.https://127.0.0.1:9/.insteadOf', GIT_CONFIG_VALUE_0: 'https://github.com/' } // o git de verdade, com o GitHub num endereço que não responde
  Object.assign(process.env, git)
  try {
    engineAt(engine, 'v0.40.0')
    /** @type {string[]} */
    const lines = []
    await install({ home, log: l => lines.push(l) })
    assert.deepEqual([engineVersion(engine), installPlan(home), existsSync(`${engine}.next`)], ['v0.40.0', 'upgrade', false])
    assert.match(lines.at(-1) ?? '', /staying on v0\.40\.0 for now/)
    // Do zero não há para onde voltar: o erro chega à tela.
    rmSync(engine, { recursive: true })
    await assert.rejects(install({ home, log: () => {} }))
  } finally {
    for (const k of Object.keys(git)) delete process.env[k]
    rmSync(home, { recursive: true, force: true })
  }
})

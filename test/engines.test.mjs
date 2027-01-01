// Frames Engine (docs/frames-engine.md): o app aceita os dois motores (fase 3) e, sem a chave FRAMES_ENGINE, escolhe
// sozinho, com o ComfyUI de reserva para quem veio de antes da troca (fase 5).
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { noteLibraries, librariesStale } from '../src/engine/extensions.mjs'
import { activateStaged, autoEngine, cloneEngine, comfyUsable, ENGINE_TAG, engineForced, engineId, engineKind, engineLabel, ENGINES, enginePackage, enginePaths, engineVersion, installPlan, isInstalled, markSwitchFailed, NEED_GB, needsAside, rollbackEngine, switchBack, switchFailed } from '../src/engine/install.mjs'

/** Disco com espaço de sobra (a troca não depende do disco de quem roda o teste). */
const PLENTY = 1000 * 2 ** 30

const PY = process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'

/** Roda fn com a chave FRAMES_ENGINE neste valor (undefined: sem a chave) e volta a como estava. */
function withKey(value, fn) {
  const before = process.env.FRAMES_ENGINE
  if (value === undefined) delete process.env.FRAMES_ENGINE
  else process.env.FRAMES_ENGINE = value
  try {
    return fn()
  } finally {
    if (before === undefined) delete process.env.FRAMES_ENGINE
    else process.env.FRAMES_ENGINE = before
  }
}

/** Código falso de motor: o Frames Engine traz os dois arquivos de versão (o da base e o dele). */
function codeAt(dir, kind, version, marker = version) {
  mkdirSync(path.join(dir, '.venv', path.dirname(PY)), { recursive: true })
  writeFileSync(path.join(dir, '.venv', PY), '')
  writeFileSync(path.join(dir, 'main.py'), '')
  if (kind === 'comfy') writeFileSync(path.join(dir, 'comfyui_version.py'), `__version__ = "${version.slice(1)}"\n`)
  else {
    writeFileSync(path.join(dir, 'comfyui_version.py'), '__version__ = "0.48.0"\n')
    writeFileSync(path.join(dir, 'frames_engine_version.py'), `__version__ = "${version.slice(1)}"\n`)
  }
  if (marker) writeFileSync(path.join(dir, '.frames-installed'), marker)
}

const tempHome = () => mkdtempSync(path.join(os.tmpdir(), 'frames-engines-'))

test('a chave: "comfy" é o ComfyUI, "frames" é o Frames Engine, qualquer outra coisa para; sem ela, o disco decide', () => {
  const home = tempHome()
  try {
    codeAt(enginePaths(home, 'comfy').engine, 'comfy', 'v0.48.0')
    assert.equal(engineKind({ FRAMES_ENGINE: 'comfy' }, home), 'comfy')
    assert.equal(engineKind({ FRAMES_ENGINE: 'frames' }, home), 'frames', 'a chave manda mesmo com o ComfyUI de reserva ali')
    for (const wrong of ['Frames', 'FRAMES', ' frames', 'frames ', 'framez', 'frames-engine', '1', 'true', 'auto'])
      assert.throws(() => engineKind({ FRAMES_ENGINE: wrong }, home), /FRAMES_ENGINE must be/, `"${wrong}" não pode cair num motor calado`)
    assert.equal(engineKind({}, home), 'comfy', 'sem a chave: ComfyUI de reserva, o Frames Engine ainda não está aqui')
    assert.equal(engineKind({ FRAMES_ENGINE: '' }, home), 'comfy', 'chave vazia é sem a chave')
    assert.equal(withKey('frames', () => engineKind(process.env, home)), 'frames', 'o padrão lê a chave do processo')
    assert.equal(engineForced({ FRAMES_ENGINE: 'comfy' }), true)
    assert.equal(engineForced({ FRAMES_ENGINE: '' }), false)
    assert.equal(engineForced({}), false)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('a troca (fase 5): PC novo vai direto ao Frames Engine; quem veio do ComfyUI fica nele até o Frames Engine estar pronto ao lado', () => {
  const at = (/** @type {(home: string) => void} */ setup) => {
    const home = tempHome()
    try {
      setup(home)
      return { kind: autoEngine(home), aside: needsAside(home, PLENTY) }
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  }
  const comfy = (home, version = 'v0.48.0', marker = version) => codeAt(enginePaths(home, 'comfy').engine, 'comfy', version, marker)
  const frames = (home, version = ENGINES.frames.tag, marker = version) => codeAt(enginePaths(home, 'frames').engine, 'frames', version, marker)
  const F = ENGINES.frames.tag

  assert.deepEqual(at(() => {}), { kind: 'frames', aside: true }, 'PC novo: instala o Frames Engine pela tela de instalação (o boot instala o motor escolhido)')
  assert.deepEqual(at(h => comfy(h)), { kind: 'comfy', aside: true }, 'atualização de antes da troca: ComfyUI agora, Frames Engine ao lado')
  assert.deepEqual(at(h => comfy(h, 'v0.40.0')), { kind: 'comfy', aside: true }, 'ComfyUI de outra versão também serve de reserva (não é atualizado)')
  assert.deepEqual(at(h => (comfy(h), frames(h))), { kind: 'frames', aside: false }, 'Frames Engine pronto: liga nele')
  assert.deepEqual(at(h => (comfy(h), frames(h, F, null))), { kind: 'comfy', aside: true }, 'Frames Engine pela metade (sem o marcador): continua ao lado')
  assert.deepEqual(at(h => (comfy(h, 'v0.48.0', null), frames(h, F, null))), { kind: 'frames', aside: true }, 'ComfyUI pela metade não é reserva: termina o Frames Engine na tela')
  const home = tempHome()
  try {
    comfy(home)
    assert.equal(needsAside(home, (NEED_GB - 1) * 2 ** 30), false, 'disco com menos de NEED_GB livres: não instala ao lado (encheria o disco); fica no ComfyUI')
    assert.equal(needsAside(home, NEED_GB * 2 ** 30), true, 'com NEED_GB livres instala')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
  assert.deepEqual(at(h => comfy(h, 'v0.48.0', 'v0.47.0')), { kind: 'frames', aside: true }, 'marcador de outra versão: o ComfyUI não está completo')

  // Frames Engine que não ligou na troca: ComfyUI até sair outra versão.
  assert.deepEqual(at(h => (comfy(h), frames(h), markSwitchFailed(h))), { kind: 'comfy', aside: false }, 'falhou nesta versão: ComfyUI, sem reinstalar ao lado')
  assert.deepEqual(
    at(h => (comfy(h), frames(h, 'v1.0.0'), writeFileSync(`${enginePaths(h, 'frames').engine}.switch-failed`, 'v1.0.0'))),
    { kind: 'frames', aside: true },
    'falhou na troca numa versão anterior: a nova é tentada (o boot atualiza; se não ligar, volta ao ComfyUI)',
  )
  assert.deepEqual(
    at(h => (comfy(h), frames(h, F, null), writeFileSync(`${enginePaths(h, 'frames').engine}.switch-failed`, 'v1.0.0'))),
    { kind: 'comfy', aside: true },
    'a versão nova pela metade ao lado continua ao lado',
  )
  assert.deepEqual(
    at(h => (comfy(h), frames(h, 'v1.0.0'), writeFileSync(`${enginePaths(h, 'frames').engine}.failed-version`, F), markSwitchFailed(h))),
    { kind: 'comfy', aside: false },
    'a anterior que ficou (held) também não ligou: ComfyUI, sem reabrir em volta',
  )
  assert.deepEqual(at(h => (frames(h), markSwitchFailed(h))), { kind: 'frames', aside: false }, 'sem ComfyUI para voltar: segue no Frames Engine (o erro aparece)')

  assert.deepEqual(
    at(h => (comfy(h), writeFileSync(path.join(enginePaths(h, 'comfy').engine, '.venv', 'pyvenv.cfg'), 'home = C:\\sumiu\\python\n'))),
    { kind: 'frames', aside: true },
    'Windows reinstalado, o Python do ComfyUI não está mais lá: ele não é consertado, então instala o Frames Engine',
  )

  // Atualização do próprio Frames Engine: o caminho de sempre (held) continua valendo.
  assert.deepEqual(
    at(h => (comfy(h), frames(h, 'v1.0.0'), writeFileSync(`${enginePaths(h, 'frames').engine}.failed-version`, F))),
    { kind: 'frames', aside: false },
    'versão nova do Frames Engine que não ligou: fica na anterior dele (held), não volta ao ComfyUI',
  )
  assert.deepEqual(at(h => (comfy(h), frames(h, 'v1.0.0'))), { kind: 'frames', aside: true }, 'Frames Engine anterior pronto: liga nele e o boot atualiza (como sempre)')
})

test('a escolha sem a chave é uma por processo: o Frames Engine terminar ao lado não troca o motor no meio', () => {
  const home = tempHome()
  try {
    codeAt(enginePaths(home, 'comfy').engine, 'comfy', 'v0.48.0')
    assert.equal(engineKind({}, home), 'comfy')
    codeAt(enginePaths(home, 'frames').engine, 'frames', ENGINES.frames.tag)
    assert.equal(autoEngine(home), 'frames', 'a próxima abertura liga no Frames Engine')
    assert.equal(engineKind({}, home), 'comfy', 'esta abertura continua no ComfyUI')
    assert.equal(switchFailed(home), false)
    markSwitchFailed(home)
    assert.equal(switchFailed(home), true)
    assert.equal(comfyUsable(home), true)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('sem a chave, as pastas e o plano seguem a pasta que recebem, não a pasta padrão do PC', () => {
  const home = tempHome()
  try {
    codeAt(enginePaths(home, 'comfy').engine, 'comfy', 'v0.48.0')
    withKey(undefined, () => {
      assert.equal(engineKind(process.env, home), 'comfy', 'só o ComfyUI aqui: reserva')
      assert.equal(enginePaths(home).kind, 'comfy', 'enginePaths(home) usa o motor desta pasta')
      assert.equal(installPlan(home), 'ready', 'o plano é o do ComfyUI desta pasta, pronto')
      assert.equal(isInstalled(home), true)
    })
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('o ComfyUI continua exatamente como antes (mesma versão, endereços e pasta)', () => {
  assert.equal(ENGINE_TAG, 'v0.48.0')
  assert.deepEqual(
    { tag: ENGINES.comfy.tag, commit: ENGINES.comfy.commit, repo: ENGINES.comfy.repo, dir: ENGINES.comfy.dir, extensions: ENGINES.comfy.extensions },
    { tag: 'v0.48.0', commit: '96489a738aa2b10cf8505d63348543d5d9e0595a', repo: 'https://github.com/Comfy-Org/ComfyUI.git', dir: 'engine', extensions: 'extensions' },
  )
  assert.equal(engineId('comfy'), 'v0.48.0', 'o histórico guarda a mesma versão de sempre')
})

test('o Frames Engine: repositório, pacote do commit fixado, pasta e pasta de extensões próprias', () => {
  const f = ENGINES.frames
  assert.equal(f.repo, 'https://github.com/joshsegatt/frames-engine.git')
  assert.match(f.commit, /^[0-9a-f]{40}$/)
  assert.equal(enginePackage(f, 'win32'), `https://github.com/joshsegatt/frames-engine/archive/${f.commit}.zip`, 'o pacote é o do commit: uma tag movida não muda o que se baixa')
  assert.equal(enginePackage(f, 'linux'), `https://github.com/joshsegatt/frames-engine/archive/${f.commit}.tar.gz`)
  assert.match(f.tag, /^v\d+\.\d+\.\d+$/)
  assert.notEqual(f.dir, ENGINES.comfy.dir)
  assert.notEqual(f.extensions, ENGINES.comfy.extensions)
  assert.equal(engineId('frames'), `frames-${f.tag}`)
})

test('git clone do motor: só vale o commit fixado; com a tag movida, a pasta clonada some', async () => {
  const base = mkdtempSync(path.join(os.tmpdir(), 'frames-clone-'))
  try {
    const from = path.join(base, 'origem')
    const to = path.join(base, 'engine')
    const git = (/** @type {string[]} */ ...args) => execFileSync('git', ['-C', from, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { encoding: 'utf8', stdio: 'pipe' }).trim()
    mkdirSync(from)
    git('init', '-q')
    writeFileSync(path.join(from, 'main.py'), 'print(1)')
    git('add', '.')
    git('commit', '-qm', 'um')
    git('tag', '-a', 'v1', '-m', 'v1') // anotada, como as do Frames Engine: a tag tem um número próprio, e o que vale é o do commit
    const source = { tag: 'v1', commit: git('rev-parse', 'HEAD'), repo: pathToFileURL(from).href }
    assert.equal(await cloneEngine(source, to, () => {}), true)
    assert.equal(existsSync(path.join(to, 'main.py')), true)
    rmSync(to, { recursive: true, force: true })

    writeFileSync(path.join(from, 'main.py'), 'print("outro")')
    git('commit', '-qam', 'dois')
    git('tag', '-f', 'v1')
    /** @type {string[]} */
    const lines = []
    assert.equal(await cloneEngine(source, to, l => lines.push(l)), false)
    assert.equal(existsSync(to), false, 'o código que não é o fixado não fica no disco')
    assert.match(lines.at(-1) ?? '', /downloading that commit instead/)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test('pastas: cada motor na sua, os dados são os mesmos', () => {
  const home = path.join(os.tmpdir(), 'casa')
  const comfy = enginePaths(home, 'comfy')
  const frames = enginePaths(home, 'frames')
  assert.equal(comfy.engine, path.join(home, 'engine'))
  assert.equal(frames.engine, path.join(home, 'engine-frames'))
  assert.equal(frames.python, path.join(home, 'engine-frames', '.venv', PY))
  assert.equal(frames.data, comfy.data, 'modelos, histórico e ajustes são os mesmos')
  assert.equal(comfy.extensions, path.join(home, 'data', 'extensions'))
  assert.equal(frames.extensions, path.join(home, 'data', 'extensions-frames'))
  assert.equal(withKey('frames', () => enginePaths(home).engine), frames.engine, 'sem dizer o motor, vale a chave')
  assert.equal(withKey('comfy', () => enginePaths(home).engine), comfy.engine)
})

test('versão: o Frames Engine pela versão dele, não pela da base que ele também traz', () => {
  const home = tempHome()
  try {
    const dir = path.join(home, 'engine-frames')
    codeAt(dir, 'frames', 'v1.0.0')
    assert.equal(engineVersion(dir, 'frames'), 'v1.0.0')
    assert.equal(engineVersion(dir, 'comfy'), 'v0.48.0', 'o arquivo da base continua lá')
    const comfyOnly = path.join(home, 'engine')
    codeAt(comfyOnly, 'comfy', 'v0.48.0')
    assert.equal(engineVersion(comfyOnly, 'frames'), null, 'ComfyUI puro não passa por Frames Engine')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('instalação: o plano de um motor não depende do outro', () => {
  const home = tempHome()
  try {
    codeAt(path.join(home, 'engine'), 'comfy', ENGINES.comfy.tag)
    assert.equal(installPlan(home, 'comfy'), 'ready')
    assert.equal(installPlan(home, 'frames'), 'fresh', 'o ComfyUI instalado não conta como Frames Engine')
    codeAt(path.join(home, 'engine-frames'), 'frames', ENGINES.frames.tag, null)
    assert.equal(installPlan(home, 'frames'), 'resume', 'código certo, instalação não terminou')
    writeFileSync(path.join(home, 'engine-frames', '.frames-installed'), ENGINES.frames.tag)
    assert.equal(installPlan(home, 'frames'), 'ready')
    assert.ok(isInstalled(home, 'frames') && isInstalled(home, 'comfy'))
    // O marcador do ComfyUI dentro da pasta do Frames Engine não serve.
    writeFileSync(path.join(home, 'engine-frames', '.frames-installed'), ENGINES.comfy.tag)
    assert.equal(isInstalled(home, 'frames'), false)
    writeFileSync(path.join(home, 'engine-frames', '.frames-installed'), ENGINES.frames.tag)
    // Frames Engine de versão antiga: troca de versão, sem mexer no ComfyUI.
    codeAt(path.join(home, 'engine-frames'), 'frames', 'v0.9.0')
    assert.equal(installPlan(home, 'frames'), 'upgrade')
    assert.equal(installPlan(home, 'comfy'), 'ready')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('trocar e voltar versão do Frames Engine acontece em engine-frames e não toca no ComfyUI', () => {
  const home = tempHome()
  try {
    codeAt(path.join(home, 'engine'), 'comfy', ENGINES.comfy.tag)
    codeAt(path.join(home, 'engine-frames'), 'frames', 'v0.9.0')
    codeAt(path.join(home, 'engine-frames.next'), 'frames', ENGINES.frames.tag)
    activateStaged(home, 'frames')
    assert.equal(engineVersion(path.join(home, 'engine-frames'), 'frames'), ENGINES.frames.tag)
    assert.equal(engineVersion(path.join(home, 'engine-frames.old'), 'frames'), 'v0.9.0')
    assert.equal(rollbackEngine(home, 'frames'), true)
    assert.equal(engineVersion(path.join(home, 'engine-frames'), 'frames'), 'v0.9.0')
    assert.equal(readFileSync(path.join(home, 'engine-frames.failed-version'), 'utf8'), ENGINES.frames.tag)
    assert.equal(installPlan(home, 'frames'), 'held')
    assert.equal(installPlan(home, 'comfy'), 'ready', 'o ComfyUI segue intacto')
    assert.equal(rollbackEngine(home, 'comfy'), false, 'o ComfyUI não tem para onde voltar')
    // A versão do ComfyUI no lugar errado não ativa o Frames Engine.
    codeAt(path.join(home, 'engine-frames.next'), 'comfy', 'v0.48.0')
    assert.throws(() => activateStaged(home, 'frames'), /not ready/)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

/** Casa com os dois motores instalados e as extensões dadas (nome: pasta existe?). */
function homeWithExtensions(installed) {
  const home = tempHome()
  codeAt(path.join(home, 'engine'), 'comfy', ENGINES.comfy.tag)
  codeAt(path.join(home, 'engine-frames'), 'frames', ENGINES.frames.tag)
  setInstalled(home, installed)
  return home
}

function setInstalled(home, installed) {
  const data = path.join(home, 'data')
  mkdirSync(path.join(data, 'custom_nodes'), { recursive: true })
  for (const id of installed) mkdirSync(path.join(data, 'custom_nodes', id), { recursive: true })
  writeFileSync(path.join(data, 'frames-extensions.json'), JSON.stringify({ installed: Object.fromEntries(installed.map(id => [id, { commit: 'c', enabled: true }])), last: null }))
}

/** A foto das bibliotecas de um motor como a instalação ou a volta delas deixa. */
function photo(home, kind, libs, tag = kind === 'comfy' ? ENGINES.comfy.tag : ENGINES.frames.tag) {
  const work = enginePaths(home, kind).extensions
  mkdirSync(work, { recursive: true })
  writeFileSync(path.join(work, 'base.txt'), 'torch==2\n')
  writeFileSync(path.join(work, 'base.tag'), tag)
  if (libs) writeFileSync(path.join(work, 'base.libs'), [...libs].sort().join('\n'))
}

const stale = (home, kind) => withKey(kind, () => librariesStale(home))

test('extensões: a primeira vez no Frames Engine instala as bibliotecas delas no Python dele', () => {
  const home = homeWithExtensions(['Boa'])
  try {
    photo(home, 'comfy', ['Boa'])
    assert.equal(stale(home, 'comfy'), false)
    assert.equal(stale(home, 'frames'), true, 'sem foto, o Python do Frames Engine nunca recebeu as bibliotecas da extensão')
    photo(home, 'frames', ['Boa'])
    assert.equal(stale(home, 'frames'), false, 'depois da volta, nada a refazer')
    assert.equal(stale(home, 'comfy'), false, 'a foto do Frames Engine não estraga a do ComfyUI')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('extensões: sem nenhuma instalada, o Frames Engine sem foto não tem o que refazer', () => {
  const home = homeWithExtensions([])
  try {
    assert.equal(stale(home, 'frames'), false)
    setInstalled(home, ['Sumiu'])
    rmSync(path.join(home, 'data', 'custom_nodes', 'Sumiu'), { recursive: true })
    assert.equal(stale(home, 'frames'), false, 'instalada no estado mas sem a pasta não conta')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('extensões: instalar ou remover num motor faz o outro acertar ao ligar', () => {
  const home = homeWithExtensions(['Boa'])
  try {
    photo(home, 'comfy', ['Boa'])
    photo(home, 'frames', ['Boa'])
    // Instalada no ComfyUI: o Python do Frames Engine não tem as bibliotecas dela.
    setInstalled(home, ['Boa', 'Nova'])
    photo(home, 'comfy', ['Boa', 'Nova'])
    assert.equal(stale(home, 'comfy'), false)
    assert.equal(stale(home, 'frames'), true, 'a extensão nova não carregaria no Frames Engine')
    photo(home, 'frames', ['Boa', 'Nova'])
    assert.equal(stale(home, 'frames'), false)
    // Removida no Frames Engine: o Python do ComfyUI ainda tem as bibliotecas dela.
    setInstalled(home, ['Nova'])
    rmSync(path.join(home, 'data', 'custom_nodes', 'Boa'), { recursive: true })
    photo(home, 'frames', ['Nova'])
    assert.equal(stale(home, 'comfy'), true, 'remover tem de voltar as bibliotecas também no outro motor')
    // Removidas todas: ainda há o que limpar no outro.
    setInstalled(home, [])
    rmSync(path.join(home, 'data', 'custom_nodes', 'Nova'), { recursive: true })
    photo(home, 'frames', [])
    assert.equal(stale(home, 'frames'), false)
    assert.equal(stale(home, 'comfy'), true, 'a última removida no outro motor também conta')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('extensões: a foto de antes desta versão do app (sem base.libs) não pede nada e ganha o registro na abertura', () => {
  const home = homeWithExtensions(['Boa'])
  try {
    photo(home, 'comfy', null)
    assert.equal(stale(home, 'comfy'), false, 'as bibliotecas acompanhavam as instaladas')
    withKey('comfy', () => noteLibraries(home))
    assert.equal(readFileSync(path.join(enginePaths(home, 'comfy').extensions, 'base.libs'), 'utf8'), 'Boa')
    setInstalled(home, ['Boa', 'Nova'])
    assert.equal(stale(home, 'comfy'), true, 'com o registro, a troca de motor é vista')
    // noteLibraries nunca reescreve um registro que existe (só a instalação, a remoção e a volta escrevem).
    withKey('comfy', () => noteLibraries(home))
    assert.equal(readFileSync(path.join(enginePaths(home, 'comfy').extensions, 'base.libs'), 'utf8'), 'Boa')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('extensões: as regras de antes continuam (versão do motor trocada, volta pela metade, sem Python)', () => {
  const home = homeWithExtensions(['Boa'])
  try {
    photo(home, 'frames', ['Boa'], 'v0.9.0')
    assert.equal(stale(home, 'frames'), true, 'foto de outra versão do Frames Engine')
    photo(home, 'frames', ['Boa'], 'pending')
    assert.equal(stale(home, 'frames'), true, 'a volta ficou pela metade')
    rmSync(path.join(home, 'engine-frames', '.venv'), { recursive: true })
    assert.equal(stale(home, 'frames'), false, 'sem o Python do motor não há onde instalar')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('a volta ao ComfyUI só vale na troca, antes de o Frames Engine ligar neste processo', () => {
  const home = tempHome()
  try {
    codeAt(enginePaths(home, 'comfy').engine, 'comfy', 'v0.48.0')
    codeAt(enginePaths(home, 'frames').engine, 'frames', ENGINES.frames.tag)
    assert.equal(switchBack(home, false, {}), true, 'não ligou na troca: volta ao ComfyUI')
    assert.equal(switchBack(home, true, {}), false, 'já ligou neste processo: falha ao religar (dormiu, caiu, trocou o modo) não reabre o app')
    assert.equal(switchBack(home, false, { FRAMES_ENGINE: 'frames' }), false, 'motor escolhido pela chave: sem troca automática')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
  const alone = tempHome()
  try {
    codeAt(enginePaths(alone, 'frames').engine, 'frames', ENGINES.frames.tag)
    assert.equal(switchBack(alone, false, {}), false, 'sem ComfyUI para onde voltar: o erro aparece na tela')
  } finally {
    rmSync(alone, { recursive: true, force: true })
  }
})

test('o motor no histórico e no diagnóstico é o que está no disco: a versão pedida pode não ter ligado', () => {
  const f = ENGINES.frames
  assert.equal(engineId('frames', 'v0.1.0'), 'frames-v0.1.0', 'voltou à de antes: o histórico diz a que rodou')
  assert.equal(engineId('comfy', 'v0.47.0'), 'v0.47.0')
  assert.equal(engineLabel('frames', f.tag), `frames-${f.tag}`)
  assert.equal(engineLabel('frames', 'v0.1.0'), `frames-v0.1.0 (wanted ${f.tag})`)
  assert.equal(engineLabel('comfy', 'v0.47.0'), 'v0.47.0 (wanted v0.48.0)', 'o ComfyUI de reserva não é atualizado')
  assert.equal(engineLabel('frames', null), `frames-${f.tag} (not installed)`)
})

// A pasta de dados (framesHome/pickHome): a Frames que já existe ganha do disco com mais espaço, senão uma atualização
// (ou a instalação do motor ao lado ocupando o disco) faria o app abrir numa pasta vazia, sem histórico nem motor.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { chooseHome, closeHome, dataHome, folderProblems } from '../src/engine/datahome.mjs'
import { pickHome } from '../src/engine/install.mjs'

const GB = 2 ** 30
const C = { root: 'C:\\', free: 50 * GB }
const D = { root: 'D:\\', free: 400 * GB }
const E = { root: 'E:\\', free: 900 * GB }
/** Disco falso: só estes arquivos e pastas existem. @param {string[][]} parts */
const disk = (...parts) => {
  const files = new Set(parts.map(p => path.join(...p)))
  return (/** @type {string} */ file) => files.has(file)
}
const home = (/** @type {{ root: string }} */ d) => path.join(d.root, 'Frames')

test('PC novo: Frames no disco com mais espaço', () => {
  assert.equal(pickHome([C, D, E], disk()), home(E))
  assert.equal(pickHome([C], disk()), home(C))
  assert.equal(pickHome([], disk()), home(C), 'sem disco nenhum lido: C:')
})

test('a Frames que já existe ganha de um disco com mais espaço', () => {
  assert.equal(pickHome([C, D, E], disk([D.root, 'Frames', 'data', 'frames-history.json'])), home(D), 'histórico em D:, E: com mais espaço')
  assert.equal(pickHome([C, D, E], disk([C.root, 'Frames', 'engine'])), home(C), 'só o ComfyUI em C:')
  assert.equal(pickHome([C, D, E], disk([C.root, 'Frames', 'engine-frames'])), home(C), 'só o Frames Engine em C:')
  assert.equal(pickHome([C, D, E], disk([C.root, 'Frames', 'data'])), home(C), 'só os dados em C:')
})

test('duas Frames: a com histórico; no empate, o disco com mais espaço', () => {
  assert.equal(pickHome([C, D, E], disk([C.root, 'Frames', 'data', 'frames-history.json'], [E.root, 'Frames', 'engine'])), home(C), 'histórico vale mais que motor')
  assert.equal(pickHome([C, D, E], disk([C.root, 'Frames', 'engine'], [D.root, 'Frames', 'engine'])), home(D))
})

test('pasta Frames vazia ou com outro nome não conta', () => {
  assert.equal(pickHome([C, D, E], disk([C.root, 'Frames'], [C.root, 'Frames-switch', 'data'])), home(E))
})

const drive = (/** @type {{ root: string, free: number }} */ d, fixed = true) => ({ ...d, fixed })
const history = (/** @type {{ root: string }} */ d, name = 'Frames') => [d.root, name, 'data', 'frames-history.json']

test('um pendrive com uma Frames não vira a casa do app, nem num PC novo nem no de quem já usa', () => {
  const now = () => [drive(C), drive(E, false)]
  const first = chooseHome('', now, { user: 'Ana', exists: disk(history(E), [E.root, 'Frames', 'data']) })
  assert.deepEqual(first, { home: home(C), lockedOut: '', removable: home(E), missing: '', found: '', fresh: '', note: false })
  assert.deepEqual(folderProblems({ ...first, connected: true }).map(p => p.kind), ['folder'], 'a pessoa fica sabendo da pasta que ficou de fora')
  const used = chooseHome('', now, { user: 'Ana', exists: disk(history(C), history(E), [E.root, 'Frames', 'data']) })
  assert.equal(used.home, home(C))
})

test('a pasta anotada vale sem procurar; com o disco desligado, continua sendo ela; sumida com a letra no lugar, outra serve sem esquecer esta', () => {
  const never = () => assert.fail('não era para procurar')
  assert.equal(chooseHome(home(D), never, { user: 'Ana', exists: disk([D.root, 'Frames']) }).home, home(D))
  const gone = chooseHome(home(D), () => [drive(C)], { user: 'Ana', exists: disk() })
  assert.equal(gone.home, home(D), 'sem o disco, uma pasta vazia noutro lugar faria o histórico sumir')
  assert.deepEqual(folderProblems({ ...gone, connected: false }).map(p => p.kind), ['drive'])
  // O disco voltou com outra letra, e a de antes não é de ninguém: continua sendo a anotada, e a outra é oferecida.
  const letter = chooseHome(home(D), () => [drive(C), drive(E)], { user: 'Ana', exists: disk(history(E)) })
  assert.deepEqual([letter.home, letter.found], [home(D), home(E)])
  const [ask] = folderProblems({ ...letter, connected: false })
  assert.equal(ask.kind, 'moved')
  assert.match(ask.text, /D:.*E:/)
  // O disco externo saiu e um pendrive pegou a letra dele (ou a pessoa apagou a pasta): pergunta, e a anotação fica para quando ele voltar.
  const other = chooseHome(home(D), () => [drive(C), drive(D, false)], { user: 'Ana', exists: disk([D.root], history(C)) })
  assert.deepEqual([other.home, other.missing, other.note], [home(C), home(D), false])
  assert.match(folderProblems({ ...other, connected: true })[0].text, /D:/)
  assert.equal(chooseHome('lixo', () => [drive(C)], { user: 'Ana', exists: disk() }).home, home(C))
})

test('outro disco fixo pegou a letra: a reserva nunca é a pasta que falta, e a que já tem histórico é oferecida', () => {
  const now = () => [drive(C), drive(D)]
  const taken = chooseHome(home(D), now, { user: 'Ana', exists: disk([D.root]) })
  assert.deepEqual([taken.home, taken.missing, taken.found, taken.note], [home(C), home(D), '', false], 'D: tem mais espaço, mas criar a pasta ali faria a pergunta sumir')
  assert.equal(taken.fresh, home(C), 'começar em outro disco é em outro disco')
  // O disco voltou com outra letra, ou a pessoa moveu a pasta.
  const moved = chooseHome(home(D), () => [...now(), drive(E)], { user: 'Ana', exists: disk([D.root], history(E)) })
  assert.deepEqual([moved.home, moved.missing, moved.found], [home(E), home(D), home(E)])
  const [asks] = folderProblems({ ...moved, connected: true })
  assert.equal(asks.kind, 'moved')
  assert.match(asks.text, /D:.*E:/)
  // Um disco só: o registro desta abertura não pode criar a pasta que falta, e a pergunta continua na próxima.
  const only = chooseHome(home(C), () => [drive(C)], { user: 'Ana', exists: disk([C.root], [C.root, 'Frames-Ana', 'data']) })
  assert.deepEqual([only.home, only.missing, only.fresh, only.found], [path.join(C.root, 'Frames-Ana'), home(C), home(C), ''])
  // A que falta é a própria, ao lado da Frames de outra conta: a reserva também não pode ser ela.
  for (const drives of [[drive(C)], [drive(C), drive(E)]]) {
    const at = drives[drives.length - 1]
    const mine = path.join(at.root, 'Frames-Ana')
    const gone = chooseHome(mine, () => drives, { user: 'Ana', exists: disk([C.root], [at.root], [at.root, 'Frames']), locked: dir => dir === home(at) })
    assert.deepEqual([gone.missing, gone.home], [mine, drives.length > 1 ? home(C) : path.join(C.root, 'Frames-Ana-2')])
  }
  // A anotada era outra pasta do mesmo disco: a Frames com histórico é oferecida.
  const aside = chooseHome('C:\\Meus\\Frames', () => [drive(C)], { user: 'Ana', exists: disk([C.root], history(C)) })
  assert.deepEqual([aside.home, aside.found], [home(C), home(C)])
})

test('a Frames de outra conta do Windows: uma pasta própria, e a pergunta se ela é da pessoa', () => {
  const locked = (/** @type {string} */ dir) => dir === home(D)
  const first = chooseHome('', () => [drive(C), drive(D)], { user: 'Ana', exists: disk([D.root, 'Frames']), locked })
  assert.deepEqual(first, { home: path.join(D.root, 'Frames-Ana'), lockedOut: home(D), removable: '', missing: '', found: '', fresh: '', note: false })
  assert.deepEqual(folderProblems({ ...first, connected: true }).map(p => p.kind), ['locked'])
  // Fechou sem responder (a pasta nova já tem o registro): pergunta de novo. Instalou nela: fica anotada.
  const mine = [D.root, 'Frames-Ana']
  const again = (/** @type {string[]} */ ...more) => chooseHome('', () => [drive(C), drive(D)], { user: 'Ana', exists: disk([D.root, 'Frames'], [...mine, 'data'], ...more.map(m => [...mine, m])), locked })
  assert.deepEqual([again().lockedOut, again().note], [home(D), false])
  assert.equal(again('engine-frames').note, true)
})

test('fechar a pasta: só a pessoa, o sistema e os administradores, também no que já estava dentro; atalho não é atravessado', { skip: process.platform !== 'win32' && 'permissões do Windows' }, async () => {
  const base = mkdtempSync(path.join(os.tmpdir(), "frames-perm-d'água "))
  const dir = path.join(base, 'Frames')
  const others = path.join(base, 'fora')
  const rules = (/** @type {string} */ f) => execFileSync('icacls', [f], { encoding: 'latin1' })
  try {
    mkdirSync(path.join(dir, 'data', 'output'), { recursive: true })
    mkdirSync(others)
    // Como na raiz de um disco: qualquer conta (S-1-5-11, usuários autenticados) pode mudar o que há ali.
    execFileSync('icacls', [base, '/grant', '*S-1-5-11:(OI)(CI)M'])
    const file = path.join(dir, 'data', 'output', 'a.png')
    writeFileSync(file, 'a')
    writeFileSync(path.join(others, 'modelo'), 'm')
    symlinkSync(others, path.join(dir, 'data', 'models'), 'junction')
    const wide = rules(path.join(others, 'modelo'))
    assert.match(rules(file), /\(I\)\(M\)/)
    assert.equal(await closeHome(dir), 'closed')
    for (const f of [dir, file]) {
      assert.doesNotMatch(rules(f), /\(M\)|\(RX\)/, f)
      assert.equal(rules(f).match(/\(F\)/g)?.length, 3, f)
    }
    assert.equal(rules(path.join(others, 'modelo')), wide)
    writeFileSync(file, 'b')
    writeFileSync(path.join(dir, 'novo'), 'c')
    assert.doesNotMatch(rules(path.join(dir, 'novo')), /\(M\)/)
    assert.equal(await closeHome(dir), 'already')
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test('outro disco pega a letra com a pergunta na tela: ela continua, e o app não se instala nele', () => {
  const asks = (/** @type {boolean} */ connected, found = '') => folderProblems({ home: home(D), lockedOut: '', removable: '', found, connected, gone: home(D) })
  assert.deepEqual([asks(false).map(p => p.kind), asks(true).map(p => p.kind), asks(true, home(E)).map(p => p.kind)], [['drive'], ['drive'], ['moved']])
  assert.ok(!asks(true)[0].text.includes('is not connected.'), 'a letra está lá: o texto não diz que falta')
  assert.deepEqual(folderProblems({ home: home(D), lockedOut: '', removable: '', connected: true, gone: '' }), [])
})

test('a pasta anotada que não está lá é dita ao resto do app, e nada é criado no lugar dela', { skip: process.platform !== 'win32' }, () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-away-'))
  const before = process.env.FRAMES_HOME
  delete process.env.FRAMES_HOME
  try {
    const mine = path.join(dir, 'Frames')
    const file = path.join(dir, 'data-folder.txt')
    writeFileSync(file, mine)
    assert.equal(dataHome(file).away, true)
    assert.equal(existsSync(mine), false)
    mkdirSync(mine)
    assert.deepEqual([dataHome(file).away, dataHome(file).home], [false, mine])
  } finally {
    if (before !== undefined) process.env.FRAMES_HOME = before
    rmSync(dir, { recursive: true })
  }
})

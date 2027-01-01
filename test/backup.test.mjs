import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { makeBackup, readBackup, renameIn, restoreBackup } from '../src/engine/backup.mjs'
import { nextName } from '../src/engine/names.mjs'
import { withoutRequest } from '../src/engine/clean.mjs'

const limits = { maxChats: 20, maxMemory: 12, maxElements: 50 }
const json = (/** @type {string} */ f) => JSON.parse(readFileSync(f, 'utf8'))
/** @param {import('node:test').TestContext} t */
const place = t => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-backup-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
/** @param {string} data @param {Record<string, unknown>} files */
const fill = (data, files) => {
  for (const [f, v] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(data, f)), { recursive: true })
    writeFileSync(path.join(data, f), typeof v === 'string' ? v : JSON.stringify(v))
  }
}
const entry = (/** @type {string} */ file, /** @type {number} */ at, more = {}) => ({ file, at, prompt: file, model: 'm', ...more })
const pcA = {
  'output/Frames_00001_.png': 'imagem A1',
  'output/Frames_00002_.png': 'igual nos dois',
  'output/solto.png': 'fora do histórico',
  'output/nota.txt': 'não é imagem',
  'input/foto.png': 'foto A',
  'frames-history.json': [entry('Frames_00002_.png', 20, { startImage: 'foto.png', parent: 'Frames_00001_.png' }), entry('Frames_00001_.png', 10, { saved: 'Q:\\outro\\pc.png' })],
  'frames-agent.json': { memory: ['posts em 4:5'], chats: [{ id: 'c1', title: 'A', at: 5, turns: [{ src: 'frames://output/Frames_00001_.png' }] }] },
  'frames-settings.json': { lang: 'pt-BR', enhance: true, mcp: true, library: 'Q:\\x', gpu: 'RTX', memory: 'max' },
  'carousels/k1.json': { id: 'k1', slides: [{ file: 'Frames_00001_.png' }] },
  'carousels/quebrado.json': '{',
}

test('backup e volta num PC vazio: tudo igual, sem o que não é da pessoa', async t => {
  const dir = place(t)
  const [a, b, to] = ['a', 'b', 'copia'].map(d => path.join(dir, d))
  fill(a, pcA)
  /** @type {number[]} */
  const steps = []
  const made = await makeBackup({ data: a, to, version: '1', step: (d, n) => steps.push(d / n) })
  assert.equal(made.results, 2)
  assert.equal(steps.at(-1), 1)
  assert.deepEqual(readdirSync(path.join(to, 'output')).sort(), ['Frames_00001_.png', 'Frames_00002_.png'])
  assert.deepEqual({ ...readBackup(to), at: 0 }, { at: 0, results: 2, chats: 1, documents: 2 })
  const r = await restoreBackup({ data: b, from: to, ...limits })
  assert.deepEqual([r.results, r.chats, r.documents], [2, 1, 1])
  // Permissão, pasta e placa não viajam.
  assert.deepEqual(r.settings, { lang: 'pt-BR', enhance: true })
  assert.deepEqual(json(path.join(b, 'frames-history.json')).map((/** @type {any} */ e) => [e.file, e.saved]), [['Frames_00002_.png', undefined], ['Frames_00001_.png', undefined]])
  // De novo: nada em dobro.
  const again = await restoreBackup({ data: b, from: to, ...limits })
  assert.deepEqual([again.results, again.chats, again.documents], [0, 0, 0])
  assert.equal(readdirSync(path.join(b, 'output')).length, 2)
})

test('o número de um resultado apagado viaja com o backup, e o maior dos dois lados vale', async t => {
  const dir = place(t)
  const [a, b, c, to] = ['a', 'b', 'c', 'copia'].map(d => path.join(dir, d))
  fill(a, pcA)
  writeFileSync(path.join(a, 'output', 'Frames_loop_00002_.last'), '')
  await makeBackup({ data: a, to, version: '1' })
  await restoreBackup({ data: b, from: to, ...limits })
  assert.equal(nextName(path.join(b, 'output'), 'Frames_loop', 'gif'), 'Frames_loop_00003_.gif')
  mkdirSync(path.join(c, 'output'), { recursive: true })
  writeFileSync(path.join(c, 'output', 'Frames_loop_00007_.last'), '')
  await restoreBackup({ data: c, from: to, ...limits })
  assert.equal(nextName(path.join(c, 'output'), 'Frames_loop', 'gif'), 'Frames_loop_00008_.gif')
})

test('o backup leva a foto de partida que algo usa e a que não é do app, e deixa a solta', async t => {
  const dir = place(t)
  const [a, to] = ['a', 'copia'].map(d => path.join(dir, d))
  fill(a, {
    'output/x.png': 'x',
    'input/frames_editar_1.jpg': 'do resultado',
    'input/frames_pintura_1.png': 'do pedido ao motor',
    'input/frames_meu_1.jpg': 'do filme',
    'input/frames_fundo_1.jpg': 'solta',
    'input/minha.jpg': 'da pessoa',
    'frames-history.json': [entry('x.png', 1, { startImage: 'frames_editar_1.jpg', graph: { 1: { inputs: { image: 'frames_pintura_1.png' } } } })],
    'films/f.json': { id: 'f', product: 'frames_meu_1.jpg' },
  })
  await makeBackup({ data: a, to, version: '1' })
  assert.deepEqual(readdirSync(path.join(to, 'input')).sort(), ['frames_editar_1.jpg', 'frames_meu_1.jpg', 'frames_pintura_1.png', 'minha.jpg'])
})

test('nome repetido com outro conteúdo: os dois ficam e os documentos seguem o nome novo', async t => {
  const dir = place(t)
  const [a, b, to] = ['a', 'b', 'copia'].map(d => path.join(dir, d))
  fill(a, pcA)
  fill(b, { 'output/Frames_00001_.png': 'imagem B1', 'output/Frames_00002_.png': 'igual nos dois', 'input/foto.png': 'foto B', 'frames-history.json': [entry('Frames_00001_.png', 15)], 'frames-agent.json': { memory: ['do B'], chats: [{ id: 'c1', title: 'B', at: 9, turns: [] }] } })
  await makeBackup({ data: a, to, version: '1' })
  const r = await restoreBackup({ data: b, from: to, ...limits })
  assert.deepEqual([r.results, r.chats, r.documents], [2, 0, 1])
  const read = (/** @type {string} */ f) => readFileSync(path.join(b, f), 'utf8')
  assert.equal(read('output/Frames_00001_.png'), 'imagem B1')
  assert.equal(read('output/Frames_00001__b1.png'), 'imagem A1')
  assert.equal(read('input/foto_b1.png'), 'foto A')
  const h = json(path.join(b, 'frames-history.json'))
  assert.deepEqual(h.map((/** @type {any} */ e) => e.file), ['Frames_00002_.png', 'Frames_00001_.png', 'Frames_00001__b1.png'])
  assert.equal(h[0].startImage, 'foto_b1.png')
  assert.equal(h[0].parent, 'Frames_00001__b1.png')
  assert.equal(json(path.join(b, 'carousels/k1.json')).slides[0].file, 'Frames_00001__b1.png')
  assert.deepEqual(json(path.join(b, 'frames-agent.json')).memory, ['do B', 'posts em 4:5'])
  assert.equal(json(path.join(b, 'frames-agent.json')).chats[0].title, 'B')
})

test('parar no meio: o backup pela metade some, e a volta pela metade não deixa nada', async t => {
  const dir = place(t)
  const [a, b, to] = ['a', 'b', 'copia'].map(d => path.join(dir, d))
  fill(a, pcA)
  const half = () => {
    const c = new AbortController()
    return { signal: c.signal, step: () => c.abort() }
  }
  await assert.rejects(makeBackup({ data: a, to, version: '1', ...half() }), { stopped: true })
  assert.equal(existsSync(to), false)
  await makeBackup({ data: a, to, version: '1' })
  await assert.rejects(makeBackup({ data: a, to, version: '1' }), /EEXIST/)
  assert.ok(readBackup(to), 'o backup que já existia não pode sumir')
  await assert.rejects(restoreBackup({ data: b, from: to, ...limits, ...half() }), { stopped: true })
  assert.deepEqual(readdirSync(path.join(b, 'output')), [])
  assert.equal(existsSync(path.join(b, 'frames-history.json')), false)
  assert.equal(readBackup(a), null)
  await assert.rejects(restoreBackup({ data: b, from: a, ...limits }), /not a backup/)
})

test('troca de nomes: valor inteiro ou endereço, nunca no meio de um texto', () => {
  const names = new Map([['a b.png', 'c d.png']])
  assert.deepEqual(renameIn({ x: ['a b.png', 'frames://output/a%20b.png', 'veja a b.png', 'frames://output/%zz', 3, null] }, names), { x: ['c d.png', 'frames://output/c%20d.png', 'veja a b.png', 'frames://output/%zz', 3, null] })
})

test('a cópia da pasta de resultados só vem junto se for o mesmo arquivo', async t => {
  const dir = place(t)
  const [a, b, to, lib] = ['a', 'b', 'copia', 'lib'].map(d => path.join(dir, d))
  // outra.png tem o mesmo tamanho do resultado 2, com outro conteúdo.
  fill(lib, { 'minha.png': 'imagem 1', 'outra.png': 'imagem X', 'nota.txt': 'imagem 3' })
  fill(a, {
    'output/1.png': 'imagem 1',
    'output/2.png': 'imagem 2',
    'output/3.png': 'imagem 3',
    'output/4.png': 'imagem 4',
    'frames-history.json': [entry('1.png', 4, { saved: path.join(lib, 'minha.png') }), entry('2.png', 3, { saved: path.join(lib, 'outra.png') }), entry('3.png', 2, { saved: path.join(lib, 'nota.txt') }), entry('4.png', 1, { saved: lib })],
  })
  await makeBackup({ data: a, to, version: '1' })
  await restoreBackup({ data: b, from: to, ...limits })
  assert.deepEqual(json(path.join(b, 'frames-history.json')).map((/** @type {any} */ e) => e.saved && path.basename(e.saved)), ['minha.png', undefined, undefined, undefined])
})

test('restaurar nunca tira uma conversa daqui para dar lugar às do backup', async t => {
  const dir = place(t)
  const [a, b, to] = ['a', 'b', 'copia'].map(d => path.join(dir, d))
  const chat = (/** @type {string} */ id, /** @type {number} */ at) => ({ id, at, title: id, turns: [] })
  fill(a, { 'frames-agent.json': { memory: [], chats: [chat('n1', 90), chat('n2', 95), chat('n3', 99)] } })
  fill(b, { 'frames-agent.json': { memory: [], chats: [chat('v1', 2), chat('v2', 1)] } })
  await makeBackup({ data: a, to, version: '1' })
  const ids = () => json(path.join(b, 'frames-agent.json')).chats.map((/** @type {any} */ c) => c.id)
  assert.equal((await restoreBackup({ data: b, from: to, ...limits, maxChats: 2 })).chats, 0)
  assert.deepEqual(ids(), ['v1', 'v2'])
  assert.equal((await restoreBackup({ data: b, from: to, ...limits, maxChats: 3 })).chats, 1)
  assert.deepEqual(ids(), ['n3', 'v1', 'v2'])
})

test('o que muda durante o backup: resultado novo fica fora inteiro, e apagado não derruba a cópia', async t => {
  const dir = place(t)
  const [a, to] = ['a', 'copia'].map(d => path.join(dir, d))
  fill(a, pcA)
  let first = true
  const made = await makeBackup({
    data: a,
    to,
    version: '1',
    step: () => {
      if (!first) return
      first = false
      const gone = readdirSync(path.join(to, 'output'))[0] === 'Frames_00001_.png' ? 'Frames_00002_.png' : 'Frames_00001_.png'
      rmSync(path.join(a, 'output', gone))
      fill(a, { 'output/novo.png': 'chegou agora', 'frames-history.json': [entry('novo.png', 99), ...pcA['frames-history.json']] })
    },
  })
  assert.equal(made.results, 1)
  assert.equal(readBackup(to)?.results, 1)
  assert.deepEqual(json(path.join(to, 'frames-history.json')).map((/** @type {any} */ e) => e.file), ['Frames_00002_.png', 'Frames_00001_.png'])
  assert.equal(existsSync(path.join(to, 'output/novo.png')), false)
})

test('a música enviada para um filme viaja em qualquer formato de som', async t => {
  const dir = place(t)
  const [a, b, to] = ['a', 'b', 'copia'].map(d => path.join(dir, d))
  const sounds = ['wav', 'flac', 'ogg', 'm4a', 'mp3'].map(x => `frames_audio_1.${x}`)
  fill(a, { 'frames-history.json': [entry('x.mp4', 1, { kind: 'video' })], 'output/x.mp4': 'v', 'films/f.json': { id: 'f', song: { audioName: sounds[0] }, more: sounds }, ...Object.fromEntries(sounds.map(s => [`input/${s}`, s])) })
  await makeBackup({ data: a, to, version: '1' })
  await restoreBackup({ data: b, from: to, ...limits })
  assert.deepEqual(readdirSync(path.join(b, 'input')).sort(), [...sounds].sort())
  assert.equal(json(path.join(b, 'films/f.json')).song.audioName, sounds[0])
})

test('restaurar com a entrada escondida de um arquivo que sumiu: o mesmo resultado volta com o favorito daqui, outro com o mesmo nome entra no lugar', async t => {
  const base = mkdtempSync(path.join(os.tmpdir(), 'frames-volta-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const [a, b, copy] = ['a', 'b', 'copia'].map(d => path.join(base, d))
  for (const d of [a, b]) mkdirSync(path.join(d, 'output'), { recursive: true })
  const list = (dir, entries) => writeFileSync(path.join(dir, 'frames-history.json'), JSON.stringify(entries))
  for (const f of ['mesmo.png', 'outro.png']) writeFileSync(path.join(a, 'output', f), f)
  list(a, [{ file: 'mesmo.png', prompt: 'farol', at: 2 }, { file: 'outro.png', prompt: 'gato', at: 1 }])
  await makeBackup({ data: a, to: copy, version: '1' })
  // Aqui os dois arquivos sumiram da pasta; "outro.png" era de outro resultado.
  list(b, [{ file: 'outro.png', prompt: 'carro', at: 9 }, { file: 'mesmo.png', prompt: 'farol', at: 2, fav: true }])
  const got = await restoreBackup({ data: b, from: copy })
  assert.equal(got.results, 2)
  const back = JSON.parse(readFileSync(path.join(b, 'frames-history.json'), 'utf8'))
  assert.deepEqual(back.map(e => [e.file, e.prompt, !!e.fav]), [['mesmo.png', 'farol', true], ['outro.png', 'gato', false]])
})

test('a cópia sem o pedido dentro ainda é a cópia daquele resultado', async t => {
  const dir = place(t)
  const [a, b, to, lib] = ['a', 'b', 'copia', 'lib'].map(d => path.join(dir, d))
  const made = Buffer.from('\0\0\0\x18ftypisom{"3":{"class_type":"X"}}')
  fill(a, { 'frames-history.json': [entry('1.mp4', 1, { saved: path.join(lib, 'ondas.mp4') })] })
  for (const d of [path.join(a, 'output'), lib]) mkdirSync(d, { recursive: true })
  writeFileSync(path.join(a, 'output', '1.mp4'), made)
  writeFileSync(path.join(lib, 'ondas.mp4'), withoutRequest(made))
  assert.ok(!readFileSync(path.join(lib, 'ondas.mp4')).equals(made))
  await makeBackup({ data: a, to, version: '1' })
  await restoreBackup({ data: b, from: to, ...limits })
  assert.equal(json(path.join(b, 'frames-history.json'))[0].saved, path.join(lib, 'ondas.mp4'))
})

test('backup de outra pessoa: endereço de rede ou de dispositivo na cópia não é nem olhado', { skip: process.platform !== 'win32' && 'caminhos do Windows' }, async t => {
  const dir = place(t)
  const [a, b, to, lib] = ['a', 'b', 'copia', 'lib'].map(d => path.join(dir, d))
  fill(lib, { 'minha.png': 'imagem 1' })
  // O mesmo arquivo, por um endereço que não é o de um disco: antes, a cópia era aberta por ele.
  fill(a, { 'output/1.png': 'imagem 1', 'frames-history.json': [entry('1.png', 1, { saved: `\\\\?\\${path.join(lib, 'minha.png')}` })] })
  await makeBackup({ data: a, to, version: '1' })
  await restoreBackup({ data: b, from: to, ...limits })
  assert.equal(json(path.join(b, 'frames-history.json'))[0].saved, undefined)
})

test('filme restaurado onde os nomes já existem: o corte, as marcas e o vídeo da pessoa vão junto com o nome novo', () => {
  const names = new Map([['Frames_00002_.mp4', 'Frames_00002__b1.mp4']])
  const film = { clips: ['Frames_00002_.mp4'], trims: { 'Frames_00002_.mp4': [1, 3] }, marks: { 'Frames_00002_.mp4': 'no' }, own: { 'Frames_00002_.mp4': 5, 'eu.png': 0 } }
  assert.deepEqual(renameIn(film, names), { clips: ['Frames_00002__b1.mp4'], trims: { 'Frames_00002__b1.mp4': [1, 3] }, marks: { 'Frames_00002__b1.mp4': 'no' }, own: { 'Frames_00002__b1.mp4': 5, 'eu.png': 0 } })
  assert.deepEqual(renameIn({ ends: [{ key: '16:9|Frames_00002_.mp4|she falls', file: null }] }, names), { ends: [{ key: '16:9|Frames_00002__b1.mp4|she falls', file: null }] })
  assert.deepEqual(renameIn({ parts: { 'Frames_00002_.mp4': { part: 'Frames_00002_.mp4|0|4', ok: 'Frames_00002_.mp4|0|6' } } }, names), { parts: { 'Frames_00002__b1.mp4': { part: 'Frames_00002__b1.mp4|0|4', ok: 'Frames_00002__b1.mp4|0|6' } } })
  assert.equal(renameIn({ prompt: 'A|Frames_00002_.mp4|B' }, names).prompt, 'A|Frames_00002_.mp4|B', 'o texto da pessoa não muda')
  // O pedido ao motor diz a pasta depois do nome (Ver nós).
  assert.deepEqual(renameIn({ 1: { inputs: { file: 'Frames_00002_.mp4 [output]', image: 'x.png [input]' } } }, names), { 1: { inputs: { file: 'Frames_00002__b1.mp4 [output]', image: 'x.png [input]' } } })
})

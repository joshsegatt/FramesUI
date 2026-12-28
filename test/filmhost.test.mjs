import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createActions } from '../src/engine/actions.mjs'
import { cannotMake, filmHost } from '../src/engine/filmhost.mjs'
import { hints } from '../src/engine/mcp.mjs'

const traits = { face: 'round face', skin: 'light skin', eyes: 'brown eyes', hair: 'short black hair', body: 'slim', outfit: 'a grey coat' }
const shot = (action, size, more = {}) => ({ seconds: 5, size, camera: 'static', place: 'p1', cast: ['c1'], action, beat: 'x', after: 'cut', peak: action, ...more })
const plan = {
  title: 'Dive', logline: 'Ana dives.', genre: 'drama', look: '35mm film, soft light, muted colors', cast: [{ id: 'c1', name: 'Ana', look: 'a woman in her thirties', traits }], places: [{ id: 'p1', name: 'Pier', look: 'an old wooden pier over a grey sea at dawn' }],
  shots: [shot('Ana sprints down the pier and leaps over a broken plank', 'wide'), shot('Ana grips the rusty railing and pulls herself up', 'close', { by: 'x/paid' }), shot('Ana dives from the end of the pier into the waves', 'medium')],
}
const idea = 'Ana dives from the pier'

function setup(more = {}) {
  const filmsDir = path.join(mkdtempSync(path.join(os.tmpdir(), 'frames-film-')), 'films')
  const actions = createActions()
  const sent = []
  const history = []
  filmHost({ filmsDir, filmFile: id => path.join(filmsDir, `${String(id).replace(/[^\w-]/g, '')}.json`), readHistory: () => history, send: (...a) => sent.push(a), writeLog: () => {}, action: (_channel, def, handler) => actions.define({ ...def, handler }), ...more })
  return { filmsDir, sent, history, call: (name, input) => actions.call(name, input, { origin: 'mcp', confirm: () => false }), says: r => actions.call('film.reply', r, { origin: 'ui' }), actions, clean: () => rmSync(path.dirname(filmsDir), { recursive: true, force: true }) }
}

test('agente de fora escreve um filme: as regras do app, sem modelo pago, e o que está errado volta sem gravar', async () => {
  const s = setup()
  try {
    assert.match(await s.call('film.rules', { idea, seconds: 20 }), /about 20 seconds[\s\S]*film_write/)
    await assert.rejects(s.call('film.write', { idea, plan: { ...plan, look: '' } }), /Nothing was saved[\s\S]*"look" is required/)
    await assert.rejects(s.call('film.write', { idea, studio: 'ad', plan }), /studio/)
    await assert.rejects(s.call('film.write', { idea, plan: {} }), /Nothing was saved/)
    assert.deepEqual(await s.call('film.state', {}), { total: 0, films: [] })
    const made = await s.call('film.write', { idea, plan })
    assert.equal(made.next, 'cast')
    assert.deepEqual(readdirSync(s.filmsDir), [`${made.id}.json`])
    const doc = JSON.parse(readFileSync(path.join(s.filmsDir, `${made.id}.json`), 'utf8'))
    assert.ok(doc.plan.shots.every(x => !x.by), 'nenhum plano com modelo pago')
    assert.equal(doc.frames.length, 3)
    assert.deepEqual(s.sent, [['frames:film-new', { id: made.id }]])
  } finally {
    s.clean()
  }
})

test('como o filme está: a etapa que falta, o que a conferência achou e só arquivo que existe', async () => {
  const s = setup()
  try {
    const { id } = await s.call('film.write', { idea, plan })
    const file = path.join(s.filmsDir, `${id}.json`)
    const doc = JSON.parse(readFileSync(file, 'utf8'))
    doc.plan.shots[1].after = 'continue'
    writeFileSync(file, JSON.stringify({ ...doc, sheets: { c1: 'c.png', p1: 'p.png' }, frames: ['1.png', '2.png', null], odd: [null, 'an extra hand', null], unseen: ['1.png'], clips: ['1.mp4', null, null] }))
    writeFileSync(path.join(s.filmsDir, 'torto.json'), '{"id": 1}')
    s.history.push(...['c.png', 'p.png', '1.png', '2.png'].map(f => ({ file: f })))
    const now = await s.call('film.state', { id })
    assert.equal(now.next, 'videos')
    assert.deepEqual(now.shots[0], { shot: 1, frame: '1.png', video: null, check: 'not checked', person: null })
    assert.deepEqual(now.shots[1], { shot: 2, frame: '2.png', video: null, check: 'failed', problem: 'an extra hand', person: null })
    assert.equal(now.shots[2].continues, true)
    // Filme montado: pronto, até a pessoa recusar um plano.
    const whole = { ...doc, sheets: { c1: 'c.png', p1: 'p.png' }, frames: ['1.png', '2.png', null], clips: ['1.png', '2.png', 'c.png'], film: 'p.png' }
    writeFileSync(file, JSON.stringify(whole))
    assert.equal((await s.call('film.state', { id })).next, 'done')
    writeFileSync(file, JSON.stringify({ ...whole, marks: { '2.png': 'no' } }))
    assert.equal((await s.call('film.state', { id })).next, 'storyboard')
    const all = await s.call('film.state', {})
    assert.equal(all.total, 1, 'o arquivo estragado não derruba a lista')
    assert.equal(all.films[0].title, 'Dive')
    await assert.rejects(s.call('film.state', { id: 'nada' }), /no film with that id/)
    for (const d of s.actions.list()) assert.ok(d.ui || hints([])[d.name], d.name)
  } finally {
    s.clean()
  }
})

test('o agente pede o elenco e a janela conduz: uma etapa por vez, e o filme volta como ficou no disco', async () => {
  const s = setup()
  try {
    const { id } = await s.call('film.write', { idea, plan })
    const file = path.join(s.filmsDir, `${id}.json`)
    const doc = JSON.parse(readFileSync(file, 'utf8'))
    await assert.rejects(s.call('film.make', { id: 'nada', step: 'cast' }), /no film with that id/)
    await assert.rejects(s.call('film.make', { id, step: 'filmar' }), /step/)
    await assert.rejects(s.call('film.make', { id, step: 'videos' }), /Make the cast first/)
    await assert.rejects(s.call('film.make', { id, step: 'storyboard' }), /Make the cast first/)
    await assert.rejects(s.call('film.make', { id, step: 'cast', only: 'c9' }), /one of c1, p1/)
    assert.equal(s.sent.length, 1, 'pedido errado não chega à janela')

    const told = []
    const going = s.actions.call('film.make', { id, step: 'cast' }, { origin: 'mcp', progress: x => told.push(x) })
    const [channel, asked] = s.sent.at(-1)
    assert.deepEqual([channel, asked.id, asked.step, 'only' in asked], ['frames:film-ask', id, 'cast', false])
    assert.equal((await s.call('film.state', { id })).making, 'cast')
    await assert.rejects(s.call('film.make', { id, step: 'cast' }), /already making/)
    await s.says({ ask: 'outro', done: true })
    await s.says({ ask: asked.ask, made: 1 })
    writeFileSync(file, JSON.stringify({ ...doc, sheets: { c1: 'c.png', p1: 'p.png' } }))
    s.history.push({ file: 'c.png' }, { file: 'p.png' })
    await s.says({ ask: asked.ask, done: true, error: '' })
    assert.equal((await going).next, 'storyboard')
    assert.deepEqual(told, ['1 result made'])
    assert.equal((await s.call('film.state', { id })).making, undefined)

    // Um plano que continua o anterior não tem quadro próprio, e o número tem de existir.
    const cast = JSON.parse(readFileSync(file, 'utf8'))
    cast.plan.shots[0].after = 'continue'
    writeFileSync(file, JSON.stringify(cast))
    for (const [only, why] of [['2', /no picture of its own/], ['0', /from 1 to 3/], ['4', /from 1 to 3/], ['x', /from 1 to 3/]]) await assert.rejects(s.call('film.make', { id, step: 'storyboard', only }), why)

    // Erro da janela, parada pela pessoa e janela recarregada: o agente sabe, e o pedido seguinte passa.
    for (const [reply, why] of [[{ error: 'No model.' }, /No model\. What was already made is kept/], [{ error: 'stopped' }, /person stopped it/], [null, /was reloaded/]]) {
      const lost = s.call('film.make', { id, step: 'storyboard', only: '1' })
      await s.says(reply ? { ask: s.sent.at(-1)[1].ask, done: true, ...reply } : {})
      await assert.rejects(lost, why)
    }
    await assert.rejects(s.call('film.reply', {}), /only works from the FramesUI window/)
  } finally {
    s.clean()
  }
})

test('sem janela que responda, o agente não espera para sempre; a que respondeu tem o tempo que precisar', async () => {
  const s = setup({ answerMs: 40 })
  try {
    const { id } = await s.call('film.write', { idea, plan })
    await assert.rejects(s.call('film.make', { id, step: 'cast' }), /did not answer/)
    const slow = s.call('film.make', { id, step: 'cast' })
    const { ask } = s.sent.at(-1)[1]
    await s.says({ ask })
    await new Promise(r => setTimeout(r, 120))
    await s.says({ ask, done: true })
    assert.equal((await slow).id, id)
  } finally {
    s.clean()
  }
})

test('filmar e montar: só com o que cada etapa precisa, e nunca um plano que a pessoa deu a um modelo pago', () => {
  const shot = (/** @type {any} */ more) => ({ after: 'cut', cast: ['c1'], place: 'p1', seconds: 3, ...more })
  const doc = (/** @type {any} */ more = {}) => ({ plan: { cast: [{ id: 'c1' }], places: [{ id: 'p1' }], shots: [shot({ after: 'continue' }), shot({}), shot({})] }, sheets: { c1: 'c', p1: 'p' }, frames: ['1', null, '3'], clips: [null, null, null], ...more })
  const has = (/** @type {any} */ f) => !!f
  assert.equal(cannotMake(doc(), has, 'videos'), '')
  assert.match(cannotMake(doc({ frames: ['1', null, null] }), has, 'videos'), /storyboard first/)
  assert.match(cannotMake(doc({ marks: { 3: 'no' } }), has, 'videos', '3'), /storyboard first/, 'quadro recusado')
  assert.match(cannotMake(doc(), has, 'videos', '2'), /video of shot 1 first/)
  assert.equal(cannotMake(doc({ clips: ['v', null, null] }), has, 'videos', '2'), '')
  for (const only of ['0', '4', 'c1']) assert.match(cannotMake(doc(), has, 'videos', only), /from 1 to 3/)

  const paid = doc()
  paid.plan.shots[2] = shot({ by: 'x/caro' })
  assert.match(cannotMake(paid, has, 'videos'), /^Shot 3: the person chose a paid model/)
  assert.match(cannotMake(paid, has, 'videos', '3'), /only the person/)
  assert.equal(cannotMake(paid, has, 'videos', '1'), '')
  assert.equal(cannotMake({ ...paid, clips: [null, null, 'pago'] }, has, 'videos'), '', 'o pago que já chegou não impede os outros')

  assert.match(cannotMake(doc({ clips: ['a', 'b', null] }), has, 'edit'), /videos first/)
  assert.match(cannotMake(doc({ clips: ['a', 'b', 'c'], marks: { b: 'no' } }), has, 'edit'), /videos first/)
  assert.match(cannotMake(doc({ clips: ['a', 'b', 'c'] }), has, 'edit', '1'), /whole film/)
  assert.equal(cannotMake(doc({ clips: ['a', 'b', 'c'] }), has, 'edit'), '')
})

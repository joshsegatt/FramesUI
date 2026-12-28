import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createActions } from '../src/engine/actions.mjs'
import { filmHost } from '../src/engine/filmhost.mjs'
import { hints } from '../src/engine/mcp.mjs'

const traits = { face: 'round face', skin: 'light skin', eyes: 'brown eyes', hair: 'short black hair', body: 'slim', outfit: 'a grey coat' }
const shot = (action, size, more = {}) => ({ seconds: 5, size, camera: 'static', place: 'p1', cast: ['c1'], action, beat: 'x', after: 'cut', peak: action, ...more })
const plan = {
  title: 'Dive', logline: 'Ana dives.', genre: 'drama', look: '35mm film, soft light, muted colors', cast: [{ id: 'c1', name: 'Ana', look: 'a woman in her thirties', traits }], places: [{ id: 'p1', name: 'Pier', look: 'an old wooden pier over a grey sea at dawn' }],
  shots: [shot('Ana sprints down the pier and leaps over a broken plank', 'wide'), shot('Ana grips the rusty railing and pulls herself up', 'close', { by: 'x/paid' }), shot('Ana dives from the end of the pier into the waves', 'medium')],
}
const idea = 'Ana dives from the pier'

function setup() {
  const filmsDir = path.join(mkdtempSync(path.join(os.tmpdir(), 'frames-film-')), 'films')
  const actions = createActions()
  const sent = []
  const history = []
  filmHost({ filmsDir, filmFile: id => path.join(filmsDir, `${String(id).replace(/[^\w-]/g, '')}.json`), readHistory: () => history, send: (...a) => sent.push(a), writeLog: () => {}, action: (_channel, def, handler) => actions.define({ ...def, handler }) })
  return { filmsDir, sent, history, call: (name, input) => actions.call(name, input, { origin: 'mcp', confirm: () => false }), clean: () => rmSync(path.dirname(filmsDir), { recursive: true, force: true }), actions }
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
    for (const d of s.actions.list()) assert.ok(hints([])[d.name] && !d.ui)
  } finally {
    s.clean()
  }
})

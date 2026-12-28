// A condução do filme (src/renderer/film.ts), a mesma do app, com um processo principal de mentira.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'
import { keepVersion, markShot, MAX_VERSIONS, pickVersion, strayedBefore, versionsOf } from '../src/engine/director.mjs'

const s = (/** @type {object} */ over = {}) => ({ place: 'p1', cast: [], seconds: 3, after: 'cut', action: 'a', line: null, ...over })
const film = (/** @type {object} */ over = {}) => /** @type {any} */ ({ id: 'f', idea: '', format: '16:9', seconds: 6, plan: { cast: [], places: [{ id: 'p1', name: 'P' }], shots: [s(), s()] }, sheets: { p1: 'place' }, frames: ['a', 'b'], odd: [null, null], clips: [null, 'vb'], seed: 1, ...over })

test('o vídeo refeito sozinho guarda a primeira tentativa', async t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'frames-film-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  await build({ configFile: false, logLevel: 'error', build: { outDir: dir, minify: false, lib: { entry: 'src/renderer/film.ts', formats: ['es'], fileName: () => 'film.mjs' } }, define: { 'process.env.NODE_ENV': '"production"' } })
  let n = 0
  /** @type {any[]} */
  let checks = []
  Object.assign(globalThis, {
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    window: { api: { filmSave: async () => {}, directorClip: async () => ({ file: `v${++n}` }), directorCheck: async () => checks.shift(), cancel: async () => {} } },
  })
  const { filmRunner, putFilm, docNow } = await import(pathToFileURL(path.join(dir, 'film.mjs')).href)
  const run = filmRunner({ history: () => ['place', 'a', 'b', 'vb'].map(file => ({ file })), crew: () => [], enqueue: () => {}, leave: () => {}, onResults: () => {}, onError: () => {} })
  const shoot = async (/** @type {any[]} */ says) => {
    checks = says
    putFilm(film())
    await run.makeClips('f')
    return docNow('f')
  }
  const bad = (/** @type {string} */ why) => ({ ok: false, why, flaws: [] })

  // As duas reprovadas: a segunda vale, e a primeira está guardada com o aviso dela.
  const both = await shoot([bad('sala'), bad('praia')])
  assert.equal(both.clips[0], 'v2')
  assert.deepEqual(versionsOf(both, 0).map(v => [v.clip, /sala|praia/.exec(v.odd ?? '')?.[0], v.strayed]), [['v1', 'sala', true], ['v2', 'praia', true]])
  assert.equal(versionsOf(both, 1).length, 1, 'o outro plano não muda')

  // Só a primeira reprovada: a que passou fica sem aviso.
  const second = await shoot([bad('sala'), { ok: true, why: '', flaws: [] }])
  assert.deepEqual([second.clips[0], second.odd[0], versionsOf(second, 0).map(v => v.clip)], ['v4', null, ['v3', 'v4']])

  // Passou de primeira: uma versão só.
  const once = await shoot([{ ok: true, why: '', flaws: [] }])
  assert.deepEqual([once.clips[0], versionsOf(once, 0).length], ['v5', 1])
})

test('voltar a um vídeo que saiu do lugar traz a marca dele junto', () => {
  const d = film({ plan: { places: [], cast: [], shots: [s({ after: 'continue' }), s()] }, clips: ['v1', null], strayed: ['v1', null] })
  const next = { ...keepVersion(d, 0), clips: ['v2', null] }
  assert.equal(strayedBefore(next, 1), false)
  assert.equal(strayedBefore(pickVersion(next, 0, 1), 1), true)
})

test('cheio, sai a versão mais velha que a pessoa não aprovou', () => {
  let d = markShot(film({ clips: ['v1', null] }), 0, 'ok')
  for (let k = 2; k <= MAX_VERSIONS + 2; k++) d = { ...keepVersion(d, 0), clips: [`v${k}`, null] }
  const kept = versionsOf(d, 0).map(v => v.clip)
  assert.deepEqual([kept.length, kept[0], kept[1], kept.at(-1)], [MAX_VERSIONS, 'v1', 'v4', `v${MAX_VERSIONS + 2}`])
  // Todas as guardadas aprovadas: a de agora fica mesmo assim.
  let all = film({ clips: ['v1', null] })
  for (let k = 2; k <= MAX_VERSIONS; k++) all = { ...keepVersion(markShot(all, 0, 'ok'), 0), clips: [`v${k}`, null] }
  assert.deepEqual(versionsOf({ ...keepVersion(all, 0), clips: ['novo', null] }, 0).map(v => v.clip), ['v2', 'v3', 'v4', 'v5', 'v6', 'novo'])
})

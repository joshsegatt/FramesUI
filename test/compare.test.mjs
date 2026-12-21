import assert from 'node:assert/strict'
import test from 'node:test'
import { cellOf, installedModels, liveRivals, MAX_COMPARE, settled, sharedSeed, toggleRival } from '../src/renderer/compare.ts'
import { newRun, onRunEvent } from '../src/renderer/queue.ts'

const templates = [
  { name: 'image_z_image_turbo', title: 'Z-Image Turbo', size: 1, missing: 0, img2img: false, note: null },
  { name: 'image_flux2_klein', title: 'FLUX.2 Klein', size: 1, missing: 2, img2img: true, note: null },
  { name: 'image_krea2', title: 'Krea-2', size: 1, missing: 0, img2img: false, note: null },
]

test('comparar: só entram os modelos que já estão no PC', () => {
  assert.deepEqual(installedModels(templates, ['juggernautXL.safetensors']), ['tpl:image_z_image_turbo', 'tpl:image_krea2', 'juggernautXL.safetensors'])
})

test('comparar: escolher e tirar, sem o do painel e sem passar do limite', () => {
  const current = 'tpl:image_z_image_turbo'
  let r = toggleRival([], 'tpl:image_krea2', current)
  assert.deepEqual(r, ['tpl:image_krea2'])
  assert.deepEqual(toggleRival(r, current, current), r, 'o do painel já é o primeiro')
  r = toggleRival(r, 'a', current)
  r = toggleRival(r, 'b', current)
  assert.equal(r.length, MAX_COMPARE - 1)
  assert.deepEqual(toggleRival(r, 'c', current), r, 'cheio: não entra mais nenhum')
  assert.deepEqual(toggleRival(r, 'a', current), ['tpl:image_krea2', 'b'])
})

test('comparar: escolha que deixou de valer some (trocou o modelo do painel, apagou o modelo)', () => {
  const installed = ['m1', 'm2', 'm3']
  assert.deepEqual(liveRivals(['m2', 'apagado', 'm1'], installed, 'm1'), ['m2'])
})

test('comparar: a seed é a mesma para todos, digitada ou sorteada uma vez', () => {
  assert.equal(sharedSeed('42'), 42)
  assert.equal(sharedSeed('', () => 0.5), 2 ** 31)
})

test('comparar: cada quadro mostra pronto, erro, andamento ou espera', () => {
  let runs = [newRun('a', 'image', 'x'), newRun('b', 'image', 'x')]
  runs = onRunEvent(runs, { run: 'a', type: 'progress', done: 3, total: 8 }, 1000)
  const entry = /** @type {any} */ ({ file: 'Frames_00001_.png' })
  assert.deepEqual(cellOf({ model: 'm1', run: 'a' }, runs), { kind: 'running', done: 3, total: 8, preview: '' })
  assert.deepEqual(cellOf({ model: 'm2', run: 'b' }, runs), { kind: 'waiting' })
  assert.deepEqual(cellOf({ model: 'm2', run: 'b', entry }, runs), { kind: 'done', entry })
  assert.deepEqual(cellOf({ model: 'm2', run: 'b', error: 'Sem memória' }, runs), { kind: 'failed', message: 'Sem memória' })
  assert.equal(settled([{ model: 'm1', run: 'a', entry }, { model: 'm2', run: 'b' }]), false)
  assert.equal(settled([{ model: 'm1', run: 'a', entry }, { model: 'm2', run: 'b', error: '' }]), true)
})

test('comparação: o quadro mostra o registro de agora, e o que foi para a Lixeira sai', () => {
  const entry = { file: 'a.png', prompt: 'x', fav: false }
  const slot = { model: 'm1', run: 'a', entry }
  assert.deepEqual(cellOf(slot, [], [{ ...entry, fav: true }]), { kind: 'done', entry: { ...entry, fav: true } }, 'favoritado depois')
  assert.deepEqual(cellOf(slot, [], [{ file: 'b.png' }]), { kind: 'gone' })
  assert.deepEqual(cellOf(slot, []), { kind: 'done', entry }, 'sem histórico, o guardado')
})

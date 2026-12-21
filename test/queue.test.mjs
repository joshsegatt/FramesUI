import assert from 'node:assert/strict'
import test from 'node:test'
import { newRun, onRunEvent, runState } from '../src/renderer/queue.ts'

const runs = [newRun('a', 'image', 'raposa'), newRun('b', 'video', 'praia'), newRun('c', 'image', 'farol')]

test('fila: o andamento muda só o pedido dele, e a hora de início é a primeira', () => {
  let list = onRunEvent(runs, { run: 'a', type: 'start' }, 1000)
  list = onRunEvent(list, { run: 'a', type: 'progress', done: 3, total: 8 }, 5000)
  assert.deepEqual(list[0].progress, { done: 3, total: 8 })
  assert.equal(list[0].started, 1000)
  assert.equal(list[1], runs[1])
  assert.equal(onRunEvent(runs, { run: 'a', type: 'progress', done: 1, total: 8 }, 7000)[0].started, 7000, 'aviso de início perdido: conta do primeiro passo')
  assert.deepEqual(onRunEvent(runs, { run: 'sumiu', type: 'start' }), runs, 'pedido que já saiu da fila')
})

test('fila: quem espera diz quantos faltam; o primeiro diz por que ainda não começou', () => {
  assert.equal(runState(runs, runs[0], 'on', 0).title, 'Loading the model')
  assert.equal(runState(runs, runs[0], 'asleep', 0).title, 'Waking the engine')
  assert.match(runState(runs, runs[0], 'on', 1).detail, /Workflow tab/)
  assert.deepEqual(runState(runs, runs[1], 'on', 0), { title: 'Queued', detail: 'Starts when the generation ahead finishes' })
  assert.match(runState(runs, runs[2], 'waking', 0).detail, /2 generations/)
  const [translating] = onRunEvent(runs, { run: 'a', type: 'translating' })
  assert.equal(runState([translating], translating, 'on', 0).title, 'Translating to English')
  const [loading] = onRunEvent([translating], { run: 'a', type: 'start' })
  assert.equal(runState([loading], loading, 'on', 0).title, 'Preparing')
  const [weights] = onRunEvent([loading], { run: 'a', type: 'stage', stage: 'load' })
  assert.equal(runState([weights], weights, 'on', 0).title, 'Loading the model')
  const [running] = onRunEvent(runs, { run: 'a', type: 'progress', done: 3, total: 8 })
  assert.equal(runState([running, runs[1]], running, 'on', 1).title, '3 / 8')
  assert.equal(running.stage, 2)
  assert.equal(onRunEvent([running], { run: 'a', type: 'stage', stage: 'load' })[0].stage, 2, 'segundo amostrador: a etapa não volta')
  const [ending] = onRunEvent([running], { run: 'a', type: 'stage', stage: 'finish' })
  assert.equal(runState([ending], ending, 'on', 0).title, 'Finishing')
})

test('fila: Melhor resultado diz que está escolhendo; o modo Texto do Editar, que está conferindo', () => {
  const [choosing] = onRunEvent(runs, { run: 'a', type: 'checking', best: true })
  assert.equal(runState([choosing], choosing, 'on', 0).title, 'Choosing the best option')
  const [checking] = onRunEvent(runs, { run: 'a', type: 'checking' })
  assert.equal(runState([checking], checking, 'on', 0).title, 'Checking the result')
})

test('palco: cada aba guarda se a pessoa abriu outro resultado nela', async () => {
  const { awayFrom, backTo, NO_AWAY } = await import('../src/renderer/queue.ts')
  // Imagem e vídeo na fila; abre uma imagem antiga e depois um vídeo antigo.
  let a = awayFrom(awayFrom(NO_AWAY, 'image'), 'video')
  assert.equal(a.image, true, 'a imagem escolhida continua protegida depois de abrir um vídeo')
  // Entra outro vídeo na fila: só a aba Vídeo volta a acompanhar.
  a = backTo(a, 'video')
  assert.deepEqual(a, { image: true, video: false })
  assert.deepEqual(backTo(a, 'image'), NO_AWAY)
  assert.equal(awayFrom(a, 'image'), a, 'sem mudança, o mesmo objeto (o React não redesenha)')
})

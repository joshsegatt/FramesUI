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

test('nó rodando: guarda a etapa e a conta de nós, sem apagar a prévia nem voltar a etapa', async () => {
  const { runShare } = await import('../src/renderer/queue.ts')
  const t = 1000
  let runs = [{ ...newRun('a', 'image', 'raposa'), preview: 'data:image/png;base64,AAA' }]
  runs = onRunEvent(runs, { run: 'a', type: 'node', done: 0, total: 6, doing: 'load' }, t)
  assert.equal(runs[0].preview, 'data:image/png;base64,AAA') // o evento novo não cai no ramo da prévia
  assert.equal(runs[0].started, t)
  assert.equal(runs[0].doing, 'load')
  assert.equal(runState(runs, runs[0], 'on', 0).title, 'Opening the model files')
  runs = onRunEvent(runs, { run: 'a', type: 'node', done: 1, total: 6, doing: 'read' }, t + 5)
  assert.equal(runState(runs, runs[0], 'on', 0).title, 'Reading your description')
  assert.equal(runs[0].started, t) // a hora do começo não anda
  // Nó sem etapa conhecida (latente vazio) mantém a palavra do anterior.
  runs = onRunEvent(runs, { run: 'a', type: 'node', done: 2, total: 6 }, t + 6)
  assert.equal(runs[0].doing, 'read')
  assert.deepEqual(runShare(runs[0]), { total: 2 / 6, now: 0 })
  // Passos do amostrador: o nó rodando entra na conta do total.
  runs = onRunEvent(runs, { run: 'a', type: 'node', done: 3, total: 6, doing: 'sample' }, t + 7)
  runs = onRunEvent(runs, { run: 'a', type: 'stage', stage: 'load' }, t + 7)
  assert.equal(runState(runs, runs[0], 'on', 0).title, 'Loading the model') // amostrador sem passo: carregando, não gerando
  runs = onRunEvent(runs, { run: 'a', type: 'progress', done: 4, total: 8 }, t + 8)
  assert.deepEqual(runShare(runs[0]), { total: 3.5 / 6, now: 0.5 })
  // Fim: decodificando, salvando, e a etapa não volta.
  runs = onRunEvent(runs, { run: 'a', type: 'stage', stage: 'finish' }, t + 9)
  runs = onRunEvent(runs, { run: 'a', type: 'node', done: 4, total: 6, doing: 'decode' }, t + 9)
  assert.equal(runState(runs, runs[0], 'on', 0).title, 'Decoding')
  assert.deepEqual(runShare(runs[0]), { total: 4 / 6, now: 0 }) // fora dos passos, o fio do nó fica vazio
  runs = onRunEvent(runs, { run: 'a', type: 'node', done: 5, total: 6, doing: 'save' }, t + 10)
  assert.equal(runState(runs, runs[0], 'on', 0).title, 'Saving')
  runs = onRunEvent(runs, { run: 'a', type: 'node', done: 6, total: 6 }, t + 11)
  assert.deepEqual(runShare(runs[0]), { total: 1, now: 0 })
  // Outro pedido não muda.
  const other = onRunEvent([newRun('b', 'image', 'x'), ...runs], { run: 'a', type: 'node', done: 1, total: 2 }, t)
  assert.equal(other[0].nodes, undefined)
})

test('runShare: sem conta do motor, nada; nunca passa de 1', async () => {
  const { runShare } = await import('../src/renderer/queue.ts')
  assert.equal(runShare(newRun('a', 'image', 'x')), null)
  assert.equal(runShare({ ...newRun('a', 'image', 'x'), nodes: { done: 0, total: 0 } }), null)
  // Passos maiores que o total (motor mandou valor fora) não estouram a barra.
  const odd = { ...newRun('a', 'image', 'x'), stage: 2, nodes: { done: 6, total: 6 }, progress: { done: 9, total: 8 } }
  assert.deepEqual(runShare(odd), { total: 1, now: 1 })
  // Ferramenta (Ampliar): conta os nós também, e o estado continua o título dela.
  let tool = [newRun('t', 'image', 'x', { title: 'Upscaling', image: 'frames://output/a.png' })]
  tool = onRunEvent(tool, { run: 't', type: 'node', done: 1, total: 4, doing: 'upscale' }, 5)
  assert.deepEqual(runShare(tool[0]), { total: 0.25, now: 0 })
  assert.equal(tool[0].preview, 'frames://output/a.png')
  assert.equal(runState(tool, tool[0], 'on', 0).title, 'Upscaling')
})

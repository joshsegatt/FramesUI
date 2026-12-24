// @ts-check
// O último quadro do plano do Anime: o texto no roteiro, o desenho guardado (ends) e o acabamento.
import assert from 'node:assert/strict'
import test from 'node:test'
import { castText, duplicateShot, editShot, endKey, endOf, endShot, endText, finishStill, frameText, moveShot, polishText, readDirector, stillPrompt, withEnd } from '../src/engine/director.mjs'
import { cameraText } from '../src/engine/camera.mjs'
import { exampleFor } from '../src/engine/studios.mjs'

const shot = (/** @type {any} */ o) => ({ seconds: 3, size: 'wide', camera: 'static', place: 'p1', cast: ['c1', 'c2'], action: 'Rin runs at Goro', beat: '', after: 'cut', end: 'Wide shot of Rin on one knee', ...o })
const doc = (/** @type {any} */ o = {}) =>
  /** @type {any} */ ({
    format: '16:9', sheets: { c1: 'rin.png', c2: 'goro.png', p1: 'p.png' }, frames: ['a', 'b', 'c'], odd: [null, null, null], clips: ['x', 'y', 'z'], film: 'f.mp4',
    plan: { studio: 'anime', look: 'anime', places: [{ id: 'p1', name: 'Temple', look: 'a temple roof in the rain' }], cast: [{ id: 'c1', name: 'Rin', look: 'a girl in a red coat' }, { id: 'c2', name: 'Goro', look: 'a stone giant' }], shots: [shot({}), shot({ end: 'Wide shot of Goro falling' }), shot({ end: undefined })] },
    ...o,
  })

test('o desenho do fim vale enquanto o que o fez não muda', () => {
  const d = withEnd(doc(), 0, 'end.png')
  assert.equal(endOf(d, 0)?.file, 'end.png')
  assert.equal(endOf(d, 1), undefined)
  // Primeira vez: nada do que já existe sai.
  assert.deepEqual([d.clips, d.film], [['x', 'y', 'z'], 'f.mp4'])
  // Texto, folha de quem está nele, visual e formato: cada um derruba. A folha de quem não está nele, não.
  assert.equal(endOf(editShot(d, 0, { end: 'Close-up of Rin smiling' }), 0), undefined)
  assert.equal(endOf({ ...d, sheets: { ...d.sheets, c1: 'other.png' } }, 0), undefined)
  assert.equal(endOf({ ...d, format: '9:16' }, 0), undefined)
  assert.equal(endOf({ ...d, plan: { ...d.plan, look: 'ink' } }, 0), undefined)
  assert.equal(endOf({ ...d, sheets: { ...d.sheets, c2: 'other.png' } }, 0)?.file, 'end.png')
  // Mudar de ordem e duplicar não perdem.
  assert.equal(endOf(moveShot(d, 0, 2), 2)?.file, 'end.png')
  assert.equal(endOf(duplicateShot(d, 0), 1)?.file, 'end.png')
})

test('trocar o desenho do fim refaz só o vídeo dele e o que continua dele', () => {
  const base = doc()
  base.plan.shots[0].after = 'continue'
  const d = withEnd(withEnd(base, 0, 'one.png'), 0, 'two.png')
  assert.deepEqual([d.clips, d.frames, d.film], [[null, null, 'z'], ['a', null, 'c'], undefined])
  assert.equal(d.ends?.length, 1)
  // Nenhum serviu também é resposta: não tenta para sempre.
  assert.deepEqual(endOf(withEnd(doc(), 0, null), 0)?.file, null)
  assert.ok(endOf(withEnd(doc(), 0, null), 0))
  // Sem texto de fim (filme de antes): nada a guardar.
  assert.equal(endKey(doc(), 2), '')
  assert.equal(withEnd(doc(), 2, 'e.png').ends, undefined)
})

test('mudar só como o plano termina guarda o quadro e tira o vídeo', () => {
  const d = editShot(doc(), 0, { end: 'Close-up of Rin smiling' })
  assert.deepEqual([d.frames, d.clips, d.film], [['a', 'b', 'c'], [null, 'y', 'z'], undefined])
})

test('o texto do fim descreve só quem está nele, e a conferência usa os mesmos', () => {
  const { plan } = doc()
  const t = endText(plan, plan.shots[0], true)
  assert.match(t, /Wide shot of Rin on one knee\..*temple roof.*Exactly one figure.*Rin \(the person in image 1\)/)
  assert.ok(!t.includes('stone giant'))
  assert.deepEqual(endShot(plan, plan.shots[1]).cast, ['c2'])
  assert.equal(endShot(plan, shot({ end: 'Macro close-up of one eye of Rin' })).size, 'extreme_close')
})

test('o close termina em close: sem a roupa inteira no desenho nem no vídeo', () => {
  const { plan } = doc()
  plan.cast[0] = { id: 'c1', name: 'Rin', look: 'a girl', traits: { hair: 'long hair', outfit: 'a red coat' } }
  const close = (/** @type {any} */ o) => shot({ size: 'close', camera: 'push_in', ...o })
  const said = endText(plan, close({ end: 'Close-up of Rin with rain on the face' }), true)
  assert.ok(said.includes('tight close-up portrait of the face of Rin') && said.includes('The moment: Rin with rain on the face.'), said)
  assert.ok(!said.includes('red coat'), said)
  // O modelo pediu plano aberto no fim de um close: ele continua close, e só "pull_out" abre.
  assert.equal(endShot(plan, close({ end: 'Wide shot of Rin standing in the rain' })).size, 'close')
  assert.ok(!endText(plan, close({ end: 'Wide shot of Rin standing in the rain' })).includes('Wide shot'))
  assert.equal(endShot(plan, close({ camera: 'pull_out', end: 'Wide shot of Rin standing in the rain' })).size, 'medium')
  // Um plano aberto que chega num close pode; os outros seguem o pedido comum, com a roupa.
  assert.equal(endShot(plan, shot({ size: 'medium', end: 'Close-up of Rin smiling at the sky' })).size, 'close')
  assert.ok(endText(plan, shot({ size: 'wide', end: 'Wide shot of Rin on one knee' })).includes('red coat'))
  assert.ok(!cameraText(plan, close({ action: 'Rin narrows her eyes' })).includes('red coat'))
  assert.ok(cameraText(plan, shot({ size: 'wide', action: 'Rin runs' })).includes('red coat'))
})

test('dois no último quadro: só o primeiro é desenhado, e sem pose dele não há desenho', () => {
  const { plan } = doc()
  const said = (/** @type {string} */ end) => endShot(plan, shot({ end }))
  const hit = said('Wide shot of Goro thrown backward, fire on his chest, Rin standing tall, sword glowing')
  assert.deepEqual([hit.action, hit.cast], ['Wide shot of Goro thrown backward, fire on his chest', ['c2']])
  assert.equal(said('Wide shot of Goro lying broken on the ground while Rin walks away').action, 'Wide shot of Goro lying broken on the ground')
  assert.equal(said('Wide shot of Rin on one knee, sword raised, looking up at Goro').action, 'Wide shot of Rin on one knee, sword raised')
  // Sem pose do primeiro, ou sem nome nenhum com dois no plano: o plano é filmado sem desenho do fim.
  for (const end of ['Wide shot of Rin and Goro face to face', 'The two fighters face each other']) {
    assert.equal(said(end).action, '', end)
    const d = doc()
    d.plan.shots[0].end = end
    assert.equal(endKey(d, 0), '')
    assert.equal(withEnd(d, 0, 'e.png'), d)
  }
  for (const end of ['Wide shot of Goro thrown backward, Rin tall', 'Dust falls']) assert.ok(!endText(plan, shot({ end }), true).includes('red coat'))
})

test('o acabamento é só do Anime, e com luz dura só na luta', () => {
  const { plan } = doc()
  const calm = frameText(plan, plan.shots[0], true)
  const fight = frameText({ ...plan, shots: [{ ...plan.shots[0], fx: 'strike' }] }, plan.shots[0], true)
  assert.ok(calm.includes('variable-width ink lines') && !calm.includes('rim light'))
  assert.ok(fight.includes('rim light'))
  assert.ok(!frameText({ ...plan, studio: undefined }, plan.shots[0], true).includes('ink lines'))
  assert.ok(castText(plan.cast[0], 'x', 'anime').includes('ink lines') && !castText(plan.cast[0], 'x').includes('ink lines'))
})

test('o segundo passe parte do desenho do Klein e é ele que é salvo', () => {
  const { plan } = doc()
  const g = /** @type {any} */ (finishStill(stillPrompt({ text: 'x', encoder: 'e.safetensors', seed: 1, width: 1280, height: 720, refs: [] }), { text: polishText(plan, plan.shots[0], true), model: 'z.safetensors', encoder: 'q.safetensors' }))
  for (const [id, n] of Object.entries(g)) for (const [k, v] of Object.entries(/** @type {any} */ (n).inputs)) if (Array.isArray(v)) assert.ok(v[0] in g, `${id}.${k} -> ${v[0]}`)
  assert.deepEqual([g.save.inputs.images[0], g.finIn.inputs.pixels[0]], ['finOut', 'decode'])
  // Acima de 0,35 ele troca luvas e cinto.
  assert.ok(g.finPass.inputs.denoise <= 0.35)
  assert.match(g.finText.inputs.text, /^Wide shot of Rin on one knee\. Rin: a girl in a red coat/)
})

test('o roteiro do Anime pede o fim de cada plano; o de antes, sem ele, continua abrindo', () => {
  for (const fight of [true, false]) {
    const plan = JSON.parse(exampleFor('anime', { about: '', json: '{}' }, 'English', fight).json)
    assert.ok(plan.shots.every((/** @type {any} */ s) => s.end), 'o exemplo tem o fim em todo plano')
    const seconds = plan.shots.reduce((/** @type {number} */ n, /** @type {any} */ s) => n + s.seconds, 0)
    const ok = readDirector(JSON.stringify(plan), { seconds, studio: 'anime', fight })
    assert.deepEqual(ok.errors ?? [], [])
    assert.equal(ok.plan?.shots[0].end, plan.shots[0].end)
    delete plan.shots[1].end
    assert.match((readDirector(JSON.stringify(plan), { seconds, studio: 'anime', fight }).errors ?? []).join(' '), /Shots 2: write "end"/)
    assert.ok(readDirector(JSON.stringify(plan), { seconds: 0, studio: 'anime' }).plan)
    plan.shots[1].end = 'Rin cai de joelhos com uma mão no chão, ela não tem mais força para lutar'
    assert.match((readDirector(JSON.stringify(plan), { seconds, studio: 'anime', fight }).errors ?? []).join(' '), /end/)
  }
})

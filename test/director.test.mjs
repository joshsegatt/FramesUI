import assert from 'node:assert/strict'
import test from 'node:test'
import { castText, checkShotPrompt, directorPrompt, directorSystem, filmSize, frameText, joinPrompt, lastFramePrompt, MAX_IN_SHOT, MAX_SHOT, motionText, placeText, readDirector, readShotCheck, stillPrompt } from '../src/engine/director.mjs'

const good = {
  title: 'A Porta',
  logline: 'Uma astronauta acha uma porta de luz no deserto.',
  genre: 'scifi',
  look: 'anamorphic 35mm film, desaturated ochre and teal palette, hard low sun, long shadows, mysterious mood',
  cast: [{ id: 'mara', name: 'Mara', look: 'a woman in her thirties, short dark hair, worn white spacesuit with orange stripes, no helmet' }],
  places: [{ id: 'desert', name: 'Deserto', look: 'an endless sand desert with low dunes at sunset, a tall door of white light standing alone' }],
  shots: [
    { seconds: 4, size: 'wide', camera: 'static', place: 'desert', cast: ['mara'], action: 'Mara walks slowly across the dunes toward the glowing door', beat: 'Ela acha a porta', after: 'continue' },
    { seconds: 3, size: 'close', camera: 'push_in', place: 'desert', cast: ['mara'], action: 'Mara stops and stares at the light, breathing hard', beat: 'Medo', after: 'cut' },
    { seconds: 4, size: 'medium', camera: 'tracking', place: 'desert', cast: ['mara'], action: 'Mara steps into the door and the light swallows her', beat: 'Ela atravessa', after: 'continue' },
  ],
}

test('diretor: roteiro certo sai limpo, com os ids do app no lugar dos do modelo', () => {
  const r = readDirector('aqui:\n```json\n' + JSON.stringify(good) + '\n```', { seconds: 12 })
  assert.ok(r.plan, JSON.stringify(r.errors))
  assert.deepEqual(r.plan.cast.map(c => c.id), ['c1'])
  assert.deepEqual(r.plan.places.map(p => p.id), ['p1'])
  assert.deepEqual(r.plan.shots[0].cast, ['c1'], 'o plano aponta para o id do app')
  assert.equal(r.plan.shots[0].place, 'p1')
  assert.equal(r.plan.shots[2].after, 'cut', 'o último plano não tem seguinte para continuar')
  assert.equal(Object.hasOwn(r.plan.cast[0], 'said'), false, 'o id do modelo não fica no documento')
})

test('diretor: os problemas voltam em inglês para o modelo corrigir', () => {
  const bad = {
    ...good,
    look: 'filme com cores quentes e luz dourada no fim da tarde',
    places: [...good.places, { id: 'city', name: 'Cidade', look: 'a busy night street with neon lights and wet asphalt' }],
    shots: [
      { ...good.shots[0], camera: 'zoom_crazy', after: 'continue' },
      { ...good.shots[1], place: 'city', cast: ['mara', 'ghost'] },
      { ...good.shots[2], action: 'Mara holds a sign that says "help"' },
    ],
  }
  const r = readDirector(JSON.stringify(bad), { seconds: 12 })
  assert.ok(r.errors)
  const all = r.errors.join('\n')
  assert.match(all, /"look" must be in English/)
  assert.match(all, /Shot 1: "camera" must be one of/)
  assert.match(all, /Shot 1: "continue" needs the next shot in the same place/)
  assert.match(all, /Shot 2: "cast" must only use the character ids/)
  assert.match(all, /Shot 3: "action" must not ask for words/)
})

test('diretor: segundos fora da faixa vão ao mais perto; soma muito longe do pedido volta ao modelo', () => {
  const long = { ...good, shots: good.shots.map(s => ({ ...s, seconds: 20 })) }
  const r = readDirector(JSON.stringify(long), { seconds: 15 })
  assert.ok(r.plan, JSON.stringify(r.errors))
  assert.ok(r.plan.shots.every(s => s.seconds === MAX_SHOT))
  const short = readDirector(JSON.stringify(good), { seconds: 30 })
  assert.match(String(short.errors), /add up to 11 seconds; they must add up to about 30/)
})

test('diretor: tema recusado, cena insegura e plano com gente demais', () => {
  assert.equal(readDirector('{"refuse": "Não faço isso."}', { seconds: 12 }).refused, 'Não faço isso.')
  const unsafe = readDirector(JSON.stringify({ ...good, shots: [good.shots[0], { ...good.shots[1], action: 'Mara lies naked on the sand' }] }), { seconds: 7 })
  assert.match(String(unsafe.errors), /must stay safe to publish/)
  const many = { ...good, cast: [...good.cast, { id: 'b', name: 'Bo', look: 'a tall old man with a white beard and a long gray coat' }, { id: 'c', name: 'Cy', look: 'a young boy with curly red hair and a yellow raincoat' }] }
  many.shots = [{ ...good.shots[0], cast: ['mara', 'b', 'c'] }, good.shots[1], good.shots[2]]
  assert.match(String(readDirector(JSON.stringify(many), { seconds: 12 }).errors), new RegExp(`at most ${MAX_IN_SHOT} characters`))
})

test('diretor: pedido e regras levam idioma, duração e formato', () => {
  assert.match(directorSystem({ lang: 'Brazilian Portuguese' }), /"beat" are in Brazilian Portuguese/)
  const p = directorPrompt('uma astronauta no deserto', '9:16', 30)
  assert.match(p, /about 30 seconds in total, in about 8 shots/)
  assert.match(p, /vertical, for reels/)
  assert.deepEqual(filmSize('9:16'), [704, 1280], 'o quadro tem o tamanho do vídeo do Wan')
})

test('diretor: textos do Klein e do Wan levam o visual do filme e nenhuma letra', () => {
  const { plan } = /** @type {any} */ (readDirector(JSON.stringify(good), { seconds: 12 }))
  assert.match(castText(plan.cast[0], plan.look), /^Character reference sheet of one single person: a woman in her thirties/)
  assert.match(placeText(plan.places[0], plan.look), /Nobody in the picture/)
  const frame = frameText(plan, plan.shots[1], true)
  assert.match(frame, /close-up on the face/)
  assert.match(frame, /Mara \(the person in image 1\) is a woman/)
  assert.match(frame, /Look: anamorphic 35mm film/)
  assert.match(frame, /no letters/)
  const motion = motionText(plan, plan.shots[1])
  assert.match(motion, /The camera slowly pushes in toward the subject/)
  assert.match(checkShotPrompt(plan, plan.shots[1]), /Image 1: the sheet of Mara/)
})

test('diretor: quadro com referências usa as folhas; sem referência, o Klein do zero', () => {
  const refs = stillPrompt({ text: 'x', encoder: 'enc', seed: 1, width: 704, height: 1280, refs: [{ image: 'sheet.png', width: 1344, height: 768, kind: 'character' }] })
  assert.equal(refs.ref1In.inputs.image, 'sheet.png')
  assert.equal(refs.save.inputs.filename_prefix, 'Frames_director')
  const plain = stillPrompt({ text: 'x', encoder: 'enc', seed: 1, width: 1344, height: 768, refs: [] })
  assert.equal(plain.start.inputs.width, 1344)
  assert.equal(plain.save.inputs.filename_prefix, 'Frames_director')
})

test('diretor: último quadro e montagem leem da pasta de resultados', () => {
  const last = lastFramePrompt('Frames_video_00001_.mp4', 4)
  assert.equal(last.video.inputs.file, 'Frames_video_00001_.mp4 [output]')
  assert.equal(last.last.inputs.batch_index, 96, '4 s a 24 por segundo: o quadro 97 é o último')
  const film = joinPrompt(['a.mp4', 'b.mp4', 'c.mp4'])
  assert.deepEqual(film.join.inputs['videos.video2'], ['shot2', 0])
  assert.equal(film.shot1.inputs.file, 'b.mp4 [output]')
  assert.throws(() => joinPrompt(['a.mp4']))
})

test('diretor: resposta da conferência', () => {
  assert.deepEqual(readShotCheck('<think>hm</think>{"ok": false, "why": "other hair"}'), { ok: false, why: 'other hair' })
  assert.equal(readShotCheck('sim'), null)
  assert.equal(readShotCheck('{"ok": "yes"}'), null)
})

test('diretor: a conferência lê o roteiro como a pessoa escreveu, sem pedir inglês, e a segurança continua', () => {
  const pt = { ...good, shots: [{ ...good.shots[0], action: 'Mara anda com o cachorro na rua e olha para a porta de luz que está no deserto' }, good.shots[1], good.shots[2]] }
  assert.match(String(readDirector(JSON.stringify(pt), { seconds: 12 }).errors), /must be in English/)
  assert.ok(readDirector(JSON.stringify(pt), { seconds: 12, english: false }).plan)
  const unsafe = { ...pt, shots: [{ ...pt.shots[0], action: 'Mara lies naked on the sand' }, good.shots[1]] }
  assert.match(String(readDirector(JSON.stringify(unsafe), { seconds: 7, english: false }).errors), /must stay safe/)
})

test('diretor: id do modelo fora de ordem aponta para o personagem certo; soma não conferida no roteiro editado', () => {
  const swapped = { ...good, cast: [{ id: 'c2', name: 'Ana', look: good.cast[0].look }, { id: 'c1', name: 'Bo', look: 'a tall old man with a white beard and a long gray coat' }], shots: good.shots.map(s => ({ ...s, cast: ['c2'] })) }
  const r = readDirector(JSON.stringify(swapped), { seconds: 12 })
  assert.deepEqual(r.plan?.shots[0].cast, ['c1'], 'o "c2" do modelo é a Ana, o primeiro da lista')
  const long = { ...good, shots: [...good.shots, ...good.shots, ...good.shots].map(s => ({ ...s, seconds: 5, after: 'cut' })) }
  assert.ok(readDirector(JSON.stringify(long), { seconds: 0 }).plan, '45 s editados pela pessoa passam')
})

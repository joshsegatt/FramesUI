import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { CAMERAS, checkPlacePrompt, checkPlaceSystem, clipEndPrompt, DRIFT_NEGATIVE, LOOK_KEYS, LOOKS, readPlaceCheck, restyle, settingText, SIZES } from '../src/engine/director.mjs'
import { brainGraph } from '../src/engine/agent.mjs'
import { unsafeScene } from '../src/engine/carousel.mjs'
import { keepLost, keepNext, withSong, bestTake, frameOdd, graveShots, settleOrders, verdictOf, withUnseen, clipDue, editKept, frameDue, frameWaits, keepVersion, markShot, pickVersion, reviewOf, versionsOf, withSheet, isStill, sameAction, strayedBefore, castText, checkShotPrompt, describe, keepSaved, readElement, REQUIRED_TRAITS, directorPrompt, directorSystem, dropShot, duplicateShot, editShot, filmSize, frameText, leftToRight, sidesText, joinPrompt, lastFramePrompt, MAX_IN_SHOT, MAX_SHOT, MAX_SHOTS, motionText, moveShot, MAX_TAKES, placeCrop, placeText, readDirector, readFlawsCheck, readShotCheck, stillPrompt, takesOf, withTake } from '../src/engine/director.mjs'

const good = {
  title: 'A Porta',
  logline: 'Uma astronauta acha uma porta de luz no deserto.',
  genre: 'scifi',
  look: 'anamorphic 35mm film, desaturated ochre and teal palette, hard low sun, long shadows, mysterious mood',
  cast: [
    {
      id: 'mara',
      name: 'Mara',
      look: 'a determined woman astronaut in her thirties',
      traits: { face: 'oval face, small scar on the left eyebrow', skin: 'warm light olive skin', eyes: 'dark brown almond eyes', hair: 'short black chin-length bob', outfit: 'worn white spacesuit with orange stripes, no helmet', feet: 'heavy white space boots', movement: 'long careful steps' },
    },
  ],
  places: [{ id: 'desert', name: 'Deserto', look: 'an endless sand desert with low dunes at sunset, a tall door of white light standing alone' }],
  shots: [
    { seconds: 4, size: 'wide', camera: 'static', place: 'desert', cast: ['mara'], action: 'Mara runs across the dunes toward the glowing door', peak: 'the light bursts out and throws the sand into the air', beat: 'Ela acha a porta', after: 'continue' },
    { seconds: 3, size: 'close', camera: 'push_in', place: 'desert', cast: ['mara'], action: 'Mara stops and stares at the light, breathing hard', peak: 'the light bursts out and throws the sand into the air', beat: 'Medo', after: 'cut' },
    { seconds: 4, size: 'medium', camera: 'tracking', place: 'desert', cast: ['mara'], action: 'Mara steps into the door and the light swallows her', peak: 'the light bursts out and throws the sand into the air', beat: 'Ela atravessa', after: 'continue' },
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
  assert.match(castText(plan.cast[0], plan.look), /^Character reference sheet of one single person: a determined woman astronaut in her thirties; face oval face/)
  assert.match(placeText(plan.places[0], plan.look), /Nobody in the picture/)
  const frame = frameText(plan, plan.shots[1], true)
  // O plano fechado começa pelo corte, sem corpo nem pés na ficha e com o lugar desfocado no fundo.
  assert.match(frame, /tight close-up portrait of the face of Mara/)
  assert.doesNotMatch(frame, /; body |; feet /)
  assert.match(frame, /completely out of focus/)
  assert.match(frame, /Mara \(the person in image 1\): a determined woman astronaut/)
  assert.match(frame, /Look: anamorphic 35mm film/)
  assert.match(frame, /no letters/)
  const motion = motionText(plan, plan.shots[1])
  // No plano fechado o vídeo não descreve o lugar nem a roupa: com eles a câmera se afastava até o corpo inteiro.
  assert.match(motion, /^Tight close-up: the face of Mara fills the picture/)
  assert.doesNotMatch(motion, /sand desert|outfit|white spacesuit/)
  assert.match(motionText(plan, { ...plan.shots[1], camera: 'pull_out' }), /slowly pulls back[\s\S]*/, 'quem pede para afastar, afasta')
  assert.match(motionText(plan, { ...plan.shots[1], size: 'medium' }), /The camera slowly pushes in toward the subject/)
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
  const last = lastFramePrompt('Frames_video_00001_.mp4')
  assert.equal(last.video.inputs.file, 'Frames_video_00001_.mp4 [output]')
  assert.ok(last.last.inputs.batch_index >= 240 * 25, 'além do fim: o nó do motor para no último quadro, em qualquer taxa')
  const film = joinPrompt(['a.mp4', 'b.mp4', 'c.mp4'])
  assert.deepEqual(film.join.inputs['videos.video2'], ['shot2', 0])
  assert.equal(film.shot1.inputs.file, 'b.mp4 [output]')
  assert.throws(() => joinPrompt(['a.mp4']))
})

test('diretor: resposta da conferência', () => {
  const person = (/** @type {object} */ x) => JSON.stringify({ people: [{ name: 'Mara', hair: 'same', clothes: 'hidden', person: 'same', seen: 1, ...x }], broken: false, why: '' })
  assert.deepEqual(readShotCheck(`<think>hm</think>${person({})}`), { ok: true, why: '' })
  assert.deepEqual(readShotCheck(person({ hair: 'different' })), { ok: false, why: 'Mara: other hair' })
  assert.match(String(readShotCheck(person({ seen: 2 }))?.why), /appears 2 times/)
  assert.deepEqual([{ seen: 2 }, { seen: 0 }, { person: 'different' }, { clothes: 'different' }].map(p => !!readShotCheck(person(p))?.grave), [true, true, true, false])
  assert.equal(readShotCheck(person({ seen: 0 }), 'extreme_close')?.grave, undefined)
  assert.equal(readShotCheck(person({ seen: 0 }))?.ok, false, 'faltou a pessoa')
  assert.equal(readShotCheck(person({ seen: 0 }), 'extreme_close')?.ok, true, 'num detalhe ela pode não aparecer')
  assert.equal(readShotCheck(person({}).replace('"broken":false', '"broken":true'))?.ok, false)
  assert.equal(readShotCheck('sim'), null)
  assert.equal(readShotCheck('{"ok": true}'), null)
})

test('diretor: a conferência lê o roteiro como a pessoa escreveu, sem pedir inglês, e a segurança continua', () => {
  const pt = { ...good, shots: [{ ...good.shots[0], action: 'Mara anda com o cachorro na rua e olha para a porta de luz que está no deserto' }, good.shots[1], good.shots[2]] }
  assert.match(String(readDirector(JSON.stringify(pt), { seconds: 12 }).errors), /must be in English/)
  assert.ok(readDirector(JSON.stringify(pt), { seconds: 12, english: false }).plan)
  const unsafe = { ...pt, shots: [{ ...pt.shots[0], action: 'Mara lies naked on the sand' }, good.shots[1]] }
  assert.match(String(readDirector(JSON.stringify(unsafe), { seconds: 7, english: false }).errors), /must stay safe/)
})

test('diretor: id do modelo fora de ordem aponta para o personagem certo; soma não conferida no roteiro editado', () => {
  const swapped = { ...good, cast: [{ id: 'c2', name: 'Ana', look: good.cast[0].look, traits: good.cast[0].traits }, { id: 'c1', name: 'Bo', look: 'a tall old man with a white beard', traits: { ...good.cast[0].traits, outfit: 'a long gray coat' } }], shots: good.shots.map(s => ({ ...s, cast: ['c2'] })) }
  const r = readDirector(JSON.stringify(swapped), { seconds: 12 })
  assert.deepEqual(r.plan?.shots[0].cast, ['c1'], 'o "c2" do modelo é a Ana, o primeiro da lista')
  const long = { ...good, shots: [...good.shots, ...good.shots, ...good.shots].map(s => ({ ...s, seconds: 5, after: 'cut' })) }
  assert.ok(readDirector(JSON.stringify(long), { seconds: 0 }).plan, '45 s editados pela pessoa passam')
})

// A mesa do Studio: o que foi feito anda com o plano; o que deixa de valer sai.
const desk = () => ({
  plan: {
    shots: [
      { place: 'p1', after: 'continue', action: 'a' },
      { place: 'p1', after: 'cut', action: 'b' },
      { place: 'p2', after: 'cut', action: 'c' },
      { place: 'p1', after: 'cut', action: 'd' },
    ],
  },
  frames: ['f0', 'f1', 'f2', 'f3'],
  odd: [null, 'x', null, null],
  clips: ['v0', 'v1', 'v2', 'v3'],
  film: 'film',
})

test('mesa: mover leva quadro e vídeo junto; quem continua de outro vizinho perde os dele; o filme sai', () => {
  const r = moveShot(desk(), 3, 2)
  assert.deepEqual(r.plan.shots.map(s => s.action), ['a', 'b', 'd', 'c'])
  assert.deepEqual(r.frames, ['f0', 'f1', 'f3', 'f2'])
  assert.deepEqual(r.clips, ['v0', 'v1', 'v3', 'v2'])
  assert.equal(r.film, undefined)
  // O plano 1 continuava no 2: tirar o 2 do lugar dele faz o 1 continuar em outro, que perde o quadro (era o último do vídeo do 1).
  const s = moveShot(desk(), 1, 3)
  assert.deepEqual(s.plan.shots.map(x => x.action), ['a', 'c', 'd', 'b'])
  assert.equal(s.plan.shots[0].after, 'cut', 'continuar num plano de outro lugar vira corte')
  assert.deepEqual(s.frames, ['f0', 'f2', 'f3', 'f1'])
  // Agora d (p1) vai antes de b (p1); continuar entre eles exige escolher de novo, nada continua sozinho.
  assert.ok(s.plan.shots.every((x, k, all) => x.after !== 'continue' || all[k + 1]?.place === x.place))
  const same = desk()
  assert.equal(moveShot(same, 1, 1), same, 'mesmo lugar não muda nada')
  assert.equal(moveShot(same, 2, 9), same, 'posição fora do filme não muda nada')
})

test('mesa: mover o plano que continua para outro vizinho apaga o quadro dele', () => {
  const d = desk()
  d.plan.shots[2] = { place: 'p1', after: 'cut', action: 'c' }
  d.plan.shots[3] = { place: 'p1', after: 'cut', action: 'd' }
  // b continuava de a; leva c para entre a e b: c passa a continuar de a (sem quadro) e b não continua mais de ninguém.
  const r = moveShot(d, 2, 1)
  assert.deepEqual(r.plan.shots.map(x => x.action), ['a', 'c', 'b', 'd'])
  assert.equal(r.frames[1], null)
  assert.equal(r.clips[1], null)
  assert.equal(r.frames[2], 'f1', 'b agora começa num corte e o quadro dele ainda serve')
})

test('mesa: duplicar põe a cópia sem nada feito logo depois, e quem continuava da original passa a continuar da cópia', () => {
  const r = duplicateShot(desk(), 0)
  assert.deepEqual(r.plan.shots.map(s => s.action), ['a', 'a', 'b', 'c', 'd'])
  assert.deepEqual(r.frames, ['f0', null, null, 'f2', 'f3'], 'b continuava de a; agora continua da cópia e perde o quadro')
  assert.deepEqual(r.clips, ['v0', null, null, 'v2', 'v3'])
  let full = desk()
  for (let k = 0; k < 20; k++) full = duplicateShot(full, 0)
  assert.equal(full.plan.shots.length, 8)
  full = { ...full, plan: { ...full.plan, studio: 'drama' } }
  for (let k = 0; k < 20; k++) full = duplicateShot(full, 0)
  assert.equal(full.plan.shots.length, MAX_SHOTS, 'o episódio do Drama curto')
})

test('mesa: tirar um plano deixa pelo menos 2, e o que continuava nele vira corte', () => {
  const r = dropShot(desk(), 1)
  assert.deepEqual(r.plan.shots.map(s => s.action), ['a', 'c', 'd'])
  assert.equal(r.plan.shots[0].after, 'cut')
  const two = dropShot(dropShot(desk(), 0), 0)
  assert.equal(dropShot(two, 0), two)
})

test('mesa: mudar um plano apaga o que foi feito dele e do seguinte que continuava; só o corte não apaga o próprio quadro', () => {
  const r = editShot(desk(), 0, { action: 'outra' })
  assert.deepEqual(r.frames, [null, null, 'f2', 'f3'])
  assert.equal(r.odd[1], null)
  const c = editShot(desk(), 0, { after: 'cut' })
  assert.deepEqual(c.frames, ['f0', null, 'f2', 'f3'], 'o plano 2 precisa do primeiro quadro próprio agora')
  const k = editShot(desk(), 2, { action: 'x' })
  assert.deepEqual(k.frames, ['f0', 'f1', null, 'f3'])
  // Mudar o lugar do plano 2 para outro: a continuação do 1 para o 2 vira corte.
  const p = editShot(desk(), 1, { place: 'p9' })
  assert.equal(p.plan.shots[0].after, 'cut')
})

test('ficha: o roteiro novo exige os itens principais; o editado e os filmes de antes passam sem ficha', () => {
  const noHair = { ...good, cast: [{ ...good.cast[0], traits: { ...good.cast[0].traits, hair: '' } }] }
  assert.match(String(readDirector(JSON.stringify(noHair), { seconds: 12 }).errors), /Character c1: "traits.hair" is required/)
  const old = { ...good, cast: [{ id: 'mara', name: 'Mara', look: 'a woman in a white spacesuit' }] }
  const r = readDirector(JSON.stringify(old), { seconds: 0 })
  assert.ok(r.plan, JSON.stringify(r.errors))
  assert.equal(r.plan.cast[0].traits, undefined)
  const pt = { ...good, cast: [{ ...good.cast[0], traits: { ...good.cast[0].traits, hair: 'ela tem o cabelo preto e curto, com uma franja que cobre a testa' } }] }
  assert.match(String(readDirector(JSON.stringify(pt), { seconds: 12 }).errors), /"traits.hair" must be in English/)
  assert.deepEqual(REQUIRED_TRAITS, ['face', 'skin', 'eyes', 'hair', 'outfit'])
})

test('ficha: entra na folha, no quadro, no vídeo e na conferência', () => {
  const { plan } = readDirector(JSON.stringify(good), { seconds: 12 })
  const mara = plan.cast[0]
  assert.equal(describe(mara, ['hair', 'feet']), 'a determined woman astronaut in her thirties; hair short black chin-length bob; feet heavy white space boots')
  assert.match(castText(mara, plan.look), /skin warm light olive skin; eyes dark brown almond eyes; hair short black/)
  assert.match(castText(mara, plan.look), /five fingers/)
  assert.doesNotMatch(castText(mara, plan.look), /movement/, 'a folha é parada: o jeito de andar vai só no vídeo')
  assert.match(frameText(plan, plan.shots[0], true), /Mara \(the person in image 1\): .*outfit worn white spacesuit/)
  assert.match(motionText(plan, plan.shots[0]), /Mara: .*movement long careful steps/)
  assert.match(checkShotPrompt(plan, plan.shots[0]), /Mara: .*skin warm light olive skin.*outfit worn white spacesuit/)
  // Sem ficha (filme de antes): só a descrição, como era.
  assert.equal(describe({ id: 'c1', name: 'X', look: 'a tall man.' }, ['hair']), 'a tall man')
})

test('ficha: personagens salvos vão ao modelo com nome, descrição e ficha', () => {
  const p = directorPrompt('um filme', '9:16', 15, [{ kind: 'cast', name: 'Mara', look: 'a woman', traits: { hair: 'short bob' } }, { kind: 'places', name: 'Deserto', look: 'dunes' }])
  assert.match(p, /Use these saved characters and places/)
  assert.match(p, /"cast":\[\{"name":"Mara","look":"a woman","traits":\{"hair":"short bob"\}\}\]/)
  assert.match(p, /"places":\[\{"name":"Deserto","look":"dunes"\}\]/)
  assert.doesNotMatch(directorPrompt('um filme', '9:16', 15), /saved/)
})

test('elementos: o salvo é conferido, e o roteiro fica com a ficha salva do personagem de mesmo nome', () => {
  assert.equal(readElement({ kind: 'x', name: 'a', look: 'b' }).error, 'kind must be cast or places')
  assert.ok(readElement({ kind: 'cast', name: 'Mara', look: 'a woman holding a sign that says hello' }).error)
  const ok = readElement({ id: 'e/1', kind: 'cast', name: ' Mara ', look: 'a woman', traits: { hair: 'short bob', wings: 'x' }, sheet: 'Frames_director_00001_.png' })
  assert.deepEqual(ok.element, { id: 'e1', kind: 'cast', name: 'Mara', look: 'a woman', traits: { hair: 'short bob' }, sheet: 'Frames_director_00001_.png' })
  const { plan } = readDirector(JSON.stringify(good), { seconds: 12 })
  const kept = keepSaved(plan, [{ kind: 'cast', name: 'mara', look: 'the saved Mara', traits: { hair: 'long red braid' } }, { kind: 'places', name: 'Deserto', look: 'the saved desert' }])
  assert.equal(kept.cast[0].look, 'the saved Mara')
  assert.deepEqual(kept.cast[0].traits, { hair: 'long red braid' })
  assert.equal(kept.places[0].look, 'the saved desert')
  assert.equal(kept.cast[0].id, 'c1', 'o id do filme continua')
})

test('elementos: personagem salvo antes da ficha volta sem ficha, não com a que o roteiro novo inventou', () => {
  const plan = readDirector(JSON.stringify(good), { seconds: 12 }).plan
  assert.ok(plan.cast[0].traits?.hair, 'o roteiro novo escreveu a ficha')
  const kept = keepSaved(plan, [{ kind: 'cast', name: 'Mara', look: 'the saved Mara' }])
  assert.equal(kept.cast[0].look, 'the saved Mara')
  assert.equal(kept.cast[0].traits, undefined)
  assert.ok(!('traits' in kept.cast[0]))
  assert.doesNotMatch(describe(kept.cast[0], ['face', 'hair', 'outfit']), /chin-length bob|spacesuit/)
  assert.deepEqual(keepSaved(plan, []).cast[0].traits, plan.cast[0].traits, 'sem elemento salvo, nada muda')
})

test('elementos: a voz é guardada com o personagem e vale no drama seguinte; sem voz salva, fica a do roteiro', () => {
  const saved = readElement({ kind: 'cast', name: 'Mara', look: 'a woman', voice: '  low, hoarse voice of a tired woman ' }).element
  assert.equal(saved?.voice, 'low, hoarse voice of a tired woman')
  assert.ok(!('voice' in (readElement({ kind: 'places', name: 'Deserto', look: 'a desert', voice: 'x' }).element ?? {})), 'lugar não fala')
  assert.ok(!('voice' in (readElement({ kind: 'cast', name: 'Mara', look: 'a woman' }).element ?? {})))
  const read = readDirector(JSON.stringify(good), { seconds: 12 }).plan
  const drama = { ...read, studio: /** @type {const} */ ('drama'), cast: read.cast.map(c => ({ ...c, voice: 'bright young voice' })) }
  assert.equal(keepSaved(drama, [saved]).cast[0].voice, saved.voice)
  assert.equal(keepSaved(drama, [{ kind: 'cast', name: 'Mara', look: 'a woman' }]).cast[0].voice, 'bright young voice')
  assert.ok(!('voice' in keepSaved(read, [saved]).cast[0]), 'só o drama tem voz')
})

test('ficha: altura em polegadas quebra o JSON, e o erro diz ao modelo o que consertar', () => {
  const answer = JSON.stringify(good).replace('"face":', '"body":"slim, 5\'2"","face":')
  const r = readDirector(answer, { seconds: 12 })
  assert.match(String(r.errors), /must not contain a double quote: write sizes and heights in words/)
  assert.match(directorSystem({ lang: 'French' }), /"body": "<height and build in words, no numbers or units>"/)
})

test('studio: o look pronto troca o do filme e tira o que foi feito no de antes; a folha de personagem salvo fica, a de lugar sai', () => {
  const doc = {
    plan: { ...good, shots: good.shots.map(s => ({ ...s })) },
    sheets: { mara: 'Frames_mara.png', desert: 'Frames_desert.png' },
    elements: { mara: 'el1', desert: 'el2' },
    frames: good.shots.map((_, i) => `f${i}.png`),
    odd: good.shots.map(() => 'x'),
    clips: good.shots.map((_, i) => `c${i}.mp4`),
    film: 'film.mp4',
  }
  const next = restyle(doc, LOOKS.noir)
  assert.equal(next.plan.look, LOOKS.noir)
  assert.deepEqual(next.sheets, { mara: 'Frames_mara.png' })
  assert.ok(next.frames.every(f => f === null) && next.clips.every(c => c === null) && next.odd.every(o => o === null))
  assert.equal(next.film, undefined)
  assert.equal(next.plan.shots.length, good.shots.length)
  // O mesmo look, ou um vazio, não mexe em nada (nem tira o que foi feito).
  assert.equal(restyle(doc, good.look), doc)
  assert.equal(restyle(doc, '   '), doc)
  // Sem elementos salvos, toda folha sai.
  assert.deepEqual(restyle({ ...doc, elements: undefined }, LOOKS.neon).sheets, {})
})

test('studio: os looks prontos são inglês, sem letra na tela e passam pela mesma barreira das cenas', () => {
  assert.equal(LOOK_KEYS.length, 8)
  for (const k of LOOK_KEYS) {
    const t = LOOKS[k]
    assert.ok(t.split(/\s+/).length >= 10 && t.split(/\s+/).length <= 30, `${k}: 10 a 30 palavras, como o look do roteiro`)
    assert.doesNotMatch(t, /\b(text|letters?|words?|logo|caption|subtitle)\b/i, k)
    assert.ok(!unsafeScene(t), k)
  }
})

test('studio: todo look, enquadramento e movimento de câmera tem o recurso feito no app, com a origem', () => {
  const dir = new URL('../src/renderer/assets/studio/', import.meta.url)
  const origin = JSON.parse(readFileSync(new URL('origem.json', dir), 'utf8'))
  const need = [...LOOK_KEYS.map(k => `look-${k}.jpg`), ...SIZES.map(k => `size-${k}.jpg`), ...CAMERAS.flatMap(k => [`camera-${k}.mp4`, `camera-${k}.jpg`])]
  for (const file of need) {
    assert.ok(existsSync(new URL(file, dir)), `falta ${file} (node scripts/studio-media.mjs)`)
    const key = file.replace(/\.(jpg|mp4)$/, '')
    assert.match(origin[key]?.origin ?? '', /Gerada pelo motor do FramesUI/, `origem de ${key}`)
  }
  // Os cartões que só tinham imagem ganham vídeo, com a origem dele ao lado da da imagem.
  for (const key of ['anime', 'drama']) {
    assert.ok(existsSync(new URL(`${key}.mp4`, dir)), `falta ${key}.mp4`)
    assert.match(origin[key]?.video ?? '', /Wan 2\.2/, `origem do vídeo de ${key}`)
  }
  // As cenas próprias dos cartões (scripts/studio-scenes.mjs); a do Drama fica na página Som. Os outros cartões usam a vitrine.
  for (const key of ['anime', 'drama', 'clip']) {
    for (const ext of ['mp4', 'jpg']) assert.ok(existsSync(new URL(`card-${key}.${ext}`, dir)), `falta card-${key}.${ext} (node scripts/studio-scenes.mjs)`)
    assert.match(origin[`card-${key}`]?.origin ?? '', /Gerada pelo motor do FramesUI.*LTX-2\.3/, `origem de card-${key}`)
    assert.ok(!unsafeScene(`${origin[`card-${key}`].prompt} ${origin[`card-${key}`].motion}`), `card-${key} passa pela barreira das cenas`)
  }
})

test('lugar: o vídeo do Wan leva o lugar do plano, e o quadro do Klein diz o lugar logo depois da ação, antes do elenco', () => {
  const plan = readDirector(JSON.stringify(good), { seconds: 11 }).plan
  const place = plan.places[0]
  const motion = motionText(plan, plan.shots[2])
  assert.ok(motion.includes(`Setting: ${place.look}.`), motion)
  assert.match(motion, /stays in this same place/)
  const frame = frameText(plan, plan.shots[0], true)
  const at = (/** @type {string} */ t) => frame.indexOf(t)
  assert.ok(at(plan.shots[0].action) >= 0 && at(plan.shots[0].action) < at(settingText(place)) && at(settingText(place)) < at('Mara (the person in image 1)'), frame)
  // O lugar aparece uma vez só no quadro (antes ia no fim, como "Setting").
  assert.equal(frame.split(place.look).length - 1, 1)
  // Plano sem lugar conhecido: nada de frase vazia.
  const lost = { ...plan, places: [] }
  assert.doesNotMatch(motionText(lost, plan.shots[0]), /Setting/)
  assert.doesNotMatch(frameText(lost, plan.shots[0]), /Setting/)
  assert.match(DRIFT_NEGATIVE, /scene change/)
})

test('lugar: o roteiro pede objeto com o nome do lugar, e o exemplo segue a regra', () => {
  const system = directorSystem({ lang: 'English' })
  assert.match(system, /same words as in that place's "look"/)
  const example = JSON.parse(system.slice(system.indexOf('Example (English, 15 seconds): ') + 'Example (English, 15 seconds): '.length))
  for (const s of example.shots) if (/\bdoor\b/.test(s.action)) assert.match(s.action, /door of white light/, s.action)
  assert.ok(readDirector(JSON.stringify(example), { seconds: 15 }).plan)
})

test('lugar: a conferência lê "same", aceita o pensamento antes e recusa o que não tem resposta', () => {
  assert.deepEqual(readPlaceCheck('{"same": false, "why": "a white indoor room"}'), { ok: false, why: 'a white indoor room' })
  assert.deepEqual(readPlaceCheck('<think>{"same": false}</think> ok: {"same": true, "why": ""}'), { ok: true, why: '' })
  assert.equal(readPlaceCheck('{"ok": true}'), null)
  assert.equal(readPlaceCheck('sim'), null)
  assert.equal(readPlaceCheck('{"same": "yes"}'), null)
  assert.match(checkPlaceSystem, /Image 1 is the place/)
  assert.match(checkPlacePrompt({ id: 'p1', name: 'x', look: 'a rainy street at night.' }), /"a rainy street at night"/)
  // O último quadro conferido não vai para os resultados com o nome dos quadros do Diretor.
  assert.equal(clipEndPrompt('Frames_video_00001_.mp4', 4).save.inputs.filename_prefix, 'Frames_check')
})

test('lugar: o modelo que vê olha um quadro de um vídeo sem arquivo novo (LoadVideo e ImageFromBatch)', () => {
  const g = brainGraph('qwen.safetensors', 'qwen3_vl', 'sys', 'p', { images: [{ file: 'place.png', mp: 0.5 }, { file: 'clip.mp4', frame: 96, mp: 0.5 }] })
  assert.deepEqual(g.see1, { class_type: 'LoadImage', inputs: { image: 'place.png [output]' } })
  assert.deepEqual(g.video2, { class_type: 'LoadVideo', inputs: { file: 'clip.mp4 [output]' } })
  assert.deepEqual(g.see2, { class_type: 'ImageFromBatch', inputs: { image: ['parts2', 0], batch_index: 96, length: 1 } })
  assert.deepEqual(g.write.inputs['images.image2'], ['small2', 0])
  assert.equal(g.small2.inputs.megapixels, 0.5)
})

test('lugar: o vídeo que saiu do lugar fica marcado no filme, entre uma rodada e outra, até ser trocado', () => {
  // Plano 0 continua no 1; o vídeo v0 saiu do lugar duas vezes (a tela guarda o arquivo em strayed).
  const d = { ...desk(), clips: ['v0', null, 'v2', 'v3'], frames: ['f0', null, 'f2', 'f3'], strayed: ['v0', null, null, null] }
  assert.equal(strayedBefore(d, 1), true, 'o plano 1 ganha quadro novo, não o último quadro de v0')
  assert.equal(strayedBefore(d, 0), false)
  assert.equal(strayedBefore(d, 2), false)
  // O vídeo do plano 0 foi refeito e passou: a marca de antes não vale mais.
  assert.equal(strayedBefore({ ...d, clips: ['v0b', null, 'v2', 'v3'] }, 1), false)
  assert.equal(strayedBefore({ ...d, clips: [null, null, 'v2', 'v3'] }, 1), false)
  // Filme salvo antes da marca.
  const { strayed: _, ...old } = d
  assert.equal(strayedBefore(old, 1), false)
  assert.ok(!('strayed' in moveShot(old, 2, 3)), 'filme sem a marca continua sem ela')
  // Mexer na mesa leva a marca junto com o plano, e ela sai com o vídeo.
  const moved = moveShot(d, 2, 3)
  assert.deepEqual(moved.strayed, ['v0', null, null, null])
  assert.equal(strayedBefore(moved, 1), true)
  assert.deepEqual(editShot(d, 0, { action: 'outra' }).strayed, [null, null, null, null])
  assert.deepEqual(restyle({ ...d, sheets: {}, plan: { ...d.plan, look: 'old', cast: [] } }, 'new look').strayed, [null, null, null, null])
})

test('laudo: reprovado e não conferido aparecem, o aprovado pela pessoa não, e aprovar o quadro não aprova o vídeo', () => {
  const d = { ...desk(), frames: ['f0', 'f1', 'f2', 'f3'], clips: [null, null, null, null], odd: [null, 'gente a mais', null, null] }
  const all = (/** @type {any} */ x) => [0, 1, 2, 3].map(i => verdictOf(x, i))
  assert.deepEqual(all(d), [null, 'bad', null, null])
  const some = withUnseen(withUnseen(d, 'f2', true), 'f0', true)
  assert.deepEqual(all(some), ['unseen', 'bad', 'unseen', null])
  assert.deepEqual(all(withUnseen(some, 'f0', false)), [null, 'bad', 'unseen', null])
  assert.deepEqual(all(markShot(markShot(some, 1, 'ok'), 2, 'ok')), ['unseen', null, null, null])
  // Quadro aprovado, vídeo que saiu do lugar ou que ninguém conferiu.
  const shot = { ...markShot(d, 1, 'ok'), clips: [null, 'v1', null, null], takes: [[{ file: 'f1', odd: 'gente a mais' }]] }
  assert.equal(verdictOf(shot, 1), null)
  assert.equal(verdictOf({ ...shot, odd: [null, 'saiu do lugar', null, null] }, 1), 'bad')
  assert.equal(verdictOf(withUnseen(shot, 'v1', true), 1), 'unseen')
  assert.equal(verdictOf(markShot(withUnseen(shot, 'v1', true), 1, 'ok'), 1), null)
  // Voltar a um desenho que ninguém conferiu: ele continua sem conferência.
  const drawn = withUnseen(withTake(withUnseen(withTake(d, 0, { file: 'a', odd: null }), 'a', true), 0, { file: 'b', odd: null }), 'b', false)
  assert.equal(verdictOf(drawn, 0), null)
  assert.equal(verdictOf(withTake(drawn, 0, { file: 'a', odd: null }), 0), 'unseen')
  // O aviso do vídeo não é do quadro: vale para uma versão de antes, e não fica no vídeo seguinte.
  const old = { ...markShot(withTake(d, 0, { file: 'a', odd: null }), 0, 'ok'), clips: ['v1', null, null, null], odd: ['saiu do lugar', null, null, null], strayed: ['v2', null, null, null] }
  assert.equal(verdictOf(old, 0), 'bad')
  assert.equal(frameOdd(old, 0), null)
  assert.equal(frameOdd({ ...old, takes: [[{ file: 'a', odd: 'gente a mais' }]] }, 0), 'gente a mais')
  // O vídeo pago que chega não apaga o aviso do quadro que ninguém aprovou.
  const paid = settleOrders({ ...d, odd: [null, null, null, null], orders: [null, 'o', null, null], takes: [[{ file: 'f1', odd: 'falta o motorista' }]] }, { o: { state: 'ready', file: 'v' } }, 'x')
  assert.deepEqual([paid.clips[1], paid.odd[1], verdictOf(paid, 1)], ['v', 'falta o motorista', 'bad'])
})

test('defeito grave: segura só o plano por filmar que a pessoa não aprovou, e segue o desenho escolhido', () => {
  const d = { ...desk(), frames: ['f0', 'f1', 'f2', 'f3'], clips: [null, null, null, null], odd: [null, null, null, null], takes: [] }
  const bad = withTake(withTake(withUnseen(d, 'f3', true), 1, { file: 'a', odd: 'falta o motorista', grave: true }), 2, { file: 'b', odd: 'mão a mais', grave: false })
  assert.deepEqual(graveShots(bad), [1])
  assert.deepEqual(graveShots(markShot(bad, 1, 'ok')), [])
  assert.deepEqual(graveShots({ ...bad, clips: [null, 'v1', null, null] }), [], 'já filmado')
  const other = withTake(bad, 1, { file: 'c', odd: null })
  assert.deepEqual(graveShots(other), [])
  assert.deepEqual(graveShots(withTake(other, 1, { file: 'a', odd: 'falta o motorista', grave: true })), [1])
  // Filme de antes desta marca: avisa, sem parar.
  assert.deepEqual(graveShots({ ...d, odd: [null, 'gente a mais', null, null], takes: [[{ file: 'f1', odd: 'gente a mais' }]] }), [])
})

test('quadro: cada plano no mesmo lugar usa outro pedaço da imagem dele, sempre dentro dela', () => {
  const { plan } = /** @type {any} */ (readDirector(JSON.stringify(good), { seconds: 12 }))
  const sheet = { width: 704, height: 1280 }
  assert.equal(placeCrop(plan, 0, sheet), null, 'o primeiro plano aberto mostra o lugar inteiro')
  const shots = ['low', 'high', 'eye', 'dutch', 'low', 'high'].flatMap(angle => ['wide', 'medium', 'close'].map(size => ({ ...plan.shots[0], angle, size })))
  const seen = shots.map((_, n) => placeCrop({ ...plan, shots }, n, sheet))
  for (const c of seen) assert.ok(c && c.x >= 0 && c.y >= 0 && c.x + c.width <= sheet.width && c.y + c.height <= sheet.height && c.width > 300, JSON.stringify(c))
  for (let i = 1; i < seen.length; i++) assert.notDeepEqual(seen[i], seen[i - 1], 'dois planos seguidos nunca partem do mesmo pedaço')
  assert.equal(seen[0]?.y, 0, 'de baixo: o alto do lugar')
  assert.equal(/** @type {any} */ (seen[3]).y + /** @type {any} */ (seen[3]).height, sheet.height, 'de cima: o chão')
  // O pedaço entra no pedido antes de virar referência, e só na imagem que o tem.
  const crop = { x: 10, y: 20, width: 352, height: 640 }
  const g = stillPrompt({ text: 'x', encoder: 'e', seed: 1, width: 704, height: 1280, refs: [{ image: 'a.png', width: 1344, height: 768, kind: 'character' }, { image: 'b.png', width: 704, height: 1280, kind: 'style', crop }] })
  assert.equal(g.ref1Crop, undefined)
  assert.deepEqual(g.ref2Crop, { class_type: 'ImageCrop', inputs: { image: ['ref2In', 0], ...crop } })
  assert.deepEqual(g.ref2Fit.inputs.image, ['ref2Crop', 0])
})

test('quadro: a luta é encenada em profundidade, com quem age primeiro na ação, e a arma só quando existe', () => {
  const cast = [{ id: 'c1', name: 'Rin', look: 'a girl' }, { id: 'c2', name: 'Oni', look: 'a demon' }]
  const shot = { seconds: 2, size: 'wide', camera: 'static', place: 'p1', cast: ['c1', 'c2'], action: 'Oni throws a punch at Rin', beat: '', after: 'cut', fx: 'strike' }
  const plan = /** @type {any} */ ({ studio: 'anime', look: 'phone vertical film, ink lines', cast, places: [{ id: 'p1', name: 'x', look: 'a bridge' }], shots: [shot] })
  assert.match(frameText(plan, plan.shots[0], true), /Oni is close to the camera in the foreground[\s\S]*beyond, Rin faces the camera[\s\S]*Exactly 2 figures/)
  const alone = (/** @type {string} */ action) => frameText(plan, { ...plan.shots[0], cast: ['c1'], action, fx: 'charge' }, true)
  assert.match(alone('Rin raises her sword'), /The sword of Rin is huge/)
  assert.doesNotMatch(alone('Rin clenches her fists'), /sword|weapon/)
  // O mesmo plano fora do Anime não ganha pose de luta, e "phone" no visual não vira tela de celular.
  const film = frameText({ ...plan, studio: undefined }, { ...plan.shots[0], fx: undefined }, true)
  assert.doesNotMatch(film, /Staged in depth/)
  assert.doesNotMatch(film, /phone/)
  assert.match(film, /Look: film, ink lines\./)
  assert.match(frameText({ ...plan, look: 'warm light, a phone on the table' }, plan.shots[0]), /a phone on the table/, 'o telefone que é objeto da cena fica')
})

test('defeitos do desenho: gente, mão e arma a mais; arma só com quem luta sozinho com uma', () => {
  const plan = /** @type {any} */ ({ places: [{ id: 'p1', name: 'x', look: 'a bridge' }, { id: 'p2', name: 'y', look: 'a market full of people' }] })
  const shot = /** @type {any} */ ({ cast: ['c1'], place: 'p1', action: 'Rin raises her sword' })
  const say = (/** @type {object} */ o) => JSON.stringify({ people: 1, extra_hand: false, second_weapon: false, loose_weapon: false, ...o })
  const read = (/** @type {object} */ o, /** @type {object} */ s = {}) => readFlawsCheck(say(o), plan, { ...shot, ...s })
  assert.deepEqual(read({}), [])
  assert.deepEqual(read({ people: 2, extra_hand: true, second_weapon: true, loose_weapon: true }), ['people', 'hand', 'weapon', 'loose'])
  assert.deepEqual(read({ people: 1 }, { cast: ['c1', 'c2'] }), [], 'gente a menos é da conferência do personagem')
  assert.deepEqual(read({ second_weapon: true, loose_weapon: true }, { cast: ['c1', 'c2'] }), [], 'cada um pode ter a sua')
  assert.deepEqual(read({ second_weapon: true }, { action: 'Rin crosses her twin swords' }), [])
  assert.deepEqual(read({ loose_weapon: true }, { action: 'The sword falls from her hand' }), [])
  assert.deepEqual(read({ second_weapon: true }, { action: 'Rin waits' }), [], 'sem arma no roteiro não se cobra arma')
  assert.deepEqual(read({ people: 9 }, { place: 'p2' }), [], 'lugar cheio de gente')
  assert.deepEqual(read({ people: 9 }, { cast: [] }), [])
  assert.equal(readFlawsCheck('the picture is fine', plan, shot), null)
  assert.equal(readFlawsCheck('{"ok": true}', plan, shot), null)
  const crowd = /** @type {any} */ ({ look: 'ink', cast: [{ id: 'c1', name: 'Rin', look: 'a girl' }], places: plan.places, shots: [{ ...shot, seconds: 2, size: 'wide', camera: 'static', after: 'cut' }] })
  assert.match(frameText(crowd, crowd.shots[0]), /Exactly one figure/)
  assert.doesNotMatch(frameText(crowd, { ...crowd.shots[0], place: 'p2' }), /Exactly one figure/)
})

test('desenhos do plano: guardados, trocados, e o vídeo que dependia do quadro sai', () => {
  const s = (/** @type {string} */ after) => ({ place: 'p1', seconds: 2, after })
  const start = /** @type {any} */ ({ plan: { shots: [s('continue'), s('continue'), s('cut'), s('cut')] }, frames: ['a', 'b', 'c', 'd'], odd: [null, null, null, null], clips: ['va', 'vb', 'vc', 'vd'], film: 'f' })
  const one = withTake({ ...start, frames: [null, 'b', 'c', 'd'] }, 0, { file: 'a1', odd: null })
  assert.deepEqual([one.frames, one.clips, one.film], [['a1', null, null, 'd'], [null, null, null, 'vd'], undefined], 'os dois que continuavam dele também saem')
  // Só o aviso mudou: nada mais sai.
  const warned = withTake({ ...one, clips: ['v', null, null, 'vd'], film: 'g' }, 0, { file: 'a1', odd: 'hand' })
  assert.deepEqual([warned.odd[0], warned.clips[0], warned.film], ['hand', 'v', 'g'])
  const two = withTake(warned, 0, { file: 'a2', odd: null })
  assert.deepEqual(takesOf(two, 0), [{ file: 'a1', odd: 'hand' }, { file: 'a2', odd: null }])
  const back = withTake(two, 0, takesOf(two, 0)[0])
  assert.deepEqual([back.frames[0], back.odd[0], takesOf(back, 0).length], ['a1', 'hand', 2])
  // O plano muda de lugar e os desenhos vão junto; o quadro que saiu leva os dele embora.
  const moved = moveShot(back, 3, 0)
  assert.equal(takesOf(moved, 1).length, moved.frames[1] === 'a1' ? 2 : 0)
  assert.deepEqual(takesOf(editShot(back, 0, { action: 'x' }), 0), [])
  assert.equal(withTake(editShot(back, 0, { action: 'x' }), 3, { file: 'd2', odd: null }).takes?.length, 1)
  let many = two
  for (let k = 0; k < 20; k++) many = withTake(many, 0, { file: `n${k}`, odd: null })
  assert.equal(takesOf(many, 0).length, MAX_TAKES)
  assert.equal(takesOf(many, 0).at(-1)?.file, 'n19')
})

test('direção: dois planos parados voltam ao modelo; um respira, e a última resposta passa', () => {
  const shots = ['Mara walks slowly across the dunes toward the glowing door', 'Mara stops and stares at the light, breathing hard', good.shots[2].action]
  const calm = { ...good, shots: good.shots.map((s, i) => ({ ...s, action: shots[i] })) }
  assert.match(readDirector(JSON.stringify(calm), { seconds: 11 }).errors?.join(' ') ?? '', /Shots 1, 2: too calm/)
  assert.ok(readDirector(JSON.stringify(calm), { seconds: 11, lenient: true }).plan)
  // O roteiro que a pessoa editou não é cobrado.
  assert.ok(readDirector(JSON.stringify(calm), { seconds: 0 }).plan)
  assert.ok(readDirector(JSON.stringify(good), { seconds: 11 }).plan)
  for (const a of ['The old man looks at the sea', 'Ana gently lifts the cup']) assert.ok(isStill({ ...good.shots[0], action: a }), a)
  for (const a of ['Mara leaps over the gap as the roof tears apart behind her', 'The wave slams into the lighthouse']) assert.ok(!isStill({ ...good.shots[0], action: a }), a)
  // Só o Cinema: os outros studios têm a direção deles.
  assert.match(directorSystem({ lang: 'English' }), /Direct for impact/)
  for (const studio of ['anime', 'drama', 'ad', 'clip']) assert.doesNotMatch(directorSystem({ lang: 'English', studio }), /Direct for impact/)
})

test('auge: vai com o roteiro do Cinema, sai quando a pessoa reescreve a ação e fica nas outras mudanças', () => {
  const { plan } = readDirector(JSON.stringify({ ...good, shots: good.shots.map(s => ({ ...s, peak: 'the door bursts open and light floods the dunes' })) }), { seconds: 11 })
  assert.ok(plan)
  assert.ok(plan.shots.every(s => s.peak))
  const doc = { plan, frames: plan.shots.map(() => null), clips: plan.shots.map(() => null), odd: plan.shots.map(() => null) }
  assert.equal(editShot(doc, 0, { action: 'Mara falls' }).plan.shots[0].peak, undefined)
  assert.ok(editShot(doc, 0, { camera: 'static' }).plan.shots[0].peak)
  assert.equal(readDirector(JSON.stringify({ ...good, shots: good.shots.map(s => ({ ...s, end: 'x', peak: 'the door bursts open' })) }), { seconds: 0, studio: 'anime' }).plan?.shots[0].peak, undefined)
})

test('direção: plano repetido volta ao modelo; dois momentos da mesma cena, não', () => {
  const a = 'Lívia’s hand reaches for the bus door handle, her fingers trembling slightly as she pulls herself up'
  assert.ok(sameAction(a, a.replace('trembling slightly', 'shaking')))
  assert.ok(!sameAction('Lívia leaps over a puddle, her arms outstretched, rain dripping from her hood', a))
  assert.ok(!sameAction('Mara slams both hands against the door of white light', 'Mara falls through the door of white light and the storm stops'))
  const twice = { ...good, shots: [...good.shots, { ...good.shots[0], size: 'medium', seconds: 2 }] }
  assert.match(readDirector(JSON.stringify(twice), { seconds: 13 }).errors?.join(' ') ?? '', /Shot 4: it repeats shot 1/)
})

test('auge noutra língua sai sem derrubar o roteiro, e o inseguro ainda volta', () => {
  const at = (/** @type {string} */ peak) => readDirector(JSON.stringify({ ...good, shots: good.shots.map(s => ({ ...s, peak })) }), { seconds: 11 })
  assert.equal(at('它跃过倒木时，落叶在空中划出金色弧线').plan?.shots[0].peak, undefined)
  assert.ok(at('小狐 leaps over a fallen log, leaves exploding into the air').plan?.shots[0].peak)
  assert.ok(at('Mara lies naked on the sand').errors)
  assert.ok(at('').plan, 'sem auge e sem outro erro, passa')
})

test('vitrine e Início: toda cena que a tela usa tem vídeo, quadro parado e a origem, com modelo de uso livre', () => {
  for (const [page, folder] of /** @type {const} */ ([['Studio.tsx', 'vitrine'], ['Home.tsx', 'destaque']])) {
    const code = readFileSync(new URL(`../src/renderer/${page}`, import.meta.url), 'utf8')
    const used = [...code.matchAll(new RegExp(`assets/${folder}/(\\w+)\\.mp4`, 'g'))].map(m => m[1])
    assert.ok(used.length >= 4, page)
    const dir = new URL(`../src/renderer/assets/${folder}/`, import.meta.url)
    const origin = JSON.parse(readFileSync(new URL('origem.json', dir), 'utf8'))
    for (const key of used) {
      for (const ext of ['mp4', 'jpg']) assert.ok(existsSync(new URL(`${key}.${ext}`, dir)), `falta ${folder}/${key}.${ext}`)
      assert.match(origin[key]?.origin ?? '', /Gerada pelo motor do FramesUI/, `origem de ${key}`)
      assert.ok(origin[key].prompt, `pedido de ${key}`)
      if (folder === 'vitrine') assert.match(origin[key].origin, /PAN2 inteiro.*Apache-2\.0/)
      assert.ok(!unsafeScene(origin[key].prompt), key)
    }
  }
})

test('melhor de três: fica o primeiro que passou na conferência, ou o primeiro que ninguém conferiu', () => {
  assert.deepEqual([bestTake([{ take: 2, seen: false }, { take: 3, seen: true }]), bestTake([{ take: 2, seen: false }, { take: 3, seen: false }]), bestTake([])], [3, 2, undefined])
})

test('revisão: a marca é do arquivo, folha trocada só envelhece quem a usa, e escolher um já feito vale', () => {
  const s = (/** @type {string[]} */ cast, after = 'cut') => ({ place: 'p1', cast, seconds: 2, after, action: 'a', line: null })
  const start = /** @type {any} */ ({ plan: { shots: [s(['c1']), s(['c2'], 'continue'), s(['c1']), s([])] }, sheets: { c1: 's1', c2: 's2', p1: 'sp' }, frames: ['a', 'b', 'c', 'd'], odd: [null, null, null, null], clips: ['va', 'vb', 'vc', null], film: 'f' })
  assert.deepEqual([0, 1, 2, 3].map(i => reviewOf(start, i)), [null, null, null, null])
  // Aprovado vai junto com o plano; recusado conta como por fazer, sem perder nada.
  const ok = markShot(start, 0, 'ok')
  assert.equal(reviewOf(moveShot(ok, 0, 3), 3), 'ok')
  const no = markShot(start, 0, 'no')
  assert.deepEqual([clipDue(no, 0), frameDue(no, 0), no.clips[0], no.film], [true, false, 'va', 'f'])
  assert.equal(reviewOf(markShot(no, 0, null), 0), null)
  const drawing = markShot(start, 3, 'no')
  assert.ok(frameDue(drawing, 3))
  assert.equal(reviewOf(withTake(drawing, 3, { file: 'd2', odd: null }), 3), null, 'o desenho novo começa sem marca')
  // Folha nova: só os planos que a usam ficam velhos, mesmo aprovados; no que continua do anterior (o 3º), que não tem quadro próprio, o velho é o vídeo.
  const fresh = withSheet(ok, 'c1', 's9')
  assert.deepEqual([0, 1, 2, 3].map(i => reviewOf(fresh, i)), ['old', null, 'old', null])
  assert.deepEqual([fresh.frames, fresh.clips, fresh.sheets.c1, fresh.film], [start.frames, start.clips, 's9', undefined])
  assert.deepEqual([0, 1, 2, 3].map(i => frameDue(withSheet(start, 'p1', 'x'), i)), [true, true, false, true])
  // Quem só entra no plano que continua (o 3º) não está no quadro do 2º: o vídeo do 3º é que fica velho, e o 2º não.
  const late = withSheet({ ...start, plan: { ...start.plan, shots: start.plan.shots.map((/** @type {any} */ s, /** @type {number} */ i) => (i === 2 ? { ...s, cast: ['c9'] } : s)) } }, 'c9', 'x')
  assert.deepEqual([0, 1, 2, 3].map(i => [reviewOf(late, i), clipDue(late, i), frameWaits(late, i)]), [[null, false, false], [null, false, false], ['old', true, false], [null, false, false]])
  assert.ok(!clipDue(markShot(late, 2, 'ok'), 2))
  // Filmar espera o quadro novo, também no plano que continua dele.
  assert.deepEqual([0, 1, 2, 3].map(i => frameWaits(withSheet(start, 'p1', 'x'), i)), [true, true, true, true])
  // Aprovar um velho é ficar com ele.
  const stay = markShot(fresh, 0, 'ok')
  assert.deepEqual([clipDue(stay, 0), reviewOf(stay, 0)], [false, 'ok'])
  // Voltar a uma versão recusada, ou de uma folha de antes, é escolha da pessoa: ela vale.
  const kept = keepVersion(withSheet(no, 'c1', 's9'), 0)
  const redone = { ...withTake(kept, 0, { file: 'a2', odd: null }), clips: ['va2', 'vb', 'vc', null] }
  assert.equal(reviewOf(redone, 0), null)
  const back = pickVersion(redone, 0, versionsOf(redone, 0)[0].n)
  assert.deepEqual([back.frames[0], back.clips[0], clipDue(back, 0)], ['a', 'va', false])
})

test('mudar um plano na mesa guarda a versão pronta uma vez só', () => {
  const s = () => ({ place: 'p1', cast: [], seconds: 2, after: 'cut', action: 'a', line: null })
  const start = /** @type {any} */ ({ plan: { shots: [s(), s()] }, frames: ['a', 'b'], odd: [null, null], clips: ['va', 'vb'] })
  let doc = start
  for (const action of ['a b', 'a bc', 'a bcd']) doc = editKept(doc, 0, { action })
  assert.deepEqual([doc.frames[0], versionsOf(doc, 0).map(v => [v.shot.action, v.clip])], [null, [['a', 'va']]])
  // A fala tira só o vídeo: o quadro fica, e as teclas seguintes não guardam mais nada.
  let said = start
  for (const text of ['O', 'Oi']) said = editKept(said, 0, { line: { who: 'c1', text } })
  assert.deepEqual([said.frames[0], said.clips[0], said.plan.shots[0].versions.length], ['a', null, 1])
  // Só o corte mudou: o plano não perde nada, nem ganha versão.
  assert.equal(editKept(start, 0, { after: 'cut' }).plan.shots[0].versions, undefined)
})

test('versões: com seis aprovadas, o melhor de três não perde nenhum dos três nem outra aprovada', () => {
  const film = (/** @type {any} */ doc, /** @type {string} */ clip) => ({ ...doc, clips: [clip] })
  let doc = /** @type {any} */ ({ plan: { shots: [{ action: 'a', place: 'p1', cast: [], after: 'cut' }] }, frames: ['a'], odd: [null], clips: ['v1'], marks: Object.fromEntries([1, 2, 3, 4, 5, 6].map(n => [`v${n}`, 'ok'])) })
  for (let n = 2; n <= 6; n++) doc = film(keepVersion(doc, 0), `v${n}`)
  doc = film(keepVersion(doc, 0), 'n1')
  const before = versionsOf(doc, 0).map(v => v.clip)
  const fresh = [doc.plan.shots[0].take]
  for (const clip of ['n2', 'n3']) {
    doc = film(keepVersion(doc, 0, fresh), clip)
    fresh.push(doc.plan.shots[0].take)
  }
  assert.deepEqual(versionsOf(doc, 0).map(v => v.clip), [...before, 'n2', 'n3'])
  assert.equal(pickVersion(doc, 0, fresh[0]).clips[0], 'n1')
  // Na vez seguinte o limite volta a valer.
  assert.equal(versionsOf(film(keepVersion(doc, 0), 'n4'), 0).length, 6)
})

test('versões: mudar um plano guarda também os que continuam dele, que perdem o quadro e o vídeo', () => {
  const shot = (/** @type {string} */ action, after = 'cut') => ({ seconds: 3, size: 'medium', camera: 'static', place: 'p1', cast: ['c1'], action, beat: '', after })
  const doc = /** @type {any} */ ({ plan: { shots: [shot('a', 'continue'), shot('b', 'continue'), shot('c'), shot('d')] }, frames: ['a', 'b', 'c', 'd'], clips: ['va', 'vb', 'vc', 'vd'], odd: [null, null, null, null] })
  const redrawn = withTake(keepVersion(doc, 0), 0, { file: 'a2', odd: null })
  assert.deepEqual(redrawn.clips, [null, null, null, 'vd'])
  const refilmed = { ...redrawn, frames: ['a2', 'b2', 'c2', 'd'], clips: ['va2', 'vb2', 'vc2', 'vd'] }
  for (const [i, old] of [[1, 'vb'], [2, 'vc']]) assert.deepEqual(versionsOf(refilmed, Number(i)).map(v => v.clip), [old, `${old}2`])
  assert.equal(versionsOf(refilmed, 3).length, 1, 'o que não continua fica como estava')
  // Voltar a uma versão do primeiro também tira os seguintes: os de agora ficam guardados.
  const back = pickVersion(refilmed, 0, 1)
  assert.deepEqual(back.clips, ['va', null, null, 'vd'])
  assert.ok(versionsOf(back, 1).some(v => v.clip === 'vb2') && versionsOf(back, 1).some(v => v.clip === 'vb'))
})

test('lados: cada um fica do mesmo lado em todos os planos do lugar, e quem fala sozinho olha para o outro', () => {
  const s = (/** @type {any} */ o) => ({ seconds: 4, size: 'medium', camera: 'static', place: 'p1', cast: ['c1', 'c2'], action: 'they argue across the table', beat: 'x', after: 'cut', line: null, ...o })
  const plan = /** @type {any} */ ({ look: 'film', studio: 'drama', cast: [{ id: 'c1', name: 'Helena', look: 'a woman' }, { id: 'c2', name: 'Rui', look: 'a man' }], places: [{ id: 'p1', name: 'Sala', look: 'a room' }, { id: 'p2', name: 'Rua', look: 'a street' }] })
  plan.shots = [s({}), s({ cast: ['c2', 'c1'] }), s({ size: 'close', cast: ['c1'], line: { who: 'c1', text: 'a' } }), s({ size: 'close', cast: ['c2'], line: { who: 'c2', text: 'a' } }), s({ cast: ['c1'], place: 'p2', line: { who: 'c1', text: 'a' } })]
  assert.equal(sidesText(plan, plan.shots[0]), 'Helena is on the left side of the picture and Rui is on the right side.')
  assert.equal(sidesText(plan, plan.shots[1]), sidesText(plan, plan.shots[0]), 'a ordem do plano não troca os lados')
  assert.deepEqual(leftToRight(plan, plan.shots[1]), ['c1', 'c2'], 'a folha de quem fica à esquerda é a imagem 1')
  assert.match(frameText(plan, plan.shots[1], true), /Helena \(the person in image 1\).*Rui \(the person in image 2\)/)
  assert.deepEqual(leftToRight(plan, s({ cast: ['c2', 'c1'], size: 'over_shoulder' })), ['c2', 'c1'])
  assert.match(sidesText(plan, plan.shots[2]), /Helena .* toward the right edge/)
  assert.match(sidesText(plan, plan.shots[3]), /Rui .* toward the left edge/)
  assert.equal(sidesText(plan, plan.shots[4]), '', 'sozinha no lugar')
  for (const o of [{ action: 'Rui walks to the left' }, { size: 'over_shoulder' }, { action: 'seen from behind' }]) assert.equal(sidesText(plan, s(o)), '')
  for (const shot of plan.shots.slice(0, 4)) assert.ok(frameText(plan, shot, true).includes(sidesText(plan, shot)))
  assert.equal(sidesText({ ...plan, shots: [s({ fx: 'clash' })] }, s({})), '', 'a luta tem a encenação dela')
})

test('episódio de 60 s: só no Drama curto, com até 16 planos; os outros pedidos ficam iguais', () => {
  assert.match(directorPrompt('x', '9:16', 60), /about 60 seconds in total, in about 16 shots/)
  assert.match(directorPrompt('x', '9:16', 60), /longer episode/)
  assert.match(directorPrompt('x', '9:16', 30), /about 30 seconds in total, in about 8 shots/)
  assert.doesNotMatch(directorPrompt('x', '9:16', 30), /longer episode/)
  const look = (/** @type {string} */ s) => `${s}, seen from the front, with every detail that must stay the same in the whole film`
  const raw = (/** @type {number} */ n) => JSON.stringify({ title: 'T', logline: 'L', genre: 'drama', look: look('soft film'), cast: [], places: [{ id: 'p1', name: 'Rua', look: look('a wet street at night') }], shots: Array.from({ length: n }, (_, i) => ({ seconds: 4, size: 'wide', camera: 'static', place: 'p1', cast: [], action: `car number ${i} splashes through the puddle and hits the wall`, beat: 'b', after: 'cut' })) })
  const count = (/** @type {any} */ studio) => /** @type {any} */ (readDirector(raw(20), { studio, seconds: 0 })).plan?.shots.length
  assert.deepEqual([count('drama'), count('cinema')], [16, 8])
})

/** Um filme com tudo feito. @param {string} studio @param {any[]} shots */
const made = (studio, ...shots) => /** @type {any} */ ({
  plan: { studio, look: 'a', cast: [{ id: 'c1' }], places: [{ id: 'p1' }], shots: shots.map(s => ({ seconds: 4, size: 'medium', camera: 'static', place: 'p1', cast: ['c1'], action: 'x', beat: '', after: 'cut', ...s })) },
  sheets: {},
  frames: shots.map((_, i) => `${i + 1}.png`),
  odd: shots.map(() => null),
  clips: shots.map((_, i) => `${i + 1}.mp4`),
  film: 'f.mp4',
})
/** @param {any} doc @param {number} i @param {string} clip */
const keeps = (doc, i, clip) => doc.clips[i] === clip || versionsOf(doc, i).some(v => v.clip === clip)

test('tesoura, mover, duplicar e tirar: o vídeo que sai do plano fica guardado nele', () => {
  const joined = editKept(made('cinema', {}, {}, {}), 0, { after: 'continue' })
  assert.deepEqual([joined.clips, joined.plan.shots[0].versions], [['1.mp4', null, '3.mp4'], undefined])
  assert.ok(keeps(editKept(joined, 0, { after: 'cut' }), 1, '2.mp4'))
  const chain = made('cinema', { after: 'continue' }, {}, {})
  assert.ok(keeps(keepLost(chain, d => dropShot(d, 1)), 1, '3.mp4'))
  const moved = keepLost(chain, d => moveShot(d, 1, 2))
  assert.ok(['2.mp4', '3.mp4'].every(c => moved.clips.some((/** @type {any} */ _, /** @type {number} */ i) => keeps(moved, i, c))))
  assert.ok(keeps(keepLost(chain, d => duplicateShot(d, 0)), 2, '2.mp4'))
  const same = made('cinema', {}, {}, {})
  assert.ok(keepLost(same, d => moveShot(d, 0, 2)).plan.shots.every((/** @type {any} */ s) => !s.versions), 'nada se perdeu, nada a guardar')
})

test('Clipe: voltar a uma versão de outra duração não deixa boca nenhuma fora da música', () => {
  let doc = editKept(made('clip', { seconds: 3 }, { sings: true }, {}), 0, { seconds: 5 })
  assert.deepEqual(doc.clips, [null, null, '3.mp4'])
  doc = pickVersion({ ...doc, clips: ['1b.mp4', '2b.mp4', '3.mp4'] }, 0, 1)
  assert.deepEqual(doc.clips, ['1.mp4', null, '3.mp4'])
  assert.ok(keeps(doc, 1, '2b.mp4'))
  // O vídeo de antes do cantor é deste trecho: volta inteiro. O feito no outro volta marcado, e continua guardado.
  const at = (/** @type {any} */ d, /** @type {string} */ clip) => /** @type {any} */ (versionsOf(d, 1).find(v => v.clip === clip)).n
  const state = (/** @type {any} */ d) => [d.clips[1], reviewOf(d, 1), clipDue(d, 1)]
  assert.deepEqual(state(pickVersion(doc, 1, at(doc, '2.mp4'))), ['2.mp4', null, false])
  const off = ['2b.mp4', 'old', true]
  const wrong = pickVersion(doc, 1, at(doc, '2b.mp4'))
  assert.deepEqual(state(wrong), off)
  // Sair dele e voltar não o faz passar por certo, nem tirar uma recusa; só aprovar faz.
  const away = pickVersion(wrong, 1, at(wrong, '2.mp4'))
  assert.deepEqual(state(away), ['2.mp4', null, false])
  assert.deepEqual(state(pickVersion(away, 1, at(away, '2b.mp4'))), off)
  assert.deepEqual(state(markShot(markShot(wrong, 1, 'no'), 1, null)), off)
  assert.deepEqual(state(markShot(markShot(wrong, 1, 'ok'), 1, null)), off, 'desfazer a aprovação traz o aviso de volta')
  assert.deepEqual(state(markShot(markShot(markShot(wrong, 1, 'ok'), 1, 'no'), 1, null)), off)
  const fine = pickVersion(markShot(wrong, 1, 'ok'), 1, at(wrong, '2.mp4'))
  assert.deepEqual(state(pickVersion(fine, 1, at(fine, '2b.mp4'))), ['2b.mp4', 'ok', false])
  // Aprovado fora do trecho dele: no trecho em que foi filmado continua certo, e num terceiro avisa de novo.
  const at2 = (/** @type {any} */ d, /** @type {number} */ seconds) => {
    const back = { ...editKept(d, 0, { seconds }), clips: ['1c.mp4', 'x.mp4', '3.mp4'] }
    return state(pickVersion(back, 1, at(back, '2b.mp4')))
  }
  const kept = markShot(wrong, 1, 'ok')
  assert.deepEqual(at2(kept, 5).slice(0, 1).concat(at2(kept, 5)[2]), ['2b.mp4', false])
  assert.deepEqual(at2(kept, 4), off)
  // Guardada por um app que não anotava o trecho: o mesmo, na primeira vez e nas outras.
  const old = { ...doc, plan: { ...doc.plan, shots: doc.plan.shots.map((/** @type {any} */ x) => ({ ...x, versions: x.versions?.map((/** @type {any} */ { part: _, ...v }) => v) })) } }
  const untold = pickVersion(old, 1, at(old, '2b.mp4'))
  assert.deepEqual(state(untold), off)
  const gone = pickVersion(untold, 1, at(untold, '2.mp4'))
  assert.deepEqual(state(pickVersion(gone, 1, at(gone, '2b.mp4'))), off)
  // Outra música, a versão de antes e a música de volta: o vídeo continua no filme ou entre as versões.
  const other = { ...doc, song: { audioFile: 'b.mp3', start: 0 } }
  const sung = keepLost(pickVersion(other, 1, at(other, '2.mp4')), d => withSong(d, { audioFile: 'a.mp3', start: 0 }))
  assert.ok(keeps(sung, 1, '2.mp4'))
})

test('Clipe: o vídeo do cantor sai com o aviso dele, e o plano que continua dele fica guardado ao refilmar', () => {
  const film = { ...made('clip', { seconds: 3 }, { sings: true, after: 'continue' }, {}), odd: [null, 'O vídeo sai do lugar', null] }
  const longer = editKept(film, 0, { seconds: 5 })
  assert.deepEqual([longer.clips, longer.odd], [[null, null, '3.mp4'], [null, null, null]])
  assert.ok(keeps({ ...keepNext(longer, 1), clips: [null, 'novo.mp4', null] }, 2, '3.mp4'))
  const back = pickVersion({ ...longer, clips: ['1b.mp4', '2b.mp4', '3.mp4'], odd: [null, 'O vídeo sai do lugar', null] }, 0, 1)
  assert.deepEqual([back.clips[1], back.odd[1]], [null, null])
  // Outra música: a boca não serve mais, e o vídeo fica guardado.
  const song = keepLost(film, d => withSong(d, { audioFile: 'b.mp3', start: 0 }))
  assert.deepEqual([song.clips[1], song.odd[1], keeps(song, 1, '2.mp4')], [null, null, true])
})

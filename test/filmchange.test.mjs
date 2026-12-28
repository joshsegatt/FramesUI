import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { duplicateShot, editShot, keepVersion, MAX_VERSIONS, moveShot, pickVersion, readDirector, refilm, restyle, versionsOf, withTake } from '../src/engine/director.mjs'
import { changePrompt, changeSystem, pieceIn, readChange, wholeFilm } from '../src/engine/filmchange.mjs'

const { films, cases } = JSON.parse(readFileSync(new URL('./agent-evals/change-cases.json', import.meta.url), 'utf8'))
const plan = films.storm
const PT = 'Brazilian Portuguese'
/** @param {number} i @returns {any} */
const shot = i => ({ kind: 'shot', shot: i })
/** @param {any} change @param {any} [piece] @param {any} [more] @param {any} [of] @returns {any} */
const read = (change, piece = shot(1), more = {}, of = plan) => readChange(JSON.stringify({ said: 'Agora o plano mudou de lugar.', change, ...more }), of, piece, PT)

test('pieceIn: o plano dito em 8 idiomas, por número, ordem ou último; o resto é pedido comum', () => {
  for (const [words, k] of /** @type {[string, number][]} */ ([['deixa o plano 2 mais escuro', 1], ['make the second shot closer', 1], ['a última cena sem ninguém', 3], ['la escena 3 de noche', 2], ['le dernier plan de nuit', 3], ['die dritte Szene bei Nacht', 2], ['сделай второй план ближе', 1], ['第3个镜头换成夜晚', 2], ['第二个镜头近一点', 1], ['2番目のカットを近くに', 1], ['カット4をもっと暗く', 3]]))
    assert.deepEqual(pieceIn(words, plan), shot(k), words)
  for (const words of ['faz uma imagem de um gato', 'a primeira vez que ela sorri é linda', 'quero 4 imagens', 'faz outro filme de 20 segundos', 'make a poster']) assert.equal(pieceIn(words, plan), null, words)
  assert.deepEqual(pieceIn('muda o plano 9', plan), { missing: 9 })
})
test('pieceIn: o filme inteiro, dito em 8 idiomas; um plano só, um filme novo e um cartaz não são', () => {
  const said = cases.filter((/** @type {any} */ c) => c.piece === 'film').map((/** @type {any} */ c) => c.words)
  assert.equal(said.length, 40)
  for (const words of [...said, 'deixa o filme mais escuro', 'make the movie brighter', 'todos os planos como o plano 2']) assert.deepEqual(pieceIn(words, plan), { kind: 'film' }, words)
  for (const words of ['faz um filme mais escuro', 'um filme com todas as cenas à noite', 'quero outro filme inteiro no deserto', 'faz um filme novo, todos os planos em preto e branco', 'make a film where every scene is dark', 'a new short film, all the shots in the rain', 'haz otra película con todas las escenas de noche', 'un film avec toutes les scènes sous la pluie', 'einen neuen Film, alle Szenen im Schnee', 'сними фильм, все сцены ночью', '拍一部电影，所有镜头都在夜里', '全カット夜の映画を作って', 'faz outro filme de 20 segundos', 'make a movie about a dog', 'make a poster of the whole film', 'um cartaz do filme inteiro', 'uma imagem com todas as cenas', 'a film camera on a table', 'faz todas as imagens mais escuras', 'haz una película de terror', 'сделай фильм про кота', '映画を作って', '拍一部电影', 'une affiche pour tout le film', 'ein Plakat für den ganzen Film', 'todas as pessoas sorrindo', 'every cat in the city', 'o gato inteiro', 'a photo for the film club', 'amplia tudo', '所有人都在笑']) assert.equal(wholeFilm(words), false, words)
  for (const c of cases) if (c.piece !== 'film') assert.equal(wholeFilm(c.words), false, c.words)
})
const all = /** @type {any} */ ({ kind: 'film' })
test('readChange: o filme inteiro muda visual, set e lugares, e nada mais', () => {
  assert.deepEqual(read({ look: '35mm film, near-black shadows, deep blue' }, all).film, { look: '35mm film, near-black shadows, deep blue' })
  assert.deepEqual(read({ camera: 'mono', lens: null }, all).film, { set: { camera: 'mono' } })
  assert.deepEqual(read({ light: null }, all, {}, { ...plan, set: { light: 'hard', lens: 'open' } }).film, { set: { lens: 'open' } })
  assert.deepEqual(read({ places: { p1: 'a wet concrete rooftop at noon under a hard sun', p9: 'a beach', p2: plan.places[1].look } }, all).film, { places: { p1: 'a wet concrete rooftop at noon under a hard sun' } })
  assert.match(read({ look: plan.look }, all).errors[0], /Nothing changed/)
  assert.match(read({ look: 'filme escuro com sombras fortes e pouca luz' }, all).errors[0], /English/)
  assert.match(read({ camera: 'iphone' }, all).errors[0], /"camera" must be one of super8, mono/)
  assert.match(read({ look: 'nude people in warm light' }, all).errors[0], /safe/)
  assert.match(read({ places: 'night' }, all).errors[0], /Nothing changed/)
  assert.deepEqual(readChange('{"other": true}', plan, all, PT), { other: true })
  assert.ok(readChange('{"other": true}', plan, shot(0), PT).errors, 'só vale para o filme inteiro')
  // Resposta vazia: a segunda tentativa sabe que pode dizer que isso não é do visual.
  assert.match(String(readChange('{"change": {}}', plan, all, PT).errors), /"other"/)
  assert.doesNotMatch(String(readChange('{"change": {}}', plan, shot(0), PT).errors), /"other"/)
  assert.match(changePrompt(plan, all, 'mais escuro'), /"camera":null.*"p2":"a narrow/)
  assert.match(changeSystem({ lang: PT, plan, piece: all }), /"mono" \(shot on black and white film\)/)
})
test('refilm: sai o que foi feito; as folhas do elenco ficam quando só a luz ou um lugar muda', () => {
  const sheets = { c1: 's1', c2: 's2', p1: 'q1', p2: 'q2' }
  const made = { ...keepVersion(doc(), 1), sheets }
  made.plan.shots[0].needs = ['a violin']
  const look = refilm(made, { look: 'new look' })
  assert.deepEqual([look.plan.look, look.sheets, look.frames, look.clips, look.film], ['new look', {}, [null, null, null, null], [null, null, null, null], undefined])
  assert.equal(look.plan.shots[1].versions, undefined)
  assert.deepEqual(look.plan.shots[0].needs, ['a violin'])
  const night = refilm(made, { places: { p1: 'the rooftop at noon' } })
  assert.deepEqual([night.plan.places[0].look, night.plan.places[1], night.sheets, night.plan.shots[0].needs], ['the rooftop at noon', plan.places[1], { c1: 's1', c2: 's2' }, undefined])
  assert.deepEqual(night.clips, [null, null, null, null])
  assert.deepEqual(refilm(made, { set: { light: 'hard' } }).sheets, { c1: 's1', c2: 's2' })
  const both = refilm(made, { look: 'x', set: { camera: 'mono' }, places: { p1: 'y' } })
  assert.deepEqual([both.plan.look, both.plan.set, both.plan.places[0].look, both.sheets], ['x', { camera: 'mono' }, 'y', {}])
  assert.equal(refilm(made, {}), made)
  assert.equal(refilm(made, { look: plan.look, places: { p1: plan.places[0].look } }), made)
})
test('readChange: só volta o que ficou diferente, com a ordem e os nomes do roteiro', () => {
  assert.deepEqual(read({ size: 'close', camera: 'static' }).shot, { size: 'close' })
  assert.deepEqual(read({ feel: 'joy' }).shot, { feel: { c1: 'joy' } })
  assert.deepEqual(read({ angle: 'eye' }).shot, { angle: undefined })
  assert.deepEqual(read({ feel: null }).shot, { feel: undefined })
  assert.equal(read({ seconds: 5 }).shot.seconds, 5)
})
test('readChange: recusa o que o roteiro recusaria, e diz por quê', () => {
  assert.match(read({ action: 'Lia corre pelo telhado molhado com o violino na mão' }).errors[0], /English/)
  assert.match(read({ size: 'huge' }).errors[0], /"size"/)
  assert.match(read({ action: 'Lia stands naked in the rain' }).errors[0], /safe/)
  assert.match(read({ size: 'medium' }).errors[0], /Nothing changed/)
  assert.match(read({ size: 'close' }, shot(1), { said: 'The camera is closer to her face now, and she looks at the city.' }).errors[0], /"said"/)
  assert.ok(readChange('não sei', plan, shot(0), PT).errors)
  assert.ok(readChange('{"change": {}}', plan, shot(0), PT).errors)
  assert.ok(read({ size: 'close' }, shot(9)).errors)
})
test('readChange: quem sai do plano sai da ação e leva a emoção; a frase do cartão acompanha', () => {
  assert.match(read({ cast: ['c1'] }, shot(2)).errors[0], /still names Otto/)
  const out = read({ cast: ['c1'], action: 'Lia drops the violin on the stairs' }, shot(2), { beat: 'O violino cai' })
  assert.deepEqual([out.shot.cast, out.shot.beat], [['c1'], 'O violino cai'])
  assert.equal(read({ size: 'close' }, shot(2), { beat: 'Mais perto' }).shot.beat, undefined, 'sem outra ação, a frase é a de antes')
})
test('readChange: pedido vago vira pergunta; o pedido repetido não vira resposta', () => {
  assert.deepEqual(readChange('{"ask": "O que você quer mudar?"}', plan, shot(1), PT), { ask: 'O que você quer mudar?' })
  assert.equal(readChange('{"said": "Mais de perto!", "change": {"size": "close"}}', plan, shot(1), PT, 'mais de perto').said, '')
})
test('readChange: a ficha muda campo a campo, em inglês, e guarda o resto', () => {
  const lia = /** @type {any} */ ({ kind: 'cast', id: 'c1' })
  const out = read({ hair: 'short blond hair' }, lia)
  assert.equal(out.member.traits.hair, 'short blond hair')
  assert.equal(out.member.traits.eyes, plan.cast[0].traits.eyes)
  assert.equal(out.member.look, undefined)
  assert.ok(read({ hair: 'cabelo curto e loiro com uma franja' }, lia).errors)
  assert.equal(read({ look: 'a wet rooftop at noon under a hard sun' }, { kind: 'places', id: 'p1' }).member.look, 'a wet rooftop at noon under a hard sun')
})
test('readChange: a fala do Drama muda no idioma dela, e some com null', () => {
  assert.equal(read({ line: { who: 'c1', text: 'Onde você estava?' } }, shot(0), {}, films.bakery).shot.line.text, 'Onde você estava?')
  assert.equal(read({ line: null }, shot(1), {}, films.bakery).shot.line, null)
  assert.ok(read({ line: { who: 'c2', text: 'Oi.' } }, shot(0), {}, films.bakery).errors, 'quem fala tem de estar no plano')
})
test('o pedido ao modelo traz a peça inteira, e o Drama ganha a fala', () => {
  assert.match(changePrompt(plan, shot(1), 'mais perto'), /"size":"medium".*"feel":"fear"/)
  assert.match(changePrompt(plan, /** @type {any} */ ({ kind: 'cast', id: 'c1' }), 'x'), /green almond-shaped eyes/)
  assert.match(changeSystem({ lang: PT, plan: films.bakery, piece: shot(0) }), /"line"/)
  assert.doesNotMatch(changeSystem({ lang: PT, plan, piece: shot(0) }), /"line"/)
})
test('os roteiros dos casos são válidos', () => {
  for (const f of Object.values(films)) assert.equal(readDirector(JSON.stringify(f), { seconds: 0, studio: /** @type {any} */ (f).studio ?? 'cinema' }).errors, undefined)
  assert.ok(cases.length >= 80)
})

/** @returns {any} */
const doc = () => ({ plan: structuredClone(plan), frames: ['a1', 'b1', 'c1', 'd1'], odd: [null, 'x', null, null], clips: ['A1', 'B1', 'C1', 'D1'], sheets: {}, film: 'F' })
/** Muda o plano i como a tela: guarda, muda, e o quadro e o vídeo novos chegam. */
const change = (/** @type {any} */ d, /** @type {number} */ i, /** @type {any} */ to, /** @type {string} */ file) => {
  const next = withTake(editShot(keepVersion(d, i), i, to), i, { file, odd: null })
  return { ...next, clips: next.clips.map((/** @type {any} */ c, /** @type {number} */ k) => (k === i ? file.toUpperCase() : c)), film: 'G' }
}
test('versões: a de antes fica inteira, e voltar traz texto, quadro, vídeo e aviso', () => {
  const two = change(doc(), 1, { size: 'close' }, 'b2')
  assert.deepEqual(versionsOf(two, 1).map(v => [v.n, v.frame, v.clip, v.shot.size]), [[1, 'b1', 'B1', 'medium'], [2, 'b2', 'B2', 'close']])
  const back = pickVersion(two, 1, 1)
  assert.deepEqual([back.frames[1], back.clips[1], back.odd[1], back.plan.shots[1].size, back.film], ['b1', 'B1', 'x', 'medium', undefined])
  assert.deepEqual(versionsOf(back, 1).map(v => v.frame), ['b1', 'b2'], 'a ordem não muda')
  assert.deepEqual(versionsOf(pickVersion(back, 1, 2), 1).map(v => v.frame), ['b1', 'b2'])
  assert.deepEqual([two.frames[0], two.clips[3]], ['a1', 'D1'], 'os outros planos não mudam')
  assert.equal(pickVersion(two, 1, 9), two)
})
test('versões: uma terceira depois de voltar à primeira não apaga a segunda; há um limite', () => {
  let d = change(pickVersion(change(doc(), 1, { size: 'close' }, 'b2'), 1, 1), 1, { size: 'wide' }, 'b3')
  assert.deepEqual(versionsOf(d, 1).map(v => v.frame), ['b1', 'b2', 'b3'])
  for (let k = 4; k < 14; k++) d = change(d, 1, { seconds: 2 + (k % 3) }, `b${k}`)
  assert.equal(versionsOf(d, 1).length, MAX_VERSIONS)
  assert.equal(versionsOf(d, 1).at(-1)?.frame, 'b13')
  assert.ok(JSON.stringify(d).length < 60_000, 'cabe no arquivo do filme')
})
test('versões: andam com o plano, não vão na cópia, somem com outro visual', () => {
  const two = change(doc(), 1, { size: 'close' }, 'b2')
  assert.equal(versionsOf(moveShot(two, 1, 3), 3).length, 2)
  assert.equal(duplicateShot(two, 1).plan.shots[2].versions, undefined)
  assert.equal(restyle(two, 'noir').plan.shots[1].versions, undefined)
  assert.equal(keepVersion({ ...doc(), frames: [null, null, null, null] }, 1).plan.shots[1].versions, undefined, 'sem quadro, nada a guardar')
})
test('versões: outra fala com o mesmo quadro é outra versão; refazer que não mudou nada, não', () => {
  const d = { ...doc(), plan: structuredClone(films.bakery), frames: ['a1', 'b1', 'c1'], clips: ['A1', 'B1', 'C1'], odd: [null, null, null] }
  const said = editShot(keepVersion(d, 0), 0, { line: { who: 'c1', text: 'Onde você estava?' } })
  assert.equal(said.frames[0], 'a1', 'a fala não muda o quadro')
  const filmed = { ...said, clips: ['A2', 'B1', 'C1'] }
  assert.deepEqual(versionsOf(filmed, 0).map(v => [v.frame, v.clip, v.shot.line.text]), [['a1', 'A1', 'Você sumiu por cinco anos.'], ['a1', 'A2', 'Onde você estava?']])
  const back = pickVersion(filmed, 0, 1)
  assert.deepEqual([back.clips[0], back.plan.shots[0].line.text, versionsOf(back, 0).length], ['A1', 'Você sumiu por cinco anos.', 2])
  assert.equal(versionsOf(keepVersion(d, 0), 0).length, 1, 'parado antes de desenhar: a guardada é a de agora')
  assert.equal(versionsOf(keepVersion(keepVersion(d, 0), 0), 0).length, 1)
})
test('versões: o plano que continua deste é feito de novo ao voltar', () => {
  const d = doc()
  d.plan.shots[1].after = 'continue'
  const back = pickVersion(change(d, 1, { size: 'close' }, 'b2'), 1, 1)
  assert.deepEqual([back.frames[2], back.clips[2], back.clips[3]], [null, null, 'D1'])
})

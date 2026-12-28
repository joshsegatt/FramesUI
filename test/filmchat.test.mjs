// Um filme pela conversa com o Cue: o que passa pela porta, o que o app aceita do modelo e a ideia que chega ao roteiro.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { LOOK_KEYS, MAX_FILM, MIN_FILM, restyle } from '../src/engine/director.mjs'
import { MAX_IDEA } from '../src/engine/director.mjs'
import { changedIdea, changesSet, CHAT_STUDIOS, filmAsk, filmIdea, filmSystem, foreignStory, maybeFilm, PLAIN_START, readFilmStart, stageFor, storyPrompt, withStory } from '../src/engine/filmchat.mjs'
import { studioOf } from '../src/engine/studios.mjs'

const { cases } = JSON.parse(readFileSync(new URL('./agent-evals/film-cases.json', import.meta.url), 'utf8'))
const yes = { film: true, kind: 'drama', format: '16:9', seconds: 20, about: null, questions: [{ ask: 'Quem começa?', options: ['A mãe', 'O filho', 'O vizinho'] }] }

test('maybeFilm: todo pedido de filme do gabarito passa pela porta, nos 8 idiomas', () => {
  for (const c of cases.filter(c => c.film)) assert.ok(maybeFilm(c.request), c.request)
  assert.equal(new Set(cases.filter(c => c.film).map(c => c.lang)).size, 8)
})

test('maybeFilm: os pedidos comuns do eval do Agente quase nunca gastam a pergunta a mais', () => {
  const agent = JSON.parse(readFileSync(new URL('./agent-evals/cases.json', import.meta.url), 'utf8')).cases
  const hits = agent.filter(c => maybeFilm(c.request))
  assert.ok(hits.length / agent.length < 0.05, hits.map(c => c.request).join(' | '))
  for (const plain of ['uma raposa na neve', 'amplia 2x', 'make the cup red', 'um histórico gráfico', 'filmagem', 'дом у моря']) assert.equal(maybeFilm(plain), false, plain)
  // Mais curto que o filme mais curto: é um vídeo, em qualquer idioma.
  for (const short of ['um filme de 5 segundos de um gato', 'a 3 second movie of a dog', 'ein Film, 4 Sekunden', 'фильм на 5 секунд', '5秒の映画', '一部4秒的短片']) assert.equal(maybeFilm(short), false, short)
  for (const long of ['um filme de 20 segundos', 'a 12s movie', '20秒の映画、宇宙の話', 'фильм на 20 секунд', '7 samurais num filme de luta']) assert.equal(maybeFilm(long), true, long)
  // Palavra que começa com acento: \b sozinho não a acha.
  assert.equal(maybeFilm('un épisode sur un phare'), true)
})

test('readFilmStart: só vira filme quando o modelo diz que é', () => {
  assert.deepEqual(readFilmStart('{"film": false}'), { film: false })
  assert.equal(readFilmStart('não sei'), null)
  assert.equal(readFilmStart('{"film": "maybe"}'), null)
  assert.equal(readFilmStart('{"kind": "anime"}'), null)
  // Cortada no meio: o que já foi dito vale, sem as perguntas.
  assert.deepEqual(readFilmStart('{"film": true, "kind": "anime", "seconds": 20, "questions": [{"ask": "Quem'), { film: true, kind: 'anime', format: '9:16', seconds: 20, long: false, about: '', questions: [] })
  assert.deepEqual(readFilmStart('{"film": false, "kind"'), { film: false })
  const read = readFilmStart('```json\n' + JSON.stringify(yes) + '\n```')
  assert.deepEqual(read, { film: true, kind: 'drama', format: '16:9', seconds: 20, long: false, about: '', questions: yes.questions })
})

test('readFilmStart: com a receita escolhida, nada do que o modelo diga desfaz a escolha', () => {
  assert.equal(readFilmStart('{"film": false}', { sure: true })?.film, true)
  assert.equal(readFilmStart('isto não é JSON', { sure: true }), null)
  assert.equal(PLAIN_START.film, true)
})

test('readFilmStart: valor que não serve vira o padrão, e pergunta malfeita sai', () => {
  const of = (/** @type {any} */ x) => /** @type {any} */ (readFilmStart(JSON.stringify({ ...yes, ...x })))
  assert.equal(of({ kind: 'clip' }).kind, 'cinema') // o Clipe parte de uma música: começa no Studio
  assert.equal(of({ kind: 'ad' }).kind, 'cinema')
  assert.equal(of({ format: '1:1' }).format, '9:16')
  assert.equal(of({ seconds: null }).seconds, 15)
  assert.equal(of({ seconds: -3 }).seconds, 15)
  assert.equal(of({ seconds: 'x' }).seconds, 15)
  assert.equal(of({ seconds: 3 }).seconds, MIN_FILM)
  assert.deepEqual([of({ kind: 'cinema', seconds: 60 }).seconds, of({ kind: 'cinema', seconds: 60 }).long], [30, true])
  assert.deepEqual([of({ kind: 'drama', seconds: 60 }).seconds, of({ kind: 'drama', seconds: 60 }).long], [60, false], 'o Drama curto vai até um minuto')
  assert.deepEqual([of({ kind: 'drama', seconds: 90 }).seconds, of({ kind: 'drama', seconds: 90 }).long], [MAX_FILM, true])
  assert.equal(of({ seconds: 30 }).long, false)
  assert.deepEqual(of({ questions: 'x' }).questions, [])
  assert.deepEqual(of({ questions: [{ ask: 'Só uma?', options: ['Sim'] }, { ask: '', options: ['a', 'b'] }, null, { ask: 'Repetida?', options: ['a', 'a'] }] }).questions, [])
  assert.equal(of({ questions: Array(5).fill(yes.questions[0]) }).questions.length, 2)
  assert.equal(of({ questions: [{ ask: 'Q', options: ['1', '2', '3', '4', '5', '6'] }] }).questions[0].options.length, 4)
})

test('readFilmStart: a resposta de verdade do Gemma, sem o ] do fim e com negrito', () => {
  const read = /** @type {any} */ (readFilmStart('{"film": true, "kind": "cinema", "format": null, "seconds": null, "about": "Um padeiro.", "questions": [{"ask": "Qual é o tom?", "options": ["Comédia leve", "Drama triste", "**Absurdo e surreal**"]}, {"ask": "O que o pão diz primeiro?", "options": ["Um segredo antigo", "Um elogio ao padeiro", "**Uma crítica dura**"}]}'))
  assert.equal(read.film, true)
  assert.equal(read.about, '') // não havia conversa: não aponta para nada
  assert.deepEqual(read.questions[1].options, ['Um segredo antigo', 'Um elogio ao padeiro', 'Uma crítica dura'])
  assert.ok(!JSON.stringify(read.questions).includes('*'))
  const plain = /** @type {any} */ (readFilmStart('{"film": true, "kind": "cinema", "questions": [{"ask": "A?", "options": ["um", "dois", "três"}]}', { talked: true }))
  assert.deepEqual(plain.questions, [{ ask: 'A?', options: ['um', 'dois', 'três'] }])
  assert.equal(/** @type {any} */ (readFilmStart('{"film": true, "about": "O farol."}', { talked: true })).about, 'O farol.')
})

test('filmSystem: a receita tira a dúvida, e os exemplos não ensinam a obra de ninguém', () => {
  assert.match(filmSystem({ lang: 'English' }), /answer only \{"film": false\}/)
  assert.doesNotMatch(filmSystem({ lang: 'English', sure: true }), /answer only \{"film": false\}/)
  for (const c of cases) assert.ok(!filmSystem({ lang: 'English' }).includes(c.request), c.request)
  assert.match(filmAsk('faz um filme disso', [{ role: 'person', text: 'um farol\nna neblina' }], 'Portuguese'), /Person: um farol na neblina/)
})

test('os studios da conversa são os que não precisam de foto nem de música', () => {
  assert.deepEqual([...CHAT_STUDIOS], ['cinema', 'anime', 'drama'])
  for (const k of CHAT_STUDIOS) assert.ok(studioOf(k))
})

test('filmIdea: o pedido, o assunto da conversa e as respostas; "surpreenda-me" não vira texto', () => {
  const idea = filmIdea('faz um filme disso', 'Um farol na neblina.', [{ ask: 'Como termina?', answer: 'O barco volta' }, { ask: 'Quem lidera?', answer: '' }])
  assert.equal(idea, 'faz um filme disso\n(Um farol na neblina.)\nComo termina? O barco volta.')
  assert.ok(filmIdea('a'.repeat(5000), 'b'.repeat(900), [{ ask: 'c'.repeat(900), answer: 'd'.repeat(900) }]).length <= 2000)
})

test('changedIdea: a mudança vai inteira no fim, com a história de antes, dentro do limite', () => {
  const shots = Array.from({ length: 8 }, (_, i) => ({ beat: `momento ${i} ${'x'.repeat(200)}`, action: 'a' }))
  const long = changedIdea('i'.repeat(2000), { logline: 'l'.repeat(400), shots }, 'o final tem de ser feliz')
  assert.ok(long.length <= 2000, String(long.length))
  assert.match(long, /o final tem de ser feliz/)
  assert.match(long, /1\. momento 0/)
  const short = changedIdea('Um farol.', { logline: 'Um faroleiro espera.', shots: [{ beat: '', action: 'he waits' }] }, 'mais triste')
  assert.ok(short.startsWith('Um farol.'))
  assert.match(short, /1\. he waits/)
})

test('changedIdea: num episódio de 16 planos as mudanças de antes ainda cabem, dentro do limite do pedido', () => {
  const shots = Array.from({ length: 16 }, () => ({ beat: 'b'.repeat(80), action: 'x' }))
  const asked = ['Ana: cabelo ruivo', 'tudo de noite', 'c'.repeat(160)]
  const said = changedIdea('Uma corrida.', { logline: 'l'.repeat(300), shots }, 'z'.repeat(500), asked)
  assert.ok(said.length <= MAX_IDEA, String(said.length))
  assert.ok(said.includes('16. bbb') && said.includes('z'.repeat(500)) && said.includes(asked[2]), 'a mais nova')
  const third = changedIdea('Uma corrida.', { logline: 'l'.repeat(300), shots }, 'muda o final', asked)
  for (const a of asked) assert.ok(third.includes(a), a)
})

test('changedIdea: o que a pessoa já mudou vai junto, e quando não cabe sai o mais velho', () => {
  const plan = { logline: 'Ana corre.', shots: [{ beat: 'Ana corre', action: 'a' }, { beat: 'Ana para', action: 'b' }] }
  const said = changedIdea('Uma corrida.', plan, 'muda o final', ['Ana: cabelo ruivo', ' ', 'de noite'])
  assert.match(said, /Keep every one of them[^\n]*\n- Ana: cabelo ruivo\n- de noite\n/)
  assert.ok(said.startsWith('Uma corrida.') && said.indexOf('de noite') < said.indexOf('muda o final'), 'o pedido novo é o último')
  assert.equal(changedIdea('Uma corrida.', plan, 'muda o final', []), changedIdea('Uma corrida.', plan, 'muda o final'), 'sem mudança antes, o pedido é o de sempre')
  assert.ok(!changedIdea('x', plan, 'y').includes('already asked'))
  // Tudo no máximo: dentro do limite do pedido, com o mais novo guardado e a ideia ainda lá.
  const shots = Array.from({ length: 8 }, () => ({ beat: 'b'.repeat(300), action: 'a' }))
  const full = changedIdea('i'.repeat(2000), { logline: 'l'.repeat(400), shots }, 'c'.repeat(900), Array.from({ length: 12 }, (_, i) => `${i} ${'z'.repeat(400)}`))
  assert.ok(full.length <= 2000, String(full.length))
  assert.ok(full.startsWith('i'.repeat(200)))
  const some = changedIdea('i'.repeat(2000), plan, 'novo', Array.from({ length: 12 }, (_, i) => `pedido ${i} ${'z'.repeat(400)}`))
  assert.ok(some.length <= 2000 && some.includes('- pedido 11 ') && !some.includes('- pedido 0 '), 'o mais novo fica')
})

test('changesSet: falar de luz ou de câmera solta o set de antes; outra mudança, não', () => {
  for (const w of ['deixa a luz mais suave', 'mais escuro', 'use a different lens', 'mach es heller', 'cámara en mano', 'другой свет', '光线更柔和', 'もっと明るく', 'make the film full color instead of black and white', 'quero o filme colorido', 'em cores, por favor', 'en blanco y negro', 'en couleur', 'in Farbe', 'сделай цветным', 'カラーにして', '改成彩色', 'sem desfoque no fundo', 'outro estilo']) assert.equal(changesSet(w), true, w)
  for (const w of ['muda o final', 'make her a woman', 'troca a bicicleta por um cavalo', 'add a dog', '結末を変えて', 'she declares her love', 'muda a cor do vestido para azul', 'give her a red color scarf', 'a bicicleta branca']) assert.equal(changesSet(w), false, w)
})

test('a história no idioma da pessoa: só troca as linhas de leitura, e resposta torta não estraga o roteiro', () => {
  const plan = { title: 'A Vovó', logline: 'She robs a bank and rides away with the money.', shots: [{ beat: 'She is caught in the act', action: 'Ana grabs the bag', size: 'wide' }, { beat: 'She is free and she is off', action: 'Ana rides away', size: 'close' }] }
  assert.equal(foreignStory(plan, 'Brazilian Portuguese'), true)
  assert.equal(foreignStory(plan, 'English'), false)
  // As linhas curtas que passavam: a frase da história em português e os planos em inglês.
  assert.equal(foreignStory({ logline: 'Tânia rouba um banco e foge.', shots: [{ beat: 'She’s ready to escape' }, { beat: 'She’s off' }] }, 'Brazilian Portuguese'), true)
  assert.equal(foreignStory({ logline: 'Ana vai to the bank', shots: [{ beat: 'Ela foge' }] }, 'English'), false)
  assert.equal(foreignStory({ logline: 'Uma avó foge.', shots: [{ beat: 'Ela chega' }] }, 'Brazilian Portuguese'), false)
  assert.equal(foreignStory({ logline: 'Er geht nach Hause.', shots: [{ beat: 'Sie kommt her' }, { beat: 'Er sieht das Licht' }] }, 'German'), false)
  const good = { logline: 'Uma avó rouba um banco e foge com o dinheiro.', beats: ['A avó pega a bolsa e corre para a porta', 'Ela foge pela rua com o dinheiro'] }
  const next = withStory(JSON.stringify(good), plan, 'Brazilian Portuguese')
  assert.deepEqual(next.shots.map(s => [s.beat, s.action, s.size]), [[good.beats[0], 'Ana grabs the bag', 'wide'], [good.beats[1], 'Ana rides away', 'close']])
  assert.equal(next.title, plan.title)
  for (const bad of ['', '{', '{"logline":"x"}', JSON.stringify({ ...good, beats: [good.beats[0]] }), JSON.stringify({ ...good, beats: ['', ''] }), JSON.stringify({ logline: plan.logline, beats: plan.shots.map(s => s.beat) })]) assert.equal(withStory(bad, plan, 'Brazilian Portuguese'), plan, bad)
  assert.match(storyPrompt(plan, 'Brazilian Portuguese'), /Shot 2: Ana rides away/)
})

test('a conversa e a mesa usam a mesma condução, e nenhum caminho novo gasta sem perguntar', () => {
  const film = readFileSync(new URL('../src/renderer/film.ts', import.meta.url), 'utf8')
  const chat = readFileSync(new URL('../src/renderer/AgentFilm.tsx', import.meta.url), 'utf8')
  const desk = readFileSync(new URL('../src/renderer/Director.tsx', import.meta.url), 'utf8')
  assert.match(chat, /filmRunner\(/)
  assert.match(desk, /filmRunner\(/)
  // O pedido pago sai de um lugar só, depois da pergunta do preço.
  assert.equal(film.match(/directorCloud\(/g)?.length, 1)
  assert.doesNotMatch(chat + desk, /directorCloud\(/)
  assert.ok(film.indexOf('if (paid.length && !(await agree(start, paid))) return') > 0)
})

test('stageFor: o filme mudou no Studio entre a parada e o sim, e a conversa volta à etapa que falta', () => {
  const shot = (/** @type {string} */ after) => ({ seconds: 3, size: 'wide', camera: 'static', place: 'p1', cast: ['c1'], action: 'Ana runs', beat: '', after })
  const doc = /** @type {any} */ ({
    plan: { title: 'x', logline: 'x', genre: 'drama', look: 'old look', cast: [{ id: 'c1', name: 'Ana', look: 'a woman' }], places: [{ id: 'p1', name: 'Rua', look: 'a street' }], shots: [shot('continue'), shot('cut'), shot('cut')] },
    sheets: { c1: 'ana.png', p1: 'rua.png' }, frames: ['1.png', null, '3.png'], clips: [null, null, null], odd: [null, null, null],
  })
  const has = (/** @type {any} */ f) => !!f
  assert.equal(stageFor(doc, 'shoot', has), 'shoot', 'storyboard inteiro; o plano que continua não tem quadro próprio')
  // O caso do erro: aprovar o storyboard depois de trocar o visual no Studio.
  const other = restyle(doc, LOOK_KEYS[0])
  assert.equal(stageFor(other, 'shoot', has), 'cast')
  assert.equal(stageFor(other, 'board', has), 'cast', 'e na parada do elenco')
  assert.equal(stageFor({ ...doc, frames: ['1.png', null, null] }, 'shoot', has), 'board', 'só um quadro saiu: o elenco fica')
  assert.equal(stageFor(doc, 'shoot', f => !!f && f !== '3.png'), 'board', 'o quadro foi apagado do Histórico')
  assert.equal(stageFor({ ...doc, frames: [null, null, null], sheets: {}, clips: ['a', 'b', 'c'] }, 'shoot', has), 'shoot', 'tudo filmado: só falta montar')
  assert.equal(stageFor({ ...doc, clips: ['a', 'b', 'c'], marks: { '1.png': 'old' } }, 'shoot', has), 'board', 'folha trocada no Studio: filmar agora seria do quadro de antes')
  assert.equal(stageFor(doc, 'cast', has), 'cast')
})

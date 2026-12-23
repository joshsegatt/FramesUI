// @ts-check
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { directorPrompt, directorSystem, editShot, frameText, joinPrompt, looksFor, LOOKS, motionText, moveShot, readDirector, readProduct, readProductCheck, readStaysCheck, songBrief, soundText, withProduct, withSong } from '../src/engine/director.mjs'
import { fitShots, lineSeconds, songAt, spokenLang, STUDIO_KINDS, STUDIO_LOOKS, studioKind, SPOKEN, wrongTongue } from '../src/engine/studios.mjs'

/** O exemplo do pedido de cada studio, com os segundos dele. @param {any} kind @returns {{ plan: any, seconds: number }} */
const example = kind => {
  const m = /Example \(English, (\d+) seconds\): (.*)$/s.exec(directorSystem({ lang: 'English', studio: kind }))
  assert.ok(m, kind)
  return { plan: JSON.parse(m[2]), seconds: Number(m[1]) }
}
/** @param {any} plan @param {any} kind @param {number} seconds */
const read = (plan, kind, seconds) => readDirector(JSON.stringify(plan), { seconds, studio: kind })

test('o exemplo de cada studio passa na própria conferência', () => {
  for (const kind of STUDIO_KINDS) {
    const { plan, seconds } = example(kind)
    const r = read(plan, kind, seconds)
    assert.deepEqual(r.errors ?? [], [], kind)
    assert.equal(r.plan?.studio, kind === 'cinema' ? undefined : kind)
  }
  assert.equal(studioKind('qualquer'), 'cinema')
  assert.equal(studioKind(undefined), 'cinema')
})

test('Drama: fala sem dono no plano, longa demais, insegura e filme mudo voltam ao modelo', () => {
  const { plan, seconds } = example('drama')
  const bad = (/** @type {(p: any) => void} */ f) => {
    const p = structuredClone(plan)
    f(p)
    return (read(p, 'drama', seconds).errors ?? []).join('\n')
  }
  assert.match(bad(p => (p.shots[0].line.who = 'c2')), /line\.who/)
  assert.match(bad(p => (p.shots[0].line.text = 'word '.repeat(40))), /too long/)
  assert.match(bad(p => p.shots.forEach((/** @type {any} */ s) => (s.line = null))), /half of the shots/)
  assert.match(bad(p => delete p.cast[0].voice), /voice/)
})

test('Drama: a fala perde as aspas e estica o plano até caber', () => {
  const { plan, seconds } = example('drama')
  plan.shots[0].seconds = 2
  plan.shots[0].line.text = '"Where did you get that old silver ring, Victor?"'
  const r = read(plan, 'drama', 0)
  assert.ok(r.plan, String(r.errors))
  const s = r.plan.shots[0]
  assert.ok(!/["“”]/.test(s.line?.text ?? '"'))
  assert.ok(s.seconds >= lineSeconds(s.line?.text ?? ''), `${s.seconds} s`)
  assert.ok(seconds > 0)
})

test('Anúncio: o produto tem de aparecer, e no último plano', () => {
  const { plan, seconds } = example('ad')
  plan.shots.at(-1).product = false
  assert.match((read(plan, 'ad', seconds).errors ?? []).join('\n'), /product/)
})

test('Clipe: a soma dos planos é a da música, sem continuação, e nem todos cantam', () => {
  const { plan } = example('clip')
  plan.shots[1].after = 'continue'
  const r = read(plan, 'clip', 20)
  assert.ok(r.plan, String(r.errors))
  assert.equal(r.plan.shots.reduce((n, s) => n + s.seconds, 0), 20)
  assert.ok(r.plan.shots.every(s => s.after === 'cut'))
  plan.shots.forEach((/** @type {any} */ s) => (s.sings = true))
  assert.match((read(plan, 'clip', 16).errors ?? []).join('\n'), /sings/)
})

test('fitShots fecha a conta e para no limite', () => {
  const sum = (/** @type {{ seconds: number }[]} */ l) => l.reduce((n, s) => n + s.seconds, 0)
  assert.equal(sum(fitShots([{ seconds: 3 }, { seconds: 5 }], 15, 2, 8)), 15)
  assert.equal(sum(fitShots([{ seconds: 3 }, { seconds: 5 }], 60, 2, 8)), 16)
  assert.equal(sum(fitShots([{ seconds: 8 }, { seconds: 8 }], 1, 2, 8)), 4)
  assert.deepEqual(fitShots([], 10, 2, 8), [])
  assert.equal(songAt([{ seconds: 4 }, { seconds: 3 }], 2, 10), 17)
})

test('o idioma da fala sai das palavras dela, com acento e tudo; sem pista, o do app', () => {
  assert.equal(spokenLang('Você mentiu.', 'en'), 'Brazilian Portuguese')
  assert.equal(spokenLang('Où est-ce que vous étiez ?', 'en'), 'French')
  assert.equal(spokenLang('¿Dónde estabas?', 'pt-BR'), 'Spanish')
  assert.equal(spokenLang('Where did you get that?', 'pt-BR'), 'English')
  assert.equal(spokenLang('どこにいたの', 'en'), 'Japanese')
  assert.equal(spokenLang('Где ты был?', 'en'), 'Russian')
  assert.equal(spokenLang('Clara!', 'pt-BR'), 'Brazilian Portuguese')
})

test('Drama: o exemplo fala o idioma da pessoa, e fala noutra língua volta ao modelo', () => {
  const names = { en: 'English', 'pt-BR': 'Brazilian Portuguese', es: 'Spanish', fr: 'French', de: 'German', ru: 'Russian', 'zh-CN': 'Simplified Chinese', ja: 'Japanese' }
  for (const [code, lang] of Object.entries(names)) {
    const m = /Example \(([^,]+), 16 seconds\): (.*)$/s.exec(directorSystem({ lang, studio: 'drama' }))
    assert.equal(m?.[1], lang)
    const r = readDirector(m[2], { seconds: 16, studio: 'drama', spoken: SPOKEN[code] })
    assert.deepEqual(r.errors ?? [], [], lang)
  }
  assert.match((readDirector(JSON.stringify(example('drama').plan), { seconds: 16, studio: 'drama', spoken: SPOKEN['pt-BR'] }).errors ?? []).join('\n'), /must be in Brazilian Portuguese/)
  // Sem pista não acusa: nome, uma palavra, e palavras que duas línguas dividem.
  for (const t of ['Clara!', 'Tu me enganou.', 'Ok.']) assert.equal(wrongTongue(t, SPOKEN['pt-BR']), false, t)
  assert.equal(wrongTongue('Il vient du bureau.', SPOKEN.fr), false)
})

test('o pedido do plano com som: só quem fala mexe a boca, e no clipe só quem canta', () => {
  const d = read(example('drama').plan, 'drama', 16).plan
  assert.ok(d)
  const line = soundText(d, d.shots[0], 'pt-BR')
  assert.match(line, /Clara speaks in English.*"Where did you get that ring\?"/s)
  assert.match(line, /No music/)
  assert.match(soundText(d, d.shots[2]), /Nobody speaks/)
  assert.match(line, /in full view until the very last frame/)
  assert.doesNotMatch(soundText(d, { ...d.shots[0], action: 'Clara turns and walks out of the room' }), /in full view/)
  // O jeito de andar só vai quando a ação é andar.
  const slow = { ...d, cast: d.cast.map(c => ({ ...c, traits: { ...c.traits, movement: 'fast, jerky steps' } })) }
  assert.doesNotMatch(soundText(slow, { ...d.shots[0], action: 'Clara grips the edge of the table' }), /jerky/)
  assert.match(soundText(slow, { ...d.shots[0], action: 'Clara enters the room' }), /jerky/)
  assert.match(motionText({ ...slow, studio: undefined }, { ...d.shots[0], action: 'Clara grips the edge of the table' }), /jerky/)
  assert.deepEqual([readStaysCheck('{"face": false, "why": "empty table"}'), readStaysCheck('{"face": "no"}'), readStaysCheck('')], [{ ok: false, why: 'empty table' }, null, null])
  // Citar legenda, mesmo negando, faz o LTX escrever uma no vídeo.
  for (const s of d.shots) assert.doesNotMatch(soundText(d, s, 'pt-BR'), /subtitle|caption|text on screen/i)
  const c = read(example('clip').plan, 'clip', 16).plan
  assert.ok(c)
  assert.match(soundText(c, c.shots[1]), /sings the song/)
  assert.match(soundText(c, c.shots[0]), /every mouth stays closed/)
})

test('o quadro do Anúncio deixa o rótulo do produto e continua sem outra letra; os outros, nenhuma', () => {
  const p = read(example('ad').plan, 'ad', 12).plan
  assert.ok(p)
  p.product = 'a tall amber glass bottle with a black cap'
  const on = frameText(p, p.shots[1], false, true)
  assert.match(on, /amber glass bottle/)
  assert.match(on, /only words in the picture are the ones already printed/)
  assert.doesNotMatch(frameText(p, p.shots[0], false, false), /amber glass bottle|already printed/)
  assert.match(motionText(p, p.shots[1]), /exactly the same shape/)
})

test('a descrição do produto perde o pensamento do modelo e as aspas', () => {
  assert.equal(readProduct('<think>hm</think> "A tall amber bottle."'), 'A tall amber bottle')
  assert.equal(readProduct(undefined), '')
})

test('a música entra no roteiro com o estilo e a letra', () => {
  assert.match(songBrief({ prompt: 'bossa', english: 'soft bossa nova', lyrics: '[Verse]\nOi' }), /soft bossa nova.*\[Verse\] Oi/)
  assert.match(songBrief(undefined), /audio file/)
  assert.match(directorPrompt('x', '9:16', 15, [], 'The song: y'), /\nThe song: y/)
  assert.doesNotMatch(directorPrompt('x', '9:16', 15), /song/)
})

test('visuais: os do studio dele, sem chave repetida entre studios', () => {
  assert.equal(looksFor('drama'), LOOKS)
  assert.equal(looksFor('anime'), STUDIO_LOOKS.anime)
  const keys = [...Object.keys(LOOKS), ...Object.keys(STUDIO_LOOKS.anime), ...Object.keys(STUDIO_LOOKS.ad)]
  assert.equal(new Set(keys).size, keys.length)
})

/** @param {string} studio @param {any[]} shots */
const doc = (studio, shots) => ({
  id: 'f', song: /** @type {any} */ (null), film: 'film.mp4',
  plan: { studio, shots: shots.map(s => ({ size: 'medium', camera: 'static', place: 'p1', cast: ['c1'], action: 'a', beat: '', after: 'cut', ...s })) },
  frames: shots.map((_, i) => `f${i}`), odd: shots.map(() => null), clips: shots.map((_, i) => `v${i}`),
})

test('Clipe: mudar a ordem ou a duração refaz só quem canta num trecho novo da música', () => {
  const d = /** @type {any} */ (doc('clip', [{ seconds: 4, sings: false }, { seconds: 3, sings: true }, { seconds: 4, sings: false }, { seconds: 3, sings: true }]))
  const moved = moveShot(d, 0, 1)
  assert.deepEqual(moved.clips, [null, 'v0', 'v2', 'v3'])
  const longer = editShot(d, 0, { seconds: 5 })
  assert.deepEqual(longer.clips, [null, null, 'v2', null])
  // No Cinema, a mesma troca não tira os vídeos dos outros.
  assert.deepEqual(moveShot(/** @type {any} */ (doc('', d.plan.shots)), 0, 1).clips, ['v1', 'v0', 'v2', 'v3'])
})

test('trocar a música: no Clipe refaz quem canta; nos outros, só a montagem', () => {
  const song = { title: 's', audioFile: 's.mp3', start: 0 }
  const clip = withSong(/** @type {any} */ (doc('clip', [{ seconds: 4, sings: false }, { seconds: 3, sings: true }])), song)
  assert.deepEqual(clip.clips, ['v0', null])
  assert.equal(clip.film, undefined)
  const film = withSong(/** @type {any} */ (doc('', [{ seconds: 4 }, { seconds: 3 }])), song)
  assert.deepEqual(film.clips, ['v0', 'v1'])
  assert.equal(film.film, undefined)
})

test('mudar só a fala guarda o quadro e tira o vídeo', () => {
  const d = editShot(/** @type {any} */ (doc('drama', [{ seconds: 4, line: { who: 'c1', text: 'a' } }, { seconds: 3 }])), 0, { line: { who: 'c1', text: 'b' } })
  assert.equal(d.frames[0], 'f0')
  assert.equal(d.clips[0], null)
  assert.equal(d.clips[1], 'v1')
})

test('o filme com trilha: sozinha, ou baixa por baixo das vozes; sem trilha, o pedido de sempre', () => {
  assert.equal(joinPrompt(['a.mp4', 'b.mp4']).join.inputs.complete_audio, undefined)
  const song = { audio: 's.mp3 [output]', start: 5, seconds: 12 }
  const over = joinPrompt(['a.mp4', 'b.mp4'], song)
  assert.deepEqual(over.join.inputs.complete_audio, ['songCut', 0])
  assert.deepEqual([over.songCut.inputs.start_index, over.songCut.inputs.duration], [5, 12])
  const under = joinPrompt(['a.mp4', 'b.mp4', 'c.mp4'], { ...song, voices: true })
  assert.deepEqual(under.join.inputs.complete_audio, ['mix', 0])
  assert.deepEqual(under.mix.inputs.audio1, ['voices2', 0])
  assert.ok(Number(under.songLow.inputs.volume) < 0)
  // Toda ligação aponta para um nó que existe.
  for (const node of Object.values(under)) for (const v of Object.values(node.inputs)) if (Array.isArray(v)) assert.ok(under[v[0]], String(v[0]))
})

test('a página lê e toca os sons do app e os arquivos escolhidos, e não fala com a internet', () => {
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(readFileSync(new URL('../src/renderer/index.html', import.meta.url), 'utf8'))?.[1] ?? ''
  const rule = (/** @type {string} */ k) => csp.split(';').map(s => s.trim()).find(s => s.startsWith(`${k} `)) ?? ''
  assert.match(rule('connect-src'), /'self' frames:$/)
  assert.match(rule('media-src'), /frames: blob:$/)
  assert.doesNotMatch(csp, /https?:|\*/)
})

test('roteiro editado: fala longa num plano não trava os outros, e aumentar a fala guarda o quadro', () => {
  const { plan } = example('drama')
  plan.shots[0].line.text = 'palavra '.repeat(40)
  const r = read(plan, 'drama', 0)
  assert.ok(r.plan, String(r.errors))
  assert.equal(r.plan.shots.length, plan.shots.length)
  const n = r.plan.shots.length
  const all = (/** @type {string} */ k) => r.plan.shots.map((_, i) => `${k}${i}`)
  const doc = { plan: r.plan, frames: all('q'), odd: all('o'), clips: all('v'), film: 'f' }
  const done = editShot(doc, 0, { line: { who: 'c1', text: 'uma fala maior' }, seconds: 5 })
  assert.deepEqual([done.frames[0], done.clips[0], done.film], ['q0', null, undefined])
  assert.equal(editShot(doc, 0, { seconds: 5, size: 'wide' }).frames[0], null, 'mudar o enquadramento junto refaz o quadro')
  assert.ok(n >= 2)
})

test('Anúncio: trocar a foto refaz só os planos do produto e o que continua deles', () => {
  const shot = (/** @type {boolean} */ product, after = 'cut') => ({ place: 'p1', seconds: 3, product, after })
  const doc = { product: 'a.png', plan: { studio: 'ad', product: 'frasco', shots: [shot(false), shot(true, 'continue'), shot(false), shot(false)] }, frames: ['q0', 'q1', 'q2', 'q3'], odd: [null, null, null, null], clips: ['v0', 'v1', 'v2', 'v3'], film: 'f' }
  const done = withProduct(/** @type {any} */ (doc), { file: 'b.png' })
  assert.deepEqual([done.product, done.plan.product, done.frames, done.clips, done.film], ['b.png', 'frasco', ['q0', null, null, 'q3'], ['v0', null, null, 'v3'], undefined])
  assert.equal(withProduct(/** @type {any} */ (doc), { look: 'lata' }).product, 'a.png')
})

test('Anúncio: o quadro pede um produto só, e a conferência reprova dois, nenhum ou outro', () => {
  const { plan } = example('ad')
  const text = frameText({ ...plan, studio: 'ad', product: 'an amber bottle' }, { ...plan.shots.at(-1), cast: [] }, false, true)
  assert.match(text, /exactly one product/)
  const read = (/** @type {any} */ x) => readProductCheck(JSON.stringify(x))
  assert.deepEqual(read({ count: 1, same: true, why: '' }), { ok: true, why: '' })
  assert.equal(read({ count: 2, same: true, why: '' })?.ok, false)
  assert.equal(read({ count: 0, same: true, why: '' })?.ok, false)
  assert.deepEqual(read({ count: 1, same: false, why: 'round cap' }), { ok: false, why: 'round cap' })
  for (const bad of [{ same: true }, { count: '1', same: true }, { count: 1 }, 'x']) assert.equal(read(bad), null)
})

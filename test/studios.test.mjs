// @ts-check
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { mp4Info } from '../src/engine/mp4.mjs'
import { videoBody, videoModels } from '../src/engine/cloud.mjs'
import { clipDue, cloudSeconds, cloudText, filmCameras, filmsHere, fitClips, settleOrders, shotCost, shotPictures, withSet, directorPrompt, directorSystem, editShot, frameText, joinPrompt, looksFor, LOOKS, motionText, moveShot, readDirector, readProduct, readProductCheck, readStaysCheck, songBrief, soundText, withProduct, withSong, craftErrors, frameDue, pickVersion, withMember } from '../src/engine/director.mjs'
import { shotLength, trimOf } from '../src/engine/trim.mjs'
import { fitShots, lineSeconds, songAt, spokenLang, STUDIO_KINDS, STUDIO_LOOKS, STUDIO_RULES, studioKind, SPOKEN, wrongTongue } from '../src/engine/studios.mjs'
import { STORIES, storyLines, storySeconds, storyText } from '../src/engine/stories.mjs'
import { LANGS, setLang } from '../src/i18n.mjs'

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
  assert.match(bad(p => p.shots.forEach((/** @type {any} */ s) => (s.line = null))), /Only 0 of the \d+ shots have a "line"/)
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

test('mudar só os segundos ou a câmera guarda o quadro, e a voz ou o movimento só marcam os vídeos que os usam', () => {
  const { plan } = example('drama')
  const n = plan.shots.length
  const all = (/** @type {string} */ k) => Array.from({ length: n }, (_, i) => `${k}${i}`)
  const [id] = plan.shots.map((/** @type {any} */ s) => s.line?.who).filter(Boolean)
  const doc = { plan: { ...read(plan, 'drama', 0).plan }, sheets: { [id]: 'folha' }, frames: all('q'), odd: Array(n).fill(null), clips: all('v'), own: { v0: 2 }, film: 'f' }
  for (const change of [{ seconds: 5 }, { camera: 'push_in' }, { seconds: 5, camera: 'pull_out' }]) {
    const next = editShot(doc, 1, /** @type {any} */ (change))
    assert.deepEqual([next.frames[1], next.clips[1], next.film], ['q1', null, undefined], JSON.stringify(change))
    assert.equal(frameText(next.plan, next.plan.shots[1], true), frameText(doc.plan, doc.plan.shots[1], true), 'o desenho é o mesmo')
  }
  // O aviso do vídeo sai com ele; o do desenho fica.
  const bad = { ...doc, odd: all('saiu do lugar'), takes: [[], [{ file: 'q1', odd: 'mão estranha' }]] }
  assert.equal(editShot(bad, 1, { camera: 'push_in' }).odd[1], 'mão estranha')
  assert.equal(editShot({ ...bad, takes: undefined }, 1, { camera: 'push_in' }).odd[1], null)
  assert.equal(editShot({ ...bad, takes: undefined, clips: Array(n).fill(null) }, 1, { camera: 'push_in' }).odd[1], 'saiu do lugar1')
  const voice = withMember(doc, 'cast', id, { voice: 'low voice' })
  assert.deepEqual([voice.clips, voice.sheets, voice.film], [doc.clips, doc.sheets, undefined])
  const speaks = doc.plan.shots.map((s, i) => s.line?.who === id && i > 0)
  assert.deepEqual(voice.clips.map((_, i) => clipDue(voice, i)), speaks, 'só quem fala, e nunca o vídeo da pessoa')
  assert.ok(speaks.includes(true) && voice.frames.every((_, i) => !frameDue(voice, i)))

  const cinema = { ...doc, own: {}, plan: { ...doc.plan, studio: /** @type {const} */ ('cinema') } }
  const moved = withMember(cinema, 'cast', id, { traits: { ...cinema.plan.cast.find(c => c.id === id)?.traits, movement: 'quick nervous steps' } })
  assert.equal(moved.sheets[id], 'folha')
  assert.deepEqual(moved.clips, cinema.clips)
  assert.ok(moved.clips.some((_, i) => clipDue(moved, i)) && moved.frames.every((_, i) => !frameDue(moved, i)))
  assert.equal(withMember(cinema, 'cast', id, { traits: { hair: 'red hair' } }).sheets[id], undefined, 'o que o desenho mostra refaz a folha')
})

test('voltar a uma versão de outro lugar põe corte onde continuar não vale', () => {
  const s = (/** @type {string} */ place, after = 'cut') => ({ place, seconds: 3, action: 'x', after })
  const doc = /** @type {any} */ ({ plan: { shots: [{ ...s('cozinha', 'continue'), take: 2, versions: [{ n: 1, shot: s('rua'), frame: 'a1', clip: 'v1', odd: null }] }, s('cozinha')] }, frames: ['a2', 'b'], odd: [null, null], clips: ['v2', 'w'] })
  assert.deepEqual(pickVersion(doc, 0, 1).plan.shots.map((/** @type {any} */ x) => [x.place, x.after]), [['rua', 'cut'], ['cozinha', 'cut']])
})

test('Anúncio: trocar a foto ou o texto do produto guarda o que foi feito e marca só os planos dele', () => {
  const shot = (/** @type {boolean} */ product, after = 'cut') => ({ place: 'p1', seconds: 3, product, after })
  const doc = { product: 'a.png', plan: { studio: 'ad', product: 'frasco', shots: [shot(false), shot(true, 'continue'), shot(false), shot(false)] }, frames: ['q0', 'q1', 'q2', 'q3'], odd: [null, null, null, null], clips: ['v0', 'v1', 'v2', 'v3'], film: 'f' }
  const done = withProduct(/** @type {any} */ (doc), { file: 'b.png' })
  assert.deepEqual([done.product, done.plan.product, done.frames, done.clips, done.film], ['b.png', 'frasco', doc.frames, doc.clips, undefined])
  assert.deepEqual(doc.frames.map((_, i) => clipDue(done, i)), [false, true, false, false])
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

const models = videoModels({
  data: [
    { id: 'meta/muse-video-2', name: 'Muse Video 2', input_modalities: ['text', 'image', 'video', 'audio'].map(type => ({ type })), required_input_modalities: ['text'], supported_frame_images: [], supported_aspect_ratios: ['16:9', '9:16'], supported_resolutions: ['720p'], supported_durations: [30, 4, 5, 6], generate_audio: true, pricing_skus: { video_input_seconds: '0.08', video_output_seconds_720p: '0.08' } },
    { id: 'alibaba/wan-3', name: 'Wan 3', architecture: { input_modalities: ['text', 'image'] }, supported_frame_images: ['first_frame', 'last_frame'], supported_aspect_ratios: ['16:9', '9:16'], supported_resolutions: ['480p', '720p', '1080p'], supported_durations: [2, 5, 10], generate_audio: true, pricing_skus: { duration_seconds_720p: '0.1' } },
    { id: 'x/only-wide', name: 'Wide', architecture: { input_modalities: ['text', 'image'] }, supported_frame_images: ['first_frame'], supported_aspect_ratios: ['16:9'], supported_resolutions: ['720p'], supported_durations: [5], pricing_skus: { duration_seconds: '0.1' } },
    { id: 'x/text-only', name: 'Text', architecture: { input_modalities: ['text'] }, supported_frame_images: [], supported_aspect_ratios: ['9:16'], supported_resolutions: ['720p'], supported_durations: [5], pricing_skus: { duration_seconds: '0.1' } },
    { id: 'x/no-price', name: 'Pixels', architecture: { input_modalities: ['text', 'image'] }, supported_frame_images: ['first_frame'], supported_aspect_ratios: ['9:16'], supported_resolutions: ['720p'], supported_durations: [5], pricing_skus: { cents_per_megapixel_second: '5' } },
    { id: 'x/tokens', name: 'Tokens', architecture: { input_modalities: ['text', 'image'] }, supported_frame_images: ['first_frame'], supported_aspect_ratios: ['9:16'], supported_resolutions: ['720p'], supported_durations: [4, 5], pricing_skus: { video_tokens: '0.00001' } },
  ],
})
const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0, 0])
const drama = () => {
  const { plan, seconds } = example('drama')
  const read_ = read(plan, 'drama', seconds).plan
  assert.ok(read_)
  return read_
}

test('nuvem no Studio: só filma quem parte do quadro, no formato do filme e com preço conhecido', () => {
  assert.deepEqual(filmCameras(models, '9:16').map(m => m.id), ['meta/muse-video-2', 'alibaba/wan-3', 'x/tokens'])
  assert.deepEqual(filmCameras(models, '16:9').map(m => m.id), ['meta/muse-video-2', 'alibaba/wan-3', 'x/only-wide'])
  const [muse, wan] = models
  assert.deepEqual([cloudSeconds(muse, 3), cloudSeconds(muse, 5), cloudSeconds(wan, 3), cloudSeconds(wan, 60)], [4, 5, 5, 10])
  const plan = drama()
  const shot = { ...plan.shots[0], seconds: 3, cast: ['c1', 'c2'], place: 'p1', product: true }
  const have = { sheets: { c1: 'a', c2: 'b', p1: 'c' }, product: 'd' }
  // Muse: 4 s a US$ 0,08, mesmo com o plano de 3 s; as fotos não custam.
  assert.ok(Math.abs((shotCost(muse, shot, have) ?? 0) - 0.32) < 1e-9)
  assert.deepEqual(shotPictures(muse, shot, have).map(p => p.kind), ['frame', 'cast', 'cast', 'product'])
  assert.deepEqual(shotPictures(muse, { ...shot, cast: ['c1'], product: false }, { sheets: { p1: 'c' } }).map(p => p.kind), ['frame', 'place'], 'folha que não existe não entra')
  assert.deepEqual(shotPictures(wan, shot, have).map(p => p.kind), ['frame'])
  // O Muse não aceita primeiro quadro: vão as referências, e nunca as duas coisas.
  const a = videoBody(muse, { prompt: 'x', ratio: '9:16', size: '720p', seconds: 4, pictures: [jpg, jpg, jpg, jpg, jpg] })
  assert.equal(a.input_references?.length, 4)
  assert.ok(!('frame_images' in a))
  assert.equal(a.provider.data_collection, 'deny')
  const b = videoBody(wan, { prompt: 'x', first: jpg, pictures: [jpg] })
  assert.ok(b.frame_images && !('input_references' in b))
  assert.ok(!('input_references' in videoBody(wan, { prompt: 'x', pictures: [jpg] })), 'modelo de primeiro quadro não recebe referência')
  const text = cloudText(plan, shot, muse, shotPictures(muse, shot, have), 'pt')
  assert.match(text, /^Image 1 is the opening frame/)
  assert.match(text, new RegExp(`Image 2 is the reference sheet of ${plan.cast[0].name}`))
  assert.match(text, /Image 4 is the product/)
  assert.doesNotMatch(cloudText(plan, shot, wan, shotPictures(wan, shot, have)), /Image 1/)
  assert.doesNotMatch(text, /subtitle|caption/i)
  assert.equal(filmsHere({ ...plan, studio: 'clip' }, { ...shot, sings: true }), true)
  assert.equal(filmsHere(plan, { ...shot, sings: true }), false)
})

test('nuvem no Studio: o vídeo que chega entra no plano certo, o perdido avisa e o que está sendo feito espera', () => {
  const plan = drama()
  const n = plan.shots.length
  plan.shots[0].after = 'continue'
  const doc = { plan, frames: plan.shots.map((_, i) => `f${i}`), odd: plan.shots.map(() => null), clips: plan.shots.map((_, i) => (i === 1 ? 'old' : null)), orders: plan.shots.map((_, i) => (i === 0 ? 'A' : i === 2 ? 'B' : null)), film: 'x' }
  assert.equal(settleOrders(doc, { A: { state: 'making' }, B: { state: 'making' } }, 'no'), doc)
  assert.equal(settleOrders(doc, {}, 'no'), doc, 'pedido sem resposta não é perdido')
  const came = settleOrders(doc, { A: { state: 'ready', file: 'new.mp4' }, B: { state: 'lost' } }, 'no')
  assert.deepEqual(came.clips.slice(0, 2), ['new.mp4', null], 'o seguinte continuava do vídeo de antes')
  assert.equal(came.frames[1], null)
  assert.equal(came.odd[2], 'no')
  assert.deepEqual(came.orders, Array(n).fill(null))
  assert.equal(came.film, undefined)
  // O modelo filmou 6 s onde o roteiro pede menos: o filme sabe quanto o plano dura, e no Clipe a sobra sai, senão a boca dos seguintes atrasa.
  const want = plan.shots[0].seconds
  const long = { A: { state: /** @type {const} */ ('ready'), file: 'new.mp4', seconds: want + 2 } }
  const drama6 = settleOrders(doc, long, 'no')
  assert.equal(shotLength(drama6, 0), want + 2)
  assert.equal(trimOf(drama6, 0), null)
  const clip6 = settleOrders({ ...doc, plan: { ...plan, studio: 'clip' } }, long, 'no')
  assert.deepEqual(trimOf(clip6, 0), [0, want])
  assert.equal(shotLength(clip6, 0), want)
  assert.equal(trimOf(settleOrders({ ...doc, plan: { ...plan, studio: 'clip' } }, { A: { ...long.A, seconds: want } }, 'no'), 0), null)
  // Mudou a ordem com um pedido no ar: ele vai junto com o plano.
  assert.equal(moveShot({ ...doc, plan: { ...plan, shots: plan.shots.map(s => ({ ...s, after: /** @type {const} */ ('cut') })) } }, 2, 0).orders?.[0], 'B')
})

test('nuvem no Studio: trocar quem filma guarda o quadro; mudar a ação não', () => {
  const plan = drama()
  plan.shots.forEach(s => (s.after = 'cut'))
  const doc = { plan, frames: plan.shots.map((_, i) => `f${i}`), odd: plan.shots.map(() => null), clips: plan.shots.map((_, i) => `c${i}`) }
  const by = editShot(doc, 1, { by: 'meta/muse-video-2' })
  assert.deepEqual([by.frames[1], by.clips[1], by.clips[0]], ['f1', null, 'c0'])
  assert.equal(editShot(doc, 1, { by: 'meta/muse-video-2', action: 'x' }).frames[1], null)
  const again = readDirector(JSON.stringify(by.plan), { seconds: 0, english: false, studio: 'drama' })
  assert.equal(again.plan?.shots[1].by, 'meta/muse-video-2', 'a escolha sobrevive à releitura do roteiro')
  assert.equal(readDirector(JSON.stringify({ ...by.plan, shots: by.plan.shots.map(s => ({ ...s, by: 'https://evil.example/x' })) }), { seconds: 0, english: false, studio: 'drama' }).plan?.shots[0].by, undefined)
})

test('montagem mista: ajusta o tamanho do que veio da nuvem e dá silêncio a quem não tem som', () => {
  const here = { file: 'a.mp4', width: 704, height: 1280, duration: 3, audio: false }
  const paid = { file: 'b.mp4', width: 720, height: 1280, duration: 4, audio: true, cloud: true }
  assert.deepEqual(fitClips([paid, here]), [{ file: 'b.mp4', fit: { width: 704, height: 1280 } }, { file: 'a.mp4', silent: 3 }])
  assert.deepEqual(fitClips([here, here]), [{ file: 'a.mp4' }, { file: 'a.mp4' }])
  const graph = joinPrompt(fitClips([paid, here]))
  assert.deepEqual(graph.sized0.inputs, { image: ['parts0', 0], upscale_method: 'lanczos', width: 704, height: 1280, crop: 'center' })
  assert.deepEqual(graph.made0.inputs.audio, ['parts0', 1])
  assert.deepEqual(graph.made1.inputs.audio, ['quiet1', 0])
  assert.deepEqual([graph.join.inputs['videos.video0'], graph.join.inputs['videos.video1']], [['made0', 0], ['made1', 0]])
  // Sem nuvem, o pedido é o de sempre: nada é recodificado.
  assert.deepEqual(joinPrompt(['a', 'b']), joinPrompt([{ file: 'a' }, { file: 'b' }]))
  assert.ok(!Object.values(joinPrompt(['a', 'b'])).some(x => x.class_type === 'CreateVideo'))
  const voices = joinPrompt(fitClips([paid, here]), { audio: 's', start: 0, seconds: 7, voices: true })
  assert.equal(voices.voice1.class_type, 'EmptyAudio', 'plano mudo não tem faixa para ler')
  for (const g of [graph, voices]) for (const x of Object.values(g)) for (const v of Object.values(x.inputs)) if (Array.isArray(v)) assert.ok(g[v[0]], String(v[0]))
})

test('direção: set, ângulo e emoção entram no quadro e no vídeo, sobrevivem à releitura, e valor inventado some', () => {
  const plan = drama()
  const id = plan.shots[0].cast[0]
  const raw = { ...plan, set: { camera: 'super8', light: 'beams', lens: 'lava', junk: 'x' }, shots: plan.shots.map((s, i) => (i ? s : { ...s, angle: 'low', feel: { [id]: 'fear', c9: 'joy' } })) }
  const p = readDirector(JSON.stringify(raw), { seconds: 0, english: false, studio: 'drama' }).plan
  assert.ok(p)
  assert.deepEqual(p.set, { camera: 'super8', light: 'beams' })
  assert.deepEqual(p.shots[0].feel, { [id]: 'fear' })
  for (const text of [frameText(p, p.shots[0], true, false), motionText(p, p.shots[0])]) assert.match(text, /eyes wide with fear/)
  assert.match(frameText(p, p.shots[0], true, false), /low angle[\s\S]*Super 8[\s\S]*visible beams of light[\s\S]*Setting:/)
  assert.equal(readDirector(JSON.stringify({ ...raw, set: undefined }), { seconds: 0, english: false, studio: 'drama' }).plan?.set, undefined)
  const doc = { plan: p, sheets: { c1: 'x', p1: 'y' }, frames: ['a'], odd: [null], clips: ['b'], film: 'f' }
  const other = withSet(doc, { camera: 'mono' })
  assert.deepEqual(other.sheets, { c1: 'x' }, 'a folha do personagem fica; o lugar, que é a referência de luz, sai')
  assert.ok(other.clips.every(c => c === null) && other.film === undefined)
  assert.equal(withSet(doc, { light: 'beams', camera: 'super8' }), doc, 'o mesmo set não refaz nada')
})

test('montagem do roteiro: gancho, tamanhos repetidos e plano vazio voltam ao modelo; a última resposta passa', () => {
  const { plan, seconds } = example('ad')
  const bad = structuredClone(plan)
  bad.shots[0].product = false
  bad.shots[1].size = bad.shots[2].size = 'wide'
  bad.shots[1].place = bad.shots[2].place
  const errors = (read(bad, 'ad', seconds).errors ?? []).join('\n')
  assert.match(errors, /Shot 1: open on the product/)
  assert.match(errors, /same "size", people and place/)
  assert.match(errors, /"extreme_close" of the product/)
  assert.ok(readDirector(JSON.stringify(bad), { seconds, studio: 'ad', lenient: true }).plan)
  // Roteiro editado pela pessoa (seconds 0) não é cobrado.
  assert.ok(readDirector(JSON.stringify(bad), { seconds: 0, studio: 'ad' }).plan)
  const quick = directorPrompt('x', '9:16', 15, [], '', 'fast')
  const slow = directorPrompt('x', '9:16', 15, [], '', 'calm')
  assert.match(quick, /about 7 shots, cut fast/)
  assert.match(slow, /about 3 shots, cut slowly/)
})

test('mp4: lê tamanho, duração e som do cabeçalho, e não se perde com arquivo cortado', () => {
  const box = (/** @type {string} */ type, /** @type {Buffer[]} */ ...inside) => {
    const body = Buffer.concat(inside)
    const head = Buffer.alloc(8)
    head.writeUInt32BE(body.length + 8)
    head.write(type, 4, 'latin1')
    return Buffer.concat([head, body])
  }
  const mvhd = Buffer.alloc(100)
  mvhd.writeUInt32BE(1000, 12)
  mvhd.writeUInt32BE(4500, 16)
  // Câmera lenta: 3 s com 720 quadros, em dois ritmos.
  const stts = Buffer.alloc(24)
  ;[0, 2, 700, 100, 20, 120].forEach((v, i) => stts.writeUInt32BE(v, i * 4))
  const trak = (/** @type {string} */ kind, w = 0, h = 0, turned = false) => {
    const tkhd = Buffer.alloc(84)
    tkhd.writeUInt32BE(kind === 'vide' ? 3000 : 4500, 20)
    tkhd.writeInt32BE(turned ? 65536 : 0, 44)
    tkhd.writeUInt32BE(w * 65536, 76)
    tkhd.writeUInt32BE(h * 65536, 80)
    const hdlr = Buffer.alloc(24)
    hdlr.write(kind, 8, 'latin1')
    return box('trak', box('tkhd', tkhd), box('mdia', box('hdlr', hdlr), box('minf', box('stbl', box('stts', stts)))))
  }
  const file = (/** @type {Buffer[]} */ ...t) => Buffer.concat([box('ftyp', Buffer.from('isom')), box('moov', box('mvhd', mvhd), ...t)])
  assert.deepEqual(mp4Info(file(trak('vide', 720, 1280), trak('soun'))), { width: 720, height: 1280, seconds: 4.5, picture: 3, frames: 720, audio: true, channels: 1 })
  assert.deepEqual(mp4Info(file(trak('vide', 1280, 720, true))), { width: 720, height: 1280, seconds: 4.5, picture: 3, frames: 720, audio: false, channels: 0 })
  for (const cut of [0, 5, 20, 60, 200]) assert.equal(mp4Info(file(trak('vide', 720, 1280)).subarray(0, cut)), null, String(cut))
  assert.equal(mp4Info(Buffer.from('<html>not a video</html>')), null)
})

test('roteiro: num close ninguém entra nem anda; num plano aberto pode', () => {
  const shot = (/** @type {any} */ size, action = 'Ana walks into the room') => /** @type {any} */ ({ seconds: 3, size, camera: 'static', place: 'p1', cast: ['c1'], action, beat: '', after: 'cut' })
  const said = (/** @type {any[]} */ ...shots) => craftErrors(shots, 'drama', 1).join(' ')
  assert.match(said(shot('close'), shot('wide')), /Shot 1: a "close" cannot show someone entering/)
  assert.doesNotMatch(said(shot('close', 'Ana stares at the runway lights, lips trembling'), shot('wide')), /cannot show/)
})

test('histórias prontas: dez, nos 8 idiomas, com os quatro momentos somando a duração do filme', () => {
  assert.equal(STORIES.length, 10)
  assert.equal(new Set(STORIES.map(s => s.key)).size, 10)
  for (const lang of Object.keys(LANGS)) {
    setLang(lang)
    for (const s of STORIES) {
      const where = `${lang} ${s.key}`
      assert.equal(storyLines(s).filter(l => l.trim()).length, 5, where)
      assert.ok(STUDIO_RULES.drama.lengths.includes(storySeconds(s)), where)
      for (const seconds of STUDIO_RULES.drama.lengths) {
        const text = storyText(s, seconds)
        const at = text.split('\n').slice(1).map(l => /^(\d+)–(\d+) /.exec(l)?.slice(1).map(Number) ?? assert.fail(l))
        assert.deepEqual([at[0][0], at[3][1]], [0, seconds], where)
        at.forEach(([a, b], i) => assert.ok(b - a >= 2 && (!i || a === at[i - 1][1]), `${where} ${text}`))
        assert.ok(text.length <= 2000, where) // o campo da ideia
        assert.match(directorPrompt(text, '9:16', seconds), /comes in moments/, where)
      }
    }
  }
  setLang('en')
  // Ideia comum, até com números, sai como sempre.
  assert.doesNotMatch(directorPrompt('two brothers, 10-12 years old, find a boat', '9:16', 15), /comes in moments/)
})

test('drama: a soma que passa do filme é acertada nos planos mais longos, sem cortar a fala', () => {
  const { plan } = example('drama')
  const long = { ...plan, shots: plan.shots.map((/** @type {any} */ s) => ({ ...s, seconds: 8 })) }
  const r = read(long, 'drama', 16)
  assert.deepEqual(r.errors ?? [], [])
  assert.equal(r.plan?.shots.reduce((n, s) => n + s.seconds, 0), 16)
  for (const s of r.plan?.shots ?? []) assert.ok(s.seconds >= lineSeconds(s.line?.text ?? ''))
  const short = { ...plan, shots: plan.shots.map((/** @type {any} */ s) => ({ ...s, seconds: 2, line: null })) }
  assert.doesNotMatch(read(short, 'drama', 16).errors?.join(' ') ?? '', /add up/)
  // Dentro do aceito, nada muda; no roteiro que a pessoa editou (seconds 0), também não.
  assert.deepEqual(read(plan, 'drama', 16).plan?.shots.map(s => s.seconds), [4, 4, 3, 5])
  assert.deepEqual(read(long, 'drama', 0).plan?.shots.map(s => s.seconds), [8, 8, 8, 8])
})

test('drama: hora de começo no lugar da duração, e a cobrança diz quantas falas faltam e onde', () => {
  const { plan } = example('drama')
  const clock = { ...plan, shots: plan.shots.map((/** @type {any} */ s, /** @type {number} */ i) => ({ ...s, seconds: i * 4 })) }
  assert.deepEqual(read(clock, 'drama', 16).plan?.shots.map(s => s.seconds), [4, 4, 4, 4])
  const mute = { ...plan, shots: plan.shots.map((/** @type {any} */ s, /** @type {number} */ i) => ({ ...s, line: i ? null : s.line })) }
  assert.match(read(mute, 'drama', 16).errors?.join(' ') ?? '', /Only 1 of the 4 shots have a "line" and at least 2 must.*shots 2, 3, 4\./)
})

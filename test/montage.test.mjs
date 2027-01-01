// @ts-check
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { canEdit } from '../src/engine/framesnodes.mjs'
import { captionChunks, captionLines, captionsOf, captionTimes, contactOf, coverShot, srt, cutFilm, cutPrompt, cutsIn, editSeconds, hasMontage, measurePrompt, readFacts, speechOf, wordCaptions, wordsIn } from '../src/engine/montage.mjs'
import { directorSystem, editShot, frameText, motionText, readDirector } from '../src/engine/director.mjs'
import { isFight, STUDIO_KINDS } from '../src/engine/studios.mjs'

const FPS = 24
/** Medidas de um plano: seconds, com a fala de from a to (volume 0,1 sobre um fundo) e o golpe num quadro. @param {number} seconds @param {{ talk?: [number, number], floor?: number, hit?: number, mute?: boolean, size?: [number, number], fps?: number }} [o] */
const facts = (seconds, o = {}) => {
  const fps = o.fps ?? FPS
  const n = Math.round(seconds * fps)
  const [w, h] = o.size ?? [704, 1280]
  return {
    fps,
    frames: n,
    width: w,
    height: h,
    motion: Array.from({ length: n }, (_, i) => (o.hit !== undefined && Math.abs(i - o.hit) < 2 ? 0.08 : 0.004)),
    focus: /** @type {[number, number][]} */ (Array.from({ length: n }, () => [0.6, 0.3])),
    sound: o.mute ? null : Array.from({ length: Math.round(seconds * 50) }, (_, i) => (o.talk && i / 50 >= o.talk[0] && i / 50 < o.talk[1] ? 0.1 + (i % 5) * 0.01 : (o.floor ?? 0.002))),
  }
}
const shot = (/** @type {any} */ s) => ({ seconds: 3, size: 'medium', camera: 'static', place: 'p1', cast: ['c1'], action: 'x', beat: '', after: 'cut', ...s })
const drama = (/** @type {any[]} */ ...shots) => /** @type {any} */ ({ studio: 'drama', shots: shots.map(shot), cast: [], places: [] })
const anime = (/** @type {any[]} */ ...shots) => /** @type {any} */ ({ studio: 'anime', shots: shots.map(shot), cast: [], places: [] })
const line = (/** @type {string} */ who, /** @type {string} */ text) => ({ line: { who, text }, cast: [who] })

/** O que toda montagem tem de respeitar, com qualquer plano. @param {any} edit @param {any[]} f */
const sound = (edit, f) => {
  const total = edit.steps.reduce((/** @type {number} */ n, /** @type {any} */ s) => n + s.n, 0)
  for (const s of edit.steps) {
    const end = f[s.src].frames / f[s.src].fps
    assert.ok(Number.isInteger(s.n) && s.n > 0, `quadros ${s.n}`)
    assert.ok(s.from >= 0 && s.to >= s.from - 1e-9 && s.to <= end + 0.05, `passo fora do vídeo: ${s.from}-${s.to} de ${end}`)
    for (const z of s.zoom ?? []) assert.ok(z >= 1 && z <= 3)
    for (const p of s.at ?? []) assert.ok(p >= 0 && p <= 1)
  }
  for (const s of edit.sounds) assert.ok(s.seconds > 0 && s.from >= 0 && s.at >= 0 && s.at < total / edit.fps && s.from + s.seconds <= f[s.src].frames / f[s.src].fps + 0.05, JSON.stringify(s))
  for (const e of edit.effects) assert.ok(e.at >= 0 && e.seconds > 0 && Number.isFinite(e.gain), JSON.stringify(e))
  edit.captions.forEach((/** @type {any} */ c, /** @type {number} */ i) => {
    assert.ok(c.to > c.from && c.from >= 0 && c.to <= total, JSON.stringify(c))
    if (i) assert.ok(c.from >= edit.captions[i - 1].to, 'duas legendas ao mesmo tempo')
  })
  return total
}

test('a fala é achada com barulho por baixo; silêncio, ruído igual e estalo não são fala', () => {
  const clear = speechOf(facts(4, { talk: [1.2, 2.6] }).sound)
  assert.ok(clear && Math.abs(clear.from - 1.2) < 0.06 && Math.abs(clear.to - 2.6) < 0.06, JSON.stringify(clear))
  const noisy = speechOf(facts(4, { talk: [1.2, 2.6], floor: 0.025 }).sound)
  assert.ok(noisy && Math.abs(noisy.from - 1.2) < 0.06 && Math.abs(noisy.to - 2.6) < 0.06, JSON.stringify(noisy))
  assert.equal(speechOf(facts(4).sound), null)
  assert.equal(speechOf(facts(4, { floor: 0.05 }).sound), null)
  assert.equal(speechOf(null), null)
  assert.equal(speechOf([]), null)
})

test('drama: corta o silêncio, a fala passa por cima de quem ouve calado, e nunca sobre quem fala junto', () => {
  const plan = drama({ ...line('c1', 'Você mentiu para mim todos esses anos.') }, { cast: ['c2'], line: null, size: 'close' }, line('c2', 'Eu posso explicar.'))
  const f = [facts(4, { talk: [1, 3] }), facts(3), facts(4, { talk: [0.6, 1.8] })]
  const edit = cutFilm(plan, f, { captions: captionsOf(plan) })
  sound(edit, f)
  assert.ok(editSeconds(edit) < 11 * 0.85, `${editSeconds(edit)} s de 11`)
  // A imagem do plano 1 sai antes do fim da fala, e o som dele segue.
  const first = edit.sounds.find(s => s.src === 0)
  const picture = edit.steps.filter(s => s.src === 0).reduce((n, s) => n + s.n, 0) / edit.fps
  assert.ok(first && first.at + first.seconds > picture + 0.3, 'a fala deveria continuar sobre a reação')
  assert.ok(first.from + first.seconds >= 3, 'a fala inteira tem de ser ouvida')
  // Quem ouve é a mesma pessoa que fala: sem sobrepor.
  const same = cutFilm(drama(line('c1', 'Não pode ser.'), { cast: ['c1'], line: null }), [facts(4, { talk: [1, 3] }), facts(3)], {})
  assert.ok(same.sounds[0].seconds <= same.steps.filter(s => s.src === 0).reduce((n, s) => n + s.n, 0) / same.fps + 0.15)
  // O seguinte começa falando na hora: sem sobrepor, para as vozes não se misturarem.
  const both = [facts(4, { talk: [1, 3] }), facts(4, { talk: [0.1, 1.8] })]
  const talk = cutFilm(drama(line('c1', 'Não pode ser.'), line('c2', 'Pode sim.')), both, {})
  const [a, b] = talk.sounds
  assert.ok(a.at + (3 - a.from) <= b.at + (0.1 - b.from) + 0.02, 'as duas falas se misturam')
})

test('drama: a voz fraca sobe e a forte desce até o mesmo volume, com limite', () => {
  const loud = facts(3, { talk: [0.5, 2] })
  const f = [{ ...loud, sound: /** @type {number[]} */ (loud.sound).map(v => v * 4) }, facts(3, { talk: [0.5, 2] })]
  const { sounds } = cutFilm(drama(line('c1', 'Oi.'), line('c2', 'Oi.')), f, {})
  assert.ok(sounds[0].gain < 0.45 && sounds[1].gain > 1, JSON.stringify(sounds.map(s => s.gain)))
  const faint = facts(3, { talk: [0.5, 2] })
  const up = cutFilm(drama(line('c1', 'Oi.'), line('c2', 'Oi.')), [{ ...faint, sound: /** @type {number[]} */ (faint.sound).map(v => v * 0.15) }, f[1]], {})
  assert.ok(up.sounds[0].gain <= 2.5)
})

test('drama: o plano que continua do anterior não perde o começo, nem o de antes o fim', () => {
  const f = [facts(4, { talk: [1, 2] }), facts(4, { talk: [1, 2] })]
  const edit = cutFilm(drama({ ...line('c1', 'Espera.'), after: 'continue' }, line('c1', 'Fica.')), f, {})
  const [a, b] = [0, 1].map(src => edit.steps.filter(s => s.src === src && !s.flash))
  assert.ok(Math.abs(/** @type {any} */ (a.at(-1)).to - 4) < 0.01 && b[0].from === 0)
})

test('drama: fala que o som não mostra ainda tem legenda; sem legendas pedidas, nenhuma', () => {
  const plan = drama(line('c1', 'Ninguém me ouviu gritar.'), line('c2', 'Eu ouvi.'))
  const f = [facts(3), facts(3, { talk: [0.5, 1.5] })]
  const edit = cutFilm(plan, f, { captions: captionsOf(plan) })
  sound(edit, f)
  assert.equal(edit.captions.length, 2)
  assert.equal(cutFilm(plan, f, {}).captions.length, 0)
})

test('legenda em arquivo: os tempos do filme montado, no formato .srt', () => {
  const plan = drama(line('c1', 'Ninguém me ouviu gritar.'), line('c2', 'Eu ouvi.'))
  const edit = cutFilm(plan, [facts(3), facts(3, { talk: [0.5, 1.5] })], { captions: captionsOf(plan) })
  const said = captionTimes(edit, captionsOf(plan))
  assert.deepEqual(said.map(c => c.text), ['Ninguém me ouviu gritar.', 'Eu ouvi.'])
  assert.ok(said.every(c => c.from < c.to && c.to <= editSeconds(edit)) && said[0].to <= said[1].from)
  assert.equal(srt([{ from: 0.5, to: 2, text: 'Oi.' }, { from: 3661.0415, to: 3662.9996, text: 'Tchau.' }]), '1\r\n00:00:00,500 --> 00:00:02,000\r\nOi.\r\n\r\n2\r\n01:01:01,042 --> 01:01:03,000\r\nTchau.\r\n')
})

test('capa: o golpe na luta, o rosto de perto no fim do drama, e nunca um plano sem quadro', () => {
  const tale = drama({ size: 'close' }, { size: 'wide', cast: [] }, { size: 'close', ...line('c1', 'Foi você.') }, { size: 'wide' })
  assert.equal(coverShot(tale, ['a', 'b', 'c', 'd']), 2)
  assert.equal(coverShot(tale, ['a', 'b', null, 'd']), 0)
  assert.equal(coverShot(tale, [null, null, null, null]), -1)
  assert.equal(coverShot(anime({ size: 'close' }, { size: 'wide', fx: 'strike' }, { size: 'close' }), ['a', 'b', 'c']), 1)
})

test('legendas: as palavras exatas do roteiro, em pedaços curtos, nos 8 idiomas', () => {
  const said = ['Você mentiu para mim todos esses anos, e agora quer que eu perdoe?', 'Where did you get that ring? My husband was buried with it.', '¿De dónde sacaste ese anillo?', "D'où vient cette bague ?", 'Donaudampfschifffahrtsgesellschaftskapitän ist mein Mann.', 'Откуда у вас это кольцо? С ним похоронили моего мужа.', '这枚戒指你从哪来的？我丈夫是戴着它下葬的。', 'その指輪、どこで手に入れたの？夫と一緒に埋めたはずよ。']
  const bare = (/** @type {string} */ t) => t.replace(/\s/g, '')
  for (const t of said) {
    const parts = captionChunks(t)
    assert.equal(bare(parts.join('')), bare(t), 'nenhuma letra muda')
    for (const p of parts) assert.ok(p.length <= 46 && !/^[,.!?。、？！]/.test(p), p)
  }
  assert.ok(captionChunks(said[6]).length >= 2)
  assert.deepEqual(captionChunks('  '), [])
  assert.deepEqual(captionChunks(/** @type {any} */ (null)), [])
})

test('legenda em duas linhas parecidas, sem partir palavra', () => {
  const measure = (/** @type {string} */ t) => t.length * 10
  assert.deepEqual(captionLines('Oi.', measure, 200), ['Oi.'])
  const two = captionLines('Meu marido foi enterrado com ele', measure, 200)
  assert.equal(two.length, 2)
  assert.equal(two.join(' '), 'Meu marido foi enterrado com ele')
  assert.ok(Math.abs(two[0].length - two[1].length) <= 9)
  const ja = captionLines('夫と一緒に埋めたはずよ', measure, 80)
  assert.equal(ja.join(''), '夫と一緒に埋めたはずよ')
  assert.deepEqual(captionLines('Supercalifragilístico', measure, 50), ['Supercalifragilístico'])
})

test('anime: o golpe cai no quadro em que mais coisa se mexe, com impacto, pausa e tremida', () => {
  const f = [facts(3), facts(3, { hit: 40 }), facts(3)]
  assert.equal(Math.abs(contactOf(f[1]).frame - 40) <= 1, true)
  const edit = cutFilm(anime({ fx: 'charge' }, { fx: 'strike' }, { fx: 'aftermath' }), f, { seed: 3 })
  sound(edit, f)
  const ink = edit.steps.findIndex(s => s.flash === 'ink')
  assert.ok(ink > 0 && edit.steps[ink].src === 1 && Math.abs(edit.steps[ink].from * FPS - 40) <= 1)
  assert.ok(edit.steps[ink + 1].shake && edit.steps[ink + 1].from === edit.steps[ink + 1].to, 'depois do impacto, a imagem para e treme')
  // O som do golpe cai no quadro do impacto.
  const at = edit.steps.slice(0, ink).reduce((n, s) => n + s.n, 0) / FPS
  assert.ok(edit.effects.some(e => e.kind === 'hit' && Math.abs(e.at - at) < 0.002))
})

test('anime: nunca mais de um clarão por segundo, e "sem clarões" tira todos sem tirar os golpes', () => {
  const list = Array.from({ length: 8 }, () => ({ fx: 'clash' }))
  const f = list.map(() => {
    const x = facts(2)
    for (const h of [10, 22, 34]) for (const k of [h - 1, h, h + 1]) x.motion[k] = 0.09
    return x
  })
  const edit = cutFilm(anime(...list), f, {})
  sound(edit, f)
  let at = 0
  /** @type {number[]} */
  const flashes = []
  for (const s of edit.steps) {
    if (s.flash === 'ink') flashes.push(at / edit.fps)
    at += s.n
  }
  assert.ok(flashes.length > 2)
  flashes.forEach((t, i) => i && assert.ok(t - flashes[i - 1] >= 1, `${flashes[i - 1]} e ${t}`))
  const hits = (/** @type {any} */ e) => e.effects.filter((/** @type {any} */ x) => x.kind === 'hit').length
  const calm = cutFilm(anime(...list), f, { calm: true })
  assert.ok(!calm.steps.some(s => s.flash) && hits(calm) === hits(edit) && hits(edit) >= 16)
})

test('anime: numa luta, o plano sem golpe fica só com o pedaço que mais se mexe; o que continua fica inteiro', () => {
  const f = [facts(3, { hit: 55 }), facts(3, { hit: 40 }), facts(3), facts(3)]
  const secs = (/** @type {any} */ e, /** @type {number} */ src) => e.steps.filter((/** @type {any} */ s) => s.src === src).reduce((/** @type {number} */ n, /** @type {any} */ s) => n + s.n, 0) / e.fps
  const edit = cutFilm(anime({}, { fx: 'strike' }, { size: 'close' }, { fx: 'aftermath' }), f, {})
  sound(edit, f)
  assert.ok(Math.abs(secs(edit, 0) - 1.15) < 0.05 && Math.abs(secs(edit, 2) - 0.85) < 0.05)
  assert.ok(edit.steps[0].from <= 55 / FPS && edit.steps[0].to >= 55 / FPS, 'o pedaço tem de ter o movimento')
  const joined = cutFilm(anime({ after: 'continue' }, {}, { fx: 'strike' }, {}), f, {})
  assert.ok(secs(joined, 0) > 2.7 && secs(joined, 1) > 2.7)
  assert.ok(secs(cutFilm(anime({}, {}, {}, {}), f, {}), 0) > 2.7, 'fora de uma luta o plano fica inteiro')
})

test('anime: a troca de golpes tem corrida antes do primeiro impacto, e sai mesmo com um movimento só no começo', () => {
  const f = { ...facts(2, { hit: 30 }) }
  for (const k of [4, 5, 6]) f.motion[k] = 0.2
  const edit = cutFilm(anime({ fx: 'clash' }, {}), [f, facts(2)], {})
  sound(edit, [f, facts(2)])
  const before = edit.steps.slice(0, edit.steps.findIndex(s => s.flash)).reduce((n, s) => n + s.n, 0)
  assert.ok(before >= 8, `impacto no quadro ${before}`)
  const lone = facts(2)
  lone.motion.fill(0)
  lone.motion[10] = 0.2
  sound(cutFilm(anime({ fx: 'clash' }, {}), [lone, facts(2)], {}), [lone, facts(2)])
})

test('anime: numa luta, o plano que anda de verdade fica mais tempo e passa um pouco mais rápido', () => {
  const slow = { ...facts(3, { hit: 40 }), fps: 16, frames: 49 }
  const live = { ...slow, motion: slow.motion.map(() => 0.04) }
  const kept = (/** @type {any} */ f, /** @type {any} */ s = {}) => {
    const e = cutFilm(anime(s, { fx: 'strike' }), [f, facts(3, { hit: 40 })], {})
    sound(e, [f, facts(3, { hit: 40 })])
    const x = /** @type {any} */ (e.steps.find((/** @type {any} */ k) => k.src === 0))
    return { seen: x.to - x.from, speed: ((x.to - x.from) * e.fps) / x.n }
  }
  assert.ok(Math.abs(kept(slow).seen - 1.15) < 0.05 && Math.abs(kept(slow).speed - 1) < 0.05)
  assert.ok(Math.abs(kept(live).seen - 1.7) < 0.05 && Math.abs(kept(live).speed - 1.2) < 0.05, JSON.stringify(kept(live)))
  assert.ok(Math.abs(kept(live, { size: 'close' }).seen - 0.85) < 0.05, 'um rosto continua curto')
})

test('anime: sem luta, nada pisca nem treme; o plano parado, curto e o de um movimento só também saem', () => {
  const f = [facts(3), facts(5), facts(2)]
  const edit = cutFilm(anime({}, {}, {}), f, {})
  sound(edit, f)
  assert.ok(!edit.steps.some(s => s.flash || s.shake || s.lines))
  assert.ok(edit.steps.every(s => s.hold === 2))
  assert.equal(edit.steps.at(-1)?.fade, 'out')
  for (const fx of ['charge', 'strike', 'clash', 'aftermath', undefined])
    for (const seconds of [0.3, 0.6, 1, 2, 5, 8])
      for (const hit of [undefined, 0, Math.round(seconds * FPS) - 1]) {
        const list = [facts(seconds, { hit }), facts(seconds, { mute: true })]
        sound(cutFilm(anime({ fx }, { fx }), list, {}), list)
      }
})

test('planos de tamanhos, ritmos e som diferentes (nuvem): o filme segue o primeiro', () => {
  const f = [facts(3, { talk: [0.5, 2], fps: 25 }), facts(4, { mute: true, size: [1080, 1920], fps: 30 }), facts(4, { talk: [1, 2], size: [1281, 721], fps: 23.976 })]
  const edit = cutFilm(drama(line('c1', 'Oi.'), { line: null }, line('c1', 'Tchau.')), f, {})
  sound(edit, f)
  assert.deepEqual([edit.width, edit.height, edit.fps], [704, 1280, 25])
  assert.ok(!edit.sounds.some(s => s.src === 1))
  const odd = cutFilm(anime({}, {}), [facts(2, { size: [705, 1281] }), facts(2)], {})
  assert.deepEqual([odd.width, odd.height], [704, 1280])
})

test('a trilha começa pelo tamanho do filme montado; sem trilha, sem música', () => {
  const f = [facts(4, { talk: [1, 2] }), facts(4, { talk: [1, 2] })]
  const plan = drama(line('c1', 'Oi.'), line('c1', 'Tchau.'))
  let told = 0
  const edit = cutFilm(plan, f, { music: s => ((told = s), -4) })
  assert.equal(told, editSeconds(edit))
  assert.equal(edit.music?.start, 0)
  assert.equal(cutFilm(plan, f, { music: null }).music, undefined)
})

test('a mesma entrada dá a mesma montagem; studio sem montagem e medida faltando param', () => {
  const f = [facts(3, { hit: 30 }), facts(3)]
  const plan = anime({ fx: 'strike' }, {})
  assert.deepEqual(cutFilm(plan, f, { seed: 5 }), cutFilm(plan, f, { seed: 5 }))
  assert.throws(() => cutFilm({ ...plan, studio: 'cinema' }, f))
  assert.throws(() => cutFilm(plan, f.slice(1)))
  assert.deepEqual(STUDIO_KINDS.filter(hasMontage), ['anime', 'drama'])
  assert.ok(cutsIn(cutFilm(plan, f)) >= 1)
})

test('as medidas do motor são conferidas antes de usar', () => {
  const good = [facts(1), facts(1, { mute: true })]
  assert.deepEqual(readFacts(JSON.stringify(good), 2), good)
  for (const bad of ['', 'x', '{}', JSON.stringify(good.slice(1)), JSON.stringify([{ ...good[0], motion: [1] }, good[1]]), JSON.stringify([{ ...good[0], fps: 0 }, good[1]]), JSON.stringify([null, good[1]])]) assert.equal(readFacts(bad, 2), null, bad.slice(0, 30))
})

test('os pedidos ao motor e o motor sem os nós', () => {
  const known = JSON.parse(readFileSync(new URL('./fixtures/frames-nodes.json', import.meta.url), 'utf8'))
  for (const n of [cutPrompt([], /** @type {any} */ ({}), [], '').film, measurePrompt([]).out]) assert.deepEqual(Object.keys(n.inputs).sort(), Object.keys(known[n.class_type].input.required).sort(), 'as entradas do nó no motor')
  const edit = cutFilm(anime({}, {}), [facts(2), facts(2)])
  const g = cutPrompt(['a "b".mp4', 'c.mp4'], edit, ['l.png'], 'song.mp3 [output]')
  assert.deepEqual(JSON.parse(String(g.film.inputs.files)), ['a "b".mp4 [output]', 'c.mp4 [output]'])
  assert.deepEqual(JSON.parse(String(g.film.inputs.edit)), JSON.parse(JSON.stringify(edit)))
  assert.equal(g.film.inputs.music, 'song.mp3 [output]')
  assert.equal(measurePrompt(['a.mp4']).out.class_type, 'FramesMeasureShots')
  assert.equal(canEdit(new Set(/** @type {any} */ (['FramesMeasureShots', 'FramesEditFilm']))), true)
  assert.equal(canEdit(new Set(/** @type {any} */ (['FramesMeasureShots', 'FramesCrop']))), false)
})

// O roteiro da luta

test('a ideia de luta é reconhecida nos 8 idiomas, e arma ou luto sozinhos não', () => {
  for (const t of ['A girl fights a demon', 'uma luta na chuva', 'Dos guerreros pelean', 'Deux femmes se battent', 'Zwei Ritter kämpfen', 'Бой двух роботов', '两个剑客决斗', '二人の剣士の戦い']) assert.ok(isFight(t), t)
  for (const t of ['A blacksmith makes a sword', 'uma família em luto', 'Uma menina com pipa', 'el pelo rojo', '戦争の話', 'бойкот', '', undefined]) assert.ok(!isFight(t), String(t))
})

test('o exemplo de luta passa na própria conferência, e a luta sem ritmo volta ao modelo', () => {
  const system = directorSystem({ lang: 'English', studio: 'anime', fight: true })
  const m = /Example \(English, (\d+) seconds\): (.*)$/s.exec(system)
  assert.ok(m)
  const plan = JSON.parse(m[2])
  const read = (/** @type {any} */ p, o = {}) => readDirector(JSON.stringify(p), { seconds: Number(m[1]), studio: 'anime', fight: true, ...o })
  const ok = read(plan)
  assert.deepEqual(ok.errors ?? [], [])
  assert.deepEqual(ok.plan?.shots.map(s => s.fx), ['clash', undefined, undefined, 'charge', 'strike', undefined, 'aftermath'])
  const change = (/** @type {(p: any) => void} */ fn) => {
    const p = structuredClone(plan)
    fn(p)
    return (read(p).errors ?? []).join(' ')
  }
  assert.match(change(p => p.shots.forEach((/** @type {any} */ s) => (s.fx = null))), /"fx": "strike"/)
  assert.match(change(p => (p.shots[3].fx = null)), /"charge"/)
  assert.match(change(p => (p.shots[6].fx = null)), /"aftermath"/)
  assert.match(change(p => (p.shots[4].size = 'close')), /"medium" or "wide"/)
  assert.match(change(p => ((p.shots[4].fx = null), (p.shots[1].fx = 'strike'))), /Too many quiet shots/)
  // Fora de uma luta ninguém cobra, e fora do Anime o campo não entra.
  const calm = structuredClone(plan)
  calm.shots.forEach((/** @type {any} */ s) => (s.fx = null))
  assert.deepEqual(read(calm, { fight: false }).errors ?? [], [])
  assert.ok(!read(plan, { studio: 'cinema', fight: false }).plan?.shots.some(s => s.fx))
  assert.ok(!directorSystem({ lang: 'English', studio: 'anime' }).includes('aftermath'))
  assert.equal(directorSystem({ lang: 'English', studio: 'drama', fight: true }), directorSystem({ lang: 'English', studio: 'drama' }))
})

test('o momento da luta muda a pose e o movimento; trocá-lo guarda o que já foi filmado', () => {
  const plan = /** @type {any} */ ({ studio: 'anime', look: 'anime', cast: [{ id: 'c1', name: 'Rin', look: 'a girl' }], places: [], shots: [shot({ cast: ['c1'], size: 'wide', fx: 'strike' }), shot({ cast: [], size: 'wide' })] })
  assert.match(frameText(plan, plan.shots[0]), /blow of Rin comes straight at the camera/)
  assert.match(motionText(plan, plan.shots[0]), /explosive/)
  assert.ok(!/foreshortened/.test(frameText(plan, plan.shots[1])) && !/explosive/.test(motionText(plan, plan.shots[1])))
  const doc = /** @type {any} */ ({ plan, frames: ['a', 'b'], odd: [null, null], clips: ['c', 'd'], film: 'f' })
  const next = editShot(doc, 1, { fx: 'aftermath' })
  assert.deepEqual([next.frames, next.clips, next.film, next.plan.shots[1].fx], [['a', 'b'], ['c', 'd'], undefined, 'aftermath'])
  assert.deepEqual(editShot(doc, 1, { fx: 'charge', action: 'y' }).clips, ['c', null])
})

test('palavra por palavra: cada palavra acende na vez dela, dentro da legenda, sem buraco nem duas juntas', () => {
  const plan = drama(line('c1', 'Você mentiu para mim todos esses anos.'), line('c2', '夫と一緒に埋めたはずよ'))
  const texts = captionsOf(plan)
  const edit = cutFilm(plan, [facts(4, { talk: [1, 3] }), facts(3, { talk: [0.5, 2] })], { captions: texts })
  const lit = wordCaptions(edit, texts)
  const count = texts.reduce((n, t) => n + wordsIn(t.text).words.length, 0)
  assert.deepEqual(lit.map(c => c.layer), Array.from({ length: count }, (_, k) => texts.length + k), 'uma camada por palavra, depois das legendas')
  let k = 0
  for (const c of edit.captions) {
    const mine = lit.slice(k, (k += wordsIn(texts[c.layer].text).words.length))
    assert.equal(mine[0].from, c.from)
    assert.equal(mine[mine.length - 1].to, c.to)
    mine.forEach((m, i) => i && assert.equal(m.from, mine[i - 1].to))
  }
  assert.equal(wordsIn('Oi.').words.join(''), 'Oi.')
})

test('o vídeo da pessoa entra inteiro na montagem, com o som dele', () => {
  const mine = { ...facts(8, { talk: [0.5, 7.5] }), own: true }
  const films = [[drama(line('c1', 'Espera.'), { line: null }, line('c1', 'Vai.')), [facts(4, { talk: [1, 3.9] }), mine, facts(3, { talk: [0.5, 2] })]], [anime({ fx: 'strike' }, { fx: 'strike' }, {}), [facts(3, { hit: 40 }), mine, facts(2)]]]
  for (const [plan, f] of /** @type {any[]} */ (films)) {
    const edit = cutFilm(plan, f, {})
    const steps = edit.steps.filter(s => s.src === 1)
    assert.ok(steps.length === 1 && Math.abs(steps[0].n / edit.fps - 8) < 0.1 && !steps[0].zoom && !steps[0].hold, plan.studio)
    const [sound] = edit.sounds.filter(s => s.src === 1)
    assert.ok(sound.from === 0 && sound.seconds > 7.9, plan.studio)
  }
})

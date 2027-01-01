// @ts-check
import assert from 'node:assert/strict'
import test from 'node:test'
import { wholeEdit, canSound, filmSound, FILM_SOUND_FILES, heardText, hitPrompt, hitsOf, hitText, scoreStyle, SOUND_NODES, soundWindows, watchEdit, watchPrompt, WINDOW } from '../src/engine/filmsound.mjs'
import { GENRES } from '../src/engine/director.mjs'
import { cutFilm, editSeconds } from '../src/engine/montage.mjs'
import { envelope, loudness, peakOf, RATE } from '../src/engine/soundmix.mjs'

const shot = (/** @type {any} */ o) => ({ seconds: 3, size: 'wide', camera: 'static', place: 'p1', cast: ['c1'], action: 'Kira runs.', beat: '', after: 'cut', ...o })
const film = (/** @type {any[]} */ shots, /** @type {any} */ more = {}) => /** @type {any} */ ({
  title: 't', logline: 'l', genre: 'action', look: 'anime', studio: 'anime',
  cast: [{ id: 'c1', name: 'Kira', look: 'a determined swordswoman in her twenties' }, { id: 'c2', name: 'Ro', look: 'towering demon of fire, red skin' }],
  places: [{ id: 'p1', name: 'Templo', look: 'ruined stone temple, rain pouring down, torches' }], shots: shots.map(shot), ...more,
})
const facts = (/** @type {number} */ seconds, /** @type {any} */ more = {}) => {
  const frames = Math.round(seconds * 16) + 1
  return { fps: 16, frames, width: 960, height: 1664, motion: Array.from({ length: frames }, (_, i) => (i === 20 ? 0.4 : 0.02)), focus: Array.from({ length: frames }, () => /** @type {[number, number]} */ ([0.5, 0.5])), sound: null, ...more }
}
const fight = film([{ fx: 'clash', action: 'Kira parries the claw of Ro with her sword.' }, { fx: 'charge', action: 'Kira lifts her blade.' }, { fx: 'strike', action: 'Kira cuts through Ro and fire explodes outward.' }, { fx: 'aftermath', action: 'Kira walks away in the rain.' }])
const cut = cutFilm(fight, [facts(2), facts(2), facts(2, { contact: 20 }), facts(3)], { seed: 5 })
/** @param {number} seconds @param {(t: number) => number} f */
const pcm = (seconds, f) => ({ rate: RATE, channels: [0, 1].map(() => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => f(i / RATE))) })
const tone = (/** @type {number} */ hz, /** @type {number} */ g) => (/** @type {number} */ t) => Math.sin(2 * Math.PI * hz * t) * g

test('o pedido conta o filme na ordem, sem nome próprio, com o som do lugar e de cada momento', () => {
  const t = heardText(fight, [0, 1, 2, 3])
  assert.doesNotMatch(t, /Kira|\bRo\b/)
  assert.match(t, /^Anime fight\. The place: ruined stone temple/)
  assert.match(t, /First: The determined swordswoman parries the claw of the towering demon of fire/)
  assert.ok(t.indexOf('First:') < t.indexOf('lifts her blade') && t.indexOf('lifts her blade') < t.indexOf('explodes outward') && t.indexOf('explodes outward') < t.indexOf('walks away'))
  assert.match(t, /All along: pouring rain, crackling fire\./)
  assert.match(t, /No speech is present\. No music is present\.$/)
  // Só o trecho pedido, e um nome dentro de outra palavra fica.
  assert.doesNotMatch(heardText(fight, [3]), /blade|fight/)
  assert.match(heardText(film([{ action: 'Ro breaks the Rock.' }]), [0]), /demon of fire breaks the Rock/)
})

test('o som do lugar vem da palavra inteira: janela não é vento, lembrar não é fogo', () => {
  const around = (/** @type {string} */ look) => heardText(film([{ action: 'Kira waits.' }], { look: 'anime', places: [{ id: 'p1', name: 'x', look }] }), [0]).match(/All along: ([^.]+)/)?.[1] ?? ''
  for (const look of ['a tall window in a quiet room', 'a wall she remembers', 'the room of a family member', 'the seat of a driver', 'electricity poles', 'a rainbow over a wall', 'long hair that streams down', 'an ex boss who fired everyone', 'the desk of an engineer', 'a clean lavatory', 'a brainstorm on a board', 'a marketing poster']) assert.equal(around(look), '', look)
  /** @type {[string, RegExp][]} */
  const heard = [['a windy hill', /wind/], ['snowy mountains', /wind/], ['a thunderstorm', /rain.*thunder/], ['a rainy night', /rain/], ['a campfire', /fire/], ['burning flames', /fire/], ['glowing embers', /fire/], ['the seashore', /waves/], ['a sea of clouds', /waves/], ['a small stream', /water/], ['two rivers', /water/], ['pine forests', /birds/], ['city streets', /city/], ['a dark alley', /city/], ['two beaches', /waves/], ['a sandstorm', /^gusts of wind$/], ['a snowstorm', /^gusts of wind$/], ['a storm', /rain/], ['a rainstorm', /rain/], ['a jet engine', /machines/], ['a night market', /crowd/], ['two bonfires', /fire/], ['a windstorm', /wind/], ['a whirlwind of leaves', /wind/], ['a rocky shoreline', /waves/], ['a beachfront bar', /waves/], ['a rainforest', /birds/], ['an old marketplace', /crowd/], ['a megacity', /city/]]
  for (const [look, want] of heard) assert.match(around(look), want, look)
})

test('a arma que atira ou falha não é fogo: nada de fogueira no trecho inteiro', () => {
  const around = (/** @type {string} */ action) => heardText(film([{ action }], { look: 'anime', places: [{ id: 'p1', name: 'x', look: 'a quiet empty room' }] }), [0]).match(/All along: ([^.]+)/)?.[1] ?? ''
  for (const action of ['The pistol misfires in her hand.', 'Her spell backfires.', 'A gun misfire stops him.', 'Kira fires her rifle.', 'Ro fires at the drone.', 'The gunfire stops.', 'They wait for a ceasefire.', 'She fires two shots.', 'Kira fires wildly.', 'Ro fires into the air.', 'Kira aims, fires her rifle, and ducks.', 'They fire their rifles.', 'Ro fires a warning shot.']) assert.equal(around(action), '', action)
  for (const action of ['She lights two campfires.', 'Small fires burn around her.', 'The fire spreads.', 'A wildfire closes in.', 'Bushfires close in on the farm.', 'A hellfire rises from the pit.', 'Fires at the camp glow in the night.', 'Soldiers light the fires the scouts prepared.', 'She lights fires at the camp.', 'There are fires at every entrance.', 'Small fires at the gate.', 'A fire near the guns.', 'Kira fires her rifle as the camp fire spreads.']) assert.equal(around(action), 'crackling fire', action)
})

test('um impacto por contato, do material do golpe; só o golpe maior é o grande', () => {
  const hits = hitsOf(cut, fight)
  assert.ok(hits.length >= 2)
  assert.equal(hits.filter(h => h.big).length, 1)
  assert.equal(hits.at(-1)?.big, true)
  assert.match(hits.at(-1)?.shot.action ?? '', /explodes/)
  assert.match(hitText(/** @type {any} */ (fight.shots[0]), false).text, /steel swords/)
  assert.match(hitText(/** @type {any} */ (fight.shots[2]), true).text, /fiery explosion.*sub bass/)
  assert.match(hitText(/** @type {any} */ (shot({ action: 'Kira kicks him.' })), false).text, /punch/)
  // Uma troca de golpes sozinha não ganha a explosão.
  const only = cutFilm(film([{ fx: 'clash' }, {}]), [facts(3), facts(2)])
  assert.ok(hitsOf(only, film([{ fx: 'clash' }, {}])).every(h => !h.big))
  assert.deepEqual(hitsOf(cutFilm(film([{}, {}]), [facts(2), facts(2)]), film([{}, {}])), [])
})

test('o filme que o LTX vê: pequeno, mudo, nos mesmos passos, em múltiplos de 32', () => {
  const small = watchEdit(cut)
  assert.deepEqual([small.width, small.height, small.effects, small.sounds, small.captions, small.music], [384, 640, [], [], [], undefined])
  assert.deepEqual(small.steps.slice(0, -1), cut.steps)
  assert.deepEqual([watchEdit({ ...cut, width: 1664, height: 960 }).width, watchEdit({ ...cut, width: 960, height: 960 }).width], [640, 512])
})

test('filme curto num trecho só; comprido, cortado na troca de plano, sem buraco e dentro do limite do modelo', () => {
  assert.deepEqual(soundWindows(cut), [{ from: 0, to: cut.steps.reduce((n, s) => n + s.n, 0), shots: [0, 1, 2, 3] }])
  const plan = film(Array.from({ length: 14 }, (_, i) => ({ action: `Kira ${i}.` })))
  const long = cutFilm(plan, plan.shots.map(() => facts(5)))
  const w = soundWindows(long)
  assert.ok(w.length > 1)
  w.forEach((x, i) => (assert.equal(x.from, i ? w[i - 1].to : 0), assert.ok(x.to - x.from < WINDOW - 16)))
  assert.equal(w.at(-1)?.to, long.steps.reduce((n, s) => n + s.n, 0))
  // Um plano maior que o trecho também é dividido.
  const one = soundWindows({ ...cut, steps: [{ src: 0, from: 0, to: 30, n: 720 }] })
  assert.ok(one.length >= 3 && one.every(x => x.to - x.from < WINDOW - 16))
})

test('os pedidos ao motor: imagem parada, ligações que existem e só nós conferidos antes', () => {
  const known = new Set([...SOUND_NODES, 'GetVideoComponents', 'ImageFromBatch', 'CheckpointLoaderSimple', 'LTXAVTextEncoderLoader', 'LTXVAudioVAELoader', 'VAEEncode', 'SolidMask', 'SetLatentNoiseMask', 'CLIPTextEncode', 'LTXVConditioning', 'RandomNoise', 'KSamplerSelect', 'SamplerCustomAdvanced', 'LTXVSeparateAVLatent', 'LoraLoaderModelOnly', 'CFGGuider', 'ManualSigmas', 'LTXVScheduler'])
  const files = new Set(FILM_SOUND_FILES.map(f => f.name))
  for (const g of [watchPrompt(['a.mp4'], watchEdit(cut), { from: 0, frames: 97 }, 'x', 1, 'best'), watchPrompt(['a.mp4'], watchEdit(cut), { from: 8, frames: 97 }, 'x', 1, 'fast'), hitPrompt({ text: 'x', frames: 73 }, 1)]) {
    for (const [k, n] of Object.entries(g)) {
      assert.ok(known.has(n.class_type), n.class_type)
      for (const v of Object.values(n.inputs)) {
        if (Array.isArray(v)) assert.ok(g[v[0]], `${k} liga em ${v[0]}`)
        if (typeof v === 'string' && /\.safetensors$/.test(v)) assert.ok(files.has(v), v)
      }
    }
  }
  const g = watchPrompt(['a.mp4'], watchEdit(cut), { from: 0, frames: 97 }, 'x', 1, 'best')
  assert.equal(g.still.inputs.value, 0)
  assert.equal(g.guide.inputs.audio_cfg, 4)
  assert.ok(canSound(Object.fromEntries(SOUND_NODES.map(n => [n, 1]))) && !canSound({ FramesEditFilm: 1 }))
  for (const f of FILM_SOUND_FILES) assert.match(f.url, /^https:\/\/huggingface\.co\/.+\.safetensors$/)
})

test('todo gênero tem música, e luta tem a dela', () => {
  for (const genre of GENRES) assert.match(scoreStyle(film([{}], { genre }), false).style, /instrumental$/)
  assert.match(scoreStyle(fight, true).style, /taiko/)
})

/** Um motor de mentira: o que foi pedido e o som de cada pedido. @param {any} [o] */
const engine = (o = {}) => {
  /** @type {any[]} */
  const asked = []
  let hits = 0
  return {
    asked,
    make: async (/** @type {any} */ g) => {
      asked.push(g)
      if (g.film) return pcm(g.part.inputs.length / 24, o.bed ?? tone(300, 0.1))
      return hits++ < (o.dumb ?? 0) ? pcm(3, () => 0) : pcm(3, t => (t < 0.3 ? 0 : tone(60, Math.exp(-5 * (t - 0.3)))(t)))
    },
    compose: async (/** @type {any} */ a) => (asked.push(a), pcm(a.seconds, o.song ?? (t => tone(220, t < 12 ? 0.05 : 0.5)(t)))),
  }
}
const at = (/** @type {any} */ p, /** @type {number} */ a, /** @type {number} */ b) => Math.max(...envelope(p, 0.02).slice(Math.round(a * 50), Math.round(b * 50)))

test('o som inteiro: do tamanho do filme, com o golpe maior em cima do contato e no volume certo', async () => {
  const e = engine()
  const out = await filmSound({ plan: fight, edit: cut, files: ['a', 'b', 'c', 'd'], seed: 1, way: 'best', music: true, make: e.make, compose: e.compose })
  assert.equal(out.channels[0].length, Math.round(editSeconds(cut) * RATE))
  assert.ok(peakOf(out) <= 0.8913 && Math.abs(loudness(out) - -14) < 3)
  const big = /** @type {any} */ (hitsOf(cut, fight).find(h => h.big))
  assert.ok(at(out, big.at, big.at + 0.1) > at(out, big.at - 0.08, big.at - 0.02) * 5, 'o golpe aparece no contato')
  // Quadros em 8k+1, um impacto por contato e uma música.
  assert.equal(e.asked.filter(g => g.film).every(g => g.part.inputs.length % 8 === 1 && g.part.inputs.length <= WINDOW), true)
  assert.equal(e.asked.filter(g => g.held?.class_type === 'EmptyLTXVLatentVideo').length, hitsOf(cut, fight).length)
  assert.equal(e.asked.filter(g => g.style).length, 1)
})

test('a mesma montagem dá o mesmo som; outra tentativa pede outra semente', async () => {
  const run = async (/** @type {number} */ seed) => {
    const e = engine()
    const out = await filmSound({ plan: fight, edit: cut, files: ['a', 'b', 'c', 'd'], seed, way: 'fast', music: false, make: e.make, compose: e.compose })
    return { out, seeds: e.asked.map(g => g.noise.inputs.noise_seed), songs: e.asked.filter(g => g.style).length }
  }
  const [a, b, c] = [await run(1), await run(1), await run(2)]
  assert.deepEqual(a.out, b.out)
  assert.notDeepEqual(a.seeds, c.seeds)
  assert.equal(a.songs, 0, 'sem música quando a pessoa a desliga')
})

test('a trilha da pessoa entra no lugar da feita aqui', async () => {
  const e = engine()
  await filmSound({ plan: fight, edit: cut, files: ['a', 'b', 'c', 'd'], seed: 1, way: 'best', music: true, song: pcm(4, tone(500, 0.3)), make: e.make, compose: e.compose })
  assert.equal(e.asked.filter(g => g.style).length, 0)
})

test('o que o modelo devolve ruim: impacto mudo é refeito, música que não serve fica fora, e som do filme mudo é erro', async () => {
  const e = engine({ dumb: 2, song: (/** @type {number} */ t) => (Math.floor(t) % 3 ? 0 : tone(220, 0.4)(t)) })
  const out = await filmSound({ plan: fight, edit: cut, files: ['a', 'b', 'c', 'd'], seed: 1, way: 'best', music: true, make: e.make, compose: e.compose })
  assert.ok(peakOf(out) > 0.1)
  assert.equal(e.asked.filter(g => g.held?.class_type === 'EmptyLTXVLatentVideo').length, hitsOf(cut, fight).length + 2)
  assert.equal(e.asked.filter(g => g.style).length, 3)
  const mute = engine({ bed: () => 0 })
  await assert.rejects(filmSound({ plan: fight, edit: cut, files: ['a', 'b', 'c', 'd'], seed: 1, way: 'best', music: true, make: mute.make, compose: mute.compose }), /silence/)
})

test('filme comprido: a emenda entre dois trechos não abre buraco nem sobe o volume', async () => {
  const plan = film(Array.from({ length: 10 }, () => ({})))
  const long = cutFilm(plan, plan.shots.map(() => facts(5)))
  const e = engine()
  const out = await filmSound({ plan, edit: long, files: plan.shots.map(() => 'a'), seed: 1, way: 'best', music: false, make: e.make, compose: e.compose })
  const v = envelope(out, 0.1).slice(3, -8)
  assert.ok(e.asked.filter(g => g.film).length > 1)
  assert.ok(Math.min(...v) > Math.max(...v) * 0.6, `${Math.min(...v)} de ${Math.max(...v)}`)
})

test('cinema: o som vê os planos inteiros, na ordem e no tempo de cada um, sem golpe e sem falar de anime', () => {
  const f = (/** @type {number} */ frames, /** @type {number} */ fps) => /** @type {any} */ ({ frames, fps, width: 1281, height: 704, motion: [], focus: [], sound: null })
  const edit = wholeEdit([f(97, 24), f(48, 16)], 7)
  assert.equal(edit.width, 1280)
  assert.deepEqual(edit.steps.map(s => [s.src, s.n]), [[0, 97], [1, 72]], 'os 3 s a 16 quadros continuam 3 s')
  assert.deepEqual(soundWindows(edit), [{ from: 0, to: 169, shots: [0, 1] }])
  const plan = /** @type {any} */ ({ genre: 'drama', look: 'film', cast: [], places: [{ id: 'p1', look: 'a beach at dawn' }], shots: [{ action: 'waves roll in', place: 'p1', cast: [] }, { action: 'a boat leaves', place: 'p1', cast: [] }] })
  assert.deepEqual(hitsOf(edit, plan), [])
  assert.doesNotMatch(heardText(plan, [0, 1]) + scoreStyle(plan, false).style, /anime/i)
  assert.match(heardText(plan, [0, 1]), /waves breaking/)
})

test('cinema com lugares diferentes: o fundo é de cada plano; no Anime e num lugar só, o texto é o de sempre', () => {
  const plan = /** @type {any} */ ({ studio: 'cinema', genre: 'thriller', look: 'drama film', logline: '', cast: [], places: [{ id: 'a', look: 'a sea cliff' }, { id: 'b', look: 'a dark subway car' }], shots: [{ place: 'a', action: 'Waves crash below', cast: [] }, { place: 'b', action: 'She breathes on the glass', cast: [] }] })
  const t = heardText(plan, [0, 1])
  assert.match(t, /First: Waves crash below\. In the background: gusts of wind, waves breaking\. Then: She breathes on the glass\. Realistic/)
  assert.doesNotMatch(t, /All along|The place:/)
  assert.match(heardText(plan, [0]), /The place: a sea cliff.*All along: gusts of wind, waves breaking/)
  assert.match(heardText({ ...plan, studio: 'anime' }, [0, 1]), /The place: a sea cliff.*All along/)
})

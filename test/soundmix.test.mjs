// @ts-check
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { decodeFlac } from '../src/engine/flac.mjs'
import { attackOf, declip, dropAt, envelope, lift, loudness, mixdown, peakOf, RATE, songUnder, steadyFrom, stereo, twoChannels, wavBytes } from '../src/engine/soundmix.mjs'
import { wave } from './sound-wave.mjs'

const file = (/** @type {string} */ n) => readFileSync(new URL(`./fixtures/sound/${n}.flac`, import.meta.url))
/** @param {number} seconds @param {(t: number, i: number) => number} f @param {number} [rate] */
const pcm = (seconds, f, rate = RATE) => ({ rate, channels: [0, 1].map(() => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => f(i / rate, i))) })
const tone = (/** @type {number} */ hz, /** @type {number} */ g) => (/** @type {number} */ t) => Math.sin(2 * Math.PI * hz * t) * g
const dB = (/** @type {number} */ v) => 20 * Math.log10(v)

test('FLAC: cada amostra volta igual, em 16 e 24 bits, um e dois canais', () => {
  for (const [name, count, bits] of /** @type {[string, number, number][]} */ ([['stereo16', 2, 16], ['mono24', 1, 24], ['fixed16', 2, 16]])) {
    const got = decodeFlac(file(name))
    const want = wave(count, bits)
    assert.equal(got.rate, 48000)
    assert.equal(got.channels.length, count)
    want.forEach((lane, c) => {
      assert.equal(got.channels[c].length, lane.length)
      assert.equal(lane.findIndex((v, i) => Math.fround(v / 2 ** (bits - 1)) !== got.channels[c][i]), -1, `${name} canal ${c}`)
    })
  }
})

test('FLAC: arquivo cortado, vazio ou de outro formato é erro, e não silêncio', () => {
  const b = file('stereo16')
  for (const bad of [Buffer.alloc(0), Buffer.from('RIFF'.repeat(20)), b.subarray(0, 30), b.subarray(0, b.length - 400)]) assert.throws(() => decodeFlac(bad), /FLAC/)
})

test('volume percebido: um tom de 1 kHz a -20 dB dá o valor da norma, e o silêncio é -Infinity', () => {
  assert.ok(Math.abs(loudness(pcm(3, tone(997, 0.1))) - -20) < 0.3)
  assert.equal(loudness(pcm(2, () => 0)), -Infinity)
  // O pedaço mudo não puxa o volume para baixo.
  assert.ok(Math.abs(loudness(pcm(6, t => (t < 3 ? tone(997, 0.1)(t) : 0))) - -20) < 0.5)
})

test('48 kHz: a frequência e o tempo ficam no lugar', () => {
  const p = stereo(pcm(1, tone(1000, 0.5), 44100))
  assert.equal(p.rate, RATE)
  assert.ok(Math.abs(p.channels[0].length - RATE) < 3)
  for (let i = 4800; i < 43000; i += 997) assert.ok(Math.abs(p.channels[0][i] - tone(1000, 0.5)(i / RATE)) < 0.002)
  assert.equal(stereo({ rate: RATE, channels: [new Float32Array(9)] }).channels.length, 2)
})

test('o que bateu no teto volta a ter pico, e o resto não muda', () => {
  const loud = pcm(0.5, t => Math.max(-1, Math.min(1, tone(200, 1.3)(t))))
  const fixed = declip(loud)
  assert.ok(peakOf(fixed) > 1.1 && peakOf(fixed) <= 1.8)
  loud.channels[0].forEach((v, i) => Math.abs(v) < 0.999 && assert.equal(fixed.channels[0][i], v))
  const clean = pcm(0.2, tone(200, 0.9))
  assert.deepEqual(declip(clean).channels[0], clean.channels[0])
})

test('o fim calmo sobe; a pausa curta antes do golpe e o silêncio, não', () => {
  const p = pcm(12, t => tone(300, t < 3 ? 0.5 : t < 3.8 ? 0.005 : t < 6 ? 0.5 : t < 11 ? 0.02 : 0)(t))
  const e = (/** @type {any} */ x, /** @type {number} */ a, /** @type {number} */ b) => envelope(x, 0.1).slice(a * 10, b * 10).reduce((s, v) => s + v, 0)
  const up = lift(p)
  assert.ok(Math.abs(dB(e(up, 1, 2) / e(p, 1, 2))) < 0.1)
  assert.ok(dB(e(up, 3.2, 3.6) / e(p, 3.2, 3.6)) < 1, 'a pausa antes do golpe')
  const gain = dB(e(up, 8, 9.5) / e(p, 8, 9.5))
  assert.ok(gain > 5 && gain <= 8.1, `o fim calmo subiu ${gain}`)
  assert.equal(e(up, 11.3, 12), 0)
})

test('onde o efeito bate', () => {
  assert.ok(Math.abs(attackOf(pcm(2, t => (t < 0.42 ? 0.001 : tone(90, Math.exp(-4 * (t - 0.42)))(t)))) - 0.42) <= 0.02)
})

test('a música vira no golpe, e trecho com buraco não serve', () => {
  // Baixo até 20 s, cheio dali em diante.
  const song = pcm(40, t => tone(220, t < 20 ? 0.05 : 0.5)(t))
  const got = dropAt(song, 4.5, 11)
  assert.ok(got && Math.abs(got.from + 4.5 - 20) < 0.1, JSON.stringify(got))
  // A mesma música muda 3 s depois da virada, como o modelo às vezes faz: a virada fica fora.
  const holed = pcm(40, t => (t > 23 && t < 30 ? 0 : song.channels[0][Math.round(t * RATE)] ?? 0))
  const other = dropAt(holed, 4.5, 11)
  assert.ok(!other || other.from + 11 <= 23.6 || other.from >= 29, JSON.stringify(other))
  assert.equal(dropAt(pcm(8, tone(220, 0.3)), 4.5, 11), null, 'curta demais')
  assert.equal(dropAt(pcm(30, () => 0), 4.5, 11), null, 'muda')
})

test('sem golpe, a música começa numa nota e não tem buraco', () => {
  const from = steadyFrom(pcm(30, t => (t < 5 || (t > 9 && t < 12) ? 0 : tone(220, 0.3)(t))), 10)
  assert.ok(from !== null && from >= 11.8 && from < 12.3, String(from))
  assert.equal(steadyFrom(pcm(9, tone(220, 0.3)), 10), null)
})

test('a mistura: tamanho exato, volume pedido, nada passa do teto, e a pausa antes do golpe fica', () => {
  const bed = pcm(6, t => tone(300, t > 2.6 && t < 3 ? 0.003 : 0.1)(t))
  const hit = pcm(1, t => tone(60, 3 * Math.exp(-6 * t))(t))
  const out = mixdown([{ pcm: bed, at: 0, gain: 0 }, { pcm: hit, at: 3, gain: 6 }, { pcm: hit, at: 5.8, gain: 0 }, { pcm: hit, at: -0.5, gain: -60 }], 6)
  assert.equal(out.channels[0].length, 6 * RATE)
  assert.ok(peakOf(out) <= 10 ** (-1 / 20) + 1e-6, String(peakOf(out)))
  assert.ok(Math.abs(loudness(out) - -14) < 2.5, String(loudness(out)))
  const e = envelope(out, 0.05)
  assert.ok(e[60] > e[56] * 8, 'o golpe sai do silêncio')
  assert.ok(e.at(-1) < 0.1, 'o fim fecha')
  // Só silêncio não vira ruído.
  assert.equal(peakOf(mixdown([{ pcm: pcm(1, () => 0), at: 0, gain: 0 }], 1)), 0)
})

test('o respiro: um som que cresce até o golpe desce o que falta, o que já é quieto não muda, e o golpe fica inteiro', () => {
  const hit = pcm(1, t => tone(60, Math.exp(-5 * t))(t))
  const mix = (/** @type {(t: number) => number} */ bed, /** @type {any[]} */ breaths, /** @type {number} */ g = 0) => envelope(mixdown([{ pcm: pcm(6, bed), at: 0, gain: 0 }, { pcm: hit, at: 3, gain: g, hit: true }], 6, { breaths }), 0.05)
  const [breath] = [{ at: 3, under: 20, ramp: 0.35 }]
  const loud = tone(300, 0.3)
  const flat = mix(loud, [])
  const e = mix(loud, [breath])
  // Relativo a um ponto longe do golpe, porque o volume do filme inteiro é acertado depois.
  const rel = (/** @type {number[]} */ v, /** @type {number} */ i) => dB(v[i] / v[20])
  assert.ok(rel(flat, 58) > -1)
  const after = dB(Math.hypot(...e.slice(60, 64)) / 2) - dB(e[58])
  assert.ok(Math.abs(after - 20) < 1.5, `do quieto ao golpe: ${after} dB`)
  assert.ok(Math.abs(rel(e, 60) - rel(flat, 60)) < 0.5, 'o golpe não desce')
  assert.ok(Math.abs(rel(e, 45) - rel(flat, 45)) < 0.2 && Math.abs(rel(e, 85) - rel(flat, 85)) < 0.2, 'longe dele nada muda')
  for (let i = 52; i < 58; i++) assert.ok(rel(e, i + 1) <= rel(e, i) + 0.5, 'desce sem degrau')
  const quiet = (/** @type {number} */ t) => (t > 2.4 && t < 3 ? 0.004 : 0.3) * Math.sin(2 * Math.PI * 300 * t)
  assert.deepEqual(mix(quiet, [breath]), mix(quiet, []))
  // Golpe no primeiro instante, no fim e no silêncio: nada quebra.
  for (const at of [0, 0.05, 5.99, 9]) assert.ok(mix(loud, [{ at, under: 20, ramp: 0.35 }]).every(Number.isFinite))
})

test('a trilha desce para baixo da voz do vídeo da pessoa e volta; o vídeo mudo não mexe nela', () => {
  const song = pcm(12, tone(300, 0.3))
  const voice = pcm(3, tone(1000, 0.2))
  /** Quanto há de cada tom num trecho. @param {any} p @param {number} hz @param {number} a @param {number} b */
  const part = (p, hz, a, b) => {
    let [x, y] = [0, 0]
    for (let i = Math.round(a * RATE); i < Math.round(b * RATE); i++) [x, y] = [x + p.channels[0][i] * Math.sin((2 * Math.PI * hz * i) / RATE), y + p.channels[0][i] * Math.cos((2 * Math.PI * hz * i) / RATE)]
    return (2 * Math.hypot(x, y)) / ((b - a) * RATE)
  }
  const mix = songUnder(song, [{ pcm: voice, at: 4, seconds: 3 }], 12)
  assert.equal(mix.channels[0].length, 12 * RATE)
  for (const [a, b] of [[0, 3], [8, 12]]) assert.ok(Math.abs(part(mix, 300, a, b) - 0.3) < 0.002, 'longe da voz, a música é a de antes')
  assert.ok(Math.abs(part(mix, 1000, 4.5, 6.5) - 0.2) < 0.003, 'a voz que se ouve bem fica como foi gravada')
  const under = dB(part(mix, 1000, 4.5, 6.5) / part(mix, 300, 4.5, 6.5))
  assert.ok(under > 14 && under < 18, `a música ficou ${under} dB abaixo da voz`)
  // Desce antes da fala e volta aos poucos, sem degrau.
  const gain = Array.from({ length: 60 }, (_, i) => part(mix, 300, 3.5 + i * 0.1, 3.6 + i * 0.1))
  assert.ok(gain[4] < 0.1 && gain[36] > 0.03 && gain[36] < 0.2)
  // A voz gravada baixo sobe, até 8 dB, e a música continua 16 abaixo dela.
  const low = songUnder(song, [{ pcm: pcm(3, tone(1000, 0.02)), at: 4, seconds: 3 }], 12)
  assert.ok(Math.abs(dB(part(low, 1000, 4.5, 6.5) / 0.02) - 8) < 0.2)
  assert.ok(dB(part(low, 1000, 4.5, 6.5) / part(low, 300, 4.5, 6.5)) > 14)
  // Um pedaço do vídeo: só a voz dele, e nada quando o som acaba antes.
  const late = pcm(6, t => tone(t < 3 ? 2000 : 1000, 0.2)(t))
  const piece = songUnder(song, [{ pcm: late, from: 3, at: 4, seconds: 3 }], 12)
  assert.ok(Math.abs(part(piece, 1000, 4.5, 6.5) - 0.2) < 0.003 && part(piece, 2000, 4.5, 6.5) < 0.002)
  assert.deepEqual(songUnder(song, [{ pcm: voice, from: 5, at: 4, seconds: 3 }], 12), songUnder(song, [], 12))
  // Mudo, mais curto que o plano, música curta e vídeo maior que o filme.
  assert.deepEqual(songUnder(song, [{ pcm: pcm(3, () => 0), at: 4, seconds: 3 }], 12), songUnder(song, [], 12))
  const odd = songUnder(pcm(2, tone(300, 0.3), 44100), [{ pcm: { rate: 44100, channels: [new Float32Array(44100).fill(0.9)] }, at: 1, seconds: 3 }, { pcm: voice, at: 5, seconds: 9 }], 6)
  assert.ok(odd.channels[0].length === 6 * RATE && odd.channels[0].every(Number.isFinite) && peakOf(odd) <= 0.9)
  assert.ok(Math.abs(part(odd, 1000, 5.1, 5.9) - 0.2) < 0.003)
})

test('a trilha e os vídeos da pessoa: sala quieta, virada da música, dois vídeos perto e música curta', () => {
  const song = pcm(16, tone(300, 0.3))
  const clean = songUnder(song, [], 16)
  const noise = (/** @type {number} */ level) => pcm(4, t => (((Math.sin(t * 12.9898e3) * 43758.5453) % 1) * 2) * level)
  // O chiado do microfone numa sala quieta não é fala: a música segue, e ele não sobe.
  assert.ok(loudness(noise(0.001)) < -50 && loudness(noise(0.001)) > -70)
  assert.deepEqual(songUnder(song, [{ pcm: noise(0.001), at: 4, seconds: 4 }], 16), clean)
  const voice = pcm(4, tone(1000, 0.1))
  const level = (/** @type {any} */ p, /** @type {number} */ a, /** @type {number} */ b) => loudness({ rate: RATE, channels: p.channels.map((/** @type {Float32Array} */ x) => x.subarray(a * RATE, b * RATE)) })
  /** Só a música da mistura: a voz é tirada, que aqui não sobe. @param {any} p @param {number[]} starts */
  const left = (p, ...starts) => ({ rate: RATE, channels: p.channels.map((/** @type {Float32Array} */ x) => x.map((v, i) => v - starts.reduce((n, at) => n + (i >= at * RATE && i < (at + 4) * RATE ? voice.channels[0][i - at * RATE] * Math.min(1, (i - at * RATE) / 200, ((at + 4) * RATE - i) / 200) : 0), 0))) })
  // A música cresce só durante a fala: continua 16 dB abaixo dela.
  const grows = pcm(16, t => tone(300, t > 4 && t < 8 ? 0.3 : 0.05)(t))
  const under = left(songUnder(grows, [{ pcm: voice, at: 4, seconds: 4 }], 16), 4)
  assert.ok(Math.abs(loudness(voice) - level(under, 5, 7) - 16) < 1, `${loudness(voice) - level(under, 5, 7)} dB`)
  // Alta só no último segundo da fala: a média do trecho não veria.
  const late = pcm(16, t => tone(300, t > 7 && t < 8 ? 0.3 : 0.03)(t))
  assert.ok(loudness(voice) - level(left(songUnder(late, [{ pcm: voice, at: 4, seconds: 4 }], 16), 4), 7, 8) > 12)
  // Um segundo entre dois vídeos: ela sobe só em parte, para descer logo; com três, sobe inteira.
  const soft = pcm(16, tone(300, 0.1))
  const near = envelope(left(songUnder(soft, [{ pcm: voice, at: 2, seconds: 4 }, { pcm: voice, at: 7, seconds: 4 }], 16), 2, 7), 0.05)
  const far = envelope(left(songUnder(soft, [{ pcm: voice, at: 2, seconds: 4 }, { pcm: voice, at: 9, seconds: 4 }], 16), 2, 9), 0.05)
  assert.ok(Math.max(...near.slice(122, 138)) < far[150] * 0.35 && near[131] > near[80] * 1.3 && far[150] > far[80] * 3)
  // A que acaba antes do filme some aos poucos.
  const short = envelope(songUnder(pcm(6, tone(300, 0.3)), [{ pcm: voice, at: 8, seconds: 4 }], 16), 0.05)
  assert.ok(short[119] < short[60] * 0.1 && Math.abs(short[100] - short[60]) < short[60] * 0.05)
})

test('o som 5.1, que o motor grava intercalado em dois canais, volta ao tempo e ao tom certos', () => {
  const [n, seconds] = [6, 2]
  /** Cada canal com o seu tom; a voz no do meio. @type {number[]} */
  const hz = [300, 500, 440, 60, 700, 900]
  const mixed = Float32Array.from({ length: n * seconds * RATE }, (_, k) => tone(hz[k % n], 0.2)(Math.floor(k / n) / RATE))
  const saved = { rate: RATE, channels: [0, 1].map(c => mixed.filter((_, k) => k % 2 === c)) }
  const back = twoChannels(saved, seconds)
  for (const x of back.channels) assert.ok(Math.abs(x.length - seconds * RATE) < 9)
  for (let i = 0; i < seconds * RATE - 9; i += 777) for (const c of [0, 1]) assert.ok(Math.abs(back.channels[c][i] - (tone(hz[c], 0.2)(i / RATE) + tone(440, 0.2)(i / RATE) * Math.SQRT1_2)) < 1e-4)
  // Mono e estéreo ficam como são, sem o silêncio que completou a música curta: o fim suave cai onde ela acaba.
  const one = { rate: 44100, channels: [Float32Array.from({ length: 88200 }, (_, i) => (i < 44100 ? 0.3 : 0))] }
  assert.deepEqual(twoChannels(one, 2), { rate: 44100, channels: [one.channels[0].subarray(0, 44100)] })
  const short = pcm(6, t => (t < 3 ? tone(300, 0.2)(t) : 0))
  const end = envelope(mixdown([{ pcm: twoChannels(short, 6), at: 0, seconds: 6, gain: 0, out: 0.6 }], 6), 0.05)
  assert.ok(end[59] < end[20] * 0.1, 'a música curta some aos poucos')
  // Só silêncio: nada a misturar, e nada quebra.
  const none = twoChannels(pcm(2, () => 0), 2)
  assert.equal(none.channels[0].length, 0)
  assert.deepEqual(songUnder(none, [], 2).channels[0], new Float32Array(2 * RATE))
  assert.equal(steadyFrom(none, 2), null)
})

test('WAV: cabeçalho e amostras', () => {
  const b = wavBytes({ rate: 48000, channels: [Float32Array.of(0, 1, -1, 2), Float32Array.of(0.5, 0, 0, 0)] })
  assert.equal(b.length, 44 + 16)
  assert.deepEqual([b.toString('latin1', 0, 4), b.readUInt16LE(22), b.readUInt32LE(24), b.readUInt32LE(40)], ['RIFF', 2, 48000, 16])
  assert.deepEqual([44, 46, 48, 52, 56].map(i => b.readInt16LE(i)), [0, 16384, 32767, -32767, 32767])
})

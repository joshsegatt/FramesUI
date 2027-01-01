// @ts-check
// A mistura do som de um filme, em amostras: volume percebido, conserto do som que bateu no teto, onde um efeito bate, onde a música
// vira, e a soma de tudo com um limitador. Puro e testado; quem cria os sons é o filmsound.mjs.

/** @typedef {import('./flac.mjs').Pcm} Pcm */
/** at: onde começa no filme; from e seconds: o trecho do som; gain: em dB; in e out: as pontas, em segundos.
 * @typedef {{ pcm: Pcm, at: number, from?: number, seconds?: number, gain: number, in?: number, out?: number, hit?: boolean }} Part */

export const RATE = 48000
const amp = (/** @type {number} */ db) => 10 ** (db / 20)
const dB = (/** @type {number} */ v) => 20 * Math.log10(Math.max(v, 1e-7))

/** Dois canais a 48 kHz, como o motor monta. @param {Pcm} p @returns {Pcm} */
export function stereo(p) {
  const two = [p.channels[0], p.channels[1] ?? p.channels[0]]
  if (p.rate === RATE) return { rate: RATE, channels: two }
  // Sinc com janela de Hann, 16 amostras de cada lado: 44,1 para 48 kHz sem apagar o agudo.
  const [step, cut, reach] = [p.rate / RATE, Math.min(1, RATE / p.rate), 16]
  const length = Math.floor(two[0].length / step)
  const lane = (/** @type {Float32Array} */ x) => {
    const y = new Float32Array(length)
    for (let i = 0; i < length; i++) {
      const at = i * step
      const mid = Math.floor(at)
      let [sum, weight] = [0, 0]
      for (let k = mid - reach + 1; k <= mid + reach; k++) {
        const d = at - k
        const w = (d === 0 ? 1 : Math.sin(Math.PI * d * cut) / (Math.PI * d * cut)) * (0.5 + 0.5 * Math.cos((Math.PI * d) / (reach + 1)))
        weight += w
        if (k >= 0 && k < x.length) sum += x[k] * w
      }
      y[i] = sum / weight
    }
    return y
  }
  const left = lane(two[0])
  return { rate: RATE, channels: [left, two[1] === two[0] ? left : lane(two[1])] }
}

/**
 * O pedido que abre um som de qualquer formato, corta e devolve em FLAC. Somado a um silêncio de um canal, ele sai com a duração pedida,
 * nem mais nem menos: é dela que twoChannels tira quantos canais ele tem. @param {string} audio como o LoadAudio lê @param {number} from @param {number} seconds
 */
export const listenPrompt = (audio, from, seconds) => ({
  song: { class_type: 'LoadAudio', inputs: { audio } },
  part: { class_type: 'TrimAudioDuration', inputs: { audio: ['song', 0], start_index: from, duration: seconds } },
  quiet: { class_type: 'EmptyAudio', inputs: { duration: seconds, sample_rate: RATE, channels: 1 } },
  exact: { class_type: 'AudioMerge', inputs: { audio1: ['quiet', 0], audio2: ['part', 0], merge_method: 'add' } },
  out: { class_type: 'PreviewAudio', inputs: { audio: ['exact', 0] } },
})
/**
 * O motor grava um som de mais de dois canais (5.1) como se fosse estéreo, com os canais intercalados, e ele sai comprido e grave. Aqui
 * volta a ser o que era, em dois canais: os da frente, com o do meio, que é o da voz. O silêncio do
 * fim sai: quem mistura faz a música sumir aos poucos onde ela acaba. @param {Pcm} p do listenPrompt @param {number} seconds o que ele dura @returns {Pcm}
 */
export function twoChannels(p, seconds) {
  const n = Math.round((p.channels.length * p.channels[0].length) / (seconds * p.rate))
  const at = (/** @type {number} */ k) => p.channels[k % 2][k >> 1]
  const lanes = n < 3 ? p.channels : [0, 1].map(c => Float32Array.from({ length: Math.floor((p.channels[0].length * 2) / n) }, (_, i) => at(i * n + c) + at(i * n + 2) * Math.SQRT1_2))
  const end = Math.max(...lanes.map(x => x.findLastIndex(v => Math.abs(v) > 1e-4))) + 1
  return { rate: p.rate, channels: lanes.map(x => x.subarray(0, end)) }
}

/** O volume (RMS) a cada `step` segundos, os dois canais juntos. @param {Pcm} p @param {number} [step] */
export function envelope(p, step = 0.01) {
  const n = Math.max(1, Math.round(p.rate * step))
  return Array.from({ length: Math.floor(p.channels[0].length / n) }, (_, i) => {
    let sum = 0
    for (const x of p.channels) for (let k = i * n; k < (i + 1) * n; k++) sum += x[k] * x[k]
    return Math.sqrt(sum / (n * p.channels.length))
  })
}

/** Os filtros da medida de volume percebido (ITU-R BS.1770), a 48 kHz. @type {[number[], number[]][]} */
const EAR = [
  [[1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]],
  [[1, -2, 1], [-1.99004745483398, 0.99007225036621]],
]
/** Volume percebido em LUFS, do som inteiro; -Infinity no silêncio. @param {Pcm} p em 48 kHz */
export function loudness(p) {
  const heard = p.channels.map(lane => {
    let x = Float64Array.from(lane)
    for (const [b, a] of EAR) {
      const y = new Float64Array(x.length)
      let [x1, x2, y1, y2] = [0, 0, 0, 0]
      for (let i = 0; i < x.length; i++) {
        const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2
        ;[x2, x1, y2, y1] = [x1, x[i], y1, v]
        y[i] = v
      }
      x = y
    }
    return x
  })
  const [size, hop] = [RATE * 0.4, RATE * 0.1]
  /** @type {number[]} */
  const blocks = []
  for (let at = 0; at + size <= heard[0].length; at += hop) {
    let sum = 0
    for (const x of heard) for (let i = at; i < at + size; i++) sum += x[i] * x[i]
    blocks.push(sum / size)
  }
  const level = (/** @type {number[]} */ l) => (l.length ? -0.691 + 10 * Math.log10(l.reduce((s, v) => s + v, 0) / l.length) : -Infinity)
  const loud = blocks.filter(v => level([v]) > -70)
  const gate = level(loud) - 10
  return level(loud.filter(v => level([v]) > gate))
}

/**
 * O som que bateu no teto: cada topo reto vira uma curva que passa dele, com a inclinação dos dois lados. O modelo corta tudo em 1, e o
 * corte soa áspero. @param {Pcm} p @returns {Pcm}
 */
export function declip(p) {
  const TOP = 0.999
  return {
    rate: p.rate,
    channels: p.channels.map(lane => {
      const x = Float32Array.from(lane)
      for (let i = 0; i < x.length; i++) {
        if (Math.abs(lane[i]) < TOP) continue
        let j = i
        while (j + 1 < x.length && Math.abs(lane[j + 1]) >= TOP && lane[j + 1] > 0 === lane[i] > 0) j++
        // Uma amostra só no teto é o pico de verdade; borda do arquivo não tem os dois lados.
        if (j > i && i >= 2 && j + 2 < x.length) {
          const n = j - i + 2
          const [a, b] = [lane[i - 1], lane[j + 1]]
          const [da, db] = [(lane[i - 1] - lane[i - 2]) * n, (lane[j + 2] - lane[j + 1]) * n]
          for (let k = i; k <= j; k++) {
            const t = (k - i + 1) / n
            const v = (2 * t ** 3 - 3 * t ** 2 + 1) * a + (t ** 3 - 2 * t ** 2 + t) * da + (3 * t ** 2 - 2 * t ** 3) * b + (t ** 3 - t ** 2) * db
            x[k] = Math.sign(lane[k]) * Math.min(1.8, Math.max(Math.abs(lane[k]), Math.sign(lane[k]) * v))
          }
        }
        i = j
      }
      return x
    }),
  }
}

/**
 * O fim calmo de uma luta (chuva, passos) sai baixo demais ao lado da explosão: o trecho calmo e comprido sobe até `most` dB. Pausa curta,
 * a de antes do golpe, fica como é: é ela que faz o golpe pesar. @param {Pcm} p @param {number} [most]
 */
export function lift(p, most = 8) {
  const step = 0.1
  const e = envelope(p, step)
  const top = Math.max(...e, 1e-7)
  // O maior volume a 0,9 s dali: só o que está longe de tudo o que é alto conta como calmo.
  const near = e.map((_, i) => dB(Math.max(...e.slice(Math.max(0, i - 9), i + 10)) / top))
  const want = near.map(v => (v < -60 ? 0 : Math.min(most, Math.max(0, (-v - 12) / 2))))
  const gain = want.map((_, i) => {
    const l = want.slice(Math.max(0, i - 3), i + 4)
    return amp(l.reduce((s, v) => s + v, 0) / l.length)
  })
  const n = Math.round(p.rate * step)
  return {
    rate: p.rate,
    channels: p.channels.map(lane =>
      lane.map((v, i) => {
        const at = i / n - 0.5
        const k = Math.max(0, Math.min(gain.length - 1, Math.floor(at)))
        const f = Math.min(1, Math.max(0, at - k))
        return v * ((gain[k] ?? 1) * (1 - f) + (gain[Math.min(gain.length - 1, k + 1)] ?? 1) * f)
      }),
    ),
  }
}

/** O pico, de 0 a 1. @param {Pcm} p */
export const peakOf = p => p.channels.reduce((m, x) => x.reduce((a, v) => Math.max(a, Math.abs(v)), m), 0)

/** Onde o efeito bate, em segundos: a maior subida em 10 ms. @param {Pcm} p */
export function attackOf(p) {
  const e = envelope(p)
  let best = { i: 0, rise: -1 }
  e.forEach((v, i) => {
    const rise = v - Math.max(0, ...e.slice(Math.max(0, i - 5), i))
    if (rise > best.rise) best = { i, rise }
  })
  return best.i / 100
}

/**
 * De onde a música sai para a virada dela cair em `hit`: o maior salto de volume, com música sem buraco até o fim do filme. O modelo de
 * música às vezes para no meio, e aí o filme ficava mudo depois do golpe. null: nenhum trecho serve.
 * @param {Pcm} p @param {number} hit @param {number} seconds @returns {{ from: number, jump: number } | null}
 */
export function dropAt(p, hit, seconds) {
  const e = envelope(p, 0.02)
  const [before, after] = [Math.round(hit * 50), Math.round((seconds - hit) * 50)]
  const sum = [0]
  for (const v of e) sum.push(sum[sum.length - 1] + v * v)
  const level = (/** @type {number} */ a, /** @type {number} */ b) => Math.sqrt(Math.max(0, sum[Math.max(a, b)] - sum[a]) / Math.max(1, b - a))
  const body = level(0, e.length)
  if (!(body > 1e-5)) return null
  /** @type {{ from: number, jump: number, score: number } | null} */
  let best = null
  for (let t = before; t + after <= e.length; t++) {
    const now = level(t, t + 30)
    // O ataque, e não meio caminho dele: já é alto no primeiro décimo de segundo.
    if (level(t, t + 5) < now * 0.6 || level(t, t + Math.min(after, 125)) < body * 0.7) continue
    let holes = 0
    // Meio segundo de respiro logo antes da virada é bem-vindo; no resto, silêncio é buraco.
    for (let a = t - before; a + 25 <= t + after; a += 25) if ((a + 25 <= t - 25 || a >= t) && level(a, a + 25) < body * 0.05) holes++
    if (holes) continue
    // Quanto a música cresce ali e fica: os 2,5 s seguintes contra os 3 s de antes.
    const jump = level(t, t + Math.min(after, 125)) / Math.max(level(Math.max(0, t - 150), Math.max(1, t - 1)), body * 0.05)
    const hard = Math.min(10, now / Math.max(level(Math.max(0, t - 5), Math.max(1, t - 1)), body * 0.05))
    // A virada que fica, e não a batida solta de um instante antes dela: sem queda no primeiro segundo.
    const dip = Math.min(...Array.from({ length: Math.min(12, Math.floor(after / 5)) }, (_, k) => level(t + k * 5, t + k * 5 + 5)))
    const score = (jump * hard * dip) / now
    if (!best || score > best.score) best = { from: (t - before) / 50, jump, score }
  }
  return best && { from: best.from, jump: best.jump }
}

/** Um trecho sem buraco, do começo de uma nota, para o filme sem golpe. @param {Pcm} p @param {number} seconds @returns {number | null} */
export function steadyFrom(p, seconds) {
  const e = envelope(p, 0.1)
  const body = Math.sqrt(e.reduce((s, v) => s + v * v, 0) / Math.max(1, e.length))
  if (!(body > 1e-5)) return null
  const n = Math.ceil(seconds * 10)
  for (let t = 0; t + n <= e.length; t++) {
    let run = 0
    let ok = e[t] > body * 0.2
    for (let i = t; ok && i < t + n; i++) if ((run = e[i] < body * 0.05 ? run + 1 : 0) > 4) ok = false
    if (ok) return Math.max(0, t / 10 - 0.05)
  }
  return null
}

/** O respiro de um golpe em `at` segundos: quantos dB o som fica abaixo do golpe logo antes dele, e em quanto tempo desce. @typedef {{ at: number, under: number, ramp: number }} Breath */
/** O silêncio mais fundo que o respiro faz, em dB: o lugar continua sendo ouvido. */
const DEEPEST = -26
/**
 * O golpe só parece forte saindo do quieto. Na versão escolhida de ouvido o som caía 20 dB no instante antes dele, por sorte daquela
 * tentativa; em outras o modelo já vem crescendo, e a mesma pancada sumia. Aqui o que já é quieto fica como está, e o resto desce só o que
 * falta: a rampa, um décimo parado e a volta de uma vez no contato.
 * @param {Float32Array[]} mix @param {Float32Array[]} front @param {Breath} b
 */
function breathe(mix, front, { at, under, ramp }) {
  const total = mix[0].length
  const hit = Math.round(at * RATE)
  const HOLD = 0.1 * RATE
  const level = (/** @type {number} */ a, /** @type {number} */ b, /** @type {Float32Array[][]} */ ...sets) => {
    let s = 0
    const [from, to] = [Math.max(0, Math.round(a)), Math.min(total, Math.round(b))]
    for (let i = from; i < to; i++) for (let c = 0; c < 2; c++) s += sets.reduce((n, x) => n + x[c][i], 0) ** 2
    return Math.sqrt(s / Math.max(1, 2 * (to - from)))
  }
  const before = level(hit - HOLD, hit, mix)
  const after = level(hit, hit + 0.2 * RATE, mix, front)
  if (hit < HOLD || !(before > 0) || !(after > 0)) return
  const down = Math.max(DEEPEST, Math.min(0, 20 * Math.log10(after / before) - under))
  const back = 0.004 * RATE
  for (let i = Math.max(0, Math.round(hit - HOLD - ramp * RATE)); i < Math.min(total, hit); i++) {
    const left = hit - i
    const g = amp(down * (left > HOLD ? 1 - (left - HOLD) / (ramp * RATE) : left < back ? left / back : 1))
    for (const x of mix) x[i] *= g
  }
}

/**
 * Tudo junto, com o volume percebido em `lufs` e o pico em -1 dB: um ganho só para o filme inteiro (a dinâmica da luta fica) e um
 * limitador que só toca nos picos. `breaths`: o respiro antes de cada golpe (breathe). @param {Part[]} parts @param {number} seconds
 * @param {{ lufs?: number, fade?: number, breaths?: Breath[] }} [o] @returns {Pcm}
 */
export function mixdown(parts, seconds, { lufs = -14, fade = 0.5, breaths = [] } = {}) {
  const total = Math.round(seconds * RATE)
  const mix = [new Float32Array(total), new Float32Array(total)]
  /** Os golpes, à parte: o respiro abaixa o que está em volta deles, nunca eles. */
  const front = [new Float32Array(total), new Float32Array(total)]
  for (const part of parts) {
    const into = part.hit ? front : mix
    const { channels } = stereo(part.pcm)
    const from = Math.round((part.from ?? 0) * RATE)
    // Um começo antes do filme perde só o que ficou de fora.
    const at = Math.round(part.at * RATE)
    const n = Math.min(channels[0].length - from, Math.round((part.seconds ?? 1e6) * RATE))
    const [up, down, g] = [Math.round((part.in ?? 0.004) * RATE), Math.round((part.out ?? 0.02) * RATE), amp(part.gain)]
    for (let c = 0; c < 2; c++)
      for (let i = Math.max(0, -at); i < n && at + i < total; i++) into[c][at + i] += channels[c][from + i] * g * Math.min(1, up ? i / up : 1, down ? (n - i) / down : 1)
  }
  for (const b of breaths) breathe(mix, front, b)
  for (let c = 0; c < 2; c++) for (let i = 0; i < total; i++) mix[c][i] += front[c][i]
  const close = Math.min(total, Math.round(fade * RATE))
  for (const x of mix) for (let i = 0; i < close; i++) x[total - close + i] *= 1 - i / close
  const now = loudness({ rate: RATE, channels: mix })
  if (!Number.isFinite(now)) return { rate: RATE, channels: mix }
  const g = amp(Math.min(40, lufs - now))
  for (const x of mix) for (let i = 0; i < total; i++) x[i] *= g
  return { rate: RATE, channels: limit(mix, amp(-1)) }
}

/** Quanto a trilha fica abaixo da voz do vídeo da pessoa, em dB; em quanto tempo ela desce antes dele, e volta depois. */
const [BELOW, DOWN, BACK] = [16, 0.3, 0.6]
/** A voz gravada baixo sobe até ficar a NEAR dB da trilha no resto do filme, no máximo LIFT: senão ela seria um buraco entre dois trechos altos. */
const [NEAR, LIFT] = [6, 8]
/** Abaixo disto (LUFS) não há fala: é o chiado do microfone numa sala quieta, que apagaria a música e ainda subiria. */
const QUIET = -50
/** Entre dois vídeos mais perto que CLOSE segundos, a música sobe só até HALF dB: inteira, soa como um soluço; embaixo, fica um buraco. */
const [CLOSE, HALF] = [1.5, -12]
/** O segundo mais alto da música sob a voz conta com este desconto, em dB: a média do trecho esconde a parte forte que só pega uma ponta dele. */
const PEAK = 3
/** Como a música mais curta que o filme termina, em segundos. */
const ENDS = 0.6
/**
 * A trilha num filme com vídeos da pessoa: toca como é, desce para baixo da voz enquanto cada um deles aparece e volta depois. Vídeo sem
 * nada que se ouça não mexe nela. @param {Pcm} song @param {{ pcm: Pcm, from?: number, at: number, seconds: number }[]} voices from e seconds: o pedaço do vídeo que está no filme
 * @param {number} seconds o filme @returns {Pcm}
 */
export function songUnder(song, voices, seconds) {
  const total = Math.round(seconds * RATE)
  const music = stereo(song).channels.map(x => x.subarray(0, total))
  const level = loudness({ rate: RATE, channels: music })
  const ends = Math.min(music[0].length, Math.round(ENDS * RATE))
  if (music[0].length < total) for (const [c, x] of music.entries()) music[c] = x.map((v, i) => v * Math.min(1, (x.length - i) / ends))
  const fall = new Float32Array(total)
  /** @type {{ at: number, end: number, by: number }[]} */
  const falls = []
  const said = [new Float32Array(total), new Float32Array(total)]
  for (const v of voices) {
    const at = Math.round(v.at * RATE)
    const lanes = stereo(v.pcm).channels.map(x => x.subarray(Math.round((v.from ?? 0) * RATE), Math.round(((v.from ?? 0) + v.seconds) * RATE)))
    const loud = loudness({ rate: RATE, channels: lanes })
    if (!(loud > QUIET)) continue
    const up = Number.isFinite(level) ? Math.min(LIFT, Math.max(0, level - NEAR - loud)) : 0
    // Uma ponta curta, para a emenda não estalar.
    const n = lanes[0].length
    for (let c = 0; c < 2; c++) for (let i = 0; i < n && at + i < total; i++) said[c][at + i] += lanes[c][i] * amp(up) * Math.min(1, i / 200, (n - i) / 200)
    const end = at + Math.round(v.seconds * RATE)
    // A música deste trecho, e não a do filme inteiro: numa virada ela cobriria a voz, e numa parte calma sumiria à toa.
    const heard = (/** @type {number} */ a, /** @type {number} */ b) => loudness({ rate: RATE, channels: music.map(x => x.subarray(a, b)) })
    let here = heard(at, end)
    for (let i = at; i < end; i += RATE / 2) here = Math.max(here, heard(i, Math.min(end, i + RATE)) - PEAK)
    const by = Number.isFinite(level) ? Math.min(0, loud + up - BELOW - (Number.isFinite(here) ? here : level)) : 0
    falls.push({ at, end, by })
    for (let i = Math.max(0, at - DOWN * RATE); i < Math.min(total, end + BACK * RATE); i++) fall[i] = Math.min(fall[i], by * Math.min(1, Math.max(0, i < at ? 1 - (at - i) / (DOWN * RATE) : i < end ? 1 : 1 - (i - end) / (BACK * RATE))))
  }
  falls.sort((a, b) => a.at - b.at)
  for (const [k, b] of falls.entries()) {
    const a = falls[k - 1]
    if (a && b.at - a.end < CLOSE * RATE) {
      const top = Math.max(HALF, a.by, b.by)
      for (let i = a.end; i < Math.min(total, b.at); i++) fall[i] = Math.min(fall[i], a.by + (top - a.by) * Math.min(1, (i - a.end) / (BACK * RATE)), b.by + (top - b.by) * Math.min(1, (b.at - i) / (DOWN * RATE)))
    }
  }
  const mix = said.map((x, c) => x.map((v, i) => v + (music[c][i] ?? 0) * amp(fall[i])))
  return { rate: RATE, channels: limit(mix, amp(-1)) }
}

/** Limitador que olha 5 ms à frente: nenhuma amostra passa do teto, e ele solta devagar. @param {Float32Array[]} lanes @param {number} top */
function limit(lanes, top) {
  const total = lanes[0].length
  const reach = Math.round(RATE * 0.005)
  const need = new Float32Array(total)
  for (let i = 0; i < total; i++) need[i] = Math.min(1, top / Math.max(top, Math.abs(lanes[0][i]), Math.abs(lanes[1][i])))
  // O menor ganho das próximas `reach` amostras (fila crescente), solto aos poucos.
  const held = new Float32Array(total)
  /** @type {number[]} */
  const queue = []
  let head = 0
  for (let i = total - 1; i >= 0; i--) {
    while (queue.length > head && need[queue[queue.length - 1]] >= need[i]) queue.pop()
    queue.push(i)
    while (queue[head] >= i + reach) head++
    held[i] = need[queue[head]]
  }
  const free = 1 - Math.exp(-1 / (0.06 * RATE))
  for (let i = 1; i < total; i++) held[i] = Math.min(held[i], held[i - 1] + (1 - held[i - 1]) * free)
  // A média das últimas `reach`: chega ao ganho pedido exatamente na amostra do pico, sem degrau.
  let sum = 0
  const gain = new Float32Array(total)
  for (let i = 0; i < total; i++) {
    sum += held[i] - (i >= reach ? held[i - reach] : 0)
    gain[i] = Math.min(need[i], sum / Math.min(i + 1, reach))
  }
  return lanes.map(x => x.map((v, i) => v * gain[i]))
}

/** O arquivo WAV de 16 bits. @param {Pcm} p @returns {Buffer} */
export function wavBytes(p) {
  const [n, c] = [p.channels[0].length, p.channels.length]
  const b = Buffer.alloc(44 + n * c * 2)
  b.write('RIFF', 0)
  b.writeUInt32LE(36 + n * c * 2, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(c, 22)
  b.writeUInt32LE(p.rate, 24)
  b.writeUInt32LE(p.rate * c * 2, 28)
  b.writeUInt16LE(c * 2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(n * c * 2, 40)
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(p.channels[k][i] * 32767))), 44 + (i * c + k) * 2)
  return b
}

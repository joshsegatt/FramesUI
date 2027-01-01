// @ts-check
// A montagem do filme: onde cortar cada plano, o que segurar, o que repetir e o que se ouve. O motor mede cada vídeo
// (FramesMeasureShots: quanto se mexe, onde, e o volume), este arquivo decide, e o motor monta (FramesEditFilm). Puro e testado: o mesmo
// filme com as mesmas medidas dá sempre a mesma montagem.
//
// De onde vêm os números (pesquisa de 2026-12-23; os de tempo são valor de partida, acertados olhando os filmes):
// - Drama vertical: 67.277 planos de 10 apps têm em média 2,29 s; o nosso saía com 3,75 s e com silêncio nas pontas. Aqui o plano começa
//   um instante antes da fala, a fala continua por cima do rosto calado de quem ouve, e o plano longo ganha um corte para mais perto.
// - Luta de anime: carga parada, golpe em um ou dois desenhos, quadro de impacto, pausa no contato, tremida que morre, e o personagem
//   em desenhos segurados por 2 ou 3 quadros enquanto a câmera se mexe em todos.
// - Clarões: no máximo um impacto com clarão por segundo (o limite de segurança é três clarões), e "calm" tira todos.

/** @typedef {'charge' | 'strike' | 'clash' | 'aftermath'} Fx */
/** @typedef {import('./director.mjs').FilmPlan} FilmPlan */
/** @typedef {import('./director.mjs').Shot} Shot */
/** @typedef {{ fps: number, frames: number, width: number, height: number, motion: number[], focus: [number, number][], sound: number[] | null, contact?: number, own?: boolean }} ShotFacts */
/** contact: o quadro do contato, quando quem filmou o sabe (camera.mjs): ali há um desenho limpo, e não o borrão do movimento. own: um vídeo da pessoa, que entra inteiro: quem corta é ela. */
/** @typedef {{ src: number, from: number, to: number, n: number, hold?: number, zoom?: [number, number], at?: [number, number], shake?: [number, number], flash?: 'ink' | 'invert' | 'white' | 'black', lines?: number, grade?: number, fade?: 'in' | 'out' }} Step */
/** @typedef {{ kind: 'whoosh' | 'hit' | 'charge' | 'tail' | 'glint' | 'low' | 'wind' | 'room', at: number, seconds: number, gain: number }} Effect */
/** @typedef {{ src: number, at: number, from: number, seconds: number, gain: number, in: number, out: number }} Sound */
/** @typedef {{ fps: number, width: number, height: number, seed: number, steps: Step[], captions: { layer: number, from: number, to: number }[], sounds: Sound[], effects: Effect[], music?: { start: number, gain: number, under: number } }} Edit */
/**
 * calm: sem clarões; captions: os pedaços de legenda na ordem das camadas (captionsOf), ou nada; music: onde a trilha começa, pelo
 * tamanho do filme montado, que só se sabe aqui.
 * @typedef {{ calm?: boolean, captions?: { shot: number, text: string }[], seed?: number, music?: ((seconds: number) => number) | null }} CutOptions
 */

export const FX_KEYS = /** @type {Fx[]} */ (['charge', 'strike', 'clash', 'aftermath'])
/** @param {unknown} v @returns {v is Fx} */
export const isFx = v => FX_KEYS.includes(/** @type {any} */ (v))
/** Os studios que têm montagem própria; os outros juntam os planos como antes. @param {unknown} kind */
export const hasMontage = kind => kind === 'anime' || kind === 'drama'

/** Segundos do som para cada medida de volume do motor. */
const TICK = 0.02
const r3 = (/** @type {number} */ n) => Math.round(n * 1000) / 1000
const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.min(b, Math.max(a, v))
const median = (/** @type {number[]} */ list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0

/**
 * Onde alguém fala no plano, em segundos. O fundo de cada plano tem um volume (chuva, sala), então fala é o que passa dele e de uma
 * parte do mais alto; estalo de menos de 60 ms não conta, e pausa de até 0,6 s fica dentro da fala.
 * @param {number[] | null} sound @returns {{ from: number, to: number, level: number } | null}
 */
export function speechOf(sound) {
  if (!sound || sound.length < 10) return null
  const smooth = sound.map((_, i) => (sound[Math.max(0, i - 1)] + sound[i] + sound[Math.min(sound.length - 1, i + 1)]) / 3)
  const sorted = [...smooth].sort((a, b) => a - b)
  const [floor, top] = [sorted[Math.floor(sorted.length * 0.2)], sorted[Math.floor(sorted.length * 0.97)]]
  // Sem nada que se destaque do fundo (só o som do lugar), ninguém fala.
  if (top < 0.012 || top < floor * 2.2) return null
  const bar = floor + (top - floor) * 0.22
  /** @type {{ a: number, b: number, sum: number }[]} */
  const runs = []
  smooth.forEach((v, i) => {
    if (v <= bar) return
    const last = runs.at(-1)
    if (last && i - last.b <= 0.12 / TICK) Object.assign(last, { b: i, sum: last.sum + v })
    else runs.push({ a: i, b: i, sum: v })
  })
  const real = runs.filter(r => r.b - r.a >= 2)
  if (!real.length) return null
  // A fala é o trecho com mais som e os vizinhos dele; um barulho solto longe (porta, copo) fica fora.
  const main = real.indexOf(real.reduce((a, r) => (r.sum > a.sum ? r : a)))
  let [first, last] = [main, main]
  while (first > 0 && real[first].a - real[first - 1].b <= 0.6 / TICK) first--
  while (last < real.length - 1 && real[last + 1].a - real[last].b <= 0.6 / TICK) last++
  const said = smooth.slice(real[first].a, real[last].b + 1).filter(v => v > bar)
  return { from: r3(real[first].a * TICK), to: r3((real[last].b + 1) * TICK), level: median(said) }
}

/** O instante mais calado entre dois segundos do plano, o lugar de cortar uma fala. @param {number[] | null} sound @param {number} from @param {number} to */
export function pauseIn(sound, from, to) {
  const middle = (from + to) / 2
  if (!sound) return middle
  let best = { v: Infinity, t: middle }
  for (let i = Math.ceil(from / TICK); i <= Math.floor(to / TICK) && i < sound.length; i++) {
    const v = ((sound[i - 1] ?? sound[i]) + sound[i] + (sound[i + 1] ?? sound[i])) / 3
    if (v < best.v) best = { v, t: i * TICK }
  }
  return r3(best.t)
}

/** O quadro em que o golpe chega, na metade que vai até o contato: o maior movimento, sem os primeiros quadros. @param {number[]} motion @param {number} contact */
export function landsAt(motion, contact) {
  let best = Math.min(contact, 6)
  for (let i = best; i <= contact; i++) if ((motion[i] ?? 0) > (motion[best] ?? 0)) best = i
  return best
}
/**
 * O golpe: o quadro em que mais coisa se mexe, longe das pontas (o começo de um vídeo às vezes salta). Devolve o quadro e onde ele é.
 * @param {ShotFacts} f @returns {{ frame: number, at: [number, number] }}
 */
export function contactOf(f) {
  const n = f.motion.length
  const smooth = f.motion.map((_, i) => (f.motion[Math.max(0, i - 1)] + f.motion[i] + f.motion[Math.min(n - 1, i + 1)]) / 3)
  const [a, b] = [Math.floor(n * 0.2), Math.max(Math.floor(n * 0.2), Math.floor(n * 0.85) - 1)]
  let frame = a
  for (let i = a; i <= b; i++) if (smooth[i] > smooth[frame]) frame = i
  if (f.contact !== undefined) frame = f.contact
  const near = f.focus.slice(Math.max(0, frame - 2), frame + 3)
  return { frame, at: [r3(clamp(median(near.map(p => p[0])), 0.15, 0.85)), r3(clamp(median(near.map(p => p[1])), 0.15, 0.85))] }
}

/** Onde está o rosto de quem fala: o que mais se mexe num plano de conversa, sem descer até as mãos. @param {ShotFacts} f @returns {[number, number]} */
const faceOf = f => {
  const tall = f.height > f.width
  return [r3(clamp(median(f.focus.map(p => p[0])), 0.3, 0.7)), r3(clamp(median(f.focus.map(p => p[1])), 0.25, tall ? 0.4 : 0.45))]
}

/**
 * A fala em pedaços de legenda, na ordem: curtos para caber em até duas linhas, quebrados primeiro na pontuação e nunca no meio de uma
 * palavra. Em japonês e chinês, que não separam palavras por espaço, quem diz onde a palavra acaba é o Intl.Segmenter.
 * @param {string} text @returns {string[]}
 */
export function captionChunks(text) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const cjk = (clean.match(/[\u3040-\u30ff\u4e00-\u9fff]/g)?.length ?? 0) > clean.length / 3
  const max = cjk ? 14 : 30
  const words = cjk ? joinMarks([...new Intl.Segmenter(/[\u3040-\u30ff]/.test(clean) ? 'ja' : 'zh', { granularity: 'word' }).segment(clean)].map(s => s.segment)) : clean.split(' ')
  const glue = cjk ? '' : ' '
  const width = (/** @type {string[]} */ list) => list.join(glue).length
  /** @type {string[][]} */
  const out = [[]]
  words.forEach(w => {
    const now = out[out.length - 1]
    const ended = now.length && /[.!?…。！？]$/.test(now[now.length - 1])
    if (now.length && (width([...now, w]) > max || (ended && width(now) >= max * 0.35))) out.push([w])
    else now.push(w)
  })
  // Uma palavra sozinha no fim some rápido demais: o último pedaço divide com o de antes quando dá.
  const [before, last] = [out[out.length - 2], out[out.length - 1]]
  if (before && before.length > 2 && width(last) < max * 0.3 && !/[.!?…,。！？、，]$/.test(before[before.length - 1])) last.unshift(/** @type {string} */ (before.pop()))
  return out.map(w => w.join(glue).trim()).filter(Boolean)
}
/** Pontuação do japonês e do chinês fica com a palavra de antes. @param {string[]} list */
function joinMarks(list) {
  /** @type {string[]} */
  const out = []
  for (const s of list) {
    if (out.length && /^[\p{P}\s]+$/u.test(s) && !/^[「『（“‘]/.test(s)) out[out.length - 1] += s
    else out.push(s)
  }
  return out
}

/** As legendas do filme, na ordem em que a tela as desenha: uma camada por pedaço. @param {FilmPlan} plan @returns {{ shot: number, text: string }[]} */
export const captionsOf = plan => (plan.studio === 'drama' ? plan.shots.flatMap((s, shot) => captionChunks(s.line?.text ?? '').map(text => ({ shot, text }))) : [])

/** Quando cada legenda aparece no filme montado, em segundos. @param {Edit} edit @param {{ text: string }[]} texts os pedaços, na ordem das camadas */
export const captionTimes = (edit, texts) => edit.captions.map(c => ({ from: r3(c.from / edit.fps), to: r3(c.to / edit.fps), text: texts[c.layer].text }))

const stamp = (/** @type {number} */ s) => {
  const ms = Math.round(s * 1000)
  const two = (/** @type {number} */ n) => String(n).padStart(2, '0')
  return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, '0')}`
}
/** As legendas no formato .srt, o que o YouTube e os editores de vídeo abrem. @param {{ from: number, to: number, text: string }[]} list */
export const srt = list => list.map((c, i) => `${i + 1}\r\n${stamp(c.from)} --> ${stamp(c.to)}\r\n${c.text}\r\n`).join('\r\n')

/**
 * O plano que dá a melhor capa: o golpe na luta; no resto, um rosto de perto, de quem fala ou sente algo, e já no fim da história.
 * -1: nenhum plano tem quadro. @param {FilmPlan} plan @param {(string | null | undefined)[]} frames
 */
export function coverShot(plan, frames) {
  const score = plan.shots.map((s, i) =>
    frames[i]
      ? (s.fx === 'strike' || s.fx === 'clash' ? 4 : 0) + (s.product || s.cast.length ? 2 : 0) + (s.size === 'close' || s.size === 'extreme_close' ? 2 : s.size === 'medium' ? 1 : 0) + (s.line || s.sings ? 0.5 : 0) + (Object.keys(s.feel ?? {}).length ? 0.5 : 0) + i / plan.shots.length
      : -1,
  )
  const top = Math.max(-1, ...score)
  return top < 0 ? -1 : score.indexOf(top)
}

/** As palavras de uma legenda, e o que vai entre elas. @param {string} text @returns {{ words: string[], glue: string }} */
export function wordsIn(text) {
  if (text.includes(' ')) return { words: text.split(' '), glue: ' ' }
  return { words: joinMarks([...new Intl.Segmenter(/[\u3040-\u30ff]/.test(text) ? 'ja' : 'zh', { granularity: 'word' }).segment(text)].map(s => s.segment)), glue: '' }
}

/**
 * O destaque da palavra que está sendo dita, por cima da legenda, que continua na tela. As camadas das palavras vêm depois das dos pedaços,
 * na mesma ordem. O tempo de cada palavra é a parte dela na fala, pelo tamanho: ninguém ouve o som palavra por palavra.
 * @param {Edit} edit @param {{ text: string }[]} texts @returns {Edit['captions']}
 */
export function wordCaptions(edit, texts) {
  const lists = texts.map(t => wordsIn(t.text).words)
  return edit.captions.flatMap(c => {
    const words = lists[c.layer]
    const first = texts.length + lists.slice(0, c.layer).reduce((n, l) => n + l.length, 0)
    const sum = words.reduce((n, w) => n + weight(w), 0)
    let done = 0
    return words.flatMap((w, k) => {
      const from = c.from + Math.round(((c.to - c.from) * done) / sum)
      done += weight(w)
      const to = c.from + Math.round(((c.to - c.from) * done) / sum)
      return to > from ? [{ layer: first + k, from, to }] : []
    })
  })
}

/**
 * Uma legenda em uma linha ou em duas do mesmo tamanho, quebrando entre palavras. @param {string} text @param {(t: string) => number} measure @param {number} room
 * @returns {string[]}
 */
export function captionLines(text, measure, room) {
  if (measure(text) <= room) return [text]
  const { words, glue } = wordsIn(text)
  let best = [text]
  let widest = Infinity
  for (let k = 1; k < words.length; k++) {
    const two = [words.slice(0, k).join(glue), words.slice(k).join(glue)]
    const w = Math.max(...two.map(measure))
    if (w < widest) [best, widest] = [two, w]
  }
  return best
}

/** Quanto cada pedaço pesa no tempo da fala: as letras dele, e um pouco mais na pontuação, onde quem fala respira. @param {string} text */
const weight = text => (text.match(/[\p{L}\p{N}]/gu)?.length ?? 1) + (/[.!?…。！？]$/.test(text) ? 3 : 0) + 1

/**
 * A montagem de um filme de Anime ou de Drama curto. facts: as medidas de cada plano, na ordem.
 * @param {FilmPlan} plan @param {ShotFacts[]} facts @param {CutOptions} [o] @returns {Edit}
 */
export function cutFilm(plan, facts, o = {}) {
  if (!hasMontage(plan.studio)) throw new Error('This studio has no montage.')
  if (facts.length !== plan.shots.length || facts.length < 2) throw new Error('The montage needs the measures of every shot.')
  // O tamanho e o ritmo são os do primeiro plano; o que veio noutro tamanho é cortado para caber.
  const base = facts[0]
  // O anime filmado a 16 quadros por segundo é montado a 24: as pausas e a tremida são contadas em quadros de 24.
  const fps = plan.studio === 'anime' ? Math.max(24, Math.round(base.fps)) : Math.round(base.fps)
  /** @type {Edit} */
  const edit = { fps, width: base.width - (base.width % 2), height: base.height - (base.height % 2), seed: (o.seed ?? 0) >>> 0, steps: [], captions: [], sounds: [], effects: [] }
  if (plan.studio === 'drama') dramaCut(plan, facts, edit, o)
  else animeCut(plan, facts, edit, o)
  if (o.music) edit.music = { start: r3(Math.max(0, o.music(editSeconds(edit)))), gain: plan.studio === 'drama' ? 0.42 : 0.75, under: plan.studio === 'drama' ? 0.38 : 0.7 }
  return edit
}

/** Segundos da montagem. @param {Edit} edit */
export const editSeconds = edit => r3(edit.steps.reduce((n, s) => n + s.n, 0) / edit.fps)

/**
 * Quantos cortes o filme tem: cada troca de plano e cada salto de enquadramento dentro do mesmo plano.
 * @param {Edit} edit
 */
export const cutsIn = edit =>
  edit.steps.filter((s, i) => {
    const was = edit.steps[i - 1]
    return was && s.flash !== 'black' && (was.src !== s.src || Math.abs((was.zoom?.[1] ?? 1) - (s.zoom?.[0] ?? 1)) >= 0.12) && !s.flash && !was.flash && !s.shake && !was.shake
  }).length

// Drama curto

/** O volume em que toda fala chega: o LTX grava uma voz quatro vezes mais alta que a outra na mesma cena. */
const VOICE = 0.13
/** Quanto a fala passa por cima do plano seguinte, no máximo. */
const OVER = 0.75

/** @param {FilmPlan} plan @param {ShotFacts[]} facts @param {Edit} edit @param {CutOptions} o */
function dramaCut(plan, facts, edit, o) {
  const { shots } = plan
  const dur = facts.map(f => f.frames / f.fps)
  const talk = facts.map((f, i) => (shots[i].line ? speechOf(f.sound) : null))
  const last = shots.length - 1
  // Quanto da fala de um plano termina sobre o rosto do seguinte. Só vale sobre alguém calado: a boca do seguinte não pode falar junto.
  const over = shots.map((s, i) => {
    const [t, next] = [talk[i], shots[i + 1]]
    if (!t || !next || facts[i].own || facts[i + 1].own || s.after === 'continue' || !next.cast.length || next.cast.every(id => id === s.line?.who)) return 0
    if (next.line && !talk[i + 1]) return 0
    const quiet = (talk[i + 1]?.from ?? dur[i + 1]) - 0.2
    const l = Math.min(OVER, (t.to - t.from) * 0.4, quiet)
    return l >= 0.28 ? r3(l) : 0
  })
  let at = 0 // em quadros do filme
  const now = () => at / edit.fps
  const captions = o.captions ?? []
  shots.forEach((s, i) => {
    const t = talk[i]
    const carried = i ? over[i - 1] : 0
    let [a, b] = [0, dur[i]]
    if (t) {
      // Um respiro antes da fala; o primeiro plano ganha um pouco mais, para a pessoa entender onde está.
      a = Math.max(0, t.from - Math.max(i ? 0.18 : 0.45, carried ? carried + 0.12 : 0))
      b = over[i] ? t.to - over[i] : Math.min(dur[i], t.to + (i === last ? 0.55 : 0.22))
    } else {
      // Quem reage calado: o começo do vídeo ainda está parado, então entra um instante depois.
      a = dur[i] > 1.6 ? 0.12 : 0
      const keep = i === last ? 3.2 : s.line ? dur[i] : Math.max(2.1, carried + 1.2)
      b = Math.min(dur[i], a + keep)
    }
    // O plano que continua do anterior começa no último quadro dele: tirar as pontas faria a ação saltar.
    if (facts[i].own || (i && shots[i - 1].after === 'continue')) a = 0
    if (facts[i].own || s.after === 'continue') b = dur[i]
    if (b - a < 0.8) b = Math.min(dur[i], a + 0.8)
    const n = Math.max(1, Math.round((b - a) * edit.fps))
    const face = faceOf(facts[i])
    // Dentro de um plano longo de fala, um corte para mais perto, na pausa. O detalhe já está perto demais para isso.
    const split = !facts[i].own && b - a > 2.3 && s.size !== 'extreme_close' ? pauseIn(facts[i].sound, a + (b - a) * 0.38, a + (b - a) * 0.66) : 0
    const first = split ? Math.round((split - a) * edit.fps) : n
    const still = s.camera === 'static' && !facts[i].own
    edit.steps.push({ src: i, from: r3(a), to: r3(split || b), n: first, ...(still ? { zoom: [1, 1.03], at: face } : {}) })
    if (split) edit.steps.push({ src: i, from: r3(split), to: r3(b), n: n - first, zoom: s.size === 'close' ? [1.18, 1.2] : [1.3, 1.33], at: [face[0], r3(Math.min(0.5, face[1] + 0.1))] }) // o rosto acima do meio: no meio, a legenda cobria a boca
    // O som do plano: a fala inteira, mesmo a parte que continua sobre o seguinte.
    const heard = Math.min(dur[i], t ? Math.max(b, t.to + 0.1) : b)
    const gain = t ? clamp(VOICE / Math.max(0.001, t.level), 0.25, 2.5) : 1
    if (facts[i].sound) edit.sounds.push({ src: i, at: r3(now()), from: r3(a), seconds: r3(heard - a), gain: r3(gain), in: i ? 0.05 : 0.02, out: 0.08 })
    // Fala que o som não deixou achar (barulho por cima, voz baixa demais): a legenda ocupa o plano, para a história não se perder.
    const said = t ?? (s.line ? { from: a + 0.2, to: Math.max(a + 0.6, b - 0.2) } : null)
    if (said) {
      const mine = captions.flatMap((c, layer) => (c.shot === i ? [{ layer, w: weight(c.text) }] : []))
      const sum = mine.reduce((x, c) => x + c.w, 0)
      let done = 0
      mine.forEach((c, k) => {
        const from = said.from - a + ((said.to - said.from) * done) / sum
        done += c.w
        const to = said.from - a + ((said.to - said.from) * done) / sum + (k === mine.length - 1 ? 0.2 : 0)
        edit.captions.push({ layer: c.layer, from: at + Math.round(Math.max(0, from - 0.04) * edit.fps), to: at + Math.round(to * edit.fps) })
      })
    }
    at += n
  })
  // O fim corta no preto com um grave, um instante antes de a pessoa saber: é o gancho.
  edit.effects.push({ kind: 'low', at: r3(now()), seconds: 1.1, gain: 0.55 })
  edit.steps.push({ src: last, from: 0, to: 0, n: Math.round(edit.fps * 0.9), flash: 'black' })
  at += Math.round(edit.fps * 0.9)
  // O ar da sala por baixo de tudo: sem ele, o silêncio muda a cada corte.
  edit.effects.push({ kind: 'room', at: 0, seconds: r3(now()), gain: 0.02 })
  // Legenda que ficaria por cima da seguinte, ou depois do fim.
  edit.captions.sort((x, y) => x.from - y.from)
  edit.captions = edit.captions.map((c, k, all) => ({ ...c, to: Math.min(c.to, all[k + 1]?.from ?? at, at) })).filter(c => c.to > c.from)
}

// Anime

/** Movimento médio de um plano que anda de verdade, na medida do motor: a câmera de antes ia até 0,019 e a de agora começa em 0,031 (21 planos). */
const LIVELY = 0.025
/** Segundos entre dois impactos com clarão: cada um clareia e escurece até duas vezes, e o limite é três por segundo. */
const FLASH_GAP = 1.1

/** @param {FilmPlan} plan @param {ShotFacts[]} facts @param {Edit} edit @param {CutOptions} o */
function animeCut(plan, facts, edit, o) {
  const fps = edit.fps
  const frames = (/** @type {number} */ s) => Math.max(1, Math.round(s * fps))
  let at = 0
  let flashed = -Infinity
  const now = () => r3(at / fps)
  const last = plan.shots.length - 1
  const fight = plan.shots.some(s => s.fx)
  const hear = (/** @type {Effect['kind']} */ kind, /** @type {number} */ start, /** @type {number} */ seconds, /** @type {number} */ gain) => edit.effects.push({ kind, at: r3(Math.max(0, start)), seconds: r3(seconds), gain })
  plan.shots.forEach((s, i) => {
    const f = facts[i]
    const end = (f.frames - 1) / f.fps
    const sec = (/** @type {number} */ frame) => r3(clamp(frame, 0, f.frames - 1) / f.fps)
    const grade = 0.6
    const step = (/** @type {Omit<Step, 'src'>} */ x) => {
      // Filmado a 16 por segundo, o desenho já anda em quadros segurados; segurar outra vez dava engasgo.
      const { hold, ...rest } = x
      edit.steps.push({ src: i, grade, ...rest, ...(hold && f.fps > 16 ? { hold } : {}) })
      at += x.n
    }
    // O som do próprio vídeo (plano filmado num modelo pago) entra baixo, só onde ele corre no tempo dele.
    const own = (/** @type {number} */ from, /** @type {number} */ n) => f.sound && edit.sounds.push({ src: i, at: now(), from: r3(from), seconds: r3(n / fps), gain: 0.6, in: 0.03, out: 0.05 })
    const start = sec(2) // os primeiros quadros repetem o quadro do storyboard
    /**
     * Um golpe no quadro do contato: os desenhos somem até ele, o impacto, a pausa e a tremida que morre.
     * @param {{ frame: number, at: [number, number] }} c @param {number} side para que lado empurra @param {number} hit força @param {boolean} big com linhas e mais pausa
     */
    const blow = (c, side, hit, big) => {
      hear('whoosh', now() - 0.18, 0.34, 0.4)
      step({ from: sec(c.frame - 4), to: sec(c.frame), n: 2, lines: 0.9, at: c.at, zoom: [1.06, 1.1] })
      hear('hit', now(), 0.7, hit)
      const flash = !o.calm && at / fps - flashed >= FLASH_GAP
      if (flash) {
        flashed = at / fps
        // Um quadro invertido logo depois levava um golpe só a dois clarões e meio, no limite de três por segundo (medido no filme pronto).
        step({ from: sec(c.frame), to: sec(c.frame), n: 2, flash: 'ink', at: c.at, zoom: [1.12, 1.12], lines: 0.6 })
      }
      const push = o.calm ? 0.012 : 0.03
      step({ from: sec(c.frame + 1), to: sec(c.frame + 1), n: big ? 7 : 4, at: c.at, zoom: [1.1, 1.08], shake: [r3(side * push), r3(push * 0.7)], ...(big ? { lines: 0.5 } : {}) })
    }
    if (f.own) {
      if (f.sound) edit.sounds.push({ src: i, at: now(), from: 0, seconds: r3(f.frames / f.fps), gain: 1, in: 0.03, out: 0.05 })
      edit.steps.push({ src: i, from: 0, to: r3(end), n: frames(f.frames / f.fps) })
      at += frames(f.frames / f.fps)
    } else if (f.contact !== undefined && (s.fx === 'strike' || s.fx === 'clash')) {
      // O golpe inteiro, com o contato num desenho limpo: a corrida no tempo dela, um instante parado no contato e a queda, sem segurar
      // desenhos no meio: o movimento já é bom, e segurar o quadro inteiro parecia engasgo.
      const c = contactOf(f)
      const strike = s.fx === 'strike'
      // O modelo acerta antes do fim da metade (perto do quadro 18 dos 32) e o resto é só o brilho aceso: a corrida vai até onde o
      // movimento é maior, e dali o corte cai no desenho limpo do contato.
      const lands = landsAt(f.motion, c.frame)
      const run = Math.min(sec(lands) - start, strike ? 0.9 : 0.6)
      const from = r3(sec(lands) - run)
      hear('whoosh', now() + run - 0.22, 0.34, 0.4)
      own(from, frames(run))
      step({ from, to: sec(lands), n: frames(run), zoom: [1, 1.05], at: c.at })
      hear('hit', now(), 0.7, strike ? 0.95 : 0.75)
      const flash = !o.calm && at / fps - flashed >= FLASH_GAP
      if (flash) {
        flashed = at / fps
        step({ from: sec(c.frame), to: sec(c.frame), n: 2, flash: 'ink', at: c.at, zoom: [1.1, 1.1], lines: 0.5 })
      }
      const push = o.calm ? 0.01 : 0.024
      step({ from: sec(c.frame), to: sec(c.frame), n: strike ? 6 : 3, at: c.at, zoom: [1.08, 1.06], shake: [r3((i % 2 ? -1 : 1) * push), r3(push * 0.7)] })
      const rest = Math.min(end - sec(c.frame), strike ? 1.3 : 0.8)
      own(sec(c.frame), frames(rest))
      hear('tail', now() + 0.1, 1.6, strike ? 0.35 : 0.2)
      step({ from: sec(c.frame), to: r3(sec(c.frame) + rest), n: frames(rest), zoom: [1.06, 1], at: c.at })
    } else if (s.fx === 'charge') {
      // A carga: anda em desenhos de 2 quadros, para na pose e a câmera chega perto; o brilho avisa que o golpe vem.
      const n = frames(Math.min(1.1, end - start))
      own(start, n)
      hear('charge', now(), n / fps + 0.62, 0.42)
      step({ from: start, to: r3(start + n / fps), n, hold: 2 })
      const pose = r3(start + n / fps)
      const c = faceOf(f)
      hear('glint', now() + 0.1, 0.5, 0.16)
      step({ from: pose, to: pose, n: 12, zoom: [1, 1.05], at: c, lines: 0.25 })
      // Um instante sem som antes do golpe pesa mais que o próprio som.
      step({ from: pose, to: pose, n: 3, zoom: [1.05, 1.05], at: c })
    } else if (s.fx === 'strike') {
      const c = contactOf(f)
      const ready = Math.max(2, c.frame - 16)
      if (c.frame - 4 > ready) step({ from: sec(ready), to: sec(c.frame - 4), n: Math.max(6, Math.round(((c.frame - 4 - ready) / f.fps) * fps)), hold: 3 })
      blow(c, i % 2 ? -1 : 1, 0.95, true)
      const rest = Math.min(end - sec(c.frame + 1), 0.9)
      if (rest > 0.1) {
        own(sec(c.frame + 1), frames(rest))
        step({ from: sec(c.frame + 1), to: r3(sec(c.frame + 1) + rest), n: frames(rest), hold: 2, zoom: [1.08, 1.02], at: c.at })
      }
      hear('tail', now() - rest, 1.6, 0.35)
    } else if (s.fx === 'clash') {
      // Troca de golpes: até três contatos, os mais fortes separados por pelo menos 10 quadros, cada um de um lado.
      const hits = peaks(f, 3, 10)
      let from = Math.max(2, hits[0].frame - 12)
      hits.forEach((c, k) => {
        const walk = c.frame - 4 - from
        if (walk > 2) step({ from: sec(from), to: sec(c.frame - 4), n: Math.max(4, Math.round((walk / f.fps) * fps)), hold: 2 })
        blow(c, k % 2 ? -1 : 1, 0.6 + 0.12 * k, k === hits.length - 1)
        from = c.frame + 1
      })
      const rest = Math.min(end - sec(from), 0.5)
      if (rest > 0.1) step({ from: sec(from), to: r3(sec(from) + rest), n: frames(rest), hold: 2 })
    } else if (s.fx === 'aftermath') {
      // Depois do golpe, o peso: desenhos de 3 quadros, câmera lenta que se afasta e o vento.
      const n = frames(Math.min(end - start, i === last ? 2.8 : 1.8))
      own(start, n)
      hear('tail', now(), Math.min(2.4, n / fps), 0.4)
      hear('wind', now(), n / fps + 0.4, 0.09)
      step({ from: start, to: r3(start + n / fps), n, hold: 3, zoom: [1.06, 1], at: faceOf(f) })
    } else {
      // Numa luta, só o melhor pedaço: um rosto diz tudo em menos de um segundo, e o vídeo que mal anda esvazia o golpe seguinte. O plano
      // que anda de verdade (a câmera do Anime) fica um pouco mais, e um pouco mais rápido, como nas lutas de referência.
      const lively = fight && f.fps <= 16 && f.motion.reduce((x, v) => x + v, 0) / f.motion.length > LIVELY
      const joined = s.after === 'continue' || (i > 0 && plan.shots[i - 1].after === 'continue')
      const keep = fight && !joined ? (s.size === 'close' || s.size === 'extreme_close' ? 0.85 : lively ? 1.7 : 1.15) : Infinity
      const a = end - start > keep ? busiest(f, start, end, keep) : start
      const b = Math.min(end, a + keep)
      const n = frames((b - a) / (lively && !joined ? 1.2 : 1))
      own(a, n)
      step({ from: r3(a), to: r3(b), n, hold: 2, ...(s.camera === 'static' ? { zoom: /** @type {[number, number]} */ ([1, 1.04]), at: faceOf(f) } : {}) })
      if (i) hear('whoosh', now() - n / fps - 0.12, 0.3, 0.14)
    }
  })
  const close = Math.min(10, edit.steps[edit.steps.length - 1].n - 1)
  if (close > 2) {
    // O último plano escurece no fim: os últimos quadros dele viram um passo próprio.
    const tail = edit.steps[edit.steps.length - 1]
    const cut = r3(tail.from + ((tail.to - tail.from) * (tail.n - close)) / tail.n)
    const z = tail.zoom
    edit.steps[edit.steps.length - 1] = { ...tail, to: cut, n: tail.n - close }
    edit.steps.push({ ...tail, from: cut, n: close, fade: 'out', ...(z ? { zoom: [z[1], z[1]] } : {}) })
  }
  edit.effects.push({ kind: 'wind', at: 0, seconds: now(), gain: 0.035 })
}

/** Onde começa o pedaço de um plano em que mais coisa se mexe. @param {ShotFacts} f @param {number} from @param {number} to @param {number} seconds */
function busiest(f, from, to, seconds) {
  const [a, b, n] = [Math.ceil(from * f.fps), Math.floor(to * f.fps), Math.round(seconds * f.fps)]
  let sum = f.motion.slice(a, a + n).reduce((x, v) => x + v, 0)
  let best = { at: a, sum }
  for (let i = a + 1; i + n <= b; i++) {
    sum += f.motion[i + n - 1] - f.motion[i - 1]
    if (sum > best.sum + 1e-9) best = { at: i, sum }
  }
  return best.at / f.fps
}

/** Os contatos de uma troca de golpes, na ordem do tempo. @param {ShotFacts} f @param {number} max @param {number} gap quadros entre dois */
function peaks(f, max, gap) {
  const best = contactOf(f)
  const strong = f.motion[best.frame]
  // Meio segundo de corrida antes do primeiro: o impacto no segundo quadro do plano não dava para entender.
  const [a, b] = [Math.floor(f.fps * 0.5), Math.floor(f.motion.length * 0.9)]
  const list = best.frame >= a ? [best] : []
  const order = f.motion.map((v, i) => ({ v, i })).filter(x => x.i >= a && x.i < b && x.v >= strong * 0.45).sort((x, y) => y.v - x.v)
  for (const x of order) {
    if (list.length >= max) break
    if (list.every(c => Math.abs(c.frame - x.i) >= gap)) list.push({ frame: x.i, at: /** @type {[number, number]} */ ([clamp(f.focus[x.i][0], 0.15, 0.85), clamp(f.focus[x.i][1], 0.15, 0.85)]) })
  }
  return (list.length ? list : [best]).sort((x, y) => x.frame - y.frame)
}

// Os pedidos ao motor

/** @param {string[]} files vídeos na pasta de resultados @returns {Record<string, { class_type: string, inputs: Record<string, unknown> }>} */
export const measurePrompt = files => ({ out: { class_type: 'FramesMeasureShots', inputs: { files: JSON.stringify(files.map(f => `${f} [output]`)) } } })

/** As medidas que o motor devolve, ou null quando não servem. @param {unknown} text @param {number} count @returns {ShotFacts[] | null} */
export function readFacts(text, count) {
  try {
    const list = JSON.parse(String(text))
    if (!Array.isArray(list) || list.length !== count) return null
    const nums = (/** @type {unknown} */ v) => Array.isArray(v) && v.every(Number.isFinite)
    return list.every(f => f?.fps > 0 && f.frames > 1 && f.width > 0 && f.height > 0 && nums(f.motion) && f.motion.length === f.frames && Array.isArray(f.focus) && f.focus.length === f.frames && f.focus.every(nums) && (f.sound === null || nums(f.sound))) ? list : null
  } catch {
    return null
  }
}

/**
 * O filme montado. layers: as legendas desenhadas pela tela, na ordem de captionsOf; music: a trilha, como o LoadAudio lê.
 * @param {string[]} files @param {Edit} edit @param {string[]} [layers] @param {string} [music]
 * @returns {Record<string, { class_type: string, inputs: Record<string, unknown> }>}
 */
export const cutPrompt = (files, edit, layers = [], music = '') => ({
  film: { class_type: 'FramesEditFilm', inputs: { files: JSON.stringify(files.map(f => `${f} [output]`)), edit: JSON.stringify(edit), layers: JSON.stringify(layers), music } },
  save: { class_type: 'SaveVideo', inputs: { video: ['film', 0], filename_prefix: 'Frames_film', format: 'auto', codec: 'auto' } },
})

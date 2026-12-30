// @ts-check
// O corte de cada plano do Studio: onde o vídeo dele começa e termina no filme. O arquivo nunca muda, então soltar o corte devolve o plano
// inteiro. Guardado pelo arquivo do vídeo, como as marcas da revisão: o vídeo refeito nasce inteiro, e mover ou apagar planos não mexe nele.

/** @typedef {[number, number]} Trim onde começa e onde termina, em segundos do vídeo */
/** @typedef {import('./montage.mjs').ShotFacts} ShotFacts */
/** @typedef {import('./montage.mjs').Edit} Edit */
/** @typedef {{ plan: { shots: { seconds: number }[] }, clips: (string | null)[], trims?: Record<string, Trim>, own?: Record<string, number>, lengths?: Record<string, number> }} Trimmed */

/** O menor pedaço que ainda se entende, em segundos. */
export const MIN_TRIM = 0.5
const r2 = (/** @type {number} */ n) => Math.round(n * 100) / 100
const r3 = (/** @type {number} */ n) => Math.round(n * 1000) / 1000

/** O corte que cabe num vídeo de tantos segundos, ou null: o plano entra inteiro. @param {unknown} trim @param {number} length @returns {Trim | null} */
export function fitTrim(trim, length) {
  if (!Array.isArray(trim) || trim.length !== 2 || !trim.every(Number.isFinite) || !(length > MIN_TRIM)) return null
  const from = Math.min(Math.max(0, trim[0]), length - MIN_TRIM)
  const to = Math.min(length, Math.max(trim[1], from + MIN_TRIM))
  // Um quadro de diferença em cada ponta é o plano inteiro.
  return from < 0.04 && to > length - 0.04 ? null : [r2(from), r2(to)]
}

/** @param {Trimmed} doc @param {number} i @returns {Trim | null} */
export const trimOf = (doc, i) => doc.trims?.[doc.clips[i] ?? ''] ?? null

/** Quanto do plano entra no filme, em segundos. @param {Trimmed} doc @param {number} i */
export function shotLength(doc, i) {
  const trim = trimOf(doc, i)
  const file = doc.clips[i] ?? ''
  // O vídeo da pessoa e o de um modelo pago duram o que duram, não o que o roteiro pediu.
  return trim ? Math.round((trim[1] - trim[0]) * 10) / 10 : doc.own?.[file] || doc.lengths?.[file] || doc.plan.shots[i].seconds
}
/** @param {Trimmed} doc */
export const filmLength = doc => Math.round(doc.plan.shots.reduce((n, _, i) => n + shotLength(doc, i), 0) * 10) / 10

/** Corta um plano filmado (null: inteiro de novo); só a montagem é refeita. @template {Trimmed & { film?: string }} D @param {D} doc @param {number} i @param {Trim | null} trim @returns {D} */
export function withTrim(doc, i, trim) {
  const file = doc.clips[i]
  if (!file) return doc
  const { [file]: _, ...rest } = doc.trims ?? {}
  return { ...doc, trims: trim ? { ...rest, [file]: trim } : rest, film: undefined }
}

/** As medidas só do pedaço que fica, para a montagem decidir como se o vídeo fosse ele. @param {ShotFacts} f @param {Trim | null} trim @returns {ShotFacts} */
export function trimFacts(f, trim) {
  if (!trim) return f
  const [a, b] = trim.map(s => Math.min(f.frames, Math.round(s * f.fps)))
  const { contact, ...rest } = f
  return {
    ...rest,
    frames: b - a,
    motion: f.motion.slice(a, b),
    focus: f.focus.slice(a, b),
    // O volume é medido 50 vezes por segundo.
    sound: f.sound && f.sound.slice(Math.round(trim[0] * 50), Math.round(trim[1] * 50)),
    // O golpe precisa de uns quadros antes dele para ser montado; cortado rente, vale o movimento que sobrou.
    ...(contact !== undefined && contact > a + 2 && contact < b - 1 ? { contact: contact - a } : {}),
  }
}

/** A montagem decidida sobre os pedaços, com os tempos de volta aos do vídeo inteiro, que é o que o motor abre. @param {Edit} edit @param {(Trim | null)[]} trims @returns {Edit} */
export function onWhole(edit, trims) {
  const start = (/** @type {number} */ src) => trims[src]?.[0] ?? 0
  return {
    ...edit,
    steps: edit.steps.map(s => ({ ...s, from: r3(s.from + start(s.src)), to: r3(s.to + start(s.src)) })),
    sounds: edit.sounds.map(s => ({ ...s, from: r3(s.from + start(s.src)) })),
  }
}

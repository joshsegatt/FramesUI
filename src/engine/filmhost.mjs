// @ts-check
// Filmes do Studio para agentes de fora (mcp.mjs): as regras do roteiro, guardar um roteiro escrito por eles e dizer como um filme está.
// O roteiro passa pela mesma leitura do modelo local (readDirector). Cada etapa, do elenco à montagem, o agente pede e a janela conduz
// (film.ts, a mesma condução da mesa e do Cue: conferência, versões e parar). Plano num modelo pago só sai no clique da pessoa. Só
// Cinema, Anime e Drama: o Anúncio parte de uma foto e o Clipe de uma música, escolhidas na tela.
import { randomInt, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { getLang, inEnglish } from '../i18n.mjs'
import { anyObject, bool, int, obj, oneOf, str } from './actions.mjs'
import { REPLY_LANGS } from './agent.mjs'
import { clipDue, continues, directorPrompt, directorSystem, FILM_FORMATS, filmRoof, filmsHere, filmStep, frameWaits, MAX_FILM, MIN_FILM, readDirector, reviewOf, verdictOf } from './director.mjs'
import { CHAT_STUDIOS } from './filmchat.mjs'
import { writeWhole } from './history.mjs'
import { PERSON_TRAITS } from './person.mjs'
import { isFight } from './studios.mjs'
import { filmLength } from './trim.mjs'

/** @type {Record<string, string>} */
const CHECKS = { bad: 'failed', unseen: 'not checked' }
/** @type {Record<string, string>} */
const PERSON = { ok: 'approved', no: 'rejected', old: 'out of date' }
const STAGES = ['cast', 'storyboard', 'videos', 'edit']
const MAX_LISTED = 50
/** Quanto a janela tem para dizer que recebeu o pedido: sem ela (fechada, travada), o agente esperaria para sempre. */
const ANSWER_MS = 20_000
/** O que a janela responde no lugar de um texto de erro. @type {Record<string, string>} */
const WHY = {
  gone: 'The film was deleted.',
  busy: 'This film is already being made in the window. Wait and call film_state.',
  paid: 'A video the person paid for is on its way, made from the pictures of now. Wait for it: film_state shows it when it arrives.',
  stopped: 'The person stopped it.',
  reloaded: 'The FramesUI window was reloaded.',
}

/**
 * Um personagem para o agente. De quem veio de uma foto, ele sabe só que ela existe: nem o nome do arquivo, nem o que o app leu nela.
 * @param {any} m
 */
const memberFor = m => (m.photo ? { ...m, photo: true, before: undefined, look: 'from a photo, kept in the app', traits: Object.fromEntries(Object.entries(m.traits ?? {}).filter(([t]) => !(/** @type {readonly string[]} */ (PERSON_TRAITS).includes(t)))) } : m)

/**
 * Como um filme está, com só o que ainda existe no disco. @param {any} doc @param {(file: string | null | undefined) => boolean} has
 */
export function filmState(doc, has) {
  const file = (/** @type {string | null | undefined} */ f) => (has(f) ? f : null)
  const at = filmStep(doc, has)
  const people = doc.plan.cast.filter((/** @type {any} */ m) => m.photo).map((/** @type {any} */ m) => m.id)
  return {
    id: doc.id,
    title: doc.plan.title,
    studio: doc.plan.studio ?? 'cinema',
    format: doc.format,
    seconds: filmLength(doc),
    // Montado, mas com plano recusado ou de uma folha de antes: ainda há o que fazer.
    next: at.film && !doc.clips.some((/** @type {unknown} */ _, /** @type {number} */ i) => clipDue(doc, i)) ? 'done' : STAGES[at.step],
    film: file(doc.film),
    plan: { ...doc.plan, cast: doc.plan.cast.map(memberFor) },
    sheets: Object.fromEntries([...doc.plan.cast, ...doc.plan.places].map(m => [m.id, file(doc.sheets[m.id])])),
    shots: doc.plan.shots.map((/** @type {unknown} */ _, /** @type {number} */ i) => ({
      shot: i + 1,
      // Sem quadro próprio: ele começa no fim do vídeo do plano anterior.
      ...(continues(doc.plan, i) ? { continues: true } : { frame: file(doc.frames[i]) }),
      video: file(doc.clips[i]),
      check: CHECKS[verdictOf(doc, i) ?? ''] ?? null,
      ...(verdictOf(doc, i) === 'bad' ? { problem: doc.plan.shots[i].cast?.some((/** @type {string} */ c) => people.includes(c)) ? 'The check of the app did not accept it: look at the picture.' : doc.odd[i] } : {}),
      person: PERSON[reviewOf(doc, i) ?? ''] ?? null,
    })),
  }
}

/**
 * Por que a etapa não pode ser feita agora, ou ''. @param {any} doc @param {(file: string | null | undefined) => boolean} has @param {string} step
 * @param {string} [only] uma peça só: o id de quem é do elenco, ou o número do plano
 */
export function cannotMake(doc, has, step, only) {
  const at = filmStep(doc, has)
  const { shots } = doc.plan
  if (step === 'cast') {
    const members = [...doc.plan.cast, ...doc.plan.places].map((/** @type {{ id: string }} */ m) => m.id)
    return only === undefined || members.includes(only) ? '' : `only: one of ${members.join(', ')}.`
  }
  if (!at.cast) return 'Make the cast first: every picture is drawn from its sheets.'
  if (step === 'edit') return only !== undefined ? 'only: the final cut is always of the whole film.' : at.clips ? '' : 'Make the videos first: a shot is missing, rejected or out of date.'
  const i = only === undefined ? -1 : /^\d+$/.test(only) ? Number(only) - 1 : shots.length
  if (only !== undefined && !shots[i]) return `only: a shot from 1 to ${shots.length}.`
  if (step === 'storyboard') return i >= 0 && continues(doc.plan, i) ? `Shot ${i + 1} has no picture of its own: it starts where the video of the shot before ends.` : ''
  if (i < 0 ? !at.frames : frameWaits(doc, i) || !(continues(doc.plan, i) ? has(doc.clips[i - 1]) : has(doc.frames[i]))) {
    return i >= 0 && continues(doc.plan, i) ? `Make the video of shot ${i} first: shot ${i + 1} starts where it ends.` : 'Make the storyboard first: each video starts from the picture of its shot.'
  }
  // O dinheiro é da pessoa: o que ela mandou para um modelo pago só sai no clique dela.
  const paid = shots.flatMap((/** @type {any} */ s, /** @type {number} */ n) => (s.by && !filmsHere(doc.plan, s) && (i < 0 ? !has(doc.clips[n]) || clipDue(doc, n) : n === i) ? [n + 1] : []))
  return paid.length ? `Shot ${paid.join(', ')}: the person chose a paid model, and only the person can start it, in the Studio. Use only to film the others.` : ''
}

/**
 * Registra as ações de filme dos agentes de fora.
 * @param {{
 *   filmsDir: string, filmFile: (id: unknown) => string, readHistory: () => { file: string }[], send: (channel: string, payload: unknown) => void,
 *   writeLog: (line: string) => void, action: (channel: string, def: any, fn: (input: any, ctx?: any) => any) => void, answerMs?: number,
 * }} deps
 */
export function filmHost({ filmsDir, filmFile, readHistory, send, writeLog, action, answerMs = ANSWER_MS }) {
  /** A etapa que a janela faz agora para um agente: uma por vez. @type {{ ask: string, id: string, step: string, heard: () => void, progress?: (text: string) => void, end: (error: string) => void } | null} */
  let making = null
  /** O filme do arquivo, ou null: estragado ou que não é um filme. @param {string} file */
  const read = file => {
    try {
      const doc = JSON.parse(readFileSync(file, 'utf8'))
      return Array.isArray(doc?.plan?.shots) && doc.sheets && doc.frames && doc.clips && doc.odd ? doc : null
    } catch {
      return null
    }
  }
  const known = () => {
    const files = new Set(readHistory().map(e => e.file))
    return (/** @type {string | null | undefined} */ f) => !!f && files.has(f)
  }
  const ask = { studio: oneOf([...CHAT_STUDIOS]), format: oneOf(FILM_FORMATS), seconds: int(MIN_FILM, MAX_FILM), idea: str(2000) }

  /** @param {string} studio @param {number} seconds */
  const fits = (studio, seconds) => {
    if (seconds > filmRoof(studio)) throw new Error(`A ${studio} film has at most ${filmRoof(studio)} seconds.`)
  }

  action('frames:film-rules', { name: 'film.rules', description: 'How to write the script of a Studio film: the fields, the limits and an example.', risk: 'read', input: obj(ask, ['idea']) }, ({ idea, studio = 'cinema', format = '9:16', seconds = 15 }) => {
    fits(studio, seconds)
    return `${directorSystem({ lang: REPLY_LANGS[getLang()] ?? 'English', studio, fight: studio === 'anime' && isFight(idea) })}\n\n${directorPrompt(idea, format, seconds)}\n\nPass that JSON object as "plan" to film_write, with the same idea, studio, format and seconds.`
  })

  action('frames:film-write', { name: 'film.write', description: 'Save a script you wrote as a new film in the Studio.', risk: 'create', input: obj({ ...ask, plan: anyObject }, ['idea', 'plan']) }, ({ idea, studio = 'cinema', format = '9:16', seconds = 15, plan: raw }) => {
    fits(studio, seconds)
    // Quem filma é escolha da pessoa: um plano nunca chega daqui com um modelo pago.
    const shots = Array.isArray(raw.shots) ? raw.shots.map((/** @type {any} */ s) => (s && typeof s === 'object' ? { ...s, by: undefined } : s)) : raw.shots
    const got = readDirector(JSON.stringify({ ...raw, shots }), { seconds, studio, fight: studio === 'anime' && isFight(idea) })
    if (got.refused) throw new Error(`This film will not be made: ${got.refused}`)
    if (!got.plan) throw new Error(`Nothing was saved. Fix these and call film_write again:\n${(got.errors ?? []).join('\n')}`)
    const none = () => got.plan.shots.map(() => null)
    const doc = { id: randomUUID().slice(0, 12), idea, format, seconds, plan: got.plan, sheets: {}, frames: none(), odd: none(), clips: none(), seed: randomInt(2 ** 31), at: Date.now() }
    mkdirSync(filmsDir, { recursive: true })
    writeWhole(filmFile(doc.id), JSON.stringify(doc))
    writeLog(`Director: an agent wrote a film with ${doc.plan.shots.length} shots.`)
    send('frames:film-new', { id: doc.id })
    return filmState(doc, () => false)
  })

  action('frames:film-state', { name: 'film.state', description: 'The films of the Studio, or one of them: script, what is made and what the check found.', risk: 'read', input: obj({ id: str(40) }) }, ({ id }) => {
    const has = known()
    if (id) {
      const doc = read(filmFile(id))
      if (!doc) throw new Error('There is no film with that id. Call film_state without an id to see the list.')
      return { ...filmState(doc, has), ...(making && making.id === doc.id ? { making: making.step } : {}) }
    }
    const films = (existsSync(filmsDir) ? readdirSync(filmsDir) : []).filter(f => f.endsWith('.json')).flatMap(f => read(path.join(filmsDir, f)) ?? []).sort((a, b) => (b.at || 0) - (a.at || 0))
    return {
      total: films.length,
      films: films.slice(0, MAX_LISTED).map(doc => {
        const { title, studio, format, seconds, next } = filmState(doc, has)
        return { id: doc.id, title, studio, format, seconds, next, at: doc.at }
      }),
    }
  })

  action('frames:film-make', { name: 'film.make', description: 'Make one step of a Studio film (the cast, the storyboard, the videos or the final cut), or one piece of it again.', risk: 'create', input: obj({ id: str(40), step: oneOf(STAGES), only: str(20) }, ['id', 'step']) }, async ({ id, step, only }, ctx) => {
    const doc = read(filmFile(id))
    if (!doc) throw new Error('There is no film with that id. Call film_state without an id to see the list.')
    if (making) throw new Error(`FramesUI is already making a film for an agent (${making.id}). Wait and call film_state.`)
    const wrong = cannotMake(doc, known(), step, only)
    if (wrong) throw new Error(wrong)
    const ask = randomUUID()
    const error = await new Promise(resolve => {
      const timer = setTimeout(() => resolve('The FramesUI window did not answer.'), answerMs)
      making = { ask, id: doc.id, step, heard: () => clearTimeout(timer), progress: ctx?.progress, end: text => (clearTimeout(timer), resolve(text)) }
      writeLog(`Director: an agent asked for the ${step} of a film${only === undefined ? '' : ` (${only})`}.`)
      send('frames:film-ask', { ask, id: doc.id, step, ...(only === undefined ? {} : { only }) })
    }).finally(() => (making = null))
    // O que ficou pronto antes do erro continua no filme.
    if (error) throw new Error(`${error} What was already made is kept: call film_state.`)
    return filmState(read(filmFile(id)) ?? doc, known())
  })

  // O que a janela diz de um pedido. Sem ask: ela acabou de abrir ou recarregar, e nada do que fazia continua.
  action('frames:film-reply', { name: 'film.reply', description: 'What the window did with a film step asked by an agent.', risk: 'create', ui: true, args: ['...'], input: obj({ ask: str(40), made: int(0, 1000), done: bool, error: str(2000) }) }, ({ ask, made, done, error }) => {
    if (!making || (ask && ask !== making.ask)) return
    if (!ask) return making.end(WHY.reloaded)
    making.heard()
    if (done) return making.end(error ? (WHY[error] ?? inEnglish(error)) : '')
    if (made) making.progress?.(`${made} ${made === 1 ? 'result' : 'results'} made`)
  })
}

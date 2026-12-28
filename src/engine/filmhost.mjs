// @ts-check
// Filmes do Studio para agentes de fora (mcp.mjs): as regras do roteiro, guardar um roteiro escrito por eles e dizer como um filme está.
// O roteiro passa pela mesma leitura do modelo local (readDirector), e quem desenha e filma continua sendo a pessoa, na janela. Só
// Cinema, Anime e Drama: o Anúncio parte de uma foto e o Clipe de uma música, escolhidas na tela.
import { randomInt, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { getLang } from '../i18n.mjs'
import { anyObject, int, obj, oneOf, str } from './actions.mjs'
import { REPLY_LANGS } from './agent.mjs'
import { clipDue, continues, directorPrompt, directorSystem, FILM_FORMATS, filmStep, MAX_FILM, MIN_FILM, readDirector, reviewOf, verdictOf } from './director.mjs'
import { CHAT_STUDIOS } from './filmchat.mjs'
import { writeWhole } from './history.mjs'
import { isFight } from './studios.mjs'

/** @type {Record<string, string>} */
const CHECKS = { bad: 'failed', unseen: 'not checked' }
/** @type {Record<string, string>} */
const PERSON = { ok: 'approved', no: 'rejected', old: 'out of date' }
const STAGES = ['cast', 'storyboard', 'videos', 'edit']
const MAX_LISTED = 50

/**
 * Como um filme está, com só o que ainda existe no disco. @param {any} doc @param {(file: string | null | undefined) => boolean} has
 */
export function filmState(doc, has) {
  const file = (/** @type {string | null | undefined} */ f) => (has(f) ? f : null)
  const at = filmStep(doc, has)
  return {
    id: doc.id,
    title: doc.plan.title,
    studio: doc.plan.studio ?? 'cinema',
    format: doc.format,
    seconds: doc.plan.shots.reduce((/** @type {number} */ n, /** @type {{ seconds: number }} */ s) => n + s.seconds, 0),
    // Montado, mas com plano recusado ou de uma folha de antes: ainda há o que fazer.
    next: at.film && !doc.clips.some((/** @type {unknown} */ _, /** @type {number} */ i) => clipDue(doc, i)) ? 'done' : STAGES[at.step],
    film: file(doc.film),
    plan: doc.plan,
    sheets: Object.fromEntries([...doc.plan.cast, ...doc.plan.places].map(m => [m.id, file(doc.sheets[m.id])])),
    shots: doc.plan.shots.map((/** @type {unknown} */ _, /** @type {number} */ i) => ({
      shot: i + 1,
      // Sem quadro próprio: ele começa no fim do vídeo do plano anterior.
      ...(continues(doc.plan, i) ? { continues: true } : { frame: file(doc.frames[i]) }),
      video: file(doc.clips[i]),
      check: CHECKS[verdictOf(doc, i) ?? ''] ?? null,
      ...(verdictOf(doc, i) === 'bad' ? { problem: doc.odd[i] } : {}),
      person: PERSON[reviewOf(doc, i) ?? ''] ?? null,
    })),
  }
}

/**
 * Registra as ações de filme dos agentes de fora.
 * @param {{
 *   filmsDir: string, filmFile: (id: unknown) => string, readHistory: () => { file: string }[], send: (channel: string, payload: unknown) => void,
 *   writeLog: (line: string) => void, action: (channel: string, def: any, fn: (input: any) => any) => void,
 * }} deps
 */
export function filmHost({ filmsDir, filmFile, readHistory, send, writeLog, action }) {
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

  action('frames:film-rules', { name: 'film.rules', description: 'How to write the script of a Studio film: the fields, the limits and an example.', risk: 'read', input: obj(ask, ['idea']) }, ({ idea, studio = 'cinema', format = '9:16', seconds = 15 }) =>
    `${directorSystem({ lang: REPLY_LANGS[getLang()] ?? 'English', studio, fight: studio === 'anime' && isFight(idea) })}\n\n${directorPrompt(idea, format, seconds)}\n\nPass that JSON object as "plan" to film_write, with the same idea, studio, format and seconds.`,
  )

  action('frames:film-write', { name: 'film.write', description: 'Save a script you wrote as a new film in the Studio.', risk: 'create', input: obj({ ...ask, plan: anyObject }, ['idea', 'plan']) }, ({ idea, studio = 'cinema', format = '9:16', seconds = 15, plan: raw }) => {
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
      return filmState(doc, has)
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
}

// Um filme pela conversa com o Cue: perguntas, roteiro, elenco, storyboard, vídeos e filme pronto, com três paradas para a pessoa
// aprovar (roteiro, elenco e storyboard), que é onde mudar ainda é barato. Com "Rodar sem perguntar", vai direto até o fim, na placa.
// Quem conduz é este arquivo, e não o modelo: ele só escreve (src/engine/filmchat.mjs). As etapas são as do Studio (film.ts), sobre o
// mesmo documento: o filme abre na mesa a qualquer momento, e o que muda lá aparece aqui.
// Modelo pago só depois do preço aceito numa janela, em qualquer modo.
import { ArrowClockwiseIcon, CheckIcon, FilmSlateIcon, PencilSimpleIcon, SparkleIcon, StopIcon, WarningIcon } from '@phosphor-icons/react'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { clipDue, continues, editKept, editShot, filmsHere, frameDue, keepVersion, filmRoof, graveShots, pickVersion, refilm, verdictOf, versionsOf, withMember } from '../engine/director.mjs'
import { isOwn } from '../engine/own.mjs'
import { filmLength } from '../engine/trim.mjs'
import { changedIdea, changesSet, filmIdea, stageFor, type ChatStudio, type FilmStart } from '../engine/filmchat.mjs'
import { num, tr, trn } from '../i18n.mjs'
import { spent } from './AgentParts'
import { needsLine } from './needs'
import { checked, docNow, filmRunner, filmStep, isStopped, keepOpen, loadFilm, newSeed, patch as patchFilm, putFilm, subscribe, watchOrders, type FilmDeps, type Waits } from './film'
import { STUDIOS } from './Studio'
import { StudioNeeds } from './StudioExtras'
import { secs } from './fit'
import { SIZE_NAMES } from './StudioKit'
import { CrewChip, setChanges } from './StudioSet'
import type { AgentTurn } from './AgentChat'
import type { CloudModel, EditInfo, Entry, FilmChange, FilmDoc, FilmFormat, FilmPiece } from './frames.d.ts'
import { message } from './message'

/** O filme de uma mensagem do Cue. stage: o que está sendo feito ou, com a mensagem em 'ready', o que espera o sim da pessoa. */
export interface FilmTalk {
  request: string
  about: string
  kind: ChatStudio
  format: FilmFormat
  seconds: number
  long: boolean
  /** Havia uma imagem aberta, e o filme não parte dela. */
  photo: boolean
  questions: { ask: string; options: string[] }[]
  /** '' é "surpreenda-me". */
  answers: string[]
  stage: 'ask' | 'script' | 'cast' | 'board' | 'shoot' | 'done'
  /** O documento do filme, quando o roteiro existe. */
  id?: string
  /** Mensagem de uma mudança numa peça: as perguntas do começo já estão na primeira. */
  changed?: boolean
  /** A mudança do filme inteiro que espera o sim: quase tudo é feito de novo. */
  all?: FilmChange
  /** O que a pessoa já mudou em palavras, do mais velho ao mais novo: o roteiro reescrito não pode esquecer. */
  asked?: string[]
}
type Making = 'cast' | 'board' | 'shoot'
type Patch = (id: string, change: Partial<AgentTurn> | ((t: AgentTurn) => Partial<AgentTurn>)) => void
/** Mais um pedido de mudança guardado (os últimos 12). */
const noted = (film: FilmTalk, words: string): FilmTalk => ({ ...film, asked: [...(film.asked ?? []), words.replace(/\s+/g, ' ').trim().slice(0, 300)].slice(-12) })
type End = 'ok' | 'stopped' | 'back' | { error: string }

const NEXT = { script: 'cast', cast: 'board', board: 'shoot' } as const
const worked = (t: AgentTurn) => ({ runSince: undefined, ms: (t.ms ?? 0) + (t.runSince ? Date.now() - t.runSince : 0) })
const filmed = (d: FilmDoc) => d.clips.filter((c, i) => c && !clipDue(d, i)).length

// Mensagens com uma etapa em andamento. O segundo clique chega antes de a tela desligar o botão: sem isto, a segunda rodada desistia na
// hora e devolvia a parada, com a primeira ainda filmando.
const busy = new Set<string>()
const once = async (turn: string, fn: () => Promise<unknown>) => {
  if (busy.has(turn)) return
  busy.add(turn)
  try {
    await fn()
  } finally {
    busy.delete(turn)
  }
}

/** Os planos que a pessoa precisa olhar: os que a conferência reprovou e os que ninguém conferiu. '' quando não há nenhum. */
function warned(id: string | undefined, but: number[] = []) {
  const doc = id ? docNow(id) : null
  if (!doc) return ''
  const list = (what: 'bad' | 'unseen') => doc.plan.shots.flatMap((_, i) => (verdictOf(doc, i) === what && !but.includes(i) ? [num(i + 1)] : [])).join(', ')
  const [bad, unseen] = [list('bad'), list('unseen')]
  return [bad && tr('Look at these shots, each has a warning: {0}.', bad), unseen && tr('These shots were not checked: {0}.', unseen)].filter(Boolean).join(' ')
}

/** O que o Cue diz em cada parada. */
function saying(film: FilmTalk) {
  const plan = film.id ? docNow(film.id)?.plan : undefined
  if (film.stage === 'ask') return film.questions[film.answers.length]?.ask ?? ''
  if (film.stage === 'script' && plan)
    return [
      tr('I wrote “{0}”. If you like the story, I draw the characters and the places next.', plan.title),
      film.long ? tr('For now a film has at most {0} seconds.', num(filmRoof(film.kind))) : '',
      film.photo ? tr('The open image is not used in this film.') : '',
    ]
      .filter(Boolean)
      .join(' ')
  if (film.stage === 'cast') return tr('These are the characters and the places. Every shot copies them, so redo any that is not right.')
  if (film.stage === 'board') return `${tr('This is the storyboard. Redo any frame you want, then choose who films it.')} ${warned(film.id)}`.trim()
  if (film.stage === 'done' && plan) return `${tr('“{0}” is ready.', plan.title)} ${warned(film.id)}`.trim()
  return ''
}

/** Espera os vídeos pagos deste filme: chegaram, falharam, ou a pessoa parou de esperar. */
const settled = (id: string) =>
  new Promise<void>(resolve => {
    const waiting = () => !isStopped(id) && !!docNow(id)?.orders?.some(o => !!o)
    if (!waiting()) return resolve()
    const offOrders = watchOrders(id, () => {})
    const off = subscribe(() => {
      if (waiting()) return
      off()
      offOrders()
      resolve()
    })
  })

/** As ações do filme na conversa. deps: a fila e o Histórico, lidos na hora de usar. */
export function filmTalks(patch: Patch, deps: Omit<FilmDeps, 'onError'>) {
  /** Escreve o roteiro (ou o reescreve, com a mudança pedida) e para para a pessoa ler. */
  async function write(turn: string, film: FilmTalk, auto: boolean, change = '') {
    const before = film.id ? await loadFilm(film.id) : null
    patch(turn, { state: 'thinking', film: { ...film, stage: 'script' }, text: '', error: undefined, since: Date.now() })
    try {
      const base = filmIdea(film.request, film.about, film.questions.map((q, i) => ({ ask: q.ask, answer: film.answers[i] ?? '' })))
      const again = change && before ? before.plan : null
      const plan = await window.api.directorPlan({
        idea: again ? changedIdea(base, again, change, film.asked) : base,
        format: film.format,
        seconds: film.seconds,
        studio: film.kind,
        chat: true,
        ...(again?.set && !changesSet(change) ? { set: again.set } : {}),
      })
      const none = () => plan.shots.map(() => null)
      const doc: FilmDoc = { id: before?.id ?? crypto.randomUUID().slice(0, 12), idea: film.request, format: film.format, seconds: film.seconds, plan, sheets: {}, frames: none(), odd: none(), clips: none(), seed: newSeed() }
      putFilm(doc)
      const next: FilmTalk = { ...(again ? noted(film, change) : film), stage: 'script', id: doc.id }
      patch(turn, t => ({ state: 'ready', film: next, text: saying(next), ms: (t.ms ?? 0) + Date.now() - (t.since ?? Date.now()) }))
      if (auto) await make(turn, next, 'cast', true)
    } catch (err) {
      const why = message(err)
      const halted = why.endsWith(tr('Canceled.')) || why.endsWith(tr('Generation canceled.'))
      // A mudança que não deu não leva o roteiro de antes.
      const kept: FilmTalk = { ...film, stage: 'script' }
      patch(turn, { state: before ? 'ready' : halted ? 'stopped' : 'error', film: kept, text: before ? saying(kept) : '', error: halted ? undefined : why })
    }
  }

  /** Uma etapa inteira. 'back': a pessoa não aceitou o preço. */
  async function stage(id: string, what: Making): Promise<End> {
    let error = ''
    const run = filmRunner({ ...deps, onError: text => (error = text) })
    const gone: End = { error: tr('This film was deleted.') }
    const at = () => {
      const d = docNow(id)
      return d && filmStep(d, run.has)
    }
    if (!(await loadFilm(id))) return gone
    if (what !== 'shoot') {
      await (what === 'cast' ? run.makeCast(id) : run.makeFrames(id))
      if (isStopped(id)) return 'stopped'
      const now = at()
      return !now ? gone : (what === 'cast' ? now.cast : now.frames) ? 'ok' : { error: error || tr('This step did not finish.') }
    }
    while (!at()?.clips) {
      const before = docNow(id)
      if (!before) return gone
      await run.makeClips(id)
      if (isStopped(id)) return 'stopped'
      const ordered = docNow(id)?.orders ?? []
      if (ordered.some(o => !!o)) {
        await settled(id)
        if (isStopped(id)) return 'stopped'
        // Pago que não chegou nunca é pedido de novo sozinho.
        const d = docNow(id)
        if (d && ordered.some((o, i) => o && !d.clips[i])) return { error: tr('The paid video did not arrive. Film this shot again.') }
      }
      const d = docNow(id)
      if (!d) return gone
      if (error) return { error }
      if (filmed(d) <= filmed(before)) return 'back'
    }
    // A conferência dos pagos corre à parte: sem esperar, o filme pronto diria que ninguém os conferiu.
    await checked(id)
    if (isStopped(id)) return 'stopped'
    // Já montado (a pessoa montou no Studio): não monta de novo.
    if (at()?.film) return 'ok'
    const film = await run.assemble(id)
    return isStopped(id) ? 'stopped' : film ? 'ok' : { error: error || tr('This step did not finish.') }
  }

  /** Faz uma etapa e para na seguinte; com auto, segue até o filme pronto, e só para antes de filmar um quadro com defeito grave. */
  async function make(turn: string, film: FilmTalk, what: Making, auto: boolean) {
    for (let now: Making = what; ; now = NEXT[now as 'cast' | 'board']) {
      patch(turn, { state: 'running', film: { ...film, stage: now }, text: '', error: undefined, runSince: Date.now() })
      const end = await stage(film.id!, now).catch((err): End => ({ error: message(err) }))
      if (end === 'stopped') return patch(turn, t => ({ state: 'stopped', ...worked(t) }))
      if (typeof end === 'object') return patch(turn, t => ({ state: 'error', error: end.error, ...worked(t) }))
      const next: FilmTalk = { ...film, stage: end === 'back' ? 'board' : now === 'shoot' ? 'done' : now }
      const doc = docNow(film.id!)
      const grave = auto && now === 'board' && doc ? graveShots(doc) : []
      const halt = tr('I stopped before filming. These shots have a serious problem: {0}. Redo the frame, or film them as they are.', grave.map(i => num(i + 1)).join(', '))
      patch(turn, t => ({ state: next.stage === 'done' ? 'done' : 'ready', film: next, text: grave.length ? `${halt} ${warned(film.id, grave)}`.trim() : saying(next), ...worked(t) }))
      if (!auto || grave.length || end === 'back' || now === 'shoot') return
    }
  }

  /**
   * Muda uma peça do filme com palavras (ou a refaz como está, com words vazio), e refaz só o que depende dela: o quadro do plano, o vídeo
   * dele e a montagem, até onde o filme já tinha ido. A versão de antes fica guardada no plano. Mudar uma folha volta à parada do elenco,
   * porque todo quadro sai dela. turn: a mensagem nova do Cue; film: o filme como a conversa o deixou.
   */
  async function change(turn: string, from: FilmTalk, piece: FilmPiece, words: string) {
    let film: FilmTalk = { ...from, changed: true, all: undefined }
    const id = film.id!
    const rest = (text: string, stage = film.stage) => patch(turn, t => ({ state: stage === 'done' ? 'done' : 'ready', film: { ...film, stage }, text, error: undefined, ...worked(t) }))
    // O filme já tinha sido filmado: a mudança vai até ele estar montado de novo.
    const far = film.stage === 'done' || film.stage === 'shoot'
    let said = ''
    const refilmed = async (text: string) => {
      patch(turn, t => ({ state: 'running', film: { ...film, stage: 'shoot' }, text: said, runSince: t.runSince ?? Date.now() }))
      const end = await stage(id, 'shoot').catch((err): End => ({ error: message(err) }))
      if (end === 'stopped') return patch(turn, t => ({ state: 'stopped', ...worked(t) }))
      if (typeof end === 'object') return patch(turn, t => ({ state: 'error', error: end.error, ...worked(t) }))
      if (end === 'back') return rest(saying({ ...film, stage: 'board' }), 'board')
      rest(`${text} ${warned(id)}`.trim(), 'done')
    }
    const before = await loadFilm(id).catch(() => null)
    if (!before) return patch(turn, { state: 'error', error: tr('This film was deleted.') })
    // A mesa também não deixa: o vídeo pago a caminho chegaria a um plano que já é outro, e refazê-lo cobraria de novo.
    if (onTheWay(before)) return rest(tr('Paid videos of this film are on their way. Change it after they arrive.'))
    const { plan } = before
    const who = piece.kind === 'film' ? '' : piece.kind === 'shot' ? tr('shot {0}', num(piece.shot + 1)) : (plan[piece.kind].find(m => m.id === piece.id)?.name ?? '')
    // O vídeo da pessoa é o plano: mudar o texto não mudaria nada na tela.
    if (words && piece.kind === 'shot' && isOwn(before, before.clips[piece.shot])) return rest(tr('This shot is your own video, and no model changes it. To have it made, take the video out of the shot in the Studio.'))
    let to: Awaited<ReturnType<typeof window.api.directorChange>> | null = null
    if (words) {
      try {
        to = await window.api.directorChange({ plan, piece, words })
      } catch (err) {
        const why = message(err)
        const halted = why.endsWith(tr('Canceled.')) || why.endsWith(tr('Generation canceled.'))
        // O filme fica como estava, na parada em que estava.
        return patch(turn, t => ({ state: film.stage === 'done' ? 'done' : 'ready', film, text: halted ? tr('Stopped.') : why, ms: Date.now() - (t.since ?? Date.now()) }))
      }
      if (to.ask) return rest(to.ask)
      if (to.other) return rest(tr('For the whole film I can change the look, the light, the camera, the lens, the time of day and the weather. For anything else, tell me which shot.'))
      said = to.said || (piece.kind === 'film' ? tr('Changing the look of the whole film.') : tr('Changing {0}.', who))
    } else said = tr('Making {0} again.', who)

    if (piece.kind === 'film') {
      const all = to?.film
      if (!all) return rest(said)
      if (Object.keys(before.sheets).length || [...before.frames, ...before.clips].some(Boolean)) return patch(turn, t => ({ state: 'ready', film: { ...film, all }, text: said, error: undefined, ...worked(t) }))
      // Só no papel ainda: nada se perde.
      patchFilm(id, d => refilm(d, all))
      film = noted(film, words)
      return rest(said)
    }
    // O nome da peça vai junto: "mais curto" sozinho não diz de quem.
    if (words) film = noted(film, `${who}: ${words}`)

    if (piece.kind !== 'shot') {
      const uses = (d: FilmDoc, i: number) => d.plan.shots[i].place === piece.id || d.plan.shots[i].cast.includes(piece.id)
      let sheet = true
      patchFilm(id, d => {
        const next = to?.member ? withMember(d, piece.kind, piece.id, to.member) : d
        // Só o jeito de se mover: a folha continua valendo, e nada feito se perde.
        if (to?.member && next.sheets[piece.id] && next.sheets[piece.id] === d.sheets[piece.id]) return (sheet = false), next
        const kept = d.plan.shots.reduce((x, _, i) => (uses(x, i) ? keepVersion(x, i) : x), d)
        return to?.member ? withMember(kept, piece.kind, piece.id, to.member) : kept
      })
      if (film.stage === 'script') return rest(said)
      if (!sheet) return far ? refilmed(said) : rest(said)
      patch(turn, { state: 'running', film: { ...film, stage: 'cast' }, text: said, runSince: Date.now() })
      let error = ''
      const run = filmRunner({ ...deps, onError: text => (error = text) })
      await run.makeCast(id, piece.id)
      if (isStopped(id)) return patch(turn, t => ({ state: 'stopped', ...worked(t) }))
      const done = !!docNow(id)?.sheets[piece.id]
      patch(turn, t => ({ state: done ? 'ready' : 'error', error: done ? error || undefined : error || tr('This step did not finish.'), film: { ...film, stage: 'cast' }, text: `${said} ${film.stage === 'cast' ? '' : tr('Every shot copies this sheet, so the storyboard comes next.')}`.trim(), ...worked(t) }))
      return
    }

    const i = piece.shot
    const drawn = !!before.frames[i] || !!before.clips[i]
    patchFilm(id, d => {
      const kept = keepVersion(d, i)
      if (to?.shot) return editShot(kept, i, to.shot)
      // Refazer o que continua do anterior: o quadro dele sai de novo do vídeo de antes.
      return continues(kept.plan, i) ? { ...kept, frames: kept.frames.map((f, k) => (k === i ? null : f)), clips: kept.clips.map((c, k) => (k === i ? null : c)), film: undefined } : kept
    })
    // Só no papel ainda: mudou o roteiro, e a parada é a mesma.
    if (!drawn && (film.stage === 'script' || film.stage === 'cast')) return rest(said)
    patch(turn, { state: 'running', film: { ...film, stage: far ? 'shoot' : 'board' }, text: said, runSince: Date.now() })
    let error = ''
    const run = filmRunner({ ...deps, onError: text => (error = text) })
    // Mudou só o que a filmagem usa (a fala, os segundos): o quadro continua valendo. O que continua do anterior nasce do vídeo dele.
    if (!continues(docNow(id)?.plan ?? plan, i) && (!words || !docNow(id)?.frames[i])) await run.makeFrames(id, i)
    if (isStopped(id)) return patch(turn, t => ({ state: 'stopped', ...worked(t) }))
    if (error) return patch(turn, t => ({ state: 'error', error, ...worked(t) }))
    if (!far) return rest(`${said} ${tr('Only this shot changed, and the version from before is kept.')} ${warned(id)}`.trim(), 'board')
    return refilmed(`${said} ${tr('Only this shot changed, and the film is together again. The version from before is kept: compare them with the arrows under the shot.')}`)
  }

  /** O sim para mudar o filme inteiro: tudo sai, e o filme volta ao elenco. */
  async function changeAll(turn: AgentTurn, auto: boolean) {
    const { all, ...film } = turn.film!
    const doc = await loadFilm(film.id!).catch(() => null)
    if (!doc) return patch(turn.id, { state: 'error', film, error: tr('This film was deleted.') })
    // O vídeo pago a caminho chegaria a um filme que não o espera mais.
    if (onTheWay(doc)) return patch(turn.id, { error: tr('Paid videos of this film are on their way. Change the whole film after they arrive.') })
    patchFilm(film.id!, d => refilm(d, all!))
    await make(turn.id, film, 'cast', auto)
  }

  return {
    /** O não: o filme fica como está, na parada em que estava. */
    keep(turn: AgentTurn) {
      const { all: _, ...film } = turn.film!
      const now = docNow(film.id!)
      // Com a pergunta aberta, a pessoa pode ter voltado a uma versão que nunca foi filmada.
      if (film.stage === 'done' && now && filmed(now) < now.clips.length) return patch(turn.id, { state: 'stopped', film: { ...film, stage: 'shoot' }, text: tr('With this version, a shot still has to be filmed. Continue films only what is missing.'), error: undefined })
      patch(turn.id, { state: film.stage === 'done' ? 'done' : 'ready', film, text: tr('The film stays as it is.'), error: undefined })
    },
    change: (turn: string, film: FilmTalk, piece: FilmPiece, words: string) => once(turn, () => change(turn, film, piece, words)),
    /**
     * Volta a uma versão de um plano. O filme é montado de novo quando a pessoa pedir: ela pode estar só comparando. A versão que nunca foi
     * filmada, ou o plano seguinte que continuava deste, deixa um plano sem vídeo: a mensagem do filme pronto passa a oferecer Continuar.
     */
    version(turn: AgentTurn, shot: number, n: number) {
      const film = turn.film!
      if (onTheWay(docNow(film.id!))) return patch(turn.id, { error: tr('Paid videos of this film are on their way. Change it after they arrive.') })
      patchFilm(film.id!, d => pickVersion(d, shot, n))
      const now = docNow(film.id!)
      const whole = !!now && filmed(now) === now.clips.length
      if (turn.state === 'done' && !whole) patch(turn.id, { state: 'stopped', film: { ...film, stage: 'shoot' }, text: tr('With this version, a shot still has to be filmed. Continue films only what is missing.') })
      else if (turn.state === 'stopped' && film.stage === 'shoot' && whole) patch(turn.id, { state: 'done', film: { ...film, stage: 'done' }, text: saying({ ...film, stage: 'done' }) })
    },
    /** Monta de novo, sem mensagem na conversa: os planos já estão prontos. onError: a tela mostra. */
    assemble: (id: string, onError: (text: string) => void) => once(`film:${id}`, () => filmRunner({ ...deps, onError }).assemble(id)),
    /** O pedido é um filme: pergunta o que falta, ou já escreve. */
    async begin(turn: string, start: Extract<FilmStart, { film: true }>, request: string, photo: boolean, auto: boolean) {
      const { film: _, ...rest } = start
      const talk: FilmTalk = { ...rest, request, photo, questions: auto ? [] : start.questions, answers: [], stage: 'ask' }
      if (!talk.questions.length) return write(turn, talk, auto)
      patch(turn, t => ({ state: 'ready', film: talk, text: saying(talk), ms: Date.now() - (t.since ?? Date.now()) }))
    },
    /** A resposta de uma pergunta ('' deixa com o Cue); depois da última, o roteiro. */
    async answer(turn: string, film: FilmTalk, words: string, auto: boolean) {
      const next: FilmTalk = { ...film, answers: [...film.answers, words.replace(/\s+/g, ' ').trim().slice(0, 200)] }
      if (next.answers.length >= next.questions.length) return once(turn, () => write(turn, next, auto))
      patch(turn, { film: next, text: saying(next) })
    },
    rewrite: (turn: string, film: FilmTalk, change: string) => once(turn, () => write(turn, film, false, change)),
    /** O sim da pessoa na parada, ou continuar o que parou ou falhou. */
    async proceed(turn: AgentTurn, auto: boolean) {
      const film = turn.film!
      if (film.all) return once(turn.id, () => changeAll(turn, auto))
      if (film.stage === 'ask' || film.stage === 'done') return
      if (!film.id) return once(turn.id, () => write(turn.id, film, auto))
      const again = turn.state !== 'ready' && film.stage !== 'script'
      const what = again || film.stage === 'shoot' ? (film.stage as Making) : NEXT[film.stage]
      return once(turn.id, async () => {
        // O filme pode ter mudado no Studio desde a parada (outro visual tira as folhas e os quadros): vale o que ele tem agora.
        const doc = await loadFilm(film.id!).catch(() => null)
        const { has } = filmRunner({ ...deps, onError: () => {} })
        await make(turn.id, film, doc ? stageFor(doc, what, has) : what, auto)
      })
    },
    /** Refaz uma folha (o id dela) ou o primeiro quadro de um plano (o número dele), e volta à mesma parada. */
    redo: (turn: string, film: FilmTalk, which: string | number) => once(turn, async () => {
      if (onTheWay(await loadFilm(film.id!).catch(() => null))) return patch(turn, { error: tr('Paid videos of this film are on their way. Change it after they arrive.') })
      let error = ''
      const run = filmRunner({ ...deps, onError: text => (error = text) })
      patch(turn, { state: 'running', error: undefined, runSince: Date.now() })
      if (typeof which === 'string') await run.makeCast(film.id!, which)
      else await run.makeFrames(film.id!, which)
      patch(turn, t => ({ state: 'ready', error: error || undefined, text: saying(film), ...worked(t) }))
    }),
  }
}

/** Há vídeo pago deste filme a caminho? */
export const onTheWay = (doc: FilmDoc | null | undefined) => !!doc?.orders?.some(o => !!o)

const picture = (file: string) => `frames://output/${encodeURIComponent(file)}`

interface CardProps {
  turn: AgentTurn
  film: FilmTalk
  last: boolean
  /** O Cue está ocupado com outra coisa. */
  blocked: boolean
  now: number
  history: Entry[]
  klein: EditInfo | null
  crew: CloudModel[] | null
  onAnswer: (words: string) => void
  onProceed: () => void
  onKeep: () => void
  onRedo: (which: string | number) => void
  onChangeScript: () => void
  onStop: () => void
  onStudio: (doc: FilmDoc) => void
  onDownloadKlein: () => void
  onCloud: () => void
  onError: (text: string) => void
  /** O quadro ao lado já mostra o elenco, os planos e o filme: aqui fica só a conversa. */
  onBoard: boolean
}

export function FilmCard({ turn, film, last, blocked, now, history, klein, crew, onAnswer, onProceed, onKeep, onRedo, onChangeScript, onStop, onStudio, onDownloadKlein, onCloud, onError, onBoard }: CardProps) {
  const doc = useSyncExternalStore(subscribe, () => (film.id ? docNow(film.id) : null))
  // A conversa de outro dia: o filme vem do disco. false: a pessoa o apagou no Studio.
  const [there, setThere] = useState(true)
  const [waits, setWaits] = useState<Waits>({})
  useEffect(() => {
    if (film.id) void loadFilm(film.id).then(d => setThere(!!d), () => setThere(false))
  }, [film.id])
  const known = useMemo(() => new Set(history.map(e => e.file)), [history])
  const has = (f: string | null | undefined) => !!f && known.has(f)
  const { state } = turn
  const all = state === 'ready' && !!film.all
  // O que sai do filme com a mudança dele inteiro: o de agora e o das versões guardadas, cada arquivo uma vez.
  const kept = all && doc ? doc.plan.shots.flatMap((_, i) => versionsOf(doc, i)) : []
  const files = (now: (string | null)[] | undefined, before: (string | null | undefined)[]) => [...new Set([...(now ?? []), ...before].filter(Boolean))]
  const frames = files(doc?.frames, kept.map(v => v.frame))
  const clips = files(doc?.clips, kept.map(v => v.clip))
  const paid = clips.filter(c => history.some(e => e.file === c && e.tool === 'cloud')).length
  // Um vídeo pago a caminho segura toda mudança, também a de um filme pronto pedido na mesa: aqui o filme fica sabendo quando ele chega.
  const coming = onTheWay(doc)
  useEffect(() => (coming && film.id ? watchOrders(film.id, setWaits) : undefined), [coming, film.id])
  const waiting = state === 'ready' && !all
  const running = state === 'running'
  const asking = film.stage === 'ask' && waiting ? film.questions[film.answers.length] : undefined
  const answered = film.changed ? [] : film.questions.slice(0, film.answers.length)
  const plan = doc?.plan
  const members = plan ? [...plan.cast, ...plan.places] : []
  const total = doc ? filmLength(doc) : film.seconds
  const showBoard = !onBoard && (film.stage === 'board' || film.stage === 'shoot')
  const showCast = !onBoard && (film.stage === 'cast' || showBoard)
  const unfilmed = plan ? plan.shots.flatMap((s, i) => ((!has(doc.clips[i]) || clipDue(doc, i)) && !filmsHere(plan, s) ? [i] : [])) : []
  const by = unfilmed.length && unfilmed.every(i => plan!.shots[i].by === plan!.shots[unfilmed[0]].by) ? (plan!.shots[unfilmed[0]].by ?? null) : null

  /** O que está sendo feito, contado no que já ficou pronto. */
  const doing = () => {
    if (!doc || !plan) return tr('Thinking…')
    if (doc.orders?.some(o => !!o)) return keepOpen(doc.orders, waits) ?? tr('Waiting for the paid videos. You can close FramesUI: they come when you open it again.')
    if (film.stage === 'cast') return tr('Drawing the characters and the places: {0} of {1}', num(members.filter(m => has(doc.sheets[m.id])).length), num(members.length))
    if (film.stage === 'board') return tr('Drawing and checking the storyboard: {0} of {1}', num(plan.shots.filter((_, i) => continues(plan, i) || (has(doc.frames[i]) && !frameDue(doc, i))).length), num(plan.shots.length))
    if (doc.clips.every((c, i) => has(c) && !clipDue(doc, i))) return tr('Putting the film together')
    return tr('Filming the shots: {0} of {1}', num(doc.clips.filter((c, i) => has(c) && !clipDue(doc, i)).length), num(plan.shots.length))
  }

  return (
    <div className="agent-film" data-stage={film.stage} data-format={film.format}>
      {answered.length > 0 && (
        <dl className="agent-film-answers">
          {answered.map((q, i) => (
            <div key={q.ask}>
              <dt>{q.ask}</dt>
              <dd>{film.answers[i] || tr('Surprise me')}</dd>
            </div>
          ))}
        </dl>
      )}
      {asking && (
        <div className="agent-film-options" role="group" aria-label={asking.ask}>
          {asking.options.map((o, i) => (
            <button key={o} type="button" onClick={() => onAnswer(o)} disabled={blocked || !last}>
              <i aria-hidden="true">{num(i + 1)}</i>
              {o}
            </button>
          ))}
          <button type="button" data-any="" onClick={() => onAnswer('')} disabled={blocked || !last}>
            <i aria-hidden="true">
              <SparkleIcon size={13} weight="fill" />
            </i>
            {tr('Surprise me')}
          </button>
          <small>{tr('Or write your own answer below.')}</small>
        </div>
      )}
      {film.id && !there && <p className="agent-note">{tr('This film was deleted.')}</p>}
      {doc && plan && (
        <>
          {/* Com o quadro, o roteiro já está nele, plano a plano. */}
          {!onBoard && <details key={film.stage === 'script' ? 'open' : 'folded'} className="agent-film-script" open={film.stage === 'script'}>
            <summary>
              <b>{plan.title}</b>
              <small>{[tr(STUDIOS.find(s => s.key === film.kind)!.name), film.format === '9:16' ? tr('Vertical 9:16') : tr('Horizontal 16:9'), trn(plan.shots.length, '{0} shot', '{0} shots'), secs(total)].join(' · ')}</small>
            </summary>
            <p>{plan.logline}</p>
            <ol>
              {plan.shots.map((s, i) => (
                <li key={i}>
                  <span>{s.beat || s.action}</span>
                  {s.line && <q>{s.line.text}</q>}
                  {!!s.needs?.length && <small>{needsLine(s.needs, plan.cast)}</small>}
                  <small>{[tr(SIZE_NAMES[s.size]), tr('{0} s', num(s.seconds))].join(' · ')}</small>
                </li>
              ))}
            </ol>
          </details>}
          {showCast && (
            <ul className="agent-film-cast" aria-label={tr('Cast and places')}>
              {members.map(m => (
                <li key={m.id} data-ready={has(doc.sheets[m.id]) || undefined}>
                  <span className="agent-film-pic">{has(doc.sheets[m.id]) && <img src={picture(doc.sheets[m.id])} alt={m.name} loading="lazy" />}</span>
                  <span className="agent-film-name">{m.name}</span>
                  {waiting && film.stage === 'cast' && (
                    <button type="button" className="agent-film-redo" onClick={() => onRedo(m.id)} disabled={blocked} aria-label={tr('Redo {0}', m.name)} title={tr('Redo {0}', m.name)}>
                      <ArrowClockwiseIcon size={15} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {showBoard && (
            <ol className="agent-film-board" aria-label={tr('Shots')}>
              {plan.shots.map((s, i) => (
                <li key={i} data-ready={has(doc.clips[i]) || has(doc.frames[i]) || undefined} data-clip={has(doc.clips[i]) || undefined}>
                  <span className="agent-film-pic">
                    {has(doc.clips[i]) ? (
                      <video src={picture(doc.clips[i]!)} poster={has(doc.frames[i]) ? picture(doc.frames[i]!) : undefined} controls playsInline preload="metadata" aria-label={tr('Shot {0}', num(i + 1))} />
                    ) : has(doc.frames[i]) ? (
                      <img src={picture(doc.frames[i]!)} alt={tr('Shot {0}', num(i + 1))} loading="lazy" />
                    ) : (
                      continues(plan, i) && <small>{tr('Starts where shot {0} ends', num(i))}</small>
                    )}
                  </span>
                  <span className="agent-film-name">
                    <b>{num(i + 1)}</b> {s.line ? `“${s.line.text}”` : s.beat || s.action}
                  </span>
                  {doc.odd[i] && (
                    <small className="agent-film-odd">
                      <WarningIcon size={13} weight="fill" aria-hidden="true" />
                      {tr('Check this shot: {0}', doc.odd[i]!)}
                    </small>
                  )}
                  {waiting && film.stage === 'board' && !continues(plan, i) && (
                    <button type="button" className="agent-film-redo" onClick={() => onRedo(i)} disabled={blocked} aria-label={tr('Redo the frame of shot {0}', num(i + 1))} title={tr('Redo the frame of shot {0}', num(i + 1))}>
                      <ArrowClockwiseIcon size={15} />
                    </button>
                  )}
                </li>
              ))}
            </ol>
          )}
          {!onBoard && film.stage === 'done' && has(doc.film) && <video className="agent-film-final" src={picture(doc.film!)} controls playsInline preload="metadata" aria-label={plan.title} />}
        </>
      )}
      {/* Dito pelo app, e não pelo modelo: a frase dele pode não contar tudo o que ele mudou. */}
      {all && doc && (
        <p className="agent-note" data-changes="">
          {tr('What changes: {0}', [...(film.all!.look ? [tr('Look')] : []), ...(film.all!.set ? setChanges(doc.plan.set, film.all!.set) : []), ...doc.plan.places.filter(p => film.all!.places?.[p.id]).map(p => `${tr('Place')}: ${p.name}`)].join(' · '))}
        </p>
      )}
      {all && doc && (
        <p className="agent-note">
          {tr('The whole film is made again. What leaves it, with the versions kept of each shot: frames {0}, videos {1}. The files stay in the History.', num(frames.length), num(clips.length))}
          {paid > 0 && <> {tr('Paid videos among them: {0}. Filming those again costs again.', num(paid))}</>}
        </p>
      )}
      {waiting && film.stage === 'script' && !!klein?.missing && (
        <p className="studio-klein">
          {tr('The Director uses FLUX.2 Klein for the cast and the storyboard: {0} to download the first time.', `${num(Math.round(klein.toGet / 1e8) / 10)} GB`)}
          <button type="button" className="btn small" onClick={onDownloadKlein}>
            {tr('Download')}
          </button>
        </p>
      )}
      {waiting && film.stage === 'board' && doc && plan && (
        <div className="agent-film-crew">
          <CrewChip
            all
            value={by}
            crew={crew}
            shots={unfilmed.map(i => plan.shots[i])}
            doc={doc}
            onPick={to => patchFilm(doc.id, d => unfilmed.reduce((x, i) => (x.plan.shots[i].by === (to ?? undefined) ? x : editKept(x, i, { by: to ?? undefined })), d))}
            onConnect={onCloud}
            disabled={blocked}
          />
          {!by && <StudioNeeds studio={film.kind} onError={onError} />}
        </div>
      )}
      {running && (
        <p className="agent-status" role="status">
          <span className="shimmer">{doing()}</span>
          {turn.runSince && <small>{spent(Math.max(0, now - turn.runSince))}</small>}
        </p>
      )}
      <div className="agent-actions">
        {running && (
          <button type="button" className="btn small" onClick={onStop}>
            <StopIcon size={13} weight="fill" />
            {tr('Stop')}
          </button>
        )}
        {all && doc && (
          <>
            <button type="button" className="btn primary" data-go="all" onClick={onProceed} disabled={blocked || !!klein?.missing}>
              <CheckIcon size={15} weight="bold" />
              {tr('Change the whole film')}
              {last && <kbd>{tr('Ctrl+Enter')}</kbd>}
            </button>
            <button type="button" className="btn small" data-keep="" onClick={onKeep} disabled={blocked}>
              {tr('Keep it as it is')}
            </button>
          </>
        )}
        {waiting && doc && film.stage !== 'ask' && (
          <button type="button" className="btn primary" data-go={film.stage} onClick={onProceed} disabled={blocked || !!klein?.missing}>
            {film.stage === 'board' ? <FilmSlateIcon size={15} weight="fill" /> : <CheckIcon size={15} weight="bold" />}
            {film.stage === 'script' ? tr('Make the cast') : film.stage === 'cast' ? tr('Make the storyboard') : tr('Film the shots')}
            {last && <kbd>{tr('Ctrl+Enter')}</kbd>}
          </button>
        )}
        {waiting && doc && film.stage === 'script' && (
          <button type="button" className="btn small" data-change-script="" onClick={onChangeScript} disabled={blocked}>
            <PencilSimpleIcon size={14} />
            {tr('Change the script')}
          </button>
        )}
        {(state === 'stopped' || state === 'error') && film.stage !== 'done' && there && (
          <button type="button" className="btn small" data-go="again" onClick={onProceed} disabled={blocked}>
            <ArrowClockwiseIcon size={14} />
            {state === 'error' ? tr('Try again') : tr('Continue')}
          </button>
        )}
        {doc && !running && state !== 'thinking' && (last || !onBoard) && (
          <button type="button" className="btn small" data-studio-open="" onClick={() => onStudio(doc)}>
            <FilmSlateIcon size={14} />
            {tr('Open in the Studio')}
          </button>
        )}
      </div>
      {state === 'ready' && turn.error && (
        <p className="agent-error" role="alert">
          {turn.error}
        </p>
      )}
    </div>
  )
}

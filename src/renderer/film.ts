// A condução de um filme do Studio, fora de qualquer tela: elenco, storyboard, vídeos e montagem. A mesa (Director.tsx) e a conversa com
// o Cue (AgentFilm.tsx) chamam as mesmas funções sobre o mesmo documento, então um filme começado num lugar continua no outro.
import { msg, num, tr } from '../i18n.mjs'
import { CAMERA_DOWNLOAD } from '../engine/camera.mjs'
import { BEST_TAKES, bestTake, clipDue, continues, endKey, endOf, filmsHere, frameDue, frameOdd, frameWaits, keepNext, keepVersion, pickVersion, settleOrders, shotCost, shotPictures, strayedBefore, TAKE_TRIES, takesOf, verdictOf, filmSize, withEnd, withOwn, withSheet, withTake, withUnseen } from '../engine/director.mjs'
import { overCap } from '../engine/cloudprice.mjs'
import { hasMontage } from '../engine/montage.mjs'
import { studioKind } from '../engine/studios.mjs'
import { isCovered, isOwn } from '../engine/own.mjs'
import { trimOf } from '../engine/trim.mjs'
import { captionLayers } from './captions'
import { clean, usd } from './cloudkit'
import { confirmDelete } from './Confirm'
import { asPng } from './photo'
import { inputSrc } from './Gallery'
import { newRun, type Run } from './queue'
import type { CaptionLayer, CloudModel, Entry, FilmDoc, StudioKind } from './frames.d.ts'
import { message } from './message'
import { saveDoc } from './saving'

export const newSeed = () => Math.floor(Math.random() * 2 ** 31)

// O filme aberto (e o studio escolhido) fica fora do componente: cada etapa leva minutos, e sair da página no meio não pode perder o
// que chega.
export type Work = { doc: FilmDoc | null; studio: StudioKind | null; making: Set<string>; dirty: boolean }
let work: Work = { doc: null, studio: null, making: new Set(), dirty: false }
const listeners = new Set<() => void>()
export const setWork = (fn: (w: Work) => Work) => {
  const next = fn(work)
  if (next === work) return
  work = next
  listeners.forEach(l => l())
}
export const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
// Filmes fechados enquanto alguma etapa deles roda: o resultado que chega entra no filme e vai para o disco, e abrir de novo mostra.
export const shelf = new Map<string, FilmDoc>()
/** Muda um filme: o aberto na tela, ou o fechado com trabalho em andamento (gravado na hora). */
export const patch = (id: string, fn: (d: FilmDoc) => FilmDoc) => {
  if (work.doc?.id === id) return setWork(w => ({ ...w, doc: fn(w.doc!), dirty: true }))
  const d = shelf.get(id)
  if (!d) return
  const next = fn(d)
  shelf.set(id, next)
  // Quem mostra um filme fechado (a conversa com o Cue) também precisa saber.
  listeners.forEach(l => l())
  void saveDoc(id, () => window.api.filmSave({ doc: docNow(id) ?? next }))
}
/** Do Início direto para a página de um studio; o filme que estava aberto fica na prateleira. */
export const enterStudio = (studio: StudioKind) => {
  if (work.doc) shelf.set(work.doc.id, work.doc)
  setWork(w => ({ ...w, doc: null, studio, dirty: false }))
}
export const docNow = (id: string) => (work.doc?.id === id ? work.doc : (shelf.get(id) ?? null))
export const workNow = () => work
/** Guarda um filme novo sem abrir a mesa (o Cue escreveu o roteiro na conversa). */
export function putFilm(doc: FilmDoc) {
  // Reescrito na conversa com ele aberto na mesa: os dois lados mostram o novo.
  if (work.doc?.id !== doc.id) shelf.set(doc.id, doc)
  patch(doc.id, () => doc)
}
/** Traz do disco um filme de outra abertura do app; null: a pessoa apagou. */
export async function loadFilm(id: string) {
  const have = docNow(id)
  if (have) return have
  const found = (await window.api.films()).find(d => d.id === id) ?? null
  if (found && !docNow(id)) {
    shelf.set(id, found)
    listeners.forEach(l => l())
  }
  return docNow(id)
}
/** Abre um filme na mesa do Studio; o que estava aberto fica na prateleira. */
export function openFilm(doc: FilmDoc) {
  if (work.doc) shelf.set(work.doc.id, work.doc)
  setWork(w => ({ ...w, doc: shelf.get(doc.id) ?? doc, studio: doc.plan.studio ?? 'cinema', dirty: false }))
}
/** O que está sendo feito, por filme: `<filme>:frame2`, `<filme>:clips`... */
export const mk = (id: string, key: string) => `${id}:${key}`
/** O que a conferência acha errado no desenho. */
const FLAW_TEXT = {
  people: msg('someone who is not in this shot'),
  hand: msg('an extra hand or arm'),
  weapon: msg('one weapon too many'),
  loose: msg('a weapon nobody is holding'),
}
export const setAt = <T,>(list: T[], i: number, v: T) => list.map((x, k) => (k === i ? v : x))
export const setMaking = (keys: string[], on: boolean) => setWork(w => ({ ...w, making: on ? new Set([...w.making, ...keys]) : new Set([...w.making].filter(k => !keys.includes(k))) }))
let saveTimer: ReturnType<typeof setTimeout> | undefined
subscribe(() => {
  if (!work.doc || !work.dirty) return
  clearTimeout(saveTimer)
  const doc = work.doc
  // Grava o filme como ele está quando o timer dispara, não como estava 500 ms antes: fechado com uma etapa rodando, o resultado
  // que chegou nesse meio tempo já foi para o disco (patch) e a cópia velha o apagava.
  saveTimer = setTimeout(() => void saveDoc(doc.id, () => window.api.filmSave({ doc: docNow(doc.id) ?? doc })), 500)
})

/** Vezes que o desenho do fim é tentado: ele não aparece parado no filme, então basta menos que o primeiro quadro. */
const END_TRIES = 3

// O que acabou de sair e ainda não chegou ao Histórico da tela: a etapa seguinte já conta com ele.
const fresh = new Set<string>()
/** Um plano pago ou um vídeo da pessoa já vem com som: sem a pessoa escolher outro, é o dele que fica. */
export const heardShots = (doc: FilmDoc, history: Entry[]) => doc.clips.some(c => !!c && history.some(e => e.file === c && (e.tool === 'cloud' || e.tool === 'photo')))

/** O arquivo ainda existe para o filme. */
const isKnown = (file: string | null | undefined, history: Entry[]) => {
  if (!file) return false
  if (!history.some(e => e.file === file)) return fresh.has(file)
  fresh.delete(file)
  return true
}

export { filmStep } from '../engine/director.mjs'

// Filmes que a pessoa mandou parar, e os pedidos de cada um que estão na fila.
const stops = new Set<string>()
const filmRuns = new Map<string, Set<string>>()
export const stopFilm = (id: string) => {
  stops.add(id)
  for (const run of filmRuns.get(id) ?? []) void window.api.cancel(run)
  // Quem espera um vídeo pago para de esperar; ele chega ao filme do mesmo jeito.
  listeners.forEach(l => l())
}
export const isStopped = (id: string) => stops.has(id)

export type Waits = Record<string, { state: string; pct?: number | null; paused?: string | null; sending?: boolean; loose?: boolean }>
/** Por que ainda não dá para fechar o app com estes pedidos pagos a caminho. null: pode, todos foram aceitos e estão no disco. */
export const keepOpen = (orders: (string | null)[], waits: Waits) => {
  const asked = orders.flatMap(o => (o ? [waits[o]] : []))
  return asked.some(w => w?.loose) ? tr('Accepted, but it could not be saved on this computer yet: keep FramesUI open.') : asked.some(w => !w || w.sending) ? tr('Sending the request: keep FramesUI open until it is accepted.') : null
}
const checks = new Map<string, Promise<void>>()
/** Os vídeos pagos que chegaram já foram conferidos: quem conta o resultado espera por isto. */
export const checked = (id: string) => checks.get(id) ?? Promise.resolve()
/**
 * Planos pedidos a um modelo pago: o vídeo pode chegar com o filme fechado ou depois de o app reabrir. Quem sabe é o processo principal;
 * pergunta agora e a cada notícia da nuvem, até a função devolvida ser chamada.
 */
export function watchOrders(id: string, onWaits: (w: Waits) => void) {
  let live = true
  const ask = () => {
    const waiting = docNow(id)?.orders?.filter(o => !!o) as string[] | undefined
    if (!waiting?.length) return
    void window.api.directorOrders(waiting).then(
      found => {
        const d = docNow(id)
        if (!live || !d?.orders) return
        const came = d.orders.flatMap((o, i) => (o && found[o]?.state === 'ready' ? [{ i, file: found[o].file! }] : []))
        for (const c of came) fresh.add(c.file)
        if (came.length || d.orders.some(o => o && found[o]?.state === 'lost')) patch(id, x => came.reduce((y, c) => withUnseen(y, c.file, true), settleOrders(x, found, tr('The paid video did not arrive. Film this shot again.'))))
        onWaits(found)
        // Conferido como os do PC, mas nunca refeito sozinho: refazer custa dinheiro.
        const looks = came.map(({ i, file }) =>
          window.api.directorCheck({ plan: d.plan, shot: i, clip: file, sheets: d.sheets }).then(
            check => {
              if (check && !check.unsure) patch(id, x => withUnseen(x, file, false))
              if (check?.ok === false) patch(id, x => (x.clips[i] === file ? { ...x, odd: setAt(x.odd, i, check.gone ? tr('The person leaves the picture before the end') : tr('The video leaves the place: {0}', check.why)), strayed: setAt(x.strayed ?? x.clips.map(() => null), i, file) } : x))
            },
            () => {},
          ),
        )
        if (looks.length) checks.set(id, Promise.all([checked(id), ...looks]).then(() => {}))
      },
      () => {},
    )
  }
  ask()
  const off = window.api.onCloud(ask)
  return () => {
    live = false
    off()
  }
}

/** O que a condução pede à tela que a chamou. history e crew são lidos na hora de usar: uma etapa leva minutos. */
export interface FilmDeps {
  history: () => Entry[]
  crew: () => CloudModel[] | null
  enqueue: (run: Run) => void
  leave: (id: string) => void
  onResults: (entries: Entry[]) => void
  /** '' limpa o erro de antes. */
  onError: (text: string) => void
}

/** Uma foto ou um vídeo da pessoa para um plano (OwnMedia.tsx); at: que lado fica; from: onde o vídeo começa. */
export type OwnPick = { file: File; video: boolean; at: number; from: number; consent: boolean }

/** As etapas de um filme, para quem o conduz. */
export function filmRunner(deps: FilmDeps) {
  const has = (file: string | null | undefined) => isKnown(file, deps.history())

  /** Um pedido na fila, com o rótulo que a fila mostra. */
  async function queued<T extends Entry>(film: string, view: Run['view'], label: string, call: (run: string) => Promise<T>) {
    if (stops.has(film)) return null
    const run = crypto.randomUUID()
    const mine = filmRuns.get(film) ?? new Set<string>()
    filmRuns.set(film, mine.add(run))
    deps.enqueue(newRun(run, view, label))
    try {
      const e = await call(run)
      fresh.add(e.file)
      deps.onResults([e])
      return e
    } catch (err) {
      // Parado pela pessoa: não é um erro.
      if (!stops.has(film)) deps.onError(message(err))
      return null
    } finally {
      mine.delete(run)
      deps.leave(run)
    }
  }

  /** Folha do personagem ou imagem do lugar. */
  async function makeSheet(d: FilmDoc, id: string, seed: number) {
    setMaking([mk(d.id, id)], true)
    const name = [...d.plan.cast, ...d.plan.places].find(m => m.id === id)?.name ?? id
    const e = await queued(d.id, 'image', tr('Director: {0}', name), run => window.api.directorStill(run, { film: d.id, plan: d.plan, format: d.format, id, seed }))
    if (e) patch(d.id, x => withSheet(x, id, e.file))
    setMaking([mk(d.id, id)], false)
  }
  async function makeCast(id: string, only?: string) {
    stops.delete(id)
    const d = docNow(id)
    if (!d) return
    deps.onError('')
    const ids = only ? [only] : [...d.plan.cast, ...d.plan.places].map(m => m.id).filter(id => !(d.sheets[id] && has(d.sheets[id])))
    await Promise.all(ids.map((id, k) => makeSheet(d, id, only ? newSeed() : d.seed + k)))
  }

  /** O aviso de um quadro reprovado, no idioma da pessoa. */
  const oddText = (check: NonNullable<Awaited<ReturnType<typeof window.api.directorCheck>>>) =>
    [
      check.place
        ? tr('Not in the place: {0}', check.why)
        : check.sense
          ? tr('Missing in the picture: {0}', check.why)
          : check.product
            ? tr('Not the product in the photo: {0}', check.why)
            : check.why || (check.flaws.length ? '' : tr('Does not match the cast')),
      ...check.flaws.map(f => tr(FLAW_TEXT[f])),
    ]
      .filter(Boolean)
      .join('; ')

  /**
   * Pergunta o que cada plano precisa mostrar (sense.mjs) e como é o objeto que volta (things.mjs), só quando ainda não há resposta. Sem ela, o quadro é
   * desenhado do mesmo jeito.
   */
  async function withSense(d: FilmDoc, list: number[]): Promise<FilmDoc> {
    // Com quadros já desenhados, um objeto descrito só agora seria diferente do que está neles.
    const thing = d.plan.thing === undefined && d.frames.some(Boolean) ? null : d.plan.thing
    if (thing !== undefined && list.every(i => d.plan.shots[i].needs)) return d
    const got = await window.api.directorSense({ plan: { ...d.plan, thing } }).catch(() => null)
    if (!got) return d
    // Só entra no plano que ainda é o que foi perguntado.
    const give = (x: FilmDoc) => ({ ...x, plan: { ...x.plan, ...(x.plan.thing === undefined && got.thing !== undefined ? { thing: got.thing } : {}), shots: x.plan.shots.map((s, i) => (got.needs && !s.needs && s.action === d.plan.shots[i]?.action ? { ...s, needs: got.needs[i] ?? [] } : s)) } })
    patch(d.id, give)
    return give(d)
  }

  /**
   * O primeiro quadro dos planos pedidos: cada um é desenhado e conferido, e o que não passa é desenhado de novo, até TAKE_TRIES vezes.
   * Se nenhum passa, fica o que errou menos, com o aviso. Desenhar todos antes de conferir poupa a troca de modelos na placa.
   */
  async function drawFrames(before: FilmDoc, list: number[], seedFor: (i: number) => number): Promise<void> {
    const d = await withSense(before, list)
    if (stops.has(d.id)) return
    const best = new Map<number, { file: string; odd: string; grave: boolean; faults: number }>()
    let todo = list
    for (let round = 0; round < TAKE_TRIES && todo.length; round++) {
      const keys = todo.map(i => mk(d.id, `frame${i}`))
      setMaking(keys, true)
      try {
        const made = await Promise.all(
          todo.map(async i => {
            const e = await queued(d.id, 'image', tr('Director: shot {0}', num(i + 1)), run => window.api.directorStill(run, { film: d.id, plan: d.plan, format: d.format, shot: i, sheets: d.sheets, ...(d.product ? { product: d.product } : {}), seed: round ? newSeed() : seedFor(i) }))
            if (e) patch(d.id, x => withUnseen(withTake(x, i, { file: e.file, odd: null }), e.file, true))
            return { i, file: e?.file }
          }),
        )
        const again = await Promise.all(
          made.map(async ({ i, file }) => {
            if (!file || stops.has(d.id) || docNow(d.id)?.frames[i] !== file) return null
            const check = await window.api.directorCheck({ plan: d.plan, shot: i, frame: file, sheets: d.sheets, ...(d.product ? { product: d.product } : {}) })
            if (check && !check.unsure) patch(d.id, x => withUnseen(x, file, false))
            if (check?.ok !== false) {
              best.delete(i)
              return null
            }
            const [odd, { grave }] = [oddText(check), check]
            patch(d.id, x => (x.frames[i] === file ? withTake(x, i, { file, odd, grave }) : x))
            const was = best.get(i)
            // Entre dois reprovados, vale antes o que não tem defeito grave.
            if (!was || (was.grave && !grave) || (was.grave === grave && check.faults < was.faults)) best.set(i, { file, odd, grave, faults: check.faults })
            return i
          }),
        )
        todo = again.filter(i => i !== null)
      } catch (err) {
        deps.onError(message(err))
        todo = []
      } finally {
        setMaking(keys, false)
      }
    }
    for (const [i, { file, odd, grave }] of best) patch(d.id, x => (takesOf(x, i).some(t => t.file === file) ? withTake(x, i, { file, odd, grave }) : x))
  }
  /**
   * O desenho de como cada plano do Anime termina: a câmera boa filma até ele, e a roupa e a pose não se perdem no meio. Só onde ela está
   * no PC. Conferido como o quadro; se nenhum passa, fica o que não tem erro de desenho, e sem nenhum o plano é filmado sem ele.
   */
  async function makeEnds(id: string, list: number[], redo = false) {
    const d = docNow(id)
    if (!d || d.plan.studio !== 'anime') return
    const wants = list.filter(i => {
      const was = endOf(d, i)
      return !isOwn(d, d.clips[i]) && endKey(d, i) && !d.plan.shots[i].by && (redo || !was || (was.file && !has(was.file)))
    })
    if (!wants.length) return
    const needs = await window.api.directorNeeds({ studio: 'anime' }).catch(() => null)
    if (needs?.template !== CAMERA_DOWNLOAD || needs.missing) return
    const keys = wants.map(i => mk(id, `end${i}`))
    setMaking(keys, true)
    try {
      const spare = new Map<number, { file: string; faults: number }>()
      let todo = wants
      for (let round = 0; round < END_TRIES && todo.length; round++) {
        const made = await Promise.all(
          todo.map(async i => {
            const e = await queued(d.id, 'image', tr('Director: end of shot {0}', num(i + 1)), run => window.api.directorStill(run, { film: id, plan: d.plan, format: d.format, shot: i, end: true, sheets: d.sheets, seed: round || redo ? newSeed() : d.seed + 300 + i }))
            return { i, file: e?.file }
          }),
        )
        const again = await Promise.all(
          made.map(async ({ i, file }) => {
            // Cancelado ou com erro: fica para a próxima rodada, sem marcar que nenhum serviu.
            if (!file) return spare.delete(i), null
            const check = await window.api.directorCheck({ plan: d.plan, shot: i, frame: file, end: true, sheets: d.sheets })
            if (check?.ok !== false) {
              spare.delete(i)
              patch(id, x => withEnd(x, i, file))
              return null
            }
            const was = spare.get(i)
            if (!check.flaws.length && (!was || check.faults < was.faults)) spare.set(i, { file, faults: check.faults })
            return i
          }),
        )
        todo = again.filter(i => i !== null)
      }
      for (const i of todo) patch(id, x => withEnd(x, i, spare.get(i)?.file ?? null))
    } catch (err) {
      deps.onError(message(err))
    } finally {
      setMaking(keys, false)
    }
  }
  /** Refazer um plano já filmado guarda o que havia, nele e nos que continuam dele, para comparar e voltar. */
  const keep = (id: string, list: number[]) => patch(id, x => list.reduce((y, i) => (y.clips[i] ? keepVersion(y, i) : keepNext(y, i)), x))
  async function makeFrames(id: string, only?: number) {
    stops.delete(id)
    const d = docNow(id)
    if (!d) return
    deps.onError('')
    const list = d.plan.shots.map((_, i) => i).filter(i => (only === undefined ? !continues(d.plan, i) && !(d.frames[i] && has(d.frames[i]!) && !frameDue(d, i)) : i === only))
    // O plano já filmado guarda a versão de agora antes de ser desenhado de novo.
    keep(id, list)
    // Uma marca só para as duas etapas: sem ela o botão seguinte acendia entre uma e outra.
    setMaking([mk(d.id, 'frames')], true)
    try {
      await drawFrames(d, list, i => (only === undefined && !frameDue(d, i) ? d.seed + 100 + i : newSeed()))
      if (only === undefined) await makeEnds(d.id, d.plan.shots.map((_, i) => i))
    } finally {
      setMaking([mk(d.id, 'frames')], false)
    }
  }

  /** As imagens que vão com o plano, redesenhadas em JPEG: só elas e o texto saem do PC. */
  const cloudPictures = (d: FilmDoc, i: number, frame: string, m: CloudModel) =>
    Promise.all(
      shotPictures(m, d.plan.shots[i], d).map(async p => {
        const url = p.kind === 'product' ? inputSrc(d.product!) : `frames://output/${encodeURIComponent(p.kind === 'frame' ? frame : d.sheets[p.id])}`
        const res = await fetch(url)
        if (!res.ok) throw new Error(tr('This picture is no longer in the History.'))
        return clean(await res.blob())
      }),
    )
  /** O plano pedido ao modelo pago: volta quando o pedido foi aceito, e o vídeo chega depois. */
  async function orderShot(d: FilmDoc, i: number, frame: string, m: CloudModel) {
    const order = crypto.randomUUID()
    try {
      const pictures = await cloudPictures(d, i, frame, m)
      const ordered = (x: FilmDoc, o: string | null) => ({ ...x, orders: setAt(x.orders ?? x.clips.map(() => null), i, o) })
      // O número vai ao disco antes do pedido: se a janela ou o app cair no envio, o filme sabe que este plano já foi pago.
      await window.api.filmSave({ doc: ordered(docNow(d.id) ?? d, order) })
      const sent = window.api.directorCloud({ film: d.id, plan: d.plan, format: d.format, shot: i, order, sheets: d.sheets, ...(d.product ? { product: d.product } : {}), pictures, cost: shotCost(m, d.plan.shots[i], d) ?? 0 })
      patch(d.id, x => ordered(x, order))
      await sent.catch(err => {
        patch(d.id, x => (x.orders?.[i] === order ? ordered(x, null) : x))
        throw err
      })
      patch(d.id, x => ({ ...x, odd: setAt(x.odd, i, frameOdd(x, i)) }))
      return true
    } catch (err) {
      deps.onError(message(err))
      return false
    }
  }
  /** O preço dos planos pagos desta rodada, aceito antes de qualquer pedido. */
  async function agree(d: FilmDoc, list: number[]) {
    const cams = list.map(i => ({ i, m: deps.crew()?.find(m => m.id === d.plan.shots[i].by) }))
    const lost = cams.find(c => !c.m)
    if (lost) {
      deps.onError(deps.crew() ? tr('Shot {0}: the model chosen to film it is not available now. Choose another one.', num(lost.i + 1)) : tr('Connect your OpenRouter account in Paid models first, or film on this computer.'))
      return false
    }
    const people = d.plan.cast.filter(c => c.photo && list.some(i => d.plan.shots[i].cast.includes(c.id))).map(c => c.name)
    // O primeiro quadro é a própria foto da pessoa, ou o fim de um vídeo dela ou filmado a partir da foto: quem está nela sai do PC.
    const shows = (i: number): boolean => isOwn(d, d.frames[i]) || (continues(d.plan, i) && (isOwn(d, d.clips[i - 1]) || shows(i - 1)))
    const own = list.filter(shows)
    const product = cams.some(c => shotPictures(c.m!, d.plan.shots[c.i], d).some(p => p.kind === 'product'))
    const total = cams.reduce((s, c) => s + (shotCost(c.m!, d.plan.shots[c.i], d) ?? 0), 0)
    // O teto do filme, antes da pergunta. O processo principal confere de novo em cada pedido, e só ele sabe se este é o mesmo que ficou
    // sem resposta: aqui a dúvida não barra, senão a pessoa teria de subir o teto para receber o que talvez já pagou.
    try {
      const all = await window.api.filmCost(d.id)
      const now = { ...all, spent: all.spent - all.doubt }
      if (overCap(now, total)) {
        deps.onError(tr('With these shots the film would cost {0}, over its limit of {1}. Raise the limit in the film panel, or film them on this computer.', usd(now.spent + now.waiting + total), usd(now.cap ?? 0)))
        return false
      }
    } catch (err) {
      deps.onError(message(err))
      return false
    }
    return !!(await confirmDelete({
      title: tr('Film for {0}?', usd(total)),
      text: [
        ...cams.map(c => {
          const verdict = verdictOf(d, c.i)
          const warn = verdict === 'bad' ? tr('Check this shot: {0}', d.odd[c.i]!) : verdict ? tr('This shot was not checked.') : ''
          return `${tr('Shot {0}', num(c.i + 1))}: ${c.m!.name}, ${usd(shotCost(c.m!, d.plan.shots[c.i], d) ?? 0)}${warn && `. ${warn}`}`
        }),
        tr('You pay OpenRouter for each video. The frame, the sheets of the cast and the text of the shot go to OpenRouter and to the company of the model.'),
        ...own.map(i => tr('Shot {0} starts from your own photo or video: that picture goes along too.', num(i + 1))),
        ...(product ? [tr('The photo of the product goes along too.')] : []),
        ...(people.length ? [tr('The photo of {0} stays on this computer. The drawings made from it and a written description of the person (age, hair) go with the shot.', people.join(', '))] : []),
        tr('A video that was accepted cannot be canceled.'),
      ],
      action: tr('Film and pay'),
      safe: true,
    }))
  }

  /** Os vídeos na ordem: o plano que continua o anterior ganha antes o último quadro dele. Segue com o filme fechado. */
  async function makeClips(id: string, only?: number) {
    stops.delete(id)
    const start = docNow(id)
    if (!start) return
    // Os pagos desta rodada. O plano que continua de um pago que ainda não chegou espera por ele.
    const todo = start.plan.shots.map((_, i) => i).filter(i => (only !== undefined ? i === only : !(start.clips[i] && has(start.clips[i]!) && !clipDue(start, i)) && !start.orders?.[i] && !frameWaits(start, i)))
    const paid: number[] = []
    for (const i of todo) if (start.plan.shots[i].by && !(only === undefined && continues(start.plan, i) && (paid.includes(i - 1) || start.orders?.[i - 1])) && !filmsHere(start.plan, start.plan.shots[i])) paid.push(i)
    deps.onError('')
    // Marcado antes da pergunta: dois cliques seguidos não abrem duas rodadas.
    if (work.making.has(mk(id, 'clips'))) return
    setMaking([mk(id, 'clips')], true)
    try {
      if (paid.length && !(await agree(start, paid))) return
      await makeEnds(id, todo)
      for (let i = 0; i < start.plan.shots.length; i++) {
        const d = docNow(id)
        if (!d || stops.has(id)) return
        if (only !== undefined ? i !== only : (d.clips[i] && has(d.clips[i]!) && !clipDue(d, i)) || d.orders?.[i] || frameWaits(d, i)) continue
        // Pago que não estava na conta aceita não sai nesta rodada.
        const by = filmsHere(d.plan, d.plan.shots[i]) ? undefined : d.plan.shots[i].by
        if (by && !paid.includes(i)) continue
        const key = mk(id, `clip${i}`)
        setMaking([key], true)
        keep(id, [i])
        let frame = d.frames[i]
        // O vídeo de antes saiu do lugar (nesta rodada ou numa de antes): o seguinte não continua dele.
        if (continues(d.plan, i) && strayedBefore(d, i)) {
          await drawFrames(d, [i], () => newSeed())
          frame = docNow(id)?.frames[i] ?? null
          setMaking([key], true)
        } else if (continues(d.plan, i)) {
          const prev = d.clips[i - 1]
          if (!prev) {
            setMaking([key], false)
            continue
          }
          const e = await queued(d.id, 'image', tr('Director: shot {0}', num(i + 1)), run => window.api.directorStill(run, { film: id, plan: d.plan, format: d.format, shot: i, from: prev }))
          frame = e?.file ?? null
          if (e) patch(id, x => ({ ...x, frames: setAt(x.frames, i, e.file) }))
        }
        if (by) {
          const m = deps.crew()?.find(c => c.id === by)
          if (frame && m) await orderShot(docNow(id) ?? d, i, frame, m)
          setMaking([key], false)
          continue
        }
        const best = d.quality === 'best'
        // O melhor de três filma os três; nos outros a segunda vez é só do vídeo reprovado.
        const good: { take: number; seen: boolean }[] = []
        const fresh: number[] = []
        for (let attempt = 0; frame && attempt < (best ? BEST_TAKES : 2); attempt++) {
          const f = frame
          const seed = only === undefined && attempt === 0 && !clipDue(d, i) ? d.seed + 200 + i : newSeed()
          const last = endOf(docNow(id) ?? d, i)?.file
          const e = await queued(d.id, 'video', tr('Director: video of shot {0}', num(i + 1)), run => window.api.directorClip(run, { film: id, plan: d.plan, format: d.format, shot: i, frame: f, ...(last ? { end: last } : {}), ...(d.plan.studio === 'clip' ? { song: d.song } : {}), seed }))
          if (!e) break
          // A primeira tentativa fica guardada: a pessoa compara as duas e escolhe.
          if (attempt) patch(id, x => (x.clips[i] ? keepVersion(x, i, fresh) : x))
          fresh.push(docNow(id)?.plan.shots[i].take ?? 1)
          // O plano seguinte que continua este começava no último quadro do vídeo de antes: sai, para ser feito de novo.
          // O aviso do vídeo de antes sai com ele; o do quadro fica.
          patch(id, x => ({ ...x, odd: setAt(x.odd, i, frameOdd(x, i)) }))
          patch(id, x => (x.plan.shots[i].after === 'continue' && i + 1 < x.clips.length ? { ...x, clips: setAt(setAt(x.clips, i, e.file), i + 1, null), frames: setAt(x.frames, i + 1, null), film: undefined } : { ...x, clips: setAt(x.clips, i, e.file), film: undefined }))
          patch(id, x => withUnseen(x, e.file, true))
          const check = d.sheets[d.plan.shots[i].place] || d.plan.shots[i].cast.length ? await window.api.directorCheck({ plan: d.plan, shot: i, clip: e.file, sheets: d.sheets }).catch(() => null) : null
          if (check && !check.unsure) patch(id, x => withUnseen(x, e.file, false))
          if (docNow(id)?.clips[i] !== e.file) break
          if (check?.ok !== false) {
            good.push({ take: docNow(id)!.plan.shots[i].take ?? 1, seen: !!check && !check.unsure })
            if (best) continue
            break
          }
          patch(id, x => (x.clips[i] === e.file ? { ...x, odd: setAt(x.odd, i, check.gone ? tr('The person leaves the picture before the end') : tr('The video leaves the place: {0}', check.why)), strayed: setAt(x.strayed ?? x.clips.map(() => null), i, e.file) } : x))
        }
        // Os outros ficam como versões, e a pessoa compara e troca.
        const stays = bestTake(good)
        if (best && stays !== undefined) patch(id, x => pickVersion(x, i, stays))
        setMaking([key], false)
      }
    } finally {
      setMaking([mk(id, 'clips')], false)
    }
  }

  /** O que vai junto para montar: os cortes do studio, ou só o som (Cinema); nada: os planos são juntados como estão. */
  const cutOf = (d: FilmDoc, captions: CaptionLayer[]) => {
    const { studio } = d.plan
    const sound = { ...(d.cut?.sound ? { sound: d.cut.sound } : {}), music: d.cut?.music !== false, take: d.cut?.take ?? 0 }
    if (hasMontage(studio)) return d.cut?.plain ? null : { plan: d.plan, calm: !!d.cut?.calm, captions, ...(studio === 'anime' ? sound : {}) }
    return studioKind(studio) === 'cinema' && (d.cut?.sound ?? (heardShots(d, deps.history()) ? 'simple' : 'fast')) !== 'simple' ? { plan: d.plan, ...sound } : null
  }

  /** Põe a foto ou o vídeo da pessoa no plano. false: não entrou, e o motivo já foi dito. */
  async function useOwn(id: string, i: number, { file, video, at, from, consent }: OwnPick) {
    stops.delete(id)
    const d = docNow(id)
    if (!d) return false
    deps.onError('')
    const key = [mk(id, video ? `clip${i}` : `frame${i}`)]
    setMaking(key, true)
    try {
      if (!video) {
        const [w, h] = filmSize(d.format)
        const e = await window.api.directorOwnPhoto({ name: file.name, image: await asPng(file, { ratio: w / h, at }), consent })
        fresh.add(e.file)
        if (!deps.history().some(x => x.file === e.file)) deps.onResults([e])
        patch(id, x => withOwn(x, i, { frame: e.file }))
        return true
      }
      const bytes = new Uint8Array(await file.arrayBuffer())
      const e = await queued(id, 'video', tr('Your video in shot {0}', num(i + 1)), run => window.api.directorOwnVideo(run, { name: file.name, video: bytes, format: d.format, from, at, consent }))
      if (!e) return false
      fresh.add(e.frame.file)
      deps.onResults([e.frame])
      patch(id, x => withOwn(x, i, { frame: e.frame.file, clip: e.file, seconds: e.duration }))
      return true
    } catch (err) {
      deps.onError(message(err))
      return false
    } finally {
      setMaking(key, false)
    }
  }

  async function assemble(id: string) {
    stops.delete(id)
    const d = docNow(id)
    if (!d) return null
    deps.onError('')
    setMaking([mk(d.id, 'film')], true)
    // Anime e Drama curto: a montagem do studio, com as legendas desenhadas aqui, no tamanho do primeiro plano.
    const cut = hasMontage(d.plan.studio) && !d.cut?.plain
    const e = await queued(d.id, 'video', tr('Director: film'), async run => {
      const first = deps.history().find(x => x.file === d.clips[0])
      const captions = cut && d.plan.studio === 'drama' && d.cut?.captions !== false && first ? await captionLayers(d.plan, first.width, first.height, d.cut?.captionStyle) : []
      const made = cutOf(d, captions)
      const trims = d.clips.flatMap((_, shot) => {
        const trim = trimOf(d, shot)
        return trim ? [{ shot, from: trim[0], to: trim[1] }] : []
      })
      const covered = d.clips.flatMap((c, shot) => (isCovered(d, c) ? [shot] : []))
      return window.api.directorFilm(run, { film: d.id, title: d.plan.title, clips: d.clips.filter((c): c is string => !!c), ...(trims.length ? { trims } : {}), ...(covered.length ? { covered } : {}), studio: d.plan.studio ?? 'cinema', ...(d.song ? { song: d.song } : {}), ...(d.cut?.grain && !hasMontage(d.plan.studio) ? { grain: true } : {}), ...(made ? { cut: made } : {}) })
    })
    if (e) patch(d.id, x => ({ ...x, film: e.file, uncut: cut && e.cuts === undefined }))
    setMaking([mk(d.id, 'film')], false)
    return e
  }

  return { has, makeCast, makeFrames, makeEnds, makeClips, useOwn, assemble }
}

/**
 * Atende os agentes de fora enquanto a janela existir, em qualquer página e minimizada: a etapa que eles pedem é a mesma do botão. Devolve
 * como parar de atender.
 */
export function serveAgents(deps: Pick<FilmDeps, 'history' | 'enqueue' | 'leave' | 'onResults'>) {
  const reply = (r: Parameters<typeof window.api.filmReply>[0]) => window.api.filmReply(r).catch(() => {})
  // A janela acabou de abrir ou recarregar: o que ela fazia para um agente parou aqui.
  void reply({})
  return window.api.onFilmAsk(async ({ ask, id, step, only }) => {
    void reply({ ask })
    let error = ''
    try {
      const now = await loadFilm(id)
      if (!now) return void (error = 'gone')
      if ([...work.making].some(k => k.startsWith(`${id}:`))) return void (error = 'busy')
      // Um vídeo pago a caminho foi pedido com o quadro de agora: redesenhado, o vídeo que chega seria o do outro.
      if (now.orders?.some(o => !!o)) return void (error = 'paid')
      let made = 0
      const run = filmRunner({
        ...deps,
        crew: () => null,
        onResults: entries => {
          deps.onResults(entries)
          void reply({ ask, made: ++made })
        },
        onError: text => text && (error = text),
      })
      if (step === 'cast') await run.makeCast(id, only)
      else if (step === 'edit') await run.assemble(id)
      else await (step === 'videos' ? run.makeClips : run.makeFrames)(id, only === undefined ? undefined : Number(only) - 1)
      if (isStopped(id)) error = 'stopped'
      // O filme aberto na mesa só vai para o disco meio segundo depois: o agente lê de lá assim que recebe a resposta.
      const doc = docNow(id)
      if (doc) await window.api.filmSave({ doc })
    } catch (err) {
      error = message(err)
    } finally {
      void reply({ ask, done: true, error })
    }
  })
}

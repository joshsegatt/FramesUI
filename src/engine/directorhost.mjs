// @ts-check
// O filme do Studio antes de ser filmado (director.mjs): o roteiro, o elenco e o storyboard, as conferências, os Elementos e os documentos.
// Filmar e montar é do shoothost.mjs.
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { getLang, tr } from '../i18n.mjs'
import { anyObject, bool, int, list, obj, oneOf, str } from './actions.mjs'
import { EYES, REPLY_LANGS } from './agent.mjs'
import { imageSize } from './batch.mjs'
import { options } from './client.mjs'
import { castText, checkFlawsPrompt, checkFlawsSystem, checkPlacePrompt, checkPlaceSystem, checkProductPrompt, checkProductSystem, checkShotPrompt, checkShotSystem, checkStaysPrompt, checkStaysSystem, directorPrompt, directorSystem, endCast, endShot, endText, FILM_FORMATS, filmRoof, filmSize, FINISH_ENCODERS, FINISH_MODELS, FINISH_VAE, finishStill, frameText, keepSaved, LAST_FRAME, lastFramePrompt, leftToRight, MAX_ELEMENTS, MAX_FILM, MAX_IDEA, MAX_SHOTS, MIN_FILM, mustStay, nobodyIn, placeCrop, placeText, polishText, productSystem, readDirector, readElement, readFlawsCheck, readPlaceCheck, readProduct, readProductCheck, readShotCheck, readStaysCheck, scriptTokens, SHEET_SIZE, songBrief, stillPrompt, TRAITS } from './director.mjs'
import { EDIT_MODEL, EDIT_STEPS, EDIT_TEMPLATE } from './edit.mjs'
import { changePrompt, changeSystem, readChange } from './filmchange.mjs'
import { foreignStory, storyPrompt, storySystem, withStory } from './filmchat.mjs'
import { withFramesCrop } from './framesnodes.mjs'
import { readSaved, writeWhole } from './history.mjs'
import { showsFace } from './person.mjs'
import { personHost } from './personhost.mjs'
import { checkSensePrompt, checkSenseSystem, readSense, readSenseCheck, sensePrompt, senseSystem } from './sense.mjs'
import { asEpisode, episodeText, membersOf, readPast, retold } from './series.mjs'
import { readSet, TEMPO_KEYS } from './set.mjs'
import { isFight, SPOKEN, STUDIO_KINDS, studioKind } from './studios.mjs'
import { studioEyes } from './textmodels.mjs'
import { findThing } from './things.mjs'

/** @typedef {import('./history.mjs').Entry} Entry */
/** @typedef {{ name: string, type: string, label: string, sees: boolean }} Brain */
/** @typedef {{ signal: AbortSignal, queued: (id: string) => void, done: () => void }} Job */
/**
 * Registra as ações do roteiro, dos desenhos e do que fica no disco.
 * @param {{
 *   data: string,
 *   inputDir: string,
 *   installed: (dirs: string[]) => Promise<Map<string, Set<string>>>,
 *   boot: () => Promise<unknown>,
 *   getEngine: () => { url: string } | undefined,
 *   agentBrain: (list: [string, string][]) => Promise<Brain | null>,
 *   textBrain: (use: import('./textmodels.mjs').Use) => Promise<Brain | null>,
 *   askBrain: (brain: { name: string, type: string }, system: string, prompt: string, opts: { images?: { file: string, cut?: boolean, folder?: 'output' | 'temp' | 'input', mp?: number, frame?: number }[], max?: number, job: { signal: AbortSignal, queued: (id: string) => void }, live?: (text: string) => void }) => Promise<string>,
 *   track: (key: string) => Job,
 *   uploadImage: (bytes: Uint8Array, prefix?: string, maxMb?: number) => Promise<string>,
 *   writeLog: (line: string) => void,
 *   readHistory: () => Entry[],
 *   addHistory: (entries: Entry[]) => void,
 *   outputFile: (name: unknown) => string,
 *   soundSource: (input: any) => string,
 *   requireKlein: (missing: string) => Promise<unknown>,
 *   toEnglish: (text: string, model: string, hint: { foreign?: boolean, edit?: boolean }, job: { signal: AbortSignal, queued: (id: string) => void, started: () => void }) => Promise<string>,
 *   seedOf: (v: unknown) => number,
 *   editFiles: () => Promise<{ encoder: string }>,
 *   framesNodesNow: () => Promise<ReturnType<typeof import('./framesnodes.mjs').framesNodes>>,
 *   engineNow: () => string,
 *   visionRam: () => number,
 *   action: import('./actions.mjs').DefineAction,
 *   createAction: import('./actions.mjs').DefineCreate,
 * }} deps
 */
export function directorHost({ data, inputDir, installed, boot, getEngine, agentBrain, textBrain, askBrain, track, uploadImage, writeLog, readHistory, addHistory, outputFile, soundSource, requireKlein, seedOf, toEnglish, editFiles, framesNodesNow, engineNow, visionRam, action, createAction }) {
  // Modo Diretor (director.mjs): o modelo de texto local escreve o roteiro em planos; a folha de
  // cada personagem e a imagem de cada lugar saem do Klein; o primeiro quadro de cada plano usa as folhas como referência (ou o último
  // quadro do plano anterior, quando ele continua); o modelo que vê confere o quadro contra as folhas; o Wan 2.2 5B da aba Vídeo anima
  // cada quadro; o motor junta os planos. Tudo entra no Histórico com director e shot; o documento fica em data/films. A tela
  // conduz cada passo, e nada roda antes do clique.
  const filmsDir = path.join(data, 'films')
  /** O acabamento dos quadros do Anime (finishStill), quando o Z-Image Turbo já está no PC. @param {import('./director.mjs').FilmPlan} plan */
  async function finishFiles(plan) {
    if (plan.studio !== 'anime') return null
    const have = await installed(['diffusion_models', 'text_encoders', 'vae'])
    const model = FINISH_MODELS.find(f => have.get('diffusion_models')?.has(f))
    const encoder = FINISH_ENCODERS.find(f => have.get('text_encoders')?.has(f))
    return model && encoder && have.get('vae')?.has(FINISH_VAE) ? { model, encoder } : null
  }
  const photoRef = personHost({ inputDir, boot, agentBrain, askBrain, track, uploadImage, writeLog, action })
  /** A foto do produto do Anúncio, já na pasta de entrada do motor. @param {unknown} name */
  function productPhoto(name) {
    const file = path.basename(String(name ?? ''))
    const at = path.join(inputDir, file)
    if (!file || !existsSync(at)) throw new Error(tr('The product photo is no longer on this computer. Choose it again.'))
    const size = imageSize(readFileSync(at))
    if (!size) throw new Error(tr('Use a PNG, JPG or WEBP image.'))
    return { image: file, width: size.width, height: size.height }
  }
  const filmFile = (/** @type {unknown} */ id) => {
    const name = String(id).replace(/[^\w-]/g, '').slice(0, 40)
    if (!name) throw new Error(tr('Invalid request.'))
    return path.join(filmsDir, `${name}.json`)
  }
  /**
   * O roteiro que a tela manda (editado pela pessoa) passa de novo pela leitura do roteiro: campos, ids e segurança. O que a pessoa
   * reescreveu no idioma dela vai ao inglês antes (o Klein e o Wan leem inglês).
   * @param {unknown} raw @param {((text: string, model: string) => Promise<string>) | null} english null: sem tradução e sem
   *   conferir o idioma (a conferência do quadro, que não gera nada)
   * @returns {Promise<import('./director.mjs').FilmPlan>}
   */
  async function filmPlan(raw, english) {
    const p = /** @type {any} */ (raw)
    if (!p || typeof p !== 'object' || !Array.isArray(p.shots)) throw new Error(tr('Invalid request.'))
    // toEnglish decide se precisa (e guarda a tradução): o texto do modelo, já em inglês, passa direto.
    const en = async (/** @type {unknown} */ t) => (english && typeof t === 'string' ? english(t.slice(0, 600), EDIT_TEMPLATE) : t)
    const studio = studioKind(p.studio)
    // A fala do Drama não passa pela tradução: é dita como foi escrita.
    const fixed = {
      ...p,
      ...(studio === 'ad' ? { product: await en(p.product) } : {}),
      look: await en(p.look),
      ...(p.thing?.look ? { thing: { ...p.thing, look: await en(p.thing.look) } } : {}),
      cast: await Promise.all((Array.isArray(p.cast) ? p.cast : []).map(async (/** @type {any} */ c) => ({ ...c, look: await en(c?.look), ...(c?.voice ? { voice: await en(c.voice) } : {}), ...(c?.traits && typeof c.traits === 'object' ? { traits: await englishTraits(c.traits, en) } : {}) }))),
      places: await Promise.all((Array.isArray(p.places) ? p.places : []).map(async (/** @type {any} */ c) => ({ ...c, look: await en(c?.look) }))),
      shots: await Promise.all(p.shots.map(async (/** @type {any} */ s) => ({ ...s, action: await en(s?.action), ...(s?.end ? { end: await en(s.end) } : {}), ...(s?.peak ? { peak: await en(s.peak) } : {}) }))),
    }
    // A soma não é conferida de novo: a pessoa pode ter mudado os segundos de cada plano.
    const read = readDirector(JSON.stringify(fixed), { seconds: 0, english: !!english, studio })
    if (!read.plan) throw new Error(tr('This shot list has a problem: {0}', (read.errors ?? [read.refused]).join(' ')))
    return read.plan
  }
  /**
   * O roteiro em inglês para quem só lê (a conferência, o que a cena precisa): as regras procuram palavras em inglês, e o texto que a pessoa
   * escreveu já foi traduzido para desenhar. Sem tradutor, vale como está. @param {unknown} raw
   */
  async function readingPlan(raw) {
    const job = track(`director:english:${randomUUID()}`)
    try {
      return await filmPlan(raw, (text, model) => toEnglish(text, model, {}, { signal: job.signal, queued: job.queued, started: () => {} }))
    } catch (err) {
      if (job.signal.aborted) throw err
      return await filmPlan(raw, null)
    } finally {
      job.done()
    }
  }
  /** A ficha em inglês, campo a campo (o que já está em inglês passa direto pelo toEnglish). @param {any} traits @param {(t: unknown) => Promise<unknown>} en */
  const englishTraits = async (traits, en) => Object.fromEntries(await Promise.all(TRAITS.filter(t => typeof traits[t] === 'string' && traits[t].trim()).map(async t => [t, await en(traits[t])])))

  // Elementos do Studio: personagens e lugares salvos, com a folha, em data/elements.json.
  const elementsFile = path.join(data, 'elements.json')
  /** @returns {import('./director.mjs').Element[]} */
  function readElements() {
    const list = readSaved(elementsFile)
    return Array.isArray(list) ? list.flatMap(e => readElement(e).element ?? []) : []
  }
  action('frames:elements', { name: 'element.list', description: 'The saved characters and places of the Studio.', risk: 'read', ui: true, input: obj() }, () => readElements())
  action(
    'frames:element-save',
    { name: 'element.save', description: 'Save a character or a place of a film to use it in other films.', risk: 'create', ui: true, args: ['...'], input: obj({ element: anyObject }, ['element']) },
    ({ element }) => {
      // Guardado como a pessoa escreveu: o filme que usar o elemento leva o texto ao inglês (filmPlan).
      const read = readElement(element)
      if (!read.element) throw new Error(tr('Invalid request.'))
      const next = { ...read.element, id: read.element.id || randomUUID().slice(0, 12) }
      if (next.sheet) next.sheet = filmEntry(next.sheet, 'image').file
      const all = readElements()
      // Salvo de novo por um filme sem voz (só o drama manda o campo): a voz de antes fica.
      const voice = /** @type {any} */ (element).voice === undefined && all.find(x => x.id === next.id)?.voice
      if (voice && next.kind === 'cast') next.voice = voice
      const list = all.filter(x => x.id !== next.id)
      if (list.length >= MAX_ELEMENTS) throw new Error(tr('You have {0} saved elements, the most there can be. Delete one first.', String(MAX_ELEMENTS)))
      writeWhole(elementsFile, JSON.stringify([next, ...list]))
      return next
    },
  )
  action('frames:element-delete', { name: 'element.delete', description: 'Delete a saved character or place (its picture stays in the history).', risk: 'destructive', ui: true, args: ['...'], input: obj({ id: str(40) }, ['id']) }, ({ id }) => {
    writeWhole(elementsFile, JSON.stringify(readElements().filter(x => x.id !== id)))
  })

  /** Um arquivo do Histórico (o nome vai ao motor, que lê da pasta de resultados). @param {unknown} file @param {'image' | 'video'} kind */
  function filmEntry(file, kind) {
    const name = path.basename(String(file ?? ''))
    const e = readHistory().find(x => x.file === name)
    if (!e || (e.kind ?? 'image') !== kind || !existsSync(outputFile(name))) throw new Error(tr('This picture is no longer in the History.'))
    return e
  }
  const filmFormat = (/** @type {unknown} */ f) => /** @type {import('./director.mjs').FilmFormat} */ (FILM_FORMATS.includes(/** @type {any} */ (f)) ? f : '9:16')

  /**
   * O que cada plano precisa mostrar para a cena ser possível (sense.mjs), ou null sem resposta que sirva.
   * @param {NonNullable<Awaited<ReturnType<typeof textBrain>>>} brain @param {import('./director.mjs').FilmPlan} plan @param {ReturnType<typeof track>} job
   */
  async function askSense(brain, plan, job) {
    const needs = readSense(await askBrain(brain, senseSystem, sensePrompt(plan), { max: Math.max(900, plan.shots.length * 115), job }), plan)
    writeLog(`Director: ${needs ? `${needs.filter(n => n.length).length} of ${needs.length} shots need something in sight` : 'the list of what each shot needs was unread'} (${brain.label}).`)
    return needs
  }

  /**
   * O objeto que volta em vários planos e como ele é (things.mjs), ou null quando não há.
   * @param {NonNullable<Awaited<ReturnType<typeof textBrain>>>} brain @param {import('./director.mjs').FilmPlan} plan @param {ReturnType<typeof track>} job
   */
  async function askThing(brain, plan, job) {
    if (plan.product) return null
    let asked = 0
    const thing = await findThing(plan, (system, prompt) => (asked++, askBrain(brain, system, prompt, { max: 200, job })))
    if (asked) writeLog(`Director: ${thing ? 'one object comes back and was described' : 'nothing that comes back was described'} in ${asked} tries (${brain.label}).`)
    return thing
  }

  action(
    'frames:director-plan',
    {
      name: 'director.plan',
      description: 'Write a short film as a shot list with the local text model: characters, places and each shot (size, camera, action, seconds).',
      risk: 'read',
      ui: true,
      args: ['...'],
      input: obj({ idea: str(MAX_IDEA), format: oneOf(FILM_FORMATS), seconds: int(MIN_FILM, MAX_FILM), elements: list(anyObject, 6), studio: oneOf(STUDIO_KINDS), product: str(300), song: anyObject, tempo: oneOf(TEMPO_KEYS), set: anyObject, chat: bool, before: obj({ plan: anyObject, episode: anyObject }, ['plan', 'episode']) }, ['idea']),
    },
    async ({ idea, format = '9:16', seconds = 15, elements = [], studio: asked, product, song, tempo = 'auto', set, chat = false, before }) => {
      const studio = studioKind(asked)
      if (Number(seconds) > filmRoof(studio)) throw new Error(tr('Invalid request.'))
      await boot()
      const brain = await textBrain('director')
      if (!brain) throw new Error(tr('The text model that writes this is not on your computer yet. Download one in Settings > Performance.'))
      // Os elementos escolhidos com "@" vêm do arquivo, não da tela: só o id conta.
      const all = readElements()
      const picked = /** @type {any[]} */ (elements).map(e => all.find(x => x.id === e?.id)).filter(e => !!e)
      // Episódio seguinte: quem estava no de antes volta com a mesma ficha, na frente dos elementos escolhidos.
      const last = before && studio === 'drama' ? await filmPlan({ ...before.plan, studio }, null) : null
      const saved = last ? [...membersOf(last), ...picked] : picked
      // Luta no Anime: as regras e o exemplo dela, e planos curtos quando a pessoa não escolheu o ritmo.
      const fight = studio === 'anime' && isFight(idea)
      if (fight && tempo === 'auto') tempo = 'fast'
      const system = directorSystem({ lang: REPLY_LANGS[getLang()] ?? 'English', studio, fight })
      const photo = studio === 'ad' ? productPhoto(product) : null
      if (studio === 'clip') soundSource(song)
      const eyes = photo ? await agentBrain(EYES) : null
      // Pedido pela conversa com o Cue: a chave é a do Agente, e o Parar dele cancela.
      const job = track(chat ? 'agent:script' : 'director:plan')
      try {
        // O produto é descrito olhando a foto: o modelo de texto do roteiro não a vê, e a descrição vai em todo quadro.
        let seen = ''
        if (photo && eyes?.sees) {
          const answer = await askBrain(eyes, productSystem, 'Describe the product in this photo.', { images: [{ file: photo.image, folder: 'input', mp: 1 }], max: 120, job })
          seen = readProduct(answer)
        }
        const about = photo ? `The product: ${seen || 'the one in the photo the person sent'}.` : studio === 'clip' ? songBrief(readHistory().find(e => e.kind === 'audio' && e.file === path.basename(String(song?.audioFile ?? '')))) : last ? episodeText(last, { n: Math.max(2, Math.floor(Number(before?.episode?.n)) || 2), past: readPast(before?.episode?.past) }) : ''
        const ask = () => directorPrompt(String(idea), filmFormat(format), Number(seconds), saved, about, tempo)
        let prompt = ask()
        // Como o Carrossel: até 3 respostas, com os problemas da anterior de volta ao modelo (eval:director: 12 de 12 na 1ª ou 2ª).
        for (let tries = 1; ; tries++) {
          const answer = await askBrain(brain, system, prompt, { max: scriptTokens(Number(seconds)), job })
          const read = readDirector(answer, { seconds: Number(seconds), studio, fight, ...(tries < 3 ? { spoken: SPOKEN[getLang()] } : { lenient: true }) })
          if (read.refused) throw new Error(tr('This film will not be made: {0}', read.refused))
          // Na última resposta, um episódio que repete um momento ainda serve: a pessoa muda o plano na mesa.
          const again = read.plan && last && tries < 3 ? retold(read.plan, last, tries > 1) : []
          if (read.plan && !again.length) {
            writeLog(`Director: plan with ${read.plan.shots.length} shots in ${tries} tries (${brain.label}).`)
            const tongue = SPOKEN[getLang()] ?? 'English'
            // Na conversa, a pessoa aprova o roteiro lendo estas linhas. Sem elas no idioma dela, o roteiro serve do mesmo jeito.
            if (chat && foreignStory(read.plan, tongue)) read.plan = withStory(await askBrain(brain, storySystem(tongue), storyPrompt(read.plan, tongue), { max: Math.max(700, read.plan.shots.length * 90), job }), read.plan, tongue)
            const own = keepSaved({ ...read.plan, ...(Object.keys(readSet(set)).length ? { set: readSet(set) } : {}), ...(photo ? { product: seen || 'the product in the photo' } : {}) }, picked)
            const made = last ? asEpisode(own, last) : own
            if (!chat) return made
            // O que a cena precisa mostrar já vem com o roteiro que a pessoa aprova, com o mesmo modelo ainda na placa. Sem resposta, a
            // pergunta é feita de novo antes de desenhar.
            const needs = await askSense(brain, made, job).catch(err => {
              if (job.signal.aborted) throw err
              writeLog(`Director: could not ask what each shot needs: ${err?.message ?? err}`)
              return null
            })
            const film = needs ? { ...made, shots: made.shots.map((s, i) => ({ ...s, needs: needs[i] })) } : made
            if (film.thing !== undefined) return film
            return { ...film, thing: await askThing(brain, film, job).catch(err => {
              if (job.signal.aborted) throw err
              writeLog(`Director: could not ask about the object that comes back: ${err?.message ?? err}`)
              return undefined
            }) }
          }
          if (tries >= 3) {
            writeLog(`Director: no valid plan: ${(read.errors ?? []).join(' ')}`)
            throw new Error(tr('The text model could not write this film. Try saying it another way.'))
          }
          prompt = `${ask()}\nYour last answer had these problems, fix them: ${[...(read.errors ?? []), ...again].join(' ')}`
        }
      } catch (err) {
        if (job.signal.aborted) throw new Error(tr('Canceled.'))
        throw err
      } finally {
        job.done()
      }
    },
  )

  createAction(
    'frames:director-still',
    {
      name: 'director.still',
      description: "Make one picture of a film with FLUX.2 Klein: a character sheet or a place (id), or the first frame of a shot (shot), with the character sheets and the place picture as references. from: the previous shot's video, whose last frame starts this shot. end: the last picture of the shot (anime), from the sheets.",
      risk: 'create',
      ui: true,
      args: ['...'],
      input: obj(
        { film: str(40), plan: anyObject, format: oneOf(FILM_FORMATS), id: str(20), shot: int(0, MAX_SHOTS - 1), sheets: anyObject, from: str(300), end: bool, product: str(300), seed: int(0, 2 ** 32 - 1) },
        ['film', 'plan'],
      ),
    },
    async (input, { job: { run, english } }) => {
      await requireKlein(tr('Download FLUX.2 Klein first: it makes the cast and the storyboard.'))
      const plan = await filmPlan(input.plan, english)
      const format = filmFormat(input?.format)
      const [w, h] = filmSize(format)
      const seed = seedOf(input?.seed)
      const n = Number.isInteger(input?.shot) ? Number(input.shot) : -1
      const shot = plan.shots[n]
      const member = [...plan.cast, ...plan.places].find(m => m.id === input?.id)
      if (!shot && !member) throw new Error(tr('Invalid request.'))
      /** @type {Record<string, unknown>} */
      let graph
      let [width, height] = [w, h]
      let prompt = ''
      let model = EDIT_MODEL
      const last = input?.end === true
      if (last && !(shot && endShot(plan, shot).action)) throw new Error(tr('Invalid request.'))
      if (shot && input?.from) {
        // O plano anterior continua neste: o primeiro quadro é o último dele (mesma luz e posição).
        const prev = filmEntry(input.from, 'video')
        graph = lastFramePrompt(prev.file)
        prompt = shot.action
      } else if (shot) {
        const sheets = /** @type {Record<string, unknown>} */ (input?.sheets && typeof input.sheets === 'object' ? input.sheets : {})
        /** @type {{ image: string, width: number, height: number, kind: import('./reference.mjs').RefKind, crop?: import('./reference.mjs').Crop }[]} */
        const refs = []
        // No Anime o lugar vai só escrito quando há gente: a imagem dele de referência prendia a câmera de frente (2026-12-23).
        const drawn = plan.studio === 'anime' && shot.cast.some(id => sheets[id])
        for (const id of [...(last ? endCast(plan, shot).map(c => c.id) : leftToRight(plan, shot)), ...(drawn ? [] : [shot.place])]) {
          if (!sheets[id]) continue
          const e = filmEntry(sheets[id], 'image')
          const crop = id === shot.place ? placeCrop(plan, n, e) : null
          refs.push({ image: `${e.file} [output]`, width: e.width, height: e.height, kind: /** @type {'style' | 'character'} */ (id === shot.place ? 'style' : 'character'), ...(crop ? { crop } : {}) })
        }
        const withSheets = shot.cast.some(id => sheets[id])
        // A folha sozinha perdia o rosto da pessoa da foto no plano fechado: a cabeça entra logo depois dela, no lugar da imagem do lugar, que vai escrito.
        const face = !last && withSheets && showsFace(plan, shot) ? plan.cast.find(c => c.id === shot.cast[0])?.photo : undefined
        const head = face ? photoRef(face, true) : null
        if (head?.crop) refs.splice(1, refs.length, head)
        // O produto vem antes do lugar: com dois personagens não sobra espaço (3 referências), e quem sai é o lugar, que vai escrito.
        const photo = shot.product && input?.product ? productPhoto(input.product) : null
        if (photo) refs.splice(refs.filter(r => r.kind === 'character').length, 0, { ...photo, kind: /** @type {'product'} */ ('product') })
        prompt = last ? endText(plan, shot, withSheets) : frameText(plan, shot, withSheets, !!photo)
        graph = withFramesCrop(stillPrompt({ text: prompt, encoder: (await editFiles()).encoder, seed, width: w, height: h, refs: refs.slice(0, 3) }), await framesNodesNow())
        const finish = await finishFiles(plan)
        if (finish) {
          graph = finishStill(/** @type {any} */ (graph), { text: polishText(plan, shot, last), ...finish })
          model = `${EDIT_MODEL} + Z-Image Turbo`
        }
      } else {
        const isCast = plan.cast.includes(/** @type {any} */ (member))
        prompt = isCast ? castText(/** @type {any} */ (member), plan.look, plan.studio) : placeText(/** @type {any} */ (member), plan.look, plan.set)
        ;[width, height] = isCast ? SHEET_SIZE : [w, h]
        const photo = isCast ? /** @type {import('./director.mjs').Member} */ (member).photo : undefined
        graph = stillPrompt({ text: prompt, encoder: (await editFiles()).encoder, seed, width, height, refs: photo ? [photoRef(photo)] : [] })
      }
      const { outputs, seconds } = await run(graph)
      const file = outputs.find(o => o.type === 'output' && !o.subfolder)
      if (!file) throw new Error(tr('The engine finished without returning an image.'))
      /** @type {Entry} */
      const entry = { file: file.filename, prompt, seed, steps: input?.from ? 0 : EDIT_STEPS, cfg: 0, model: input?.from ? 'Wan 2.2 5B' : model, width, height, seconds, at: Date.now(), graph, engine: engineNow(), director: String(input.film).slice(0, 40), ...(shot ? { shot: n } : {}) }
      addHistory([entry])
      return entry
    },
  )

  // Uma peça do filme mudada em palavras (filmchange.mjs): o modelo do roteiro diz que campos mudam, e a tela aplica e refaz só o que depende
  // deles. Pedido vago: { ask }. Nada é gerado aqui.
  action(
    'frames:director-change',
    {
      name: 'director.change',
      description: 'Read a change the person asked in words for one shot, character or place of a film, or for the whole film: which fields change, and to what.',
      risk: 'read',
      ui: true,
      args: ['...'],
      input: obj({ plan: anyObject, piece: anyObject, words: str(600) }, ['plan', 'piece', 'words']),
    },
    async ({ plan: raw, piece, words }) => {
      await boot()
      const brain = await textBrain('director')
      if (!brain) throw new Error(tr('The text model that writes this is not on your computer yet. Download one in Settings > Performance.'))
      const plan = await filmPlan(raw, null)
      /** @type {import('./filmchange.mjs').Piece} */
      const at = piece?.kind === 'film' ? { kind: 'film' } : piece?.kind === 'shot' ? { kind: /** @type {const} */ ('shot'), shot: Number(piece.shot) } : { kind: piece?.kind === 'places' ? /** @type {const} */ ('places') : /** @type {const} */ ('cast'), id: String(piece?.id ?? '') }
      if (at.kind === 'shot' ? !plan.shots[at.shot] : at.kind !== 'film' && !plan[at.kind].some(m => m.id === at.id)) throw new Error(tr('Invalid request.'))
      const lang = SPOKEN[getLang()] ?? 'English'
      // A chave é a do Agente: o Parar dele cancela.
      const job = track('agent:change')
      try {
        let prompt = changePrompt(plan, at, String(words))
        for (let tries = 1; ; tries++) {
          const read = readChange(await askBrain(brain, changeSystem({ lang, plan, piece: at }), prompt, { max: 500, job }), plan, at, lang, String(words))
          if (!read.errors) {
            writeLog(`Director: change read in ${tries} tries (${read.ask ? 'asked back' : read.other ? 'not about the look' : Object.keys(/** @type {any} */ (read).shot ?? /** @type {any} */ (read).member ?? /** @type {any} */ (read).film ?? {}).join(', ')}, ${brain.label}).`)
            return read
          }
          if (tries >= 3) throw new Error(tr('I could not work out this change. Try saying it another way.'))
          prompt = `${changePrompt(plan, at, String(words))}\nYour last answer had these problems, fix them: ${read.errors.join(' ')}`
        }
      } catch (err) {
        if (job.signal.aborted) throw new Error(tr('Canceled.'))
        throw err
      } finally {
        job.done()
      }
    },
  )

  // O que cada plano precisa mostrar para a cena ser possível (sense.mjs): perguntado antes de desenhar, com o roteiro como está agora.
  // Sem modelo ou sem resposta que sirva: null, e o filme segue sem a lista.
  action(
    'frames:director-sense',
    { name: 'director.sense', description: 'What each shot of a film must show to be physically possible (breathing gear under water, a driver in a moving car), and how the object that comes back looks, asked to the local text model.', risk: 'read', ui: true, args: ['...'], input: obj({ plan: anyObject }, ['plan']) },
    async ({ plan: raw }) => {
      await boot()
      const brain = await textBrain('director')
      if (!brain) return null
      const plan = await readingPlan(raw)
      const job = track(`director:sense:${randomUUID()}`)
      try {
        // Sem resposta sobre o objeto, o filme segue; a lista do que precisa aparecer não se perde por isso.
        const needs = plan.shots.every(s => s.needs) ? null : await askSense(brain, plan, job)
        const thing = plan.thing !== undefined ? plan.thing : await askThing(brain, plan, job).catch(err => {
          if (job.signal.aborted) throw err
          return undefined
        })
        return { needs, thing }
      } catch (err) {
        if (job.signal.aborted) throw new Error(tr('Canceled.'))
        throw err
      } finally {
        job.done()
      }
    },
  )

  // Conferência do plano: o modelo que vê compara o primeiro quadro com a folha de cada personagem e com a imagem do lugar, ou (clip)
  // o último quadro do vídeo com a imagem do lugar: o Wan levava a pessoa a outro lugar no meio do plano. Sem modelo que vê ou sem
  // nada para comparar: null. Reprovado: { ok: false, why, place } (place: o que reprovou foi o lugar).
  action(
    'frames:director-check',
    {
      name: 'director.check',
      description: "Check with the local vision model whether the first frame of a shot shows the right characters (against their sheets) and one right product (against its photo) in the right place (against the place picture), or (clip) whether the shot's video still ends in that place with its people in it.",
      risk: 'read',
      ui: true,
      args: ['...'],
      input: obj({ plan: anyObject, shot: int(0, MAX_SHOTS - 1), frame: str(300), clip: str(300), end: bool, sheets: anyObject, product: str(300) }, ['plan', 'shot']),
    },
    async input => {
      await boot()
      const engine = getEngine()
      if (!engine) return null
      // Gente, personagem e lugar: o modelo que melhor vê os quadros do Studio. Produto e quem sai de cena foram medidos com o de sempre.
      const { sharp, usual } = studioEyes(await options(engine.url, 'CLIPLoader', 'clip_name'), visionRam())
      if (!sharp) return null
      const plan = await readingPlan(input.plan)
      const n = Number(input.shot)
      // end: o quadro é o desenho do fim do plano, conferido com o texto dele.
      const shot = input?.end === true && plan.shots[n]?.end ? endShot(plan, plan.shots[n]) : plan.shots[n]
      if (!shot || !!input?.frame === !!input?.clip) throw new Error(tr('Invalid request.'))
      const sheets = /** @type {Record<string, unknown>} */ (input?.sheets && typeof input.sheets === 'object' ? input.sheets : {})
      const cast = input?.clip ? [] : shot.cast.filter(id => sheets[id])
      const place = plan.places.find(p => p.id === shot.place && sheets[p.id])
      // O que é olhado: o quadro, ou o último quadro do vídeo (o mesmo que o plano seguinte usa quando continua).
      const clip = input?.clip ? filmEntry(input.clip, 'video') : null
      const seen = clip ? { file: clip.file, frame: LAST_FRAME, mp: 0.5 } : { file: filmEntry(input.frame, 'image').file, mp: 0.5 }
      const photo = usual && !clip && shot.product && input?.product ? productPhoto(input.product) : null
      const gone = usual && !!clip && mustStay(plan, shot)
      const needs = clip ? [] : input?.end === true ? (shot.needs ?? []).filter(x => shot.cast.some(id => x.startsWith(plan.cast.find(c => c.id === id)?.name ?? '\0'))) : (shot.needs ?? [])
      if (!cast.length && !place && !photo && !gone && !needs.length && (clip || !(shot.cast.length || nobodyIn(shot, plan)))) return null
      let faults = 0
      // Muda quem está na cena, onde ela é ou o que precisa aparecer (graveShots em director.mjs).
      let grave = false
      /** @type {import('./director.mjs').Flaw[]} */
      let flaws = []
      // Resposta que não dá para ler não é "sem defeito": o que passou fica como não conferido.
      let blind = false
      const job = track(`director:check:${randomUUID()}`)
      try {
        /** @type {{ ok: boolean, why: string, place?: boolean, product?: boolean, gone?: boolean, sense?: boolean } | null} */
        let read = null
        // O motivo guardado é o do primeiro erro, menos quando ele é leve e este é grave: é o grave que faz o Cue parar.
        const tells = (/** @type {boolean} */ serious) => read?.ok !== false || (serious && !grave)
        if (!clip && (shot.cast.length || nobodyIn(shot, plan))) {
          const drawn = readFlawsCheck(await askBrain(sharp, checkFlawsSystem, checkFlawsPrompt, { images: [{ ...seen, mp: 1 }], max: 120, job }), plan, shot)
          flaws = drawn ?? []
          faults += flaws.length
          grave ||= flaws.includes('people')
          if (drawn) read = { ok: !flaws.length, why: '' }
          else blind = true
        }
        // Falta o que torna a cena possível (o motorista, a máscara): vem antes das outras, é o erro que mais se vê.
        if (needs.length) {
          const missing = readSenseCheck(await askBrain(sharp, checkSenseSystem, checkSensePrompt(needs), { images: [{ ...seen, mp: 1 }], max: 160, job }), needs)
          if (missing?.length) faults += missing.length
          blind ||= !missing
          if (missing && tells(missing.length > 0)) read = missing.length ? { ok: false, why: missing.join('; ').slice(0, 160), sense: true } : (read ?? { ok: true, why: '' })
          grave ||= !!missing?.length
        }
        if (usual && gone) {
          const look = async (/** @type {number} */ frame) => readStaysCheck(await askBrain(usual, checkStaysSystem, checkStaysPrompt, { images: [{ ...seen, frame }], max: 80, job }))
          const there = await look(LAST_FRAME)
          blind ||= !there
          // Close de uma mão já começa sem rosto: só conta como saída quem estava no primeiro quadro.
          if (there?.ok) read = there
          else if (there) {
            const began = await look(0)
            blind ||= !began
            if (began?.ok) read = { ...there, gone: true }
          }
        }
        if (usual && photo) {
          const item = readProductCheck(await askBrain(usual, checkProductSystem, checkProductPrompt, { images: [{ file: photo.image, folder: 'input', mp: 0.5 }, seen], max: 120, job }))
          if (item && !item.ok) faults++
          blind ||= !item
          if (item && tells(!item.ok)) read = item.ok ? item : { ...item, product: true }
          grave ||= item?.ok === false
        }
        // Num quadro, tudo é conferido mesmo depois do primeiro erro: entre os desenhos reprovados fica o que errou menos.
        if (cast.length) {
          const images = [...cast.map(id => ({ file: filmEntry(sheets[id], 'image').file, mp: 0.5 })), seen]
          const who = readShotCheck(await askBrain(sharp, checkShotSystem, checkShotPrompt(plan, { ...shot, cast }), { images, max: 240, job }), shot.size)
          if (who && !who.ok) faults++
          blind ||= !who
          if (who && tells(!!who.grave)) read = who
          grave ||= !!who?.grave
        }
        if (place && (!clip || read?.ok !== false)) {
          const where = readPlaceCheck(await askBrain(sharp, checkPlaceSystem, checkPlacePrompt(place), { images: [{ file: filmEntry(sheets[place.id], 'image').file, mp: 0.5 }, seen], max: 120, job }))
          if (where && !where.ok) faults++
          blind ||= !where
          if (where && tells(!where.ok)) read = where.ok ? (read ?? where) : { ...where, place: true }
          grave ||= where?.ok === false
        }
        writeLog(`Director: shot ${n + 1} ${clip ? 'video' : 'frame'} checked: ${read ? (read.ok ? (blind ? 'ok, with an answer nobody could read' : 'ok') : `off (${flaws.length ? `${flaws.join(', ')}` : ''}${read.place ? 'place: ' : read.product ? 'product: ' : read.gone ? 'nobody at the end: ' : read.sense ? 'missing: ' : ''}${read.why})`) : 'unread'} (${sharp.label}).`)
        return read && { ...read, faults, grave, flaws, unsure: read.ok && blind }
      } catch (err) {
        if (job.signal.aborted) throw new Error(tr('Canceled.'))
        throw err
      } finally {
        job.done()
      }
    },
  )

  action('frames:films', { name: 'director.list', description: 'The saved films, newest first.', risk: 'read', ui: true, input: obj() }, () => {
    if (!existsSync(filmsDir)) return []
    return readdirSync(filmsDir)
      .filter(f => f.endsWith('.json'))
      .flatMap(f => {
        try {
          return [JSON.parse(readFileSync(path.join(filmsDir, f), 'utf8'))]
        } catch {
          return []
        }
      })
      .sort((a, b) => (Number(b?.at) || 0) - (Number(a?.at) || 0))
  })
  action('frames:film-save', { name: 'director.save', description: 'Save a film document.', risk: 'create', ui: true, args: ['...'], input: obj({ doc: anyObject }, ['doc']) }, ({ doc }) => {
    const json = JSON.stringify({ ...doc, at: Date.now() })
    if (!doc?.id || json.length > 2_000_000) throw new Error(tr('Invalid request.'))
    mkdirSync(filmsDir, { recursive: true })
    writeWhole(filmFile(doc.id), json)
  })
  action('frames:film-delete', { name: 'director.delete', description: 'Delete a film document (its pictures and videos stay in the history).', risk: 'destructive', ui: true, args: ['...'], input: obj({ id: str(40) }, ['id']) }, ({ id }) => {
    rmSync(filmFile(id), { force: true })
  })

  return { filmsDir, filmFile, filmPlan, filmEntry, filmFormat }
}

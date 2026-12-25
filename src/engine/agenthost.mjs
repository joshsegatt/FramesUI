// @ts-check
// FramesUI Agent, o lado do app (src/engine/agent.mjs, src/renderer/AgentChat.tsx): as ações da tela do Agente (planejar, escolher,
// conferir, rodar um passo, conversas salvas e o que ele lembra). Planejar e rodar só pela janela (ui: true): agentes de fora usam o
// MCP. O processo principal (main.mjs) entrega aqui o que é dele: o motor, a fila, o histórico, os ajustes e o modelo de texto.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { shell } from 'electron'
import { inEnglish, tr } from '../i18n.mjs'
import { anyObject, bool, bytes, int, list, num, obj, oneOf, orNull, str } from './actions.mjs'
import { answerPrompt, answerSystem, EYES, looksForeign, makePlan, MAX_CHATS, MAX_MEMORY, MAX_PINS, MAX_RECENT, MAX_SEEN, MAX_STEPS, needsAnswer, peekPlan, readAnswer, pickPrompt, pickSystem, readPick, readPlan, readReview, REPLY_LANGS, reviewPrompt, reviewSystem, toAction } from './agent.mjs'
import { EDIT_TEMPLATE } from './edit.mjs'
import { filmAsk, filmSystem, PLAIN_START, readFilmStart } from './filmchat.mjs'
import { pngSize, writeWhole } from './history.mjs'
import { REF_KINDS } from './reference.mjs'
import { findPrompt, PICK_MODEL, pickPrompt as objectPrompt } from './select.mjs'
import { isWikiUrl, lookup } from './wiki.mjs'
/** @typedef {typeof import('./client.mjs').runGraph} RunGraph */

/** @typedef {import('./history.mjs').Entry} Entry */

/**
 * Registra as ações do Agente.
 * @param {{
 *   data: string, addHistory: (entries: Entry[]) => void, inputDir: string, MAX_PIXELS: number, getEngine: () => { url: string } | null | undefined, boot: () => Promise<unknown>,
 *   readSettings: () => any, writeSettings: (s: any) => void, writeLog: (line: string) => void, send: (channel: string, payload: unknown) => void,
 *   track: (key: string) => { signal: AbortSignal, queued: (id: string) => void, done: () => void }, jobs: Map<string, { id: string | null, ctrl: AbortController }>,
 *   cancelEngineJob: (id: string) => Promise<unknown>, getLang: () => string,
 *   action: (channel: string, def: any, fn: (input: any) => any) => void, createAction: (channel: string, def: any, fn: (input: any, ctx: any) => Promise<unknown>) => void,
 *   actions: ReturnType<typeof import('./actions.mjs').createActions>, askWindow: (def: any, input: any) => boolean | Promise<boolean>,
 *   agentBrain: (list?: [string, string][]) => Promise<{ name: string, type: string, label: string, sees: boolean } | null>,
 *   askBrain: (brain: { name: string, type: string }, system: string, prompt: string, opts: { images?: any[], max?: number, job: { signal: AbortSignal, queued: (id: string) => void }, live?: (text: string) => void }) => Promise<string>,
 *   videoReady: () => Promise<boolean>, editInfo: () => Promise<{ missing: number } | null>,
 *   readHistory: () => Entry[], outputFile: (name: unknown) => string, uploadImage: (bytes: Uint8Array, prefix: string, maxMb?: number) => Promise<string>,
 *   pixelsOf: (bytes: Uint8Array | Buffer) => { data: Uint8Array | Buffer, width: number, height: number }, installed: (dirs: string[]) => Promise<Map<string, Set<string>>>,
 * }} deps
 */
export function agentHost(deps) {
  const { data, addHistory, inputDir, MAX_PIXELS, getEngine, boot, readSettings, writeSettings, writeLog, send, track, jobs, cancelEngineJob, getLang, action, createAction, actions, askWindow, agentBrain, askBrain, videoReady, editInfo, readHistory, outputFile, uploadImage, pixelsOf, installed } = deps
  /** Resultado do histórico que ainda está no disco (o agente só olha e só parte do que é da pessoa). @param {unknown} name */
  const keptEntry = name => {
    const entry = name ? readHistory().find(e => e.file === path.basename(String(name))) : null
    return entry && existsSync(outputFile(entry.file)) ? entry : null
  }
  // O que a tela do agente mostra no topo: com que modelo ele pensa, se enxerga imagem e se pode consultar a Wikipédia.
  action('frames:agent-info', { name: 'agent.info', description: 'Which local text model the agent uses and whether it may look things up on Wikipedia.', risk: 'read', ui: true, input: obj() }, async () => {
    await boot()
    const brain = await agentBrain()
    return { brain: brain?.label ?? null, sees: !!brain?.sees, web: readSettings().agentWeb }
  })
  // Foto do PC para o Agente trabalhar nela. Ele só parte do que está no Histórico, então ela entra lá (tool 'photo'), com o nome do
  // arquivo. A mesma foto duas vezes é a mesma entrada. Não acorda o motor.
  action(
    'frames:agent-photo',
    { name: 'agent.photo', description: 'Add a photo from this computer (PNG) to the history, for the agent to work on.', risk: 'create', ui: true, args: ['...'], input: obj({ name: str(300), image: bytes }, ['name', 'image']) },
    ({ name, image }) => {
      const png = Buffer.from(image)
      const isPng = png.length > 33 && png.length <= 150 * 1024 * 1024 && png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      const [width, height] = isPng ? pngSize(png) : [0, 0]
      if (!(width > 0 && height > 0 && width * height <= MAX_PIXELS)) throw new Error(tr('I could not open this image. Use PNG, JPG or WEBP.'))
      const file = `Frames_photo_${createHash('sha256').update(png).digest('hex').slice(0, 16)}.png`
      const before = keptEntry(file)
      if (before) return before
      writeFileSync(outputFile(file), png)
      const title = path.basename(String(name)).replace(/\.[a-z0-9]{1,5}$/i, '').slice(0, 200).trim() || tr('Photo')
      /** @type {Entry} */
      const entry = { file, prompt: title, tool: 'photo', seed: 0, steps: 0, cfg: 0, model: '', width, height, seconds: 0, at: Date.now() }
      addHistory([entry])
      return entry
    },
  )
  // Conversas do Agente e o que ele lembra, no disco (<FRAMES_HOME>/data/frames-agent.json): fechar o app não apaga a conversa, e a
  // lista "Lembrar" (preferências que a pessoa pediu, como "posts em 4:5") vale para as próximas. Até MAX_CHATS conversas.
  const agentFile = path.join(data, 'frames-agent.json')
  /** @returns {{ memory: string[], chats: { id: string, title: string, at: number, turns: unknown[] }[] }} */
  function readAgentData() {
    try {
      const d = JSON.parse(readFileSync(agentFile, 'utf8'))
      return {
        memory: Array.isArray(d?.memory) ? d.memory.filter((/** @type {unknown} */ m) => typeof m === 'string').slice(0, MAX_MEMORY) : [],
        chats: Array.isArray(d?.chats) ? d.chats.filter((/** @type {any} */ x) => x && typeof x.id === 'string' && Array.isArray(x.turns)) : [],
      }
    } catch {
      return { memory: [], chats: [] }
    }
  }
  action('frames:agent-chats', { name: 'agent.chats', description: 'The saved agent chats (newest first, titles only), what the agent remembers, and the newest chat.', risk: 'read', ui: true, input: obj() }, () => {
    const d = readAgentData()
    const chats = d.chats.sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
    return { memory: d.memory, chats: chats.map(x => ({ id: x.id, title: String(x.title ?? '').slice(0, 80), at: x.at ?? 0 })), last: chats[0] ? { id: chats[0].id, turns: chats[0].turns } : null }
  })
  action('frames:agent-chat', { name: 'agent.chat', description: 'One saved agent chat.', risk: 'read', ui: true, args: ['...'], input: obj({ id: str(60) }, ['id']) }, ({ id }) => {
    const chat = readAgentData().chats.find(x => x.id === id)
    return chat ? { id: chat.id, turns: chat.turns } : null
  })
  action(
    'frames:agent-chat-save',
    { name: 'agent.chat-save', description: 'Save an agent chat and what the agent remembers.', risk: 'create', ui: true, args: ['...'], input: obj({ id: str(60), title: str(200), turns: list(anyObject, 400), memory: list(str(200), MAX_MEMORY) }, ['id', 'turns', 'memory']) },
    ({ id, title = '', turns, memory }) => {
      const d = readAgentData()
      const others = d.chats.filter(x => x.id !== id)
      let chats = (turns.length ? [{ id, title: String(title).slice(0, 80), at: Date.now(), turns }, ...others] : others).slice(0, MAX_CHATS)
      // Arquivo de até 4 MB: as conversas mais antigas saem primeiro.
      while (chats.length > 1 && JSON.stringify(chats).length > 4_000_000) chats = chats.slice(0, -1)
      mkdirSync(data, { recursive: true })
      writeWhole(agentFile, JSON.stringify({ memory, chats }))
    },
  )
  action('frames:agent-chat-delete', { name: 'agent.chat-delete', description: 'Delete a saved agent chat (its images stay in the history).', risk: 'destructive', ui: true, args: ['...'], input: obj({ id: str(60) }, ['id']) }, ({ id }) => {
    const d = readAgentData()
    writeWhole(agentFile, JSON.stringify({ memory: d.memory, chats: d.chats.filter(x => x.id !== id) }))
  })
  action('frames:agent-chats-clear', { name: 'agent.chats-clear', description: 'Delete every saved agent chat (the images and what the agent remembers stay).', risk: 'destructive', ui: true, input: obj() }, () =>
    writeWhole(agentFile, JSON.stringify({ memory: readAgentData().memory, chats: [] })),
  )
  // Ajustes lê sem acordar o motor.
  action('frames:agent-web', { name: 'agent.web-status', description: 'Whether the agent may look things up on Wikipedia.', risk: 'read', ui: true, input: obj() }, () => readSettings().agentWeb)
  action('frames:set-agent-web', { name: 'agent.web', description: 'Let the agent look things up on Wikipedia, or not.', risk: 'system', ui: true, args: ['on'], input: obj({ on: bool }) }, ({ on }) => {
    writeSettings({ ...readSettings(), agentWeb: !!on })
    writeLog(`Agent: Wikipedia lookups ${on ? 'on' : 'off'}.`)
  })
  // A fonte que o agente consultou: só artigo da Wikipédia abre no navegador.
  action('frames:agent-source', { name: 'agent.source', description: 'Open the Wikipedia article the agent used, in the browser.', risk: 'read', ui: true, args: ['url'], input: obj({ url: str(500) }, ['url']) }, async ({ url }) => {
    if (!isWikiUrl(url)) throw new Error(tr('Invalid request.'))
    await shell.openExternal(String(url))
  })
  const agentMessage = obj({ role: oneOf(['person', 'agent']), text: str(2000) }, ['role', 'text'])
  // Pino numerado na imagem aberta: x e y de 0 a 1.
  const agentPin = obj({ n: int(1, 9), x: num(0, 1), y: num(0, 1) }, ['n', 'x', 'y'])
  action(
    'frames:agent-plan',
    {
      name: 'agent.plan',
      description: 'Turn a request in words into a short plan of FramesUI steps, with the local text model. Nothing runs until the person confirms.',
      risk: 'read',
      ui: true,
      args: ['...'],
      input: obj({ request: str(2000), open: orNull(str(300)), history: list(agentMessage, 12), turn: str(100), recent: list(str(300), MAX_RECENT), template: orNull(str(200)), memory: list(str(200), MAX_MEMORY), pins: list(agentPin, MAX_PINS) }, ['request']),
    },
    async ({ request, open, history = [], turn = '', recent = [], template = null, memory = [], pins = [] }) => {
      await boot()
      const text = String(request).trim()
      if (!text) throw new Error(tr('Write what you want.'))
      const brain = await agentBrain()
      if (!brain || !getEngine()) throw new Error(tr('The agent needs a local text model. Download any current image model first: they come with one.'))
      // A imagem aberta: só um resultado do histórico que ainda está no disco. O modelo que enxerga olha a imagem junto.
      const seen = keptEntry(open)
      const look = !!(seen && brain.sees && seen.kind !== 'video')
      const web = readSettings().agentWeb
      // Resultados do pedido anterior ("amplia a segunda"), na ordem: o que saiu do disco fica como null no lugar, para "a terceira"
      // continuar sendo a terceira que a pessoa viu.
      const before = /** @type {string[]} */ (recent).map(f => {
        const e = keptEntry(f)
        return e && e.kind !== 'video' ? e : null
      })
      const edit = await editInfo()
      /** @type {import('./agent.mjs').Situation} */
      const s = {
        lang: REPLY_LANGS[getLang()] ?? 'English',
        open: seen ? { title: seen.prompt, width: seen.width, height: seen.height, kind: seen.kind === 'video' ? 'video' : 'image' } : null,
        video: await videoReady(),
        history,
        seen: look,
        web,
        klein: !!edit && !edit.missing,
        recent: before.map(e => (e ? String(e.english ?? e.prompt ?? '') : null)),
        // O Anima lê tags (anime); os outros modelos atuais, frases.
        tags: /anima/i.test(String(template ?? '')),
        memory: /** @type {string[]} */ (memory),
        // Pinos só valem com uma imagem aberta.
        pins: seen && seen.kind !== 'video' ? /** @type {import('./agent.mjs').Pin[]} */ (pins) : [],
      }
      /** @param {Record<string, unknown>} event */
      const tell = event => send('frames:agent-live', { turn, ...event })
      if (look) tell({ type: 'look', title: seen?.prompt ?? '' })
      const job = track('agent:plan')
      try {
        const started = Date.now()
        const made = await makePlan(text, s, (system, prompt) => askBrain(brain, system, prompt, { images: look && seen ? [{ file: seen.file, cut: seen.tool === 'cutout' }] : [], job, live: t => {
            // A frase só aparece quando os passos começam: sem passos é pergunta, e quem responde é a passada seguinte.
            const now = peekPlan(t)
            if (/"steps"\s*:\s*\[\s*\{/.test(t)) tell({ type: 'text', ...now })
          } }), {
          lookup: web ? q => lookup(q, { signal: job.signal }) : undefined,
          onEvent: e => {
            if (e.type === 'lookup') writeLog('Agent: looked up a term on Wikipedia.')
            tell(e.type === 'repair' ? { type: 'repair' } : e)
          },
        })
        const ms = Date.now() - started
        writeLog(`Agent: plan with ${made.plan.steps.length} steps in ${ms} ms (${made.tries} tries, ${made.facts.length} lookups, ${brain.label}${look ? ', with the image' : ''}).`)
        /** A resposta de uma pergunta, escrita ao vivo; se não vier, vale a frase do plano. @param {string} short */
        const answer = async short => {
          try {
            const names = { edit: tr('Edit'), upscale: tr('Upscale'), cutout: tr('Remove background'), expand: tr('Expand'), relight: tr('Relight'), history: tr('History'), settings: tr('Settings'), carousel: tr('Carousel'), studio: tr('Studio'), sound: tr('Sound'), video: tr('Video'), attach: tr('Attach'), pins: tr('Pins'), paid: tr('Paid models'), lights: [tr('Golden hour'), tr('Cloudy day'), tr('Studio'), tr('Night'), tr('Neon'), tr('Spotlight')].join(', ') }
            const said = await askBrain(brain, answerSystem({ lang: s.lang, open: s.open, seen: look, web, names }), answerPrompt(text, history, s.lang, s.memory), {
              images: look && seen ? [{ file: seen.file, cut: seen.tool === 'cutout' }] : [],
              max: 500,
              job,
              live: t => tell({ type: 'text', reply: readAnswer(t), steps: [], lookup: null }),
            })
            return readAnswer(said) || short
          } catch (err) {
            if (job.signal.aborted) throw err
            writeLog(`Agent: answer failed: ${inEnglish(/** @type {Error} */ (err).message)}`)
            return short
          }
        }
        // Pediu o que não há: a resposta é da tela, no idioma dela.
        const reply =
          made.lack === 'open'
            ? tr('Open an image first (in the Image tab or the History), then ask again. Or ask for a new one.')
            : made.lack === 'video'
              ? tr('The video model is not on this computer yet: download it in the Video tab, then ask again.')
              : made.lack === 'klein'
                ? tr('This needs FLUX.2 Klein, the edit model: open Edit on any image to download it, then ask again.')
                : needsAnswer(made.plan, text)
                  ? await answer(made.plan.reply)
                  : made.plan.reply
        return { ...made.plan, reply, open: seen ? seen.file : null, recent: before.map(e => (e ? String(e.file) : null)), ms, brain: brain.label }
      } catch (err) {
        if (job.signal.aborted) throw new Error(tr('Canceled.'))
        if (err && typeof err === 'object' && 'planErrors' in err) {
          writeLog(`Agent: ${String(/** @type {any} */ (err).message)}`)
          throw new Error(tr('The agent could not turn that into steps. Try saying it another way.'))
        }
        throw err
      } finally {
        job.done()
      }
    },
  )
  // Um filme pela conversa (filmchat.mjs): o modelo diz se o pedido é um filme e o prepara; o roteiro e as etapas são do Studio.
  action(
    'frames:agent-film',
    {
      name: 'agent.film',
      description: 'Say whether a request asks for a short film and prepare it: the studio, the format, the length and one or two questions with answers to click.',
      risk: 'read',
      ui: true,
      args: ['...'],
      input: obj({ request: str(2000), sure: bool, history: list(agentMessage, 12) }, ['request']),
    },
    async ({ request, sure = false, history = [] }) => {
      await boot()
      const brain = await agentBrain()
      if (!brain || !getEngine()) throw new Error(tr('The agent needs a local text model. Download any current image model first: they come with one.'))
      const lang = REPLY_LANGS[getLang()] ?? 'English'
      const job = track('agent:film')
      try {
        const started = Date.now()
        // Duas respostas no máximo: sem nenhuma que preste, o pedido segue pelo caminho comum (ou, com a receita, sem perguntas).
        for (let tries = 1; tries <= 2; tries++) {
          const read = readFilmStart(await askBrain(brain, filmSystem({ lang, sure }), filmAsk(String(request), history, lang), { max: 700, job }), { sure, talked: history.length > 0 })
          if (!read) continue
          writeLog(`Agent: ${read.film ? `a ${read.kind} film with ${read.questions.length} questions` : 'not a film'} in ${Date.now() - started} ms (${tries} tries, ${brain.label}).`)
          return read
        }
        writeLog('Agent: could not read the film request.')
        return sure ? PLAIN_START : { film: false }
      } catch (err) {
        if (job.signal.aborted) throw new Error(tr('Canceled.'))
        throw err
      } finally {
        job.done()
      }
    },
  )
  // Antes de um passo que parte de um passo com várias imagens: o modelo olha todas e escolhe a melhor para seguir.
  action(
    'frames:agent-pick',
    {
      name: 'agent.pick',
      description: 'Look at several results and choose the best one for the next step of an agent plan.',
      risk: 'read',
      ui: true,
      args: ['...'],
      input: obj({ request: str(2000), next: str(300), files: list(str(300), MAX_SEEN) }, ['request', 'next', 'files']),
    },
    async ({ request, next, files }) => {
      await boot()
      const brain = await agentBrain(EYES)
      const kept = /** @type {string[]} */ (files).map(f => keptEntry(f))
      if (!brain?.sees || kept.length < 2 || kept.some(e => !e || e.kind === 'video')) return null
      const job = track('agent:pick')
      try {
        const answer = await askBrain(brain, pickSystem(REPLY_LANGS[getLang()] ?? 'English'), pickPrompt(String(request), String(next), kept.length), { images: kept.map(e => ({ file: String(e?.file), cut: e?.tool === 'cutout' })), max: 200, job })
        return readPick(answer, kept.length)
      } catch (err) {
        if (job.signal.aborted) throw new Error(tr('Canceled.'))
        writeLog(`Agent: pick failed: ${inEnglish(/** @type {Error} */ (err).message)}`)
        return null
      } finally {
        job.done()
      }
    },
  )
  // Depois do plano: o modelo olha o que saiu, diz como ficou e sugere o próximo passo. Sem modelo que enxerga: nada.
  action(
    'frames:agent-review',
    {
      name: 'agent.review',
      description: 'Look at the results of an agent plan and say how they came out, with follow-up suggestions.',
      risk: 'read',
      ui: true,
      args: ['...'],
      input: obj({ request: str(2000), steps: list(str(400), MAX_STEPS), files: list(str(300), MAX_STEPS * 4), turn: str(100) }, ['request', 'steps', 'files']),
    },
    async ({ request, steps, files, turn = '' }) => {
      await boot()
      const brain = await agentBrain(EYES)
      if (!brain?.sees) return null
      const kept = /** @type {string[]} */ (files).map(f => keptEntry(f))
      const images = kept.flatMap(e => (e && e.kind !== 'video' ? [{ file: e.file, cut: e.tool === 'cutout' }] : [])).slice(-MAX_SEEN)
      const job = track('agent:review')
      try {
        const answer = await askBrain(brain, reviewSystem(REPLY_LANGS[getLang()] ?? 'English', await videoReady()), reviewPrompt(String(request), steps.map(String), images.length, REPLY_LANGS[getLang()] ?? 'English'), {
          images,
          max: 400,
          job,
          live: t => send('frames:agent-live', { turn, type: 'review', reply: peekPlan(t).reply }),
        })
        return readReview(answer)
      } catch (err) {
        if (job.signal.aborted) throw new Error(tr('Canceled.'))
        writeLog(`Agent: review failed: ${inEnglish(/** @type {Error} */ (err).message)}`)
        return null
      } finally {
        job.done()
      }
    },
  )
  action('frames:agent-cancel', { name: 'agent.cancel', description: 'Stop what the agent is thinking about.', risk: 'create', ui: true, input: obj() }, () => {
    // Plano, escolha e conferência: cada um com a sua chave, e Parar cancela o que estiver rodando.
    for (const [key, job] of jobs) {
      if (!key.startsWith('agent:')) continue
      job.ctrl.abort()
      if (job.id) void cancelEngineJob(job.id)
    }
  })
  // Um passo do plano já confirmado: a janela resolve "from" (o arquivo da imagem aberta ou do passo anterior) e o manda aqui.
  createAction(
    'frames:agent-step',
    {
      name: 'agent.step',
      description: 'Run one confirmed step of an agent plan, as the matching FramesUI action.',
      risk: 'create',
      ui: true,
      args: ['...'],
      input: obj({ step: anyObject, source: orNull(str(300)), template: orNull(str(200)), model: str(500), extra: list(obj({ file: str(300), kind: oneOf([...REF_KINDS]) }, ['file', 'kind']), 2), pins: list(agentPin, MAX_PINS) }, ['step']),
    },
    async ({ step, source, template, model, extra = [], pins = [] }, { job }) => {
      // O plano pode ter esperado o clique mais que os 10 minutos do motor: sem ele, o SAM e a tradução não rodariam.
      await boot()
      // A pessoa mudou o texto do passo antes de rodar, talvez no idioma dela: vai para o inglês antes da conferência.
      if (step?.edited) {
        for (const k of ['prompt', 'change', 'text', 'style', 'scene']) {
          if (typeof step[k] !== 'string' || !step[k].trim()) continue
          step[k] = await job.english(step[k], String(template ?? EDIT_TEMPLATE), { edit: k === 'change' })
          // Tradução desligada em Ajustes (ou sem modelo de texto): o texto ficou no idioma da pessoa.
          if (looksForeign(step[k])) throw new Error(tr('Write the step in English, or turn on translation in Settings.'))
        }
        delete step.edited
      }
      // O passo passa de novo pela conferência do plano, sozinho: "from" já virou o arquivo (e as imagens a mais, extra).
      const alone = { ...step, ...(step?.from !== undefined ? { from: 'open' } : {}) }
      delete alone.with
      const more = /** @type {{ file: string, kind: string }[]} */ (extra).map(x => ({ file: path.basename(String(x.file)), kind: x.kind }))
      if (more.some(x => !keptEntry(x.file))) throw new Error(tr('That image is no longer in the history.'))
      // Passo sem "from" não parte de nada: um arquivo mandado junto é ignorado (um vídeo viraria o primeiro quadro).
      const file = source && step?.from !== undefined ? path.basename(String(source)) : null
      const entry = file ? readHistory().find(e => e.file === file) : null
      if (file && (!entry || !existsSync(outputFile(file)))) throw new Error(tr('That image is no longer in the history.'))
      const read = readPlan(JSON.stringify({ reply: '-', steps: [alone] }), {
        lang: 'English',
        open: entry ? { title: entry.prompt, width: entry.width, height: entry.height, kind: entry.kind === 'video' ? 'video' : 'image' } : null,
        video: await videoReady(),
      })
      if (!read.plan) throw new Error(`${tr('Invalid request.')} ${(read.errors ?? []).join(' ')}`)
      const call = toAction(read.plan.steps[0], file, { template, model, size: entry ? [entry.width, entry.height] : null, extra: more })
      // Primeiro quadro do vídeo: o resultado do histórico vai à pasta de entrada do motor com o limite de resultado do FramesUI
      // (uma imagem ampliada 4x passa dos 25 MB de foto de fora) e o vídeo recebe o nome.
      if (call.frame) {
        await boot()
        call.input.imageName = await uploadImage(new Uint8Array(readFileSync(outputFile(call.frame))), 'frames_agente', 200)
      }
      // Edição de uma coisa só ("the cup"): com o SAM no PC, ele acha a coisa e ela vira a pintura, e a edição ganha o recorte e
      // o zoom do Editar. Sem o SAM, ou se ele não achar, a edição vale para a imagem toda, como antes.
      // Antes do SAM (1,75 GB na placa), o que já recusaria a edição: Klein fora do PC ou imagem grande demais.
      if (call.name === 'tools.edit' && call.place && file && entry && entry.width * entry.height <= MAX_PIXELS && !(await editInfo())?.missing) {
        // "pin 2": o pino que a pessoa pôs na imagem (o SAM acha o objeto naquele ponto).
        const pin = /^pin (\d)$/i.exec(call.place)
        const at = pin ? /** @type {import('./agent.mjs').Pin[]} */ (pins).find(p => p.n === Number(pin[1])) : null
        const paint = await placePaint(file, at ? { x: at.x * entry.width, y: at.y * entry.height } : call.place, job).catch(err => {
          const text = err instanceof Error ? err.message : String(err)
          if (text === tr('Generation canceled.')) throw err // Parar vale também durante a busca
          writeLog(`Agent: could not find "${call.place}": ${inEnglish(text)}`)
          return null
        })
        if (paint) call.input.paint = paint
      }
      // Fundo novo: precisa de um recorte. Se o passo parte de uma imagem que não é recorte, recorta antes (fica no Histórico também).
      // Um fundo novo sobre outro fundo novo parte do mesmo recorte (recortar a imagem composta apagaria o fundo que se quer trocar).
      /** @type {Entry | null} */
      let made = null
      if (call.cutFirst && entry?.tool === 'backdrop' && entry.parent && keptEntry(entry.parent)?.tool === 'cutout') call.input.file = entry.parent
      else if (call.cutFirst && entry?.tool !== 'cutout') {
        made = /** @type {Entry} */ (await actions.call('tools.cutout', { file }, { origin: 'agent', job, confirm: askWindow }))
        call.input.file = made.file
      }
      const result = await actions.call(call.name, call.input, { origin: 'agent', job, confirm: askWindow })
      // O recorte feito no caminho vai para o Histórico da tela também (byproduct: não é o resultado do passo).
      return made ? [result, { ...made, byproduct: true }] : result
    },
  )

  /**
   * A pintura de uma edição do Agente: a coisa descrita, achada pelo SAM 3.1 na imagem do histórico (PNG, branco onde mudar).
   * Null sem o SAM, ou quando a máscara não serve (vazia, ou quase a imagem toda).
   * place: em inglês ("the cup"), ou o ponto de um pino, em pixels da imagem.
   * @param {string} file @param {string | { x: number, y: number }} place @param {{ run: (graph: Record<string, unknown>) => Promise<{ outputs: Awaited<ReturnType<RunGraph>> }> }} job
   */
  async function placePaint(file, place, job) {
    const have = await installed(['checkpoints'])
    if (!have.get('checkpoints')?.has(PICK_MODEL.name)) return null
    const image = await uploadImage(new Uint8Array(readFileSync(outputFile(file))), 'frames_agente', 200)
    /** @type {Awaited<ReturnType<RunGraph>>} */
    let outputs
    try {
      ;({ outputs } = await job.run(typeof place === 'string' ? findPrompt(image, place) : objectPrompt(image, place.x, place.y)))
    } finally {
      rmSync(path.join(inputDir, image), { force: true }) // a cópia só servia à busca (a edição manda a dela)
    }
    const mask = outputs.find(o => /\.png$/i.test(o.filename))
    if (!mask) return null
    const { data, width, height } = pixelsOf(mask.bytes)
    let on = 0
    for (let i = 0; i < data.length; i += 4) if (data[i] > 127) on++
    const share = on / (width * height)
    writeLog(`Agent: found ${typeof place === 'string' ? `"${place}"` : 'the pin'} on ${Math.round(share * 1000) / 10}% of the image.`)
    return share > 0.002 && share < 0.9 ? new Uint8Array(mask.bytes) : null
  }

}

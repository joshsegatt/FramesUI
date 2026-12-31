// @ts-check
// FramesUI MCP, o lado do app (src/engine/mcp.mjs, src/mcp/): agentes de fora (Claude Code, Claude Desktop, Cursor…) usam as ações
// do registro por um named pipe, só depois de provar o token guardado na pasta de configurações. Desligado por padrão. Ler e criar
// passam; baixar, apagar e mudar ajustes esperam a pessoa permitir na janela. Gerações entram na mesma fila da janela e aparecem nela.
// O processo principal (main.mjs) entrega aqui o que é dele: a janela, o registro de ações, a fila e o histórico.
import { randomUUID } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import nodeNet from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { app, nativeImage } from 'electron'
import { inEnglish, tr } from '../i18n.mjs'
import { cmdShim, shShim } from '../cli/args.mjs'
import { acceptLink, dropToken, newToken, pipeName, readLines, readToken, writeLine } from '../mcp/link.mjs'
import { ActionError, bool, check, obj, str } from './actions.mjs'
import { createMcpServer, filmTexts, hints, progressText, unsafeTarget } from './mcp.mjs'

/** @typedef {import('./history.mjs').Entry} Entry */
const MAX_ACTIVITY = 200
/** Quanto a janela espera a pessoa responder um pedido do agente: sem resposta, nega. */
const ASK_MS = 2 * 60_000
/** Ligações abertas ao mesmo tempo (agentes e tentativas). */
const MAX_LINKS = 8
/** @typedef {{ at: number, tool: string, outcome: string, ms: number, message?: string }} Activity */

/**
 * Liga o MCP ao app: registra as ações da página Agentes e devolve como ligar e desligar o servidor.
 * @param {{
 *   data: string, userData: string, formats: string[],
 *   writeLog: (line: string) => void, send: (channel: string, payload: unknown) => void,
 *   getWin: () => import('electron').BrowserWindow | undefined, showWindow: () => void,
 *   actions: ReturnType<typeof import('./actions.mjs').createActions>, creates: Set<string>, action: (channel: string, def: any, fn: (input: any) => any) => void,
 *   startCreate: (runId: unknown, fn: (job: any) => Promise<unknown>, listen?: (ev: Record<string, unknown>) => void) => Promise<unknown>,
 *   startWork: () => void, endWork: () => void,
 *   readHistory: () => Entry[], outputFile: (name: unknown) => string, forScreen: (list: Entry[]) => unknown[],
 *   readSettings: () => { mcp: boolean }, writeSettings: (s: any) => void,
 * }} deps
 */
export function mcpHost({ data, userData, formats, writeLog, send, getWin, showWindow, actions, creates, action, startCreate, startWork, endWork, readHistory, outputFile, forScreen, readSettings, writeSettings }) {
  const activityFile = path.join(data, 'mcp-activity.json')
  /** @returns {Activity[]} */
  const readActivity = () => {
    try {
      const list = JSON.parse(readFileSync(activityFile, 'utf8'))
      return Array.isArray(list) ? list.slice(0, MAX_ACTIVITY) : []
    } catch {
      return []
    }
  }
  /** @type {Activity[] | null} */
  let activity = null
  /** @param {string} tool @param {string} outcome @param {number} ms @param {string} [message] */
  const noteActivity = (tool, outcome, ms, message) => {
    activity ??= readActivity()
    const item = { at: Date.now(), tool, outcome, ms, ...(message ? { message: message.slice(0, 300) } : {}) }
    activity.unshift(item)
    activity.length = Math.min(activity.length, MAX_ACTIVITY)
    try {
      mkdirSync(data, { recursive: true })
      writeFileSync(activityFile, JSON.stringify(activity))
    } catch {
      // disco cheio: a lista fica só na memória
    }
    writeLog(`MCP: ${tool} ${outcome} in ${ms} ms${message ? `: ${message.slice(0, 200)}` : ''}`)
    send('frames:agent-activity', item)
  }

  /** Entrada do pedido para mostrar na janela: sem os bytes das fotos e curta. @param {unknown} input */
  const shortInput = input =>
    JSON.stringify(input, (_k, v) => (v instanceof Uint8Array ? `<${v.length} bytes>` : typeof v === 'string' && v.length > 200 ? `${v.slice(0, 200)}…` : v))?.slice(0, 600) ?? ''
  /** As fotos e os vídeos de um pedido, pequenos, para a pessoa ver de quem é a autorização; unseen: quantos não dá para mostrar. @param {unknown} input */
  async function facesIn(input) {
    /** @type {import('electron').NativeImage[]} */
    const found = []
    const look = async (/** @type {unknown} */ v) => {
      if (v instanceof Uint8Array) found.push(nativeImage.createFromBuffer(Buffer.from(v)))
      else if (typeof v === 'string' && v.length < 300 && /\.\w{2,4}$/.test(v)) {
        const file = [path.join(data, 'input', path.basename(v)), outputFile(v)].find(f => existsSync(f))
        if (file) found.push(await nativeImage.createThumbnailFromPath(file, { width: 320, height: 320 }).catch(() => nativeImage.createEmpty()))
      } else if (v && typeof v === 'object') for (const x of Object.values(v)) await look(x)
    }
    await look(input)
    const seen = found.filter(i => !i.isEmpty()).slice(0, 4)
    const photos = seen.map(i => `data:image/jpeg;base64,${i.resize({ height: 160 }).toJPEG(80).toString('base64')}`)
    return { photos, unseen: found.length - seen.length }
  }
  /** @type {Map<string, (ok: boolean) => void>} */
  const asks = new Map()
  /**
   * O agente pediu algo que só a pessoa decide: um cartão na janela, que vem para a frente. Sem janela ou sem resposta, nega.
   * @param {Omit<import('./actions.mjs').ActionDef, 'handler'>} def @param {any} input
   */
  async function askWindow(def, input) {
    const win = getWin()
    if (!win || win.isDestroyed()) return false
    const id = randomUUID()
    // Inteiro, sem cortar: é o que a pessoa está permitindo (unsafeTarget já recusou nome com caminho ou caractere escondido).
    const what = String(input?.name ?? input?.link ?? input?.file ?? input?.id ?? input?.setting ?? '')
    const title =
      def.risk === 'download'
        ? tr('An agent wants to download {0}', what)
        : def.risk === 'destructive'
          ? tr('An agent wants to delete {0}', what)
          : def.risk === 'create'
            ? tr('An agent wants to use a photo or a video of a person')
            : tr('An agent wants to change a setting: {0}', def.name)
    const files = def.risk === 'create' ? await facesIn(input) : { photos: [], unseen: 0 }
    if (win.isDestroyed()) return false
    showWindow()
    win.flashFrame(true)
    send('frames:agent-ask', { id, risk: def.risk, title, action: def.name, detail: shortInput(input), ...files })
    return new Promise(resolve => {
      const timer = setTimeout(() => finish(false), ASK_MS)
      /** @param {boolean} ok */
      const finish = ok => {
        clearTimeout(timer)
        asks.delete(id)
        send('frames:agent-ask-done', { id })
        writeLog(`MCP: the person ${ok ? 'allowed' : 'did not allow'} ${def.name}.`)
        resolve(ok)
      }
      asks.set(id, finish)
    })
  }

  /** Entradas do histórico num resultado (uma ou várias). @param {unknown} result @returns {Entry[]} */
  const entriesOf = result => /** @type {Entry[]} */ ([result].flat().filter(e => e && typeof e === 'object' && 'file' in e && 'at' in e && 'seed' in e))
  /** Para o agente: sem o pedido ao motor, sem o texto de um plano de filme e com o caminho do arquivo (ele roda neste PC, com a mesma pessoa). @param {Entry} e */
  const forAgent = (e, isFilm = filmTexts(readHistory())) => {
    const { graph: _, ...rest } = e
    if (isFilm(e)) Object.assign(rest, { prompt: 'Text not shown to agents: it is from a Studio film (film_state has the script) or from a result whose original is gone.', english: undefined })
    return { ...rest, path: outputFile(e.file) }
  }
  /** O nome inteiro de um arquivo da pasta de entrada chamado pelo nome curto do Windows. @param {string} short */
  const longName = short => {
    try {
      return path.basename(realpathSync.native(path.join(data, 'input', short)))
    } catch {
      return short // não existe
    }
  }
  let agentRuns = 0
  /**
   * Chama uma ação para o agente: as que geram entram na fila da janela (e aparecem nela), avisam o andamento ao agente e param se
   * ele desistir; o erro volta em inglês.
   * @param {string} name @param {any} input @param {import('./mcp.mjs').CallOpts} [opts]
   */
  async function mcpCall(name, input, opts) {
    startWork()
    try {
      /** @type {import('./actions.mjs').CallContext} */
      const ctx = { origin: 'mcp', confirm: askWindow }
      // O alvo que a pessoa vê no cartão é o que a ação usa: nada de caminho escondido no nome (revisão de segurança).
      const unsafe = unsafeTarget(name, input, longName)
      if (unsafe) throw new ActionError('invalid', `Invalid input for ${name}: ${unsafe}`, [unsafe])
      if (name === 'history.graph') {
        // Fora do Histórico, a ação leria o pedido gravado no arquivo, que o Windows acha com o nome em qualquer caixa.
        const entry = readHistory().find(e => e.file === path.basename(String(input?.file ?? '')))
        if (!entry) throw new ActionError('invalid', 'That result is not in the history.', [])
        if (filmTexts(readHistory())(entry)) throw new ActionError('invalid', 'The request of this result is not shown to agents: it is from a Studio film (film_state has the script) or from a result whose original is gone.', [])
      }
      if (!creates.has(name)) return await actions.call(name, input, { ...ctx, progress: opts?.progress })
      // Entrada errada não chega a aparecer na fila.
      const def = actions.list().find(d => d.name === name)
      const errors = def ? check(def.input, input) : []
      if (errors.length) throw new ActionError('invalid', `Invalid input for ${name}: ${errors.join('; ')}`, errors)
      const run = `agent-${Date.now().toString(36)}-${++agentRuns}`
      let gone = false
      opts?.onCancel(() => {
        gone = true
        void actions.call('job.cancel', { run }, { origin: 'ui' }).catch(() => {})
      })
      // A pergunta vem antes da fila: lá dentro, o que a pessoa pedisse na janela esperaria a resposta dela a um agente.
      if (def && input?.consent === true) {
        opts?.progress?.('Waiting for the person to answer in the FramesUI window')
        if (!(await askWindow(def, input))) throw new ActionError('denied', `${name} needs the person to allow it in the FramesUI window.`)
        if (gone) throw new ActionError('denied', 'Canceled.')
        ctx.confirm = () => true
      }
      const about = String(input?.prompt ?? input?.text ?? input?.style ?? input?.name ?? input?.file ?? '').slice(0, 200)
      send('frames:agent-run', { run, view: name.startsWith('video.') || name.startsWith('sound.') ? 'video' : 'image', label: tr('Agent: {0}', about) })
      opts?.progress?.('Waiting in the queue')
      try {
        const result = await startCreate(
          run,
          job => actions.call(name, input, { ...ctx, job }),
          ev => {
            const text = progressText(ev)
            if (text) opts?.progress?.(text)
          },
        )
        send('frames:agent-done', { run, entries: forScreen(entriesOf(result)) })
        return result
      } catch (err) {
        send('frames:agent-done', { run, error: err instanceof Error ? err.message : String(err) })
        throw err
      }
    } catch (err) {
      if (err instanceof Error) err.message = inEnglish(err.message)
      throw err
    } finally {
      endWork()
    }
  }
  /** @param {string} _name @param {unknown} result @returns {import('./mcp.mjs').Content[]} */
  const present = (_name, result) => {
    const entries = entriesOf(result)
    const isFilm = filmTexts(entries.length ? readHistory() : [])
    const value = entries.length ? (Array.isArray(result) ? entries.map(e => forAgent(e, isFilm)) : forAgent(entries[0], isFilm)) : result
    return [{ type: 'text', text: value === undefined ? 'Done.' : JSON.stringify(value) }]
  }
  /** Miniatura de um resultado para o agente enxergar: no máximo 1024 px, em JPEG. @param {string} file */
  async function thumbnail(file) {
    let image = /\.(png|jpe?g)$/i.test(file) ? nativeImage.createFromPath(file) : nativeImage.createEmpty()
    if (image.isEmpty()) image = await nativeImage.createThumbnailFromPath(file, { width: 1024, height: 1024 })
    const { width, height } = image.getSize()
    const scale = Math.min(1, 1024 / Math.max(width, height, 1))
    if (scale < 1) image = image.resize({ width: Math.round(width * scale), height: Math.round(height * scale), quality: 'good' })
    return image.toJPEG(85).toString('base64')
  }
  /** @type {import('./mcp.mjs').ExtraTool[]} */
  const agentTools = [
    {
      name: 'history_search',
      description: 'Find results in the FramesUI history, newest first: text in the prompt or model, kind, favorites. Each entry has the path of its file.',
      risk: 'read',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', maxLength: 200 },
          kind: { enum: ['image', 'video', 'audio'] },
          favorites: { type: 'boolean' },
          limit: { type: 'integer', minimum: 1, maximum: 50 },
          offset: { type: 'integer', minimum: 0 },
        },
        additionalProperties: false,
      },
      run: args => {
        const query = String(args?.query ?? '').toLowerCase().trim()
        const isFilm = filmTexts(readHistory())
        const found = readHistory().filter(
          e =>
            (!args?.kind || (e.kind ?? 'image') === args.kind) /* imagem não tem kind */ &&
            (!args?.favorites || e.fav) &&
            (!query || [...(isFilm(e) ? [] : [e.prompt, e.english]), e.model, e.file].some(s => String(s ?? '').toLowerCase().includes(query))),
        )
        const offset = Math.max(0, Math.round(Number(args?.offset)) || 0)
        const limit = Math.min(50, Math.max(1, Math.round(Number(args?.limit)) || 20))
        return [{ type: 'text', text: JSON.stringify({ total: found.length, offset, entries: found.slice(offset, offset + limit).map(e => forAgent(e, isFilm)) }) }]
      },
    },
    {
      name: 'history_image',
      description: 'Look at a result from the history (a video shows its first frame, a song only its details), with its details.',
      risk: 'read',
      inputSchema: { type: 'object', properties: { file: { type: 'string', maxLength: 300 } }, required: ['file'], additionalProperties: false },
      run: async args => {
        const name = path.basename(String(args?.file ?? ''))
        const entry = readHistory().find(e => e.file === name)
        if (!entry || !existsSync(outputFile(name))) throw new Error('That result is not in the history.')
        if (entry.kind === 'audio') return [{ type: 'text', text: JSON.stringify(forAgent(entry)) }]
        return [
          { type: 'image', data: await thumbnail(outputFile(name)), mimeType: 'image/jpeg' },
          { type: 'text', text: JSON.stringify(forAgent(entry)) },
        ]
      },
    },
  ]

  /** @type {import('node:net').Server | null} */
  let mcpServer = null
  /** Ligações abertas e as já provadas (agentes ligados). */
  const mcpSockets = new Set()
  const mcpLinked = new Set()
  const tellLinks = () => send('frames:agent-links', mcpLinked.size)
  function startMcp() {
    if (mcpServer) return
    if (!readToken(userData)) newToken(userData)
    const server = nodeNet.createServer(socket => {
      if (mcpSockets.size >= MAX_LINKS) return socket.destroy()
      mcpSockets.add(socket)
      socket.on('error', () => {})
      socket.on('close', () => {
        mcpSockets.delete(socket)
        if (mcpLinked.delete(socket)) tellLinks()
      })
      const token = readToken(userData)
      if (!token) return socket.destroy()
      acceptLink(socket, token).then(
        () => {
          mcpLinked.add(socket)
          tellLinks()
          writeLog('MCP: an agent connected.')
          const mcp = createMcpServer({
            defs: () => actions.list(),
            tips: hints(formats),
            extra: agentTools,
            call: mcpCall,
            present,
            onCall: noteActivity,
            version: app.getVersion(),
            notify: msg => !socket.destroyed && writeLine(socket, msg),
          })
          readLines(
            socket,
            msg =>
              void mcp
                .handle(msg)
                .then(reply => reply && !socket.destroyed && writeLine(socket, reply))
                .catch(err => writeLog(`MCP: ${err instanceof Error ? err.message : String(err)}`)),
            err => {
              writeLog(`MCP: ${err.message}`)
              socket.destroy()
            },
          )
        },
        err => writeLog(`MCP: connection refused (${err.message})`),
      )
    })
    server.on('error', err => {
      writeLog(`MCP: ${err.message}`)
      if (mcpServer === server) mcpServer = null
    })
    const name = pipeName(userData)
    // Socket do Linux que sobrou de um FramesUI que caiu: o arquivo impede de escutar de novo (um FramesUI só por perfil).
    if (process.platform !== 'win32') rmSync(name, { force: true })
    server.listen(name, () => process.platform !== 'win32' && chmodSync(name, 0o600))
    mcpServer = server
    writeLog('MCP: on.')
  }
  function stopMcp() {
    mcpServer?.close()
    mcpServer = null
    for (const s of mcpSockets) /** @type {import('node:net').Socket} */ (s).destroy()
    mcpSockets.clear()
    mcpLinked.clear()
    // Ponte já configurada não liga mais até a pessoa ligar de novo (um token novo).
    dropToken(userData)
    for (const finish of asks.values()) finish(false)
    writeLog('MCP: off.')
  }
  /** Arquivo de src fora do pacote (asarUnpack): o executável em modo Node lê o arquivo direto. @param {...string} parts */
  const unpacked = (...parts) => path.join(import.meta.dirname, '..', ...parts).replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`)
  // AppImage: o app roda de uma pasta montada que muda a cada abertura. A ponte e a CLI vão para uma pasta fixa do perfil (copiadas a
  // cada abertura, para acompanhar as versões) e rodam pelo arquivo .AppImage, que não muda de lugar.
  /** @type {{ exe: string, script: (...parts: string[]) => string } | null} */
  let ran = null
  const runner = () => (ran ??= copyRunner())
  const copyRunner = () => {
    if (!process.env.APPIMAGE) return { exe: process.execPath, script: unpacked }
    const root = path.join(userData, 'bin')
    for (const sub of ['mcp', 'cli']) {
      mkdirSync(path.join(root, sub), { recursive: true })
      for (const f of readdirSync(unpacked(sub))) if (f.endsWith('.mjs')) copyFileSync(unpacked(sub, f), path.join(root, sub, f))
    }
    return { exe: process.env.APPIMAGE, script: (/** @type {string[]} */ ...parts) => path.join(root, ...parts) }
  }
  /** Como ligar um agente: o trecho para o arquivo de configuração e a linha do Claude Code, com os caminhos deste PC. */
  function mcpSetup() {
    const run = runner()
    const script = run.script('mcp', 'stdio.mjs')
    /** @type {Record<string, string>} */
    const env = { ELECTRON_RUN_AS_NODE: '1', FRAMES_MCP_DIR: userData, ...(app.isPackaged ? {} : { FRAMES_MCP_APP: app.getAppPath() }) }
    const json = JSON.stringify({ mcpServers: { framesui: { command: run.exe, args: [script], env } } }, null, 2)
    const claude = `claude mcp add framesui --scope user ${Object.entries(env)
      .map(([k, v]) => `-e "${k}=${v}"`)
      .join(' ')} -- "${run.exe}" "${script}"`
    return { json, claude }
  }
  // FramesUI CLI (src/cli): o framesui.cmd numa pasta que já está no PATH do Windows 10 e 11, sem administrador nem instalador
  // (a desinstalação do app apaga o arquivo, build/installer.nsh); no Linux, o script framesui em ~/.local/bin, que as distribuições
  // põem no PATH. FRAMES_TEST_CLI_DIR: as provas instalam numa pasta à parte.
  const win = process.platform === 'win32'
  const cliFile = () =>
    path.join(process.env.FRAMES_TEST_CLI_DIR || (win ? path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WindowsApps') : path.join(os.homedir(), '.local', 'bin')), win ? 'framesui.cmd' : 'framesui')
  const cliState = () => ({ installed: existsSync(cliFile()), file: cliFile() })
  const agentsState = () => ({ on: readSettings().mcp, links: mcpLinked.size, setup: mcpSetup(), cli: cliState(), activity: (activity ??= readActivity()).slice(0, 50) })
  action(
    'frames:cli-install',
    { name: 'cli.install', description: 'Install or remove the framesui command (a framesui.cmd in a folder on the PATH).', risk: 'system', ui: true, args: ['on'], input: obj({ on: bool }, ['on']) },
    ({ on }) => {
      const file = cliFile()
      if (on) {
        mkdirSync(path.dirname(file), { recursive: true })
        const run = runner()
        const shim = { exe: run.exe, script: run.script('cli', 'main.mjs'), dir: userData, appPath: app.isPackaged ? undefined : app.getAppPath() }
        writeFileSync(file, win ? cmdShim({ ...shim, env: process.env }) : shShim(shim), win ? undefined : { mode: 0o755 })
        writeLog('CLI: framesui command installed.')
      } else {
        rmSync(file, { force: true })
        writeLog('CLI: framesui command removed.')
      }
      return agentsState()
    },
  )
  action('frames:agents', { name: 'agents.state', description: 'Whether outside agents (MCP) are on, how to connect one, and what they did.', risk: 'read', ui: true, input: obj() }, agentsState)
  action(
    'frames:set-agents',
    { name: 'agents.set', description: 'Turn outside agents (MCP) on or off.', risk: 'system', ui: true, args: ['on'], input: obj({ on: bool }, ['on']) },
    ({ on }) => {
      writeSettings({ ...readSettings(), mcp: !!on })
      if (on) startMcp()
      else stopMcp()
      return agentsState()
    },
  )
  action(
    'frames:agent-answer',
    { name: 'agents.answer', description: "Answer an outside agent's request in the window: allow or not.", risk: 'system', ui: true, args: ['id', 'ok'], input: obj({ id: str(64), ok: bool }, ['id', 'ok']) },
    ({ id, ok }) => {
      asks.get(String(id))?.(ok === true)
    },
  )
  // askWindow: o FramesUI Agent da janela também pergunta à pessoa pelo mesmo cartão; close: fechar o app.
  return { startMcp, stopMcp, askWindow, close: () => mcpServer?.close() }
}

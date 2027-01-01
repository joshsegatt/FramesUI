// @ts-check
// FramesUI MCP: o servidor do Model Context Protocol (JSON-RPC 2.0, uma mensagem por linha) que agentes de fora (Claude Code,
// Claude Desktop, Cursor…) usam pela ponte src/mcp/stdio.mjs. As ferramentas são as ações do registro (src/engine/actions.mjs):
// o mesmo schema, o mesmo código e o mesmo controle de risco da janela. Aqui só a tradução de ida e volta; quem chama a ação,
// com a fila e a confirmação na janela, é o main.mjs.
// Sem a SDK oficial de propósito: o protocolo por stdio é pequeno e a parte que fala com agentes de fora é a mais sensível.

import { PERSON_PREFIX } from './director.mjs'

/** Versões do protocolo que este servidor fala; a mais nova primeiro. */
export const MCP_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']

/**
 * Ações que não viram ferramenta: internas da janela (ligar o motor, checagem da instalação, atualização), o idioma da tela,
 * listas grandes demais para um agente (o histórico inteiro e o catálogo de nós: history_search e templates_json servem) e o
 * editor de nós, que roda com a fila da aba Fluxo aberta.
 */
export const HIDDEN = new Set([
  'engine.boot',
  'setup.preflight',
  'update.state',
  'settings.language',
  'history.list',
  'flow.catalog',
  'flow.run',
  'flow.cancel',
  'extensions.for',
])

/** Dicas para o agente, somadas à descrição da ação. formats: os formatos de imagem que o app conhece. */
/** @param {string[]} formats @returns {Record<string, string>} */
export const hints = formats => {
  const format = `format: one of ${formats.join(', ')}.`
  const source = 'The image is file (the name of a result, from history_search), or image (base64 PNG, JPG or WEBP) with its width and height.'
  const result = 'Returns the new history entries, each with the path of its file; history_image shows one.'
  return {
    'image.generate': `Call image_models first and pass the name of an installed model (missing: 0) as template. ${format} quality: draft is faster. batch: 1 to 4 images. guide: a photo to follow (file from history_search, or image in base64 with width and height) and kind: edges (outline), depth or pose (people). ${result}`,
    'image.models': 'name is what image_generate takes as template; missing counts files still to download (models_download, with the person allowing it).',
    'video.upscale': `file: a video from history_search (kind video), up to one minute. factor: 2 or 4, up to 4K. ${result}`,
    'video.extend': `file: a video from history_search (kind video). prompt: what happens next. seconds: 1 to 5, added to the end. ${result}`,
    'video.generate': `Call video_status first: the video model must be installed. ${format} seconds: 2 to 5. ${result}`,
    'tools.edit': `${source} text: what to change. ${result}`,
    'tools.upscale': `${source} factor: 2 or 4. ${result}`,
    'tools.cutout': `${source} ${result}`,
    'tools.last-frame': `file: a video from history_search (kind video). ${result}`,
    'tools.loop': `file: a video from history_search (kind video). ${result}`,
    'image.reference': `Each ref is a file from history_search or a base64 image, with kind. ${format} ${result}`,
    'app.run': `name: a template from templates_list. images: { node id: { bytes: base64 } or { name: a name from image_upload } }; an input video (MP4 or MOV) goes there too, as bytes. A workflow that copies the movement of a video needs consent: true, only after the user says that everyone in the photo and in the video agreed to it; the user confirms it on a card in the FramesUI window. ${result}`,
    'image.upload': 'bytes: base64 PNG, JPG or WEBP. Returns the name to pass as imageName or in app_run images.',
    'models.download': 'The person must allow it in the FramesUI window; without an answer it is refused.',
    'models.link': 'Reads a page before downloading. pick: the id of one of files, when there are several; then file says the folder, the size and whether the site asks for a sign-in (locked).',
    'models.link-download': 'Call models_link first and pass the same link and pick. The person must allow it in the FramesUI window; without an answer it is refused.',
    'models.remove': 'The person must allow it in the FramesUI window.',
    'history.trash': 'Sends the file to the Recycle Bin. The person must allow it in the FramesUI window.',
    'film.rules': 'Call this first, then write the script yourself and pass it to film_write. studio: cinema, anime or drama. seconds: 10 to 30 in total.',
    'film.write': 'plan: the JSON object that film_rules describes. It is checked with the rules of the app; what is wrong comes back as a list and nothing is saved. Nothing is drawn yet: film_make makes the film, one step at a time.',
    'film.make': 'step: what film_state says in next. cast (the sheet of each character and place), storyboard (the first picture of each shot), videos (each shot filmed on this computer) and edit (the final cut). It takes minutes, videos the most, and answers when it ends; if your side stops waiting it goes on, and film_state shows it as making. Each result is checked by the app; look at the pictures with history_image before you go on to the videos. only: make one again, with the id of a character or place, or the number of a shot. A shot the person gave to a paid model is started only by the person.',
    'film.state': 'Without id: the list, newest first. With id: next is the step still to do; a character with photo: true comes from a photo of a real person, and what the app read in it is not shown; sheets, frame, video and film are files that history_image shows.',
    'job.cancel': 'run: the id that a generation returned while running, or from engine_status.',
  }
}

/**
 * Cita, em qualquer campo, a foto de uma pessoa guardada para um personagem? Ela é só do filme: um agente a pediria de volta quase igual, como
 * imagem de entrada. Sem diferenciar maiúsculas, como o Windows, que também abre um arquivo pelo nome curto ("FRAMES~1.JPG"): longName diz de quem ele é.
 * @param {unknown} v @param {(short: string) => string} longName @returns {boolean}
 */
const citesPerson = (v, longName) =>
  typeof v === 'string'
    ? [v, ...(v.match(/[^\\/\s"[\]]*~\d+(?:\.\w+)?/g) ?? []).map(longName)].some(s => s.toLowerCase().includes(`${PERSON_PREFIX}_`))
    : !!v && typeof v === 'object' && !ArrayBuffer.isView(v) && Object.values(v).some(x => citesPerson(x, longName))
/** O nome dessa foto também não volta ao agente: o pedido ao motor de uma folha o traz. @param {string} text */
const hidePerson = text => text.replace(new RegExp(`${PERSON_PREFIX}_[\\w-]+(?:\\.\\w+)?`, 'gi'), 'photo of a person')

/** Ferramentas com um texto próprio, que não herdam o do original. */
const OWN_TEXT = ['edit', 'extend', 'speak']
/**
 * Quais resultados levam o texto de um filme: ele descreve o elenco, e quem está nele pode ter vindo da foto de uma pessoa. O agente lê o
 * roteiro em film_state, onde essa descrição não vai. Vale para o que as ferramentas fizeram dele e herdou o texto, e para o mesmo texto
 * rodado na aba Fluxo. Sem a original no Histórico não dá para saber, e o texto também fica; original mais nova que a cópia é outro
 * resultado, com um nome que o motor usou de novo.
 * @param {import('./history.mjs').Entry[]} history @returns {(e: import('./history.mjs').Entry) => boolean}
 */
export function filmTexts(history) {
  const byFile = new Map(history.map(e => [e.file, e]))
  const texts = new Set(history.flatMap(e => (e.director ? [e.prompt, e.english] : [])).filter(Boolean))
  // O GIF e o último quadro de antes de 2027 não guardam de que vídeo vieram, só o texto dele.
  const videos = new Map(history.filter(e => e.kind === 'video').map(e => [e.prompt, e]))
  /** @param {import('./history.mjs').Entry} e @returns {boolean} */
  const isFilm = e => {
    if (e.director || texts.has(e.prompt) || texts.has(e.english)) return true
    if (OWN_TEXT.includes(e.tool ?? '')) return false
    if (!e.parent && (e.tool === 'loop' || e.tool === 'frame')) {
      const video = videos.get(e.prompt)
      return !video || isFilm(video)
    }
    if (!e.parent) return false
    const from = byFile.get(e.parent)
    return !from || from.at >= e.at || isFilm(from)
  }
  return isFilm
}

// Caracteres que enganam quem lê: de controle e de formato (inverter a direção do texto, largura zero).
const HIDDEN_CHARS = /[\p{Cc}\p{Cf}]/u
/**
 * O alvo que o agente nomeia precisa ser exatamente o que a pessoa vê no cartão e o que a ação usa. Sem isso, um nome com
 * espaços e "/../outro" mostra um arquivo e apaga outro (o cartão corta o texto, o caminho resolvido é outro).
 * Devolve o motivo da recusa, em inglês, ou null. file, imageName e again: só o nome do arquivo; name de modelo: o caminho
 * relativo do jeito que a lista de modelos mostra (subpasta sim, "." e ".." não).
 * @param {string} action @param {unknown} input @param {(short: string) => string} [longName] o nome inteiro de um nome curto do Windows
 * @returns {string | null}
 */
export function unsafeTarget(action, input, longName = short => short) {
  if (!input || typeof input !== 'object') return null
  if (citesPerson(input, longName)) return 'the photo of a person used in a film is not available to agents.'
  const fields = /** @type {Record<string, unknown>} */ (input)
  for (const key of ['link', 'pick']) if (typeof fields[key] === 'string' && HIDDEN_CHARS.test(/** @type {string} */ (fields[key]))) return `${key}: hidden or control characters are not allowed.`
  for (const key of ['name', 'file', 'imageName', 'again', 'id', 'folder']) {
    const value = fields[key]
    if (typeof value !== 'string') continue
    if (HIDDEN_CHARS.test(value)) return `${key}: hidden or control characters are not allowed.`
    if (value !== value.trim()) return `${key}: no spaces at the start or the end.`
    if (key !== 'name' && /[\\/]/.test(value)) return `${key}: only a file name, without folders.`
    if (key === 'name') {
      const parts = value.split(/[\\/]/)
      if (parts.some(p => p === '' || p === '.' || p === '..' || p !== p.trim())) return 'name: not a plain file name or path inside the folder.'
      if (/[\\/]/.test(value) && action !== 'models.remove') return 'name: only a name, without folders.'
    }
  }
  return null
}

/** Nome da ação como ferramenta: o ponto vira sublinhado (a API do Claude não aceita ponto). @param {string} action */
export const toolName = action => action.replace('.', '_')
/** Marca no _meta de um pedido que pode ser cancelado (a CLI manda, com Ctrl+C). */
export const CANCELABLE = 'framesui/cancelable'

/**
 * Um evento da fila (frames:run) em texto para o agente e a CLI, em inglês como o resto do protocolo; null para o que não é
 * andamento (a prévia da imagem).
 * @param {{ type?: unknown, done?: unknown, total?: unknown, stage?: unknown, improve?: unknown, best?: unknown }} ev @returns {string | null}
 */
export function progressText(ev) {
  if (ev.type === 'translating') return ev.improve ? 'Improving the prompt' : 'Translating the prompt'
  if (ev.type === 'start') return 'Loading the model'
  if (ev.type === 'checking') return ev.best ? 'Choosing the best option' : 'Checking the result'
  if (ev.type === 'stage') return ev.stage === 'finish' ? 'Finishing' : null
  if (ev.type === 'progress' && Number(ev.total) > 0) return `Step ${Number(ev.done)} of ${Number(ev.total)}`
  return null
}

/**
 * Schema do registro -> JSON Schema para o agente: bytes viram texto em base64.
 * @param {import('./actions.mjs').Schema} schema @returns {Record<string, unknown>}
 */
export function toJsonSchema(schema) {
  if (!schema || typeof schema !== 'object') return {}
  /** @type {Record<string, unknown>} */
  const out = {}
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'type') {
      const types = [value].flat().map(t => (t === 'bytes' ? 'string' : t))
      out.type = types.length === 1 ? types[0] : [...new Set(types)]
      if ([value].flat().includes('bytes')) {
        out.contentEncoding = 'base64'
        out.description ??= 'Base64 of the file bytes.'
      }
    } else if (key === 'properties')
      out.properties = Object.fromEntries(Object.entries(/** @type {Record<string, any>} */ (value)).map(([k, v]) => [k, toJsonSchema(v)]))
    else if (key === 'items' || (key === 'additionalProperties' && typeof value === 'object')) out[key] = toJsonSchema(/** @type {any} */ (value))
    else if (key === 'required' && Array.isArray(value) && !value.length) continue
    else out[key] = value
  }
  return out
}

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/
/**
 * Entrada do agente -> entrada da ação: onde o schema pede bytes, o texto em base64 vira bytes. Texto que não é base64 fica
 * como está (o registro recusa com a mensagem do schema).
 * @param {import('./actions.mjs').Schema} schema @param {unknown} value @returns {unknown}
 */
export function fromWire(schema, value) {
  if (!schema || typeof schema !== 'object' || value === null || value === undefined) return value
  const types = schema.type ? [schema.type].flat() : []
  if (types.includes('bytes') && typeof value === 'string') {
    const text = value.replace(/^data:[\w/+.-]+;base64,/, '').replace(/\s+/g, '')
    return BASE64.test(text) && text.length % 4 === 0 ? new Uint8Array(Buffer.from(text, 'base64')) : value
  }
  if (Array.isArray(value)) return schema.items ? value.map(v => fromWire(/** @type {any} */ (schema.items), v)) : value
  if (typeof value === 'object') {
    const obj = /** @type {Record<string, unknown>} */ (value)
    const extra = typeof schema.additionalProperties === 'object' ? schema.additionalProperties : null
    return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, fromWire(schema.properties?.[k] ?? /** @type {any} */ (extra), v)]))
  }
  return value
}

/**
 * Ferramenta escrita à mão no main (o que precisa de arquivo ou imagem): mesmo formato, sem passar pelo registro.
 * @typedef {{ name: string, description: string, inputSchema: Record<string, unknown>, risk: 'read', run: (args: any) => Promise<Content[]> | Content[] }} ExtraTool
 * @typedef {{ type: 'text', text: string } | { type: 'image', data: string, mimeType: string }} Content
 * @typedef {{ progress?: (message: string) => void, onCancel: (stop: () => void) => void }} CallOpts
 */

/**
 * As ferramentas que o agente vê.
 * @param {Omit<import('./actions.mjs').ActionDef, 'handler'>[]} defs @param {Record<string, string>} tips @param {ExtraTool[]} [extra]
 */
export function toolsFrom(defs, tips, extra = []) {
  const fromActions = defs
    .filter(d => !d.ui && !HIDDEN.has(d.name))
    .map(d => ({
      name: toolName(d.name),
      description: [
        d.description,
        tips[d.name],
        d.risk === 'download' || d.risk === 'destructive' || d.risk === 'system' ? 'Needs the person to allow it in the FramesUI window.' : '',
      ]
        .filter(Boolean)
        .filter((s, i, all) => all.indexOf(s) === i)
        .join(' '),
      inputSchema: toJsonSchema(d.input),
      annotations: {
        readOnlyHint: d.risk === 'read',
        destructiveHint: d.risk === 'destructive',
        openWorldHint: false,
      },
    }))
  return [
    ...fromActions,
    ...extra.map(({ run: _, risk, ...t }) => ({
      ...t,
      annotations: {
        readOnlyHint: risk === 'read',
        destructiveHint: false,
        openWorldHint: false,
      },
    })),
  ]
}

/** @param {unknown} id @param {number} code @param {string} message */
const failure = (id, code, message) => ({
  jsonrpc: '2.0',
  id: id ?? null,
  error: { code, message },
})

/**
 * O servidor de uma ligação. call: chama a ação pelo nome do registro, com a origem mcp (o main põe fila e confirmação);
 * present: o que volta ao agente para um resultado (texto JSON por padrão); onCall: para o registro de atividade.
 * notify: manda uma notificação ao agente (o andamento, quando o pedido traz progressToken); cancel: o agente desistiu de um pedido
 * (notifications/cancelled) e a geração que ele começou para.
 * @param {{
 *   defs: () => Omit<import('./actions.mjs').ActionDef, 'handler'>[],
 *   tips: Record<string, string>,
 *   extra?: ExtraTool[],
 *   call: (action: string, input: unknown, opts?: CallOpts) => Promise<unknown>,
 *   present?: (action: string, result: unknown) => Content[],
 *   onCall?: (tool: string, outcome: 'ok' | 'denied' | 'invalid' | 'error', ms: number, message?: string) => void,
 *   version: string,
 *   notify?: (msg: unknown) => void,
 * }} opts
 */
export function createMcpServer({ defs, tips, extra = [], call, present, onCall, version, notify }) {
  /** Pedidos em andamento: o que cancela cada um, pelo id do pedido. @type {Map<unknown, () => void>} */
  const running = new Map()
  /** @param {unknown} result @returns {Content[]} */
  const asText = result => [
    {
      type: 'text',
      text: result === undefined ? 'Done.' : JSON.stringify(result),
    },
  ]
  /**
   * Uma mensagem do agente; devolve a resposta ou null (notificação não tem resposta).
   * @param {unknown} msg
   */
  async function handle(msg) {
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return failure(null, -32600, 'Invalid request.')
    const { id, method, params } = /** @type {{ id?: unknown, method?: unknown, params?: any }} */ (msg)
    const notification = id === undefined
    if (typeof method !== 'string') return notification ? null : failure(id, -32600, 'Invalid request.')
    if (notification) {
      // O agente desistiu (Ctrl+C na CLI, pedido abandonado): a geração daquele pedido para. initialized: nada a fazer.
      if (method === 'notifications/cancelled') running.get(params?.requestId)?.()
      return null
    }
    const ok = (/** @type {unknown} */ result) => ({
      jsonrpc: '2.0',
      id,
      result,
    })
    if (method === 'initialize') {
      const asked = String(params?.protocolVersion ?? '')
      return ok({
        protocolVersion: MCP_VERSIONS.includes(asked) ? asked : MCP_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'framesui', title: 'FramesUI', version },
        instructions:
          'FramesUI makes images and videos on this computer. Start with image_models (or templates_list), then generate. Results go to the FramesUI history: history_search finds them and history_image shows one. For a short film with several shots, start with film_rules. Downloads, removals and settings ask the person in the FramesUI window first.',
      })
    }
    if (method === 'ping') return ok({})
    if (method === 'tools/list') return ok({ tools: toolsFrom(defs(), tips, extra) })
    if (method !== 'tools/call') return failure(id, -32601, `Method not found: ${method}`)

    const name = String(params?.name ?? '')
    const args = params?.arguments ?? {}
    const started = Date.now()
    const own = extra.find(t => t.name === name)
    const def = own ? null : defs().find(d => toolName(d.name) === name && !d.ui && !HIDDEN.has(d.name))
    if (!own && !def) return failure(id, -32602, `Unknown tool: ${name}`)
    try {
      const action = /** @type {NonNullable<typeof def>} */ (def)
      const content = own
        ? await own.run(args)
        : (present ?? ((/** @type {string} */ _, /** @type {unknown} */ r) => asText(r)))(action.name, await call(action.name, fromWire(action.input, args), callOpts(id, params?._meta)))
      onCall?.(name, 'ok', Date.now() - started)
      return ok({ content: content.map(c => (c.type === 'text' ? { ...c, text: hidePerson(c.text) } : c)), isError: false })
    } catch (err) {
      const e = /** @type {Error & { code?: string }} */ (err)
      const outcome = e.code === 'denied' ? 'denied' : e.code === 'invalid' ? 'invalid' : 'error'
      onCall?.(name, outcome, Date.now() - started, e.message)
      // Erro da ferramenta vai como resultado (o agente lê e pode corrigir), não como erro do protocolo.
      return ok({
        content: [{ type: 'text', text: hidePerson(e.message || String(err)) }],
        isError: true,
      })
    } finally {
      running.delete(id)
    }
  }
  /**
   * O que a ação recebe para avisar o andamento e ser cancelada. Andamento só com progressToken (como o protocolo manda), com
   * o número sempre subindo (passos de um modelo e do seguinte não voltam a barra) e o texto do passo. Cancelar, só pedido com
   * a marca framesui/cancelable (a CLI): a SDK do MCP manda notifications/cancelled quando o próprio prazo estoura (60 s), e um
   * vídeo pedido por um agente assim terminaria jogado fora em vez de ir para o Histórico.
   * @param {unknown} id @param {any} meta @returns {CallOpts}
   */
  function callOpts(id, meta) {
    const token = meta?.progressToken
    const cancelable = meta?.[CANCELABLE] === true
    let count = 0
    const progress =
      notify && (typeof token === 'string' || typeof token === 'number')
        ? (/** @type {string} */ message) => notify({ jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken: token, progress: ++count, message } })
        : undefined
    return { progress, onCancel: stop => void (cancelable && running.set(id, stop)) }
  }
  return { handle }
}

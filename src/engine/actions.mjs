// @ts-check
// Registro de ações: o contrato único do que o FramesUI faz. A janela (IPC), o FramesUI MCP e o FramesUI Agent chamam o mesmo
// código por aqui, cada ação com o formato da entrada (schema) e o risco dela. Quem não é a janela só passa com entrada válida,
// e baixar, apagar ou mudar ajustes pede confirmação da pessoa.

/** read: só lê; create: gera ou muda algo pequeno e reversível; download: baixa arquivo grande; destructive: apaga; system: ajustes e motor. */
export const RISKS = /** @type {const} */ (['read', 'create', 'download', 'destructive', 'system'])
/** @typedef {typeof RISKS[number]} Risk */
/** ui: a janela do FramesUI; mcp: agente de fora; agent: o FramesUI Agent. @typedef {'ui' | 'mcp' | 'agent'} Origin */

/**
 * Formato de uma entrada: um pedaço do JSON Schema, o que as ações usam. bytes: Uint8Array (foto, pintura).
 * @typedef {{
 *   type?: string | string[], enum?: unknown[], minimum?: number, maximum?: number, minLength?: number, maxLength?: number,
 *   items?: Schema, maxItems?: number, properties?: Record<string, Schema>, required?: string[], additionalProperties?: boolean | Schema,
 *   description?: string
 * }} Schema
 */

/** Erro do registro (não da ação): code diz o que houve, para quem chamou decidir. */
export class ActionError extends Error {
  /** @param {'unknown' | 'invalid' | 'denied'} code @param {string} message @param {string[]} [details] */
  constructor(code, message, details = []) {
    super(message)
    this.code = code
    this.details = details
  }
}

/** @param {unknown} v */
const kindOf = v =>
  v === null ? 'null' : v instanceof Uint8Array ? 'bytes' : Array.isArray(v) ? 'array' : typeof v === 'number' ? (Number.isInteger(v) ? 'integer' : 'number') : typeof v

/**
 * Confere um valor contra o schema e devolve os problemas, em inglês (vão para o log e para agentes), vazio se está certo.
 * @param {Schema} schema @param {unknown} value @param {string} [at]
 * @returns {string[]}
 */
export function check(schema, value, at = 'input') {
  if (!schema || typeof schema !== 'object') return []
  const errors = []
  const kind = kindOf(value)
  if (schema.type) {
    const types = [schema.type].flat()
    // inteiro também é número
    if (!types.includes(kind) && !(kind === 'integer' && types.includes('number'))) return [`${at}: expected ${types.join(' or ')}, got ${kind}`]
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${at}: must be one of ${schema.enum.map(v => JSON.stringify(v)).join(', ')}`)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) errors.push(`${at}: must be a finite number`)
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${at}: must be at least ${schema.minimum}`)
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${at}: must be at most ${schema.maximum}`)
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${at}: must have at least ${schema.minLength} characters`)
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push(`${at}: must have at most ${schema.maxLength} characters`)
  }
  if (Array.isArray(value)) {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${at}: must have at most ${schema.maxItems} items`)
    if (schema.items) value.forEach((v, i) => errors.push(...check(/** @type {Schema} */ (schema.items), v, `${at}[${i}]`)))
  }
  if (kind === 'object') {
    const obj = /** @type {Record<string, unknown>} */ (value)
    for (const key of schema.required ?? []) if (obj[key] === undefined) errors.push(`${at}.${key}: required`)
    for (const [key, v] of Object.entries(obj)) {
      if (v === undefined) continue
      const sub = schema.properties?.[key]
      if (sub) errors.push(...check(sub, v, `${at}.${key}`))
      else if (schema.additionalProperties === false) errors.push(`${at}.${key}: not allowed`)
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') errors.push(...check(schema.additionalProperties, v, `${at}.${key}`))
    }
  }
  return errors
}

// Atalhos para escrever schemas curtos e iguais em todo lugar.
/** @param {number} [max] @returns {Schema} */
export const str = (max = 5000) => ({ type: 'string', maxLength: max })
/** @param {number} [min] @param {number} [max] @returns {Schema} */
export const int = (min, max) => ({ type: 'integer', ...(min !== undefined ? { minimum: min } : {}), ...(max !== undefined ? { maximum: max } : {}) })
/** @param {number} [min] @param {number} [max] @returns {Schema} */
export const num = (min, max) => ({ type: 'number', ...(min !== undefined ? { minimum: min } : {}), ...(max !== undefined ? { maximum: max } : {}) })
/** @type {Schema} */
export const bool = { type: 'boolean' }
/** @type {Schema} */
export const bytes = { type: 'bytes' }
/** Qualquer objeto simples (configurações guardadas, grafo do motor). @type {Schema} */
export const anyObject = { type: 'object' }
/** @param {unknown[]} values @returns {Schema} */
export const oneOf = values => ({ enum: values })
/** @param {Schema} s @returns {Schema} */
export const orNull = s => ({ ...s, ...(s.type ? { type: [...[s.type].flat(), 'null'] } : {}), ...(s.enum ? { enum: [...s.enum, null] } : {}) })
/** @param {Schema} items @param {number} [max] @returns {Schema} */
export const list = (items, max = 500) => ({ type: 'array', items, maxItems: max })
/** @param {Record<string, Schema>} properties @param {string[]} [required] @returns {Schema} */
export const obj = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false })

/** Quem pode o quê: a janela pode tudo (a pessoa clicou); agentes leem e criam, e o resto só com a pessoa confirmando. @param {Origin} origin @param {Risk} risk */
export const policy = (origin, risk) => (origin === 'ui' || risk === 'read' || risk === 'create' ? 'allow' : 'confirm')

/**
 * Argumentos na ordem do canal IPC -> entrada da ação. "..." espalha o objeto daquela posição.
 * @param {string[]} names @param {unknown[]} values
 */
export function fromArgs(names, values) {
  /** @type {Record<string, unknown>} */
  const input = {}
  names.forEach((name, i) => {
    const v = values[i]
    if (name === '...') {
      if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array)) Object.assign(input, v)
    } else if (v !== undefined) input[name] = v
  })
  return input
}

/**
 * @typedef {{ name: string, description: string, risk: Risk, input: Schema, args?: string[], channel?: string, ui?: boolean,
 *   handler: (input: any, ctx: CallContext) => unknown }} ActionDef
 * ui: só a janela chama (abre diálogo do Windows, área de transferência, pasta no Explorer)
 * job: o pedido em andamento (run e english do handleCreate), para as ações que geram
 * progress: avisa o agente do andamento, para a ação que não passa pela fila
 * @typedef {{ origin?: Origin, job?: unknown, progress?: (text: string) => void, confirm?: (def: Omit<ActionDef, 'handler'>, input: unknown) => Promise<boolean> | boolean }} CallContext
 */
/**
 * O que um pedido na fila recebe. run: entrega o grafo ao motor; english: o texto em inglês para o modelo; improve: o pedido
 * reescrito para o modelo (Melhorar o pedido, já em inglês), ou null quando está desligado, a família não foi medida ou não deu;
 * see: pergunta ao melhor modelo que enxerga (EYES) sobre imagens, dentro do mesmo cancelar (null se não há nenhum no PC); only: só com este arquivo.
 * @typedef {{ run: (graph: Record<string, unknown>, opts?: { kinds?: string[], part?: [number, number], onOutputs?: (outputs: Record<string, any>) => void }) => Promise<{ outputs: Awaited<ReturnType<typeof import('./client.mjs').runGraph>>, seconds: number }>, english: (text: string, model: string, hint?: { foreign?: boolean, edit?: boolean }) => Promise<string>, improve: (text: string, template: string, style?: string) => Promise<string | null>, see: (system: string, prompt: string, images: { file: string, cut?: boolean, folder?: 'output' | 'temp' | 'input', mp?: number, frame?: number, lasts?: number }[], max?: number, ev?: Record<string, unknown>, only?: string) => Promise<string | null>, signal: AbortSignal }} CreateJob
 */
/**
 * Como cada parte do processo principal (os *host.mjs) registra as ações dela: a comum e a que gera, que passa pela fila.
 * @typedef {(channel: string, def: Omit<ActionDef, 'handler' | 'channel'>, fn: (input: any, ctx: CallContext) => unknown) => void} DefineAction
 * @typedef {(channel: string, def: Omit<ActionDef, 'handler' | 'channel'>, fn: (input: any, ctx: CallContext & { job: CreateJob }) => Promise<unknown>) => void} DefineCreate
 */

const NAME = /^[a-z]+\.[a-z]+(-[a-z]+)*$/

/**
 * @param {{ onContract?: (name: string, errors: string[]) => void }} [opts]
 *   onContract: a janela mandou algo fora do schema. Ela não é barrada (o canal seguiria igual a antes); o registro avisa para o
 *   schema ou a tela serem acertados.
 */
export function createActions({ onContract } = {}) {
  /** @type {Map<string, ActionDef>} */
  const defs = new Map()
  return {
    /** @param {ActionDef} def */
    define(def) {
      if (!NAME.test(def.name)) throw new Error(`Action name must look like "area.verb": ${def.name}`)
      if (defs.has(def.name)) throw new Error(`Action defined twice: ${def.name}`)
      if (!RISKS.includes(def.risk)) throw new Error(`Unknown risk for ${def.name}: ${def.risk}`)
      if (!def.description?.trim()) throw new Error(`Action without description: ${def.name}`)
      if (def.input?.type !== 'object') throw new Error(`Action input must be an object schema: ${def.name}`)
      if (typeof def.handler !== 'function') throw new Error(`Action without handler: ${def.name}`)
      defs.set(def.name, def)
    },
    /** O que existe, sem o código: para o MCP listar ferramentas e o Agent montar planos. */
    list() {
      return [...defs.values()].map(({ handler: _, ...rest }) => rest)
    },
    /** @param {string} name */
    has: name => defs.has(name),
    /**
     * @param {string} name @param {unknown} input @param {CallContext} [ctx]
     */
    async call(name, input, ctx = {}) {
      const origin = ctx.origin ?? 'ui'
      const def = defs.get(name)
      if (!def) throw new ActionError('unknown', `Unknown action: ${name}`)
      if (def.ui && origin !== 'ui') throw new ActionError('denied', `${name} only works from the FramesUI window.`)
      const errors = check(def.input, input)
      if (errors.length) {
        if (origin !== 'ui') throw new ActionError('invalid', `Invalid input for ${name}: ${errors.join('; ')}`, errors)
        onContract?.(name, errors)
      }
      // A autorização de quem aparece numa foto é a pessoa que dá: o sim de um agente de fora só abre a pergunta na janela.
      if (policy(origin, def.risk) === 'confirm' || (origin === 'mcp' && /** @type {any} */ (input)?.consent === true)) {
        const { handler: _, ...meta } = def
        if (!ctx.confirm || !(await ctx.confirm(meta, input))) throw new ActionError('denied', `${name} needs the person to allow it in the FramesUI window.`)
      }
      return def.handler(input, ctx)
    },
  }
}
/** @typedef {ReturnType<typeof createActions>} Actions */

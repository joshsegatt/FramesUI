// @ts-check
// Conversa com o motor pela API HTTP/WebSocket do ComfyUI.
import { msg, tr } from '../i18n.mjs'

/**
 * @typedef {{ ckpt: string, prompt: string, negative?: string, width?: number, height?: number, steps?: number, cfg?: number, seed?: number,
 *   batch?: number, sampler?: string, scheduler?: string }} Txt2ImgParams
 */

/**
 * Grafo "texto para imagem" para modelos do tipo checkpoint (SD 1.5, SDXL). As LoRAs entram depois (addLoras em loras.mjs).
 * @param {Txt2ImgParams} p
 */
export function txt2img({ ckpt, prompt, negative = '', width = 1024, height = 1024, steps = 25, cfg = 6, seed = Math.floor(Math.random() * 2 ** 32),
  batch = 1, sampler = 'dpmpp_2m', scheduler = 'karras' }) {
  /** @type {Record<string, { class_type: string, inputs: Record<string, unknown> }>} */
  const graph = {
    ckpt: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: ckpt } },
  }
  const model = ['ckpt', 0]
  const clip = ['ckpt', 1]
  Object.assign(graph, {
    pos: { class_type: 'CLIPTextEncode', inputs: { text: prompt, clip } },
    neg: { class_type: 'CLIPTextEncode', inputs: { text: negative, clip } },
    latent: { class_type: 'EmptyLatentImage', inputs: { width, height, batch_size: batch } },
    sampler: {
      class_type: 'KSampler',
      inputs: { model, positive: ['pos', 0], negative: ['neg', 0], latent_image: ['latent', 0], seed, steps, cfg, sampler_name: sampler, scheduler, denoise: 1 },
    },
    decode: { class_type: 'VAEDecode', inputs: { samples: ['sampler', 0], vae: ['ckpt', 2] } },
    save: { class_type: 'SaveImage', inputs: { images: ['decode', 0], filename_prefix: 'Frames' } },
  })
  return graph
}

/**
 * Valores que um campo de escolha de um nó aceita (lista de modelos, LoRAs, amostradores).
 * @param {string} url
 * @param {string} node
 * @param {string} input
 * @returns {Promise<string[]>}
 */
export async function options(url, node, input) {
  const info = await (await fetch(`${url}/object_info/${node}`)).json()
  const spec = info[node].input.required[input]
  // O motor já usou dois formatos: [[nomes]] e ["COMBO", { options: [nomes] }].
  return Array.isArray(spec[0]) ? spec[0] : (spec[1]?.options ?? [])
}

/**
 * Modelos checkpoint que o motor enxerga.
 * @param {string} url
 */
export const checkpoints = url => options(url, 'CheckpointLoaderSimple', 'ckpt_name')

/**
 * Lê uma prévia binária do WebSocket do motor: [u32 evento][conteúdo], big-endian.
 * Evento 1: [u32 tipo (1 JPEG, 2 PNG)][imagem]. Evento 4: [u32 tamanho][JSON com prompt_id][imagem].
 * @param {ArrayBuffer} buf
 * @returns {{ mime: string, bytes: Buffer, promptId?: string } | null}
 */
export function parsePreview(buf) {
  if (buf.byteLength < 8) return null
  const view = new DataView(buf)
  const event = view.getUint32(0)
  if (event === 1) {
    return { mime: view.getUint32(4) === 2 ? 'image/png' : 'image/jpeg', bytes: Buffer.from(buf, 8) }
  }
  if (event === 4) {
    const size = view.getUint32(4)
    if (8 + size > buf.byteLength) return null
    const meta = JSON.parse(Buffer.from(buf, 8, size).toString('utf8'))
    return { mime: meta.image_type ?? 'image/jpeg', bytes: Buffer.from(buf, 8 + size), promptId: meta.prompt_id }
  }
  return null
}

/**
 * Texto que um nó escreve enquanto gera (modelo de texto): evento 3, [u32 tamanho][id do nó][texto em UTF-8]. Cada mensagem traz o
 * texto inteiro até ali, não só o pedaço novo.
 * @param {ArrayBuffer} buf
 * @returns {{ node: string, text: string } | null}
 */
export function parseText(buf) {
  if (buf.byteLength < 8) return null
  const view = new DataView(buf)
  if (view.getUint32(0) !== 3) return null
  const size = view.getUint32(4)
  if (8 + size > buf.byteLength) return null
  return { node: Buffer.from(buf, 8, size).toString('utf8'), text: Buffer.from(buf, 8 + size).toString('utf8') }
}

/**
 * @typedef {{ ok: true } | { ok: false, err: Error } | { ok: false, lost: true }} Outcome
 */

export const OUT_OF_MEMORY = msg('The graphics card ran out of memory. Use Draft quality, fewer images at a time, or Economy mode in Settings.')

/** Erro do motor (execution_error) com o nó que falhou, para o editor marcar. Falta de memória vira uma instrução. @param {any} data */
export const engineError = data => {
  const raw = String(data?.exception_message ?? '')
  const oom = /out of memory|OutOfMemory|allocation on device/i.test(`${data?.exception_type ?? ''} ${raw}`)
  const text = oom ? tr(OUT_OF_MEMORY) : raw
  return Object.assign(new Error(oom ? text : tr('Error in node {0}: {1}', data?.node_type, raw)), { nodeErrors: { [data?.node_id]: text }, passing: passingError(data), full: oom })
}
/** A placa encheu (smaller.mjs tenta de novo menor)? @param {unknown} err */
export const outOfMemory = err => !!(/** @type {any} */ (err)?.full)

/**
 * Erro do motor que passa ao repetir o pedido. Na troca de modelo (v0.48.0 e v0.49.0), `free_memory` guarda as posições da lista de
 * modelos carregados e tira um da memória; o modelo apagado sai da lista sozinho (`weakref.finalize` -> `cleanup_models`) e uma posição
 * guardada deixa de existir: IndexError. Depende de quando o Python apaga o objeto (visto na RX 9070, Juggernaut e depois Anima).
 * Na segunda vez a lista já está certa. @param {any} data
 */
export const passingError = data =>
  data?.exception_type === 'IndexError' && (Array.isArray(data?.traceback) ? data.traceback.join('') : String(data?.traceback ?? '')).includes('free_memory')


/**
 * Sem a conexão ao vivo, descobre pelo histórico do motor como o trabalho terminou (ou espera ele terminar).
 * @param {string} url @param {string} id @param {AbortSignal} [signal] cancelar para de esperar na hora
 * @returns {Promise<Outcome>}
 */
async function reconcile(url, id, signal) {
  let failures = 0
  for (;;) {
    if (signal?.aborted) return { ok: false, err: new Error(tr('Generation canceled.')) }
    try {
      const entry = (await (await fetch(`${url}/history/${id}`)).json())[id]
      if (entry) {
        const messages = entry.status?.messages ?? []
        const error = messages.find((/** @type {any[]} */ m) => m[0] === 'execution_error')
        if (error) return { ok: false, err: engineError(error[1]) }
        if (messages.some((/** @type {any[]} */ m) => m[0] === 'execution_interrupted')) return { ok: false, err: new Error(tr('Generation canceled.')) }
        if (entry.status?.status_str === 'error') return { ok: false, err: new Error(tr('The engine finished with an error.')) }
        return { ok: true }
      }
      // Ainda não está no histórico: se o motor nem conhece o trabalho, ele se perdeu.
      const job = await fetch(`${url}/api/jobs/${id}`)
      if (job.status === 404) return { ok: false, err: new Error(tr('The engine lost this job. Try again.')) }
      failures = 0
    } catch {
      if (++failures >= 5) return { ok: false, err: new Error(tr('The engine stopped responding during the generation.')) }
    }
    await new Promise(r => setTimeout(r, 1000))
  }
}

/**
 * Roda um grafo e devolve as imagens geradas.
 * A escuta do motor começa antes do envio: o fim pode chegar antes da resposta (resultado reaproveitado).
 * Se a conexão ao vivo cair, o resultado é conferido no histórico do motor.
 * @param {string} url
 * @param {Record<string, unknown>} graph
 * @param {(done: number, total: number) => void} [onProgress]
 * @param {(preview: { mime: string, bytes: Buffer }) => void} [onPreview]
 * @param {(node: string | null) => void} [onNode] nó que o motor está executando agora (null ao terminar)
 * @param {(id: string) => void} [onQueued] id do trabalho no motor, assim que ele aceita (para cancelar só este)
 * @param {{ targets?: string[], onMessage?: (type: string, data: any) => void, onOutputs?: (outputs: Record<string, any>) => void, onRefused?: (nodes: Record<string, string>) => void, onText?: (node: string, text: string) => void, signal?: AbortSignal, kinds?: string[] }} [opts]
 *   onText: o texto que um nó de modelo de texto escreve, enquanto escreve (o texto inteiro até ali);
 *   targets: só estes nós de saída (e o que eles precisam) rodam; onMessage: toda mensagem do motor sobre este trabalho;
 *   onOutputs: tudo o que os nós de saída devolveram, inclusive texto;
 *   signal: cancelado pela interface (um trabalho tirado da fila do motor não manda aviso nenhum, então a espera acaba aqui);
 *   kinds: de quais chaves da saída vêm os arquivos ("images", que traz também vídeo; "audio"; "3d"). Sem ela, só images:
 *   tela que ainda não mostra áudio ou 3D não recebe um arquivo que não sabe abrir.
 * @returns {Promise<{ node: string, filename: string, type: string, subfolder: string, kind: string, bytes: Buffer }[]>}
 */
export async function runGraph(url, graph, onProgress = () => {}, onPreview = () => {}, onNode = () => {}, onQueued = () => {}, opts = {}) {
  return againIfPassing(() => runOnce(url, graph, onProgress, onPreview, onNode, onQueued, opts), opts.signal)
}

/**
 * Roda de novo, uma vez só, quando o erro é dos que passam (passingError), e não depois de cancelar. O que o motor já calculou fica
 * guardado nele, então a segunda vez é rápida. @template T @param {() => Promise<T>} run @param {AbortSignal} [signal] @returns {Promise<T>}
 */
export async function againIfPassing(run, signal) {
  try {
    return await run()
  } catch (err) {
    if (!(/** @type {any} */ (err)?.passing) || signal?.aborted) throw err
    return run()
  }
}

/** Uma ida ao motor (runGraph repete uma vez o erro que passa). @type {typeof runGraph} */
async function runOnce(url, graph, onProgress = () => {}, onPreview = () => {}, onNode = () => {}, onQueued = () => {}, opts = {}) {
  if (opts.signal?.aborted) throw new Error(tr('Generation canceled.'))
  const clientId = crypto.randomUUID()
  const ws = new WebSocket(`${url.replace('http', 'ws')}/ws?clientId=${clientId}`)
  ws.binaryType = 'arraybuffer'
  /** @type {string | undefined} */
  let id
  /** Mensagens que chegaram antes de o motor dizer o id do trabalho. @type {{ type: string, data: any }[]} */
  const early = []
  /** @type {(o: Outcome) => void} */
  let settle = () => {}
  /** @type {Promise<Outcome>} */
  const finished = new Promise(r => (settle = r)) // só o primeiro desfecho vale
  const onAbort = () => settle({ ok: false, err: new Error(tr('Generation canceled.')) })
  opts.signal?.addEventListener('abort', onAbort)

  /** @param {string} type @param {any} data */
  const handle = (type, data) => {
    if (data?.prompt_id !== id) return
    opts.onMessage?.(type, data)
    if (type === 'progress') onProgress(data.value, data.max)
    else if (type === 'executing') onNode(data.node ?? null)
    else if (type === 'execution_success') settle({ ok: true })
    else if (type === 'execution_error') settle({ ok: false, err: engineError(data) })
    else if (type === 'execution_interrupted') settle({ ok: false, err: new Error(tr('Generation canceled.')) })
  }
  ws.onmessage = ev => {
    if (typeof ev.data !== 'string') {
      // Texto ao vivo só chega a este cliente, e só enquanto este trabalho roda.
      const written = opts.onText && id !== undefined ? parseText(ev.data) : null
      if (written) return opts.onText?.(written.node, written.text)
      const preview = parsePreview(ev.data)
      // Só este cliente recebe as prévias; com metadados, confere também o pedido.
      if (preview && (!preview.promptId || preview.promptId === id)) onPreview(preview)
      return
    }
    const msg = JSON.parse(ev.data)
    if (id === undefined) early.push(msg)
    else handle(msg.type, msg.data)
  }

  try {
    await new Promise((resolve, reject) => {
      ws.onopen = resolve
      ws.onerror = () => reject(new Error(tr('I could not connect to the engine.')))
    })
    ws.onclose = () => settle({ ok: false, lost: true })
    const res = await fetch(`${url}/prompt`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: graph, client_id: clientId, ...(opts.targets?.length ? { partial_execution_targets: opts.targets } : {}) }),
    })
    const text = await res.text()
    /** @type {any} */
    let queued
    try {
      queued = JSON.parse(text)
    } catch {
      throw new Error(tr('The engine refused the request ({0}).', res.status)) // resposta sem JSON (erro interno do motor)
    }
    // node_errors: { id: { errors: [{ message, details }] } }. Vai junto no erro para o editor marcar cada nó.
    /** @type {Record<string, string>} */
    const nodeErrors = {}
    for (const [node, info] of Object.entries(queued.node_errors ?? {})) {
      nodeErrors[node] = (/** @type {any} */ (info).errors ?? []).map((/** @type {any} */ e) => [e.message, e.details].filter(Boolean).join(': ')).join('; ')
    }
    if (!res.ok) {
      throw Object.assign(new Error(queued.error?.message ?? tr('The engine refused the request.')), { nodeErrors })
    }
    opts.onRefused?.(nodeErrors) // aceito com nós recusados: o motor roda só as outras saídas
    id = String(queued.prompt_id)
    onQueued(id)
    for (const m of early.splice(0)) handle(m.type, m.data)

    let outcome = await finished
    if ('lost' in outcome) outcome = await reconcile(url, id, opts.signal)
    if (!outcome.ok) throw /** @type {{ err: Error }} */ (outcome).err

    // O motor avisa o fim um instante antes de guardar o resultado; com o PC carregado, a pergunta pode chegar primeiro.
    /** @type {any} */
    let history = {}
    for (let i = 0; i < 100; i++) {
      history = await (await fetch(`${url}/history/${id}`)).json()
      if (history[id]) break
      await new Promise(r => setTimeout(r, 100))
    }
    opts.onOutputs?.(history[id]?.outputs ?? {})
    const kinds = opts.kinds ?? ['images']
    /** @type {{ node: string, filename: string, subfolder: string, type: string, kind: string }[]} */
    const files = Object.entries(history[id]?.outputs ?? {}).flatMap(([node, o]) =>
      kinds.flatMap(kind => {
        const list = /** @type {any} */ (o)?.[kind]
        // Só arquivo (com nome): "text" e afins são valores, que chegam por onOutputs.
        return Array.isArray(list) ? list.filter(f => typeof f?.filename === 'string').map(f => ({ ...f, subfolder: f.subfolder ?? '', type: f.type ?? 'output', node, kind })) : []
      }),
    )
    return Promise.all(
      files.map(async f => {
        const view = await fetch(`${url}/view?${new URLSearchParams({ filename: f.filename, subfolder: f.subfolder, type: f.type })}`)
        // O arquivo sumiu da pasta: sem isto, o texto do erro entraria no Histórico como se fosse a imagem.
        if (!view.ok) throw new Error(tr('The engine lost this job. Try again.'))
        return { node: f.node, filename: f.filename, type: f.type, subfolder: f.subfolder, kind: f.kind, bytes: Buffer.from(await view.arrayBuffer()) }
      }),
    )
  } finally {
    opts.signal?.removeEventListener('abort', onAbort)
    ws.onclose = null
    ws.onmessage = null
    ws.close()
  }
}

/**
 * O texto que cada nó escreveu na execução (Preview as Text, Show Text), pelo id dele; nó sem texto fica fora.
 * @param {Record<string, any>} outputs @returns {Record<string, string[]>}
 */
export function nodeTexts(outputs) {
  const MAX = 20_000 // letras por texto: mais que isso só pesa na tela
  return Object.fromEntries(
    Object.entries(outputs).flatMap(([node, o]) => {
      const texts = (Array.isArray(o?.text) ? o.text : []).slice(0, 20).map((/** @type {unknown} */ t) => (typeof t === 'string' ? t : JSON.stringify(t) ?? '')).filter(Boolean)
      return texts.length ? [[node, texts.map((/** @type {string} */ t) => (t.length > MAX ? `${t.slice(0, MAX)}…` : t))]] : []
    }),
  )
}

/** Força da LoRA de 0 a 2: 0 é uma força de verdade (o controle começa nele); só o que não é número vira 1. @param {unknown} v */
export function loraStrength(v) {
  const n = v === '' || v === null || v === undefined || typeof v === 'boolean' ? NaN : Number(v)
  return Number.isFinite(n) ? Math.min(2, Math.max(0, n)) : 1
}

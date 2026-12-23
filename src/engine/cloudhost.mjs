// @ts-check
// Lado do app dos modelos pagos (cloud.mjs): guarda a chave cifrada pelo sistema, liga a conta pelo navegador e acompanha os vídeos,
// que demoram e já foram cobrados. Sem Electron aqui dentro (seal, openPage), para os testes rodarem o de verdade.
// A chave fica em <userData>/cloud-key.bin, fora do FRAMES_HOME: não entra no backup. Sem cifra do sistema, vale só até fechar.
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { tr } from '../i18n.mjs'
import { cloudClient, connectRequest, looksLikeKey } from './cloud.mjs'
import { writeWhole } from './history.mjs'

/**
 * @typedef {{ lock: (text: string) => Buffer, open: (sealed: Buffer) => string }} Seal
 * @typedef {{ prompt: string, english?: string, model: string, name: string, seconds?: number, size?: string, ratio?: string, startImage?: string | null }} Asked
 * @typedef {{ id: string, poll: string, at: number, asked: Asked }} VideoJob
 * @typedef {{ id: string, name: string, prompt: string, kind: 'image' | 'video', at: number, pct: number | null, paused: string | null }} JobView
 * @typedef {{ connected: boolean, kept: boolean, connecting: boolean, jobs: JobView[] }} CloudState
 */
const WAIT_MS = 5 * 60_000
/** Vídeo anotado há mais tempo que isso já não está no OpenRouter. */
const STALE_MS = 48 * 60 * 60_000
const HOUR = 60 * 60_000

/**
 * @param {{ base: string, folder: string, seal: Seal | null, openPage: (url: string) => unknown, onChange: (s: CloudState) => void,
 *   onVideo: (bytes: Buffer, asked: Asked, cost: number | null, took: number) => void, onFail: (asked: Asked, why: string) => void,
 *   fetcher?: typeof fetch, everyMs?: number }} o
 */
export function createCloud(o) {
  const keyFile = path.join(o.folder, 'cloud-key.bin')
  const jobsFile = path.join(o.folder, 'cloud-jobs.json')
  const every = o.everyMs ?? 6000
  /** undefined: ainda não lida. @type {string | null | undefined} */
  let key
  let kept = false
  /** @type {{ stop: (why: string) => void } | null} */
  let connecting = null
  /** @type {{ at: number, list: import('./cloud.mjs').CloudModel[] } | null} */
  let models = null
  /** @type {Map<string, import('./cloud.mjs').Price>} */
  const prices = new Map()
  /** @type {VideoJob[]} */
  let videos = []
  /** @type {Map<string, { pct: number | null, paused: string | null }>} */
  const looks = new Map()
  /** @type {Map<string, { view: JobView, ctrl: AbortController }>} */
  const images = new Map()
  /** @type {NodeJS.Timeout | undefined} */
  let timer
  let polling = false
  let misses = 0

  const read = () => {
    if (key !== undefined) return key
    key = null
    try {
      if (o.seal && existsSync(keyFile)) {
        const got = o.seal.open(readFileSync(keyFile))
        if (looksLikeKey(got)) (key = got), (kept = true)
      }
    } catch {
      // Cifrada por outra conta do sistema ou estragada: não serve mais, e a pessoa liga de novo.
    }
    return key
  }
  /** @param {string} value */
  const keep = value => {
    key = value
    kept = false
    if (o.seal) {
      mkdirSync(o.folder, { recursive: true })
      writeFileSync(keyFile, o.seal.lock(value), { mode: 0o600 })
      kept = true
    }
    misses = 0
    watch()
    changed()
  }
  const client = () => {
    const k = read()
    if (!k) throw new Error(tr('Connect your OpenRouter account first.'))
    return cloudClient(o.base, k, o.fetcher)
  }
  const open = () => cloudClient(o.base, null, o.fetcher)
  /** @returns {CloudState} */
  const state = () => ({
    connected: !!read(),
    kept,
    connecting: !!connecting,
    jobs: [...[...images.values()].map(i => i.view), ...videos.map(v => ({ id: v.id, name: v.asked.name, prompt: v.asked.prompt, kind: /** @type {const} */ ('video'), at: v.at, pct: looks.get(v.id)?.pct ?? null, paused: looks.get(v.id)?.paused ?? null }))],
  })
  const changed = () => o.onChange(state())

  const saveJobs = () => (videos.length ? writeWhole(jobsFile, JSON.stringify(videos)) : rmSync(jobsFile, { force: true }))
  /** @param {string} id */
  const drop = id => {
    videos = videos.filter(v => v.id !== id)
    looks.delete(id)
    saveJobs()
  }
  try {
    const old = JSON.parse(readFileSync(jobsFile, 'utf8'))
    videos = (Array.isArray(old) ? old : []).filter(v => typeof v?.id === 'string' && typeof v.poll === 'string' && typeof v.asked?.prompt === 'string' && Date.now() - v.at < STALE_MS)
  } catch {
    // Nenhum vídeo pendente.
  }

  /** Pergunta por cada vídeo. Rede fora ou conta desligada não perde nenhum: ele já foi pago e continua anotado. */
  async function look() {
    if (polling || !read()) return
    polling = true
    let failed = false
    try {
      for (const job of [...videos]) {
        try {
          const now = await client().look(job.poll)
          if (now.state === 'making') looks.set(job.id, { pct: now.pct, paused: null })
          else if (now.state === 'failed') {
            drop(job.id)
            o.onFail(job.asked, now.why ? tr('The video failed at the provider: {0}', now.why) : tr('The video failed at the provider.'))
          } else {
            const bytes = await client().fetchVideo(now.file)
            // Sai da lista só depois de guardado no disco.
            o.onVideo(bytes, job.asked, now.cost, Math.round((Date.now() - job.at) / 1000))
            drop(job.id)
          }
        } catch (err) {
          failed = true
          const why = err instanceof Error ? err.message : String(err)
          if (Date.now() - job.at > STALE_MS) {
            drop(job.id)
            o.onFail(job.asked, why)
          } else looks.set(job.id, { pct: looks.get(job.id)?.pct ?? null, paused: why })
        }
        changed()
      }
    } finally {
      polling = false
      misses = failed ? misses + 1 : 0
      watch()
    }
  }
  function watch() {
    clearTimeout(timer)
    if (!videos.length || !read()) return
    timer = setTimeout(() => void look(), Math.min(60_000, every * 2 ** Math.min(misses, 4)))
    timer.unref?.()
  }
  watch()

  return {
    state,
    /** Liga pelo navegador: a página do OpenRouter devolve um código a este computador, que só serve com o verificador guardado aqui. */
    connect() {
      connecting?.stop(tr('Connection canceled.'))
      return new Promise((/** @type {(v: CloudState) => void} */ ok, fail) => {
        /** @type {ReturnType<typeof connectRequest>} */
        let ask
        let over = false
        const server = createServer((req, res) => {
          const url = new URL(req.url ?? '/', 'http://localhost')
          const page = (/** @type {number} */ status, /** @type {string} */ text) => {
            res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'Referrer-Policy': 'no-referrer', Connection: 'close' })
            res.end(`<!doctype html><meta charset="utf-8"><title>FramesUI</title><body style="background:#101114;color:#f5f5f7;font:16px system-ui;display:grid;place-items:center;min-height:90vh"><p>${text}</p>`)
          }
          if (req.method !== 'GET' || url.pathname !== '/callback') return page(404, 'Not found')
          if (over || url.searchParams.get('state') !== ask.state) return page(400, tr('This link is not valid. Go back to FramesUI and connect again.'))
          const code = url.searchParams.get('code')
          if (!code) {
            page(200, tr('Not connected. You can close this page.'))
            return end(tr('The connection was not authorized.'))
          }
          over = true // o código vale uma vez
          open()
            .trade(code, ask.verifier)
            .then(
              value => {
                page(200, tr('Connected. You can close this page and go back to FramesUI.'))
                end(null)
                keep(value)
                ok(state())
              },
              err => {
                page(200, tr('Not connected. You can close this page.'))
                end(err.message)
              },
            )
        })
        const end = (/** @type {string | null} */ why) => {
          clearTimeout(late)
          server.close()
          if (connecting === me) connecting = null
          if (why) fail(new Error(why))
          changed()
        }
        const me = { stop: end }
        connecting = me
        const late = setTimeout(() => end(tr('The connection was not finished in 5 minutes. Try again.')), WAIT_MS)
        server.on('error', err => end(err.message))
        server.listen(0, '127.0.0.1', () => {
          ask = connectRequest(o.base, `http://localhost:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/callback`)
          Promise.resolve(o.openPage(ask.url)).catch(err => end(String(err?.message ?? err)))
        })
        changed()
      })
    },
    stopConnecting: () => connecting?.stop(tr('Connection canceled.')),
    /** Chave colada pela pessoa: só fica depois de o OpenRouter aceitar. @param {unknown} value */
    async useKey(value) {
      const text = String(value ?? '').trim()
      if (!looksLikeKey(text)) throw new Error(tr('This is not an OpenRouter key: it starts with sk-or-.'))
      await cloudClient(o.base, text, o.fetcher).account()
      keep(text)
      return state()
    },
    disconnect() {
      key = null
      kept = false
      rmSync(keyFile, { force: true })
      clearTimeout(timer)
      changed()
      return state()
    },
    account: () => client().account(),
    async models() {
      if (models && Date.now() - models.at < HOUR) return models.list
      const [a, b] = await Promise.all([open().images(), open().videos()])
      models = { at: Date.now(), list: [...a, ...b] }
      prices.clear()
      return models.list
    },
    /** @param {string} id */
    async find(id) {
      const m = (await this.models()).find(x => x.id === id)
      if (!m) throw new Error(tr('That model is no longer offered.'))
      return m
    },
    /** @param {string} id */
    async price(id) {
      const m = await this.find(id)
      if (m.kind === 'video') return m.price
      if (!prices.has(id)) prices.set(id, await open().price(id))
      return prices.get(id) ?? null
    },
    /** @param {string} run @param {ReturnType<typeof import('./cloud.mjs').imageBody>} body @param {Asked} asked */
    async image(run, body, asked) {
      const c = client()
      const ctrl = new AbortController()
      images.set(run, { ctrl, view: { id: run, name: asked.name, prompt: asked.prompt, kind: 'image', at: Date.now(), pct: null, paused: null } })
      changed()
      try {
        return await c.image(body, ctrl.signal)
      } finally {
        images.delete(run)
        changed()
      }
    },
    /** @param {ReturnType<typeof import('./cloud.mjs').videoBody>} body @param {Asked} asked */
    async video(body, asked) {
      const job = await client().video(body, randomUUID())
      videos.push({ ...job, at: Date.now(), asked })
      saveJobs()
      watch()
      changed()
      return job.id
    },
    /** Só imagem: vídeo aceito já foi cobrado e o OpenRouter não tem como cancelar. @param {string} run */
    cancel: run => images.get(run)?.ctrl.abort(),
    look,
    close() {
      clearTimeout(timer)
      connecting?.stop(tr('Connection canceled.'))
    },
  }
}

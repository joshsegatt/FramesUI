// @ts-check
// Baixa arquivos grandes: em várias conexões ao mesmo tempo, retomando de onde parou e voltando sozinho quando a internet cai.
// Medido em 2026-12-14 com um modelo de 8 GB do Hugging Face, numa placa de rede de 2,5 Gb (teto de ~270 MB/s): 1 conexão 42 MB/s,
// 8 conexões 190 a 265 MB/s, 12 ou mais de 90 a 190 MB/s.
import { createHash } from 'node:crypto'
import { closeSync, createReadStream, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, statfsSync, statSync, writeFileSync } from 'node:fs'
import { open } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { tr } from '../i18n.mjs'

// Pastas de modelo que o motor conhece; nada fora delas é gravado.
export const MODEL_DIRS = new Set([
  'checkpoints', 'diffusion_models', 'unet', 'text_encoders', 'clip', 'clip_vision', 'vae', 'vae_approx', 'loras',
  'controlnet', 'upscale_models', 'latent_upscale_models', 'audio_encoders', 'model_patches', 'style_models', 'embeddings',
  'background_removal', 'geometry_estimation', 'detection', 'frame_interpolation', 'optical_flow',
])

export const ALLOWED_HOSTS = ['huggingface.co']

/**
 * @typedef {{ name: string, url: string, directory: string }} ModelFile
 * @typedef {{ received: number, total: number }} Progress
 */

/**
 * Confere um arquivo pedido: endereço https de host permitido, pasta conhecida e nome sem caminho.
 * @param {ModelFile} file @param {string[]} [hosts]
 */
export function checkModelFile(file, hosts = ALLOWED_HOSTS) {
  let url
  try {
    url = new URL(file.url)
  } catch {
    throw new Error(tr('Invalid address for {0}.', file.name))
  }
  const local = url.hostname === '127.0.0.1' && hosts.includes('127.0.0.1') // só nos testes
  if ((url.protocol !== 'https:' && !local) || !hosts.includes(url.hostname)) throw new Error(tr('Downloads from {0} are not allowed.', url.hostname))
  if (!MODEL_DIRS.has(file.directory)) throw new Error(tr('Unknown model folder: {0}.', file.directory))
  if (!file.name || file.name !== path.basename(file.name) || !/\.(safetensors|gguf|ckpt|pt|pth|bin)$/i.test(file.name)) throw new Error(tr('Invalid file name: {0}.', file.name))
  return url
}

/**
 * Confere se um .safetensors está inteiro: cabeçalho JSON válido e tamanho que bate com os dados que ele declara.
 * Outros formatos passam (sem formato conhecido para conferir).
 * @param {string} file
 */
export function checkSafetensors(file) {
  if (!file.toLowerCase().replace(/\.part$/, '').endsWith('.safetensors')) return
  const size = statSync(file).size
  const fd = openSync(file, 'r')
  try {
    const head = Buffer.alloc(8)
    if (readSync(fd, head, 0, 8, 0) < 8) throw new Error('vazio')
    const len = Number(head.readBigUInt64LE(0))
    if (len <= 1 || len > 100 * 2 ** 20 || 8 + len > size) throw new Error('cabeçalho')
    const json = Buffer.alloc(len)
    readSync(fd, json, 0, len, 8)
    const meta = JSON.parse(json.toString('utf8'))
    // O maior fim de dado declarado precisa caber no arquivo.
    let end = 0
    for (const [k, v] of Object.entries(meta)) if (k !== '__metadata__') end = Math.max(end, /** @type {any} */ (v).data_offsets?.[1] ?? 0)
    if (8 + len + end > size) throw new Error('dados')
  } catch {
    throw new Error(tr('The file {0} arrived corrupted.', path.basename(file)))
  } finally {
    closeSync(fd)
  }
}

// Conexões ao mesmo tempo: começa com STEP e junta mais STEP enquanto cada leva acelerar pelo menos 15%, até MOST. A que não
// acelerou sai: conexão demais numa internet já cheia atrapalha.
const STEP = 4
const MOST = 24
/** Intervalo entre as medidas (ms). */
const MEASURE = 2000
/** Junta os bytes que chegam até este tanto, ou por este tempo (ms), antes de gravar: gravar cada pedacinho gasta processador à toa. */
const WRITE = 2 ** 20
const WRITE_EVERY = 500
/** Pedaço pedido por vez (bytes), sempre em ordem: no Windows, escrever muito à frente do fim do arquivo enche o vão com zeros. */
const PIECE = 32 * 2 ** 20
/** Conexão que acaba ajuda a mais atrasada, se ainda faltar pelo menos o dobro disto para ela. */
const SPLIT = 4 * 2 ** 20
/** Conexão que trouxe menos que isto em STALL ms está parada: abre outra. */
const ALIVE = 32 * 1024
const STALL = 30_000
/** Sem nenhum byte por este tempo, desiste e deixa o botão de continuar. */
const GIVE_UP = 10 * 60_000

/** Erro que tentar de novo não resolve. */
class Fatal extends Error {}

/** @typedef {{ at: number, end: number }} Span de at (inclusive) até end (exclusive) */

/** sha256 de um arquivo, lido em blocos (o PyTorch tem centenas de MB). @param {string} file */
export function sha256Of(file) {
  const hash = createHash('sha256')
  const buf = Buffer.alloc(8 * 2 ** 20)
  const fd = openSync(file, 'r')
  try {
    for (let n; (n = readSync(fd, buf, 0, buf.length, null)) > 0; ) hash.update(buf.subarray(0, n))
  } finally {
    closeSync(fd)
  }
  return hash.digest('hex')
}

/** O mesmo sem travar o app: um modelo tem gigabytes. @param {string} file @param {AbortSignal} [signal] */
export async function hashFile(file, signal) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file, { highWaterMark: 4 * 2 ** 20, signal })) hash.update(chunk)
  return hash.digest('hex')
}

/** @type {Map<string, { stamp: string, sum: string }>} */
const known = new Map()
/** O sha256 de um arquivo que já está no PC. Um modelo grande leva segundos, então a conta fica guardada enquanto ele não mudar. @param {string} file */
export async function fileHash(file) {
  const { size, mtimeMs } = statSync(file)
  const stamp = `${size}:${mtimeMs}`
  const old = known.get(file)
  if (old?.stamp === stamp) return old.sum
  const sum = await hashFile(file)
  known.set(file, { stamp, sum })
  return sum
}

/**
 * Baixa url para dest. Grava em "<dest>.part", com o mapa do que falta em "<dest>.part.json", e só renomeia no fim.
 * @param {string | URL} url @param {string} dest
 * @param {{ onProgress?: (p: Progress) => void, signal?: AbortSignal, check?: (part: string) => void, sha256?: string, stall?: number, giveUp?: number, pause?: number }} [opts]
 *   check: confere o .part antes de virar o arquivo final; sha256: o arquivo inteiro é conferido por ele no fim, e a versão do
 *   servidor (ETag) deixa de valer entre os pedaços (o PyPI responde com uma no começo do arquivo e outra no resto);
 *   stall, giveUp e pause (primeira espera entre tentativas, ms): só os testes mudam
 * @returns {Promise<string>} dest
 */
export async function fetchFile(url, dest, { onProgress = () => {}, signal, check = () => {}, sha256, stall = STALL, giveUp = GIVE_UP, pause = 1000 } = {}) {
  const name = path.basename(dest)
  const part = `${dest}.part`
  const map = `${part}.json`
  mkdirSync(path.dirname(dest), { recursive: true })

  // Para tudo: cancelado pelo usuário, ou uma conexão achou um erro que não passa.
  const stop = new AbortController()
  const halt = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal
  let lastByte = Date.now()
  /** Tenta até dar certo, esperando cada vez mais (até 30 s). Desiste se nada chegar por giveUp. @template T @param {() => Promise<T>} job @returns {Promise<T>} */
  const insist = async job => {
    for (let fails = 0, seen = lastByte; ; fails++) {
      try {
        return await job()
      } catch (err) {
        halt.throwIfAborted()
        if (err instanceof Fatal) throw err
        // As 5 tentativas valem para o PC que dormiu: o tempo passou, mas a internet pode estar boa.
        if (Date.now() - lastByte > giveUp && fails >= 5) throw new Error(tr('The connection dropped while downloading {0}. Try again to continue where it stopped.', name))
        if (lastByte !== seen) [fails, seen] = [0, lastByte] // andou desde o último erro: a espera recomeça curta
        await wait(Math.min(30_000, pause * 2 ** fails), undefined, { signal: halt })
      }
    }
  }
  // Endereço já resolvido: o Hugging Face redireciona para um link assinado que vale para todos os pedaços, até vencer.
  let link = String(url)
  /** @param {string} range @param {AbortSignal} stop */
  const ask = async (range, stop) => {
    const from = link
    const res = await fetch(from, { headers: { range: `bytes=${range}` }, signal: stop, redirect: 'follow' })
    if (res.ok) {
      link = res.url || from
      return res
    }
    await res.body?.cancel().catch(() => {})
    if (from !== String(url)) link = String(url) // link vencido: volta ao endereço original
    // 408, 429 e 5xx passam com o tempo; o resto (404, 403) não.
    else if (res.status < 500 && ![408, 429].includes(res.status)) throw new Fatal(tr('The server answered {0} for {1}.', res.status, name))
    throw new Error(`HTTP ${res.status}`)
  }
  /** Sinal de uma conexão: cancelar, ou parada por stall ms. */
  const watch = () => {
    const ctrl = new AbortController()
    let got = 0
    const timer = setInterval(() => {
      if (got < ALIVE) ctrl.abort(new Error('stalled'))
      got = 0
    }, stall)
    return { signal: AbortSignal.any([halt, ctrl.signal]), came: (/** @type {number} */ n) => (got += n), done: () => clearInterval(timer), close: () => ctrl.abort() }
  }

  // Tamanho, versão do arquivo e se o servidor aceita pedaços.
  const info = await insist(async () => {
    const w = watch()
    try {
      const res = await ask('0-0', w.signal)
      const total = Number(/\/(\d+)$/.exec(res.headers.get('content-range') ?? '')?.[1] ?? 0)
      return { ranges: res.status === 206 && total > 0, total, etag: res.headers.get('etag') }
    } finally {
      w.done()
      w.close()
    }
  })

  if (!info.ranges) {
    // Servidor sem pedaços (o zip de código do GitHub): uma conexão, do começo.
    rmSync(map, { force: true })
    await insist(async () => {
      const w = watch()
      const file = await open(part, 'w')
      try {
        const res = await fetch(url, { signal: w.signal, redirect: 'follow' })
        if (!res.ok || !res.body) throw res.status < 500 && ![408, 429].includes(res.status) ? new Fatal(tr('The server answered {0} for {1}.', res.status, name)) : new Error(`HTTP ${res.status}`)
        const total = Number(res.headers.get('content-length') ?? 0)
        let received = 0
        for await (const chunk of /** @type {AsyncIterable<Uint8Array>} */ (/** @type {unknown} */ (res.body))) {
          await file.write(chunk).catch(err => {
            throw new Fatal(err.message) // disco cheio ou desconectado
          })
          received += chunk.length
          w.came(chunk.length)
          lastByte = Date.now()
          onProgress({ received, total })
        }
      } finally {
        w.done()
        await file.close()
      }
    })
    return finish()
  }

  const { total, etag } = info
  /** O que falta, em ordem. @type {Span[]} */
  let todo = [{ at: 0, end: total }]
  const had = existsSync(part) ? statSync(part).size : 0
  if (had && existsSync(map)) {
    try {
      const old = JSON.parse(readFileSync(map, 'utf8'))
      // Outra versão do arquivo no servidor: começa de novo, sem misturar as duas.
      // Com sha256, ele diz se é o mesmo arquivo: o Civitai entrega de mais de um servidor, cada um com a sua versão (ETag).
      if (old.total === total && (sha256 && old.sha256 ? old.sha256 === sha256 : old.etag === etag)) todo = old.todo
    } catch {
      // mapa ilegível: começa de novo
    }
  } else if (had && had <= total) todo = had === total ? [] : [{ at: had, end: total }] // .part de versão antiga do Frames: contínuo, do começo
  const left = todo.reduce((n, s) => n + s.end - s.at, 0)
  const disk = statfsSync(path.dirname(dest))
  // O .part pode já ter o tamanho final com vãos dentro: o que conta é o que ele ainda vai crescer.
  if (disk.bavail * disk.bsize < Math.min(left, total - had)) throw new Error(tr('There is not enough disk space for {0}: it needs {1} GB more.', name, Math.ceil((total - had) / 1e8) / 10))

  let received = total - left
  onProgress({ received, total })
  /** Trabalho de cada conexão agora. @type {Set<Span>} */
  const active = new Set()
  const file = await open(part, left < total ? 'r+' : 'w+') // do zero: esvazia o que havia
  /** Guarda o que falta. O disco recebe os dados antes do mapa: depois de uma queda de energia, o mapa nunca promete o que não foi gravado. */
  const save = async () => {
    const missing = [...active, ...todo].filter(s => s.at < s.end).map(({ at, end }) => ({ at, end }))
    await file.datasync()
    writeFileSync(`${map}.new`, JSON.stringify({ total, etag, sha256, todo: missing }))
    renameSync(`${map}.new`, map)
  }
  /** Próximo pedaço; sem nenhum na lista, metade do que falta para a conexão mais atrasada. @returns {Span | null} */
  const take = () => {
    const first = todo[0]
    if (first) {
      const span = { at: first.at, end: Math.min(first.end, first.at + PIECE) }
      first.at = span.end
      if (first.at >= first.end) todo.shift()
      return span
    }
    const slow = [...active].sort((a, b) => b.end - b.at - (a.end - a.at))[0]
    if (!slow || slow.end - slow.at < SPLIT * 2) return null
    const span = { at: slow.at + Math.ceil((slow.end - slow.at) / 2), end: slow.end }
    slow.end = span.at
    return span
  }
  /** Uma ida ao servidor: traz o pedaço, ou o que der. @param {Span} span */
  const bring = async span => {
    if (span.at >= span.end) return
    const w = watch()
    try {
      const res = await ask(`${span.at}-${span.end - 1}`, w.signal)
      if (!res.headers.get('content-range')?.startsWith(`bytes ${span.at}-`) || !res.headers.get('content-range')?.endsWith(`/${total}`) || !res.body) throw new Error('unexpected range')
      if (etag && !sha256 && res.headers.get('etag') !== etag) throw new Fatal(tr('The file {0} changed on the server during the download. Try again.', name))
      /** @type {Uint8Array[]} */
      let batch = []
      let waiting = 0
      let wrote = Date.now()
      const flush = async () => {
        // span.end encolhe quando outra conexão assume a metade de trás; o que passar dele é dela.
        const data = Buffer.concat(batch)
        ;[batch, waiting, wrote] = [[], 0, Date.now()]
        try {
          for (let size = Math.min(data.length, span.end - span.at), done = 0; done < size; ) done += (await file.write(data, done, size - done, span.at + done)).bytesWritten
        } catch (err) {
          throw new Fatal(/** @type {Error} */ (err).message) // disco cheio ou desconectado
        }
        // Enquanto gravava, a metade de trás pode ter mudado de mão: o que passou do fim é contado por quem a pegou.
        const size = Math.min(data.length, span.end - span.at)
        span.at += size
        received += size
        onProgress({ received, total })
      }
      try {
        for await (const chunk of /** @type {AsyncIterable<Uint8Array>} */ (/** @type {unknown} */ (res.body))) {
          batch.push(chunk)
          waiting += chunk.length
          w.came(chunk.length)
          lastByte = Date.now()
          if (waiting >= WRITE || Date.now() - wrote > WRITE_EVERY || span.at + waiting >= span.end) await flush()
          if (span.at >= span.end) break
        }
      } finally {
        if (waiting) await flush() // conexão cortada: o que já chegou vale
      }
      if (span.at < span.end) throw new Error('cut')
    } finally {
      w.done()
      w.close()
    }
  }
  /** @type {Promise<void> | null} */
  let saving = null
  const timer = setInterval(() => {
    // Disco lento: se ainda está guardando, pula esta vez.
    saving ??= save().catch(() => {}).finally(() => (saving = null))
  }, 1000)
  let lanes = 0
  let limit = STEP
  /** @type {unknown} */
  let failure
  /** @type {Promise<void>[]} */
  const running = []
  /** @param {number} id */
  const work = async id => {
    // Parou: nenhum pedaço sai da lista (tirado e não baixado, ele sumia do mapa e o arquivo saía com o buraco).
    const next = () => (halt.aborted ? null : take())
    for (let span = next(); span; span = id < limit || !todo.length ? next() : null) {
      const mine = span
      active.add(mine)
      await insist(() => bring(mine))
      if (mine.at >= mine.end) active.delete(mine)
    }
  }
  const addLanes = () => {
    for (; lanes < limit; lanes++)
      running.push(
        work(lanes).catch(err => {
          failure ??= err
          stop.abort()
        })
      )
  }
  let [best, before, growing] = [0, received, true]
  const meter = setInterval(() => {
    const speed = received - before
    before = received
    if (!growing || !todo.length || !speed) return // sem bytes ainda: as conexões estão abrindo
    if (speed > best * 1.15 && limit < MOST) {
      best = speed
      limit += STEP
      addLanes()
    } else {
      growing = false
      if (speed <= best * 1.15) limit = Math.max(STEP, limit - STEP)
    }
  }, MEASURE)
  try {
    await save()
    addLanes()
    for (let i = 0; i < running.length; i++) await running[i]
    if (failure) throw failure
    // Cancelado entre um pedaço e outro: as conexões saem sem erro, e o .part incompleto não pode virar o arquivo final.
    halt.throwIfAborted()
  } finally {
    clearInterval(timer)
    clearInterval(meter)
    await saving
    await save().catch(() => {})
    await file.close()
  }
  return finish()

  /** Confere o .part e o promove a arquivo final. */
  async function finish() {
    try {
      if (sha256 && (await hashFile(part, signal)) !== sha256.toLowerCase()) throw new Error(tr('The file {0} arrived corrupted.', name))
      check(part)
    } catch (err) {
      signal?.throwIfAborted() // cancelado enquanto conferia: o arquivo inteiro fica para continuar
      rmSync(part, { force: true }) // corrompido: o próximo download começa do zero
      rmSync(map, { force: true })
      throw err
    }
    renameSync(part, dest)
    rmSync(map, { force: true })
    return dest
  }
}

/**
 * Baixa um modelo para <models>/<pasta>/<nome>. Pode rodar de novo: continua de onde parou, e arquivo completo não é baixado outra vez.
 * @param {ModelFile} file @param {string} modelsDir
 * @param {{ onProgress?: (p: Progress) => void, signal?: AbortSignal, hosts?: string[], sha256?: string, stall?: number, giveUp?: number, pause?: number }} [opts]
 * @returns {Promise<string>} caminho final
 */
export async function downloadModel(file, modelsDir, { hosts, ...opts } = {}) {
  const url = checkModelFile(file, hosts)
  const dest = path.join(modelsDir, file.directory, file.name)
  if (existsSync(dest)) {
    const size = statSync(dest).size
    opts.onProgress?.({ received: size, total: size })
    return dest
  }
  return fetchFile(url, dest, { ...opts, check: checkSafetensors })
}

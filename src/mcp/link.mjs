// @ts-check
// Ligação entre o FramesUI aberto e a ponte do MCP (src/mcp/stdio.mjs): um named pipe no Windows (um socket do sistema no Linux) e
// um token guardado na pasta de configurações da pessoa (userData: só ela lê). Nada escuta na rede.
// O token nunca passa pelo pipe: cada lado prova que o conhece (HMAC sobre números novos dos dois lados), então um programa que
// abra o pipe antes do FramesUI não aprende o token nem engana a ponte, e quem não tem o token não passa do primeiro passo.
// Só módulos do Node: a ponte roda com o executável do app em modo Node, fora do pacote (asarUnpack).
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { StringDecoder } from 'node:string_decoder'

export const PROTOCOL = 'framesui-mcp/1'
/** Uma linha (mensagem) maior que isto fecha a ligação: imagem em base64 cabe com folga, um ataque de memória não. */
export const MAX_LINE = 64 * 2 ** 20
const HANDSHAKE_MS = 5000

/**
 * Pipe por perfil e por pessoa: a pasta de configurações entra no nome. No Linux, um socket na pasta de execução da pessoa
 * ($XDG_RUNTIME_DIR, que só ela abre; sem ela, a pasta temporária, e aí quem não tem o token não passa do primeiro passo).
 * @param {string} userData @param {NodeJS.Platform} [platform]
 */
export const pipeName = (userData, platform = process.platform) => {
  const id = `framesui-mcp-${createHash('sha256').update(path.resolve(userData).toLowerCase()).digest('hex').slice(0, 16)}`
  return platform === 'win32' ? `\\\\.\\pipe\\${id}` : path.join(process.env.XDG_RUNTIME_DIR || os.tmpdir(), `${id}.sock`)
}
/** @param {string} userData */
export const tokenFile = userData => path.join(userData, 'mcp-token')

/** Token novo, gravado só para esta pessoa (a pasta de configurações já é dela). @param {string} userData */
export function newToken(userData) {
  mkdirSync(userData, { recursive: true })
  const token = randomBytes(32).toString('hex')
  writeFileSync(tokenFile(userData), token, { mode: 0o600 })
  return token
}
/** @param {string} userData @returns {string | null} */
export function readToken(userData) {
  const file = tokenFile(userData)
  if (!existsSync(file)) return null
  const token = readFileSync(file, 'utf8').trim()
  return /^[0-9a-f]{64}$/.test(token) ? token : null
}
/** Desligar o MCP apaga o token: ponte antiga não liga mais. @param {string} userData */
export const dropToken = userData => rmSync(tokenFile(userData), { force: true })

/** @param {string} token @param {string} label @param {string} a @param {string} b */
const proof = (token, label, a, b) => createHmac('sha256', token).update(`${PROTOCOL}|${label}|${a}|${b}`).digest('hex')
/** @param {unknown} a @param {string} b */
const same = (a, b) => typeof a === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

/**
 * Lê linhas JSON de um socket, com limite de tamanho. Devolve quem pega a próxima linha e quem desliga a leitura.
 * @param {import('node:net').Socket} socket @param {(msg: unknown) => void} onMessage @param {(err: Error) => void} onError
 */
export function readLines(socket, onMessage, onError) {
  // O que chegou da linha ainda aberta, em pedaços: só vira um texto quando a linha fecha. Emendar a cada pedaço e procurar a
  // quebra no texto todo obrigava o Node a remontar a mensagem inteira a cada vez (64 MB em milhares de pedaços levavam 12 s).
  /** @type {string[]} */
  let parts = []
  let size = 0
  let stopped = false
  // Um caractere de vários bytes (é, 日) pode vir partido entre dois pedaços: o decodificador guarda a metade até o resto chegar.
  const utf8 = new StringDecoder('utf8')
  const onData = (/** @type {Buffer | string} */ chunk) => {
    if (stopped) return
    let text = typeof chunk === 'string' ? chunk : utf8.write(chunk)
    let end
    while (!stopped && (end = text.indexOf('\n')) >= 0) {
      const line = (parts.join('') + text.slice(0, end)).trim()
      parts = []
      size = 0
      text = text.slice(end + 1)
      if (!line) continue
      let msg
      try {
        msg = JSON.parse(line)
      } catch {
        socket.off('data', onData)
        return onError(new Error('Invalid message.'))
      }
      onMessage(msg)
    }
    if (stopped || !text) return
    parts.push(text)
    size += text.length
    if (size > MAX_LINE) {
      socket.off('data', onData)
      onError(new Error('Message too large.'))
    }
  }
  socket.on('data', onData)
  return () => {
    stopped = true
    socket.off('data', onData)
  }
}
/** @param {import('node:net').Socket} socket @param {unknown} msg */
export const writeLine = (socket, msg) => socket.write(`${JSON.stringify(msg)}\n`)

/**
 * Próxima mensagem do aperto de mão, com prazo.
 * @param {import('node:net').Socket} socket
 * @returns {Promise<Record<string, unknown>>}
 */
function next(socket) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error('Handshake timed out.')), HANDSHAKE_MS)
    const stop = readLines(
      socket,
      msg => done(null, msg),
      err => done(err),
    )
    const onClose = () => done(new Error('Connection closed during the handshake.'))
    socket.once('close', onClose)
    /** @param {Error | null} err @param {unknown} [msg] */
    function done(err, msg) {
      clearTimeout(timer)
      stop()
      socket.off('close', onClose)
      if (err) reject(err)
      else if (!msg || typeof msg !== 'object' || Array.isArray(msg)) reject(new Error('Invalid handshake.'))
      else resolve(/** @type {Record<string, unknown>} */ (msg))
    }
  })
}

/**
 * Lado do FramesUI: confere quem chegou. Resolve quando a ponte provou o token; recusa (e fecha) se não.
 * @param {import('node:net').Socket} socket @param {string} token
 */
export async function acceptLink(socket, token) {
  try {
    const hello = await next(socket)
    if (hello.hello !== PROTOCOL || typeof hello.nonce !== 'string' || !/^[0-9a-f]{64}$/.test(hello.nonce)) throw new Error('Unknown client.')
    const mine = randomBytes(32).toString('hex')
    writeLine(socket, {
      nonce: mine,
      proof: proof(token, 'server', hello.nonce, mine),
    })
    const answer = await next(socket)
    if (!same(answer.proof, proof(token, 'client', mine, hello.nonce))) throw new Error('Wrong token.')
    writeLine(socket, { ok: true })
  } catch (err) {
    socket.destroy()
    throw err
  }
}

/**
 * Lado da ponte: confere que do outro lado está o FramesUI com o mesmo token, e prova o seu.
 * @param {import('node:net').Socket} socket @param {string} token
 */
export async function openLink(socket, token) {
  try {
    const mine = randomBytes(32).toString('hex')
    writeLine(socket, { hello: PROTOCOL, nonce: mine })
    const reply = await next(socket)
    if (typeof reply.nonce !== 'string' || !/^[0-9a-f]{64}$/.test(reply.nonce)) throw new Error('Unknown server.')
    if (!same(reply.proof, proof(token, 'server', mine, reply.nonce))) throw new Error('The program on the other side is not this FramesUI.')
    writeLine(socket, { proof: proof(token, 'client', reply.nonce, mine) })
    const ok = await next(socket)
    if (ok.ok !== true) throw new Error('FramesUI refused the connection.')
  } catch (err) {
    socket.destroy()
    throw err
  }
}

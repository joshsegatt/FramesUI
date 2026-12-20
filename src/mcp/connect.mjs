// @ts-check
// Ligar ao FramesUI aberto pelo pipe de link.mjs: o que a ponte do MCP (stdio.mjs) e a CLI (src/cli) fazem igual. FramesUI fechado:
// abre o app (só rodando com o executável dele) e espera. Sem token (MCP e CLI desligados em Ajustes): o erro diz como ligar.
// Só módulos do Node: roda com o executável do app em modo Node, fora do pacote (asarUnpack).
import { spawn } from 'node:child_process'
import net from 'node:net'
import { openLink, pipeName, readToken } from './link.mjs'

/** Mensagem de desligado; a CLI e o agente mostram como está. */
export const OFF = 'FramesUI MCP and CLI are off. Turn on "Allow outside agents and the command line" in FramesUI Settings, then try again.'

/** @param {string} name @returns {Promise<net.Socket>} */
const tryConnect = name =>
  new Promise((resolve, reject) => {
    const socket = net.connect(name)
    socket.once('connect', () => resolve(socket))
    socket.once('error', reject)
  })

/**
 * Abre o FramesUI (sem o modo Node) e solta: ele segue aberto depois que quem pediu sair. O mesmo perfil: a pasta de
 * configurações é a do token (e a trava de um FramesUI só vale por perfil). appPath: só rodando do código, a pasta do app.
 * @param {string} dir @param {string | undefined} appPath
 */
function launchApp(dir, appPath) {
  const args = [...(appPath ? [appPath] : []), `--user-data-dir=${dir}`]
  const env = { ...process.env }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'FRAMES_MCP_DIR', 'FRAMES_MCP_APP']) delete env[key]
  // AppImage: o executável de agora some quando esta CLI sair; quem abre o app é o arquivo .AppImage.
  spawn(process.env.APPIMAGE || process.execPath, args, { detached: true, stdio: 'ignore', env }).unref()
}

/**
 * Liga ao app (abrindo-o se preciso) e prova o token. note: avisos para quem está esperando (stderr).
 * @param {{ dir: string, appPath?: string, waitMs?: number, note?: (text: string) => void }} opts
 * @returns {Promise<net.Socket>}
 */
export async function connectApp({ dir, appPath, waitMs = 120_000, note = () => {} }) {
  if (!dir) throw new Error('FRAMES_MCP_DIR is not set: copy the setup from FramesUI Settings.')
  const token = readToken(dir)
  if (!token) throw new Error(OFF)
  const name = pipeName(dir)
  let socket = await tryConnect(name).catch(() => null)
  if (!socket) {
    // Só o executável do FramesUI sabe abrir o app: com o Node puro (npm run cli), quem abre é a pessoa.
    if (!process.versions.electron) throw new Error('FramesUI is not open. Open it (npm start) and try again.')
    note('FramesUI is not open: opening it.')
    launchApp(dir, appPath)
    const until = Date.now() + waitMs
    while (!socket) {
      if (Date.now() > until) throw new Error('FramesUI did not open in time. Open it and try again.')
      await new Promise(r => setTimeout(r, 500))
      socket = await tryConnect(name).catch(() => null)
    }
  }
  await openLink(socket, token)
  socket.on('error', () => {})
  return socket
}

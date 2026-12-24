// Prova do FramesUI MCP no app real: liga em Ajustes, roda a ponte do jeito que o trecho de Ajustes manda (o executável em modo
// Node), gera uma imagem como agente (aparece na fila da janela e entra no histórico), olha o resultado, pede um download e a
// pessoa nega no cartão, tenta arquivo fora do histórico e ligação com token errado, e desliga. Uso: npm run verify:mcp
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { openLink, pipeName } from '../src/mcp/link.mjs'
import { launch, sleep } from './cdp.mjs'

/** Texto da área de transferência do Windows, sem a quebra de linha que o PowerShell põe no fim. */
const readClipboard = () => execFileSync('powershell', ['-NoProfile', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Clipboard -Raw'], { encoding: 'utf8' }).replace(/\r?\n$/, '')
/** @param {string} text */
const writeClipboard = text => text && execFileSync('powershell', ['-NoProfile', '-Command', '[Console]::InputEncoding=[Text.Encoding]::UTF8; Set-Clipboard -Value ([Console]::In.ReadToEnd())'], { input: text })

mkdirSync('.verify', { recursive: true })
const data = enginePaths(framesHome()).data
const settingsFile = path.join(data, 'frames-settings.json')
const historyFile = path.join(data, 'frames-history.json')
// Os ajustes ficam na pasta de dados, a mesma do FramesUI da pessoa: no fim, o MCP volta a como estava.
const settingsBefore = existsSync(settingsFile) ? JSON.parse(readFileSync(settingsFile, 'utf8')) : null

/** @param {boolean} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}

/** Cliente MCP mínimo por stdio, como um agente. */
function client(command, args, env) {
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...env } })
  let buffer = ''
  let stderr = ''
  let id = 0
  const pending = new Map()
  child.stdout.on('data', chunk => {
    buffer += chunk
    let end
    while ((end = buffer.indexOf('\n')) >= 0) {
      const msg = JSON.parse(buffer.slice(0, end))
      buffer = buffer.slice(end + 1)
      pending.get(msg.id)?.(msg)
      pending.delete(msg.id)
    }
  })
  child.stderr.on('data', d => (stderr += d))
  /** @param {string} method @param {unknown} [params] @param {number} [seconds] */
  const ask = (method, params, seconds = 60) =>
    new Promise((resolve, reject) => {
      const n = ++id
      const timer = setTimeout(() => reject(new Error(`Sem resposta a ${method} em ${seconds}s. stderr: ${stderr}`)), seconds * 1000)
      pending.set(n, msg => {
        clearTimeout(timer)
        resolve(msg)
      })
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, ...(params ? { params } : {}) })}\n`)
    })
  /** @param {string} name @param {unknown} args @param {number} [seconds] */
  const tool = async (name, args = {}, seconds) => {
    const reply = await ask('tools/call', { name, arguments: args }, seconds)
    if (reply.error) throw new Error(`${name}: ${reply.error.message}`)
    return reply.result
  }
  return { ask, tool, notify: (method) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method })}\n`), close: () => child.stdin.end(), child }
}

let app
let agent
try {
  app = await launch()
  const { js, shot, waitFor } = app
  const nav = async text => {
    await js(`(() => { const b = [...document.querySelectorAll('.nav-item')].find(b => b.textContent.trim() === ${JSON.stringify(text)}); if (!b) throw new Error('Item da lateral sumiu: ${text}'); b.click() })()`)
    await sleep(700)
  }
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)

  // Ajustes: a chave começa desligada; ligada, mostra o jeito de ligar um agente.
  await nav('Ajustes')
  await waitFor('seção dos agentes', `/Agentes de fora \\(MCP\\)/.test(document.querySelector('.settings .agents h2')?.innerText ?? '')`, 10)
  const toggle = `document.querySelector('.settings .agents input[type=checkbox]')`
  if (await js(`${toggle}.checked`)) {
    await js(`${toggle}.click()`)
    await waitFor('MCP desligado antes da prova', `!${toggle}.checked && !${toggle}.disabled`, 10)
  }
  fail(!(await js(`!!document.querySelector('.agent-setup')`)), 'Desligado, o trecho de ligar um agente não deveria aparecer.')
  await js(`${toggle}.click()`)
  await waitFor('trecho do Claude Code', `/claude mcp add framesui/.test(document.querySelector('.agent-setup pre')?.innerText ?? '')`, 10)
  const claudeLine = await js(`document.querySelector('.agent-setup pre').innerText`)
  // Copiar põe o trecho na área de transferência do Windows (a página sozinha não tem permissão; um usuário achou o botão mudo).
  const clipboardBefore = readClipboard()
  await js(`document.querySelector('.agent-setup button').click()`)
  await waitFor('botão Copiado', `/Copiado/.test(document.querySelector('.agent-setup button')?.innerText ?? '')`, 5)
  const copied = readClipboard()
  writeClipboard(clipboardBefore)
  fail(copied === claudeLine.trim(), `Copiar deveria pôr o trecho na área de transferência; veio: ${copied.slice(0, 80)}`)
  await js(`[...document.querySelectorAll('.agents .tabs button')].find(b => b.innerText.trim() === 'Outros apps (JSON)').click()`)
  await sleep(300)
  const config = JSON.parse(await js(`document.querySelector('.agent-setup pre').innerText`)).mcpServers.framesui
  console.log('claude code:', claudeLine.replace(/"[^"]*"/g, '"…"'))
  fail(config.env.ELECTRON_RUN_AS_NODE === '1' && existsSync(config.args[0]) && existsSync(config.command), 'O trecho deveria apontar para o executável e a ponte que existem.')
  fail(JSON.parse(readFileSync(settingsFile, 'utf8')).mcp === true, 'Ligar deveria ficar guardado nos ajustes.')
  await js(`document.querySelector('.settings [data-tab=mcp]')?.click()`)
  await sleep(300)
  await shot('80-mcp-ajustes')

  // A ponte, como o agente abre.
  agent = client(config.command, config.args, config.env)
  const init = await agent.ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'verify-mcp', version: '1' } })
  agent.notify('notifications/initialized')
  console.log('initialize:', init.result.serverInfo.title, init.result.serverInfo.version, init.result.protocolVersion)
  fail(init.result.serverInfo.name === 'framesui' && !/comfy/i.test(JSON.stringify(init)), 'A resposta do initialize está errada.')
  await waitFor('agente ligado na tela', `document.querySelector('.agent-links')?.innerText === '1 agente conectado'`, 10)
  const tools = (await agent.ask('tools/list')).result.tools.map(t => t.name)
  console.log(`ferramentas (${tools.length}):`, tools.join(', '))
  for (const t of ['image_generate', 'image_models', 'history_search', 'history_image', 'tools_upscale', 'models_download']) fail(tools.includes(t), `Faltou a ferramenta ${t}.`)
  for (const t of ['flow_open', 'agents_set', 'agents_answer', 'engine_boot', 'app_diagnostics', 'app_copy', 'history_copy']) fail(!tools.includes(t), `${t} não deveria estar à vista de um agente.`)
  fail(tools.every(t => /^[a-zA-Z0-9_-]{1,64}$/.test(t)), 'Nome de ferramenta fora do padrão da API do Claude.')

  // Gera como agente: aparece na fila da janela e entra no histórico.
  const models = JSON.parse((await agent.tool('image_models')).content[0].text)
  const model = models.find(m => !m.missing)
  fail(!!model, 'Nenhum modelo de imagem instalado para a prova.')
  const before = JSON.parse(readFileSync(historyFile, 'utf8')).length
  const generating = agent.tool('image_generate', { prompt: 'a red paper boat on a calm lake, morning light', template: model.name, format: '1:1', quality: 'draft', seed: 7 }, 300)
  await waitFor('pedido do agente na fila da janela', `[...document.querySelectorAll('.queue-item .queue-name')].some(s => /^Agente: a red paper boat/.test(s.innerText))`, 60)
  await js(`document.querySelector('button[popovertarget="queue"]').click()`)
  await sleep(400)
  await shot('81-mcp-na-fila')
  await js(`document.querySelector('#queue')?.hidePopover?.()`)
  const made = await generating
  fail(!made.isError, `A geração do agente falhou: ${made.content[0].text}`)
  const [entry] = JSON.parse(made.content[0].text)
  console.log('gerado pelo agente:', entry.model, `${entry.width}×${entry.height}`, `seed ${entry.seed}`, `${entry.seconds}s`, '|', path.basename(entry.path))
  fail(existsSync(entry.path) && !('graph' in entry), 'O resultado deveria trazer o caminho do arquivo e não o pedido ao motor.')
  fail(JSON.parse(readFileSync(historyFile, 'utf8')).length === before + 1, 'A geração do agente deveria entrar no histórico.')
  await waitFor('fila vazia depois do agente', `!document.querySelector('.queue-item')`, 30)

  // O agente olha o resultado.
  const seen = await agent.tool('history_image', { file: entry.file })
  const jpeg = Buffer.from(seen.content[0].data, 'base64')
  console.log('history_image:', seen.content[0].mimeType, `${(jpeg.length / 1024).toFixed(0)} KB`)
  fail(seen.content[0].type === 'image' && jpeg[0] === 0xff && jpeg[1] === 0xd8, 'history_image deveria devolver um JPEG.')
  const search = JSON.parse((await agent.tool('history_search', { query: 'red paper boat', limit: 5 })).content[0].text)
  fail(search.entries[0]?.file === entry.file, 'history_search deveria achar o resultado novo primeiro.')

  // Fora do histórico, nada: nem caminho, nem arquivo de outra pasta.
  const outside = await agent.tool('history_image', { file: '..\\..\\..\\Windows\\win.ini' })
  fail(outside.isError === true && /not in the history/.test(outside.content[0].text), 'Arquivo fora do histórico deveria ser recusado.')
  const wrong = await agent.tool('image_generate', { prompt: 'x', batch: 9 })
  fail(wrong.isError === true && /batch: must be at most 4/.test(wrong.content[0].text), 'Entrada fora do schema deveria voltar com o motivo.')

  // Download pedido pelo agente: cartão na janela; a pessoa não permite.
  const download = agent.tool('models_download', { name: 'verify_mcp_nao_existe' }, 60)
  await waitFor('cartão de permissão', `/Um agente quer baixar verify_mcp_nao_existe/.test(document.querySelector('.agent-ask h2')?.innerText ?? '')`, 20)
  await shot('82-mcp-pedido-de-download')
  await js(`[...document.querySelectorAll('.agent-ask .btn')].find(b => b.innerText.trim() === 'Não permitir').click()`)
  const denied = await download
  console.log('download negado:', denied.content[0].text)
  fail(denied.isError === true && /needs the person to allow it/.test(denied.content[0].text), 'O download negado deveria voltar recusado ao agente.')
  fail(!(await js(`!!document.querySelector('.agent-ask')`)), 'O cartão deveria sumir depois da resposta.')

  // Quem não tem o token não passa (mesmo pipe, prova errada).
  const intruder = await new Promise((resolve, reject) => {
    const s = net.connect(pipeName(config.env.FRAMES_MCP_DIR), () => resolve(s))
    s.once('error', reject)
  })
  const refused = await openLink(/** @type {any} */ (intruder), '0'.repeat(64)).then(
    () => 'ligou',
    err => err.message,
  )
  console.log('token errado:', refused)
  fail(/not this FramesUI/.test(refused), 'Uma ligação com token errado deveria ser recusada.')

  // Atividade em Ajustes.
  await waitFor('atividade em Ajustes', `/models_download/.test(document.querySelector('.agent-activity')?.innerText ?? '')`, 10)
  const activity = await js(`[...document.querySelectorAll('.agent-activity li')].slice(0, 8).map(li => li.innerText.replace(/\\n/g, ' ')).join(' | ')`)
  console.log('atividade:', activity)
  fail(/models_download não permitido/.test(activity) && /image_generate feito/.test(activity), 'A atividade deveria mostrar o download negado e a geração feita.')
  await js(`document.querySelector('.settings [data-tab=mcp]')?.click()`)
  await js(`document.querySelector('.settings .agents').scrollIntoView()`)
  await sleep(300)
  await shot('83-mcp-atividade')

  // Desligado: a ligação cai e a ponte responde dizendo como ligar.
  await js(`${toggle}.click()`)
  await waitFor('MCP desligado', `!${toggle}.checked && !${toggle}.disabled`, 10)
  await sleep(500)
  const off = await agent.ask('tools/call', { name: 'image_models', arguments: {} }, 20)
  console.log('desligado:', off.error?.message)
  fail(/MCP and CLI are off/.test(off.error?.message ?? ''), 'Desligado, a ponte deveria dizer como ligar.')
  console.log('verify:mcp: ok')
} catch (err) {
  console.error('verify:mcp: FALHOU -', err.message)
  process.exitCode = 1
} finally {
  agent?.close()
  app?.close()
  await sleep(1500)
  // Os ajustes voltam a como estavam (o MCP é da pessoa ligar).
  if (existsSync(settingsFile)) {
    const now = JSON.parse(readFileSync(settingsFile, 'utf8'))
    writeFileSync(settingsFile, JSON.stringify({ ...now, mcp: settingsBefore?.mcp === true }))
  }
}

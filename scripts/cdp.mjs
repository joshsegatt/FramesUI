// Abre o app de verdade e dirige a janela pelo protocolo de depuração do Chrome (sem dependência extra).
// Usado por scripts/verify.mjs (prova de tela) e scripts/bench.mjs (medição de leveza).
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import electron from 'electron'

// FRAMES_TEST_PORT: outra porta, quando outro programa em teste neste PC já usa esta.
export const PORT = Number(process.env.FRAMES_TEST_PORT) || 9333
// Perfil próprio das provas: o Frames do usuário pode ficar aberto (a trava de um Frames só vale por perfil) e o fluxo dele não muda.
export const PROFILE = `--user-data-dir=${path.resolve('.verify', 'perfil')}`
export const sleep = ms => new Promise(r => setTimeout(r, ms))

/**
 * Abre no palco uma imagem gerada comum (resultado de ferramenta, como o recorte, não tem Editar nem serve de partida igual):
 * de Recentes e, se as últimas foram todas de ferramentas (outra prova pode ter deixado várias), do Histórico. Sem nenhuma, falha.
 * @param {{ js: (code: string) => Promise<any>, waitFor: (what: string, code: string, seconds: number) => Promise<any> }} app
 */
export async function openGenerated({ js, waitFor }) {
  /** @param {string} sel */
  const pick = sel => `(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find(b => /\\/Frames_\\d+_\\.png$/.test(b.querySelector('img')?.src ?? '')); b?.click(); return !!b })()`
  if (await js(pick('.recent .grid button'))) return
  await js(`(() => { const b = document.querySelector('.nav-item:has([data-icon=history])'); if (!b) throw new Error('Item da lateral sumiu: Histórico'); b.click() })()`)
  await waitFor('Histórico', `!!document.querySelector('.page.gallery .tiles button')`, 10)
  // Outra prova pode ter deixado mais de cem imagens de carrossel no topo: a busca pelo nome do arquivo acha a comum.
  await js(`(() => { const i = document.querySelector('.page.gallery .tpl-search'); if (!i) throw new Error('Busca do Histórico sumiu'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'Frames_0'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await sleep(600)
  if (await js(pick('.page.gallery .tiles button'))) return
  throw new Error('Nenhuma imagem gerada comum no Histórico para a prova.')
}

/** No Início (nada no palco) o painel é a folha dos ajustes finos: abre, se estiver fechada. Com um resultado na tela, já está ao lado. */
export async function tune(/** @type {(code: string) => Promise<any>} */ js) {
  await js(`document.querySelector('.app[data-home]:not([data-tuning]) .composer-row .btn[aria-expanded]')?.click()`)
  await sleep(400)
}

/** Abre uma sessão de depuração numa página do app. */
export async function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((ok, fail) => Object.assign(ws, { onopen: ok, onerror: fail }))
  let nextId = 0
  const pending = new Map()
  ws.onmessage = ev => {
    const msg = JSON.parse(ev.data)
    pending.get(msg.id)?.(msg)
    pending.delete(msg.id)
  }
  const cdp = (method, params = {}) =>
    new Promise((ok, fail) => {
      const id = ++nextId
      pending.set(id, msg => (msg.error ? fail(new Error(msg.error.message)) : ok(msg.result)))
      ws.send(JSON.stringify({ id, method, params }))
    })
  // Erro dentro da página (exceção ou promessa recusada) falha aqui, em vez de voltar como "vazio" e passar em silêncio.
  const js = async expression => {
    const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (exceptionDetails) throw new Error(`Erro na página: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`)
    return result.value
  }
  const shot = async name => {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    writeFileSync(`.verify/${name}.png`, Buffer.from(data, 'base64'))
    console.log(`print: .verify/${name}.png`)
  }
  const waitFor = async (what, expression, seconds) => {
    for (let i = 0; i < seconds * 4; i++) {
      if (await js(expression)) return
      await sleep(250)
    }
    // Na falha, guarda o que estava na tela para entender o porquê.
    await shot('falha').catch(() => {})
    throw new Error(`Não aconteceu em ${seconds}s: ${what}`)
  }
  return { cdp, js, shot, waitFor }
}

/** Liga o Frames (em português, que é o texto procurado pelas provas; FRAMES_LANG troca) e conecta na janela principal. close() fecha o app. @param {string[]} [more] mais opções do Electron @param {string[]} [after] o que vai depois do app, como um link */
export async function launch(more = [], after = []) {
  // O Windows marca a janela como escondida quando a tela apaga ou fica atrás de outra; aí o Chromium pausa
  // medições e animações e o editor não desenha as ligações. O teste não pode depender de alguém olhando a tela.
  // FRAMES_PROOF_HIDDEN: sem essa ajuda, para provar o que o app faz minimizado de verdade.
  const real = !!process.env.FRAMES_PROOF_HIDDEN
  const FLAGS = real ? [] : ['--disable-features=CalculateNativeWinOcclusion', '--disable-renderer-backgrounding', '--disable-background-timer-throttling']
  // FRAMES_APP: o executável do app empacotado (release/win-unpacked/FramesUI.exe), para provar o que vai no instalador.
  const [cmd, rest] = process.env.FRAMES_APP ? [process.env.FRAMES_APP, []] : [/** @type {any} */ (electron), ['.']]
  const app = spawn(cmd, [`--remote-debugging-port=${PORT}`, PROFILE, ...more, ...FLAGS, ...rest, ...after], { stdio: 'ignore', env: { FRAMES_LANG: 'pt-BR', FRAMES_TEST_LIBRARY: path.join(os.tmpdir(), 'frames-prova-resultados'), ...process.env, FRAMES_TEST_VISIBLE: real ? '' : '1' } })
  // Tela apagada deixa a página oculta e pausa o desenho, e a flag acima não cobre isso: FRAMES_TEST_VISIBLE faz a janela
  // contar como visível (main.mjs). Aqui só se pede que o PC não durma; a tela pode apagar.
  // Script em base64 (-EncodedCommand): sem briga de aspas entre JS, PowerShell e C#. Sai junto com este processo,
  // mesmo se o teste for cancelado no meio (Wait-Process no Node), para o PC não ficar preso acordado.
  const keepAwake = `Add-Type -Name P -Namespace W -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'; [W.P]::SetThreadExecutionState([uint32]2147483649) | Out-Null; Wait-Process -Id ${process.pid}`
  const awake =
    process.platform === 'win32'
      ? spawn('powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(keepAwake, 'utf16le').toString('base64')], { stdio: 'ignore', windowsHide: true })
      : null
  const close = () => {
    app.kill()
    awake?.kill()
  }
  try {
    let main
    for (let i = 0; i < 60 && !main; i++) {
      if (app.exitCode !== null) throw new Error('O Frames fechou ao abrir: outra prova já está rodando?')
      await sleep(500)
      try {
        main = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(t => t.type === 'page' && t.url.endsWith('index.html'))
      } catch { /* ainda abrindo */ }
    }
    if (!main) throw new Error('A janela do Frames não abriu.')
    const session = await connect(main)
    // Com outra janela na frente, sair de um campo não avisa a página, e o que se salva ao sair não era salvo.
    if (!real) await session.cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
    // Linha do tempo de visibilidade da página (oculta = o navegador desenha devagar); lida no diagnóstico de falha.
    await session.js(`(() => {
      const t0 = Date.now()
      window.__vis = [[0, document.visibilityState]]
      document.addEventListener('visibilitychange', () => window.__vis.push([Math.round((Date.now() - t0) / 1000), document.visibilityState]))
    })()`)
    return { ...session, close, pid: /** @type {number} */ (app.pid) }
  } catch (err) {
    close()
    throw err
  }
}

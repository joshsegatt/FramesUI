// Prova do começo de uso e do histórico grande, numa pasta de dados à parte (a do usuário não é tocada): 700 itens no histórico,
// busca, foto arrastada e colada, primeira imagem com um clique sem nenhum modelo, GIF e WebP animado de um vídeo do histórico,
// aviso do Windows e segunda abertura.
// Uso: npm run verify:first   (precisa do motor instalado e do Z-Image Turbo Int8 baixado; gera 4 imagens e sobrescreve a área de transferência)
import { execFileSync, spawn } from 'node:child_process'
import { closeSync, copyFileSync, existsSync, linkSync, mkdirSync, openSync, readFileSync, readSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync, writeSync } from 'node:fs'
import path from 'node:path'
import electron from 'electron'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { launch, PROFILE, sleep } from './cdp.mjs'

const real = framesHome()
const home = `${real}-verify`
const ITEMS = 700
// O motor da prova é o da instalação de verdade (a pasta à parte está vazia: sozinha, ela escolheria o Frames Engine).
const kind = engineKind(process.env, real)
const { data } = enginePaths(home, kind)
const historyFile = path.join(data, 'frames-history.json')
// O motor da prova é o de verdade, por um atalho.
const engineLink = enginePaths(home, kind).engine
const clean = () => {
  if (existsSync(engineLink)) unlinkSync(engineLink) // só o atalho: o motor de verdade fica
  rmSync(home, { recursive: true, force: true })
}
/** Copia um arquivo menos o fim, como um download que parou. */
const cutCopy = (from, to, less) => {
  const [a, b] = [openSync(from, 'r'), openSync(to, 'w')]
  const buf = Buffer.alloc(16 * 2 ** 20)
  for (let left = statSync(from).size - less; left > 0; ) {
    const n = readSync(a, buf, 0, Math.min(left, buf.length), null)
    writeSync(b, buf, 0, n)
    left -= n
  }
  closeSync(a)
  closeSync(b)
}
/** Janela do app pelo Windows: minimiza (6) ou diz se está minimizada. */
const win32 = (pid, what) =>
  execFileSync('powershell', [
    '-NoProfile',
    '-Command',
    `Add-Type -Name U -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);'; $h = (Get-Process -Id ${pid}).MainWindowHandle; ${what === 'minimize' ? '[W.U]::ShowWindow($h, 6)' : '[W.U]::IsIconic($h)'}`,
  ])
    .toString()
    .trim()

mkdirSync('.verify', { recursive: true })
clean()
for (const d of ['output', 'input', 'models/vae', 'models/background_removal', 'models/text_encoders', 'models/diffusion_models']) mkdirSync(path.join(data, d), { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
const art = path.resolve('src/renderer/assets/vitrine/falesia.jpg')
const first = path.join(data, 'output', 'Frames_0.jpg')
copyFileSync(art, first)
const entry = n => ({ file: `Frames_${n}.jpg`, prompt: `test landscape number ${n}`, seed: n, steps: 8, cfg: 1, width: 1344, height: 768, model: 'Z-Image-Turbo Int8', seconds: 5, at: Date.now() - (n + 1) * 60_000 })
for (let n = 1; n < ITEMS; n++) linkSync(first, path.join(data, 'output', `Frames_${n}.jpg`))
// O mais antigo de todos é favorito: era o que o limite de 500 apagava.
// Um dos itens é um vídeo de verdade (o da vitrine, LTX-2.3 1280x704, 5 s): a prova do GIF faz animação dele.
const VIDEO = 'Frames_video_00001_.mp4'
copyFileSync(path.resolve('src/renderer/assets/vitrine/chuva.mp4'), path.join(data, 'output', VIDEO))
const video = { ...entry(1), kind: 'video', file: VIDEO, prompt: 'woman in the night rain, slow push in', seed: 11, steps: 0, width: 1280, height: 704, duration: 5, model: 'LTX-2.3' }
writeFileSync(historyFile, JSON.stringify([...Array(ITEMS - 1).keys()].map(n => (n === 1 ? video : entry(n))).concat({ ...entry(ITEMS - 1), prompt: 'Farol ao pôr do sol', fav: true })))
// O modelo indicado, com o último arquivo interrompido no meio: o clique baixa só os 40 MB que faltam.
const models = path.join(enginePaths(real, kind).data, 'models')
for (const f of ['text_encoders/qwen_3_4b_fp8_mixed.safetensors', 'diffusion_models/z_image_turbo_int8_convrot.safetensors']) linkSync(path.join(models, f), path.join(data, 'models', f))
cutCopy(path.join(models, 'vae/ae.safetensors'), path.join(data, 'models/vae/ae.safetensors.part'), 40 * 2 ** 20)

// O mesmo para o modelo que remove o fundo.
cutCopy(path.join(models, 'background_removal/birefnet.safetensors'), path.join(data, 'models/background_removal/birefnet.safetensors.part'), 20 * 2 ** 20)

process.env.FRAMES_HOME = home
// O app abre no motor do atalho: sem a chave, ele olharia a pasta à parte e instalaria o Frames Engine ao lado nela.
process.env.FRAMES_ENGINE = kind
process.env.FRAMES_TEST_IDLE_MS = '20000' // o GIF é pedido com o motor dormindo (no app de verdade, 10 minutos)
let app
try {
  app = await launch()
  const { js, cdp, shot, waitFor, pid } = app
  const history = () => JSON.parse(readFileSync(historyFile, 'utf8'))
  const log = () => readFileSync(path.join(data, 'logs', 'frames.log'), 'utf8')
  const nav = async text => {
    await js(`(() => { const b = [...document.querySelectorAll('.nav-item')].find(b => b.textContent.trim() === ${JSON.stringify(text)}); if (!b) throw new Error('Item da lateral sumiu: ${text}'); b.click() })()`)
    await sleep(700)
  }
  const type = (selector, text) =>
    js(`(() => {
      const t = document.querySelector(${JSON.stringify(selector)})
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(t), 'value').set.call(t, ${JSON.stringify(text)})
      t.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
  const fail = (ok, text) => {
    if (!ok) throw new Error(text)
  }
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)

  // Nenhum modelo: o bloco indica um e o Gerar espera.
  await waitFor('indicação do primeiro modelo', '!!document.querySelector(".starter .btn.primary")', 60)
  const starter = await js('document.querySelector(".starter").innerText.replace(/\\n+/g, " | ")')
  console.log('primeira imagem:', starter)
  fail(/Z-Image-Turbo Int8/.test(starter) && /Cabe na placa/.test(starter), 'O bloco deveria indicar o Z-Image-Turbo Int8 e dizer que cabe.')
  await nav('Início')
  await sleep(1200)
  await shot('60-primeira-imagem')

  // Histórico inteiro, aos poucos, com busca.
  await nav('Histórico')
  const count = () => js(`({ texto: document.querySelector('.gallery header span').innerText, cartoes: document.querySelectorAll('.tiles li').length })`)
  const opened = await count()
  console.log('histórico:', JSON.stringify(opened))
  fail(opened.texto === `${ITEMS} resultados`, `O histórico deveria mostrar os ${ITEMS}.`)
  fail(opened.cartoes < 200, 'A lista deveria entrar aos poucos.')
  await shot('61-historico-grande')
  for (let i = 0; i < 40 && (await count()).cartoes < ITEMS; i++) {
    await js(`document.querySelector('.work').scrollTo(0, 1e9)`)
    await sleep(150)
  }
  fail((await count()).cartoes === ITEMS, 'Rolando até o fim, os mais antigos deveriam aparecer.')
  await type('.gallery .tpl-search', 'por do SOL')
  await sleep(400)
  const found = await js(`[...document.querySelectorAll('.tiles li span')].map(s => s.innerText)`)
  console.log('busca "por do SOL":', JSON.stringify(found))
  fail(found.length === 1 && found[0] === 'Farol ao pôr do sol', 'A busca deveria achar só o farol.')
  await shot('62-busca-no-historico')
  await type('.gallery .tpl-search', 'nada disso existe')
  await sleep(300)
  fail(/Nada encontrado/.test(await js('document.querySelector(".gallery .empty").innerText')), 'Busca vazia deveria dizer que não achou.')
  await nav('Favoritos')
  fail((await count()).texto === '1 resultado' && (await js('document.querySelector(".gallery .tpl-search").value')) === '', 'Favoritos deveria abrir com o farol, sem a busca do Histórico.')

  // Foto arrastada do Explorador: aviso enquanto está em cima, abre ao soltar; o que não é imagem explica.
  await nav('Início')
  await js(`window.__foto = async (type, name, mime) => {
    const c = Object.assign(document.createElement('canvas'), { width: 640, height: 400 })
    const g = c.getContext('2d'); g.fillStyle = '#7a3b12'; g.fillRect(0, 0, 640, 400); g.fillStyle = '#f4c27a'; g.fillRect(200, 100, 240, 200)
    const blob = mime.startsWith('image/') ? await new Promise(r => c.toBlob(r, mime)) : new Blob(['texto'])
    const dt = new DataTransfer(); dt.items.add(new File([blob], name, { type: mime }))
    document.querySelector('.composer textarea').dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }))
  }`)
  await js(`__foto('dragover', 'minha.png', 'image/png')`)
  await sleep(300)
  fail((await js('document.querySelector(".flow-drop")?.innerText')) === 'Solte para abrir a foto', 'Faltou o aviso de soltar a foto.')
  await shot('63-arrastando-foto')
  await js(`__foto('drop', 'minha.png', 'image/png')`)
  await waitFor('foto arrastada no palco', '/minha.png/.test(document.querySelector(".result .caption-prompt")?.innerText ?? "") && !document.querySelector(".flow-drop")', 10)
  await shot('64-foto-aberta')
  await js(`[...document.querySelectorAll('.result .btn')].find(b => b.innerText.trim() === 'Fechar foto').click()`)
  await js(`__foto('dragover', 'nota.txt', 'text/plain')`)
  await sleep(200)
  await js(`__foto('drop', 'nota.txt', 'text/plain')`)
  await waitFor('aviso de arquivo que não é imagem', '/PNG, JPG ou WEBP/.test(document.querySelector(".stage .error")?.innerText ?? "")', 10)

  // Colar de verdade: imagem na área de transferência do Windows e Ctrl+V com o cursor no campo de texto.
  await js(`window.api.copy('Frames_0.jpg')`)
  await js(`document.querySelector('.composer textarea').focus()`)
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'v', code: 'KeyV', modifiers: 2, windowsVirtualKeyCode: 86, commands: ['paste'] })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'v', code: 'KeyV', modifiers: 2, windowsVirtualKeyCode: 86 })
  await waitFor('foto colada no palco', '/Sua foto/.test(document.querySelector(".result .caption-meta")?.innerText ?? "") && !document.querySelector(".stage .error")', 10)
  console.log('colada:', await js('document.querySelector(".result .caption-meta").innerText'))
  await js(`[...document.querySelectorAll('.result .btn')].find(b => b.innerText.trim() === 'Fechar foto').click()`)

  // Um clique: baixa o que falta e gera sozinho, com um exemplo no texto.
  await js('document.querySelector(".starter .btn.primary").click()')
  await sleep(250)
  await shot('65-baixando')
  console.log('baixando:', await js('document.querySelector(".starter")?.innerText.replace(/\\n+/g, " | ") ?? "(já terminou)"'))
  await waitFor('primeira imagem pronta', `/platinum hair/.test(document.querySelector('.result .caption-prompt')?.innerText ?? '') && !!document.querySelector('.result img')?.complete || !!document.querySelector('.stage .error')`, 600)
  await sleep(1200)
  fail(!(await js('!!document.querySelector(".stage .error")')), `A primeira imagem falhou: ${await js('document.querySelector(".stage .error")?.innerText')}`)
  fail(!(await js('!!document.querySelector(".starter")')), 'Com o modelo no PC, o bloco deveria sumir.')
  console.log('primeira imagem pronta:', await js('document.querySelector(".caption-prompt").innerText'), '|', await js('document.querySelector(".caption-meta").innerText'))
  await shot('66-primeira-imagem-pronta')
  const after = history()
  fail(after.length === ITEMS + 1 && after.at(-1).fav, `O histórico deveria ter ${ITEMS + 1} com o favorito antigo no fim; tem ${after.length}.`)

  // Foto como ponto de partida: vai para o painel.
  await js(`__foto('dragover', 'minha.png', 'image/png')`)
  await sleep(200)
  await js(`__foto('drop', 'minha.png', 'image/png')`)
  await waitFor('botão de usar como entrada', `[...document.querySelectorAll('.result .btn')].some(b => b.innerText.trim() === 'Usar como imagem de entrada')`, 10)
  await js(`[...document.querySelectorAll('.result .btn')].find(b => b.innerText.trim() === 'Usar como imagem de entrada').click()`)
  await waitFor('foto no painel', '!!document.querySelector(".panel .start-img img")?.naturalWidth', 10)
  await js(`[...document.querySelectorAll('.panel .start-img .btn')].find(b => b.innerText.trim() === 'Remover').click()`)

  // Remover fundo pela primeira vez: pede para baixar o modelo e, quando ele chega, recorta sozinho.
  await js(`__foto('dragover', 'minha.png', 'image/png')`)
  await sleep(200)
  await js(`__foto('drop', 'minha.png', 'image/png')`)
  await waitFor('botão de remover fundo', `[...document.querySelectorAll('.result .btn')].some(b => b.innerText.trim() === 'Remover fundo')`, 10)
  await js(`[...document.querySelectorAll('.result .btn')].find(b => b.innerText.trim() === 'Remover fundo').click()`)
  await waitFor('pedido de download', '/baixa o modelo que remove o fundo/.test(document.querySelector(".result .confirm")?.innerText ?? "")', 5)
  await shot('69-baixar-remover-fundo')
  await js(`[...document.querySelectorAll('.result .confirm .btn')].find(b => b.innerText.trim() === 'Baixar e remover').click()`)
  await waitFor('recorte sozinho depois do download', '!!document.querySelector(".result img[data-cutout]")?.complete || !!document.querySelector(".stage .error")', 120)
  fail(!(await js('!!document.querySelector(".stage .error")')), `Remover fundo falhou: ${await js('document.querySelector(".stage .error")?.innerText')}`)
  console.log('sem fundo:', await js('document.querySelector(".caption-meta").innerText'))

  // GIF e WebP animado de um vídeo do histórico: só o motor, sem modelo nenhum. O resultado entra no histórico como imagem animada.
  const outDir = path.join(data, 'output')
  const makeLoop = async (format, size, shotName) => {
    await nav('Histórico')
    await js(`[...document.querySelectorAll('.tiles li button')].find(b => b.querySelector('video')).click()`)
    await waitFor('vídeo aberto', `!!document.querySelector('.result video') && [...document.querySelectorAll('.result figcaption .btn')].some(b => b.innerText.trim() === 'Fazer GIF')`, 10)
    const total = history().length
    await js(`[...document.querySelectorAll('.result figcaption .btn')].find(b => b.innerText.trim() === 'Fazer GIF').click()`)
    await sleep(300)
    await js(`[...document.querySelectorAll('#loop .tabs button')].find(b => b.innerText.trim() === ${JSON.stringify(format)}).click()`)
    await sleep(200)
    const menu = await js(`document.querySelector('#loop').innerText.replace(/\\n+/g, ' | ')`)
    if (shotName) await shot(shotName)
    await js(`[...document.querySelectorAll('#loop > button')].find(b => b.innerText.startsWith(${JSON.stringify(size)})).click()`)
    await waitFor(`${format} pronto`, `!!document.querySelector('.stage .error') || /^${format} ·/.test(document.querySelector('.result .caption-meta')?.innerText ?? '') && !!document.querySelector('.result img')?.complete`, 120)
    fail(!(await js('!!document.querySelector(".stage .error")')), `${format} falhou: ${await js('document.querySelector(".stage .error")?.innerText')}`)
    for (let i = 0; i < 20 && history().length === total; i++) await sleep(250)
    const [made] = history()
    const bytes = readFileSync(path.join(outDir, made.file))
    const meta = await js('document.querySelector(".result .caption-meta").innerText')
    console.log(`${format}: menu ${menu} | ${meta} | ${made.file}, ${(bytes.length / 1e6).toFixed(2)} MB`)
    fail(history().length === total + 1 && made.tool === 'loop' && made.prompt === video.prompt, `${format}: deveria entrar um item no histórico, do vídeo.`)
    return { made, bytes, meta }
  }
  // Motor dormindo: o GIF tem de acordá-lo, como qualquer geração.
  await waitFor('motor dormindo antes do GIF', 'document.querySelector(".foot .ready")?.dataset.engine === "asleep"', 90)
  const gif = await makeLoop('GIF', 'Médio', '70-menu-gif')
  fail(gif.bytes.subarray(0, 6).toString() === 'GIF89a' && gif.made.width === 480 && gif.made.height === 264, 'O GIF deveria ter 480x264.')
  // No Frames Engine o GIF sai pronto do motor (FramesSaveGIF); no ComfyUI, dos quadros montados no app.
  const gifNode = engineKind() === 'frames' ? 'FramesSaveGIF' : 'PreviewImage'
  fail(Object.values(gif.made.graph ?? {}).some((/** @type {any} */ n) => n.class_type === gifNode), `O GIF deveria sair do ${gifNode}.`)
  fail(/^GIF · animado, sem som · 480×264/.test(gif.meta), `Legenda do GIF errada: ${gif.meta}`)
  fail(await js(`!document.querySelector('.result figcaption .btn[popovertarget="upscale"]') && ![...document.querySelectorAll('.result figcaption .btn')].some(b => b.innerText.trim() === 'Editar')`), 'Num GIF, Editar e Ampliar não valem.')
  await sleep(1500) // a entrada do resultado desfoca por 1,1 s
  fail(await js(`document.querySelector('.result img').getBoundingClientRect().width <= 481`), 'O GIF deveria aparecer no tamanho dele, sem esticar.')
  await shot('71-gif')
  const webp = await makeLoop('WebP', 'Pequeno')
  fail(webp.bytes.subarray(8, 12).toString() === 'WEBP' && webp.made.width === 320 && webp.made.height === 176, 'O WebP deveria ter 320x176.')

  // Janela minimizada: um aviso no fim da fila, não um por imagem.
  const shown = () => log().split('Windows notification shown.').length - 1
  const before = history().length
  const start = shown()
  await type('.composer textarea', 'um barquinho vermelho num lago calmo, placa escrito "Olá"')
  await sleep(200)
  await js('document.querySelector(".composer .btn.primary").click()')
  await js('document.querySelector(".composer .btn.primary").click()')
  win32(pid, 'minimize')
  for (let i = 0; i < 240 && (history().length < before + 2 || shown() === start); i++) await sleep(500)
  await sleep(1500)
  console.log('fila de 2 com a janela minimizada:', history().length - before, 'imagens,', shown() - start, 'aviso(s)')
  // Na falha, o que o log diz do aviso (o Windows pode segurar avisos com Não incomodar, por exemplo de madrugada).
  const why = log().split('\n').filter(l => /Windows notification/.test(l)).slice(-3).join(' | ') || 'nenhuma linha de aviso no log'
  fail(history().length === before + 2 && shown() - start === 1, `Deveria sair um aviso só, no fim da fila. Log: ${why}`)

  // Escrito em português: o modelo recebeu inglês, com o trecho entre aspas intacto, e a tela mostra os dois.
  const [made] = history()
  console.log('pedido:', made.prompt, '| em inglês:', made.english)
  fail(/red/i.test(made.english) && /boat/i.test(made.english) && made.english.includes('"Olá"') && /^um barquinho/.test(made.prompt), 'O pedido em português deveria chegar ao modelo em inglês.')
  fail(JSON.stringify(made.graph).includes('boat') && !JSON.stringify(made.graph).includes('barquinho'), 'O pedido ao motor deveria estar em inglês.')
  fail(/^Em inglês: /.test(await js('document.querySelector(".caption-english")?.innerText ?? ""')), 'O resultado deveria mostrar o texto em inglês.')
  await shot('67-pedido-em-portugues')

  // Abrir o Frames de novo traz esta janela e fecha o segundo.
  fail(win32(pid, 'minimized') === 'True', 'A janela deveria estar minimizada.')
  const second = spawn(/** @type {any} */ (electron), [PROFILE, '.'], { stdio: 'ignore' })
  const code = await Promise.race([new Promise(r => second.on('exit', c => r(c))), sleep(15_000).then(() => 'aberto')])
  if (code === 'aberto') second.kill()
  await sleep(800)
  const minimized = win32(pid, 'minimized')
  console.log('segunda abertura: saiu com', code, '| janela do primeiro minimizada:', minimized)
  fail(code !== 'aberto' && minimized === 'False', 'A segunda abertura deveria fechar e trazer a primeira janela.')

  // Janela na frente: sem aviso.
  const calm = shown()
  // Tradução desligada em Ajustes: o texto vai como foi escrito.
  await nav('Ajustes')
  await js(`(() => { const i = [...document.querySelectorAll('.settings .switch input')].find(i => /traduzir/i.test(i.closest('label')?.innerText ?? '')); if (!i) throw new Error('Interruptor sumiu: Traduzir em Ajustes'); i.click() })()`)
  await sleep(300)
  await shot('68-ajustes-traducao')
  await nav('Início')
  await type('.composer textarea', 'um barquinho azul')
  await sleep(200)
  await js('document.querySelector(".composer .btn.primary").click()')
  for (let i = 0; i < 240 && history().length < before + 3; i++) await sleep(500)
  await sleep(1500)
  console.log('com a janela em uso:', shown() - calm, 'aviso(s)')
  fail(history()[0].prompt === 'um barquinho azul' && !history()[0].english, 'Com a tradução desligada, o texto não deveria mudar.')
  console.log('verify:first: ok')
} catch (err) {
  console.error('verify:first: FALHOU -', err.message)
  process.exitCode = 1
} finally {
  app?.close()
  await sleep(3000) // o motor solta os arquivos
  clean()
}

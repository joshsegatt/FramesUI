// Prova de apagar e de escolher o modelo do Agente no app real, numa pasta de dados à parte (a do usuário não é tocada):
// 1. Histórico: Selecionar, cancelar, Shift+clique, busca que limpa a seleção, apagar os escolhidos sem mexer nas cópias da pasta de
//    resultados, e apagar tudo com as cópias, com um arquivo preso por outro programa: ele fica, e o app diz.
// 2. Reabrindo, nada do que foi apagado volta (nem os arquivos soltos da pasta de saída).
// 3. Agente: apagar uma conversa, a aberta e todas; o que ele lembra e as imagens ficam. Reabrindo, continuam apagadas.
// 4. Agente: o modelo que pensa trocado no cabeçalho, o que falta com o botão de baixar, e a escolha guardada.
// 5. Tela que quebra mostra Recarregar e volta; processo da janela que cai recarrega sozinho; os dois vão para o registro.
//    Recarregar no meio de uma geração não perde o resultado.
// 6. Desfazer a exclusão (com e sem as cópias), filtros por tipo e data, e o backup: feito com tudo no lugar, restaurado depois de tudo
//    apagado, e restaurado de novo sem duplicar nada.
// Uso: npm run verify:delete [-- --no-card]   (--no-card: uma cor lisa no lugar da geração, sem recarregar no meio; precisa do motor, do Z-Image Turbo Int8 e do Qwen3-VL 4B no PC; deixa uns 70 arquivos pequenos na Lixeira)
import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { TEXT_MODELS } from '../src/engine/textmodels.mjs'
import { connect, launch, PORT, sleep } from './cdp.mjs'

const real = framesHome()
const home = `${real}-delete`
const kind = engineKind(process.env, real)
const { data, engine: engineLink } = enginePaths(home, kind)
const models = path.join(enginePaths(real, kind).data, 'models/text_encoders')
const historyFile = path.join(data, 'frames-history.json')
const agentFile = path.join(data, 'frames-agent.json')
const library = path.join(home, 'resultados')
const out = path.join(data, 'output')
const file = (/** @type {string} */ id) => /** @type {any} */ (TEXT_MODELS.find(m => m.id === id)).file
const clean = () => {
  if (existsSync(engineLink)) unlinkSync(engineLink) // só o atalho: o motor de verdade fica
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}

mkdirSync('.verify', { recursive: true })
clean()
for (const d of [out, library, path.join(data, 'input'), path.join(data, 'models/text_encoders')]) mkdirSync(d, { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
for (const d of ['vae', 'diffusion_models']) mkdirSync(path.join(data, 'models', d), { recursive: true })
for (const f of ['text_encoders/qwen_3_4b_fp8_mixed.safetensors', 'diffusion_models/z_image_turbo_int8_convrot.safetensors', 'vae/ae.safetensors']) linkSync(path.join(models, '..', f), path.join(data, 'models', f))
linkSync(path.join(models, file('qwen3vl-4b')), path.join(data, 'models/text_encoders', file('qwen3vl-4b')))
const art = path.resolve('src/renderer/assets/styles/casa.jpg')
const ITEMS = 70 // mais que uma página da galeria (60): "Selecionar tudo" vale para o que ainda não rolou na tela
const entries = [...Array(ITEMS).keys()].map(n => {
  const e = { file: `Frames_prova_${n}.jpg`, prompt: n >= 50 ? `lighthouse ${n}` : `forest ${n}`, seed: n, steps: 8, cfg: 1, width: 768, height: 768, model: 'Z-Image-Turbo Int8', seconds: 5, at: Date.now() - n * 60_000, fav: n === 1, ...(n === 5 ? { tool: 'upscale' } : {}), saved: path.join(library, `copia-${n}.jpg`) }
  copyFileSync(art, path.join(out, e.file))
  copyFileSync(art, e.saved)
  return e
})
writeFileSync(historyFile, JSON.stringify(entries))
// Solto na pasta e mais velho que tudo: é o que a volta do histórico antigo procuraria.
copyFileSync(art, path.join(out, 'Frames_solto.jpg'))
const chat = (/** @type {string} */ id, /** @type {string} */ title, /** @type {number} */ ago) => ({ id, title, at: Date.now() - ago, turns: [{ id: `${id}-p`, role: 'person', text: title }] })
writeFileSync(agentFile, JSON.stringify({ memory: ['Prefere fotos claras'], chats: [chat('a', 'Conversa A', 1000), chat('b', 'Conversa B', 60_000), chat('c', 'Conversa C', 120_000), chat('d', 'Conversa D', 180_000)] }))

process.env.FRAMES_HOME = home
process.env.FRAMES_ENGINE = kind
process.env.FRAMES_TEST_LIBRARY = library
const backups = path.join(home, 'copias')
mkdirSync(backups)
process.env.FRAMES_TEST_BACKUP = backups
const history = () => JSON.parse(readFileSync(historyFile, 'utf8'))
const agent = () => JSON.parse(readFileSync(agentFile, 'utf8'))
const log = () => readFileSync(path.join(data, 'logs', 'frames.log'), 'utf8')

/** @type {any} */
let app
/** @type {import('node:child_process').ChildProcess | undefined} */
let lock
const js = (/** @type {string} */ code) => app.js(code)
const click = (/** @type {string} */ sel, extra = '') =>
  js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); if (b.disabled) throw new Error('Desligado: ' + ${JSON.stringify(sel)}); b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true ${extra} })) })()`)
const clickText = (/** @type {string} */ sel, /** @type {string} */ text) =>
  js(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find(b => b.innerText.trim().startsWith(${JSON.stringify(text)})); if (!b) throw new Error('Sumiu: ' + ${JSON.stringify(text)}); if (b.disabled) throw new Error('Desligado: ' + ${JSON.stringify(text)}); b.click() })()`)
const nav = async (/** @type {string} */ name) => {
  await clickText('.nav-item', name)
  await sleep(500)
}
const open = async () => {
  app = await launch()
  await app.waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
}
const close = async () => {
  app.close()
  await sleep(2500)
}
const ask = async (/** @type {string} */ shot) => {
  await app.waitFor('confirmação', `!!document.querySelector('.confirm-box[open]')`, 5)
  fail(await js(`document.activeElement?.innerText === 'Cancelar'`), 'A confirmação deveria começar com o foco em Cancelar.')
  if (shot) await app.shot(shot)
  return js(`document.querySelector('.confirm-box').innerText`)
}

try {
  await open()
  const { waitFor, shot, cdp } = app

  // ---- 1. Histórico
  await nav('Histórico')
  await waitFor('galeria', `document.querySelectorAll('.tiles li').length === 60`, 10)
  // ---- 6. Filtros, Desfazer e backup, com tudo ainda no lugar
  const filter = (/** @type {string} */ name, /** @type {string} */ value) =>
    js(`(() => { const s = document.querySelector('[data-filter=${name}]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  await filter('kind', 'edited')
  await waitFor('só a ampliada', `document.querySelectorAll('.tiles li').length === 1`, 5)
  await filter('kind', 'video')
  await waitFor('nenhum vídeo', `document.querySelectorAll('.tiles li').length === 0 && /com estes filtros/.test(document.querySelector('.gallery').innerText)`, 5)
  await shot('d0-filtro-vazio')
  await clickText('.gallery .btn', 'Limpar filtros')
  await waitFor('tudo de novo', `document.querySelectorAll('.tiles li').length === 60`, 5)
  for (const copies of [false, true]) {
    await clickText('.gallery-select', 'Selecionar')
    await click('.tiles li:nth-child(2) button')
    await click('.tiles li:nth-child(3) button')
    await clickText('.gallery-bar button', 'Excluir')
    await ask('')
    if (copies) await click('.confirm-box label input')
    await clickText('.confirm-box button', 'Excluir')
    await waitFor('aviso com Desfazer', `!!document.querySelector('.toast.undo button')`, 30)
    await sleep(300)
    fail(history().length === ITEMS - 2 && !existsSync(path.join(out, 'Frames_prova_1.jpg')) && existsSync(path.join(library, 'copia-1.jpg')) === !copies, 'Dois a menos antes de desfazer.')
    if (copies) await shot('d0-desfazer')
    await click('.toast.undo button')
    await waitFor('de volta', `document.querySelector('.gallery header span').innerText.startsWith('70')`, 30)
    fail(history().length === ITEMS && history()[1].file === 'Frames_prova_1.jpg' && history()[1].fav === true, 'O desfeito volta ao mesmo lugar, com o favorito.')
    fail([1, 2].every(n => readFileSync(path.join(out, `Frames_prova_${n}.jpg`)).equals(readFileSync(art)) && existsSync(path.join(library, `copia-${n}.jpg`))), 'Os arquivos e as cópias voltam inteiros.')
    fail(!(await js(`!!document.querySelector('.alarm')`)), 'Desfazer sem aviso de falta.')
  }
  await js(`[...document.querySelectorAll('.nav-item')].find(b => b.textContent.trim() === 'Ajustes').click()`)
  await waitFor('backup em Ajustes', `!!document.querySelector('[data-backup=make] button')`, 10)
  await click('[data-backup=make] button')
  await waitFor('backup pronto', `/Backup pronto: 70 resultados/.test(document.querySelector('.backup-done')?.innerText ?? '')`, 60)
  await js(`document.querySelector('[data-backup=make]').scrollIntoView({ block: 'center' })`)
  await sleep(400)
  await shot('d0-backup')
  // A pasta que guarda os backups não é um backup: restaurar dela é recusado com o motivo.
  await click('[data-backup=restore] button')
  await waitFor('recusa', `/não é um backup/.test(document.querySelector('.set-error')?.innerText ?? '')`, 10)
  const made = readdirSync(backups)
  fail(made.length === 1 && existsSync(path.join(backups, made[0], 'output', 'Frames_prova_69.jpg')) && !existsSync(path.join(backups, made[0], 'output', 'Frames_solto.jpg')), `Um backup só, com os resultados: ${made}`)
  await nav('Histórico')
  await waitFor('galeria', `document.querySelectorAll('.tiles li').length === 60`, 10)
  await clickText('.gallery-select', 'Selecionar')
  fail(await js(`[...document.querySelectorAll('.gallery-bar button')].find(b => b.innerText === 'Excluir').disabled`), 'Excluir deveria esperar a seleção.')
  await click('.tiles li:nth-child(2) button')
  await click('.tiles li:nth-child(5) button', ', shiftKey: true')
  fail((await js(`document.querySelectorAll('.tiles [aria-pressed=true]').length`)) === 4, 'Shift+clique deveria marcar o trecho (4).')
  await shot('d1-selecao')
  await clickText('.gallery-bar button', 'Excluir')
  const text = await ask('d2-confirmacao')
  console.log('confirmação:', text.replace(/\n+/g, ' | '))
  fail(/Excluir 4 resultados\?/.test(text) && /Lixeira/.test(text) && /1 deles é favorito/.test(text) && /cópias/.test(text), 'A confirmação deveria dizer quantos, a Lixeira, o favorito e as cópias.')
  // Esc cancela a pergunta e mantém a seleção.
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await sleep(400)
  fail(!(await js(`!!document.querySelector('.confirm-box')`)) && (await js(`document.querySelectorAll('.tiles [aria-pressed=true]').length`)) === 4, 'Esc deveria fechar só a pergunta.')
  fail(history().length === ITEMS, 'Cancelar não pode apagar nada.')
  await clickText('.gallery-bar button', 'Excluir')
  await ask('')
  await clickText('.confirm-box button', 'Excluir')
  await waitFor('4 apagados', `!document.querySelector('.gallery-bar') && document.querySelector('.gallery header span').innerText.startsWith('66')`, 30)
  await shot('d3-apagados')
  fail(history().length === 66 && ![1, 2, 3, 4].some(n => existsSync(path.join(out, `Frames_prova_${n}.jpg`))), 'Os 4 deveriam sair do histórico e da pasta.')
  fail([1, 2, 3, 4].every(n => existsSync(path.join(library, `copia-${n}.jpg`))), 'Com a opção desligada, as cópias da pessoa ficam.')

  // Busca: o que estava marcado e saiu da vista não vai junto.
  await clickText('.gallery-select', 'Selecionar')
  await click('.tiles li:nth-child(1) button')
  await js(`(() => { const i = document.querySelector('.gallery .tpl-search'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'lighthouse'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await waitFor('busca', `document.querySelectorAll('.tiles li').length === 20`, 5)
  fail((await js(`document.querySelectorAll('.tiles [aria-pressed=true]').length`)) === 0, 'A busca deveria limpar a seleção.')
  await clickText('.gallery-bar button', 'Selecionar tudo (20)')
  await clickText('.gallery-bar button', 'Excluir')
  fail(/Excluir 20 resultados/.test(await ask('')), 'Selecionar tudo vale só para a busca.')
  await clickText('.confirm-box button', 'Excluir')
  await waitFor('20 apagados', `!document.querySelector('.gallery-bar')`, 60)
  fail(history().length === 46 && history().every((/** @type {any} */ e) => e.prompt.startsWith('forest')), 'Só os da busca deveriam sair.')
  await js(`(() => { const i = document.querySelector('.gallery .tpl-search'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)

  // Tudo, com as cópias, e um arquivo preso por outro programa.
  const held = path.join(out, 'Frames_prova_10.jpg')
  lock = spawn('powershell', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${held}', 'Open', 'Read', 'None'); Write-Output ok; Start-Sleep 120`], { stdio: ['ignore', 'pipe', 'ignore'] })
  await new Promise(done => /** @type {any} */ (lock).stdout.once('data', done))
  await clickText('.gallery-select', 'Selecionar')
  await clickText('.gallery-bar button', 'Selecionar tudo (46)')
  await clickText('.gallery-bar button', 'Excluir')
  await ask('')
  await click('.confirm-box label input')
  await clickText('.confirm-box button', 'Excluir')
  await waitFor('fim', `!document.querySelector('.gallery-bar') && !!document.querySelector('.alarm')`, 90)
  await shot('d4-um-preso')
  console.log('aviso:', await js(`document.querySelector('.alarm').innerText`))
  fail(/1 resultado não pôde ser excluído/.test(await js(`document.querySelector('.alarm').innerText`)), 'O arquivo preso deveria ser avisado.')
  fail(history().length === 1 && history()[0].file === 'Frames_prova_10.jpg' && (await js(`document.querySelectorAll('.tiles li').length`)) === 1, 'O preso continua no Histórico, e só ele.')
  fail(!existsSync(path.join(library, 'copia-20.jpg')) && existsSync(path.join(library, 'copia-10.jpg')) && existsSync(path.join(library, 'copia-1.jpg')), 'As cópias dos apagados saem; a do preso e as de antes ficam.')
  lock.kill()
  await sleep(800)
  await clickText('.gallery-select', 'Selecionar')
  await clickText('.gallery-bar button', 'Selecionar tudo (1)')
  await clickText('.gallery-bar button', 'Excluir')
  await ask('')
  await clickText('.confirm-box button', 'Excluir')
  await waitFor('vazio', `!document.querySelector('.gallery-bar') && document.querySelectorAll('.tiles li').length === 0`, 30)
  fail(history().length === 0 && !existsSync(held), 'Solto, o último também sai.')

  // ---- 4. Modelo que pensa, no cabeçalho do Agente
  await nav('Agente')
  await waitFor('modelo do agente', `!!document.querySelector('[popovertarget=agent-model]')`, 60)
  await click('[popovertarget=agent-model]')
  await waitFor('lista de modelos', `document.querySelectorAll('#agent-model [data-brain]').length === 3`, 10)
  await sleep(400)
  await shot('d5-modelo')
  fail((await js(`[...document.querySelectorAll('#agent-model [data-brain]')].map(x => x.dataset.brain).sort().join()`)) === 'auto,gemma-e4b,qwen3vl-4b', 'Só entram os modelos medidos no Agente.')
  fail(await js(`!!document.querySelector('#agent-model [data-brain=gemma-e4b] .set-get button') && !document.querySelector('#agent-model [data-brain=gemma-e4b] input')`), 'O que falta tem Baixar no lugar da escolha.')
  await click('#agent-model [data-brain=qwen3vl-4b] input')
  await waitFor('escolha', `document.querySelector('#agent-model [data-brain=qwen3vl-4b] input').checked`, 10)
  fail(JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')).textModel === 'qwen3vl-4b', 'A escolha deveria ir para os ajustes.')
  await click('[popovertarget=agent-model]')

  // ---- 3. Conversas
  await click('[popovertarget=agent-chats]')
  await waitFor('conversas', `document.querySelectorAll('.agent-chat-row').length === 4`, 10)
  await sleep(400)
  await shot('d6-conversas')
  fail((await js(`document.querySelector('.agent-chat-row[data-now]')?.dataset.chat`)) === 'a', 'A conversa aberta aparece marcada.')
  await click('.agent-chat-row[data-chat=c] .icon-only')
  await ask('')
  await clickText('.confirm-box button', 'Cancelar')
  await sleep(300)
  fail(agent().chats.length === 4, 'Cancelar não apaga conversa.')
  await click('.agent-chat-row[data-chat=c] .icon-only')
  await ask('')
  await clickText('.confirm-box button', 'Excluir')
  await waitFor('uma a menos', `document.querySelectorAll('.agent-chat-row').length === 3 && document.querySelector('#agent-chats').matches(':popover-open')`, 10)
  await click('.agent-chat-row[data-now] .icon-only')
  await ask('')
  await clickText('.confirm-box button', 'Excluir')
  await waitFor('tela vazia', `!!document.querySelector('.agent-empty') && !document.querySelector('.agent-turn')`, 10)
  await sleep(2000) // a gravação automática não pode trazer de volta
  fail(agent().chats.map((/** @type {any} */ c) => c.id).join() === 'b,d', `Deveriam sobrar B e D: ${agent().chats.map((/** @type {any} */ c) => c.id)}`)
  await click('.agent-chats-clear')
  const all = await ask('d7-todas')
  fail(/Excluir todas as 2 conversas/.test(all), `Pergunta de todas: ${all}`)
  await clickText('.confirm-box button', 'Excluir')
  await sleep(2000)
  fail(agent().chats.length === 0 && agent().memory[0] === 'Prefere fotos claras', 'Todas saem; o que ele lembra fica.')

  // ---- 5. Tela que quebra
  await js(`window.__plural = Intl.PluralRules; Intl.PluralRules = function () { throw new Error('quebra de prova') }`)
  await js(`[...document.querySelectorAll('.nav-item')].find(b => b.textContent.trim() === 'Modelos').click()`)
  await waitFor('tela de erro', `!!document.querySelector('.crash button')`, 10)
  await shot('d8-tela-quebrada')
  await click('.crash button')
  await sleep(1500)
  await waitFor('app de volta', `!!document.querySelector('.foot .ready')`, 60)
  fail(/Window error: .*quebra de prova/.test(log()), 'O erro da tela deveria ir para o registro.')
  // A tela de erro promete que o que está sendo gerado continua: recarrega no meio de uma geração e o resultado tem de chegar.
  if (process.argv.includes('--no-card')) {
    await js(`void window.api.runFlow({ 1: { class_type: 'EmptyImage', inputs: { width: 256, height: 256, batch_size: 1, color: 255 } }, 2: { class_type: 'SaveImage', inputs: { images: ['1', 0], filename_prefix: 'Frames' } } }, { run: 'prova' })`)
  } else {
    await js(`void window.api.generate(crypto.randomUUID(), { template: 'image_z_image_turbo_int8', prompt: 'a red fox', format: '1:1', quality: 'draft', batch: 1 }).catch(() => {})`)
    await sleep(2500)
    fail(history().length === 0, 'A geração deveria estar no meio ao recarregar.')
    await js('location.reload()')
  }
  for (let i = 0; i < 120 && !history().length; i++) await sleep(500)
  fail(history().length === 1 && existsSync(path.join(out, history()[0].file)), 'O que estava sendo gerado se perdeu ao recarregar.')
  await waitFor('app de volta depois de recarregar', `!!document.querySelector('.foot .ready')`, 60)
  await nav('Histórico')
  await waitFor('resultado no Histórico', `document.querySelectorAll('.tiles li').length === 1`, 15)
  // O processo da janela cai: recarrega sozinha.
  // Derrubado de fora, como faz um driver: o Page.crash do protocolo é mandado de novo à página recarregada e a derruba outra vez.
  execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "ParentProcessId=${app.pid}" | Where-Object { $_.CommandLine -match '--type=renderer' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`])
  await sleep(4000)
  const target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((/** @type {any} */ t) => t.type === 'page' && t.url.endsWith('index.html'))
  app = { ...(await connect(target)), close: app.close, pid: app.pid }
  await app.waitFor('app de volta depois da queda', `!!document.querySelector('.foot .ready')`, 60)
  fail(log().match(/Window process gone/g)?.length === 1, 'A queda deveria ir para o registro.')

  // ---- 2. Reabrindo
  await close()
  process.env.FRAMES_TEST_BACKUP = path.join(backups, readdirSync(backups)[0])
  await open()
  await nav('Histórico')
  await sleep(1000)
  fail(history().length === 1 && (await js(`document.querySelectorAll('.tiles li').length`)) === 1, 'O apagado (ou o arquivo solto) voltou ao reabrir.')
  fail(existsSync(path.join(out, 'Frames_solto.jpg')), 'O arquivo solto não é do Histórico: fica na pasta.')
  await nav('Agente')
  await app.waitFor('agente vazio', `!!document.querySelector('.agent-empty') && !document.querySelector('[popovertarget=agent-chats]')`, 30)
  await click('[popovertarget=agent-model]')
  await app.waitFor('escolha guardada', `document.querySelector('#agent-model [data-brain=qwen3vl-4b] input')?.checked`, 20)
  await click('[popovertarget=agent-model]')

  // ---- 6. Restaurar o backup depois de tudo apagado, duas vezes: a segunda não duplica.
  for (const again of [false, true]) {
    await js(`[...document.querySelectorAll('.nav-item')].find(b => b.textContent.trim() === 'Ajustes').click()`)
    await app.waitFor('restaurar', `!!document.querySelector('[data-backup=restore] button')`, 10)
    await click('[data-backup=restore] button')
    const asked = await ask(again ? '' : 'd9-restaurar')
    fail(/70 resultados · 4 conversas do Agente/.test(asked), `A pergunta diz o que há no backup: ${asked}`)
    await clickText('.confirm-box button', 'Restaurar')
    await app.waitFor('restaurado', again ? `/já estava aqui/.test(document.querySelector('.backup-done')?.innerText ?? '')` : `/Restaurado: 70 resultados/.test(document.querySelector('.backup-done')?.innerText ?? '')`, 60)
    await sleep(1200)
    fail(history().length === 71 && agent().chats.length === 4 && existsSync(path.join(out, 'Frames_prova_69.jpg')), `71 resultados e 4 conversas: ${history().length}, ${agent().chats.length}`)
    fail(JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')).library === undefined || !JSON.stringify(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')).includes('copias'), 'A pasta de resultados não vem do backup.')
  }
  // O favorito num item antigo regrava o arquivo inteiro: o pedido ao motor do gerado aqui continua nele, e abre nos nós.
  const fresh = history().find((/** @type {any} */ e) => e.graph)
  await js(`window.api.favorite(${JSON.stringify('Frames_prova_69.jpg')}, true)`)
  fail(fresh && JSON.stringify(history().find((/** @type {any} */ e) => e.file === fresh.file)?.graph) === JSON.stringify(fresh.graph), 'O pedido ao motor sumiu do arquivo.')
  fail(history().find((/** @type {any} */ e) => e.file === 'Frames_prova_69.jpg')?.fav === true && history().length === 71, 'O favorito deveria ir para o arquivo, sem perder ninguém.')
  fail(JSON.stringify(await js(`window.api.entryGraph(${JSON.stringify(fresh.file)})`)) === JSON.stringify(fresh.graph), 'O pedido ao motor deveria abrir nos nós.')
  fail(existsSync(`${historyFile}.bak`), 'A cópia de antes da primeira gravação deveria existir.')
  await nav('Histórico')
  await app.waitFor('Histórico de volta', `document.querySelector('.gallery header span').innerText.startsWith('71')`, 15)
  await app.shot('d10-restaurado')
  console.log('APROVADO: apagar no Histórico e no Agente, desfazer, filtros, backup, modelo no cabeçalho e tela que quebra.')
} finally {
  lock?.kill()
  app?.close()
  await sleep(3000)
  clean()
}

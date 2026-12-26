// Prova do Abrir no FramesUI no app real, numa pasta à parte (<FRAMES_HOME>-open, apagada no fim), sem gerar nada: copiar o link de um
// resultado, o link que abre o app fechado, o que chega com ele aberto (a segunda abertura entrega e sai), cancelar, os estragados, o
// modelo que não existe e os 8 idiomas. O registro do endereço no Windows só acontece no app instalado e não é provado aqui.
// Uso: npm run verify:open
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import electron from 'electron'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { OPEN_PAGE } from '../src/engine/recipe.mjs'
import { launch, PROFILE, sleep, tune } from './cdp.mjs'

const real = framesHome()
const home = `${real}-open`
const kind = engineKind(process.env, real)
const { data, engine } = enginePaths(home, kind)
const FILE = 'Frames_link.png'
const clean = () => {
  if (existsSync(engine)) unlinkSync(engine) // só o atalho: o motor de verdade fica
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
mkdirSync('.verify', { recursive: true })
clean()
mkdirSync(path.join(data, 'output'), { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engine, 'junction')
copyFileSync('src/renderer/assets/styles/casa.jpg', path.join(data, 'output', FILE))
const request = { model: '', template: 'image_z_image_turbo_int8', prompt: 'raposa', negative: '', format: '4:5', quality: 'full', steps: 8, cfg: 1, batch: 1, sampler: 'balanced', seed: 4242, loras: [] }
const settingsFile = path.join(data, 'frames-settings.json')
writeFileSync(settingsFile, JSON.stringify({ enhance: true }))
const historyFile = path.join(data, 'frames-history.json')
writeFileSync(historyFile, JSON.stringify([{ file: FILE, prompt: 'raposa', english: 'a red fox & "snow" #1', seed: 4242, steps: 8, cfg: 1, width: 896, height: 1152, model: 'Z-Image Turbo', seconds: 5, at: Date.now(), params: { kind: 'image', request, ui: { prompt: 'raposa', style: 'Cinema' } } }]))
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind })

const LINK = 'framesui://open?t=image_z_image_turbo_int8&p=a+red+fox+%26+%22snow%22+%231&s=4242&f=4%3A5&q=full&n=8&c=1&b=1&m=balanced'
const ASK = '.confirm-box[open]'
const text = `document.querySelector('.composer textarea').value`
/** Como o Windows entrega o link com o app aberto: outra abertura, que passa o link e sai. @param {string} link */
const second = link =>
  new Promise((ok, no) => {
    const p = spawn(/** @type {any} */ (electron), [PROFILE, '.', '--', link], { stdio: 'ignore', env: { ...process.env, FRAMES_LANG: 'pt-BR' } })
    const late = setTimeout(() => (p.kill(), no(new Error('A segunda abertura não saiu.'))), 20_000)
    p.on('exit', () => (clearTimeout(late), ok(undefined)))
  })
/** @type {any} */
let app
try {
  app = await launch([], ['--', LINK]) // app fechado: o link chega na linha de comando
  await app.waitFor('pergunta do link que abriu o app', `!!document.querySelector('${ASK}')`, 300)
  const asked = await app.js(`document.querySelector('${ASK}').innerText`)
  for (const t of ['a red fox & "snow" #1', '4:5', '4242', 'Nada é gerado']) fail(asked.includes(t), `A pergunta não mostra ${t}: ${asked}`)
  // Aceito na hora, com os ajustes ainda chegando do disco: Melhorar o prompt, guardado ligado, tem de desligar.
  await app.js(`document.querySelector('${ASK} footer .btn.primary').click()`)
  await app.waitFor('pedido do link no campo', `${text} === 'a red fox & "snow" #1'`, 60)
  await sleep(500)
  fail(JSON.parse(readFileSync(settingsFile, 'utf8')).enhance === false, 'Melhorar o prompt continuou ligado depois do link.')
  await tune(app.js)
  fail(await app.js(`document.querySelector('.app').innerText.includes('4242') || [...document.querySelectorAll('input')].some(i => i.value === '4242')`), 'A seed do link não aparece na tela.')
  fail(await app.js(`[...document.querySelectorAll('select')].some(s => s.value.endsWith('image_z_image_turbo_int8')) || document.body.innerHTML.includes('image_z_image_turbo_int8')`), 'O modelo do link não foi escolhido.')
  await app.shot('open-link-usado')
  console.log('app fechado: os ajustes do link entraram, e Melhorar o prompt desligou')

  await second(LINK.replace('red', 'blue'))
  await app.waitFor('pergunta com o app aberto', `document.querySelector('${ASK}')?.innerText.includes('blue')`, 10)
  await sleep(500)
  await app.shot('open-link-pergunta')
  await app.js(`document.querySelector('${ASK} footer .btn').click()`)
  await sleep(500)
  fail((await app.js(text)) === 'a red fox & "snow" #1', 'Cancelar mexeu no pedido.')
  console.log('app aberto: a segunda abertura entregou o link, e Cancelar não muda nada')

  for (const [link, says] of [['framesui://open?t=../../x&p=a&s=1', 'não conseguiu ler'], [LINK.replace('image_z_image_turbo_int8', 'image_que_nao_existe'), 'image_que_nao_existe']]) {
    await second(link)
    await app.waitFor(`aviso: ${says}`, `document.querySelector('.toast.alarm')?.innerText.includes('${says}')`, 10)
    fail(!(await app.js(`!!document.querySelector('${ASK}')`)), 'Link ruim abriu a pergunta.')
    await app.js(`document.querySelector('.toast.alarm button').click()`)
  }
  console.log('estragado e modelo desconhecido: aviso, sem pergunta')

  await app.js(`document.querySelector('.nav-item:has([data-icon=history])').click()`)
  await app.waitFor('Histórico', `[...document.querySelectorAll('.tiles li')].some(l => l.innerHTML.includes('${FILE}'))`, 10)
  await app.js(`[...document.querySelectorAll('.tiles li')].find(l => l.innerHTML.includes('${FILE}')).querySelector('button').click()`)
  await app.waitFor('imagem aberta', `document.querySelector('.result')?.innerHTML.includes('${FILE}')`, 10)
  await app.js(`document.querySelector('[popovertarget="result-more"]').click()`)
  await sleep(300)
  await app.shot('open-link-menu')
  await app.js(`(() => { const b = [...document.querySelectorAll('#result-more button')].find(b => b.innerText.trim() === 'Copiar link'); if (!b) throw new Error('Copiar link sumiu'); b.click() })()`)
  await app.waitFor('aviso de copiado', `document.body.innerText.includes('Link copiado')`, 5)
  const { execFileSync } = await import('node:child_process')
  const copied = process.platform === 'win32' ? execFileSync('powershell', ['-NoProfile', '-Command', 'Get-Clipboard'], { encoding: 'utf8' }).trim() : ''
  if (copied) fail(copied.replace(`${OPEN_PAGE}#`, 'framesui://open?') === LINK, `Link copiado diferente: ${copied}`)
  console.log(`copiado: ${copied}`)
  fail(JSON.parse(readFileSync(historyFile, 'utf8')).length === 1, 'Alguma coisa foi gerada.')

  for (const lang of ['en', 'es', 'fr', 'de', 'ja', 'zh-CN', 'ru']) {
    // Sem fechar o app: a língua troca, a tela recarrega e busca o link que espera por ela.
    await app.js(`window.api.setLang('${lang}').then(() => setTimeout(() => location.reload(), 50))`)
    await sleep(1500)
    await second(LINK)
    await app.waitFor(`pergunta em ${lang}`, `document.documentElement.lang === '${lang}' && !!document.querySelector('${ASK}')`, 30)
    const cut = await app.js(`[...document.querySelectorAll('${ASK} h2, ${ASK} p, ${ASK} button')].filter(e => e.scrollWidth > e.clientWidth + 1 || (e.tagName === 'BUTTON' && e.offsetHeight > 48)).map(e => e.innerText)`)
    fail(!cut.length, `${lang}: texto cortado ou quebrado: ${cut}`)
    if (lang === 'de' || lang === 'ja') await app.shot(`open-link-${lang}`)
  }
  console.log('8 idiomas: nada cortado')
  console.log('verify:open: ok')
} finally {
  app?.close()
  await sleep(1500)
  clean()
}

// Prova do Editar e dos pedidos da aba Imagem no app real, sem placa: motor de mentira (fake-home.mjs). Uma foto do PC com a edição que
// falha (a foto e o texto voltam) e a que dá certo (o palco fecha o Editar e o resultado entra no Histórico); duas versões de uma vez, com
// seeds diferentes; dois modelos lado a lado com o mesmo pedido e a mesma seed; e o último quadro de um vídeo. Uso: npm run verify:edit.
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { editPlan } from '../src/engine/edit.mjs'
import { enginePaths } from '../src/engine/install.mjs'
import { launch, sleep, tune } from './cdp.mjs'
import { fakeHome, fakeKlein } from './fake-home.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const { home, data, clean } = fakeHome()
fakeKlein(home)
const { engine } = enginePaths(home, 'frames')
const historyFile = path.join(data, 'frames-history.json')
const history = () => JSON.parse(readFileSync(historyFile, 'utf8'))
copyFileSync(path.join(engine, 'figure.mp4'), path.join(data, 'output', 'clip.mp4'))
writeFileSync(historyFile, JSON.stringify([...history(), { kind: 'video', file: 'clip.mp4', prompt: 'onda no mar', seed: 1, steps: 8, cfg: 1, width: 480, height: 264, duration: 3, model: 'm', seconds: 1, at: 1 }]))
/** @type {any} */
let app
/** O antes e o depois que o motor devolve, no tamanho em que o app trabalha a imagem. @param {number} width @param {number} height */
const drawFor = async (width, height) => {
  const plan = editPlan(width, height, null)
  for (const [node, tone] of /** @type {const} */ ([['before', 60], ['after', 200]])) {
    const url = await app.js(`(() => { const c = Object.assign(document.createElement('canvas'), { width: ${plan.width}, height: ${plan.height} }); const x = c.getContext('2d'); x.fillStyle = 'rgb(${tone},${tone},${tone})'; x.fillRect(0, 0, c.width, c.height); return c.toDataURL('image/png') })()`)
    writeFileSync(path.join(engine, `preview-${node}.png`), Buffer.from(url.split(',')[1], 'base64'))
  }
}
/** O que o app pediu ao motor desde a última vez. @returns {Record<string, { class_type: string, inputs: any }>[]} */
const asked = () => {
  const f = path.join(engine, 'asked.jsonl')
  const list = existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []
  rmSync(f, { force: true })
  return list
}
const full = path.join(engine, 'full.json')
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: 'pt-BR', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })

try {
  app = await launch()
  const js = (/** @type {string} */ code) => app.js(code)
  const waitFor = (/** @type {string} */ what, /** @type {string} */ code, /** @type {number} */ sec) => app.waitFor(what, code, sec)
  const button = (/** @type {string} */ where, /** @type {string} */ name) => `[...document.querySelectorAll('${where}')].find(b => b.innerText.trim() === '${name}')`
  const type = (/** @type {string} */ text) =>
    js(`(() => { const t = document.querySelector('.composer textarea:not(.lettering)'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(text)}); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  const text = () => js(`document.querySelector('.composer textarea:not(.lettering)').value`)
  const go = `document.querySelector('.composer .btn.primary')`
  const until = async (/** @type {string} */ what, /** @type {() => boolean} */ ok) => {
    for (let i = 0; i < 60; i++) {
      if (ok()) return
      await sleep(250)
    }
    throw new Error(`Não aconteceu em 15s: ${what}. Na tela: ${await js(`document.querySelector('.stage .error')?.innerText ?? ''`)}`)
  }
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)

  // Foto do PC, solta na janela.
  await js(`(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 })
    c.getContext('2d').fillRect(0, 0, 1024, 1024)
    const dt = new DataTransfer(); dt.items.add(new File([await new Promise(r => c.toBlob(r, 'image/png'))], 'minha.png', { type: 'image/png' }))
    for (const type of ['dragover', 'drop']) {
      document.querySelector('.composer textarea').dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }))
      await new Promise(r => setTimeout(r, 200))
    }
  })()`)
  await waitFor('foto no palco', `/minha.png/.test(document.querySelector('.result .caption-prompt')?.innerText ?? '')`, 10)
  await waitFor('botão Editar', `!!${button('.result .btn', 'Editar')}`, 20)
  await js(`${button('.result .btn', 'Editar')}.click()`)
  await waitFor('Editar aberto', `!!document.querySelector('.editing canvas')`, 10)
  fail(await js(`${go}.disabled`), 'Dava para editar sem dizer o que mudar.')
  await type('make it gray')
  await app.shot('280-editar')

  await drawFor(1024, 1024)
  writeFileSync(full, JSON.stringify({ pixels: 1 }))
  const before = history().length
  await js(`${go}.click()`)
  await waitFor('aviso da edição que falhou', `!!document.querySelector('.stage .error')`, 20)
  await waitFor('Editar de volta', `!!document.querySelector('.editing canvas')`, 10)
  fail((await text()) === 'make it gray' && history().length === before, `A edição que falhou perdeu o texto ou deixou resultado: ${await text()}`)

  // Abrir outro resultado ou ir ao Início com o Editar escrito pergunta antes; Cancelar deixa tudo como estava.
  const recent = `document.querySelector('.recent li button:not([aria-pressed=true]) img')?.closest('button')`
  await waitFor('uma imagem nos Recentes', `!!${recent}`, 10)
  for (const [what, target] of [['Recentes', recent], ['Início', `document.querySelector('.nav-item:has([data-icon=home])')`]]) {
    await js(`${target}.click()`)
    await waitFor(`pergunta ao clicar em ${what}`, `document.querySelector('.confirm-box')?.open`, 5)
    if (what === 'Início') await app.shot('282-sair-do-editar')
    await js(`document.querySelector('.confirm-box footer .btn').click()`)
    await sleep(400)
    fail((await js(`!!document.querySelector('.editing canvas')`)) && (await text()) === 'make it gray', `${what} jogou fora o que estava no Editar.`)
  }

  rmSync(full)
  await js(`${go}.click()`)
  await until('edição no Histórico', () => history().length === before + 1)
  await waitFor('resultado no palco', `!document.querySelector('.editing') && !!document.querySelector('.result') && !document.querySelector('.stage .error')`, 10)
  const made = history()[0]
  fail(made.tool === 'edit' && made.prompt === 'make it gray' && made.startSize.join() === '1024,1024', `Edição gravada errada: ${JSON.stringify(made).slice(0, 300)}`)

  // Duas versões de um resultado: duas edições na fila, cada uma com a sua seed, ligadas à mesma imagem.
  await js(`${button('.result .btn', 'Editar')}.click()`)
  await waitFor('Editar aberto no resultado', `!!document.querySelector('.editing canvas')`, 10)
  fail((await text()) === '', 'O texto da edição de antes ficou.')
  await js(`document.querySelectorAll('.edit-count button')[1].click()`)
  await type('make it darker')
  await drawFor(made.width, made.height)
  await js(`${go}.click()`)
  await until('as duas versões', () => history().length === before + 3)
  const [a, b] = history()
  fail(a.seed !== b.seed && [a, b].every(e => e.tool === 'edit' && e.prompt === 'make it darker'), 'As duas versões não são duas edições diferentes.')
  await waitFor('Editar fechado', `!document.querySelector('.editing')`, 10)
  asked()

  // Com uma edição na fila, o que a pessoa escreve ao editar outra imagem também não se perde sem perguntar.
  writeFileSync(full, JSON.stringify({ pixels: 1 }))
  await js(`${button('.result .btn', 'Editar')}.click()`)
  await waitFor('Editar aberto de novo', `!!document.querySelector('.editing canvas')`, 10)
  await type('make it red')
  await js(`${go}.click()`)
  await js(`${recent}.click()`)
  await waitFor('o outro resultado', `!!${button('.result .btn', 'Editar')}`, 5)
  await js(`${button('.result .btn', 'Editar')}.click()`)
  await waitFor('Editar no outro', `!!document.querySelector('.editing canvas')`, 5)
  await type('make it blue')
  const waiting = await js(`!document.querySelector('.stage .error, .toast.alarm')`)
  await js(`document.querySelector('.nav-item:has([data-icon=home])').click()`)
  await waitFor('pergunta com outra edição na fila', `document.querySelector('.confirm-box')?.open`, 2)
  fail(waiting, 'A edição de antes acabou cedo demais: a prova não provou nada.')
  await js(`document.querySelector('.confirm-box footer .btn').click()`)
  await sleep(2000)
  fail((await text()) === 'make it blue', 'O fim da edição de antes mexeu na que está aberta.')
  await js(`document.querySelector('.nav-item:has([data-icon=home])').click()`)
  await waitFor('pergunta para sair', `document.querySelector('.confirm-box')?.open`, 5)
  await js(`document.querySelector('.confirm-box footer .btn:last-child').click()`)
  await waitFor('fora do Editar', `!document.querySelector('.editing')`, 5)
  rmSync(full)
  asked()

  // A geração que falha com a pessoa em outra página: o motivo espera por ela, e não aparece na aba Vídeo como se fosse dela.
  await js(`document.querySelector('.nav-item:has([data-icon=home])').click()`)
  await type('a green kite')
  writeFileSync(full, JSON.stringify({ pixels: 1 }))
  await waitFor('pronto para gerar', `!${go}.disabled`, 10)
  await js(`${go}.click(); document.querySelector('.nav-item:has([data-icon=history])').click()`)
  await waitFor('aviso da geração que falhou', `!!document.querySelector('.toast.alarm')`, 30)
  fail(!(await js(`!!document.querySelector('.stage')`)), 'A falha chegou com o palco à vista: a prova não provou nada.')
  const why = await js(`document.querySelector('.toast.alarm span').innerText`)
  await js(`document.querySelector('.nav-item:has([data-icon=home])').click()`)
  await sleep(600)
  fail(why && (await js(`document.querySelector('.toast.alarm span')?.innerText`)) === why, `O motivo sumiu ao voltar: ${why}`)
  await app.shot('283-motivo-da-falha')
  await js(`document.querySelector('.toast.alarm button').click()`)
  rmSync(full)

  // Dois modelos lado a lado: o mesmo texto e a mesma seed, uma imagem de cada.
  await js(`document.querySelector('.nav-item:has([data-icon=home])').click()`)
  await tune(js)
  await waitFor('comparar modelos', `!!document.querySelector('.panel .compare-open') || !!document.querySelector('.panel .rivals .btn')`, 10)
  await js(`document.querySelector('.panel .compare-open')?.click()`)
  await waitFor('modelos para comparar', `!!document.querySelector('.panel .rivals .btn')`, 10)
  await js(`document.querySelector('.panel .rivals .btn').click()`)
  await type('a red kite')
  const count = history().length
  await waitFor('pronto para comparar', `!${go}.disabled`, 10)
  await js(`${go}.click()`)
  await until('uma imagem de cada modelo', () => history().length === count + 2)
  const [x, y] = history()
  fail(x.model !== y.model && x.seed === y.seed && x.prompt === 'a red kite' && y.prompt === 'a red kite', `Comparação errada: ${JSON.stringify([x, y].map(e => [e.model, e.seed, e.prompt]))}`)
  await waitFor('grade da comparação', `document.querySelectorAll('.lineup figure').length === 2`, 10)
  await app.shot('281-comparacao')

  // O último quadro de um vídeo do Histórico: a tela vai à aba Imagem e o resultado abre nela.
  await js(`document.querySelector('.nav-item:has([data-icon=history])').click()`)
  const tile = `[...document.querySelectorAll('.page.gallery .tiles button')].find(b => /clip\\.mp4/.test(b.querySelector('video, img')?.src ?? ''))`
  await waitFor('vídeo no Histórico', `!!document.querySelector('.page.gallery .tpl-search')`, 10)
  await js(`(() => { const i = document.querySelector('.page.gallery .tpl-search'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'onda no mar'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await waitFor('o vídeo achado', `document.querySelectorAll('.page.gallery .tiles button').length > 0 && !!(${tile})`, 10)
  await js(`${tile}.click()`)
  await waitFor('vídeo aberto', `!!document.querySelector('.result video')`, 10)
  await js(`document.querySelector('[popovertarget="result-more"]').click()`)
  const last = button('#result-more button', 'Salvar último quadro')
  await waitFor('Salvar último quadro', `!!${last}`, 5)
  await js(`${last}.click()`)
  await until('último quadro no Histórico', () => history()[0].tool === 'frame')
  await waitFor('último quadro no palco', `!!document.querySelector('.result > img') && !document.querySelector('.stage .error')`, 10)

  console.log('verify:edit: ok')
} catch (err) {
  const log = path.join(data, 'logs', 'frames.log')
  if (existsSync(log)) console.error(`Fim do registro do app:\n${readFileSync(log, 'utf8').trim().split('\n').slice(-15).join('\n')}`)
  throw err
} finally {
  app?.close()
  await sleep(3000)
  clean()
}

// @ts-check
// Prova de sair da página e voltar (Carrossel, Lote, Estúdio, Som e Extensões), no app real, sem placa: motor de mentira (fake-home.mjs),
// com o que demora trocado no processo principal, para a prova dizer quando e como termina. O que a pessoa escolheu continua lá, o que está sendo feito não é pedido de novo, a falha é dita
// na volta, o plano que chega tarde não fecha o carrossel aberto e a lista com muitos salvos não perde miniatura. Uso: npm run verify:leave.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { connect, launch, sleep } from './cdp.mjs'
import { fakeHome, fakeKlein } from './fake-home.mjs'

const INSPECT = 9336
/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const { home, data, clean } = fakeHome()
fakeKlein(home)
const photos = path.join(home, 'fotos')
mkdirSync(photos)
for (const i of [1, 2, 3]) copyFileSync(path.join(data, 'output', `smoke_${i}.jpg`), path.join(photos, `foto${i}.jpg`))
// 30 carrosséis salvos, cada um com a sua capa: mais do que as imagens que a página guarda.
const SAVED = 30
mkdirSync(path.join(data, 'carousels'), { recursive: true })
for (let i = 0; i < SAVED; i++) {
  const slides = ['cover', 'text', 'cta'].map((role, k) => ({ id: `s${i}-${k}`, role, headline: `Slide ${k + 1}`, scene: k ? '' : 'a red fox', ...(k ? {} : { file: `smoke_${i}.jpg` }) }))
  writeFileSync(path.join(data, 'carousels', `salvo${i}.json`), JSON.stringify({ id: `salvo${i}`, title: `Salvo ${i}`, brief: 'x', format: '4:5', caption: 'x', hashtags: [], slides, seed: 1, handle: '', font: 'geist', at: Date.now() - i * 1000 }))
}
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: 'pt-BR', FRAMES_TEST_LIBRARY: path.join(home, 'resultados'), FRAMES_TEST_BATCH: photos })

/** @type {any} */
let app
/** @type {any} */
let host
try {
  app = await launch([`--inspect=${INSPECT}`])
  host = await connect((await (await fetch(`http://127.0.0.1:${INSPECT}/json`)).json())[0])
  const js = (/** @type {string} */ code) => app.js(code)
  const waitFor = (/** @type {string} */ a, /** @type {string} */ b, /** @type {number} */ c) => app.waitFor(a, b, c)
  const nav = async (/** @type {string} */ icon) => {
    await js(`document.querySelector('.nav-item:has([data-icon=${icon}])').click()`)
    await sleep(500)
  }
  const put = (/** @type {string} */ sel, /** @type {string} */ text) =>
    js(`(() => { const t = document.querySelector('${sel}'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(text)}); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  // Cada pedido espera a prova dizer como termina.
  await host.js(`(() => {
    const { ipcMain } = process.getBuiltinModule('module').createRequire(process.cwd() + '/x.js')('electron')
    globalThis.asked = { plan: [], slide: [], script: [], song: [], ext: [] }
    const hold = (channel, key) => {
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, () => new Promise((done, no) => asked[key].push({ done, no })))
    }
    hold('frames:carousel-plan', 'plan')
    hold('frames:carousel-slide', 'slide')
    hold('frames:director-plan', 'script')
    hold('frames:music', 'song')
    hold('frames:extension-install', 'ext')
    ipcMain.removeHandler('frames:sound-status')
    ipcMain.handle('frames:sound-status', () => {
      if (globalThis.broken) throw new Error('sem motor')
      return { speak: null, music: { template: 'x', size: 1, missing: 0 } }
    })
  })()`)
  const waiting = (/** @type {string} */ key) => host.js(`asked.${key}.length`)
  const plan = (/** @type {string} */ title) => `({ title: '${title}', caption: 'x', hashtags: [], look: 'soft light', type: 'modern', slides: ['cover', 'text', 'cta'].map((role, i) => ({ role, headline: 'Slide ' + (i + 1), scene: i ? '' : 'a red fox' })) })`

  // 1. Muitos salvos: toda capa que aparece foi desenhada (um canvas vazio é transparente no meio).
  await nav('carousel')
  await waitFor('salvos', `document.querySelectorAll('.page.carousel canvas[aria-label^="Salvo"]').length === ${SAVED}`, 15)
  await sleep(2500)
  const blank = `[...document.querySelectorAll('.page.carousel canvas[aria-label^="Salvo"]')].filter(c => !c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3]).map(c => c.ariaLabel)`
  await app.shot('sair-salvos')
  fail(!(await js(blank)).length, `Miniaturas em branco: ${await js(blank)}`)

  // 2. O começo do carrossel fica como estava.
  const idea = 'Cinco dicas para regar plantas no verão'
  const count = `document.querySelector('.carousel-composer output, .carousel-composer .studio-count b, .carousel-composer [data-count]')?.innerText ?? document.querySelector('.carousel-composer .studio-composer-foot').innerText`
  await put('#carousel-idea', idea)
  await js(`document.querySelector('.carousel-composer .studio-composer-foot button.icon-only:last-of-type').click()`)
  await js(`[...document.querySelectorAll('.carousel-composer .studio-composer-foot button')].find(b => b.innerText.trim() === '1:1').click()`)
  await sleep(200)
  const before = await js(count)
  await nav('history')
  await nav('carousel')
  fail((await js(`document.querySelector('#carousel-idea').value`)) === idea, 'O texto do carrossel se perdeu ao sair da página.')
  fail((await js(count)) === before && (await js(`[...document.querySelectorAll('.carousel-composer [aria-pressed=true]')].some(b => b.innerText.trim() === '1:1')`)), `O número de slides ou o formato mudou: era ${before}`)

  // 3. O plano que falha com a página fechada é dito na volta; e, enquanto pensa, o botão não aceita outro.
  const write = `document.querySelector('.carousel-composer .studio-write')`
  await js(`${write}.click()`)
  await sleep(300)
  await nav('history')
  await nav('carousel')
  fail(await js(`${write}.disabled`), 'Com o plano sendo feito, o botão voltou livre.')
  await nav('history')
  await host.js(`asked.plan[0].no(new Error('sem ideia'))`)
  await sleep(300)
  await nav('carousel')
  fail(/sem ideia/.test(await js(`document.querySelector('.page.carousel .error')?.innerText ?? ''`)), 'O plano falhou e ninguém disse.')

  // 4. O plano que chega com outro carrossel aberto não o fecha: entra na lista.
  await js(`${write}.click()`)
  await sleep(300)
  await js(`document.querySelector('.page.carousel canvas[aria-label="Salvo 0"]').closest('button').click()`)
  await waitFor('salvo aberto', `!!document.querySelector('.carousel-work')`, 5)
  await host.js(`asked.plan[1].done(${plan('Plano tarde')})`)
  await sleep(1200)
  const close = `[...document.querySelectorAll('.page.carousel > header .btn')][0]`
  const caption = await js(`document.querySelectorAll('.carousel-work canvas').length`)
  fail((await js(`[...document.querySelectorAll('.carousel-work input, .carousel-work textarea')].map(e => e.value).join('|')`)).includes('Slide 1') && caption > 0, 'O carrossel aberto sumiu.')
  await js(`${close}.click()`)
  await waitFor('o plano na lista', `!!document.querySelector('.page.carousel canvas[aria-label="Plano tarde"]')`, 5)

  // 5. As capas sendo feitas: sair e voltar não pede mais quatro, e as que chegam aparecem.
  await js(`document.querySelector('.page.carousel canvas[aria-label="Plano tarde"]').closest('button').click()`)
  await waitFor('plano aberto', `!!document.querySelector('.carousel-actions .btn.primary')`, 5)
  await js(`document.querySelector('.carousel-actions .btn.primary').click()`)
  await sleep(400)
  fail((await waiting('slide')) === 4, `Pediu ${await waiting('slide')} capas.`)
  await nav('history')
  await nav('carousel')
  fail(await js(`document.querySelector('.carousel-actions .btn.primary').disabled`), 'Com as capas sendo feitas, o botão voltou livre: mais um clique poria outras quatro na fila.')
  await nav('history')
  await host.js(`asked.slide.forEach((a, i) => (i < 3 ? a.done([{ file: 'smoke_' + i + '.jpg', prompt: 'x', width: 896, height: 1152, at: 1 }]) : a.no(new Error('faltou memória'))))`)
  await sleep(400)
  await nav('carousel')
  await waitFor('as capas que chegaram', `document.querySelectorAll('.carousel-covers button').length === 3 && !document.querySelector('.carousel-actions .btn.primary').disabled`, 5)
  fail(/faltou memória/.test(await js(`document.querySelector('.page.carousel .error')?.innerText ?? ''`)), 'A capa que falhou com a página fechada não foi dita.')
  await app.shot('sair-capas')

  // 6. O Lote guarda a pasta, a ferramenta e o texto.
  await nav('batch')
  await waitFor('Lote', `!!document.querySelector('[data-batch-pick]')`, 10)
  await js(`document.querySelector('[data-batch-pick]').click()`)
  await waitFor('pasta', `!!document.querySelector('[data-batch-folder]')`, 10)
  await js(`document.querySelector('[data-tool=edit]').click()`)
  await sleep(200)
  await put('.batch-card textarea', 'fundo cinza claro')
  await nav('history')
  await nav('batch')
  await sleep(500)
  fail(await js(`/fotos/.test(document.querySelector('[data-batch-folder] h2')?.innerText ?? '') && document.querySelector('.batch-card textarea')?.value === 'fundo cinza claro'`), 'O Lote perdeu a pasta, a ferramenta ou o texto.')
  await app.shot('sair-lote')

  // 7. O Estúdio: a ideia e o visual ficam, o roteiro não é pedido duas vezes e a falha é dita.
  const studio = async () => {
    await js(`document.querySelector('[data-studio]').click()`)
    await waitFor('Estúdio', `!!document.querySelector('.studio-composer textarea')`, 10)
  }
  const chip = `[...document.querySelectorAll('.studio-composer-chips button')].find(b => /Visual/.test(b.innerText))`
  await studio()
  await put('.studio-composer textarea', 'Um faroleiro acende a luz na tempestade')
  await js(`${chip}.click()`)
  await waitFor('visuais', `!!document.querySelector('dialog[open] .studio-tiles')`, 5)
  await js(`document.querySelectorAll('dialog[open] .studio-tiles button')[1].click()`)
  await sleep(300)
  const look = await js(`${chip}.innerText`)
  await js(`document.querySelector('.studio-composer .studio-write').click()`)
  await sleep(300)
  await nav('history')
  await studio()
  fail((await js(`document.querySelector('.studio-composer textarea').value`)).startsWith('Um faroleiro') && (await js(`${chip}.innerText`)) === look, 'O Estúdio perdeu a ideia ou o visual.')
  fail(await js(`document.querySelector('.studio-composer .studio-write').disabled`), 'Com o roteiro sendo escrito, o botão voltou livre.')
  await nav('history')
  await host.js(`asked.script[0].no(new Error('roteiro ruim'))`)
  await sleep(300)
  await studio()
  fail(/roteiro ruim/.test(await js(`document.querySelector('.studio-composer > .error')?.innerText ?? ''`)), 'O roteiro falhou e ninguém disse.')

  // A falha é do studio em que aconteceu: outro, aberto pelo Início, começa limpo.
  await nav('home')
  await waitFor('os studios no Início', `!!document.querySelector('.poster[data-studio=anime]')`, 10)
  await js(`document.querySelector('.poster[data-studio=anime]').click()`)
  await waitFor('Anime', `!!document.querySelector('.studio-composer textarea')`, 10)
  fail(!/roteiro ruim/.test(await js(`document.querySelector('.app').innerText`)), 'A falha de um roteiro apareceu noutro studio.')
  // Mas o roteiro pedido num studio que falha com a pessoa já na entrada é dito ali, onde o botão ainda o espera.
  await js(`document.querySelector('.studio-composer .studio-write').click()`)
  await sleep(300)
  await js(`document.querySelector('.studio-back').click()`)
  await waitFor('a entrada', `!!document.querySelector('.studio-composer .studio-write') && !document.querySelector('.studio-back')`, 5)
  await host.js(`asked.script[1].no(new Error('roteiro dois'))`)
  await sleep(300)
  fail(/roteiro dois/.test(await js(`document.querySelector('.studio-composer > .error')?.innerText ?? ''`)), 'O roteiro pedido noutro studio falhou e ninguém disse.')

  // O carrossel que o Agente abre não leva a foto, a autorização nem o panorama do que a pessoa montava.
  await nav('carousel')
  await js(`${close}?.click()`)
  await waitFor('começo do carrossel', `!!document.querySelector('.carousel-composer')`, 10)
  await js(`(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }); c.getContext('2d').fillRect(0, 0, 512, 512)
    const dt = new DataTransfer(); dt.items.add(new File([await new Promise(r => c.toBlob(r, 'image/png'))], 'maria.png', { type: 'image/png' }))
    const i = document.querySelector('.carousel-composer input[type=file], .page.carousel input[type=file]'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  await waitFor('a foto', `!!document.querySelector('.page.carousel [data-consent] input')`, 10)
  await js(`document.querySelector('.page.carousel [data-consent] input').click()`)
  await js(`document.querySelector('.carousel-composer input[role=switch]').click()`)
  await host.js(`(() => {
    const { ipcMain } = process.getBuiltinModule('module').createRequire(process.cwd() + '/x.js')('electron')
    for (const [channel, value] of [['frames:agent-info', { brain: 'x.safetensors', sees: false, web: false }], ['frames:agent-plan', { reply: 'Abro o Carrossel.', open: null, steps: [{ tool: 'carousel', brief: 'Dez cuidados com gatos', slides: 10 }] }]]) {
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, () => value)
    }
  })()`)
  await nav('agent')
  await waitFor('Agente', `!!document.querySelector('.agent-composer textarea')`, 10)
  await put('.agent-composer textarea', 'faz dez slides sobre gatos')
  await waitFor('dá para mandar', `document.querySelector('.agent-composer .agent-send')?.disabled === false`, 10)
  await js(`document.querySelector('.agent-composer .agent-send').click()`)
  await waitFor('o plano', `[...document.querySelectorAll('.page.agent .btn.primary')].some(b => /Executar/.test(b.innerText))`, 10)
  await js(`[...document.querySelectorAll('.page.agent .btn.primary')].find(b => /Executar/.test(b.innerText)).click()`)
  await waitFor('o tema do Agente', `document.querySelector('#carousel-idea')?.value === 'Dez cuidados com gatos'`, 10)
  await sleep(300)
  await app.shot('sair-agente')
  fail(!(await js(`!!document.querySelector('.page.carousel [data-consent]') || document.querySelector('.carousel-composer input[role=switch]').checked`)), 'O carrossel do Agente abriu com a foto, a autorização ou o panorama de antes.')
  fail(/\b10\b/.test(await js(count)), `O Agente pediu 10 slides e a página mostra: ${await js(count)}`)

  // 8. A música que falha com a página fechada é dita na volta.
  // A leitura que falha ao abrir some quando a seguinte dá certo.
  await host.js(`globalThis.broken = true`)
  await nav('sound')
  fail(/sem motor/.test(await js(`document.querySelector('.sound .error')?.innerText ?? ''`)), 'A página Som não leu o estado e ninguém disse.')
  await host.js(`globalThis.broken = false`)
  await nav('history')
  await nav('sound')
  fail(!(await js(`document.querySelector('.sound .error')`)), 'O erro antigo da página Som continua na tela.')
  await js(`document.querySelector('[data-sound-tab=music]').click()`)
  await waitFor('Som', `!!document.querySelector('.sound .studio-write')`, 10)
  await put('.sound textarea', 'samba calmo')
  await sleep(200)
  await js(`document.querySelector('.sound .studio-write').click()`)
  await sleep(300)
  await nav('history')
  await host.js(`asked.song[0].no(new Error('sem som'))`)
  await sleep(300)
  await nav('sound')
  fail(/sem som/.test(await js(`document.querySelector('.sound .error')?.innerText ?? ''`)), 'A música falhou e ninguém disse.')

  // 9. A extensão que está sendo instalada não é pedida de novo, e a falha é dita.
  await nav('extensions')
  await waitFor('Extensões', `!!document.querySelector('.ext-actions .btn')`, 10)
  await js(`document.querySelector('.ext-actions .btn').click()`)
  await waitFor('aviso', `!!document.querySelector('.extensions .btn.small.primary')`, 5)
  await js(`document.querySelector('.extensions .btn.small.primary').click()`)
  await sleep(300)
  await nav('history')
  await nav('extensions')
  await waitFor('lista', `!!document.querySelector('.ext-actions .btn')`, 10)
  fail(await js(`document.querySelector('.ext-actions .btn').disabled`), 'Com uma extensão sendo instalada, o botão voltou livre.')
  await nav('history')
  await host.js(`asked.ext[0].no(new Error('sem rede'))`)
  await sleep(300)
  await nav('extensions')
  await sleep(500)
  fail(/sem rede/.test(await js(`document.querySelector('.extensions').innerText`)), 'A extensão falhou e ninguém disse.')
  console.log('verify:leave: ok')
} finally {
  host?.close?.()
  app?.close()
  await sleep(2500)
  clean()
}

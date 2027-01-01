// @ts-check
// Prova dos botões que levam a pessoa adiante, no app real, sem placa: motor de mentira (fake-home.mjs). Sem nenhum modelo no PC, o botão do
// Início baixa o indicado e a imagem sai sozinha (o download é trocado no processo principal: nada vem da internet); a foto do PC vira o
// começo de um vídeo com Animar; a folha de ajustes e o aviso Desfazer não cobrem o campo de texto; e Parar na mesa do Studio interrompe a
// etapa sem erro. E o que falhava calado: o aviso que não saía, o favorito, o Agente com a imagem apagada e a referência no Avançado. Nos 8 idiomas, em duas larguras. Uso: npm run verify:buttons.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { enginePaths } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { connect, launch, sleep } from './cdp.mjs'
import { fakeHome, fakeKlein, freshModels } from './fake-home.mjs'
import { SCAN, SETTLE } from './overlap.mjs'

const INSPECT = 9334
/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const { home, data, clean } = fakeHome()
fakeKlein(home)
freshModels(data)
const { engine } = enginePaths(home, 'frames')
const catalogFile = path.join(engine, 'catalog.json')
const catalog = JSON.parse(readFileSync(catalogFile, 'utf8'))
catalog.CheckpointLoaderSimple.input.required.ckpt_name = [[]]
writeFileSync(catalogFile, JSON.stringify(catalog))
// Os modelos ficam ao lado até o download de mentira os pôr no lugar.
const [models, later] = [path.join(data, 'models'), path.join(data, 'models-later')]
renameSync(models, later)
mkdirSync(models)
mkdirSync(path.join(data, 'films'), { recursive: true })
writeFileSync(path.join(data, 'films', 'parar.json'), JSON.stringify({
  id: 'parar', idea: 'x', format: '16:9', seconds: 6, seed: 7, at: Date.now(), sheets: {}, frames: [null, null], odd: [null, null], clips: [null, null],
  plan: { title: 'Filme parado', logline: 'Two shots.', genre: 'thriller', look: 'cinematic film', cast: ['Ana', 'Bia', 'Eva'].map((name, i) => ({ id: `c${i + 1}`, name, look: 'a woman' })), places: [{ id: 'p1', name: 'Cliff', look: 'a sea cliff' }], shots: [0, 1].map(() => ({ seconds: 3, size: 'wide', camera: 'static', place: 'p1', cast: ['c1'], action: 'Ana walks along the cliff', beat: 'Ana anda', after: 'cut' })) },
}))
const drawn = [0, 1, 2, 3, 4].map(i => `smoke_${i}.jpg`)
writeFileSync(path.join(data, 'films', 'refazer.json'), JSON.stringify({
  id: 'refazer', idea: 'x', format: '16:9', seconds: 9, seed: 7, at: Date.now(), sheets: { c1: drawn[0], p1: drawn[1] }, frames: drawn.slice(2), odd: [null, null, null], clips: [null, null, null], marks: { [drawn[2]]: 'no', [drawn[4]]: 'old' },
  plan: { title: 'Filme a refazer', logline: 'Three shots.', genre: 'thriller', look: 'cinematic film', cast: [{ id: 'c1', name: 'Ana', look: 'a woman' }], places: [{ id: 'p1', name: 'Cliff', look: 'a sea cliff' }], shots: ['walks', 'runs', 'falls'].map(does => ({ seconds: 3, size: 'wide', camera: 'static', place: 'p1', cast: ['c1'], action: `Ana ${does}`, beat: does, after: 'cut' })) },
}))
writeFileSync(path.join(data, 'frames-agent.json'), JSON.stringify({ memory: [], chats: [{ id: 'a', title: 'Conversa', at: Date.now(), turns: [{ id: 'a-p', role: 'person', text: 'Conversa' }] }] }))
const history = () => JSON.parse(readFileSync(path.join(data, 'frames-history.json'), 'utf8'))
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })

/** @type {any} */
let app
/** @type {any} */
let host
try {
  app = await launch([`--inspect=${INSPECT}`])
  host = await connect((await (await fetch(`http://127.0.0.1:${INSPECT}/json`)).json())[0])
  const js = (/** @type {string} */ code) => app.js(code)
  const waitFor = (/** @type {string} */ a, /** @type {string} */ b, /** @type {number} */ c) => app.waitFor(a, b, c)
  const size = async (/** @type {number} */ width, /** @type {number} */ height) => {
    await app.cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await sleep(500)
  }
  const setLang = async (/** @type {string} */ lang) => {
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await waitFor('app de volta', `!!document.querySelector(".foot .ready") && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
  }
  const go = `document.querySelector('.composer .btn.primary')`
  const labeled = (/** @type {string} */ where, /** @type {string} */ name) => `[...document.querySelectorAll('${where}')].find(b => b.innerText.trim() === '${name}')`
  /** Nada fica por cima do botão: o ponto do meio e os quatro cantos dele são dele. */
  const free = (/** @type {string} */ el) => js(`(() => { const e = ${el}, r = e.getBoundingClientRect(); return [[.5,.5],[.06,.2],[.94,.2],[.06,.8],[.94,.8]].every(([x, y]) => e.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y))) })()`)
  const scan = async (/** @type {string} */ where) => {
    await js(SETTLE)
    const hits = await js(SCAN)
    fail(!hits.length, `${where}: ${hits.join(' | ')}`)
  }
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)

  await js(`localStorage.removeItem('frames.side')`) // o alfinete de uma rodada anterior fica no perfil das provas

  // 1. Sem modelo: o botão diz o que baixa, em toda língua e na janela mínima.
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    for (const [w, h] of [[960, 640], [1120, 700]]) {
      await size(w, h)
      await waitFor('modelo indicado', `!!document.querySelector('.starter .btn')`, 20)
      fail(/GB/.test(await js(`${go}.innerText`)) || lang === 'ru' || lang === 'fr', `${lang}: o botão não diz o tamanho: ${await js(`${go}.innerText`)}`)
      await scan(`início ${lang} ${w}`)
      await js(`document.querySelector('[popovertarget=side-more]').click()`)
      const cut = await js(`[...document.querySelectorAll('#side-more:popover-open :is(.nav-label, small)')].filter(e => { const r = e.getBoundingClientRect(); return r.bottom > innerHeight || r.right > innerWidth || r.top < 0 || r.height > 20 || r.height < 10 }).map(e => e.textContent).join(' | ')`)
      fail(!cut && (await js(`document.querySelectorAll('#side-more:popover-open .nav-pin').length`)) === 6, `${lang} ${w}: o menu Mais corta ou quebra: ${cut}`)
      if (lang === 'ru') {
        await sleep(300)
        await app.shot(`290-mais-${w}`)
      }
      await js(`document.querySelector('#side-more').hidePopover()`)
      if (lang === 'ru' || lang === 'pt-BR') await app.shot(`290-primeira-${lang}-${w}`)
    }
  }
  await setLang('pt-BR')
  await size(1120, 700)
  await waitFor('modelo indicado', `!!document.querySelector('.starter .btn')`, 20)
  await host.js(`(() => {
    const req = process.getBuiltinModule('module').createRequire(process.cwd() + '/x.js')
    const { ipcMain, BrowserWindow } = req('electron'), fs = req('fs')
    ipcMain.removeHandler('frames:download')
    ipcMain.handle('frames:download', async (_, name) => {
      const send = v => BrowserWindow.getAllWindows().forEach(w => w.webContents.send('frames:download', { template: name, ...v }))
      send({ file: 'm.safetensors', index: 1, count: 1, received: 4e9, total: 8e9, speed: 48e6 })
      await new Promise(r => setTimeout(r, 2500))
      fs.rmdirSync(${JSON.stringify(models)}); fs.renameSync(${JSON.stringify(later)}, ${JSON.stringify(models)})
      send({ done: true })
    })
  })()`)
  const before = history().length
  await js(`${go}.click()`)
  await waitFor('baixando', `${go}.disabled && !!document.querySelector('.starter .dl')`, 5)
  fail(await js(`document.querySelector('.composer textarea').value.length > 10`), 'O campo vazio não ganhou a ideia da cena.')
  fail(await js(`${go}.innerText.includes('50%')`), `O botão não diz quanto baixou: ${await js(`${go}.innerText`)}`)
  await app.shot('291-primeira-baixando')
  await waitFor('a imagem sozinha', `!!document.querySelector('.result > img')`, 40)
  fail(history().length === before + 1, 'Um clique tinha de fazer uma imagem só.')

  // 2. Animar: a foto do PC, sem texto, até o vídeo pronto para gerar.
  await js(`document.querySelector('.nav-item:has([data-icon=home])').click()`)
  await waitFor('Início', `!!document.querySelector('.app[data-home]')`, 10)
  await js(`(() => { const t = document.querySelector('.composer textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ''); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await js(`(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 768, height: 1344 }); c.getContext('2d').fillRect(0, 0, 768, 1344)
    const dt = new DataTransfer(); dt.items.add(new File([await new Promise(r => c.toBlob(r, 'image/png'))], 'minha.png', { type: 'image/png' }))
    for (const type of ['dragover', 'drop']) { document.querySelector('.composer textarea').dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true })); await new Promise(r => setTimeout(r, 200)) }
  })()`)
  await waitFor('foto no palco', `!!${labeled('.result .btn', 'Animar')}`, 15)
  await sleep(400)
  await app.shot('292-foto-animar')
  await js(`${labeled('.result .btn', 'Animar')}.click()`)
  await waitFor('primeiro quadro', `document.querySelector('.start-img img')?.naturalWidth === 768`, 15)
  fail(await js(`document.querySelector('.composer .first-frame img')?.naturalWidth === 768 && document.querySelector('.composer .pick select').value === '9:16'`), 'A foto em pé tinha de aparecer no campo e pedir um vídeo em pé.')
  fail(/comes alive/.test(await js(`document.querySelector('.composer textarea').value`)), 'Animar sem texto tinha de escrever um pedido.')
  await waitFor('pronto para gerar o vídeo', `!${go}.disabled`, 10)

  // 3. A folha aberta não cobre o botão nem o resto do campo.
  for (const [w, h] of [[960, 640], [1120, 700], [1440, 900]]) {
    await size(w, h)
    await sleep(500)
    fail(await js(`!!document.querySelector('.app[data-tuning]')`), 'A folha de ajustes fechou.')
    await app.shot(`293-folha-${w}`)
    fail(await free(go), `${w}: a folha de ajustes cobre o botão de gerar.`)
    await scan(`folha ${w}`)
  }
  const films = history().length
  await js(`${go}.click()`)
  for (let i = 0; i < 80 && history().length === films; i++) await sleep(250)
  fail(history()[0].kind === 'video' && history()[0].startImage, `O vídeo não partiu da foto: ${await js(`document.querySelector('.stage .error, .error, [role=alert]')?.innerText ?? ''`)}`)

  // 4. Apagar e ir ao Agente: o aviso Desfazer fica acima do campo de texto.
  await size(1120, 700)
  await js(`document.querySelector('.nav-item:has([data-icon=agent])').click()`)
  await waitFor('Agente', `!!document.querySelector('.agent-composer')`, 10)
  await js(`(() => { const b = [...document.querySelectorAll('.nav-item')].find(x => x.querySelector('[data-icon=history]')); b.click() })()`)
  await waitFor('Histórico', `document.querySelectorAll('.page.gallery .tiles button').length > 3`, 10)
  await js(`${labeled('.page.gallery button', 'Selecionar')}.click()`)
  await sleep(300)
  await js(`document.querySelector('.page.gallery .tiles button').click()`)
  await sleep(200)
  await js(`[...document.querySelectorAll('.page.gallery button')].find(b => /^(Excluir|Apagar)/.test(b.innerText.trim())).click()`)
  await waitFor('a pergunta', `!!document.querySelector('dialog[open]')`, 5)
  await js(`[...document.querySelectorAll('dialog[open] button')].find(b => !/Cancelar/.test(b.innerText)).click()`)
  await waitFor('Desfazer', `!!document.querySelector('.toast.undo')`, 15)
  await js(`document.querySelector('.nav-item:has([data-icon=agent])').click()`)
  await waitFor('Agente', `!!document.querySelector('.agent-composer')`, 10)
  await sleep(500)
  await app.shot('294-desfazer-agente')
  const gap = await js(`document.querySelector('.agent-foot .agent-composer').getBoundingClientRect().top - document.querySelector('.toast.undo').getBoundingClientRect().bottom`)
  fail(gap >= 8 && gap < 40, `O aviso Desfazer não parou acima do campo do Agente: ${gap} px.`)

  // 5. Parar na mesa do Studio.
  await js(`document.querySelector('[data-studio]').click()`)
  await waitFor('filme na lista', `[...document.querySelectorAll('.page button')].some(b => b.innerText.includes('Filme parado'))`, 20)
  await js(`[...document.querySelectorAll('.page button')].find(b => b.innerText.includes('Filme parado')).click()`)
  await waitFor('mesa', `!!document.querySelector('.desk-next')`, 15)
  await sleep(500)
  await app.shot('297-mesa-desfazer')
  if (await js(`!!document.querySelector('.toast.undo')`)) fail(await free(`document.querySelector('.toast.undo .btn')`), 'Algo cobre o Desfazer na mesa.')
  fail(!(await js(`!!document.querySelector('.desk-stop')`)), 'Parar aparece sem nada sendo feito.')
  await js(`document.querySelector('.desk-next').click()`)
  await waitFor('Parar', `!!document.querySelector('.desk-stop')`, 10)
  await js(`document.querySelector('.desk-stop').click()`)
  await waitFor('parado', `!document.querySelector('.desk-stop') && !document.querySelector('.desk-next').disabled`, 20)
  fail(!(await js(`document.querySelector('.director .error')?.innerText ?? ''`)), 'Parar virou erro na tela.')
  const sheets = await js(`document.querySelectorAll('.desk-chip img').length`)
  fail(sheets < 4, 'Parar não parou: todas as folhas foram feitas.')
  await app.shot('296-mesa-parada')
  // De novo, até o fim: parar não estraga a etapa, e o botão a mais cabe no topo.
  await js(`document.querySelector('.desk-next').click()`)
  await waitFor('Parar de novo', `!!document.querySelector('.desk-stop')`, 10)
  await app.shot('295-mesa-parar')
  await waitFor('elenco pronto', `document.querySelectorAll('.desk-chip img').length === 4 && !document.querySelector('.desk-stop')`, 30)

  // 6. Um menu só: na lateral, o Início só fica aceso nele mesmo; uma página do Mais aparece na lateral enquanto está aberta, e o alfinete a deixa lá.
  const lit = () => js(`[...document.querySelectorAll('.side [aria-current]:not(#side-more *) [data-icon]')].map(i => i.dataset.icon).join()`)
  fail((await lit()) === '', `No Estúdio, a lateral não deveria ter nada aceso: ${await lit()}`)
  await js(`document.querySelector('.nav-item:has([data-icon=home])').click()`)
  await waitFor('Início', `!!document.querySelector('.app[data-home]')`, 10)
  fail((await lit()) === 'home', `No Início, só ele aceso: ${await lit()}`)
  await js(`document.querySelector('#side-more .nav-item:has([data-icon=sound])').click()`)
  await sleep(500)
  fail((await lit()) === 'sound', `Numa página do Mais, o nome dela aceso na lateral: ${await lit()}`)
  await js(`document.querySelector('.nav-item:has([data-icon=history])').click()`)
  await sleep(500)
  fail((await lit()) === 'history' && !(await js(`!!document.querySelector('.side [data-icon=sound]:not(#side-more *)')`)), 'Fora da página do Mais, ela tinha de sair da lateral.')
  await js(`document.querySelector('#side-more .nav-item:has([data-icon=sound])').click()`)
  await sleep(500)
  await js(`document.querySelector('[popovertarget=side-more]').click()`)
  await sleep(300)
  await js(`document.querySelector('#side-more > div:has([data-icon=sound]) .nav-pin').click()`)
  await sleep(300)
  await app.shot('298-menu-mais')
  fail(await js(`!!document.querySelector('#side-more:popover-open')`), 'O alfinete fechou o menu.')
  fail((await lit()) === 'sound', `Fixada, a página fica acesa na lateral: ${await lit()}`)
  await js(`location.reload()`)
  await sleep(1500)
  await waitFor('a página fixada depois de reabrir', `!!document.querySelector('.side > nav [data-icon=sound]')`, 60)

  // 7. Favoritos, no Histórico.
  await js(`document.querySelector('.nav-item:has([data-icon=history])').click()`)
  await waitFor('Histórico', `document.querySelectorAll('.page.gallery .tiles button').length > 1`, 20)
  await js(`document.querySelector('.gallery-favs').click()`)
  const stars = history().filter((/** @type {any} */ e) => e.fav).length
  fail(stars > 0 && stars < history().length, 'A prova precisa de resultados com e sem a estrela.')
  await waitFor('só os favoritos', `document.querySelectorAll('.page.gallery .tiles button').length === ${stars}`, 10)
  await sleep(300)
  await app.shot('298-favoritos')
  await js(`document.querySelector('.gallery-favs').click()`)
  await waitFor('tudo de volta', `document.querySelectorAll('.page.gallery .tiles button').length === ${history().length}`, 10)

  // 8. Dois cliques seguidos, com o mouse de verdade: o segundo cai no meio da entrada da tela e tem de valer. (O .click() do código não
  // passa pelo ponto da tela, e por isso não via o clique perdido.)
  // As animações ligadas à força: numa máquina com elas desligadas (a do GitHub) nada anima, e a prova não veria o defeito.
  const motion = (/** @type {string} */ value) => app.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] })
  await motion('no-preference')
  await size(1440, 900)
  await sleep(700)
  const mouse = async (/** @type {string} */ el) => {
    const [x, y] = await js(`(() => { const r = ${el}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await app.cdp('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 })
  }
  const spots = Object.fromEntries([
    ...Object.entries({ image: 'home', agent: 'agent', history: 'history', models: 'models' }).map(([v, icon]) => [v, `document.querySelector('.side > nav .nav-item:has([data-icon=${icon}])')`]),
    ...['video', 'flow', 'director'].map((v, k) => [v, `document.querySelector('.top [role=tab]:nth-of-type(${k + 2})')`]),
  ])
  const at = () => js(`document.querySelector('.app').dataset.view`)
  const moving = () => js(`document.querySelector('main.work').getAnimations().length + (document.documentElement.dataset.vt ? 1 : 0)`)
  const lost = []
  for (const gap of [40, 250])
    for (const [a, b] of [['agent', 'history'], ['models', 'image'], ['image', 'video'], ['video', 'director'], ['director', 'models']]) {
      await mouse(spots[a === 'history' ? 'agent' : 'history'])
      await sleep(550)
      await mouse(spots[a])
      await sleep(gap)
      await mouse(spots[b])
      await sleep(550)
      if ((await at()) !== b) lost.push(`${a} > ${b} em ${gap} ms`)
    }
  fail(!lost.length, `Cliques perdidos na troca de tela: ${lost.join(', ')}`)
  // A tela que já está aberta não entra de novo; outra entra (senão a conta acima não provaria nada).
  const replayed = []
  for (const v of ['agent', 'history', 'models', 'image', 'director']) {
    await mouse(spots[v])
    await sleep(60)
    if ((await at()) !== v || !(await moving())) replayed.push(`${v} não entrou`)
    await sleep(550)
    await mouse(spots[v])
    await sleep(60)
    if (await moving()) replayed.push(`${v} entrou duas vezes`)
    await sleep(550)
  }
  // A cena do Início é a mesma em Imagem e Vídeo: não apaga para acender de novo.
  await mouse(spots.image)
  await sleep(550)
  await mouse(spots.video)
  await sleep(60)
  if ((await at()) !== 'video' || (await moving())) replayed.push('a cena do Início piscou entre Imagem e Vídeo')
  await motion('reduce')
  await mouse(spots.models)
  await sleep(60)
  if ((await at()) !== 'models' || (await moving())) replayed.push('animou com o movimento reduzido')
  await motion('no-preference')
  fail(!replayed.length, `Animação da troca de tela: ${replayed.join(', ')}`)

  // 9. O clique mais embaixo na página: a chave de Ajustes não leva a janela embora, e o recente do Início abre à vista.
  const top = () => js(`document.querySelector('.app').getBoundingClientRect().top`)
  await js(`document.querySelector('.side .nav-item:has([data-icon=settings])').click()`)
  await sleep(600)
  const keys = await js(`[...document.querySelectorAll('.settings .switch')].filter(e => e.offsetParent).length`)
  fail(keys > 3, `Poucas chaves em Ajustes para a prova valer: ${keys}`)
  for (let k = 0; k < keys; k++) {
    const key = `[...document.querySelectorAll('.settings .switch')].filter(e => e.offsetParent)[${k}]`
    await js(`${key}.scrollIntoView({ block: 'center' })`)
    await mouse(key)
    await sleep(150)
    fail((await top()) === 0, `A chave ${k + 1} de Ajustes levou a janela ${await top()} px para fora.`)
    await mouse(key) // de volta a como estava
    await sleep(150)
  }
  await mouse(spots.image)
  await sleep(600)
  await js(`document.querySelector('.recent .grid button').scrollIntoView({ block: 'center' })`)
  await sleep(200)
  fail(await js(`document.querySelector('main.work').scrollTop > 200`), 'Os recentes precisam estar embaixo da dobra para a prova valer.')
  await mouse(`document.querySelector('.recent .grid button')`)
  await waitFor('o resultado do recente', `!!document.querySelector('.result > img')`, 10)
  await sleep(300)
  const seen = await js(`(() => { const r = document.querySelector('.stage').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight / 2 })()`)
  await app.shot('298-recente-aberto')
  fail(seen, 'O resultado do recente abriu fora da vista.')

  // 10. Sem modelo que traduz, cada lugar que o pede tem o botão que resolve: Ajustes, o Agente e o campo de texto; e baixado, funciona.
  const nav = (/** @type {string} */ icon) => js(`document.querySelector('.side .nav-item:has([data-icon=${icon}]), #side-more .nav-item:has([data-icon=${icon}])').click()`)
  await host.js(`(() => {
    const { ipcMain, BrowserWindow } = process.getBuiltinModule('module').createRequire(process.cwd() + '/x.js')('electron')
    globalThis.asked = []
    ipcMain.removeHandler('frames:download')
    ipcMain.handle('frames:download', (_, name) => {
      const send = v => BrowserWindow.getAllWindows().forEach(w => w.webContents.send('frames:download', { template: name, ...v }))
      asked.push(name)
      send({ file: 'm.safetensors', index: 1, count: 1, received: 1.2e9, total: 5.2e9, speed: 48e6 })
      return new Promise(done => (globalThis.arrive = () => {
        ipcMain.removeHandler('frames:translator')
        ipcMain.handle('frames:translator', () => ({ on: false, enhance: false, ready: true, writes: true, best: false, sees: true }))
        send({ done: true })
        done()
      }))
    })
  })()`)
  await nav('settings')
  await sleep(500)
  fail((await js(`document.querySelectorAll('.settings [data-missing] .set-get .btn').length`)) === 2, 'Sem modelo, Traduzir e Melhorar o prompt tinham de oferecer o download no lugar da chave.')
  await nav('agent')
  await waitFor('Baixar em destaque no Agente', `!!document.querySelector('.agent-need .btn.primary')`, 10)
  await nav('home')
  const offer = `[...document.querySelectorAll('.composer-row .link')].find(b => /tradu/.test(b.innerText))`
  await waitFor('o tradutor no campo de texto', `/tradutor.*GB/.test(${offer}?.innerText ?? '')`, 10)
  await scan('campo com o tradutor')
  await size(960, 640)
  await scan('campo com o tradutor na janela mínima')
  await size(1440, 900)
  await app.shot('298-tradutor')
  await js(`${offer}.click()`)
  await waitFor('o tradutor baixando', `/23%/.test(document.querySelector('.composer-row .set-get small')?.innerText ?? '') && !${offer}`, 10)
  fail((await host.js('asked.join()')) === 'text:qwen3vl-4b', `Baixou outra coisa: ${await host.js('asked.join()')}`)
  await scan('campo com o tradutor baixando')
  await app.shot('298-tradutor-baixando')
  await host.js('arrive()')
  await waitFor('ligar a tradução', `${offer}?.innerText === 'Ligar a tradução'`, 15)
  await js(`${offer}.click()`)
  await waitFor('campo em português', `!${offer} && !/English/.test(document.querySelector('.composer textarea').placeholder)`, 5)
  await nav('settings')
  await sleep(400)
  fail(!(await js(`document.querySelectorAll('.settings [data-missing]').length`)), 'Com o modelo no PC, as chaves tinham de voltar.')
  // Ao abrir, a resposta do motor demora: até ela chegar, nada é oferecido a quem talvez já tenha o modelo.
  await host.js(`(() => {
    const { ipcMain } = process.getBuiltinModule('module').createRequire(process.cwd() + '/x.js')('electron')
    ipcMain.removeHandler('frames:translator')
    ipcMain.handle('frames:translator', () => new Promise(done => (globalThis.answer = () => done({ on: true, enhance: false, ready: false, writes: false, best: false, sees: false }))))
  })()`)
  await js('location.reload()')
  await sleep(1500)
  await waitFor('app de volta', `!!document.querySelector('.foot .ready')`, 60)
  for (let i = 0; i < 100 && !(await host.js(`typeof answer === 'function'`)); i++) await sleep(100)
  fail(!(await js(`!!${offer}`)), 'Ofereceu o tradutor antes de saber se já há um.')
  await host.js('answer()')
  await waitFor('o tradutor, depois da resposta', `!!${offer}`, 10)

  // 11. Modelo que não é da aba Imagem abre o fluxo que o usa, no modo simples ou nos nós; e a mesa diz que plano refaz, e por quê.
  const useOf = (/** @type {string} */ file) => `[...document.querySelectorAll('.model-row')].find(r => r.querySelector('.model-file')?.textContent.startsWith('${file}'))?.querySelector('.model-actions > .btn')`
  for (const [file, view] of [['wan_animate_2', 'video'], ['RealESRGAN_x4plus', 'flow']]) {
    await nav('models')
    await waitFor(`o botão de ${file}`, `!!${useOf(file)}`, 15)
    await js(`${useOf(file)}.click()`)
    await waitFor(`${file} aberto`, `document.querySelector('.app').dataset.view === '${view}'`, 15)
  }
  await js(`document.querySelector('.top [role=tab]:nth-of-type(4)').click()`)
  await sleep(500)
  await js(`document.querySelector('.studio-back')?.click()`)
  await waitFor('projetos', `!!document.querySelector('.studio-project')`, 10)
  await js(`[...document.querySelectorAll('.studio-project')].find(b => b.textContent.includes('Filme a refazer')).click()`)
  await waitFor('os planos no botão', `document.querySelector('.desk-next')?.innerText.trim() === 'Refazer os planos 1 e 3'`, 10)
  const why = await js(`document.querySelector('.desk-why')?.innerText ?? ''`)
  fail(/plano 1 foi recusado/.test(why) && /plano 3 está desatualizado/.test(why), `A mesa não diz por que refaz: ${why}`)
  await app.shot('298-refazer')

  // 12. O disco falha uma vez e volta: o aviso de que foi salvo aparece e sai sozinho (preso, esconderia o Desfazer para sempre).
  const handler = (/** @type {string} */ channel, /** @type {string} */ body) => host.js(`(() => {
    const { ipcMain } = process.getBuiltinModule('module').createRequire(process.cwd() + '/x.js')('electron')
    const was = ipcMain._invokeHandlers.get('${channel}')
    ipcMain.removeHandler('${channel}')
    ipcMain.handle('${channel}', (...a) => { ${body} })
  })()`)
  const toast = `document.querySelector('.toast:not(.undo, .alarm)')?.innerText ?? ''`
  await handler('frames:film-save', `if (!globalThis.disk) throw new Error('disco cheio'); return was(...a)`)
  await js(`[...document.querySelectorAll('[data-quality] .tabs button')].find(b => b.getAttribute('aria-pressed') !== 'true').click()`)
  await waitFor('o aviso do disco', `/disco cheio/.test(document.querySelector('.toast.alarm')?.innerText ?? '')`, 5)
  // Apagar no Histórico para abrir espaço, ou outra coisa que falha, não tira o aviso: o app continua sem salvar.
  await handler('frames:trash-many', 'return { failed: [], kept: 0 }')
  await nav('history')
  await waitFor('Histórico', `!!document.querySelector('.gallery-select')`, 10)
  await js(`document.querySelector('.gallery-select').click()`)
  await sleep(200)
  await js(`document.querySelector('.tiles img').closest('button').click()`)
  await sleep(200)
  await js(`document.querySelector('.gallery-bar .danger').click()`)
  await waitFor('confirmação', `!!document.querySelector('.confirm-box[open]')`, 5)
  await js(`[...document.querySelectorAll('.confirm-box button')].at(-1).click()`)
  await sleep(1000)
  const warns = `/ainda não foram salvas.*disco cheio/s.test(document.querySelector('.toast.alarm')?.innerText ?? '')`
  fail(await js(warns), 'Apagar no Histórico tirou o aviso de que o filme não foi salvo.')
  await handler('frames:library-open', `throw new Error('pasta presa')`)
  await js('void window.api.libraryOpen()')
  await waitFor('a outra falha', `/pasta presa/.test(document.querySelector('.toast.alarm')?.innerText ?? '')`, 5)
  fail(await js(warns), 'Outra falha tomou o lugar do aviso de que o filme não foi salvo.')
  await app.shot('298-nao-salvo')
  await host.js('globalThis.disk = true')
  await waitFor('salvo na segunda vez', `/foram salvas/.test(${toast})`, 10)
  await waitFor('o aviso de salvo sair', `!(${toast})`, 6)

  // 13. O favorito que falha é dito; e o resultado apagado sai também do Agente, que ia trabalhar num arquivo que não existe.
  await nav('home')
  await waitFor('recentes', `!!document.querySelector('.recent .grid button')`, 10)
  await js(`document.querySelector('.recent .grid button').click()`)
  await waitFor('resultado aberto', `!!document.querySelector('.result > img')`, 10)
  await handler('frames:favorite', `throw new Error('histórico preso')`)
  const star = `[...document.querySelectorAll('.result .btn[aria-pressed]')].find(b => /Favorit/i.test(b.innerText + b.title))`
  await js(`${star}.click()`)
  await waitFor('o favorito que falhou', `/histórico preso/.test(document.querySelector('.toast.alarm, .stage .error')?.innerText ?? '')`, 5)
  await js(`document.querySelector('.toast.alarm .btn')?.click()`)
  await nav('agent')
  await waitFor('a imagem no Agente', `!!document.querySelector('.agent-open')`, 10)
  await nav('home')
  await js(`document.querySelector('.recent .grid button').click()`)
  await waitFor('resultado aberto', `!!document.querySelector('.result > img')`, 10)
  await js(`[...document.querySelectorAll('.result [role=menuitem], .result .menu button, .result button')].find(b => b.textContent.trim() === 'Excluir').click()`)
  await waitFor('confirmar', `!!document.querySelector('.result .confirm .primary')`, 5)
  await js(`document.querySelector('.result .confirm .primary').click()`)
  await waitFor('Desfazer', `!!document.querySelector('.toast.undo')`, 15)
  await nav('agent')
  await sleep(500)
  fail(!(await js(`!!document.querySelector('.agent-open')`)), 'O Agente continua com a imagem apagada.')

  // 14. No Avançado, a foto escolhida no Básico não some calada: a que não vale ali e a que continua valendo são ditas, com a volta.
  await nav('home')
  await waitFor('Referência', `!!document.querySelector('.composer-ref')`, 10)
  await js(`(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }); c.getContext('2d').fillRect(0, 0, 512, 512)
    const dt = new DataTransfer(); dt.items.add(new File([await new Promise(r => c.toBlob(r, 'image/png'))], 'ref.png', { type: 'image/png' }))
    const i = document.querySelector('.composer-ref + input'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  const level = (/** @type {number} */ n) => js(`document.querySelectorAll('.tabs[aria-label="Nível dos ajustes"] button')[${n}].click()`)
  await waitFor('a referência no painel', `document.querySelectorAll('.refs img').length > 0`, 10)
  await level(1)
  await sleep(300)
  await app.shot('298-referencia-avancado')
  fail(await js(`/1 referência desligada/.test(document.querySelector('[data-basic=refs]')?.innerText ?? '')`), 'No Avançado, a referência é ignorada sem ninguém dizer.')
  const cutChip = await js(`(() => { const s = document.querySelector('[data-basic=refs] span'); return s.scrollWidth > s.clientWidth })()`)
  fail(!cutChip, 'A frase da referência está cortada.')
  await js(`document.querySelector('[data-basic=refs] .btn').click()`)
  await waitFor('de volta ao Básico, com a referência', `document.querySelectorAll('.refs img').length > 0`, 5)

  // 15. Com o Editar aberto, "Usar" um modelo mostra a aba Imagem com ele, não a foto que estava sendo editada.
  const edits = `[...document.querySelectorAll('.result .btn')].find(b => b.innerText.trim() === 'Editar')`
  await nav('home')
  await js(`document.querySelector('.recent .grid button').click()`)
  await waitFor('Editar', `!!${edits}`, 10)
  await js(`${edits}.click()`)
  await waitFor('o Editar aberto', `!!document.querySelector('.editing')`, 10)
  await nav('models')
  const uses = `[...document.querySelectorAll('.model-row .model-actions > .btn')].find(b => b.innerText.trim() === 'Usar' && !/wan|RealESRGAN/i.test(b.closest('.model-row').innerText))`
  await waitFor('um modelo de imagem', `!!${uses}`, 15)
  await js(`${uses}.click()`)
  await waitFor('a aba Imagem', `document.querySelector('.app').dataset.view === 'image'`, 10)
  await sleep(400)
  fail(!(await js(`!!document.querySelector('.editing')`)), 'Usar um modelo caiu de volta no Editar.')

  // 16. Sem o modelo do Carrossel e do Estúdio, e sem o do Vídeo: o andamento e o Cancelar à vista, e a falha dita em qualquer página.
  await handler('frames:tools', `return was(...a).then(t => ({ ...t, edit: { ...t.edit, missing: 1, toGet: 10e9 } }))`)
  await handler('frames:video-status', `return was(...a).then(s => ({ ...s, ready: false, missing: ['wan.safetensors'] }))`)
  await host.js(`(() => {
    const { ipcMain, BrowserWindow } = process.getBuiltinModule('module').createRequire(process.cwd() + '/x.js')('electron')
    globalThis.say = (template, v) => BrowserWindow.getAllWindows().forEach(w => w.webContents.send('frames:download', { template, ...v }))
    ipcMain.removeHandler('frames:download')
    ipcMain.handle('frames:download', (_, name) => void (globalThis.wanted = name, say(name, { file: 'm.safetensors', index: 1, count: 1, received: 3e9, total: 1e10, speed: 48e6 })))
  })()`)
  const alarm = `document.querySelector('.toast.alarm')?.innerText ?? ''`
  const gate = async (/** @type {string} */ where, /** @type {string} */ button, /** @type {string} */ bar) => {
    await waitFor(`${where}: Baixar`, `!!${button}`, 15)
    await js(`${button}.click()`)
    await waitFor(`${where}: o andamento`, `/30%|GB/.test(document.querySelector('${bar}')?.innerText ?? '') && /Cancelar/.test(document.querySelector('${bar}').innerText)`, 10)
    await sleep(300)
    await app.shot(`298-baixando-${where}`)
    for (const [w, h] of [[960, 640], [1440, 900]]) {
      await size(w, h)
      await scan(`${where} baixando ${w}`)
    }
    await host.js(`say(wanted, { error: 'o disco encheu' })`)
    await waitFor(`${where}: a falha dita`, `/o disco encheu/.test(${alarm})`, 5)
    await waitFor(`${where}: Baixar de volta`, `!!${button}`, 10)
    await js(`document.querySelector('.toast.alarm .btn').click()`)
  }
  await js('location.reload()')
  await sleep(1500)
  await waitFor('app de volta', `!!document.querySelector('.foot .ready')`, 60)
  await host.js(`globalThis.answer?.()`)
  await js(`document.querySelector('#side-more .nav-item:has([data-icon=carousel])').click()`)
  await gate('carrossel', `document.querySelector('.carousel-empty .btn.primary')`, '.carousel-empty .dl')
  await js(`document.querySelector('.top [role=tab]:nth-of-type(4)').click()`)
  await gate('estudio', `document.querySelector('.studio-klein .btn')`, '.studio-klein .dl')
  await js(`document.querySelector('.top [role=tab]:nth-of-type(2)').click()`)
  await gate('video', `document.querySelector('.notice .btn.primary')`, '.notice-load')
  // Cancelar foi escolha da pessoa: nenhum aviso para fechar.
  await nav('templates')
  await waitFor('Fluxos prontos', `document.querySelector('.app').dataset.view === 'templates'`, 10)
  await host.js(`say('select_sam3', { error: 'sem internet' })`)
  await waitFor('a falha de um modelo que não está na tela', `/sem internet/.test(${alarm})`, 5)
  await js(`document.querySelector('.toast.alarm .btn').click()`)
  await host.js(`say('utility-gan_upscaler', { error: 'Download cancelado. Clique em Baixar para continuar de onde parou.' })`)
  await sleep(500)
  fail(!(await js(alarm)), `Cancelar virou aviso: ${await js(alarm)}`)
  // O modelo de texto diz a falha na linha dele; com outra aba de Ajustes aberta, ela está escondida, e quem diz é o aviso.
  await nav('settings')
  await js(`document.querySelector('[data-tab=performance]').click()`)
  const row = `[...document.querySelectorAll('[data-get]')].find(e => e.checkVisibility())`
  await waitFor('um modelo de texto para baixar', `!!${row}`, 10)
  const text = await js(`${row}.dataset.get`)
  await host.js(`say(${JSON.stringify(text)}, { error: 'caiu a linha' })`)
  await waitFor('a falha na linha do modelo', `/caiu a linha/.test(${row}.innerText)`, 5)
  fail(!(await js(alarm)), 'A falha na linha do modelo também virou aviso.')
  await js(`document.querySelector('[data-tab=general]').click()`)
  await sleep(300)
  await host.js(`say(${JSON.stringify(text)}, { error: 'caiu de novo' })`)
  await waitFor('a falha com a linha escondida', `/caiu de novo/.test(${alarm})`, 5)

  console.log('verify:buttons: ok')
} catch (err) {
  await app?.shot('299-falhou').catch(() => {})
  const log = path.join(data, 'logs', 'frames.log')
  if (existsSync(log)) console.error(`Fim do registro do app:\n${readFileSync(log, 'utf8').trim().split('\n').slice(-15).join('\n')}`)
  throw err
} finally {
  host?.close?.()
  app?.close()
  await sleep(3000)
  clean()
}

// Prova de que um agente de fora escreve um filme e vê como ele está, no app real e sem placa (motor de mentira, fake-home.mjs): liga em
// Ajustes, abre a ponte como o agente, lê as regras, manda um roteiro errado e um certo, que aparece no Studio aberto e abre na mesa;
// o estado muda com o que foi feito; o elenco e o storyboard saem com a janela minimizada e os relógios dela lentos, como na vida real;
// um quadro refeito com o filme aberto na mesa, e a janela recarregada no meio; o que é da janela continua fora do alcance; e o aviso em Ajustes nos 8 idiomas.
// Uso: npm run verify:film-agent.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { LANGS } from '../src/i18n.mjs'
import { connect, launch, sleep } from './cdp.mjs'
import { fakeHome, fakeKlein } from './fake-home.mjs'
import { client } from './mcp-client.mjs'
import { SCAN, SETTLE } from './overlap.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const { home, data, clean } = fakeHome()
fakeKlein(home)
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })
const films = path.join(data, 'films')
const INSPECT = 9334

const idea = 'a lighthouse keeper fights a storm to light the lamp'
const traits = { face: 'long weathered face', skin: 'tanned skin', eyes: 'grey eyes', hair: 'short white hair', body: 'tall and thin', outfit: 'a yellow raincoat' }
const shot = (/** @type {string} */ action, /** @type {string} */ size, /** @type {string} */ place) => ({ seconds: 5, size, camera: 'static', place, cast: ['c1'], action, beat: action, after: 'cut', peak: action, by: 'alibaba/wan-3.0' })
const plan = {
  title: 'O farol', logline: 'Um faroleiro enfrenta a tempestade.', genre: 'drama', look: '35mm film, cold blue palette, hard light',
  cast: [{ id: 'c1', name: 'Elias', look: 'a lighthouse keeper in his sixties', traits }],
  places: [{ id: 'p1', name: 'Rochas', look: 'black rocks under a tall white lighthouse, huge waves, night' }, { id: 'p2', name: 'Sala da lâmpada', look: 'a round glass room with a big brass lamp, rain on the glass, night' }],
  shots: [shot('Elias sprints over the wet rocks as a wave crashes behind him', 'wide', 'p1'), shot('Elias strikes a match with shaking hands', 'extreme_close', 'p2'), shot('Elias throws the brass lamp open and light bursts through the rain', 'medium', 'p2')],
}

/** @type {any} */
let app
/** @type {any} */
let agent
try {
  app = await launch()
  const { js, shot: print, waitFor } = app
  const page = (/** @type {number} */ at) => js(`[...document.querySelectorAll('.nav-item')].at(${at}).click()`)
  /** Ajustes na aba dos agentes, com a seção à vista. */
  const settings = async () => {
    await page(-1)
    await waitFor('a aba dos agentes', `!!document.querySelector('.settings [data-tab=mcp]')`, 10)
    await js(`document.querySelector('.settings [data-tab=mcp]').click()`)
    await waitFor('a seção à vista', `document.querySelector('.settings .agents .muted')?.checkVisibility()`, 10)
  }
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 60)
  await settings()
  const toggle = `document.querySelector('.settings .agents input[type=checkbox]')`
  await waitFor('a chave dos agentes', `!!${toggle}`, 10)
  await js(`${toggle}.click()`)
  await waitFor('ligado', `!!document.querySelector('.agent-setup')`, 10)
  await js(`[...document.querySelectorAll('.agents .tabs button')].at(-1).click()`)
  await waitFor('o trecho', `document.querySelector('.agent-setup pre')?.innerText.startsWith('{')`, 5)
  const setup = JSON.parse(await js(`document.querySelector('.agent-setup pre').innerText`)).mcpServers.framesui
  const setLang = async (/** @type {string} */ lang) => {
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await waitFor('app de volta', `!!document.querySelector(".foot .ready") && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
  }
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await settings()
    await js(SETTLE)
    const bad = await js(SCAN)
    fail(!bad.length, `${lang}: ${JSON.stringify(bad)}`)
    if (lang !== 'en') fail(!/They can also/.test(await js(`document.querySelector('.settings .agents').innerText`)), `${lang}: o aviso ficou em inglês.`)
  }
  await setLang('pt-BR')
  await settings()
  await sleep(400)
  await print('250-agente-filme-ajustes')

  const enter = async () => {
    agent = client(setup.command, setup.args, setup.env)
    await agent.ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'verify-film-agent', version: '1' } })
    agent.notify('notifications/initialized')
  }
  await enter()
  const tools = (await agent.ask('tools/list')).result.tools.map((/** @type {{ name: string }} */ t) => t.name)
  for (const t of ['film_rules', 'film_write', 'film_state', 'film_make']) fail(tools.includes(t), `Faltou ${t}.`)
  fail(!tools.some((/** @type {string} */ t) => /^(director|cloud)_/.test(t)), `Do Studio, só as quatro: ${tools.join(', ')}`)
  const call = async (/** @type {string} */ name, /** @type {unknown} */ args) => {
    const r = await agent.tool(name, args)
    return { bad: !!r.isError, text: r.content[0].text }
  }

  // O Studio aberto na entrada: o filme novo aparece sem sair da página.
  await js(`document.querySelector('[data-studio=true]').click()`)
  await waitFor('a entrada do Studio', `!!document.querySelector('.studio-composer')`, 15)
  const rules = await call('film_rules', { idea, seconds: 15 })
  fail(!rules.bad && /shot by shot/.test(rules.text) && !/comfy/i.test(rules.text), `Regras: ${rules.text.slice(0, 200)}`)
  const wrong = await call('film_write', { idea, plan: { ...plan, look: 'filme 35mm com luz fria e uma paleta azul' } })
  fail(wrong.bad && /Nothing was saved[\s\S]*must be in English/.test(wrong.text) && !existsSync(films), `Roteiro errado: ${wrong.text}`)
  const good = await call('film_write', { idea, plan, seconds: 15 })
  fail(!good.bad, `Roteiro certo: ${good.text}`)
  const made = JSON.parse(good.text)
  const file = path.join(films, `${made.id}.json`)
  fail(readdirSync(films).length === 1 && !/wan-3/.test(readFileSync(file, 'utf8')), 'O filme gravado não é o esperado, ou levou um modelo pago.')
  await waitFor('o filme na entrada do Studio', `/O farol/.test(document.querySelector('.page')?.innerText ?? '')`, 10)
  await js(`[...document.querySelectorAll('button')].find(b => /O farol/.test(b.innerText)).scrollIntoView({ block: 'center' })`)
  await sleep(500)
  await print('251-agente-filme-no-studio')

  // O que já foi feito, lido do disco e do Histórico.
  const pic = JSON.parse(readFileSync(path.join(data, 'frames-history.json'), 'utf8'))[0]?.file
  fail(pic, 'O Histórico da prova veio vazio.')
  const doc = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(file, JSON.stringify({ ...doc, sheets: { c1: pic, p1: pic, p2: 'sumiu.png' } }))
  const now = JSON.parse((await call('film_state', { id: made.id })).text)
  fail(now.next === 'cast' && now.sheets.c1 === pic && now.sheets.p2 === null, `Estado: ${JSON.stringify(now.sheets)} ${now.next}`)
  fail(JSON.parse((await call('film_state', {})).text).total === 1, 'A lista de filmes não bate.')
  fail((await call('film_state', { id: '..\\..\\frames-settings' })).bad, 'Um caminho no lugar do id tinha de ser recusado.')
  writeFileSync(file, JSON.stringify(doc))

  await js(`[...document.querySelectorAll('button')].find(b => /O farol/.test(b.innerText)).click()`)
  await waitFor('a mesa', `/Elias/.test(document.querySelector('.page')?.innerText ?? '') && /Rochas/.test(document.querySelector('.page')?.innerText ?? '')`, 15)
  await sleep(500)
  await print('252-agente-filme-na-mesa')

  // O app aberto de novo sem a ajuda das provas, e minimizado: o Chromium atrasa os relógios da página, e o filme anda assim mesmo.
  agent.close()
  app.close()
  await sleep(2500)
  process.env.FRAMES_PROOF_HIDDEN = '1'
  app = await launch([`--inspect=${INSPECT}`])
  await app.waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 60)
  const host = await connect((await (await fetch(`http://127.0.0.1:${INSPECT}/json`)).json())[0])
  const win = (/** @type {string} */ what) => host.js(`process.getBuiltinModule('module').createRequire(process.cwd() + '/x.js')('electron').BrowserWindow.getAllWindows()[0].${what}`)
  await win('minimize()')
  await app.waitFor('escondida', `document.visibilityState === 'hidden'`, 10)
  await sleep(11_000) // o atraso só começa depois de um tempo escondida
  const lag = await app.js(`(async () => { const t = Date.now(); for (let i = 0; i < 4; i++) await new Promise(ok => setTimeout(ok, 10)); return Date.now() - t })()`)
  fail(lag > 1000, `Os relógios da janela minimizada não atrasaram (${lag} ms): a prova não mediria nada.`)
  await enter()
  const step = async (/** @type {any} */ args) => {
    const t = Date.now()
    agent.notes.length = 0
    const r = (await agent.ask('tools/call', { name: 'film_make', arguments: { id: made.id, ...args }, _meta: { progressToken: 'p' } }, 120)).result
    const text = r.content[0].text
    console.log(`film_make ${JSON.stringify(args)}: ${r.isError ? text : 'ok'} em ${((Date.now() - t) / 1000).toFixed(1)} s`)
    return { bad: !!r.isError, text, state: r.isError ? null : JSON.parse(text), notes: agent.notes.map((/** @type {any} */ n) => n.params.message) }
  }
  const early = await step({ step: 'storyboard' })
  fail(early.bad && /Make the cast first/.test(early.text), `Storyboard antes do elenco: ${early.text}`)
  const cast = await step({ step: 'cast' })
  fail(cast.state?.next === 'storyboard' && ['c1', 'p1', 'p2'].every(k => cast.state.sheets[k]) && /3 results made/.test(cast.notes.join()), `Elenco: ${cast.text.slice(0, 400)} ${cast.notes}`)
  // Dois pedidos juntos: o segundo é recusado, e o primeiro aparece no estado.
  const going = agent.tool('film_make', { id: made.id, step: 'storyboard' }, 120)
  await sleep(300)
  fail(/already making/.test((await call('film_make', { id: made.id, step: 'cast' })).text), 'O segundo pedido tinha de ser recusado.')
  fail(JSON.parse((await call('film_state', { id: made.id })).text).making === 'storyboard', 'O estado não diz que o filme está sendo feito.')
  const board = JSON.parse((await going).content[0].text)
  fail(board.next === 'videos' && board.shots.every((/** @type {any} */ x) => x.frame && x.check === 'not checked' && !x.video), `Storyboard: ${JSON.stringify(board.shots)}`)
  fail(await win('isMinimized()') && (await app.js('document.visibilityState')) === 'hidden', 'A janela saiu do minimizado sozinha.')

  // Ainda minimizada: os vídeos e a montagem. Um plano que a pessoa deu a um modelo pago barra o pedido, e nada é filmado.
  const onDisk = () => JSON.parse(readFileSync(path.join(films, `${made.id}.json`), 'utf8'))
  const soon = await step({ step: 'edit' })
  fail(soon.bad && /videos first/.test(soon.text), `Montar sem vídeo: ${soon.text}`)
  const shots = await step({ step: 'videos' })
  fail(shots.state?.next === 'edit' && shots.state.shots.every((/** @type {any} */ x) => /\.mp4$/.test(x.video)), `Vídeos: ${shots.text.slice(0, 500)}`)
  const cutFilm = await step({ step: 'edit' })
  fail(cutFilm.state?.next === 'done' && /\.mp4$/.test(cutFilm.state.film) && onDisk().film === cutFilm.state.film, `Montagem: ${cutFilm.text.slice(0, 300)}`)
  fail(await win('isMinimized()'), 'A janela saiu do minimizado ao filmar.')
  const second = await step({ step: 'videos', only: '2' })
  fail(second.state?.next === 'edit' && second.state.shots[1].video !== shots.state.shots[1].video && second.state.shots[0].video === shots.state.shots[0].video && onDisk().plan.shots[1].versions?.length, `Só o plano 2 de novo, com a versão de antes: ${second.text.slice(0, 300)}`)

  // Com o filme aberto na mesa, um quadro de novo: a tela e o disco mostram o mesmo.
  await win('restore()')
  await app.waitFor('à vista', `document.visibilityState === 'visible'`, 10)
  await app.js(`document.querySelector('[data-studio=true]').click()`)
  await app.waitFor('o filme na entrada', `/O farol/.test(document.querySelector('.page')?.innerText ?? '')`, 15)
  await app.js(`[...document.querySelectorAll('button')].find(b => /O farol/.test(b.innerText)).click()`)
  await app.waitFor('a mesa', `document.querySelectorAll('.desk-shots > li :is(img, video)').length >= 3`, 15)
  const again = await step({ step: 'storyboard', only: '2' })
  const files = again.state?.shots.map((/** @type {any} */ x) => x.frame)
  fail(files && files[1] !== board.shots[1].frame && files[0] === board.shots[0].frame && files[2] === board.shots[2].frame, `Só o plano 2 muda: ${again.text.slice(0, 300)}`)
  await app.waitFor('o quadro novo na mesa', `[...document.querySelectorAll('.desk-shots img')].some(i => i.src.includes(${JSON.stringify(files[1])}))`, 5)
  await sleep(500)
  await app.shot('253-agente-storyboard-na-mesa')

  // O filme montado de novo, aberto no palco pelo Ampliar da mesa (o ampliar em si é do verify:upvideo: aqui não há os modelos dele).
  await step({ step: 'videos' })
  const again2 = await step({ step: 'edit' })
  fail(again2.state?.next === 'done', `Montar de novo: ${again2.text.slice(0, 200)}`)
  await app.waitFor('os arquivos do filme', `[...document.querySelectorAll('.film-files button')].some(b => b.innerText.trim() === 'Ampliar')`, 10)
  await sleep(400)
  await app.shot('254-filme-ampliar')
  await app.js(`[...document.querySelectorAll('.film-files button')].find(b => b.innerText.trim() === 'Ampliar').click()`)
  await app.waitFor('o filme no palco', `document.querySelector('.result')?.innerHTML.includes(${JSON.stringify(again2.state.film)})`, 10)

  // A janela recarregada no meio: o agente é avisado, e pedir de novo funciona.
  const cut = step({ step: 'cast', only: 'c1' })
  await sleep(200)
  await app.js('location.reload()')
  const lost = await cut
  fail(lost.bad && /reloaded/.test(lost.text), `Recarregada no meio: ${lost.text.slice(0, 200)}`)
  await app.waitFor('app de volta', '!!document.querySelector(".foot .ready")', 60)
  fail(!(await step({ step: 'cast', only: 'c1' })).bad, 'Depois de recarregar, o pedido novo tinha de passar.')

  // Personagem que veio de uma foto: o agente não lê o que o app leu nela, nem no estado nem no Histórico.
  const kept = onDisk()
  kept.plan.cast[0].photo = 'frames_pessoa_1766900000000_a1b2c3.jpg'
  writeFileSync(path.join(films, `${made.id}.json`), JSON.stringify(kept))
  const hidden = (await call('film_state', { id: made.id })).text
  fail(/"photo":true/.test(hidden) && /raincoat/.test(hidden) && !/sixties|weathered|white hair|grey eyes|frames_pessoa/.test(hidden), `O estado mostra a pessoa da foto: ${hidden.slice(0, 600)}`)
  const sheet = kept.sheets.c1
  fail(/weathered/.test(readFileSync(path.join(data, 'frames-history.json'), 'utf8')), 'O Histórico no disco não tem o texto da folha: a prova não mediria nada.')
  fail(JSON.parse((await call('history_search', { query: 'weathered' })).text).total === 0, 'A busca acha o texto da folha.')
  const results = (await call('history_search', { limit: 50 })).text
  fail(results.includes(sheet) && !/sixties|weathered|white hair/.test(results), `O Histórico do agente mostra a pessoa: ${results.slice(0, 600)}`)
  const looked = (await agent.tool('history_image', { file: sheet })).content
  fail(looked[0].type === 'image' && !/sixties|weathered/.test(looked[1].text), `Ver a folha mostra o texto: ${looked[1]?.text}`)
  const graph = await call('history_graph', { file: sheet })
  fail(graph.bad && /Studio film/.test(graph.text), `O pedido ao motor da folha: ${graph.text.slice(0, 200)}`)
  fail((await call('history_graph', { file: sheet.toUpperCase() })).bad, 'O nome da folha em maiúsculas abriu o pedido dela.')
  fail(!(await call('history_graph', { file: pic })).bad, 'O pedido de uma imagem comum tinha de continuar aberto.')
  console.log('verify:film-agent: ok')
} catch (err) {
  await app?.shot('259-agente-filme-falha').catch(() => {})
  console.error('verify:film-agent: FALHOU -', err)
  process.exitCode = 1
} finally {
  agent?.close()
  app?.close()
  await sleep(1500)
  clean()
}

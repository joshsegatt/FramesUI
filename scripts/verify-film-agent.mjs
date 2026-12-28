// Prova de que um agente de fora escreve um filme e vê como ele está, no app real e sem placa (motor de mentira, fake-home.mjs): liga em
// Ajustes, abre a ponte como o agente, lê as regras, manda um roteiro errado e um certo, que aparece no Studio aberto e abre na mesa;
// o estado muda com o que foi feito; o que é da janela continua fora do alcance; e o aviso em Ajustes nos 8 idiomas.
// Uso: npm run verify:film-agent.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'
import { fakeHome } from './fake-home.mjs'
import { client } from './mcp-client.mjs'
import { SCAN, SETTLE } from './overlap.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const { home, data, clean } = fakeHome()
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })
const films = path.join(data, 'films')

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

  agent = client(setup.command, setup.args, setup.env)
  await agent.ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'verify-film-agent', version: '1' } })
  agent.notify('notifications/initialized')
  const tools = (await agent.ask('tools/list')).result.tools.map((/** @type {{ name: string }} */ t) => t.name)
  for (const t of ['film_rules', 'film_write', 'film_state']) fail(tools.includes(t), `Faltou ${t}.`)
  fail(!tools.some((/** @type {string} */ t) => /^(director|cloud)_/.test(t)), `Do Studio, só as três: ${tools.join(', ')}`)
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

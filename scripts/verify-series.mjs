// Prova do próximo episódio do Drama curto no app real, sem placa (motor de mentira, fake-home.mjs): o botão na mesa, a barra que já sabe
// de onde continua, o roteiro com as fichas, o visual e as folhas de antes, o terceiro episódio com a história dos dois, desistir da
// série, e os 8 idiomas na janela mínima. Uso: npm run verify:series.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { EYES } from '../src/engine/agent.mjs'
import { enginePaths } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'
import { fakeHome, fakeKlein } from './fake-home.mjs'
import { SCAN, SETTLE } from './overlap.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const { home, data, clean } = fakeHome()
const { engine } = enginePaths(home, 'frames')
fakeKlein(home)
const catalogFile = path.join(engine, 'catalog.json')
const catalog = JSON.parse(readFileSync(catalogFile, 'utf8'))
catalog.CLIPLoader.input.required.clip_name = [[EYES[0][0]]]
writeFileSync(catalogFile, JSON.stringify(catalog))

const traits = (/** @type {string} */ hair) => ({ face: 'round face, small nose', skin: 'light olive skin', eyes: 'dark brown eyes', hair, outfit: 'a plain grey coat and black shoes' })
const say = (/** @type {number} */ seconds, /** @type {string} */ size, /** @type {string[]} */ cast, /** @type {string} */ action, /** @type {string} */ beat, line = /** @type {any} */ (null)) => ({ seconds, size, camera: 'static', angle: 'eye', feel: 'afraid', place: 'x1', cast, action, beat, after: 'cut', line })
/** O modelo escreve outro cabelo, outro visual e outra sala: o app tem de pôr os de antes. @param {string} title @param {string} logline */
const next = (title, logline) => ({
  title, logline, genre: 'drama', look: 'cold blue digital video, neon signs',
  cast: [{ id: 'a1', name: 'Helena', look: 'a blonde girl', traits: traits('blonde curls'), voice: 'loud and high' }, { id: 'a2', name: 'Marta', look: 'an old neighbor in her seventies', traits: traits('white hair in a bun'), voice: 'thin and slow' }],
  places: [{ id: 'x1', name: 'Sala', look: 'a modern white room with glass walls' }],
  shots: [
    say(4, 'close', ['a1'], 'Helena grabs the envelope from the floor and shakes it', 'Helena exige a verdade', { who: 'a1', text: 'Quem escreveu esta carta?' }),
    say(4, 'medium', ['a2'], 'Marta steps back and covers her mouth with one hand', 'Marta se entrega', { who: 'a2', text: 'Fui eu, minha filha.' }),
    say(3, 'extreme_close', ['a1'], 'tears run down the cheek of Helena', 'Helena não acredita'),
    say(4, 'close', ['a2'], 'Marta pulls a small key out of her pocket and holds it up', 'Uma chave que ninguém conhecia', { who: 'a2', text: 'Ele ainda está vivo.' }),
  ],
})
writeFileSync(path.join(engine, 'answers.json'), JSON.stringify([
  { has: 'This is episode 4 of a series', say: JSON.stringify(next('A porta', 'Helena desce ao porão.')) },
  { has: 'This is episode 3 of a series', say: JSON.stringify(next('A chave', 'Helena abre a porta que estava trancada.')) },
  { has: 'This is episode 2 of a series', say: JSON.stringify(next('A vizinha', 'Marta confessa que escreveu a carta.')) },
]))
const styles = 'src/renderer/assets/styles'
const pics = ['helena.jpg', 'sala.jpg']
readdirSync(styles).filter(f => f.endsWith('.jpg')).slice(0, 2).forEach((f, i) => copyFileSync(path.join(styles, f), path.join(data, 'output', pics[i])))
const historyFile = path.join(data, 'frames-history.json')
writeFileSync(historyFile, JSON.stringify([...JSON.parse(readFileSync(historyFile, 'utf8')), ...pics.map((file, i) => ({ file, prompt: 'x', seed: i, steps: 8, cfg: 1, width: 720, height: 1280, model: 'm', seconds: 1, at: 1 }))]))
const first = {
  id: 'carta', idea: 'x', format: '9:16', seconds: 15, seed: 7, at: Date.now(),
  plan: {
    title: 'A carta', logline: 'Helena descobre uma carta escondida.', genre: 'drama', look: 'warm 35mm film, amber lamps', studio: 'drama', thing: { name: 'envelope', look: 'a yellow envelope with a red wax seal' },
    cast: [{ id: 'c1', name: 'Helena', look: 'a woman in her forties', traits: traits('long straight black hair'), voice: 'low and calm' }],
    places: [{ id: 'p1', name: 'Sala', look: 'an old living room with a green sofa' }],
    shots: [0, 1, 2].map(i => ({ ...say(4, ['wide', 'close', 'medium'][i], ['c1'], `Helena picks up the envelope ${i + 1} from the table`, ['Uma carta no chão', 'O nome dela', 'Quem escreveu?'][i], i === 2 ? { who: 'c1', text: 'Isto não pode ser verdade.' } : null), place: 'p1' })),
  },
  sheets: { c1: pics[0], p1: pics[1] }, frames: [null, null, null], odd: [null, null, null], clips: [null, null, null],
}
mkdirSync(path.join(data, 'films'), { recursive: true })
writeFileSync(path.join(data, 'films', 'carta.json'), JSON.stringify(first))
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })

/** @type {any} */
let app
try {
  app = await launch()
  const { js, waitFor } = app
  const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Desligado: ' + ${JSON.stringify(sel)}); e.click() })()`)
  const setLang = async (/** @type {string} */ lang) => {
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await waitFor('app de volta', `!!document.querySelector(".foot .ready") && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
  }
  const studio = async () => {
    await click('[data-studio]')
    await sleep(300)
    // A aba volta para onde a pessoa estava: a mesa ou a barra de um studio.
    if (await js(`!!document.querySelector('.studio-back')`)) await click('.studio-back')
    await waitFor('projetos', `!!document.querySelector('.studio-project')`, 15)
  }
  const open = async (/** @type {string} */ title) => {
    await studio()
    await js(`(() => { const b = [...document.querySelectorAll('.studio-project')].find(b => b.innerText.includes(${JSON.stringify(title)})); if (!b) throw new Error('Projeto sumiu'); b.click() })()`)
    await waitFor('mesa', `document.querySelector('.desk-title h1')?.textContent === ${JSON.stringify(title)}`, 15)
  }
  const films = () => js('window.api.films()')
  const go = async () => {
    await click('[data-next-episode]')
    await waitFor('barra da série', `!!document.querySelector('[data-series]')`, 10)
  }
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  await setLang('pt-BR')

  await open('A carta')
  await app.shot('250-serie-mesa')
  await go()
  fail(/Episódio 2, depois de “A carta”/.test(await js(`document.querySelector('[data-series]').innerText`)), 'A barra não diz de onde continua.')
  await app.shot('251-serie-barra')
  // Desistir da série: sem ideia, o botão volta a esperar por ela.
  await click('[data-series] button')
  await sleep(200)
  fail(await js(`document.querySelector('.studio-write').disabled && !document.querySelector('[data-series]')`), 'Desistir não tirou a série.')

  await open('A carta')
  await go()
  await click('.studio-write')
  await waitFor('segundo episódio', `document.querySelector('.desk-title h1')?.textContent === 'A vizinha'`, 60)
  await waitFor('gravado', `window.api.films().then(l => l.length === 2)`, 15)
  const two = (await films()).find((/** @type {any} */ f) => f.id !== 'carta')
  const helena = two.plan.cast.find((/** @type {any} */ c) => c.name === 'Helena')
  const marta = two.plan.cast.find((/** @type {any} */ c) => c.name === 'Marta')
  const sala = two.plan.places[0]
  fail(helena.look === first.plan.cast[0].look && helena.traits.hair === 'long straight black hair' && helena.voice === 'low and calm', `Helena mudou: ${JSON.stringify(helena)}`)
  fail(sala.look === first.plan.places[0].look && two.plan.look === first.plan.look, `O lugar ou o visual mudou: ${JSON.stringify([sala, two.plan.look])}`)
  fail(two.sheets[helena.id] === pics[0] && two.sheets[sala.id] === pics[1] && !two.sheets[marta.id], `Folhas: ${JSON.stringify(two.sheets)}`)
  fail(two.plan.thing?.look === first.plan.thing.look && two.episode.n === 2 && two.format === '9:16', `Objeto ou número: ${JSON.stringify([two.plan.thing, two.episode])}`)
  await app.shot('252-serie-episodio-2')

  await go()
  await click('.studio-write')
  await waitFor('terceiro episódio', `document.querySelector('.desk-title h1')?.textContent === 'A chave'`, 60)
  await waitFor('gravado', `window.api.films().then(l => l.length === 3)`, 15)
  const three = (await films()).find((/** @type {any} */ f) => f.plan.title === 'A chave')
  fail(three.episode.n === 3 && three.episode.past.map((/** @type {any} */ p) => p.title).join() === 'A carta,A vizinha', `A história: ${JSON.stringify(three.episode)}`)
  fail(three.plan.cast.find((/** @type {any} */ c) => c.name === 'Marta').traits.hair === 'white hair in a bun', 'Quem entrou no episódio 2 mudou no 3.')
  // O visual escolhido para um episódio não sobra para o seguinte: contaria como troca, e os lugares seriam refeitos.
  const lookChip = `[...document.querySelectorAll('.studio-chip')].find(b => /Visual/.test(b.innerText))`
  await go()
  const auto = await js(`${lookChip}.innerText`)
  await js(`${lookChip}.click()`)
  await waitFor('visuais', `!!document.querySelector('dialog[open] .studio-tiles')`, 10)
  await js(`document.querySelectorAll('dialog[open] .studio-tiles button')[1].click()`)
  await waitFor('visual escolhido', `${lookChip}.innerText !== ${JSON.stringify(auto)}`, 5)
  await click('.studio-write')
  await waitFor('quarto episódio', `window.api.films().then(l => l.length === 4)`, 60)
  await go()
  fail((await js(`${lookChip}.innerText`)) === auto, 'O visual do episódio de antes ficou escolhido.')
  // Roteiro que não sai (aqui, sem resposta de mentira): o aviso não cobre o formato nem a duração.
  await click('.studio-write')
  await waitFor('aviso', `!!document.querySelector('.studio-composer > .error')`, 60)
  await js(SETTLE)
  const over = await js(SCAN)
  fail(!over.length, `Aviso: ${over.join(' | ')}`)
  await app.shot('255-serie-aviso')
  await studio()
  fail(/Episódio 4/.test(await js(`document.querySelector('.studio-project-meta').innerText`)), 'O projeto não diz o episódio.')

  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await open('A chave')
    await js(`document.querySelector('[data-next-episode]').scrollIntoView({ block: 'center' })`)
    await js(SETTLE)
    let hits = await js(SCAN)
    fail(!hits.length, `${lang}, mesa: ${hits.join(' | ')}`)
    if (['de', 'ru', 'ja'].includes(lang)) await app.shot(`253-serie-mesa-${lang}`)
    await go()
    await js(SETTLE)
    hits = await js(SCAN)
    fail(!hits.length, `${lang}, barra: ${hits.join(' | ')}`)
    if (['de', 'ru', 'ja'].includes(lang)) await app.shot(`254-serie-barra-${lang}`)
  }
  await setLang('pt-BR')
  console.log('verify:series: ok')
} catch (err) {
  await app?.shot('259-serie-falha').catch(() => {})
  throw err
} finally {
  app?.close()
  await sleep(2500)
  clean()
}

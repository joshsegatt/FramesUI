// Prova de que o filme do Cue obedece à conferência, no app real e sem placa: motor de mentira (fake-home.mjs) que desenha e responde como
// o modelo que vê, e OpenRouter de mentira. Três planos: o 1 passa, o 2 fica sem o motorista em todas as tentativas, e a resposta do 3 não
// dá para ler. A fala do Cue, a pergunta do preço e a mesa têm de dizer isso; aprovar tira o aviso; sem modelo que vê, nada passa por
// conferido; no modo sem perguntas, o Cue para antes de filmar só com defeito grave; mudar o filme inteiro em palavras pergunta antes e volta ao elenco; o roteiro reescrito leva as mudanças de antes; e os 8 idiomas na janela mínima. Uso: npm run verify:gate.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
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
const WAN = 'alibaba/wan-3.0'
const DRIVER = 'a driver at the wheel of the taxi'
const HELMET = 'a red helmet on the head of Ana'
const profile = path.resolve('.verify', 'perfil')
const forget = () => ['cloud-key.bin', 'cloud-jobs.json', 'cloud-doubt.json', 'film-costs.json'].forEach(f => rmSync(path.join(profile, f), { force: true }))
forget()
const { home, data, clean } = fakeHome()
const { engine } = enginePaths(home, 'frames')
fakeKlein(home)
const eyes = EYES[0][0]
const catalogFile = path.join(engine, 'catalog.json')
const see = (/** @type {boolean} */ on) => {
  const catalog = JSON.parse(readFileSync(catalogFile, 'utf8'))
  catalog.CLIPLoader.input.required.clip_name = [on ? [eyes] : []]
  writeFileSync(catalogFile, JSON.stringify(catalog))
}
see(true)
// As respostas de quem vê, na ordem em que são procuradas.
const SENSE = 'You are the script supervisor of a film'
/** O roteiro do modelo de texto, e o que ele acha que cada plano precisa mostrar. */
const written = { title: 'Mergulho', logline: 'Ana desce ao fundo do mar e volta de carro.', genre: 'drama', look: '35mm film, soft light', cast: [{ id: 'ana', name: 'Ana', look: 'a woman in her thirties', traits: { face: 'round face', skin: 'light skin', eyes: 'brown eyes', hair: 'short black hair', outfit: 'black wetsuit' } }], places: [{ id: 'sea', name: 'Mar', look: 'a dark ocean floor with rocks' }], shots: [['wide', 'Ana swims down to a sunken chest'], ['close', 'Ana opens the chest and gold light floods her face'], ['medium', 'Ana grabs a coin and kicks up hard']].map(([size, action], i) => ({ seconds: 4, size, camera: 'static', place: 'sea', cast: ['ana'], action, peak: ['silt bursts from the rocks', 'light explodes out of the chest', 'bubbles burst around her'][i], beat: ['Ela desce até o baú', 'O baú se abre', 'Ela sobe com a moeda'][i], after: 'cut' })) }
const senses = JSON.stringify({ shots: [{ air: 'water' }, { air: 'normal', vehicle: 'the taxi', driver: 'a taxi driver', gear: 'a high-visibility vest' }, {}] })
/** O objeto que volta: o do roteiro escrito aqui, e o do filme pronto. */
const CHEST = { name: 'chest', look: 'a dark brown old oak chest with wide rusty iron bands' }
const TAXI = { name: 'taxi', look: 'a small old taxi, faded yellow paint and a black roof' }
const answers = (/** @type {string} */ sense, driver = 'no', hand = false) => writeFileSync(path.join(engine, 'answers.json'), JSON.stringify([
  { has: 'You are the props master of a film', say: JSON.stringify({ thing: CHEST.name, kind: 'old oak chest', color: 'dark brown', mark: 'wide rusty iron bands' }) },
  // Só responde se as duas mudanças de antes foram no pedido, na ordem, e a nova por último.
  { has: 'later one wins:\\\\n- deixa todos os planos mais escuros\\\\n- o plano 2: no plano 2 ela entra na chuva\\\\nThe story', say: JSON.stringify({ ...written, title: 'Lembrou' }) },
  { has: 'no plano 2 ela entra na chuva', say: '{"said": "Agora chove.", "change": {"action": "Ana climbs into the taxi in heavy rain"}}' },
  { has: 'todos os planos mais escuros', say: '{"said": "O filme fica bem mais escuro.", "change": {"look": "near-black shadows, one dim lamp", "light": "blinds", "places": {"p1": "a street at night, one street lamp"}}}' },
  { has: 'o filme inteiro mais curto', say: '{"other": true}' },
  { has: SENSE, say: sense },
  { has: DRIVER.slice(0, 20), say: JSON.stringify({ items: [driver] }) },
  { has: HELMET.slice(0, 20), say: 'I am not sure about this picture' },
  { has: 'You check one picture for drawing mistakes', say: JSON.stringify({ people: 1, extra_hand: hand, second_weapon: false, loose_weapon: false }) },
  { has: 'character reference sheets', say: '{"people": [{"name": "Ana", "seen": 1, "hair": "same", "clothes": "same", "person": "same"}]}' },
  { has: 'You compare two pictures from the same film', say: '{"same": true, "why": ""}' },
  { has: 'Ana mergulha', say: JSON.stringify(written) },
  { has: 'Uma multidão espera na calçada', say: 'A crowd waits on the sidewalk' },
]))
answers(senses)

const styles = 'src/renderer/assets/styles'
const pic = 'folha.jpg'
copyFileSync(path.join(styles, readdirSync(styles).filter(f => f.endsWith('.jpg'))[0]), path.join(data, 'output', pic))
const historyFile = path.join(data, 'frames-history.json')
writeFileSync(historyFile, JSON.stringify([...JSON.parse(readFileSync(historyFile, 'utf8')), { file: pic, prompt: 'x', seed: 1, steps: 8, cfg: 1, width: 720, height: 1280, model: 'm', seconds: 1, at: 1 }]))
const shot_ = (/** @type {string} */ action, /** @type {string[]} */ needs) => ({ seconds: 4, size: 'medium', camera: 'static', place: 'p1', cast: ['c1'], action, beat: action, after: 'cut', line: null, needs, by: WAN })
const film = (/** @type {string} */ id) => ({
  id, idea: 'x', format: '9:16', seconds: 12, seed: 7, at: Date.now(),
  plan: { title: 'Corrida', logline: 'Three shots.', genre: 'drama', look: 'soft light', cast: [{ id: 'c1', name: 'Ana', look: 'a woman' }], places: [{ id: 'p1', name: 'Street', look: 'a street' }], shots: [shot_('Ana waits on the curb', []), shot_('Ana gets into the taxi', [DRIVER]), shot_('Ana rides a red bicycle', [HELMET])] },
  sheets: { c1: pic, p1: pic }, frames: [null, null, null], odd: [null, null, null], clips: [null, null, null],
})
const talk = { request: 'um filme da Ana', about: 'Ana', kind: 'cinema', format: '9:16', seconds: 12, long: false, photo: false, questions: [], answers: [], stage: 'cast', id: 'laudo' }
mkdirSync(path.join(data, 'films'), { recursive: true })
/** @param {{ shots?: any[], stage?: string, thing?: any }} [from] */
const start = ({ shots, stage = 'cast', thing = TAXI } = {}) => {
  const f = film('laudo')
  writeFileSync(path.join(data, 'films', 'laudo.json'), JSON.stringify(shots ? { ...f, plan: { ...f.plan, shots, thing }, sheets: {} } : { ...f, plan: { ...f.plan, thing } }))
  writeFileSync(path.join(data, 'frames-agent.json'), JSON.stringify({ memory: [], chats: [{ id: 'c', title: 'Filme', at: Date.now(), turns: [{ id: 'p', role: 'person', text: talk.request }, { id: 'a', role: 'agent', text: 'x', request: talk.request, state: 'ready', film: { ...talk, stage } }] }] }))
}
start()

const lists = JSON.parse(readFileSync('test/fixtures/cloud-models.json', 'utf8'))
let asked = 0
const server = createServer(async (req, res) => {
  for await (const _ of req);
  const at = new URL(req.url ?? '/', 'http://x').pathname
  const body = { '/api/v1/images/models': lists.images, '/api/v1/videos/models': lists.videos, '/api/v1/key': { data: { limit: 10, limit_remaining: 9, usage_monthly: 1 } } }[at]
  if (!body) asked++
  res.writeHead(body ? 200 : 402, { 'content-type': 'application/json' }).end(JSON.stringify(body ?? { error: { code: 402, message: 'no' } }))
})
await new Promise(r => server.listen(0, '127.0.0.1', () => r(null)))
const base = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados'), FRAMES_TEST_CLOUD: base })

/** @type {any} */
let app
try {
  app = await launch()
  const LAST = `[...document.querySelectorAll('.agent-turn')].at(-1)`
  const js = (/** @type {string} */ code) => app.js(code)
  const waitFor = (/** @type {string} */ what, /** @type {string} */ code, /** @type {number} */ sec) => app.waitFor(what, code, sec)
  const click = (/** @type {string} */ sel) => js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].pop(); if (!e) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Desligado: ' + ${JSON.stringify(sel)}); e.click() })()`)
  // O modo sem perguntas é posto a cada recarga: fechado o app, o disco pode ainda ter o de antes.
  let auto = false
  const setLang = async (/** @type {string} */ lang) => {
    await js(`localStorage.setItem('frames-agent-auto', '${auto ? 1 : 0}')`)
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await waitFor('app de volta', `!!document.querySelector(".foot .ready") && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
  }
  const agent = async () => {
    await js(`(() => { const b = [...document.querySelectorAll('.nav-item')].find(b => ['Agente', 'Agent'].includes(b.textContent.trim())); if (!b) throw new Error('Lateral sem o Agente'); b.click() })()`)
    await waitFor('a conversa do filme', `!!${LAST}?.querySelector('.agent-film')`, 30)
  }
  const board = async () => {
    await agent()
    await click('[data-go=cast]')
    await waitFor('storyboard pronto', `${LAST}.dataset.state === 'ready' && !!document.querySelector('[data-go=board]')`, 120)
    return String(await js(`${LAST}.innerText`))
  }
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  await js(`window.api.cloudKey('sk-or-v1-0123456789abcdef0123456789abcdef')`)
  await setLang('pt-BR')

  // O plano escrito em português é conferido pelo que ele diz: a multidão é pedida ali, não é gente a mais.
  const crowd = film('gente').plan
  Object.assign(crowd.shots[0], { action: 'Uma multidão espera na calçada', cast: [], needs: [] })
  const look = await js(`window.api.directorCheck(${JSON.stringify({ plan: crowd, shot: 0, frame: pic, sheets: { p1: pic } })})`)
  fail(look?.ok === true, `A multidão pedida em português foi reprovada: ${JSON.stringify(look)}`)

  // O que cada plano precisa mostrar vem com o roteiro da conversa; resposta que não se lê não derruba o roteiro.
  const plan = (/** @type {boolean} */ chat) => js(`window.api.directorPlan({ idea: 'Ana mergulha até um baú', format: '9:16', seconds: 12, studio: 'cinema', chat: ${chat} })`)
  const seen = await plan(true)
  fail(seen.shots.length === 3 && /^Ana wears a diving mask/.test(seen.shots[0].needs?.[0] ?? '') && /^a taxi driver/.test(seen.shots[1].needs?.[0] ?? '') && seen.shots[2].needs?.length === 0, `O roteiro da conversa: ${JSON.stringify(seen.shots)}`)
  fail((await plan(false)).shots.every((/** @type {any} */ s) => !s.needs), 'No Studio a pergunta é feita no storyboard.')
  fail(JSON.stringify(seen.thing) === JSON.stringify(CHEST), `O objeto que volta: ${JSON.stringify(seen.thing)}`)
  answers('I do not know')
  const lost = await plan(true)
  fail(lost.shots.length === 3 && lost.shots.every((/** @type {any} */ s) => !s.needs), 'Sem resposta, o roteiro tinha de vir sem a lista.')
  answers(senses)

  const said = await board()
  // O pedido do desenho leva o objeto só no plano em que ele aparece.
  const drawn = await js(`window.api.history().then(l => l.filter(e => e.director === 'laudo').map(e => [e.shot, e.prompt]))`)
  fail(drawn.some((/** @type {any} */ [i, p]) => i === 1 && p.includes(TAXI.look)) && !drawn.some((/** @type {any} */ [i, p]) => i !== 1 && p.includes(TAXI.look)), `O objeto nos desenhos: ${JSON.stringify(drawn).slice(0, 900)}`)
  const doc = async () => js(`window.api.films().then(l => l.find(f => f.id === 'laudo'))`)
  await waitFor('filme gravado', `window.api.films().then(l => !!l.find(f => f.id === 'laudo')?.frames[2])`, 10)
  const d = await doc()
  fail(/cada um tem um aviso: 2\./.test(said) && /não foram conferidos: 3\./.test(said), `O Cue não disse o que olhar: ${said}`)
  fail(!d.odd[0] && /driver/.test(d.odd[1] ?? '') && !d.odd[2] && d.unseen.join() === d.frames[2], `Laudo guardado: ${JSON.stringify([d.odd, d.unseen, d.frames])}`)
  fail(d.takes.find((/** @type {any[]} */ g) => g.some(t => t.file === d.frames[1])).length === 4, 'O plano reprovado não foi tentado 4 vezes.')
  await app.shot('230-laudo-conversa')

  // O storyboard toca no ritmo do filme, sem pedir nada: 12 s, um quadro por plano, pausa e volta de onde parou.
  await js(`(() => { window.__seen = []; const t0 = performance.now(); window.__watch = setInterval(() => { const n = document.querySelector('.board-film em')?.textContent ?? ''; if (window.__seen.at(-1)?.n !== n) window.__seen.push({ n, t: (performance.now() - t0) / 1000 }) }, 20) })()`)
  await click('.board-play')
  await sleep(1500)
  await app.shot('238-storyboard-tocando')
  await waitFor('o storyboard inteiro', `window.__seen.length > 3 && window.__seen.at(-1).n === ''`, 15).catch(async e => { throw new Error(`${e.message} ${JSON.stringify(await js('window.__seen'))}`) })
  const beat = (await js('(clearInterval(window.__watch), window.__seen)')).filter((/** @type {any} */ x, /** @type {number} */ i) => i || x.n)
  fail(beat.map((/** @type {any} */ x) => x.n).join() === '1,2,3,' && Math.abs(beat[3].t - beat[0].t - 12) < 0.15 && [1, 2].every(k => Math.abs(beat[k].t - beat[k - 1].t - 4) < 0.15), `O ritmo do storyboard: ${JSON.stringify(beat)}`)
  await click('.board-play')
  await sleep(1500) // o relógio corta para baixo: com 1 s cravado, às vezes ainda marcava 0:00
  await click('.board-play')
  await waitFor('parado', `!document.querySelector('.board-film').dataset.playing && /^0:01 /.test(document.querySelector('.board-clock').textContent)`, 3)
  fail(await js(`document.querySelector('.board-film em')?.textContent === '1' && !!document.querySelector('.board-film img')`), 'Pausado, o quadro da vez fica na tela')
  await js(`document.querySelector('.board-strip button').click()`)
  await waitFor('clicar num plano volta ao começo', `!document.querySelector('.board-film em') && document.querySelector('.board-clock').textContent === '0:12'`, 3)
  await js(`document.querySelector('.board-view button').click()`)

  // O preço diz o que está sendo pago com aviso, e desistir não pede nada.
  await waitFor('modelos pagos na tela', `!!document.querySelector('.agent-film-crew .studio-chip')`, 15)
  await click('[data-go=board]')
  await waitFor('pergunta do preço', `!!document.querySelector('.confirm-box[open]')`, 15)
  const price = String(await js(`document.querySelector('.confirm-box[open]').innerText`))
  const line = (/** @type {number} */ n) => price.split('\n').find(l => l.startsWith(`Plano ${n}`)) ?? ''
  fail(line(1) && !/Confira|conferido/.test(line(1)) && /Confira este plano: .*driver/.test(line(2)) && /não foi conferido/.test(line(3)), `A pergunta do preço: ${price}`)
  await app.shot('231-laudo-preco')
  await click('.confirm-box[open] .btn:not(.primary)')
  await waitFor('de volta ao storyboard', `!document.querySelector('.confirm-box[open]') && ${LAST}.dataset.state === 'ready'`, 15)
  fail(asked === 0, 'Desistir do preço mandou um pedido.')

  // Na mesa, o plano 3 diz que ninguém o conferiu, e aprovar tira o aviso.
  await click('[data-studio-open]')
  await waitFor('mesa', `document.querySelectorAll('.desk-shots > li').length === 3`, 15)
  await js(`document.querySelectorAll('.desk-shots > li')[2].querySelector('button').click()`)
  await waitFor('aviso na mesa', `/não foi conferido/.test(document.querySelector('.desk-panel').innerText)`, 5)
  await app.shot('232-laudo-mesa')
  await js(`[...document.querySelectorAll('.desk-panel button')].find(b => /Aprovar/.test(b.innerText || b.ariaLabel || '')).click()`)
  await waitFor('aviso fora depois de aprovar', `!/não foi conferido/.test(document.querySelector('.desk-panel').innerText)`, 5)

  // Sem perguntas: o plano sem motorista segura a filmagem, e o motivo dito é esse; a mão a mais, que está em todos, só avisa. O sim da
  // pessoa passa por cima.
  const alone = async () => {
    app.close()
    await sleep(3000)
    start()
    app = await launch()
    await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
    await setLang('pt-BR')
    await agent()
    await waitFor('modelos pagos na tela', '!!document.querySelector("[data-go=cast]")', 15)
    await click('[data-go=cast]')
  }
  auto = true
  answers(senses, 'no', true)
  await alone()
  await waitFor('parado no storyboard', `${LAST}.dataset.state === 'ready' && !!document.querySelector('[data-go=board]')`, 120)
  const halted = String(await js(`${LAST}.innerText`))
  fail(/Parei antes de filmar\. Estes planos têm um defeito grave: 2\./.test(halted) && /cada um tem um aviso: 1, 3\./.test(halted), `O Cue parou dizendo: ${halted}`)
  await waitFor('o motivo gravado', `window.api.films().then(l => { const o = l.find(f => f.id === 'laudo').odd; return /driver.*mão/.test(o[1] ?? '') && /mão/.test(o[0] ?? '') && !/driver/.test(o[0]) })`, 10)
  await sleep(1500)
  fail(await js(`${LAST}.dataset.state === 'ready' && !document.querySelector('.confirm-box[open]')`), 'O Cue não ficou parado.')
  await app.shot('247-parou-no-defeito')
  await click('[data-go=board]')
  await waitFor('o sim da pessoa filma', `!!document.querySelector('.confirm-box[open]')`, 15)
  answers(senses, 'yes', true)
  await alone()
  await waitFor('sem defeito grave, segue até filmar', `!!document.querySelector('.confirm-box[open]')`, 120)
  await click('.confirm-box[open] .btn:not(.primary)')
  await waitFor('de volta ao storyboard', `!document.querySelector('.confirm-box[open]') && ${LAST}.dataset.state === 'ready'`, 15)
  fail(asked === 0, 'Saiu um pedido pago sem o sim.')
  auto = false
  answers(senses)

  // Sem modelo que vê: nenhum plano passa por conferido.
  app.close()
  await sleep(3000)
  start()
  see(false)
  app = await launch()
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  await setLang('pt-BR')
  const blind = await board()
  fail(/não foram conferidos: 1, 2, 3\./.test(blind), `Sem modelo que vê, o Cue disse: ${blind}`)
  await app.shot('233-laudo-sem-modelo')

  // O roteiro, antes de qualquer imagem: o que cada plano precisa mostrar, na conversa, no quadro e na mesa, que também o tira.
  app.close()
  await sleep(3000)
  start({ shots: seen.shots.map((/** @type {any} */ s) => ({ ...s, cast: ['c1'], place: 'p1' })), stage: 'script', thing: seen.thing })
  app = await launch()
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  await setLang('pt-BR')
  await agent()
  await waitFor('a lista no quadro', `/Precisa aparecer: Ana com máscara de mergulho/.test(document.querySelector('.board')?.innerText ?? '') && /Precisa aparecer: alguém dirigindo/.test(document.querySelector('.board').innerText)`, 15)
  await sleep(1500)
  await app.shot('235-roteiro-precisa')
  await click('[data-studio-open]')
  await waitFor('mesa', `document.querySelectorAll('.desk-shots > li').length === 3`, 15)
  await js(`document.querySelectorAll('.desk-shots > li')[1].querySelector('button').click()`)
  await waitFor('a lista na mesa', `/alguém dirigindo/.test(document.querySelector('.desk-needs')?.innerText ?? '')`, 5)
  await app.shot('236-mesa-precisa')
  await js(`[...document.querySelectorAll('.desk-needs')].find(p => /equipamento/.test(p.innerText)).querySelector('button').click()`)
  await waitFor('só o item errado fora', `document.querySelectorAll('.desk-needs').length === 1 && /alguém dirigindo/.test(document.querySelector('.desk-needs').innerText)`, 5)
  await waitFor('gravado', `window.api.films().then(l => l.find(f => f.id === 'laudo').plan.shots[1].needs?.length === 1)`, 10)
  // O objeto que volta: só nos planos em que está à vista, com o texto que se muda e que fica gravado.
  const shot = (/** @type {number} */ i) => js(`document.querySelectorAll('.desk-shots > li')[${i}].querySelector('button').click()`)
  await shot(2)
  await waitFor('sem o baú neste plano', `!!document.querySelector('.desk-page textarea') && !document.querySelector('.desk-thing')`, 5)
  await shot(0)
  await waitFor('o baú na mesa', `/Igual em todos os planos: chest/.test(document.querySelector('.desk-thing')?.innerText ?? '') && document.querySelector('#desk-thing').value === ${JSON.stringify(CHEST.look)}`, 5)
  await js(`document.querySelector('.desk-thing').scrollIntoView({ block: 'center' })`)
  await app.shot('245-mesa-objeto')
  await js(`(() => { const t = document.querySelector('#desk-thing'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'a blue metal chest with a brass lock'); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await waitFor('o baú gravado', `window.api.films().then(l => l.find(f => f.id === 'laudo').plan.thing?.look === 'a blue metal chest with a brass lock')`, 10)
  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await js(`document.querySelector('[data-studio]').click()`)
    await waitFor('mesa ou projeto', `!!document.querySelector('.desk-page, .studio-project')`, 15)
    if (!(await js(`!!document.querySelector('.desk-page')`))) await js(`document.querySelector('.studio-project').click()`)
    await waitFor('planos', `document.querySelectorAll('.desk-shots > li').length === 3`, 15)
    await js(`document.querySelectorAll('.desk-shots > li')[0].querySelector('button').click()`)
    await waitFor('a lista', `!!document.querySelector('.desk-needs')`, 5)
    await js(`document.querySelector('.desk-needs').scrollIntoView({ block: 'center' })`)
    await js(SETTLE)
    const hits = await js(SCAN)
    fail(!hits.length, `${lang}: ${hits.join(' | ')}`)
    await app.shot(`237-precisa-${lang}`)
    await js(`document.querySelector('.desk-thing').scrollIntoView({ block: 'center' })`)
    await js(SETTLE)
    const over = await js(SCAN)
    fail(!over.length, `${lang}, objeto: ${over.join(' | ')}`)
    await app.shot(`246-objeto-${lang}`)
  }
  await click('.desk-thing .btn')
  await waitFor('sem o objeto', `!document.querySelector('.desk-thing') && window.api.films().then(l => l.find(f => f.id === 'laudo').plan.thing === null)`, 10)
  app.close()
  await sleep(3000)

  // O filme inteiro em palavras: diz o que sai, espera o sim, e volta ao elenco com o visual novo. Um dos vídeos foi pago.
  start({ stage: 'done' })
  const whole = path.join(data, 'films', 'laudo.json')
  const clips = ['c0.mp4', 'c1.mp4', 'c2.mp4', 'filme.mp4', 'antes.mp4']
  for (const c of clips) copyFileSync('src/renderer/assets/cue/' + readdirSync('src/renderer/assets/cue').find(f => /\.(webm|mp4)$/.test(f)), path.join(data, 'output', c))
  writeFileSync(historyFile, JSON.stringify([...clips.map((file, i) => ({ file, kind: 'video', prompt: 'x', seed: 1, steps: 0, cfg: 0, width: 720, height: 1280, duration: 4, model: 'm', seconds: 1, at: 2 + i, ...(i === 0 || i === 4 ? { tool: 'cloud' } : {}) })), ...JSON.parse(readFileSync(historyFile, 'utf8')).filter((/** @type {any} */ e) => !clips.includes(e.file))]))
  const cut = JSON.parse(readFileSync(whole, 'utf8'))
  cut.plan.shots[1] = { ...cut.plan.shots[1], take: 3, versions: [{ n: 1, shot: cut.plan.shots[1], frame: 'q1.png', clip: 'antes.mp4', odd: null }, { n: 2, shot: cut.plan.shots[1], frame: 'q1.png', clip: null, odd: null }] }
  for (const q of ['q1.png', 'q2.png']) copyFileSync(path.join(data, 'output', pic), path.join(data, 'output', q))
  // Um pedido pago que se perdeu: o filme só fica sabendo se alguém perguntar, e sem isso a mudança ficaria presa.
  writeFileSync(whole, JSON.stringify({ ...cut, frames: [pic, 'q1.png', 'q2.png'], clips: clips.slice(0, 3), film: 'filme.mp4', orders: [null, null, 'perdido'] }))
  see(true)
  app = await launch()
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  await setLang('pt-BR')
  await agent()
  // Num filme pronto, sem nenhuma pergunta aberta: o pedido pago que acabou destrava a conversa sem passar pela mesa.
  await waitFor('o pedido pago acertado na conversa', `window.api.films().then(l => !l.find(f => f.id === 'laudo').orders?.some(o => o))`, 15)
  const say = async (/** @type {string} */ words) => {
    await js(`(() => { const t = document.querySelector('.agent-composer textarea'); t.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(words)}); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    // Até o app saber qual modelo responde, o botão fica apagado e o Enter não manda nada.
    await waitFor('dá para mandar', `document.querySelector('.agent-composer .agent-send:not(.agent-halt)')?.disabled === false`, 30)
    await app.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    await app.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  }
  const lastText = async () => String(await js(`${LAST}.innerText`))
  await say('deixa o filme inteiro mais curto')
  await waitFor('o que não é do visual', `${LAST}.dataset.state === 'done' && /No filme inteiro posso mudar/.test(${LAST}.innerText)`, 30)
  await say('deixa todos os planos mais escuros')
  await waitFor('a pergunta', `!!document.querySelector('[data-go=all]')`, 30)
  const question = await lastText()
  fail(/bem mais escuro/.test(question) && /quadros 3, vídeos 4/.test(question) && /Vídeos pagos entre eles: 2/.test(question) && /continuam no Histórico/.test(question), `A pergunta do filme inteiro: ${question}`)
  // O modelo pôs uma luz que ninguém pediu e não disse: quem conta é o app.
  const told = await js(`document.querySelector('[data-changes]')?.innerText ?? ''`)
  fail(/Visual · Luz: Persiana.* · Lugar: /.test(told), `O que muda, por extenso: ${told}`)
  fail((await doc()).clips.join() === clips.slice(0, 3).join(), 'O filme mudou antes do sim.')
  await sleep(600)
  await app.shot('241-filme-inteiro-pergunta')
  // Um plano que não existe, sem responder: a pergunta não vai escondida na mensagem nova.
  await say('plano 9 mais de perto')
  await waitFor('plano que não existe', `${LAST}.dataset.state === 'done' && /tem 3 planos/.test(${LAST}.innerText) && !document.querySelector('[data-go=all]')`, 15)
  await sleep(1500)
  const saved = readFileSync(path.join(data, 'frames-agent.json'), 'utf8').split('tem 3 planos')
  fail(saved.length === 2 && /near-black/.test(saved[0]) && !/near-black/.test(saved[1]), 'A mudança sem resposta foi para a mensagem nova.')
  await say('deixa todos os planos mais escuros')
  await waitFor('a pergunta depois do plano 9', `!!document.querySelector('[data-go=all]')`, 30)
  await click('[data-keep]')
  await waitFor('como estava', `${LAST}.dataset.state === 'done' && /fica como está/.test(${LAST}.innerText) && !document.querySelector('[data-go=all]')`, 10)
  fail((await doc()).film === 'filme.mp4', 'O não mudou o filme.')
  // Com a pergunta aberta, a pessoa volta a uma versão sem vídeo: o não oferece continuar, em vez de dizer que o filme está pronto.
  await say('deixa todos os planos mais escuros')
  await waitFor('a pergunta com a versão', `!!document.querySelector('[data-go=all]')`, 30)
  await click('[data-piece=shot1]')
  await click('.board [aria-label="Versão de antes"]')
  await waitFor('a versão sem vídeo', `window.api.films().then(l => !l.find(f => f.id === 'laudo').clips[1])`, 10)
  await click('[data-keep]')
  await waitFor('falta filmar', `${LAST}.dataset.state === 'stopped' && /ainda falta filmar um plano/.test(${LAST}.innerText) && !!document.querySelector('[data-go=again]')`, 10)
  await say('deixa todos os planos mais escuros')
  await waitFor('a pergunta de novo', `!!document.querySelector('[data-go=all]')`, 30)
  // A pergunta sobrevive a recarregar a janela, nos 8 idiomas.
  await sleep(1500)
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await js(`[...document.querySelectorAll('.nav-item')][1].click()`)
    await waitFor('a pergunta guardada', `!!document.querySelector('[data-go=all]')`, 15)
    await js(SETTLE)
    const hits = await js(SCAN)
    fail(!hits.length, `${lang}: ${hits.join(' | ')}`)
    await app.shot(`242-filme-inteiro-${lang}`)
  }
  await setLang('pt-BR')
  await agent()
  await click('[data-go=all]')
  await waitFor('de volta ao elenco', `${LAST}.dataset.state === 'ready' && !!document.querySelector('[data-go=cast]')`, 60)
  await waitFor('o visual novo gravado', `window.api.films().then(l => { const f = l.find(f => f.id === 'laudo'); return f.plan.look.startsWith('near-black') && /at night/.test(f.plan.places[0].look) && !!f.sheets.c1 && !!f.sheets.p1 })`, 10)
  const dark = await doc()
  fail(dark.sheets.c1 !== pic && dark.sheets.p1 !== pic && !dark.film && [...dark.frames, ...dark.clips].every((/** @type {any} */ x) => !x), `Depois do sim: ${JSON.stringify([dark.sheets, dark.frames, dark.clips, dark.film])}`)
  await sleep(600)
  await app.shot('243-filme-inteiro-elenco')
  app.close()
  await sleep(3000)

  // Duas mudanças no papel, a janela recarregada e o roteiro de novo: o pedido ao modelo leva as duas.
  start({ shots: film('x').plan.shots, stage: 'script' })
  app = await launch()
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  await setLang('pt-BR')
  await agent()
  await say('deixa todos os planos mais escuros')
  await waitFor('no papel, sem perguntar', `${LAST}.dataset.state === 'ready' && /bem mais escuro/.test(${LAST}.innerText) && !document.querySelector('[data-go=all]')`, 30)
  await say('no plano 2 ela entra na chuva')
  await waitFor('o plano 2 mudado', `${LAST}.dataset.state === 'ready' && /Agora chove/.test(${LAST}.innerText)`, 30)
  await sleep(1500)
  await setLang('pt-BR')
  await agent()
  await js(`[...document.querySelectorAll('.agent-turn button')].findLast(b => /Mudar o roteiro/.test(b.innerText)).click()`)
  await say('muda o final')
  await waitFor('o roteiro novo com as mudanças de antes', `window.api.films().then(l => l.find(f => f.id === 'laudo').plan.title === 'Lembrou')`, 60).catch(async e => { throw new Error(`${e.message}: ${await lastText()}`) })
  await sleep(1500)
  const kept = JSON.parse(readFileSync(path.join(data, 'frames-agent.json'), 'utf8')).chats[0].turns.at(-1).film.asked
  fail(JSON.stringify(kept) === JSON.stringify(['deixa todos os planos mais escuros', 'o plano 2: no plano 2 ela entra na chuva', 'muda o final']), `O que ficou guardado: ${JSON.stringify(kept)}`)
  await app.shot('244-roteiro-lembra')
  app.close()
  await sleep(3000)
  start()
  const again = path.join(data, 'films', 'laudo.json')
  writeFileSync(again, JSON.stringify({ ...JSON.parse(readFileSync(again, 'utf8')), frames: [pic, pic, pic], odd: [null, 'x', null], unseen: [pic] }))
  app = await launch()
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)

  // A mesma fala, nos 8 idiomas.
  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await js(`document.querySelector('[data-studio]').click()`)
    await waitFor('mesa ou projeto', `!!document.querySelector('.desk-page, .studio-project')`, 15)
    if (!(await js(`!!document.querySelector('.desk-page')`))) await js(`document.querySelector('.studio-project').click()`)
    await waitFor('planos', `document.querySelectorAll('.desk-shots > li').length === 3`, 15)
    await js(`document.querySelectorAll('.desk-shots > li')[1].querySelector('button').click()`)
    await waitFor('aviso', `!!document.querySelector('.desk-panel .director-odd')`, 5)
    await js(`document.querySelector('.desk-panel .director-odd').scrollIntoView({ block: 'center' })`)
    await js(SETTLE)
    const hits = await js(SCAN)
    fail(!hits.length, `${lang}: ${hits.join(' | ')}`)
    await app.shot(`234-laudo-${lang}`)
  }
  await setLang('pt-BR')
  console.log('verify:gate: ok')
} catch (err) {
  await app?.shot('239-laudo-falha').catch(() => {})
  throw err
} finally {
  app?.close()
  server.closeAllConnections()
  server.close()
  await sleep(2500)
  forget()
  clean()
}

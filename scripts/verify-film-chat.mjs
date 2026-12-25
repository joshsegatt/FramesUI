// Prova de um filme pela conversa com o Cue no app real, numa pasta à parte (<FRAMES_HOME>-film-chat, apagada no fim), com um OpenRouter
// de mentira neste PC (FRAMES_TEST_CLOUD): nada é gasto e nada sai para a internet.
// 1. pedido que só parece filme ("cartaz de um filme") vira plano comum;
// 2. a receita Filme: pergunta com opções, resposta clicada e escrita, roteiro; nada é gerado antes do primeiro sim;
// 3. mudar o roteiro em palavras: o mesmo filme, outra história, sem tocar em mais nada;
// 4. elenco: parar no meio, continuar só com o que falta, refazer uma folha só; fechar o app na parada e voltar a ela;
// 5. storyboard, sem nenhum vídeo antes do sim;
// 6. modelo pago: preço antes, cancelar não pede nada, clique duplo paga uma vez, vídeos no lugar e filme montado;
// 7. o mesmo filme na mesa do Studio; apagado lá, a conversa diz;
// 8. "Rodar sem perguntar": da frase ao filme na placa, sem modelo pago, com o tempo de cada etapa (pule com --no-local);
// 9. os 8 idiomas na janela mínima, sem nada cortado.
// Uso: npm run verify:film-chat [-- --no-local]. Precisa do Klein, de um modelo de texto do Agente e do modelo de vídeo do Cinema.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const local = !process.argv.includes('--no-local')
const KEY = 'sk-or-v1-0123456789abcdef0123456789abcdef'
const real = framesHome()
const home = `${real}-film-chat`
const kind = engineKind(process.env, real)
const { data, engine: engineLink } = enginePaths(home, kind)
const models = path.join(data, 'models')
const historyFile = path.join(data, 'frames-history.json')
const outDir = path.resolve('.verify', 'film-chat')
const secrets = ['cloud-key.bin', 'cloud-jobs.json', 'cloud-doubt.json'].map(f => path.join(path.resolve('.verify', 'perfil'), f))
const clean = () => {
  // Só os atalhos: o motor e os modelos de verdade ficam.
  for (const link of [engineLink, `${engineLink}.old`, models]) if (lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(link)
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
  for (const f of secrets) rmSync(f, { force: true })
}
clean()
mkdirSync(outDir, { recursive: true })
for (const d of ['output', 'input']) mkdirSync(path.join(data, d), { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
symlinkSync(path.join(enginePaths(real, kind).data, 'models'), models, 'junction')
writeFileSync(historyFile, '[]')
const history = () => JSON.parse(readFileSync(historyFile, 'utf8'))
const paidFile = path.join(home, 'pago.mp4')
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=24:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=220:sample_rate=44100:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', paidFile])
const seconds = (/** @type {string} */ f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }))

const lists = JSON.parse(readFileSync('test/fixtures/cloud-models.json', 'utf8'))
const muse = { id: 'meta/muse-video-2', name: 'Meta: Muse Video 2', description: 'x', architecture: { input_modalities: ['text', 'image', 'video', 'audio'], output_modalities: ['video'] }, required_input_modalities: ['text'], supported_frame_images: [], supported_aspect_ratios: ['16:9', '9:16'], supported_resolutions: ['720p'], supported_durations: Array.from({ length: 27 }, (_, i) => i + 4), generate_audio: true, pricing_skus: { video_input_seconds: '0.08', video_output_seconds_720p: '0.08' } }
lists.videos.data.unshift(muse)
const s = { /** @type {any[]} */ videos: [], done: false, code: '' }
const server = createServer(async (req, res) => {
  let text = ''
  for await (const c of req) text += c
  const url = new URL(req.url ?? '/', 'http://x')
  const at = url.pathname
  /** @param {number} status @param {any} body */
  const send = (status, body) => (res.writeHead(status, { 'content-type': 'application/json' }), res.end(JSON.stringify(body)))
  if (at === '/auth') {
    const back = new URL(/** @type {string} */ (url.searchParams.get('callback_url')))
    back.hostname = '127.0.0.1'
    back.searchParams.set('state', /** @type {string} */ (url.searchParams.get('state')))
    back.searchParams.set('code', 'codigo')
    s.code = /** @type {string} */ (url.searchParams.get('code_challenge'))
    res.writeHead(302, { location: back.href })
    return res.end()
  }
  if (at === '/api/v1/auth/keys') return s.code === createHash('sha256').update(JSON.parse(text).code_verifier).digest('base64url') ? send(200, { key: KEY }) : send(403, { error: { code: 403, message: 'no' } })
  if (at === '/api/v1/images/models') return send(200, lists.images)
  if (at === '/api/v1/videos/models') return send(200, lists.videos)
  if (at.endsWith('/endpoints')) return send(200, { endpoints: [] })
  if (req.headers.authorization !== `Bearer ${KEY}`) return send(401, { error: { code: 401, message: 'no' } })
  if (at === '/api/v1/key') return send(200, { data: { limit: 10, limit_remaining: 9, usage_monthly: 1 } })
  if (at === '/api/v1/videos') {
    s.videos.push(JSON.parse(text))
    const id = `v${s.videos.length}`
    return send(202, { id, polling_url: `${base}/api/v1/videos/${id}`, status: 'pending' })
  }
  const id = at.split('/')[4]
  if (at.endsWith('/content')) return res.end(readFileSync(paidFile))
  if (/^v\d+$/.test(id ?? '')) return send(200, s.done ? { status: 'completed', unsigned_urls: [`${base}/api/v1/videos/${id}/content`], usage: { cost: 0.32 } } : { status: 'in_progress', progress: 40 })
  send(404, { error: { code: 404, message: 'nada' } })
})
await new Promise(r => server.listen(0, '127.0.0.1', () => r(null)))
const base = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind, FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados'), FRAMES_TEST_CLOUD: base })

/** @type {any} */
let app
const js = (/** @type {string} */ code) => app.js(code)
const waitFor = (/** @type {string} */ what, /** @type {string} */ code, /** @type {number} */ sec) => app.waitFor(what, code, sec)
const click = (/** @type {string} */ sel) => js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].pop(); if (!e) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Desligado: ' + ${JSON.stringify(sel)}); e.click() })()`)
const nav = (/** @type {string} */ icon) => js(`(() => { const b = document.querySelector('.nav-item:has([data-icon=${icon}])'); if (!b) throw new Error('Lateral sem ${icon}'); b.click() })()`)
const write = (/** @type {string} */ text) =>
  js(`(() => { const t = document.querySelector('.agent-composer textarea'); t.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(text)}); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
const key = async (/** @type {string} */ k, code = 13, modifiers = 0) => {
  const base = { key: k, code: k, windowsVirtualKeyCode: code, modifiers }
  await app.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
  await app.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
  await sleep(150)
}
const say = async (/** @type {string} */ text) => {
  await write(text)
  await sleep(120)
  await key('Enter')
}
const toAgent = async () => {
  await js(`(() => { const b = [...document.querySelectorAll('.nav-item')].find(b => ['Agente', 'Agent'].includes(b.textContent.trim())); if (!b) throw new Error('Lateral sem o Agente'); b.click() })()`)
  await waitFor('página do agente', `!!document.querySelector('.page.agent .agent-composer') && !!document.querySelector('.agent-brain')`, 60)
}
/** A última mensagem do Cue: o estado dela e a etapa do filme. */
const LAST = `[...document.querySelectorAll('.agent-turn')].pop()`
const at = (/** @type {string} */ state, /** @type {string} */ stage) => `${LAST}?.dataset.state === '${state}' && ${LAST}?.querySelector('.agent-film')?.dataset.stage === '${stage}'`
const errorNow = () => js(`${LAST}?.querySelector('.agent-error')?.innerText ?? ''`)
/** Espera uma parada; um erro na mensagem falha na hora, com o texto dele. */
const until = async (/** @type {string} */ what, /** @type {string} */ state, /** @type {string} */ stage, /** @type {number} */ sec) => {
  const end = Date.now() + sec * 1000
  while (Date.now() < end) {
    if (await js(at(state, stage))) return
    const err = await errorNow()
    if (err && state !== 'error') throw new Error(`${what}: ${err}`)
    await sleep(400)
  }
  await app.shot('falha')
  throw new Error(`Não aconteceu em ${sec}s: ${what}`)
}
const films = () => js('window.api.films()')
const film = async () => (await films())[0]
/** O filme montado, já no disco: a tela grava meio segundo depois de ficar pronto, e lido antes disso ele vinha sem o arquivo. */
const finished = async (/** @type {string} */ not = '') => {
  for (const end = Date.now() + 8000; ; await sleep(250)) {
    const d = (await films()).find((/** @type {any} */ f) => f.id !== not)
    if (d?.film) return d
    if (Date.now() > end) throw new Error('O filme montado não foi gravado no disco.')
  }
}
const setLang = async (/** @type {string} */ lang) => {
  await js(`window.api.setLang(${JSON.stringify(lang)})`)
  await js('location.reload()')
  await sleep(1500)
  await waitFor(`${lang}: app de volta`, `!!document.querySelector('.foot .ready') && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
}
const open = async () => {
  app = await launch()
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
}
const setAuto = (/** @type {boolean} */ on) => js(`(() => { const r = document.querySelector('input[name=agent-run][value=${on ? 'auto' : 'review'}]'); if (!r) throw new Error('Sumiu o modo de rodar'); r.click() })()`)

try {
  await open()
  await setLang('pt-BR')
  // O quadro ao lado tem a prova dele (verify:board): aqui é o filme na coluna da conversa.
  await js(`localStorage.setItem('frames-agent-board', '0')`)
  await toAgent()

  // 1. Parece filme e não é.
  await say('cartaz de um filme de terror com uma casa na colina')
  await waitFor('plano comum', `${LAST}?.dataset.state === 'ready' && !!${LAST}.querySelector('.agent-plan')`, 180)
  fail(!(await js(`!!document.querySelector('.agent-film')`)), 'Um cartaz virou filme.')
  fail((await films()).length === 0, 'Um cartaz deixou um filme no Studio.')
  await click('.agent-new')
  await waitFor('conversa nova', `!document.querySelector('.agent-turn')`, 10)

  // 2. A receita, as perguntas e o roteiro.
  await click('.agent-recipe')
  fail(await js(`document.querySelector('.agent-recipe').getAttribute('aria-pressed') === 'true'`), 'A receita Filme não ficou escolhida.')
  await app.shot('240-filme-receita')
  await say('uma avó rouba um banco e foge de bicicleta pela cidade, 10 segundos')
  await waitFor('pergunta ou roteiro', `${LAST}?.dataset.state === 'ready'`, 180)
  fail(!(await js(`document.querySelector('.agent-recipe').getAttribute('aria-pressed') === 'true'`)), 'A receita deveria valer para um pedido só.')
  let asked = 0
  while (await js(at('ready', 'ask'))) {
    const options = await js(`${LAST}.querySelectorAll('.agent-film-options button').length`)
    fail(options >= 3, `Pergunta com ${options} opções.`)
    if (!asked) {
      await app.shot('241-filme-pergunta')
      await click('.agent-film-options button:first-child')
    } else await say('um clima de comédia, com perseguição atrapalhada')
    asked++
    await waitFor('próxima', `${LAST}?.dataset.state === 'thinking' || ${LAST}.querySelectorAll('.agent-film-answers > div').length === ${asked}`, 10)
    await waitFor('pergunta seguinte ou roteiro', `${LAST}?.dataset.state === 'ready'`, 240)
  }
  console.log(`perguntas: ${asked}`)
  await until('roteiro', 'ready', 'script', 5)
  let d = await film()
  fail(d.plan.shots.length >= 2 && d.format === '9:16' && d.seconds === 10, `Filme inesperado: ${JSON.stringify({ n: d.plan.shots.length, f: d.format, s: d.seconds })}`)
  fail(history().length === 0, 'Algo foi gerado antes do sim da pessoa.')
  fail(await js(`${LAST}.querySelectorAll('.agent-person').length === 0 && document.querySelectorAll('.agent-person').length === 1`), 'A resposta de uma pergunta virou outro pedido.')
  await app.shot('242-filme-roteiro')

  // 3. Mudar o roteiro em palavras.
  await click('[data-change-script]')
  await waitFor('aviso de mudança', `!!document.querySelector('.agent-composer .agent-editing')`, 5)
  await key('Escape', 27)
  fail(!(await js(`!!document.querySelector('.agent-composer .agent-editing')`)), 'Esc deveria largar a mudança.')
  await click('[data-change-script]')
  await say('troca a bicicleta por um cavalo branco')
  await until('escrevendo de novo', 'thinking', 'script', 10)
  await until('roteiro novo', 'ready', 'script', 240)
  const second = await film()
  fail(second.id === d.id && (await films()).length === 1, 'Mudar o roteiro criou outro filme.')
  fail(/horse/i.test(JSON.stringify(second.plan)), `O cavalo não entrou: ${second.plan.shots.map((/** @type {any} */ x) => x.action).join(' | ')}`)
  fail(history().length === 0, 'Mudar o roteiro gerou alguma coisa.')
  d = second

  // 4. Elenco: parar, continuar, refazer uma folha, fechar o app na parada.
  const members = [...d.plan.cast, ...d.plan.places]
  await js(`(() => { const b = [...document.querySelectorAll('[data-go=script]')].pop(); b.click(); b.click() })()`) // clique duplo: uma rodada só
  await until('desenhando', 'running', 'cast', 5)
  await waitFor('primeira folha', `${LAST}.querySelectorAll('.agent-film-cast li[data-ready]').length >= 1`, 180)
  await click('.agent-film .agent-actions .btn')
  await until('parado', 'stopped', 'cast', 60)
  const kept = (await film()).sheets
  fail(Object.keys(kept).length >= 1 && !(await errorNow()), `Parar deveria guardar o que saiu, sem erro: ${await errorNow()}`)
  await sleep(1500)
  const count = history().length
  await sleep(4000)
  fail(history().length === count, 'Parado, e mesmo assim continuou gerando.')
  await click('[data-go=again]')
  await until('elenco pronto', 'ready', 'cast', 400)
  d = await film()
  fail(members.every(m => d.sheets[m.id]) && Object.entries(kept).every(([id, f]) => d.sheets[id] === f), 'Continuar deveria fazer só o que faltava.')
  fail(history().every((/** @type {any} */ e) => e.director === d.id), 'Entrou no Histórico algo que não é do filme.')
  await app.shot('243-filme-elenco')
  await click('.agent-film-cast li:first-child .agent-film-redo')
  await until('refazendo', 'running', 'cast', 5)
  await until('folha refeita', 'ready', 'cast', 200)
  const redone = (await film()).sheets
  fail(redone[members[0].id] !== d.sheets[members[0].id] && members.slice(1).every(m => redone[m.id] === d.sheets[m.id]), 'Refazer deveria trocar uma folha só.')
  await sleep(1500) // a conversa é gravada com uma folga
  app.close()
  await sleep(4000)
  await open()
  await toAgent()
  await until('de volta à parada', 'ready', 'cast', 20)
  await waitFor('folhas de volta', `${LAST}.querySelectorAll('.agent-film-cast img').length === ${members.length}`, 20)

  // 5. Storyboard, com Ctrl+Enter.
  await js(`document.activeElement?.blur()`)
  await key('Enter', 13, 2)
  await until('desenhando o storyboard', 'running', 'board', 5)
  await until('storyboard pronto', 'ready', 'board', 900)
  d = await film()
  fail(d.plan.shots.every((/** @type {any} */ _, /** @type {number} */ i) => d.frames[i] || d.plan.shots[i - 1]?.after === 'continue'), 'Falta quadro no storyboard.')
  fail(!history().some((/** @type {any} */ e) => e.kind === 'video'), 'Um vídeo foi feito antes do sim.')
  await js(`${LAST}.querySelector('.agent-film-board').scrollIntoView({ block: 'center' })`)
  await sleep(500)
  await app.shot('244-filme-storyboard')

  // 5b. O visual trocado no Studio durante a parada tira as folhas e os quadros: aprovar aqui refaz o elenco e o storyboard, em vez de
  // tentar filmar sem quadro nenhum e ficar na mesma parada (achado na revisão do PR 108).
  const painted = d
  await click('[data-studio-open]')
  await waitFor('mesa para trocar o visual', `document.querySelectorAll('.desk-shots > li').length === ${d.plan.shots.length}`, 15)
  await js(`document.querySelector('.desk-total').click()`)
  await js(`[...document.querySelectorAll('.desk-panel .studio-chip')].find(b => /Visual/.test(b.innerText)).click()`)
  await waitFor('visuais', `document.querySelectorAll('.studio-picker[open] .studio-tile').length > 2`, 5)
  await js(`[...document.querySelectorAll('.studio-picker[open] .studio-tile')].find(b => /Noir/.test(b.innerText)).click()`)
  await waitFor('pergunta da troca', `!!document.querySelector('.studio-picker-confirm')`, 5)
  await js(`[...document.querySelectorAll('.studio-picker-confirm .btn')].find(b => /Trocar o visual/.test(b.innerText)).click()`)
  await sleep(1500) // a tela grava meio segundo depois
  d = await film()
  fail(d.plan.look !== painted.plan.look && !Object.keys(d.sheets).length && d.frames.every((/** @type {any} */ x) => !x), 'O visual novo deveria ter tirado as folhas e os quadros.')
  await toAgent()
  await until('a parada do storyboard continua', 'ready', 'board', 15)
  await click('[data-go=board]')
  await until('de volta ao elenco', 'running', 'cast', 10)
  await until('elenco no visual novo', 'ready', 'cast', 400)
  await click('[data-go=cast]')
  await until('storyboard no visual novo', 'ready', 'board', 900)
  d = await film()
  fail(members.every(m => d.sheets[m.id]) && d.plan.shots.every((/** @type {any} */ _, /** @type {number} */ i) => d.frames[i] || d.plan.shots[i - 1]?.after === 'continue'), 'Depois do visual novo, falta folha ou quadro.')
  fail(!history().some((/** @type {any} */ e) => e.kind === 'video'), 'Um vídeo foi feito sem o storyboard aprovado.')
  console.log('visual trocado no Studio: a conversa refez o elenco e o storyboard')

  // 6. Quem filma: sem conta, só este computador; com ela, o preço antes.
  await click('.agent-film-crew .studio-chip')
  await waitFor('quem filma', `!!document.querySelector('.studio-crew[open]')`, 5)
  fail((await js(`document.querySelectorAll('.studio-crew[open] li').length`)) === 1, 'Sem conta, só este computador deveria aparecer.')
  await js(`[...document.querySelectorAll('.studio-crew[open] .btn')].at(-1).click()`)
  await waitFor('página dos pagos', `!!document.querySelector('.page.cloud [data-cloud-connect]')`, 10)
  await click('[data-cloud-connect]')
  await waitFor('conta ligada', `document.querySelector('.page.cloud').dataset.cloud === 'on'`, 20)
  await toAgent()
  await waitFor('quem filma de novo', `!!document.querySelector('.agent-film-crew .studio-chip')`, 10)
  await sleep(800)
  await click('.agent-film-crew .studio-chip')
  await waitFor('modelos com preço', `document.querySelectorAll('.studio-crew[open] li').length > 2`, 15)
  await sleep(400)
  await app.shot('245-filme-quem-filma')
  await click(`.studio-crew[open] [data-crew="${muse.id}"]`)
  await sleep(700)
  d = await film()
  fail(d.plan.shots.every((/** @type {any} */ x) => x.by === muse.id) && d.frames.some(Boolean), 'A escolha de quem filma não chegou a todos os planos, ou levou os quadros.')
  await click('[data-go=board]')
  await waitFor('pergunta do preço', `!!document.querySelector('.confirm-box[open]')`, 15)
  const price = await js(`document.querySelector('.confirm-box[open]').innerText`)
  const direct = d.plan.shots.filter((/** @type {any} */ _, /** @type {number} */ i) => !(i && d.plan.shots[i - 1].after === 'continue'))
  const total = direct.reduce((/** @type {number} */ n, /** @type {any} */ x) => n + Math.max(4, x.seconds) * 0.08, 0)
  fail(/Muse Video 2/.test(price) && price.includes(total.toFixed(2).replace('.', ',')), `O preço deveria ser ${total.toFixed(2)}: ${price}`)
  await app.shot('246-filme-preco')
  await js(`document.querySelectorAll('.confirm-box[open] .btn')[0].click()`)
  await until('de volta ao storyboard', 'ready', 'board', 15)
  fail(s.videos.length === 0, 'Cancelar o preço pediu vídeo mesmo assim.')
  await js(`(() => { const b = [...document.querySelectorAll('[data-go=board]')].pop(); b.click(); b.click() })()`)
  await waitFor('pergunta de novo', `!!document.querySelector('.confirm-box[open]')`, 15)
  await js(`(() => { const b = document.querySelector('.confirm-box[open] .btn.primary'); b.click(); b.click() })()`)
  await waitFor('esperando os pagos', `/pagos/.test(${LAST}.querySelector('.agent-status')?.innerText ?? '')`, 120)
  await sleep(1500)
  fail(s.videos.length === direct.length, `Foram ${s.videos.length} pedidos pagos, e não ${direct.length}.`)
  await app.shot('247-filme-esperando')
  // O plano que continua de um pago só pode ser pedido depois que ele chega, com outra pergunta.
  s.done = true
  const until6 = Date.now() + 400_000
  while (!(await js(at('done', 'done')))) {
    const err = await errorNow()
    if (err) throw new Error(`filme pago: ${err}`)
    if (await js(`!!document.querySelector('.confirm-box[open]')`)) await js(`document.querySelector('.confirm-box[open] .btn.primary').click()`)
    if (Date.now() > until6) throw new Error('O filme pago não ficou pronto.')
    await sleep(700)
  }
  d = await finished()
  const paid = history().filter((/** @type {any} */ e) => e.tool === 'cloud')
  fail(s.videos.length === d.plan.shots.length && paid.length === d.plan.shots.length, `Pedidos ${s.videos.length}, no Histórico ${paid.length}, planos ${d.plan.shots.length}.`)
  fail(new Set(d.clips).size === d.plan.shots.length && existsSync(path.join(data, 'output', d.film)), 'Cada plano deveria ter o vídeo dele, e o filme estar no disco.')
  const long = seconds(path.join(data, 'output', d.film))
  fail(Math.abs(long - 4 * d.plan.shots.length) < 1, `O filme montado tem ${long} s.`)
  await waitFor('filme na conversa', `!!${LAST}.querySelector('.agent-film-final')`, 10)
  await sleep(800)
  await app.shot('248-filme-pronto')

  // 7. A mesma coisa na mesa; apagado lá, a conversa diz.
  await click('[data-studio-open]')
  await waitFor('mesa', `document.querySelectorAll('.desk-shots > li').length === ${d.plan.shots.length} && document.querySelector('.desk-title h1').textContent === ${JSON.stringify(d.plan.title)}`, 15)
  await app.shot('249-filme-na-mesa')
  const plain = d.id

  // 8. Da frase ao filme, na placa, sem perguntar.
  if (local) {
    await toAgent()
    await click('.agent-new')
    await setAuto(true)
    const t0 = Date.now()
    await say('faz um filme de um mergulhador que encontra um piano no fundo do mar, 10 segundos')
    /** @type {Record<string, number>} */
    const marks = {}
    for (;;) {
      const now = await js(`({ state: ${LAST}?.dataset.state, stage: ${LAST}?.querySelector('.agent-film')?.dataset.stage, error: ${LAST}?.querySelector('.agent-error')?.innerText ?? '' })`)
      if (now.error) throw new Error(`filme na placa: ${now.error}`)
      if (now.stage && !(now.stage in marks)) marks[now.stage] = Math.round((Date.now() - t0) / 1000)
      if (now.state === 'done') break
      fail(!(await js(`!!document.querySelector('.confirm-box[open]')`)), 'Rodando na placa, apareceu uma pergunta de preço.')
      if (Date.now() - t0 > 2_400_000) throw new Error('O filme na placa passou de 40 minutos.')
      await sleep(1000)
    }
    const mine = await finished(plain)
    fail(mine && mine.clips.every(Boolean) && mine.plan.shots.every((/** @type {any} */ x) => !x.by), 'O filme da placa não ficou inteiro.')
    fail(s.videos.length === d.plan.shots.length, 'O modo sem perguntar gastou num modelo pago.')
    const file = path.join(data, 'output', mine.film)
    copyFileSync(file, path.join(outDir, 'filme-placa.mp4'))
    writeFileSync(path.join(outDir, 'filme-placa.json'), JSON.stringify({ marks, seconds: seconds(file), doc: mine }, null, 2))
    for (const [i, c] of mine.clips.entries()) copyFileSync(path.join(data, 'output', c), path.join(outDir, `plano-${i + 1}.mp4`))
    console.log(`filme na placa: ${Math.round((Date.now() - t0) / 1000)} s, ${mine.plan.shots.length} planos, ${seconds(file).toFixed(1)} s de filme; começo de cada etapa: ${JSON.stringify(marks)}; avisos: ${JSON.stringify(mine.odd)}`)
    await waitFor('filme da placa na conversa', `!!${LAST}.querySelector('.agent-film-final')`, 10)
    await sleep(600)
    await app.shot('250-filme-placa')
    await setAuto(false)
  }

  // 9. Os idiomas, na janela mínima, com o cartão aberto na parada do storyboard.
  await js(`(async () => { const f = (await window.api.films()).find(x => x.id === ${JSON.stringify(plain)}); await window.api.filmSave({ doc: { ...f, clips: f.clips.map(() => null), film: undefined, plan: { ...f.plan, shots: f.plan.shots.map(({ by, ...x }) => x) } } }) })()`)
  const chats = await js('window.api.agentChats()')
  for (const info of chats.chats) {
    const chat = await js(`window.api.agentChat({ id: ${JSON.stringify(info.id)} })`)
    const has = chat.turns.some((/** @type {any} */ t) => t.film?.id === plain)
    if (!has) await js(`window.api.agentChatDelete({ id: ${JSON.stringify(info.id)} })`)
    else await js(`window.api.agentChatSave({ id: ${JSON.stringify(info.id)}, title: 'x', memory: [], turns: ${JSON.stringify(chat.turns.map((/** @type {any} */ t) => (t.film ? { ...t, state: 'ready', film: { ...t.film, stage: 'board' } } : t)))} })`)
  }
  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 1120, height: 700, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await js(`document.querySelectorAll('.nav-item')[1]?.click()`)
    await waitFor(`${lang}: cartão`, `!!document.querySelector('.page.agent .agent-film-board img')`, 20)
    await sleep(400)
    const cut = await js(`(() => {
      const bad = []
      for (const e of document.querySelectorAll('.page.agent .btn, .page.agent .agent-ctl, .page.agent .agent-web, .page.agent .studio-chip, .agent-film-script summary, .agent-film-redo')) {
        const r = e.getBoundingClientRect()
        if (!r.width) continue
        if (e.scrollWidth > e.clientWidth + 1) bad.push('cortado: ' + e.innerText)
        if (r.right > innerWidth || r.left < 0) bad.push('fora da janela: ' + e.innerText)
      }
      const row = document.querySelector('.agent-composer .composer-row')
      if (row.scrollWidth > row.clientWidth + 1) bad.push('a linha da caixa não cabe')
      for (const e of row.querySelectorAll('button')) if (e.getBoundingClientRect().height > 48) bad.push('duas linhas: ' + e.innerText)
      if (document.documentElement.scrollWidth > innerWidth) bad.push('a página rola de lado')
      return bad
    })()`)
    fail(!cut.length, `${lang}: ${cut.join('; ')}`)
    if (lang === 'de' || lang === 'ja') await app.shot(`251-filme-${lang}`)
  }
  await app.cdp('Emulation.clearDeviceMetricsOverride')

  // Apagado no Studio, a conversa diz.
  await setLang('pt-BR')
  await js(`window.api.filmDelete({ id: ${JSON.stringify(plain)} })`)
  await js('location.reload()')
  await sleep(1500)
  await waitFor('app de volta', `!!document.querySelector('.foot .ready')`, 60)
  await toAgent()
  await waitFor('aviso de filme apagado', `/apagado/.test(document.querySelector('.agent-film .agent-note')?.innerText ?? '')`, 15)
  fail(!(await js(`!!document.querySelector('.agent-film [data-go]')`)), 'Filme apagado ainda oferece continuar.')
  console.log('verify:film-chat: ok')
} finally {
  app?.close()
  server.close()
  await sleep(4000)
  clean()
}

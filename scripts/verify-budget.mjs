// Prova do custo do filme e do teto de gasto no app real, sem placa e sem gastar: motor de mentira (fake-home.mjs) e OpenRouter de mentira
// neste PC. Confere: o painel com o que falta, o teto que barra antes da pergunta e no processo principal, dois pedidos seguidos, o que
// está a caminho, o custo real no lugar do aceito, a falha que não conta, o pedido recusado, reabrir, e os 8 idiomas na janela mínima.
// E o filme e o carrossel que o disco recusa: o aviso, a nova tentativa e a versão que fica.
// Uso: npm run verify:budget.
import { chmodSync, copyFileSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'
import { fakeHome } from './fake-home.mjs'
import { SCAN, SETTLE } from './overlap.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const KEY = 'sk-or-v1-0123456789abcdef0123456789abcdef'
const WAN = 'alibaba/wan-3.0' // US$ 0,10 por segundo em 720p: 0,40 por plano de 4 s
const profile = path.resolve('.verify', 'perfil')
const forget = () => ['cloud-key.bin', 'cloud-jobs.json', 'cloud-doubt.json', 'film-costs.json'].forEach(f => rmSync(path.join(profile, f), { force: true }))
forget()
const { home, data, clean } = fakeHome()
mkdirSync(path.join(data, 'films'), { recursive: true })
const media = (/** @type {string} */ dir, /** @type {RegExp} */ re, /** @type {string} */ name) => {
  const file = `${name}${path.extname(readdirSync(dir).filter(f => re.test(f)).sort()[0])}`
  copyFileSync(path.join(dir, readdirSync(dir).filter(f => re.test(f)).sort()[0]), path.join(data, 'output', file))
  return file
}
const pic = media('src/renderer/assets/styles', /\.jpg$/, 'custo')
const paid = path.join(data, 'output', media('src/renderer/assets/studio', /^camera-.*\.mp4$/, 'pago'))
const historyFile = path.join(data, 'frames-history.json')
writeFileSync(historyFile, JSON.stringify([...JSON.parse(readFileSync(historyFile, 'utf8')), { file: pic, prompt: 'x', seed: 1, steps: 8, cfg: 1, width: 720, height: 1280, model: 'm', seconds: 1, at: 1 }]))
const shot_ = (/** @type {string} */ action) => ({ seconds: 4, size: 'medium', camera: 'static', place: 'p1', cast: ['c1'], action, beat: action, after: 'cut', line: null, by: WAN })
writeFileSync(path.join(data, 'films', 'custo.json'), JSON.stringify({
  id: 'custo', idea: 'x', format: '9:16', seconds: 12, seed: 7, at: Date.now(),
  plan: { title: 'Custo', logline: 'Three shots.', genre: 'drama', look: 'soft light', cast: [{ id: 'c1', name: 'Ana', look: 'a woman', photo: 'frames_pessoa_1766900000000_a1b2c3.jpg' }], places: [{ id: 'p1', name: 'Kitchen', look: 'a kitchen' }], shots: ['Ana opens the window and freezes', 'Ana runs to the door', 'Ana drops the glass'].map(shot_) },
  sheets: { c1: pic, p1: pic }, frames: [pic, pic, pic], odd: [null, null, null], clips: [null, null, null],
}))

const lists = JSON.parse(readFileSync('test/fixtures/cloud-models.json', 'utf8'))
const s = { asked: 0, refuse: false, drop: false, /** @type {Promise<void> | null} */ hold: null, /** @type {Set<unknown>} */ keys: new Set(), /** @type {Record<string, { status: string, cost?: number }>} */ jobs: {} }
const server = createServer(async (req, res) => {
  for await (const _ of req);
  const at = new URL(req.url ?? '/', 'http://x').pathname
  /** @param {number} status @param {any} body */
  const send = (status, body) => (res.writeHead(status, { 'content-type': 'application/json' }), res.end(JSON.stringify(body)))
  if (at === '/api/v1/images/models') return send(200, lists.images)
  if (at === '/api/v1/videos/models') return send(200, lists.videos)
  if (at === '/api/v1/key') return send(200, { data: { limit: 10, limit_remaining: 9, usage_monthly: 1 } })
  if (at === '/api/v1/videos') {
    s.asked++
    s.keys.add(req.headers['idempotency-key'])
    if (s.drop) return req.socket.destroy()
    if (s.hold) await s.hold
    if (s.refuse) return send(402, { error: { code: 402, message: 'no credits' } })
    s.jobs[`v${s.asked}`] = { status: 'in_progress' }
    return send(202, { id: `v${s.asked}`, polling_url: `${base}/api/v1/videos/v${s.asked}`, status: 'pending' })
  }
  const id = at.split('/')[4]
  if (at.endsWith('/content')) return res.end(readFileSync(paid))
  const job = s.jobs[id]
  if (!job) return send(404, { error: { code: 404, message: 'nada' } })
  send(200, { status: job.status, ...(job.status === 'completed' ? { unsigned_urls: [`${base}/api/v1/videos/${id}/content`] } : {}), ...(job.status === 'failed' ? { error: 'x' } : {}), ...(job.cost ? { usage: { cost: job.cost } } : {}) })
})
await new Promise(r => server.listen(0, '127.0.0.1', () => r(null)))
const base = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados'), FRAMES_TEST_CLOUD: base })

/** @type {any} */
let app
try {
  app = await launch()
  let { cdp, js, shot, waitFor } = app
  const ready = () => waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Desligado: ' + ${JSON.stringify(sel)}); e.click() })()`)
  const setLang = async (/** @type {string} */ lang) => {
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await waitFor('app de volta', `!!document.querySelector(".foot .ready") && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
  }
  const openFilm = async () => {
    await click('[data-studio]')
    await waitFor('mesa ou projeto', `!!document.querySelector('.desk-page, .studio-project')`, 15)
    if (!(await js(`!!document.querySelector('.desk-page')`))) await click('.studio-project')
    await waitFor('painel de custo', `!!document.querySelector('.film-budget input')`, 20)
  }
  const amount = (/** @type {string} */ k) => js(`document.querySelector('.film-budget [data-${k}]')?.innerText ?? ''`)
  const setCap = async (/** @type {string} */ v) => {
    await js(`(() => { const e = document.querySelector('.film-budget input'); e.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${JSON.stringify(v)}); e.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    await sleep(100)
    await js(`document.querySelector('.film-budget input').blur()`)
    const want = v === '' ? 'null' : v.replace(',', '.')
    await waitFor(`teto ${v}`, `window.api.filmCost('custo').then(c => c.cap === ${want})`, 5)
  }
  const asking = `!!document.querySelector('.confirm-box[open]')`
  const over = () => waitFor('aviso do teto', `!!document.querySelector('.error[role=alert]') && !(${asking})`, 10)
  const jpeg = `(async () => { const c = new OffscreenCanvas(64, 64); c.getContext('2d').fillRect(0, 0, 64, 64); return new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg' })).arrayBuffer()) })()`
  const direct = (/** @type {number} */ i) => js(`(async () => { const d = (await window.api.films()).find(f => f.id === 'custo'); return window.api.directorCloud({ film: 'custo', plan: d.plan, format: '9:16', shot: ${i}, order: 'direto' + ${i}, sheets: d.sheets, pictures: [await ${jpeg}], cost: 1 }).then(() => '', e => e.message) })()`)

  await ready()
  await js(`window.api.cloudKey(${JSON.stringify(KEY)})`)
  await setLang('pt-BR')
  await openFilm()
  await waitFor('o que falta filmar', `/1,20/.test(document.querySelector('.film-budget [data-next]')?.innerText ?? '')`, 15)
  fail(/0,00/.test(await amount('spent')) && !(await amount('waiting')), 'Filme novo deveria ter gasto zero.')

  // Entrar no campo e sair sem digitar não mexe no teto, mesmo que ele tenha mudado por baixo.
  await js(`window.api.filmCap('custo', 3)`)
  await js(`(() => { const e = document.querySelector('.film-budget input'); e.focus(); e.blur() })()`)
  await sleep(300)
  fail((await js(`window.api.filmCost('custo')`)).cap === 3, 'Passar pelo campo tirou o teto.')

  // Teto menor que os três planos: nem pergunta. Direto no processo principal, só cabem dois.
  await setCap('1')
  await click('.desk-next')
  await over()
  fail(/1,20/.test(await js(`document.querySelector('.error[role=alert]').innerText`)) && s.asked === 0, 'O teto não disse quanto custaria, ou um pedido saiu.')
  await js(`document.querySelector('.film-budget').scrollIntoView({ block: 'center' })`)
  await js(SETTLE)
  const hits = await js(SCAN)
  fail(!hits.length, `Aviso do teto: ${hits.join(' | ')}`)
  fail(await js(`(() => { const r = document.querySelector('.error[role=alert]').getBoundingClientRect(); return r.left >= document.querySelector('.desk-page').getBoundingClientRect().left - 1 && r.top >= 0 && r.bottom <= innerHeight })()`), 'O aviso do teto saiu da página ou da vista.')
  await shot('220-teto-barra')
  const both = await Promise.all([direct(0), direct(1), direct(2)])
  fail(s.asked === 2 && both.filter(e => e === '').length === 2 && both.some(e => /teto/.test(e)), `Três pedidos ao mesmo tempo com teto para dois: ${s.asked} saíram, ${JSON.stringify(both)}`)
  await waitFor('dois a caminho', `/0,80/.test(document.querySelector('.film-budget [data-waiting]')?.innerText ?? '')`, 10)

  // Um chega mais barato que o aceito, o outro falha sem o OpenRouter dizer se cobrou: conta pelo preço aceito.
  Object.assign(s.jobs.v1, { status: 'completed', cost: 0.25 })
  s.jobs.v2.status = 'failed'
  await waitFor('custo real', `/0,65/.test(document.querySelector('.film-budget [data-spent]')?.innerText ?? '') && !document.querySelector('.film-budget [data-waiting]')`, 60)

  // Pela tela, com o teto que cabe: 0,65 + 1,20.
  await setCap('1,85')
  await click('.desk-next')
  await waitFor('pergunta do preço', asking, 10)
  fail(/A foto de Ana fica neste computador\./.test(await js(`document.querySelector('.confirm-box[open]').innerText`)), 'A pergunta do preço não diz o que vai de quem veio de uma foto.')
  await js(SETTLE)
  const covered = await js(SCAN)
  fail(!covered.length, `Pergunta do preço: ${covered.join(' | ')}`)
  await shot('221-pergunta-com-foto')
  // Enquanto o OpenRouter não responde, a mesa não diz que dá para fechar.
  let answer = () => {}
  s.hold = new Promise(done => (answer = () => done()))
  await click('.confirm-box[open] .btn.primary')
  await waitFor('o plano sendo pedido', `!!document.querySelector('[data-order]')`, 30)
  await click('[data-order]')
  await waitFor('a mesa pede para não fechar', `/deixe o FramesUI aberto/.test(document.querySelector('.desk-order small')?.innerText ?? '')`, 15)
  s.hold = null
  answer()
  await waitFor('aceito: pode fechar', `/pode fechar/i.test(document.querySelector('.desk-order small')?.innerText ?? '')`, 15)
  await click('.desk-total') // o custo fica no painel do filme
  await waitFor('três a caminho', `/1,20/.test(document.querySelector('.film-budget [data-waiting]')?.innerText ?? '')`, 60)
  fail(s.asked === 5, `Foram ${s.asked} pedidos, e não 5.`)
  await js(`document.querySelector('.film-budget').scrollIntoView({ block: 'center' })`)
  await shot('221-a-caminho')

  // Fecha e reabre: o teto, o gasto e o que está a caminho voltam. O provedor não diz o preço: vale o aceito.
  app.close()
  await sleep(3000)
  app = await launch()
  ;({ cdp, js, shot, waitFor } = app)
  await ready()
  const back = await js(`window.api.filmCost('custo')`)
  fail(back.cap === 1.85 && Math.abs(back.waiting - 1.2) < 1e-9 && back.spent === 0.65, `Depois de reabrir: ${JSON.stringify(back)}`)
  for (const id of ['v3', 'v4', 'v5']) s.jobs[id].status = 'completed'
  await waitFor('tudo gasto', `window.api.filmCost('custo').then(c => c.waiting === 0 && Math.abs(c.spent - 1.85) < 1e-9)`, 60)

  // Teto que não serve é recusado, e o de antes fica.
  for (const v of ['undefined', '-1', '"5"']) fail((await js(`window.api.filmCap('custo', ${v}).then(() => '', e => e.message)`)) !== '', `O teto ${v} foi aceito.`)
  fail((await js(`window.api.filmCost('custo')`)).cap === 1.85, 'Um teto que não serve tirou o de antes.')

  // Recusado pelo OpenRouter: não conta. Sem teto, volta a passar.
  await js(`window.api.filmCap('custo', null)`)
  s.refuse = true
  fail((await direct(0)) !== '', 'O pedido recusado deveria dar erro.')
  fail(Math.abs((await js(`window.api.filmCost('custo')`)).spent - 1.85) < 1e-9, 'O pedido recusado entrou na conta.')

  // A internet cai no meio do pedido: ele pode ter sido cobrado, então conta. Tentar de novo o mesmo plano cabe no mesmo teto, com a mesma chave.
  s.refuse = false
  s.drop = true
  await js(`(async () => { const d = (await window.api.films()).find(f => f.id === 'custo'); await window.api.filmSave({ doc: { ...d, id: 'queda', plan: { ...d.plan, title: 'Queda', shots: d.plan.shots.map((x, i) => (i ? { ...x, by: undefined } : x)) }, clips: [null, ...d.frames.slice(1)], orders: undefined, film: undefined } }); await window.api.filmCap('queda', 0.4) })()`)
  await js('location.reload()')
  await sleep(1200)
  await ready()
  await js(`document.querySelector('[data-studio]').click()`)
  await waitFor('projetos', `[...document.querySelectorAll('.studio-project')].some(b => /Queda/.test(b.innerText))`, 15)
  await js(`[...document.querySelectorAll('.studio-project')].find(b => /Queda/.test(b.innerText)).click()`)
  await waitFor('teto do filme', `document.querySelector('.film-budget input')?.value === '0.4'`, 15)
  const film = async () => {
    await click('.desk-next')
    await waitFor('pergunta do preço', asking, 10)
    await click('.confirm-box[open] .btn.primary')
  }
  s.keys.clear()
  await film()
  await waitFor('pedido sem resposta na conta', `window.api.filmCost('queda').then(c => Math.abs(c.doubt - 0.4) < 1e-9)`, 20)
  await waitFor('botão de volta', `!document.querySelector('.desk-next').disabled`, 20)
  s.drop = false
  await film()
  await waitFor('o mesmo plano a caminho', `window.api.filmCost('queda').then(c => Math.abs(c.waiting - 0.4) < 1e-9 && c.spent === 0)`, 20)
  fail(s.keys.size === 1, 'O pedido repetido foi com outra chave, e poderia ser cobrado duas vezes.')
  await js(`window.api.filmDelete({ id: 'queda' })`)

  // A janela recarrega com o pedido no ar: o filme já sabia o número dele, então o vídeo pago chega ao plano e nada é pedido de novo.
  await js(`(async () => { const d = (await window.api.films()).find(f => f.id === 'custo'); await window.api.filmSave({ doc: { ...d, id: 'meio', plan: { ...d.plan, title: 'Meio', shots: d.plan.shots.map((x, i) => (i ? { ...x, by: undefined } : x)) }, clips: [null, ...d.frames.slice(1)], orders: undefined, lengths: undefined, film: undefined } }) })()`)
  const openMiddle = async () => {
    await js('location.reload()')
    await sleep(1200)
    await ready()
    await js(`document.querySelector('[data-studio]').click()`)
    await waitFor('projetos', `[...document.querySelectorAll('.studio-project')].some(b => /Meio/.test(b.innerText))`, 15)
    await js(`[...document.querySelectorAll('.studio-project')].find(b => /Meio/.test(b.innerText)).click()`)
    await waitFor('mesa do filme', `!!document.querySelector('.desk-next')`, 15)
  }
  const middle = `window.api.films().then(l => l.find(f => f.id === 'meio'))`
  await openMiddle()
  let go = () => {}
  s.hold = new Promise(r => (go = r))
  const before = s.asked
  await film()
  for (let i = 0; i < 100 && s.asked === before; i++) await sleep(100)
  fail(s.asked === before + 1, 'O pedido do plano não saiu.')
  await openMiddle()
  fail((await js(middle)).orders?.[0], 'Com a janela recarregada no meio do pedido, o filme esqueceu o plano que já foi pago.')
  go()
  s.hold = null
  s.jobs[`v${s.asked}`] = { status: 'in_progress' }
  await sleep(500)
  s.jobs[`v${s.asked}`].status = 'completed'
  await waitFor('o vídeo pago no plano dele', `${middle}.then(d => /^Frames_cloud_/.test(d.clips[0] ?? '') && !d.orders?.[0] && d.lengths?.[d.clips[0]] > 0)`, 60)
  fail(s.asked === before + 1, 'O plano foi pedido duas vezes.')
  await js(`window.api.filmDelete({ id: 'meio' })`)

  await cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await openFilm()
    await js(`document.querySelector('.film-budget').scrollIntoView({ block: 'center' })`)
    await js(SETTLE)
    const bad = await js(SCAN)
    fail(!bad.length, `${lang}: ${bad.join(' | ')}`)
    fail(await js(`(() => { const b = document.querySelector('.film-budget'); return b.scrollWidth <= b.clientWidth + 1 })()`), `${lang}: o painel de custo rola de lado.`)
    await shot(`222-custo-${lang}`)
  }
  // O disco recusa o filme: a pessoa é avisada, o app tenta de novo sozinho e leva a última mudança.
  await setLang('pt-BR')
  await openFilm()
  const films = path.join(data, 'films')
  renameSync(films, `${films}-longe`)
  writeFileSync(films, 'no lugar da pasta')
  await click('.desk-shots > li button')
  await waitFor('texto do plano', `!!document.querySelector('.desk-page textarea[maxlength="400"]')`, 10)
  const write = (/** @type {string} */ t) => js(`(() => { const e = document.querySelector('.desk-page textarea[maxlength="400"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(e, ${JSON.stringify(t)}); e.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await write('a first change')
  await waitFor('aviso de não salvo', `/ainda não foram salvas/.test(document.querySelector('.toast.alarm')?.innerText ?? '')`, 10)
  await shot('223-nao-salvou')
  await write('a second change')
  await sleep(700)
  rmSync(films)
  renameSync(`${films}-longe`, films)
  await waitFor('salvo sozinho', `!document.querySelector('.toast.alarm') && window.api.films().then(l => l.some(f => JSON.stringify(f.plan).includes('a second change')))`, 15)

  // O carrossel fechado e reaberto antes de chegar ao disco volta como estava na tela, e é essa versão que é salva.
  const carousel = path.join(data, 'carousels', 'preso.json')
  mkdirSync(path.dirname(carousel), { recursive: true })
  writeFileSync(carousel, JSON.stringify({ id: 'preso', title: 'Preso', brief: 'x', format: '4:5', caption: '', hashtags: [], seed: 1, handle: '', font: 'geist', look: 'old look', at: 1, slides: [1, 2].map(i => ({ id: `s${i}`, role: 'content', layout: 'text', headline: `T${i}`, scene: 'x', position: 'bottom-left' })) }))
  chmodSync(carousel, 0o444)
  const project = "[...document.querySelectorAll('.studio-project')].find(b => /preso/i.test(b.innerText))"
  const look = "document.querySelector('.carousel-page textarea[maxlength=\"400\"], main textarea[maxlength=\"400\"]')"
  await click('.nav-item:has([data-icon=carousel])')
  await waitFor('o carrossel na lista', `!!${project}`, 15)
  await js(`${project}.click()`)
  await waitFor('visual', `${look}?.value === 'old look'`, 10)
  await js(`(() => { const e = ${look}; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(e, 'new look'); e.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await waitFor('aviso no carrossel', `!!document.querySelector('.toast.alarm')`, 10)
  await js(`[...document.querySelectorAll('main button')].find(b => /Novo carrossel/.test(b.innerText) && b.offsetParent)?.click()`)
  await waitFor('de volta à lista', `!!${project}`, 15)
  await js(`${project}.click()`)
  await waitFor('a versão que não chegou ao disco', `${look}?.value === 'new look'`, 10)
  chmodSync(carousel, 0o644)
  await waitFor('carrossel salvo', `!document.querySelector('.toast.alarm')`, 15)
  fail(JSON.parse(readFileSync(carousel, 'utf8')).look === 'new look', 'A nova tentativa salvou a versão antiga do carrossel.')
  console.log('verify:budget: ok')
} catch (err) {
  await app?.shot('229-custo-falha').catch(() => {})
  throw err
} finally {
  app?.close()
  server.closeAllConnections()
  server.close()
  await sleep(2500)
  forget()
  clean()
}

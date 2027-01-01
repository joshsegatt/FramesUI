// Prova dos modelos pagos no app real, com um OpenRouter de mentira neste PC (FRAMES_TEST_CLOUD): nenhum centavo é gasto e nada sai para a
// internet. Numa pasta à parte (<FRAMES_HOME>-cloud, apagada no fim). Confere: recusar e ligar pelo navegador (PKCE conferido de verdade),
// a chave fora da tela, do log e do disco em claro, o preço antes do clique, clique duplo que cobra uma vez, foto sem os dados da câmera,
// recusas com o motivo e sem repetir o pedido, falha com a pessoa em outra página, vídeo que chega depois de o app fechar,
// a pergunta ao fechar com imagem paga a caminho, o aviso do Windows de vídeo pronto, desligar, e os 8 idiomas.
// Uso: npm run verify:cloud
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { imageSize } from '../src/engine/batch.mjs'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { connect, launch, sleep } from './cdp.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const INSPECT = 9334
/** Abre o app com o processo principal à mão: a pergunta do sistema ao fechar ganha a resposta "Manter aberto" e fica anotada. */
async function openApp() {
  const app = await launch([`--inspect=${INSPECT}`])
  try {
    const host = await connect((await (await fetch(`http://127.0.0.1:${INSPECT}/json`)).json())[0])
    await host.js(`(() => {
      const { dialog, BrowserWindow } = process.getBuiltinModule('module').createRequire(process.cwd() + '/x.js')('electron')
      globalThis.prova = { asked: [], win: BrowserWindow.getAllWindows()[0] }
      dialog.showMessageBoxSync = (_w, o) => (prova.asked.push(o.message), 0)
    })()`)
    return { ...app, host }
  } catch (err) {
    app.close()
    throw err
  }
}
const KEY = 'sk-or-v1-0123456789abcdef0123456789abcdef'
const real = framesHome()
const home = `${real}-cloud`
const kind = engineKind(process.env, real)
const { data, engine: engineLink } = enginePaths(home, kind)
const models = path.join(data, 'models')
const profile = path.resolve('.verify', 'perfil')
const secrets = ['cloud-key.bin', 'cloud-jobs.json'].map(f => path.join(profile, f))
const clean = () => {
  for (const link of [engineLink, models]) if (existsSync(link)) unlinkSync(link) // só os atalhos: motor e modelos de verdade ficam
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
  for (const f of secrets) rmSync(f, { force: true })
}
const mine = path.join(home, 'meus')
const library = path.join(home, 'resultados')
mkdirSync('.verify', { recursive: true })
clean()
for (const d of [path.join(data, 'output'), path.join(data, 'input'), mine]) mkdirSync(d, { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
symlinkSync(path.join(enginePaths(real, kind).data, 'models'), models, 'junction')
writeFileSync(path.join(data, 'frames-history.json'), '[]')

// O OpenRouter de mentira.
const lists = JSON.parse(readFileSync('test/fixtures/cloud-models.json', 'utf8'))
const jpg = readFileSync('src/renderer/assets/vitrine/chuva.jpg')
const mp4 = readFileSync('src/renderer/assets/vitrine/chuva.mp4')
const s = { /** @type {{ at: string, auth?: string, body: any }[]} */ asked: [], codes: new Map(), refuse: true, answer: 'ok', wait: 0, looks: 0, done: false, spent: 1.25 }
const server = createServer(async (req, res) => {
  let text = ''
  for await (const c of req) text += c
  const url = new URL(req.url ?? '/', 'http://x')
  const at = url.pathname
  /** @param {number} status @param {any} body */
  const out = (status, body) => (res.writeHead(status, { 'content-type': 'application/json' }), res.end(JSON.stringify(body)))
  s.asked.push({ at, auth: req.headers.authorization, body: text ? JSON.parse(text) : null })
  if (at === '/auth') {
    const back = new URL(/** @type {string} */ (url.searchParams.get('callback_url')))
    back.hostname = '127.0.0.1'
    back.searchParams.set('state', /** @type {string} */ (url.searchParams.get('state')))
    if (!s.refuse) {
      s.codes.set('codigo', url.searchParams.get('code_challenge'))
      back.searchParams.set('code', 'codigo')
    }
    res.writeHead(302, { location: back.href })
    return res.end()
  }
  if (at === '/api/v1/auth/keys') {
    const b = JSON.parse(text)
    return s.codes.get(b.code) === createHash('sha256').update(b.code_verifier).digest('base64url') ? out(200, { key: KEY }) : out(403, { error: { code: 403, message: 'no' } })
  }
  if (at === '/api/v1/images/models') return out(200, lists.images)
  if (at === '/api/v1/videos/models') return out(200, lists.videos)
  if (at.endsWith('/endpoints')) return out(200, { endpoints: [{ pricing: at.includes('flux') ? [{ billable: 'output_image', unit: 'image', cost_usd: 0.03, variant: 'high_1k' }] : [{ billable: 'output_image', unit: 'token', cost_usd: 0.00003 }] }] })
  if (req.headers.authorization !== `Bearer ${KEY}`) return out(401, { error: { code: 401, message: 'no' } })
  if (at === '/api/v1/key') return out(200, { data: { limit: 10, limit_remaining: 10 - s.spent, usage_monthly: s.spent } })
  if (at === '/api/v1/images') {
    await sleep(s.wait)
    if (s.answer === 'credito') return out(402, { error: { code: 402, message: 'Insufficient credits' } })
    if (s.answer === 'regras') return out(403, { error: { code: 403, message: 'flagged', metadata: { reasons: ['x'] } } })
    if (s.answer === 'lixo') return out(200, { data: [{ b64_json: Buffer.from('<html>').toString('base64') }], usage: { cost: 0.03 } })
    if (s.answer === 'queda') return req.socket.destroy()
    s.spent += 0.03
    return out(200, { data: [{ b64_json: jpg.toString('base64'), media_type: 'image/jpeg' }], usage: { cost: 0.03 } })
  }
  if (at === '/api/v1/videos') return await sleep(s.wait), out(202, { id: 'v1', polling_url: `${base}/api/v1/videos/v1`, status: 'pending' })
  if (at === '/api/v1/videos/v1') return s.looks++, out(200, s.done ? { status: 'completed', unsigned_urls: [`${base}/api/v1/videos/v1/content`], usage: { cost: 0.4 } } : { status: 'in_progress', progress: 40 })
  if (at === '/api/v1/videos/v1/content') return res.end(mp4)
  out(404, { error: { code: 404, message: 'nada' } })
})
await new Promise(r => server.listen(0, '127.0.0.1', () => r(null)))
const base = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`
const paid = () => s.asked.filter(a => a.at === '/api/v1/images')
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind, FRAMES_LANG: '', FRAMES_TEST_LIBRARY: library, FRAMES_TEST_CLOUD: base })

/** @type {any} */
let app
try {
  app = await openApp()
  let { cdp, js, shot, waitFor } = app
  const ready = () => waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 300)
  await ready()
  const setLang = async (/** @type {string} */ lang) => {
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await waitFor('app de volta', `!!document.querySelector(".foot .ready") && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
  }
  const nav = async (/** @type {string} */ icon) => {
    await js(`(() => { const b = document.querySelector('.nav-item:has([data-icon=${icon}])'); if (!b) throw new Error('Item da lateral sumiu: ${icon}'); b.click() })()`)
    await sleep(500)
  }
  const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Botão sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Botão desligado: ' + ${JSON.stringify(sel)}); e.click() })()`)
  const type = (/** @type {string} */ sel, /** @type {string} */ value) =>
    js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Campo sumiu: ' + ${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, ${JSON.stringify(value)}); e.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  const says = (/** @type {string} */ what, /** @type {string} */ sel, /** @type {RegExp} */ re, s = 20) => waitFor(what, `${re}.test(document.querySelector(${JSON.stringify(sel)})?.innerText ?? '')`, s)
  const alarm = async (/** @type {string} */ what, /** @type {RegExp} */ re) => {
    await says(what, '.toast.alarm', re)
    await click('.toast.alarm .btn')
    await waitFor('aviso fechado', `!document.querySelector('.toast.alarm')`, 5)
  }
  const pick = async (/** @type {string} */ name) => {
    await click('[data-cloud-model]')
    await waitFor('lista de modelos', `!!document.querySelector('.cloud-list li button')`, 10)
    await type('.cloud-list input', name)
    await sleep(300)
    const got = await js(`(() => { const b = document.querySelector('.cloud-list li button'); const t = b?.innerText; b?.click(); return t })()`)
    fail(got, `A busca não achou o modelo "${name}".`)
    await sleep(300)
    return got
  }
  const history = () => js('window.api.history()')

  await setLang('pt-BR')
  await nav('cloud')
  await says('página de ligar', '.cloud-start', /OpenRouter/)
  fail(!s.asked.length, `Sem conta ligada, o app já falou com a internet: ${s.asked.map(a => a.at)}`)
  await shot('160-pagos-ligar')
  // A página fica no centro da área de trabalho, como o Studio e o Carrossel: nada de começar no canto.
  for (const [width, height] of [[1120, 700], [1910, 1000], [2560, 1300]]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await sleep(400)
    const off = await js(`(() => { const w = document.querySelector('.work'), mid = w.getBoundingClientRect().left + w.clientWidth / 2; return ['.studio-hero h1', '.studio-composer'].map(s => { const r = document.querySelector('.page.cloud ' + s).getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - mid) }) })()`)
    fail(off.every((/** @type {number} */ o) => o < 2), `Fora do centro em ${width}x${height}: ${off}`)
  }
  await cdp('Emulation.clearDeviceMetricsOverride')
  await sleep(300)

  // Recusar no navegador; chave torta e chave que o serviço não aceita.
  await click('[data-cloud-connect]')
  await says('recusa no navegador', '.page.cloud [role=alert]', /não foi autorizada/)
  await click('.cloud-start summary')
  for (const [key, re] of /** @type {[string, RegExp][]} */ ([['sk-ant-api03-0123456789', /começa com sk-or-/], ['sk-or-v1-00000000000000000000', /não aceitou a chave/]])) {
    await type('[data-cloud-key]', key)
    await sleep(100)
    await click('.cloud-start form .btn')
    await says('chave recusada', '.page.cloud [role=alert]', re)
    fail((await js(`document.querySelector('[data-cloud-key]').value`)) === '', 'A chave ficou no campo.')
  }
  fail(!existsSync(secrets[0]), 'Uma chave recusada foi guardada.')
  s.refuse = false
  await click('[data-cloud-connect]')
  await waitFor('conta ligada', `document.querySelector('.page.cloud').dataset.cloud === 'on'`, 20)
  await says('gasto do mês', '[data-cloud-spent]', /1,25.*8,75/)
  fail(existsSync(secrets[0]) && !readFileSync(secrets[0]).includes(KEY) && !readFileSync(secrets[0]).includes(KEY.slice(9)), 'A chave não ficou cifrada no disco.')

  // Preço antes do clique: fechado quando a lista cobra por imagem, "pelo uso" quando cobra por token.
  await says('modelos', '[data-cloud-model]', /\w/)
  await pick('GPT')
  await says('preço pelo uso', '[data-cloud-price]', /Cobrado pelo uso/)
  await pick('Nano Banana')
  await says('preço aproximado', '[data-cloud-price]', /Cerca de.*0,03/)
  await pick('FLUX')
  await says('preço fechado', '[data-cloud-price]', /Até.*0,03/)
  await js(`(() => { const p = document.querySelector('[data-pick=Qualidade]'); p.value = 'low'; p.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  fail(await js(`document.querySelector('[data-cloud-go]').disabled`), 'Sem descrição, gerar deveria ficar desligado.')

  // Foto do PC com local gravado: sai sem ele, e menor.
  const secret = 'GPS-SEGREDO-38.7223'
  const exif = Buffer.concat([Buffer.from('Exif\0\0'), Buffer.from(secret)])
  const head = Buffer.from([0xff, 0xe1, 0, exif.length + 2])
  const photo = path.join(mine, 'foto da praia.jpg')
  writeFileSync(photo, Buffer.concat([jpg.subarray(0, 2), head, exif, jpg.subarray(2)]))
  const { root } = await cdp('DOM.getDocument', { depth: 0 })
  const { nodeIds } = await cdp('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '.page.cloud input[type=file]' })
  fail(nodeIds[0], 'O botão de adicionar foto sumiu.')
  await cdp('DOM.setFileInputFiles', { nodeId: nodeIds[0], files: [photo] })
  await waitFor('foto na tela', `!!document.querySelector('.cloud-photo img')?.naturalWidth`, 20)
  // Várias de uma vez: entram as que o FLUX aceita (10), a que não abre é avisada, e a que sobra também.
  const count = `document.querySelector('.cloud-photos output')?.textContent`
  fail((await js(count)) === '1/10', `Contador: ${await js(count)}`)
  const torn = path.join(mine, 'rasgada.jpg')
  writeFileSync(torn, 'isto não é uma foto')
  await cdp('DOM.setFileInputFiles', { nodeId: nodeIds[0], files: [torn, photo] })
  await waitFor('a boa entra', `${count} === '2/10'`, 20)
  await says('a que não abre', '.page.cloud [role=alert]', /PNG, JPG ou WEBP/)
  // Enquanto as fotos são preparadas, o pedido pago não sai sem elas.
  await type('[data-cloud-prompt]', 'um farol na tempestade')
  await sleep(200)
  fail(await js(`document.querySelector('[data-cloud-go]').disabled`), 'Sem a autorização de quem aparece, a foto não deveria sair do PC.')
  await click('[data-consent] input')
  await waitFor('pronto para gerar', `!document.querySelector('[data-cloud-go]').disabled`, 10)
  await js(`(() => { const b = document.querySelector('[data-cloud-go]'); window.provaPreso = false; new MutationObserver(() => { if (b.disabled) window.provaPreso = true }).observe(b, { attributes: true }) })()`)
  await cdp('DOM.setFileInputFiles', { nodeId: nodeIds[0], files: Array.from({ length: 12 }, () => photo) })
  await waitFor('cheio', `${count} === '10/10'`, 30)
  fail(!(await js(`document.querySelector('[data-consent] input').checked`)), 'Foto nova deveria pedir a autorização de novo.')
  await click('[data-consent] input')
  await says('as que sobram', '.page.cloud [role=alert]', /aceita até 10 fotos/)
  await waitFor('livre de novo', `!document.querySelector('[data-cloud-go]').disabled`, 10)
  fail(await js('window.provaPreso || 0'), 'Dava para gerar antes de as fotos ficarem prontas.')
  await sleep(200)
  await shot('161-pagos-pedido')
  s.wait = 1500
  await js(`(() => { const b = document.querySelector('[data-cloud-go]'); b.click(); b.click() })()`)
  await sleep(150)
  await js(`document.querySelector('[data-cloud-go]').disabled || 0`)
  await waitFor('pedido na tela', `!!document.querySelector('[data-cloud-job=image]')`, 10)
  await shot('162-pagos-fazendo')
  // Fechar agora perderia o que já foi cobrado: a pergunta sai, e "Manter aberto" mantém.
  await app.host.js('prova.win.close()')
  const asked = await app.host.js('prova.asked')
  fail(asked.length === 1 && /pagou/.test(asked[0]), `Fechar com imagem paga a caminho: ${JSON.stringify(asked)}`)
  await waitFor('imagem pronta', `!!document.querySelector('[data-cloud-made] img')?.naturalWidth`, 30)
  await sleep(500)
  fail(paid().length === 1, `Clique duplo pagou ${paid().length} vezes.`)
  const sent = paid()[0].body
  fail(sent.provider.data_collection === 'deny' && sent.prompt === 'um farol na tempestade' && sent.quality === 'low', `Pedido: ${JSON.stringify({ ...sent, input_references: 0 })}`)
  fail(sent.input_references.length === 10, `Fotos no pedido: ${sent.input_references.length}`)
  const bytes = Buffer.from(sent.input_references[0].image_url.url.split(',')[1], 'base64')
  const size = imageSize(bytes)
  fail(!bytes.includes('GPS-SEGREDO') && !bytes.includes('Exif') && size && Math.max(size.width, size.height) <= 2048, 'A foto saiu com os dados da câmera ou grande demais.')
  const [made] = await history()
  fail(made.tool === 'cloud' && made.cost === 0.03 && made.width > 0 && /flux/i.test(made.model) && made.prompt === 'um farol na tempestade', `Entrada: ${JSON.stringify(made)}`)
  fail(readdirSync(library, { recursive: true }).length > 0, 'Faltou a cópia na pasta de resultados.')
  await says('gasto novo', '[data-cloud-spent]', /1,28/)
  await shot('163-pagos-pronto')

  // Recusas: o motivo na tela, um pedido só, e nada no Histórico.
  s.wait = 0
  for (const [answer, re] of /** @type {[string, RegExp][]} */ ([['credito', /Falta crédito/], ['regras', /regras de conteúdo/], ['lixo', /sem uma imagem/], ['queda', /caiu antes da resposta/]])) {
    s.answer = answer
    const before = paid().length
    await click('[data-cloud-go]')
    await alarm(answer, re)
    // Mais que os 800 ms em que a tela ignora um segundo clique: a recusa daqui volta na hora.
    await sleep(1200)
    fail(paid().length === before + 1, `${answer}: o pedido foi repetido sozinho (${paid().length - before}).`)
  }
  fail((await history()).length === 1, 'Um pedido recusado entrou no Histórico.')
  // Falha com a pessoa em outra página, e parar de esperar.
  s.answer = 'credito'
  s.wait = 1500
  await click('[data-cloud-go]')
  await nav('history')
  await alarm('falha em outra página', /Falta crédito/)
  await nav('cloud')
  s.answer = 'ok'
  s.wait = 4000
  await waitFor('pedido de volta', `!document.querySelector('[data-cloud-go]').disabled`, 10)
  fail((await js(`document.querySelector('[data-cloud-prompt]').value`)) === 'um farol na tempestade', 'O pedido se perdeu ao trocar de página.')
  await click('[data-cloud-go]')
  await waitFor('pedido na tela', `!!document.querySelector('[data-cloud-job=image] .btn')`, 10)
  await click('[data-cloud-job=image] .btn')
  await waitFor('parou de esperar', `!document.querySelector('[data-cloud-job]')`, 10)
  await sleep(4500)
  fail((await history()).length === 1 && !(await js(`!!document.querySelector('.toast.alarm')`)), 'Parar de esperar deixou resultado ou aviso.')

  // Histórico: conta como imagem, e abre no palco.
  await nav('history')
  await waitFor('no Histórico', `document.querySelectorAll('.page.gallery .tiles button').length > 0`, 20)
  await shot('164-pagos-historico')
  await nav('cloud')
  await click('[data-cloud-made]')
  await waitFor('aberta no palco', `!document.querySelector('.page.cloud')`, 10)
  await sleep(800)
  await shot('165-pagos-palco')

  // Fazer de novo: o mesmo pedido no mesmo modelo, sem foto e sem pagar nada até o clique.
  const menu = async (/** @type {string} */ label) => {
    const got = await js(`(() => { const b = [...document.querySelectorAll('#result-more button')].find(b => b.innerText.trim() === ${JSON.stringify(label)}); b?.click(); return !!b })()`)
    fail(got, `O menu do resultado não tem "${label}".`)
    await waitFor('de volta à página', `!!document.querySelector('.page.cloud [data-cloud-prompt]')`, 10)
    await sleep(500)
  }
  const paidBefore = paid().length
  await menu('Fazer de novo')
  await says('o mesmo modelo', '[data-cloud-model]', /FLUX/)
  fail((await js(`document.querySelector('[data-cloud-prompt]').value`)) === 'um farol na tempestade' && !(await js(`document.querySelectorAll('.cloud-photo').length`)), 'Fazer de novo não trouxe o pedido, ou trouxe foto.')
  await says('as fotos que faltam', '[data-cloud-lost]', /Adicione de novo/)
  await shot('165-pagos-de-novo')
  // Um resultado daqui vai de referência, e só depois da autorização.
  await js(`(async () => {
    const pic = await createImageBitmap(await (await fetch(${JSON.stringify(`frames://output/${made.file}`)})).blob())
    const c = new OffscreenCanvas(pic.width, pic.height)
    c.getContext('2d').drawImage(pic, 0, 0)
    await window.api.agentPhoto({ name: 'foto.png', image: new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()) })
  })()`)
  await cdp('Page.reload')
  await ready()
  await nav('history')
  await waitFor('foto no Histórico', `document.querySelectorAll('.page.gallery .tiles button').length > 1`, 20)
  await js(`document.querySelector('.page.gallery .tiles button').click()`)
  await waitFor('foto no palco', `!!document.querySelector('#result-more')`, 10)
  await menu('Refazer num modelo pago')
  await waitFor('ela de referência', `document.querySelectorAll('.cloud-photo img').length === 1 && !document.querySelector('[data-consent] input').checked`, 10)
  await type('[data-cloud-prompt]', 'a mesma cena à noite')
  await sleep(200)
  fail(await js(`document.querySelector('[data-cloud-go]').disabled`), 'Dava para enviar a imagem sem a autorização.')
  fail(paid().length === paidBefore, 'Refazer pagou sem o clique em gerar.')
  await shot('165-pagos-refazer')

  // Um vídeo daqui vai com o primeiro quadro dele.
  const list = path.join(data, 'frames-history.json')
  const local = { ...JSON.parse(readFileSync(list, 'utf8'))[0], kind: 'video', file: 'daqui.mp4', prompt: 'chuva na janela', model: 'Wan 2.2', tool: undefined, sent: undefined, cost: undefined, createdAt: Date.now() }
  writeFileSync(path.join(data, 'output', local.file), mp4)
  writeFileSync(list, JSON.stringify([local, ...JSON.parse(readFileSync(list, 'utf8'))]))
  await cdp('Page.reload')
  await ready()
  await nav('history')
  await waitFor('vídeo no Histórico', `document.querySelectorAll('.page.gallery .tiles button').length > 2`, 20)
  await js(`document.querySelector('.page.gallery .tiles button').click()`)
  await waitFor('vídeo no palco', `!!document.querySelector('#result-more')`, 10)
  await menu('Refazer num modelo pago')
  await waitFor('o primeiro quadro', `document.querySelector('.cloud-photo img')?.naturalWidth > 0`, 10)
  const frame = await js(`(() => { const i = document.querySelector('.cloud-photo img'); const c = new OffscreenCanvas(1, 1); const x = c.getContext('2d'); x.drawImage(i, 0, 0, 1, 1); return { w: i.naturalWidth, h: i.naturalHeight, light: Math.max(...x.getImageData(0, 0, 1, 1).data.slice(0, 3)) } })()`)
  fail(frame.w > frame.h / 4 && frame.light > 8, `O quadro do vídeo chegou vazio: ${JSON.stringify(frame)}`)
  await shot('165-pagos-refazer-video')

  // Meus gastos, e o limite, que é o do OpenRouter.
  await says('meus gastos', '[data-cloud-spending]', /FLUX[^]*1 resultado[^]*0,03/)
  await js(`document.querySelector('[data-cloud-spending]').scrollIntoView()`)
  await sleep(300)
  await shot('165-pagos-gastos')
  await click('[data-cloud-spending] .btn')
  await sleep(300)
  const opened = s.asked.find(a => a.at === '/settings/keys')
  fail(opened && !opened.auth, 'O botão do limite não abriu a página do OpenRouter, ou levou a chave.')

  // Vídeo: pedido aceito, o app fecha, e ele chega na abertura seguinte.
  await nav('cloud')
  await click('[data-cloud-kind=video]')
  await sleep(300)
  await pick('Veo')
  await says('preço do vídeo', '[data-cloud-price]', /Cerca de/)
  // Primeiro e último quadro, cada um com o nome dele.
  {
    const { root } = await cdp('DOM.getDocument', { depth: 0 })
    const { nodeIds } = await cdp('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '.cloud-photos input[type=file]' })
    await cdp('DOM.setFileInputFiles', { nodeId: nodeIds[0], files: [photo] }) // o primeiro é a imagem que veio do Refazer
    await waitFor('os dois quadros', `[...document.querySelectorAll('.cloud-photo small')].map(e => e.innerText).join() === 'Primeiro quadro,Último quadro'`, 20)
    await shot('165-pagos-quadros')
    await click('[data-consent] input')
  }
  await type('[data-cloud-prompt]', 'ondas batendo no farol')
  await sleep(200)
  // Ainda sem a resposta do OpenRouter, o vídeo pode ser cobrado e não chegar: fechar pergunta, e a tela não diz que foi aceito.
  s.wait = 2500
  await click('[data-cloud-go]')
  await says('vídeo sendo pedido', '[data-cloud-job=video]', /deixe o FramesUI aberto/)
  await app.host.js('prova.win.close()')
  const sending = await app.host.js('prova.asked')
  fail(/vídeo pago ainda está sendo pedido/.test(sending.at(-1)), `Fechar com o vídeo pago sendo pedido: ${JSON.stringify(sending)}`)
  await says('vídeo aceito', '[data-cloud-job=video]', /Já aceito/)
  s.wait = 0
  await waitFor('andamento do vídeo', `/40/.test(document.querySelector('[data-cloud-job=video]')?.innerText ?? '')`, 20)
  const frames = s.asked.find(a => a.at === '/api/v1/videos')?.body.frame_images ?? []
  fail(frames.map((/** @type {any} */ f) => f.frame_type).join() === 'first_frame,last_frame', `Quadros no pedido: ${JSON.stringify(frames.map((/** @type {any} */ f) => f.frame_type))}`)
  await shot('166-pagos-video')
  fail(existsSync(secrets[1]) && !readFileSync(secrets[1]).includes(KEY), 'O vídeo pago não ficou anotado, ou foi com a chave.')
  // Vídeo aceito fica anotado: fechar pela janela não pergunta nada, e o app sai.
  await app.host.js('void setTimeout(() => prova.win.close(), 100)')
  await sleep(4000)
  fail(await fetch(`http://127.0.0.1:${INSPECT}/json`).then(() => false, () => true), 'Só com um vídeo a caminho, fechar a janela não fechou o app.')
  app.close()
  s.done = true
  app = await openApp()
  ;({ cdp, js, shot, waitFor } = app)
  await ready()
  await waitFor('vídeo depois de reabrir', `window.api.history().then(h => h.some(e => e.kind === 'video' && e.tool === 'cloud'))`, 40)
  const clip = (await history()).find((/** @type {any} */ e) => e.kind === 'video' && e.tool === 'cloud')
  fail(clip.cost === 0.4 && clip.prompt === 'ondas batendo no farol' && s.asked.filter(a => a.at === '/api/v1/videos').length === 1, `Vídeo: ${JSON.stringify(clip)}`)
  await waitFor('anotação apagada', `window.api.cloudState().then(c => !c.jobs.length)`, 10)
  fail(!existsSync(secrets[1]), 'O vídeo entregue continua anotado.')
  await nav('cloud')
  await waitFor('conta lembrada', `document.querySelector('.page.cloud')?.dataset.cloud === 'on' && document.querySelectorAll('[data-cloud-made]').length === 2`, 20)
  await sleep(800)
  await shot('167-pagos-reaberto')

  // Vídeo que chega com a janela minimizada: um aviso do Windows, um só.
  const told = () => readFileSync(path.join(data, 'logs', 'frames.log'), 'utf8').split('Windows notification shown.').length - 1
  const toldBefore = told()
  await app.host.js('prova.win.minimize()')
  await js(`window.api.cloudMake('aviso', { model: ${JSON.stringify(s.asked.find(a => a.at === '/api/v1/videos')?.body.model)}, prompt: 'gaivotas no farol', seconds: 8 })`)
  await waitFor('segundo vídeo', `window.api.history().then(h => h.filter(e => e.kind === 'video' && e.tool === 'cloud').length === 2)`, 40)
  await sleep(2500)
  fail(told() === toldBefore + 1, `O vídeo pronto com a janela minimizada deu ${told() - toldBefore} aviso(s) do Windows.`)
  await app.host.js('prova.win.restore(), prova.win.focus()')

  // Modelo sem preço na lista: depois do primeiro resultado, a tela diz quanto custou o da pessoa.
  await js(`window.api.cloudModels().then(l => window.api.cloudMake('ultimo', { model: l.find(m => /gpt-image/.test(m.id)).id, prompt: 'um farol' }))`)
  await cdp('Page.reload') // o pedido saiu por fora da tela
  await ready()
  await nav('cloud')
  await click('[data-cloud-kind=image]')
  await pick('GPT')
  await says('quanto custou o último', '[data-cloud-price]', /O seu último com ele custou.*0,03/)
  await shot('168-pagos-ultimo-custo')

  // Vídeo de referência: só no modelo que o recebe no pedido, sem o que o celular gravou, e no lugar do primeiro quadro.
  const phone = path.join(mine, 'celular.mp4')
  const gps = Buffer.concat([Buffer.from([0, 0, 0, 8 + 11]), Buffer.from('udtaGPS-SEGREDO', 'latin1')])
  writeFileSync(phone, Buffer.concat([mp4, gps]))
  const attach = async (/** @type {string} */ file) => {
    const { root } = await cdp('DOM.getDocument', { depth: 0 })
    const { nodeIds } = await cdp('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-cloud-clip] input[type=file]' })
    fail(nodeIds[0], 'O botão de adicionar vídeo sumiu.')
    await cdp('DOM.setFileInputFiles', { nodeId: nodeIds[0], files: [file] })
  }
  await nav('cloud')
  await click('[data-cloud-kind=video]')
  await sleep(300)
  await pick('Veo')
  fail(!(await js(`!!document.querySelector('[data-cloud-clip]')`)), 'O Veo não recebe vídeo.')
  await pick('Omni')
  await waitFor('campo do vídeo', `!!document.querySelector('[data-cloud-clip]')`, 5)
  await attach(torn)
  await says('o que não é vídeo', '.page.cloud [role=alert]', /vídeo MP4/)
  await attach(phone)
  await waitFor('vídeo na tela', `document.querySelector('[data-cloud-clip] video')?.videoWidth > 0`, 20)
  fail((await js(`document.querySelectorAll('.cloud-photos').length`)) === 1, 'O primeiro quadro continuou na tela junto com o vídeo.')
  await says('o que sai do PC', '.cloud-leaves', /este vídeo vão.*sem|este vídeo vão[^]*pode custar mais/)
  await type('[data-cloud-prompt]', 'o farol com o mesmo movimento de câmera')
  await click('[data-consent] input')
  await sleep(300)
  await shot('170-pagos-video-referencia')
  await click('[data-cloud-go]')
  await waitFor('vídeo com referência', `window.api.history().then(h => h.filter(e => e.kind === 'video').length === 3)`, 40)
  const order = s.asked.filter(a => a.at === '/api/v1/videos').at(-1)?.body
  const sentClip = Buffer.from(order.input_references[0].video_url.url.split(',')[1], 'base64')
  fail(order.task === 'generate' && !order.frame_images && order.provider.data_collection === 'deny' && sentClip.length === mp4.length + gps.length && !sentClip.includes('GPS-SEGREDO'), `O pedido com vídeo: ${JSON.stringify({ ...order, input_references: 0 })}`)

  // A chave não está em lugar nenhum que a pessoa mostre ou copie.
  const seen = await js(`(async () => document.documentElement.outerHTML + JSON.stringify([await window.api.cloudState(), await window.api.cloudAccount(), await window.api.history(), { ...localStorage }]))()`)
  fail(!seen.includes(KEY), 'A chave apareceu na tela ou na ponte.')
  for (const f of readdirSync(data, { recursive: true, withFileTypes: true })) {
    const file = path.join(f.parentPath, f.name)
    if (f.isFile() && !file.startsWith(models) && readFileSync(file).includes(KEY)) throw new Error(`A chave está em ${file}`)
  }
  fail(s.asked.every(a => !JSON.stringify([a.at, a.body]).includes(KEY)), 'A chave saiu no endereço ou no corpo de um pedido.')

  // Os 8 idiomas na janela mínima, com a conta e sem.
  const tight = async (/** @type {string} */ what) => {
    await sleep(300)
    const bad = await js(`(() => {
      const page = document.querySelector('.page.cloud'), edge = page.getBoundingClientRect().right
      return [...page.querySelectorAll('*')].filter(e => !e.closest('svg') && e.type !== 'file' && e.getBoundingClientRect().right > edge + 1).map(e => 'passou: ' + e.className + ' ' + e.innerText?.slice(0, 30))
        .concat([...document.querySelectorAll('.page.cloud .btn, .page.cloud .tabs button, .nav-label')].filter(e => (!e.matches('.studio-write') && e.getBoundingClientRect().height > (e.matches('[data-batch-pick]') ? 54 : 46)) || e.scrollWidth > e.clientWidth + 1).map(e => 'apertado: ' + e.innerText))
    })()`)
    fail(!bad.length, `${what}: ${bad.join(' | ')}`)
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1120, height: 700, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await nav('cloud')
    await waitFor('conta', `!!document.querySelector('[data-cloud-spent]') && !!document.querySelector('.cloud-knobs select')`, 20)
    await tight(`${lang}, ligada`)
    if (['de', 'ja', 'ru'].includes(lang)) await shot(`168-pagos-${lang}`)
  }
  // Desligar apaga a chave, e nada mais é pedido com ela.
  await click('[data-cloud-off]')
  await waitFor('desligada', `document.querySelector('.page.cloud').dataset.cloud === 'off'`, 10)
  fail(!existsSync(secrets[0]), 'Desligar não apagou a chave.')
  const before = s.asked.length
  fail(await js(`window.api.cloudMake('x', { model: 'black-forest-labs/flux-3-1-image', prompt: 'x' }).then(() => '', e => e.message)`), 'Sem conta, gerar deveria ser recusado.')
  fail(s.asked.slice(before).every(a => !a.auth), 'Depois de desligar, a chave ainda foi usada.')
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await nav('cloud')
    await waitFor('página de ligar', `!!document.querySelector('[data-cloud-connect]')`, 20)
    await js(`document.querySelector('.cloud-start details').open = true`)
    await tight(`${lang}, desligada`)
    if (lang === 'ru') await shot('169-pagos-desligada-ru')
  }
  console.log('APROVADO: modelos pagos.')
} catch (err) {
  await app?.shot('169-pagos-falhou').catch(() => {})
  throw err
} finally {
  app?.close()
  server.closeAllConnections()
  server.close()
  await sleep(4000)
  clean()
}

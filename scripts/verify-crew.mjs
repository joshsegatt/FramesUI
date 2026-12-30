// Prova de filmar os planos do Studio num modelo pago, no app real, com um OpenRouter de mentira neste PC (FRAMES_TEST_CLOUD): nada é
// gasto e nada sai para a internet. Numa pasta à parte (<FRAMES_HOME>-crew, apagada no fim). Parte de um filme já com storyboard. Confere: sem conta não oferece modelo,
// o preço na escolha e a pergunta antes de pagar, cancelar não pede nada, clique duplo paga uma vez, o que vai em cada pedido (o quadro
// como referência no Muse Video 2, como primeiro quadro no Wan 3.0, sem os dados do app), o app fechado com o vídeo a caminho, o vídeo no
// plano certo, a falha que avisa sem pagar de novo, parar de esperar, o preço que subiu, a montagem com planos de outro tamanho e mudos, e
// os 8 idiomas na janela mínima.
// Uso: npm run verify:crew. Precisa do modelo que vê e de .verify/studios/drama.* (npm run verify:studios -- --only drama).
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { imageSize } from '../src/engine/batch.mjs'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const KEY = 'sk-or-v1-0123456789abcdef0123456789abcdef'
const real = framesHome()
const home = `${real}-crew`
const kind = engineKind(process.env, real)
const { data, engine: engineLink } = enginePaths(home, kind)
const models = path.join(data, 'models')
const secrets = ['cloud-key.bin', 'cloud-jobs.json', 'cloud-doubt.json'].map(f => path.join(path.resolve('.verify', 'perfil'), f))
const clean = () => {
  for (const link of [engineLink, models]) if (existsSync(link)) unlinkSync(link) // só os atalhos: motor e modelos de verdade ficam
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
  for (const f of secrets) rmSync(f, { force: true })
}
clean()
const out = (/** @type {string} */ f) => path.join(data, 'output', f)
for (const d of ['output', 'input', 'films']) mkdirSync(path.join(data, d), { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
symlinkSync(path.join(enginePaths(real, kind).data, 'models'), models, 'junction')

// O filme: o drama que o verify:studios deixou, com quadros de verdade. O plano 1 e o 4 já filmados aqui (o 1 mudo, como sai do Wan), o 2 e o 3 por filmar.
const old = JSON.parse(readFileSync('.verify/studios/drama.json', 'utf8'))
const n = old.plan.shots.length
fail(n === 4, 'A prova espera um drama de 4 planos em .verify/studios/drama.json.')
const pics = [0, 1, 2].map(i => `Frames_quadro_${i}.png`)
pics.forEach((f, i) => copyFileSync(`.verify/studios/drama-${i}.png`, out(f)))
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', '.verify/studios/drama-0.mp4', '-an', '-c:v', 'copy', out('Frames_mudo.mp4')])
copyFileSync('.verify/studios/drama-3.mp4', out('Frames_voz.mp4'))
const paidFile = path.join(home, 'pago.mp4')
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', '.verify/studios/drama-1.mp4', '-vf', 'scale=720:1280,fps=24', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '44100', paidFile])
const probe = (/** @type {string} */ f) => {
  const p = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', f], { encoding: 'utf8' }))
  const v = p.streams.find((/** @type {any} */ x) => x.codec_type === 'video')
  return { width: v.width, height: v.height, seconds: Number(p.format.duration), audio: p.streams.some((/** @type {any} */ x) => x.codec_type === 'audio') }
}
const entry = (/** @type {string} */ file, /** @type {any} */ more) => ({ file, prompt: 'x', seed: 1, steps: 4, cfg: 1, width: 704, height: 1280, model: 'm', seconds: 1, at: Date.now(), director: 'crew', ...more })
writeFileSync(path.join(data, 'frames-history.json'), JSON.stringify([...pics.map(f => entry(f, {})), entry('Frames_mudo.mp4', { kind: 'video', shot: 0, duration: 2.92 }), entry('Frames_voz.mp4', { kind: 'video', shot: 3, duration: probe(out('Frames_voz.mp4')).seconds })]))
const [c1, c2] = old.plan.cast.map((/** @type {any} */ c) => c.id)
const doc = { ...old, id: 'crew', sheets: { [c1]: pics[0], [c2]: pics[1], p1: pics[2] }, elements: undefined, frames: [pics[0], pics[1], pics[2], pics[2]], odd: Array(n).fill(null), clips: ['Frames_mudo.mp4', null, null, 'Frames_voz.mp4'], strayed: undefined, film: undefined, song: null, at: Date.now() }
writeFileSync(path.join(data, 'films', 'crew.json'), JSON.stringify(doc))

// O OpenRouter de mentira, com o Muse Video 2 como a lista de verdade o traz (sem primeiro quadro).
const lists = JSON.parse(readFileSync('test/fixtures/cloud-models.json', 'utf8'))
const muse = { id: 'meta/muse-video-2', name: 'Meta: Muse Video 2', description: 'x', input_modalities: ['text', 'image', 'video', 'audio'].map(type => ({ type })), required_input_modalities: ['text'], supported_frame_images: [], supported_aspect_ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], supported_resolutions: ['720p'], supported_durations: Array.from({ length: 27 }, (_, i) => i + 4), generate_audio: true, pricing_skus: { video_input_seconds: '0.08', video_output_seconds_720p: '0.08' } }
lists.videos.data.unshift(muse)
const s = { /** @type {any[]} */ videos: [], /** @type {Record<string, string>} */ state: {}, code: '' }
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
    const id = `v${s.videos.length + 1}`
    s.videos.push(JSON.parse(text))
    s.state[id] = 'in_progress'
    return send(202, { id, polling_url: `${base}/api/v1/videos/${id}`, status: 'pending' })
  }
  const id = at.split('/')[4]
  if (at.endsWith('/content')) return res.end(readFileSync(paidFile))
  if (s.state[id] === 'completed') return send(200, { status: 'completed', unsigned_urls: [`${base}/api/v1/videos/${id}/content`], usage: { cost: 0.32 } })
  if (s.state[id] === 'failed') return send(200, { status: 'failed', error: 'x' })
  if (s.state[id]) return send(200, { status: 'in_progress', progress: 40 })
  send(404, { error: { code: 404, message: 'nada' } })
})
await new Promise(r => server.listen(0, '127.0.0.1', () => r(null)))
const base = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind, FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados'), FRAMES_TEST_CLOUD: base })

/** @type {any} */
let app
try {
  app = await launch()
  let { cdp, js, shot, waitFor } = app
  const ready = () => waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 300)
  await ready()
  const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Desligado: ' + ${JSON.stringify(sel)}); e.click() })()`)
  const chip = (/** @type {string} */ re) => js(`(() => { const b = [...document.querySelectorAll('.desk-panel .studio-chip')].find(b => ${re}.test(b.innerText)); if (!b) throw new Error('Ficha sumiu: ${re.replaceAll('/', '')}'); document.querySelector('[aria-controls="' + b.closest('.desk-side')?.id + '"]')?.click(); b.click() })()`)
  const setLang = async (/** @type {string} */ lang) => {
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await waitFor('app de volta', `!!document.querySelector(".foot .ready") && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
  }
  const openFilm = async () => {
    await click('[data-studio]')
    await sleep(500)
    if (!(await js(`!!document.querySelector('.desk-page')`))) {
      await waitFor('projeto na entrada', `!!document.querySelector('.studio-project')`, 15)
      await click('.studio-project')
    }
    await waitFor('mesa', `document.querySelectorAll('.desk-shots > li').length === 4`, 15)
  }
  const shotAt = async (/** @type {number} */ i) => {
    await js(`document.querySelectorAll('.desk-card')[${i}].click()`)
    await sleep(300)
  }
  const saved = async () => {
    await sleep(900)
    return (await js('window.api.films()')).find((/** @type {any} */ f) => f.id === 'crew')
  }
  const confirmText = () => js(`document.querySelector('.confirm-box[open]')?.innerText ?? ''`)

  await setLang('pt-BR')
  await openFilm()
  // Sem conta: a escolha explica e leva à página, sem nenhum modelo à venda.
  await shotAt(1)
  await chip('/Quem filma/')
  await waitFor('quem filma sem conta', `!!document.querySelector('.studio-crew[open]')`, 5)
  fail((await js(`document.querySelectorAll('.studio-crew[open] li').length`)) === 1, 'Sem conta, só este computador deveria aparecer.')
  await js(`[...document.querySelectorAll('.studio-crew[open] .btn')].at(-1).click()`)
  await waitFor('página dos pagos', `!!document.querySelector('.page.cloud [data-cloud-connect]')`, 10)
  await click('[data-cloud-connect]')
  await waitFor('conta ligada', `document.querySelector('.page.cloud').dataset.cloud === 'on'`, 20)

  // A escolha com o preço: plano 2 no Muse, plano 3 no Wan 3.0.
  await openFilm()
  for (const [i, id] of /** @type {[number, string][]} */ ([[1, 'meta/muse-video-2'], [2, 'alibaba/wan-3.0']])) {
    await shotAt(i)
    await chip('/Quem filma/')
    await waitFor('modelos com preço', `document.querySelectorAll('.studio-crew[open] li').length > 2`, 15)
    if (i === 1) {
      fail(await js(`document.querySelectorAll('.studio-crew[open] li button')[1].dataset.crew === 'meta/muse-video-2' && /0,32/.test(document.querySelectorAll('.studio-crew[open] li button')[1].innerText)`), 'O Muse deveria vir primeiro, a 0,32 pelos 4 s.')
      await sleep(400)
      await shot('200-quem-filma')
    }
    await click(`.studio-crew[open] [data-crew="${id}"]`)
    await sleep(300)
  }
  let d = await saved()
  fail(d.plan.shots[1].by === 'meta/muse-video-2' && d.plan.shots[2].by === 'alibaba/wan-3.0', 'A escolha de quem filma não foi gravada.')
  fail(d.frames[1] === pics[1] && d.frames[2] === pics[2], 'Escolher quem filma não deveria tirar o quadro.')

  // A pergunta: cancelar não pede nada; aceitar com clique duplo paga uma vez cada plano.
  await js(`(() => { const b = document.querySelector('.desk-next'); b.click(); b.click() })()`)
  await waitFor('pergunta do preço', `!!document.querySelector('.confirm-box[open]')`, 10)
  const asked = await confirmText()
  fail(/Muse Video 2/.test(asked) && /Wan 3/.test(asked) && /OpenRouter/.test(asked) && /0,32/.test(asked), `A pergunta não diz tudo: ${asked}`)
  await shot('201-pergunta')
  await js(`document.querySelectorAll('.confirm-box[open] .btn')[0].click()`)
  await waitFor('mesa livre de novo', `!document.querySelector('.confirm-box[open]') && !document.querySelector('.desk-next').disabled`, 10)
  fail(s.videos.length === 0, 'Cancelar pediu vídeo mesmo assim.')
  await click('.desk-next')
  await waitFor('pergunta de novo', `!!document.querySelector('.confirm-box[open]')`, 10)
  await js(`(() => { const b = document.querySelector('.confirm-box[open] .btn.primary'); b.click(); b.click() })()`)
  await waitFor('os dois planos à espera', `document.querySelectorAll('[data-order]').length >= 2`, 90)
  await sleep(1500)
  fail(s.videos.length === 2, `Foram ${s.videos.length} pedidos pagos, e não 2.`)
  const [m, w] = s.videos
  const bytes = (/** @type {any} */ r) => Buffer.from(r.image_url.url.split(',')[1], 'base64')
  fail(m.model === muse.id && m.duration === 4 && m.aspect_ratio === '9:16' && m.provider.data_collection === 'deny', `Pedido do Muse: ${JSON.stringify({ ...m, input_references: 0 })}`)
  fail(!m.frame_images && m.input_references.length === 3, `O Muse deveria receber quadro, folha e lugar: ${m.input_references?.length}`)
  // Quem está no plano e o que diz vêm do filme: o drama do verify:studios muda a cada vez.
  const told = old.plan.shots[1]
  const who = old.plan.cast.find((/** @type {any} */ c) => c.id === told.cast[0]).name
  fail(m.prompt.startsWith('Image 1 is the opening frame') && m.prompt.includes(`Image 2 is the reference sheet of ${who}:`) && m.prompt.includes(`"${told.line.text}"`), `Texto do Muse, com ${who}: ${m.prompt}`)
  fail(w.model === 'alibaba/wan-3.0' && w.frame_images.length === 1 && w.frame_images[0].frame_type === 'first_frame' && !w.input_references && !/Image 1/.test(w.prompt), `Pedido do Wan: ${JSON.stringify({ ...w, frame_images: 0 })}`)
  for (const b of [...m.input_references.map(bytes), bytes(w.frame_images[0])]) fail(b[0] === 0xff && b[1] === 0xd8 && imageSize(b)?.width && !b.includes('Exif') && !b.includes('class_type'), 'Uma imagem saiu sem ser redesenhada.')
  await shotAt(1)
  await waitFor('andamento no painel', `/40%/.test(document.querySelector('.desk-order')?.innerText ?? '')`, 30)
  await shot('202-filmando')

  // O preço que subiu e o plano sem escolha são recusados no processo principal, sem pedido.
  const jpeg = `(async () => { const c = new OffscreenCanvas(64, 64); c.getContext('2d').fillRect(0, 0, 64, 64); return new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg' })).arrayBuffer()) })()`
  d = await saved()
  const direct = (/** @type {any} */ more) => js(`(async () => { const p = await ${jpeg}; return window.api.directorCloud({ film: 'crew', plan: ${JSON.stringify(d.plan)}, format: '9:16', shot: 1, order: 'teste', sheets: ${JSON.stringify(d.sheets)}, pictures: [p, p, p], cost: 1, ...${JSON.stringify(more)} }).then(() => '', e => e.message) })()`)
  for (const more of [{ cost: 0.1 }, { shot: 0 }, { sheets: {} }]) fail((await direct(more)) !== '', `Deveria ter sido recusado: ${JSON.stringify(more)}`)
  fail(s.videos.length === 2, 'Um pedido recusado saiu mesmo assim.')

  // O app fecha com os dois a caminho; o Muse termina e o Wan falha enquanto ele está fechado.
  app.close()
  await sleep(4000)
  s.state.v1 = 'completed'
  s.state.v2 = 'failed'
  app = await launch()
  ;({ cdp, js, shot, waitFor } = app)
  await ready()
  await openFilm()
  await waitFor('vídeo do Muse no plano 2', `window.api.films().then(f => !!f.find(x => x.id === 'crew').clips[1])`, 60)
  await waitFor('o que falhou saiu da espera', `window.api.films().then(f => { const x = f.find(x => x.id === 'crew'); return !x.orders?.some(o => o) && !!x.odd[2] && !x.clips[2] })`, 60)
  d = await saved()
  const e = (await js('window.api.history()')).find((/** @type {any} */ x) => x.file === d.clips[1])
  fail(e.tool === 'cloud' && e.cost === 0.32 && e.director === 'crew' && e.shot === 1 && e.width === 720 && e.height === 1280 && Math.abs(e.duration - probe(paidFile).seconds) < 0.1, `Entrada: ${JSON.stringify(e)}`)
  fail(s.videos.length === 2, 'A falha pagou de novo sozinha.')
  // A conferência do lugar roda no vídeo que chegou e nunca refaz sozinha.
  await sleep(15000)
  fail(s.videos.length === 2, 'A conferência refez um vídeo pago.')
  await shotAt(2)
  await sleep(300)
  await shot('203-falhou')

  // O plano 3 de novo, no Wan: pedir, parar de esperar, e o vídeo que chega vai só para o Histórico.
  const accept = async () => {
    await click('.desk-next')
    await waitFor('pergunta', `!!document.querySelector('.confirm-box[open]')`, 10)
    await click('.confirm-box[open] .btn.primary')
  }
  await accept()
  await waitFor('à espera', `!!document.querySelector('.desk-order .btn')`, 60)
  await click('.desk-order .btn')
  await waitFor('sem espera', `!document.querySelector('[data-order]') && !document.querySelector('.desk-next').disabled`, 10)
  s.state.v3 = 'completed'
  await waitFor('no Histórico', `window.api.history().then(h => h.filter(e => e.tool === 'cloud').length === 2)`, 60)
  d = await saved()
  fail(!d.clips[2], 'O vídeo que a pessoa deixou de esperar entrou no plano.')
  await accept()
  await waitFor('à espera de novo', `!!document.querySelector('[data-order]')`, 60)
  await sleep(1500)
  s.state.v4 = 'completed'
  await waitFor('plano 3 pronto com o app aberto', `!document.querySelector('[data-order]') && window.api.films().then(f => !!f.find(x => x.id === 'crew').clips[2])`, 60)
  fail(s.videos.length === 4, `Pedidos: ${s.videos.length}`)

  // A montagem: 704×1280 mudo, 720×1280 com som da nuvem duas vezes, 704×1280 com som.
  await waitFor('montar livre', `!document.querySelector('.desk-next').disabled`, 60)
  await click('.desk-next')
  await waitFor('filme montado', `window.api.films().then(f => !!f.find(x => x.id === 'crew').film)`, 180)
  d = await saved()
  const film = probe(out(d.film))
  const want = d.clips.reduce((/** @type {number} */ sum, /** @type {string} */ f) => sum + probe(out(f)).seconds, 0)
  copyFileSync(out(d.film), '.verify/crew-film.mp4')
  // Com o Frames Engine 1.2.0 o drama é cortado: menor que a soma, com um corte por plano ou mais, e do tamanho que a entrada diz. No de reserva, os planos são só juntados.
  const cutEntry = await js(`window.api.history().then(h => { const e = h.find(e => e.file === ${JSON.stringify(d.film)}); return { cuts: e.cuts, duration: e.duration } })`)
  const right = cutEntry.cuts ? cutEntry.cuts >= n - 1 && film.seconds < want && film.seconds > n && Math.abs(film.seconds - cutEntry.duration) < 0.2 : Math.abs(film.seconds - want) < 0.6
  console.log(`filme misto: ${film.seconds} s, ${cutEntry.cuts ?? 'sem'} cortes, de ${want.toFixed(2)} s filmados`)
  fail(film.width === 704 && film.height === 1280 && film.audio && right, `Filme: ${JSON.stringify({ ...film, ...cutEntry })}, de ${want} s filmados`)
  await sleep(1000)
  await shot('204-filme-misto')

  // O set, o ângulo e a emoção pela tela.
  await shotAt(1)
  await chip('/Ângulo/')
  await waitFor('ângulos', `[...document.querySelectorAll('.studio-picker[open] .studio-tile img')].length === 4 && [...document.querySelectorAll('.studio-picker[open] .studio-tile img')].every(i => i.naturalWidth)`, 10)
  await sleep(400)
  await shot('205-angulo')
  await js(`document.querySelectorAll('.studio-picker[open] .studio-tile')[1].click()`)
  await sleep(300)
  await js(`(() => { const e = document.querySelector('.desk-feel select'); e.value = 'fear'; e.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  d = await saved()
  fail(d.plan.shots[1].angle === 'low' && Object.values(d.plan.shots[1].feel)[0] === 'fear' && !d.clips[1] && !d.film, `Ângulo e emoção: ${JSON.stringify(d.plan.shots[1])}`)

  // A entrada em 8 idiomas na janela mínima, com a escolha de câmera e luz aberta.
  await js(`document.querySelector('.studio-back').click()`)
  for (const [w_, h] of [[1360, 860], [960, 640]]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width: w_, height: h, deviceScaleFactor: 1, mobile: false })
    for (const lang of w_ === 960 ? Object.keys(LANGS) : ['pt-BR']) {
      await setLang(lang)
      await click('[data-studio]')
      await waitFor('entrada', `document.querySelectorAll('.studio-card').length === 5`, 15)
      await js(`document.querySelectorAll('.studio-card')[0].click()`)
      await waitFor('barra do Cinema', `!!document.querySelector('.director-start .studio-composer [data-tempo]')`, 10)
      const over = (/** @type {string} */ sel) => js(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => e.getClientRects().length && (e.getBoundingClientRect().right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== 'ellipsis')).map(e => e.className + ' ' + e.innerText.slice(0, 40))`)
      let bad = await over('.studio-composer button, .studio-composer .tabs')
      fail(!bad.length, `${lang}: barra: ${bad.join(' | ')}`)
      await shot(`206-barra-${lang}-${w_}`)
      await js(`(() => { const b = [...document.querySelectorAll('.studio-composer .studio-chip')].find(b => b.nextElementSibling?.matches?.('.studio-set')); if (!b) throw new Error('Ficha de câmera e luz sumiu'); b.click() })()`)
      await waitFor('câmera e luz', `document.querySelectorAll('.studio-set[open] [data-set]').length === 3 && [...document.querySelectorAll('.studio-set[open] .studio-tile')].length === 14`, 10)
      await sleep(400)
      fail(await js(`(() => { const r = document.querySelector('.studio-set[open] [data-set-use]').getBoundingClientRect(); return r.bottom <= innerHeight && r.right <= innerWidth && r.height > 20 })()`), `${lang}: o botão Usar saiu da janela.`)
      bad = await over('.studio-set[open] button, .studio-set[open] h3')
      fail(!bad.length, `${lang}: câmera e luz: ${bad.join(' | ')}`)
      if (lang === 'pt-BR' || lang === 'de') await shot(`207-camera-luz-${lang}-${w_}`)
      await js(`document.querySelector('.studio-set[open]').close()`)
      await js(`document.querySelector('.studio-back')?.click()`)
      await sleep(300)
    }
  }
  await cdp('Emulation.clearDeviceMetricsOverride')
  await setLang('pt-BR')
  const log = readFileSync(path.join(data, 'logs', 'frames.log'), 'utf8')
  fail(!log.includes(KEY.slice(9)), 'A chave foi parar no registro.')
  console.log('verify:crew: ok')
} catch (err) {
  await app?.shot('209-crew-falha').catch(() => {})
  throw err
} finally {
  app?.close()
  server.closeAllConnections()
  server.close()
  await sleep(2500)
  clean()
}

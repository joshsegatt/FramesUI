// @ts-check
// Prova do som do Cinema no app real, sem placa: motor de mentira (fake-home.mjs), que mede, "ouve" e monta. Confere o que o app pede ao
// motor e o que a tela mostra: o som rápido sem escolher nada, o detalhado, nenhum, a música, a trilha da pessoa, plano pago (que já
// vem com som), outra tentativa, o PC sem um dos modelos e os 8 idiomas. Se o som é bom, quem diz é quem ouve
// (npm run eval:cinema-sound). Precisa do ffmpeg e de 32 GB de memória, como o som de verdade. Uso: npm run verify:cinema-sound.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { FILM_SOUND_FILES, SOUND_NODES } from '../src/engine/filmsound.mjs'
import { enginePaths } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'
import { fakeHome } from './fake-home.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const { home, data, clean } = fakeHome()
const { engine } = enginePaths(home, 'frames')
const json = (/** @type {string} */ f) => JSON.parse(readFileSync(f, 'utf8'))
const catalogFile = path.join(engine, 'catalog.json')
writeFileSync(catalogFile, JSON.stringify({ ...Object.fromEntries(SOUND_NODES.map(n => [n, { input: { required: {} } }])), ...json(catalogFile), ...json('test/fixtures/sound-catalog.json'), ...json('test/fixtures/frames-nodes.json') }))
// O som que o motor de mentira devolve para tudo: ruído, que tem volume em toda parte.
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anoisesrc=d=40:c=pink:a=0.3:r=48000:seed=1', '-ac', '2', '-sample_fmt', 's16', path.join(engine, 'figure.flac')])
const model = (/** @type {{ directory: string, name: string }} */ f) => path.join(data, 'models', f.directory, f.name)
for (const f of FILM_SOUND_FILES) {
  mkdirSync(path.dirname(model(f)), { recursive: true })
  writeFileSync(model(f), Buffer.concat([Buffer.from([2, 0, 0, 0, 0, 0, 0, 0]), Buffer.from('{}')]))
}

const historyFile = path.join(data, 'frames-history.json')
const pic = 'smoke_0.jpg'
const clip = (/** @type {string} */ id, /** @type {number} */ i) => `${id}_${i}.mp4`
const film = (/** @type {string} */ id) => ({
  id, idea: 'x', format: '16:9', seconds: 6, seed: 7, at: Date.now(),
  plan: { title: `Filme ${id}`, logline: 'Two shots.', genre: 'thriller', look: 'cinematic drama film', cast: [{ id: 'c1', name: 'Ana', look: 'a woman' }], places: [{ id: 'p1', name: 'Cliff', look: 'a sea cliff' }, { id: 'p2', name: 'Train', look: 'a dark subway car' }], shots: [['p1', 'Waves crash on the black rocks'], ['p2', 'Ana breathes against the window']].map(([place, action]) => ({ seconds: 3, size: 'medium', camera: 'static', place, cast: ['c1'], action, beat: action, after: 'cut', line: null })) },
  sheets: { c1: pic, p1: pic, p2: pic }, frames: [pic, pic], odd: [null, null], clips: [clip(id, 0), clip(id, 1)],
})
mkdirSync(path.join(data, 'films'), { recursive: true })
const history = json(historyFile)
for (const id of ['mudo', 'pago']) {
  writeFileSync(path.join(data, 'films', `${id}.json`), JSON.stringify(film(id)))
  for (const i of [0, 1]) {
    copyFileSync(path.join(engine, 'figure.mp4'), path.join(data, 'output', clip(id, i)))
    history.push({ kind: 'video', file: clip(id, i), prompt: 'x', seed: 1, steps: 8, cfg: 1, width: 480, height: 264, duration: 3, model: 'm', seconds: 1, at: 1, director: id, shot: i, ...(id === 'pago' && i ? { tool: 'cloud', cost: 0.4 } : {}) })
  }
}
// Um vídeo da pessoa, com som, no segundo plano do Cinema e do Anúncio, e um plano pago, também com som, no primeiro.
for (const [id, studio] of [['meu', 'cinema'], ['anuncio', 'ad']]) {
  const d = film(id)
  writeFileSync(path.join(data, 'films', `${id}.json`), JSON.stringify({ ...d, plan: { ...d.plan, studio }, own: { [clip(id, 1)]: 3 }, song: { title: 't', audioName: 'trilha.mp3', start: 5, length: 30 } }))
  for (const i of [0, 1]) {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(engine, 'figure.mp4'), '-f', 'lavfi', '-i', 'sine=d=3', '-c:v', 'copy', '-c:a', 'aac', '-shortest', path.join(data, 'output', clip(id, i))])
    history.push({ kind: 'video', file: clip(id, i), prompt: 'x', seed: 1, steps: 8, cfg: 1, width: 480, height: 264, duration: 3, model: 'm', seconds: 1, at: 1, director: id, shot: i, tool: i ? 'photo' : 'cloud' })
  }
}
writeFileSync(historyFile, JSON.stringify(history))
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_RAM_GB: process.env.FRAMES_RAM_GB || '32', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })

/** O que o app pediu ao motor desde a última vez. @returns {Record<string, { class_type: string, inputs: any }>[]} */
const asked = () => {
  const f = path.join(engine, 'asked.jsonl')
  const list = existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []
  rmSync(f, { force: true })
  return list
}
const nodes = (/** @type {any} */ g) => Object.values(g).map((/** @type {any} */ n) => n.class_type)
/** @type {any} */
let app
const open = async (lang = 'pt-BR') => {
  if (!app) app = await launch()
  await app.waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  await app.js(`window.api.setLang(${JSON.stringify(lang)})`)
  await app.js('location.reload()')
  await sleep(1200)
  await app.waitFor('app de volta', `!!document.querySelector(".foot .ready") && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
}
try {
  await open()
  const js = (/** @type {string} */ code) => app.js(code)
  const waitFor = (/** @type {string} */ a, /** @type {string} */ b, /** @type {number} */ c) => app.waitFor(a, b, c)
  const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Desligado: ' + ${JSON.stringify(sel)}); e.click() })()`)
  const desk = async (/** @type {string} */ id, sound = '.desk-sound') => {
    await click('[data-studio]')
    await sleep(500)
    await js(`document.querySelector('.studio-back')?.click()`)
    await waitFor('filme na lista', `[...document.querySelectorAll('.page button')].some(b => b.innerText.includes('Filme ${id}'))`, 20)
    await js(`[...document.querySelectorAll('.page button')].find(b => b.innerText.includes('Filme ${id}')).click()`)
    await waitFor('mesa', `!!document.querySelector('.desk-next')`, 15)
    await panel(sound)
  }
  const panel = async (sound = '.desk-sound') => {
    await click('.desk-total')
    await waitFor('escolha do som', `!!document.querySelector('${sound}')`, 20)
  }
  const way = async (/** @type {number} */ i) => {
    await panel()
    await js(`document.querySelectorAll('.desk-sound .tabs button')[${i}].click()`)
    await sleep(300)
  }
  const shown = () => js(`document.querySelector('.desk-sound').dataset.sound`)
  /** Monta pelo botão e devolve a entrada e os pedidos. */
  const assemble = async () => {
    const old = new Set((await js('window.api.history()')).map((/** @type {any} */ e) => e.file))
    asked()
    await click('.desk-next')
    await sleep(400)
    await waitFor('filme pronto', `(!!document.querySelector('video.director-film') && !document.querySelector('.desk-next').disabled) || !!document.querySelector('.director .error')`, 90)
    const error = await js(`document.querySelector('.director .error')?.innerText ?? ''`)
    fail(!error, `A montagem falhou: ${error}`)
    const e = (await js('window.api.history()')).find((/** @type {any} */ x) => !old.has(x.file))
    fail(e, 'O filme não entrou no Histórico.')
    const left = readdirSync(path.join(data, 'input')).filter(n => n.startsWith('frames_som'))
    fail(!left.length, `Sobrou o som na pasta de entrada: ${left}`)
    const asks = asked()
    const join = asks.find(g => nodes(g).includes('ConcatenateVideo'))
    fail(join, 'Os planos não foram juntados.')
    return { e, asks, song: join?.song?.inputs.audio, cut: join?.songCut?.inputs, heard: asks.filter(g => nodes(g).includes('LTXVEmptyLatentAudio')), music: asks.filter(g => nodes(g).some(n => /AceStep/.test(n))) }
  }

  await desk('mudo')
  fail((await shown()) === 'fast', `Sem escolher nada, o som deveria ser o rápido: ${await shown()}`)
  await app.shot('210-som-cinema')
  const fast = await assemble()
  const text = String(fast.heard[0]?.yes.inputs.text)
  fail(fast.e.sound === 'fast' && fast.heard.length === 1 && fast.music.length === 1, `O rápido: ${fast.e.sound}, ${fast.heard.length} sons, ${fast.music.length} músicas.`)
  fail(/^Movie scene\. First: Waves crash.*waves breaking.*Then: The woman breathes/.test(text) && !/anime|Ana\b/i.test(text), `O pedido do som: ${text}`)
  fail(!/anime/i.test(JSON.stringify(fast.music)), 'A música do Cinema foi pedida como de anime.')
  fail(/^frames_som_.*\.wav$/.test(fast.song) && fast.cut.start_index === 0 && Math.abs(fast.cut.duration - 146 / 24) < 0.05, `A trilha do filme: ${fast.song} ${JSON.stringify(fast.cut)}`)

  await panel()
  await click('.desk-another')
  await sleep(300)
  const other = await assemble()
  fail(other.heard[0].noise.inputs.noise_seed !== fast.heard[0].noise.inputs.noise_seed, 'Outra tentativa pediu o mesmo som.')

  await way(0)
  await click('.desk-sound input[type=checkbox]')
  await sleep(300)
  const best = await assemble()
  fail(best.e.sound === 'best' && nodes(best.heard[0]).includes('LTXVDualCFGGuider') && !best.music.length, `O detalhado sem música: ${best.e.sound}, ${best.music.length} músicas.`)

  await way(2)
  fail(!(await js(`!!document.querySelector('.desk-sound input, .desk-another')`)), 'Sem som não há música nem outra tentativa.')
  await app.shot('211-som-nenhum')
  const plain = await assemble()
  fail(plain.e.sound === undefined && plain.asks.length === 1 && !plain.song, `Nenhum: ${plain.asks.length} pedidos, som ${plain.e.sound}, trilha ${plain.song}.`)

  // O grão: posto no filme já juntado, que vira arquivo de passagem, e só com a chave ligada.
  fail(!nodes(plain.asks[0]).includes('ImageAddNoise'), 'O grão entrou sem ninguém ligar.')
  await click('[data-grain] input')
  await sleep(300)
  fail(await js(`!document.querySelector('video.director-film')`), 'Ligar o grão tinha de pedir para montar de novo.')
  await js(`document.querySelector('[data-grain]').scrollIntoView({ block: 'center' })`)
  await app.shot('215-grao')
  const grained = await assemble()
  const parts = grained.asks.filter(g => nodes(g).includes('ImageAddNoise'))
  const joins = grained.asks.filter(g => nodes(g).includes('ConcatenateVideo')).map((/** @type {any} */ g) => g.save.inputs.filename_prefix.replace(/_[0-9a-f]{8}$/, ''))
  fail(parts.length > 0 && joins.join() === 'Frames_part,Frames_film', `O grão: ${JSON.stringify([joins, parts])}`)
  await panel()
  await click('[data-grain] input')
  await sleep(300)

  // A trilha da pessoa entra no lugar da música, do ponto que ela escolheu.
  const doc = (await js('window.api.films()')).find((/** @type {any} */ d) => d.id === 'mudo')
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=d=30', path.join(data, 'input', 'trilha.mp3')])
  const ask = (/** @type {any} */ more) => js(`window.api.directorFilm(crypto.randomUUID(), ${JSON.stringify({ film: 'mudo', title: 'x', clips: doc.clips, studio: 'cinema', song: { title: 't', audioName: 'trilha.mp3', start: 5, length: 30 }, ...more })})`)
  asked()
  const sung = await ask({ cut: { plan: doc.plan, sound: 'fast' } })
  const asks = asked()
  fail(sung.sound === 'fast' && !asks.some(g => nodes(g).some(n => /AceStep/.test(n))) && asks.some(g => g.part?.inputs.start_index === 5 && g.song.inputs.audio === 'trilha.mp3'), 'A trilha da pessoa não entrou no som.')
  await ask({})
  fail(asked().at(-1)?.song.inputs.audio === 'trilha.mp3', 'Sem o som, a trilha deveria entrar como antes.')

  // Plano pago: o som dele fica, a não ser que a pessoa escolha outro.
  await desk('pago')
  fail((await shown()) === 'simple', `Com plano pago, o som deveria ser o dele: ${await shown()}`)
  const kept = await assemble()
  fail(kept.e.sound === undefined && !kept.heard.length && !kept.song, 'O som do plano pago foi trocado sem pedir.')
  await way(1)
  fail(await js(`/planos pagos e os seus vídeos/.test(document.querySelector('.desk-sound .desk-missing')?.innerText ?? '')`), 'Falta avisar que o som do plano pago sai.')
  await app.shot('212-som-plano-pago')
  fail((await assemble()).e.sound === 'fast', 'O som escolhido não foi usado no filme com plano pago.')

  // O vídeo da pessoa: a trilha dela é lida com a voz dele, e só a dele, e o filme leva os dois misturados.
  for (const id of ['meu', 'anuncio']) {
    await desk(id, '[data-grain]')
    fail(await js(`[...document.querySelectorAll('.desk-panel *')].some(e => /baixinha por baixo das vozes/.test(e.title + e.innerText))`), `${id}: a tela não diz que a trilha toca baixa.`)
    if (id === 'meu') await app.shot('216-trilha-e-minha-voz')
    if (id === 'meu') {
      await way(1)
      fail(await js(`![...document.querySelectorAll('.desk-panel *')].some(e => /baixinha por baixo das vozes/.test(e.title + e.innerText))`), 'Com um som feito para o filme, a voz do vídeo sai, e a tela não pode dizer que a trilha toca por baixo dela.')
      await way(2)
    }
    const mixed = await assemble()
    const read = mixed.asks.filter(g => nodes(g).includes('PreviewAudio')).map(g => [g.song.inputs.audio, g.part.inputs.start_index])
    fail(JSON.stringify(read) === JSON.stringify([['trilha.mp3', 5], [`${clip(id, 1)} [output]`, 0]]), `${id}: o que foi lido para a trilha: ${JSON.stringify(read)}`)
    fail(/^frames_som_.*\.wav$/.test(mixed.song) && mixed.cut.start_index === 0 && mixed.e.sound === undefined, `${id}: a trilha do filme: ${mixed.song}`)
    // Só barulho no vídeo: a pessoa manda a trilha por cima dele, e ela volta a ser a de sempre.
    await js(`document.querySelectorAll('.desk-card')[1].click()`)
    await click('[aria-controls="desk-crew"]')
    await waitFor('baixar a música', `document.querySelector('[data-gives-way] input')?.checked === true`, 10)
    await js(`document.querySelector('[data-gives-way]').scrollIntoView({ block: 'center' })`)
    if (id === 'meu') await app.shot('217-baixar-a-musica')
    await click('[data-gives-way] input')
    await panel('[data-grain]')
    fail(await js(`![...document.querySelectorAll('.desk-panel *')].some(e => /baixinha por baixo das vozes/.test(e.title + e.innerText))`), `${id}: com o vídeo coberto, a tela ainda diz que a trilha toca baixa.`)
    const over = await assemble()
    fail(over.song === 'trilha.mp3' && !over.asks.some(g => nodes(g).includes('PreviewAudio')), `${id}: com o vídeo coberto, a trilha foi ${over.song}`)
  }

  // Os 8 idiomas, com o painel ao lado e na janela mínima.
  for (const lang of Object.keys(LANGS)) {
    await open(lang)
    await desk('pago')
    // No painel estreito, um nome comprido alargava só a coluna dele e saía de cima da pílula.
    await app.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false })
    await sleep(300)
    const sides = await js(`[...document.querySelectorAll('.desk-sound .tabs button')].map(b => b.getBoundingClientRect().width)`)
    fail(Math.max(...sides) - Math.min(...sides) < 2, `${lang}: os botões do som têm larguras diferentes: ${sides}`)
    await app.cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
    await sleep(300)
    const wide = await js(`(() => { const r = document.querySelector('.desk-panel').getBoundingClientRect(); return [...document.querySelectorAll('.desk-sound *, [data-grain] *')].filter(e => { const b = e.getBoundingClientRect(); return b.right > r.right + 1 || (e.tagName === 'BUTTON' && (e.scrollWidth > e.clientWidth + 1 || b.height > 48)) }).map(e => e.innerText.slice(0, 40)) })()`)
    fail(!wide.length, `${lang}: cortado: ${wide.join(' | ')}`)
    await js(`document.querySelector('.desk-sound').scrollIntoView({ block: 'center' })`)
    await sleep(200)
    if (['ru', 'de', 'ja'].includes(lang)) await app.shot(`213-som-cinema-${lang}`)
  }
  await app.cdp('Emulation.clearDeviceMetricsOverride')

  // Sem um dos modelos: o convite para baixar, e o filme sai sem ele mesmo com outro som escolhido.
  rmSync(model(FILM_SOUND_FILES[1]))
  await open()
  await desk('mudo')
  await waitFor('falta o modelo', `document.querySelector('.desk-sound [data-needs="film:sound"]')?.innerText.includes('GB')`, 20)
  await app.shot('214-som-cinema-falta')
  asked()
  const none = await ask({ song: undefined, cut: { plan: doc.plan, sound: 'best' } })
  fail(none.sound === undefined && asked().length === 1, `Sem o modelo, o filme saiu com o som ${none.sound}.`)
  console.log('verify:cinema-sound: ok')
} catch (err) {
  console.error('verify:cinema-sound: FALHOU -', /** @type {Error} */ (err).message)
  if (app) await app.shot('falha-cinema-sound').catch(() => {})
  process.exitCode = 1
} finally {
  await app?.close()
  await sleep(1500)
  clean()
}

// @ts-check
// Prova da mesa do Studio no app real, sem placa: motor de mentira (fake-home.mjs). Cortar um plano pelas duas pontas, com o mouse e com o
// teclado: o vídeo toca só o pedaço, a linha do tempo e o total acompanham, o corte volta ao reabrir, e o que vai ao motor é o pedaço, nos
// planos juntados (Cinema) e na montagem (Drama). Filmar o melhor de três e comparar. E pôr um vídeo e uma foto da pessoa no lugar de planos. Uso: npm run verify:desk.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cinemaCaption } from '../src/engine/cinema.mjs'
import { enginePaths } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'
import { fakeHome, freshModels } from './fake-home.mjs'
import { SCAN, SETTLE } from './overlap.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const { home, data, clean } = fakeHome()
freshModels(data)
const { engine } = enginePaths(home, 'frames')
const json = (/** @type {string} */ f) => JSON.parse(readFileSync(f, 'utf8'))
const catalogFile = path.join(engine, 'catalog.json')
writeFileSync(catalogFile, JSON.stringify({ ...json(catalogFile), ...json('test/fixtures/frames-nodes.json') }))

const historyFile = path.join(data, 'frames-history.json')
const pic = 'smoke_0.jpg'
const film = (/** @type {string} */ id, /** @type {any} */ more, /** @type {any[]} */ lines) => ({
  id, idea: 'x', format: '16:9', seconds: 9, seed: 7, at: Date.now(), ...more,
  plan: { title: `Filme ${id}`, logline: 'Three shots.', genre: 'thriller', look: 'cinematic drama film', studio: id, cast: [{ id: 'c1', name: 'Ana', look: 'a woman' }], places: [{ id: 'p1', name: 'Cliff', look: 'a sea cliff' }], shots: ['Waves crash', 'Ana turns', 'Ana runs'].map((action, i) => ({ seconds: 3, size: 'medium', camera: 'static', place: 'p1', cast: ['c1'], action, beat: action, after: 'cut', line: lines[i] ?? null })) },
  sheets: { c1: pic, p1: pic }, frames: [pic, pic, pic], odd: [null, null, null], clips: [0, 1, 2].map(i => `${id}_${i}.mp4`),
})
mkdirSync(path.join(data, 'films'), { recursive: true })
const history = json(historyFile)
const levels = { ...film('niveis', {}, []), clips: [null, null, null] }
levels.plan.studio = 'cinema'
writeFileSync(path.join(data, 'films', 'niveis.json'), JSON.stringify(levels))
const FILMS = { cinema: film('cinema', { cut: { sound: 'simple' } }, []), drama: film('drama', { cut: { captions: false } }, [{ who: 'c1', text: 'Espera.' }]) }
for (const [id, doc] of Object.entries(FILMS)) {
  writeFileSync(path.join(data, 'films', `${id}.json`), JSON.stringify(doc))
  doc.clips.forEach((file, shot) => {
    copyFileSync(path.join(engine, 'figure.mp4'), path.join(data, 'output', file))
    history.push({ kind: 'video', file, prompt: 'x', seed: 1, steps: 8, cfg: 1, width: 480, height: 264, duration: 3, model: `${id}_${shot}` === 'cinema_1' ? 'FastPAN2' : 'm', graph: { text: { class_type: 'CLIPTextEncode', inputs: { text: cinemaCaption(/** @type {any} */ (doc.plan), /** @type {any} */ (doc.plan.shots[shot])) } } }, seconds: 1, at: 1, director: id, shot })
  })
}
writeFileSync(historyFile, JSON.stringify(history))
const library = path.join(home, 'resultados')
// A cópia que uma abertura fechada no meio deixou.
writeFileSync(path.join(data, 'input', 'frames_meu_video_velho.mp4'), 'x')
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: library })

/** O que o app pediu ao motor desde a última vez. @returns {Record<string, { class_type: string, inputs: any }>[]} */
const asked = () => {
  const f = path.join(engine, 'asked.jsonl')
  const list = existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []
  rmSync(f, { force: true })
  return list
}
const node = (/** @type {any[]} */ list, /** @type {string} */ type) => list.flatMap(g => Object.values(g)).filter(n => n.class_type === type)
/** @type {any} */
let app
try {
  app = await launch()
  const js = (/** @type {string} */ code) => app.js(code)
  const waitFor = (/** @type {string} */ a, /** @type {string} */ b, /** @type {number} */ c) => app.waitFor(a, b, c)
  const open = async (/** @type {string} */ lang) => {
    await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await waitFor('app de volta', `!!document.querySelector(".foot .ready") && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
  }
  const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Desligado: ' + ${JSON.stringify(sel)}); e.click() })()`)
  const desk = async (/** @type {string} */ id) => {
    await click('[data-studio]')
    await sleep(500)
    await js(`document.querySelector('.studio-back')?.click()`)
    await waitFor('filme na lista', `[...document.querySelectorAll('.page button')].some(b => b.innerText.includes('Filme ${id}'))`, 20)
    await js(`[...document.querySelectorAll('.page button')].find(b => b.innerText.includes('Filme ${id}')).click()`)
    await waitFor('mesa', `!!document.querySelector('.desk-next')`, 15)
  }
  const pick = async (/** @type {number} */ i) => {
    await js(`document.querySelectorAll('.desk-card')[${i}].click()`)
    await waitFor('barra do corte', `!!document.querySelector('.desk-trim-bar input')`, 10)
  }
  /** Leva uma ponta (0 começo, 1 fim) com o mouse de verdade. */
  const drag = async (/** @type {number} */ end, /** @type {number} */ to) => {
    await js(`document.querySelector('.desk-trim').scrollIntoView({ block: 'center' })`)
    await sleep(200)
    const at = await js(`(() => { const x = document.querySelectorAll('.desk-trim-bar input')[${end}], r = x.getBoundingClientRect(); const put = v => r.left + 10 + (r.width - 20) * v / Number(x.max); return { y: r.top + r.height / 2, from: put(Number(x.value)), to: put(${to}) } })()`)
    const mouse = (/** @type {string} */ type, /** @type {number} */ x) => app.cdp('Input.dispatchMouseEvent', { type, x, y: at.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 })
    await mouse('mousePressed', at.from)
    for (const k of [0.3, 0.7, 1]) await mouse('mouseMoved', at.from + (at.to - at.from) * k)
    await mouse('mouseReleased', at.to)
    await sleep(200)
  }
  const ends = () => js(`[...document.querySelectorAll('.desk-trim-bar input')].map(x => Number(x.value))`)
  const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) <= 0.06
  const strip = () => js(`[...document.querySelectorAll('.desk-time li')].map(x => x.innerText.trim())`)
  const assemble = async () => {
    asked()
    await click('.desk-next')
    await sleep(400)
    await waitFor('filme pronto', `(!document.querySelector('.desk-next').disabled && !document.querySelector('.desk-next').ariaBusy?.includes('true')) || !!document.querySelector('.director .error')`, 90)
    const error = await js(`document.querySelector('.director .error')?.innerText ?? ''`)
    fail(!error, `A montagem falhou: ${error}`)
    return asked()
  }

  await open('pt-BR')
  await desk('cinema')
  await pick(0)
  // O plano grande no centro, com a linha do tempo à vista embaixo, deitado e em pé; as etapas e o próximo passo ficam ao rolar.
  const box = (/** @type {string} */ q) => js(`(r => ({ top: r.top, bottom: r.bottom, width: r.width, left: r.left }))(document.querySelector('${q}').getBoundingClientRect())`)
  for (const [width, height, format] of /** @type {const} */ ([[1120, 700, '16:9'], [1440, 900, '9:16'], [1440, 900, '16:9']])) {
    await app.cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await js(`document.querySelector('.desk-page').dataset.format = '${format}'; document.querySelector('main.work').scrollTop = 0`)
    await sleep(400)
    const [player, line, panel] = [await box('.desk-preview'), await box('.desk-time'), await box('.desk-panel')]
    const media = await box('.desk-preview :is(video, img)')
    fail(media.top >= player.top - 1 && media.bottom <= player.bottom + 1, `${width} ${format}: o plano passa da caixa e sai cortado: ${JSON.stringify({ player, media })}`)
    fail(player.width > panel.width * 1.7 && player.left < panel.left && line.bottom <= height, `${width} ${format}: ${JSON.stringify({ player, line, panel })}`)
    await app.shot(`219-mesa-${width}-${format.replace(':', 'x')}`)
  }
  await js(`document.querySelector('main.work').scrollTop = 300`)
  await sleep(300)
  const bar = await box('.desk-next')
  fail(bar.top > 50 && bar.top < 90, `O próximo passo sumiu ao rolar: ${JSON.stringify(bar)}`)
  await js(`document.querySelector('main.work').scrollTop = 0`)
  await app.cdp('Emulation.clearDeviceMetricsOverride')
  await sleep(300)
  fail(!(await js(`!!document.querySelector('.desk-trim .btn')`)), 'O plano inteiro não tem o que desfazer.')
  fail(await js(`(e => e.value === e.max)(document.querySelectorAll('.desk-trim-bar input')[1])`), 'Inteiro, a ponta do fim não está no fim.')
  await drag(1, 1.5)
  await drag(1, 9)
  fail(!(await js(`!!document.querySelector('.desk-trim .btn')`)), 'De volta ao fim, o plano ainda conta como cortado.')
  await drag(0, 0.8)
  await drag(1, 2.2)
  const [from, to] = await ends()
  fail(near(from, 0.8) && near(to, 2.2), `As pontas pararam em ${from} e ${to}.`)
  fail(near(await js(`document.querySelector('.desk-preview video').currentTime`), 2.15), 'O vídeo não mostra o quadro da ponta que andou.')
  fail(/1,4 s/.test((await strip())[0]) && /7,4 s/.test(await js(`document.querySelector('.desk-total').innerText`)), `A linha do tempo: ${await strip()}`)
  await app.shot('220-corte')
  // Tocando, o vídeo fica dentro do pedaço por mais de uma volta, no painel e no cartão.
  for (const where of ['.desk-preview video', '.desk-card video']) {
    const seen = await js(`(async () => { const v = document.querySelector('${where}'); v.muted = true; await v.play(); const t = []; const end = performance.now() + 3200; while (performance.now() < end) { await new Promise(r => v.requestVideoFrameCallback(r)); t.push(v.currentTime) } return { low: Math.min(...t.slice(2)), high: Math.max(...t.slice(2)), back: t.some((x, i) => i > 2 && x < t[i - 1] - 0.5) } })()`)
    fail(seen.low >= from - 0.06 && seen.high <= to + 0.12 && seen.back, `${where} saiu do pedaço: ${JSON.stringify(seen)}`)
  }
  // As pontas não se cruzam, e o teclado anda de pouco em pouco.
  await drag(0, 2.9)
  fail(near((await ends())[0], to - 0.5), `A ponta do começo passou da outra: ${await ends()}`)
  await js(`document.querySelectorAll('.desk-trim-bar input')[0].focus()`)
  for (let i = 0; i < 4; i++) for (const type of ['keyDown', 'keyUp']) await app.cdp('Input.dispatchKeyEvent', { type, key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 })
  await sleep(200)
  const now = (await ends())[0]
  fail(near(now, to - 0.7), `O teclado levou o começo a ${now}.`)
  const cut = node(await assemble(), 'Video Slice')
  fail(cut.length === 1 && near(cut[0].inputs.start_time, now) && near(cut[0].inputs.start_time + cut[0].inputs.duration, to), `O pedido ao motor: ${JSON.stringify(cut)}`)
  const made = (await js('window.api.history()'))[0]
  fail(made.director === 'cinema' && Math.abs(made.duration - (0.7 + 2 * 73 / 24)) < 0.15, `A duração do filme no Histórico: ${made.duration}`)

  // Reaberto: o corte volta; solto, o plano entra inteiro de novo.
  await sleep(900)
  await open('pt-BR')
  await desk('cinema')
  await pick(0)
  await waitFor('vídeo aberto', `document.querySelector('.desk-preview video').readyState > 0`, 10)
  fail(near((await ends())[0], now), `Reaberto, o corte começa em ${await ends()}.`)
  await click('.desk-trim .btn')
  await sleep(200)
  fail((await ends())[0] === 0 && !node(await assemble(), 'Video Slice').length, 'O plano inteiro ainda saiu cortado.')

  // "Como foi feito" mostra a ficha que o FastPAN2 recebeu, tirada do pedido guardado, e não o texto do roteiro.
  await js(`document.querySelectorAll('.desk-card')[1].click()`)
  await waitFor('o pedido de verdade em Como foi feito', `[...document.querySelectorAll('.desk-made-text')].some(e => e.textContent === ${JSON.stringify(cinemaCaption(/** @type {any} */ (FILMS.cinema.plan), /** @type {any} */ (FILMS.cinema.plan.shots[1])))})`, 5)
  await js(`(e => { e.open = true; e.scrollIntoView({ block: 'center' }) })(document.querySelector('.desk-made'))`)
  await app.shot('234-como-foi-feito')

  // Um vídeo e uma foto da pessoa no lugar de planos: nada entra sem a autorização, e o que é dela fica quando o texto muda.
  /** Abre uma das três partes do painel do plano, e só ela aparece. */
  const side = async (/** @type {'scene' | 'camera' | 'crew'} */ k) => {
    await click(`[aria-controls="desk-${k}"]`)
    await sleep(200)
    const seen = await js(`[...document.querySelectorAll('.desk-side')].filter(e => e.offsetHeight).map(e => e.id).join()`)
    fail(seen === `desk-${k}`, `No painel aparece ${seen}, e não ${k}.`)
  }
  const give = async (/** @type {string} */ file) => {
    await side('crew')
    await js(`document.querySelector('[data-own]').scrollIntoView({ block: 'center' })`)
    const { root } = await app.cdp('DOM.getDocument')
    const { nodeId } = await app.cdp('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-own] input[type=file]' })
    await app.cdp('DOM.setFileInputFiles', { nodeId, files: [path.resolve(file)] })
    await waitFor('arquivo escolhido', `!!document.querySelector('[data-own] [data-consent]')`, 10)
  }
  const saved = () => json(path.join(data, 'films', 'cinema.json'))
  const useIt = async () => {
    fail(await js(`document.querySelector('[data-own] .primary').disabled`), 'Dá para usar sem a autorização.')
    await click('[data-own] [data-consent] input')
    await sleep(200)
    await click('[data-own] .primary')
    await waitFor('no plano', `!document.querySelector('[data-own] [data-consent]') || !!document.querySelector('.director .error')`, 60)
    const error = await js(`document.querySelector('.director .error')?.innerText ?? ''`)
    fail(!error, `O arquivo não entrou: ${error}`)
    await sleep(900)
  }
  const refused = await js(`window.api.directorOwnPhoto({ name: 'x', image: new Uint8Array(50), consent: false }).then(() => '', e => e.message)`)
  fail(/autoriz/.test(refused), `Sem autorização, o processo principal respondeu: ${refused}`)
  await pick(2)
  fail(await js(`document.querySelector('#desk-scene textarea').offsetHeight > 0`), 'O painel do plano deveria abrir na cena.')
  await side('scene')
  await app.shot('231-painel-cena')
  await side('camera')
  await app.shot('232-painel-camera')
  await give('src/renderer/assets/studio/camera-static.mp4')
  await waitFor('prévia', `document.querySelector('.desk-own-view video').readyState > 0`, 10)
  await app.shot('222-meu-video')
  asked()
  await useIt()
  const sent = asked()
  fail(node(sent, 'Video Slice').length && node(sent, 'ConcatenateVideo').length === 1 && node(sent, 'ImageFromBatch').length === 1, `O vídeo da pessoa no motor: ${JSON.stringify(sent)}`)
  const mine2 = saved()
  fail(mine2.own?.[mine2.clips[2]] > 0 && mine2.own[mine2.frames[2]] === 0 && !mine2.film, `O filme guardado: ${JSON.stringify([mine2.own, mine2.clips])}`)
  fail(!readdirSync(path.join(data, 'input')).some(f => f.startsWith('frames_meu_video_')), 'A cópia do vídeo ficou na pasta de entrada.')
  await js(`(e => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(e, 'She turns away.'); e.dispatchEvent(new Event('input', { bubbles: true })) })(document.querySelector('.desk-panel textarea'))`)
  await sleep(900)
  fail(saved().clips[2] === mine2.clips[2], 'Mudar o texto tirou o vídeo da pessoa.')
  await app.shot('223-meu-plano')
  await assemble()
  await pick(1)
  await give(path.join(data, 'output', pic))
  await waitFor('foto', `document.querySelector('.desk-own-view img').naturalWidth > 0`, 10)
  await app.shot('224-minha-foto')
  await useIt()
  const photo = saved()
  fail(/^Frames_photo_/.test(photo.frames[1]) && !photo.clips[1] && photo.clips[2] === mine2.clips[2], `A foto no plano: ${JSON.stringify([photo.frames, photo.clips])}`)
  await js(`[...document.querySelectorAll('[data-own] button')].at(-1).click()`)
  await sleep(900)
  fail(!saved().frames[1], 'Tirar não tirou a foto.')

  // Os níveis: o melhor faz três de cada e fica com o primeiro que passa, e o plano já filmado no Bom não é refeito ao mudar de nível.
  const level = async (/** @type {number} */ n) => {
    await js(`document.querySelectorAll('[data-quality] .tabs button')[${n}].click()`)
    await sleep(700)
  }
  const shoot = async () => {
    const sent = await assemble()
    await sleep(900)
    return { doc: json(path.join(data, 'films', 'niveis.json')), sizes: node(sent, 'Wan22ImageToVideoLatent').map(n => n.inputs.width), seeds: new Set(node(sent, 'KSampler').map(n => n.inputs.seed)).size }
  }
  await desk('niveis')
  await level(1)
  fail(!(await js(`!!document.querySelector('[data-filming]')`)), 'Sem nenhum plano filmado neste PC não há tempo a dizer.')
  await app.shot('227-niveis')
  const best = await shoot()
  fail(best.sizes.length === 9 && best.sizes.every(w => w === 1280) && best.seeds === 9, `O melhor de três: ${JSON.stringify([best.sizes, best.seeds])}`)
  fail(best.doc.plan.shots.every((/** @type {any} */ s) => s.versions.length === 2 && s.versions.every((/** @type {any} */ v) => v.clip && v.n > s.take)), `As versões: ${JSON.stringify(best.doc.plan.shots.map((/** @type {any} */ s) => [s.take, s.versions.map((/** @type {any} */ v) => [v.n, v.clip])]))}`)
  for (const n of [0, 1]) {
    await level(n)
    fail(!(await js(`!!document.querySelector('.desk-steps li:nth-child(3)[data-state=now]')`)), 'Mudar de nível pediu para filmar de novo o que já estava pronto.')
  }
  await app.shot('228-melhor-de-tres')
  // Recusar um volta a ter o que filmar, e aí o tempo aparece, medido dos planos de agora.
  await pick(0)
  await js(`document.querySelectorAll('.desk-verdict button')[1].click()`)
  await click('.desk-total')
  await waitFor('tempo de filmar', `!!document.querySelector('[data-filming]')`, 5)
  fail(await js(`!!document.querySelector('.desk-steps li:nth-child(3)[data-state=now]')`), 'Com um vídeo recusado, falta filmar.')
  await app.shot('229-tempo-de-filmar')

  // A tesoura guarda o vídeo do plano seguinte, e a lixeira pergunta antes.
  const levels = () => json(path.join(data, 'films', 'niveis.json'))
  const second = levels().clips[1]
  for (const after of ['continue', 'cut']) {
    await js(`document.querySelector('.desk-link').click()`)
    await waitFor(`ligação ${after}`, `document.querySelector('.desk-link').dataset.after === '${after}'`, 5)
  }
  await sleep(1200)
  fail(!levels().clips[1] && levels().plan.shots[1].versions.some((/** @type {any} */ v) => v.clip === second), 'A tesoura perdeu o vídeo do plano 2.')
  await js(`document.querySelectorAll('.desk-card')[1].click()`)
  await waitFor('a versão guardada', `!!document.querySelector('[data-back]')`, 5)
  await app.shot('231-trazer-de-volta')
  await click('[data-back]')
  await sleep(1200)
  fail(levels().clips[1] === second, 'Trazer de volta não trouxe o vídeo do plano 2.')
  await pick(0)
  const shots = await js(`document.querySelectorAll('.desk-card').length`)
  const bin = `document.querySelector('.desk-tools button:last-child').click()`
  await js(bin)
  await waitFor('pergunta antes de tirar', `!!document.querySelector('dialog[open]')`, 5)
  await app.shot('230-tirar-plano')
  await js(`[...document.querySelectorAll('dialog[open] button')].find(b => b.innerText.trim() === 'Cancelar').click()`)
  await sleep(300)
  fail((await js(`document.querySelectorAll('.desk-card').length`)) === shots, 'Cancelar tirou o plano.')

  // No Drama quem corta é a montagem: ela só usa o pedaço.
  await desk('drama')
  await click('.desk-total')
  await pick(1)
  await drag(0, 1.5)
  const edit = JSON.parse(node(await assemble(), 'FramesEditFilm')[0].inputs.edit)
  const mine = edit.steps.filter((/** @type {any} */ s) => s.src === 1)
  fail(mine.length && mine.every((/** @type {any} */ s) => s.from >= 1.45) && edit.steps.some((/** @type {any} */ s) => s.src === 0 && s.from < 1), `A montagem do Drama: ${JSON.stringify(edit.steps)}`)

  fail(await js(`[...document.querySelectorAll('.film-files button')].some(b => b.innerText.trim() === 'Mostrar na pasta')`), 'O filme pronto não diz onde está.')
  // Para um editor: a pasta tem o que a linha do tempo aponta, e os cortes somam o filme.
  await js(`document.querySelector('[data-project]').click()`)
  await waitFor('pasta para o editor', `document.querySelector('.film-files small').textContent`, 15)
  await app.shot('226-para-editor')
  const kept = readdirSync(library, { recursive: true, encoding: 'utf8' }).find(f => f.endsWith('timeline.xml')) ?? ''
  const cuts = readFileSync(path.join(library, kept), 'utf8')
  const used = [...cuts.matchAll(/<pathurl>([^<]+)</g)].map(m => fileURLToPath(m[1].replace('//localhost/', '///')))
  fail(used.length >= 3 && used.every(f => existsSync(f)), `A pasta para o editor: ${used.join(' ')}`)
  const frames = edit.steps.reduce((/** @type {number} */ n, /** @type {any} */ s) => n + s.n, 0)
  fail(cuts.includes(`<duration>${frames}</duration>`), 'A linha do tempo não tem o tamanho do filme.')

  // Uma letra na voz ou no movimento, e os segundos de um plano: nada do que já foi feito sai do filme.
  const drama = () => json(path.join(data, 'films', 'drama.json'))
  const was = drama()
  await click('.desk-cast .desk-chip')
  for (const field of ['Voz', 'Jeito de se mover']) {
    await js(`(() => { const i = [...document.querySelectorAll('.desk-panel label.field')].find(l => l.innerText.trim().startsWith(${JSON.stringify(field)})).querySelector('input'); i.scrollIntoView({ block: 'center' }); i.focus() })()`)
    await app.cdp('Input.insertText', { text: 'c' })
  }
  await sleep(300)
  await app.shot('233-voz-guarda-video')
  await js(`document.querySelectorAll('.desk-card')[2].click()`)
  await side('camera')
  await js(`[...document.querySelectorAll('#desk-camera button')].find(b => b.innerText.trim().startsWith('4')).click()`)
  for (let i = 0; i < 20 && drama().plan.shots[2].seconds !== 4; i++) await sleep(250)
  const later = drama()
  fail(later.plan.cast[0].voice === 'c' && later.plan.cast[0].traits.movement === 'c' && later.plan.shots[2].seconds === 4, `As mudanças não foram guardadas: ${JSON.stringify(later.plan.cast)}`)
  fail(later.sheets.c1 === was.sheets.c1 && JSON.stringify(later.frames) === JSON.stringify(was.frames), `O elenco ou o storyboard saiu do filme: ${JSON.stringify([later.sheets, later.frames])}`)
  fail(later.clips[0] === was.clips[0] && later.marks[later.clips[0]] === 'old' && later.clips[1] === was.clips[1], `O vídeo de quem fala: ${JSON.stringify([later.clips, later.marks])}`)

  for (const lang of Object.keys(LANGS)) {
    await open(lang)
    await desk('drama')
    await app.cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
    await pick(1)
    await js(`document.querySelector('.desk-trim').scrollIntoView({ block: 'center' })`)
    await js(SETTLE)
    const hits = await js(SCAN)
    fail(!hits.length, `${lang}: ${hits.join(' | ')}`)
    if (['ru', 'de', 'ja'].includes(lang)) await app.shot(`221-corte-${lang}`)
    for (const k of /** @type {const} */ (['scene', 'camera'])) {
      await side(k)
      await js(`document.querySelector('#desk-${k}').scrollIntoView({ block: 'center' })`)
      await js(SETTLE)
      const part = await js(SCAN)
      fail(!part.length, `${lang}, ${k}: ${part.join(' | ')}`)
      if (['ru', 'de', 'ja'].includes(lang)) await app.shot(`232-painel-${k}-${lang}`)
    }
    await give('src/renderer/assets/studio/camera-static.mp4')
    await js(`document.querySelector('[data-own]').scrollIntoView({ block: 'center' })`)
    await js(SETTLE)
    const own = await js(SCAN)
    fail(!own.length, `${lang}, meu vídeo: ${own.join(' | ')}`)
    if (['ru', 'de', 'ja'].includes(lang)) await app.shot(`225-meu-video-${lang}`)
    await desk('niveis')
    await click('.desk-total')
    await js(`document.querySelector('[data-quality]').scrollIntoView({ block: 'center' })`)
    await js(SETTLE)
    const levels = await js(SCAN)
    fail(!levels.length, `${lang}, níveis: ${levels.join(' | ')}`)
    if (['ru', 'de', 'ja'].includes(lang)) await app.shot(`227-niveis-${lang}`)
    await app.cdp('Emulation.clearDeviceMetricsOverride')
  }
  console.log('verify:desk: ok')
} catch (err) {
  console.error('verify:desk: FALHOU -', /** @type {Error} */ (err).message)
  if (app) await app.shot('falha-desk').catch(() => {})
  process.exitCode = 1
} finally {
  await app?.close()
  await sleep(1500)
  clean()
}

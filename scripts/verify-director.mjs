// Prova do Modo Diretor no app real: uma ideia em português, 9:16 e 10 s; o roteiro do modelo local (editável: troca a câmera de um
// plano); o elenco (folha de cada personagem e imagem de cada lugar); o storyboard com a conferência contra as folhas; os vídeos de
// cada plano no Wan 2.2 5B (o plano que continua começa no último quadro do anterior); e o filme montado. Confere o Histórico
// (director e shot em cada entrada, o filme com a soma das durações) e tira os prints de cada etapa. O documento do filme sai da
// lista "Seus projetos" no fim; as imagens e os vídeos ficam no Histórico, como os do Carrossel.
// Precisa do FLUX.2 Klein, do Wan 2.2 5B e de um modelo de texto (e de um que vê, para a conferência). Uso: npm run verify:director [-- --entry] (--entry: só a aba Studio e a entrada, sem gerar nada)
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { launch } from './cdp.mjs'

mkdirSync('.verify', { recursive: true })
const { data } = enginePaths(framesHome())
const readHistory = () => JSON.parse(readFileSync(path.join(data, 'frames-history.json'), 'utf8'))
const studioDoc = path.join(data, 'films', 'verify-studio.json')
/** O filme que esta prova criou: sai da lista no fim. */
let made = ''
/** @param {boolean} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}

let app
try {
  app = await launch()
  const { js, shot, waitFor } = app
  /** Valor num campo controlado pelo React. @param {string} sel @param {string} value @param {'input' | 'change'} [ev] */
  const setValue = (sel, value, ev = 'input') =>
    js(`(() => {
      const el = ${sel}
      if (!el) throw new Error('Campo sumiu: ' + ${JSON.stringify(sel)})
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)})
      el.dispatchEvent(new Event(${JSON.stringify(ev)}, { bubbles: true }))
    })()`)
  /**
   * Clica no botão com o texto quando ele está ligado (falha se ele sumiu): o botão da etapa seguinte aparece antes de a conferência
   * do storyboard acabar, desligado, e o clique nele não faz nada. @param {string} scope @param {string} re
   */
  const click = async (scope, re) => {
    await waitFor(`botão ${re} ligado`, `!![...document.querySelectorAll(${JSON.stringify(scope)})].find(b => ${re}.test(b.innerText) && !b.disabled) || !![...document.querySelectorAll(${JSON.stringify(scope)})].find(b => ${re}.test(b.innerText)) === false`, 600)
    await js(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(scope)})].find(b => ${re}.test(b.innerText)); if (!b) throw new Error('Botão sumiu: ' + ${JSON.stringify(re)}); b.click() })()`)
  }
  const failed = async (/** @type {string} */ what) => {
    if (await js(`!!document.querySelector('.director .error')`)) throw new Error(`${what} falhou: ` + (await js(`document.querySelector('.director .error').innerText`)))
  }

  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
  // Um projeto montado com o filme mais novo do Histórico, para a entrada mostrar "Seus projetos" com a capa (sai no fim).
  const last = readHistory().find((/** @type {any} */ e) => e.director)?.director
  if (last) {
    const own = readHistory().filter((/** @type {any} */ e) => e.director === last)
    const frames = own.filter((/** @type {any} */ e) => Number.isInteger(e.shot) && /\.png$/.test(e.file)).sort((/** @type {any} */ a, /** @type {any} */ b) => a.shot - b.shot)
    const shots = [...new Set(frames.map((/** @type {any} */ e) => e.shot))]
    mkdirSync(path.join(data, 'films'), { recursive: true })
    writeFileSync(studioDoc, JSON.stringify({ id: 'verify-studio', idea: '', format: '9:16', seconds: 10, at: Date.now(), plan: { title: 'Prova do Studio', shots: shots.map(() => ({})) }, sheets: {}, frames: shots.map(k => frames.find((/** @type {any} */ e) => e.shot === k).file), film: own.find((/** @type {any} */ e) => /film/.test(e.file))?.file }))
  }
  // O Diretor mora na aba Studio da pílula do topo (contornada): a entrada tem um cartão por studio e só o Cinema abre.
  await js(`(() => { const b = document.querySelector('.top .tabs.mode [role=tab][data-studio]'); if (!b) throw new Error('Aba sumiu: Studio'); b.click() })()`)
  await waitFor('entrada do Studio', `document.querySelectorAll('.studio-cards .studio-card').length === 4`, 10)
  fail(await js(`document.querySelector('.top .tabs.mode [data-studio]').innerText.trim() === 'Estúdio'`), 'A aba deveria se chamar Estúdio.')
  fail(await js(`![...document.querySelectorAll('.side .nav-item')].some(b => /Diretor/.test(b.innerText + b.getAttribute('aria-label')))`), 'O Diretor não deveria estar mais na lateral.')
  fail(await js(`[...document.querySelectorAll('.studio-card')].map(b => b.disabled).join() === 'false,true,true,true'`), 'Só o Cinema deveria abrir.')
  fail(await js(`document.querySelectorAll('.studio-card .studio-soon').length === 3 && [...document.querySelectorAll('.studio-soon')].every(s => s.innerText.trim() === 'Em breve')`), 'Os três que faltam deveriam dizer Em breve.')
  fail(await js(`[...document.querySelectorAll('.studio-art')].every(a => a.querySelector('video')?.poster || a.querySelector('img')?.complete)`), 'Todo cartão deveria ter a arte parada.')
  await new Promise(r => setTimeout(r, 1200)) // a troca de página termina antes do print
  await shot('118-studio-entrada')
  if (last) fail(await js(`document.querySelector('.studio-projects .studio-cover img')?.complete && /Prova do Studio/.test(document.querySelector('.studio-projects').innerText) && /Filme pronto/.test(document.querySelector('.studio-projects').innerText)`), 'Seus projetos deveria mostrar o projeto com a capa e Filme pronto.')
  // Foco no cartão: o vídeo dele toca.
  await js(`document.querySelector('.studio-card').focus()`)
  await waitFor('vídeo do Cinema tocando', `(() => { const v = document.querySelector('.studio-card video'); return !v.paused && v.currentTime > 0.3 })()`, 15)
  await shot('119-studio-cinema-foco')
  if (process.argv.includes('--entry')) {
    await js(`document.querySelector('.studio-card').click()`)
    await waitFor('Cinema', `document.querySelector('.page.director h1')?.innerText === 'Cinema'`, 10)
    await shot('120-studio-cinema')
    await js(`document.querySelector('.studio-back').click()`)
    await waitFor('volta ao Studio', `!!document.querySelector('.studio-cards')`, 10)
    console.log('verify:director --entry: ok')
    rmSync(studioDoc, { force: true })
    await app.close()
    process.exit(0)
  }
  await js(`document.querySelector('.studio-card').click()`)
  await waitFor('página do Cinema', `document.querySelector('.page.director h1')?.innerText === 'Cinema'`, 10)
  if (await js(`!document.querySelector('.director .carousel-start')`)) throw new Error('O FLUX.2 Klein não está no PC: a prova precisa dele.')

  // 1. A ideia e o roteiro.
  await setValue(`document.querySelector('.director .carousel-start textarea')`, 'uma astronauta sozinha encontra uma porta de luz no deserto e atravessa, clima de cinema e mistério')
  await click('.director .carousel-start .tabs button', '/Vertical/')
  await click('.director .carousel-start .tabs button', '/^10/')
  await shot('110-diretor-ideia')
  await click('.director .carousel-start .btn.primary', '/Escrever o roteiro/')
  await waitFor('roteiro', `document.querySelectorAll('.director-shots > li').length >= 2 || !!document.querySelector('.director .error')`, 240)
  await failed('O roteiro')
  const shots = Number(await js(`document.querySelectorAll('.director-shots > li').length`))
  const cast = Number(await js(`document.querySelectorAll('.director-cast > li').length`))
  console.log(`roteiro: ${shots} planos, ${cast} personagens e lugares: ${await js(`document.querySelector('.director-title h2').innerText`)}`)
  fail(cast >= 1, 'O roteiro deveria ter pelo menos um lugar.')
  // A pessoa troca a câmera do primeiro plano: vale no roteiro gravado.
  await setValue(`document.querySelectorAll('.director-shots > li')[0].querySelectorAll('select')[1]`, 'push_in', 'change')
  await shot('111-diretor-roteiro')
  for (let i = 0; i < 20 && !made; i++) {
    await new Promise(r => setTimeout(r, 300))
    made =String(await js(`(async () => (await window.api.films())[0]?.id ?? '')()`))
  }
  fail(!!made, 'O filme deveria ser gravado em data/films.')
  const doc = JSON.parse(readFileSync(path.join(data, 'films', `${made}.json`), 'utf8'))
  fail(doc.plan.shots[0].camera === 'push_in', `A câmera trocada deveria ser gravada (está ${doc.plan.shots[0].camera}).`)

  // 2. O elenco.
  await click('.director-step .btn.primary', '/Fazer o elenco/')
  await waitFor('elenco', `[...document.querySelectorAll('.director-cast .director-pic')].every(p => p.querySelector('img')) || !!document.querySelector('.director .error')`, 600)
  await failed('O elenco')
  await shot('112-diretor-elenco')

  // 3. O storyboard, com a conferência.
  await click('.director-step .btn.primary', '/Fazer o storyboard/')
  await waitFor('storyboard', `!![...document.querySelectorAll('.director-step .btn.primary')].find(b => /Filmar os planos/.test(b.innerText)) || !!document.querySelector('.director .error')`, 900)
  await failed('O storyboard')
  await shot('113-diretor-storyboard')

  // 4. Os vídeos de cada plano.
  await click('.director-step .btn.primary', '/Filmar os planos/')
  await waitFor('planos filmados', `!![...document.querySelectorAll('.director-step .btn.primary')].find(b => /Montar o filme/.test(b.innerText)) || !!document.querySelector('.director .error')`, 3600)
  await failed('Os vídeos')
  fail(await js(`document.querySelectorAll('.director-shots video').length === ${shots}`), 'Cada plano deveria mostrar o vídeo dele.')
  await shot('114-diretor-planos')

  // 5. O filme.
  await click('.director-step .btn.primary', '/Montar o filme/')
  await waitFor('filme', `!!document.querySelector('video.director-film') || !!document.querySelector('.director .error')`, 600)
  await failed('A montagem')
  await js(`(() => { const v = document.querySelector('video.director-film'); v.scrollIntoView({ block: 'center' }); v.currentTime = 1 })()`)
  await new Promise(r => setTimeout(r, 1500))
  await shot('115-diretor-filme')

  // O Histórico: cada etapa com director (e shot nos planos); o filme com a soma das durações.
  const mine = readHistory().filter((/** @type {any} */ e) => e.director === made)
  const clips = mine.filter((/** @type {any} */ e) => e.kind === 'video' && Number.isInteger(e.shot))
  const film = mine.find((/** @type {any} */ e) => e.kind === 'video' && !Number.isInteger(e.shot))
  fail(new Set(clips.map((/** @type {any} */ e) => e.shot)).size === shots, `O Histórico deveria ter um vídeo por plano (tem ${clips.length}).`)
  fail(!!film && film.duration === clips.filter((/** @type {any} */ e, /** @type {number} */ i, /** @type {any[]} */ a) => a.findIndex(x => x.shot === e.shot) === i).reduce((/** @type {number} */ s, /** @type {any} */ e) => s + e.duration, 0), 'O filme deveria entrar no Histórico com a soma das durações dos planos.')
  fail(JSON.stringify(clips[0].graph).includes('Wan22ImageToVideoLatent'), 'Os planos deveriam sair do Wan 2.2 5B.')
  console.log(`filme: ${film.file}, ${film.duration} s, ${clips.length} vídeos de plano, ${mine.length} entradas no Histórico`)
  console.log('verify:director: ok')
} catch (err) {
  console.error('verify:director: FALHOU -', /** @type {Error} */ (err).message)
  if (app) await app.shot('falha').catch(() => {})
  process.exitCode = 1
} finally {
  rmSync(studioDoc, { force: true })
  await app?.close()
  if (made) rmSync(path.join(data, 'films', `${made}.json`), { force: true })
}

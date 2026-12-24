// Prova do Início no app real (2026-12-24): a cena em vídeo com o assunto saindo da moldura (o vídeo vem por frames://art, que o WebGL
// aceita), as três cenas, a pausa, a ideia, o formato, os ajustes finos, os estúdios, os estilos, os fluxos prontos, a geração saindo dali
// e a arte parada enquanto a placa trabalha; e nada cortado nem rolando de lado em 4 tamanhos e nos 8 idiomas.
// Pasta de dados à parte (<FRAMES_HOME>-home, apagada no fim) com atalhos para o motor de reserva e os modelos. Precisa de um checkpoint.
// Uso: npm run verify:home
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { enginePaths, engineKind, framesHome } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'

const real = framesHome()
const home = `${real}-home`
const kind = existsSync(enginePaths(real, 'comfy').engine) ? 'comfy' : engineKind(process.env, real)
const R = enginePaths(real, kind)
const H = enginePaths(home, kind)
const models = path.join(H.data, 'models')
const clean = () => {
  // Os atalhos primeiro: o motor e os modelos de verdade ficam.
  for (const l of [H.engine, models]) if (existsSync(l)) unlinkSync(l)
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
clean()
for (const d of ['output', 'input']) mkdirSync(path.join(H.data, d), { recursive: true })
symlinkSync(R.engine, H.engine, 'junction')
symlinkSync(path.join(R.data, 'models'), models, 'junction')
const history = JSON.parse(readFileSync(path.join(R.data, 'frames-history.json'), 'utf8')).filter((/** @type {any} */ e) => existsSync(path.join(R.data, 'output', e.file))).slice(0, 20)
for (const e of history) copyFileSync(path.join(R.data, 'output', e.file), path.join(H.data, 'output', e.file))
writeFileSync(path.join(H.data, 'frames-history.json'), JSON.stringify(history))
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind, FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })

/** @param {unknown} ok @param {string} why @returns {asserts ok} */
function fail(ok, why) {
  if (!ok) throw new Error(why)
}
/** @type {string[]} */
const bad = []
let app
try {
  app = await launch()
  const { cdp, js, shot, waitFor } = app
  const size = (/** @type {number} */ width, /** @type {number} */ height) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 300)
  await size(1600, 950)
  const tab = async (/** @type {number} */ n) => (await js(`document.querySelectorAll('.top [role=tab]')[${n}].click()`), await sleep(900))
  await tab(0)
  await waitFor('o Início', '!!document.querySelector(".app[data-home] .depth")', 20)

  // 1. A cena toca de verdade no app (página file://) e o assunto passa da moldura: lê os pixels do print, porque é o que a pessoa vê.
  const pixels = async (/** @type {{ x: number, y: number, width: number, height: number }} */ clip) => {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 } })
    return js(`(async () => {
      const b = await createImageBitmap(new Blob([Uint8Array.from(atob('${data}'), c => c.charCodeAt(0))]))
      const c = new OffscreenCanvas(b.width, b.height).getContext('2d'); c.drawImage(b, 0, 0)
      const d = c.getImageData(0, 0, b.width, b.height).data
      let light = 0, spread = 0
      for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; light += l; spread += l * l }
      const n = d.length / 4; light /= n
      return { light: Math.round(light), spread: Math.round(Math.sqrt(spread / n - light * light)), sum: d.reduce((a, x, i) => (a * 31 + x * (i % 7)) >>> 0, 7) }
    })()`)
  }
  const frame = await js(`(() => { const r = document.querySelector('.front').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } })()`)
  const scenes = await js(`document.querySelectorAll('.opening-scenes button:not(.opening-pause)').length`)
  fail(scenes === 3, `Deveriam ser 3 cenas: ${scenes}`)
  for (let i = 0; i < scenes; i++) {
    await js(`document.querySelectorAll('.opening-scenes button')[${i}].click()`)
    await waitFor(`cena ${i}`, `document.querySelector('.depth')?.dataset.at === '${i}'`, 5)
    await sleep(2600)
    const inside = await pixels({ x: frame.x + frame.width * 0.62, y: frame.y + 60, width: 260, height: 200 })
    fail(inside.spread > 8, `A cena ${i} está vazia: ${JSON.stringify(inside)}`)
    await sleep(500)
    const later = await pixels({ x: frame.x + frame.width * 0.62, y: frame.y + 60, width: 260, height: 200 })
    fail(later.sum !== inside.sum, `A cena ${i} não se mexe.`)
    // Acima da moldura: só à direita, onde está o assunto; na ponta esquerda, só o fundo.
    const beyond = await pixels({ x: frame.x + frame.width * 0.58, y: frame.y - 26, width: 420, height: 14 })
    const empty = await pixels({ x: frame.x + 20, y: frame.y - 14, width: 200, height: 10 })
    console.log(`cena ${i}: dentro ${JSON.stringify(inside)} | acima da moldura ${beyond.spread} | acima, sem assunto ${empty.spread}`)
    fail(beyond.spread > empty.spread + 6, `Na cena ${i} o assunto não sai da moldura.`)
    await shot(`home-cena-${i}`)
  }
  // Pausa: o quadro para; com movimento reduzido, nada toca.
  const still = async (/** @type {string} */ why) => {
    await sleep(700)
    const clip = { x: frame.x + frame.width * 0.62, y: frame.y + 60, width: 260, height: 200 }
    const a = await pixels(clip)
    await sleep(700)
    fail((await pixels(clip)).sum === a.sum, `${why}: a cena deveria estar parada.`)
  }
  await js(`document.querySelector('.opening-pause').click()`)
  await still('Pausa')
  await js(`document.querySelector('.opening-pause').click()`)
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await still('Movimento reduzido')
  await cdp('Emulation.setEmulatedMedia', { features: [] })

  // 2. O campo: o botão nunca apagado traz a ideia da cena; o formato é o mesmo dos ajustes finos; o estilo vira uma ficha que sai com um clique.
  const field = () => js(`document.querySelector('.composer textarea').value`)
  await js(`document.querySelectorAll('.opening-scenes button')[0].click()`)
  await sleep(300)
  fail(!(await js(`document.querySelector('.composer .btn.primary').disabled`)), 'O botão de gerar deveria estar aceso.')
  await js(`document.querySelector('.composer .btn.primary').click()`)
  await sleep(300)
  fail(/astronauta/.test(await field()) && !(await js(`!!document.querySelector('.running')`)), 'Sem texto, o botão deveria só trazer a ideia da cena.')
  const pick = (/** @type {string} */ sel, /** @type {string} */ value) => js(`(() => { const s = document.querySelector(${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  await pick('.pick select', '9:16')
  await sleep(300)
  fail(await js(`[...document.querySelectorAll('.panel .formats button')].find(b => b.textContent.trim() === '9:16').getAttribute('aria-pressed') === 'true'`), 'O formato do campo e o dos ajustes finos deveriam ser um só.')
  await pick('.pick select', '1:1')
  fail(await js(`document.querySelector('.panel').inert && getComputedStyle(document.querySelector('.panel')).visibility === 'hidden'`), 'Os ajustes finos deveriam começar fechados e fora do teclado.')
  const fine = `[...document.querySelectorAll('.composer-row .btn')].find(b => b.hasAttribute('aria-expanded'))`
  await js(`${fine}.click()`)
  await sleep(600)
  fail(await js(`!document.querySelector('.panel').inert && getComputedStyle(document.querySelector('.panel')).opacity === '1' && document.querySelector('.panel').getBoundingClientRect().bottom <= innerHeight`), 'Os ajustes finos não abriram inteiros.')
  await shot('home-ajustes')
  for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await sleep(400)
  fail(await js(`document.querySelector('.panel').inert`), 'Esc deveria fechar os ajustes finos.')
  await js(`document.querySelectorAll('.cards .card')[1].click()`)
  await sleep(300)
  fail(await js(`!!document.querySelector('.composer-row .btn.on') && document.querySelectorAll('.cards .card')[1].getAttribute('aria-pressed') === 'true'`), 'O estilo escolhido deveria aparecer no campo.')
  await js(`document.querySelector('.composer-row .btn.on').click()`)
  await sleep(300)
  fail(await js(`!document.querySelector('.composer-row .btn.on') && !document.querySelector('.cards .card[aria-pressed=true]')`), 'A ficha do estilo deveria tirá-lo.')

  // 3. Gerar dali: o palco vira a geração, com o painel ao lado, o mesmo campo (sem perder o foco nem o texto) e os vídeos parados.
  await js(`document.querySelector('.composer textarea').focus()`)
  await js(`(() => { window.campo = document.querySelector('.composer textarea') })()`)
  await js(`document.querySelector('.composer .btn.primary').click()`)
  await waitFor('gerando', '!!document.querySelector(".running") && !document.querySelector(".app[data-home]")', 60)
  fail(await js(`window.campo === document.querySelector('.composer textarea') && document.activeElement === window.campo`), 'O campo de texto deveria ser o mesmo, com o foco, quando a geração começa.')
  fail(await js(`!!document.querySelector('.app[data-panel] > .panel') && !document.querySelector('.panel').inert`), 'Com a geração na tela, o painel volta para o lado.')
  // A aba Vídeo, sem nada no palco, com a placa trabalhando na imagem: a arte fica parada.
  await tab(1)
  await waitFor('Início da aba Vídeo', '!!document.querySelector(".app[data-home]")', 10)
  const busy = await js(`(() => ({ fila: Number(document.querySelector('.reading b').innerText), tocando: [...document.querySelectorAll('.studio-row video')].filter(v => !v.paused).length, cena: document.querySelector('.opening').hasAttribute('data-paused') }))()`)
  console.log('com a placa gerando:', JSON.stringify(busy))
  fail(busy.fila > 0, 'A geração acabou antes da medida: a prova da arte parada não valeu.')
  fail(!busy.tocando && busy.cena, 'Com a placa gerando, os vídeos do Início deveriam parar.')
  await waitFor('pronta', `document.querySelector('.reading b').innerText === '0'`, 300)
  await waitFor('o resultado novo na fileira', `document.querySelectorAll('.recent .grid button').length > 5`, 20)

  // O resultado fica na aba dele, e o botão Início leva sempre ao Início, não ao último resultado.
  await tab(0)
  await waitFor('o resultado no palco', '!!document.querySelector(".result img")', 20)
  await js(`document.querySelector('.nav-item:has([data-icon=home])').click()`)
  await waitFor('Início depois de um resultado', '!!document.querySelector(".app[data-home]")', 10)
  await waitFor('a arte volta a tocar', `!document.querySelector('.opening').hasAttribute('data-paused')`, 10)

  // 4. Estúdios: o do mouse abre, os vídeos tocam, e o clique leva ao studio certo.
  await js(`document.querySelector('.studio-row').scrollIntoView({ block: 'center' })`)
  await waitFor('vídeos dos estúdios', `[...document.querySelectorAll('.studio-row video')].filter(v => !v.paused).length === 5`, 20)
  const third = await js(`(() => { const r = document.querySelectorAll('.studio-row .poster')[2].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width] })()`)
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: third[0], y: third[1] })
  await sleep(1000)
  fail((await js(`document.querySelectorAll('.studio-row .poster')[2].getBoundingClientRect().width`)) > third[2] * 1.8, 'O studio sob o mouse deveria abrir.')
  await shot('home-estudios')
  await js(`document.querySelectorAll('.studio-row .poster')[2].click()`)
  await waitFor('Drama aberto', `document.querySelector('.top [role=tab][aria-selected=true]')?.hasAttribute('data-studio') && /Drama/i.test(document.querySelector('.work h1')?.textContent ?? '')`, 10)

  // 5. Fluxos prontos: só os que cabem, e o clique abre no modo simples.
  await js(`document.querySelector('.nav-item:has([data-icon=home])').click()`)
  await sleep(900)
  await js(`document.querySelector('.work').scrollTo(0, 1e6)`)
  await waitFor('fluxos prontos', `document.querySelectorAll('.template-row button.poster').length >= 6`, 90)
  await sleep(1500)
  await js(`document.querySelector('.work').scrollTo(0, 1e6)`)
  await sleep(500)
  await shot('home-fluxos')
  await js(`document.querySelector('.template-row button.poster').click()`)
  await waitFor('fluxo no modo simples', `!!document.querySelector('.panel .app-head') && !document.querySelector('.app[data-home]')`, 60)
  // O menu Mais tem o que saiu da lateral.
  await js(`document.querySelector('[popovertarget=side-more]').click()`)
  await sleep(400)
  fail((await js(`document.querySelectorAll('#side-more:popover-open .nav-item').length`)) === 3, 'O menu Mais deveria ter Lote, Modelos pagos e Extensões.')
  await js(`document.querySelector('#side-more .nav-item:has([data-icon=batch])').click()`)
  await waitFor('Lote', `!!document.querySelector('.work .stage-page') && !document.querySelector('#side-more:popover-open')`, 10)

  // 6. Tamanhos e idiomas: nada cortado, nada um por cima do outro, nada rolando de lado.
  const CHECK = `(() => {
    const out = [], w = document.querySelector('main.work')
    w.scrollLeft = 999; if (w.scrollLeft) out.push('rola ' + w.scrollLeft + 'px de lado'); w.scrollLeft = 0
    const side = document.querySelector('.side'); if (side.scrollHeight > side.clientHeight + 1) out.push('a lateral não cabe: ' + side.scrollHeight + ' em ' + side.clientHeight)
    const cut = [...document.querySelectorAll('.nav-label, .opening-words h2, .opening-words p, .composer-row .btn, .btn.primary, .tabs.mode button, .poster b, .card b, .row h2, .starts h2')].filter(e => e.offsetParent && (e.scrollWidth > e.clientWidth + 1 || (e.matches('.btn') && e.scrollHeight > e.clientHeight + 1)))
    for (const e of cut) out.push('cortado: ' + e.innerText.trim().slice(0, 40))
    const box = s => document.querySelector(s)?.getBoundingClientRect()
    const words = box('.opening-words'), field = box('.composer'), scenes = box('.opening-scenes'), tabs = box('.tabs.mode'), foot = box('.top .foot'), brand = box('.brand'), queue = box('button.reading')
    if (words.bottom > field.top - 6) out.push('o título encosta no campo: ' + Math.round(words.bottom - field.top))
    if (scenes.bottom > field.top) out.push('as cenas encostam no campo')
    if (brand.right > tabs.left || tabs.right > foot.left) out.push('o topo se atropela: ' + [brand.right, tabs.left, tabs.right, foot.left].map(Math.round))
    if (queue.right > innerWidth - 138) out.push('a Fila fica embaixo dos botões da janela')
    const row = [...document.querySelectorAll('.composer-row > *')].filter(e => e.offsetParent && !e.matches('.primary')), go = box('.composer .btn.primary')
    if (row.some(e => e.getBoundingClientRect().right > go.left)) out.push('as fichas passam por baixo do botão')
    if (field.bottom > innerHeight) out.push('o campo não cabe na janela')
    const line = document.querySelector('.studio-row .poster[data-open] small'); if (line && line.getBoundingClientRect().right > line.closest('.poster').getBoundingClientRect().right) out.push('a linha do studio aberto passa do card')
    return out
  })()`
  const home_ = async () => {
    await js(`document.querySelector('.nav-item:has([data-icon=home])').click()`)
    await sleep(700)
  }
  const look = async (/** @type {string} */ where) => {
    for (const n of [0, 1]) {
      await tab(n)
      if (!(await js(`!!document.querySelector('.app[data-home]')`))) continue // vídeo sem o modelo: a tela é a de baixar
      for (const why of await js(CHECK)) bad.push(`${where}, ${n ? 'Vídeo' : 'Imagem'}: ${why}`)
    }
  }
  for (const [w, h] of [[1120, 700], [1280, 720], [1440, 900], [1910, 1000], [2560, 1300]]) {
    await size(w, h)
    await home_()
    await look(`${w}x${h}`)
    if (w === 1120 || w === 2560) await shot(`home-${w}`)
  }
  await size(1120, 700)
  for (const lang of Object.keys(LANGS)) {
    await js(`document.querySelector('.nav-item:has([data-icon=settings])').click()`)
    await waitFor('idioma', '!!document.querySelector(".field.lang select")', 10)
    await pick('.field.lang select', lang)
    await waitFor(lang, `document.documentElement.lang === '${lang}'`, 20)
    await home_()
    await look(lang)
    await shot(`home-${lang}`)
  }
  if (bad.length) throw new Error(`\n  ${[...new Set(bad)].join('\n  ')}`)
  console.log('verify:home: ok')
} catch (err) {
  console.error('verify:home: FALHOU -', /** @type {Error} */ (err).message)
  process.exitCode = 1
} finally {
  app?.close()
  await sleep(4000)
  clean()
}

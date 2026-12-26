// Prova das páginas no app real: cada uma abre no começo (a área de trabalho é uma só e guardava a rolagem da anterior), nenhuma
// rola de lado, nenhum nome de modelo é espremido pelos selos e nada se bate (texto em cima de texto, atrás de outra peça, cortado, botão
// em cima de botão: overlap.mjs), da janela mínima até a larga, nos 8 idiomas e com o nome de placa mais comprido que há. Pasta de dados à parte (<FRAMES_HOME>-pages, apagada no fim) com atalhos para o motor de reserva e os modelos; nada é gerado.
// Uso: npm run verify:pages [-- --only templates,models]
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { enginePaths, engineKind, framesHome } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'
import { PLANT, PLANTED, SCAN, SETTLE, UNPLANT } from './overlap.mjs'

const real = framesHome()
const home = `${real}-pages`
// O motor de reserva não se atualiza sozinho: a prova não espera um download.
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
for (const d of ['output', 'input', 'carousels', 'films']) mkdirSync(path.join(H.data, d), { recursive: true })
symlinkSync(R.engine, H.engine, 'junction')
symlinkSync(path.join(R.data, 'models'), models, 'junction')
const kept = JSON.parse(readFileSync(path.join(R.data, 'frames-history.json'), 'utf8')).filter((/** @type {any} */ e) => existsSync(path.join(R.data, 'output', e.file))).slice(0, 40)
if (!kept.length) throw new Error('O Histórico deste PC está vazio: gere uma imagem antes.')
// PC com pouco no Histórico: os mesmos resultados se repetem, com outro nome, até a página ficar comprida.
const history = Array.from({ length: 40 }, (_, i) => ({ ...kept[i % kept.length], file: i < kept.length ? kept[i].file : `copia${i}_${kept[i % kept.length].file}` }))
history.forEach((e, i) => copyFileSync(path.join(R.data, 'output', kept[i % kept.length].file), path.join(H.data, 'output', e.file)))
writeFileSync(path.join(H.data, 'frames-history.json'), JSON.stringify(history.map((/** @type {any} */ e) => ({ ...e, fav: true }))))
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind, FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })

/** @type {string[]} */
const bad = []
let app
try {
  app = await launch()
  const { cdp, js, shot, waitFor } = app
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 300)
  const size = (/** @type {number} */ width, /** @type {number} */ height) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  const icons = (await js(`[...document.querySelectorAll('.nav-item [data-icon]')].map(e => e.dataset.icon)`)).filter((/** @type {string} */ i) => i !== 'more') // o Mais é um menu, não uma página
  if (icons.length < 12) throw new Error(`Faltam páginas na lateral: ${icons}`)
  // As páginas da lateral e as abas do topo.
  const all = [...icons.map((/** @type {string} */ i) => [i, `.nav-item:has([data-icon=${i}])`]), ...[0, 1, 2, 3].map(n => [`aba ${n}`, `.top [role=tab]:nth-of-type(${n + 1})`])]
  // --only templates,models: só essas páginas, para repetir depressa o que falhou.
  const pick = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : ''
  const some = pick ? all.filter(([n]) => pick.split(',').includes(n)) : all
  if (!some.length) throw new Error(`Não há página ${pick}`)
  const open = async (/** @type {string} */ sel) => {
    await js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); b.click() })()`)
    await sleep(750)
  }
  const top = () => js(`document.querySelector('main.work').scrollTop`)
  const down = () => js(`(() => { const w = document.querySelector('main.work'); w.scrollTop = 600; return w.scrollTop })()`)
  const history = '.nav-item:has([data-icon=history])'

  // 1. Cada página abre no começo, vindo de uma rolada até embaixo.
  await size(1120, 700)
  for (const [name, sel] of all) {
    await open(sel === history ? '.nav-item:has([data-icon=templates])' : history)
    await waitFor('página comprida', `document.querySelector('main.work').scrollHeight > 1400`, 20)
    if ((await down()) !== 600) throw new Error('A página de onde se sai não rolou: a prova não mediria nada.')
    await open(sel)
    if (await top()) bad.push(`${name} abre em ${await top()}px`)
  }
  // Dentro do Estúdio, os cartões ficam embaixo: o studio escolhido também abre no começo.
  await open('.top [role=tab]:nth-of-type(4)')
  await waitFor('cartões do Estúdio', `document.querySelectorAll('.studio-card').length > 2`, 20)
  if (!(await down())) throw new Error('A entrada do Estúdio não rolou.')
  await js(`[...document.querySelectorAll('.studio-card')].at(1).click()`)
  await sleep(900)
  if (await top()) bad.push(`studio aberto em ${await top()}px`)
  // Voltar ao começo não pode atrapalhar quem rola na mesma página.
  await open(history)
  await down()
  await sleep(800)
  if ((await top()) !== 600) bad.push('a rolagem não fica onde a pessoa deixou')

  // O studio aberto fica na memória da tela: recarregar volta à entrada, que tem a vitrine em leque.
  await js('location.reload()')
  await sleep(1500)
  await waitFor('app de volta', '!!document.querySelector(".foot .ready")', 60)

  // 2. Larguras: nada rola de lado; nome de modelo sempre inteiro, quebrando a linha quando precisa.
  const wide = `(() => { const w = document.querySelector('main.work'); w.scrollLeft = 999; const x = w.scrollLeft; w.scrollLeft = 0; return x })()`
  const names = `[...document.querySelectorAll('.model-title b')].filter(b => b.scrollHeight > b.clientHeight + 1 || b.scrollWidth > b.clientWidth + 1).map(b => b.innerText)`
  // O detector só vale se enxerga: um defeito de cada tipo, plantado, tem de aparecer.
  await js(PLANT)
  const planted = await js(SCAN)
  await js(UNPLANT)
  const blind = PLANTED.filter(r => !planted.some((/** @type {string} */ x) => r.test(x)))
  if (blind.length) throw new Error(`O detector não viu ${blind.join(', ')}`)
  /** Tudo que se bate, da página inteira: ela é olhada de tela em tela. */
  const clash = async (/** @type {string} */ where, /** @type {string} */ name) => {
    // Notebook com nome de placa comprido (o defeito que chegou por foto em 2026-12-25).
    await js(`(() => { const n = document.querySelector('.foot-name'); if (n) n.textContent = 'RTX 3050 Ti Laptop' })()`)
    const [tall, high] = await js(`(() => { const w = document.querySelector('main.work'); return [w.scrollHeight - w.clientHeight, w.clientHeight] })()`)
    for (let y = 0; y <= Math.min(tall, high * 4); y += Math.round(high * 0.7)) {
      await js(`document.querySelector('main.work').scrollTop = ${y}`)
      if (y) await sleep(120)
      await js(SETTLE)
      for (const x of await js(SCAN)) bad.push(`${where}, ${name}: ${x}`)
    }
    await js(`document.querySelector('main.work').scrollTop = 0`)
  }
  const check = async (/** @type {string} */ where, /** @type {string[][]} */ pages) => {
    for (const [name, sel] of pages) {
      await open(sel)
      await clash(where, name)
      const x = await js(wide)
      if (x) bad.push(`${where}, ${name}: rola ${x}px de lado`)
      if (name === 'aba 3' && !(await js(`!!document.querySelector('.studio-reel')`))) throw new Error('O Estúdio abriu sem a vitrine: a medida não vale.')
      // Título de página e nome por cima dos cards de imagem: inteiros, em toda página.
      const words = await js(`[...document.querySelectorAll('.page h1, .studio-hero h1, .studio-name, .agent-suggestions .cap span, .set-tabs button, .chips button')].filter(e => e.offsetParent && !e.classList.contains('sr-only') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => e.innerText.trim().slice(0, 40))`)
      if (words.length) bad.push(`${where}, ${name}: cortado: ${words.join('; ')}`)
      if (name !== 'models') continue
      const total = await js(`document.querySelectorAll('.model-title b').length`)
      if (total < 5) throw new Error('A página Modelos veio vazia.')
      const cut = await js(names)
      if (cut.length) bad.push(`${where}: ${cut.length} de ${total} nomes de modelo cortados (${cut.slice(0, 3).join('; ')})`)
    }
  }
  for (const [w, h] of [[1120, 700], [1120, 1000], [1240, 760], [1280, 672], [1390, 1000], [1536, 816], [1600, 950], [1910, 1000]]) {
    await size(w, h)
    await sleep(400)
    await check(`${w}x${h}`, some)
  }
  // 3. Idiomas, na janela mínima.
  await size(1120, 700)
  for (const lang of Object.keys(LANGS)) {
    await open('.nav-item:has([data-icon=settings])')
    await waitFor('idioma', '!!document.querySelector(".field.lang select")', 10)
    await js(`(() => { const s = document.querySelector('.field.lang select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${lang}'); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
    await waitFor(lang, `document.documentElement.lang === '${lang}'`, 20)
    await check(lang, some)
    if (lang === 'pt-BR') for (const [name, sel] of [['modelos', '.nav-item:has([data-icon=models])'], ['estudio', '.top [role=tab]:nth-of-type(4)'], ['som', '.nav-item:has([data-icon=sound])'], ['ajustes', '.nav-item:has([data-icon=settings])'], ['fluxos', '.nav-item:has([data-icon=templates])']]) {
      await open(sel)
      await sleep(900)
      await shot(`paginas-${name}`)
    }
  }
  if (bad.length) throw new Error(`\n  ${[...new Set(bad)].join('\n  ')}`)
  console.log(`verify:pages: ok (${all.length} telas, 8 tamanhos, ${Object.keys(LANGS).length} idiomas)`)
} catch (err) {
  console.error('verify:pages: FALHOU -', /** @type {Error} */ (err).message)
  process.exitCode = 1
} finally {
  app?.close()
  await sleep(4000)
  clean()
}

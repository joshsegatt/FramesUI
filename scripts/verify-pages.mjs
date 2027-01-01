// Prova das páginas no app real: cada uma abre no começo (a área de trabalho é uma só e guardava a rolagem da anterior), nenhuma
// rola de lado, nenhum nome de modelo é espremido pelos selos e nada se bate (texto em cima de texto, atrás de outra peça, cortado, botão
// em cima de botão: overlap.mjs), da janela mínima até a larga, nos 8 idiomas e com o nome de placa mais comprido que há. Pasta de dados à parte (<FRAMES_HOME>-pages, apagada no fim) com atalhos para o motor de reserva e os modelos; nada é gerado.
// No Estúdio, também a revisão dos planos de um filme pronto: aprovar, recusar, comparar duas versões e como foi feito.
// E o filme pronto: os três desenhos da legenda, o .srt e a capa gravados na pasta de resultados.
// No Estúdio, também as histórias prontas do Drama curto: escolher, a duração acompanhar, e perguntar antes de trocar o texto da pessoa.
// Com --fake, também o miúdo (letra, alvo e nome cortado sem dica), os Ajustes finos pelo teclado e o alinhamento: a margem esquerda, o botão que cria, as abas do Fluxo, os começos do Agente e o nome da placa.
// --fake (npm run verify:smoke): sem placa, motor nem modelo, com o motor de mentira (fake-home.mjs), em menos tamanhos e idiomas, e gera uma
// imagem do pedido ao Histórico. É a que roda no GitHub em todo PR.
// Uso: npm run verify:pages [-- --only templates,models]
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { enginePaths, engineKind, framesHome } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep, tune } from './cdp.mjs'
import { fakeHome } from './fake-home.mjs'
import { FINE, PLANT, PLANTED, SCAN, SETTLE, UNPLANT } from './overlap.mjs'

const FAKE = process.argv.includes('--fake')
/** A pasta à parte com o motor de reserva e os modelos deste PC, e o começo do Histórico dele. */
function realHome() {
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
  return { home, kind, clean }
}
const { home, kind, clean } = FAKE ? { ...fakeHome(), kind: 'frames' } : realHome()
mkdirSync('.verify', { recursive: true })
/** Um filme de três planos já filmado, com imagens e vídeos do próprio app: o 1º com uma versão guardada, o 3º de uma folha de antes. */
const FILM = 'prova-revisao'
const dataDir = enginePaths(home, /** @type {any} */ (kind)).data
const filmFile = path.join(dataDir, 'films', `${FILM}.json`)
const filmDoc = (() => {
  const from = (/** @type {string} */ dir, /** @type {RegExp} */ re) => readdirSync(dir).filter(f => re.test(f)).sort().map(f => path.join(dir, f))
  const put = (/** @type {string[]} */ list, /** @type {string} */ name) => list.map((f, k) => (copyFileSync(f, path.join(dataDir, 'output', `${name}${k}${path.extname(f)}`)), `${name}${k}${path.extname(f)}`))
  const pics = put(from('src/renderer/assets/styles', /\.jpg$/).slice(0, 6), 'revisao')
  const clips = put(from('src/renderer/assets/studio', /^camera-.*\.mp4$/).slice(0, 4), 'revisao-video')
  if (pics.length < 6 || clips.length < 4) throw new Error('Faltam imagens ou vídeos do app para a prova da revisão.')
  const file = path.join(dataDir, 'frames-history.json')
  const made = { prompt: 'Vertical video still, medium shot, Ana opens the letter in the kitchen and freezes', seed: 4123, steps: 8, cfg: 1, width: 720, height: 1280, seconds: 41, at: Date.now() - 1e9 }
  const entries = [...pics.map(f => ({ ...made, file: f, model: 'FLUX.2 Klein 4B' })), ...clips.map(f => ({ ...made, file: f, model: 'LTX-2.3', kind: 'video', duration: 4 }))]
  // O último vídeo faz o papel do filme pronto, com as falas e os tempos delas.
  Object.assign(entries[entries.length - 1], { captions: [{ from: 0.5, to: 2.25, text: 'Foi você quem escreveu?' }] })
  writeFileSync(file, JSON.stringify([...JSON.parse(readFileSync(file, 'utf8')), ...entries]))
  const shot = (/** @type {string} */ action) => ({ seconds: 4, size: 'medium', camera: 'static', place: 'p1', cast: ['c1'], action, beat: action, after: 'cut', line: null })
  return {
    id: FILM, idea: 'prova', format: '9:16', seconds: 12, seed: 7, at: Date.now(),
    plan: { title: 'Prova da revisão', logline: 'Três planos para revisar.', genre: 'drama', look: 'soft light', studio: 'drama', cast: [{ id: 'c1', name: 'Ana', look: 'a woman' }], places: [{ id: 'p1', name: 'Cozinha', look: 'a kitchen' }],
      shots: [{ ...shot('Ana opens the letter and freezes'), take: 2, versions: [{ n: 1, shot: shot('Ana reads the letter by the window'), frame: pics[5], clip: clips[3], odd: null }] }, shot('Ana runs to the door'), shot('Ana drops the letter')] },
    sheets: { c1: pics[0], p1: pics[1] }, frames: [pics[2], pics[3], pics[4]], odd: [null, null, null], clips: clips.slice(0, 3), marks: { [pics[4]]: 'old' },
  }
})()
mkdirSync(path.dirname(filmFile), { recursive: true })
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind, FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })
// A janela mínima (1120x700) já é a dos idiomas.
const SIZES = FAKE ? [[1536, 816]] : [[1120, 700], [1120, 1000], [1240, 760], [1280, 672], [1390, 1000], [1536, 816], [1600, 950], [1910, 1000]]
const TONGUES = FAKE ? ['pt-BR', 'ru'] : Object.keys(LANGS)

/** @type {string[]} */
const bad = []
let app
try {
  app = await launch()
  const { cdp, js, shot, waitFor } = app
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 300)
  // Erro de código em qualquer página também reprova, mesmo quando a tela continua de pé.
  await cdp('Page.enable')
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.__errors = []; addEventListener('error', e => e.message && __errors.push(e.message)); addEventListener('unhandledrejection', e => __errors.push(String(e.reason?.message ?? e.reason)))` })
  await js('location.reload()')
  await sleep(1500)
  await waitFor('app de volta', '!!document.querySelector(".foot .ready")', 60)
  /** Os erros desde a última vez; a tela de quebra para tudo, porque dali não se vai a outra página. @param {string} where */
  const broken = async where => {
    for (const e of await js(`window.__errors?.splice(0) ?? []`)) bad.push(`${where}: erro: ${e}`)
    const crash = await js(`document.querySelector('.crash code')?.innerText ?? ''`)
    if (crash) throw new Error(`${where}: a tela quebrou: ${crash}`)
  }
  const size = (/** @type {number} */ width, /** @type {number} */ height) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  const icons = (await js(`[...document.querySelectorAll('.nav-item [data-icon]')].map(e => e.dataset.icon)`)).filter((/** @type {string} */ i) => i !== 'more') // o Mais é um menu, não uma página
  if (icons.length < 11) throw new Error(`Faltam páginas na lateral: ${icons}`)
  // As páginas da lateral e as abas do topo.
  const all = [...icons.map((/** @type {string} */ i) => [i, `.nav-item:has([data-icon=${i}])`]), ...[0, 1, 2, 3].map(n => [`aba ${n}`, `.top [role=tab]:nth-of-type(${n + 1})`])]
  // --only templates,models: só essas páginas, para repetir depressa o que falhou.
  const pick = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : ''
  const some = pick ? all.filter(([n]) => pick.split(',').includes(n)) : all
  if (!some.length) throw new Error(`Não há página ${pick}`)
  const open = async (/** @type {string} */ sel) => {
    await js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); b.click() })()`)
    await sleep(750)
    await broken(sel)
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
    // Numa máquina lenta a página nova ainda não entrou: a altura errada continua errada depois da espera.
    for (let i = 0; i < 12 && (await top()); i++) await sleep(250)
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
  if (FAKE) {
    await js(`document.body.insertAdjacentHTML('beforeend', '<div id="plantado" style="position:fixed;left:200px;top:200px;z-index:9;font-size:16px"><p style="font-size:11px">miudo</p><button style="height:18px">baixo</button><p style="width:40px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">comprido demais</p></div>')`)
    const seen = await js(FINE)
    await js(UNPLANT)
    if (![/letra de 11px: "miudo/, /alvo de 18px: "baixo/, /sem dica: "comprido/].every(r => seen.some((/** @type {string} */ x) => r.test(x)))) throw new Error(`O detector do miúdo não viu o plantado: ${seen}`)
  }
  /** Tudo que se bate, da página inteira: ela é olhada de tela em tela. */
  const clash = async (/** @type {string} */ where, /** @type {string} */ name) => {
    // Notebook com nome de placa comprido (o defeito que chegou por foto em 2026-12-25).
    await js(`(() => { const n = document.querySelector('.foot-name'); if (n) n.textContent = 'RTX 3050 Ti Laptop' })()`)
    // O ponteiro sempre no meio: o que muda ao passar o mouse também é olhado, e o resultado não depende de onde ele ficou no PC.
    const [cx, cy] = await js('[innerWidth / 2, innerHeight / 2]')
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy })
    await sleep(100)
    const [tall, high] = await js(`(() => { const w = document.querySelector('main.work'); return [w.scrollHeight - w.clientHeight, w.clientHeight] })()`)
    for (let y = 0; y <= Math.min(tall, high * 4); y += Math.round(high * 0.7)) {
      await js(`document.querySelector('main.work').scrollTop = ${y}`)
      if (y) await sleep(120)
      await js(SETTLE)
      for (const x of [...(await js(SCAN)), ...(FAKE ? await js(FINE) : [])]) bad.push(`${where}, ${name}: ${x}`)
    }
    await js(`document.querySelector('main.work').scrollTop = 0`)
  }
  const check = async (/** @type {string} */ where, /** @type {string[][]} */ pages) => {
    for (const [name, sel] of pages) {
      await open(sel)
      if (name === 'models') await waitFor('a página Modelos com os modelos', `document.querySelectorAll('.model-title b').length >= 5`, 15)
      await clash(where, name)
      const x = await js(wide)
      if (x) bad.push(`${where}, ${name}: rola ${x}px de lado`)
      // Quem rola é a área de trabalho, nunca a janela: algo solto numa página a esticava, e o foco levava o app embora.
      const tall = await js('document.documentElement.scrollHeight - innerHeight')
      if (tall > 0) bad.push(`${where}, ${name}: a janela inteira rola ${tall}px`)
      if (name === 'aba 3' && !(await js(`!!document.querySelector('.studio-reel')`))) throw new Error('O Estúdio abriu sem a vitrine: a medida não vale.')
      // Título de página e nome por cima dos cards de imagem: inteiros, em toda página.
      const words = await js(`[...document.querySelectorAll('.page h1, .studio-hero h1, .studio-name, .agent-suggestions .cap span, .set-tabs button, .chips button')].filter(e => e.offsetParent && !e.classList.contains('sr-only') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => e.innerText.trim().slice(0, 40))`)
      if (words.length) bad.push(`${where}, ${name}: cortado: ${words.join('; ')}`)
      if (name !== 'models') continue
      const total = await js(`document.querySelectorAll('.model-title b').length`)
      const cut = await js(names)
      if (cut.length) bad.push(`${where}: ${cut.length} de ${total} nomes de modelo cortados (${cut.slice(0, 3).join('; ')})`)
    }
  }
  /** A revisão dos planos na mesa: o que cada marca muda na tela, no disco e no botão da etapa seguinte. @param {string} lang */
  const review = async lang => {
    const here = (/** @type {unknown} */ ok, /** @type {string} */ text) => ok || bad.push(`${lang}, revisão: ${text}`)
    const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); e.click() })()`)
    const saved = async () => (await sleep(1100), JSON.parse(readFileSync(filmFile, 'utf8')))
    const scan = async (/** @type {string} */ where) => {
      await js(SETTLE)
      for (const x of await js(SCAN)) bad.push(`${lang}, ${where}: ${x}`)
    }
    const verdict = (/** @type {number} */ n) => `.desk-verdict .btn:nth-of-type(${n})`
    const next = () => js(`document.querySelector('.desk-next').innerText`)
    // Do disco, como na primeira vez: a tela guarda o filme aberto na memória.
    writeFileSync(filmFile, JSON.stringify(filmDoc))
    await js('location.reload()')
    await sleep(1500)
    await waitFor('app de volta', '!!document.querySelector(".foot .ready")', 60)
    await open('.top [role=tab]:nth-of-type(4)')
    await js(`document.querySelector('.studio-back')?.click()`)
    await waitFor('filme da prova', `!!document.querySelector('.studio-project')`, 20)
    await click('.studio-project')
    await waitFor('mesa', `document.querySelectorAll('.desk-card').length === 3`, 15)
    await click('.desk-slot:nth-child(1) .desk-card')
    await waitFor('revisão do plano', `document.querySelectorAll('.desk-verdict .btn').length === 3`, 10)
    here(await js(`document.querySelectorAll('.desk-mark').length === 1 && !!document.querySelector('.desk-slot:nth-child(3) .desk-mark[data-mark=old]')`), 'só o plano 3 deveria estar desatualizado')
    here(/^\D*3\D*$/.test(await next()), `o botão da etapa deveria refazer só o plano 3: ${await next()}`)
    await click(verdict(1))
    await waitFor('aprovado', `!!document.querySelector('.desk-slot:nth-child(1) .desk-mark[data-mark=ok]')`, 5)
    await click(verdict(2))
    await waitFor('recusado', `!!document.querySelector('.desk-slot:nth-child(1) .desk-mark[data-mark=no]')`, 5)
    const doc = await saved()
    here(doc.marks[doc.clips[0]] === 'no' && doc.clips.every(Boolean) && doc.frames.every(Boolean), 'recusar deveria marcar no disco sem tirar nada')
    if (FAKE) {
      for (const x of await js(FINE)) bad.push(`${lang}, revisão: ${x}`)
      const tops = await js(`[...document.querySelectorAll('.desk-card')].map(c => Math.round(c.getBoundingClientRect().top))`)
      here(new Set(tops).size === 1, `os cartões dos planos começam em alturas diferentes: ${tops}`)
    }
    await click('.desk-made summary')
    await sleep(200)
    here(await js(`document.querySelectorAll('.desk-made[open] dd').length >= 4`), 'como foi feito está vazio')
    await scan('mesa com a revisão')
    await js(`document.querySelector('.desk-verdict').scrollIntoView({ block: 'center' })`)
    await shot(`revisao-mesa-${lang}`)
    await click(verdict(3))
    await waitFor('comparação', `document.querySelectorAll('.studio-compare[open] figure video').length === 2`, 5)
    await sleep(500)
    await scan('comparação')
    here(await js(`(() => { const b = document.querySelector('.studio-compare-body'); return b.scrollWidth <= b.clientWidth + 1 })()`), 'a comparação rola de lado')
    await shot(`revisao-comparar-${lang}`)
    await click('.studio-compare .btn.primary')
    await sleep(300)
    const after = await saved()
    here(after.clips[0] === filmDoc.plan.shots[0].versions?.[0].clip && after.plan.shots[0].versions.some((/** @type {any} */ x) => x.clip === doc.clips[0]) && !after.marks[after.clips[0]], 'usar a outra versão deveria trocar as duas e tirar a recusa')
    await click('.desk-slot:nth-child(3) .desk-card')
    await sleep(300)
    await scan('plano desatualizado')
    await js(`document.querySelector('.desk-verdict').scrollIntoView({ block: 'center' })`)
    await shot(`revisao-velho-${lang}`)
    // Aprovar o desatualizado é ficar com ele: tudo pronto, e recusar um volta à etapa dos vídeos, só com ele.
    const full = await next()
    await click(verdict(1))
    await sleep(200)
    here((await next()) !== full && (await js(`document.querySelectorAll('.desk-steps li[data-state=done]').length`)) === 3, `com o velho aprovado, só falta montar: ${await next()}`)
    await click(verdict(2))
    await sleep(200)
    here(/^\D*3\D*$/.test(await next()) && (await js(`document.querySelectorAll('.desk-steps li[data-state=done]').length`)) === 2, `recusado, o vídeo dele volta a faltar: ${await next()}`)
    await js(`document.querySelector('.studio-back')?.click()`)
    await broken('revisão')
  }
  /** O que sai com o filme pronto: o desenho das legendas, o .srt e a capa ao lado dele. @param {string} lang */
  const extras = async lang => {
    const here = (/** @type {unknown} */ ok, /** @type {string} */ text) => ok || bad.push(`${lang}, legenda e capa: ${text}`)
    const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); e.click() })()`)
    const scan = async (/** @type {string} */ where) => {
      await js(SETTLE)
      for (const x of await js(SCAN)) bad.push(`${lang}, ${where}: ${x}`)
    }
    const ink = (/** @type {string} */ sel) => js(`(() => { const c = document.querySelector(${JSON.stringify(sel)}); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 7; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) >>> 0; return h })()`)
    const files = () => readdirSync(path.join(home, 'resultados'), { recursive: true }).map(String)
    const film = filmDoc.plan.shots[0].versions?.[0].clip
    // A pasta de resultados da prova começa vazia em cada idioma: o nome da pasta de vídeos muda com ele.
    rmSync(path.join(home, 'resultados'), { recursive: true, force: true })
    mkdirSync(path.join(home, 'resultados'))
    const plan = { ...filmDoc.plan, shots: filmDoc.plan.shots.map((s, i) => (i === 1 ? { ...s, size: 'close', line: { who: 'c1', text: 'Foi você quem escreveu?' } } : s)) }
    writeFileSync(filmFile, JSON.stringify({ ...filmDoc, plan, marks: {}, film }))
    await js('location.reload()')
    await sleep(1500)
    await waitFor('app de volta', '!!document.querySelector(".foot .ready")', 60)
    await open('.top [role=tab]:nth-of-type(4)')
    await js(`document.querySelector('.studio-back')?.click()`)
    await waitFor('filme da prova', `!!document.querySelector('.studio-project')`, 20)
    await click('.studio-project')
    await waitFor('filme pronto com os quatro botões', `document.querySelectorAll('.film-files .btn').length === 4 && document.querySelectorAll('.caption-styles canvas').length === 4`, 15)
    await sleep(500)
    const looks = [await ink('.caption-styles button:nth-child(1) canvas'), await ink('.caption-styles button:nth-child(2) canvas'), await ink('.caption-styles button:nth-child(3) canvas'), await ink('.caption-styles button:nth-child(4) canvas')]
    here(new Set(looks).size === 4, 'os quatro desenhos de legenda deveriam ser diferentes')
    await scan('filme pronto')
    await js(`document.querySelector('.caption-styles').scrollIntoView({ block: 'center' })`)
    await shot(`legenda-estilos-${lang}`)
    await click('.film-files .btn:nth-of-type(2)')
    await waitFor('legenda salva', `/\\.srt$/.test(document.querySelector('.film-files [role=status]').innerText)`, 10)
    const srts = files().filter(f => f.endsWith('.srt'))
    here(srts.length === 1 && readFileSync(path.join(home, 'resultados', srts[0]), 'utf8') === '1\r\n00:00:00,500 --> 00:00:02,250\r\nFoi você quem escreveu?\r\n', `arquivos de legenda: ${srts}`)
    await click('.film-files .btn:nth-of-type(1)')
    await waitFor('janela da capa', `!!document.querySelector('.film-cover[open] canvas')`, 5)
    await sleep(700)
    here(await js(`document.querySelector('.film-cover-shots button:nth-child(2)').getAttribute('aria-pressed') === 'true'`), 'a capa deveria começar no plano de perto')
    await scan('capa')
    here(await js(`(() => { const b = document.querySelector('.film-cover-body'); return b.scrollWidth <= b.clientWidth + 1 })()`), 'a capa rola de lado')
    await shot(`capa-${lang}`)
    const first = await ink('.film-cover canvas')
    await click('.film-cover-shots button:nth-child(3)')
    await sleep(500)
    const second = await ink('.film-cover canvas')
    await js(`(() => { const t = document.querySelector('.film-cover input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(t, ''); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    await sleep(500)
    here(first !== second && second !== (await ink('.film-cover canvas')), 'trocar o plano ou tirar o título não mudou a capa')
    await click('.film-cover-side .btn.primary')
    await waitFor('capa salva', `/\\.jpg$/.test(document.querySelector('.film-files [role=status]').innerText)`, 15)
    const covers = files().filter(f => f.endsWith('.jpg'))
    here(covers.length === 1 && readFileSync(path.join(home, 'resultados', covers[0])).includes('compositeWithTrainedAlgorithmicMedia'), `capas: ${covers}`)
    await scan('depois de salvar')
    await click('.caption-styles button:nth-child(3)')
    await sleep(1200)
    const doc = JSON.parse(readFileSync(filmFile, 'utf8'))
    here(doc.cut?.captionStyle === 'yellow' && !doc.film, 'trocar o desenho deveria pedir a montagem de novo')
    await js(`document.querySelector('.studio-back')?.click()`)
    await broken('legenda e capa')
  }
  /** As histórias prontas do Drama curto: escolher uma, a duração acompanhar, e perguntar antes de tirar o que a pessoa escreveu. @param {string} lang */
  const stories = async lang => {
    const here = (/** @type {unknown} */ ok, /** @type {string} */ text) => ok || bad.push(`${lang}, histórias: ${text}`)
    const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); e.click() })()`)
    const idea = () => js(`document.querySelector('#studio-idea').value`)
    const lengths = '.director-start .studio-composer-foot .tabs:nth-of-type(2) button'
    await open('.top [role=tab]:nth-of-type(4)')
    await js(`document.querySelector('.studio-back')?.click()`)
    await waitFor('cartões do Estúdio', `document.querySelectorAll('.studio-card').length === 5`, 20)
    await js(`document.querySelectorAll('.studio-card')[2].click()`)
    await waitFor('página do Drama', `!!document.querySelector('.director-start[data-kind=drama] .studio-composer')`, 15)
    await js(`(() => { const t = document.querySelector('#studio-idea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ''); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    await sleep(200)
    for (const x of await js(SCAN)) bad.push(`${lang}, Drama sem história: ${x}`)
    await click('.director-start .studio-chip')
    await waitFor('lista de histórias', `document.querySelectorAll('.studio-picker[open] .studio-stories button').length === 10`, 10)
    await sleep(500)
    for (const x of await js(SCAN)) bad.push(`${lang}, histórias: ${x}`)
    here(await js(`(() => { const u = document.querySelector('.studio-stories'); return u.scrollWidth <= u.clientWidth + 1 })()`), 'a lista rola de lado')
    await shot(`historias-lista-${lang}`)
    await click('.studio-stories li:nth-child(3) button')
    await sleep(500)
    const text = await idea()
    here(text.split('\n').length === 5 && /^22–30 /m.test(text) && !(await js(`!!document.querySelector('.studio-picker[open]')`)), `o campo ficou com: ${text}`)
    here(await js(`document.querySelectorAll('${lengths}')[2].getAttribute('aria-pressed') === 'true'`), 'a duração sugerida não foi escolhida')
    here(await js(`(() => { const t = document.querySelector('#studio-idea'); return t.scrollHeight <= t.clientHeight + 1 })()`), 'a história não cabe inteira no campo')
    await clash(lang, 'Drama com história')
    await shot(`historias-campo-${lang}`)
    // Sem mudança, a história acompanha a duração; mudada, ela é da pessoa e fica como está.
    await js(`document.querySelectorAll('${lengths}')[0].click()`)
    await sleep(300)
    here(/–15 /.test(await idea()), 'os momentos não acompanharam a duração')
    await js(`(() => { const t = document.querySelector('#studio-idea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, t.value + ' Meu texto'); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    await js(`document.querySelectorAll('${lengths}')[1].click()`)
    await sleep(300)
    const mine = await idea()
    here(mine.endsWith(' Meu texto'), 'mudar a duração mexeu no texto da pessoa')
    await click('.director-start .studio-chip')
    await sleep(500)
    await click('.studio-stories li:nth-child(1) button')
    await sleep(300)
    here((await idea()) === mine && (await js(`!!document.querySelector('.studio-picker-confirm')`)), 'trocou o texto da pessoa sem perguntar')
    for (const x of await js(SCAN)) bad.push(`${lang}, troca da história: ${x}`)
    await click('.studio-picker-confirm .btn.primary')
    await sleep(400)
    here((await idea()).split('\n').length === 5 && !(await idea()).includes('Meu texto'), 'a troca confirmada não aconteceu')
    await js(`document.querySelector('.studio-back')?.click()`)
    await broken('histórias')
  }
  /** O alinhamento: a mesma margem esquerda em toda página, um desenho só do botão que cria, doze abas de fluxo legíveis, os começos do Agente e o nome da placa à vista. */
  const grid = async () => {
    await open('.top [role=tab]:nth-of-type(3)')
    await waitFor('editor', `!!document.querySelector('.flow-tab-new')`, 20)
    for (let i = 0; i < 12; i++) {
      await js(`document.querySelector('.flow-tab-new').click()`)
      await sleep(120)
    }
    const box = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); const r = e.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width) } })()`)
    for (const [w, h] of [[1440, 900], [1120, 700], [960, 640]]) {
      const here = (/** @type {unknown} */ ok, /** @type {string} */ text) => ok || bad.push(`${w}x${h}, alinhamento: ${text}`)
      await size(w, h)
      await sleep(500)
      const { left } = await box('main.work')
      here((await box('.foot-name')).width >= 50, `o nome da placa ficou com ${(await box('.foot-name')).width}px`)
      const tabs = await js(`[...document.querySelectorAll('.flow-tab')].map(t => { const s = t.querySelector('span'); return Math.min(s.scrollWidth, 60) - s.clientWidth })`)
      if (tabs.length !== 12) throw new Error(`Abas abertas: ${tabs.length}; eram para ser 12.`)
      here(tabs.every((/** @type {number} */ x) => x <= 0), `nome de aba espremido (${tabs})`)
      const [strip, plus, on] = [await box('.flow-tabs'), await box('.flow-tab-new'), await box('.flow-tab[data-on]')]
      here(plus.right <= strip.right + 1 && on.left >= strip.left && on.right <= plus.left + 1, 'a aba aberta ou o + saiu da vista')
      for (const [name, sel, what] of [['Início', '.nav-item:has([data-icon=home])', '.stage'], ...['history', 'models', 'agent', 'settings', 'templates'].map(i => [i, `.nav-item:has([data-icon=${i}])`, '.page h1'])]) {
        await open(sel)
        here((await box(what)).left === left + 28, `${name} começa a ${(await box(what)).left - left}px da lateral, e não a 28`)
        if (name !== 'agent') continue
        // O cartão que baixa o modelo de texto só existe em quem ainda não tem um, e o motor de mentira não tem.
        await js(`document.querySelector('.agent-need')?.style.setProperty('display', 'none')`)
        here((await box('.agent-suggestions')).bottom <= h - 24, `os começos do Agente terminam em ${(await box('.agent-suggestions')).bottom}px`)
      }
      const looks = new Set()
      for (const [sel, button] of [['.nav-item:has([data-icon=home])', '.composer .btn.primary'], ['.top [role=tab]:nth-of-type(4)', '.studio-write'], ...['carousel', 'sound', 'cloud'].map(i => [`.nav-item:has([data-icon=${i}])`, '.studio-write'])]) {
        await open(sel)
        looks.add(await js(`(() => { const e = document.querySelector('${button}'), c = getComputedStyle(e); return [e.offsetWidth, c.borderRadius, c.fontSize, c.fontWeight].join(' ') })()`))
        // Trabalhando, o anel aparece no lugar do ícone.
        const ring = await js(`(() => { const e = document.querySelector('${button}'); e.setAttribute('aria-busy', 'true'); const r = [getComputedStyle(e, '::before').display, getComputedStyle(e.querySelector('svg')).display].join(); e.removeAttribute('aria-busy'); return r })()`)
        here(ring === 'inline-block,none', `${button} trabalhando mostra (anel, ícone): ${ring}`)
      }
      here(looks.size === 1, `o botão que cria tem ${looks.size} desenhos: ${[...looks].join(' | ')}`)
      await open('.top [role=tab]:nth-of-type(3)')
      await sleep(400)
    }
    await js(`Object.keys(localStorage).filter(k => k.startsWith('frames.flow')).forEach(k => localStorage.removeItem(k))`)
    // O editor relê as abas ao abrir.
    await js('location.reload()')
    await sleep(1500)
    await waitFor('app de volta', '!!document.querySelector(".foot .ready")', 60)
  }
  /** Os Ajustes finos pelo teclado, o anel do campo de texto e os nomes das colunas de Modelos com a página rolada. */
  const keys = async () => {
    const here = (/** @type {unknown} */ ok, /** @type {string} */ text) => ok || bad.push(`teclado: ${text}`)
    const press = async (/** @type {string} */ key) => {
      for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: key === 'Enter' ? 13 : 27, ...(type === 'keyDown' && key === 'Enter' ? { text: '\r' } : {}) })
      await sleep(400)
    }
    await open('.nav-item:has([data-icon=home])')
    const button = '.composer-row [aria-expanded]:not([popovertarget])'
    await js(`document.querySelector('${button}').focus()`)
    await press('Enter')
    here(await js(`!!document.activeElement.closest('.panel')`), 'abrir os Ajustes finos não leva o foco para dentro deles')
    await js(`document.querySelector('.panel input[type=range]').focus()`)
    await press('Escape')
    here(await js(`document.activeElement === document.querySelector('${button}') && document.activeElement.getAttribute('aria-expanded') === 'false'`), 'fechar os Ajustes finos perde o foco')
    await js(`document.querySelector('.composer textarea').focus()`)
    here(await js(`getComputedStyle(document.querySelector('.composer')).outlineStyle === 'solid'`), 'o campo de texto não mostra o foco')
    await open('.nav-item:has([data-icon=models])')
    await down()
    await sleep(300)
    const [head, bar] = await js(`[document.querySelector('.models-head'), document.querySelector('.top')].map(e => { const r = e.getBoundingClientRect(); return [r.top, r.bottom] })`)
    here(head[0] >= bar[1] - 8 && head[0] < bar[1] + 24, `os nomes das colunas de Modelos ficaram em ${Math.round(head[0])}px`)
  }
  for (const [w, h] of SIZES) {
    await size(w, h)
    await sleep(400)
    await check(`${w}x${h}`, some)
  }
  // 3. Idiomas, na janela mínima.
  await size(1120, 700)
  for (const lang of TONGUES) {
    await open('.nav-item:has([data-icon=settings])')
    await waitFor('idioma', '!!document.querySelector(".field.lang select")', 10)
    await js(`(() => { const s = document.querySelector('.field.lang select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${lang}'); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
    await waitFor(lang, `document.documentElement.lang === '${lang}'`, 20)
    await check(lang, some)
    if (some.some(([n]) => n === 'aba 3')) await review(lang)
    if (some.some(([n]) => n === 'aba 3')) await extras(lang)
    if (some.some(([n]) => n === 'aba 3')) await stories(lang)
    if (lang === 'pt-BR') for (const [name, sel] of [['modelos', '.nav-item:has([data-icon=models])'], ['estudio', '.top [role=tab]:nth-of-type(4)'], ['som', '.nav-item:has([data-icon=sound])'], ['ajustes', '.nav-item:has([data-icon=settings])'], ['fluxos', '.nav-item:has([data-icon=templates])']]) {
      await open(sel)
      await sleep(900)
      await shot(`paginas-${name}`)
    }
  }
  if (FAKE) {
    await keys()
    await grid()
    await size(1120, 700)
    // O campo Evitar só aparece no modelo que o segue: o Z-Image Turbo (CFG 1) o ignora, o checkpoint não.
    await open('.nav-item:has([data-icon=home])')
    await tune(js)
    const level = (/** @type {number} */ n) => js(`document.querySelectorAll('.tabs.slide.wide > button[aria-pressed]')[${n}].click()`)
    const pick = (/** @type {string} */ like) => js(`(() => { const s = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => /z_image/.test(o.value))); const o = [...s.options].find(o => ${like}.test(o.value)); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, o.value); s.dispatchEvent(new Event('change', { bubbles: true })); return o.value })()`)
    const first = await js(`[...document.querySelectorAll('select')].find(s => [...s.options].some(o => /z_image/.test(o.value))).value`)
    await pick('/z_image/')
    await level(1)
    await waitFor('sem o campo Evitar', `!!document.querySelector('[data-no-avoid]') && !document.querySelector('textarea[placeholder="blurry, low quality"]')`, 10)
    await shot('smoke-sem-evitar')
    await level(0)
    await sleep(200)
    await pick('/juggernaut/')
    await level(1)
    await waitFor('com o campo Evitar', `!document.querySelector('[data-no-avoid]') && !!document.querySelector('textarea[placeholder="blurry, low quality"]')`, 10)
    await level(0)
    await sleep(200)
    await pick(`/^${first.replace(/[.]/g, '[.]')}$/`)
    // Do pedido ao Histórico, com o motor de mentira: a fila, o andamento, o arquivo guardado e o resultado no palco.
    await open('.nav-item:has([data-icon=home])')
    await js(`(() => { const t = document.querySelector('.composer textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'a red fox'); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    await sleep(300)
    await js(`document.querySelector('.composer .btn.primary').click()`)
    await waitFor('imagem no palco', `[...document.querySelectorAll('main.work img')].some(i => i.src.includes('Frames_00001_') && i.naturalWidth > 0)`, 60)
    const [made] = JSON.parse(readFileSync(path.join(home, 'data', 'frames-history.json'), 'utf8'))
    if (made.file !== 'Frames_00001_.png' || made.prompt !== 'a red fox') throw new Error(`O Histórico não guardou a imagem: ${JSON.stringify(made).slice(0, 200)}`)
    // O arquivo e a cópia na pasta de resultados saem com a marca de origem, e abrem.
    for (const f of [path.join(home, 'data', 'output', made.file), made.saved]) if (!f || !readFileSync(f).includes('digitalsourcetype/trainedAlgorithmicMedia')) throw new Error(`Sem a marca de origem: ${f}`)
    await broken('gerar')
    await shot('smoke-gerada')
    // A placa encheu: o app refaz menor, diz o que mudou e guarda o pedido que deu certo. Com dois resultados parecidos, diz o tempo.
    writeFileSync(path.join(home, 'engine-frames', 'full.json'), JSON.stringify({ pixels: 700_000 }))
    if (await js(`!!document.querySelector('.pace')`)) throw new Error('Tempo estimado com um resultado só.')
    await js(`document.querySelector('.composer .btn.primary').click()`)
    await waitFor('imagem refeita menor', `!!document.querySelector('.caption-smaller')`, 60)
    rmSync(path.join(home, 'engine-frames', 'full.json'))
    const [again] = JSON.parse(readFileSync(path.join(home, 'data', 'frames-history.json'), 'utf8'))
    if (again.smaller?.join() !== 'draft' || again.width >= made.width || again.params?.request?.quality !== 'draft') throw new Error(`Não refez em Rascunho: ${JSON.stringify(again).slice(0, 300)}`)
    await waitFor('tempo estimado', `!!document.querySelector('.pace')`, 10)
    await broken('refeita menor')
    await shot('smoke-refeita-menor')
    // Um fluxo pronto com duração abre no modo simples.
    await open('.nav-item:has([data-icon=templates])')
    await waitFor('fluxo de vídeo na lista', `!!document.querySelector('main button[aria-label*="ltx2 3 t2v"]')`, 15)
    await js(`document.querySelector('main button[aria-label*="ltx2 3 t2v"]').click()`)
    await waitFor('fluxo aberto', `!!document.querySelector('.composer textarea') && document.querySelectorAll('.top [role=tab]')[1].getAttribute('aria-selected') === 'true'`, 20)
    await broken('fluxo com duração')
    await shot('smoke-fluxo-duracao')
    // Sem o modelo de vídeo: a tela de baixar diz antes se ele cabe na placa.
    const [weights] = readdirSync(path.join(home, 'data', 'models', 'diffusion_models')).filter(f => /wan2\.2_ti2v_5B/i.test(f))
    rmSync(path.join(home, 'data', 'models', 'diffusion_models', weights))
    await cdp('Page.reload')
    await waitFor('a janela de volta', `!!document.querySelector('.foot .ready')`, 60)
    await js(`document.querySelectorAll('.top [role=tab]')[1].click()`)
    await waitFor('a tela de baixar o vídeo com o aviso da placa', `document.querySelectorAll('.notice p').length >= 2 && !!document.querySelector('.notice .btn.primary')`, 15)
    await broken('baixar o vídeo')
    await shot('smoke-baixar-video')
    await open('.nav-item:has([data-icon=home])')
    // Referências: a foto do PC que entra como pessoa pede a autorização; como estilo, não.
    await tune(js)
    const { root } = await cdp('DOM.getDocument', { depth: 0 })
    const { nodeId } = await cdp('DOM.querySelector', { nodeId: root.nodeId, selector: '.refs-field input[type=file]' })
    await cdp('DOM.setFileInputFiles', { nodeId, files: [path.join(home, 'data', 'output', made.file)] })
    await waitFor('foto nas Referências', `!!document.querySelector('.refs-field .refs select')`, 15)
    if (await js(`!!document.querySelector('.refs-field [data-consent]')`)) throw new Error('Foto de estilo não deveria pedir autorização.')
    await js(`(() => { const s = document.querySelector('.refs-field .refs select'); s.value = 'character'; s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
    await waitFor('autorização da pessoa', `!!document.querySelector('.refs-field [data-consent] input')`, 10)
    await js(`document.querySelector('.refs-field [data-consent]').scrollIntoView({ block: 'center' })`)
    await broken('autorização')
    await shot('smoke-autorizacao')
  }
  if (bad.length) throw new Error(`\n  ${[...new Set(bad)].join('\n  ')}`)
  console.log(`verify:pages: ok (${all.length} telas, ${SIZES.length} tamanhos, ${TONGUES.length} idiomas)`)
} catch (err) {
  console.error('verify:pages: FALHOU -', /** @type {Error} */ (err).message)
  // Sem placa nem PC à mão (no GitHub), o fim do registro do app é o que diz o porquê.
  const log = path.join(home, 'data', 'logs', 'frames.log')
  if (FAKE && existsSync(log)) console.error(`Fim do registro do app:\n${readFileSync(log, 'utf8').trim().split('\n').slice(-15).join('\n')}`)
  process.exitCode = 1
} finally {
  app?.close()
  await sleep(4000)
  clean()
}

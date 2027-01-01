// Prova da instalação do motor no app real (Install.tsx, installpace.mjs), em pastas de dados à parte.
// 1. de verdade: um PC sem nada instala o Frames Engine do começo ao fim. O código vem do GitHub e os pacotes do cache do uv deste PC (por
//    atalho): se o PyTorch não estiver nele, a prova para antes de baixar 1,9 GB, a não ser com --download. O andamento só cresce, passa pelos
//    quatro passos, e a cena entra na moldura do Início;
// 2. a tela, com os passos mandados pelo canal de verdade e o motor segurado: download, internet parada, gravação no disco, atualização, o
//    fim medido contra a moldura, os 8 idiomas em três tamanhos sem nada se bater, sem WebGL e com movimento reduzido.
// 0. o aviso de driver da NVIDIA velho e os quatro da pasta de dados, antes de baixar qualquer coisa: a mensagem e os botões, nos 8 idiomas na
//    janela mínima.
// Uso: npm run verify:install [-- --only aviso|real|tela] [-- --download]
import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { enginePaths, engineKind, framesHome } from '../src/engine/install.mjs'
import { overall } from '../src/engine/installpace.mjs'
import { connect, launch, sleep } from './cdp.mjs'
import { SCAN } from './overlap.mjs'

const real = framesHome()
const home = `${real}-install`
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : ''
const LANGS = ['en', 'pt-BR', 'es', 'fr', 'de', 'ru', 'zh-CN', 'ja']
const INSPECT = 9334
const kind = engineKind(process.env, real)
const links = [path.join(home, 'cache', 'uv'), enginePaths(home, kind).engine]
const clean = () => {
  for (const l of links) if (lstatSync(l, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(l)
  rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 })
}
/** @param {unknown} ok @param {string} text @param {string} [more] */
const check = (ok, text, more = '') => {
  if (!ok) throw new Error(`${text} ${more}`)
  console.log(`ok: ${text} ${more}`)
}
/** @type {any} */
let app
/** @type {any} */
let host
const js = (/** @type {string} */ code) => app.js(code)
const LISTEN = `window.falhas = []; addEventListener('error', e => falhas.push(e.message)); addEventListener('unhandledrejection', e => falhas.push(String(e.reason))); (e => (console.error = (...a) => { falhas.push(a.map(String).join(' ')); e(...a) }))(console.error)`
const state = `(() => { const r = document.querySelector('.install'); if (!r) return null; return { pct: Number(r.querySelector('[role=progressbar]').getAttribute('aria-valuenow')), title: r.querySelector('h1').textContent, text: r.querySelector('p').textContent, sad: r.querySelector('.cue-run').hasAttribute('data-waiting') } })()`
const size = (/** @type {number} */ width, /** @type {number} */ height) => app.cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
/** Onde a cena está na janela, já com o corte (o navegador encurta os quatro lados iguais; o raio do canto fica de fora). */
const cutBox = `(() => { const c = document.querySelector('.install-scene'); if (!c) return null; const m = new DOMMatrix(getComputedStyle(c).transform), q = (c.style.clipPath.split('round')[0].match(/-?[\\d.]+/g) ?? [0]).map(Number), i = [q[0], q[1] ?? q[0], q[2] ?? q[0], q[3] ?? q[1] ?? q[0]]; return { l: m.e + i[3] * m.a, t: m.f + i[0] * m.a, r: m.e + (c.clientWidth - i[1]) * m.a, b: m.f + (c.clientHeight - i[2]) * m.a } })()`
const frameBox = `(() => { const b = document.querySelector('.app[data-home] .opening')?.getBoundingClientRect(); return b && { l: b.left, t: b.top, r: b.right, b: b.bottom } })()`

mkdirSync('.verify', { recursive: true })
clean()
try {
  if (!only || only === 'aviso') {
    Object.assign(process.env, { FRAMES_HOME: home, FRAMES_LANG: '', FRAMES_TEST_PREFLIGHT: 'driver' })
    app = await launch()
    delete process.env.FRAMES_TEST_PREFLIGHT
    await app.waitFor('a página abrir', `!!window.api`, 20)
    for (const l of LANGS) {
      await js(`window.api.setLang('${l}')`)
      await js(`setTimeout(() => location.reload(), 20)`)
      await sleep(1500)
      await size(1120, 700)
      await app.waitFor(`${l}: aviso do driver`, `document.querySelectorAll('.notice .notice-actions .btn').length === 2`, 20)
      await sleep(300)
      const T = l === 'en' ? {} : JSON.parse(readFileSync(`src/locales/${l}.json`, 'utf8'))
      const title = 'Update your graphics card driver'
      const text = await js(`document.querySelector('.notice').innerText`)
      check(text.includes(T[title] ?? title) && text.includes('566.36') && text.includes('580'), `${l}: diz a versão que tem e a que precisa`)
      const bad = await js(SCAN)
      check(!bad.length, `${l}: nada se bate`, bad.join(' | '))
      check(await js(`document.querySelector('.foot').getBoundingClientRect().right <= document.querySelector('.top-end > .reading').getBoundingClientRect().left && document.querySelector('.foot-vram').getBoundingClientRect().right <= document.querySelector('.foot').getBoundingClientRect().right + 1`), `${l}: o estado no topo não encosta na Fila`)
      if (l === 'pt-BR' || l === 'de') await app.shot(`instala-driver-${l}`)
    }
    await js(`document.querySelector('.notice-actions .btn').click()`)
    await app.waitFor('Tentar de novo confere outra vez', `document.querySelectorAll('.notice .notice-actions .btn').length === 2`, 10)
    check(!existsSync(enginePaths(home, kind).engine), 'nada foi baixado')
    app.close()
    app = null
    await sleep(3000)
    clean()

    // A pasta de dados (datahome.mjs): o disco desligado, a de outra conta do Windows e a de um pendrive.
    const FOLDER = { missing: ['The drive with your files is not connected', 'E:\\Frames', 2], moved: ['Your files may be in another folder', 'G:\\Frames', 2], drive: ['The drive with your files is not connected', 'E:\\Frames', 2], locked: ['Is this folder yours?', 'D:\\Frames', 2], folder: ['A FramesUI folder was left aside', 'F:\\Frames', 1] }
    for (const [problem, [title, where, buttons]] of Object.entries(FOLDER)) {
      process.env.FRAMES_TEST_PREFLIGHT = problem
      app = await launch()
      delete process.env.FRAMES_TEST_PREFLIGHT
      await app.waitFor('a página abrir', `!!window.api`, 20)
      for (const l of LANGS) {
        await js(`window.api.setLang('${l}')`)
        await js(`setTimeout(() => location.reload(), 20)`)
        await sleep(800)
        await size(1120, 700)
        await app.waitFor(`${l}: ${problem}`, `document.querySelectorAll('.notice .notice-actions .btn').length === ${buttons}`, 20)
        await sleep(300)
        const T = l === 'en' ? {} : JSON.parse(readFileSync(`src/locales/${l}.json`, 'utf8'))
        const text = await js(`document.querySelector('.notice').innerText`)
        const bad = await js(SCAN)
        check(text.includes(T[title] ?? title) && text.includes(where) && !bad.length, `${l}: ${problem}, com a pasta, e nada se bate`, bad.join(' | '))
        if (l === 'pt-BR' || (l === 'de' && problem === 'locked')) await app.shot(`instala-pasta-${problem}-${l}`)
      }
      app.close()
      app = null
      await sleep(3000)
      clean()
    }
  }

  if (!only || only === 'real') {
    mkdirSync(path.join(home, 'cache'), { recursive: true })
    const cache = path.join(real, 'cache', 'uv')
    if (existsSync(cache)) symlinkSync(cache, links[0], 'junction')
    Object.assign(process.env, { FRAMES_HOME: home, FRAMES_LANG: 'pt-BR', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })
    delete process.env.FRAMES_ENGINE
    const from = Date.now()
    app = await launch()
    await js(LISTEN)
    await app.waitFor('tela da instalação', `!!document.querySelector('.install')`, 60)
    const log = path.join(home, 'data', 'logs', 'frames.log')
    /** @type {{ at: number, pct: number, title: string, text: string }[]} */
    const seen = []
    let shots = 0
    for (;;) {
      const s = await js(state)
      if (!s) break
      const before = seen.at(-1)
      if (!before || before.pct !== s.pct || before.title !== s.title || before.text !== s.text) {
        seen.push({ at: (Date.now() - from) / 1000, ...s })
        if (!before || before.title !== s.title) await app.shot(`instala-real-${shots++}`)
      }
      if (!process.argv.includes('--download') && existsSync(log) && /Downloading https:\/\/\S*torch/.test(readFileSync(log, 'utf8'))) throw new Error('O PyTorch não está no cache do uv: são uns 2 GB. Rode com --download para baixar.')
      if (await js(`!!document.querySelector('.notice .detail')`)) throw new Error(`A instalação falhou: ${await js(`document.querySelector('.notice .detail').textContent`)}`)
      if (Date.now() - from > 45 * 60_000) throw new Error('45 minutos sem terminar.')
      await sleep(120)
    }
    for (const s of seen) console.log(`  ${s.at.toFixed(1).padStart(6)} s  ${String(s.pct).padStart(3)}%  ${s.title} | ${s.text}`)
    check(seen.every((s, i) => !i || s.pct >= seen[i - 1].pct), 'instalação de verdade: o andamento só cresce')
    const titles = [...new Set(seen.map(s => s.title))]
    check(titles.length >= 6 && titles.some(t => /PyTorch/.test(t)) && titles.some(t => /bibliotecas/i.test(t)), 'passou pelos quatro passos, ligou e avisou', titles.join(' > '))
    check(seen.filter(s => s.title === titles[0]).some(s => s.pct > 0) || seen.some(s => s.pct > 0 && s.pct < 5), 'o passo 1 já anda por dentro')
    check(seen.at(-1)?.pct === 100, 'terminou em 100%')
    check(await js(`!!document.querySelector('.app[data-home] .opening canvas') && !!document.querySelector('.foot .ready')`), 'o Início está aberto, com o motor ligado')
    await sleep(600)
    await app.shot('instala-real-fim')
    check(!(await js('falhas')).length, 'nenhum erro na janela', JSON.stringify(await js('falhas')))
    app.close()
    app = null
    await sleep(6000)
    clean()
  }

  if (!only || only === 'tela') {
    const { data, engine } = enginePaths(home, kind)
    for (const d of ['output', 'input', 'models']) mkdirSync(path.join(data, d), { recursive: true })
    symlinkSync(enginePaths(real, kind).engine, engine, 'junction')
    writeFileSync(path.join(data, 'frames-history.json'), '[]')
    Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind, FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })
    app = await launch([`--inspect=${INSPECT}`])
    host = await connect((await (await fetch(`http://127.0.0.1:${INSPECT}/json`)).json())[0])
    await app.waitFor('app aberto', `!!document.querySelector('.foot .ready')`, 240)
    const E = `process.getBuiltinModule('module').createRequire(process.cwd() + '/x.js')('electron')`
    // O motor fica segurado: a janela recarrega e espera por ele até a prova soltar.
    await js(`window.api.boot().then(i => (window.info = JSON.stringify(i)))`)
    const info = await js('window.info')
    await host.js(`(() => { const { ipcMain } = ${E}; ipcMain.removeHandler('frames:boot'); ipcMain.handle('frames:boot', () => new Promise(ok => { globalThis.solta = () => ok(${info}) })) })()`)
    const send = (/** @type {string} */ channel, /** @type {unknown} */ value) => host.js(`(() => { for (const w of ${E}.BrowserWindow.getAllWindows()) w.webContents.send(${JSON.stringify(channel)}, ${JSON.stringify(value)}) })()`)
    const step = (/** @type {number} */ n, /** @type {string} */ label, /** @type {number | null} */ part, detail = '', halted = false) => send('frames:install-step', { n, total: 4, label, part, share: overall(n, part ?? 0), detail, halted })
    const reload = async () => {
      await js(`setTimeout(() => location.reload(), 20)`)
      await sleep(1600)
      await app.waitFor('tela de espera', `!!document.querySelector('.notice .cue')`, 30)
      await js(LISTEN)
    }
    const lang = async (/** @type {string} */ l) => {
      await js(`window.api.setLang('${l}')`)
      await reload()
    }

    // ---- a tela, passo a passo
    await lang('pt-BR')
    await size(1536, 816)
    check(!(await js(`!!document.querySelector('.install')`)), 'só ligando o motor, a tela da instalação não aparece')
    await send('frames:phase', 'installing')
    await step(1, 'Baixando o motor', 0.4, '20 de 48 MB')
    await app.waitFor('tela da instalação', `!!document.querySelector('.install')`, 5)
    await sleep(2500)
    let s = await js(state)
    check(s.pct === Math.floor(overall(1, 0.4) * 100) && s.title === 'Baixando o motor' && s.text === '20 de 48 MB', 'passo 1: a conta é a do aviso', JSON.stringify(s))
    await app.shot('instala-1')
    await step(4, 'Instalando o PyTorch da sua placa', 0.4, '1,5 de 2,9 GB · 11 MB/s · 3 min')
    await sleep(3500)
    s = await js(state)
    check(s.pct === Math.floor(overall(4, 0.4) * 100), 'passo 4: anda por dentro do passo', JSON.stringify(s))
    await app.shot('instala-3')
    await step(4, 'Instalando o PyTorch da sua placa', 0.4, '1,5 de 2,9 GB · esperando a conexão', true)
    await sleep(900)
    check((await js(state)).sad, 'internet parada: ele fica triste')
    await step(4, 'Instalando o PyTorch da sua placa', 0.9, 'Gravando no disco: 2,4 de 4,4 GB')
    await sleep(900)
    check(!(await js(state)).sad, 'a internet voltou')
    // A placa fraca é a regra: a tela não pode pesar. Quadros por segundo e o maior intervalo, com tudo se mexendo.
    const pace = await js(`new Promise(ok => { const g = []; let l = performance.now(); const t = l; (function f() { const n = performance.now(); g.push(n - l); l = n; n - t < 4000 ? requestAnimationFrame(f) : ok({ n: g.length / 4, worst: Math.max(...g.slice(3)) }) })() })`)
    check(pace.n > 50 && pace.worst < 120, 'a tela corre lisa', `${pace.n.toFixed(0)} por segundo, pior intervalo ${pace.worst.toFixed(0)} ms`)

    // ---- o fim
    await send('frames:phase', 'starting')
    await sleep(3200)
    s = await js(state)
    check(s.pct === 100 && s.title === 'Ligando o motor', 'tudo instalado: 100% e ligando', JSON.stringify(s))
    await app.shot('instala-ligando')
    await js(`window.trilha = []; (function f() { const c = ${cutBox}, h = ${frameBox}; if (c) trilha.push({ c, h }); if (document.querySelector('.install')) requestAnimationFrame(f); else window.saiu = true })()`)
    await host.js('globalThis.solta()')
    await sleep(2500)
    await app.shot('instala-encolhe')
    await app.waitFor('a tela sai', `window.saiu === true`, 8)
    const trail = await js('trilha')
    const { c, h } = trail.at(-1)
    const gap = Math.max(...['l', 't', 'r', 'b'].map(k => Math.abs(c[k] - h[k])))
    check(gap < 2, 'a cena termina exatamente na moldura do Início', `${gap.toFixed(2)} px de diferença ${JSON.stringify({ c, h })}`)
    // Na janela, o que se vê é o pedaço dentro dela.
    const wide = trail.map((/** @type {any} */ q) => Math.min(1536, q.c.r) - Math.max(0, q.c.l))
    const grow = Math.max(...wide.map((/** @type {number} */ w, /** @type {number} */ n) => (n ? w - wide[n - 1] : 0)))
    check(grow < 1, 'e só encolhe no caminho', `${grow.toFixed(2)} px`)
    await sleep(500)
    await app.shot('instala-inicio')
    check((await js(`document.querySelector('.depth')?.dataset.at`)) === '2', 'o Início abre na cena em que a instalação terminou')
    check(!(await js('falhas')).length, 'nenhum erro na janela', JSON.stringify(await js('falhas')))

    // ---- idiomas e tamanhos
    const { step1, py, torch, libs, find, disk, wait } = { step1: 'Downloading the engine', py: 'Preparing Python', torch: 'Installing PyTorch for your graphics card', libs: "Installing the engine's libraries", find: 'Finding the right packages for {0}', disk: 'Writing to the disk: {0}', wait: 'waiting for the connection' }
    /** @type {string[]} */
    const bad = []
    for (const l of LANGS) {
      await lang(l)
      const T = l === 'en' ? {} : JSON.parse(readFileSync(`src/locales/${l}.json`, 'utf8'))
      const t = (/** @type {string} */ k) => T[k] ?? k
      await send('frames:phase', 'installing')
      for (const [w, hh] of [[1120, 700], [1280, 672], [1536, 816]]) {
        await size(w, hh)
        for (const [n, label, part, detail] of /** @type {[number, string, number | null, string][]} */ ([[1, step1, 0.5, ''], [2, py, null, ''], [4, torch, null, t(find).replace('{0}', 'RTX 3050 Ti Laptop')], [4, torch, 0.5, `${t('{0} of {1} GB').replace('{0}', '1,9').replace('{1}', '2,9')} · ${t(wait)}`], [4, torch, 0.9, t(disk).replace('{0}', t('{0} of {1} GB').replace('{0}', '2,1').replace('{1}', '4,4'))], [3, libs, 0.4, '']])) {
          await step(n, t(label), part, detail)
          await sleep(260)
          // O app embaixo está coberto de propósito: só a tela da instalação conta.
          for (const x of await js(`(() => { const hid = [...document.querySelectorAll('.app > :not(.install)')]; hid.forEach(e => (e.style.visibility = 'hidden')); const r = ${SCAN}; hid.forEach(e => (e.style.visibility = '')); return r })()`)) bad.push(`${l} ${w}x${hh} passo ${n}: ${x}`)
        }
      }
      if (l === 'de' || l === 'ja' || l === 'ru') await app.shot(`instala-${l}`)
      await send('frames:phase', 'starting')
      await sleep(500)
      await host.js('globalThis.solta()')
      await app.waitFor(`${l}: a tela sai`, `!document.querySelector('.install')`, 12)
    }
    check(!bad.length, '8 idiomas em 3 tamanhos: nada se bate nem é cortado', bad.join('\n  '))

    // ---- atualização, sem WebGL e com movimento reduzido
    await lang('pt-BR')
    await size(1536, 816)
    await send('frames:phase', 'updating')
    await step(1, 'Baixando o motor', null)
    await app.waitFor('atualizando', `/ficam como estão|continuam/.test(document.querySelector('.install p')?.textContent ?? '')`, 5)
    console.log(`ok: atualização do motor: ${(await js(state)).text}`)
    await app.cdp('Page.enable')
    const plain = await app.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(g => (HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a) }))(HTMLCanvasElement.prototype.getContext)` })
    await reload()
    await send('frames:phase', 'installing')
    await step(4, 'Instalando o PyTorch da sua placa', 0.4, '1,5 de 2,9 GB')
    await app.waitFor('imagem parada', `!!document.querySelector('.install img.install-scene') && document.querySelector('.install-num')?.textContent === '${Math.floor(overall(4, 0.4) * 100)}%'`, 8)
    await sleep(900)
    await app.shot('instala-sem-webgl')
    await send('frames:phase', 'starting')
    await host.js('globalThis.solta()')
    await app.waitFor('sem WebGL a tela também sai', `!document.querySelector('.install')`, 12)
    console.log('ok: sem WebGL: a imagem parada, o número por cima, e a tela sai')
    await app.cdp('Page.removeScriptToEvaluateOnNewDocument', plain)
    await app.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    await reload()
    await send('frames:phase', 'installing')
    await step(4, 'Instalando o PyTorch da sua placa', 0.6, '2,2 de 2,9 GB')
    await sleep(1800)
    const shot = async () => (await app.cdp('Page.captureScreenshot', { format: 'png' })).data
    const [one, two] = [await shot(), (await sleep(900), await shot())]
    if (one !== two) [one, two].forEach((x, i) => writeFileSync(`.verify/instala-calma-${i}.png`, Buffer.from(x, 'base64')))
    check(one === two, 'movimento reduzido: a tela não se mexe')
    await app.shot('instala-calma')
    await send('frames:phase', 'starting')
    await host.js('globalThis.solta()')
    await app.waitFor('e sai sem animação', `!document.querySelector('.install')`, 5)
    check(!(await js('falhas')).length, 'nenhum erro na janela', JSON.stringify(await js('falhas')))
  }
  console.log('verify:install: ok')
} catch (err) {
  console.error('verify:install: FALHOU -', /** @type {Error} */ (err).message)
  if (app) await app.shot('instala-falha').catch(() => {})
  process.exitCode = 1
} finally {
  app?.close()
  await sleep(5000)
  clean()
  if (existsSync(home)) console.log(`aviso: ${home} não saiu inteira`)
}

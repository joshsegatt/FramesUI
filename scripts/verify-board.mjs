// Prova do quadro ao vivo do Agente no app real, numa pasta à parte (<FRAMES_HOME>-board, apagada no fim). Tudo na placa; nada sai do PC.
// 1. o quadro abre com o roteiro escrito, e mudar um plano em palavras não gera nada;
// 2. a câmera vai ao que está sendo feito, e larga quando a pessoa arrasta;
// 3. storyboard: mudar um plano (escolhido no quadro, ou dito) refaz só o quadro dele; pedido vago vira pergunta; plano que não existe;
// 4. filme pronto: mudar um plano refaz só o vídeo dele e monta de novo; voltar à versão de antes; parar no meio e continuar;
// 5. mudar uma folha volta à parada do elenco, com as versões guardadas; 6. esconder o quadro, e reabrir o app com tudo no lugar;
// 7. os 8 idiomas na janela mínima e em mais três tamanhos, sem texto cortado nem peça em cima de outra.
// Uso: npm run verify:board [-- --ui]. --ui: só as telas (7), com o filme que a última prova inteira deixou em .verify/board. Precisa do Klein, de um modelo de texto do Agente e do modelo de vídeo do Cinema.
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
  console.log('ok:', text)
}
const real = framesHome()
const home = `${real}-board`
const kind = engineKind(process.env, real)
const { data, engine: engineLink } = enginePaths(home, kind)
const models = path.join(data, 'models')
const historyFile = path.join(data, 'frames-history.json')
const clean = () => {
  // Só os atalhos: o motor e os modelos de verdade ficam.
  for (const link of [engineLink, `${engineLink}.old`, models]) if (lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(link)
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
clean()
for (const d of ['output', 'input']) mkdirSync(path.join(data, d), { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
symlinkSync(path.join(enginePaths(real, kind).data, 'models'), models, 'junction')
writeFileSync(historyFile, '[]')
const history = () => JSON.parse(readFileSync(historyFile, 'utf8'))
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind, FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })

/** @type {any} */
let app
const js = (/** @type {string} */ code) => app.js(code)
const waitFor = (/** @type {string} */ what, /** @type {string} */ code, /** @type {number} */ sec) => app.waitFor(what, code, sec)
const click = (/** @type {string} */ sel) => js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].pop(); if (!e) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Desligado: ' + ${JSON.stringify(sel)}); e.click() })()`)
const nav = (/** @type {string} */ icon) => js(`(() => { const b = document.querySelector('.nav-item:has([data-icon=${icon}])'); if (!b) throw new Error('Lateral sem ${icon}'); b.click() })()`)
const write = (/** @type {string} */ text) =>
  js(`(() => { const t = document.querySelector('.agent-composer textarea'); t.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(text)}); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
const key = async (/** @type {string} */ k, code = 13, modifiers = 0) => {
  const base = { key: k, code: k, windowsVirtualKeyCode: code, modifiers }
  await app.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
  await app.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
  await sleep(150)
}
const say = async (/** @type {string} */ text) => {
  await write(text)
  await sleep(120)
  await key('Enter')
}
const toAgent = async () => {
  await js(`(() => { const b = document.querySelector('.nav-item:has([data-icon=agent])'); if (!b) throw new Error('Lateral sem o Agente'); b.click() })()`)
  await waitFor('página do agente', `!!document.querySelector('.page.agent .agent-composer') && !!document.querySelector('.agent-brain')`, 60)
}
/** A última mensagem do Cue: o estado dela e a etapa do filme. */
const LAST = `[...document.querySelectorAll('.agent-turn')].pop()`
const at = (/** @type {string} */ state, /** @type {string} */ stage) => `${LAST}?.dataset.state === '${state}' && ${LAST}?.querySelector('.agent-film')?.dataset.stage === '${stage}'`
const errorNow = () => js(`${LAST}?.querySelector('.agent-error')?.innerText ?? ''`)
/** Espera uma parada; um erro na mensagem falha na hora, com o texto dele. */
const until = async (/** @type {string} */ what, /** @type {string} */ state, /** @type {string} */ stage, /** @type {number} */ sec) => {
  const end = Date.now() + sec * 1000
  while (Date.now() < end) {
    if (await js(at(state, stage))) return
    const err = await errorNow()
    if (err && state !== 'error') throw new Error(`${what}: ${err}`)
    await sleep(400)
  }
  await app.shot('falha')
  throw new Error(`Não aconteceu em ${sec}s: ${what}`)
}
const films = () => js('window.api.films()')
const film = async () => (await films())[0]
/** O filme montado, já no disco: a tela grava meio segundo depois de ficar pronto, e lido antes disso ele vinha sem o arquivo. */
const finished = async (/** @type {string} */ not = '') => {
  for (const end = Date.now() + 8000; ; await sleep(250)) {
    const d = (await films()).find((/** @type {any} */ f) => f.id !== not)
    if (d?.film) return d
    if (Date.now() > end) throw new Error('O filme montado não foi gravado no disco.')
  }
}
const setLang = async (/** @type {string} */ lang) => {
  await js(`window.api.setLang(${JSON.stringify(lang)})`)
  await js('location.reload()')
  await sleep(1500)
  await waitFor(`${lang}: app de volta`, `!!document.querySelector('.foot .ready') && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
}
const open = async () => {
  app = await launch()
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
}
const setAuto = (/** @type {boolean} */ on) => js(`(() => { const r = document.querySelector('input[name=agent-run][value=${on ? 'auto' : 'review'}]'); if (!r) throw new Error('Sumiu o modo de rodar'); r.click() })()`)


/** O filme no disco, depois da folga da gravação. */
const saved = async () => (await sleep(1200), await film())
const piece = (/** @type {string} */ id) => click(`[data-piece=${id}]`)
const focusNow = () => js(`document.querySelector('.board')?.dataset.focus`)
const lastText = () => js(`${LAST}?.querySelector('.agent-body')?.innerText ?? ''`)
const shotSize = () => js(`document.querySelector('.react-flow__viewport').style.transform`)
/** Espera a mensagem nova do Cue terminar. */
const settle = async (/** @type {string} */ what, /** @type {number} */ sec) => {
  await sleep(400)
  await waitFor(what, `['ready', 'done', 'error', 'stopped'].includes(${LAST}?.dataset.state)`, sec)
  const state = await js(`${LAST}.dataset.state`)
  if (state === 'error') throw new Error(`${what}: ${await errorNow()}`)
  return state
}
const turns = () => js(`document.querySelectorAll('.agent-turn').length`)

const kept = path.resolve('.verify', 'board')
const uiOnly = process.argv.includes('--ui')
try {
  await open()
  await setLang('pt-BR')
  await js(`localStorage.removeItem('frames-agent-board')`)
  if (uiOnly) {
    const doc = JSON.parse(readFileSync(path.join(kept, 'doc.json'), 'utf8'))
    for (const f of JSON.parse(readFileSync(path.join(kept, 'files.json'), 'utf8'))) copyFileSync(path.join(kept, f), path.join(data, 'output', f))
    copyFileSync(path.join(kept, 'history.json'), historyFile)
    await js(`window.api.filmSave({ doc: ${JSON.stringify(doc)} })`)
    const talk = { request: 'x', about: '', kind: 'cinema', format: doc.format, seconds: 10, long: false, photo: false, questions: [], answers: [], stage: 'board', id: doc.id }
    await js(`window.api.agentChatSave(${JSON.stringify({ id: 'quadro', title: 'x', memory: [], turns: [{ id: 'a', role: 'person', text: 'x' }, { id: 'b', role: 'agent', text: 'x', state: 'ready', film: talk }] })})`)
    await js('location.reload()')
    await sleep(2500)
    await waitFor('app de volta', `!!document.querySelector('.foot .ready')`, 60)
  } else {
  await toAgent()
  fail(!(await js(`!!document.querySelector('.board, [data-board-toggle]')`)), 'sem filme, a página é a de sempre')

  // 1. O roteiro no quadro.
  await click('.agent-recipe')
  await say('uma violinista toca no telhado durante uma tempestade e a cidade se acende, sem falas, 10 segundos, horizontal')
  await waitFor('pergunta ou roteiro', `${LAST}?.dataset.state === 'ready'`, 180)
  while (await js(at('ready', 'ask'))) {
    await click('.agent-film-options button:first-child')
    await sleep(500)
    await waitFor('seguinte', `${LAST}?.dataset.state === 'ready'`, 240)
  }
  await until('roteiro', 'ready', 'script', 5)
  await waitFor('quadro', `document.querySelectorAll('.board [data-piece^=shot]').length > 1`, 20)
  let d = await saved()
  const n = d.plan.shots.length
  fail(d.plan.cast.every((/** @type {any} */ c) => !/violin(?!ist)/i.test(c.look)), `o violino não é personagem (${d.plan.cast.map((/** @type {any} */ c) => c.name)})`)
  fail(await js(`[...document.querySelectorAll('.board [data-piece^=shot]')].every(e => e.innerText.trim().length > 6) && !document.querySelector('.board-card img')`), `os ${n} planos aparecem escritos, sem imagem`)
  fail(await js(`!${LAST}.querySelector('.agent-film-script') && !!${LAST}.querySelector('[data-go=script]')`), 'na conversa fica só a fala e o botão')
  await app.shot('260-quadro-roteiro')
  // Mudar um plano só no papel.
  const target = d.plan.shots.findIndex((/** @type {any} */ x) => x.cast.length && x.size !== 'close')
  await piece(`shot${target}`)
  await sleep(300)
  fail(/plano/.test(await js(`document.querySelector('.board-chip')?.innerText ?? ''`)), 'o plano escolhido aparece na caixa de texto')
  await say('mais de perto, só o rosto dela')
  await settle('mudança no papel', 120)
  let e = await saved()
  fail(['close', 'extreme_close'].includes(e.plan.shots[target].size) && e.plan.shots.every((/** @type {any} */ x, /** @type {number} */ i) => i === target || JSON.stringify(x) === JSON.stringify(d.plan.shots[i])), `só o plano ${target + 1} mudou (${d.plan.shots[target].size} -> ${e.plan.shots[target].size})`)
  fail(history().length === 0 && (await js(at('ready', 'script'))), 'nada foi gerado, e a parada é a mesma')
  fail((await js(`document.querySelectorAll('[data-go]').length`)) === 1, 'um botão só para seguir')
  d = e

  // 2. Elenco e storyboard, com a câmera.
  await click('[data-go=script]')
  await until('desenhando', 'running', 'cast', 5)
  await sleep(1300)
  fail((await focusNow()) === [...d.plan.cast, ...d.plan.places][0].id, 'a câmera foi à primeira folha')
  await app.shot('261-quadro-elenco')
  await until('elenco', 'ready', 'cast', 400)
  await click('[data-go=cast]')
  await sleep(1500)
  const box = await js(`(() => { const r = document.querySelector('.board').getBoundingClientRect(); return [r.left + 30, r.top + r.height * 0.45] })()`)
  const mouse = (/** @type {string} */ type, /** @type {number} */ x, /** @type {number} */ y) => app.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: 1, clickCount: 1 })
  await mouse('mousePressed', box[0], box[1])
  for (let i = 1; i <= 6; i++) await mouse('mouseMoved', box[0] + i * 10, box[1] + i * 3)
  await mouse('mouseReleased', box[0] + 60, box[1] + 18)
  await sleep(300)
  const held = await shotSize()
  await until('storyboard', 'ready', 'board', 900)
  fail((await shotSize()) === held, 'arrastada pela pessoa, a câmera ficou onde ela deixou')
  await js(`document.querySelectorAll('.board-view button')[1].click()`)
  await sleep(1300)
  await app.shot('262-quadro-storyboard')
  d = await saved()

  // 3. Mudar um plano desenhado.
  const files = (/** @type {any} */ x) => x.frames.map((/** @type {any} */ f, /** @type {number} */ i) => (i === target ? '' : f)).join()
  await piece(`shot${target}`)
  await sleep(700)
  await app.shot('263-quadro-escolhido')
  const uses = d.plan.shots[target].cast.length + 1
  fail((await js(`document.querySelectorAll('.board-wires path').length`)) === uses, `um fio para cada peça que o plano usa (${uses})`)
  await say('vista de baixo, com um raio atrás dela')
  await settle('plano refeito', 400)
  e = await saved()
  fail(e.frames[target] && e.frames[target] !== d.frames[target] && files(e) === files(d), 'só o quadro desse plano foi refeito')
  fail(e.plan.shots[target].versions?.length === 1 && (await js(at('ready', 'board'))), 'a versão de antes ficou, e a parada é a mesma')
  await app.shot('264-quadro-versao')
  await js(`document.querySelector('.board-tools button').click()`)
  d = await saved()
  fail(d.plan.shots[target].take === 1, 'a seta volta à primeira versão')
  await js(`document.querySelectorAll('.board-tools button')[1].click()`)
  d = await saved()
  fail(d.frames[target] === e.frames[target] && d.plan.shots[target].angle === e.plan.shots[target].angle, 'e a outra seta volta à segunda, com o texto dela')
  await js(`document.querySelector('.board-chip .agent-act').click()`)
  // Vago, inexistente, e dito sem escolher.
  let made = history().length
  await piece(`shot${target}`)
  await say('não gostei')
  await settle('pergunta', 120)
  fail(/\?/.test(await lastText()) && history().length === made, 'pedido vago vira pergunta, e nada é gerado')
  await js(`document.querySelector('.board-chip .agent-act')?.click()`)
  await say('deixa o plano 9 mais escuro')
  await settle('plano que não existe', 60)
  fail(new RegExp(`${n} planos`).test(await lastText()) && history().length === made, 'um plano que o filme não tem é dito')
  const last = n - 1
  await say(`no plano ${n}, deixa a câmera parada`)
  await settle('plano dito', 400)
  e = await saved()
  fail(e.plan.shots[last].camera === 'static' || d.plan.shots[last].camera === 'static', 'o plano dito em palavras mudou sem ser escolhido')
  d = e

  // 4. O filme, e mudar um plano dele.
  // A pessoa tinha soltado a câmera: ela só volta a seguir quando pedem.
  await js(`document.querySelector('.board-view button').click()`)
  await click('[data-go=board]')
  await until('filmando', 'running', 'shoot', 10)
  await waitFor('plano sendo filmado', `!!document.querySelector('.board-strip [data-busy]')`, 60)
  await sleep(1500)
  const on = String(await focusNow())
  fail(/^shot\d+$/.test(on) && (await js(`!document.querySelector('[data-piece=${on}]').hasAttribute('data-dim')`)), `filmando, a câmera está no plano que é filmado (${on}), aceso`)
  await app.shot('265-quadro-filmando')
  await until('filme', 'done', 'done', 1500)
  await sleep(1800)
  d = await saved()
  fail(d.clips.every(Boolean) && existsSync(path.join(data, 'output', d.film)), 'o filme está pronto')
  await click('.board-play')
  await sleep(2200)
  fail((await js(`document.querySelector('.board-film video').currentTime`)) > 1, 'e toca no quadro')
  await app.shot('266-quadro-filme')
  await click('.board-play')
  const clips = (/** @type {any} */ x) => x.clips.map((/** @type {any} */ f, /** @type {number} */ i) => (i === target ? '' : f)).join()
  await piece(`shot${target}`)
  await say('ela sorri, com os olhos fechados')
  await sleep(600)
  await waitFor('mexendo no plano', `!!document.querySelector('[data-piece=shot${target}][data-busy]')`, 120)
  await sleep(1500)
  await app.shot('267-quadro-refazendo')
  fail(await js(`(() => { const c = document.querySelector('[data-piece=shot${target}]'); return c.hasAttribute('data-ready') || !!c.querySelector('.board-ghost') })()`), 'refazendo, a versão de antes continua por baixo')
  fail(!(await js(`document.querySelector('.board-strip').hasAttribute('data-playing')`)), 'a marca do tempo do filme de antes some')
  fail((await settle('plano refilmado', 900)) === 'done', 'a mudança termina com o filme pronto')
  e = await saved()
  fail(clips(e) === clips(d) && e.clips[target] !== d.clips[target] && e.film !== d.film, 'só o vídeo desse plano foi refeito, e o filme montado de novo')
  // Voltar à versão de antes, com o filme.
  const all = await js(`document.querySelectorAll('.board-tools button').length`)
  fail(all >= 3, 'as versões estão embaixo do plano')
  await js(`document.querySelector('.board-tools button').click()`)
  let back = await saved()
  fail(back.clips[target] === d.clips[target] && !back.film, 'a versão de antes volta com o vídeo dela')
  made = history().length
  await click('.board-film')
  await waitFor('filme montado', `!!document.querySelector('.board-film video')`, 120)
  back = await saved()
  fail(back.film && history().length === made + 1, 'e o filme é montado de novo num clique, sem filmar nada')
  // A versão do storyboard, que nunca foi filmada: a conversa oferece Continuar, e só ela é filmada.
  for (let i = 0; i < 6 && (await saved()).clips[target]; i++) await js(`document.querySelector('.board-tools button').click()`)
  await waitFor('continuar oferecido', `${LAST}?.dataset.state === 'stopped' && !!${LAST}.querySelector('[data-go=again]')`, 10)
  await js(`document.querySelectorAll('.board-tools button')[1].click()`)
  await waitFor('versão filmada, filme inteiro', `${LAST}?.dataset.state === 'done'`, 10)
  await js(`document.querySelector('.board-tools button').click()`)
  await waitFor('continuar de novo', `${LAST}?.dataset.state === 'stopped'`, 10)
  back = await saved()
  await click('[data-go=again]')
  fail((await settle('versão filmada', 900)) === 'done', 'uma versão nunca filmada é filmada por Continuar')
  e = await saved()
  fail(clips(e) === clips(back) && !!e.clips[target] && !!e.film, 'e só ela: os outros vídeos são os mesmos')
  // Parar no meio e continuar.
  await piece(`shot${target}`)
  await sleep(300)
  await js(`document.querySelector('.board-tools [data-redo]').click()`)
  await waitFor('refazendo', `${LAST}?.dataset.state === 'running'`, 20)
  await sleep(1500)
  await key('Escape', 27)
  await waitFor('parado', `${LAST}?.dataset.state === 'stopped'`, 60)
  fail(await js(`!!${LAST}.querySelector('[data-go=again]')`), 'parado no meio, oferece continuar')
  await click('[data-go=again]')
  for (let i = 0; i < 3 && (await settle('continuando', 900)) === 'ready'; i++) await js(`[...document.querySelectorAll('.agent-turn')].pop().querySelector('[data-go]').click()`)
  d = await saved()
  fail(d.clips.every(Boolean) && !!d.film, 'e termina com o filme inteiro')

  // 5. Mudar uma folha.
  const who = d.plan.cast[0]
  await js(`document.querySelector('.board-chip .agent-act')?.click()`)
  await piece(who.id)
  await sleep(500)
  await say('cabelo curto e loiro')
  await until('parada do elenco', 'ready', 'cast', 300)
  e = await saved()
  fail(/blond/i.test(e.plan.cast[0].traits?.hair ?? '') && e.sheets[who.id] !== d.sheets[who.id] && e.plan.cast[0].traits.eyes === d.plan.cast[0].traits.eyes, `a ficha mudou só no cabelo (${e.plan.cast[0].traits?.hair})`)
  fail(e.plan.shots.every((/** @type {any} */ x, /** @type {number} */ i) => !d.plan.shots[i].cast.includes(who.id) || x.versions?.some((/** @type {any} */ v) => v.clip === d.clips[i])), 'os planos de antes dela ficaram guardados')
  await app.shot('268-quadro-folha')

  // 6. Esconder, e reabrir.
  await click('[data-board-toggle]')
  await sleep(500)
  fail(await js(`!document.querySelector('.board') && !!document.querySelector('.agent-film-cast')`), 'escondido, o elenco volta para a conversa')
  await click('[data-board-toggle]')
  await waitFor('quadro de volta', `!!document.querySelector('.board')`, 10)
  await sleep(1500)
  app.close()
  await sleep(4000)
  await open()
  await toAgent()
  await waitFor('quadro ao reabrir', `document.querySelectorAll('.board [data-piece^=shot]').length === ${n}`, 30)
  fail(await js(at('ready', 'cast')), 'reaberto, o filme está na mesma parada, com o quadro')

  // O filme fica para o --ui.
  rmSync(kept, { recursive: true, force: true })
  mkdirSync(kept, { recursive: true })
  const last7 = await film()
  const files7 = history().map((/** @type {any} */ x) => x.file).filter((/** @type {string} */ f) => existsSync(path.join(data, 'output', f)))
  for (const f of files7) copyFileSync(path.join(data, 'output', f), path.join(kept, f))
  writeFileSync(path.join(kept, 'doc.json'), JSON.stringify(last7))
  writeFileSync(path.join(kept, 'files.json'), JSON.stringify(files7))
  copyFileSync(historyFile, path.join(kept, 'history.json'))
  }

  // 7. Idiomas e tamanhos.
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await toAgent()
    await waitFor(`${lang}: quadro`, `document.querySelectorAll('.board-card').length > 3`, 30)
    for (const [w, h] of lang === 'pt-BR' || lang === 'de' ? [[1120, 700], [1280, 760], [1600, 900], [2560, 1300]] : [[1120, 700]]) {
      await app.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
      await sleep(700)
      await js(`document.querySelectorAll('.board-view button')[1].click()`)
      await sleep(1300)
      await js(`document.querySelector('[data-piece=shot0]').click()`)
      await sleep(700)
      const wrong = await js(`(() => {
        const bad = [], box = s => document.querySelector(s)?.getBoundingClientRect(), hit = (p, q) => p && q && p.width && q.width && p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1
        const work = document.querySelector('.work')
        if (work.scrollWidth > work.clientWidth + 1) bad.push('a página rola de lado')
        for (const e of document.querySelectorAll('.agent-head > *, .composer-row > *, .board-view button, .board-tools button, .board-chip, .agent-actions .btn')) {
          const r = e.getBoundingClientRect()
          if (r.width && (e.scrollWidth > e.clientWidth + 1) && getComputedStyle(e).fontSize !== '0px') bad.push('cortado: ' + (e.innerText || e.className))
          if (r.width && r.height > 60) bad.push('duas linhas: ' + e.innerText)
        }
        const col = document.querySelector('.agent-foot').getBoundingClientRect()
        for (const e of document.querySelectorAll('.composer-row > *, .agent-head > *')) if (e.getBoundingClientRect().right > col.right + 2) bad.push('fora da coluna: ' + (e.getAttribute('aria-label') || e.innerText))
        for (const e of document.querySelectorAll('.agent-actions .btn, .agent-person > p')) if (e.getBoundingClientRect().right > col.right - 4) bad.push('fora da conversa: ' + e.innerText)
        const [t, v, s] = [box('.board-tools'), box('.board-view'), box('.board-time')]
        if (!t) bad.push('sem ferramentas'); else { if (hit(t, v)) bad.push('ferramentas sobre a câmera'); if (hit(t, s)) bad.push('ferramentas sobre a faixa') }
        const title = box('.board-title')
        for (const e of document.querySelectorAll('.board-card')) { const r = e.getBoundingClientRect(); if (hit(title, r)) bad.push('título sobre ' + e.dataset.piece); if (r.bottom > s.top + 1 || r.top < v.bottom - 12) bad.push('fora do quadro: ' + e.dataset.piece) }
        return bad })()`)
      if (wrong.length) (await app.shot('falha'), console.log(await js(`JSON.stringify([...document.querySelectorAll('.composer-row > *')].map(e => [e.className, Math.round(e.getBoundingClientRect().left), Math.round(e.getBoundingClientRect().width)]))`)))
      fail(!wrong.length, `${lang} ${w}x${h} ${[...new Set(wrong)].join('; ')}`)
      if (w === 1120 && ['de', 'ja', 'pt-BR'].includes(lang)) await app.shot(`269-quadro-${lang}`)
      await js(`document.querySelector('.board-chip .agent-act')?.click()`)
    }
  }
  await app.cdp('Emulation.clearDeviceMetricsOverride')
  await setLang('pt-BR')
  console.log('verify:board: ok')
} finally {
  app?.close()
  await sleep(4000)
  clean()
}

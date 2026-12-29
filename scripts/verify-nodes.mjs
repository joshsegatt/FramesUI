// @ts-check
// Prova do editor de nós no app real, sem placa: motor de mentira (fake-home.mjs). Fluxos do ComfyUI abrem sem um nó em cima do outro, a
// busca de nós e a das listas longas, a prévia no nó que está gerando, a seed que anda de um em um e os 8 idiomas. As abas, o menu e o
// resto do editor são do verify:editor, que precisa do motor. Uso: npm run verify:nodes.
import { mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { enginePaths } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'
import { fakeHome } from './fake-home.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const { home, clean } = fakeHome()
const { engine } = enginePaths(home, 'frames')
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })
mkdirSync('.verify', { recursive: true })
/** Os pedidos que o motor recebeu. @returns {Record<string, { class_type: string, inputs: any }>[]} */
const asked = () => readFileSync(path.join(engine, 'asked.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))

/** @type {any} */
let app
try {
  app = await launch()
  const js = (/** @type {string} */ code) => app.js(code)
  const waitFor = (/** @type {string} */ what, /** @type {string} */ code, /** @type {number} */ s) => app.waitFor(what, code, s)
  const speak = async (/** @type {string} */ lang) => {
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await waitFor('app de volta', `!!document.querySelector(".foot .ready") && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
    await js(`document.querySelectorAll('.top .tabs button')[2].click()`)
    await waitFor('editor', `document.querySelectorAll('.react-flow__node').length > 0`, 60)
  }
  const drop = (/** @type {string} */ name, /** @type {unknown} */ doc) =>
    js(`(() => { const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(JSON.stringify(doc))}], ${JSON.stringify(name)})); document.querySelector('.flow').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })) })()`)
  const type = async (/** @type {string} */ text) => {
    await js(`document.querySelector('.palette input').select()`)
    await app.cdp('Input.insertText', { text })
    await sleep(200)
    return js(`[...document.querySelectorAll('.palette li b')].map(b => b.innerText)`)
  }
  const key = async (/** @type {string} */ k, code = k, vk = 0) => {
    for (const type of ['rawKeyDown', 'keyUp']) await app.cdp('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk })
    await sleep(200)
  }
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  await speak('pt-BR')

  // ---- Fluxos do ComfyUI: medidos na tela, nenhum nó em cima de outro
  for (const name of ['video_wan2_2_5B_ti2v', 'utility_depth_anything3_video_depth_estimation', 'video_wan2_2_5B_fun_control', 'image_sdxl_simple']) {
    const doc = JSON.parse(readFileSync(`test/fixtures/comfy/${name}.json`, 'utf8'))
    await drop(`${name}.json`, doc)
    await waitFor(name, `document.querySelector('.flow-tab[data-on]')?.innerText.includes(${JSON.stringify(name.slice(0, 12))})`, 15)
    await sleep(900)
    const got = await js(`(() => {
      const r = [...document.querySelectorAll('.react-flow__node-frames')].map(e => ({ t: e.innerText.split('\\n')[0], b: e.getBoundingClientRect() }))
      return { count: r.length, over: r.flatMap((a, i) => r.slice(i + 1).filter(c => a.b.x < c.b.right - 1 && c.b.x < a.b.right - 1 && a.b.y < c.b.bottom - 1 && c.b.y < a.b.bottom - 1).map(c => a.t + ' x ' + c.t)) }
    })()`)
    fail(got.count > 4 && !got.over.length, `${name}: ${JSON.stringify(got)}`)
    await app.shot(`nos-${name.slice(0, 24)}`)
  }

  // ---- Busca de nós
  await js(`document.querySelector('.react-flow__pane').focus()`)
  await key('/', 'Slash', 191)
  await waitFor('busca', `!!document.querySelector('.palette input')`, 5)
  for (const [q, want] of [['sampler k', 'KSampler'], ['ksampelr', 'KSampler'], ['ksampler', 'KSampler']]) {
    const found = await type(q)
    fail(found.length && (await js(`document.querySelector('.palette li small').innerText`)).includes('sampling'), `"${q}" deveria achar o ${want}: ${found.slice(0, 5)}`)
  }
  await app.shot('nos-busca')
  await key('Escape', 'Escape', 27)

  // ---- Lista longa num nó: abre com busca, escolhe pelo teclado, e o foco volta ao campo
  await js(`(() => { const b = document.querySelector('.fnode-choose'); b.focus(); b.click() })()`)
  await waitFor('lista com busca', `!!document.querySelector('.palette input')`, 5)
  const all = await js(`document.querySelectorAll('.palette li button').length`)
  const pick = (await type('dpm 2m')).at(0)
  await app.shot('nos-lista')
  await key('Enter', 'Enter', 13)
  fail(all > 12 && pick && (await js(`!document.querySelector('.palette') && document.activeElement.className.includes('fnode-choose') && document.activeElement.innerText === ${JSON.stringify(pick)}`)), `A lista de ${all} não pôs "${pick}" no campo.`)

  // ---- Seed de um em um, três execuções, e a prévia no nó que gera
  const doc = JSON.parse(readFileSync('test/fixtures/comfy/image_sdxl_simple.json', 'utf8'))
  const steps = doc.nodes.find((/** @type {any} */ n) => n.widgets_values?.includes?.('randomize') || n.widgets_values?.includes?.('fixed'))
  const k = steps.widgets_values.findIndex((/** @type {any} */ v) => ['randomize', 'fixed'].includes(v))
  steps.widgets_values[k] = 'increment'
  steps.widgets_values[k - 1] = 40
  const seedOf = `document.querySelector('.react-flow__node[data-id="${steps.id}"] .fnode-seed input').value`
  await drop('soma um.json', doc)
  await waitFor('fluxo da seed', `document.querySelector('.flow-tab[data-on]')?.innerText.includes('soma um') && ${seedOf} === '40'`, 15)
  await js(`(() => { const i = document.querySelector('.flow-times input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '3'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await sleep(200)
  await js(`document.querySelector('.flow-bar .btn.primary').click()`)
  await waitFor('prévia no nó', `[...document.querySelectorAll('.fnode[data-status=running] .fnode-images img')].some(i => i.src.startsWith('data:image/png') && i.naturalWidth > 0)`, 30)
  await app.shot('nos-previa')
  await waitFor('fila terminada', `document.querySelectorAll('.flow-queue li').length > 0 && ![...document.querySelectorAll('.flow-queue li')].some(l => ['running', 'waiting'].includes(l.dataset.state))`, 60)
  const used = asked().slice(-3).map(g => Object.values(g).flatMap(n => Object.entries(n.inputs).filter(([f]) => /seed/.test(f)).map(([, v]) => v)).find(v => v >= 40 && v < 50))
  fail(used.join() === '40,41,42' && (await js(seedOf)) === '43', `Seeds: ${used}, no nó ${await js(seedOf)}`)
  fail(!(await js(`[...document.querySelectorAll('.fnode-images img')].filter(i => i.src.startsWith('data:image/png')).length`)), 'A prévia ficou no nó depois do fim.')

  // ---- Os 8 idiomas, na janela mínima
  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await speak(lang)
    await js(`document.querySelector('.fnode-choose').click()`)
    await waitFor('lista com busca', `!!document.querySelector('.palette input')`, 5)
    const cut = await js(`(() => { const p = document.querySelector('.palette').getBoundingClientRect(); return p.right > innerWidth || p.bottom > innerHeight || document.querySelector('.palette').scrollWidth > document.querySelector('.palette').clientWidth })()`)
    fail(!cut, `${lang}: a lista não cabe na janela.`)
    await app.shot(`nos-${lang}`)
  }
  console.log('verify:nodes: ok')
} finally {
  app?.close()
  await sleep(2000)
  clean()
}

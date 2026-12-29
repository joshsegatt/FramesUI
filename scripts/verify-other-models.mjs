// Prova dos modelos de outro programa no app real, sem placa (motor de mentira, fake-home.mjs): escolher a pasta dele, os modelos na lista
// como de fora, a pasta errada, a do próprio FramesUI, a que sumiu, parar de usar sem tocar nos arquivos, o motor que não liga com a
// mudança e volta, e os 8 idiomas na janela mínima. FRAMES_TEST_MODELS faz o papel do seletor. Uso: npm run verify:other-models.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { enginePaths } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'
import { fakeHome } from './fake-home.mjs'
import { SCAN, SETTLE } from './overlap.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const { home, data, clean } = fakeHome()
const { engine } = enginePaths(home, 'frames')
const other = path.join(home, "outro d'água", 'forge')
const wrong = path.join(home, 'fotos')
mkdirSync(wrong)
// O modelo do Z-Image Turbo só existe lá, numa subpasta: o app tem de oferecer o download, porque o motor recusaria o nome sem ela.
const ZIMAGE = 'z_image_turbo_bf16.safetensors'
rmSync(path.join(data, 'models/diffusion_models', ZIMAGE))
const files = [`models/unet/zimage/${ZIMAGE}`, 'models/Stable-diffusion/realista_xl.safetensors', 'models/Lora/aquarela.safetensors'].map(f => path.join(other, f))
for (const f of files) {
  mkdirSync(path.dirname(f), { recursive: true })
  writeFileSync(f, Buffer.concat([Buffer.from([2, 0, 0, 0, 0, 0, 0, 0]), Buffer.from('{}')]))
}
const pick = path.join(home, 'escolhida.txt') // a prova troca a pasta sem reabrir o app
const choose = (/** @type {string} */ dir) => writeFileSync(pick, dir)
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados'), FRAMES_TEST_MODELS: pick })
const list = path.join(data, 'frames-other-models.yaml')

/** @type {any} */
let app
try {
  app = await launch()
  const js = (/** @type {string} */ code) => app.js(code)
  const waitFor = (/** @type {string} */ what, /** @type {string} */ code, /** @type {number} */ sec) => app.waitFor(what, code, sec)
  const open = async () => {
    await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
    await js(`document.querySelector('.nav-item:has([data-icon=models])').click()`)
    await waitFor('página Modelos', `!!document.querySelector('.models-table')`, 30)
  }
  const setLang = async (/** @type {string} */ lang) => {
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await open()
  }
  const add = async (/** @type {string} */ dir) => {
    choose(dir)
    await js(`document.querySelector('[data-other-add]').click()`)
    await waitFor('fim da mudança', `!document.querySelector('[data-other-add]').disabled`, 60)
  }
  const alert = () => js(`document.querySelector('.models-other [role=alert]')?.innerText ?? ''`)
  const rows = () => js(`[...document.querySelectorAll('.models-other li')].map(l => l.innerText).join(' | ')`)
  const row = (/** @type {string} */ name) => js(`[...document.querySelectorAll('.model-row')].find(r => r.innerText.includes(${JSON.stringify(name)}))?.innerText ?? ''`)
  await setLang('pt-BR')

  await add(wrong)
  fail(/Não há pastas de modelos/.test(await alert()) && !existsSync(list), `Pasta errada: ${await alert()}`)
  await add(home)
  fail(/pasta do FramesUI/.test(await alert()) && !existsSync(list), `A própria pasta: ${await alert()}`)

  await add(other)
  fail(!(await alert()) && /3 modelos/.test(await rows()), `Depois de escolher: ${await alert()} / ${await rows()}`)
  await waitFor('modelo de fora na lista', `document.querySelector('.models').innerText.includes('realista_xl')`, 20)
  const seen = await row('realista_xl')
  fail(/de outra instalação/.test(seen) && !(await js(`[...document.querySelectorAll('.model-row')].find(r => r.innerText.includes('realista_xl')).querySelector('.model-more') !== null`)), `Modelo de fora: ${seen}`)
  fail((await js(`window.api.boot().then(b => b.models.join())`)).includes('realista_xl'), 'O modelo não chegou à aba Imagem.')
  fail((await row('aquarela')) !== '', 'A LoRA não apareceu.')
  const zimage = () => js(`window.api.imageModels().then(l => l.find(m => m.name === 'image_z_image_turbo').missing)`)
  fail((await zimage()) === 1, `Modelo numa subpasta de fora contou como pronto: ${await zimage()}`)
  await js(`document.querySelector('.models-other').scrollIntoView({ block: 'center' })`)
  await app.shot('270-outro-programa')
  await add(other)
  fail((await js(`document.querySelectorAll('.models-other li').length`)) === 1, 'A mesma pasta entrou duas vezes.')
  // Uma lista pedida bem na hora em que o motor religa: os dois já esperaram um pelo outro para sempre.
  for (const ms of [0, 20, 40, 60]) {
    const end = await js(`(async () => {
      window.api.modelFiles().catch(() => {})
      await new Promise(r => setTimeout(r, ${ms}))
      return Promise.race([window.api.addOtherModels().then(() => 'ok', e => e.message), new Promise(r => setTimeout(() => r('preso'), 20_000))])
    })()`)
    fail(end === 'ok', `Religar com uma lista sendo lida (${ms} ms): ${end}`)
  }

  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await js(`document.querySelector('.models-other').scrollIntoView({ block: 'center' })`)
    await js(SETTLE)
    const hits = await js(SCAN)
    fail(!hits.length, `${lang}: ${hits.join(' | ')}`)
    await app.shot(`271-outro-programa-${lang}`)
  }
  await setLang('pt-BR')

  // Motor que não liga com a mudança: volta ao que estava.
  const main = path.join(engine, 'main.py')
  const code = readFileSync(main, 'utf8')
  const second = path.join(home, 'segundo')
  mkdirSync(path.join(second, 'loras'), { recursive: true })
  writeFileSync(main, `if (process.argv.some(a => a.endsWith('frames-other-models.yaml') && require('node:fs').readFileSync(a, 'utf8').includes('segundo'))) process.exit(1)\n${code}`)
  await add(second)
  fail(/voltei ao que estava/.test(await alert()) && !readFileSync(list, 'utf8').includes('segundo'), `Motor que não liga: ${await alert()}`)
  // A troca começou com a página ainda lendo a lista, que se perde quando o motor religa: ela é lida de novo.
  await waitFor('a pasta de antes de volta', `[...document.querySelectorAll('.model-row')].some(r => r.innerText.includes('realista_xl'))`, 20)
  writeFileSync(main, code)

  renameSync(other, `${other}-longe`)
  await setLang('pt-BR')
  fail(/não está no computador/.test(await rows()), `Pasta que sumiu: ${await rows()}`)
  renameSync(`${other}-longe`, other)
  await setLang('pt-BR')
  // O modelo de fora escolhido na aba Imagem sai de lá junto com a pasta.
  await waitFor('lista de volta', `document.querySelector('.models').innerText.includes('realista_xl')`, 20)
  await js(`[...document.querySelectorAll('.model-row')].find(r => r.innerText.includes('realista_xl')).querySelector('.model-actions > .btn')?.click()`)
  await js(`[...document.querySelectorAll('.top .tabs button')].find(b => b.innerText.trim() === 'Imagem').click()`)
  const chosen = `document.querySelector('.model-card b').textContent`
  await waitFor('modelo de fora escolhido', `/realista/i.test(${chosen})`, 20)
  await open()
  await js(`document.querySelector('.models-other li button').click()`)
  await waitFor('fim da retirada', `document.querySelector('.models-other').getAttribute('aria-busy') === 'false'`, 60)
  fail(!(await alert()) && !(await rows()), `Parar de usar: ${await alert()} / ${await rows()}`)
  fail(!existsSync(list) && files.every(f => existsSync(f)), 'Parar de usar deixou resto ou mexeu nos arquivos.')
  await waitFor('modelo fora da lista', `!document.querySelector('.models').innerText.includes('realista_xl')`, 20)
  await js(`[...document.querySelectorAll('.top .tabs button')].find(b => b.innerText.trim() === 'Imagem').click()`)
  await sleep(500)
  fail(!/realista/i.test(await js(chosen)), `O modelo que saiu continua escolhido: ${await js(chosen)}`)
  console.log('APROVADO: modelos de outro programa.')
} catch (err) {
  const log = path.join(data, 'logs', 'frames.log')
  if (existsSync(log)) console.error(`Fim do registro do app:\n${readFileSync(log, 'utf8').trim().split('\n').slice(-25).join('\n')}`)
  throw err
} finally {
  app?.close()
  await sleep(3000)
  clean()
}

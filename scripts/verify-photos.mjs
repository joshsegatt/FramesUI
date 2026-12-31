// @ts-check
// Prova das fotos de partida no app real, sem placa (motor de mentira): apagar um resultado leva para a Lixeira a foto, a máscara e o
// vídeo de onde ele saiu, menos o que outro resultado, um filme ou uma aba do Fluxo ainda usa; Desfazer traz tudo de volta; com algo sendo
// gerado, a foto espera; o backup só leva as usadas; e a cópia da pasta de resultados não é o mesmo arquivo do Histórico.
// Uso: npm run verify:photos. Deixa menos de 10 arquivos pequenos na Lixeira.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { launch, sleep } from './cdp.mjs'
import { fakeHome } from './fake-home.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const { home: made, data: there, clean } = fakeHome()
const home = realpathSync.native(made) // a pasta temporária pode vir com o nome curto do Windows, e a Lixeira guarda o inteiro
const data = path.join(home, path.relative(made, there))
const input = path.join(data, 'input')
const backups = path.join(home, 'copias')
for (const d of [input, backups, path.join(data, 'films')]) mkdirSync(d, { recursive: true })
const photo = (/** @type {string} */ what, ext = 'jpg') => `frames_${what}_1798600000000_a1b2c3.${ext}`
const [own, mask, shared, film, tab, waits, clip, old, open, agent] = [photo('editar'), photo('pintura', 'png'), photo('ampliar'), photo('meu'), photo('imagem'), photo('luz'), photo('video', 'mp4'), photo('fundo'), photo('guia'), photo('agente')]
for (const f of [own, mask, shared, film, tab, waits, clip, old, open, agent, 'minha foto.jpg']) copyFileSync(path.join(data, 'output', 'smoke_1.jpg'), path.join(input, f))
const historyFile = path.join(data, 'frames-history.json')
const history = JSON.parse(readFileSync(historyFile, 'utf8'))
const load = (/** @type {string} */ image) => ({ 1: { class_type: 'LoadImage', inputs: { image } } })
Object.assign(history[0], { tool: 'edit', startImage: own, mask, graph: load(own) })
Object.assign(history[1], { tool: 'upscale', startImage: shared })
Object.assign(history[2], { tool: 'upscale', startImage: shared })
Object.assign(history[3], { graph: load(film) })
Object.assign(history[4], { startImage: tab })
Object.assign(history[5], { startImage: waits })
Object.assign(history[6], { graph: { 1: { class_type: 'LoadVideo', inputs: { file: clip } }, 2: { class_type: 'LoadImage', inputs: { image: 'minha foto.jpg' } }, 3: { class_type: 'LoadImage', inputs: { image: film.replace('meu', 'MEU') } } } })
Object.assign(history[7], { startImage: open })
Object.assign(history[9], { startImage: agent })
writeFileSync(historyFile, JSON.stringify(history))
writeFileSync(path.join(data, 'films', 'f1.json'), JSON.stringify({ id: 'f1', product: film }))
const library = path.join(home, 'resultados')
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: 'pt-BR', FRAMES_TEST_LIBRARY: library, FRAMES_TEST_BACKUP: backups })

const has = (/** @type {string} */ f) => existsSync(path.join(input, f))
/** @param {() => boolean} ok @param {string} text */
const until = async (ok, text) => {
  for (let i = 0; i < 60; i++) {
    if (ok()) return
    await sleep(100)
  }
  throw new Error(text)
}
/** @type {any} */
let app
try {
  app = await launch()
  const js = (/** @type {string} */ code) => app.js(code)
  const waitFor = (/** @type {string} */ a, /** @type {string} */ b, /** @type {number} */ c) => app.waitFor(a, b, c)
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  await js(`document.querySelector('.nav-item:has([data-icon=history])').click()`)
  await waitFor('Histórico', `document.querySelectorAll('.gallery .gallery-select').length === 1`, 10)
  const file = (/** @type {number} */ i) => `smoke_${i}.jpg`
  // Pela tela, como a pessoa: Selecionar, os cards, Apagar, confirmar.
  const remove = async (/** @type {number[]} */ list) => {
    await js(`document.querySelector('.gallery-select').click()`)
    await sleep(200)
    for (const i of list) await js(`document.querySelector('.tiles img[src*="/${file(i)}"]').closest('button').click()`)
    await sleep(200)
    await js(`document.querySelector('.gallery-bar .danger').click()`)
    await waitFor('confirmação', `!!document.querySelector('.confirm-box[open]')`, 5)
    const text = await js(`document.querySelector('#confirm-text').innerText`)
    await js(`[...document.querySelectorAll('.confirm-box button')].at(-1).click()`)
    await until(() => list.every(i => !existsSync(path.join(data, 'output', file(i)))), `Não apagou ${list}`)
    await waitFor('Desfazer', `!!document.querySelector('.toast.undo button')`, 5)
    return text
  }
  const undo = async () => js(`document.querySelector('.toast.undo button').click()`)

  // 1. A foto e a máscara vão junto, e a pergunta diz isso; Desfazer traz as duas.
  const asked = await remove([0])
  await until(() => !has(own) && !has(mask), 'O resultado foi apagado, e a foto de partida ou a máscara ficou no PC.')
  fail(/fotos? de partida/.test(asked), `A pergunta não fala da foto: ${asked}`)
  await undo()
  await until(() => existsSync(path.join(data, 'output', file(0))) && has(own) && has(mask), 'Desfazer não trouxe a foto de volta.')

  // 2. A foto de dois resultados só sai com o último.
  await js(`window.api.trashMany({ files: ['${file(1)}'], copies: false }).then(() => window.api.trashInputs({ held: [] }))`)
  fail(has(shared), 'A foto ainda usada por outro resultado foi embora.')
  await js(`window.api.trashMany({ files: ['${file(2)}'], copies: false }).then(() => window.api.trashInputs({ held: [] }))`)
  fail(!has(shared), 'A foto sem mais nenhum resultado ficou.')

  // 3. O que o filme (também com o nome dele em outra caixa, que no Windows é o mesmo arquivo) e a aba do Fluxo usam fica; o vídeo de partida sai; arquivo que não é do app nunca sai.
  await js(`localStorage.setItem('frames.flow.tab.prova', JSON.stringify({ nodes: [{ image: '${tab.toUpperCase()}' }] }))`)
  await remove([3, 4, 6])
  await until(() => !has(clip), 'O vídeo de partida ficou.')
  fail(has(film), 'A foto de um filme foi embora.')
  fail(has(tab), 'A foto de uma aba do Fluxo foi embora.')
  fail(has('minha foto.jpg'), 'Um arquivo que não é do app foi embora.')

  // 4. Com algo sendo gerado, a foto espera a fila acabar, e aí vale o que a tela usa naquela hora: um fluxo aberto no meio segura a dele.
  await js(`window.make = () => window.api.generate(crypto.randomUUID(), { model: 'juggernautXL_v8Rundiffusion.safetensors', prompt: 'a fox', negative: '', seed: 1, steps: 20, cfg: 5, width: 1024, height: 1024, batch: 1 }).then(() => 'ok', e => e.message)`)
  await js(`(async () => { window.going = window.make(); await window.api.trashMany({ files: ['${file(5)}', '${file(7)}'], copies: false }); await window.api.trashInputs({ held: [] }); localStorage.setItem('frames.flow.tab.meio', JSON.stringify({ image: '${open}' })) })()`)
  fail(has(waits), 'A foto foi embora com a placa gerando.')
  const going = await js('window.going')
  fail(going === 'ok', `A geração falhou: ${going}`)
  await until(() => !has(waits), 'A fila acabou, e a foto continuou no PC.')
  await sleep(500)
  fail(has(open), 'A foto de um fluxo aberto enquanto a placa gerava foi embora.')

  // O que saiu sem a tela dizer o que usa (um agente de fora) fica, mesmo quando a fila acaba: a foto pode estar aberta nela.
  await js(`window.api.trash('${file(9)}')`)
  const again = await js('window.make()')
  fail(again === 'ok', `A geração falhou: ${again}`)
  await sleep(500)
  fail(has(agent), 'A foto foi embora sem a tela dizer que não a usa.')

  // 5. O backup leva as fotos usadas e as que não são do app, e deixa a solta.
  await js(`window.api.backupMake()`)
  const kept = readdirSync(path.join(backups, readdirSync(backups)[0], 'input'))
  fail([own, mask, film, 'minha foto.jpg'].every(f => kept.includes(f)), `Faltou foto no backup: ${kept}`)
  fail(!kept.includes(old), 'O backup levou uma foto que nada usa.')

  // 6. Com o fluxo dentro das cópias, a imagem da pasta de resultados é outro arquivo: editar uma não muda a do Histórico.
  await js(`window.api.setLibrary({ flow: true })`)
  const copy = await js(`window.api.saveResult('${file(8)}')`)
  fail(statSync(copy).ino !== statSync(path.join(data, 'output', file(8))).ino, 'A cópia é o mesmo arquivo do Histórico.')
  await app.shot('fotos-de-partida')
  console.log('verify:photos: ok')
} finally {
  app?.close()
  await sleep(2500)
  clean()
}

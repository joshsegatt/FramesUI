// Prova do Lote no app real, numa pasta de dados à parte (<FRAMES_HOME>-batch, apagada no fim, com o motor e os modelos por atalho).
// As imagens são feitas na hora: JPG girado pelo EXIF, PNG, WEBP, nomes com acento e ideograma, dois com o mesmo nome, uma estragada,
// uma grande demais, um texto e uma subpasta. Ampliar, Remover fundo e Editar; parar, continuar, fechar o app no meio, pasta que
// some, tentar de novo a que falhou, geração comum no meio do lote; originais, Histórico e pastas do motor intactos; 8 idiomas.
// Precisa do Real-ESRGAN, do Remover fundo e do Editar já baixados. Uso: npm run verify:batch
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { imageSize } from '../src/engine/batch.mjs'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const real = framesHome()
const home = `${real}-batch`
const kind = engineKind(process.env, real)
const { data, engine: engineLink } = enginePaths(home, kind)
const models = path.join(data, 'models')
const clean = () => {
  for (const link of [engineLink, models]) if (existsSync(link)) unlinkSync(link) // só os atalhos: motor e modelos de verdade ficam
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
const photos = path.join(home, 'fotos', 'Produtos ção')
const library = path.join(home, 'resultados')
const sha = (/** @type {string} */ f) => createHash('sha256').update(readFileSync(f)).digest('hex')
/** Os resultados de um lote, com o tamanho. @param {string} dir */
const results = dir => Object.fromEntries(readdirSync(path.join(library, 'Lotes', dir)).map(f => [f, imageSize(readFileSync(path.join(library, 'Lotes', dir, f)))]))
/** Põe a orientação 6 (deitada) num JPEG. @param {Buffer} jpg */
const turned = jpg => {
  const exif = Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000', 'hex')
  return Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)])
}

mkdirSync('.verify', { recursive: true })
clean()
for (const d of [path.join(data, 'output'), path.join(data, 'input'), path.join(photos, 'subpasta')]) mkdirSync(d, { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
symlinkSync(path.join(enginePaths(real, kind).data, 'models'), models, 'junction')
writeFileSync(path.join(data, 'frames-history.json'), '[]')
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind, FRAMES_LANG: '', FRAMES_TEST_LIBRARY: library, FRAMES_TEST_BATCH: photos })

/** @type {any} */
let app
try {
  app = await launch()
  let { cdp, js, shot, waitFor } = app
  const ready = () => waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 300)
  await ready()
  const setLang = async (/** @type {string} */ lang) => {
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await waitFor('app de volta', `!!document.querySelector(".foot .ready") && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
  }
  const nav = async (/** @type {string} */ icon) => {
    await js(`(() => { const b = document.querySelector('.nav-item:has([data-icon=${icon}])'); if (!b) throw new Error('Item da lateral sumiu: ${icon}'); b.click() })()`)
    await sleep(500)
  }
  const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Botão sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Botão desligado: ' + ${JSON.stringify(sel)}); e.click() })()`)
  const view = () => js('window.api.batchState()')
  const state = (/** @type {string} */ s, /** @type {string} */ what, secs = 240) => waitFor(what, `!!document.querySelector('[data-batch-state=${s}]')`, secs)
  const doneIs = (/** @type {number} */ n) => waitFor(`${n} prontas`, `window.api.batchState().then(b => b.done >= ${n})`, 240)
  const pick = async () => {
    await waitFor('botão da pasta', `!!document.querySelector('[data-batch-pick]')`, 20)
    await click('[data-batch-pick]')
    await waitFor('pasta lida', `!!document.querySelector('[data-batch-folder]')`, 30)
  }
  const fresh = async () => {
    await click('[data-batch-new]')
    await pick()
  }
  /** Imagem de verdade feita no app: um objeto num fundo. @param {number} w @param {number} h @param {string} type */
  const draw = async (w, h, type) =>
    Buffer.from(
      await js(`(() => { const c = document.createElement('canvas'); c.width = ${w}; c.height = ${h}; const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, ${w}, ${h}); g.addColorStop(0, '#9ab'); g.addColorStop(1, '#456'); x.fillStyle = g; x.fillRect(0, 0, ${w}, ${h}); x.fillStyle = '#c33'; x.beginPath(); x.ellipse(${w / 2}, ${h / 2}, ${w / 4}, ${h / 3}, 0, 0, 7); x.fill(); x.fillStyle = '#fff'; x.fillRect(${w / 2.2}, ${h / 4}, ${w / 12}, ${h / 8}); return c.toDataURL('image/${type}').split(',')[1] })()`),
      'base64',
    )

  await setLang('pt-BR')
  const put = (/** @type {string} */ name, /** @type {Buffer | string} */ b) => writeFileSync(path.join(photos, name), b)
  const [jpg, png, webp] = [await draw(320, 200, 'jpeg'), await draw(240, 240, 'png'), await draw(200, 300, 'webp')]
  put('foto 10.jpg', jpg)
  put('foto 2.jpg', turned(jpg))
  put('igual.jpg', jpg)
  put('igual.png', png)
  put('ação 日本.webp', webp)
  put('estragada.png', Buffer.concat([png.subarray(0, 60), Buffer.alloc(40)])) // cabeçalho certo, imagem cortada
  const bad = Buffer.from(png)
  bad[25] = 7 // tipo de cor que não existe: só o motor percebe
  put('ruim.png', bad)
  const huge = Buffer.from(png)
  huge.writeUInt32BE(12_000, 16)
  huge.writeUInt32BE(9_000, 20)
  put('gigante.png', huge)
  put('notas.txt', 'x')
  put('falsa.jpg', 'só o nome')
  writeFileSync(path.join(photos, 'subpasta', 'dentro.png'), png)
  const before = Object.fromEntries(readdirSync(photos).filter(f => f !== 'subpasta').map(f => [f, sha(path.join(photos, f))]))
  const untouched = () => {
    for (const [f, h] of Object.entries(before)) fail(sha(path.join(photos, f)) === h, `A original mudou: ${f}`)
    fail(readdirSync(photos).length === Object.keys(before).length + 1, 'Apareceu arquivo na pasta das originais.')
  }
  const tidy = async () => {
    fail(!readdirSync(path.join(data, 'output')).some(f => /\.png$/.test(f)), `Sobrou resultado na pasta do motor: ${readdirSync(path.join(data, 'output'))}`)
    fail(!readdirSync(path.join(data, 'input')).some(f => f.startsWith('frames_')), `Sobrou imagem na entrada do motor: ${readdirSync(path.join(data, 'input'))}`)
    fail((await js('window.api.history().then(h => h.length)')) === 0, 'O lote entrou no Histórico.')
  }

  // Ampliar 2x no Real-ESRGAN: o que entra, o que fica de fora e o que falha.
  await nav('batch')
  // A página fica no centro da área de trabalho, como o Studio e o Carrossel: nada de começar no canto.
  for (const [width, height] of [[1120, 700], [1910, 1000], [2560, 1300]]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await sleep(400)
    const off = await js(`(() => { const w = document.querySelector('.work'), mid = w.getBoundingClientRect().left + w.clientWidth / 2; return ['.studio-hero h1', '.studio-composer'].map(s => { const r = document.querySelector('.page.batch ' + s).getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - mid) }) })()`)
    fail(off.every((/** @type {number} */ o) => o < 2), `Fora do centro em ${width}x${height}: ${off}`)
  }
  await cdp('Emulation.clearDeviceMetricsOverride')
  await sleep(300)
  await pick()
  const said = await js(`document.querySelector('[data-batch-folder]').innerText`)
  for (const t of ['Produtos ção', '8 imagens', '1 arquivo de outro tipo', '1 imagem que não abre']) fail(said.includes(t), `Faltou "${t}": ${said}`)
  fail((await js(`document.querySelector('[data-batch-large]')?.innerText ?? ''`)).includes('1 imagem'), 'Faltou o aviso da imagem grande demais.')
  fail((await js(`document.querySelectorAll('.batch-thumbs img').length`)) > 3, 'Faltaram as miniaturas.')
  await click('[data-engine=gan]')
  await sleep(200)
  await shot('140-lote-pasta')
  await click('[data-batch-start]')
  await state('running', 'lote rodando', 20)
  await waitFor('conta na lateral', `/\\d\\/7/.test(document.querySelector('.nav-count')?.innerText ?? '')`, 30)
  await shot('141-lote-rodando')
  await state('done', 'lote pronto')
  const one = await view()
  fail(one.done === 5 && one.failed.map((/** @type {any} */ f) => f.name).join() === 'estragada.png,ruim.png' && /incompleto/.test(one.failed[0].error) && one.last?.src, `Conta errada: ${JSON.stringify(one)}`)
  const up = results('Produtos ção - Ampliar 2x')
  const want = { 'ação 日本.png': [400, 600], 'foto 2.png': [400, 640], 'foto 10.png': [640, 400], 'igual.png': [640, 400], 'igual (2).png': [480, 480] }
  fail(Object.keys(up).length === 5, `Resultados a mais ou a menos: ${Object.keys(up)}`)
  for (const [f, [w, h]] of Object.entries(want)) fail(up[f]?.width === w && up[f]?.height === h, `Resultado errado em ${f}: ${JSON.stringify(up[f])}`)
  untouched()
  await tidy()
  await js(`document.querySelector('.batch-failed').open = true`)
  await shot('142-lote-pronto')

  // A que falhou, consertada, tenta de novo sozinha.
  put('estragada.png', png)
  rmSync(path.join(photos, 'ruim.png'))
  delete before['ruim.png']
  before['estragada.png'] = sha(path.join(photos, 'estragada.png'))
  const stamp = statSync(path.join(library, 'Lotes', 'Produtos ção - Ampliar 2x', 'foto 2.png')).mtimeMs
  await click('[data-batch-retry]')
  await waitFor('todas prontas', `window.api.batchState().then(b => b.state === 'done' && b.done === 6 && b.failedCount === 1 && /não está mais na pasta/.test(b.failed[0].error))`, 60)
  fail(statSync(path.join(library, 'Lotes', 'Produtos ção - Ampliar 2x', 'foto 2.png')).mtimeMs === stamp, 'Tentar de novo refez o que já estava pronto.')

  // Remover fundo: parar no meio e continuar.
  rmSync(path.join(photos, 'gigante.png'))
  delete before['gigante.png']
  await fresh()
  await click('[data-tool=cutout]')
  await sleep(200)
  await click('[data-batch-start]')
  await doneIs(1)
  await click('[data-batch-stop]')
  await state('stopped', 'lote parado', 60)
  const half = await view()
  fail(half.done >= 1 && half.done < 6 && !half.failedCount && !half.why, `Parar contou errado: ${JSON.stringify(half)}`)
  await shot('143-lote-parado')

  // Fechar o app parado e no meio: volta parado, e continua do ponto.
  app.close()
  await sleep(4000)
  app = await launch()
  ;({ cdp, js, shot, waitFor } = app)
  await ready()
  await nav('batch')
  await state('stopped', 'lote de volta depois de reabrir', 20)
  await click('[data-batch-resume]')
  await doneIs(half.done + 1)
  app.close()
  await sleep(4000)
  app = await launch()
  ;({ cdp, js, shot, waitFor } = app)
  await ready()
  await nav('batch')
  const back = await view()
  fail(back.done > half.done && !back.failedCount && ['stopped', 'done'].includes(back.state), `Fechar no meio perdeu a conta: ${JSON.stringify(back)}`)

  // A pasta some: para com o motivo, sem gastar as imagens como falha; de volta, continua.
  if (back.state === 'stopped') {
    renameSync(photos, `${photos}-x`)
    await click('[data-batch-resume]')
    await waitFor('motivo da parada', `window.api.batchState().then(b => b.state === 'stopped' && /não foi encontrada/.test(b.why))`, 60)
    fail((await view()).failedCount === back.failedCount, 'A pasta que sumiu contou como imagem ruim.')
    renameSync(`${photos}-x`, photos)
    await click('[data-batch-resume]')
  } else console.log('Aviso: o lote acabou antes de fechar; a pasta que some não foi provada nesta rodada.')
  await waitFor('recortes prontos', `window.api.batchState().then(b => b.state === 'done')`, 240)
  const cut = await view()
  fail(cut.done === 6 && !cut.failedCount, `Recortes errados: ${JSON.stringify(cut)}`)
  const cuts = results('Produtos ção - Remover fundo')
  // Fechar no meio pode refazer a imagem da vez com outro nome, nunca por cima.
  fail(['ação 日本.png', 'foto 2.png', 'foto 10.png', 'igual.png', 'igual (2).png', 'estragada.png'].every(f => cuts[f]), `Faltou recorte: ${Object.keys(cuts)}`)
  fail(cuts['foto 2.png']?.width === 200 && cuts['foto 2.png']?.height === 320, 'O recorte da foto deitada saiu com outro tamanho.')
  untouched()
  await tidy()

  // Editar, com o pedido em português, e outra geração no meio.
  for (const f of ['foto 10.jpg', 'igual.jpg', 'igual.png', 'estragada.png', 'falsa.jpg', 'notas.txt']) {
    rmSync(path.join(photos, f))
    delete before[f]
  }
  await fresh()
  await click('[data-tool=edit]')
  await sleep(200)
  fail(await js(`document.querySelector('[data-batch-start]').disabled`), 'Editar sem dizer o que mudar deveria ficar desligado.')
  await js(`(() => { const t = document.querySelector('.batch textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'deixe a forma vermelha azul'); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await sleep(200)
  await shot('144-lote-editar')
  await click('[data-batch-start]')
  await state('running', 'lote de edição', 20)
  const other = await js(`(async () => { const b = Uint8Array.from(atob('${png.toString('base64')}'), c => c.charCodeAt(0)); const e = await window.api.upscale('prova-no-meio', { factor: 2, engine: 'gan', image: b, name: 'no meio', width: 240, height: 240 }); return e.file })()`)
  await state('done', 'edições prontas')
  const edit = await view()
  fail(edit.done === 2 && !edit.failedCount, `Edições erradas: ${JSON.stringify(edit)}`)
  const edits = results('Produtos ção - Editar')
  fail(edits['foto 2.png']?.width === 200 && edits['foto 2.png']?.height === 320 && edits['ação 日本.png']?.height === 300, `Tamanho das edições: ${JSON.stringify(edits)}`)
  const list = await js('window.api.history().then(h => h.map(e => e.file))')
  fail(list.length === 1 && list[0] === other && existsSync(path.join(data, 'output', other)), `A geração do meio não ficou no Histórico: ${list}`)
  untouched()
  await shot('145-lote-editado')

  // A pasta de resultados não aceita gravar (há um arquivo no lugar dela): para com o motivo, sem gastar as imagens.
  await fresh()
  await click('[data-tool=cutout]')
  await sleep(200)
  renameSync(library, `${library}-x`)
  writeFileSync(library, 'x')
  await click('[data-batch-start]')
  await waitFor('parada sem destino', `window.api.batchState().then(b => b?.state === 'stopped' && b.why && !b.failedCount && !b.done)`, 60)
  rmSync(library)
  renameSync(`${library}-x`, library)

  // A mesma pasta e a mesma ferramenta de novo: outra pasta de resultados.
  await fresh()
  await click('[data-tool=upscale]')
  await sleep(200)
  await click('[data-engine=gan]')
  await sleep(200)
  await click('[data-batch-start]')
  await waitFor('segundo Ampliar', `window.api.batchState().then(b => b.state === 'done')`, 120)
  fail(Object.keys(results('Produtos ção - Ampliar 2x (2)')).length === 2 && Object.keys(results('Produtos ção - Ampliar 2x')).length === 6, 'O segundo lote mexeu no primeiro.')

  // Pedidos tortos direto na ação.
  const refused = (/** @type {string} */ call) => js(`${call}.then(() => '', e => String(e.message))`)
  fail(await refused(`window.api.batchStart({ tool: 'upscale' })`), 'Começar sem escolher a pasta deveria recusar.')
  fail(await refused(`window.api.batchPick().then(() => window.api.batchStart({ tool: 'edit', text: '  ' }))`), 'Editar sem texto deveria recusar.')

  // Os 8 idiomas na janela mínima: antes de começar e com o lote pronto.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1120, height: 700, deviceScaleFactor: 1, mobile: false })
  const check = async (/** @type {string} */ where) => {
    const bad = await js(`(() => {
      const box = document.querySelector('.batch-card'), edge = box.getBoundingClientRect().right - 20
      return [...box.querySelectorAll('*')].filter(e => !e.closest('svg') && e.getBoundingClientRect().right > edge + 1).map(e => 'passou: ' + e.className + ' ' + e.innerText?.slice(0, 30))
        .concat([...box.querySelectorAll('.btn, .tabs button'), ...document.querySelectorAll('.nav-label')].filter(e => (!e.matches('.studio-write') && e.getBoundingClientRect().height > (e.matches('[data-batch-pick]') ? 54 : 46)) || e.scrollWidth > e.clientWidth + 1).map(e => 'apertado: ' + e.innerText))
    })()`)
    fail(!bad.length, `${where}: ${bad.join(' | ')}`)
  }
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await nav('batch')
    await waitFor('lote pronto', `!!document.querySelector('[data-batch-state=done]')`, 20)
    await check(`${lang}, pronto`)
  }
  await click('[data-batch-new]')
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await nav('batch')
    await pick()
    await check(`${lang}, ampliar`)
    await click('[data-tool=edit]')
    await sleep(250)
    await check(`${lang}, editar`)
    await shot(`146-lote-${lang}`)
  }
  console.log('APROVADO: lote.')
} catch (err) {
  await app?.shot('149-lote-falhou').catch(() => {})
  throw err
} finally {
  app?.close()
  await sleep(4000)
  clean()
}

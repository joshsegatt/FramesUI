// @ts-check
// Prova do editor de nós no app real, sem placa: motor de mentira (fake-home.mjs). Fluxos do ComfyUI abrem sem um nó em cima do outro, a
// busca de nós e a das listas longas, copiar e colar nós, sair do Fluxo e voltar, os modelos que faltam em duas abas, arquivo solto ou colado, a prévia no nó que está gerando, a seed que anda de um em um, a cópia sem o
// pedido dentro, o nó pago recusado e os 8 idiomas. As abas, o menu e o
// resto do editor são do verify:editor, que precisa do motor. Uso: npm run verify:nodes.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { enginePaths } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { connect, launch, sleep } from './cdp.mjs'
import { fakeHome } from './fake-home.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const { home, clean } = fakeHome()
const { engine } = enginePaths(home, 'frames')
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados'), FRAMES_TEST_EXPORT_DIR: path.join(home, 'exportados') })
mkdirSync('.verify', { recursive: true })
const read = (/** @type {string} */ file) => JSON.parse(readFileSync(file, 'utf8'))
// O catálogo de mentira não tem o nó que abre som.
const { LoadAudio } = read('test/fixtures/sound-catalog.json')
writeFileSync(path.join(engine, 'catalog.json'), JSON.stringify({ ...read(path.join(engine, 'catalog.json')), LoadAudio }))
/** Os pedidos que o motor recebeu. @returns {Record<string, { class_type: string, inputs: any }>[]} */
const asked = () => readFileSync(path.join(engine, 'asked.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))

const INSPECT = 9335
/** @type {any} */
let app
/** @type {any} */
let host
try {
  app = await launch([`--inspect=${INSPECT}`])
  host = await connect((await (await fetch(`http://127.0.0.1:${INSPECT}/json`)).json())[0])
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
  const key = async (/** @type {string} */ k, code = k, vk = 0, modifiers = 0) => {
    for (const type of ['rawKeyDown', 'keyUp']) await app.cdp('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, modifiers })
    await sleep(200)
  }
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  // As abas da rodada anterior ficam no perfil da prova, e com 12 abertas o app não abre outra.
  await js(`Object.keys(localStorage).filter(k => k.startsWith('frames.flow')).forEach(k => localStorage.removeItem(k)); location.reload()`)
  await sleep(1500)
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  await speak('pt-BR')

  // ---- Fluxos do ComfyUI: medidos na tela, nenhum nó em cima de outro
  for (const name of ['video_wan2_2_5B_ti2v', 'utility_depth_anything3_video_depth_estimation', 'video_wan2_2_5B_fun_control', 'image_sdxl_simple']) {
    const doc = read(`test/fixtures/comfy/${name}.json`)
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

  // ---- Copiar e colar pela área de transferência (por eventos: a prova não mexe no que a pessoa copiou no Windows)
  const clip = (/** @type {string} */ kind) => js(`document.body.dispatchEvent(new ClipboardEvent('${kind}', { bubbles: true, cancelable: true, clipboardData: ${kind === 'paste' ? 'window.__clip' : 'window.__clip = new DataTransfer()'} }))`)
  const count = () => js(`document.querySelectorAll('.react-flow__node-frames').length`)
  const had = await count()
  await js(`document.querySelector('.react-flow__node-frames').click()`)
  await sleep(200)
  await clip('copy')
  const copied = JSON.parse(await js(`window.__clip.getData('text/plain')`))
  fail(copied.part && copied.nodes.length === 1, `Copiou ${JSON.stringify(copied).slice(0, 200)}`)
  await clip('paste')
  await sleep(300)
  fail((await count()) === had + 1, 'O nó copiado não entrou.')
  await js(`(() => { window.__clip = new DataTransfer(); window.__clip.setData('text/plain', 'só um texto') })()`)
  await clip('paste')
  // Depois de colado, o DataTransfer não aceita outro texto.
  await js(`(window.__clip = new DataTransfer()).setData('text/plain', ${JSON.stringify(readFileSync('test/fixtures/comfy/image_sdxl_simple.json', 'utf8'))})`)
  await clip('paste')
  await waitFor('fluxo colado', `document.querySelector('.flow-tab[data-on]')?.innerText.includes('Fluxo colado')`, 10)

  // ---- Arquivo solto: vira o nó que o abre; em cima de um nó, entra nele; com um fluxo dentro, abre
  const give = (/** @type {string} */ name, /** @type {string} */ mime, /** @type {Buffer} */ bytes, on = '.flow') =>
    js(`(() => { const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob('${bytes.toString('base64')}'), c => c.charCodeAt(0))], '${name}', { type: '${mime}' })); document.querySelector('${on}').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 500, clientY: 300 })) })()`)
  const photo = readFileSync('src/renderer/assets/frames-mark.png')
  const before = await count()
  await give('foto.png', 'image/png', photo)
  await waitFor('nó da foto', `document.querySelectorAll('.react-flow__node-frames').length === ${before + 1} && document.querySelector('.selected .fnode-image img')?.naturalWidth > 0`, 15)
  const put = await js(`document.querySelector('.selected .fnode-image select').value`)
  await give('outra.png', 'image/png', photo, '.selected .fnode')
  await waitFor('foto trocada no nó', `document.querySelector('.selected .fnode-image select').value !== ${JSON.stringify(put)}`, 15)
  fail((await count()) === before + 1, 'A foto solta num nó fez outro nó.')
  const wav = Buffer.alloc(44 + 16000)
  wav.write('RIFF', 0), wav.writeUInt32LE(36 + 16000, 4), wav.write('WAVEfmt ', 8), wav.writeUInt32LE(16, 16), wav.writeUInt16LE(1, 20), wav.writeUInt16LE(1, 22), wav.writeUInt32LE(8000, 24), wav.writeUInt32LE(16000, 28), wav.writeUInt16LE(2, 32), wav.writeUInt16LE(16, 34), wav.write('data', 36), wav.writeUInt32LE(16000, 40)
  await give('som.wav', 'audio/wav', wav)
  await waitFor('nó do som', `document.querySelector('.selected .fnode-image audio')?.duration > 0`, 15)
  await give('cena.mp4', 'video/mp4', readFileSync('src/renderer/assets/destaque/gato.mp4'))
  await waitFor('nó do vídeo', `document.querySelector('.selected .fnode-image video')?.videoWidth > 0`, 15)
  await app.shot('nos-arquivos')
  await give('com fluxo.mp3', 'audio/mpeg', Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0]), Buffer.from(JSON.stringify(read('test/fixtures/comfy/image_sdxl_simple.json'))), Buffer.from([0])]))
  await waitFor('fluxo de dentro do som', `document.querySelector('.flow-tab[data-on]')?.innerText.includes('com fluxo')`, 10)

  // ---- A ponta de um fio: solta no vazio, ele sai; Ctrl+Z traz de volta
  await waitFor('fios', `document.querySelectorAll('.react-flow__edge').length > 3`, 10)
  const wires = () => js(`document.querySelectorAll('.react-flow__edge').length`)
  const [all0, end] = [await wires(), await js(`(() => { for (const a of document.querySelectorAll('.react-flow__edgeupdater-target')) { const r = a.getBoundingClientRect(); const [x, y] = [r.x + 4, r.y + r.height / 2]; if (document.elementFromPoint(x, y) === a) return [x, y] } })()`)]
  const free = await js(`(() => { for (let y = innerHeight - 120; y > 200; y -= 20) for (let x = 200; x < innerWidth - 300; x += 40) if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return [x, y] })()`)
  const mouse = (/** @type {string} */ type, /** @type {number[]} */ [x, y]) => app.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 })
  const drag = async (/** @type {number[]} */ to) => {
    for (const [type, at] of /** @type {[string, number[]][]} */ ([['mouseMoved', end], ['mousePressed', end], ['mouseMoved', [end[0] - 30, end[1] + 30]], ['mouseMoved', to], ['mouseReleased', to]])) await mouse(type, at)
    await sleep(400)
  }
  await drag([end[0] + 14, end[1] + 13])
  fail((await wires()) === all0, 'O fio solto perto do ponto dele sumiu.')
  // Em cima de um nó, longe dos pontos, o fio volta e a busca não abre: só o fundo é o vazio.
  const body = await js(`(() => { const a = document.elementFromPoint(${end[0]}, ${end[1]}); for (const t of document.querySelectorAll('.react-flow__node-frames .fnode-head, .react-flow__node-frames header')) { const r = t.getBoundingClientRect(); const [x, y] = [r.x + r.width / 2, r.y + r.height / 2]; if (Math.hypot(x - ${end[0]}, y - ${end[1]}) > 60 && document.elementFromPoint(x, y)?.closest('.react-flow__node') === t.closest('.react-flow__node')) return [x, y] } })()`)
  fail(body, 'Nenhum nó à vista para soltar o fio em cima.')
  await drag(body)
  fail((await wires()) === all0, 'O fio solto em cima de um nó sumiu.')
  fail(!(await js(`!!document.querySelector('.palette')`)), 'O fio solto em cima de um nó abriu a busca.')
  await drag(free)
  fail((await wires()) === all0 - 1, `Fios: ${all0} antes, ${await wires()} depois de soltar um.`)
  await app.shot('nos-fio')
  if (await js(`!!document.querySelector('.palette')`)) await key('Escape', 'Escape', 27)
  // Com o dedo, puxar um fio de um ponto e soltar no vazio abre a busca, como com o mouse.
  const from = await js(`(() => { for (const h of document.querySelectorAll('.react-flow__node-frames .react-flow__handle.source')) { const r = h.getBoundingClientRect(); const [x, y] = [r.x + r.width / 2, r.y + r.height / 2]; if (document.elementFromPoint(x, y) === h) return [x, y] } })()`)
  fail(from, 'Nenhum ponto de saída à vista.')
  for (const [type, at] of /** @type {[string, number[] | null][]} */ ([['touchStart', from], ['touchMove', [from[0] + 30, from[1] + 30]], ['touchMove', free], ['touchEnd', null]])) await app.cdp('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] })
  await waitFor('a busca, com o dedo', `!!document.querySelector('.palette')`, 5)
  if (await js(`!!document.querySelector('.palette')`)) await key('Escape', 'Escape', 27)

  // ---- Seed de um em um, três execuções, e a prévia no nó que gera
  const doc = read('test/fixtures/comfy/image_sdxl_simple.json')
  const steps = doc.nodes.find((/** @type {any} */ n) => n.widgets_values?.includes?.('randomize') || n.widgets_values?.includes?.('fixed'))
  const k = steps.widgets_values.findIndex((/** @type {any} */ v) => ['randomize', 'fixed'].includes(v))
  steps.widgets_values[k] = 'increment'
  steps.widgets_values[k - 1] = 40
  const seedOf = `document.querySelector('.react-flow__node[data-id="${steps.id}"] .fnode-seed input').value`
  // Em qualquer página, também nas que não recebem foto: o arquivo de fluxo abre no editor.
  await js(`document.querySelector('.nav-item:has([data-icon=history])').click()`)
  await waitFor('Histórico', `!document.querySelector('.flow')?.offsetParent`, 10)
  for (const type of ['dragover', 'drop']) {
    await js(`(() => { const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(JSON.stringify(doc))}], 'soma um.json', { type: 'application/json' })); document.querySelector('.app').dispatchEvent(new DragEvent('${type}', { bubbles: true, cancelable: true, dataTransfer: dt })) })()`)
    await sleep(200)
  }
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

  // ---- A cópia na pasta de resultados não leva o pedido; a do Histórico, sim; com a chave ligada, as duas
  const library = String(process.env.FRAMES_TEST_LIBRARY)
  const newest = async () => {
    const [e] = await js('window.api.history()')
    return { inside: readFileSync(path.join(home, 'data', 'output', e.file)), copy: readFileSync(e.saved), saved: e.saved }
  }
  const runAgain = async (/** @type {number} */ n) => {
    await js(`document.querySelector('.flow-bar .btn.primary').click()`)
    await waitFor('mais um resultado', `window.api.history().then(l => l.length >= ${n})`, 60)
  }
  const plain = await newest()
  fail(plain.saved.startsWith(library) && plain.inside.includes('class_type'), 'O arquivo do Histórico perdeu o pedido.')
  fail(!plain.copy.includes('class_type') && plain.copy.includes('digitalsourcetype/'), 'A cópia leva o pedido, ou perdeu a marca de origem.')
  await js('window.api.setLibrary({ flow: true })')
  await js(`(() => { const i = document.querySelector('.flow-times input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '1'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await sleep(200)
  await runAgain((await js('window.api.history()')).length + 1)
  const full = await newest()
  fail(full.saved !== plain.saved && full.copy.equals(full.inside) && full.copy.includes('class_type'), 'Com a chave ligada, a cópia não levou o pedido.')
  await js('window.api.setLibrary({ flow: false })')
  fail(readdirSync(library, { recursive: true }).every(f => !String(f).endsWith('.part')), 'Sobrou arquivo pela metade.')

  // O vídeo de um slide exportado pelo Carrossel também sai sem o pedido.
  await js(`window.api.runFlow({ 1: { class_type: 'SaveVideo', inputs: { text: 'segredo' } } }, { run: 'video' })`)
  const [video] = await js('window.api.history()')
  fail(video.kind === 'video' && readFileSync(path.join(home, 'data', 'output', video.file)).includes('segredo'), 'O vídeo de mentira não tem o pedido.')
  const folder = await js(`window.api.carouselExport({ title: 'prova', slides: [new Uint8Array([255, 216, 255, 217])], videos: [{ at: 0, file: ${JSON.stringify(video.file)} }] })`)
  const sentClip = readFileSync(path.join(folder, '01.mp4'))
  fail(sentClip.length > 1000 && !sentClip.includes('segredo'), 'O vídeo exportado pelo Carrossel leva o pedido.')

  // ---- Fluxo com um nó de serviço pago: recusado no nó, e nada chega ao motor
  const sent = asked().length
  await drop('pago.json', { 1: { class_type: 'GeminiImage2Node', inputs: { prompt: 'segredo da pessoa', model: 'gemini-3-pro-image-preview', seed: 1, aspect_ratio: 'auto', resolution: '1K', response_modalities: 'IMAGE' } }, 2: { class_type: 'SaveImage', inputs: { images: ['1', 0], filename_prefix: 'x' } } })
  await waitFor('fluxo pago', `document.querySelector('.flow-tab[data-on]')?.innerText.includes('pago')`, 15)
  await js(`document.querySelector('.flow-bar .btn.primary').click()`)
  await waitFor('recusa', `document.body.innerText.includes('Nada foi enviado') && document.querySelector('.react-flow__node[data-id="1"] .fnode')?.dataset.status === 'error'`, 20)
  await app.shot('nos-pago')
  fail(asked().length === sent, 'O fluxo com um nó pago chegou ao motor.')

  // ---- Nó que o motor não tem, longe da vista: o motivo certo, e o nó à vista
  await drop('falta-no.json', { nodes: [
    { id: 1, type: 'NoDeFora', pos: [6000, 4000], size: [300, 100], inputs: [], outputs: [{ name: 'IMAGE', type: 'IMAGE', links: [1] }], widgets_values: [] },
    { id: 2, type: 'SaveImage', pos: [0, 0], size: [300, 300], inputs: [{ name: 'images', type: 'IMAGE', link: 1 }], outputs: [], widgets_values: ['x'] },
  ], links: [[1, 1, 0, 2, 0, 'IMAGE']], version: 0.4 })
  await waitFor('o fluxo com o nó que falta', `document.querySelector('.flow-tab[data-on]')?.innerText.includes('falta-no')`, 10)
  await sleep(500)
  await key('Enter', 'Enter', 13, 2)
  await waitFor('o motivo', `/NoDeFora/.test(document.querySelector('.flow-note')?.innerText ?? '') && !/entradas faltando/.test(document.querySelector('.flow-note').innerText)`, 10)
  await sleep(500)
  const lost = await js(`(r => r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight)(document.querySelector('.react-flow__node[data-id="1"]')?.getBoundingClientRect())`)
  await app.shot('nos-falta')
  fail(lost, 'O nó com erro ficou fora da vista.')

  // ---- Fluxo solto no Início abre no editor, não vira "imagem inválida"
  await js(`document.querySelector('.side .nav-item:has([data-icon=home])').click()`)
  await waitFor('Início', `!!document.querySelector('.composer textarea')`, 10)
  await js(`(async () => {
    const dt = new DataTransfer(); dt.items.add(new File([JSON.stringify({ 1: { class_type: 'EmptyLatentImage', inputs: {} } })], 'do-inicio.json', { type: 'application/json' }))
    for (const type of ['dragover', 'drop']) { document.querySelector('.composer textarea').dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true })); await new Promise(r => setTimeout(r, 200)) }
  })()`)
  await waitFor('o fluxo solto no Início', `document.querySelector('.flow-tab[data-on]')?.innerText.includes('do-inicio')`, 15)

  // ---- Ctrl+Enter segurado põe um pedido só na fila
  await drop('segurar.json', read('test/fixtures/comfy/image_sdxl_simple.json'))
  await waitFor('fluxo aberto', `document.querySelector('.flow-tab[data-on]')?.innerText.includes('segurar')`, 15)
  const idle = `![...document.querySelectorAll('.flow-queue li')].some(l => ['running', 'waiting'].includes(l.dataset.state))`
  const alone = asked().length
  for (let i = 0; i < 6; i++) await app.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 2, autoRepeat: i > 0 })
  await app.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 2 })
  await sleep(800)
  await waitFor('fila terminada', idle, 60)
  fail(asked().length === alone + 1, `Ctrl+Enter segurado fez ${asked().length - alone} pedidos.`)

  // ---- Sair do Fluxo e voltar: o desfazer, a imagem no nó e a posição da tela continuam; o que terminou nesse meio tempo aparece
  const page = (/** @type {string} */ icon) => js(`document.querySelector('.side .nav-item:has([data-icon=${icon}])').click()`)
  const back = async () => {
    await js(`document.querySelectorAll('.top .tabs button')[2].click()`)
    await waitFor('editor', `document.querySelectorAll('.react-flow__node').length > 0`, 20)
    await sleep(600)
  }
  const pictures = () => js(`document.querySelectorAll('.fnode-images img').length`)
  const place = () => js(`document.querySelector('.react-flow__viewport').style.transform`)
  fail((await pictures()) > 0, 'A prova precisa de uma imagem no nó.')
  const whole = await count()
  await js(`[...document.querySelectorAll('.react-flow__node-frames')].find(n => !n.querySelector('.fnode-images')).click()`)
  await sleep(200)
  await key('Delete', 'Delete', 46)
  fail((await count()) === whole - 1, 'O nó não saiu.')
  await js(`document.querySelector('.flow-zoom button').click()`)
  await sleep(500)
  const [shown, was] = [await pictures(), await place()]
  await page('history')
  await sleep(500)
  await back()
  fail((await pictures()) === shown && (await place()) === was, `Na volta: ${await pictures()} imagens de ${shown}, tela em ${await place()}, era ${was}.`)
  await app.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 })
  await sleep(400)
  fail((await count()) === whole, 'Depois de sair e voltar, Ctrl+Z não trouxe o nó apagado.')
  await js(`document.querySelector('.flow-tab-new').click()`)
  await waitFor('aba nova', `document.querySelectorAll('.react-flow__node').length > 0`, 10)
  await sleep(500)
  await js(`document.querySelector('.flow-bar .btn.primary').click()`)
  await sleep(150)
  await page('history')
  const made = (await js('window.api.history()')).length
  await waitFor('resultado fora do Fluxo', `window.api.history().then(l => l.length > ${made})`, 30)
  await sleep(500)
  await back()
  fail((await pictures()) > 0, 'O que terminou com o editor fechado não aparece no nó.')

  // ---- Modelos que faltam: o aviso é da aba que os pediu, esteja ela à vista ou não. O download é de mentira: nada vem da internet
  await host.js(`(() => {
    const { ipcMain, BrowserWindow } = process.getBuiltinModule('module').createRequire(process.cwd() + '/x.js')('electron')
    const have = globalThis.have = new Set()
    globalThis.pulls = 0
    for (const c of ['frames:flow-models', 'frames:flow-download']) ipcMain.removeHandler(c)
    ipcMain.handle('frames:flow-models', async (_, list) => (await new Promise(r => setTimeout(r, 400)), { files: list.filter(m => !have.has(m.name)).map(m => ({ ...m, size: 1e9 })), manual: [] }))
    ipcMain.handle('frames:flow-download', (_, list) => {
      const send = v => BrowserWindow.getAllWindows().forEach(w => w.webContents.send('frames:download', { template: 'flow', ...v }))
      pulls++
      send({ file: list[0].name, index: 1, count: list.length, received: 4e8, total: 1e9, speed: 48e6 })
      return new Promise(done => (globalThis.arrive = () => { for (const m of list) have.add(m.name); send({ done: true }); done() }))
    })
  })()`)
  const need = `document.querySelector('.flow-need')?.innerText ?? ''`
  const tabOf = (/** @type {string} */ name) => `[...document.querySelectorAll('.flow-tab')].find(t => t.innerText.includes('${name}'))`
  const pull = `[...document.querySelectorAll('.flow-need .btn')].find(b => b.innerText.trim() === 'Baixar')`
  for (const name of ['segurar', 'com fluxo', 'soma um']) await js(`${tabOf(name)}?.querySelector('.flow-tab-close').click()`).then(() => sleep(300)).then(() => js(`document.querySelector('dialog[open] button:last-of-type')?.click()`)).then(() => sleep(300))
  // Trocar de aba antes de a conferência responder também não perde o aviso.
  await drop('falta A.json', read('test/fixtures/comfy/video_wan2_2_5B_ti2v.json'))
  await waitFor('aba A', `document.querySelector('.flow-tab[data-on]')?.innerText.includes('falta A')`, 15)
  await drop('falta B.json', read('test/fixtures/comfy/utility_depth_anything3_video_depth_estimation.json'))
  await waitFor('aviso da B', `/modelo/.test(${need})`, 10)
  await js(`${tabOf('falta A')}.querySelector('button').click()`)
  await waitFor('aviso da A', `/modelo/.test(${need})`, 5)
  await js(`${pull}.click()`)
  await waitFor('A baixando', `/40%/.test(${need})`, 5)
  await js(`${tabOf('falta B')}.querySelector('button').click()`)
  await sleep(400)
  fail(!/%/.test(await js(need)) && (await js(`!!${pull}`)), `A aba B mostra o download da A: ${await js(need)}`)
  await js(`${pull}.click()`)
  await sleep(300)
  fail(!/Baixando/.test(await js(need)) && (await js(`/outro fluxo/i.test(document.querySelector('.flow-note')?.innerText ?? '')`)), 'A aba B diz que baixa, e o app só baixa os da A.')
  await app.shot('nos-baixar-duas-abas')
  await page('history')
  await sleep(300)
  await host.js('arrive()')
  await sleep(300)
  await back()
  fail(/modelo/.test(await js(need)) && !/%/.test(await js(need)), `Com os da A prontos, o aviso da B tinha de ficar: ${await js(need)}`)
  await js(`${tabOf('falta A')}.querySelector('button').click()`)
  await sleep(400)
  fail(!(await js(need)), `Os modelos da A chegaram e o aviso ficou: ${await js(need)}`)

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
  host?.close?.()
  app?.close()
  await sleep(2000)
  clean()
}

// Prova das abas, do menu do botão direito, da aparência dos nós, da seed nova a cada execução e do áudio no editor de nós, no app
// real, numa pasta de dados à parte (<FRAMES_HOME>-editor, apagada no fim). O mouse e o teclado são de verdade (protocolo do navegador).
// Uso: npm run verify:editor [-- --no-card]   (precisa do motor e do Juggernaut XL no PC)
import { existsSync, linkSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { launch, sleep } from './cdp.mjs'

const real = framesHome()
const home = `${real}-editor`
const kind = engineKind(process.env, real)
const { data, engine: engineLink } = enginePaths(home, kind)
const clean = () => {
  if (existsSync(engineLink)) unlinkSync(engineLink) // só o atalho: o motor de verdade fica
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
mkdirSync('.verify', { recursive: true })
clean()
for (const d of ['output', 'input', 'models/checkpoints']) mkdirSync(path.join(data, d), { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
const CKPT = 'juggernautXL_v8Rundiffusion.safetensors'
if (!process.argv.includes('--no-card')) linkSync(path.join(enginePaths(real, kind).data, 'models/checkpoints', CKPT), path.join(data, 'models/checkpoints', CKPT))
writeFileSync(path.join(data, 'frames-history.json'), '[]')
process.env.FRAMES_HOME = home
process.env.FRAMES_ENGINE = kind
process.env.FRAMES_TEST_LIBRARY = path.join(home, 'resultados')

/** @type {any} */
let app
const js = (/** @type {string} */ code) => app.js(code)
const waitFor = (/** @type {string} */ what, /** @type {string} */ code, /** @type {number} */ s) => app.waitFor(what, code, s)
const at = async (/** @type {string} */ sel, dx = 0.5, dy = 0.5) => {
  const p = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width * ${dx}, y: r.top + r.height * ${dy} } })()`)
  fail(p, `Sumiu: ${sel}`)
  return p
}
const mouse = async (/** @type {{ x: number, y: number }} */ p, /** @type {any} */ opt = {}) => {
  const { button = 'left', clicks = 1, modifiers = 0 } = opt
  await app.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p })
  for (let n = 1; n <= clicks; n++) for (const type of ['mousePressed', 'mouseReleased']) await app.cdp('Input.dispatchMouseEvent', { type, ...p, button, clickCount: n, modifiers })
  await sleep(250)
}
const key = async (/** @type {string} */ k, code = k, vk = 0, modifiers = 0) => {
  for (const type of ['rawKeyDown', 'keyUp']) await app.cdp('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, modifiers })
  await sleep(250)
}
const drop = (/** @type {string} */ name, /** @type {unknown} */ doc) =>
  js(`(() => { const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(JSON.stringify(doc))}], ${JSON.stringify(name)})); document.querySelector('.flow').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })) })()`)
const node = (/** @type {string} */ id) => `.react-flow__node[data-id="${id}"]`
const item = async (/** @type {string} */ label) => {
  const n = await js(`[...document.querySelectorAll('.flow-menu.context > button')].findIndex(b => b.querySelector('span').innerText === ${JSON.stringify(label)})`)
  fail(n >= 0, `O menu não tem "${label}": ${await js(`document.querySelector('.flow-menu.context')?.innerText`)}`)
  await js(`[...document.querySelectorAll('.flow-menu.context > button')][${n}].click()`)
  await sleep(300)
}
const menuOn = async (/** @type {string} */ id) => {
  await mouse(await at(`${node(id)} header`, 0.4), { button: 'right' })
  fail(await js(`!!document.querySelector('.flow-menu.context')`), 'O botão direito deveria abrir o menu.')
}
const tabs = () => js(`[...document.querySelectorAll('.flow-tab')].map(t => t.querySelector('[role=tab]').innerText.trim() + (t.querySelector('i') ? '*' : '') + (t.dataset.on ? '<' : ''))`)
const tabNamed = (/** @type {string} */ name) => js(`(() => { const t = [...document.querySelectorAll('.flow-tab [role=tab]')].find(t => t.innerText.trim() === ${JSON.stringify(name)}); if (!t) throw new Error('Aba sumiu: ' + ${JSON.stringify(name)}); t.click() })()`)
const run = async () => {
  // A fila guarda as últimas: limpa antes, para a linha que aparece ser a desta execução.
  await js(`[...document.querySelectorAll('.flow-queue button')].find(b => b.innerText === 'Limpar')?.click()`)
  await waitFor('fila limpa', `!document.querySelector('.flow-queue li')`, 5)
  await js(`document.querySelector('.flow-bar .btn.primary').click()`)
  await waitFor('na fila', `!!document.querySelector('.flow-queue li')`, 10)
}
const done = () => waitFor('fila terminada', `document.querySelectorAll('.flow-queue li').length > 0 && ![...document.querySelectorAll('.flow-queue li')].some(l => ['running', 'waiting'].includes(l.dataset.state))`, 180)
const states = () => js(`[...document.querySelectorAll('.flow-queue li')].map(l => l.dataset.state).join()`)
const history = () => JSON.parse(readFileSync(path.join(data, 'frames-history.json'), 'utf8'))
const saved = (/** @type {string} */ what) => js(`(() => { const l = JSON.parse(localStorage.getItem('frames.flow.tabs')); const d = JSON.parse(localStorage.getItem('frames.flow.tab.' + l.active)); return ${what} })()`)
const openEditor = async () => {
  await js(`document.querySelectorAll('.top .tabs button')[2].click()`)
  await waitFor('editor', `document.querySelectorAll('.react-flow__node').length > 0 && !!document.querySelector('.flow-tabs')`, 60)
  await sleep(900)
}
const n = (/** @type {string} */ id, /** @type {string} */ type, /** @type {number} */ x, /** @type {number} */ y, /** @type {any} */ values, extra = {}) => ({ id, type, position: { x, y }, values, ...extra })
const e = (/** @type {string} */ a, /** @type {string} */ b, /** @type {string} */ field) => ({ id: `${a}-${b}`, source: a, sourceHandle: 'o0', target: b, targetHandle: `i:${field}` })
const frames = (/** @type {any[]} */ nodes, /** @type {any[]} */ edges) => ({ format: 'frames-flow', version: 1, name: '', nodes, edges, groups: [] })
// A seed vira a cor da imagem: cada execução com seed nova dá uma imagem diferente, sem modelo.
const COLOR = frames(
  [n('1', 'PrimitiveInt', 0, 0, { value: 7 }), n('2', 'EmptyImage', 380, 40, { width: 256, height: 256, batch_size: 1, color: 0 }), n('3', 'SaveImage', 760, 90, { filename_prefix: 'Frames' })],
  [e('1', '2', 'color'), e('2', '3', 'images')],
)
const SOUND = frames(
  [n('1', 'EmptyAudio', 0, 0, { duration: 1.5, sample_rate: 44100, channels: 2 }), n('2', 'PreviewAudio', 420, 0, {}), n('3', 'SaveAudioMP3', 420, 300, { filename_prefix: 'audio/Frames', quality: 'V0' }), n('4', 'SaveAudio', 420, 600, { filename_prefix: 'Frames_som' })],
  [e('1', '2', 'audio'), e('1', '3', 'audio'), e('1', '4', 'audio')],
)

try {
  app = await launch()
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
  // Parte do que a 0.17.0 deixava: um fluxo só, na chave antiga.
  await js(`(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('frames.flow')) localStorage.removeItem(k); localStorage.setItem('frames.flow.v2', ${JSON.stringify(JSON.stringify({ name: 'De antes', nodes: COLOR.nodes, edges: COLOR.edges, groups: [] }))}); location.reload() })()`)
  await sleep(1500)
  await waitFor('app de volta', '!!document.querySelector(".foot .ready")', 60)
  await openEditor()
  fail((await tabs()).join() === 'De antes*<' && (await js(`document.querySelectorAll('.react-flow__node').length`)) === 3, `O fluxo da versão anterior deveria ser a primeira aba: ${await tabs()}`)

  // ---- Seed nova a cada execução
  const seed = () => js(`document.querySelector('${node('1')} .fnode-seed input').value`)
  await run()
  await done()
  fail((await seed()) === '7', 'Sem o dado ligado, a seed não muda.')

  // ---- Várias vezes: sem o dado ligado, a primeira usa a seed do nó e as outras sorteiam
  const setTimes = (/** @type {string} */ v) => js(`(() => { const i = document.querySelector('.flow-times input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await setTimes('3')
  await run()
  await done()
  await waitFor('as três no Histórico', `[...document.querySelectorAll('.flow-queue li')].length >= 2`, 10)
  fail((await seed()) !== '7' && history().length === 3, `Três execuções, três imagens (a primeira é a de antes): ${history().length}`)
  // Recusado por falta de ligação: nada roda e a seed fixada fica.
  const fixed = await seed()
  await js(`document.querySelector('.react-flow__edge[data-id="2-3"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))`)
  await key('Delete', 'Delete', 46)
  await waitFor('ligação apagada', `document.querySelectorAll('.react-flow__edge').length === 1`, 5)
  await js(`document.querySelector('.flow-bar .btn.primary').click()`)
  await waitFor('aviso do que falta', `!!document.querySelector('.flow-note[data-kind=error]')`, 5)
  fail((await seed()) === fixed && history().length === 3, 'Execução recusada não pode trocar a seed.')
  await key('z', 'KeyZ', 90, 2)
  await waitFor('ligação de volta', `document.querySelectorAll('.react-flow__edge').length === 2`, 5)
  await setTimes('1')

  // ---- Ligação solta no vazio: a busca só com o que encaixa, e o nó escolhido entra ligado
  const edgeCount = () => js(`document.querySelectorAll('.react-flow__edge').length`)
  const loosen = async (/** @type {string} */ from, /** @type {{ x: number, y: number }} */ to) => {
    const a = await at(from)
    const ev = (/** @type {string} */ type, /** @type {number} */ x, /** @type {number} */ y) => app.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 })
    await ev('mousePressed', a.x, a.y)
    for (const k of [0.3, 0.7, 1]) await ev('mouseMoved', a.x + (to.x - a.x) * k, a.y + (to.y - a.y) * k)
    await ev('mouseReleased', to.x, to.y)
    await waitFor('busca aberta', `!!document.querySelector('.palette')`, 5)
  }
  const pane = await js(`(() => { const b = document.querySelector('.react-flow__pane').getBoundingClientRect(); return { x: b.x + b.width * 0.5, y: b.y + b.height * 0.8 } })()`)
  await loosen(`${node('2')} .react-flow__handle.source`, pane)
  const offered = await js(`[...document.querySelectorAll('.palette li b')].map(b => b.innerText)`)
  await app.shot('e1-ligacao')
  await app.cdp('Input.insertText', { text: 'Load Checkpoint' })
  await sleep(200)
  fail(offered.length > 0 && !(await js(`document.querySelectorAll('.palette li button').length`)), `Quem não recebe imagem não deveria aparecer: ${offered}`)
  await key('Escape', 'Escape', 27)
  fail((await edgeCount()) === 2, 'Esc não deveria criar nada.')
  await loosen(`${node('2')} .react-flow__handle.source`, pane)
  await app.cdp('Input.insertText', { text: 'PreviewImage' })
  await sleep(200)
  await key('Enter', 'Enter', 13)
  await waitFor('nó novo já ligado', `document.querySelectorAll('.react-flow__edge').length === 3 && document.querySelectorAll('.react-flow__node').length === 4`, 5)
  await key('z', 'KeyZ', 90, 2)
  await waitFor('desfeito de uma vez', `document.querySelectorAll('.react-flow__edge').length === 2 && document.querySelectorAll('.react-flow__node').length === 3`, 5)
  // De uma entrada já ligada: a ligação nova toma o lugar.
  await loosen(`${node('3')} .react-flow__handle.target`, pane)
  await app.cdp('Input.insertText', { text: 'EmptyImage' })
  await sleep(200)
  await key('Enter', 'Enter', 13)
  await waitFor('entrada trocada', `document.querySelectorAll('.react-flow__edge').length === 2 && document.querySelectorAll('.react-flow__node').length === 4`, 5)
  await key('z', 'KeyZ', 90, 2)
  await waitFor('desfeito', `document.querySelectorAll('.react-flow__node').length === 3`, 5)
  console.log('ligação solta e várias vezes: ok', offered.slice(0, 6).join(', '))

  await mouse(await at(`${node('1')} .fnode-seed button`))
  fail(await js(`document.querySelector('${node('1')} .fnode-seed button').getAttribute('aria-pressed') === 'true'`), 'O dado deveria ligar.')
  await run()
  await done()
  const first = await seed()
  await run()
  await done()
  const second = await seed()
  console.log('seeds:', 7, first, second, '|', await states())
  fail(first !== '7' && second !== first, 'Cada execução deveria sortear uma seed.')
  fail(history().length === 5, `Mais duas imagens diferentes no Histórico: ${history().length}`)
  await app.shot('e1-seed')

  // ---- Nome, cor, recolher
  await mouse(await at(`${node('2')} header`, 0.4), { clicks: 2 })
  await waitFor('campo do nome', `document.activeElement?.classList.contains('fnode-name')`, 5)
  await app.cdp('Input.insertText', { text: 'Fundo liso' })
  await key('Enter', 'Enter', 13)
  fail((await js(`document.querySelector('${node('2')} header').innerText`)).includes('Fundo liso'), 'O nome novo deveria aparecer.')
  await mouse(await at(`${node('2')} header`, 0.4), { clicks: 2 })
  await app.cdp('Input.insertText', { text: 'Desisti' })
  await key('Escape', 'Escape', 27)
  fail((await js(`document.querySelector('${node('2')} header').innerText`)).includes('Fundo liso'), 'Esc deveria manter o nome.')
  await menuOn('2')
  await app.shot('e2-menu')
  fail(await js(`document.activeElement?.closest('.flow-menu.context') !== null`), 'O foco deveria ir para o menu.')
  await key('Escape', 'Escape', 27)
  fail(!(await js(`!!document.querySelector('.flow-menu.context')`)), 'Esc deveria fechar o menu.')
  await menuOn('2')
  await js(`document.querySelectorAll('.flow-colors button')[2].click()`)
  await sleep(200)
  await menuOn('2')
  await item('Recolher')
  await sleep(500)
  fail(await js(`!!document.querySelector('${node('2')} .fnode[data-tint][data-collapsed]') && document.querySelector('${node('2')}').offsetHeight < 60`), 'O nó deveria ficar com cor e recolhido.')
  fail((await js(`document.querySelectorAll('.react-flow__edge').length`)) === 2, 'As ligações continuam no nó recolhido.')
  await app.shot('e3-recolhido')
  await run()
  await done()
  fail((await states()).split(',').pop() === 'done' && history().length === 6, 'Recolhido, o fluxo roda igual.')
  await key('z', 'KeyZ', 90, 2)
  fail(!(await js(`!!document.querySelector('${node('2')} .fnode[data-collapsed]')`)), 'Ctrl+Z deveria desfazer o recolher.')

  // ---- Alinhar: os três escolhidos, pelo menu
  await key('a', 'KeyA', 65, 2)
  await menuOn('1')
  await item('Alinhar pelo topo')
  fail((await js(`new Set([...document.querySelectorAll('.react-flow__node')].map(x => Math.round(x.getBoundingClientRect().top))).size`)) === 1, 'Os três deveriam ficar no mesmo topo.')
  // Menu no canto de baixo: não sai do editor.
  const corner = await at('.flow', 0.5, 0.985)
  await mouse(corner, { button: 'right' })
  if (await js(`!!document.querySelector('.flow-menu.context')`)) {
    fail(await js(`(() => { const m = document.querySelector('.flow-menu.context').getBoundingClientRect(), f = document.querySelector('.flow').getBoundingClientRect(); return m.bottom <= f.bottom && m.right <= f.right })()`), 'O menu saiu do editor.')
    await key('Escape', 'Escape', 27)
  }

  // ---- Áudio, numa aba nova (a de agora tem mudanças)
  await drop('som.frames', SOUND)
  await waitFor('aba do som', `document.querySelectorAll('.flow-tab').length === 2`, 10)
  await sleep(800)
  console.log('abas:', await tabs())
  await run()
  await done()
  fail((await states()).split(',').pop() === 'done', `O fluxo de som falhou: ${await js(`document.querySelector('.flow-note')?.innerText`)}`)
  await waitFor('áudio nos nós', `[...document.querySelectorAll('.fnode-audio audio')].length === 3`, 10)
  await waitFor('áudio carregado', `[...document.querySelectorAll('.fnode-audio audio')].every(a => a.readyState >= 1 && Math.abs(a.duration - 1.5) < 0.2)`, 15).catch(async err => {
    console.log(await js(`JSON.stringify([...document.querySelectorAll('.fnode-audio audio')].map(a => [a.src.slice(0, 60), a.readyState, a.duration, a.error?.message]))`))
    throw err
  })
  await app.shot('e4-audio')
  fail(history().length === 6, 'Áudio não entra no Histórico.')
  // Áudio salvo em subpasta não é resultado solto da pasta de saída.
  console.log('áudio:', await js(`JSON.stringify([...document.querySelectorAll('.fnode-audio audio')].map(a => a.src.slice(0, 40)))`))

  // --no-card: para antes da parte que gera com modelo, para a placa ficar quieta.
  card: {
  if (process.argv.includes('--no-card')) {
    console.log('PARCIAL: a aba fora da vista, fechar, reabrir e o limite de abas ficaram sem prova.')
    break card
  }
  // ---- Resultado que chega com a aba fora da vista
  await js(`document.querySelector('.flow-tab-new').click()`)
  await waitFor('aba nova com o fluxo padrão', `document.querySelectorAll('.flow-tab').length === 3 && document.querySelectorAll('.react-flow__node').length === 7`, 10)
  await sleep(600)
  await run()
  await waitFor('rodando', `!!document.querySelector('.fnode[data-status=running]')`, 60)
  await tabNamed('De antes')
  await sleep(500)
  fail((await js(`document.querySelectorAll('.react-flow__node').length`)) === 3 && !(await js(`!!document.querySelector('.fnode[data-status=running]')`)), 'A outra aba não pode mostrar o andamento da que roda.')
  await done()
  await sleep(500)
  fail((await js(`document.querySelector('${node('2')} header').innerText`)).includes('Fundo liso'), 'A aba deveria voltar como estava.')
  await key('z', 'KeyZ', 90, 2)
  fail((await js(`new Set([...document.querySelectorAll('.react-flow__node')].map(x => Math.round(x.getBoundingClientRect().top))).size`)) > 1, 'O desfazer da aba continua depois de trocar.')
  await tabNamed('Sem título')
  await waitFor('imagem na aba que estava fora da vista', `!!document.querySelector('.fnode[data-output] .fnode-images img')`, 10)
  await app.shot('e5-abas')
  fail(history().length === 7, 'A imagem da aba escondida foi para o Histórico.')

  // ---- Fechar: a mudada pergunta, a intocada não
  await js(`document.querySelector('.flow-tab[data-on] .flow-tab-close').click()`)
  await sleep(500)
  fail(!(await js(`!!document.querySelector('.confirm-box')`)) && (await tabs()).length === 2, 'Aba sem mudança fecha sem perguntar.')
  await tabNamed('De antes')
  await sleep(400)
  await js(`document.querySelector('.flow-tab[data-on] .flow-tab-close').click()`)
  await waitFor('pergunta', `!!document.querySelector('.confirm-box[open]')`, 5)
  await app.shot('e6-fechar')
  await js(`[...document.querySelectorAll('.confirm-box button')].find(b => b.innerText === 'Cancelar').click()`)
  await sleep(400)
  fail((await tabs()).length === 2, 'Cancelar mantém a aba.')

  // ---- Reabrindo o app
  await sleep(800)
  const kept = await saved(`({ nome: d.name, titulo: d.nodes[1].title, cor: d.nodes[1].color, random: d.nodes[0].random, dirty: d.dirty })`)
  console.log('guardado:', JSON.stringify(kept))
  fail(kept.titulo === 'Fundo liso' && kept.cor && kept.random?.[0] === 'value' && kept.dirty, 'A aba guarda nome, cor e seed nova.')
  await js('location.reload()')
  await sleep(1500)
  await waitFor('app de volta', '!!document.querySelector(".foot .ready")', 60)
  await openEditor()
  fail((await tabs()).length === 2 && (await tabs())[0] === 'De antes*<', `As abas deveriam voltar: ${await tabs()}`)
  fail((await js(`document.querySelector('${node('2')} header').innerText`)).includes('Fundo liso'), 'O fluxo da aba deveria voltar.')

  // ---- Limite de abas
  for (let i = 0; i < 11; i++) {
    await js(`document.querySelector('.flow-tab-new').click()`)
    await sleep(120)
  }
  fail((await tabs()).length === 12 && /12/.test(await js(`document.querySelector('.flow-note')?.innerText ?? ''`)), `Doze abas e o aviso: ${(await tabs()).length}`)
  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 1120, height: 700, deviceScaleFactor: 1, mobile: false })
  await sleep(500)
  await app.shot('e7-doze-abas')
  fail(await js(`(() => { const s = document.querySelector('.flow-tabs').getBoundingClientRect(), b = document.querySelector('.flow-tab-new').getBoundingClientRect(); return b.right <= s.right + 1 })()`), 'Com doze abas na janela mínima, a fila de abas saiu do lugar.')
  await app.cdp('Emulation.clearDeviceMetricsOverride')
  await js(`for (const k of Object.keys(localStorage)) if (k.startsWith('frames.flow')) localStorage.removeItem(k)`)
  }

  // ---- Set e Get da KJNodes e um controle da rgthree, num arquivo do ComfyUI: abre sem as extensões e a imagem chega pelo nome
  const before = history().length
  const ui = (/** @type {number} */ id, /** @type {string} */ type, /** @type {number[]} */ pos, /** @type {any} */ more) => ({ id, type, pos, mode: 0, inputs: [], outputs: [], ...more })
  await drop('por-nome.json', {
    nodes: [
      ui(1, 'EmptyImage', [0, 0], { outputs: [{ name: 'IMAGE', type: 'IMAGE', links: [1] }], widgets_values: [256, 256, 1, 3355647] }),
      ui(2, 'SetNode', [380, 0], { title: 'Set_foto', inputs: [{ name: 'IMAGE', type: 'IMAGE', link: 1 }], outputs: [{ name: '*', type: '*', links: null }], widgets_values: ['foto'] }),
      ui(3, 'GetNode', [380, 260], { title: 'Get_foto', outputs: [{ name: 'IMAGE', type: 'IMAGE', links: [2] }], widgets_values: ['foto'] }),
      ui(4, 'SaveImage', [760, 200], { inputs: [{ name: 'images', type: 'IMAGE', link: 2 }], widgets_values: ['Frames'] }),
      ui(5, 'Fast Groups Bypasser (rgthree)', [0, 400], {}),
    ],
    links: [[1, 1, 0, 2, 0, 'IMAGE'], [2, 3, 0, 4, 0, 'IMAGE']],
    groups: [],
    version: 0.4,
  })
  await waitFor('fluxo com Set e Get', `document.querySelectorAll('.react-flow__node').length === 4 && !!document.querySelector('${node('3')} input, ${node('3')} textarea')`, 15)
  fail(!(await js(`document.querySelector('.flow').innerText.includes('não tem este nó')`)), 'Set e Get deveriam abrir como nós do editor.')
  fail(!(await js(`!!document.querySelector('${node('3')} .fnode-play')`)), 'O Get não roda sozinho: sem botão de rodar.')
  const lines = await js(`[...document.querySelectorAll('.react-flow__edge-path')].map(p => getComputedStyle(p).stroke)`)
  fail(lines.length === 2 && lines[0] === lines[1], `A ligação do Get tem a cor do que ele entrega: ${lines}`)
  await sleep(700)
  await app.shot('editor-por-nome')
  await run()
  await done()
  await waitFor('a imagem pelo nome no resultado', `!!document.querySelector('${node('4')} img')`, 10)
  fail(history().length === before + 1, 'A imagem que passou pelo Set e pelo Get deveria estar no Histórico.')
  console.log('Set e Get: abrem sem a extensão, e a imagem chega pelo nome.')

  // ---- Seed, Any Switch e Power Lora Loader da rgthree: viram nós do motor, e o silenciado dá a vez ao seguinte
  await drop('rgthree.json', {
    nodes: [
      ui(1, 'EmptyImage', [0, 0], { mode: 2, outputs: [{ name: 'IMAGE', type: 'IMAGE', links: [1] }], widgets_values: [256, 256, 1, 16711680] }),
      ui(2, 'EmptyImage', [0, 300], { inputs: [{ name: 'color', type: 'INT', widget: { name: 'color' }, link: 4 }], outputs: [{ name: 'IMAGE', type: 'IMAGE', links: [2] }], widgets_values: [256, 256, 1, 0] }),
      ui(3, 'Any Switch (rgthree)', [380, 100], { inputs: ['any_01', 'any_02', 'any_03'].map((name, i) => ({ name, type: 'IMAGE', link: [1, 2, null][i] })), outputs: [{ name: '*', type: 'IMAGE', links: [3] }] }),
      ui(4, 'SaveImage', [760, 100], { inputs: [{ name: 'images', type: 'IMAGE', link: 3 }], widgets_values: ['Frames'] }),
      ui(5, 'Seed (rgthree)', [-380, 300], { outputs: [{ name: 'SEED', type: 'INT', links: [4] }], widgets_values: [255, '', '', ''] }),
      ui(6, 'CheckpointLoaderSimple', [-380, 640], { outputs: ['MODEL', 'CLIP', 'VAE'].map(name => ({ name, type: name, links: name === 'MODEL' ? [5] : null })), widgets_values: ['x.safetensors'] }),
      ui(7, 'Power Lora Loader (rgthree)', [0, 640], { inputs: [{ name: 'model', type: 'MODEL', link: 5 }, { name: 'clip', type: 'CLIP', link: null }], outputs: [{ name: 'MODEL', type: 'MODEL' }, { name: 'CLIP', type: 'CLIP' }], widgets_values: [{}, { on: true, lora: 'luz suave.safetensors', strength: 0.8 }, { on: false, lora: 'papel.safetensors', strength: 1 }] }),
    ],
    links: [[1, 1, 0, 3, 0, 'IMAGE'], [2, 2, 0, 3, 1, 'IMAGE'], [3, 3, 0, 4, 0, 'IMAGE'], [4, 5, 0, 2, 0, 'INT'], [5, 6, 0, 7, 0, 'MODEL']],
    groups: [],
    version: 0.4,
  })
  await waitFor('fluxo da rgthree', `document.querySelectorAll('.react-flow__node').length === 8`, 15)
  const seen = await js(`document.querySelector('.flow').innerText`)
  fail(!seen.includes('não tem este nó') && seen.includes('Primeiro disponível') && seen.includes('luz suave') && seen.includes('papel'), 'Os três nós da rgthree deveriam abrir como nós do editor.')
  fail((await js(`document.querySelectorAll('.react-flow__edge-path').length`)) === 6, 'As seis ligações deveriam aparecer.')
  await sleep(700)
  await app.shot('editor-rgthree')
  await run()
  await done()
  await waitFor('a imagem do segundo no resultado', `!!document.querySelector('${node('4')} img')`, 10)
  fail(history().length === before + 2, 'A imagem do Primeiro disponível deveria estar no Histórico.')
  // Pular e voltar pelo teclado: o nó que veio pulado de um arquivo precisa ter volta.
  const skip = async () => {
    await js(`document.querySelector('${node('3')} header').dispatchEvent(new MouseEvent('click', { bubbles: true }))`)
    await sleep(200)
    await js(`document.querySelector('${node('3')}').dispatchEvent(new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', ctrlKey: true, bubbles: true }))`)
    await sleep(300)
    return js(`document.querySelector('${node('3')}').innerText.includes('Pulado')`)
  }
  fail(await skip(), 'Ctrl+B deveria pular o Primeiro disponível.')
  fail(!(await skip()), 'Ctrl+B de novo deveria trazê-lo de volta.')
  console.log('rgthree: Seed, Any Switch e Power Lora Loader abrem e rodam sem a extensão.')
  console.log('APROVADO: abas, menu, nome, cor, recolher, alinhar, seed nova, áudio, Set e Get no editor de nós.')
} finally {
  app?.close()
  await sleep(3000)
  clean()
}

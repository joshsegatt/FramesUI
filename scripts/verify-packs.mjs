// Prova das extensões que não pedem biblioteca nenhuma, no app real, numa pasta de dados à parte (<FRAMES_HOME>-packs, apagada no fim):
// instalar pela tela, os nós que o motor carrega contra a lista, um fluxo com eles no editor, desligar, ligar e remover.
// O motor é uma cópia do instalado neste PC (o Python por atalho): uma extensão pode escrever na pasta dele ao carregar.
// Não gera imagem com modelo. A KJNodes, que instala bibliotecas, é o verify:ext. Uso: npm run verify:packs
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { EXTENSIONS } from '../src/engine/extensions.mjs'
import { ENGINES, enginePaths, engineVersion, ensureUv, framesHome } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const ID = 'ComfyUI-Custom-Scripts'
const ext = /** @type {import('../src/engine/extensions.mjs').Extension} */ (EXTENSIONS.find(e => e.id === ID))
const ACN = 'ComfyUI-Advanced-ControlNet'
const acn = /** @type {import('../src/engine/extensions.mjs').Extension} */ (EXTENSIONS.find(e => e.id === ACN))
const real = framesHome()
const home = `${real}-packs`
const from = enginePaths(real, 'frames')
const { data, engine, extensions, python } = enginePaths(home, 'frames')
const venv = path.join(engine, '.venv')
const clean = () => {
  if (existsSync(venv)) unlinkSync(venv) // o atalho primeiro: o Python de verdade fica
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
const has = engineVersion(from.engine, 'frames')
fail(has === ENGINES.frames.tag, `O motor em ${from.engine} é ${has}, e o app pede ${ENGINES.frames.tag}.`)
clean()
for (const d of [path.join(data, 'output'), path.join(data, 'input'), '.verify']) mkdirSync(d, { recursive: true })
cpSync(from.engine, engine, { recursive: true, filter: f => !/[\\/](\.venv|\.git|__pycache__)$/.test(f) })
symlinkSync(path.join(from.engine, '.venv'), venv, 'junction')
writeFileSync(path.join(data, 'frames-history.json'), '[]')
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })
const uv = await ensureUv(home, () => {})
const pip = (/** @type {string[]} */ ...args) => execFileSync(uv, ['pip', ...args, '--python', python], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })

let app
try {
  const libs = pip('freeze')
  app = await launch()
  const { js, shot, waitFor } = app
  // As abas do editor ficam no perfil das provas: sem limpar, cada rodada soma as dela até o limite de 12.
  await js(`(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('frames.flow')) localStorage.removeItem(k); window.before = true; location.reload() })()`)
  await waitFor('a página de novo', '!window.before && !!document.querySelector(".nav-item")', 30)
  const row = `document.getElementById('ext-${ID}')`
  const press = (/** @type {string} */ scope, /** @type {string} */ text) => js(`[...${scope}.querySelectorAll('.btn')].find(b => b.innerText === ${JSON.stringify(text)}).click()`)
  const state = (/** @type {string} */ text, seconds = 120, at = row) => waitFor(`extensão "${text}"`, `${at}?.querySelector('.ext-state')?.innerText === '${text}' && !${at}.querySelector('.ext-step')`, seconds)
  const loaded = () => js(`window.api.catalog().then(c => Object.keys(c).filter(n => n.endsWith('|pysssss')).sort())`)
  const run = (/** @type {Record<string, unknown>} */ graph) => js(`window.api.runFlow(${JSON.stringify(graph)}, { run: 'p' + Math.random() })`)
  const node = (/** @type {string} */ type, inputs = {}) => ({ class_type: `${type}|pysssss`, inputs })
  const see = (/** @type {string} */ id, n = 0) => ({ class_type: 'PreviewAny', inputs: { source: [id, n] } })
  const lang = async (/** @type {string} */ to) => {
    await js(`(() => { const s = document.querySelector('.field.lang select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${to}'); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
    await waitFor(to, `document.documentElement.lang === '${to}'`, 20)
  }
  const page = (/** @type {string} */ icon) => js(`document.querySelector('.nav-item:has([data-icon=${icon}])')?.click()`)
  const openList = async () => {
    await js(`document.querySelector('[popover] .nav-item:has([data-icon=extensions]), .nav-item:has([data-icon=extensions])').click()`)
    await waitFor('tela de extensões', `!!${row}`, 20)
  }

  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 300)
  await page('settings')
  await waitFor('Ajustes', '!!document.querySelector(".field.lang select")', 20)
  await lang('pt-BR')
  fail(!(await loaded()).length, 'Os nós já estavam no motor antes de instalar.')
  await openList()
  await state('Não instalada', 20)
  await press(row, 'Instalar')
  await waitFor('aviso', `!!${row}.querySelector('.ext-confirm')`, 5)
  await js(`${row}.scrollIntoView({ block: 'center' })`)
  await sleep(500)
  await shot('packs-1-aviso')
  await press(`${row}.querySelector('.ext-confirm')`, 'Instalar mesmo assim')
  await state('Ligada')
  await shot('packs-2-ligada')
  fail(JSON.stringify(await loaded()) === JSON.stringify([...ext.nodes].sort()), `Os nós do motor não são os da lista: ${await loaded()}`)
  fail(pip('freeze') === libs, 'As bibliotecas do motor mudaram.')
  console.log('instalada:', ext.nodes.length, 'nós, os da lista; bibliotecas iguais')

  // Cada nó que roda sem modelo, pelo mesmo caminho do editor.
  const text = 'olá 日本 é'
  const all = await run({
    1: node('MathExpression', { expression: '(a + 3) * 4', a: 2 }), 2: see('1'),
    3: node('StringFunction', { action: 'append', tidy_tags: 'yes', text_a: 'um', text_b: 'dois', text_c: '' }), 4: node('ShowText', { text: ['3', 0] }),
    5: node('ShowText', { text: ['6', 0] }), 6: node('StringFunction', { action: 'replace', tidy_tags: 'no', text_a: 'x', text_b: 'x', text_c: text }),
    7: { class_type: 'EmptyImage', inputs: { width: 800, height: 400, batch_size: 1, color: 255 } }, 8: node('ConstrainImage', { images: ['7', 0], max_width: 400, max_height: 400, min_width: 0, min_height: 0, crop_if_required: 'no' }), 9: { class_type: 'PreviewImage', inputs: { images: ['8', 0] } },
  })
  fail(all.ok, `Os nós não rodaram: ${all.message}`)
  console.log('textos:', JSON.stringify(all.texts))
  fail(all.texts[2][0] === '20' && all.texts[4][0] === 'um, dois' && all.texts[5][0] === text, 'Um nó devolveu o texto errado.')
  const wide = await js(`new Promise(ok => { const i = new Image(); i.onload = () => ok([i.width, i.height]); i.src = ${JSON.stringify(all.results.find((/** @type {any} */ r) => r.node === '9').src)} })`)
  fail(String(wide) === '400,200', `Ajustar imagem: saiu ${wide}, e era 400,200.`)

  // Gravar e ler de volta; fora das pastas permitidas é recusado.
  const save = (/** @type {string} */ file, /** @type {string} */ t) => run({ 1: { class_type: 'PrimitiveString', inputs: { value: t } }, 2: node('SaveText', { root_dir: 'output', file, append: 'overwrite', insert: true, text: ['1', 0] }) })
  const saved = await save('nota.txt', 'primeira linha')
  fail(saved.ok && readFileSync(path.join(data, 'output', 'nota.txt'), 'utf8') === 'primeira linha', `Gravar texto falhou: ${saved.message}`)
  const read = await run({ 1: node('LoadText', { root_dir: 'output', file: 'nota.txt' }), 2: see('1') })
  fail(read.ok && read.texts[2][0] === 'primeira linha', `Ler texto falhou: ${read.message}`)
  const out = await save('../fora.txt', 'x')
  fail(!out.ok && !existsSync(path.join(data, 'fora.txt')), `Fora da pasta de resultados não foi recusado: ${JSON.stringify(out)}, arquivo ${existsSync(path.join(data, 'fora.txt')) ? 'gravado' : 'não gravado'}.`)
  const accents = await save('acentos.txt', text)
  console.log('gravar e ler: ok; fora da pasta: recusado; texto em japonês:', accents.ok ? 'gravado' : `recusado (${accents.message})`)

  // No editor: o texto aparece dentro do nó, dá para escolher e copiar, e "até aqui" num nó de texto também mostra.
  await js('document.querySelectorAll(".top .tabs button")[2].click()')
  await waitFor('editor', '!!document.querySelector(".flow")', 60)
  await js(`(() => { const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(JSON.stringify({ 1: node('StringFunction', { action: 'append', tidy_tags: 'yes', text_a: 'a fox in the snow', text_b: 'golden light', text_c: '' }), 2: node('ShowText', { text: ['1', 0] }), 3: node('MathExpression', { expression: '1024 * 3 / 4' }), 4: see('3'), 5: node('LoadText', { root_dir: 'output', file: 'nota.txt' }), 6: node('ShowText', { text: ['5', 0] }) }))}], 'texto.json', { type: 'application/json' })); document.querySelector('.flow').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })) })()`)
  await waitFor('nós no editor', 'document.querySelectorAll(".react-flow__node").length === 6', 20)
  fail(!(await js('!!document.querySelector(".flow-need")')), 'O editor pediu a extensão que já está ligada.')
  await sleep(800)
  await js(`document.activeElement?.blur(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true })); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }))`)
  await waitFor('texto no nó', '[...document.querySelectorAll(".fnode-text")].some(p => p.innerText === "a fox in the snow, golden light") && [...document.querySelectorAll(".fnode-text")].some(p => p.innerText === "768") && [...document.querySelectorAll(".fnode-text")].some(p => p.innerText === "primeira linha")', 60)
  await sleep(900)
  await shot('packs-3-texto-no-no')
  const gap = await js(`Math.min(...[...document.querySelectorAll('.fnode-text')].map(p => p.closest('.react-flow__node').getBoundingClientRect().bottom - p.getBoundingClientRect().bottom))`)
  fail(gap >= 4, `O texto encosta na borda do nó (${gap}px).`)
  // Ctrl+C com um pedaço do texto escolhido é do texto; sem nada escolhido, continua copiando o nó.
  const copied = (/** @type {boolean} */ pick) => js(`(() => { const p = document.querySelector('.fnode-text'); getSelection().removeAllRanges(); if (${pick}) getSelection().selectAllChildren(p); return !p.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true, cancelable: true })) })()`)
  await js(`document.querySelector('.react-flow__node').dispatchEvent(new MouseEvent('click', { bubbles: true }))`)
  await sleep(300)
  fail(!(await copied(true)) && (await copied(false)), 'Ctrl+C com texto escolhido copiou o nó, ou sem ele deixou de copiar.')
  console.log('editor: o texto aparece dentro do nó, e Ctrl+C copia o pedaço escolhido')

  // Texto que ficou vazio: o nó não continua mostrando o da execução anterior.
  await js(`for (const t of [...document.querySelectorAll('.react-flow__node textarea')].filter(t => /fox|golden/.test(t.value))) { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ''); t.dispatchEvent(new Event('input', { bubbles: true })); t.blur() }`)
  await sleep(300)
  await js(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }))`)
  await waitFor('texto antigo fora do nó', '![...document.querySelectorAll(".fnode-text")].some(p => p.innerText.includes("fox")) && [...document.querySelectorAll(".fnode-text")].some(p => p.innerText === "768")', 30)
  console.log('texto vazio: o de antes saiu do nó')

  // Um nó recusado e outro aceito no mesmo fluxo: o aceito roda, e o recusado fica marcado em vez de o editor dizer só que terminou.
  await js(`(() => { const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(JSON.stringify({ 1: { class_type: 'PrimitiveString', inputs: { value: 'rodou' } }, 2: see('1'), 3: node('SaveText', { root_dir: 'output', file: '../fora.txt', append: 'overwrite', insert: true, text: ['1', 0] }) }))}], 'recusado.json', { type: 'application/json' })); document.querySelector('.flow').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })) })()`)
  await waitFor('fluxo do nó recusado', 'document.querySelectorAll(".react-flow__node").length === 3', 20)
  await sleep(600)
  await js(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }))`)
  await waitFor('nó recusado marcado', '[...document.querySelectorAll(".fnode-text")].some(p => p.innerText === "rodou") && document.querySelectorAll(".fnode-msg.error").length === 1 && document.body.innerText.includes("recusou alguns nós")', 30)
  await sleep(600)
  await shot('packs-5-recusado')
  fail(!(await js(`!!document.querySelector('.fnode[data-status=running]')`)), 'Um nó ficou como se ainda rodasse depois do fim.')
  const covered = await js(`(() => { const m = document.querySelector('.fnode-msg.error'), r = m.getBoundingClientRect(); return [...m.closest('.fnode').querySelectorAll('input, select, textarea, button')].filter(e => { const b = e.getBoundingClientRect(); return b.height && b.bottom > r.top + 1 && b.top < r.bottom - 1 }).length })()`)
  fail(covered === 0, `A mensagem do nó recusado cobre ${covered} campo(s).`)
  fail(!existsSync(path.join(data, 'fora.txt')), 'O nó recusado gravou o arquivo.')
  console.log('nó recusado: marcado, e o resto rodou')

  // A Advanced ControlNet por cima, com a outra ligada: os nós dela, os que rodam sem modelo e a leitura de uma pasta.
  const acnRow = `document.getElementById('ext-${ACN}')`
  const acnLoaded = () => js(`window.api.catalog().then(c => Object.entries(c).filter(([, n]) => String(n.python_module).endsWith('${ACN}')).map(([k]) => k).sort())`)
  await js('document.querySelector(".nav-item:has([data-icon=settings])").click()')
  await openList()
  await press(acnRow, 'Instalar')
  await waitFor('aviso', `!!${acnRow}.querySelector('.ext-confirm')`, 5)
  await press(`${acnRow}.querySelector('.ext-confirm')`, 'Instalar mesmo assim')
  await state('Ligada', 120, acnRow)
  await js(`${acnRow}.scrollIntoView({ block: 'center' })`)
  await sleep(500)
  await shot('packs-6-controlnet')
  fail(JSON.stringify(await acnLoaded()) === JSON.stringify([...acn.nodes].sort()), `Os nós da Advanced ControlNet não são os da lista: ${await acnLoaded()}`)
  fail((await loaded()).length === ext.nodes.length && pip('freeze') === libs, 'A segunda extensão mexeu na primeira ou nas bibliotecas.')
  const pics = path.join(home, 'fotos')
  mkdirSync(pics)
  for (const n of ['a', 'b']) cpSync('build/icon.png', path.join(pics, `${n}.png`))
  const two = await run({
    1: { class_type: 'ACN_ScaledSoftControlNetWeights', inputs: { base_multiplier: 0.825, uncond_multiplier: 1 } },
    2: { class_type: 'LatentKeyframeTiming', inputs: { batch_index_from: 0, batch_index_to_excl: 4, strength_from: 1, strength_to: 0, interpolation: 'linear' } },
    3: { class_type: 'TimestepKeyframe', inputs: { start_percent: 0, strength: 1, cn_weights: ['1', 0], latent_keyframe: ['2', 0], null_latent_kf_strength: 0, inherit_missing: true, guarantee_steps: 1 } },
    4: see('3'),
    5: { class_type: 'LoadImagesFromDirectory', inputs: { directory: pics, image_load_cap: 0, start_index: 0 } },
    6: see('5', 2)
  })
  fail(two.ok && !Object.keys(two.nodeErrors ?? {}).length && /TimestepKeyframeGroup/.test(two.texts[4]?.[0]) && two.texts[6]?.[0] === '2', `Os nós da Advanced ControlNet falharam: ${JSON.stringify(two).slice(0, 600)}`)
  console.log('Advanced ControlNet:', acn.nodes.length, 'nós, os da lista; pesos, quadros-chave e pasta de imagens ok; bibliotecas iguais')

  // Os 8 idiomas na janela mínima: nada cortado nos cartões das duas.
  await js('document.querySelector(".nav-item:has([data-icon=settings])").click()')
  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 1120, height: 700, deviceScaleFactor: 1, mobile: false })
  for (const to of Object.keys(LANGS)) {
    await page('settings')
    await waitFor('Ajustes', '!!document.querySelector(".field.lang select")', 20)
    await lang(to)
    await openList()
    await sleep(250)
    const cut = await js(`[${row}, ${acnRow}].flatMap(r => [...r.querySelectorAll('*')]).filter(e => e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== 'inline').map(e => e.className + ': ' + e.innerText.slice(0, 40))`)
    fail(!cut.length && (await js('document.documentElement.scrollWidth <= innerWidth')), `${to}: texto cortado (${cut})`)
    if (to === 'ru' || to === 'ja') await shot(`packs-4-${to}`)
  }
  await page('settings')
  await waitFor('Ajustes', '!!document.querySelector(".field.lang select")', 20)
  await lang('pt-BR')
  await app.cdp('Emulation.clearDeviceMetricsOverride')
  await openList()
  console.log('8 idiomas: nada cortado')

  await press(acnRow, 'Remover')
  await waitFor('aviso de remover', `!!${acnRow}.querySelector('.ext-confirm')`, 5)
  await press(`${acnRow}.querySelector('.ext-confirm')`, 'Remover')
  await state('Não instalada', 120, acnRow)
  fail(!existsSync(path.join(data, 'custom_nodes', ACN)) && pip('freeze') === libs && !(await acnLoaded()).length && (await loaded()).length === ext.nodes.length, 'Remover a Advanced ControlNet mexeu em mais do que ela.')

  await press(row, 'Desligar')
  await state('Desligada')
  fail(!(await loaded()).length, 'Desligada, os nós continuam no motor.')
  await press(row, 'Ligar')
  await state('Ligada')
  fail((await loaded()).length === ext.nodes.length, 'Ligada de novo, os nós não voltaram.')

  // Remover volta as bibliotecas à foto: antes, a conta sem mexer em nada tem de dizer que não há o que mudar no Python de verdade.
  const base = path.join(extensions, 'base.txt')
  fail(readFileSync(base, 'utf8') === libs, 'A foto das bibliotecas não é a de antes da extensão.')
  const dry = execFileSync(uv, ['pip', 'sync', '--dry-run', '--python', python, base], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true })
  fail(!/^ [-+~] /m.test(dry), `Remover mudaria o Python do motor: ${dry}`)
  await press(row, 'Remover')
  await waitFor('aviso de remover', `!!${row}.querySelector('.ext-confirm')`, 5)
  await press(`${row}.querySelector('.ext-confirm')`, 'Remover')
  await state('Não instalada')
  fail(!existsSync(path.join(data, 'custom_nodes', ID)) && pip('freeze') === libs && !(await loaded()).length, 'Remover não deixou o motor como antes.')
  console.log('desligar, ligar e remover: ok; bibliotecas iguais\nverify-packs: ok')
} catch (err) {
  await app?.shot('falha-packs').catch(() => {})
  console.error('verify-packs: FALHOU -', /** @type {Error} */ (err).message)
  process.exitCode = 1
} finally {
  app?.close()
  await sleep(1500)
  clean()
}

// Prova das extensões pequenas (a Detail Daemon pede só a matplotlib; as outras, biblioteca nenhuma), no app real, numa pasta de dados à parte (<FRAMES_HOME>-packs, apagada no fim):
// instalar pela tela, os nós que o motor carrega contra a lista, um fluxo com eles no editor, desligar, ligar e remover.
// O motor é uma cópia do instalado neste PC, e o Python dele também, com os arquivos por link: instalar e remover biblioteca só cria e
// apaga nomes na cópia. Não gera imagem com modelo. A KJNodes, que instala muitas bibliotecas, é o verify:ext. Uso: npm run verify:packs
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, linkSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { EXTENSIONS, protectedPins } from '../src/engine/extensions.mjs'
import { ENGINES, enginePaths, engineVersion, ensureUv, framesHome } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const ID = 'ComfyUI-Custom-Scripts'
const ext = /** @type {import('../src/engine/extensions.mjs').Extension} */ (EXTENSIONS.find(e => e.id === ID))
const CROP = 'ComfyUI-Inpaint-CropAndStitch'
const crop = /** @type {import('../src/engine/extensions.mjs').Extension} */ (EXTENSIONS.find(e => e.id === CROP))
const DETAIL = 'ComfyUI-Detail-Daemon'
const detail = /** @type {import('../src/engine/extensions.mjs').Extension} */ (EXTENSIONS.find(e => e.id === DETAIL))
const real = framesHome()
const home = `${real}-packs`
const from = enginePaths(real, 'frames')
const { data, engine, extensions, python } = enginePaths(home, 'frames')
const venv = path.join(engine, '.venv')
const clean = () => rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
/** Copia uma pasta com um link para cada arquivo. O cache do Python vai junto: ele troca o arquivo inteiro, nunca escreve por cima. @param {string} src @param {string} dst */
const linkTree = (src, dst) => {
  mkdirSync(dst, { recursive: true })
  for (const e of readdirSync(src, { withFileTypes: true })) {
    if (e.isDirectory()) linkTree(path.join(src, e.name), path.join(dst, e.name))
    else linkSync(path.join(src, e.name), path.join(dst, e.name))
  }
}
const has = engineVersion(from.engine, 'frames')
fail(has === ENGINES.frames.tag, `O motor em ${from.engine} é ${has}, e o app pede ${ENGINES.frames.tag}.`)
clean()
for (const d of [path.join(data, 'output'), path.join(data, 'input'), '.verify']) mkdirSync(d, { recursive: true })
cpSync(from.engine, engine, { recursive: true, filter: f => !/[\\/](\.venv|\.git|__pycache__)$/.test(f) })
linkTree(path.join(from.engine, '.venv'), venv)
writeFileSync(path.join(data, 'frames-history.json'), '[]')
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })
const uv = await ensureUv(home, () => {})
const pip = (/** @type {string[]} */ ...args) => execFileSync(uv, ['pip', ...args, '--python', python], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
const realLibs = () => execFileSync(uv, ['pip', 'freeze', '--python', from.python], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
const before = realLibs()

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

  // A Inpaint Crop and Stitch: recorta em volta da máscara, o miolo volta invertido, e fora da máscara nada pode mudar. No meio e na quina,
  // onde o recorte passa da borda da imagem.
  const cropRow = `document.getElementById('ext-${CROP}')`
  const nodesOf = (/** @type {string} */ id) => js(`window.api.catalog().then(c => Object.entries(c).filter(([, n]) => String(n.python_module).endsWith('${id}')).map(([k]) => k).sort())`)
  await js('document.querySelector(".nav-item:has([data-icon=settings])").click()')
  await openList()
  await press(cropRow, 'Instalar')
  await waitFor('aviso', `!!${cropRow}.querySelector('.ext-confirm')`, 5)
  await press(`${cropRow}.querySelector('.ext-confirm')`, 'Instalar mesmo assim')
  await state('Ligada', 120, cropRow)
  await js(`${cropRow}.scrollIntoView({ block: 'center' })`)
  await sleep(500)
  await shot('packs-7-recorte')
  fail(JSON.stringify(await nodesOf(CROP)) === JSON.stringify([...crop.nodes].sort()) && pip('freeze') === libs, `Os nós da Inpaint Crop and Stitch não são os da lista: ${await nodesOf(CROP)}`)
  cpSync('site/public/media/en/extensions.jpg', path.join(data, 'input', 'foto.jpg'))
  const { width: w, height: h } = (await run({ 1: { class_type: 'LoadImage', inputs: { image: 'foto.jpg' } }, 2: { class_type: 'SaveImage', inputs: { images: ['1', 0], filename_prefix: 'tamanho' } } })).saved[0]
  const BLEND = 16
  for (const [place, x, y] of /** @type {[string, number, number][]} */ ([['no meio', 401, 303], ['na quina', w - 150, h - 90]])) {
    const mask = { x, y, w: 150, h: 90 }
    const out = await run({
      1: { class_type: 'LoadImage', inputs: { image: 'foto.jpg' } },
      2: { class_type: 'SolidMask', inputs: { value: 0, width: w, height: h } },
      3: { class_type: 'SolidMask', inputs: { value: 1, width: mask.w, height: mask.h } },
      4: { class_type: 'MaskComposite', inputs: { destination: ['2', 0], source: ['3', 0], x, y, operation: 'add' } },
      5: { class_type: 'InpaintCropImproved', inputs: { image: ['1', 0], mask: ['4', 0], downscale_algorithm: 'bilinear', upscale_algorithm: 'bicubic', preresize: false, preresize_mode: 'ensure minimum resolution', preresize_min_width: 1024, preresize_min_height: 1024, preresize_max_width: 16384, preresize_max_height: 16384, mask_fill_holes: true, mask_expand_pixels: 0, mask_invert: false, mask_blend_pixels: BLEND, mask_hipass_filter: 0.1, extend_for_outpainting: false, extend_up_factor: 1, extend_down_factor: 1, extend_left_factor: 1, extend_right_factor: 1, context_from_mask_extend_factor: 1.5, output_resize_to_target_size: true, output_target_width: 512, output_target_height: 512, output_padding: '32', device_mode: 'cpu (compatible)' } },
      6: { class_type: 'ImageInvert', inputs: { image: ['5', 1] } },
      7: { class_type: 'InpaintStitchImproved', inputs: { stitcher: ['5', 0], inpainted_image: ['6', 0] } },
      8: { class_type: 'SaveImage', inputs: { images: ['5', 1], filename_prefix: 'recorte' } },
      9: { class_type: 'SaveImage', inputs: { images: ['7', 0], filename_prefix: 'colada' } },
      10: { class_type: 'SaveImage', inputs: { images: ['1', 0], filename_prefix: 'original' } }
    })
    fail(out.ok && !Object.keys(out.nodeErrors ?? {}).length, `Recortar e colar ${place} falhou: ${JSON.stringify(out).slice(0, 600)}`)
    const src = (/** @type {string} */ n) => out.results.find((/** @type {any} */ r) => r.node === n).src
    const got = await js(`(async () => {
      const px = async src => { const b = await createImageBitmap(await (await fetch(src)).blob()), c = new OffscreenCanvas(b.width, b.height).getContext('2d'); c.drawImage(b, 0, 0); return { w: b.width, h: b.height, d: c.getImageData(0, 0, b.width, b.height).data } }
      const [cut, a, b] = await Promise.all([px(${JSON.stringify(src('8'))}), px(${JSON.stringify(src('10'))}), px(${JSON.stringify(src('9'))})])
      let outside = 0, wrong = 0, n = 0
      for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
        const i = (y * a.w + x) * 4, near = x >= ${mask.x - 3 * BLEND} && x < ${mask.x + mask.w + 3 * BLEND} && y >= ${mask.y - 3 * BLEND} && y < ${mask.y + mask.h + 3 * BLEND}
        const inner = x >= ${mask.x + BLEND} && x < ${mask.x + mask.w - BLEND} && y >= ${mask.y + BLEND} && y < ${mask.y + mask.h - BLEND}
        for (let c = 0; c < 3; c++) {
          if (!near && a.d[i + c] !== b.d[i + c]) outside++
          if (inner) { wrong += Math.abs(255 - a.d[i + c] - b.d[i + c]); n++ }
        }
      }
      return { cut: cut.w + 'x' + cut.h, size: a.w === b.w && a.h === b.h, outside, inner: wrong / n }
    })()`)
    console.log(`recortar e colar ${place}:`, JSON.stringify(got))
    fail(got.cut === '512x512' && got.size && got.outside === 0 && got.inner < 8, `Recortar e colar ${place} mexeu fora da máscara ou não trocou o miolo.`)
  }

  // A Detail Daemon: a matplotlib entra sem mexer no PyTorch, a curva sai desenhada e a conta dos sigmas confere. O amostrador dela só
  // roda com modelo, então aqui ele é montado, não usado.
  const detailRow = `document.getElementById('ext-${DETAIL}')`
  await press(detailRow, 'Instalar')
  await waitFor('aviso', `!!${detailRow}.querySelector('.ext-confirm')`, 5)
  await press(`${detailRow}.querySelector('.ext-confirm')`, 'Instalar mesmo assim')
  await state('Ligada', 240, detailRow)
  await js(`${detailRow}.scrollIntoView({ block: 'center' })`)
  await sleep(500)
  await shot('packs-8-detalhe')
  fail(JSON.stringify(await nodesOf(DETAIL)) === JSON.stringify([...detail.nodes].sort()), `Os nós da Detail Daemon não são os da lista: ${await nodesOf(DETAIL)}`)
  const added = pip('freeze').split(/\r?\n/).filter(l => l && !libs.split(/\r?\n/).includes(l))
  fail(added.some(l => l.startsWith('matplotlib==')) && libs.split(/\r?\n/).every(l => pip('freeze').includes(l)) && protectedPins(pip('freeze')) === protectedPins(libs), `Instalar a Detail Daemon mexeu no que já havia: ${added}`)
  const curve = { detail_amount: 1, start: 0.2, end: 0.8, bias: 0.5, exponent: 1, start_offset: 0, end_offset: 0, fade: 0, smooth: true }
  const drawn = await run({
    1: { class_type: 'ManualSigmas', inputs: { sigmas: '1, 0.8, 0.6, 0.4, 0.2, 0' } },
    2: { class_type: 'MultiplySigmas', inputs: { sigmas: ['1', 0], factor: 0.5, start: 0, end: 0.5 } },
    3: { class_type: 'PreviewAny', inputs: { source: ['2', 0] } },
    4: { class_type: 'DetailDaemonGraphSigmasNode', inputs: { sigmas: ['1', 0], ...curve, cfg_scale: 1 } },
    5: { class_type: 'KSamplerSelect', inputs: { sampler_name: 'euler' } },
    6: { class_type: 'DetailDaemonSamplerNode', inputs: { sampler: ['5', 0], ...curve, cfg_scale_override: 0 } },
    7: { class_type: 'LyingSigmaSampler', inputs: { sampler: ['6', 0], dishonesty_factor: -0.05, start_percent: 0.1, end_percent: 0.9 } },
    8: { class_type: 'DetailDaemonSamplerGUINode', inputs: { sampler: ['7', 0], sigmas: ['1', 0], ...curve, cfg_scale_override: 0 } },
    9: { class_type: 'PreviewAny', inputs: { source: ['8', 1] } }
  })
  const plot = drawn.results?.find((/** @type {any} */ r) => r.node === '4')?.src ?? ''
  fail(drawn.ok && !Object.keys(drawn.nodeErrors ?? {}).length && plot.startsWith('data:image/png'), `Os nós da Detail Daemon falharam: ${JSON.stringify(drawn).slice(0, 600)}`)
  writeFileSync('.verify/packs-curva.png', Buffer.from(plot.split(',')[1], 'base64'))
  const sig = (/** @type {string} */ n) => (String(drawn.texts[n]).match(/\d+\.\d*/g) ?? []).map(Number)
  fail(JSON.stringify(sig('3')) === '[0.5,0.4,0.3,0.4,0.2,0]' && JSON.stringify(sig('9')) === '[1,0.8,0.6,0.4,0.2,0]', `A conta dos sigmas não confere: ${JSON.stringify(drawn.texts)}`)
  console.log('Detail Daemon: 5 nós, os da lista; curva desenhada; sigmas certos; entraram', added.join(', '))
  await js('document.querySelector(".nav-item:has([data-icon=settings])").click()')

  // Os 8 idiomas na janela mínima: nada cortado nos cartões das três.
  await js('document.querySelector(".nav-item:has([data-icon=settings])").click()')
  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 1120, height: 700, deviceScaleFactor: 1, mobile: false })
  for (const to of Object.keys(LANGS)) {
    await page('settings')
    await waitFor('Ajustes', '!!document.querySelector(".field.lang select")', 20)
    await lang(to)
    await openList()
    await sleep(250)
    const cut = await js(`[${row}, ${cropRow}, ${detailRow}].flatMap(r => [...r.querySelectorAll('*')]).filter(e => e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== 'inline').map(e => e.className + ': ' + e.innerText.slice(0, 40))`)
    fail(!cut.length && (await js('document.documentElement.scrollWidth <= innerWidth')), `${to}: texto cortado (${cut})`)
    if (to === 'ru' || to === 'ja') await shot(`packs-4-${to}`)
  }
  await page('settings')
  await waitFor('Ajustes', '!!document.querySelector(".field.lang select")', 20)
  await lang('pt-BR')
  await app.cdp('Emulation.clearDeviceMetricsOverride')
  await openList()
  console.log('8 idiomas: nada cortado')

  await press(detailRow, 'Remover')
  await waitFor('aviso de remover', `!!${detailRow}.querySelector('.ext-confirm')`, 5)
  await press(`${detailRow}.querySelector('.ext-confirm')`, 'Remover')
  await state('Não instalada', 240, detailRow)
  fail(!existsSync(path.join(data, 'custom_nodes', DETAIL)) && pip('freeze') === libs && !(await nodesOf(DETAIL)).length && (await loaded()).length === ext.nodes.length && (await nodesOf(CROP)).length === crop.nodes.length, 'Remover a Detail Daemon mexeu em mais do que ela.')

  await press(cropRow, 'Remover')
  await waitFor('aviso de remover', `!!${cropRow}.querySelector('.ext-confirm')`, 5)
  await press(`${cropRow}.querySelector('.ext-confirm')`, 'Remover')
  await state('Não instalada', 120, cropRow)
  fail(!existsSync(path.join(data, 'custom_nodes', CROP)) && pip('freeze') === libs && !(await nodesOf(CROP)).length && (await loaded()).length === ext.nodes.length, 'Remover a Inpaint Crop and Stitch mexeu em mais do que ela.')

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
  fail(realLibs() === before, 'A prova mexeu nas bibliotecas do motor de verdade.')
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

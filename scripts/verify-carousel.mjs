// Prova do Carrossel no app real, em duas partes, com a exportação numa pasta à parte, apagada no fim.
// 1. Kit da marca (cor e logo, guardado e de volta como estava no fim); um carrossel de 10 slides em português, conferindo o plano
//    (modelo de texto local), as 4 capas, a escolha, os outros 9 no estilo dela e a conferência contra a capa; troca um slide para
//    lista e um texto; o slide 2 vira vídeo (LTX-2.3); exporta 01.jpg a 10.jpg (02.mp4) com a legenda e, de novo, num .zip.
// 2. Panorama de 4 slides: 3 opções da faixa inteira, a escolhida cortada nos slides de uma vez.
// Precisa do FLUX.2 Klein, de um modelo de texto e de um que vê. Uso: npm run verify:carousel
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { launch, sleep } from './cdp.mjs'

mkdirSync('.verify', { recursive: true })
const out = path.join(os.tmpdir(), `frames-carrossel-${Date.now()}`)
mkdirSync(out, { recursive: true })
process.env.FRAMES_TEST_EXPORT_DIR = out
const { data } = enginePaths(framesHome())
// No Frames Engine, o recorte e a camada do texto saem dos nós do Frames; no ComfyUI, dos de antes.
const onFrames = engineKind() === 'frames'
const CROP = onFrames ? 'FramesCrop' : 'ImageCrop'
const LAYER = onFrames ? 'FramesLayerOnFrames' : 'ImageCompositeMasked'
const historyFile = path.join(data, 'frames-history.json')
const readHistory = () => JSON.parse(readFileSync(historyFile, 'utf8'))
// O kit da marca é da pessoa: volta a como estava no fim.
const brandFile = path.join(data, 'carousel-brand.json')
const brandBefore = existsSync(brandFile) ? readFileSync(brandFile) : null
/** Os carrosséis que esta prova criou: saem da lista "Seus carrosséis" no fim. @type {Set<string>} */
const made = new Set()
/** @param {boolean} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
/** Largura e altura de um JPEG, pelo marcador SOF. @param {Buffer} b */
const jpegSize = b => {
  for (let i = 2; i < b.length - 9; ) {
    if (b[i] !== 0xff) return null
    const m = b[i + 1]
    if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]
    i += 2 + b.readUInt16BE(i + 2)
  }
  return null
}

let app
try {
  app = await launch()
  const { js, shot, waitFor } = app
  /** Valor num campo controlado pelo React. @param {string} sel @param {string} value @param {'input' | 'change'} [ev] */
  const setValue = (sel, value, ev = 'input') =>
    js(`(() => {
      const el = ${sel}
      if (!el) throw new Error('Campo sumiu: ' + ${JSON.stringify(sel)})
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)})
      el.dispatchEvent(new Event(${JSON.stringify(ev)}, { bubbles: true }))
    })()`)
  /** Clica no botão com o texto (falha se ele sumiu). @param {string} scope @param {string} re */
  const click = (scope, re) =>
    js(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(scope)})].find(b => ${re}.test(b.innerText)); if (!b) throw new Error('Botão sumiu: ' + ${JSON.stringify(re)}); b.click() })()`)
  const failed = async (/** @type {string} */ what) => {
    if (await js(`!!document.querySelector('.carousel .error')`)) throw new Error(`${what} falhou: ` + (await js(`document.querySelector('.carousel .error').innerText`)))
  }

  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
  await js(`(() => { const b = [...document.querySelectorAll('.nav-item')].find(b => b.querySelector('.nav-label').textContent === 'Carrossel'); if (!b) throw new Error('Item da lateral sumiu: Carrossel'); b.click() })()`)
  await waitFor('página do carrossel', `!!document.querySelector('.page.carousel.carousel-home .studio-hero h1') && document.querySelectorAll('.cr-card').length === 9`, 10)
  if (await js(`!document.querySelector('.carousel-start')`)) throw new Error('O FLUX.2 Klein não está no PC: a prova precisa dele.')
  // Os modelos prontos: escolher um na galeria marca o cartão e muda a ficha da barra; Automático, na janela, volta.
  const chip = `document.querySelector('.carousel-composer .studio-chip strong')?.innerText`
  fail(await js(`${chip} === 'Automático'`), 'O Carrossel deveria começar no modelo Automático.')
  await js(`document.querySelectorAll('.cr-card')[1].click()`)
  await waitFor('modelo escolhido', `${chip} === 'Pôster' && document.querySelectorAll('.cr-card')[1].getAttribute('aria-pressed') === 'true'`, 5)
  // Modelo e panorama se excluem: ligar o panorama volta para Automático, e escolher um modelo desliga o panorama.
  const wide = `[...document.querySelectorAll('.carousel-start .carousel-check')].find(l => /anorama/.test(l.innerText)).querySelector('input')`
  await js(`${wide}.click()`)
  await waitFor('panorama ligado sem modelo', `${wide}.checked && ${chip} === 'Automático'`, 5)
  await js(`document.querySelectorAll('.cr-card')[1].click()`)
  await waitFor('modelo desliga o panorama', `!${wide}.checked && ${chip} === 'Pôster'`, 5)
  await js(`document.querySelector('.carousel-composer .studio-chip').click()`)
  await waitFor('janela dos modelos', `document.querySelectorAll('.cr-picker[open] .studio-tile').length === 10`, 5)
  await js(`document.querySelector('.cr-picker[open] .studio-tile').click()`)
  await waitFor('Automático de volta', `${chip} === 'Automático' && !document.querySelector('.cr-picker[open]')`, 5)
  await shot('100-carrossel')

  // 1. Kit da marca: a cor de destaque e um logo (um PNG feito na página), guardados para todo carrossel.
  await js(`document.querySelector('.carousel-start .carousel-brand summary').click()`)
  await setValue(`document.querySelector('.carousel-start .brand-color input')`, '#ff802e')
  await js(`(async () => {
    const c = new OffscreenCanvas(240, 80)
    const g = c.getContext('2d')
    g.fillStyle = '#ff802e'
    g.beginPath(); g.roundRect(0, 0, 240, 80, 18); g.fill()
    g.fillStyle = '#ffffff'; g.font = '800 44px Geist'; g.textBaseline = 'middle'; g.fillText('BRAND', 32, 42)
    const file = new File([await c.convertToBlob({ type: 'image/png' })], 'logo.png', { type: 'image/png' })
    const input = document.querySelector('.carousel-start .brand-logo input[type=file]')
    if (!input) throw new Error('O campo do logo sumiu.')
    const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  for (let i = 0; i < 20 && !(existsSync(brandFile) && /logo/.test(readFileSync(brandFile, 'utf8'))); i++) await sleep(250)
  fail(existsSync(brandFile), 'O kit da marca deveria ser guardado.')
  const kit = JSON.parse(readFileSync(brandFile, 'utf8'))
  fail(kit.accent === '#ff802e' && /^data:image\/png;base64,/.test(kit.logo ?? ''), `O kit da marca deveria guardar a cor e o logo (tem ${JSON.stringify({ ...kit, logo: kit.logo?.slice(0, 30) })}).`)
  await shot('101-carrossel-kit')

  // O tema e 10 slides; o formato padrão é o do feed (4:5).
  await setValue(`document.querySelector('.carousel-start textarea')`, '10 dicas para regar plantas no verão, para uma loja de jardinagem')
  await js(`(async () => { const st = document.querySelector('.carousel-start .stepper'); if (!st) throw new Error('O número de slides sumiu.'); const [less, more] = st.querySelectorAll('button'); const now = () => parseInt(st.querySelector('output').textContent, 10); for (let i = 0; i < 30 && now() !== 10; i++) { (now() > 10 ? less : more).click(); await new Promise(r => setTimeout(r, 30)) } if (now() !== 10) throw new Error('Não chegou a 10 slides.') })()`)
  fail(await js(`[...document.querySelectorAll('.carousel-start .tabs button')].find(b => b.getAttribute('aria-pressed') === 'true')?.innerText === '4:5'`), 'O formato padrão deveria ser 4:5.')
  const before = readHistory().length
  await click('.carousel-start .btn.primary', '/Planejar/')
  await waitFor('plano dos slides', `document.querySelectorAll('.carousel-list > li').length === 10 || !!document.querySelector('.carousel .error')`, 240)
  await failed('O plano')
  const plan = await js(`[...document.querySelectorAll('.carousel-list > li')].map(li => [...li.querySelectorAll('.carousel-role span, .carousel-role select')].map(e => e.tagName === 'SELECT' ? e.selectedOptions[0].text : e.innerText).join(' ') + ' | ' + li.querySelector('.carousel-text > input:not(.carousel-stat)').value)`)
  console.log('plano:', plan.join(' / '))
  fail(/Capa/.test(plan[0]), 'O slide 1 deveria ser a capa.')
  fail(readHistory().length === before, 'Planejar não deveria gerar imagem nenhuma.')
  fail(await js(`[...document.querySelectorAll('.carousel-post .carousel-check')].find(l => /kit da marca/.test(l.innerText))?.querySelector('input').checked === true`), 'Com um kit guardado, o carrossel novo deveria usar o kit da marca.')
  const look = await js(`document.querySelector('.carousel-look textarea')?.value ?? null`)
  console.log('visual:', look)
  fail(typeof look === 'string' && look.length > 10, 'O plano deveria trazer o visual de todas as imagens.')
  await shot('102-carrossel-plano')

  // A capa em 4 opções; a escolhida dá o visual dos outros.
  await click('.carousel-actions .btn', '/capa/')
  await waitFor('4 capas', `document.querySelectorAll('.carousel-covers button').length === 4 || !!document.querySelector('.carousel .error')`, 400)
  await failed('As capas')
  const covers = readHistory().slice(0, 4)
  fail(covers.every(e => e.carousel && e.slide === 0 && e.width === 1024 && e.height === 1280), 'As 4 capas deveriam entrar no Histórico como slide 0, em 1024×1280.')
  made.add(covers[0].carousel)
  // O documento do carrossel é salvo enquanto se trabalha (antes desta correção a gravação falhava calada).
  const docFile = path.join(data, 'carousels', `${covers[0].carousel}.json`)
  for (let i = 0; i < 20 && !existsSync(docFile); i++) await sleep(250)
  fail(existsSync(docFile) && JSON.parse(readFileSync(docFile, 'utf8')).slides.length === 10, 'O carrossel deveria ser salvo em data/carousels, com os 10 slides.')
  await shot('103-carrossel-capas')
  await js(`document.querySelectorAll('.carousel-covers button')[1].click()`)
  await waitFor('capa escolhida', `!!document.querySelector('.carousel-list > li:first-child canvas')`, 10)

  // Os outros slides no estilo da capa; depois o modelo de visão confere cada um contra a capa (e refaz o que destoa).
  const slidesWithPicture = await js(`[...document.querySelectorAll('.carousel-list > li')].filter(li => li.querySelector('.carousel-scene')).length`)
  await click('.carousel-actions .btn', '/estilo da capa/')
  await waitFor('conferência contra a capa', `!!document.querySelector('.carousel-status') || !!document.querySelector('.carousel .error')`, 600)
  await waitFor('outros slides e a conferência', `([...document.querySelectorAll('.carousel-list > li')].every(li => li.querySelector('canvas')) && !document.querySelector('.carousel-status')) || !!document.querySelector('.carousel .error')`, 900)
  await failed('Os slides')
  const styled = readHistory().filter(e => e.carousel === covers[0].carousel && e.slide > 0)
  console.log(`slides com imagem: ${slidesWithPicture - 1} pedidos, ${styled.length} no Histórico (refeitos pela conferência: ${styled.length - (slidesWithPicture - 1)})`)
  fail(styled.length >= slidesWithPicture - 1, 'Cada slide com imagem deveria entrar no Histórico.')
  fail(styled.every(e => JSON.stringify(e.graph).includes('ReferenceLatent')), 'Os outros slides deveriam usar a capa como referência.')
  console.log('slides que ainda destoam da capa:', await js(`document.querySelectorAll('.carousel-odd').length`))
  const log = readFileSync(path.join(data, 'logs', 'frames.log'), 'utf8')
  fail(/Carousel: checked \d+ slides against the cover/.test(log.slice(-20000)), 'A conferência contra a capa deveria rodar (e ficar no log).')

  // Um slide vira lista: o layout muda na hora, com os itens desenhados pela tela.
  await setValue(`document.querySelectorAll('.carousel-list > li')[2].querySelector('.carousel-role select')`, 'list', 'change')
  await sleep(200)
  await setValue(`document.querySelectorAll('.carousel-list > li')[2].querySelector('.carousel-text > textarea')`, 'Regue cedo\nRegue na raiz\nUse cobertura no solo')
  await setValue(`document.querySelectorAll('.carousel-list > li')[1].querySelector('.carousel-text > input')`, 'Regue de manhã cedo')
  await sleep(900)
  fail(await js(`document.querySelectorAll('.carousel-phone .phone-slide canvas').length === 10`), 'A prévia deveria mostrar os 10 slides.')
  await js(`document.querySelector('.carousel-phone .phone-slides').scrollLeft = document.querySelector('.carousel-phone .phone-slide').offsetWidth * 2`)
  await sleep(600)
  await shot('104-carrossel-pronto')

  // A tipografia editorial (condensada com as palavras em destaque em serifa itálica) nos arquivos exportados.
  await setValue(`[...document.querySelectorAll('.carousel-post select')].find(s => [...s.options].some(o => o.value === 'editorial'))`, 'editorial', 'change')
  await sleep(600)
  // Slide em vídeo: o slide 2 ganha movimento no LTX-2.3, com o texto gravado em cada quadro, e sai como 02.mp4.
  await js(`(() => { const b = document.querySelectorAll('.carousel-list > li')[1].querySelector('button[aria-label^="Vídeo do slide"]'); if (!b) throw new Error('O botão de vídeo do slide sumiu.'); b.click() })()`)
  await waitFor('vídeo do slide 2', `!!document.querySelectorAll('.carousel-list > li')[1].querySelector('video') || !!document.querySelector('.carousel .error')`, 1200)
  await failed('O vídeo do slide')
  const clip = readHistory().find(e => e.carousel === covers[0].carousel && e.slide === 1 && e.kind === 'video')
  fail(!!clip && JSON.stringify(clip.graph).includes('"textOn"'), 'O vídeo do slide deveria entrar no Histórico com a camada do texto.')
  fail(clip.graph.textOn?.class_type === LAYER, `A camada do texto deveria sair do ${LAYER} (saiu do ${clip.graph.textOn?.class_type}).`)
  console.log('vídeo do slide 2:', clip.file, `${clip.seconds} s`)
  await shot('104b-carrossel-video')
  // Exportar: 01.jpg a 10.jpg em 1080×1350 e a legenda; depois o mesmo num .zip.
  await click('.carousel-actions .btn', '/^Exportar o carrossel/')
  let dir = ''
  for (let i = 0; i < 80 && !dir; i++) {
    await sleep(500)
    dir =
      readdirSync(out, { withFileTypes: true })
        .filter(d => d.isDirectory())
        .map(d => path.join(out, d.name))
        .find(d => readdirSync(d).length >= 11) ?? ''
  }
  fail(!!dir, 'A exportação não criou a pasta com os slides.')
  await sleep(500)
  const files = readdirSync(dir).sort()
  console.log('exportado:', files.join(', '))
  const want = Array.from({ length: 10 }, (_, i) => `${String(i + 1).padStart(2, '0')}.${i === 1 ? 'mp4' : 'jpg'}`)
  fail(
    want.every(f => files.includes(f)),
    'Deveriam sair 01.jpg a 10.jpg, com 02.mp4 no lugar da imagem do slide em vídeo.',
  )
  const mp4 = readFileSync(path.join(dir, '02.mp4'))
  fail(mp4.subarray(4, 8).toString() === 'ftyp' && !mp4.includes('soun'), 'O 02.mp4 deveria ser um MP4 sem faixa de som.')
  for (const f of want.filter(f => f.endsWith('.jpg'))) {
    const b = readFileSync(path.join(dir, f))
    const size = jpegSize(b)
    fail(size?.[0] === 1080 && size?.[1] === 1350 && b.length < 8 * 2 ** 20, `${f} deveria ter 1080×1350 e menos de 8 MB (tem ${size}, ${b.length} bytes).`)
    fail(b.includes('compositeWithTrainedAlgorithmicMedia'), `${f} deveria levar a marca de origem de IA (IPTC no XMP).`)
  }
  // Os slides exportados ficam em .verify para olhar a tipografia em tamanho real.
  for (const f of ['01.jpg', '02.mp4', '03.jpg', '10.jpg']) copyFileSync(path.join(dir, f), path.join('.verify', `carrossel-${f}`))
  const txt = files.find(f => f.endsWith('.txt'))
  fail(!!txt, 'A legenda deveria sair num arquivo de texto.')
  fail(/Imagens feitas com IA\./.test(readFileSync(path.join(dir, String(txt)), 'utf8')), 'A legenda deveria avisar que as imagens são de IA (ligado por padrão).')
  await click('.carousel-actions .btn', '/\\.zip/')
  let zip = ''
  for (let i = 0; i < 80 && !zip; i++) {
    await sleep(500)
    zip = readdirSync(out).find(f => f.endsWith('.zip')) ?? ''
  }
  fail(!!zip, 'A exportação em .zip não criou o arquivo.')
  await sleep(500)
  // O tar do Windows (bsdtar, em System32) lê .zip: a lista é a de qualquer programa que abre o arquivo. O do Git é outro e não lê.
  const tar = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
  const inside = execFileSync(tar, ['-tf', path.join(out, zip)], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean)
  console.log('no .zip:', inside.join(', '))
  fail(want.every(f => inside.includes(f)) && inside.some(f => f.endsWith('.txt')), 'O .zip deveria ter os 10 slides (com 02.mp4) e a legenda.')
  const unzipped = path.join(out, 'unzip')
  mkdirSync(unzipped)
  execFileSync(tar, ['-xf', path.join(out, zip), '-C', unzipped])
  fail(readFileSync(path.join(unzipped, '03.jpg')).equals(readFileSync(path.join(dir, '03.jpg'))), 'O slide no .zip deveria ser igual ao da pasta.')

  // 2. Panorama: uma paisagem só, cortada em 4 slides.
  await click('.carousel > header .btn', '/Novo carrossel/')
  await waitFor('começo', `!!document.querySelector('.carousel-start')`, 10)
  await setValue(`document.querySelector('.carousel-start textarea')`, 'uma caminhada pela praia ao amanhecer, das dunas até o píer')
  await js(`(async () => { const st = document.querySelector('.carousel-start .stepper'); if (!st) throw new Error('O número de slides sumiu.'); const [less, more] = st.querySelectorAll('button'); const now = () => parseInt(st.querySelector('output').textContent, 10); for (let i = 0; i < 30 && now() !== 4; i++) { (now() > 4 ? less : more).click(); await new Promise(r => setTimeout(r, 30)) } if (now() !== 4) throw new Error('Não chegou a 4 slides.') })()`)
  await js(`(() => { const l = [...document.querySelectorAll('.carousel-start .carousel-check')].find(l => /anorama/.test(l.innerText)); if (!l) throw new Error('A opção do panorama sumiu.'); l.querySelector('input').click() })()`)
  await click('.carousel-start .btn.primary', '/Planejar/')
  await waitFor('plano do panorama', `document.querySelectorAll('.carousel-list > li').length === 4 || !!document.querySelector('.carousel .error')`, 240)
  await failed('O plano do panorama')
  fail(await js(`document.querySelectorAll('.carousel-scene textarea').length === 4`), 'No panorama todo slide tem imagem.')
  // A faixa inteira em 3 opções; a escolhida é cortada nos 4 slides de uma vez.
  await click('.carousel-actions .btn', '/panorama/')
  await waitFor('3 panoramas', `document.querySelectorAll('.carousel-panoramas button').length === 3 || !!document.querySelector('.carousel .error')`, 400)
  await failed('O panorama')
  fail(await js(`[...document.querySelectorAll('.carousel-panoramas button')].every(b => b.querySelectorAll('img').length === 4)`), 'Cada opção de panorama deveria mostrar os 4 slides lado a lado.')
  const pano = readHistory()[0].carousel
  made.add(pano)
  await shot('105-carrossel-panoramas')
  await js(`document.querySelectorAll('.carousel-panoramas button')[0].click()`)
  await waitFor('panorama escolhido', `[...document.querySelectorAll('.carousel-list > li')].every(li => li.querySelector('canvas'))`, 20)
  const strip = readHistory().filter(e => e.carousel === pano)
  fail(strip.length === 12 && [0, 1, 2, 3].every(n => strip.filter(e => e.slide === n).length === 3), 'Cada uma das 3 opções deveria entrar no Histórico como os slides 0 a 3.')
  for (let i = 0; i < 30 && !JSON.parse(readFileSync(path.join(data, 'carousels', `${pano}.json`), 'utf8')).slides.every((/** @type {any} */ x) => x.file); i++) await sleep(250)
  const panoFiles = JSON.parse(readFileSync(path.join(data, 'carousels', `${pano}.json`), 'utf8')).slides.map((/** @type {any} */ x) => x.file)
  const entries = panoFiles.map((/** @type {string} */ f) => strip.find(e => e.file === f))
  fail(entries.every((/** @type {any} */ e, /** @type {number} */ i) => e?.slide === i), 'Os slides escolhidos deveriam vir da mesma faixa, na ordem.')
  const g = JSON.stringify(entries[0].graph)
  const cuts = Object.values(entries[0].graph).filter((/** @type {any} */ n) => /Crop$/.test(n.class_type)).map((/** @type {any} */ n) => n.class_type)
  fail(g.includes('EmptyFlux2LatentImage') && cuts.length === 4 && cuts.every(c => c === CROP), `O panorama deveria ser uma faixa só, cortada em 4 pelo ${CROP} (cortes: ${cuts.join(', ')}).`)
  console.log('panorama:', panoFiles.join(' → '), g.includes('ImageUpscaleWithModel') ? '(ampliado com o Real-ESRGAN)' : '(sem o Real-ESRGAN)')
  writeFileSync(path.join('.verify', 'carrossel-panorama.json'), JSON.stringify(panoFiles))
  await shot('105-carrossel-panorama')
  console.log('verify:carousel: ok')
} catch (err) {
  console.error('verify:carousel: FALHOU -', /** @type {Error} */ (err).message)
  if (app) await app.shot('falha').catch(() => {})
  process.exitCode = 1
} finally {
  await app?.close()
  if (existsSync(out)) rmSync(out, { recursive: true, force: true })
  if (brandBefore) writeFileSync(brandFile, brandBefore)
  else rmSync(brandFile, { force: true })
  for (const id of made) rmSync(path.join(data, 'carousels', `${id}.json`), { force: true })
}

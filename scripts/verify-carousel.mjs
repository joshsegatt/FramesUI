// Prova do Carrossel no app real: pede um carrossel de 3 slides em português, confere o plano (modelo de texto local), faz as 4
// capas, escolhe uma, faz os outros slides no estilo dela, troca um texto, confere a prévia e exporta para uma pasta à parte
// (01.jpg, 02.jpg, 03.jpg e a legenda), apagada no fim. Precisa do FLUX.2 Klein e de um modelo de texto. Uso: npm run verify:carousel
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { launch, sleep } from './cdp.mjs'

mkdirSync('.verify', { recursive: true })
const out = path.join(os.tmpdir(), `frames-carrossel-${Date.now()}`)
mkdirSync(out, { recursive: true })
process.env.FRAMES_TEST_EXPORT_DIR = out
const historyFile = path.join(enginePaths(framesHome()).data, 'frames-history.json')
const readHistory = () => JSON.parse(readFileSync(historyFile, 'utf8'))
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
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
  await js(`(() => { const b = [...document.querySelectorAll('.nav-item')].find(b => b.innerText.trim() === 'Carrossel'); if (!b) throw new Error('Item da lateral sumiu: Carrossel'); b.click() })()`)
  await waitFor('página do carrossel', `document.querySelector('.page.carousel h1')?.innerText === 'Carrossel'`, 10)
  if (await js(`!document.querySelector('.carousel-start')`)) throw new Error('O FLUX.2 Klein não está no PC: a prova precisa dele.')
  await shot('100-carrossel')

  // O tema e 3 slides; o formato padrão é o do feed (4:5).
  await js(`(() => {
    const t = document.querySelector('.carousel-start textarea')
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, '3 dicas para regar plantas no verão, para uma loja de jardinagem')
    t.dispatchEvent(new Event('input', { bubbles: true }))
    const s = document.querySelector('.carousel-start select')
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '3')
    s.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  fail(await js(`[...document.querySelectorAll('.carousel-start .tabs button')].find(b => b.getAttribute('aria-pressed') === 'true')?.innerText === '4:5'`), 'O formato padrão deveria ser 4:5.')
  const before = readHistory().length
  await js(`[...document.querySelectorAll('.carousel-start .btn.primary')].find(b => /Planejar/.test(b.innerText)).click()`)
  await waitFor('plano dos slides', `document.querySelectorAll('.carousel-list > li').length === 3 || !!document.querySelector('.carousel .error')`, 180)
  if (await js(`!!document.querySelector('.carousel .error')`)) throw new Error('O plano falhou: ' + (await js(`document.querySelector('.carousel .error').innerText`)))
  const plan = await js(`[...document.querySelectorAll('.carousel-list > li')].map(li => li.querySelector('.carousel-role').innerText + ' | ' + li.querySelector('input').value)`)
  console.log('plano:', plan.join(' / '))
  fail(/Capa/.test(plan[0]), 'O slide 1 deveria ser a capa.')
  fail(readHistory().length === before, 'Planejar não deveria gerar imagem nenhuma.')
  const look = await js(`document.querySelector('.carousel-look textarea')?.value ?? null`)
  console.log('visual:', look)
  fail(typeof look === 'string' && look.length > 10, 'O plano deveria trazer o visual de todas as imagens.')
  fail(await js(`document.querySelectorAll('.carousel-scene textarea').length >= 2`), 'Cada slide com imagem deveria ter a descrição da imagem para ajustar.')
  await shot('101-carrossel-plano')

  // A capa em 4 opções; a escolhida dá o visual dos outros.
  await js(`[...document.querySelectorAll('.carousel-actions .btn')].find(b => /capa/.test(b.innerText)).click()`)
  await waitFor('4 capas', `document.querySelectorAll('.carousel-covers button').length === 4 || !!document.querySelector('.carousel .error')`, 400)
  if (await js(`!!document.querySelector('.carousel .error')`)) throw new Error('As capas falharam: ' + (await js(`document.querySelector('.carousel .error').innerText`)))
  fail(readHistory().length === before + 4 && readHistory().slice(0, 4).every(e => e.carousel && e.slide === 0 && e.width === 1024 && e.height === 1280), 'As 4 capas deveriam entrar no Histórico como slide 0, em 1024×1280.')
  await shot('102-carrossel-capas')
  await js(`document.querySelectorAll('.carousel-covers button')[1].click()`)
  await waitFor('capa escolhida', `!!document.querySelector('.carousel-list > li:first-child canvas')`, 10)

  await js(`[...document.querySelectorAll('.carousel-actions .btn')].find(b => /estilo da capa/.test(b.innerText)).click()`)
  await waitFor('outros slides', `[...document.querySelectorAll('.carousel-list > li')].every(li => li.querySelector('canvas')) || !!document.querySelector('.carousel .error')`, 400)
  if (await js(`!!document.querySelector('.carousel .error')`)) throw new Error('Os slides falharam: ' + (await js(`document.querySelector('.carousel .error').innerText`)))
  const made = readHistory().filter(e => e.carousel).slice(0, 6)
  console.log('slides no histórico:', made.map(e => `${e.slide}:${e.file}`).join(' '))
  // O slide com referência usa a capa: o pedido guardado carrega a capa como imagem de estilo.
  const styled = readHistory().find(e => e.carousel && e.slide > 0)
  fail(!!styled && JSON.stringify(styled.graph).includes('ReferenceLatent'), 'Os outros slides deveriam usar a capa como referência.')

  // Trocar o título de um slide muda a prévia na hora (o texto é da tela, não da imagem).
  await js(`(() => {
    const i = document.querySelectorAll('.carousel-list > li')[1].querySelector('input')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'Regue de manhã cedo')
    i.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await sleep(800)
  fail(await js(`document.querySelectorAll('.carousel-phone .phone-slide canvas').length === 3`), 'A prévia deveria mostrar os 3 slides.')
  await shot('103-carrossel-pronto')

  // Exportar: 01.jpg a 03.jpg em 1080×1350 e a legenda.
  await js(`[...document.querySelectorAll('.carousel-actions .btn')].find(b => /Exportar/.test(b.innerText)).click()`)
  let dir = ''
  for (let i = 0; i < 60 && !dir; i++) {
    await sleep(500)
    dir = readdirSync(out).map(d => path.join(out, d)).find(d => readdirSync(d).length >= 3) ?? ''
  }
  fail(!!dir, 'A exportação não criou a pasta com os slides.')
  await sleep(500)
  const files = readdirSync(dir).sort()
  console.log('exportado:', files.join(', '))
  fail(['01.jpg', '02.jpg', '03.jpg'].every(f => files.includes(f)), 'Deveriam sair 01.jpg, 02.jpg e 03.jpg.')
  for (const f of ['01.jpg', '02.jpg', '03.jpg']) {
    const b = readFileSync(path.join(dir, f))
    const size = jpegSize(b)
    fail(size?.[0] === 1080 && size?.[1] === 1350 && b.length < 8 * 2 ** 20, `${f} deveria ter 1080×1350 e menos de 8 MB (tem ${size}, ${b.length} bytes).`)
    fail(b.includes('compositeWithTrainedAlgorithmicMedia'), `${f} deveria levar a marca de origem de IA (IPTC no XMP).`)
  }
  const txt = files.find(f => f.endsWith('.txt'))
  fail(!!txt, 'A legenda deveria sair num arquivo de texto.')
  fail(/Imagens feitas com IA\./.test(readFileSync(path.join(dir, String(txt)), 'utf8')), 'A legenda deveria avisar que as imagens são de IA (ligado por padrão).')
  console.log('verify:carousel: ok')
} catch (err) {
  console.error('verify:carousel: FALHOU -', err.message)
  if (app) await app.shot('falha').catch(() => {})
  process.exitCode = 1
} finally {
  await app?.close()
  if (existsSync(out)) rmSync(out, { recursive: true, force: true })
}

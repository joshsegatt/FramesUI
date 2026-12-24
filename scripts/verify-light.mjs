// Prova dos modelos leves (bloco 6) no app real:
// 1. Aba Imagem com o Mage-Flow Turbo: gera, a legenda diz o modelo, e o pedido usou o leitor de texto fp8 do Agente (LIGHTER).
// 2. Aba Vídeo com o Causal Forcing pelo Modo App: a imagem de entrada é a que acabou de sair, a duração para em 5 s (o teto da
//    conta do fluxo) e o vídeo sai em 4:5.
// Precisa dos arquivos dos dois no PC. Uso: npm run verify:light
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { launch, sleep, tune } from './cdp.mjs'

const { data } = enginePaths(framesHome())
const readHistory = () => JSON.parse(readFileSync(path.join(data, 'frames-history.json'), 'utf8'))
/** @param {boolean} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}

let app
try {
  app = await launch()
  const { js, shot, waitFor } = app
  const failed = async (/** @type {string} */ what) => {
    if (await js(`!!document.querySelector('.error')`)) throw new Error(`${what} falhou: ` + (await js(`document.querySelector('.error').innerText`)))
  }
  /** @param {string} selector @param {string} proto @param {string} value @param {string} event */
  const set = (selector, proto, value, event) =>
    js(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)})
      if (!el) throw new Error('Controle sumiu: ' + ${JSON.stringify(selector)})
      Object.getOwnPropertyDescriptor(${proto}.prototype, 'value').set.call(el, ${JSON.stringify(value)})
      el.dispatchEvent(new Event('${event}', { bubbles: true }))
    })()`)
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)

  // 1. Mage-Flow Turbo na aba Imagem.
  await js('document.querySelectorAll(".top .tabs button")[0].click()')
  await waitFor('aba Imagem', `!!document.querySelector('.panel select[aria-label="Modelo"]')`, 20)
  fail(await js(`[...document.querySelector('.panel select[aria-label="Modelo"]').options].some(o => o.value === 'tpl:image_mage_flow_turbo_t2i_int8')`), 'O Mage-Flow Turbo deveria estar na lista de modelos da aba Imagem.')
  await set('.panel select[aria-label="Modelo"]', 'HTMLSelectElement', 'tpl:image_mage_flow_turbo_t2i_int8', 'change')
  await sleep(600)
  await tune(js)
  fail(await js(`!document.querySelector('.panel .model-card + small') || !/Baixar/.test(document.querySelector('.panel').innerText)`), 'Com o leitor fp8 do Agente no PC, o Mage-Flow não deveria pedir download.')
  await set('.composer textarea', 'HTMLTextAreaElement', 'uma xícara de café numa mesa de madeira perto da janela, foto', 'input')
  await sleep(200)
  await js('document.querySelector(".composer .btn.primary").click()')
  await waitFor('imagem do Mage-Flow', `/Mage/i.test(document.querySelector('.caption-meta')?.innerText ?? '') || !!document.querySelector('.error')`, 300)
  await failed('Gerar com o Mage-Flow')
  await sleep(1200)
  const image = readHistory()[0]
  const graph = JSON.stringify(image.graph)
  console.log('Mage-Flow:', await js(`document.querySelector('.caption-meta').innerText`), '|', `${image.seconds} s`)
  fail(graph.includes('TextEncodeMageFlowEdit') && graph.includes('qwen3vl_4b_fp8_scaled.safetensors') && !graph.includes('qwen3vl_4b_bf16'), 'O pedido do Mage-Flow deveria usar o leitor de texto fp8 do Agente.')
  await shot('110-mage-flow')

  // 2. Causal Forcing na aba Vídeo, com a imagem que acabou de sair.
  await js('document.querySelectorAll(".top .tabs button")[1].click()')
  await waitFor('aba Vídeo', `!!document.querySelector('select[aria-label="Modelo de vídeo"]')`, 20)
  await set('select[aria-label="Modelo de vídeo"]', 'HTMLSelectElement', 'video_causal_forcing_i2v', 'change')
  await waitFor('Causal Forcing aberto', `/Causal/i.test(document.querySelector('.app-head b')?.innerText ?? '') || !!document.querySelector('.error')`, 30)
  await failed('Abrir o Causal Forcing')
  fail(await js('!document.querySelector(".app-missing")'), 'Os arquivos do Causal Forcing deveriam estar no PC.')
  const max = await js(`document.querySelector('.panel input[type=range]')?.max ?? null`)
  console.log('Causal Forcing:', await js(`document.querySelector('.app-head').innerText.replace(/\\n/g, ' | ')`), '| duração máxima:', max)
  fail(max === '5', `A duração do Causal Forcing deveria parar em 5 s (está ${max}).`)
  // A imagem de entrada: a do Mage-Flow, lida pelo endereço do app e entregue ao campo como arquivo.
  await js(`(async () => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = 'frames://output/' + encodeURIComponent(${JSON.stringify(image.file)})
    await img.decode()
    const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight)
    c.getContext('2d').drawImage(img, 0, 0)
    const file = new File([await c.convertToBlob({ type: 'image/png' })], 'cafe.png', { type: 'image/png' })
    const input = [...document.querySelectorAll('.panel input[type=file]')][0]
    if (!input) throw new Error('O campo da imagem de entrada sumiu.')
    const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  await waitFor('imagem de entrada', `!!document.querySelector('.panel .start-img img')`, 10)
  await tune(js)
  const formatOk = await js(`(() => { const b = [...document.querySelectorAll('.panel .formats button')].find(b => b.innerText.trim() === '4:5'); if (!b) return false; b.click(); return true })()`)
  fail(formatOk, 'O Causal Forcing deveria oferecer o formato 4:5.')
  const beforeVideo = await js('document.querySelector(".result video")?.src ?? ""')
  await set('.composer textarea', 'HTMLTextAreaElement', 'o vapor sobe devagar da xícara, a câmera se aproxima', 'input')
  await sleep(200)
  await js('document.querySelector(".composer .btn.primary").click()')
  await waitFor('vídeo do Causal Forcing', `(document.querySelector('.result video')?.src ?? ${JSON.stringify(beforeVideo)}) !== ${JSON.stringify(beforeVideo)} || !!document.querySelector('.error')`, 600)
  await failed('Gerar com o Causal Forcing')
  await waitFor('player carregou', 'document.querySelector(".result video")?.readyState >= 2', 30)
  await sleep(1500)
  const video = readHistory()[0]
  console.log('vídeo:', await js(`document.querySelector('.caption-meta').innerText`), '|', `${video.width}×${video.height}`, `${video.seconds} s`)
  fail(video.kind === 'video' && video.height > video.width, 'O vídeo do Causal Forcing deveria sair em retrato (4:5).')
  await shot('111-causal-forcing')
  await js('[...document.querySelectorAll(".app-links button")].find(b => b.innerText === "Fechar fluxo")?.click()')
  console.log('verify:light: ok')
} catch (err) {
  console.error('verify:light: FALHOU -', /** @type {Error} */ (err).message)
  if (app) await app.shot('falha').catch(() => {})
  process.exitCode = 1
} finally {
  await app?.close()
}

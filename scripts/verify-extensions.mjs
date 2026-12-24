// Prova de tela das extensões, no app real: instala a KJNodes pelo botão (com o aviso), executa um nó dela, confere que o
// PyTorch não mudou, mostra o aviso de extensão faltando no editor, desliga, liga e remove, conferindo que as bibliotecas
// do motor voltam exatamente ao que eram. Mexe no motor de verdade: uso `npm run verify:ext`.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { protectedPins } from '../src/engine/extensions.mjs'
import { enginePaths, ensureUv, framesHome } from '../src/engine/install.mjs'
import { launch, sleep } from './cdp.mjs'

const ID = 'ComfyUI-KJNodes'
const home = framesHome()
const { data, python, extensions } = enginePaths(home)
const uv = await ensureUv(home, () => {})
const freeze = () =>
  new Promise((ok, fail) => {
    let out = ''
    const p = spawn(uv, ['pip', 'freeze', '--python', python], { windowsHide: true })
    p.stdout.on('data', c => (out += c))
    p.on('close', code => (code ? fail(new Error('uv pip freeze falhou')) : ok(out)))
  })

mkdirSync('.verify', { recursive: true })
let app
try {
  app = await launch()
  const { js, shot, waitFor } = app
  const row = `document.getElementById('ext-${ID}')`
  const state = () => js(`${row}?.querySelector('.ext-state')?.innerText ?? ''`)
  const nodeCount = () => js('window.api.catalog().then(c => Object.keys(c).length)')
  const hasNode = () => js("window.api.catalog().then(c => 'StringConstant' in c)")
  const openExtensions = async () => {
    await js('[...document.querySelectorAll(".nav-item")].find(b => b.textContent.includes("Extensões")).click()')
    await waitFor('tela de extensões', `!!${row}`, 20)
  }
  const click = text => js(`[...${row}.querySelectorAll('.btn')].find(b => b.innerText === ${JSON.stringify(text)}).click()`)
  const waitState = async (text, seconds) => {
    const steps = new Set()
    for (let i = 0; i < seconds * 2; i++) {
      const s = await js(`${row}.querySelector('.ext-step')?.innerText ?? ''`)
      if (s) steps.add(s)
      if (!s && (await state()) === text) return [...steps]
      await sleep(500)
    }
    await shot('falha')
    throw new Error(`A extensão não ficou "${text}" em ${seconds}s (está "${await state()}").`)
  }

  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
  const pinsBefore = protectedPins(await freeze())
  const baseNodes = await nodeCount()
  await openExtensions()
  if ((await state()) !== 'Não instalada') throw new Error(`Comece com a KJNodes não instalada (está "${await state()}").`)
  const gguf = await js(`document.querySelector('#ext-ComfyUI-GGUF .ext-state')?.innerText ?? ''`)
  if (gguf !== 'Não instalada') throw new Error(`Comece com a GGUF não instalada (está "${gguf}"): a prova olha o aviso de que ela falta.`)
  await sleep(600)
  await shot('40-extensoes')

  // Instalar: aviso de código de terceiros, depois instala e religa o motor.
  await click('Instalar')
  await waitFor('aviso antes de instalar', `!!${row}.querySelector('.ext-confirm')`, 5)
  await shot('41-aviso-instalar')
  await js(`[...${row}.querySelectorAll('.ext-confirm .btn')].find(b => b.innerText === 'Instalar mesmo assim').click()`)
  const steps = await waitState('Ligada', 900)
  console.log('instalar KJNodes: etapas', steps.join(' → '), '| nós do motor', baseNodes, '->', await nodeCount())
  if (!(await hasNode())) throw new Error('O nó StringConstant da KJNodes não apareceu no motor.')
  await shot('42-extensao-ligada')

  // Um nó da extensão executa de verdade.
  const run = await js(`window.api.runFlow({ 1: { class_type: 'StringConstant', inputs: { string: 'olá Frames' } }, 2: { class_type: 'PreviewAny', inputs: { source: ['1', 0] } } }, { run: 'ext' + Date.now() })`)
  console.log('nó da KJNodes executado:', run.ok ? `ok em ${run.seconds}s` : run.message)
  if (!run.ok) throw new Error('O nó da KJNodes não executou.')
  const pinsAfter = protectedPins(await freeze())
  console.log('PyTorch e família depois de instalar:', pinsAfter === pinsBefore ? 'iguais' : 'MUDARAM')
  if (pinsAfter !== pinsBefore) throw new Error('A instalação mexeu no PyTorch ou nos pacotes protegidos.')

  // Editor: fluxo com nó do GGUF (não instalado) pede a extensão e leva à tela com o aviso.
  await js('document.querySelectorAll(".top .tabs button")[2].click()')
  await waitFor('editor', '!!document.querySelector(".react-flow__node")', 120)
  await js(`(() => {
    const dt = new DataTransfer()
    dt.items.add(new File([JSON.stringify({ 1: { class_type: 'UnetLoaderGGUF', inputs: { unet_name: 'flux1-dev-Q4_K_S.gguf' } } })], 'gguf.json', { type: 'application/json' }))
    document.querySelector('.flow').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
  })()`)
  await waitFor('aviso de extensão faltando', '!!document.querySelector(".flow-need")', 10)
  console.log('editor:', await js('document.querySelector(".flow-need").innerText.replace(/\\n/g, " ")'))
  await shot('43-fluxo-precisa-extensao')
  await js('document.querySelector(".flow-need .btn").click()')
  await waitFor('aviso de instalar o GGUF', "!!document.getElementById('ext-ComfyUI-GGUF')?.querySelector('.ext-confirm')", 10)
  await sleep(500)
  await shot('44-instalar-gguf')
  await js("[...document.getElementById('ext-ComfyUI-GGUF').querySelectorAll('.ext-confirm .btn')].find(b => b.innerText === 'Cancelar').click()")

  // Desligar e ligar.
  await click('Desligar')
  await waitState('Desligada', 300)
  const offHas = await hasNode()
  await click('Ligar')
  await waitState('Ligada', 300)
  console.log('desligada: nó no motor?', offHas ? 'sim' : 'não', '| ligada de novo:', (await hasNode()) ? 'sim' : 'não')
  if (offHas || !(await hasNode())) throw new Error('Desligar/ligar não mudou o que o motor carrega.')

  // Remover: pasta some e as bibliotecas voltam exatamente à foto de antes das extensões.
  await click('Remover')
  await waitFor('aviso antes de remover', `!!${row}.querySelector('.ext-confirm')`, 5)
  await js(`[...${row}.querySelectorAll('.ext-confirm .btn')].find(b => b.innerText === 'Remover').click()`)
  await waitState('Não instalada', 900)
  const base = readFileSync(path.join(extensions, 'base.txt'), 'utf8') // a foto é do Python do motor ativo (cada motor tem a sua pasta)
  const now = await freeze()
  console.log('removida: pasta', existsSync(path.join(data, 'custom_nodes', ID)) ? 'AINDA EXISTE' : 'apagada', '| bibliotecas', now === base ? 'iguais à foto de antes' : 'DIFERENTES', '| nós do motor', await nodeCount())
  if (now !== base || existsSync(path.join(data, 'custom_nodes', ID))) throw new Error('Remover não deixou o motor como antes.')
  await shot('45-extensao-removida')
  console.log('verify-ext: ok')
} catch (err) {
  console.error('verify-ext: FALHOU -', err.message)
  process.exitCode = 1
} finally {
  app?.close()
}

// Prova do motor que dorme no app real: espera curta, processo fechado, memória devolvida e volta sozinho ao gerar.
// Uso: npm run verify:sleep
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { readExtensions } from '../src/engine/extensions.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { launch, sleep } from './cdp.mjs'

process.env.FRAMES_TEST_IDLE_MS = '8000' // no app de verdade são 10 minutos
mkdirSync('.verify', { recursive: true })

/** Memória (MB) dos processos do motor do Frames; 0 com ele fechado. */
const engineMb = () => {
  // O Python do .venv abre o Python de verdade como filho: conta os dois pela linha de comando do motor.
  const out = execFileSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -like '*main.py*--base-directory*' } | Measure-Object WorkingSetSize -Sum).Sum`], { encoding: 'utf8' })
  return Math.round((Number(out.trim()) || 0) / 2 ** 20)
}

// Estado das extensões: guardado para voltar ao que era, mesmo se a prova falhar.
const extFile = path.join(enginePaths(framesHome()).data, 'frames-extensions.json')
const extBefore = existsSync(extFile) ? readFileSync(extFile) : null

let app
try {
  app = await launch()
  const { js, shot, waitFor } = app
  const state = 'document.querySelector(".foot .ready")?.dataset.engine'
  const generate = async prompt => {
    const before = await js('document.querySelector(".result img")?.src ?? ""')
    await js(`(() => {
      const t = document.querySelector('.composer textarea')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(prompt)})
      t.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await sleep(200)
    await js('document.querySelector(".btn.primary").click()')
    return `!!document.querySelector(".result img") && document.querySelector(".result img").src !== ${JSON.stringify(before)}`
  }

  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
  // Geração mais longa que a espera: o motor não pode dormir no meio dela.
  const t0 = Date.now()
  await waitFor('primeira imagem (motor não dormiu no meio)', await generate('a small wooden boat on a calm lake at dawn, take one'), 300)
  const first = Date.now() - t0
  const awake = engineMb()
  console.log(`primeira imagem: ${(first / 1000).toFixed(1)} s | motor: ${awake} MB`)
  if (!awake) throw new Error('A medição de memória não achou o processo do motor ligado.')

  await waitFor('motor dormindo', `${state} === "asleep"`, 60)
  await sleep(1500)
  const asleep = engineMb()
  console.log('rodapé:', await js('document.querySelector(".foot").innerText.replace(/\\n/g, " | ")'), '| motor:', asleep, 'MB')
  await shot('49-motor-dormindo')
  if (asleep) throw new Error('O motor diz que dorme, mas o processo segue ligado.')
  // O rodapé pergunta o estado a cada 3 s: não pode acordar o motor.
  await sleep(7000)
  if ((await js(state)) !== 'asleep' || engineMb()) throw new Error('O motor acordou sem ninguém pedir.')

  const t1 = Date.now()
  const done = await generate('a small wooden boat on a calm lake at dawn, take two')
  await waitFor('tela avisa que está acordando', '/Acordando o motor/.test(document.querySelector(".running .loading")?.innerText ?? "")', 10)
  await shot('50-motor-acordando')
  await waitFor('imagem depois de acordar', `${done} || !!document.querySelector(".error")`, 300)
  if (await js('!!document.querySelector(".error")')) throw new Error(`Gerar com o motor dormindo falhou: ${await js('document.querySelector(".error").innerText')}`)
  await waitFor('rodapé de volta ao normal', `${state} === "on"`, 10)
  console.log(`imagem com o motor dormindo: ${((Date.now() - t1) / 1000).toFixed(1)} s | motor: ${engineMb()} MB`)

  // Cancelar enquanto o motor acorda responde na hora, e nada é gerado depois.
  await waitFor('motor dormindo de novo', `${state} === "asleep"`, 60)
  // Os últimos textos, não a contagem: o histórico para em 500 itens e, cheio, o número não muda.
  const history = async () => js('window.api.history().then(h => h.slice(0, 2).map(e => e.prompt.split(", ").pop()).join(" < "))')
  const had = await history()
  await waitFor('motor segue dormindo', `${state} === "asleep"`, 10) // ler o histórico não acorda o motor
  await generate('a small wooden boat on a calm lake at dawn, take three')
  await waitFor('tela de acordando', '/Acordando o motor/.test(document.querySelector(".running .loading")?.innerText ?? "")', 10)
  await js('[...document.querySelectorAll(".composer .btn")].find(b => b.innerText.includes("Cancelar")).click()')
  await waitFor('cancelado na hora', '/Cancelado/.test(document.querySelector(".error.neutral")?.innerText ?? "")', 3)
  await waitFor('motor terminou de acordar', `${state} === "on"`, 60)
  for (let i = 0; i < 8; i++) {
    const { queue } = await js('window.api.status()')
    if (queue) throw new Error('A geração cancelada chegou ao motor.')
    await sleep(500)
  }
  if ((await history()) !== had) throw new Error('A geração cancelada rodou mesmo assim.')
  console.log('cancelar com o motor acordando: na hora, sem gerar nada')
  // Motor que cai no meio, com outro pedido na fila: os dois avisam, e o próximo Gerar liga o motor de novo sozinho.
  await waitFor('imagem antes da queda', await generate('a small wooden boat on a calm lake at dawn, take four'), 300)
  await generate('a small wooden boat on a calm lake at dawn, take five')
  await generate('a small wooden boat on a calm lake at dawn, take six')
  await waitFor('geração andando', '/\\d/.test(document.querySelector(".count")?.innerText ?? "")', 60)
  execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -like '*main.py*--base-directory*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`])
  await waitFor('aviso da queda e fila vazia', '/motor/.test(document.querySelector(".error")?.innerText ?? "") && document.querySelector(".reading b").innerText === "0"', 60)
  console.log('motor caiu:', await js('document.querySelector(".error").innerText'))
  await waitFor('imagem depois da queda', `(${await generate('a small wooden boat on a calm lake at dawn, take seven')}) || !!document.querySelector(".error")`, 300)
  if (await js('!!document.querySelector(".error")')) throw new Error(`Depois de o motor cair, gerar falhou: ${await js('document.querySelector(".error").innerText')}`)
  if ((await history()) !== 'take seven < take four') throw new Error(`Depois da queda deveria entrar só a imagem nova no histórico: ${await history()}`)
  console.log('depois da queda: o motor ligou sozinho e a imagem saiu')

  // Extensão que não liga quando o motor acorda: aviso na hora, sem abrir a página Extensões.
  await waitFor('motor dormindo pela terceira vez', `${state} === "asleep"`, 60)
  const ext = readExtensions(framesHome())
  const id = ['ComfyUI-GGUF', 'ComfyUI-KJNodes', 'ComfyUI-VideoHelperSuite'].find(x => !ext.installed[x])
  if (!id) throw new Error('Todas as extensões de teste estão instaladas: sem uma livre para a prova.')
  // "Ligada" sem o código na pasta: o Frames recusa e o motor liga sem ela.
  writeFileSync(extFile, JSON.stringify({ ...ext, installed: { ...ext.installed, [id]: { enabled: true } } }))
  const notice = '[...document.querySelectorAll(".foot button")].find(b => b.innerText.includes("sem uma extensão"))'
  if (await js(`!!${notice}`)) throw new Error('O aviso de extensão apareceu antes da hora.')
  await js('window.api.boot().then(() => true)')
  await waitFor('aviso de extensão no rodapé', `!!${notice}`, 10)
  await shot('51-extensao-desligada-ao-acordar')
  await js(`${notice}.click()`)
  await waitFor('página Extensões com o motivo', '/diferente da versão revisada/.test(document.querySelector(".page")?.innerText ?? "")', 10)
  console.log('extensão que não liga ao acordar: aviso no rodapé leva ao motivo')

  console.log('verify:sleep: ok')
} catch (err) {
  console.error('verify:sleep: FALHOU -', err.message)
  process.exitCode = 1
} finally {
  app?.close()
  if (extBefore) writeFileSync(extFile, extBefore)
  else rmSync(extFile, { force: true })
}

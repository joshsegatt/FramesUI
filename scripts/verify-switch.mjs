// Prova da troca de motor (docs/frames-engine.md, fase 5) no app de verdade, numa pasta de dados à parte montada como a
// de quem tem uma versão de antes da troca: o ComfyUI instalado (um atalho para o deste PC), um histórico, os ajustes e
// os modelos (atalho). Sem a chave FRAMES_ENGINE:
//   1. o app abre no ComfyUI de reserva, gera, e instala o Frames Engine ao lado sem parar (gera de novo no meio);
//   2. a abertura seguinte liga no Frames Engine, com o histórico, os ajustes e os modelos de antes;
//   3. Frames Engine que não liga: o app reabre sozinho no ComfyUI e marca a versão; reabrir não tenta de novo nem
//      reinstala; tirada a marca, volta ao Frames Engine.
// Os atalhos são desfeitos antes de apagar a pasta (o ComfyUI, os modelos e o cache do uv de verdade ficam).
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { comfyUsable, ENGINES, enginePaths, framesHome } from '../src/engine/install.mjs'
import { connect, launch, PORT, sleep } from './cdp.mjs'

const real = framesHome()
const home = `${real}-switch`
const data = path.join(home, 'data')
const logFile = path.join(data, 'logs', 'frames.log')
const FRAMES = `frames-${ENGINES.frames.tag}`
const COMFY = ENGINES.comfy.tag
const framesDir = enginePaths(home, 'frames').engine
const switchFile = `${framesDir}.switch-failed`
// Atalhos para o que é de verdade: nunca apagar através deles.
const links = [path.join(home, 'engine'), path.join(data, 'models'), path.join(home, 'cache')]

const unlinkAll = () => {
  for (const link of links) {
    let st
    try {
      st = lstatSync(link)
    } catch {
      continue
    }
    if (!st.isSymbolicLink()) throw new Error(`${link} deveria ser um atalho; a pasta à parte fica para conferir à mão.`)
    unlinkSync(link)
  }
}
const clean = () => {
  if (!existsSync(home)) return
  unlinkAll()
  for (const link of links) if (existsSync(link)) throw new Error(`O atalho ${link} não saiu; a pasta à parte fica.`)
  rmSync(home, { recursive: true, force: true })
}
/** Electron desta prova (o perfil dela), inclusive o que o app abriu sozinho ao reabrir. */
const killApps = () =>
  execFileSync('powershell', [
    '-NoProfile',
    '-Command',
    `Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.CommandLine -like '*${path.resolve('.verify', 'perfil').replace(/'/g, "''")}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
  ])
const logText = () => (existsSync(logFile) ? readFileSync(logFile, 'utf8') : '')
/** O que o app escreveu no log desde a marca (o tamanho do log antes de abrir). */
const logSince = mark => logText().slice(mark)
const openedOn = text => [...text.matchAll(/FramesUI \S+ opened \(engine (\S+)\)/g)].map(m => m[1])
const page = async () => {
  try {
    return (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(t => t.type === 'page' && t.url.endsWith('index.html'))
  } catch {
    return null
  }
}

/** Fecha o app pela janela (o motor desliga como numa saída normal) e espera a porta de depuração sumir. */
async function closeApp(session) {
  current = undefined // sessão fechada não serve para o print da falha (ele nunca responderia)
  await session.js('window.close()').catch(() => {})
  for (let i = 0; i < 60 && (await page()); i++) await sleep(500)
  if (await page()) throw new Error('O app não fechou pela janela.')
  await sleep(2000) // o motor solta a placa
}

/** Abre o app, espera o motor e devolve a sessão com o motor em que ele abriu (do log). */
async function open(what) {
  const mark = logText().length
  const session = await launch()
  launched.push(session)
  await session.waitFor(`motor ligado (${what})`, '!!document.querySelector(".foot .ready")', 600)
  return { session, mark }
}

async function generate(session, prompt) {
  const { js, waitFor } = session
  const before = await js('document.querySelector(".result img")?.src ?? ""')
  await js(`(() => {
    const t = document.querySelector('.composer textarea')
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(prompt)})
    t.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await sleep(200)
  await js('document.querySelector(".btn.primary").click()')
  await waitFor(`imagem: ${prompt}`, `!!document.querySelector(".stage .error") || !!document.querySelector(".result img")?.complete && document.querySelector(".result img").src !== ${JSON.stringify(before)}`, 600)
  if (await js('!!document.querySelector(".stage .error")')) throw new Error(`Gerar falhou: ${await js('document.querySelector(".stage .error").innerText')}`)
  const [entry] = await js('window.api.history().then(h => h.slice(0, 1).map(e => ({ prompt: e.prompt, engine: e.engine, model: e.model, file: e.file })))')
  if (entry?.prompt !== prompt) throw new Error(`A imagem não entrou no Histórico: ${JSON.stringify(entry)}`)
  return entry
}

const files = async session => new Set(await session.js('window.api.history().then(h => h.map(e => e.file))'))

if (!comfyUsable(real)) throw new Error(`A prova precisa de um ComfyUI completo em ${enginePaths(real, 'comfy').engine}.`)
const realModels = path.join(real, 'data', 'models')
const realCache = path.join(real, 'cache')
mkdirSync(realCache, { recursive: true })
clean()
delete process.env.FRAMES_ENGINE // a escolha automática é o que se prova
process.env.FRAMES_HOME = home
mkdirSync(path.join(data, 'output'), { recursive: true })
mkdirSync(path.join(data, 'logs'), { recursive: true })
symlinkSync(enginePaths(real, 'comfy').engine, links[0], 'junction')
symlinkSync(realModels, links[1], 'junction')
symlinkSync(realCache, links[2], 'junction') // o cache do uv: o Frames Engine instala sem baixar o PyTorch de novo

// O que a pessoa tinha: os ajustes deste PC e as últimas imagens do Histórico, com os arquivos.
const settingsFile = path.join(data, 'frames-settings.json')
copyFileSync(path.join(real, 'data', 'frames-settings.json'), settingsFile)
const settingsBefore = JSON.parse(readFileSync(settingsFile, 'utf8'))
const realOutput = path.join(real, 'data', 'output')
const seeded = JSON.parse(readFileSync(path.join(real, 'data', 'frames-history.json'), 'utf8'))
  .filter(e => e.kind !== 'video' && !e.tool && e.file && existsSync(path.join(realOutput, e.file)))
  .slice(0, 5)
if (seeded.length < 3) throw new Error('A prova precisa de 3 imagens no Histórico deste PC.')
for (const e of seeded) copyFileSync(path.join(realOutput, e.file), path.join(data, 'output', e.file))
writeFileSync(path.join(data, 'frames-history.json'), JSON.stringify(seeded))
mkdirSync('.verify', { recursive: true })

let current
/** Cada abertura pela prova: no fim, close() solta o processo que segura o PC acordado (sem isso a prova não termina). */
const launched = []
try {
  // 1. Abre no ComfyUI de reserva e instala o Frames Engine ao lado.
  const t0 = Date.now()
  let { session, mark } = await open('ComfyUI de reserva')
  current = session
  const opened = openedOn(logSince(mark))
  if (opened.at(-1) !== COMFY) throw new Error(`Deveria abrir no ComfyUI de reserva (${COMFY}), abriu em ${opened.at(-1)}.`)
  const comfyEntry = await generate(session, 'a red kite over green hills, before the switch')
  if (comfyEntry.engine !== COMFY) throw new Error(`A imagem no ComfyUI de reserva deveria guardar ${COMFY}: ${comfyEntry.engine}`)
  console.log(`1. abriu no ComfyUI de reserva e gerou (${comfyEntry.model})`)
  for (let i = 0; !/Installing Frames Engine next to/.test(logSince(mark)); i++) {
    if (i > 60) throw new Error('O app no ComfyUI de reserva não começou a instalar o Frames Engine ao lado.')
    await sleep(1000)
  }
  if (await session.js('/(Instalando|Atualizando) o motor/.test(document.body.innerText)')) throw new Error('A instalação ao lado mostrou a tela de instalação.')
  const during = await generate(session, 'a blue kite over green hills, while the new engine installs')
  console.log(`   gerou com o Frames Engine instalando ao lado (${during.engine})`)
  for (;;) {
    const text = logSince(mark)
    if (text.includes(`Frames Engine ${ENGINES.frames.tag} ready`)) break
    const failed = /Frames Engine was not installed: .*/.exec(text)
    if (failed) throw new Error(failed[0])
    if (Date.now() - t0 > 30 * 60_000) throw new Error('O Frames Engine não terminou de instalar ao lado em 30 minutos.')
    await sleep(5000)
  }
  const marker = path.join(framesDir, '.frames-installed')
  if (!existsSync(marker) || readFileSync(marker, 'utf8') !== ENGINES.frames.tag) throw new Error('O Frames Engine ao lado ficou sem o marcador da versão.')
  console.log(`   Frames Engine ${ENGINES.frames.tag} instalado ao lado, ${Math.round((Date.now() - t0) / 1000)} s depois de abrir o app`)
  if (openedOn(logSince(mark)).length !== 1) throw new Error('O app trocou de motor no meio da abertura.')
  const had = await files(session)
  await closeApp(session)

  // 2. A abertura seguinte liga no Frames Engine, com tudo o que havia.
  ;({ session, mark } = await open('Frames Engine'))
  current = session
  if (openedOn(logSince(mark)).at(-1) !== FRAMES) throw new Error(`Deveria abrir no Frames Engine (${FRAMES}): ${openedOn(logSince(mark)).at(-1)}`)
  const now = await files(session)
  for (const file of had) if (!now.has(file)) throw new Error(`O Histórico perdeu ${file} na troca.`)
  for (const e of seeded) if (!now.has(e.file)) throw new Error(`O Histórico de antes perdeu ${e.file}.`)
  const framesEntry = await generate(session, 'a yellow kite over green hills, after the switch')
  if (framesEntry.engine !== FRAMES) throw new Error(`A imagem no Frames Engine deveria guardar ${FRAMES}: ${framesEntry.engine}`)
  if (framesEntry.model !== comfyEntry.model) throw new Error(`Os modelos de antes deveriam servir: ${comfyEntry.model} antes, ${framesEntry.model} depois.`)
  const settingsAfter = JSON.parse(readFileSync(settingsFile, 'utf8'))
  for (const [key, value] of Object.entries(settingsBefore))
    if (JSON.stringify(settingsAfter[key]) !== JSON.stringify(value)) throw new Error(`O ajuste ${key} mudou na troca: ${JSON.stringify(value)} -> ${JSON.stringify(settingsAfter[key])}`)
  if (/Installing Frames Engine next to/.test(logSince(mark))) throw new Error('No Frames Engine o app não instala nada ao lado.')
  console.log(`2. abriu no Frames Engine: ${had.size} imagens de antes no Histórico, os ${Object.keys(settingsBefore).length} ajustes iguais, gerou com o mesmo modelo`)
  await session.shot('106-troca-frames-engine')
  await closeApp(session)

  // 3. Frames Engine que não liga: volta sozinho ao ComfyUI e marca a versão.
  const main = path.join(framesDir, 'main.py')
  renameSync(main, `${main}.off`)
  mark = logText().length
  // O app reabre sozinho (outro processo): a prova pode nem chegar a conectar no primeiro; a janela que conta é a do ComfyUI.
  const first = await launch().catch(() => null)
  if (first) launched.push(first)
  current = first ?? undefined
  let attached
  for (let i = 0; i < 240 && !attached; i++) {
    await sleep(1000)
    if (!openedOn(logSince(mark)).includes(COMFY)) continue
    const target = await page()
    if (target) attached = await connect(target).catch(() => null)
  }
  if (!attached) throw new Error(`O app não reabriu no ComfyUI depois de o Frames Engine não ligar. Log: ${logSince(mark).slice(-800)}`)
  first?.close() // o primeiro já saiu sozinho; isto só solta o "não dormir" dele
  current = attached
  await attached.waitFor('motor ligado (ComfyUI depois da falha)', '!!document.querySelector(".foot .ready")', 600)
  const failText = logSince(mark)
  if (!/did not start on this computer; opening again on the previous engine/.test(failText)) throw new Error('O log não diz por que o app reabriu.')
  if (openedOn(failText).join(' > ') !== `${FRAMES} > ${COMFY}`) throw new Error(`Deveria tentar o Frames Engine uma vez e reabrir no ComfyUI: ${openedOn(failText).join(' > ')}`)
  if (!existsSync(switchFile) || readFileSync(switchFile, 'utf8') !== ENGINES.frames.tag) throw new Error('A versão que não ligou não ficou marcada.')
  if (/Installing Frames Engine next to/.test(failText)) throw new Error('Depois da falha o app não reinstala o Frames Engine ao lado.')
  await generate(attached, 'a green kite over green hills, back on the previous engine')
  console.log(`3. Frames Engine sem ligar: reabriu sozinho no ComfyUI (${openedOn(failText).join(' > ')}), versão marcada, gerou`)
  await closeApp(attached)
  killApps()

  renameSync(`${main}.off`, main)
  ;({ session, mark } = await open('ComfyUI com a versão marcada'))
  current = session
  if (openedOn(logSince(mark)).join() !== COMFY) throw new Error(`Com a versão marcada, abre direto no ComfyUI: ${openedOn(logSince(mark)).join(' > ')}`)
  await sleep(5000)
  if (/Installing Frames Engine next to/.test(logSince(mark))) throw new Error('Com a versão marcada o app não reinstala ao lado.')
  console.log('   reabrir com a versão marcada: direto no ComfyUI, sem tentar nem reinstalar')
  await closeApp(session)

  rmSync(switchFile)
  ;({ session, mark } = await open('Frames Engine de novo'))
  current = session
  if (openedOn(logSince(mark)).at(-1) !== FRAMES) throw new Error(`Sem a marca, volta ao Frames Engine: ${openedOn(logSince(mark)).at(-1)}`)
  console.log('   sem a marca: de volta ao Frames Engine')
  await closeApp(session)
  current = undefined
  console.log('verify:switch: ok')
} catch (err) {
  console.error(err.message)
  process.exitCode = 1
  // A janela pode já ter fechado: o print tem prazo, para a limpeza sempre rodar.
  await Promise.race([current?.shot?.('falha-troca').catch(() => {}), sleep(15_000)])
} finally {
  for (const s of launched) s.close()
  killApps()
  await sleep(3000)
  clean()
  process.exit() // conexões de depuração das janelas que fecharam não seguram a prova
}

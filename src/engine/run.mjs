// @ts-check
// Liga o motor como processo filho, só em 127.0.0.1, e espera ele responder.
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { enginePaths, framesHome } from './install.mjs'
import { otherModelFiles } from './othermodels.mjs'
import { tr } from '../i18n.mjs'

/** @returns {Promise<number>} */
const freePort = () =>
  new Promise((resolve, reject) => {
    const srv = net.createServer().once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = /** @type {net.AddressInfo} */ (srv.address())
      srv.close(() => resolve(port))
    })
  })

/** @typedef {'auto' | 'economy' | 'max'} MemorySetting */

/**
 * Modo de memória que vale para esta placa. Automático: placa de até 8 GB vai para Economia.
 * Antes de o motor ligar pela primeira vez a memória da placa não é conhecida (vramGb 0): começa em Máxima qualidade.
 * @param {MemorySetting} setting @param {number} vramGb
 * @returns {'economy' | 'max'}
 */
export const memoryMode = (setting, vramGb) => (setting === 'auto' ? (vramGb > 0 && vramGb <= 8 ? 'economy' : 'max') : setting)

/** Folga da AMD em GB: 2 nas placas de até 8 GB, metade nas maiores, até 8. @param {number} vramGb */
export const amdHeadroom = vramGb => (vramGb <= 8 ? 2 : Math.min(8, vramGb / 2))

/**
 * Opções do motor por modo. Economia: pesos em fp8 (metade da memória, perda pequena de detalhe) e modo de pouca VRAM
 * (só age onde a memória dinâmica do motor não funciona). O motor já tira da placa o que não cabe nos dois modos.
 * Placa AMD: no Windows o motor não vê a memória que os outros programas usam, enche a placa e ela transborda para a
 * memória do PC, muito mais lenta. Metade da placa fica de folga, até 8 GB (medido: imagem de 24-43 s cai para 8,5 s na
 * RX 9070 de 16 GB), menos nas de até 8 GB, que ficam com 2 GB: medido na RX 9070 simulada em 8 GB (2026-12-16), imagem e edição
 * em 33 s e 12 s com 2 GB contra 39 s e 14 s com metade da placa (4 GB). Na de 12 GB, metade (6 GB) segue a melhor: 33 e 12 s
 * contra 42 e 20 s com 2 GB. Na NVIDIA o motor já conta os outros programas.
 * headroom: a folga da AMD em GB, quando a prova escolhe outra (FRAMES_HEADROOM_GB); reserve: GB que o motor deixa de usar, para
 * a prova simular uma placa menor (FRAMES_VRAM_GB).
 * @param {'economy' | 'max'} mode @param {string} [gpu] @param {number} [vramGb] @param {{ headroom?: number, reserve?: number }} [test]
 */
export const memoryArgs = (mode, gpu = '', vramGb = 0, test = {}) => [
  ...(mode === 'economy' ? ['--fp8_e4m3fn-unet', '--fp8_e4m3fn-text-enc', '--lowvram'] : []),
  ...(/amd|radeon/i.test(gpu) && vramGb > 0 ? ['--vram-headroom', String(test.headroom ?? amdHeadroom(vramGb))] : []),
  ...(test.reserve && test.reserve > 0 ? ['--reserve-vram', String(test.reserve)] : []),
]

/**
 * Placa simulada nas provas (FRAMES_VRAM_GB): o app trata a placa como tendo essa memória e o motor reserva o resto. Só abaixo da
 * memória real; sem a variável, a placa de verdade.
 * @param {number} realGb @param {string | undefined} env @returns {{ vramGb: number, reserve: number }}
 */
export function simulatedCard(realGb, env) {
  const want = Number(env)
  return want > 0 && realGb > want ? { vramGb: want, reserve: realGb - want } : { vramGb: realGb, reserve: 0 }
}

/**
 * As pastas de bibliotecas do Python do motor: `Lib/site-packages` no Windows, `lib/python3.x/site-packages` no Linux.
 * Vazia enquanto o motor não foi instalado (no Linux, a versão no caminho só existe depois). @param {string} engine @param {NodeJS.Platform} [platform]
 */
export function sitePackages(engine, platform = process.platform) {
  const lib = path.join(engine, '.venv', platform === 'win32' ? 'Lib' : 'lib')
  const dirs = platform === 'win32' ? [lib] : (existsSync(lib) ? readdirSync(lib) : []).filter(d => d.startsWith('python')).map(d => path.join(lib, d))
  return dirs.map(d => path.join(d, 'site-packages')).filter(d => existsSync(d))
}

/**
 * O PyTorch instalado é o do processador (sem CUDA, ROCm nem XPU)? Lido do torch/version.py da pasta do motor: sem placa
 * compatível ("Instalar mesmo assim"), o motor precisa do --cpu, ou para ao ligar procurando a placa.
 * @param {string} engine
 */
export function cpuTorch(engine) {
  const file = sitePackages(engine).map(d => path.join(d, 'torch', 'version.py')).find(f => existsSync(f))
  if (!file) return false
  return torchIsCpu(readFileSync(file, 'utf8'))
}
/** @param {string} text o torch/version.py */
export const torchIsCpu = text => ['cuda', 'hip', 'xpu'].every(k => new RegExp(`^${k}(: [^=]+)? = None`, 'm').test(text))

/**
 * @param {{ home?: string, log?: (line: string) => void, extraArgs?: string[] }} [opts]
 * @returns {Promise<{ url: string, stop: () => Promise<void>, gone: Promise<void> }>} gone: o processo fechou (por pedido ou sozinho)
 */
export async function startEngine({ home = framesHome(), log = console.log, extraArgs = [] } = {}) {
  const { engine, python, data } = enginePaths(home)
  mkdirSync(data, { recursive: true })
  // As imagens de exemplo do motor (example.png) ficam na pasta dele; a pasta de entrada usada é a de dados.
  const input = path.join(data, 'input')
  mkdirSync(input, { recursive: true })
  const bundled = path.join(engine, 'input')
  for (const f of existsSync(bundled) ? readdirSync(bundled) : []) {
    if (/\.(png|jpe?g|webp)$/i.test(f) && !existsSync(path.join(input, f))) copyFileSync(path.join(bundled, f), path.join(input, f))
  }
  const port = await freePort()
  const url = `http://127.0.0.1:${port}`
  const args = ['main.py', '--port', String(port), '--base-directory', data, '--disable-auto-launch', '--preview-method', 'auto']
  // Modelos de outros programas: o que a pessoa escreveu à mão e o que ela escolheu na página Modelos.
  const extra = otherModelFiles(home).filter(f => existsSync(f))
  if (extra.length) args.push('--extra-model-paths-config', ...extra)
  // Pedido igual ao de antes: grava o arquivo de novo, em vez de devolver o nome de um que a pessoa pode ter apagado. O motor de reserva
  // de uma versão antiga não conhece a opção, e com ela não ligaria.
  const rerun = '--force-output-rerun'
  const options = path.join(engine, 'comfy', 'cli_args.py')
  if (existsSync(options) && readFileSync(options, 'utf8').includes(rerun)) args.push(rerun)
  args.push(...extraArgs)
  if (cpuTorch(engine) && !args.includes('--cpu')) args.push('--cpu')

  // Placa AMD: sem a biblioteca de convoluções dela (MIOpen), que o motor desliga por padrão, montar um vídeo do LTX pede uns
  // 26 GB, derruba o motor e trava o driver da placa; com ela, 6 a 12 GB. Custa uns 8 s na primeira geração depois de ligar.
  // Nível 3: só erros; os avisos dela são dezenas por imagem e tirariam os erros de verdade do diagnóstico.
  // A saída é lida em UTF-8 aqui embaixo: no alfabeto do Windows, um nó que imprime uma letra de fora dele (日) derruba a geração.
  const env = { COMFYUI_ENABLE_MIOPEN: '1', MIOPEN_LOG_LEVEL: '3', ...process.env, PYTHONIOENCODING: 'utf-8' }
  const child = spawn(python, args, { cwd: engine, windowsHide: true, env })
  let exited = false
  /** O Python que não abriu (sumiu, bloqueado): o processo nunca existiu, e só este aviso vem. @type {Error | undefined} */
  let unopened
  let tail = ''
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8').on('data', chunk => {
      tail = (tail + chunk).slice(-2000)
      for (const line of String(chunk).split(/[\r\n]+/)) if (line.trim()) log(line)
    })
  }
  // Fechar o Frames fecha o motor; o aviso sai quando o motor fecha antes (troca de modo), para não acumular.
  const onAppExit = () => void (exited || child.kill())
  process.once('exit', onAppExit)
  /** @type {Promise<void>} */
  const gone = new Promise(resolve => {
    const end = () => {
      exited = true
      process.off('exit', onAppExit)
      resolve()
    }
    child.on('exit', end)
    child.on('error', err => {
      if (child.pid !== undefined) return log(`Engine process: ${err.message}`)
      unopened = err
      end()
    })
  })
  // Espera o processo sair: só então a memória da placa fica livre para um motor novo.
  /** @returns {Promise<void>} */
  const stop = () =>
    new Promise(resolve => {
      if (exited) return resolve()
      child.once('exit', () => resolve())
      child.kill()
    })

  // Primeira subida importa o PyTorch e pode levar minutos em disco frio.
  const deadline = Date.now() + 5 * 60_000
  while (Date.now() < deadline) {
    if (unopened) throw new Error(tr('The engine closed while starting:\n{0}', unopened.message))
    // exited: o processo fechou sozinho (diferente de demorar); o modo seguro das extensões só age neste caso.
    if (exited) throw Object.assign(new Error(tr('The engine closed while starting:\n{0}', tail)), { exited: true })
    try {
      if ((await fetch(`${url}/system_stats`)).ok) return { url, stop, gone }
    } catch { /* ainda subindo */ }
    await new Promise(r => setTimeout(r, 500))
  }
  await stop()
  throw new Error(tr('The engine did not respond within 5 minutes:\n{0}', tail))
}

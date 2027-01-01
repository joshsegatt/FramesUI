// @ts-check
// Instala o motor numa pasta de dados do Frames: o Frames Engine (o padrão desde a fase 5) ou o ComfyUI (GPL-3), de reserva.
// Roda pelo app (import) ou pelo terminal: `npm run engine:install`.
import { execFile, execFileSync, spawn } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statfsSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { num, tr } from '../i18n.mjs'
import { fetchFile } from './download.mjs'
import { gitPart, NET, openSize, overall, uvReader, zipIndex } from './installpace.mjs'
import { halted, paceText, speedometer } from './speed.mjs'

/**
 * As duas fontes do motor (docs/frames-engine.md). frames: o Frames Engine, o fork que acompanha o ComfyUI, em
 * engine-frames, o padrão desde a fase 5. comfy: o ComfyUI intacto, em engine, de reserva para quem veio de uma versão de
 * antes da troca (engineKind diz quando ele ainda é usado).
 * Cada um tem a sua pasta, o seu Python e a sua versão (lida do arquivo de versão dele: o Frames Engine também traz o
 * comfyui_version.py, da base). Sem git no PC, o mesmo código vem como zip da versão fixada.
 * commit: o código exato da tag. Uma tag pode ser movida no GitHub; o commit não: é ele que diz o que se instala. Mudou a tag, muda junto
 * (git ls-remote <repo> 'refs/tags/<tag>*'; numa tag anotada, o da linha com ^{}).
 * Os dados (modelos, histórico, ajustes, extensões baixadas) ficam em <home>/data, os mesmos para os dois.
 */
export const ENGINES = {
  comfy: {
    name: 'ComfyUI',
    tag: 'v0.48.0',
    commit: '96489a738aa2b10cf8505d63348543d5d9e0595a',
    repo: 'https://github.com/Comfy-Org/ComfyUI.git',
    dir: 'engine',
    versionFile: 'comfyui_version.py',
    extensions: 'extensions',
  },
  frames: {
    name: 'Frames Engine',
    tag: 'v1.2.0',
    commit: '13ee5c974e26974fe2fbbff36a98ed32522e73bd',
    repo: 'https://github.com/joshsegatt/frames-engine.git',
    dir: 'engine-frames',
    versionFile: 'frames_engine_version.py',
    extensions: 'extensions-frames',
  },
}
/** @typedef {keyof typeof ENGINES} EngineKind */

/**
 * Qual motor usar. A chave FRAMES_ENGINE ("frames" ou "comfy") manda, para as provas; outro valor para
 * tudo, em vez de cair num motor calado (uma prova "no Frames Engine" rodaria no motor errado). Sem a chave, quem
 * decide é o disco (autoEngine), uma vez por processo e pasta: o motor não pode mudar no meio, nem quando o Frames
 * Engine termina de instalar ao lado.
 * @param {NodeJS.ProcessEnv} [env] @param {string} [home] @returns {EngineKind}
 */
export function engineKind(env = process.env, home) {
  const value = env.FRAMES_ENGINE ?? ''
  if (value === 'comfy' || value === 'frames') return value
  if (value !== '') throw new Error(`FRAMES_ENGINE must be "frames" or "comfy", not "${value}".`)
  const where = home ?? (defaultHome ??= framesHome())
  let kind = chosen.get(where)
  if (!kind) chosen.set(where, (kind = autoEngine(where)))
  return kind
}
/** @type {Map<string, EngineKind>} */
const chosen = new Map()
/** @type {string | undefined} a pasta de dados deste processo, lida uma vez (framesHome olha o espaço de cada disco) */
let defaultHome

/** O motor veio da chave FRAMES_ENGINE (sem a troca automática nem a instalação ao lado). @param {NodeJS.ProcessEnv} [env] */
export const engineForced = (env = process.env) => (env.FRAMES_ENGINE ?? '') !== ''

/**
 * O motor sem a chave (fase 5): o Frames Engine quando ele está pronto aqui, ou quando não há ComfyUI que funcione (PC
 * novo: instala direto o Frames Engine). Com um ComfyUI instalado e o Frames Engine ainda não pronto (atualização de uma
 * versão de antes da troca) ou que não ligou neste PC (switchFailed), fica no ComfyUI, de reserva.
 * @param {string} home @returns {EngineKind}
 */
export function autoEngine(home) {
  return framesUsable(home) || !comfyUsable(home) ? 'frames' : 'comfy'
}

/**
 * O Frames Engine pode ligar: há um completo, em qualquer versão (uma anterior o boot atualiza, como sempre, com a volta
 * para ela se a nova não ligar), e esta versão não falhou na troca.
 * @param {string} home
 */
export const framesUsable = home => complete(home, 'frames') && !switchFailed(home)

/** Há um ComfyUI que liga, em qualquer versão: serve de reserva (o app não o atualiza nem conserta, então sem o Python ele não serve). @param {string} home */
export const comfyUsable = home => complete(home, 'comfy') && pythonThere(enginePaths(home, 'comfy').python)

/** O motor terminou de instalar numa versão (o marcador do fim da instalação bate com o código). @param {string} home @param {EngineKind} kind */
function complete(home, kind) {
  finishSwap(home, kind)
  return isWhole(home, kind)
}

/** @param {string} home @param {EngineKind} kind */
function isWhole(home, kind) {
  const { engine, marker } = enginePaths(home, kind)
  const version = engineVersion(engine, kind)
  return Boolean(version) && existsSync(marker) && readFileSync(marker, 'utf8') === version
}

/** Onde fica a versão do Frames Engine que não ligou na troca (à parte do failed-version das atualizações dele). @param {string} home */
const switchFile = home => `${enginePaths(home, 'frames').engine}.switch-failed`

/** Esta versão do Frames Engine já não ligou neste PC na troca: fica no ComfyUI até sair outra. @param {string} home */
export function switchFailed(home) {
  const file = switchFile(home)
  return existsSync(file) && readFileSync(file, 'utf8') === ENGINES.frames.tag
}

/**
 * O Frames Engine não ligou: voltar ao ComfyUI (marcar a versão e reabrir o app) só na troca, antes de ele ligar neste
 * processo. Depois de ligar uma vez ele funciona aqui, e uma falha ao religar (depois de dormir, cair ou trocar o modo de
 * memória) não pode reabrir o app no meio do uso nem prender o ComfyUI até a próxima versão.
 * @param {string} home @param {boolean} startedHere @param {NodeJS.ProcessEnv} [env]
 */
export const switchBack = (home, startedHere, env = process.env) => !startedHere && !engineForced(env) && engineKind(env, home) === 'frames' && comfyUsable(home)

/** Grava que esta versão do Frames Engine não ligou aqui (a próxima abertura volta ao ComfyUI). @param {string} home */
export function markSwitchFailed(home) {
  writeFileSync(switchFile(home), ENGINES.frames.tag)
}

/**
 * Falta instalar o Frames Engine ao lado (o app no ComfyUI de reserva faz isso sem parar nada): ele não está pronto nem
 * ficou numa versão anterior, e o disco tem NEED_GB livres (o motor e o Python ocupam até ~10 GB: num disco quase cheio
 * a instalação o zeraria e quebraria a geração e o histórico; o ComfyUI continua até haver espaço).
 * @param {string} home @param {number} [free] bytes livres no disco da pasta de dados
 */
export function needsAside(home, free = freeBytes(home)) {
  const plan = installPlan(home, 'frames')
  return plan !== 'ready' && plan !== 'held' && free >= NEED_GB * 2 ** 30
}

/**
 * Onde medir o espaço da pasta de dados: a raiz do disco no Windows (C:\, D:\); no Linux, a pasta mais perto dela que já
 * existe (a raiz / mentia com /home em outra partição).
 * @param {string} home @param {NodeJS.Platform} [platform]
 */
export function diskOf(home, platform = process.platform) {
  const full = path.resolve(home)
  if (platform === 'win32') return path.parse(full).root
  let dir = full
  while (!existsSync(dir) && path.dirname(dir) !== dir) dir = path.dirname(dir)
  return dir
}

/** Bytes livres no disco da pasta de dados; 0 se o disco não está lá. @param {string} home */
export function freeBytes(home) {
  try {
    const s = statfsSync(diskOf(home))
    return s.bavail * s.bsize
  } catch {
    return 0
  }
}

/** Versão fixada do ComfyUI, o motor de reserva. */
export const ENGINE_TAG = ENGINES.comfy.tag

/**
 * O que identifica o motor no histórico, no log e no diagnóstico: a versão pura no ComfyUI (como sempre foi) e
 * frames-<versão> no Frames Engine. A versão é a instalada quando o app a conhece (a pedida pode não ter ligado e o motor ter
 * voltado à de antes, ou o ComfyUI de reserva não ser atualizado); sem ela, a pedida.
 * @param {EngineKind} [kind] @param {string} [version]
 */
export const engineId = (kind = engineKind(), version = ENGINES[kind].tag) => (kind === 'comfy' ? version : `frames-${version}`)

/**
 * O motor no diagnóstico: o que está no disco e, quando não é a versão pedida, a pedida ao lado.
 * @param {EngineKind} kind @param {string | null} installed a de `engineVersion`
 */
export const engineLabel = (kind, installed) =>
  installed ? `${engineId(kind, installed)}${installed !== ENGINES[kind].tag ? ` (wanted ${ENGINES[kind].tag})` : ''}` : `${engineId(kind)} (not installed)`
// Sem uv no PC: o uv oficial, versão fixada (instala o Python e as bibliotecas do motor).
export const UV_VERSION = '0.11.7'
/**
 * O pacote do uv para o sistema: zip no Windows, .tar.gz (com uma pasta dentro) no Linux. O sha256 é o publicado ao lado dele
 * (<endereço>.sha256): mudou a versão, muda junto.
 * @param {NodeJS.Platform} [platform]
 */
export const uvPackage = (platform = process.platform) => {
  const [file, sha256] =
    platform === 'win32'
      ? ['uv-x86_64-pc-windows-msvc.zip', 'fe0c7815acf4fc45f8a5eff58ed3cf7ae2e15c3cf1dceadbd10c816ec1690cc1']
      : ['uv-x86_64-unknown-linux-gnu.tar.gz', '6681d691eb7f9c00ac6a3af54252f7ab29ae72f0c8f95bdc7f9d1401c23ea868']
  return { url: `https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/${file}`, sha256 }
}

// Tabela do docs/installation.md do ComfyUI (ROCm 10 no Windows).
/** @type {[RegExp, string][]} */
const AMD_TARGETS = [
  [/RX 9070|R9700/i, 'gfx1201'],
  [/RX 9060/i, 'gfx1200'],
  [/RX 7900/i, 'gfx1100'],
  [/RX 7700|RX 7800/i, 'gfx1101'],
  [/RX 7600/i, 'gfx1102'],
]

const NVIDIA = /nvidia|geforce|rtx|gtx/i
// Maxwell, Pascal e Volta (GTX 745 a 1080 Ti, GT 10xx, MX1xx a MX350, 8xxM e 9xxM de notebook, TITAN X a V, Quadro M/P/GV): o CUDA 13 deixou de rodar nelas. A GTX 16 é
// Turing e segue no novo. No Linux o lspci às vezes só diz o chip (GM, GP, GV).
const NVIDIA_OLD = /GTX (TITAN X|7[45]\d|9\d\d|10\d\d)|GeForce (GTX )?[89]\d\dM|GT 10\d\d|TITAN (X|V)|MX ?(1[1-5]0|2[35]0|3[1-5]0)|Quadro (M|P|GP|GV)\d|Tesla (M|P|V)\d|\bG[MPV]\d{3}/i
/**
 * O PyTorch da NVIDIA para estas placas e o driver mais antigo que ele aceita (notas do CUDA 13.0: 13.x pede 580, 12.x pede 525).
 * Com uma placa nova no PC, vale a nova: o cu126 não roda na RTX 50.
 * @param {string[]} gpuNames
 */
export const cudaFor = gpuNames => (gpuNames.filter(n => NVIDIA.test(n)).every(n => NVIDIA_OLD.test(n)) ? { index: 'cu126', driver: 525 } : { index: 'cu130', driver: 580 })

// Versões exatas, as mesmas em toda placa menos na AMD do Windows: sem elas, cada PC novo levaria a mais nova do dia, que ninguém testou.
const TORCH = ['torch==2.14.1', 'torchvision==0.29.1', 'torchaudio==2.11.0']
/**
 * Argumentos do `pip install` do PyTorch certo para a placa.
 * NVIDIA ganha quando há as duas (notebook com vídeo integrado AMD). AMD no Linux: o ROCm oficial do PyTorch (o caminho
 * principal da AMD no Linux, docs/installation.md do motor); no Windows, o ROCm 10 da AMD.
 * @param {string[]} gpuNames @param {NodeJS.Platform} [platform]
 */
export function torchArgs(gpuNames, platform = process.platform) {
  const names = gpuNames.join(' | ')
  if (NVIDIA.test(names)) {
    return [...TORCH, '--extra-index-url', `https://download.pytorch.org/whl/${cudaFor(gpuNames).index}`]
  }
  if (/amd|radeon/i.test(names) && platform !== 'win32') return [...TORCH, '--index-url', 'https://download.pytorch.org/whl/rocm7.2']
  if (/amd|radeon/i.test(names)) {
    const dev = `device-${AMD_TARGETS.find(([re]) => re.test(names))?.[1] ?? 'all'}`
    return [
      '--index-url', 'https://stable.repo.amd.com/rocm/whl-next/',
      `torch[${dev}]==2.13.0+rocm10.0.0`,
      `torchvision[${dev}]==0.28.0+rocm10.0.0`,
      'torchaudio==2.11.0.2+rocm10.0.0',
    ]
  }
  // Sem placa compatível: no Windows o PyTorch padrão já é o do processador; no Linux o padrão é o da NVIDIA (uns 3 GB a mais), que
  // nem liga sem o driver dela.
  return platform === 'win32' ? TORCH : [...TORCH, '--index-url', 'https://download.pytorch.org/whl/cpu']
}

// Espaço para instalar e gerar a primeira imagem: motor e Python (~10 GB) mais um modelo atual (~6 a 12 GB).
export const NEED_GB = 25

/**
 * O que impede ou atrapalha a primeira instalação, antes de baixar qualquer coisa.
 * disk: falta espaço (bloqueia). gpu: placa sem suporte (dá para seguir, mas roda no processador, muito devagar).
 * driver: o da NVIDIA é velho demais para o PyTorch da placa (o motor não liga; dá para seguir e atualizar depois).
 * @param {{ freeBytes: number, drive: string, gpus: string[], driver?: string }} pc driver: versão lida do nvidia-smi, vazia se não deu para ler
 * @returns {{ kind: 'disk' | 'gpu' | 'driver', text: string }[]}
 */
export function checkSetup({ freeBytes, drive, gpus, driver = '' }) {
  /** @type {{ kind: 'disk' | 'gpu' | 'driver', text: string }[]} */
  const problems = []
  const freeGb = Math.floor(freeBytes / 2 ** 30)
  if (freeGb < NEED_GB) {
    problems.push({ kind: 'disk', text: tr('The installation needs about {0} GB free and drive {1} has {2} GB. Free up space (or connect another drive) and try again.', NEED_GB, drive, freeGb) })
  }
  const names = gpus.join(' | ')
  const nvidia = NVIDIA.test(names)
  const amd = AMD_TARGETS.some(([re]) => re.test(names))
  if (!nvidia && !amd) {
    const which = gpus.length ? gpus.join(', ') : tr('no graphics card found')
    problems.push({
      kind: 'gpu',
      text: tr('Unsupported graphics card ({0}). FramesUI needs an NVIDIA card (GeForce RTX or GTX) or an AMD Radeon RX 7000 or 9000. Without one, the engine runs on the processor: it works, but takes minutes per image.', which),
    })
  }
  const least = cudaFor(gpus).driver
  if (nvidia && parseInt(driver) < least) {
    problems.push({ kind: 'driver', text: tr('The NVIDIA driver on this computer is version {0}, and the engine needs {1} or newer. Update it in the NVIDIA app or at nvidia.com/drivers, restart the computer and try again.', driver, least) })
  }
  return problems
}

/** checkSetup com o disco da pasta de dados e as placas deste PC. @param {string} home */
export function preflight(home) {
  const drive = diskOf(home)
  let s
  try {
    s = statfsSync(drive)
  } catch {
    return [{ kind: /** @type {const} */ ('disk'), text: tr('I could not find drive {0} of the data folder ({1}). Connect the drive or change the folder (FRAMES_HOME) and try again.', drive, home) }]
  }
  const gpus = gpuNames()
  return checkSetup({ freeBytes: s.bavail * s.bsize, drive, gpus, driver: gpus.some(n => NVIDIA.test(n)) ? nvidiaDriver() : '' })
}

/** Versão do driver da NVIDIA (o nvidia-smi vem com ele), ou vazia se não deu para ler. */
function nvidiaDriver() {
  try {
    const out = execFileSync('nvidia-smi', ['--query-gpu=driver_version', '--format=csv,noheader'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10_000, windowsHide: true })
    return out.match(/^\s*(\d+\.[\d.]+)/)?.[1] ?? ''
  } catch {
    return ''
  }
}

/** Nomes das placas de vídeo; vazio se não deu para saber (o aviso da instalação deixa seguir). */
export function gpuNames() {
  /** @param {string} cmd @param {string[]} args @param {number} [timeout] */
  const read = (cmd, args, timeout = 10_000) => {
    try {
      return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout })
    } catch {
      return ''
    }
  }
  const nvidia = () => read('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader'])
  if (process.platform === 'win32') {
    // PC de empresa ou escola com o PowerShell bloqueado: a NVIDIA ainda se sabe pelo driver dela.
    const lines = (/** @type {string} */ out) => out.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
    // Um minuto: em disco lento o PowerShell demora a abrir, e placa não vista instala o PyTorch só do processador.
    const names = lines(read('powershell', ['-NoProfile', '-Command', '(Get-CimInstance Win32_VideoController).Name'], 60_000))
    return names.length ? names : lines(nvidia())
  }
  // Linux: NVIDIA pelo driver; AMD pelo ROCm (nome comercial) e, sem ele, pelo lspci. O que não existir no PC é pulado.
  return linuxGpus(nvidia(), read('rocminfo', []), read('lspci', ['-mm']))
}

/**
 * Nomes das placas a partir do que nvidia-smi, rocminfo e lspci -mm escreveram (puro, para os testes).
 * @param {string} nvidia @param {string} rocm @param {string} lspci
 */
export function linuxGpus(nvidia, rocm, lspci) {
  const names = nvidia.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  // rocminfo: "Marketing Name:          AMD Radeon RX 9070" (o processador também aparece; fica só o que é Radeon).
  for (const m of rocm.matchAll(/Marketing Name:\s*(.+)/g)) if (/radeon/i.test(m[1])) names.push(m[1].trim())
  // lspci -mm: "03:00.0 "VGA compatible controller" "Advanced Micro Devices, Inc. [AMD/ATI]" "Navi 48 [Radeon RX 9070/9070 XT/9070 GRE]" ..."
  for (const line of lspci.split(/\r?\n/)) {
    const f = [...line.matchAll(/"([^"]*)"/g)].map(m => m[1])
    if (!/VGA|3D|Display/i.test(f[0] ?? '')) continue
    const name = `${f[1] ?? ''} ${f[2] ?? ''}`.replace(/\s+/g, ' ').trim()
    if (name && !names.some(n => n.toLowerCase() === name.toLowerCase())) names.push(name)
  }
  return [...new Set(names)]
}

/**
 * Pasta de dados: FRAMES_HOME; senão a pasta `Frames` que já existe num disco (a da instalação: o app não pode trocar de
 * disco quando outro passa a ter mais espaço, nem quando a instalação do motor ao lado ocupa o disco dela); senão
 * `Frames` no disco com mais espaço (motor e modelos pesam dezenas de GB). O app no Windows usa a que anotou: datahome.mjs.
 */
export function framesHome() {
  if (process.env.FRAMES_HOME) return process.env.FRAMES_HOME
  if (process.platform !== 'win32') return path.join(os.homedir(), 'Frames')
  /** @type {{ root: string, free: number }[]} */
  const drives = []
  for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    try {
      const s = statfsSync(`${letter}:\\`)
      drives.push({ root: `${letter}:\\`, free: s.bavail * s.bsize })
    } catch { /* letra sem disco */ }
  }
  return pickHome(drives)
}

/**
 * Qual `Frames` usar entre os discos: a com histórico, depois a com algum motor ou dados, e só então o disco com mais
 * espaço; no empate, o mais espaçoso. Pura para o teste (exists troca o disco de verdade).
 * @param {{ root: string, free: number }[]} drives @param {(file: string) => boolean} [exists]
 * @param {(root: string) => string} [nameOn] o nome da pasta naquele disco
 */
export function pickHome(drives, exists = existsSync, nameOn = () => 'Frames') {
  const used = (/** @type {string} */ root) => {
    const home = path.join(root, nameOn(root))
    if (exists(path.join(home, 'data', 'frames-history.json'))) return 2
    return ['data', 'engine', 'engine-frames'].some(dir => exists(path.join(home, dir))) ? 1 : 0
  }
  let best = { root: 'C:\\', free: -1, score: -1 }
  for (const drive of drives) {
    const score = used(drive.root)
    if (score > best.score || (score === best.score && drive.free > best.free)) best = { ...drive, score }
  }
  return path.join(best.root, nameOn(best.root))
}

/**
 * Pastas do motor escolhido. data é a mesma para os dois; extensions é a pasta de trabalho das extensões deste motor
 * (a foto das bibliotecas é do Python dele).
 * @param {string} home @param {EngineKind} [kind]
 */
export const enginePaths = (home, kind = engineKind(process.env, home)) => {
  const engine = path.join(home, ENGINES[kind].dir)
  const data = path.join(home, 'data')
  return {
    kind,
    engine,
    python: path.join(engine, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'),
    data,
    extensions: path.join(data, ENGINES[kind].extensions),
    marker: path.join(engine, '.frames-installed'),
  }
}

/**
 * Versão do motor lida do código dele, no formato da tag ("v0.48.0"); null se não houver código.
 * @param {string} dir @param {EngineKind} [kind]
 */
export function engineVersion(dir, kind = engineKind()) {
  const file = path.join(dir, ENGINES[kind].versionFile)
  if (!existsSync(file)) return null
  const m = /__version__\s*=\s*["']([^"']+)["']/.exec(readFileSync(file, 'utf8'))
  return m ? `v${m[1]}` : null
}

/**
 * O Python do motor está no lugar (um antivírus pode tirar), e também o de base, que ele só aponta: esse mora na pasta do usuário, no C:,
 * e some quando o Windows é reinstalado com os dados em outro disco. @param {string} python
 */
function pythonThere(python) {
  const file = path.join(path.dirname(path.dirname(python)), 'pyvenv.cfg')
  const base = existsSync(file) && /^home\s*=\s*(.+?)\s*$/m.exec(readFileSync(file, 'utf8'))?.[1]
  return existsSync(python) && (!base || existsSync(base))
}

/** @param {string} dir a pasta de um motor */
const pythonIn = dir => path.join(dir, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')

/** Pronto quando o Python dele está no lugar e o marcador E o código do motor batem com a versão pedida. @param {string} home @param {EngineKind} [kind] */
export const isInstalled = (home, kind = engineKind(process.env, home)) => {
  const { engine, python, marker } = enginePaths(home, kind)
  const { tag } = ENGINES[kind]
  return pythonThere(python) && existsSync(marker) && readFileSync(marker, 'utf8') === tag && engineVersion(engine, kind) === tag
}

/** Versão que já foi tentada e não ligou neste PC (gravada ao voltar para a anterior). @param {string} engine */
const failedFile = engine => `${engine}.failed-version`

/**
 * O que a instalação precisa fazer: nada, continuar a mesma versão, instalar do zero ou trocar de versão.
 * 'held': esta versão já falhou aqui e a anterior está instalada; fica nela até sair uma versão nova.
 * @param {string} home @param {EngineKind} [kind] @returns {'ready' | 'resume' | 'fresh' | 'upgrade' | 'held'}
 */
export function installPlan(home, kind = engineKind(process.env, home)) {
  finishSwap(home, kind)
  if (isInstalled(home, kind)) return 'ready'
  const { engine, python } = enginePaths(home, kind)
  const { tag } = ENGINES[kind]
  const current = engineVersion(engine, kind)
  if (!current) return 'fresh'
  if (current === tag) return 'resume'
  const failed = existsSync(failedFile(engine)) && readFileSync(failedFile(engine), 'utf8') === tag
  return failed && isWhole(home, kind) && pythonThere(python) ? 'held' : 'upgrade'
}

/**
 * Troca para a versão preparada em <engine>.next, guardando a atual em <engine>.old para voltar se precisar.
 * @param {string} home @param {EngineKind} [kind]
 */
export function activateStaged(home, kind = engineKind(process.env, home)) {
  const { engine } = enginePaths(home, kind)
  const next = `${engine}.next`
  const old = `${engine}.old`
  if (engineVersion(next, kind) !== ENGINES[kind].tag) throw new Error(tr('The new engine version was not ready; the current one was kept.'))
  rmSync(old, { recursive: true, force: true })
  if (existsSync(engine)) renameSync(engine, old)
  try {
    renameSync(next, engine)
  } catch (err) {
    // O antivírus segura um arquivo da nova: a que funcionava volta ao lugar, e a próxima abertura tenta de novo.
    if (existsSync(old)) renameSync(old, engine)
    throw err
  }
}

/**
 * O app caiu entre as duas trocas de nome de uma atualização: a pasta do motor não existe, mas a nova está pronta em .next ou a de antes
 * inteira em .old. Põe uma delas no lugar, em vez de baixar tudo de novo.
 * @param {string} home @param {EngineKind} kind
 */
function finishSwap(home, kind) {
  const { engine } = enginePaths(home, kind)
  if (existsSync(engine)) return
  const old = `${engine}.old`
  for (const from of [...(stagedReady(engine, kind) ? [`${engine}.next`] : []), ...(existsSync(path.join(old, 'main.py')) ? [old] : [])]) {
    try {
      return renameSync(from, engine)
    } catch {
      // Pasta presa por outro programa: isto roda antes de haver janela, e um erro aqui fecharia o app. Vale a de antes, ou a próxima consulta.
    }
  }
}

/** A versão nova já está inteira em .next (a instalação dela terminou): só falta trocar de lugar. @param {string} engine @param {EngineKind} kind */
function stagedReady(engine, kind) {
  const next = `${engine}.next`
  const marker = path.join(next, '.frames-installed')
  return existsSync(marker) && readFileSync(marker, 'utf8') === ENGINES[kind].tag && engineVersion(next, kind) === ENGINES[kind].tag && pythonThere(pythonIn(next))
}

/** Com o nome do PC: a pasta de dados levada a outro não prova que o motor liga lá. @param {string | null} version */
const startedHere = version => `${version} ${os.hostname()}`

/** O motor ligou nesta versão: daqui em diante ela funciona aqui. @param {string} home @param {EngineKind} [kind] */
export function markStarted(home, kind = engineKind(process.env, home)) {
  const { engine } = enginePaths(home, kind)
  const version = engineVersion(engine, kind)
  if (version && !hasStarted(home, kind)) writeFileSync(path.join(engine, '.frames-started'), startedHere(version))
}

/** Esta versão já ligou neste PC, nesta abertura ou noutra. @param {string} home @param {EngineKind} [kind] */
export function hasStarted(home, kind = engineKind(process.env, home)) {
  const { engine } = enginePaths(home, kind)
  const file = path.join(engine, '.frames-started')
  return existsSync(file) && readFileSync(file, 'utf8') === startedHere(engineVersion(engine, kind))
}

/**
 * Volta para a versão anterior (quando a nova não liga). Devolve true se havia para onde voltar. A que já ligou aqui fica: o que a parou é
 * de agora (o driver, a memória, uma pasta de modelos), e trocá-la apagaria um motor bom e prenderia o de antes até a próxima versão.
 * @param {string} home @param {EngineKind} [kind]
 */
export function rollbackEngine(home, kind = engineKind(process.env, home)) {
  const { engine } = enginePaths(home, kind)
  const old = `${engine}.old`
  if (hasStarted(home, kind) || !existsSync(path.join(old, 'main.py'))) return false
  const failed = `${engine}.failed`
  const bad = engineVersion(engine, kind)
  rmSync(failed, { recursive: true, force: true })
  if (existsSync(engine)) renameSync(engine, failed)
  renameSync(old, engine)
  const version = engineVersion(engine, kind)
  if (version) writeFileSync(path.join(engine, '.frames-installed'), version)
  // Sem isso, a próxima abertura tentaria a mesma versão de novo (e falharia de novo).
  if (bad) writeFileSync(failedFile(engine), bad)
  rmSync(failed, { recursive: true, force: true }) // a versão que falhou ocupa GB e não volta mais
  return true
}

/**
 * @param {string} cmd
 * @param {string[]} args
 * @param {{ log: (line: string) => void, env?: NodeJS.ProcessEnv }} opts
 */
export function run(cmd, args, { log, env }) {
  return new Promise((resolve, reject) => {
    log(`> ${cmd} ${args.join(' ')}`)
    const child = spawn(cmd, args, { env, windowsHide: true })
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8').on('data', chunk => {
        for (const line of String(chunk).split(/[\r\n]+/)) if (line.trim()) log(line)
      })
    }
    child.on('error', err => reject(new Error(tr('Could not run "{0}": {1}', cmd, err.message))))
    child.on('close', code => (code === 0 ? resolve(undefined) : reject(new Error(tr('"{0} {1}" exited with code {2}', cmd, args[0], code)))))
  })
}

/** O comando existe no PC? @param {string} cmd */
const has = cmd =>
  new Promise(resolve => {
    const child = spawn(cmd, ['--version'], { windowsHide: true, stdio: 'ignore' })
    child.on('error', () => resolve(false))
    child.on('close', code => resolve(code === 0))
  })

// O tar do Windows (bsdtar) abre zip; o do Git, que às vezes vem antes no PATH, não.
export const tar = () => (process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar')

/** @param {string} url @param {string} file @param {(line: string) => void} log @param {Parameters<typeof fetchFile>[2]} [opts] */
async function fetchTo(url, file, log, opts) {
  log(`Downloading ${url}`)
  await fetchFile(url, file, opts)
}

/**
 * Caminho do uv: o do PC, ou o que o Frames baixa para <home>/tools.
 * @param {string} home @param {(line: string) => void} log @param {{ preferDownload?: boolean, giveUp?: number }} [opts]
 */
export async function ensureUv(home, log, { preferDownload = false, giveUp } = {}) {
  if (!preferDownload && (await has('uv'))) return 'uv'
  const dir = path.join(home, 'tools')
  const exe = path.join(dir, process.platform === 'win32' ? 'uv.exe' : 'uv')
  if (existsSync(exe)) return exe
  mkdirSync(dir, { recursive: true })
  const win = process.platform === 'win32'
  const zip = path.join(dir, win ? 'uv.zip' : 'uv.tar.gz')
  const { url, sha256 } = uvPackage()
  await fetchTo(url, zip, log, { sha256, giveUp })
  // O .tar.gz do Linux traz uma pasta (uv-x86_64-unknown-linux-gnu/uv); o zip do Windows, o uv.exe solto.
  await run(tar(), ['-xf', zip, '-C', dir, ...(win ? [] : ['--strip-components=1'])], { log })
  rmSync(zip, { force: true })
  if (!existsSync(exe)) throw new Error(tr('The uv package did not include uv.exe.'))
  return exe
}

/**
 * Clona a tag e confere o commit. false: a tag aponta para outro código, e a pasta clonada foi apagada.
 * @param {{ tag: string, commit: string, repo: string }} source @param {string} engine @param {(line: string) => void} log @param {number} [giveUp] ms sem nada chegar
 */
export async function cloneEngine({ tag, commit, repo }, engine, log, giveUp = 600_000) {
  // Sem isto o git espera para sempre por uma conexão que ficou muda.
  const env = { ...process.env, GIT_HTTP_LOW_SPEED_LIMIT: '1', GIT_HTTP_LOW_SPEED_TIME: String(Math.round(giveUp / 1000)) }
  await run('git', ['clone', '--progress', '--depth', '1', '--branch', tag, repo, engine], { log, env })
  let head = ''
  // safe.directory: num disco de outro dono (ou sem dono, como o exFAT) o git clona e depois se recusa a ler o que clonou.
  await run('git', ['-c', 'safe.directory=*', '-C', engine, 'rev-parse', 'HEAD'], { log: line => (head = /^[0-9a-f]{40}$/.exec(line.trim())?.[0] ?? head) }).catch(() => {})
  if (head === commit) return true
  log(`The tag ${tag} points to ${head || 'an unreadable commit'}, not ${commit}; downloading that commit instead`)
  rmSync(engine, { recursive: true, force: true })
  return false
}

/** O pacote do commit: .zip no Windows; .tar.gz no Linux, em que o tar não abre zip (o GitHub gera os dois). @param {{ repo: string, commit: string }} source @param {NodeJS.Platform} [platform] */
export const enginePackage = ({ repo, commit }, platform = process.platform) => `${repo.replace(/\.git$/, '')}/archive/${commit}${platform === 'win32' ? '.zip' : '.tar.gz'}`

/**
 * Código do motor em <engine>: git clone, ou o zip da mesma versão quando não há git.
 * @param {string} home @param {string} engine @param {(line: string) => void} log
 * @param {{ preferDownload?: boolean, kind?: EngineKind, giveUp?: number, onPart?: (part: number, detail?: string) => void }} [opts]
 */
export async function fetchEngine(home, engine, log, { preferDownload = false, kind = engineKind(process.env, home), giveUp, onPart = () => {} } = {}) {
  const source = ENGINES[kind]
  const tmp = path.join(home, `${source.dir}.tmp`)
  rmSync(tmp, { recursive: true, force: true })
  if (!preferDownload && (await has('git'))) {
    // --progress: fora de um terminal o git só diz a porcentagem se for pedido. Ela não vai para o registro: são cem linhas.
    const say = (/** @type {string} */ line) => {
      const part = gitPart(line)
      if (part === null) log(line)
      else onPart(part)
    }
    // Numa pasta provisória, como o zip: um clone cortado deixa a pasta pela metade, e ela não pode passar pelo motor.
    if (await cloneEngine(source, tmp, say, giveUp)) return renameSync(tmp, engine)
  }
  const zip = path.join(home, `${source.dir}${process.platform === 'win32' ? '.zip' : '.tar.gz'}`)
  mkdirSync(tmp, { recursive: true })
  // O GitHub monta o pacote na hora e nem sempre diz o tamanho: aí só os MB que já vieram.
  await fetchTo(enginePackage(source), zip, log, {
    giveUp,
    onProgress: p => onPart(p.total ? (p.received / p.total) * 0.9 : 0, p.total ? sizes(p.received, p.total) : tr('{0} MB', num(p.received / 2 ** 20))),
  })
  await run(tar(), ['-xf', zip, '-C', tmp], { log })
  // O zip traz uma pasta só (ComfyUI-<commit> ou frames-engine-<commit>); ela vira a pasta do motor.
  const [inner] = readdirSync(tmp)
  if (!inner || !existsSync(path.join(tmp, inner, 'main.py'))) throw new Error(tr('The engine package arrived incomplete.'))
  renameSync(path.join(tmp, inner), engine)
  rmSync(tmp, { recursive: true, force: true })
  rmSync(zip, { force: true })
}

/** Passos da instalação mostrados na tela (número, total e o que está fazendo). */
/**
 * part: quanto deste passo já foi, de 0 a 1, medido (null: o passo não tem o que medir agora). detail: a conta, para a segunda linha.
 * share: a instalação inteira, de 0 a 1. halted: a internet parou.
 * @typedef {{ part: number | null, share: number, detail: string, halted: boolean }} StepPace
 * @typedef {(n: number, total: number, label: string, pace: StepPace) => void} StepFn
 */

/** "1,2 de 4,9 GB", em MB quando é pouco. @param {number} got @param {number} total */
const sizes = (got, total) => (total >= 2 ** 30 ? tr('{0} of {1} GB', num(got / 2 ** 30, 1), num(total / 2 ** 30, 1)) : tr('{0} of {1} MB', num(got / 2 ** 20), num(total / 2 ** 20)))

/** O andamento de cada passo vira o da instalação, sem nunca voltar atrás. @param {StepFn} step */
function pacer(step) {
  let share = 0
  let last = { n: 0, at: 0 }
  /** @param {number} n @param {string} label @param {number | null} [part] @param {string} [detail] @param {boolean} [halted] */
  return (n, label, part = null, detail = '', halted = false) => {
    share = Math.max(share, overall(n, part ?? 0))
    // Um download avisa a cada pedaço, centenas de vezes por segundo: à tela bastam algumas. O começo e o fim de cada passo sempre vão.
    const now = Date.now()
    if (n === last.n && part !== null && part < 1 && now - last.at < 120) return
    last = { n, at: now }
    step(n, 4, label, { part, share, detail, halted })
  }
}

/**
 * O que sobrou de um git clone cortado, das versões que clonavam direto na pasta do motor: só isto é apagado sozinho.
 * @param {string} dir @param {EngineKind} kind
 */
const halfCloned = (dir, kind) => {
  const git = path.join(dir, '.git')
  return existsSync(git) && (existsSync(path.join(git, 'index.lock')) || !existsSync(path.join(dir, 'main.py')) || !engineVersion(dir, kind))
}

/**
 * Instala o motor. Pode rodar de novo: retoma do passo que faltou.
 * Não exige nada instalado além do Windows: sem git, baixa o zip do motor; sem uv, baixa o uv.
 * preferDownload: o zip da versão em vez do git, para a instalação ao lado, que pode ser cortada a qualquer hora.
 * @param {{ home?: string, log?: (line: string) => void, step?: StepFn, kind?: EngineKind, preferDownload?: boolean }} [opts]
 */
export async function install({ home = framesHome(), log = console.log, step = /** @type {StepFn} */ (() => {}), kind = engineKind(process.env, home), preferDownload = false } = {}) {
  const { name, tag } = ENGINES[kind]
  const plan = installPlan(home, kind)
  if (plan === 'ready') return log(`${name} ${tag} already installed in ${home}`)
  if (plan === 'held') return log(`${name} ${tag} did not start on this computer; staying on ${engineVersion(enginePaths(home, kind).engine, kind)}.`)
  const { engine, python } = enginePaths(home, kind)
  mkdirSync(home, { recursive: true })
  const pace = pacer(step)
  // Troca de versão: a nova é preparada à parte; a atual segue funcionando até a nova estar completa.
  const target = plan === 'upgrade' ? `${engine}.next` : engine
  const staged = plan === 'upgrade' && stagedReady(engine, kind)
  // Com um motor que funciona, um minuto sem internet basta para ficar nele; sem nenhum, vale esperar.
  const giveUp = plan === 'upgrade' ? 60_000 : undefined
  try {
    if (plan === 'upgrade' && !staged) {
      log(`Updating ${name} from ${engineVersion(engine, kind)} to ${tag}`)
      rmSync(target, { recursive: true, force: true })
    }
    if (halfCloned(target, kind)) rmSync(target, { recursive: true, force: true })
    if (!existsSync(path.join(target, 'main.py'))) {
      if (existsSync(target)) throw new Error(tr('The folder {0} exists but is incomplete. Delete it and try again.', target))
      const label = tr('Downloading the engine')
      pace(1, label)
      await fetchEngine(home, target, log, { kind, preferDownload, giveUp, onPart: (part, detail) => pace(1, label, part, detail) })
    }
    if (engineVersion(target, kind) !== tag) throw new Error(tr('The downloaded code is version {0}, not {1}.', engineVersion(target, kind), tag))
    if (!staged) await setup(home, target, log, pace, kind, giveUp)
  } catch (err) {
    // Trocando de versão sem internet ou sem espaço: a de antes continua servindo, e uma próxima abertura tenta de novo.
    if (plan !== 'upgrade' || !isWhole(home, kind) || !pythonThere(python)) throw err
    try {
      rmSync(target, { recursive: true, force: true }) // o pedaço que veio ocupa GB; o que já baixou continua no cache
    } catch { /* preso por outro programa: sai na próxima tentativa */ }
    return log(`${name} ${tag} could not be installed; staying on ${engineVersion(engine, kind)} for now. ${err instanceof Error ? err.message : err}`)
  }
  if (plan === 'upgrade') {
    try {
      activateStaged(home, kind)
    } catch (err) {
      // Presa por outro programa: a de antes está no lugar e serve por hoje; a nova, já pronta, entra numa próxima abertura, sem baixar.
      if (!isWhole(home, kind)) throw err
      return log(`${name} ${tag} is ready but could not be put in place; staying on ${engineVersion(engine, kind)} for now. ${err instanceof Error ? err.message : err}`)
    }
  }
  log(`${name} ${tag} installed in ${home}`)
}

/** Pacotes grandes (bytes) que o Frames baixa por conta própria. */
const BIG = 50 * 2 ** 20

/** Endereços dos pacotes .whl num pylock.toml. @param {string} lock */
export const wheelsIn = lock => [...lock.matchAll(/^wheels = \[\{ url = "(https:[^"]+\.whl)"/gm)].map(m => m[1])
/** sha256 que a lista do uv traz para um pacote (o arquivo baixado é conferido por ele). @param {string} lock @param {string} url */
export const wheelSha = (lock, url) => lock.split('\n').find(l => l.includes(`url = "${url}"`))?.match(/sha256 = "([0-9a-f]{64})"/)?.[1]

/**
 * Baixa para dir os pacotes grandes que o uv precisaria (o PyTorch tem 2 GB): o uv usa uma conexão por pacote e recomeça do zero
 * quando ela cai; o fetchFile usa várias e continua de onde parou. Devolve se há o que usar em dir.
 * @param {string} uv @param {string[]} where @param {string[]} want pedido do PyTorch (torchArgs) @param {string} dir
 * @param {{ log: (line: string) => void, env: NodeJS.ProcessEnv, giveUp?: number, onProgress: (p: { received: number, total: number }) => void }} opts
 */
export async function fetchWheels(uv, where, want, dir, { log, env, giveUp, onProgress }) {
  /** @param {string[]} args @returns {Promise<string | null>} a saída, ou null se o comando falhou */
  const ask = args =>
    new Promise(resolve => execFile(uv, args, { env, windowsHide: true, maxBuffer: 2 ** 26 }, (err, out, notes) => resolve(err ? null : out + notes)))
  // Já instalado ou no cache do uv: nada para baixar.
  const dry = await ask(['pip', 'install', '--dry-run', '--offline', ...where, ...want])
  if (dry !== null && !dry.includes('Would download')) return false
  const flags = want.flatMap((a, i) => (a.startsWith('--') ? [a, want[i + 1]] : []))
  const names = want.filter(a => !flags.includes(a))
  mkdirSync(dir, { recursive: true })
  const list = path.join(dir, 'want.in')
  writeFileSync(list, names.join('\n'))
  const lock = await ask(['pip', 'compile', list, ...where, ...flags, '--format', 'pylock.toml', '-q'])
  if (!lock) {
    log('Could not list the PyTorch packages ahead; uv downloads them.')
    return false
  }
  const sizeOf = (/** @type {string} */ url) => fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(30_000) }).then(r => (r.ok ? Number(r.headers.get('content-length')) : 0), () => 0)
  const files = (await Promise.all(wheelsIn(lock).map(async url => ({ url, size: await sizeOf(url) })))).filter(f => f.size >= BIG)
  const total = files.reduce((n, f) => n + f.size, 0)
  let before = 0
  for (const { url, size } of files) {
    const dest = path.join(dir, decodeURIComponent(path.basename(new URL(url).pathname)))
    log(`Downloading ${url}`)
    if (!existsSync(dest)) await fetchFile(url, dest, { sha256: wheelSha(lock, url), giveUp, onProgress: p => onProgress({ received: before + p.received, total }) })
    before += size
  }
  return files.length > 0
}

/** O registro de sempre, com o andamento lido das linhas do uv. @param {(line: string) => void} log @param {(part: number, detail: string) => void} onPart */
function uvLog(log, onPart) {
  const read = uvReader()
  return (/** @type {string} */ line) => {
    log(line)
    const now = read(line)
    if (now) onPart(now.part, now.total > 2 ** 20 ? sizes(now.got, now.total) : '')
  }
}

/** Quanto os pacotes .whl de uma pasta ocupam abertos (bytes). @param {string} dir */
export function unpacked(dir) {
  let sum = 0
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.whl')) continue
    const file = path.join(dir, name)
    const fd = openSync(file, 'r')
    try {
      const { size } = statSync(file)
      const tail = Buffer.alloc(Math.min(size, 66_000)) // o índice do zip pode ter até 64 KB de comentário depois dele
      readSync(fd, tail, 0, tail.length, size - tail.length)
      const where = zipIndex(tail, size)
      if (!where) continue
      const index = Buffer.alloc(where.length)
      readSync(fd, index, 0, index.length, where.from)
      sum += openSize(index)
    } finally {
      closeSync(fd)
    }
  }
  return sum
}

/**
 * Conta, a cada segundo, os bytes que apareceram no cache do uv desde agora: ele abre cada pacote numa pasta .tmp* e depois a guarda em
 * archive-v0. Só as pastas novas são medidas (o cache antigo pode ter dezenas de GB). Devolve quem para a conta.
 * @param {string} cache @param {number} total @param {(part: number, got: number, total: number) => void} report @param {number} [every]
 */
export function watchDisk(cache, total, report, every = 1000) {
  if (!total) return () => {}
  const list = () => ['.', 'archive-v0'].flatMap(d => (existsSync(path.join(cache, d)) ? readdirSync(path.join(cache, d)).filter(n => d !== '.' || n.startsWith('.tmp')).map(n => path.join(cache, d, n)) : []))
  const old = new Set(list())
  let most = 0
  const timer = setInterval(() => {
    try {
      let got = 0
      for (const dir of list()) {
        if (old.has(dir) || !statSync(dir).isDirectory()) continue
        for (const e of readdirSync(dir, { withFileTypes: true, recursive: true })) if (e.isFile()) got += statSync(path.join(e.parentPath, e.name)).size
      }
      most = Math.max(most, Math.min(got, total))
      report(most / total, most, total)
    } catch {
      // Uma pasta .tmp* que mudou de nome no meio da conta: a próxima volta acha.
    }
  }, every)
  return () => clearInterval(timer)
}

/**
 * Python, PyTorch da placa e bibliotecas do motor dentro de <dir>, e o marcador da versão no fim.
 * @param {string} home @param {string} dir @param {(line: string) => void} log @param {ReturnType<typeof pacer>} pace @param {EngineKind} kind @param {number} [giveUp]
 */
async function setup(home, dir, log, pace, kind, giveUp) {
  const python = pythonIn(dir)
  // Cache do uv no mesmo disco do motor: não enche o C: e permite hardlink.
  // Internet lenta: o padrão do uv desiste de uma conexão em 30 s e tenta 3 vezes. Com um motor que funciona (giveUp), não vale esperar tanto.
  const env = { ...process.env, UV_CACHE_DIR: path.join(home, 'cache', 'uv'), UV_HTTP_TIMEOUT: String((giveUp ?? 300_000) / 1000), UV_HTTP_RETRIES: giveUp ? '2' : '10' }
  pace(2, tr('Preparing Python'))
  const uv = await ensureUv(home, log, { giveUp })
  await run(uv, ['venv', '--python', '3.13', '--allow-existing', path.join(dir, '.venv')], { log, env })
  // Antes do PyTorch, que assim só traz os pacotes dele: tudo o mais vem na versão e com o sha256 da lista (scripts/engine-libs.mjs).
  const libs = tr("Installing the engine's libraries")
  pace(3, libs)
  mkdirSync(path.join(home, 'cache'), { recursive: true })
  const list = path.join(home, 'cache', 'engine-libs.txt')
  writeFileSync(list, readFileSync(new URL('engine-libs.txt', import.meta.url))) // no app instalado ela mora no asar, que o uv não abre
  await run(uv, ['pip', 'install', '--python', python, '--no-deps', '--require-hashes', '--only-binary', ':all:', '-r', list], { log: uvLog(log, (part, detail) => pace(3, libs, part, detail)), env })
  const gpus = gpuNames()
  log(`Graphics card: ${gpus.join(', ') || 'not detected'}`)
  const label = tr('Installing PyTorch for your graphics card')
  // O nome da placa sem a marca nem o "GPU" do fim: é o que a pessoa conhece.
  const card = gpus[0]?.replace(/^(AMD|NVIDIA)\s+(GeForce\s+)?|\s+GPU$/gi, '')
  pace(4, label, null, card ? tr('Finding the right packages for {0}', card) : '')
  const torch = torchArgs(gpus)
  const wheels = path.join(home, 'cache', 'wheels')
  const meter = speedometer(p => p.total && pace(4, label, (p.received / p.total) * NET, sizes(p.received, p.total) + paceText(p), halted(p)))
  let local
  try {
    local = await fetchWheels(uv, ['--python', python], torch, wheels, { log, env, giveUp, onProgress: meter.onProgress })
  } finally {
    meter.stop()
  }
  // Baixado: agora é o disco. O uv abre os pacotes no cache dele, e o que já abriu é contado ali.
  const disk = local ? watchDisk(env.UV_CACHE_DIR, unpacked(wheels), (part, got, total) => pace(4, label, NET + part * (1 - NET), tr('Writing to the disk: {0}', sizes(got, total)))) : null
  try {
    await run(uv, ['pip', 'install', '--python', python, ...torch, ...(local ? ['--find-links', wheels] : [])], { log: local ? log : uvLog(log, (part, detail) => pace(4, label, part, detail)), env })
  } finally {
    disk?.()
  }
  rmSync(wheels, { recursive: true, force: true }) // já estão no cache do uv
  // O ComfyUI de reserva pede mais dois pacotes, os da interface web dele, que a lista não tem.
  if (kind === 'comfy') await run(uv, ['pip', 'install', '--python', python, '-r', path.join(dir, 'requirements.txt')], { log, env })
  pace(4, label, 1)
  writeFileSync(path.join(dir, '.frames-installed'), ENGINES[kind].tag)
}

// npm run engine:install: o motor padrão (o Frames Engine), ou o da chave FRAMES_ENGINE. O ComfyUI de reserva é só do app.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  install({ kind: engineForced() ? engineKind() : 'frames' }).catch(err => {
    console.error(err.message)
    process.exit(1)
  })
}

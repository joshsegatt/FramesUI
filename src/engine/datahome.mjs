// A pasta de dados do app no Windows: qual é, e quem pode abri-la.
// Qual: o app anota a escolha e fica nela. Procurar em toda abertura deixava um pendrive com uma pasta Frames virar a casa do app, e o
// programa que estivesse nela rodar. Sem anotação, só contam os discos fixos.
// Quem: na raiz de um disco, o Windows deixa qualquer conta do PC ler e trocar tudo, até o código do motor. A pasta que o app escolheu fica
// só para a pessoa, o sistema e os administradores. A de FRAMES_HOME é escolha da pessoa e não é mexida.
import { execFile, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, statfsSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { tr } from '../i18n.mjs'
import { framesHome, pickHome } from './install.mjs'

/** @typedef {{ root: string, free: number, fixed: boolean }} Drive */
/** @typedef {{ kind: 'drive' | 'moved' | 'folder' | 'locked', text: string }} FolderProblem */

/** O Windows recusa abrir a pasta: é de outra conta. @param {string} dir */
const isLocked = dir => {
  try {
    readdirSync(dir)
    return false
  } catch (err) {
    return ['EPERM', 'EACCES'].includes(/** @type {NodeJS.ErrnoException} */ (err).code ?? '')
  }
}

/**
 * A pasta de dados, e as outras Frames que ficaram de fora. Pura para o teste.
 * @param {string} saved a anotada, ou vazia @param {() => Drive[]} drives
 * @param {{ user: string, exists?: (file: string) => boolean, locked?: (dir: string) => boolean }} pc
 * @returns {{ home: string, lockedOut: string, removable: string, missing: string, found: string, fresh: string, note: boolean }} missing: a anotada, que não está mais no disco; found: sem a anotada,
 * outra que já tem um histórico; fresh: onde começar do zero se a anotada não volta mais (vazia: há outra pergunta antes); note: já dá para anotar
 */
export function chooseHome(saved, drives, { user, exists = existsSync, locked = isLocked }) {
  // Disco desligado: continua sendo ela (a tela pede o disco), senão o histórico "sumia".
  const known = path.win32.isAbsolute(saved)
  const stays = { home: saved, lockedOut: '', removable: '', missing: '', found: '', fresh: '', note: true }
  if (known && exists(saved)) return stays
  // A letra está lá, e a pasta não: a pessoa a apagou, ou o disco dela está desligado e outro pegou a letra. Procura outra, sem esquecer
  // a anotada: a tela pergunta, e quando o disco volta é ela de novo.
  const missing = known ? saved : ''
  const all = drives()
  const fixed = all.filter(d => d.fixed)
  const of = (/** @type {Drive} */ d) => path.join(d.root, 'Frames')
  const closed = new Set(fixed.map(of).filter(dir => exists(dir) && locked(dir)))
  // A reserva nunca é a própria pasta que falta: o app a criaria vazia, e a pergunta sumiria. Num
  // disco só, a reserva leva outro nome, pelo mesmo motivo.
  const isMissing = (/** @type {string} */ root, /** @type {string} */ name) => path.win32.join(root, name).toLowerCase() === path.win32.normalize(missing).toLowerCase()
  const names = (/** @type {string} */ root) => ['Frames', `Frames-${user}`, `Frames-${user}-2`].slice(closed.has(path.join(root, 'Frames')) ? 1 : 0)
  const others = fixed.filter(d => !isMissing(d.root, names(d.root)[0]))
  const own = (/** @type {string} */ root) => names(root).find(name => !isMissing(root, name)) ?? 'Frames'
  const home = pickHome(others.length ? others : fixed, exists, own)
  const found = missing && exists(path.join(home, 'data', 'frames-history.json')) ? home : ''
  // Nem a letra está lá: a casa continua sendo a anotada, e só uma pasta com histórico (o disco voltou com outra letra) é oferecida.
  if (known && !exists(path.win32.parse(saved).root)) return { ...stays, found }
  const lockedOut = [...closed][0] ?? ''
  const removable = all.filter(d => !d.fixed).map(of).find(dir => exists(path.join(dir, 'data'))) ?? ''
  // Com uma pergunta na tela, só depois de instalar: fechar o app sem responder não pode decidir pela pessoa.
  const clear = !(lockedOut || removable) || ['engine', 'engine-frames'].some(dir => exists(path.join(home, dir)))
  return { home, lockedOut, removable, missing, found, fresh: missing && clear ? (others.length ? home : missing) : '', note: !missing && clear }
}

/**
 * O que dizer da pasta antes da primeira instalação. @param {{ home: string, lockedOut: string, removable: string, missing?: string, found?: string, connected: boolean, gone?: string }} found
 * gone: a pasta que não estava lá ao abrir. Com a letra de volta e ela não, quem chegou foi outro disco: a pergunta continua, senão o app se instalaria nele.
 * @returns {FolderProblem[]}
 */
export function folderProblems({ home, lockedOut, removable, missing: lost, found, connected, gone }) {
  const missing = lost || (connected ? gone : '')
  const away = missing || (connected ? '' : home)
  if (away && found) return [{ kind: 'moved', text: tr('Your images, models and engine were in {0}, and that folder is not there now. There is a FramesUI folder with a History in {1}: if the drive only changed its letter, or you moved the folder, it is this one.', away, found) + ' ' + tr('If it is on a drive that is not connected, connect it and try again.') }]
  if (missing) return [{ kind: 'drive', text: tr('Your images, models and engine were in {0}, and that folder is not there now. If it is on a drive that is not connected, connect it and try again. If it is gone for good, FramesUI can start over on another drive.', missing) }]
  if (!connected) return [{ kind: 'drive', text: tr('Your images, models and engine are in {0}, and drive {1} is not connected. Connect it and try again. If it is gone for good, FramesUI can start over on another drive.', home, path.win32.parse(home).root) }]
  if (lockedOut) return [{ kind: 'locked', text: tr('The folder {0} belongs to another Windows account. If it is yours, from before Windows was reinstalled, FramesUI can open it again: Windows will ask for permission. If not, install in a folder of your own.', lockedOut) }]
  if (removable) return [{ kind: 'folder', text: tr('There is a FramesUI folder on a removable or network drive: {0}. FramesUI no longer opens it by itself, because programs inside it would run on this computer. If it is yours, set FRAMES_HOME to that folder and open FramesUI again.', removable) }]
  return []
}

const POWERSHELL = ['-NoProfile', '-NonInteractive', '-Command']

/** @returns {Drive[]} */
function drivesNow() {
  const drives = []
  for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    try {
      const s = statfsSync(`${letter}:\\`)
      drives.push({ root: `${letter}:\\`, free: s.bavail * s.bsize, fixed: true })
    } catch { /* letra sem disco */ }
  }
  if (drives.length < 2) return drives
  try {
    const out = execFileSync('powershell', [...POWERSHELL, "[IO.DriveInfo]::GetDrives() | Where-Object { $_.DriveType -eq 'Fixed' } | ForEach-Object { $_.Name }"], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20_000, windowsHide: true })
    const fixed = new Set(out.split(/\s+/).filter(Boolean))
    if (fixed.size) for (const d of drives) d.fixed = fixed.has(d.root)
  } catch { /* PowerShell bloqueado: como sempre foi, todos contam, para ninguém perder a pasta que já usa */ }
  return drives
}

/**
 * A pasta de dados deste app, anotada em file. @param {string} file
 * @returns {{ home: string, chosen: boolean, away: boolean, isBack: () => boolean, problems: () => FolderProblem[], take: () => Promise<void>, forget: () => void }}
 * chosen: foi o app que escolheu. away: a pasta da pessoa não estava lá ao abrir. isBack: a pasta que faltava ao abrir está lá agora. problems: o que dizer antes da primeira instalação. take: a pasta de outra conta é da pessoa. forget: o
 * disco não volta mais: vale a que foi achada, ou procura outra na próxima abertura.
 */
export function dataHome(file) {
  const nothing = { away: false, isBack: () => false, problems: () => [], take: async () => {}, forget: () => {} }
  if (process.env.FRAMES_HOME || process.platform !== 'win32') return { home: framesHome(), chosen: false, ...nothing }
  const save = (/** @type {string} */ text) => {
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
  let saved = ''
  try {
    saved = readFileSync(file, 'utf8').trim()
  } catch { /* primeira vez */ }
  const user = os.userInfo().username
  const { home, lockedOut, removable, missing, found, fresh, note } = chooseHome(saved, drivesNow, { user })
  const gone = missing || (existsSync(path.parse(home).root) ? '' : home)
  try {
    if (home !== saved && note) {
      mkdirSync(home, { recursive: true }) // anotada é a pasta que existe: sem ela, a próxima abertura perguntaria onde foi parar
      save(home)
    }
  } catch { /* sem anotar, a próxima abertura procura de novo */ }
  return {
    home,
    chosen: true,
    away: !!gone,
    isBack: () => !!gone && existsSync(gone),
    problems: () => folderProblems({ home, lockedOut, removable, missing, found, connected: existsSync(path.parse(home).root), gone }),
    take: async () => {
      if (!lockedOut) return
      await grant(lockedOut)
      if (isLocked(lockedOut)) throw new Error(tr('Windows did not open the folder {0}.', lockedOut))
      save(lockedOut)
    },
    forget: () => {
      const to = found || fresh
      if (to) mkdirSync(to, { recursive: true })
      save(to)
    },
  }
}

/** @param {string} script @param {string} dir @param {number} timeout @returns {Promise<string>} */
const powershell = (script, dir, timeout) =>
  new Promise((resolve, reject) =>
    // A pasta vai pelo ambiente, nunca dentro do comando: o nome dela é texto.
    execFile('powershell', [...POWERSHELL, `$ErrorActionPreference = 'Stop'; ${script}`], { env: { ...process.env, FRAMES_DIR: dir }, windowsHide: true, timeout }, (err, out) => (err ? reject(err) : resolve(out.trim()))),
  )

const ME = '$me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value;'

/** Dá à conta de agora o acesso à pasta de antes. Só um administrador pode: o Windows pergunta. O caminho inteiro,
 * porque pelo nome só valeria um icacls.exe deixado na pasta de onde o app foi aberto. @param {string} dir */
const grant = dir =>
  powershell(
    `${ME} $p = Start-Process "$env:SystemRoot\\System32\\icacls.exe" -ArgumentList ('"' + $env:FRAMES_DIR + '" /grant "*' + $me + ':(OI)(CI)F"') -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode`,
    dir,
    10 * 60_000,
  ).catch(() => {})

/**
 * Fecha a pasta para as outras contas do PC. O icacls passa a regra ao que já está dentro, sem atravessar atalhos (20 mil arquivos em meio
 * segundo). Pasta que outra conta também usa fica como está: fechar tiraria os arquivos dela.
 * Voltar atrás: icacls <pasta> /reset /T /C
 * @param {string} dir @returns {Promise<'closed' | 'already' | 'shared'>}
 */
export async function closeHome(dir) {
  mkdirSync(dir, { recursive: true })
  const out = await powershell(
    `${ME} $dir = $env:FRAMES_DIR
if ([IO.DirectoryInfo]::new($dir).GetAccessControl('Access').AreAccessRulesProtected) { 'already'; exit }
$ours = @($me, 'S-1-5-18', 'S-1-5-32-544')
$left = [Collections.Generic.Stack[string]]::new()
if ([IO.Directory]::Exists("$dir\\data")) { $left.Push("$dir\\data") }
while ($left.Count) {
  $d = [IO.DirectoryInfo]::new($left.Pop())
  foreach ($f in $d.EnumerateFiles()) {
    if ($ours -notcontains $f.GetAccessControl('Owner').GetOwner([Security.Principal.SecurityIdentifier]).Value) { 'shared'; exit }
  }
  foreach ($sub in $d.EnumerateDirectories()) { if (-not ($sub.Attributes -band [IO.FileAttributes]::ReparsePoint)) { $left.Push($sub.FullName) } }
}
& "$env:SystemRoot\\System32\\icacls.exe" $dir /inheritance:r /grant:r "*$($me):(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' /Q | Out-Null
if ($LASTEXITCODE) { throw "icacls $LASTEXITCODE" }
'closed'`,
    dir,
    10 * 60_000,
  )
  if (out !== 'closed' && out !== 'already' && out !== 'shared') throw new Error(out || 'no answer')
  return out
}

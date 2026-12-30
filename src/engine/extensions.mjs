// @ts-check
// Extensões (pacotes de nós da comunidade): só as da lista curada, cada uma numa versão revisada e conferida por
// impressão digital; o motor liga só as que o usuário ligou; o PyTorch nunca é trocado; dá para voltar atrás.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, createWriteStream, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { engineKind, enginePaths, engineVersion, ensureUv, run, tar } from './install.mjs'
import { tr } from '../i18n.mjs'

/**
 * @typedef {{ id: string, repo: string, commit: string, date: string, title: string, description: string, notes: string[],
 *   license: string, bytes: number, digest: string, nodes: string[] }} Extension
 * @typedef {{ installed: Record<string, { commit: string, enabled: boolean }>, last: string | null }} ExtState
 */

/** Lista curada: versão exata de cada uma, revisada, e a impressão digital do código dessa versão. @type {Extension[]} */
export const EXTENSIONS = JSON.parse(readFileSync(new URL('./extensions.json', import.meta.url), 'utf8'))

const HOST = 'codeload.github.com'
// Arquivos que contam como código (o que roda) e a lista de bibliotecas pedidas.
const MEASURED = /\.(py|pyw|pyd|so|dll|dylib|js|mjs)$/i

/**
 * Impressão digital do código de uma extensão: nome e sha256 de cada arquivo de código, em ordem.
 * Cache de bytecode (__pycache__) fica de fora (é apagado antes de ligar); link simbólico e .pyc solto são recusados.
 * @param {string} dir
 */
export function packDigest(dir) {
  /** @type {string[]} */
  const files = []
  /** @param {string} rel */
  const walk = rel => {
    for (const name of readdirSync(path.join(dir, rel))) {
      const r = rel ? `${rel}/${name}` : name
      const st = lstatSync(path.join(dir, r))
      if (st.isSymbolicLink()) throw new Error(tr('The extension has a link in {0}.', r))
      if (st.isDirectory()) {
        if (name !== '__pycache__') walk(r)
      } else if (/\.py[co]$/i.test(name)) throw new Error(tr('The extension has loose compiled code in {0}.', r))
      else if (MEASURED.test(name) || r === 'requirements.txt') files.push(r)
    }
  }
  walk('')
  const all = createHash('sha256')
  for (const r of files.sort()) all.update(`${r}\0${createHash('sha256').update(readFileSync(path.join(dir, r))).digest('hex')}\0`)
  return `sha256:${all.digest('hex')}`
}

/**
 * Pastas das extensões. nodes e state são as mesmas nos dois motores (o código baixado e o que está instalado e ligado);
 * work é a do motor ativo, porque a foto das bibliotecas (base.txt) é do Python dele.
 * @param {string} home
 */
const paths = home => {
  const { data, python, extensions } = enginePaths(home)
  return { python, nodes: path.join(data, 'custom_nodes'), work: extensions, state: path.join(data, 'frames-extensions.json') }
}

/** Extensões instaladas cuja pasta existe, em ordem. @param {string} home */
const presentIds = home => {
  const { nodes } = paths(home)
  return Object.keys(readExtensions(home).installed).filter(id => existsSync(path.join(nodes, id))).sort()
}

/** Quais extensões têm as bibliotecas no Python deste motor (base.libs, uma por linha). @param {string} work */
const libsFile = work => path.join(work, 'base.libs')

/** @param {string} work @param {string[]} ids */
const writeLibs = (work, ids) => writeFileSync(libsFile(work), ids.join('\n'))

/** @param {string} home @returns {ExtState} */
export function readExtensions(home) {
  try {
    const s = JSON.parse(readFileSync(paths(home).state, 'utf8'))
    return { installed: s.installed && typeof s.installed === 'object' ? s.installed : {}, last: typeof s.last === 'string' ? s.last : null }
  } catch {
    return { installed: {}, last: null } // nenhuma instalada ainda
  }
}

/** @param {string} home @param {ExtState} state */
const writeExtensions = (home, state) => {
  mkdirSync(path.dirname(paths(home).state), { recursive: true })
  writeFileSync(paths(home).state, JSON.stringify(state, null, 2))
}

/** @param {string} id */
const byId = id => {
  const ext = EXTENSIONS.find(e => e.id === id)
  if (!ext) throw new Error(tr('This extension is not on the FramesUI list.'))
  return ext
}

/**
 * Opções do motor: desliga toda extensão e libera só as ligadas cuja impressão digital bate com a versão revisada.
 * skip: deixa estas de fora (modo seguro). Antes de ligar, apaga o cache de bytecode delas (o motor lê o código-fonte).
 * @param {string} home @param {{ skip?: string[], list?: Extension[] }} [opts]
 */
export function extensionArgs(home, { skip = [], list = EXTENSIONS } = {}) {
  const state = readExtensions(home)
  /** @type {string[]} */
  const ok = []
  /** @type {string[]} */
  const refused = []
  for (const ext of list) {
    if (!state.installed[ext.id]?.enabled || skip.includes(ext.id)) continue
    const dir = path.join(paths(home).nodes, ext.id)
    try {
      if (packDigest(dir) !== ext.digest) throw new Error('mudou')
      for (const cache of pycacheDirs(dir)) rmSync(cache, { recursive: true, force: true })
      ok.push(ext.id)
    } catch {
      refused.push(ext.id) // código diferente do revisado (ou sumiu): não liga
    }
  }
  return { args: ['--disable-all-custom-nodes', ...(ok.length ? ['--whitelist-custom-nodes', ...ok] : [])], ok, refused }
}

/** @param {string} dir @returns {string[]} */
function pycacheDirs(dir) {
  /** @type {string[]} */
  const out = []
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    if (!lstatSync(full).isDirectory()) continue
    if (name === '__pycache__') out.push(full)
    else out.push(...pycacheDirs(full))
  }
  return out
}

/**
 * Liga o motor com as extensões ligadas; se não ligar, tenta sem a última ligada e, por fim, sem nenhuma (modo seguro).
 * As que ficaram de fora numa tentativa que deu certo são desligadas (senão o motor falharia de novo na próxima abertura).
 * @template T
 * @param {string} home @param {(args: string[]) => Promise<T>} start @param {(line: string) => void} log
 * @param {{ list?: Extension[] }} [opts]
 * @returns {Promise<{ engine: T, args: string[], off: string[], refused: string[] }>}
 */
export async function startWithExtensions(home, start, log, { list = EXTENSIONS } = {}) {
  const state = readExtensions(home)
  const enabled = Object.keys(state.installed).filter(id => state.installed[id].enabled)
  const last = state.last && enabled.includes(state.last) && enabled.length > 1 ? [[state.last]] : []
  const tries = [[], ...last, ...(enabled.length ? [enabled] : [])]
  for (const [i, skip] of tries.entries()) {
    const ext = extensionArgs(home, { skip, list })
    try {
      const engine = await start(ext.args)
      for (const id of skip) setExtensionEnabled(home, id, false)
      return { engine, args: ext.args, off: skip, refused: ext.refused }
    } catch (err) {
      // Só o motor fechando sozinho pode ser culpa de extensão; demora (disco frio) não desliga nada.
      if (i === tries.length - 1 || !(/** @type {any} */ (err)?.exited)) throw err
      log('The engine did not start with the extensions on; trying again without them.')
    }
  }
  throw new Error(tr('The engine did not start.'))
}

/** Liga ou desliga uma extensão instalada (vale ao religar o motor). @param {string} home @param {string} id @param {boolean} on */
export function setExtensionEnabled(home, id, on) {
  const state = readExtensions(home)
  if (!state.installed[id]) throw new Error(tr('This extension is not installed.'))
  state.installed[id].enabled = on
  if (on) state.last = id
  writeExtensions(home, state)
}

/** Linhas aceitas no requirements.txt: só nome de pacote com versão (nada de link, git, índice ou opção do pip). */
const REQUIREMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*(\[[A-Za-z0-9,._-]+\])?\s*((===?|!=|<=?|>=?|~=)\s*[A-Za-z0-9.*+!_-]+\s*,?\s*)*(;[^#]*)?$/

/** Bibliotecas que a extensão pede, conferidas linha a linha. @param {string} dir */
export function requirementsOf(dir) {
  const file = path.join(dir, 'requirements.txt')
  if (!existsSync(file)) return []
  const lines = readFileSync(file, 'utf8').split(/\r?\n/).map(l => l.replace(/#.*/, '').trim()).filter(Boolean)
  const bad = lines.find(l => !REQUIREMENT.test(l))
  if (bad) throw new Error(tr('The extension asks for a non-standard library: "{0}".', bad))
  return lines
}

/** O nome de uma biblioteca no jeito do uv: "Color_Matcher>=0.6" é color-matcher. @param {string} line */
const libName = line => (/^[A-Za-z0-9._-]+/.exec(line)?.[0] ?? '').replace(/[._-]+/g, '-').toLowerCase()

/**
 * As bibliotecas de uma extensão, com a versão exata e o sha256 de cada uma, inclusive das que vêm junto (libs/<id>.txt, feito por
 * scripts/extension-libs.mjs). Nenhuma: a extensão não pede biblioteca, ou saiu da lista e não liga mais.
 * @param {string} id @returns {string[]}
 */
export function lockedLibraries(id) {
  const file = new URL(`./libs/${encodeURIComponent(id)}.txt`, import.meta.url)
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split(/\r?\n(?=\S)/) : []
}

/**
 * O que falta instalar: o que o Python do motor já tem fica como está, então o PyTorch, o numpy e o resto do motor nunca são trocados.
 * @param {string} id @param {string} freeze
 */
export function missingLibraries(id, freeze) {
  const has = new Set(freeze.split(/\r?\n/).map(libName))
  return lockedLibraries(id).filter(l => !has.has(libName(l)))
}

/** Roda um comando e devolve a saída. @param {string} cmd @param {string[]} args @param {NodeJS.ProcessEnv} env */
const output = (cmd, args, env) =>
  new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env, windowsHide: true })
    let out = ''
    let err = ''
    child.stdout.setEncoding('utf8').on('data', c => (out += c))
    child.stderr.setEncoding('utf8').on('data', c => (err += c))
    child.on('error', reject)
    child.on('close', code => (code === 0 ? resolve(out) : reject(new Error(err.trim().split('\n').pop() || tr('exited with code {0}', code)))))
  })

/** Ferramentas do Python do motor (uv), já com o cache no mesmo disco. @param {string} home @param {(line: string) => void} log */
async function pythonTools(home, log) {
  const { python, work } = paths(home)
  const env = { ...process.env, UV_CACHE_DIR: path.join(home, 'cache', 'uv') }
  const uv = await ensureUv(home, log)
  mkdirSync(work, { recursive: true })
  return {
    freeze: () => /** @type {Promise<string>} */ (output(uv, ['pip', 'freeze', '--python', python], env)),
    /** Volta as bibliotecas do motor para uma foto exata. @param {string} snapshot */
    restore: async snapshot => {
      const file = path.join(work, 'restaurar.txt')
      writeFileSync(file, snapshot)
      await run(uv, ['pip', 'sync', '--python', python, file], { log, env })
    },
    /** Instala só estas, conferindo o sha256 de cada arquivo; nada é compilado aqui nem escolhido na hora. @param {string[]} libs */
    install: async libs => {
      if (!libs.length) return
      const req = path.join(work, 'pedido.txt')
      writeFileSync(req, libs.join('\n'))
      await run(uv, ['pip', 'install', '--python', python, '--no-deps', '--require-hashes', '--only-binary', ':all:', '-r', req], { log, env })
    },
  }
}

/** O pacote de uma versão exata. O tar do Linux não abre zip. @param {Pick<Extension, 'repo' | 'commit'>} ext */
export const packUrl = (ext, platform = process.platform) => new URL(`https://${HOST}/${ext.repo}/${platform === 'win32' ? 'zip' : 'tar.gz'}/${ext.commit}`)

/**
 * Abre o pacote numa pasta. A ajuda para a interface web do motor (web/docs), que o app não mostra, fica de fora: na Prompt Control ela
 * tem links simbólicos, que o Windows não cria sem permissão e packDigest recusa.
 * @param {string} file @param {string} dir @param {(line: string) => void} log
 */
export const openPack = (file, dir, log) => run(tar(), ['-xf', file, '-C', dir, '--exclude', '*/web/docs/*'], { log, env: process.env })

/**
 * Instala uma extensão da lista: baixa a versão revisada, confere a impressão digital, instala as bibliotecas com o
 * PyTorch travado e, se algo falhar, desfaz tudo (pasta e bibliotecas). A primeira instalação guarda a foto original.
 * @param {string} home @param {string} id
 * @param {{ log: (line: string) => void, step: (text: string) => void, hosts?: string[], fetchImpl?: typeof fetch }} opts
 */
export async function installExtension(home, id, { log, step, hosts = [HOST], fetchImpl = fetch }) {
  const ext = byId(id)
  const { nodes, work } = paths(home)
  const tools = await pythonTools(home, log)
  const before = await tools.freeze()
  const base = path.join(work, 'base.txt')
  if (!existsSync(base)) saveBase(home, before) // o motor como era antes de qualquer extensão

  step(tr('Downloading'))
  const url = packUrl(ext)
  if (!hosts.includes(url.hostname)) throw new Error(tr('Extensions are only downloaded from GitHub.'))
  const zip = path.join(work, `${ext.id}.zip`)
  const unpack = path.join(work, `${ext.id}.tmp`)
  rmSync(unpack, { recursive: true, force: true })
  mkdirSync(unpack, { recursive: true })
  const dest = path.join(nodes, ext.id)
  let placed = false // a pasta nova já está no lugar (só então desfazer apaga a pasta)
  try {
    const res = await fetchImpl(url, { redirect: 'follow' })
    if (!res.ok || !res.body) throw new Error(tr('GitHub answered {0}.', res.status))
    await pipeline(Readable.fromWeb(/** @type {any} */ (res.body)), createWriteStream(zip))

    step(tr('Checking the code'))
    await openPack(zip, unpack, log)
    const [inner] = readdirSync(unpack)
    const src = path.join(unpack, inner ?? '')
    if (!inner || packDigest(src) !== ext.digest) throw new Error(tr('The downloaded code is not the version FramesUI reviewed. Nothing was installed.'))
    // Biblioteca pedida que não está na lista conferida: a lista ficou para trás do código (scripts/extension-libs.mjs).
    const known = lockedLibraries(ext.id).map(libName)
    const stray = requirementsOf(src).find(l => !known.includes(libName(l)))
    if (stray) throw new Error(tr('The extension asks for a non-standard library: "{0}".', stray))

    mkdirSync(nodes, { recursive: true })
    rmSync(dest, { recursive: true, force: true }) // pasta antiga fora do estado: dá lugar à versão revisada
    renameSync(src, dest)
    placed = true

    step(tr('Installing libraries'))
    await tools.install(missingLibraries(ext.id, before))
  } catch (err) {
    // Volta ao estado de antes: sem a pasta nova e com as bibliotecas exatamente como estavam.
    if (placed) rmSync(dest, { recursive: true, force: true })
    if ((await tools.freeze().catch(() => before)) !== before) await tools.restore(before).catch(() => {})
    throw err
  } finally {
    rmSync(zip, { force: true })
    rmSync(unpack, { recursive: true, force: true })
  }
  const state = readExtensions(home)
  state.installed[ext.id] = { commit: ext.commit, enabled: true }
  state.last = ext.id
  writeExtensions(home, state)
  writeLibs(work, presentIds(home))
}

/**
 * Remove uma extensão: apaga a pasta, volta as bibliotecas do motor à foto de antes da primeira extensão
 * e reinstala só as bibliotecas das que continuam.
 * @param {string} home @param {string} id @param {{ log: (line: string) => void, step: (text: string) => void, tools?: { restore: (s: string) => Promise<void>, install: (libs: string[]) => Promise<void> } }} opts
 */
export async function removeExtension(home, id, { log, step, tools: given }) {
  byId(id)
  const { nodes, work } = paths(home)
  const state = readExtensions(home)
  rmSync(path.join(nodes, id), { recursive: true, force: true })
  delete state.installed[id]
  if (state.last === id) state.last = null
  writeExtensions(home, state)
  // A foto do Python que está aqui: depois de o motor voltar à versão anterior, a de antes da atualização. Sem foto dele, nada é
  // restaurado agora (a de outro Python estragaria este); a conferência da próxima abertura acerta (librariesStale).
  const original = baseFor(home)
  if (original === null) return
  step(tr("Restoring the engine's libraries"))
  const tools = given ?? (await pythonTools(home, log))
  await tools.restore(original)
  for (const other of Object.keys(state.installed)) {
    if (existsSync(path.join(nodes, other))) await tools.install(missingLibraries(other, original))
  }
  writeLibs(work, presentIds(home))
}

// Atualizar o motor cria um Python novo (.venv), sem as bibliotecas das extensões, e a foto base.txt continua a do motor
// antigo: as extensões perdiam os nós e remover uma voltava bibliotecas do motor antigo. A foto guarda a versão do motor
// instalado de fato (base.tag; depois de voltar para a versão anterior, é ela) e, quando muda, é refeita no Python novo e as
// bibliotecas das extensões instaladas voltam. A versão só é gravada depois que tudo voltou: se cair no meio, tenta de novo.
// Com dois motores (FRAMES_ENGINE), cada um tem o seu Python e a sua foto, e base.libs diz quais extensões têm as
// bibliotecas nele: instalar ou remover uma num motor deixa o Python do outro para trás, e ele acerta ao ligar.

/** Versão do motor instalado agora (a pasta do motor ativo). @param {string} home */
const installedVersion = home => engineVersion(enginePaths(home).engine, engineKind(process.env, home)) ?? ''

// Enquanto as bibliotecas voltam, a versão gravada é esta marca: se o app fechar no meio, a próxima abertura tenta de novo,
// partindo da foto já refeita (o Python, a essa altura, tem parte das bibliotecas das extensões).
const PENDING = 'pending'
// A marca leva a versão do motor da foto: depois de uma volta caída no meio e de o motor voltar à versão anterior, a foto não é
// deste Python (a de antes de app sem a versão na marca: PENDING sozinho).
const pendingOf = (/** @type {string} */ version) => `${PENDING}:${version}`
const isPending = (/** @type {string} */ tag) => tag === PENDING || tag.startsWith(`${PENDING}:`)

/**
 * Grava a foto das bibliotecas do motor sem extensões e a versão do motor em que foi tirada. A foto de outra versão vai para
 * base.prev: se o motor novo não ligar e voltar ao anterior, a foto dele ainda está aqui (baseFor).
 * @param {string} home @param {string} freeze @param {string} [tag]
 */
function saveBase(home, freeze, tag = installedVersion(home)) {
  const { work } = paths(home)
  mkdirSync(work, { recursive: true })
  const [base, baseTag] = [path.join(work, 'base.txt'), path.join(work, 'base.tag')]
  const old = existsSync(baseTag) ? readFileSync(baseTag, 'utf8').trim() : ''
  if (old && !isPending(old) && old !== tag && existsSync(base)) {
    copyFileSync(base, path.join(work, 'base.prev.txt'))
    writeFileSync(path.join(work, 'base.prev.tag'), old)
  }
  writeFileSync(path.join(work, 'base.txt'), freeze)
  writeFileSync(path.join(work, 'base.tag'), tag)
}

/**
 * A foto das bibliotecas do Python do motor instalado agora: a atual quando é dele (ou sem versão gravada, de antes desta versão do
 * app), a anterior quando o motor voltou para a versão de antes; null quando não há foto dele.
 * @param {string} home @returns {string | null}
 */
export function baseFor(home) {
  const { work } = paths(home)
  const read = (/** @type {string} */ name) => (existsSync(path.join(work, name)) ? readFileSync(path.join(work, name), 'utf8') : null)
  const now = installedVersion(home)
  const tag = read('base.tag')?.trim()
  if (read('base.txt') !== null && (tag === undefined || tag === now || tag === pendingOf(now))) return read('base.txt')
  if (read('base.prev.tag')?.trim() === now && read('base.prev.txt') !== null) return read('base.prev.txt')
  return null
}

/**
 * A foto das bibliotecas é de outro Python do motor, ou a volta delas ficou pela metade? Só importa com extensão instalada.
 * Sem base.tag (feita antes desta versão do app): o Python mais novo que a foto foi trocado depois dela.
 * @param {string} home
 */
export function librariesStale(home) {
  const { python, work } = paths(home)
  if (!existsSync(python)) return false
  const present = presentIds(home)
  const base = path.join(work, 'base.txt')
  // A instalação tira a foto antes da primeira biblioteca: sem foto, este Python nunca recebeu as de extensão (o outro motor instalou).
  if (!existsSync(base)) return present.length > 0
  const libs = libsFile(work)
  if (!present.length && !existsSync(libs)) return false
  const tag = path.join(work, 'base.tag')
  if (existsSync(tag)) {
    if (readFileSync(tag, 'utf8').trim() !== installedVersion(home)) return true
  } else {
    const venv = path.dirname(path.dirname(python))
    if (statSync(venv).birthtimeMs > statSync(base).mtimeMs) return true
  }
  // Extensão instalada ou removida no outro motor. Sem base.libs (antes desta versão do app), as bibliotecas acompanhavam as instaladas.
  return existsSync(libs) && readFileSync(libs, 'utf8') !== present.join('\n')
}

/**
 * Depois da conferência na abertura, com nada a refazer: grava base.libs se faltar (foto de antes desta versão do app),
 * para a troca de motor saber o que este Python tem.
 * @param {string} home
 */
export function noteLibraries(home) {
  const { work } = paths(home)
  if (existsSync(path.join(work, 'base.txt')) && !existsSync(libsFile(work))) writeLibs(work, presentIds(home))
}

/**
 * Depois de atualizar o motor: foto nova das bibliotecas (o Python novo ainda está limpo) e as bibliotecas de cada
 * extensão instalada de volta, com o PyTorch travado. A versão só é gravada no fim.
 * @param {string} home @param {{ log: (line: string) => void, tools?: { freeze: () => Promise<string>, restore: (s: string) => Promise<void>, install: (libs: string[]) => Promise<void> } }} opts
 */
export async function restoreLibraries(home, { log, tools: given }) {
  const { work } = paths(home)
  const tools = given ?? (await pythonTools(home, log))
  const tagFile = path.join(work, 'base.tag')
  const baseFile = path.join(work, 'base.txt')
  const tag = existsSync(tagFile) ? readFileSync(tagFile, 'utf8').trim() : ''
  const now = installedVersion(home)
  const prevFile = path.join(work, 'base.prev.tag')
  const prevTag = existsSync(prevFile) ? readFileSync(prevFile, 'utf8').trim() : ''
  let clean
  // A volta caiu no meio neste mesmo Python: a foto já é a dele. (Marca antiga, sem versão: só se a anterior não for deste motor.)
  if (tag === pendingOf(now) || (tag === PENDING && prevTag !== now)) clean = readFileSync(baseFile, 'utf8')
  else if (existsSync(baseFile) && tag === now) {
    // O mesmo Python, com bibliotecas de extensões que saíram no outro motor: volta à foto antes de reinstalar.
    clean = readFileSync(baseFile, 'utf8')
    await tools.restore(clean)
  } else if (prevTag === now) {
    // O motor voltou à versão de antes (o novo não ligou): este Python já tinha as bibliotecas das extensões, e a foto limpa dele é
    // a anterior. Tirar a foto agora a sujaria com elas.
    clean = readFileSync(path.join(work, 'base.prev.txt'), 'utf8')
    await tools.restore(clean)
  } else clean = await tools.freeze() // Python novo (outra versão ou o outro motor pela primeira vez): ainda limpo
  saveBase(home, clean, pendingOf(now))
  const present = presentIds(home)
  for (const id of present) await tools.install(missingLibraries(id, clean))
  saveBase(home, clean)
  writeLibs(work, present)
}
/** Extensões da lista que trazem estes nós (para "este fluxo precisa da extensão X"). @param {string[]} types */
export const extensionsFor = types => EXTENSIONS.filter(e => types.some(t => e.nodes.includes(t)))

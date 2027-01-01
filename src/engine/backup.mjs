// @ts-check
// Backup do que a pessoa fez: Histórico com as imagens e os vídeos, conversas do Agente, carrosséis, filmes, elementos, kit da marca e
// ajustes. É uma pasta comum (não um .zip): abre em qualquer lugar e não tem limite de tamanho. Modelos e motor não vão: baixam de novo.
// Restaurar junta com o que já existe e nunca apaga nem grava por cima: o nome de arquivo que se repete com outro conteúdo (cada PC
// começa do Frames_00001_) ganha outro nome, trocado também em todos os documentos.
import { createHash } from 'node:crypto'
import { constants, createReadStream, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { copyFile, readFile, statfs } from 'node:fs/promises'
import path from 'node:path'
import { withoutRequest } from './clean.mjs'
import { writeWhole } from './history.mjs'
import { inputsIn, usedIn } from './inputs.mjs'
import { keepNumbers, keptNumbers } from './names.mjs'

export const BACKUP_FORMAT = 'framesui-backup'
const MANIFEST = 'framesui-backup.json'
const FILES = ['frames-history.json', 'frames-agent.json', 'frames-settings.json', 'carousel-brand.json', 'elements.json']
const DOCS = /** @type {const} */ (['carousels', 'films'])
const MEDIA = /\.(png|jpe?g|webp|avif|gif|mp4|webm|mov|mp3|wav|flac|ogg|opus|m4a)$/i
/** Ajustes que valem em outro PC. Ficam de fora os da máquina (placa, memória, pasta) e as permissões (MCP, Wikipédia). */
const PORTABLE = /** @type {const} */ (['lang', 'translate', 'enhance', 'best', 'textModel', 'promptModel', 'autoSave', 'byMonth'])

/** @typedef {(done: number, total: number) => void} Step */

/** @param {string} file @returns {any} null se falta ou está estragado */
const readJson = file => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}
/** Só arquivo de verdade (nem pasta nem atalho) de imagem, vídeo ou som. @param {string} dir @returns {{ name: string, size: number }[]} */
const mediaIn = dir =>
  !existsSync(dir)
    ? []
    : readdirSync(dir).flatMap(name => {
        if (!MEDIA.test(name)) return []
        const s = lstatSync(path.join(dir, name))
        return s.isFile() ? [{ name, size: s.size }] : []
      })
/** @param {string} file @returns {Promise<string>} */
const digest = async file => {
  const hash = createHash('sha256')
  for await (const part of createReadStream(file)) hash.update(part)
  return hash.digest('hex')
}
const stopped = (/** @type {AbortSignal | undefined} */ signal) => {
  if (signal?.aborted) throw Object.assign(new Error('stopped'), { stopped: true })
}
const documents = (/** @type {string} */ dir) => (existsSync(dir) ? readdirSync(dir).filter(f => /^[\w-]{1,40}\.json$/.test(f)) : [])

/**
 * Copia tudo para uma pasta nova `to`. Parado ou com erro, a pasta pela metade some: backup incompleto não pode parecer completo.
 * @param {{ data: string, to: string, version: string, step?: Step, signal?: AbortSignal }} opts
 */
export async function makeBackup({ data, to, version, step = () => {}, signal }) {
  // Os documentos são lidos todos agora, antes de copiar: uma geração que termina durante a cópia fica fora do backup inteira, e não
  // com a entrada no Histórico e sem o arquivo.
  const docs = [...FILES, ...DOCS.flatMap(d => documents(path.join(data, d)).map(f => path.join(d, f)))].flatMap(f => (existsSync(path.join(data, f)) ? [{ f, body: readFileSync(path.join(data, f)) }] : []))
  const history = readJson(path.join(data, 'frames-history.json'))
  const listed = new Set((Array.isArray(history) ? history : []).map(e => e?.file))
  // A foto de partida que nada usa mais não vai; o arquivo que não tem o nome do app é da pessoa e vai sempre.
  const used = new Set(docs.flatMap(d => [...usedIn(d.body.toString('utf8'))]))
  const media = [...mediaIn(path.join(data, 'output')).filter(f => listed.has(f.name)).map(f => ({ ...f, dir: 'output' })), ...mediaIn(path.join(data, 'input')).filter(f => !inputsIn(f.name).has(f.name) || used.has(f.name.toLowerCase())).map(f => ({ ...f, dir: 'input' }))]
  const bytes = media.reduce((a, f) => a + f.size, 0)
  const disk = await statfs(path.dirname(to))
  if (disk.bavail * disk.bsize < bytes + 50_000_000) throw Object.assign(new Error('no space'), { needs: bytes })
  mkdirSync(to) // já existe: erro, nunca por cima
  try {
    for (const d of ['output', 'input', ...DOCS]) mkdirSync(path.join(to, d))
    let done = 0
    let results = 0
    for (const f of media) {
      stopped(signal)
      try {
        await copyFile(path.join(data, f.dir, f.name), path.join(to, f.dir, f.name))
        if (f.dir === 'output') results++
      } catch (err) {
        // Apagado pela pessoa durante o backup: fica de fora. Qualquer outro erro para tudo.
        if (existsSync(path.join(data, f.dir, f.name))) throw err
      }
      step((done += f.size), bytes)
    }
    stopped(signal)
    for (const { f, body } of docs) writeFileSync(path.join(to, f), body)
    const output = path.join(data, 'output')
    if (existsSync(output)) keepNumbers(path.join(to, 'output'), keptNumbers(output))
    // Por último: sem este arquivo, a pasta não é um backup.
    writeFileSync(path.join(to, MANIFEST), JSON.stringify({ format: BACKUP_FORMAT, version: 1, app: version, at: Date.now(), results, bytes }))
    return { folder: to, results, bytes }
  } catch (err) {
    rmSync(to, { recursive: true, force: true })
    throw err
  }
}

/** O que há num backup, ou null se a pasta não é um. @param {string} from */
export function readBackup(from) {
  const m = readJson(path.join(from, MANIFEST))
  if (m?.format !== BACKUP_FORMAT || m.version !== 1) return null
  const agent = readJson(path.join(from, 'frames-agent.json'))
  return {
    at: Number(m.at) || 0,
    results: Number(m.results) || 0,
    chats: Array.isArray(agent?.chats) ? agent.chats.length : 0,
    documents: DOCS.reduce((a, d) => a + documents(path.join(from, d)).length, 0),
  }
}

/** Troca nomes de arquivo num documento inteiro: o nome sozinho, também como chave (os cortes e as marcas de um filme) e dentro do que fez o desenho do fim de um plano (`key`, de endKey) ou do trecho da música de um vídeo (`part` e `ok`), com a pasta que o motor lê ("a.png [output]") ou no fim de um endereço frames://. @param {any} v @param {Map<string, string>} names @returns {any} */
export function renameIn(v, names) {
  if (!names.size) return v
  if (typeof v === 'string') {
    if (names.has(v)) return names.get(v)
    const folder = /^(.+)( \[(?:output|input)\])$/.exec(v)
    if (folder) return (names.get(folder[1]) ?? folder[1]) + folder[2]
    const url = /^(frames:\/\/(?:output|input)\/)([^/?#]+)$/.exec(v)
    if (!url) return v
    try {
      const to = names.get(decodeURIComponent(url[2]))
      return to ? url[1] + encodeURIComponent(to) : v
    } catch {
      return v
    }
  }
  if (Array.isArray(v)) return v.map(x => renameIn(x, names))
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [names.get(k) ?? k, ['key', 'part', 'ok'].includes(k) && typeof x === 'string' ? x.split('|').map(s => names.get(s) ?? s).join('|') : renameIn(x, names)]))
  return v
}

/** Junta duas listas por id; o que já está aqui vence. @param {any[]} here @param {any[]} there */
const joined = (here, there) => {
  const ids = new Set(here.map(x => x?.id))
  return [...here, ...there.filter(x => typeof x?.id === 'string' && !ids.has(x.id))]
}
/** O mesmo arquivo, conferido pelo conteúdo. @param {string} a @param {string} b */
const sameFile = async (a, b) => {
  try {
    const s = lstatSync(a)
    return s.isFile() && path.extname(a).toLowerCase() === path.extname(b).toLowerCase() && s.size === lstatSync(b).size && (await digest(a)) === (await digest(b))
  } catch {
    return false // não existe aqui, ou não abre
  }
}
/** A cópia da pasta de resultados: igual ao resultado, ou ele sem o pedido dentro (clean.mjs). @param {string} copy @param {string} result */
const isCopy = async (copy, result) => {
  // O backup pode ter vindo de outra pessoa: um endereço de rede ali faria o Windows se apresentar àquele computador só de olhar o arquivo.
  if (process.platform === 'win32' && !/^[a-zA-Z]:[\\/]/.test(copy)) return false
  if (await sameFile(copy, result)) return true
  try {
    return lstatSync(copy).isFile() && path.extname(copy).toLowerCase() === path.extname(result).toLowerCase() && lstatSync(copy).size <= lstatSync(result).size && (await readFile(copy)).equals(withoutRequest(await readFile(result)))
  } catch {
    return false
  }
}
const array = (/** @type {unknown} */ v) => (Array.isArray(v) ? v : [])

/**
 * Traz um backup para cá, juntando. Parado ou com erro durante a cópia, os arquivos copiados saem e nada muda.
 * @param {{ data: string, from: string, maxChats: number, maxMemory: number, maxElements: number, step?: Step, signal?: AbortSignal }} opts
 * @returns {Promise<{ results: number, chats: number, documents: number, settings: Record<string, unknown> }>} o que entrou de novo;
 *   settings: os ajustes que valem em outro PC (quem grava é o main, pelo parseSettings)
 */
export async function restoreBackup({ data, from, maxChats, maxMemory, maxElements, step = () => {}, signal }) {
  if (!readBackup(from)) throw new Error('not a backup')
  const files = ['output', 'input'].flatMap(dir => mediaIn(path.join(from, dir)).map(f => ({ ...f, dir })))
  const bytes = files.reduce((a, f) => a + f.size, 0)
  /** @type {Map<string, string>} */
  const names = new Map()
  /** @type {string[]} */
  const copied = []
  mkdirSync(data, { recursive: true })
  const disk = await statfs(data)
  const missing = files.filter(f => !existsSync(path.join(data, f.dir, f.name))).reduce((a, f) => a + f.size, 0)
  if (disk.bavail * disk.bsize < missing + 50_000_000) throw Object.assign(new Error('no space'), { needs: missing })
  try {
    let done = 0
    for (const f of files) {
      stopped(signal)
      const source = path.join(from, f.dir, f.name)
      const dir = path.join(data, f.dir)
      mkdirSync(dir, { recursive: true })
      const { name: stem, ext } = path.parse(f.name)
      /** @type {string | undefined} */
      let hash
      for (let n = 0; ; n++) {
        const name = n ? `${stem}_b${n}${ext}` : f.name
        const to = path.join(dir, name)
        if (!existsSync(to)) {
          copied.push(to)
          await copyFile(source, to, constants.COPYFILE_EXCL)
        } else if (lstatSync(to).size !== f.size || (hash ??= await digest(source)) !== (await digest(to))) continue
        if (n) names.set(f.name, name)
        break
      }
      step((done += f.size), bytes)
    }
    stopped(signal)
  } catch (err) {
    for (const f of copied) rmSync(f, { force: true })
    throw err
  }
  const kept = path.join(from, 'output')
  if (existsSync(kept) && keptNumbers(kept).length) {
    mkdirSync(path.join(data, 'output'), { recursive: true })
    keepNumbers(path.join(data, 'output'), keptNumbers(kept))
  }
  const there = (/** @type {string} */ f) => renameIn(readJson(path.join(from, f)), names)

  // A cópia da pasta de resultados era de outro PC: só vale se for este mesmo arquivo. Apagar com as cópias levaria outro embora.
  const incoming = array(there('frames-history.json')).filter(e => typeof e?.file === 'string' && e.file === path.basename(e.file))
  /** @type {Set<string>} */
  const copies = new Set()
  for (const e of incoming) if (typeof e.saved === 'string' && (await isCopy(e.saved, path.join(data, 'output', e.file)))) copies.add(e.file)

  // Os documentos: lidos e gravados de uma vez só, sem espera no meio, para uma geração que termina agora não se perder.
  const historyFile = path.join(data, 'frames-history.json')
  const here = readJson(historyFile)
  if (here === null && existsSync(historyFile)) await copyFile(historyFile, `${historyFile}.bad`)
  // Entrada daqui cujo arquivo tinha sumido e voltou agora: é a mesma (a hora bate), ou o nome é de outro resultado e vale a do backup.
  const returned = new Set(copied.filter(f => path.dirname(f) === path.join(data, 'output')).map(f => path.basename(f)))
  const theirs = new Map(incoming.map(e => [e.file, e]))
  const mine = array(readJson(historyFile)).filter(e => !returned.has(e?.file) || !theirs.has(e.file) || theirs.get(e.file).at === e.at)
  const again = mine.filter(e => returned.has(e?.file)).length
  const have = new Set(mine.map(e => e?.file))
  const added = incoming
    .filter(e => !have.has(e.file) && existsSync(path.join(data, 'output', e.file)))
    .map(({ saved, ...e }) => (copies.has(e.file) ? { ...e, saved } : e))
    .map(e => ({ ...e, prompt: String(e.prompt ?? ''), model: String(e.model ?? '') }))
  if (added.length) writeWhole(historyFile, JSON.stringify([...mine, ...added].sort((a, b) => (b.at || 0) - (a.at || 0))))

  const agentFile = path.join(data, 'frames-agent.json')
  const [agent, agentThere] = [readJson(agentFile), there('frames-agent.json')]
  const chats = array(agent?.chats)
  // As daqui ficam todas; do backup entram as mais novas que ainda couberem.
  const newest = (/** @type {any} */ a, /** @type {any} */ b) => (b.at || 0) - (a.at || 0)
  const more = joined(chats, array(agentThere?.chats).filter(x => Array.isArray(x?.turns))).slice(chats.length).sort(newest).slice(0, Math.max(0, maxChats - chats.length))
  const allChats = [...chats, ...more].sort(newest)
  if (agentThere) writeWhole(agentFile, JSON.stringify({ memory: [...new Set([...array(agent?.memory), ...array(agentThere.memory)])].slice(0, maxMemory), chats: allChats }))

  let docs = 0
  for (const d of DOCS)
    for (const f of documents(path.join(from, d))) {
      const doc = there(path.join(d, f))
      if (!doc || typeof doc !== 'object' || `${doc.id}.json` !== f || existsSync(path.join(data, d, f))) continue
      mkdirSync(path.join(data, d), { recursive: true })
      writeWhole(path.join(data, d, f), JSON.stringify(doc))
      docs++
    }
  const elements = there('elements.json')
  if (Array.isArray(elements)) writeWhole(path.join(data, 'elements.json'), JSON.stringify(joined(array(readJson(path.join(data, 'elements.json'))), elements).slice(0, maxElements)))
  const brand = there('carousel-brand.json')
  if (brand && !existsSync(path.join(data, 'carousel-brand.json'))) writeWhole(path.join(data, 'carousel-brand.json'), JSON.stringify(brand))

  const settings = readJson(path.join(from, 'frames-settings.json')) ?? {}
  return {
    results: added.length + again,
    chats: more.length,
    documents: docs,
    settings: Object.fromEntries(PORTABLE.filter(k => k in settings).map(k => [k, settings[k]])),
  }
}

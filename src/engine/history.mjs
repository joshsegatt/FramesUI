// @ts-check
// Histórico das gerações: um JSON só, sem limite de itens, gravado de um jeito que uma queda de luz no meio não estraga.
// A lista fica na memória e só é relida se o arquivo mudou por fora (restaurar um backup).
// shortcut: o arquivo inteiro é regravado a cada geração (~1,4 KB por item); trocar por banco quando passar de dezenas de milhares.
import { copyFileSync, existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { tr } from '../i18n.mjs'
import { pngText } from '../renderer/flow/import.mjs'
import { imageSize } from './batch.mjs'

/**
 * Uma geração no histórico. graph é o pedido exato que foi ao motor, engine a versão dele e params as configurações da tela:
 * com isso o resultado pode ser refeito, variado ou aberto no editor de nós. english: o que o modelo recebeu, quando o texto foi traduzido
 * ou melhorado (enhanced: true, Melhorar o pedido); best: a escolhida no Melhor resultado, com os itens que o modelo de visão
 * conferiu (passed na mesma ordem) e quantas opções havia.
 * Edição: mask é a pintura (na pasta de entrada) e startSize o tamanho da original, para editar de novo com outra seed.
 * Expandir e Trocar a luz: o pedido de cada uma (formato, luz, o texto da pessoa e o que foi ao modelo), para refazer com outra seed.
 * @typedef {{ file: string, prompt: string, english?: string, enhanced?: boolean, seed: number, steps: number, cfg: number, width: number, height: number, model: string, seconds: number, at: number,
 *   fav?: boolean, kind?: 'video' | 'audio', lyrics?: string, tool?: 'upscale' | 'cutout' | 'edit' | 'loop' | 'expand' | 'relight' | 'backdrop' | 'speak' | 'cloud' | 'photo' | 'frame' | 'extend', cost?: number | null, mask?: string | null,
 *   expand?: { format: import('./expand.mjs').ExpandFormat, anchor?: import('./expand.mjs').ExpandAnchor, text: string, english?: string }, light?: { name: import('./relight.mjs').Light | null, text: string, english?: string, from?: import('./relight.mjs').LightFrom }, startSize?: [number, number], factor?: 2 | 4, duration?: number, graph?: Record<string, unknown>, engine?: string, params?: Record<string, unknown>, startImage?: string | null, parent?: string, carousel?: string, slide?: number, director?: string, shot?: number, cuts?: number, timeline?: import('./timeline.mjs').Timeline, sound?: import('./filmsound.mjs').SoundWay, captions?: { from: number, to: number, text: string }[], contact?: number, order?: string,
 *   backdrop?: { kind: import('./backdrop.mjs').Backdrop, color?: string, text?: string, english?: string },
 *   saved?: string, changed?: string, smaller?: import('./smaller.mjs').Smaller[], best?: { of: number, checks: string[], passed: boolean[], text?: { want: string, read: string | null }[] }, lettering?: { text: string, read: string | null, ok: boolean | null, tries: number } }} Entry
 */

/** O pedido ao motor, guardado como texto: é o grosso do arquivo, e só a aba Fluxo o lê (graphOf). Símbolo: segue em `{ ...e }` e não vai à tela. */
const GRAPH = Symbol('graph')
/** Uma cópia do item com o pedido em texto; o item novo passa pelo JSON, para ficar igual ao do disco. @param {Entry} item @returns {Entry} */
const pack = item => {
  if (GRAPH in item && !item.graph) return { ...item }
  const { graph, ...e } = item
  return Object.assign(JSON.parse(JSON.stringify(e)), { [GRAPH]: graph ? JSON.stringify(graph) : '' })
}
/** O item como vai para o arquivo. @param {any} e um item do pack */
const lineOf = e => (e[GRAPH] ? `${JSON.stringify(e).slice(0, -1)},"graph":${e[GRAPH]}}` : JSON.stringify(e))
/** O pedido ao motor de um item do Histórico. @param {Entry} e @returns {Record<string, any> | undefined} */
export const graphOf = e => e.graph ?? (/** @type {any} */ (e)[GRAPH] ? JSON.parse(/** @type {any} */ (e)[GRAPH]) : undefined)

/** A última lista lida ou gravada de cada arquivo, e a marca do arquivo naquela hora. @type {Map<string, { stamp: string, list: Entry[] }>} */
const cache = new Map()
/** @param {string} file */
const stampOf = file => {
  const s = statSync(file, { bigint: true, throwIfNoEntry: false })
  return s ? `${s.ino} ${s.size} ${s.mtimeNs}` : ''
}

/** O texto do arquivo; undefined só se ele não existe. Preso por outro programa, espera meio segundo e avisa. @param {string} file @param {() => string} why */
function readHeld(file, why) {
  for (let tries = 5; ; tries--) {
    try {
      return readFileSync(file, 'utf8')
    } catch (err) {
      if (/** @type {NodeJS.ErrnoException} */ (err).code === 'ENOENT') return undefined
      if (!tries) throw new Error(why())
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100)
    }
  }
}

/**
 * O que um arquivo de dados da pessoa guarda; undefined se ele ainda não existe. Preso por outro programa é erro, nunca vazio: a gravação
 * seguinte poria o vazio por cima. Estragado vale como vazio, mas fica guardado ao lado (.bad).
 * @param {string} file @returns {any}
 */
export function readSaved(file) {
  const text = readHeld(file, () => tr('{0} could not be read: another program is using it. Nothing was lost. Try again in a moment.', path.basename(file)))
  if (text === undefined) return undefined
  try {
    return JSON.parse(text)
  } catch {
    copyFileSync(file, `${file}.bad`)
    return undefined
  }
}

/** Tudo o que o arquivo guarda, inclusive o que não está mais na pasta de saída. @param {string} file @returns {Entry[]} */
function readAll(file) {
  const stamp = stampOf(file)
  const kept = cache.get(file)
  if (kept && kept.stamp === stamp) return kept.list
  // Só arquivo que não existe é "sem histórico ainda". Preso por outro programa (antivírus, nuvem) e lido como vazio, a próxima geração
  // gravaria por cima uma lista de um item só.
  const text = readHeld(file, () => tr('Your History could not be read: another program is using its file. Nothing was lost. Close that program and open FramesUI again.'))
  if (text === undefined) return []
  /** @type {Entry[]} */
  let list
  try {
    list = JSON.parse(text)
    if (!Array.isArray(list)) throw new Error('not a list')
  } catch {
    // Arquivo estragado: a próxima geração grava por cima, então ele é guardado ao lado para dar para recuperar.
    copyFileSync(file, `${file}.bad`)
    return []
  }
  // Uma linha estragada (null, texto solto) não pode levar as outras: ela sai, e o arquivo de antes fica guardado ao lado. Sem isto o
  // Histórico não abria, e nenhuma geração nova era gravada.
  const good = list.filter(e => !!e && typeof e === 'object' && typeof e.file === 'string')
  if (good.length < list.length) {
    copyFileSync(file, `${file}.bad`)
    list = good
  }
  // Acabou de sair do JSON: só troca o pedido por texto.
  list = list.map(({ graph, ...e }) => Object.assign(e, { [GRAPH]: graph ? JSON.stringify(graph) : '' }))
  cache.set(file, { stamp, list })
  return list
}

/** Os nomes na pasta de saída, ou null se não dá para ler agora (antivírus, disco saindo). @param {string} outputDir */
const filesIn = outputDir => {
  try {
    return new Set(readdirSync(outputDir))
  } catch {
    return null
  }
}

/**
 * O Histórico, só com o que ainda existe na pasta de saída (com a pasta fora do ar, a lista inteira). São cópias: mudar um item não
 * muda o Histórico. O pedido ao motor vem por graphOf.
 * @param {string} file @param {string} outputDir @returns {Entry[]}
 */
export function readEntries(file, outputDir) {
  const list = readAll(file)
  const have = filesIn(outputDir)
  return (have ? list.filter(e => have.has(e.file)) : list).map(e => ({ ...e }))
}

/** Configurações da tela, como vieram: só objeto simples e pequeno vai para o histórico. @param {unknown} p */
export const keepParams = p => {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return undefined
  const json = JSON.stringify(p)
  return json.length <= 20_000 ? JSON.parse(json) : undefined
}

/**
 * Grava a lista que a tela vê sem perder o que sumiu da pasta (disco solto, arquivo movido): essas entradas continuam no arquivo,
 * escondidas, e voltam com o favorito quando o resultado voltar. removed: o que a pessoa apagou pelo app, que sai de vez.
 * @param {string} file @param {string} outputDir @param {Entry[]} list @param {string[]} [removed]
 */
export function saveEntries(file, outputDir, list, removed = []) {
  const have = filesIn(outputDir)
  const known = new Set([...list.map(e => e.file), ...removed])
  const gone = have ? readAll(file).filter(e => !have.has(e.file) && !known.has(e.file)) : []
  writeEntries(file, gone.length ? [...list, ...gone].sort((a, b) => (b.at || 0) - (a.at || 0)) : list)
}

/** Arquivos que já têm a cópia desta abertura. @type {Set<string>} */
const copied = new Set()
/** @param {string} file @param {Entry[]} list */
export function writeEntries(file, list) {
  // Antes da primeira gravação de cada abertura, o arquivo de antes fica ao lado (só se ele está inteiro: a lista dele é a da memória).
  if (!copied.has(file) && cache.has(file) && cache.get(file)?.stamp === stampOf(file)) {
    try {
      copyFileSync(file, `${file}.bak`)
    } catch {} // presa por outro programa: guardar o resultado novo importa mais
  }
  copied.add(file)
  const packed = list.map(pack)
  cache.delete(file)
  writeWhole(file, `[${packed.map(lineOf).join(',')}]`)
  cache.set(file, { stamp: stampOf(file), list: packed })
}

/** Grava ao lado e troca no fim: o arquivo de antes só sai quando o novo está inteiro. @param {string} file @param {string} text */
export function writeWhole(file, text) {
  writeFileSync(`${file}.new`, text)
  try {
    renameSync(`${file}.new`, file)
  } catch {
    writeFileSync(file, text) // antivírus ou outro programa segurando o arquivo: grava direto
  }
}

/**
 * Imagem com transparência: PNG com alfa no tipo de cor (cinza ou cor com alfa) ou com o bloco tRNS (paleta, cinza ou cor com uma
 * cor transparente), e WEBP com alfa (VP8X com a marca de alfa, ou VP8L com o bit de alfa). JPEG e WEBP com perda simples, não.
 * @param {Uint8Array} bytes
 */
export function hasAlpha(bytes) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length)
  if (b.length > 25 && b.readUInt32BE(0) === 0x89504e47) {
    if (b[25] === 4 || b[25] === 6) return true
    // Os blocos até a imagem: tRNS sempre vem antes do primeiro IDAT.
    for (let at = 8; at + 8 <= b.length; ) {
      const size = b.readUInt32BE(at)
      const kind = b.toString('latin1', at + 4, at + 8)
      if (kind === 'tRNS') return true
      if (kind === 'IDAT' || kind === 'IEND') return false
      at += 12 + size
    }
    return false
  }
  if (b.length > 24 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const kind = b.toString('latin1', 12, 16)
    if (kind === 'VP8X') return (b[20] & 0x10) !== 0
    if (kind === 'VP8L') return ((b.readUInt32LE(21) >>> 28) & 1) === 1
  }
  return false
}

/** Largura e altura de um PNG, lidas do cabeçalho. @param {Uint8Array} bytes */
export const pngSize = bytes => {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(bytes.length, 32))
  return b.length > 24 && b.readUInt32BE(0) === 0x89504e47 ? [b.readUInt32BE(16), b.readUInt32BE(20)] : [0, 0]
}

/** O mesmo de um GIF (o Video Combine da VideoHelperSuite grava assim). @param {Uint8Array} bytes */
const gifSize = bytes => {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(bytes.length, 10))
  return b.length === 10 && b.toString('latin1', 0, 3) === 'GIF' ? [b.readUInt16LE(6), b.readUInt16LE(8)] : [0, 0]
}

/** O mesmo de um AVIF (a Image Saver grava assim): a caixa ispe, no começo do arquivo. @param {Uint8Array} bytes */
const avifSize = bytes => {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length)
  const at = b.toString('latin1', 4, 8) === 'ftyp' ? b.indexOf('ispe', 0, 'latin1') : -1
  return at > 0 && at + 16 <= b.length ? [b.readUInt32BE(at + 8), b.readUInt32BE(at + 12)] : [0, 0]
}

/** Largura e altura de uma imagem que um nó salvou, em qualquer tipo que o app mostra. @param {string} file @param {Uint8Array} bytes */
const savedSize = (file, bytes) => {
  if (/\.gif$/i.test(file)) return gifSize(bytes)
  if (/\.avif$/i.test(file)) return avifSize(bytes)
  const size = imageSize(bytes)
  return size ? [size.width, size.height] : [0, 0]
}

/** Primeiro valor de um campo com esse nome em qualquer nó do pedido. @param {Record<string, any>} prompt @param {string[]} names */
export const firstValue = (prompt, names) => {
  for (const node of Object.values(prompt)) for (const n of names) if (n in node.inputs && !Array.isArray(node.inputs[n])) return node.inputs[n]
}

export const isVideoFile = (/** @type {string} */ name) => /\.(mp4|webm|mov)$/i.test(name)

const ENCODER = /TextEncode/
/** O texto de um nó que lê o pedido (`text` no CLIPTextEncode, `prompt` nos leitores de modelo novo, como o do Qwen-Image 2.1). */
const textIn = (/** @type {any} */ node) => [node?.inputs?.text, node?.inputs?.prompt].find(v => typeof v === 'string' && v.trim())

/**
 * O pedido escrito, lido do grafo: segue a entrada positiva do amostrador até o nó que lê o texto (passando por guia, referência e
 * afins); sem amostrador que leve a ele, o primeiro leitor de texto; por fim, o primeiro campo `text`. O `prompt` solto não serve:
 * o TextGenerate também tem um. @param {Record<string, any>} graph @returns {string | undefined}
 */
export function promptOf(graph) {
  for (const node of Object.values(graph)) {
    let at = node?.inputs?.positive
    for (let hop = 0; Array.isArray(at) && hop < 8; hop++) {
      const up = graph[at[0]]
      if (!up) break
      if (ENCODER.test(up.class_type ?? '') && textIn(up)) return textIn(up)
      at = up.inputs?.conditioning ?? up.inputs?.positive
    }
  }
  for (const node of Object.values(graph)) if (ENCODER.test(node?.class_type ?? '') && textIn(node)) return textIn(node)
  const text = firstValue(graph, ['text'])
  return text === undefined ? undefined : String(text)
}

/**
 * Entrada a partir só do pedido que foi ao motor (aba Fluxo e itens recuperados): texto, seed e tamanho saem dos nós.
 * @param {{ file: string, bytes: Uint8Array, graph: Record<string, any>, seconds: number, at: number, untitled: string }} r @returns {Entry}
 */
export function entryFromGraph({ file, bytes, graph, seconds, at, untitled }) {
  const video = isVideoFile(file)
  // Vídeo: tamanho e duração do que foi pedido ao motor (o arquivo não é PNG).
  const [width, height] = video ? [Number(firstValue(graph, ['width']) ?? 0), Number(firstValue(graph, ['height']) ?? 0)] : savedSize(file, bytes)
  const frames = Number(firstValue(graph, ['length']))
  const fps = Number(firstValue(graph, ['fps', 'frame_rate']))
  return {
    ...(video ? { kind: /** @type {const} */ ('video'), ...(frames > 0 && fps > 0 ? { duration: Math.round((frames / fps) * 10) / 10 } : {}) } : {}),
    file,
    prompt: promptOf(graph) ?? untitled,
    seed: Number(firstValue(graph, ['seed', 'noise_seed']) ?? 0),
    steps: Number(firstValue(graph, ['steps']) ?? 0),
    cfg: Number(firstValue(graph, ['cfg']) ?? 0),
    width,
    height,
    model: String(firstValue(graph, ['ckpt_name', 'unet_name']) ?? ''),
    seconds,
    at,
    graph,
  }
}

/** Um PNG com os textos de outro (o pedido que o motor grava dentro do arquivo). @param {Uint8Array} from @param {Uint8Array} to @returns {Buffer} */
export function withTextOf(from, to) {
  const [a, b] = [from, to].map(p => Buffer.from(p.buffer, p.byteOffset, p.length))
  const texts = []
  for (let at = 8; at + 12 <= a.length; at += 12 + a.readUInt32BE(at)) if (/^[tiz](TX|EX)t$/.test(a.toString('latin1', at + 4, at + 8))) texts.push(a.subarray(at, at + 12 + a.readUInt32BE(at)))
  // Logo depois do cabeçalho: 8 bytes de assinatura e 25 do IHDR.
  return Buffer.concat([b.subarray(0, 33), ...texts, b.subarray(33)])
}

/** O pedido que o motor grava dentro do arquivo: texto do PNG ou etiqueta "prompt" do MP4. @param {Uint8Array} bytes @returns {Record<string, any> | null} */
export function graphInFile(bytes) {
  try {
    let raw = pngText(bytes).prompt
    if (!raw) {
      const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length)
      const key = b.indexOf('mdtaprompt')
      const data = key < 0 ? -1 : b.indexOf('data', key + 10)
      if (data < 0) return null
      raw = b.toString('utf8', data + 12, data - 4 + b.readUInt32BE(data - 4)) // tamanho do bloco logo antes do nome dele
    }
    const graph = JSON.parse(raw)
    return Object.values(graph).every((/** @type {any} */ n) => n?.inputs && typeof n.inputs === 'object') ? graph : null
  } catch {
    return null
  }
}

/** Marca de que a pessoa já apagou pelo app: o que falta na lista falta de propósito. @param {string} file o arquivo do histórico */
const clearedMark = file => `${file}.cleared`
/** @param {string} file */
export const markCleared = file => writeFileSync(clearedMark(file), '')
/**
 * Se a abertura pode procurar resultados fora da lista (recoverCut): sim até a pessoa apagar algo pelo app; depois, só com o arquivo
 * do histórico sumido ou estragado. Sem isso, apagar tudo trazia de volta os arquivos soltos da pasta (versões que o Histórico nunca
 * mostrou), porque o item mais velho da lista muda.
 * @param {string} file
 */
export function mayRecover(file) {
  if (!existsSync(clearedMark(file))) return true
  try {
    return !Array.isArray(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    return true
  }
}

/**
 * Até a 0.3.0 o histórico guardava só 500 itens e apagava os mais velhos. Traz de volta os resultados do Frames que estão na pasta
 * de saída e são mais velhos que o item mais velho do histórico (ou todos, se ele estragou). Roda a cada abertura: sem nada
 * a recuperar, só olha os nomes e as datas dos arquivos fora da lista.
 * Favorito e configurações da tela não estão no arquivo: esses não voltam.
 * @param {Entry[]} list @param {string} outputDir @param {string} untitled @returns {Entry[]} os recuperados, do mais novo ao mais velho
 */
export function recoverCut(list, outputDir, untitled) {
  const have = new Set(list.map(e => e.file))
  const oldest = Math.min(...list.map(e => e.at || Infinity))
  /** @type {Entry[]} */
  const found = []
  for (const file of readdirSync(outputDir)) {
    if (!/^Frames.*\.(png|mp4)$/i.test(file) || have.has(file)) continue
    const at = statSync(path.join(outputDir, file)).mtimeMs
    if (at >= oldest) continue
    const bytes = new Uint8Array(readFileSync(path.join(outputDir, file)))
    const graph = graphInFile(bytes)
    if (graph) found.push(entryFromGraph({ file, bytes, graph, seconds: 0, at: Math.round(at), untitled }))
  }
  return found.sort((a, b) => b.at - a.at)
}

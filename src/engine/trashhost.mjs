// @ts-check
// Apagar do Histórico, o lado do app: um resultado ou vários vão para a Lixeira, e Desfazer (recycle.mjs) os traz de volta com a entrada
// inteira. A foto de onde ele saiu vai junto, se nada mais a usa (inputs.mjs). O processo principal (main.mjs) entrega aqui o Histórico.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { shell } from 'electron'
import { inEnglish, tr } from '../i18n.mjs'
import { bool, list, obj, str } from './actions.mjs'
import { graphOf, markCleared } from './history.mjs'
import { inputsIn, usedIn } from './inputs.mjs'
import { keepNumbers } from './names.mjs'
import { restoreFiles } from './recycle.mjs'

/** @typedef {import('./history.mjs').Entry} Entry */

/**
 * Registra as ações de apagar e desfazer.
 * @param {{
 *   data: string, inputDir: string, jobs: Map<string, unknown>, historyFile: string, readHistory: () => Entry[], writeHistory: (list: Entry[], removed?: string[]) => void, forScreen: (list: Entry[]) => unknown,
 *   outputFile: (name: unknown) => string, writeLog: (line: string) => void, send: (channel: string, payload: unknown) => void,
 *   action: (channel: string, def: any, fn: (input: any) => any) => void,
 * }} deps
 */
export function trashHost({ data, inputDir, jobs, historyFile, readHistory, writeHistory, forScreen, outputFile, writeLog, send, action }) {
  /** Para a Lixeira. O vídeo que acabou de sair da tela pode segurar o arquivo por um instante: tenta de novo antes de desistir. @param {string} file */
  async function toTrash(file) {
    for (let tries = 0; ; tries++) {
      try {
        return await shell.trashItem(file)
      } catch (err) {
        if (tries >= 3 || !existsSync(file)) throw err
        await new Promise(done => setTimeout(done, 300))
      }
    }
  }

  /**
   * O que saiu do Histórico desde a abertura, para o Desfazer: a entrada inteira (com o pedido ao motor, que a tela não tem) e se a
   * cópia da pasta de resultados foi junto. @type {Map<string, { entry: Entry, copy: boolean }>}
   */
  const binnedEntries = new Map()
  /** @param {Entry} entry @param {boolean} copy */
  const noteBinned = (entry, copy) => {
    binnedEntries.delete(entry.file)
    binnedEntries.set(entry.file, { entry, copy })
    if (binnedEntries.size > 100_000) binnedEntries.delete(/** @type {string} */ (binnedEntries.keys().next().value))
    for (const f of inputsOf(entry)) leaving.add(f)
  }

  /** @param {Entry} e */
  const inputsOf = e => inputsIn({ ...e, graph: graphOf(e) })
  /** Os arquivos de partida do que foi apagado, à espera de ir para a Lixeira. @type {Set<string>} */
  const leaving = new Set()
  /** A tela pediu com algo sendo gerado: a fila acabou, ela diz de novo o que usa, porque pode ter aberto uma das fotos nesse tempo. */
  let waiting = false
  const askAgain = () => {
    if (!waiting) return
    waiting = false
    send('frames:inputs-ready', null)
  }
  let taking = Promise.resolve()
  /** O que os documentos do disco usam. Um que não dá para ler é erro: sem saber, nada sai. */
  function used() {
    const names = new Set()
    for (const dir of [data, path.join(data, 'carousels'), path.join(data, 'films')])
      for (const f of existsSync(dir) ? readdirSync(dir) : []) if (f.endsWith('.json')) for (const n of usedIn(readFileSync(path.join(dir, f), 'utf8'))) names.add(n)
    return names
  }
  /** Com algo sendo gerado, espera: o pedido na fila pode abrir a foto. O main chama askAgain quando a fila acaba. @param {string[]} free */
  function takeInputs(free) {
    return (taking = taking.then(async () => {
      if (!free.length) return
      try {
        const kept = used()
        const here = new Set(readdirSync(inputDir)) // pelo nome exato: no Windows, "A.png" abriria o "a.png" que ainda é usado
        for (const f of free) {
          if (jobs.size) return void (waiting = true)
          if (kept.has(f.toLowerCase())) continue // se deixar de ser usada, sai na próxima vez
          if (here.has(f)) await toTrash(path.join(inputDir, f))
          leaving.delete(f)
        }
      } catch (err) {
        writeLog(`History: a starting photo stayed: ${inEnglish(/** @type {Error} */ (err).message)}`)
      }
    }))
  }
  action(
    'frames:trash-inputs',
    { name: 'history.trash-inputs', description: 'Send the starting photos of the results just deleted to the Recycle Bin, except the ones still in use.', risk: 'destructive', ui: true, args: ['...'], input: obj({ held: list(str(300), 100_000) }, ['held']) },
    (/** @type {{ held: string[] }} */ input) => {
      const held = new Set(input.held)
      return takeInputs([...leaving].filter(f => !held.has(f.toLowerCase())))
    },
  )

  // Manda um resultado para a Lixeira (dá para recuperar de lá). Só arquivos do histórico, só da pasta de saída.
  action('frames:trash', { name: 'history.trash', description: 'Send a result to the Recycle Bin and take it out of the history.', risk: 'destructive', args: ['file'], input: obj({ file: str(300) }, ['file']) }, async ({ file }) => {
    const name = path.basename(String(file))
    const entry = readHistory().find(e => e.file === name)
    if (!entry) throw new Error(tr('That result is no longer in the history.'))
    keepNumbers(path.dirname(outputFile(name)), [name])
    await toTrash(outputFile(name))
    noteBinned(entry, false)
    const list = readHistory()
    writeHistory(list, [name])
    markCleared(historyFile)
    return forScreen(list)
  })

  // Vários de uma vez (Selecionar, no Histórico), em partes: a tela pede até MAX_TRASH por vez, para mostrar o andamento e poder parar.
  // copies: também a cópia na pasta de resultados da pessoa (entry.saved, do disco, nunca da tela). Um que falha não para os outros.
  const MAX_TRASH = 50
  action(
    'frames:trash-many',
    { name: 'history.trash-many', description: 'Send several results to the Recycle Bin and take them out of the history.', risk: 'destructive', ui: true, args: ['...'], input: obj({ files: list(str(300), MAX_TRASH), copies: bool }, ['files']) },
    async ({ files, copies }) => {
      const known = new Map(readHistory().map(e => [e.file, e]))
      /** @type {string[]} */
      const failed = []
      /** @type {string[]} */
      const removed = []
      let kept = 0
      const wanted = [...new Set(files.map((/** @type {string} */ f) => path.basename(f)))].filter(f => known.has(f)) // os outros já saíram do histórico
      if (wanted.length) keepNumbers(path.dirname(outputFile(wanted[0])), wanted)
      for (const file of wanted) {
        const entry = /** @type {Entry} */ (known.get(file))
        try {
          await toTrash(outputFile(file))
        } catch (err) {
          writeLog(`History: could not delete a result: ${inEnglish(/** @type {Error} */ (err).message)}`)
          failed.push(file)
          continue
        }
        removed.push(file)
        noteBinned(entry, false)
        if (!copies || !entry.saved || !existsSync(entry.saved)) continue
        try {
          await toTrash(entry.saved)
          noteBinned(entry, true)
        } catch (err) {
          writeLog(`Library: could not delete a copy: ${inEnglish(/** @type {Error} */ (err).message)}`)
          kept++
        }
      }
      writeHistory(readHistory(), removed)
      markCleared(historyFile)
      return { failed, kept }
    },
  )

  // Desfazer: os arquivos voltam da Lixeira (recycle.mjs) e a entrada volta ao lugar dela no Histórico, com favorito e pedido.
  action(
    'frames:trash-undo',
    { name: 'history.trash-undo', description: 'Bring results just deleted back from the Recycle Bin to the history.', risk: 'create', ui: true, args: ['...'], input: obj({ files: list(str(300), 100_000) }, ['files']) },
    async ({ files }) => {
      await taking // uma foto a caminho da Lixeira precisa chegar lá para voltar
      // Um arquivo com o mesmo nome já está lá: o apagado fica na Lixeira, nunca por cima.
      const wanted = [...new Set(files.map((/** @type {string} */ f) => path.basename(f)))].flatMap(f => binnedEntries.get(f) ?? []).filter(b => !existsSync(outputFile(b.entry.file)))
      const back = restoreFiles(wanted.flatMap(b => [outputFile(b.entry.file), ...(b.copy && b.entry.saved ? [b.entry.saved] : [])]))
      const entries = wanted.filter(b => back.has(outputFile(b.entry.file))).map(b => b.entry)
      for (const e of entries) binnedEntries.delete(e.file)
      restoreFiles(entries.flatMap(e => [...inputsOf(e)]).map(f => path.join(inputDir, f)))
      const names = new Set(entries.map(e => e.file))
      if (entries.length) writeHistory([...readHistory().filter(e => !names.has(e.file)), ...entries].sort((a, b) => (b.at || 0) - (a.at || 0)))
      writeLog(`History: ${entries.length} of ${files.length} deleted results brought back.`)
      return { back: entries.length, missing: files.length - entries.length, list: forScreen(readHistory()) }
    },
  )
  return { askAgain }
}

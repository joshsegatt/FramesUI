// @ts-check
// Desfazer uma exclusão: traz arquivos de volta da Lixeira, pelo caminho de onde saíram. O Electron só sabe mandar para lá.
// Windows: cada arquivo vira um par em X:\$Recycle.Bin\<usuário>, $I<x> (caminho original e data) e $R<x> (o conteúdo).
// Linux: o par info/<nome>.trashinfo e files/<nome> da Lixeira do freedesktop, na pasta da pessoa.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** O caminho original e a data (ms) de um $I: versão 1 (até o Windows 8, nome em 520 bytes) ou 2 (nome com o tamanho antes). @param {Buffer} b */
export function readIndex(b) {
  if (b.length < 28) return null
  const version = b.readBigInt64LE(0)
  // Data do Windows: intervalos de 100 ns desde 1601.
  const at = Number(b.readBigInt64LE(16) / 10_000n) - 11_644_473_600_000
  const name = version === 1n ? b.subarray(24, 544) : version === 2n ? b.subarray(28, 28 + b.readUInt32LE(24) * 2) : null
  if (!name) return null
  const from = name.toString('utf16le').split('\0')[0]
  return from ? { from, at } : null
}

/** @param {string} dir @returns {string[]} */
const listed = dir => {
  try {
    return readdirSync(dir)
  } catch {
    return [] // a Lixeira de outro usuário não abre
  }
}

/** @typedef {{ from: string, at: number, content: string, index: string }} Binned */

/** O que está nas Lixeiras dos discos destes caminhos. @param {string[]} files @param {string} [bin] outra pasta, nos testes @returns {Binned[]} */
function binned(files, bin) {
  if (process.platform !== 'win32') {
    const trash = bin ?? path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local/share'), 'Trash')
    return listed(path.join(trash, 'info')).flatMap(f => {
      if (!f.endsWith('.trashinfo')) return []
      try {
        const text = readFileSync(path.join(trash, 'info', f), 'utf8')
        const from = decodeURIComponent(/^Path=(.+)$/m.exec(text)?.[1] ?? '')
        return from ? [{ from, at: Date.parse(/^DeletionDate=(.+)$/m.exec(text)?.[1] ?? '') || 0, content: path.join(trash, 'files', f.slice(0, -10)), index: path.join(trash, 'info', f) }] : []
      } catch {
        return []
      }
    })
  }
  const bins = bin ? [bin] : [...new Set(files.map(f => path.parse(f).root))].flatMap(root => listed(path.join(root, '$Recycle.Bin')).map(user => path.join(root, '$Recycle.Bin', user)))
  return bins.flatMap(dir =>
    listed(dir).flatMap(f => {
      if (!f.startsWith('$I')) return []
      try {
        const index = path.join(dir, f)
        const read = readIndex(readFileSync(index))
        return read ? [{ ...read, content: path.join(dir, `$R${f.slice(2)}`), index }] : []
      } catch {
        return []
      }
    }),
  )
}

const same = (/** @type {string} */ f) => (process.platform === 'win32' ? path.resolve(f).toLowerCase() : path.resolve(f))

/**
 * Traz de volta os arquivos destes caminhos; o apagado por último vence quando há mais de um. Nunca grava por cima do que já está no
 * lugar. Devolve os que voltaram (ou que já estavam lá).
 * @param {string[]} files @param {string} [bin] @returns {Set<string>}
 */
export function restoreFiles(files, bin) {
  /** @type {Map<string, Binned>} */
  const newest = new Map()
  for (const b of binned(files, bin)) if (b.at >= (newest.get(same(b.from))?.at ?? -Infinity) && existsSync(b.content)) newest.set(same(b.from), b)
  const back = new Set()
  for (const file of files) {
    if (existsSync(file)) {
      back.add(file)
      continue
    }
    const b = newest.get(same(file))
    if (!b) continue
    try {
      mkdirSync(path.dirname(file), { recursive: true })
      renameSync(b.content, file)
    } catch {
      continue // preso por outro programa: continua na Lixeira
    }
    back.add(file)
    try {
      rmSync(b.index, { force: true })
    } catch {
      // o arquivo já voltou; o registro sem conteúdo a Lixeira limpa sozinha
    }
  }
  return back
}

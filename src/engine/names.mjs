// @ts-check
// O número no nome de um resultado (Frames_director_00012_.png). O motor usa o maior da pasta mais um: apagado o último, o próximo resultado
// nasceria com o nome dele, e o filme, o elemento ou a marca que ainda o cita mostraria a imagem de outro. Por isso o número de um
// resultado apagado fica guardado num arquivo vazio, um por prefixo, que o motor também conta.
import { readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const KEPT = '.last'
/** @param {string} file @returns {{ prefix: string, n: number } | null} */
const numbered = file => {
  const m = /^(.+)_(\d+)_?\.\w+$/.exec(file)
  return m && { prefix: m[1], n: Number(m[2]) }
}
/** O maior número de cada prefixo na pasta (no Windows, maiúscula e minúscula são o mesmo nome). @param {string[]} files */
const highest = files => {
  /** @type {Map<string, number>} */
  const top = new Map()
  for (const f of files) {
    const is = numbered(f)
    if (is) top.set(is.prefix.toLowerCase(), Math.max(is.n, top.get(is.prefix.toLowerCase()) ?? 0))
  }
  return top
}

/** O próximo nome livre, no padrão do motor. @param {string} dir @param {string} prefix @param {string} ext */
export const nextName = (dir, prefix, ext) => `${prefix}_${String((highest(readdirSync(dir)).get(prefix.toLowerCase()) ?? 0) + 1).padStart(5, '0')}_.${ext}`

/** Os números guardados, para o backup levar: outro PC também não pode dar o nome de um apagado que um filme ainda cita. @param {string} dir */
export const keptNumbers = dir => readdirSync(dir).filter(f => f.endsWith(KEPT) && numbered(f))

/** Guarda o número dos que vão ser apagados: antes de apagar, para um resultado que nasce no meio não o pegar. @param {string} dir @param {string[]} files */
export function keepNumbers(dir, files) {
  const there = readdirSync(dir)
  const top = highest(there.filter(f => f.endsWith(KEPT))) // um resultado mais novo não basta: pode ser um de passagem, que o app apaga logo
  for (const [key, n] of highest(files)) {
    if (n <= (top.get(key) ?? 0)) continue
    const prefix = files.map(numbered).find(is => is?.prefix.toLowerCase() === key)?.prefix
    const kept = `${prefix}_${String(n).padStart(5, '0')}_${KEPT}`
    writeFileSync(path.join(dir, kept), '')
    for (const f of there) if (f.endsWith(KEPT) && f !== kept && numbered(f)?.prefix.toLowerCase() === key) rmSync(path.join(dir, f), { force: true })
  }
}

// @ts-check
// Quanto da instalação do motor já foi, medido: o git e o uv dizem quanto baixaram, o PyTorch vem pelo nosso download e o que ele ocupa
// ao desempacotar é contado no disco. Aqui só as contas e a leitura das linhas (puro, testado); quem instala é o install.mjs.

/**
 * O peso de cada passo na conta geral: o quanto ele costuma demorar numa internet de 100 Mb/s (na NVIDIA, o PyTorch são 1,9 GB baixados,
 * medido em 2026-12-26, e uns 3 GB gravados). Dentro de cada passo o andamento é medido.
 */
export const WEIGHTS = [0.04, 0.03, 0.75, 0.18]
/** Do passo do PyTorch, a parte que é download; o resto é gravar no disco. */
export const NET = 0.78

const clamp = (/** @type {number} */ x) => Math.min(1, Math.max(0, x))

/** A instalação inteira, de 0 a 1. @param {number} n passo, de 1 a 4 @param {number} part quanto desse passo já foi, de 0 a 1 */
export const overall = (n, part) => clamp(WEIGHTS.slice(0, n - 1).reduce((a, b) => a + b, 0) + (WEIGHTS[n - 1] ?? 0) * clamp(part))

/** Quanto o git já trouxe ("Receiving objects:  45% (…)", "Updating files:  80%"); null na linha que não diz. @param {string} line */
export function gitPart(line) {
  const got = /(Receiving objects|Updating files):\s+(\d+)%/.exec(line)
  return got ? (got[1] === 'Receiving objects' ? (Number(got[2]) / 100) * 0.9 : 0.9 + (Number(got[2]) / 100) * 0.1) : null
}

const UNIT = { B: 1, KiB: 2 ** 10, MiB: 2 ** 20, GiB: 2 ** 30 }

/**
 * Lê o que o uv escreve ao instalar: cada pacote grande com o tamanho antes de baixar ("Downloading numpy (12.0MiB)") e quando chegou
 * (" Downloaded numpy"), a preparação e o fim. Devolve o andamento a cada linha que muda algo, senão null; nunca volta atrás.
 */
export function uvReader() {
  /** @type {Map<string, number>} */
  const want = new Map()
  let got = 0
  let part = 0
  /** @param {string} line @returns {{ part: number, got: number, total: number } | null} */
  return line => {
    const text = line.trim()
    const ask = /^Downloading (\S+) \(([\d.]+)\s*(B|KiB|MiB|GiB)\)$/.exec(text)
    const came = /^Downloaded (\S+)$/.exec(text)
    let next = part
    if (/^Resolved \d+ packages?/.test(text)) next = 0.05
    else if (ask) want.set(ask[1], Number(ask[2]) * UNIT[/** @type {keyof typeof UNIT} */ (ask[3])])
    else if (came && want.has(came[1])) got += want.get(came[1]) ?? 0
    else if (/^Prepared \d+ packages?/.test(text)) next = 0.85
    else if (/^Installed \d+ packages?/.test(text)) next = 1
    else return null
    const total = [...want.values()].reduce((a, b) => a + b, 0)
    // Pacote anunciado depois aumenta o total: a barra espera em vez de voltar.
    if (total) next = Math.max(next, 0.05 + 0.75 * clamp(got / total))
    part = Math.max(part, next)
    return { part, got, total }
  }
}

/**
 * Quanto um .whl (zip) ocupa aberto, somado do índice no fim dele. 0 se o índice não estiver ali.
 * @param {Buffer} tail o fim do arquivo @param {number} size o tamanho do arquivo inteiro
 * @returns {{ from: number, length: number } | null} onde o índice está
 */
export function zipIndex(tail, size) {
  const at = tail.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'))
  if (at < 0) return null
  let [length, from] = [tail.readUInt32LE(at + 12), tail.readUInt32LE(at + 16)]
  if (length === 0xffffffff || from === 0xffffffff) {
    const big = tail.lastIndexOf(Buffer.from('PK\x06\x06', 'latin1'), at) // zip64
    if (big < 0) return null
    length = Number(tail.readBigUInt64LE(big + 40))
    from = Number(tail.readBigUInt64LE(big + 48))
  }
  return from + length <= size ? { from, length } : null
}

/** Soma dos tamanhos abertos no índice de um zip. @param {Buffer} index */
export function openSize(index) {
  let sum = 0
  for (let i = 0; i + 46 <= index.length && index.readUInt32LE(i) === 0x02014b50; ) {
    const [name, extra, note] = [index.readUInt16LE(i + 28), index.readUInt16LE(i + 30), index.readUInt16LE(i + 32)]
    let size = index.readUInt32LE(i + 24)
    if (size === 0xffffffff) {
      // Arquivo de mais de 4 GB: o tamanho certo é o primeiro número do campo zip64.
      for (let e = i + 46 + name; e + 4 <= i + 46 + name + extra; e += 4 + index.readUInt16LE(e + 2)) if (index.readUInt16LE(e) === 1) size = Number(index.readBigUInt64LE(e + 4))
    }
    sum += size
    i += 46 + name + extra + note
  }
  return sum
}

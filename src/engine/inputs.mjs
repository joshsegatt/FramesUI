// @ts-check
// Os arquivos de partida (a foto, a máscara, o vídeo, o som) que o app guarda na pasta de entrada, e quem ainda os usa. O nome é sempre do
// app (frames_...), então citado num texto é usado: não é preciso saber em que campo cada tela o guarda. O que não tem esse nome é da
// pessoa e não passa por aqui. Os resultados (Frames_...) também não.

const NAME = /frames_[\w.-]*?\.(?:png|jpe?g|webp|mp4|mov|webm|mp3|wav|flac|ogg|opus|m4a)\b/g

const textOf = (/** @type {unknown} */ v) => (typeof v === 'string' ? v : (JSON.stringify(v, (_, x) => (ArrayBuffer.isView(x) ? null : x)) ?? ''))

/** Os arquivos de partida citados num texto ou em qualquer valor. @param {unknown} v @returns {Set<string>} */
export const inputsIn = v => new Set(textOf(v).match(NAME))
/** Os mesmos, em minúsculas, escritos em qualquer caixa: para saber se um ainda é usado, porque no Windows é o mesmo arquivo. @param {unknown} v @returns {Set<string>} */
export const usedIn = v => inputsIn(textOf(v).toLowerCase())

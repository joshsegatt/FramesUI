import { message } from './message'

// Gravar o documento aberto (filme, carrossel) sem perder nada calado: falhou, a pessoa fica sabendo e o app tenta de novo sozinho.
const RETRY_MS = 5000

/** Os que ainda não chegaram ao disco, pelo id, com a próxima tentativa. */
const unsaved = new Map<string, ReturnType<typeof setTimeout>>()
const listeners = new Set<(why: string | null) => void>()
/** why: o motivo, quando o primeiro falha; null: todos chegaram ao disco. */
export const onUnsaved = (l: (why: string | null) => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

/** Grava já. `save` lê o documento na hora: a tentativa seguinte leva o que mudou nesse meio tempo. */
export async function saveDoc(id: string, save: () => Promise<unknown>): Promise<void> {
  const known = unsaved.has(id)
  clearTimeout(unsaved.get(id))
  try {
    await save()
    if (unsaved.delete(id) && !unsaved.size) listeners.forEach(l => l(null))
  } catch (err) {
    clearTimeout(unsaved.get(id))
    unsaved.set(id, setTimeout(() => void saveDoc(id, save), RETRY_MS))
    if (!known) listeners.forEach(l => l(message(err)))
  }
}
/** Apagado pela pessoa: não volta ao disco. */
export function dropDoc(id: string) {
  clearTimeout(unsaved.get(id))
  if (unsaved.delete(id) && !unsaved.size) listeners.forEach(l => l(null))
}

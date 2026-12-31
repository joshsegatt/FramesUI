// O useState de uma página que continua depois de sair dela: o que a pessoa escolheu, o que está sendo feito e a falha que chega com a
// página fechada. Vive enquanto o app está aberto; nada vai para o disco.
import { useCallback, useSyncExternalStore } from 'react'

const values = new Map<string, unknown>()
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export const keptValues = () => [...values.values()]

export function useKept<T>(key: string, first: T) {
  if (!values.has(key)) values.set(key, first)
  const value = useSyncExternalStore(subscribe, () => values.get(key) as T)
  const set = useCallback(
    (next: T | ((old: T) => T)) => {
      values.set(key, typeof next === 'function' ? (next as (old: T) => T)(values.get(key) as T) : next)
      listeners.forEach(l => l())
    },
    [key],
  )
  return [value, set] as const
}

// A troca de tela com transição e o corte da janela estreita.
import { useEffect, useState } from 'react'

// Mesmo corte do styles.css: abaixo dele a lateral vira ícones e o painel desce para baixo do campo de texto.
const NARROW = '(max-width: 999px)'
export function useNarrow() {
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW).matches)
  useEffect(() => {
    const m = matchMedia(NARROW)
    const on = () => setNarrow(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return narrow
}

// Troca de tela com transição do próprio navegador (some sozinha quando o movimento está reduzido).
export const transition = (fn: () => void) => {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } }
  if (doc.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const vt = doc.startViewTransition(fn)
    // Duas trocas seguidas: a primeira é pulada, e isso não é um erro.
    vt.ready.catch(() => {})
    return vt
  }
  fn()
}
// Troca de tela: só ela anima a área de trabalho inteira (styles.css, [data-vt='page']); trocar de resultado usa a revelação própria.
export const pageTransition = (fn: () => void, side = 0) => {
  const root = document.documentElement
  root.dataset.vt = 'page'
  root.style.setProperty('--side-step', `${side * 22}px`)
  const vt = transition(fn)
  if (vt) vt.finished.finally(() => delete root.dataset.vt)
  else delete root.dataset.vt
}

// A entrada de uma tela e o corte da janela estreita.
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

export const homeScene = () => document.querySelector('main.work .glow')

/**
 * A tela nova entra na área de trabalho: sobe e sai do desfoque, ou vem do lado da aba (side: -1, 0 ou 1). Não é a View Transition do
 * navegador: ela cobre a janela inteira enquanto anima, e todo clique dado nesse meio-tempo se perdia. scene: a cena do Início que estava
 * na tela; entre Imagem e Vídeo ela continua, e apagá-la para acender de novo piscaria.
 */
export const enterPage = (side: number, scene: Element | null) => {
  const work = document.querySelector('main.work')
  const glow = homeScene()
  if (!work || (glow && glow === scene) || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  // A luz da cena é presa à janela: mover ou desfocar a área a prenderia dentro dela até o fim da animação.
  const move = glow ? {} : { translate: [side ? `${side * 22}px 0` : '0 8px', '0 0'], filter: ['blur(6px)', 'blur(0)'] }
  work.animate({ opacity: [0, 1], ...move }, { duration: 420, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' })
}

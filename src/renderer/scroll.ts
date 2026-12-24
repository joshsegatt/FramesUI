// A área de trabalho (main.work) é uma só e rola por todas as páginas: sem isto, a página nova abria na altura em que a anterior estava,
// sem o título à vista. Antes de pintar, para a tela não pular; quem leva a um lugar da página (scrollIntoView) roda depois e vale.
import { useLayoutEffect } from 'react'

/** Volta ao começo da área de trabalho quando muda o que está aberto nela (a página, ou o filme e o carrossel dentro da página). */
export const useFromTop = (open: string) =>
  useLayoutEffect(() => {
    document.querySelector('main.work')?.scrollTo(0, 0)
  }, [open])

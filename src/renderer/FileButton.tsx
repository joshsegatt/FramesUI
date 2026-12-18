import { useRef, type ReactNode } from 'react'

/**
 * Botão que abre a escolha de arquivo. É um <button> de verdade (Tab, Enter e leitor de tela chegam nele);
 * o <label> com o campo escondido dentro, que havia antes, só abria com o mouse.
 * O campo fica logo depois do botão, dentro do mesmo pai: as provas o acham pelo contêiner.
 */
export function FileButton({ className = 'btn small file', accept = 'image/png,image/jpeg,image/webp', onFile, children }: { className?: string; accept?: string; onFile: (file: File | undefined) => void; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        onChange={e => {
          onFile(e.target.files?.[0])
          e.target.value = '' // o mesmo arquivo pode ser escolhido de novo
        }}
      />
    </>
  )
}

import { useRef, type ReactNode } from 'react'

/**
 * Botão que abre a escolha de arquivo. É um <button> de verdade (Tab, Enter e leitor de tela chegam nele);
 * o <label> com o campo escondido dentro, que havia antes, só abria com o mouse.
 * O campo fica logo depois do botão, dentro do mesmo pai: as provas o acham pelo contêiner.
 */
export function FileButton({ className = 'btn small file', accept = 'image/png,image/jpeg,image/webp', multiple, onFile, children }: { className?: string; accept?: string; multiple?: boolean; onFile: (file: File | undefined, all: File[]) => void; children: ReactNode }) {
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
        multiple={multiple}
        hidden
        onChange={e => {
          const all = [...(e.target.files ?? [])]
          onFile(all[0], all)
          e.target.value = '' // o mesmo arquivo pode ser escolhido de novo
        }}
      />
    </>
  )
}

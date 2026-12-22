// A confirmação do app antes de apagar: uma só, para conversa, resultado, carrossel, filme e elemento. O foco começa em Cancelar,
// Esc e clicar fora cancelam, e o texto diz o que some e o que fica.
import { useEffect, useRef, useState } from 'react'
import { tr } from '../i18n.mjs'

/** option: uma escolha a mais (a cópia na pasta de resultados), desligada no começo. */
export interface Question {
  title: string
  text: string[]
  action?: string
  /** O que não apaga nada (restaurar um backup): botão comum em vez do vermelho. */
  safe?: boolean
  option?: { label: string; hint?: string }
}
type Asked = Question & { answer: (yes: false | { option: boolean }) => void }

let show: ((q: Asked) => void) | null = null
/** Pergunta e espera. false: cancelou. */
export const confirmDelete = (q: Question) =>
  new Promise<false | { option: boolean }>(answer => {
    if (show) show({ ...q, answer })
    else answer(false)
  })

/** Fica uma vez no App. */
export function ConfirmHost() {
  const [asked, setAsked] = useState<Asked | null>(null)
  const [option, setOption] = useState(false)
  const box = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const now = useRef<Asked | null>(null)
  useEffect(() => {
    show = q => {
      now.current?.answer(false) // uma pergunta por vez: a de antes vale como cancelada
      now.current = q
      setOption(false)
      setAsked(q)
    }
    return () => void (show = null)
  }, [])
  useEffect(() => {
    if (!asked || !box.current) return
    if (!box.current.open) box.current.showModal()
    cancel.current?.focus() // o diálogo põe o foco no primeiro campo, que pode ser a opção
  }, [asked])
  const done = (yes: false | { option: boolean }) => {
    now.current?.answer(yes)
    now.current = null
    box.current?.close()
    setAsked(null)
  }
  if (!asked) return null
  return (
    <dialog
      ref={box}
      className="confirm-box"
      role="alertdialog"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-text"
      onCancel={e => (e.preventDefault(), done(false))}
      onClick={e => e.target === box.current && done(false)}
    >
      <div>
        <h2 id="confirm-title">{asked.title}</h2>
        <div id="confirm-text">
          {asked.text.map(t => (
            <p key={t}>{t}</p>
          ))}
        </div>
        {asked.option && (
          <label>
            <input type="checkbox" checked={option} onChange={e => setOption(e.target.checked)} />
            <span>
              {asked.option.label}
              {asked.option.hint && <small>{asked.option.hint}</small>}
            </span>
          </label>
        )}
        <footer>
          <button className="btn" ref={cancel} onClick={() => done(false)}>
            {tr('Cancel')}
          </button>
          <button className={asked.safe ? 'btn primary' : 'btn danger'} onClick={() => done({ option })}>
            {asked.action ?? tr('Delete')}
          </button>
        </footer>
      </div>
    </dialog>
  )
}

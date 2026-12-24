// Peças da conversa do Agente (AgentChat.tsx): a resposta escrita ao vivo, copiar uma mensagem, o registro do que ele fez e o texto
// comprido de um passo.
import { CaretDownIcon, CheckIcon, CopySimpleIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { num, tr, trn } from '../i18n.mjs'
import { blocks, nextShown, sharedStart, wordCut } from './richtext.mjs'

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * O texto que chega aos trancos, mostrado num passo só. Mensagem que já estava pronta aparece inteira; a que estava chegando termina
 * de aparecer mesmo depois de o modelo parar. Devolve o que mostrar e se ainda está andando.
 */
function useReveal(text: string, live: boolean): [string, boolean] {
  const [shown, setShown] = useState(() => (live && !calm() ? 0 : text.length))
  const at = useRef(shown)
  const goal = useRef(text)
  if (goal.current !== text) {
    // Texto trocado por outro (o plano corrigido): recomeça de onde os dois deixam de ser iguais.
    if (!text.startsWith(goal.current)) at.current = Math.min(at.current, sharedStart(goal.current, text))
    goal.current = text
  }
  const moving = at.current < text.length
  useEffect(() => {
    if (at.current >= text.length) return
    if (calm()) {
      at.current = text.length
      setShown(text.length)
      return
    }
    let frame = 0
    let before = performance.now()
    const step = (now: number) => {
      at.current = nextShown(at.current, goal.current.length, Math.min(0.1, (now - before) / 1000))
      before = now
      setShown(at.current)
      if (at.current < goal.current.length) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [text])
  return [moving ? wordCut(text, Math.min(shown, at.current)) : text, moving]
}

/** A resposta: parágrafos, listas, negrito e código. Ao vivo, cada palavra entra com um esmaecer curto e o cursor fica no fim. */
export function Reply({ text, live = false, lead }: { text: string; live?: boolean; lead?: ReactNode }) {
  // Uma mensagem que nasceu ao vivo continua com as palavras separadas: trocar os elementos no fim piscaria a seleção da pessoa.
  const born = useRef(live)
  if (live) born.current = true
  const [now, moving] = useReveal(text, live)
  const list = blocks(now, live || moving)
  const writing = live || moving
  const words = (s: string) => (born.current ? s.split(/(?<=\s)/).map((w, i) => <span key={i}>{w}</span>) : s)
  return (
    <div className="agent-reply" data-live={writing || undefined}>
      {list.map((b, i) => {
        const end = writing && i === list.length - 1
        const line = (parts: (typeof b.lines)[number]) =>
          parts.map((p, k) => (p.code ? <code key={k}>{p.text}</code> : p.bold ? <strong key={k}>{words(p.text)}</strong> : <span key={k}>{words(p.text)}</span>))
        if (b.kind === 'p')
          return (
            <p key={i} data-end={end || undefined}>
              {i === 0 && lead}
              {b.lines.map((l, k) => (
                <span key={k}>
                  {k > 0 && <br />}
                  {line(l)}
                </span>
              ))}
            </p>
          )
        const List = b.kind
        return (
          <List key={i} start={b.start}>
            {b.lines.map((l, k) => (
              <li key={k} data-end={(end && k === b.lines.length - 1) || undefined}>
                {line(l)}
              </li>
            ))}
          </List>
        )
      })}
    </div>
  )
}

/** Copiar uma mensagem: o ícone vira visto por um instante. */
export function CopyButton({ text, onFail }: { text: string; onFail: (text: string) => void }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(false), 1600)
    return () => clearTimeout(t)
  }, [done])
  return (
    <button
      type="button"
      className="agent-act"
      data-act="copy"
      data-done={done || undefined}
      aria-label={done ? tr('Copied') : tr('Copy')}
      title={done ? tr('Copied') : tr('Copy')}
      onClick={() => navigator.clipboard.writeText(text).then(() => setDone(true), () => onFail(tr('Could not copy the text.')))}
    >
      {done ? <CheckIcon size={15} weight="bold" /> : <CopySimpleIcon size={15} />}
    </button>
  )
}

/** "8 s", "1 min 12 s". */
export const spent = (ms: number) => {
  const s = Math.max(1, Math.round(ms / 1000))
  return s < 60 ? tr('{0} s', num(s)) : tr('{0} min {1} s', num(Math.floor(s / 60)), num(s % 60))
}

/** O que ele fez: aberto enquanto trabalha; no fim vira uma linha só, que abre num clique. Com uma linha ou com falha, fica aberto. */
export function WorkLog({ count, ms, folded, children }: { count: number; ms?: number; folded: boolean; children: ReactNode }) {
  if (!folded) return children
  return (
    <details className="agent-worklog">
      <summary>
        <span>{ms ? tr('Worked for {0}', spent(ms)) : trn(count, '{0} thing done', '{0} things done')}</span>
        <CaretDownIcon size={12} weight="bold" aria-hidden="true" />
      </summary>
      {children}
    </details>
  )
}

/** O texto de um passo (a descrição em inglês): duas linhas, e o resto num clique. */
export function StepDetail({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLElement>(null)
  const [long, setLong] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el || open) return
    const watch = new ResizeObserver(() => setLong(el.scrollHeight > el.clientHeight + 2))
    watch.observe(el)
    return () => watch.disconnect()
  }, [text, open])
  return (
    <>
      <small ref={box} data-open={open || undefined}>
        {text}
      </small>
      {(long || open) && (
        <button type="button" className="agent-more" aria-expanded={open} onClick={() => setOpen(o => !o)}>
          {open ? tr('Show less') : tr('Show all')}
        </button>
      )}
    </>
  )
}

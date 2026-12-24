// O palco das páginas de criação (2026-12-24): a vitrine em leque, o título em Anton e a barra de criação, no centro da área de
// trabalho. Nasceu no Studio; Carrossel, Som, Modelos pagos e Lote usam a mesma estrutura, então nenhuma página começa num canto.
import { useEffect, useState, type ReactNode } from 'react'
import { Loop, reduced } from './StudioKit'

export interface Scene {
  image: string
  video?: string
}
const TURN = 6500

/** O leque: a cena do meio na frente e maior, duas de cada lado atrás; troca sozinha e com um clique na de lado. */
export function Reel({ scenes, still }: { scenes: Scene[]; still?: boolean }) {
  const [at, setAt] = useState(2)
  const [hold, setHold] = useState(false)
  useEffect(() => {
    if (still || hold || reduced()) return
    const t = setInterval(() => !document.hidden && setAt(i => (i + 1) % scenes.length), TURN)
    return () => clearInterval(t)
  }, [hold, still, scenes])
  return (
    <div className="studio-reel" onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)} aria-hidden="true">
      {scenes.map((s, i) => {
        // Posição no leque: -2..2, dando a volta.
        let d = i - at
        if (d > scenes.length / 2) d -= scenes.length
        if (d < -scenes.length / 2) d += scenes.length
        return (
          <button key={i} type="button" tabIndex={-1} className="studio-reel-card" data-d={d} onClick={() => setAt(i)}>
            {s.video ? <Loop src={s.video} poster={s.image} still={d !== 0} /> : <img src={s.image} alt="" />}
          </button>
        )
      })}
    </div>
  )
}

/** Nome da página, título grande e uma ou duas linhas do que ela faz. */
export const Hero = ({ name, title, children }: { name: string; title: string; children: ReactNode }) => (
  <div className="studio-hero">
    {/* O nome da página já está na lateral: aqui, só para o leitor de tela. */}
    <span className="sr-only">{name}</span>
    <h1>{title}</h1>
    <p>{children}</p>
  </div>
)

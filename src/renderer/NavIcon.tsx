// Ícones da lateral e das abas: desenho próprio (grade de 24, traço de 1,7), em peças que se mexem ao passar o mouse e ao virar a
// seção atual. Cada um faz o gesto do que representa. O movimento mora no styles.css (.nav-icon); sem movimento, ficam parados.
import type { CSSProperties, ReactNode } from 'react'

const DRAW = {
  home: (
    <>
      <path className="soft" d="M6.2 10.4V18a1.9 1.9 0 0 0 1.9 1.9h7.8a1.9 1.9 0 0 0 1.9-1.9v-7.6L12 5.2Z" />
      <path d="M6.2 10.6V18a1.9 1.9 0 0 0 1.9 1.9h7.8a1.9 1.9 0 0 0 1.9-1.9v-7.4" />
      <path className="door" d="M10 19.9v-4a2 2 0 0 1 4 0v4" />
      <path className="roof" d="m3.8 11.2 7-6.3a1.8 1.8 0 0 1 2.4 0l7 6.3" />
    </>
  ),
  templates: (
    <>
      {[
        [4.1, 4.1],
        [13.5, 4.1],
        [13.5, 13.5],
        [4.1, 13.5],
      ].map(([x, y], i) => (
        <rect key={i} className={i % 2 ? 'tile' : 'tile soft line'} style={{ '--k': i } as CSSProperties} x={x} y={y} width="6.4" height="6.4" rx="1.9" />
      ))}
    </>
  ),
  history: (
    <>
      <circle className="soft" cx="12" cy="12" r="7.8" />
      <g className="ring">
        <path d="M4.6 9.4A7.9 7.9 0 1 1 4.1 12.8" />
        <path d="M4.2 5.3v4.2h4.2" />
      </g>
      <path className="hand" d="M12 7.9V12" />
      <path className="hand slow" d="m12 12 2.8 1.8" />
    </>
  ),
  favorites: <path className="star soft line" d="m12 3.9 2.4 5 5.5.7-4 3.8 1 5.4-4.9-2.6-4.9 2.6 1-5.4-4-3.8 5.5-.7Z" />,
  models: (
    <>
      <path className="layer low" d="m4.2 15.9 7 3.6a1.8 1.8 0 0 0 1.6 0l7-3.6" />
      <path className="layer" d="m4.2 12 7 3.6a1.8 1.8 0 0 0 1.6 0l7-3.6" />
      <path className="layer high soft line" d="m11.2 4.5-6.6 3.4a.3.3 0 0 0 0 .6l6.6 3.4a1.8 1.8 0 0 0 1.6 0l6.6-3.4a.3.3 0 0 0 0-.6l-6.6-3.4a1.8 1.8 0 0 0-1.6 0Z" />
    </>
  ),
  extensions: (
    <>
      <path d="M4.1 6a1.9 1.9 0 0 1 1.9-1.9h2.6A1.9 1.9 0 0 1 10.5 6v7.5H18a1.9 1.9 0 0 1 1.9 1.9V18a1.9 1.9 0 0 1-1.9 1.9H6A1.9 1.9 0 0 1 4.1 18Z" />
      <path d="M4.1 13.5h6.4v6.4" />
      <rect className="plug soft line" x="13.9" y="3.7" width="6.4" height="6.4" rx="1.9" />
    </>
  ),
  settings: (
    <>
      <path d="M4 8h16M4 16h16" />
      <circle className="knob cover" cx="9" cy="8" r="2.5" />
      <circle className="knob back cover" cx="15" cy="16" r="2.5" />
    </>
  ),
  agent: (
    <>
      <path className="soft line" d="M6.1 4.4h11.8a2.2 2.2 0 0 1 2.2 2.2v7.5a2.2 2.2 0 0 1-2.2 2.2h-6.2l-4.4 3.5v-3.5H6.1a2.2 2.2 0 0 1-2.2-2.2V6.6a2.2 2.2 0 0 1 2.2-2.2Z" />
      <path className="spark" d="M12 7.3c.3 1.6 1 2.3 2.6 2.6-1.6.3-2.3 1-2.6 2.6-.3-1.6-1-2.3-2.6-2.6 1.6-.3 2.3-1 2.6-2.6Z" />
    </>
  ),
  image: (
    <>
      <rect x="3.9" y="4.9" width="16.2" height="14.2" rx="2.8" />
      <circle className="sun soft line" cx="8.7" cy="9.5" r="1.6" />
      <path className="hill" d="m4.2 16.8 3.6-3.3a1.8 1.8 0 0 1 2.4 0l1.7 1.5 2.6-2.6a1.8 1.8 0 0 1 2.5 0l2.9 2.8" />
    </>
  ),
  video: (
    <>
      <path className="soft line" d="M4 10.4h16v7a2.3 2.3 0 0 1-2.3 2.3H6.3A2.3 2.3 0 0 1 4 17.4Z" />
      <g className="clap">
        <path d="M4 10.4V8a2.3 2.3 0 0 1 2.3-2.3h11.4A2.3 2.3 0 0 1 20 8v2.4Z" />
        <path d="m8.4 5.8-1.9 4.5M13.4 5.8l-1.9 4.5M18.2 5.9l-1.8 4.4" />
      </g>
    </>
  ),
  carousel: (
    <>
      <rect className="soft line" x="7.6" y="5" width="9" height="13.5" rx="2" />
      <path d="M5 7.3v9M19.2 7.3v9" />
      <path className="dot" d="M10.6 21h.01M12.1 21h.01M13.6 21h.01" />
    </>
  ),
  cloud: (
    <>
      <path className="soft line" d="M7.4 17.6a3.9 3.9 0 0 1-.3-7.8 5.2 5.2 0 0 1 10-.9 4.4 4.4 0 0 1 .5 8.7z" />
      <circle className="spark" cx="12.4" cy="13" r="1.9" />
    </>
  ),
  more: (
    <>
      <circle className="dot soft line" cx="5.6" cy="12" r="1.5" />
      <circle className="dot two soft line" cx="12" cy="12" r="1.5" />
      <circle className="dot three soft line" cx="18.4" cy="12" r="1.5" />
    </>
  ),
  sound: (
    <>
      <path className="soft line" d="M9.2 17.4V6.2l9.6-2v11" />
      <circle cx="6.8" cy="17.4" r="2.4" />
      <circle className="spark" cx="16.4" cy="15.2" r="2.4" />
    </>
  ),
  batch: (
    <>
      <path className="soft line" d="M3.9 9.6v7.6a2.3 2.3 0 0 0 2.3 2.3h11.6a2.3 2.3 0 0 0 2.3-2.3V9.6a2.3 2.3 0 0 0-2.3-2.3h-5.2l-1.9-2.2a1.8 1.8 0 0 0-1.4-.6H6.2a2.3 2.3 0 0 0-2.3 2.3Z" />
      <path className="spark" d="m9.4 13.4 1.9 1.9 3.5-3.6" />
    </>
  ),
  director: (
    <>
      <path d="M4 8.2V6.3a2.2 2.2 0 0 1 2.2-2.2h1.9M15.9 4.1h1.9A2.2 2.2 0 0 1 20 6.3v1.9M20 15.8v1.9a2.2 2.2 0 0 1-2.2 2.2h-1.9M8.1 19.9H6.2A2.2 2.2 0 0 1 4 17.7v-1.9" />
      <path className="spark soft line" d="M10.2 9.1v5.8a.7.7 0 0 0 1.1.6l4.4-2.9a.7.7 0 0 0 0-1.2l-4.4-2.9a.7.7 0 0 0-1.1.6Z" />
    </>
  ),
  flow: (
    <>
      <path className="wire" d="M8.3 12h2.2a2 2 0 0 0 2-2V8.6a2 2 0 0 1 2-2h.9M10.5 12a2 2 0 0 1 2 2v1.4a2 2 0 0 0 2 2h.9" />
      <circle className="dot soft line" cx="5.9" cy="12" r="2.4" />
      <circle className="dot two" cx="17.8" cy="6.6" r="2.4" />
      <circle className="dot three" cx="17.8" cy="17.4" r="2.4" />
    </>
  ),
} satisfies Record<string, ReactNode>

export type NavIconName = keyof typeof DRAW

export function NavIcon({ name }: { name: NavIconName }) {
  return (
    <svg className="nav-icon" data-icon={name} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {DRAW[name]}
    </svg>
  )
}

// O Editar no palco da aba Imagem (App.tsx): a imagem aberta com o pincel, o que mudar nela e o pedido. O desenho da tela é o Editor.tsx.
import { useState } from 'react'
import { tr } from '../i18n.mjs'
import { grayToAlpha, paintPng, type SelectWhat, type Stroke } from './Editor'
import type { EditInfo, Entry, ToolSource } from './frames.d.ts'
import { src } from './Gallery'
import { message } from './message'
import type { Photo } from './photo'

interface Deps {
  /** O modelo do Editar; sem ele no PC, o botão espera. */
  info: EditInfo | null
  onError: (text: string) => void
  /** Uma geração na fila; false: não saiu. */
  useTool: (from: Entry | Photo, title: string, label: string, call: (run: string, source: ToolSource) => Promise<Entry>, many?: boolean) => Promise<boolean>
  /** O palco deixa de acompanhar a fila: a edição aberta fica nele. */
  hold: () => void
  /** A foto do PC volta ao palco, se a pessoa não abriu outro resultado. */
  putBack: (photo: Photo) => void
}

export const copyOf = (photo: Photo) => URL.createObjectURL(new Blob([photo.bytes as BlobPart]))
const drop = (url: string) => {
  if (url.startsWith('blob:')) URL.revokeObjectURL(url)
}

export function useEditing({ info, onError, useTool, hold, putBack }: Deps) {
  /** url é uma cópia própria quando a imagem é uma foto do PC. id: cada abertura do Editar, porque a mesma imagem pode ser aberta de novo com um pedido dela na fila. */
  const [now, setNow] = useState<{ id: string; from: Entry | Photo; url: string; strokes: Stroke[] } | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [text, setText] = useState('')
  // As aberturas com pedido na fila: a pintura já foi com ele.
  const [sent, setSent] = useState<string[]>([])
  const [count, setCount] = useState(1)
  // Modo Texto: a frase exata, escrita na imagem e conferida (o campo de baixo vira o estilo dela).
  const [letterMode, setLetterMode] = useState(false)
  const [lettering, setLettering] = useState('')
  // A pintura da última edição: "Última pintura" pinta o mesmo lugar de novo, numa imagem do mesmo formato.
  const [lastPaint, setLastPaint] = useState<{ png: Uint8Array; ratio: number } | null>(null)

  const close = () => {
    if (now) drop(now.url)
    setNow(null)
  }
  const start = (from: Entry | Photo) => {
    close()
    onError('')
    setText('')
    setLettering('')
    setNow({ id: crypto.randomUUID(), from, url: 'file' in from ? src(from) : copyOf(from), strokes: [] })
    hold()
  }
  /** Seleção pelo motor: a máscara cinza vira área pintada (alfa), pronta para a pintura. */
  async function select(what: SelectWhat): Promise<string | null> {
    const { from } = now!
    try {
      const source = 'file' in from ? { file: from.file } : { image: from.bytes, width: from.width, height: from.height }
      const gray = await window.api.select(typeof what === 'string' ? { ...source, what } : { ...source, what: 'point', x: what.x, y: what.y })
      const mask = await grayToAlpha(gray)
      if (!mask) onError(typeof what === 'string' ? tr('Nothing to select was found in this image.') : tr('No object found there. Try clicking closer to the middle of it.'))
      return mask
    } catch (err) {
      onError(message(err))
      return null
    }
  }
  // Com a seleção ainda rodando, Editar espera: a máscara chega depois e a edição sairia na imagem toda.
  const ready = !!now && !selecting && (!!text.trim() || (letterMode && !!lettering.trim())) && info?.missing === 0
  async function run() {
    if (!now || !ready) return
    const { id: opened, from, strokes } = now
    const change = text.trim()
    const words = letterMode ? lettering.trim() : ''
    const paint = await paintPng(strokes, from.width, from.height)
    if (paint) setLastPaint({ png: paint, ratio: from.width / from.height })
    // Várias versões: cada uma entra na fila com outra seed; basta uma dar certo para a pintura sair.
    const many = count > 1
    const [title, label] = words ? [tr('Writing the text'), tr('Text: {0}', words)] : [tr('Editing'), tr('Edit: {0}', change)]
    const runs = Array.from({ length: count }, () => useTool(from, title, label, (id, source) => window.api.edit(id, { ...source, text: change, paint, ...(words ? { lettering: words } : {}) }), many))
    setSent(list => [...list, opened])
    const ok = (await Promise.all(runs)).some(Boolean)
    setSent(list => list.filter(id => id !== opened))
    // Nenhuma das versões saiu: o aviso e a foto do PC voltam uma vez só.
    if (many && !ok) {
      onError(tr('The edit did not come out. Try again.'))
      if (!('file' in from)) putBack(from)
    }
    // Falhou ou foi cancelada: a pintura e o texto continuam lá para tentar de novo.
    if (!ok) return hold()
    setNow(open => {
      if (open?.id !== opened) return open
      drop(open.url) // a cópia da foto do PC não serve mais
      return null
    })
  }
  /** A última pintura, quando a imagem aberta tem o mesmo formato. */
  const samePaint = now && lastPaint && Math.abs(Math.log((lastPaint.ratio * now.from.height) / now.from.width)) < 0.01 ? lastPaint.png : null

  /** Há pintura ou texto que se perderia ao fechar. */
  const unsaved = !!now && !sent.includes(now.id) && !!(now.strokes.length || text.trim() || (letterMode && lettering.trim()))

  return { now, unsaved, start, close, select, setSelecting, ready, run, samePaint, text, setText, count, setCount, letterMode, setLetterMode, lettering, setLettering, setStrokes: (strokes: Stroke[]) => setNow(open => open && { ...open, strokes }) }
}

// Apagar pelo Histórico e desfazer: um resultado ou vários vão para a Lixeira do Windows, e o aviso Desfazer os traz de volta.
import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { trn } from '../i18n.mjs'
import type { Entry } from './frames.d.ts'
import type { DeleteMany } from './Gallery'
import { heldInputs } from './held'
import { message } from './message'

type Shown = { image: Entry | null; video: Entry | null }
interface Deps {
  shown: Shown
  setShown: Dispatch<SetStateAction<Shown>>
  setHistory: Dispatch<SetStateAction<Entry[]>>
  /** O resultado com que o Agente está trabalhando. */
  agentOpen: Entry | null
  setAgentOpen: Dispatch<SetStateAction<Entry | null>>
  /** O erro do palco e o das outras páginas. */
  setError: (text: string) => void
  setAlarm: (text: string) => void
  say: (text: string) => void
  /** Onde o App guarda as fotos escolhidas; uma referência, porque apagar vários não redesenha com ele. */
  photos: { current: unknown }
}

export function useTrash({ photos, shown, setShown, setHistory, agentOpen, setAgentOpen, setError, setAlarm, say }: Deps) {
  // Desfazer a última exclusão: fica um tempo na tela, e a exclusão seguinte toma o lugar.
  const [undo, setUndo] = useState<{ files: string[]; busy?: boolean } | null>(null)
  useEffect(() => {
    if (!undo || undo.busy) return
    const t = setTimeout(() => setUndo(null), 15_000)
    return () => clearTimeout(t)
  }, [undo])
  async function undoTrash() {
    if (!undo || undo.busy) return
    setUndo({ ...undo, busy: true })
    try {
      const r = await window.api.trashUndo({ files: undo.files })
      setHistory(r.list)
      if (r.missing) setAlarm(trn(r.missing, '{0} result could not be brought back from the Recycle Bin.', '{0} results could not be brought back from the Recycle Bin.'))
      if (r.back) say(trn(r.back, '{0} result is back in the History', '{0} results are back in the History'))
    } catch (err) {
      setAlarm(message(err))
    } finally {
      setUndo(null)
    }
  }

  /** A foto de partida vai junto, se nada mais a usa. Falhar aqui só a deixa no PC, e o registro diz. */
  const trashPhotos = () => void window.api.trashInputs({ held: heldInputs(photos.current) }).catch(() => {})
  useEffect(() => window.api.onInputsReady(trashPhotos), [])

  // Manda o resultado para a Lixeira do Windows (dá para recuperar de lá) e tira do histórico.
  async function trash(entry: Entry) {
    // Tira da tela antes: um vídeo tocando segura o arquivo e o Windows recusaria mandar para a Lixeira.
    const before = shown
    const drop = (c: Entry | null) => (c?.file === entry.file ? null : c)
    setShown(s => ({ image: drop(s.image), video: drop(s.video) }))
    setAgentOpen(drop)
    try {
      // O vídeo sai da página antes de pedir: espera a tela desenhar sem ele.
      await new Promise(done => requestAnimationFrame(() => setTimeout(done, 0)))
      setHistory(await window.api.trash(entry.file))
      setUndo({ files: [entry.file] })
      trashPhotos()
    } catch (err) {
      setShown(before)
      setAgentOpen(agentOpen)
      setError(message(err))
    }
  }

  // Vários de uma vez (Selecionar, no Histórico e nos Favoritos), em partes. Saem da tela antes, como o de um só; o que não deu para
  // apagar volta com a lista do disco.
  const trashMany = useCallback<DeleteMany>(async (entries, copies, step) => {
    const files = entries.map(e => e.file)
    const going = new Set(files)
    const drop = (c: Entry | null) => (c && going.has(c.file) ? null : c)
    setAlarm('')
    setShown(s => ({ image: drop(s.image), video: drop(s.video) }))
    setAgentOpen(drop)
    setHistory(h => h.filter(e => !going.has(e.file)))
    const gone: string[] = []
    let failed = 0
    let kept = 0
    try {
      await new Promise(done => requestAnimationFrame(() => setTimeout(done, 0)))
      for (let i = 0; i < files.length; i += 20) {
        const part = files.slice(i, i + 20)
        const r = await window.api.trashMany({ files: part, copies })
        failed += r.failed.length
        kept += r.kept
        gone.push(...part.filter(f => !r.failed.includes(f)))
        if (!step(Math.min(files.length, i + 20))) break
      }
      if (failed || kept)
        setAlarm(
          [
            failed && trn(failed, '{0} result could not be deleted. It may be open in another program.', '{0} results could not be deleted. They may be open in another program.'),
            kept && trn(kept, '{0} copy in your results folder could not be deleted.', '{0} copies in your results folder could not be deleted.'),
          ]
            .filter(Boolean)
            .join(' '),
        )
    } catch (err) {
      setAlarm(message(err))
    } finally {
      await window.api.history().then(setHistory, () => {})
    }
    if (!gone.length) return
    setUndo({ files: gone })
    trashPhotos()
  }, [])

  return { undo, undoTrash, trash, trashMany }
}

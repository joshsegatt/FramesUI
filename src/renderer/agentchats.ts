// As conversas do Agente e o que ele lembra: guardadas a cada mudança e de volta ao abrir o app.
import { useEffect, useRef, useState } from 'react'
import { keptTurns, liveTurns, restoreTurns, type AgentTurn } from './AgentChat'
import type { AgentChatInfo } from './frames'

export function useAgentChats() {
  // FramesUI Agent: a conversa fica no App, para trocar de página sem perder.
  const [turns, setTurns] = useState<AgentTurn[]>([])
  // O que o agente faz enquanto pensa chega aqui, e não na página Agente: ela fecha quando a pessoa abre um resultado.
  useEffect(() => window.api.onAgentLive(ev => setTurns(all => liveTurns(all, ev))), [])
  // O que o agente lembra e as conversas guardadas (data/frames-agent.json): a conversa volta ao abrir o app.
  const [memory, setMemory] = useState<string[]>([])
  const [chats, setChats] = useState<AgentChatInfo[]>([])
  const [chatId, setChatId] = useState<string>(() => crypto.randomUUID())
  const loaded = useRef(false)
  useEffect(() => {
    // Sem a memória lida, a próxima gravação a apagaria: se o arquivo está preso, tenta de novo até ler.
    let retry = 0
    const load = () => window.api.agentChats().then(
      d => {
        setMemory(d.memory)
        setChats(d.chats)
        // Só retoma a última conversa se nenhuma começou enquanto a lista chegava (senão a nova seria gravada por cima da antiga).
        if (d.last) {
          const last = d.last
          setTurns(t => {
            if (t.length) return t
            setChatId(last.id)
            return restoreTurns(last.turns)
          })
        }
        loaded.current = true
      },
      () => void (retry = window.setTimeout(load, 3000)),
    )
    void load()
    return () => clearTimeout(retry)
  }, [])
  // Guarda a conversa e a memória a cada mudança, com uma folga (o texto ao vivo muda muitas vezes por segundo).
  useEffect(() => {
    if (!loaded.current) return
    const t = setTimeout(() => {
      const kept = keptTurns(turns)
      const title = turns.find(x => x.role === 'person')?.text.slice(0, 80) ?? ''
      void window.api
        .agentChatSave({ id: chatId, title, turns: kept, memory })
        .then(() => window.api.agentChats())
        .then(d => setChats(d.chats))
        .catch(() => {})
    }, 800)
    return () => clearTimeout(t)
  }, [turns, memory, chatId])

  const newChat = () => {
    setChatId(crypto.randomUUID())
    setTurns([])
  }
  const openChat = (id: string) =>
    void window.api.agentChat({ id }).then(ch => {
      if (!ch) return
      setChatId(ch.id)
      setTurns(restoreTurns(ch.turns))
    })
  // Apagar a conversa aberta começa outra antes: senão a gravação de cada mudança a traria de volta.
  const deleteChat = async (id: string) => {
    if (id === chatId || id === 'all') newChat()
    await (id === 'all' ? window.api.agentChatsClear() : window.api.agentChatDelete({ id }))
    setChats(all => (id === 'all' ? [] : all.filter(x => x.id !== id)))
  }
  /** Depois de restaurar um backup: a memória entra aqui para a próxima gravação da conversa não a desfazer. */
  const reload = () => void window.api.agentChats().then(d => (setMemory(d.memory), setChats(d.chats)), () => {})

  return { turns, setTurns, memory, setMemory, chats, chatId, openChat, newChat, deleteChat, reload }
}

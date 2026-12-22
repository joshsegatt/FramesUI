// Se a tela quebrar, a pessoa vê o que houve e volta com um clique, em vez de uma janela vazia. O que está sendo gerado segue no
// motor e entra no Histórico; o erro vai para o registro local (Copiar diagnóstico).
import { Component, type ReactNode } from 'react'
import { tr } from '../i18n.mjs'

export class Crash extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: '' }
  static getDerivedStateFromError(err: unknown) {
    return { error: String(err instanceof Error ? err.message : err) || 'Unknown error' }
  }
  componentDidCatch(err: unknown) {
    void window.api.screenError({ text: String(err instanceof Error ? (err.stack ?? err.message) : err).slice(0, 2000) }).catch(() => {})
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <main className="crash" role="alert">
        <h1>{tr('This screen stopped working')}</h1>
        <p>{tr('Your images and chats are safe. Reload to go on: what is being generated continues and shows up in the History.')}</p>
        <code>{this.state.error}</code>
        <button className="btn primary" onClick={() => location.reload()} autoFocus>
          {tr('Reload')}
        </button>
      </main>
    )
  }
}

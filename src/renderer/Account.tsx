// Ajustes > Geral > Conta: entrar com o email e um código (src/engine/account.mjs). Opcional, e escondida enquanto não há servidor.
import { useEffect, useState, type ReactNode } from 'react'
import { tr } from '../i18n.mjs'
import { confirmDelete } from './Confirm'
import type { AccountState } from './frames'

const message = (err: unknown) => String(err instanceof Error ? err.message : err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

export function useAccount() {
  const [state, setState] = useState<AccountState | null>(null)
  useEffect(() => {
    void window.api.accountState().then(setState, () => {})
    return window.api.onAccount(setState)
  }, [])
  return state
}

export function Account({ state, hidden, label }: { state: AccountState; hidden: boolean; label: ReactNode }) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const act = async (job: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await job()
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  const ask = () =>
    act(async () => {
      await window.api.accountCode(email)
      setCode('')
      setSent(true)
    })
  const remove = async () => {
    if (!(await confirmDelete({ title: tr('Delete your account?'), text: [tr('Your email and your account are erased from the server. This cannot be undone.'), tr('Everything you made stays on this computer.')], action: tr('Delete account') }))) return
    await act(() => window.api.accountDelete())
  }
  return (
    <section className="set-section" hidden={hidden} data-account={state.email ? 'in' : sent ? 'code' : 'out'}>
      {label}
      <h2>{tr('Account')}</h2>
      <div className="set-card">
        <div className="set-row">
          <span className="set-text">
            <b>{state.email ?? tr('Sign in to FramesUI')}</b>
            <span className="set-desc">
              {state.email
                ? state.kept
                  ? tr('You are signed in on this computer.')
                  : tr('You are signed in until you close FramesUI.')
                : tr('Optional: everything works without an account. Only your email is stored; what you create stays on this computer.')}
            </span>
          </span>
          {state.email && (
            <span className="set-get">
              <button className="btn small" disabled={busy} onClick={() => void act(() => window.api.accountLeave().then(() => setSent(false)))} data-account-leave>
                {tr('Sign out')}
              </button>
              <button className="btn small" disabled={busy} onClick={() => void remove()} data-account-delete>
                {tr('Delete account')}
              </button>
            </span>
          )}
        </div>
        {!state.email && (
          <form
            className="account-form"
            onSubmit={ev => {
              ev.preventDefault()
              void (sent ? act(() => window.api.accountEnter(email, code)) : ask())
            }}
          >
            {!sent ? (
              <label className="field">
                <span>{tr('Email')}</span>
                <input type="email" autoComplete="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} data-account-email />
              </label>
            ) : (
              <label className="field">
                <span>{tr('Code sent to {0}', email.trim())}</span>
                <input type="text" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={14} value={code} onChange={e => setCode(e.target.value)} data-account-code />
              </label>
            )}
            <button className="btn" disabled={busy || !(sent ? code : email).trim()} aria-busy={busy || undefined} data-account-go>
              {sent ? tr('Sign in') : tr('Send me a code')}
            </button>
            {sent && (
              <button type="button" className="link" onClick={() => (setSent(false), setError(''))}>
                {tr('Use another email')}
              </button>
            )}
          </form>
        )}
        {error && (
          <p className="set-status account-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  )
}

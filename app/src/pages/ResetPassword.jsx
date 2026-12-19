import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { Mark, Wordmark } from '../components/Brand.jsx'
import { authError } from '../lib/authErrors.js'

export default function ResetPassword() {
  const navigate = useNavigate()
  const [ready, setReady] = useState(false)
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState('idle') // idle | busy | done | error
  const [error, setError] = useState(null)

  // Der Recovery-Link setzt via detectSessionInUrl automatisch eine Session.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setReady(!!data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) setReady(true)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  async function handleSubmit(e) {
    e.preventDefault()
    setStatus('busy')
    setError(null)
    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      setStatus('error')
      setError(authError(error))
      return
    }
    setStatus('done')
    setTimeout(() => navigate('/', { replace: true }), 1500)
  }

  return (
    <div className="min-h-screen bg-paper">
      <div className="w-full max-w-md mx-auto px-6 safe-top">
        <div className="flex items-center gap-3 pt-4 pb-10">
          <Mark className="w-10 h-10" />
          <Wordmark className="text-2xl" />
        </div>
        <h1 className="h-display text-[34px]">Neues Passwort</h1>
        <p className="text-sage-600 mt-2 mb-8">Vergib ein neues Passwort für dein Konto.</p>

        {status === 'done' ? (
          <p className="note-ok">Passwort geändert. Du wirst weitergeleitet …</p>
        ) : !ready ? (
          <div className="card p-6">
            <p className="text-[15px] text-sage-600 leading-relaxed">
              Dieser Link ist ungültig oder abgelaufen. Fordere über „Passwort vergessen?“ einen neuen an.
            </p>
            <Link to="/login" className="btn-primary w-full mt-6">Zur Anmeldung</Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="label" htmlFor="new-password">Neues Passwort</label>
              <input id="new-password" type="password" required minLength={8} autoComplete="new-password"
                value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mindestens 8 Zeichen"
                className="input" disabled={status === 'busy'} />
            </div>
            {error && <p className="note-error" role="alert">{error}</p>}
            <button type="submit" className="btn-primary w-full" disabled={status === 'busy'}>
              {status === 'busy' ? 'Einen Moment …' : 'Passwort speichern'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

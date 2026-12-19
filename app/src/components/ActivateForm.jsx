import { useState } from 'react'
import { activatePackage } from '../lib/household.js'
import { friendlyError } from '../lib/authErrors.js'

export default function ActivateForm({ onDone }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try { await activatePackage(code); onDone?.() }
    catch (err) { setError(friendlyError(err, 'Der Code konnte nicht geprüft werden.')); setBusy(false) }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="label" htmlFor="activation-code">Code</label>
        <input id="activation-code" type="text" required autoCapitalize="characters" autoCorrect="off"
          value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="PLNM-XXXX-XXXX"
          className="input font-mono tracking-widest uppercase" disabled={busy} />
      </div>
      {error && <p className="note-error" role="alert">{error}</p>}
      <button type="submit" className="btn-primary w-full" disabled={busy || !code.trim()}>{busy ? 'Wird geprüft …' : 'Koppeln'}</button>
    </form>
  )
}

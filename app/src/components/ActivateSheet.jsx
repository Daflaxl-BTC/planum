import { useState } from 'react'
import { activatePackage } from '../lib/household.js'
import { friendlyError } from '../lib/authErrors.js'
import { Sheet, useUi } from './ui.jsx'

// Sticker-Set koppeln: Der Code aus der Verpackung ordnet die Sticker dem Haushalt zu.
export default function ActivateSheet({ open, onClose, onDone }) {
  const ui = useUi()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const pkg = await activatePackage(code)
      const n = Math.floor((pkg?.slot_count ?? 20) / 2) || pkg?.slot_count
      ui.toast(`Sticker-Set gekoppelt. Platz für ${n} weitere Pflanzen.`, { tone: 'ok' })
      setCode('')
      onDone?.()
      onClose()
    } catch (err) {
      setError(friendlyError(err, 'Der Code konnte nicht geprüft werden.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Sticker-Set koppeln">
      <p className="text-[15px] text-sage-700 leading-relaxed">
        Der Code steht innen in der Verpackung. Er ordnet die Sticker deinem Haushalt zu, damit niemand sonst sie einrichten kann.
      </p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <div>
          <label className="label" htmlFor="pkg-code">Code</label>
          <input id="pkg-code" className="input font-mono tracking-widest uppercase" required autoCapitalize="characters" autoCorrect="off"
            value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="PLNM-XXXX-XXXX" disabled={busy} />
        </div>
        {error && <p className="note-error" role="alert">{error}</p>}
        <button type="submit" className="btn-primary w-full" disabled={busy || !code.trim()}>{busy ? 'Wird geprüft …' : 'Koppeln'}</button>
      </form>
    </Sheet>
  )
}

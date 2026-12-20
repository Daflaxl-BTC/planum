import { useCallback, useEffect, useState } from 'react'
import { buyPack, creditBalance, loadPacks, storeAvailable } from '../lib/store.js'
import { quotaStatus } from '../lib/aiApi.js'
import { Sheet, Spinner, useUi } from './ui.jsx'
import { SparklesIcon } from './Icons.jsx'

// KI-Guthaben aufladen (In-App-Kauf). Zeigt Guthaben, Monatskontingent, drei Pakete mit dem
// Preis aus dem App Store und was Punkte kosten. Auf der Website nur Hinweis auf die iPhone-App.
export default function CreditsSheet({ open, onClose, reason }) {
  const ui = useUi()
  const [balance, setBalance] = useState(null)
  const [packs, setPacks] = useState(null)
  const [quota, setQuota] = useState(null)
  const [buying, setBuying] = useState(null)
  const [error, setError] = useState(null)

  const refresh = useCallback(() => {
    creditBalance().then(setBalance).catch(() => setBalance(null))
    quotaStatus().then(setQuota).catch(() => setQuota(null))
  }, [])

  useEffect(() => {
    if (!open) return
    setError(null)
    refresh()
    loadPacks().then(setPacks).catch(() => setPacks([]))
  }, [open, refresh])

  async function buy(pack) {
    if (buying) return
    setBuying(pack.id)
    setError(null)
    try {
      const res = await buyPack(pack.id)
      if (res.status === 'success') {
        ui.toast(`${res.points ?? pack.points} KI-Punkte gutgeschrieben.`, { tone: 'ok' })
        setBalance(res.balance ?? null)
        refresh()
      } else if (res.status === 'pending') {
        ui.toast('Der Kauf wartet noch auf Freigabe. Die Punkte kommen automatisch, sobald er bestätigt ist.', { duration: 8000 })
      }
    } catch {
      setError('Der Kauf ließ sich gerade nicht abschließen. Es wurde nichts abgebucht, oder die Punkte werden beim nächsten Start nachgetragen.')
    } finally {
      setBuying(null)
    }
  }

  const row = (bucket, label) => {
    const q = quota?.[bucket]
    if (!q) return null
    return (
      <div className="flex items-center justify-between text-sm">
        <span className="text-sage-700">{label}</span>
        <span className="font-semibold text-forest-900">{Math.max(0, q.quota - q.used)} von {q.quota} frei</span>
      </div>
    )
  }

  return (
    <Sheet open={open} onClose={onClose} title="KI-Guthaben">
      {reason && <p className="text-[15px] text-forest-900 font-semibold mb-2">{reason}</p>}
      <div className="rounded-3xl bg-forest-800 text-paper-50 p-5 flex items-center gap-4">
        <span className="w-12 h-12 rounded-2xl bg-paper-50/10 flex items-center justify-center flex-shrink-0">
          <SparklesIcon className="w-6 h-6 text-clay-300" />
        </span>
        <div>
          <p className="text-xs uppercase tracking-wider text-forest-200">Dein Guthaben</p>
          <p className="font-display text-3xl leading-tight" data-testid="credit-balance">{balance == null ? '…' : `${balance} Punkte`}</p>
        </div>
      </div>

      <div className="card-flat p-4 mt-3 space-y-1.5">
        <p className="text-xs font-semibold text-forest-700 uppercase tracking-wider mb-1">Monatskontingent</p>
        {row('chat', 'Assistent')}
        {row('diagnose', 'Fotoanalysen')}
        {!quota && <p className="text-sm text-sage-600">Wird geladen …</p>}
      </div>

      <p className="text-sm text-sage-700 mt-4 leading-relaxed">
        Ist das Monatskontingent aufgebraucht, zahlt Planum mit Punkten: eine Nachricht an den Assistenten kostet 1 Punkt,
        eine Fotoanalyse (Artbestimmung, Diagnose oder Foto im Chat) 3 Punkte. Gekauftes Guthaben verfällt nicht.
      </p>

      {storeAvailable() ? (
        <div className="space-y-2 mt-4">
          {packs === null && <div className="py-4 flex justify-center"><Spinner className="w-6 h-6" /></div>}
          {packs?.map((p) => (
            <button key={p.id} onClick={() => buy(p)} disabled={!!buying || !p.available}
              className="card w-full p-4 flex items-center gap-3 text-left disabled:opacity-60" data-testid="credit-pack">
              <span className="flex-1">
                <span className="font-semibold text-forest-900 block">{p.points} KI-Punkte</span>
                {p.hint && <span className="text-xs text-moss-700 font-semibold">{p.hint}</span>}
              </span>
              <span className="btn-primary btn-sm min-w-[6rem] justify-center">
                {buying === p.id ? <Spinner className="w-4 h-4" /> : (p.displayPrice ?? 'Nicht verfügbar')}
              </span>
            </button>
          ))}
          <p className="text-[11px] text-sage-500 leading-relaxed pt-1">
            Bezahlt wird über deine Apple-ID. Erstattungen laufen über Apple. Mit dem Löschen des Kontos verfällt das Guthaben.
          </p>
        </div>
      ) : (
        <p className="text-sm text-sage-600 mt-4 rounded-2xl bg-paper-300/60 p-4">
          Guthaben lädst du in der PlanumPlants-App auf dem iPhone auf. Es gilt danach auch hier.
        </p>
      )}

      {error && <p className="note-error mt-3" role="alert">{error}</p>}
    </Sheet>
  )
}

// Öffnet den Kaufdialog, wenn ein Kontingent aufgebraucht ist (Ereignis aus aiApi).
export function CreditsHost() {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState(null)
  useEffect(() => {
    const onNeed = (e) => {
      const kind = e.detail?.kind
      setReason(kind === 'diagnose' || kind === 'identify'
        ? 'Deine Fotoanalysen für diesen Monat sind aufgebraucht.'
        : kind ? 'Dein KI-Kontingent für diesen Monat ist aufgebraucht.' : null)
      setOpen(true)
    }
    window.addEventListener('planum:need-credits', onNeed)
    return () => window.removeEventListener('planum:need-credits', onNeed)
  }, [])
  return <CreditsSheet open={open} onClose={() => setOpen(false)} reason={reason} />
}

import { useRef, useState } from 'react'
import { diagnosePlant } from '../lib/aiApi.js'
import { CameraIcon } from './Icons.jsx'

export const HEALTH_META = {
  gesund: { label: 'Sieht gesund aus', dot: 'bg-green-500' },
  beobachten: { label: 'Im Blick behalten', dot: 'bg-amber-400' },
  behandeln: { label: 'Braucht Behandlung', dot: 'bg-red-500' },
  unklar: { label: 'Nicht eindeutig', dot: 'bg-sage-300' },
}
const WHEN = { sofort: 'Sofort', diese_woche: 'Diese Woche', beobachten: 'Beobachten' }
const LIKELIHOOD = { niedrig: 'möglich', mittel: 'wahrscheinlich', hoch: 'sehr wahrscheinlich' }

// Ergebnis einer Diagnose (neues Claude-Format) – auch für den Zustand im Verlauf.
export function DiagnosisResult({ d }) {
  const meta = HEALTH_META[d.health] ?? HEALTH_META.unklar
  return (
    <div>
      <div className="flex items-center gap-2">
        <span className={`w-2.5 h-2.5 rounded-full ${meta.dot}`} />
        <p className="text-sm font-medium text-sage-800">{meta.label}</p>
      </div>
      <p className="text-sm text-sage-700 mt-2 leading-relaxed">{d.summary}</p>
      {d.findings?.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {d.findings.map((f, i) => (
            <li key={i} className="text-xs text-sage-600">
              <span className="font-medium text-sage-800">{f.issue}</span> · {LIKELIHOOD[f.likelihood] ?? f.likelihood}
              {f.evidence && <span className="block text-sage-500">{f.evidence}</span>}
            </li>
          ))}
        </ul>
      )}
      {d.actions?.length > 0 && (
        <ol className="mt-3 space-y-1.5">
          {d.actions.map((a, i) => (
            <li key={i} className="text-xs text-sage-700 flex gap-2">
              <span className="flex-shrink-0 px-1.5 rounded bg-moss-50 text-moss-700">{WHEN[a.when] ?? a.when}</span>
              <span>{a.step}</span>
            </li>
          ))}
        </ol>
      )}
      {d.see_expert && (
        <p className="text-xs text-earth-700 mt-3">Tipp: Lass die Pflanze zusätzlich in einer Gärtnerei ansehen.</p>
      )}
    </div>
  )
}

export default function PhotoDiagnosis({ plant, onDone }) {
  const fileRef = useRef(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)

  async function onFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const res = await diagnosePlant(plant.id, file, note.trim())
      setResult(res)
      onDone?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card p-4">
      <div className="flex items-center gap-2">
        <CameraIcon className="w-5 h-5 text-moss-600" />
        <h3 className="font-semibold text-sage-900 text-sm">Foto-Diagnose</h3>
        {result?.quota && (
          <span className="ml-auto text-[11px] text-sage-400">
            {result.quota.quota - result.quota.used} von {result.quota.quota} übrig
          </span>
        )}
      </div>
      <p className="text-xs text-sage-500 mt-1">
        Schädlinge, Krankheiten oder Pflegefehler erkennen. Fotografiere die auffällige Stelle aus der Nähe.
      </p>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={300}
        placeholder="Was fällt dir auf? (optional)"
        className="w-full mt-3 rounded-full border border-sage-200 px-4 py-2 text-sm focus:outline-none focus:border-moss-400"
        disabled={busy}
      />
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
      <button onClick={() => fileRef.current?.click()} disabled={busy} className="btn-primary w-full mt-3 text-sm disabled:opacity-50">
        {busy ? 'Wird analysiert …' : 'Foto aufnehmen'}
      </button>
      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
      {result?.diagnosis && (
        <div className="mt-4 pt-4 border-t border-sage-100">
          <DiagnosisResult d={result.diagnosis} />
        </div>
      )}
    </div>
  )
}

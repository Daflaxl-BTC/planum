import { useRef } from 'react'
import { updateSlot, useSlot } from '../lib/chatStore.js'
import { diagnosePlant } from '../lib/aiApi.js'
import { AiBadge, QuotaHint, Spinner, useUi } from './ui.jsx'
import { CameraIcon } from './Icons.jsx'

export const HEALTH_META = {
  gesund: { label: 'Sieht gesund aus', dot: 'bg-moss-500', bg: 'bg-moss-50', text: 'text-moss-700' },
  beobachten: { label: 'Im Blick behalten', dot: 'bg-ochre-400', bg: 'bg-ochre-50', text: 'text-ochre-700' },
  behandeln: { label: 'Braucht Behandlung', dot: 'bg-clay-500', bg: 'bg-clay-50', text: 'text-clay-700' },
  unklar: { label: 'Nicht eindeutig', dot: 'bg-sage-400', bg: 'bg-sage-100', text: 'text-sage-700' },
}
const WHEN = { sofort: 'Sofort', diese_woche: 'Diese Woche', beobachten: 'Beobachten' }
const LIKELIHOOD = { niedrig: 'möglich', mittel: 'wahrscheinlich', hoch: 'sehr wahrscheinlich' }

// Ergebnis einer Diagnose, auch für den gespeicherten Zustand im Bilderverlauf.
export function DiagnosisResult({ d }) {
  const meta = HEALTH_META[d.health] ?? HEALTH_META.unklar
  return (
    <div>
      <span className={`chip ${meta.bg} ${meta.text}`}><span className={`w-2 h-2 rounded-full ${meta.dot}`} />{meta.label}</span>
      {d.summary && <p className="text-[15px] text-forest-900 mt-3 leading-relaxed">{d.summary}</p>}
      {d.findings?.length > 0 && (
        <ul className="mt-4 space-y-3">
          {d.findings.map((f, i) => (
            <li key={i} className="text-sm">
              <span className="font-semibold text-forest-900">{f.issue}</span>
              <span className="text-sage-500"> · {LIKELIHOOD[f.likelihood] ?? f.likelihood}</span>
              {f.evidence && <span className="block text-sage-600 mt-0.5 leading-snug">{f.evidence}</span>}
            </li>
          ))}
        </ul>
      )}
      {d.actions?.length > 0 && (
        <ol className="mt-4 space-y-2">
          {d.actions.map((a, i) => (
            <li key={i} className="text-sm text-forest-900 flex gap-3 items-start">
              <span className="chip bg-forest-800 text-paper-50 flex-shrink-0 !py-1">{WHEN[a.when] ?? a.when}</span>
              <span className="leading-snug pt-0.5">{a.step}</span>
            </li>
          ))}
        </ol>
      )}
      {d.see_expert && (
        <p className="text-sm text-clay-700 bg-clay-50 rounded-2xl px-3 py-2 mt-4">Lass die Pflanze zusätzlich in einer Gärtnerei ansehen.</p>
      )}
    </div>
  )
}

const DIAG_INIT = { note: '', busy: false, error: null, result: null }

export default function PhotoDiagnosis({ plant, onDone }) {
  const ui = useUi()
  const fileRef = useRef(null)
  // Zustand außerhalb der Komponente: Beobachtung, laufende Auswertung und Ergebnis bleiben beim
  // Wechsel zwischen den Reitern erhalten.
  const key = `diagnose:${plant.id}`
  const { note, busy, error, result } = useSlot(key, DIAG_INIT)
  const set = (patch) => updateSlot(key, patch)
  const setNote = (v) => set({ note: v })

  async function pick() {
    if (!(await ui.ensureAiConsent())) return
    fileRef.current?.click()
  }

  async function onFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    set({ busy: true, error: null, result: null })
    try {
      const res = await diagnosePlant(plant.id, file, note.trim())
      set({ result: res, note: '' })
      onDone?.()
    } catch (err) {
      set({ error: err.message })
    } finally {
      set({ busy: false })
    }
  }

  return (
    <div className="card p-4">
      <div className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-2xl bg-forest-800 text-clay-300 flex items-center justify-center flex-shrink-0">
          <CameraIcon className="w-5 h-5" />
        </span>
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-forest-900">Foto-Diagnose</h3>
          <p className="text-xs text-sage-500">Schädlinge, Krankheiten und Pflegefehler erkennen.</p>
        </div>
      </div>
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300}
        placeholder="Was fällt dir auf? (optional)" aria-label="Beobachtung"
        className="input mt-4" disabled={busy} />
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
      <button onClick={pick} disabled={busy} className="btn-primary w-full mt-3">
        {busy ? <Spinner className="w-5 h-5 !border-paper-50/30 !border-t-paper-50" /> : <CameraIcon className="w-5 h-5" />}
        {busy ? 'Foto wird ausgewertet …' : 'Auffällige Stelle fotografieren'}
      </button>
      <p className="text-xs text-sage-500 mt-2 leading-snug">Geh nah heran und fotografiere bei Tageslicht. Blattunterseiten zeigen Schädlinge oft zuerst.</p>
      {error && <p className="note-error mt-3" role="alert">{error}</p>}
      {result?.diagnosis && (
        <div className="mt-5 pt-5 border-t border-forest-800/10 animate-fade-up">
          <DiagnosisResult d={result.diagnosis} />
          <div className="mt-4 flex items-center justify-between"><AiBadge /><QuotaHint quota={result.quota} noun="Diagnosen" /></div>
        </div>
      )}
    </div>
  )
}

import { useState } from 'react'
import { scanSpecies } from '../lib/aiApi.js'
import { LIGHT } from '../lib/careMeta.js'
import OriginMap, { regionNames } from './OriginMap.jsx'
import { AiBadge, Spinner, useUi } from './ui.jsx'
import { GlobeIcon } from './Icons.jsx'

const HUMIDITY = { niedrig: 'niedrige', mittel: 'mittlere', hoch: 'hohe' }

// Herkunft und die daraus abgeleiteten Pflegeregeln (Licht, Luftfeuchte, Winterruhe).
export default function OriginCard({ species, onUpdated }) {
  const ui = useUi()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  if (!species) return null
  const name = species.common_name_de || species.scientific_name

  async function generate() {
    if (!(await ui.ensureAiConsent())) return
    setBusy(true)
    setError(null)
    try {
      await scanSpecies({ speciesId: species.id })
      onUpdated?.()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (!species.origin_summary) {
    return (
      <div className="rounded-4xl bg-forest-800 text-paper-50 overflow-hidden">
        <OriginMap className="w-full opacity-60" />
        <div className="p-5 -mt-6 relative">
          <h3 className="font-display text-xl">Woher kommt {name}?</h3>
          <p className="text-sm text-forest-200 mt-1 leading-relaxed">
            Aus dem natürlichen Standort ergeben sich Licht, Luftfeuchte und Winterruhe. Die Herkunft wird einmal ermittelt und dann gespeichert.
          </p>
          <button onClick={generate} disabled={busy} className="btn btn-sm bg-paper-50 text-forest-900 mt-4">
            {busy ? <Spinner className="w-4 h-4" /> : <GlobeIcon className="w-4 h-4" />}
            {busy ? 'Wird ermittelt …' : 'Herkunft ermitteln'}
          </button>
          {error && <p className="text-sm text-clay-300 mt-3">{error}</p>}
        </div>
      </div>
    )
  }

  const c = species.climate ?? {}
  const p = species.care_profile ?? {}
  const names = regionNames(species.native_regions ?? [])
  const rules = [
    c.temp_min_c != null && ['Klima am Naturstandort', `${Math.round(c.temp_min_c)} bis ${Math.round(c.temp_max_c)} °C, ${HUMIDITY[c.humidity] ?? 'mittlere'} Luftfeuchte`],
    p.light && ['Licht', LIGHT[p.light]?.label ? `${LIGHT[p.light].label}, ${LIGHT[p.light].hint}` : p.light],
    p.winter_rest_note && ['Winter', p.winter_rest_note],
    p.fertilize_note && ['Düngen', p.fertilize_note],
  ].filter(Boolean)

  return (
    <div className="rounded-4xl bg-forest-800 text-paper-50 overflow-hidden">
      <OriginMap codes={species.native_regions ?? []} className="w-full" />
      <div className="p-5 -mt-4 relative">
        {names.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-3">
            {names.map((n) => <span key={n} className="chip bg-clay-500/25 text-clay-100">{n}</span>)}
          </div>
        )}
        <p className="text-[15px] leading-relaxed">{species.origin_summary}</p>
        {rules.length > 0 && (
          <dl className="mt-4 space-y-3">
            {rules.map(([k, v]) => (
              <div key={k}>
                <dt className="text-[11px] font-semibold uppercase tracking-[.14em] text-forest-300">{k}</dt>
                <dd className="text-sm text-forest-100 leading-snug mt-0.5">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        {p.common_mistakes?.length > 0 && (
          <div className="mt-4 rounded-2xl bg-paper-50/[.07] p-3">
            <p className="text-[11px] font-semibold uppercase tracking-[.14em] text-forest-300 mb-1">Häufige Fehler</p>
            <ul className="text-sm text-forest-100 space-y-1 list-disc pl-4">
              {p.common_mistakes.slice(0, 3).map((m, i) => <li key={i}>{m}</li>)}
            </ul>
          </div>
        )}
        <div className="mt-4 [&_span]:!text-forest-300"><AiBadge>KI-Einschätzung, einmal je Art erstellt</AiBadge></div>
      </div>
    </div>
  )
}

import { useState } from 'react'
import { scanSpecies } from '../lib/aiApi.js'

// Herkunft + daraus abgeleitete Pflegeregeln. Die SVG-Karte folgt mit dem
// Design-Stream (Natural Earth, WGSRPD-Regionen aus species.native_regions).
const HUMIDITY = { niedrig: 'niedrige', mittel: 'mittlere', hoch: 'hohe' }
const LIGHT = { low: 'Schatten verträgt sie', medium: 'Halbschatten', bright: 'hell, ohne pralle Mittagssonne', direct: 'volle Sonne' }

export default function OriginCard({ species, onUpdated }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  if (!species) return null

  async function generate() {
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
      <div className="card p-4">
        <h3 className="font-semibold text-sage-900 text-sm">Herkunft</h3>
        <p className="text-xs text-sage-500 mt-1">Woher kommt {species.common_name_de || species.scientific_name}, und was folgt daraus für die Pflege?</p>
        <button onClick={generate} disabled={busy} className="btn-ghost mt-3 text-sm disabled:opacity-50">
          {busy ? 'Wird ermittelt …' : 'Herkunft anzeigen'}
        </button>
        {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
      </div>
    )
  }

  const c = species.climate ?? {}
  const p = species.care_profile ?? {}
  return (
    <div className="card p-4">
      <h3 className="font-semibold text-sage-900 text-sm">Herkunft</h3>
      <p className="text-sm text-sage-700 mt-1 leading-relaxed">{species.origin_summary}</p>
      <ul className="mt-3 space-y-1 text-xs text-sage-600">
        {c.temp_min_c != null && <li>Am Naturstandort {c.temp_min_c}–{c.temp_max_c} °C, {HUMIDITY[c.humidity] ?? ''} Luftfeuchte</li>}
        {p.light && <li>Licht: {LIGHT[p.light] ?? p.light}</li>}
        {p.winter_rest_note && <li>Winter: {p.winter_rest_note}</li>}
        {p.fertilize_note && <li>Düngen: {p.fertilize_note}</li>}
      </ul>
      <p className="text-[10px] text-sage-400 mt-3">KI-Schätzung · der Gießplan berücksichtigt Jahreszeit, Heizperiode und Licht</p>
    </div>
  )
}

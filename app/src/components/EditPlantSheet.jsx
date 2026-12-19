import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { LIGHT, ROOMS } from '../lib/careMeta.js'
import { friendlyError } from '../lib/authErrors.js'
import { Sheet } from './ui.jsx'
import SpeciesSelect from './SpeciesSelect.jsx'

export function RoomPicker({ value, onChange }) {
  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-2">
        {ROOMS.map((r) => (
          <button type="button" key={r} onClick={() => onChange(value === r ? '' : r)} aria-pressed={value === r}
            className={`h-10 px-3.5 rounded-full text-sm font-medium border transition-colors
              ${value === r ? 'bg-forest-800 text-paper-50 border-forest-800' : 'bg-paper-50 text-forest-700 border-forest-800/15'}`}>
            {r}
          </button>
        ))}
      </div>
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} maxLength={60}
        placeholder="oder genauer: Fensterbank Ost" className="input" aria-label="Standort" />
    </div>
  )
}

export function LightPicker({ value, onChange }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {Object.entries(LIGHT).map(([key, l]) => (
        <button type="button" key={key} onClick={() => onChange(value === key ? '' : key)} aria-pressed={value === key}
          className={`rounded-2xl border p-3 text-left transition-colors
            ${value === key ? 'bg-forest-800 text-paper-50 border-forest-800' : 'bg-paper-50 text-forest-800 border-forest-800/15'}`}>
          <span className="block text-sm font-semibold">{l.label}</span>
          <span className={`block text-xs mt-0.5 ${value === key ? 'text-forest-200' : 'text-sage-500'}`}>{l.hint}</span>
        </button>
      ))}
    </div>
  )
}

export default function EditPlantSheet({ plant, open, onClose, onSaved }) {
  const [nickname, setNickname] = useState('')
  const [location, setLocation] = useState('')
  const [light, setLight] = useState('')
  const [speciesId, setSpeciesId] = useState('')
  const [speciesList, setSpeciesList] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!open) return
    setNickname(plant.nickname ?? '')
    setLocation(plant.location ?? '')
    setLight(plant.light_condition ?? '')
    setSpeciesId(plant.species_id ?? '')
    setError(null)
    let active = true
    supabase.from('plant_species').select('id, common_name_de, scientific_name').order('common_name_de')
      .then(({ data }) => { if (active) setSpeciesList(data ?? []) })
    return () => { active = false }
  }, [open, plant])

  async function save(e) {
    e.preventDefault()
    if (!nickname.trim()) return
    setBusy(true)
    setError(null)
    const patch = { nickname: nickname.trim(), location: location.trim() || null, light_condition: light || null }
    // Die Art lässt sich nachtragen oder ändern. Eine gewählte Art ersetzt die bloße Vermutung
    // aus der Erkennung; das Feld zu leeren entfernt die Art nicht versehentlich.
    if (speciesId && speciesId !== (plant.species_id ?? '')) {
      patch.species_id = speciesId
      patch.detected_species_name = null
      patch.detected_confidence = null
    }
    const { error: err } = await supabase.from('plants').update(patch).eq('id', plant.id)
    setBusy(false)
    if (err) { setError(friendlyError(err)); return }
    onSaved?.()
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title="Pflanze bearbeiten">
      <form onSubmit={save} className="space-y-5">
        <div>
          <label className="label" htmlFor="edit-name">Name</label>
          <input id="edit-name" className="input" required maxLength={60} value={nickname} onChange={(e) => setNickname(e.target.value)} />
        </div>
        <div>
          <span className="label">Art</span>
          <SpeciesSelect species={speciesList} value={speciesId} onChange={setSpeciesId} />
          <p className="text-xs text-sage-500 mt-2">
            {plant.species_id ? 'Aus der Art ergeben sich Gieß- und Düngeabstände.'
              : 'Noch keine Art hinterlegt: Es gilt ein Standardplan. Mit der Art passen sich die Abstände an.'}
          </p>
        </div>
        <div>
          <span className="label">Standort</span>
          <RoomPicker value={location} onChange={setLocation} />
        </div>
        <div>
          <span className="label">Licht am Standort</span>
          <LightPicker value={light} onChange={setLight} />
          <p className="text-xs text-sage-500 mt-2">Das Licht fließt in den Gießrhythmus ein: mehr Sonne, kürzere Abstände.</p>
        </div>
        {error && <p className="note-error" role="alert">{error}</p>}
        <button type="submit" className="btn-primary w-full" disabled={busy}>{busy ? 'Wird gespeichert …' : 'Speichern'}</button>
      </form>
    </Sheet>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import PlantArt from './PlantArt.jsx'
import { CheckIcon, ChevronDownIcon, XIcon } from './Icons.jsx'

// Suchfeld für die Art. Die Art ist nie Pflicht: Ohne sie gilt ein Standardplan.
export default function SpeciesSelect({ species, value, onChange }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const containerRef = useRef(null)
  const inputRef = useRef(null)
  const selected = useMemo(() => species.find((s) => s.id === value) ?? null, [species, value])

  useEffect(() => { if (!open) setQuery(selected ? selected.common_name_de || selected.scientific_name : '') }, [selected, open])
  useEffect(() => {
    function onClick(e) { if (containerRef.current && !containerRef.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('touchstart', onClick)
    return () => { document.removeEventListener('mousedown', onClick); document.removeEventListener('touchstart', onClick) }
  }, [])

  const filtered = useMemo(() => {
    if (!open) return []
    const q = query.trim().toLowerCase()
    const list = !q ? species : species.filter((s) =>
      (s.common_name_de ?? '').toLowerCase().includes(q) || (s.scientific_name ?? '').toLowerCase().includes(q))
    return list.slice(0, 40)
  }, [open, query, species])

  function pick(s) { onChange(s.id); setQuery(s.common_name_de || s.scientific_name); setOpen(false); inputRef.current?.blur() }

  return (
    <div ref={containerRef} className="relative">
      <input ref={inputRef} type="text" value={query} autoComplete="off" aria-label="Art suchen"
        onChange={(e) => { setQuery(e.target.value); setOpen(true); if (value) onChange('') }}
        onFocus={() => { if (selected) setQuery(''); setOpen(true) }}
        placeholder="Art suchen, zum Beispiel Monstera" className="input pr-12" />
      <button type="button" tabIndex={-1} aria-label={value ? 'Auswahl löschen' : 'Liste öffnen'}
        onClick={() => { if (value) { onChange(''); setQuery(''); setOpen(true); inputRef.current?.focus() } else setOpen((o) => !o) }}
        className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center text-sage-500">
        {value ? <XIcon className="w-4 h-4" /> : <ChevronDownIcon className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />}
      </button>
      {open && (
        <div className="absolute z-20 inset-x-0 mt-2 rounded-3xl border border-forest-800/10 bg-paper-50 shadow-lift overflow-hidden">
          {filtered.length === 0 ? (
            <p className="px-4 py-4 text-sm text-sage-600">Keine Art gefunden. Du kannst die Pflanze trotzdem anlegen und die Art später klären.</p>
          ) : (
            <ul className="max-h-72 overflow-y-auto py-1">
              {filtered.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => pick(s)}
                    className={`w-full flex items-center gap-3 px-3 py-2 text-left ${s.id === value ? 'bg-forest-800/5' : ''}`}>
                    <PlantArt name={s.scientific_name} species={`${s.scientific_name} ${s.common_name_de}`} className="w-10 h-10 flex-shrink-0" rounded="rounded-xl" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[15px] font-medium text-forest-900 truncate">{s.common_name_de || s.scientific_name}</span>
                      <span className="block text-xs text-sage-500 italic truncate">{s.scientific_name}</span>
                    </span>
                    {s.id === value && <CheckIcon className="w-4 h-4 text-forest-700 flex-shrink-0" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

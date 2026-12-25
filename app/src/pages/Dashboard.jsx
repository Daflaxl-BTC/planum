import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useDataChanged } from '../lib/useDataChanged.js'
import { useAuth } from '../contexts/AuthContext.jsx'
import { PlantImage } from '../components/PlantArt.jsx'
import StatusDot from '../components/StatusDot.jsx'
import { Spinner, statusStyle, useUi } from '../components/ui.jsx'
import { CheckIcon, ChevronRightIcon, NfcIcon, PlusIcon, UsersIcon } from '../components/Icons.jsx'
import { overallStatus, statusForDueDate, formatDueLabel } from '../lib/careLogic.js'
import { describeLog, useLiveCare } from '../lib/liveCare.js'
import { CARE } from '../lib/careMeta.js'
import { useLogCare } from '../lib/useLogCare.js'
import { FREE_PLANT_LIMIT, freePlantUsage } from '../lib/plantLimit.js'

const DAY = 86400000

function endOfToday() {
  const d = new Date()
  d.setHours(23, 59, 59, 999)
  return d.getTime()
}

export default function Dashboard() {
  const { user } = useAuth()
  const ui = useUi()
  const [plants, setPlants] = useState([])
  const [cover, setCover] = useState(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState('all')
  const [busyKey, setBusyKey] = useState(null)

  const load = useCallback(async () => {
    const [{ data, error }, { data: covers }] = await Promise.all([
      supabase.from('plants')
        .select(`id, nickname, photo_url, detected_species_name, location, slot_uuid,
                 next_water_due_at, next_fertilize_due_at, last_watered_at,
                 species:plant_species(common_name_de, scientific_name)`)
        .is('archived_at', null)
        .order('created_at', { ascending: false }),
      supabase.from('care_covers').select('id, starts_at, ends_at')
        .gt('ends_at', new Date().toISOString()).order('starts_at', { ascending: true }).limit(1),
    ])
    setFailed(!!error)
    if (!error) setPlants(data ?? [])
    setCover(covers?.[0] ?? null)
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])
  useDataChanged(load)

  // Live: andere Haushaltsmitglieder oder die Vertretung tragen ein
  useLiveCare((ev) => {
    load()
    if (ev.kind === 'log' && ev.new && ev.new.user_id !== user?.id) {
      const name = plants.find((p) => p.id === ev.new.plant_id)?.nickname
      ui.toast(describeLog(ev.new, name))
    }
  })

  const logCare = useLogCare(load)

  const tasks = useMemo(() => {
    const limit = endOfToday()
    const out = []
    for (const p of plants) {
      for (const action of ['water', 'fertilize']) {
        const due = p[CARE[action].dueField]
        if (due && new Date(due).getTime() <= limit) out.push({ key: `${p.id}-${action}`, plant: p, action, due })
      }
    }
    return out.sort((a, b) => new Date(a.due) - new Date(b.due))
  }, [plants])

  const upcoming = useMemo(() => {
    const next = plants.filter((p) => p.next_water_due_at).sort((a, b) => new Date(a.next_water_due_at) - new Date(b.next_water_due_at))[0]
    return next ?? null
  }, [plants])

  const locations = useMemo(() => [...new Set(plants.map((p) => p.location).filter(Boolean))].slice(0, 6), [plants])
  const dueCount = plants.filter((p) => overallStatus(p) !== 'good').length
  const shown = plants.filter((p) =>
    filter === 'all' ? true : filter === 'due' ? overallStatus(p) !== 'good' : p.location === filter)
  // Gratis-Plätze zählt der Server: Pflanzen ohne Sticker und mit selbst beschriebenem Sticker.
  const [freeUsed, setFreeUsed] = useState(0)
  useEffect(() => {
    let active = true
    freePlantUsage().then((u) => { if (active) setFreeUsed(u.used) })
      .catch(() => { if (active) setFreeUsed(plants.filter((p) => !p.slot_uuid).length) })
    return () => { active = false }
  }, [plants])

  async function quick(task) {
    if (busyKey) return
    setBusyKey(task.key)
    await logCare(task.plant, task.action)
    setBusyKey(null)
  }

  const today = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <div>
      <header className="px-6 safe-top pb-5">
        <div className="flex items-end justify-between pt-3">
          <div>
            <p className="eyebrow">{today}</p>
            <h1 className="h-display text-[34px] mt-1">Deine Pflanzen</h1>
          </div>
          <Link to="/plant/new" aria-label="Pflanze hinzufügen"
            className="w-12 h-12 rounded-full bg-clay-500 text-white flex items-center justify-center shadow-card active:scale-95 transition-transform">
            <PlusIcon className="w-6 h-6" />
          </Link>
        </div>
      </header>

      {loading ? (
        <div className="px-6"><div className="h-40 rounded-4xl bg-forest-800/10 animate-pulse" />
          <div className="grid grid-cols-2 gap-4 mt-6">{[0, 1, 2, 3].map((i) => <div key={i} className="aspect-[4/5] rounded-3xl bg-forest-800/5 animate-pulse" />)}</div>
        </div>
      ) : failed ? (
        <div className="px-6">
          <div className="card p-6 text-center">
            <p className="text-sage-700">Deine Pflanzen konnten nicht geladen werden.</p>
            <button className="btn-secondary mt-4" onClick={() => { setLoading(true); load() }}>Erneut versuchen</button>
          </div>
        </div>
      ) : plants.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          <section className="px-6">
            <div className="rounded-4xl bg-forest-800 text-paper-50 p-5 shadow-lift">
              {tasks.length === 0 ? (
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-paper-50/10 flex items-center justify-center flex-shrink-0">
                    <CheckIcon className="w-6 h-6 text-forest-200" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-2xl leading-tight">Heute ist alles versorgt</p>
                    {upcoming && (
                      <p className="text-sm text-forest-200 mt-1 truncate">
                        Als Nächstes: {upcoming.nickname}, {formatDueLabel(upcoming.next_water_due_at, 'Gießen').replace('Gießen ', '')}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <p className="eyebrow !text-forest-200">Heute</p>
                  <p className="font-display text-2xl leading-tight mt-1">
                    {tasks.length === 1 ? 'Eine Pflanze wartet auf dich' : `${tasks.length} Aufgaben warten auf dich`}
                  </p>
                  <ul className="mt-4 space-y-2">
                    {tasks.slice(0, 4).map((t) => {
                      const meta = CARE[t.action]
                      const Icon = meta.icon
                      const late = new Date(t.due).getTime() < Date.now() - DAY
                      return (
                        <li key={t.key} className="flex items-center gap-3 bg-paper-50/[.07] rounded-2xl p-2 pr-2">
                          <Link to={`/plant/${t.plant.id}`} className="flex items-center gap-3 flex-1 min-w-0">
                            <PlantImage plant={t.plant} className="w-11 h-11 flex-shrink-0" rounded="rounded-xl" />
                            <span className="min-w-0">
                              <span className="block font-semibold leading-snug line-clamp-2 break-words">{t.plant.nickname}</span>
                              <span className={`block text-xs leading-snug mt-0.5 ${late ? 'text-clay-300' : 'text-forest-200'}`}>
                                {formatDueLabel(t.due, meta.verb)}
                              </span>
                            </span>
                          </Link>
                          <button onClick={() => quick(t)} disabled={!!busyKey}
                            className="btn btn-sm bg-paper-50 text-forest-900 flex-shrink-0 disabled:opacity-60" aria-label={`${t.plant.nickname}: ${meta.past} eintragen`}>
                            {busyKey === t.key ? <Spinner className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                            {meta.past}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                  {tasks.length > 4 && (
                    <button onClick={() => setFilter('due')} className="text-sm font-semibold text-forest-200 mt-3 py-1">
                      und {tasks.length - 4} weitere anzeigen
                    </button>
                  )}
                </>
              )}
            </div>
          </section>

          {cover && (
            <section className="px-6 mt-3">
              <Link to="/settings" className="flex items-center gap-3 rounded-2xl bg-clay-50 border border-clay-200 px-4 py-3">
                <UsersIcon className="w-5 h-5 text-clay-600 flex-shrink-0" />
                <span className="text-sm text-clay-800 flex-1">
                  <span className="font-semibold">Gießvertretung</span>{' '}
                  {new Date(cover.starts_at) > new Date() ? 'ab' : 'aktiv bis'}{' '}
                  {new Date(new Date(cover.starts_at) > new Date() ? cover.starts_at : cover.ends_at).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}
                </span>
                <ChevronRightIcon className="w-4 h-4 text-clay-600" />
              </Link>
            </section>
          )}

          <section className="mt-6">
            <div className="flex gap-2 overflow-x-auto no-scrollbar px-6 pb-1">
              <FilterChip active={filter === 'all'} onClick={() => setFilter('all')}>Alle · {plants.length}</FilterChip>
              {dueCount > 0 && <FilterChip active={filter === 'due'} onClick={() => setFilter('due')}>Fällig · {dueCount}</FilterChip>}
              {locations.map((l) => <FilterChip key={l} active={filter === l} onClick={() => setFilter(l)}>{l}</FilterChip>)}
            </div>

            {shown.length === 0 ? (
              <p className="px-6 py-10 text-center text-sage-600">Hier ist gerade nichts fällig.</p>
            ) : (
              <ul className="grid grid-cols-2 gap-x-4 gap-y-6 px-6 mt-4 stagger">
                {shown.map((p) => <PlantCard key={p.id} plant={p} />)}
              </ul>
            )}
          </section>

          {freeUsed > 0 && (
            <section className="px-6 mt-8">
              <div className="card-flat px-4 py-3 flex items-center gap-3">
                <div className="flex gap-1" aria-hidden="true">
                  {Array.from({ length: FREE_PLANT_LIMIT }).map((_, i) => (
                    <span key={i} className={`w-2 h-5 rounded-full ${i < freeUsed ? 'bg-forest-700' : 'bg-forest-800/15'}`} />
                  ))}
                </div>
                <p className="text-xs text-sage-700 leading-snug">
                  {Math.min(freeUsed, FREE_PLANT_LIMIT)} von {FREE_PLANT_LIMIT} Gratis-Plätzen belegt. Pflanzen mit PlanumPlants-Sticker zählen nicht mit.
                </p>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}

function FilterChip({ active, onClick, children }) {
  return (
    <button onClick={onClick} aria-pressed={active}
      className={`flex-shrink-0 rounded-full px-4 h-10 text-sm font-semibold transition-colors border
        ${active ? 'bg-forest-800 text-paper-50 border-forest-800' : 'bg-paper-50 text-forest-700 border-forest-800/12'}`}>
      {children}
    </button>
  )
}

function PlantCard({ plant }) {
  const status = overallStatus(plant)
  const st = statusStyle(status)
  const water = statusForDueDate(plant.next_water_due_at)
  const fert = statusForDueDate(plant.next_fertilize_due_at)
  let line = 'Pflegeplan folgt'
  if (water === 'urgent' || (water === 'needs' && fert !== 'urgent')) line = formatDueLabel(plant.next_water_due_at, 'Gießen')
  else if (fert === 'urgent' || fert === 'needs') line = formatDueLabel(plant.next_fertilize_due_at, 'Düngen')
  else if (plant.next_water_due_at) line = formatDueLabel(plant.next_water_due_at, 'Gießen')
  const speciesName = plant.species?.common_name_de || plant.detected_species_name || 'Art unbekannt'

  return (
    <li>
      <Link to={`/plant/${plant.id}`} className="block group">
        <div className="relative">
          <PlantImage plant={plant} className="w-full aspect-[4/5] shadow-card group-active:scale-[.98] transition-transform" rounded="rounded-3xl" />
          <span className="absolute top-3 right-3"><StatusDot status={status} /></span>
          {plant.slot_uuid && (
            <span className="absolute top-2.5 left-2.5 w-7 h-7 rounded-full bg-forest-900/55 backdrop-blur text-paper-50 flex items-center justify-center" title="Mit Sticker">
              <NfcIcon className="w-3.5 h-3.5" />
            </span>
          )}
        </div>
        <p className="font-semibold text-forest-900 mt-3 leading-tight truncate">{plant.nickname}</p>
        <p className="text-xs text-sage-500 truncate mt-0.5">{speciesName}</p>
        <p className={`text-xs font-semibold mt-1 truncate ${status === 'good' ? 'text-sage-600' : st.text}`}>{line}</p>
      </Link>
    </li>
  )
}

function EmptyState() {
  return (
    <div className="px-6">
      <div className="rounded-4xl bg-forest-800 text-paper-50 p-7 shadow-lift">
        <p className="eyebrow !text-forest-200">Los geht's</p>
        <h2 className="font-display text-[28px] leading-tight mt-2">Welche Pflanze steht dir am nächsten?</h2>
        <p className="text-forest-200 mt-3 leading-relaxed">
          Ein Foto genügt. PlanumPlants erkennt die Art, schlägt einen Gießrhythmus vor und zeigt dir jeden Tag, was ansteht.
        </p>
        <Link to="/plant/new" className="btn w-full bg-paper-50 text-forest-900 mt-6">
          <PlusIcon className="w-5 h-5" />Erste Pflanze anlegen
        </Link>
      </div>
      <Link to="/scan" className="card mt-4 p-4 flex items-center gap-3">
        <span className="w-11 h-11 rounded-2xl bg-forest-800/5 flex items-center justify-center flex-shrink-0"><NfcIcon className="w-5 h-5 text-forest-700" /></span>
        <span className="flex-1 text-sm text-sage-700"><span className="font-semibold text-forest-900 block">Du hast schon Sticker?</span>Antippen und die Pflanze direkt verbinden.</span>
        <ChevronRightIcon className="w-4 h-4 text-sage-400" />
      </Link>
    </div>
  )
}

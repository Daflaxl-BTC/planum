import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useDataChanged } from '../lib/useDataChanged.js'
import { useAuth } from '../contexts/AuthContext.jsx'
import { PageHeader, Spinner } from '../components/ui.jsx'
import { PlantImage } from '../components/PlantArt.jsx'
import { useLiveCare } from '../lib/liveCare.js'
import { CARE } from '../lib/careMeta.js'

function dayLabel(iso) {
  const d = new Date(iso)
  const today = new Date()
  const y = new Date(Date.now() - 86400000)
  if (d.toDateString() === today.toDateString()) return 'Heute'
  if (d.toDateString() === y.toDateString()) return 'Gestern'
  return d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })
}

export default function Activity() {
  const { user } = useAuth()
  const [logs, setLogs] = useState(null)
  const [error, setError] = useState(false)

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.from('care_logs')
      .select(`id, action, logged_at, source, guest_name, notes, user_id,
               plant:plants(id, nickname, photo_url, detected_species_name, species:plant_species(common_name_de, scientific_name))`)
      .order('logged_at', { ascending: false })
      .limit(80)
    setError(!!err)
    setLogs(data ?? [])
  }, [])
  useEffect(() => { load() }, [load])
  useDataChanged(load)
  useLiveCare(() => load())

  const groups = useMemo(() => {
    const out = []
    for (const log of logs ?? []) {
      if (!log.plant) continue
      const label = dayLabel(log.logged_at)
      if (out[out.length - 1]?.label !== label) out.push({ label, items: [] })
      out[out.length - 1].items.push(log)
    }
    return out
  }, [logs])

  function who(log) {
    if (log.source === 'vertretung') return log.guest_name ? `${log.guest_name} (Gast)` : 'Gast'
    const via = log.source === 'nfc' ? ', per Sticker' : log.source === 'assistent' ? ', per Assistent' : ''
    return (log.user_id === user?.id ? 'Du' : 'Haushalt') + via
  }

  return (
    <div>
      <PageHeader title="Verlauf">
        <p className="text-sage-600 mt-2">Wer wann gegossen, gedüngt oder umgetopft hat. Neue Einträge erscheinen sofort.</p>
      </PageHeader>

      <div className="px-6">
        {logs === null ? (
          <div className="py-16 flex justify-center"><Spinner className="w-8 h-8" /></div>
        ) : error ? (
          <div className="card p-6 text-center">
            <p className="text-sage-700">Der Verlauf konnte nicht geladen werden.</p>
            <button className="btn-secondary mt-4" onClick={load}>Erneut versuchen</button>
          </div>
        ) : groups.length === 0 ? (
          <div className="card p-7 text-center">
            <h2 className="h-display text-xl">Noch nichts eingetragen</h2>
            <p className="text-sage-600 mt-2 text-[15px]">Sobald jemand im Haushalt gießt oder düngt, steht es hier.</p>
            <Link to="/" className="btn-primary mt-6">Zu den Pflanzen</Link>
          </div>
        ) : (
          <div className="space-y-7">
            {groups.map((g) => (
              <section key={g.label}>
                <h2 className="eyebrow mb-3">{g.label}</h2>
                <ul className="card divide-y divide-forest-800/[.06]">
                  {g.items.map((log) => {
                    const meta = CARE[log.action] ?? CARE.photo
                    const Icon = meta.icon
                    return (
                      <li key={log.id}>
                        <Link to={`/plant/${log.plant.id}`} className="flex items-center gap-3 p-3">
                          <div className="relative flex-shrink-0">
                            <PlantImage plant={log.plant} className="w-12 h-12" rounded="rounded-2xl" />
                            <span className={`absolute -bottom-1 -right-1 w-6 h-6 rounded-full ring-2 ring-paper-50 flex items-center justify-center ${meta.tint}`}>
                              <Icon className="w-3.5 h-3.5" />
                            </span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-[15px] text-forest-900 leading-snug">
                              <span className="font-semibold">{log.plant.nickname}</span> {meta.done}
                            </p>
                            <p className="text-xs text-sage-500 truncate">
                              {who(log)}{log.notes ? ` · ${log.notes}` : ''}
                            </p>
                          </div>
                          <time className="text-xs text-sage-500 flex-shrink-0 tabular-nums">
                            {new Date(log.logged_at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}
                          </time>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

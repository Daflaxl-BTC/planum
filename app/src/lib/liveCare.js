// app/src/lib/liveCare.js
// Live-Updates aus Supabase Realtime. RLS filtert serverseitig auf den eigenen Haushalt.
import { useEffect, useRef } from 'react'
import { supabase } from './supabase.js'

const VERB = { water: 'gegossen', fertilize: 'gedüngt', repot: 'umgetopft', mist: 'besprüht', prune: 'geschnitten', photo: 'fotografiert' }

export function describeLog(log, plantName) {
  const who = log.source === 'vertretung' ? (log.guest_name ? `${log.guest_name} (Vertretung)` : 'Die Vertretung') : 'Jemand aus dem Haushalt'
  return `${who} hat ${plantName ?? 'eine Pflanze'} ${VERB[log.action] ?? 'gepflegt'}.`
}

// onChange(payload) bei neuen/gelöschten Pflegeeinträgen und geänderten Pflanzen.
// plantId optional: nur diese Pflanze.
export function useLiveCare(onChange, plantId = null) {
  const cb = useRef(onChange)
  cb.current = onChange
  useEffect(() => {
    const name = `care-${plantId ?? 'all'}-${Math.random().toString(36).slice(2, 8)}`
    const logFilter = plantId ? { filter: `plant_id=eq.${plantId}` } : {}
    const plantFilter = plantId ? { filter: `id=eq.${plantId}` } : {}
    const ch = supabase.channel(name)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'care_logs', ...logFilter }, (p) => cb.current({ kind: 'log', ...p }))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'care_logs', ...logFilter }, (p) => cb.current({ kind: 'undo', ...p }))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'plants', ...plantFilter }, (p) => cb.current({ kind: 'plant', ...p }))
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [plantId])
}

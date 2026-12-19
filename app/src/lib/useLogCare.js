// Pflege eintragen: serverseitig per RPC (Migration 12), mit Dublettenschutz und Rückgängig.
import { useCallback } from 'react'
import { supabase } from './supabase.js'
import { useUi } from '../components/ui.jsx'
import { CARE } from './careMeta.js'
import { prettyAgo } from './careLogic.js'
import { friendlyError } from './authErrors.js'
import { playCareMoment } from '../components/CareMoment.jsx'

export function useLogCare(onChanged) {
  const ui = useUi()
  const logCare = useCallback(async (plant, action, { force = false, note = null } = {}) => {
    const meta = CARE[action]
    const { data, error } = await supabase.rpc('log_care', {
      p_plant_id: plant.id, p_action: action, p_note: note, p_force: force,
    })
    if (error) { ui.toast(friendlyError(error), { tone: 'error' }); return null }
    const row = Array.isArray(data) ? data[0] : data
    if (row?.status === 'recently_logged') {
      const again = await ui.confirm({
        title: `Schon ${meta.done}`,
        text: `${plant.nickname} wurde ${prettyAgo(row.last_logged_at)} bereits ${meta.done}. Zweimal kurz hintereinander schadet den meisten Pflanzen mehr, als es hilft.`,
        confirmLabel: 'Trotzdem eintragen',
        cancelLabel: 'Nichts eintragen',
      })
      return again ? logCare(plant, action, { force: true, note }) : null
    }
    onChanged?.()
    playCareMoment(action, plant.nickname)
    ui.toast(`${plant.nickname} ${meta.done}.`, {
      tone: 'ok',
      duration: 10000,
      action: row?.log_id && row?.undo_token ? {
        label: 'Rückgängig',
        onClick: async () => {
          const { data: ok, error: undoErr } = await supabase.rpc('undo_care_log', { p_log_id: row.log_id, p_undo_token: row.undo_token })
          if (undoErr || ok !== true) ui.toast('Rückgängig ging nicht mehr.', { tone: 'error' })
          else { ui.toast('Eintrag zurückgenommen.'); onChanged?.() }
        },
      } : undefined,
    })
    return row
  }, [ui, onChanged])
  return logCare
}

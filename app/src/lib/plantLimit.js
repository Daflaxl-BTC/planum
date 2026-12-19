// Planum Free: höchstens fünf Pflanzen ohne Sticker je Haushalt. Sticker-Pflanzen zählen nicht.
// Die Datenbank setzt dieselbe Grenze durch (Migration 16), hier nur für die Anzeige.
import { supabase } from './supabase.js'

export const FREE_PLANT_LIMIT = 5

export async function freePlantUsage() {
  const { count, error } = await supabase
    .from('plants')
    .select('id', { count: 'exact', head: true })
    .is('slot_uuid', null)
    .is('archived_at', null)
  if (error) throw error
  const used = count ?? 0
  return { used, limit: FREE_PLANT_LIMIT, left: Math.max(0, FREE_PLANT_LIMIT - used), full: used >= FREE_PLANT_LIMIT }
}

export function isLimitError(err) {
  return /free_plant_limit/i.test(err?.message ?? '') || err?.code === 'P0001' && /Pflanzen ohne Sticker/i.test(err?.message ?? '')
}

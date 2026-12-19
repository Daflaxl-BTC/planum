// Planum Free: höchstens fünf Pflanzen ohne PlanumPlants-Sticker je Haushalt (ohne Sticker oder mit
// selbst beschriebenem Sticker). Die Datenbank zählt und setzt die Grenze durch (Migration 16 und 24).
import { supabase } from './supabase.js'

export const FREE_PLANT_LIMIT = 5

export async function freePlantUsage() {
  const { data, error } = await supabase.rpc('free_plant_usage')
  if (error) throw error
  const used = Number(data ?? 0)
  return { used, limit: FREE_PLANT_LIMIT, left: Math.max(0, FREE_PLANT_LIMIT - used), full: used >= FREE_PLANT_LIMIT }
}

export function isLimitError(err) {
  return /free_plant_limit/i.test(err?.message ?? '') || err?.code === 'P0001' && /Pflanzen ohne (Planum-)?Sticker/i.test(err?.message ?? '')
}

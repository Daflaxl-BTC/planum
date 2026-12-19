import { supabase } from './supabase.js'

// Erster (in der Praxis einziger) Haushalt des angemeldeten Nutzers samt Rolle.
export async function myHousehold(retry = true) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data, error } = await supabase.from('household_members')
    .select('household_id, role, joined_at, household:households(id, name, guest_logging)')
    .eq('user_id', user.id)
    .order('joined_at', { ascending: true })
    .limit(1)
  if (error) throw error
  const row = data?.[0]
  if (row) return { id: row.household_id, role: row.role, name: row.household?.name ?? 'Mein Haushalt', guest_logging: row.household?.guest_logging !== false }
  // Konto ohne Haushalt (Altkonto oder Sonderfall): einmal serverseitig anlegen und neu lesen.
  if (!retry) return null
  const { error: ensureErr } = await supabase.rpc('ensure_my_household')
  if (ensureErr) throw ensureErr
  return myHousehold(false)
}

export async function activatePackage(code) {
  const hh = await myHousehold()
  if (!hh) throw new Error('Du bist in keinem Haushalt. Bitte melde dich neu an.')
  const { data, error } = await supabase.rpc('activate_qr_package', { p_code: code.trim().toUpperCase(), p_household_id: hh.id })
  if (error) throw error
  return data
}

// Prüf- und Vorführmodus: Sticker-Taps lassen sich ohne Hardware auslösen.
// Aktiv nur für Haushalte mit einem Demo-Paket (Code beginnt mit PLNM-REVIEW oder PLNM-DEMO).
export async function demoSlots() {
  const { data: pkgs } = await supabase.from('qr_packages').select('id, code').or('code.ilike.PLNM-REVIEW%,code.ilike.PLNM-DEMO%')
  if (!pkgs?.length) return null
  const { data: slots } = await supabase.from('qr_slots').select('uuid, package_id, created_at')
    .in('package_id', pkgs.map((p) => p.id)).order('created_at', { ascending: true })
  const { data: plants } = await supabase.from('plants').select('id, nickname, slot_uuid').not('slot_uuid', 'is', null).is('archived_at', null)
  const bySlot = new Map((plants ?? []).map((p) => [p.slot_uuid, p]))
  return (slots ?? []).map((s) => ({ uuid: s.uuid, plant: bySlot.get(s.uuid) ?? null }))
}

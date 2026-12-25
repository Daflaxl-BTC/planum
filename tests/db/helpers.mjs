// Gemeinsame Helfer für die Integrationstests gegen eine lokale Supabase (supabase start).
// Gegen die Produktion laufen diese Tests nie: nur lokale Adressen sind erlaubt.
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'

// Adresse und Schlüssel des lokalen Stacks kommen immer aus der Umgebung, nie aus dem Code:
//   eval "$(supabase status -o env)"   (setzt API_URL, ANON_KEY, SERVICE_ROLE_KEY, DB_URL)
function env(...names) {
  for (const n of names) if (process.env[n]) return process.env[n]
  throw new Error(`Umgebungsvariable fehlt: ${names.join(' oder ')}. Vorher: eval "$(supabase status -o env)"`)
}
export const URL = env('SUPABASE_URL', 'API_URL')
export const ANON = env('SUPABASE_ANON_KEY', 'ANON_KEY')
export const SERVICE = env('SUPABASE_SERVICE_ROLE_KEY', 'SERVICE_ROLE_KEY')
export const DB_URL = env('DB_URL')

if (!/^http:\/\/(127\.0\.0\.1|localhost|kong|host\.docker\.internal)/.test(URL)) {
  throw new Error(`Integrationstests laufen nur gegen eine lokale Supabase, nicht gegen ${URL}`)
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } }
export const admin = createClient(URL, SERVICE, opts)
export const anon = () => createClient(URL, ANON, opts)

// Legt eine Person an (bestätigt) und gibt einen angemeldeten Client samt Haushalt zurück.
export async function newUser(label = 'person') {
  const email = `${label}-${randomUUID().slice(0, 8)}@test.planumplants.de`
  const password = `pw-${randomUUID()}`
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  const client = createClient(URL, ANON, opts)
  const { error: e2 } = await client.auth.signInWithPassword({ email, password })
  if (e2) throw e2
  const { data: hh, error: e3 } = await client.from('household_members').select('household_id, role').eq('user_id', data.user.id)
  if (e3) throw e3
  return { id: data.user.id, email, client, householdId: hh[0]?.household_id, role: hh[0]?.role }
}

// Ein Sticker-Paket wie aus der Produktion: Code plus n Slots, noch keinem Haushalt zugeordnet.
export async function newPackage(slots = 2, kind = 'planum') {
  const code = `PLNM-TEST-${randomUUID().slice(0, 8).toUpperCase()}`
  const { data: pkg, error } = await admin.from('qr_packages').insert({ code, slot_count: slots, kind }).select().single()
  if (error) throw error
  const rows = Array.from({ length: slots }, () => ({ package_id: pkg.id }))
  const { data: slotRows, error: e2 } = await admin.from('qr_slots').insert(rows).select('uuid')
  if (e2) throw e2
  return { ...pkg, slots: slotRows.map((s) => s.uuid) }
}

// Aktiviert ein Paket für den Haushalt der Person und legt auf dem ersten Slot eine Pflanze an.
export async function plantWithSticker(user, nickname = 'Monstera') {
  const pkg = await newPackage(2)
  const { error } = await user.client.rpc('activate_qr_package', { p_code: pkg.code, p_household_id: user.householdId })
  if (error) throw error
  const { data: plant, error: e2 } = await user.client.from('plants')
    .insert({ user_id: user.id, household_id: user.householdId, nickname, slot_uuid: pkg.slots[0] })
    .select().single()
  if (e2) throw e2
  return { plant, pkg, slot: pkg.slots[0] }
}

export async function plainPlant(user, nickname = 'Bogenhanf', extra = {}) {
  const { data, error } = await user.client.from('plants')
    .insert({ user_id: user.id, household_id: user.householdId, nickname, ...extra })
    .select().single()
  if (error) throw error
  return data
}

// PostgREST meldet fehlende Rechte als 42501 (Postgres) oder als PGRST-Code.
export function isDenied(error) {
  return !!error && (error.code === '42501' || /permission denied|not allowed|PGRST/i.test(`${error.code} ${error.message}`))
}

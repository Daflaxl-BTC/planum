// Gemeinsame Helfer für die Integrationstests gegen eine lokale Supabase (supabase start).
// Adresse und Schlüssel kommen aus der Umgebung (CI: `supabase status -o env`), sonst gelten die
// festen Standardwerte des lokalen Stacks. Gegen die Produktion laufen diese Tests nie.
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'

export const URL = process.env.SUPABASE_URL ?? process.env.API_URL ?? 'http://127.0.0.1:55421'
export const ANON = process.env.SUPABASE_ANON_KEY ?? process.env.ANON_KEY ??
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
export const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SERVICE_ROLE_KEY ??
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'

export const DB_URL = process.env.DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:55422/postgres'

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

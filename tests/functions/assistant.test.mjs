// Edge Function "assistant" gegen die lokale Supabase, die Messages-API kommt aus anthropic-mock.mjs.
// Voraussetzung: supabase start, Mock auf Port 54999 und
//   supabase functions serve --env-file tests/functions/functions.env
// Geprüft wird, was beim echten Betrieb schiefgehen kann: Speichern des Verlaufs, Werkzeuge mit den
// Rechten der Person, Bestätigung vor dem Löschen, Kontingent und Einwilligung.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { admin, ANON, URL, plainPlant } from '../db/helpers.mjs'

const FN = process.env.ASSISTANT_URL ?? 'http://127.0.0.1:8001'
const opts = { auth: { persistSession: false, autoRefreshToken: false } }

async function person(label, consent = true) {
  const email = `${label}-${randomUUID().slice(0, 8)}@test.planumplants.de`
  const password = `pw-${randomUUID()}`
  const meta = consent ? { ai_consent: { granted: true, version: '2026-12b', at: new Date().toISOString() } } : {}
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: meta })
  if (error) throw error
  const client = createClient(URL, ANON, opts)
  const { data: s, error: e2 } = await client.auth.signInWithPassword({ email, password })
  if (e2) throw e2
  const { data: hh } = await client.from('household_members').select('household_id').eq('user_id', data.user.id)
  return { id: data.user.id, client, token: s.session.access_token, householdId: hh[0].household_id }
}

// Ruft den Assistenten auf und liest den SSE-Strom vollständig.
async function ask(p, body) {
  const res = await fetch(FN, {
    method: 'POST',
    headers: { Authorization: `Bearer ${p.token}`, apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const type = res.headers.get('content-type') ?? ''
  if (!type.includes('event-stream')) return { status: res.status, json: await res.json().catch(() => null), events: [] }
  const text = await res.text()
  const events = text.split('\n\n').filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6)))
  return { status: res.status, events, text: events.filter((e) => e.type === 'delta').map((e) => e.text).join('') }
}

async function waitForHistory(p, n) {
  for (let i = 0; i < 20; i++) {
    const { data } = await p.client.from('assistant_messages').select('role, content, events').order('created_at')
    if (data.length >= n) return data
    await new Promise((r) => setTimeout(r, 250))
  }
  const { data } = await p.client.from('assistant_messages').select('role, content, events').order('created_at')
  return data
}

test('Einfache Frage: Antwort kommt als Strom, Verlauf hat beide Nachrichten', async () => {
  const lena = await person('lena')
  const r = await ask(lena, { message: 'Was ist heute fällig?' })
  assert.equal(r.status, 200)
  assert.equal(r.text, 'Heute ist nichts fällig.')
  assert.ok(r.events.some((e) => e.type === 'done'))
  const hist = await waitForHistory(lena, 2)
  assert.deepEqual(hist.map((m) => m.role), ['user', 'assistant'], 'Regression 25.12.2026: Verlauf blieb leer')
  assert.equal(hist[0].content, 'Was ist heute fällig?')
})

test('„Ich gieße alle 4 Tage“ stellt den Rhythmus wirklich um', async () => {
  const lena = await person('lena')
  const plant = await plainPlant(lena, 'Schmetterlingsorchidee')
  const r = await ask(lena, { message: `Ich gieße ${plant.id} nur alle 4 Tage`, plant_id: plant.id })
  assert.equal(r.status, 200)
  assert.ok(r.events.some((e) => e.type === 'tool'), 'Werkzeug muss laufen')
  assert.ok(r.events.some((e) => e.type === 'events' && e.events.some((x) => x.type === 'plant')))
  const { data } = await admin.from('plants').select('water_interval_days, next_water_due_at').eq('id', plant.id).single()
  assert.equal(data.water_interval_days, 4)
  assert.ok(data.next_water_due_at)
  const done = r.events.find((e) => e.type === 'done')
  assert.equal(done.changed, true)
})

test('Pflege per Chat eintragen landet als Pflegeeintrag der Person', async () => {
  const lena = await person('lena')
  const plant = await plainPlant(lena, 'Basilikum')
  const r = await ask(lena, { message: `Ich habe ${plant.id} gegossen` })
  assert.equal(r.status, 200)
  const { data } = await admin.from('care_logs').select('action, user_id').eq('plant_id', plant.id)
  assert.deepEqual(data, [{ action: 'water', user_id: lena.id }])
})

test('Werkzeuge laufen mit den Rechten der Person: fremde Pflanze bleibt unberührt', async () => {
  const lena = await person('lena')
  const tom = await person('tom')
  const plant = await plainPlant(lena, 'Lenas Ficus')
  const r = await ask(tom, { message: `Ich gieße ${plant.id} alle 2 Tage` })
  assert.equal(r.status, 200)
  const { data } = await admin.from('plants').select('water_interval_days').eq('id', plant.id).single()
  assert.equal(data.water_interval_days, null, 'Tom darf Lenas Pflanze nicht ändern')
  const g = await ask(tom, { message: `Ich habe ${plant.id} gegossen` })
  assert.equal(g.status, 200)
  const { count } = await admin.from('care_logs').select('id', { count: 'exact', head: true }).eq('plant_id', plant.id)
  assert.equal(count, 0)
})

test('Löschen nur nach Bestätigungsknopf', async () => {
  const lena = await person('lena')
  const plant = await plainPlant(lena, 'Ableger')
  const r = await ask(lena, { message: `Lösche ${plant.id}` })
  const confirm = r.events.filter((e) => e.type === 'events').flatMap((e) => e.events).find((x) => x.type === 'confirm')
  assert.ok(confirm, 'Assistent muss eine Bestätigung anfordern')
  const still = await admin.from('plants').select('id').eq('id', plant.id)
  assert.equal(still.data.length, 1, 'vor der Bestätigung bleibt die Pflanze')
  const tom = await person('tom')
  const foreign = await ask(tom, { confirm_id: confirm.id })
  assert.ok(foreign.status >= 400, 'fremde Bestätigung muss scheitern')
  const ok = await ask(lena, { confirm_id: confirm.id })
  assert.equal(ok.status, 200)
  const gone = await admin.from('plants').select('id').eq('id', plant.id)
  assert.equal(gone.data.length, 0)
  const twice = await ask(lena, { confirm_id: confirm.id })
  assert.ok(twice.status >= 400, 'eine Bestätigung gilt nur einmal')
})

test('Kontingent erschöpft und kein Guthaben: 429 ohne KI-Aufruf', async () => {
  const lena = await person('lena')
  for (let i = 0; i < 20; i++) await admin.rpc('consume_ai_quota', { p_user_id: lena.id, p_kind: 'chat', p_plant_id: null })
  const r = await ask(lena, { message: 'Hallo' })
  assert.equal(r.status, 429)
  assert.equal(r.json.error, 'quota exceeded')
})

test('Ohne KI-Einwilligung verweigert der Server', async () => {
  const ohne = await person('ohne', false)
  const r = await ask(ohne, { message: 'Hallo' })
  assert.equal(r.status, 403)
  assert.equal(r.json.error, 'consent_required')
  const { data } = await admin.from('ai_usage').select('id').eq('user_id', ohne.id)
  assert.equal(data.length, 0, 'ohne Einwilligung wird nichts verbraucht')
})

test('Ohne Anmeldung kein Zugang', async () => {
  const res = await fetch(FN, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: '{"message":"x"}' })
  assert.equal(res.status, 401)
})

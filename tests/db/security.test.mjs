// Rechte und Haushaltsgrenzen: Was Fremde, Gäste und andere Haushalte nicht dürfen.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { admin, anon, DB_URL, isDenied, newUser, plantWithSticker, plainPlant } from './helpers.mjs'

const ZERO = '00000000-0000-4000-8000-000000000000'

test('interne Funktionen sind für anon und angemeldete Personen gesperrt', async () => {
  const lena = await newUser('lena')
  const { plant } = await plantWithSticker(lena)
  const calls = [
    ['_write_care_log', { p_plant_id: plant.id, p_action: 'water', p_user_id: lena.id, p_source: 'app', p_guest_name: null, p_note: null }],
    ['_next_due', { p_plant_id: plant.id, p_action: 'water', p_at: new Date().toISOString() }],
    ['ai_tier', { p_user_id: lena.id, p_plant_id: null }],
    ['household_cover_active', { p_household_id: lena.householdId }],
    ['consume_ai_quota', { p_user_id: lena.id, p_kind: 'chat', p_plant_id: null }],
    ['grant_credit_purchase', { p_user_id: lena.id, p_transaction_id: 't', p_original_id: 't', p_product_id: 'de.planumplants.guthaben.100', p_points: 100, p_environment: 'Sandbox', p_purchased_at: new Date().toISOString(), p_price_micros: 4990000, p_currency: 'EUR', p_storefront: 'DEU' }],
    ['ensure_household_for', { p_uid: lena.id }],
    ['purge_solo_households', { p_uid: lena.id }],
  ]
  const fremd = await newUser('fremd')
  for (const [fn, args] of calls) {
    for (const [who, client] of [['anon', anon()], ['fremd', fremd.client], ['lena', lena.client]]) {
      const { error } = await client.rpc(fn, args)
      assert.ok(isDenied(error), `${fn} als ${who} muss verweigert werden, kam: ${JSON.stringify(error)}`)
    }
  }
  const { count } = await admin.from('care_logs').select('id', { count: 'exact', head: true }).eq('plant_id', plant.id)
  assert.equal(count, 0, 'kein Eintrag darf über interne Funktionen entstanden sein')
})

test('water_interval_days nur mit Anmeldung', async () => {
  const lena = await newUser('lena')
  const plant = await plainPlant(lena, 'Efeutute', { water_interval_days: 5 })
  const own = await lena.client.rpc('water_interval_days', { p_plant_id: plant.id, p_at: new Date().toISOString() })
  assert.equal(own.error, null)
  assert.equal(own.data, 5)
  const { error } = await anon().rpc('water_interval_days', { p_plant_id: plant.id, p_at: new Date().toISOString() })
  assert.ok(isDenied(error), 'anon darf den Gießrhythmus nicht abfragen')
})

// Jede SECURITY-DEFINER-Funktion, die ohne Anmeldung aufrufbar ist, muss hier bewusst stehen.
// Kommt eine neue hinzu, schlägt der Test an: Rechte in der Migration ausdrücklich setzen.
const ANON_ERLAUBT = new Set([
  'activate_qr_package', 'annotate_care_log', 'guest_plant_view', 'is_household_member',
  'join_household_via_slot', 'log_care', 'log_care_via_slot', 'lookup_plant_uuid', 'undo_care_log',
])
const AUTH_ERLAUBT = new Set([...ANON_ERLAUBT, 'ai_credit_balance', 'ai_quota_status', 'create_custom_sticker',
  'delete_care_log', 'ensure_my_household', 'find_species', 'free_plant_usage', 'log_care_at', 'water_interval_days'])

test('Rechte aller SECURITY-DEFINER-Funktionen entsprechen der Freigabeliste', async () => {
  const db = new pg.Client({ connectionString: DB_URL })
  await db.connect()
  try {
    const { rows } = await db.query(`
      select p.proname as name,
             has_function_privilege('anon', p.oid, 'execute') as anon,
             has_function_privilege('authenticated', p.oid, 'execute') as auth
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosecdef and p.prorettype <> 'trigger'::regtype`)
    const anonZuViel = rows.filter((r) => r.anon && !ANON_ERLAUBT.has(r.name)).map((r) => r.name)
    const authZuViel = rows.filter((r) => r.auth && !AUTH_ERLAUBT.has(r.name)).map((r) => r.name)
    assert.deepEqual(anonZuViel, [], 'ohne Anmeldung aufrufbar, aber nicht freigegeben')
    assert.deepEqual(authZuViel, [], 'angemeldet aufrufbar, aber nicht freigegeben')
  } finally {
    await db.end()
  }
})

test('Haushalte sehen nur ihre eigenen Daten', async () => {
  const lena = await newUser('lena')
  const tom = await newUser('tom')
  const { plant } = await plantWithSticker(lena, 'Lenas Monstera')
  await lena.client.rpc('log_care', { p_plant_id: plant.id, p_action: 'water', p_note: 'privat', p_force: false })
  for (const table of ['plants', 'care_logs', 'households', 'household_members', 'assistant_messages', 'plant_photos', 'care_covers']) {
    const { data, error } = await tom.client.from(table).select('*')
    assert.equal(error, null, `${table}: ${error?.message}`)
    const leaked = (data ?? []).filter((r) => JSON.stringify(r).includes(lena.householdId) || JSON.stringify(r).includes(plant.id))
    assert.equal(leaked.length, 0, `${table} zeigt Tom Daten aus Lenas Haushalt`)
  }
  const upd = await tom.client.from('plants').update({ nickname: 'gekapert' }).eq('id', plant.id).select()
  assert.equal(upd.data?.length ?? 0, 0)
  const del = await tom.client.from('plants').delete().eq('id', plant.id).select()
  assert.equal(del.data?.length ?? 0, 0)
  const { data: still } = await admin.from('plants').select('nickname').eq('id', plant.id).single()
  assert.equal(still.nickname, 'Lenas Monstera')
  const log = await tom.client.rpc('log_care', { p_plant_id: plant.id, p_action: 'water', p_note: null, p_force: true })
  assert.ok(log.error, 'Tom darf für Lenas Pflanze nichts eintragen')
})

test('Fremde Personen können sich nicht in einen Haushalt eintragen oder Pakete übernehmen', async () => {
  const lena = await newUser('lena')
  const tom = await newUser('tom')
  const ins = await tom.client.from('household_members').insert({ household_id: lena.householdId, user_id: tom.id, role: 'owner' })
  assert.ok(ins.error, 'Selbsteintrag in fremden Haushalt muss scheitern')
  const { pkg } = await plantWithSticker(lena)
  const act = await tom.client.rpc('activate_qr_package', { p_code: pkg.code, p_household_id: tom.householdId })
  assert.ok(act.error, 'bereits aktiviertes Paket darf nicht übernommen werden')
  const act2 = await tom.client.rpc('activate_qr_package', { p_code: pkg.code, p_household_id: lena.householdId })
  assert.ok(isDenied(act2.error), 'Aktivieren für einen fremden Haushalt muss verweigert werden')
})

test('lookup_plant_uuid gibt Fremden keine Pflanzendaten', async () => {
  const lena = await newUser('lena')
  const { slot } = await plantWithSticker(lena, 'Geheimname')
  const { data, error } = await anon().rpc('lookup_plant_uuid', { p_plant_uuid: slot })
  assert.equal(error, null)
  const row = data[0]
  assert.equal(row.plant_registered, true)
  assert.equal(row.user_is_member, false)
  assert.equal(row.plant_id, null, 'Fremde bekommen keine Pflanzen-ID')
  assert.ok(!JSON.stringify(data).includes('Geheimname'))
  const unknown = await anon().rpc('lookup_plant_uuid', { p_plant_uuid: ZERO })
  assert.equal(unknown.error, null)
})

test('Assistent-Verlauf: nur eigene Zeilen lesbar, Schreiben nur über den Server', async () => {
  const lena = await newUser('lena')
  const tom = await newUser('tom')
  const row = { user_id: lena.id, household_id: lena.householdId, role: 'user', content: 'Hallo', events: [], has_image: false }
  const own = await lena.client.from('assistant_messages').insert(row)
  assert.ok(own.error, 'Clients schreiben den Verlauf nicht selbst')
  const srv = await admin.from('assistant_messages').insert([row, { ...row, role: 'assistant', content: 'Hallo Lena' }])
  assert.equal(srv.error, null, srv.error?.message)
  const mine = await lena.client.from('assistant_messages').select('content')
  assert.equal(mine.data.length, 2)
  const theirs = await tom.client.from('assistant_messages').select('content')
  assert.equal(theirs.data.length, 0)
})

test('Sammeleinfügung ohne events scheitert: der Server muss alle Spalten senden', async () => {
  // Regression 25.12.2026: supabase-js setzt fehlende Felder einer Sammeleinfügung auf null.
  const lena = await newUser('lena')
  const base = { user_id: lena.id, household_id: lena.householdId, content: 'x' }
  const { error } = await admin.from('assistant_messages').insert([{ ...base, role: 'user', has_image: false }, { ...base, role: 'assistant', events: [] }])
  assert.ok(error, 'so ein Aufruf darf nicht still durchgehen; die Edge Function sendet deshalb alle Spalten')
})

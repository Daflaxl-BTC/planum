// Pflege eintragen: App, Sticker, Gäste, Vertretung, Rhythmus.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, anon, newUser, plantWithSticker, plainPlant } from './helpers.mjs'

const DAY = 86_400_000

test('Neues Konto bekommt Haushalt und Profil, Owner-Rolle', async () => {
  const lena = await newUser('lena')
  assert.ok(lena.householdId, 'Haushalt fehlt')
  assert.equal(lena.role, 'owner')
  const { data: prof } = await lena.client.from('profiles').select('id, email').single()
  assert.equal(prof.id, lena.id)
})

test('log_care: eintragen, Dublettenschutz, Rückgängig', async () => {
  const lena = await newUser('lena')
  const plant = await plainPlant(lena, 'Basilikum')
  const first = await lena.client.rpc('log_care', { p_plant_id: plant.id, p_action: 'water', p_note: null, p_force: false })
  assert.equal(first.error, null, first.error?.message)
  assert.equal(first.data[0].status, 'logged')
  assert.ok(new Date(first.data[0].next_due_at) > new Date())
  const again = await lena.client.rpc('log_care', { p_plant_id: plant.id, p_action: 'water', p_note: null, p_force: false })
  assert.equal(again.data[0].status, 'recently_logged')
  const undo = await lena.client.rpc('undo_care_log', { p_log_id: first.data[0].log_id, p_undo_token: first.data[0].undo_token })
  assert.equal(undo.error, null, undo.error?.message)
  assert.equal(undo.data, true)
  const { count } = await admin.from('care_logs').select('id', { count: 'exact', head: true }).eq('plant_id', plant.id)
  assert.equal(count, 0)
  const { data: p } = await admin.from('plants').select('last_watered_at').eq('id', plant.id).single()
  assert.equal(p.last_watered_at, null, 'Rückgängig setzt auch den Pflegestand zurück')
})

test('log_care_at: Nachtragen, keine Zukunft, Dublette innerhalb von zwei Stunden', async () => {
  const lena = await newUser('lena')
  const plant = await plainPlant(lena, 'Monstera')
  const at = new Date(Date.now() - 3 * DAY).toISOString()
  const r = await lena.client.rpc('log_care_at', { p_plant_id: plant.id, p_action: 'fertilize', p_logged_at: at, p_note: null, p_force: false, p_source: 'assistent' })
  assert.equal(r.error, null, r.error?.message)
  assert.equal(r.data[0].status, 'logged')
  const dup = await lena.client.rpc('log_care_at', { p_plant_id: plant.id, p_action: 'fertilize', p_logged_at: new Date(Date.parse(at) + 3600_000).toISOString(), p_note: null, p_force: false, p_source: 'assistent' })
  assert.equal(dup.data[0].status, 'duplicate')
  const future = await lena.client.rpc('log_care_at', { p_plant_id: plant.id, p_action: 'water', p_logged_at: new Date(Date.now() + DAY).toISOString(), p_note: null, p_force: false, p_source: 'assistent' })
  assert.ok(future.error || future.data?.[0]?.status !== 'logged', 'Einträge in der Zukunft sind nicht erlaubt')
})

test('Gieß-Sticker: Mitglied trägt als nfc ein, Gast als vertretung mit Name und Notiz', async () => {
  const lena = await newUser('lena')
  const { plant, slot } = await plantWithSticker(lena, 'Monstera im Wohnzimmer')
  const own = await lena.client.rpc('log_care_via_slot', { p_slot_uuid: slot, p_action: 'water', p_guest_name: null, p_note: null, p_force: false })
  assert.equal(own.error, null, own.error?.message)
  assert.equal(own.data[0].status, 'logged')
  assert.equal(own.data[0].is_guest, false)
  assert.equal(own.data[0].plant_id, plant.id)

  const guest = anon()
  const view = await guest.rpc('guest_plant_view', { p_slot_uuid: slot })
  assert.equal(view.error, null, view.error?.message)
  assert.equal(view.data[0].plant_name, 'Monstera im Wohnzimmer')
  assert.equal(view.data[0].photo_url, null, 'Gäste sehen ohne Vertretung kein Foto')
  assert.equal(view.data[0].briefing, null)

  const g = await guest.rpc('log_care_via_slot', { p_slot_uuid: slot, p_action: 'fertilize', p_guest_name: 'Anna', p_note: 'Erde war trocken', p_force: false })
  assert.equal(g.error, null, g.error?.message)
  assert.equal(g.data[0].status, 'logged')
  assert.equal(g.data[0].is_guest, true)
  assert.equal(g.data[0].plant_id, null, 'Gäste bekommen keine Pflanzen-ID')
  const { data: logs } = await admin.from('care_logs').select('source, guest_name, notes, user_id, action').eq('plant_id', plant.id).order('logged_at')
  assert.deepEqual(logs.map((l) => [l.action, l.source]), [['water', 'nfc'], ['fertilize', 'vertretung']])
  assert.equal(logs[1].guest_name, 'Anna')
  assert.equal(logs[1].user_id, null)

  const repot = await guest.rpc('log_care_via_slot', { p_slot_uuid: slot, p_action: 'repot', p_guest_name: null, p_note: null, p_force: false })
  assert.ok(repot.error, 'Gäste dürfen nicht umtopfen')
  const spam = await guest.rpc('log_care_via_slot', { p_slot_uuid: slot, p_action: 'fertilize', p_guest_name: null, p_note: null, p_force: true })
  assert.equal(spam.data[0].status, 'rate_limited', 'je Pflanze und Aktion höchstens einmal in 30 Minuten')
})

test('Gastzugang aus: Fremde müssen beitreten, Vertretung öffnet trotzdem', async () => {
  const lena = await newUser('lena')
  const { slot } = await plantWithSticker(lena, 'Tomate')
  const off = await lena.client.from('households').update({ guest_logging: false }).eq('id', lena.householdId).select()
  assert.equal(off.error, null, off.error?.message)
  assert.equal(off.data.length, 1)
  const g = await anon().rpc('log_care_via_slot', { p_slot_uuid: slot, p_action: 'water', p_guest_name: null, p_note: null, p_force: false })
  assert.equal(g.data[0].status, 'needs_join')

  const now = Date.now()
  const cover = await lena.client.from('care_covers').insert({
    household_id: lena.householdId, created_by: lena.id,
    starts_at: new Date(now - 3600_000).toISOString(), ends_at: new Date(now + 3 * DAY).toISOString(),
    briefing: 'Alle drei Tage ein Glas Wasser.',
  })
  assert.equal(cover.error, null, cover.error?.message)
  const view = await anon().rpc('guest_plant_view', { p_slot_uuid: slot })
  assert.equal(view.data[0].briefing, 'Alle drei Tage ein Glas Wasser.')
  assert.ok(view.data[0].cover_ends_at)
  const g2 = await anon().rpc('log_care_via_slot', { p_slot_uuid: slot, p_action: 'water', p_guest_name: 'Nachbar', p_note: null, p_force: false })
  assert.equal(g2.data[0].status, 'logged')
})

test('Beitritt per Sticker: zweite Person landet im Haushalt und sieht die Pflanze', async () => {
  const lena = await newUser('lena')
  const tom = await newUser('tom')
  const { plant, slot } = await plantWithSticker(lena, 'Gemeinsame Monstera')
  const join = await tom.client.rpc('join_household_via_slot', { p_slot_uuid: slot })
  assert.equal(join.error, null, join.error?.message)
  assert.equal(join.data[0].household_id, lena.householdId)
  const again = await tom.client.rpc('join_household_via_slot', { p_slot_uuid: slot })
  assert.equal(again.data[0].already_member, true, 'Beitritt ist idempotent')
  const { data } = await tom.client.from('plants').select('id').eq('id', plant.id)
  assert.equal(data.length, 1)
  const log = await tom.client.rpc('log_care', { p_plant_id: plant.id, p_action: 'water', p_note: null, p_force: false })
  assert.equal(log.data[0].status, 'logged')
})

test('Eigener Gießrhythmus: Trigger rechnet Fälligkeit sofort neu, 0 bis 90 Tage', async () => {
  const lena = await newUser('lena')
  const plant = await plainPlant(lena, 'Orchidee')
  await lena.client.rpc('log_care', { p_plant_id: plant.id, p_action: 'water', p_note: null, p_force: false })
  const upd = await lena.client.from('plants').update({ water_interval_days: 4 }).eq('id', plant.id)
  assert.equal(upd.error, null, upd.error?.message)
  const { data: p } = await lena.client.from('plants').select('last_watered_at, next_water_due_at').eq('id', plant.id).single()
  const days = (Date.parse(p.next_water_due_at) - Date.parse(p.last_watered_at)) / DAY
  assert.ok(Math.abs(days - 4) < 0.01, `nächstes Gießen nach 4 Tagen erwartet, kam ${days}`)
  const iv = await lena.client.rpc('water_interval_days', { p_plant_id: plant.id, p_at: new Date().toISOString() })
  assert.equal(iv.data, 4)
  const bad = await lena.client.from('plants').update({ water_interval_days: 200 }).eq('id', plant.id)
  assert.ok(bad.error, 'mehr als 90 Tage ist nicht erlaubt')
  await lena.client.from('plants').update({ water_interval_days: null }).eq('id', plant.id)
  const auto = await lena.client.rpc('water_interval_days', { p_plant_id: plant.id, p_at: new Date().toISOString() })
  assert.ok(auto.data >= 1 && auto.data <= 60, 'automatisch liegt zwischen 1 und 60 Tagen')
})

test('Gratisgrenze: höchstens fünf Pflanzen ohne PlanumPlants-Sticker, mit Sticker unbegrenzt', async () => {
  const lena = await newUser('lena')
  for (let i = 1; i <= 5; i++) await plainPlant(lena, `Pflanze ${i}`)
  const usage = await lena.client.rpc('free_plant_usage')
  assert.equal(usage.data, 5)
  const sixth = await lena.client.from('plants').insert({ user_id: lena.id, household_id: lena.householdId, nickname: 'Sechste' })
  assert.ok(sixth.error, 'die sechste Pflanze ohne Sticker muss scheitern')
  const withSticker = await plantWithSticker(lena, 'Mit Sticker')
  assert.ok(withSticker.plant.id)
})

test('Eigene Sticker: neue Adresse je Pflanze, zählt nicht als PlanumPlants-Sticker', async () => {
  const lena = await newUser('lena')
  const plant = await plainPlant(lena, 'Kaktus')
  const r = await lena.client.rpc('create_custom_sticker', { p_plant_id: plant.id })
  assert.equal(r.error, null, r.error?.message)
  const { data: p } = await lena.client.from('plants').select('slot_uuid').eq('id', plant.id).single()
  assert.equal(p.slot_uuid, r.data)
  const usage = await lena.client.rpc('free_plant_usage')
  assert.equal(usage.data, 1, 'eine Pflanze mit eigenem Sticker zählt zur Gratisgrenze')
})

// Löschen nach Art. 17 DSGVO: Konto löschen (delete-account) und Pflanze löschen (storage-cleanup)
// entfernen Datenbankzeilen und Fotodateien. Voraussetzung wie assistant.test.mjs, dazu
//   delete-account auf DELETE_ACCOUNT_URL (Standard 127.0.0.1:8003)
//   storage-cleanup auf STORAGE_CLEANUP_URL (Standard 127.0.0.1:8002)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { admin, ANON, URL, newUser, plantWithSticker } from '../db/helpers.mjs'

const DELETE_URL = process.env.DELETE_ACCOUNT_URL ?? 'http://127.0.0.1:8003'
const CLEANUP_URL = process.env.STORAGE_CLEANUP_URL ?? 'http://127.0.0.1:8002'
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64')

async function token(user) {
  const { data } = await user.client.auth.getSession()
  return data.session.access_token
}

async function uploadPhoto(user, plantId) {
  const path = `${user.id}/${randomUUID()}.jpg`
  const { error } = await user.client.storage.from('plants').upload(path, JPEG, { contentType: 'image/jpeg' })
  if (error) throw error
  const url = `${URL}/storage/v1/object/public/plants/${path}`
  await admin.from('plants').update({ photo_url: url }).eq('id', plantId)
  await admin.from('plant_photos').insert({ plant_id: plantId, household_id: user.householdId, user_id: user.id, image_url: url, source: 'nfc', status: 'confirmed' })
  return path
}

async function fileExists(path) {
  const dir = path.split('/').slice(0, -1).join('/')
  const name = path.split('/').pop()
  const { data } = await admin.storage.from('plants').list(dir, { search: name })
  return (data ?? []).some((f) => f.name === name)
}

async function deleteAccount(user) {
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: user.email })
  if (error) throw error
  const res = await fetch(DELETE_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await token(user)}`, apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: data.properties.email_otp }),
  })
  return { status: res.status, body: await res.json() }
}

test('Konto löschen (allein im Haushalt): Zeilen und Fotodateien sind weg', async () => {
  const lena = await newUser('lena')
  const { plant } = await plantWithSticker(lena, 'Monstera')
  const path = await uploadPhoto(lena, plant.id)
  await lena.client.rpc('log_care', { p_plant_id: plant.id, p_action: 'water', p_note: null, p_force: false })
  await admin.from('assistant_messages').insert({ user_id: lena.id, household_id: lena.householdId, role: 'user', content: 'Hallo', events: [], has_image: false })
  await admin.rpc('consume_ai_quota', { p_user_id: lena.id, p_kind: 'chat', p_plant_id: null })
  assert.ok(await fileExists(path), 'Testfoto liegt im Speicher')

  const r = await deleteAccount(lena)
  assert.equal(r.status, 200, JSON.stringify(r.body))

  const { data: u } = await admin.auth.admin.getUserById(lena.id)
  assert.equal(u?.user ?? null, null, 'Auth-Konto ist gelöscht')
  for (const [table, col, val] of [
    ['profiles', 'id', lena.id], ['household_members', 'user_id', lena.id], ['households', 'id', lena.householdId],
    ['plants', 'id', plant.id], ['care_logs', 'plant_id', plant.id], ['plant_photos', 'plant_id', plant.id],
    ['assistant_messages', 'user_id', lena.id], ['ai_usage', 'user_id', lena.id], ['ai_credits', 'user_id', lena.id],
    ['push_tokens', 'user_id', lena.id],
  ]) {
    const { count, error } = await admin.from(table).select('*', { count: 'exact', head: true }).eq(col, val)
    assert.equal(error, null, `${table}: ${error?.message}`)
    assert.equal(count, 0, `${table} enthält noch Daten der gelöschten Person`)
  }
  assert.equal(await fileExists(path), false, 'Foto ist aus dem Dateispeicher entfernt')
  const { data: slot } = await admin.from('qr_slots').select('plant_id').eq('uuid', plant.slot_uuid).single()
  assert.equal(slot.plant_id, null, 'Sticker ist wieder frei')
})

test('Konto löschen im geteilten Haushalt: Pflanzen und Fotos bleiben für die anderen', async () => {
  const lena = await newUser('lena')
  const tom = await newUser('tom')
  const { plant, slot } = await plantWithSticker(lena, 'WG-Monstera')
  const path = await uploadPhoto(lena, plant.id)
  await tom.client.rpc('join_household_via_slot', { p_slot_uuid: slot })
  const r = await deleteAccount(lena)
  assert.equal(r.status, 200, JSON.stringify(r.body))
  const { data } = await tom.client.from('plants').select('id, user_id').eq('id', plant.id)
  assert.equal(data.length, 1, 'Tom behält die Pflanze')
  assert.equal(data[0].user_id, tom.id, 'Pflanze gehört jetzt Tom')
  assert.ok(await fileExists(path), 'das Foto, das Toms Pflanze zeigt, bleibt')
})

test('Pflanze löschen und storage-cleanup: Datei weg, fremde Vormerkungen bleiben', async () => {
  const lena = await newUser('lena')
  const tom = await newUser('tom')
  const { plant } = await plantWithSticker(lena, 'Kaktus')
  const path = await uploadPhoto(lena, plant.id)
  const { plant: tomPlant } = await plantWithSticker(tom, 'Toms Ficus')
  const tomPath = await uploadPhoto(tom, tomPlant.id)
  await admin.from('plants').delete().eq('id', tomPlant.id)

  const del = await lena.client.from('plants').delete().eq('id', plant.id).select('id')
  assert.equal(del.data.length, 1)
  const res = await fetch(CLEANUP_URL, { method: 'POST', headers: { Authorization: `Bearer ${await token(lena)}`, apikey: ANON, 'Content-Type': 'application/json' }, body: '{}' })
  assert.equal(res.status, 200)
  assert.equal(await fileExists(path), false, 'Lenas Foto ist entfernt')
  assert.ok(await fileExists(tomPath), 'Lena räumt nicht in Toms Haushalt auf')

  const bad = await fetch(CLEANUP_URL, { method: 'POST', headers: { 'x-cleanup-secret': 'falsch', 'Content-Type': 'application/json' }, body: '{}' })
  assert.equal(bad.status, 403)
  const all = await fetch(CLEANUP_URL, { method: 'POST', headers: { 'x-cleanup-secret': process.env.STORAGE_CLEANUP_SECRET ?? 'test-secret', 'Content-Type': 'application/json' }, body: '{}' })
  assert.equal(all.status, 200)
  assert.equal(await fileExists(tomPath), false, 'der Lauf über alles räumt auch Toms Foto ab')
})

test('Ein Foto, das noch eine andere Pflanze nutzt, bleibt beim Löschen erhalten', async () => {
  const lena = await newUser('lena')
  const { plant } = await plantWithSticker(lena, 'Mutterpflanze')
  const path = await uploadPhoto(lena, plant.id)
  const { data: kid } = await admin.from('plants').insert({ user_id: lena.id, household_id: lena.householdId, nickname: 'Ableger', photo_url: `${URL}/storage/v1/object/public/plants/${path}` }).select().single()
  await lena.client.from('plants').delete().eq('id', plant.id)
  await fetch(CLEANUP_URL, { method: 'POST', headers: { Authorization: `Bearer ${await token(lena)}`, apikey: ANON, 'Content-Type': 'application/json' }, body: '{}' })
  assert.ok(await fileExists(path), 'Datei bleibt, solange der Ableger sie zeigt')
  assert.ok(kid.id)
})

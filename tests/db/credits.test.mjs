// KI-Kontingent und KI-Guthaben: nur der Server bucht, jede Apple-Transaktion genau einmal.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { admin, newUser, plantWithSticker } from './helpers.mjs'

const grant = (userId, tx, points = 100) => admin.rpc('grant_credit_purchase', {
  p_user_id: userId, p_transaction_id: tx, p_original_id: tx, p_product_id: `de.planumplants.guthaben.${points}`,
  p_points: points, p_environment: 'Sandbox', p_purchased_at: new Date().toISOString(),
  p_price_micros: 4_990_000, p_currency: 'EUR', p_storefront: 'DEU',
})

test('Gutschrift ist je Transaktion idempotent, Erstattung bucht zurück', async () => {
  const lena = await newUser('lena')
  const tx = `2000000${randomUUID().replace(/\D/g, '').slice(0, 9)}`
  const a = await grant(lena.id, tx)
  assert.equal(a.error, null, a.error?.message)
  assert.deepEqual(a.data[0], { granted: true, balance: 100 })
  const b = await grant(lena.id, tx)
  assert.deepEqual(b.data[0], { granted: false, balance: 100 }, 'dieselbe Transaktion zählt nur einmal')
  const bal = await lena.client.rpc('ai_credit_balance')
  assert.equal(bal.data, 100)
  const rev = await admin.rpc('revoke_credit_purchase', { p_transaction_id: tx, p_revoked_at: new Date().toISOString() })
  assert.equal(rev.error, null, rev.error?.message)
  assert.equal(rev.data, true)
  const after = await lena.client.rpc('ai_credit_balance')
  assert.equal(after.data, 0)
})

test('Kontingent: Free 20 Nachrichten, danach Guthaben zu je einem Punkt, ohne Guthaben gesperrt', async () => {
  const lena = await newUser('lena')
  const consume = () => admin.rpc('consume_ai_quota', { p_user_id: lena.id, p_kind: 'chat', p_plant_id: null })
  for (let i = 0; i < 20; i++) {
    const r = await consume()
    assert.equal(r.error, null, r.error?.message)
    assert.equal(r.data[0].allowed, true)
    assert.equal(r.data[0].paid, false)
  }
  const blocked = await consume()
  assert.equal(blocked.data[0].allowed, false, 'nach 20 Nachrichten ohne Guthaben gesperrt')
  await grant(lena.id, `tx-${randomUUID()}`, 100)
  const paid = await consume()
  assert.equal(paid.data[0].allowed, true)
  assert.equal(paid.data[0].paid, true)
  assert.equal(paid.data[0].credits, 99)
  const photo = await admin.rpc('consume_ai_quota', { p_user_id: lena.id, p_kind: 'diagnose', p_plant_id: null })
  assert.equal(photo.data[0].allowed, true, 'zwei Fotoanalysen sind frei')
  const status = await lena.client.rpc('ai_quota_status')
  assert.equal(status.error, null, status.error?.message)
  const chat = status.data.find((s) => s.bucket === 'chat')
  assert.equal(chat.quota, 20)
  assert.equal(chat.tier, 'free')
})

test('Base gilt für Pflanzen mit PlanumPlants-Sticker: 100 Nachrichten', async () => {
  const lena = await newUser('lena')
  const { plant } = await plantWithSticker(lena)
  const r = await admin.rpc('consume_ai_quota', { p_user_id: lena.id, p_kind: 'chat', p_plant_id: plant.id })
  assert.equal(r.data[0].tier, 'base')
  assert.equal(r.data[0].quota, 100)
})

test('Freigabe einer Reservierung gibt die Nachricht zurück', async () => {
  const lena = await newUser('lena')
  const r = await admin.rpc('consume_ai_quota', { p_user_id: lena.id, p_kind: 'chat', p_plant_id: null })
  const rel = await admin.rpc('release_ai_usage', { p_usage_id: r.data[0].usage_id })
  assert.equal(rel.error, null, rel.error?.message)
  const r2 = await admin.rpc('consume_ai_quota', { p_user_id: lena.id, p_kind: 'chat', p_plant_id: null })
  assert.equal(r2.data[0].used, r.data[0].used, 'freigegebene Nachricht zählt nicht')
})

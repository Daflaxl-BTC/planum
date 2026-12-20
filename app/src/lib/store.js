// app/src/lib/store.js
// KI-Guthaben per In-App-Kauf (nur iOS, StoreKit 2 über das app-eigene Plugin "PlanumStore").
// Ablauf: kaufen -> signierte Transaktion an die Edge Function "credits" -> Punkte gutgeschrieben
// -> erst dann finish(). Unterbrochene Käufe holt processUnfinished() beim Start nach.
import { Capacitor, registerPlugin } from '@capacitor/core'
import { supabase } from './supabase.js'

const PlanumStore = registerPlugin('PlanumStore')

export const PACKS = [
  { id: 'de.planumplants.guthaben.100', points: 100 },
  { id: 'de.planumplants.guthaben.220', points: 220, hint: '10 % mehr' },
  { id: 'de.planumplants.guthaben.340', points: 340, hint: '13 % mehr' },
]

export const storeAvailable = () => Capacitor.getPlatform() === 'ios'

export async function creditBalance() {
  const { data, error } = await supabase.rpc('ai_credit_balance')
  if (error) throw error
  return Number(data ?? 0)
}

export async function loadPacks() {
  if (!storeAvailable()) return PACKS.map((p) => ({ ...p, displayPrice: null, available: false }))
  const { products } = await PlanumStore.products({ ids: PACKS.map((p) => p.id) })
  const byId = new Map((products ?? []).map((p) => [p.id, p]))
  return PACKS.map((p) => ({ ...p, displayPrice: byId.get(p.id)?.displayPrice ?? null, available: byId.has(p.id) }))
}

async function deliver(jws, transactionId) {
  const { data, error } = await supabase.functions.invoke('credits', { body: { jws } })
  if (error) throw error
  await PlanumStore.finish({ transactionId })
  try { window.dispatchEvent(new CustomEvent('planum:credits-changed', { detail: { balance: data?.balance } })) } catch { /* ohne Fenster */ }
  return data
}

// Liefert { status: 'success' | 'pending' | 'cancelled', points, balance }
export async function buyPack(productId) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Bitte melde dich an.')
  const res = await PlanumStore.purchase({ id: productId, accountToken: user.id })
  if (res.status !== 'success') return { status: res.status }
  const out = await deliver(res.jws, res.transactionId)
  return { status: 'success', points: out?.points, balance: out?.balance }
}

let listening = false
export async function startStoreSync() {
  if (!storeAvailable()) return
  if (!listening) {
    listening = true
    PlanumStore.addListener('transaction', (t) => { deliver(t.jws, t.transactionId).catch(() => { /* später erneut */ }) })
  }
  try {
    const { transactions } = await PlanumStore.unfinished()
    for (const t of transactions ?? []) await deliver(t.jws, t.transactionId).catch(() => {})
  } catch { /* Store nicht erreichbar */ }
}

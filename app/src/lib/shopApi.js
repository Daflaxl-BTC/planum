import { supabase } from './supabase.js'

export const SHOP_CATEGORIES = [
  { key: 'all',           label: 'Alle' },
  { key: 'duenger',       label: 'Dünger' },
  { key: 'erde',          label: 'Erde' },
  { key: 'toepfe',        label: 'Töpfe' },
  { key: 'bewaesserung',  label: 'Bewässerung' },
  { key: 'werkzeug',      label: 'Werkzeug' },
  { key: 'sonstiges',     label: 'Sonstiges' },
]

export async function fetchShopProducts(category = 'all') {
  let query = supabase
    .from('shop_products')
    .select('id, category, title, subtitle, description, image_url, affiliate_url, affiliate_network, price_hint, badge, sort_order')
    .eq('active', true)
    .order('sort_order', { ascending: true })

  if (category && category !== 'all') {
    query = query.eq('category', category)
  }

  const { data, error } = await query
  if (error) throw error
  return data ?? []
}

// Einstellungen des Shops (Amazon-Partner-ID). Fehlt die Tabelle oder der Zugriff, läuft der Shop
// ohne Partner-ID weiter: Die Links funktionieren, tragen aber keine Vergütung.
export async function fetchShopSettings() {
  const { data, error } = await supabase
    .from('shop_settings')
    .select('amazon_partner_tag, amazon_tag_in_app')
    .limit(1)
    .maybeSingle()
  if (error) return null
  return data ?? null
}

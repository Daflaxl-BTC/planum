import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !key) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Create app/.env from .env.example.')
}

// Kam die Seite über einen Passwort-Link aus der E-Mail? Das steht nur im Anhang der Adresse,
// und der Supabase-Client entfernt ihn beim Start. Deshalb vorher festhalten.
const initialHash = typeof window !== 'undefined' ? window.location.hash : ''
export const openedFromRecoveryLink = /(^#|&)type=recovery(&|$)/.test(initialHash)
// Abgelaufene oder schon benutzte Links meldet der Auth-Dienst ebenfalls im Anhang.
export const authLinkError = /(^#|&)error(_code)?=/.test(initialHash)

export const supabase = createClient(url, key, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
})

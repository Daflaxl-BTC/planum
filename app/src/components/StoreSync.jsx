import { useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext.jsx'
import { startStoreSync } from '../lib/store.js'

// Holt unterbrochene oder außerhalb der App abgeschlossene Käufe nach, sobald jemand angemeldet ist.
export default function StoreSync() {
  const { user } = useAuth()
  useEffect(() => { if (user) startStoreSync() }, [user])
  return null
}

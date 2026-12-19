import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext.jsx'
import { authLinkError, openedFromRecoveryLink } from '../lib/supabase.js'
import { FullScreenLoader } from '../components/ui.jsx'

// Ziel aller Links aus E-Mails (Bestätigung, Passwort vergessen) und der Apple-Anmeldung.
export default function AuthCallback() {
  const { session, loading } = useAuth()
  const [ready, setReady] = useState(false)

  useEffect(() => {
    // Der Supabase-Client verarbeitet den Anhang der Adresse beim Laden; kurz warten, bis die Session steht.
    const t = setTimeout(() => setReady(true), 400)
    return () => clearTimeout(t)
  }, [])

  if (!ready || loading) return <FullScreenLoader />
  // Passwort-Link: zum Formular für das neue Passwort, auch wenn schon jemand angemeldet ist.
  if (openedFromRecoveryLink) return <Navigate to="/reset-password" replace />
  // Abgelaufener oder schon benutzter Link ohne Sitzung: Die Seite erklärt das und führt zur Anmeldung.
  if (authLinkError && !session) return <Navigate to="/reset-password" replace />
  return <Navigate to={session ? '/' : '/login'} replace />
}

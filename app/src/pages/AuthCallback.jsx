import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext.jsx'
import { FullScreenLoader } from '../components/ui.jsx'

export default function AuthCallback() {
  const { session, loading } = useAuth()
  const [ready, setReady] = useState(false)

  useEffect(() => {
    // Der Supabase-Client verarbeitet den Hash beim Laden; kurz warten, bis die Session steht.
    const t = setTimeout(() => setReady(true), 400)
    return () => clearTimeout(t)
  }, [])

  if (!ready || loading) return <FullScreenLoader />
  return <Navigate to={session ? '/' : '/login'} replace />
}

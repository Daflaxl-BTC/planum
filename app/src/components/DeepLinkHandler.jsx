import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'

// Universal Links / App Links: iOS/Android öffnen die App mit der getappten
// Chip-URL (https://www.planumplants.de/p/{uuid}?action=giessen). Ohne diesen
// Listener startet die App nur auf dem Dashboard.
export function deepLinkToPath(rawUrl) {
  let url
  try { url = new URL(rawUrl) } catch { return null }
  let path = url.pathname
  if (path.startsWith('/app/')) path = path.slice(4)
  if (!/^\/(p|qr)\/[0-9a-f-]{36}\/?$/i.test(path)) return null
  return path.replace(/\/$/, '') + url.search
}

export default function DeepLinkHandler() {
  const navigate = useNavigate()

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let handle
    CapApp.addListener('appUrlOpen', ({ url }) => {
      const path = deepLinkToPath(url)
      if (path) navigate(path)
    }).then((h) => { handle = h })
    return () => { handle?.remove() }
  }, [navigate])

  return null
}

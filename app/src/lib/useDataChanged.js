import { useEffect } from 'react'

// Lädt neu, wenn der Assistent Daten geändert hat (Pflege, Pflanzen, Fotos).
export function useDataChanged(reload) {
  useEffect(() => {
    if (!reload) return undefined
    const on = () => reload()
    window.addEventListener('planum:data-changed', on)
    return () => window.removeEventListener('planum:data-changed', on)
  }, [reload])
}

import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { Keyboard } from '@capacitor/keyboard'

// iOS-App: Ist die Bildschirmtastatur offen? Die Navigationsleiste blendet sich dann aus,
// damit sie weder Eingabefelder noch den Speichern-Knopf verdeckt. Im Browser immer false.
export function useKeyboardOpen() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const subs = [
      Keyboard.addListener('keyboardWillShow', () => setOpen(true)),
      Keyboard.addListener('keyboardWillHide', () => setOpen(false)),
    ]
    return () => { subs.forEach((p) => p.then((h) => h.remove()).catch(() => {})) }
  }, [])
  return open
}

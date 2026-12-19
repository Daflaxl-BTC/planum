// Kurzes Erfolgs-Feedback auf dem iPhone. Im Browser passiert nichts.
import { Capacitor } from '@capacitor/core'

export async function hapticSuccess() {
  if (!Capacitor.isNativePlatform()) return
  try {
    const { Haptics, NotificationType } = await import('@capacitor/haptics')
    await Haptics.notification({ type: NotificationType.Success })
  } catch { /* ohne Haptik weiter */ }
}

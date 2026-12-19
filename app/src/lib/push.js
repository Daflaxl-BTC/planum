// Native Push-Registrierung (nur iOS/Capacitor). Im Web-Build No-Op.
//
// Flow:
//   1. Berechtigung anfragen (iOS-System-Dialog), nur auf ausdrücklichen Wunsch im Profil.
//   2. Bei Erteilung: APNs-Device-Token via 'registration'-Event erhalten.
//   3. Token an die Edge Function push-register schicken (schreibt server-
//      seitig via service-role in push_tokens — der Client hat keine
//      Insert-Policy).
//
// Beim App-Start wird nur registriert, wenn die Berechtigung bereits besteht (siehe AuthContext).

import { Capacitor } from '@capacitor/core'
import { supabase } from './supabase.js'

let initialized = false

// prompt=false: nur registrieren, wenn die Berechtigung schon erteilt ist (App-Start).
// prompt=true:  Systemdialog zeigen (ausdrücklicher Wunsch im Profil).
// Liefert 'granted' | 'denied' | 'prompt' | 'unsupported'.
export async function initPushNotifications({ prompt = false } = {}) {
  // Android braucht Firebase (google-services.json) für FCM, sonst stürzt register() ab.
  // Bis FCM eingerichtet ist, bleibt Push auf iOS beschränkt.
  if (Capacitor.getPlatform() !== 'ios') return 'unsupported'

  const { PushNotifications } = await import('@capacitor/push-notifications')

  if (!initialized) {
    initialized = true
    PushNotifications.addListener('registration', async (tokenData) => {
      try {
        await supabase.functions.invoke('push-register', { body: { token: tokenData.value, platform: 'ios' } })
      } catch (err) {
        console.error('push-register failed', err)
      }
    })
    PushNotifications.addListener('registrationError', (err) => {
      console.error('push registration error', err)
    })
  }

  let receive = (await PushNotifications.checkPermissions()).receive
  if (receive !== 'granted' && receive !== 'denied') {
    if (!prompt) return 'prompt'
    receive = (await PushNotifications.requestPermissions()).receive
  }
  if (receive !== 'granted') return 'denied'
  await PushNotifications.register()
  return 'granted'
}

export async function pushStatus() {
  if (Capacitor.getPlatform() !== 'ios') return 'unsupported'
  const { PushNotifications } = await import('@capacitor/push-notifications')
  const receive = (await PushNotifications.checkPermissions()).receive
  return receive === 'granted' ? 'granted' : receive === 'denied' ? 'denied' : 'prompt'
}

// Supabase meldet Auth-Fehler auf Englisch; hier die deutschen Fassungen.
const MAP = [
  [/invalid login credentials/i, 'E-Mail oder Passwort stimmen nicht.'],
  [/email not confirmed/i, 'Bitte bestätige zuerst deine E-Mail-Adresse über den Link in unserer Mail.'],
  [/user already registered/i, 'Zu dieser E-Mail gibt es schon ein Konto. Melde dich an oder setze das Passwort zurück.'],
  [/password should be at least/i, 'Das Passwort braucht mindestens 8 Zeichen.'],
  [/weak password|pwned/i, 'Dieses Passwort ist zu unsicher. Bitte wähle ein anderes.'],
  [/rate limit|too many requests|security purposes/i, 'Zu viele Versuche. Bitte warte kurz und versuch es dann erneut.'],
  [/unable to validate email|invalid email/i, 'Diese E-Mail-Adresse sieht nicht richtig aus.'],
  [/signups? not allowed|signup is disabled/i, 'Neue Konten können gerade nicht angelegt werden.'],
  [/same password|different from the old/i, 'Das neue Passwort muss sich vom alten unterscheiden.'],
  [/failed to fetch|network|load failed/i, 'Keine Verbindung. Bitte prüfe dein Internet und versuch es erneut.'],
]

export function authError(err) {
  const msg = typeof err === 'string' ? err : err?.message ?? ''
  for (const [re, de] of MAP) if (re.test(msg)) return de
  // Unbekannte Meldungen nur durchreichen, wenn sie deutsch sind; Supabase antwortet englisch.
  if (msg && /[äöüß]|\b(nicht|bitte|schon|kein|keine|der|die|das)\b/i.test(msg)) return msg
  return 'Das hat nicht geklappt. Bitte versuch es erneut.'
}

export function friendlyError(err, fallback = 'Das hat nicht geklappt. Bitte versuch es erneut.') {
  const msg = err?.message ?? ''
  if (/failed to fetch|network|load failed/i.test(msg)) return 'Keine Verbindung. Bitte prüfe dein Internet und versuch es erneut.'
  if (/jwt|not authenticated|401/i.test(msg)) return 'Deine Anmeldung ist abgelaufen. Bitte melde dich neu an.'
  if (/row-level security|permission denied/i.test(msg)) return 'Dafür fehlt dir die Berechtigung in diesem Haushalt.'
  if (/invalid or already activated code/i.test(msg)) return 'Dieser Code ist ungültig oder wurde schon verwendet.'
  if (/already bound to plant/i.test(msg)) return 'Dieser Sticker ist schon mit einer anderen Pflanze verbunden.'
  if (/different household/i.test(msg)) return 'Dieser Sticker gehört zu einem anderen Haushalt.'
  if (/unactivated package|not activated yet/i.test(msg)) return 'Das Sticker-Set ist noch nicht gekoppelt. Gib zuerst den Code aus der Verpackung ein.'
  if (/qr_slot .* does not exist|slot is unknown/i.test(msg)) return 'Diesen Sticker kennen wir nicht.'
  if (/free_plant_limit/i.test(msg)) return 'Deine fünf Gratis-Plätze sind belegt.'
  if (/custom_sticker_limit/i.test(msg)) return 'Du hast schon 30 eigene Sticker-Paare angelegt.'
  // Eigene Servermeldungen (RPCs) sind bereits deutsch formuliert.
  if (msg && /[äöüß]|\b(nicht|bitte|schon|kein|keine|der|die|das)\b/i.test(msg)) return msg
  return fallback
}

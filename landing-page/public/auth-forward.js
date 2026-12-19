// Anmelde- und Passwort-Links aus E-Mails landen auf der Startseite, wenn die Weiterleitung im
// Auth-Dienst nicht freigegeben ist. Dann trägt die Adresse die Sitzung im Anhang (#...), und die
// Website wüsste nichts damit anzufangen. Die App wertet den Anhang aus.
// Eigene Datei statt Inline-Skript: Die Content-Security-Policy erlaubt nur script-src 'self'.
(function () {
  var h = window.location.hash || ''
  if (/(^#|&)(access_token|error_code|error)=/.test(h) || /(^#|&)type=(recovery|signup|invite|magiclink|email_change)(&|$)/.test(h)) {
    window.location.replace('/app/auth/callback' + h)
  }
})()

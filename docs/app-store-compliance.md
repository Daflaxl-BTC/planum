# PlanumPlants: App-Store-Compliance

**Stand:** 19.12.2026, Version 1.0 (Build 5). Geprüft gegen die App Review Guidelines in der Fassung
vom November 2025 (Ergänzung 5.1.2(i) zu Drittanbieter-KI). Einreichungsunterlagen:
`docs/app-store-einreichung.md`.

> ✅ umgesetzt und im Browser gegen Testdaten geprüft · 🟡 umgesetzt, Rest liegt außerhalb des Repos · 🔲 offen

## 2.1 Vollständigkeit

- ✅ Kein toter Reiter: „Zubehör“ erscheint nur, wenn es Produkte gibt.
- ✅ Keine Systemdialoge (`alert`/`confirm`), keine englischen Fehlermeldungen, leere Zustände gestaltet.
- ✅ Sticker-Abläufe ohne Hardware prüfbar: Demo-Sticker im Reiter „Sticker“, sobald der Haushalt ein
  Paket mit Code `PLNM-REVIEW…` oder `PLNM-DEMO…` besitzt (`app/src/lib/household.js`).
- 🟡 Demo-Konto samt Seed (`supabase/seed/review_demo_account.sql`): legt Felix an.
- 🟡 KI-Funktionen brauchen `ANTHROPIC_API_KEY` als Supabase-Secret. Ohne Schlüssel zeigt die App eine
  verständliche Fehlermeldung, App Review wertet das aber als unfertig.

## 2.3 Zutreffende Angaben

- ✅ Beschreibung und App nennen die Sticker „bald erhältlich“ und versprechen keine Push-Mitteilungen.
- Risiko: Apple kann Hinweise auf noch nicht erhältliche Hardware beanstanden. Ausweichlösung: Satz in
  Beschreibung und App streichen, Grenze von fünf Pflanzen ohne Begründung belassen.

## 3.1.1 und 3.1.4 Käufe

- ✅ Kein Kauf, kein Preis, kein Link zu einem Shop für Sticker in der App.
- ✅ „Sticker-Set koppeln“ ordnet physische Sticker einem Haushalt zu (Hardware-Kopplung), schaltet
  keine globalen Funktionen frei.
- Risiko: Das höhere KI-Kontingent für Haushalte mit Stickern (Base) ist keine reine Hardware-Funktion.
  Beanstandet Apple das, bleiben zwei Wege: Kontingent für alle angleichen oder Base zusätzlich als
  In-App-Kauf anbieten.

## 4.8 Anmeldedienste

- ✅ Die iOS-App bietet nur E-Mail und Passwort. „Mit Apple anmelden“ erscheint ausschließlich im Web.

## 5.1.1 Datenerhebung, 5.1.1(v) Kontolöschung

- ✅ Konto löschen in der App (Profil › Konto löschen, Bestätigung per E-Mail-Code, Edge Function
  `delete-account`, Migration 14).
- ✅ Berechtigungstexte in `Info.plist` beschreiben den tatsächlichen Zweck (Kamera, Fotos, NFC).
- ✅ Mitteilungen nur nach ausdrücklichem Einschalten im Profil, kein Systemdialog beim Start.
- ✅ `PrivacyInfo.xcprivacy` deckt E-Mail, Benutzer-ID, Fotos, andere Benutzerinhalte ab.
- 🟡 Datenschutzerklärung um App, Anthropic, Kindwise und Apple ergänzt (`landing-page/datenschutz.html`);
  wirksam mit dem nächsten Deploy von `main`.

## 5.1.2(i) Drittanbieter-KI

- ✅ Ausdrückliche Einwilligung vor jeder Übertragung, mit Empfängern (Anthropic, Kindwise) und
  Datenarten. Eingebettet im Reiter „Assistent“ und als Schalter im Profil, jederzeit widerrufbar.
- ✅ Ohne Einwilligung bleibt die App nutzbar; kein KI-Aufruf im Hintergrund.
- 🔲 Auftragsverarbeitung mit Kindwise belegen (Vertrag, Speicherdauer). Bis dahin wäre es sauberer,
  die Artbestimmung über Claude Vision laufen zu lassen (Eval steht aus).

## Technik

- ✅ Nur iPhone (`TARGETED_DEVICE_FAMILY = 1`), Hochformat, iOS 15+. Keine iPad-Screenshots nötig.
- ✅ NFC-Entitlement `com.apple.developer.nfc.readersession.formats` = `TAG` (App Store Connect weist `NDEF`
  allein seit dem iOS-26-SDK mit Fehler 90778 ab; NDEF-Lesesitzungen laufen auch mit `TAG`).
- ✅ App-Icon und Startbild tragen die eigene Marke (vorher Capacitor-Platzhalter, ein sicherer
  Ablehnungsgrund nach 2.1). Erzeugt mit dem Markenzeichen aus `app/src/components/Brand.jsx`.
- ✅ Foto-Auswahl funktioniert auch im iOS-Blockierungsmodus: Vorschau über Objekt-URL statt
  `FileReader` (dort abgeschaltet), Dekodierung mit Ausweichwegen (`app/src/lib/aiApi.js`).
- ✅ Startbild ist eine reine Papierfläche (`LaunchScreen.storyboard`, kein `UIImageView`): Mit Xcode 26
  blieb das Startbild mit Bild im Simulator schwarz. Zum Nachprüfen im Simulator signiert bauen (ohne
  `CODE_SIGNING_ALLOWED=NO`), sonst ist jedes Startbild schwarz.
- ✅ Fotos verlassen das Gerät nie mit Metadaten: Regelweg ist die Neukodierung über Canvas; im
  Ausweichweg entfernt `stripJpegMetadata` EXIF (GPS), XMP, IPTC und Zweitbilder, nur die Ausrichtung
  bleibt. Andere Formate werden im Ausweichweg nicht gesendet.
- ✅ Schriften lokal gebündelt, keine Analyse-Skripte in der nativen App.
- ✅ Universal Links: AASA liegt auf www.planumplants.de; die Weiterleitung `/p/*` folgt mit dem Deploy.
- 🔲 Push-Versand: `APNS_*`-Secrets und Zeitplan für `push-dispatch` fehlen.

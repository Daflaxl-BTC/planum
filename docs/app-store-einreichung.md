# App-Store-Einreichung PlanumPlants 1.0 (Build 6)

Stand 19.12.2026. Texte zum Einfügen in App Store Connect, Antworten für die Datenschutzangaben und
die Notiz für App Review. Bundle-ID `de.planumplants.app`, nur iPhone, Hochformat, iOS 15 oder neuer.

## Vor dem Klick auf „Zur Prüfung einreichen“

| Nr. | Punkt | Zuständig | Status |
|---|---|---|---|
| 1 | `ANTHROPIC_API_KEY` als Supabase-Secret gesetzt, Chat und Diagnose einmal im Demo-Konto getestet | Felix | offen |
| 2 | Demo-Konto angelegt (Supabase › Authentication › Add user, Auto Confirm), `supabase/seed/review_demo_account.sql` ausgeführt | Felix | offen |
| 3 | Migration 16 (Grenze fünf Pflanzen ohne Sticker) auf Produktion angewendet | Felix, nach Freigabe | offen |
| 4 | Website von `main` neu ausgeliefert: `/p/…` leitet auf `/app/p/…`, Datenschutzerklärung nennt App, Anthropic, Kindwise, Apple | Claude | siehe Übergabe |
| 5 | Auftragsverarbeitung mit Kindwise geprüft (Vertrag, Speicherdauer der Bilder) und Anschrift in der Datenschutzerklärung ergänzt | Felix | offen |
| 6 | Screenshots 6,9 Zoll (1320 × 2868) hochgeladen: `marketing/app-store/` | Felix | Dateien liegen bereit |
| 7 | Nebentätigkeit: Veröffentlichung einer App unter Felix Ventures ist von der bestehenden Anzeige bzw. Freigrenze gedeckt | Felix | Prüfpunkt |

Ohne Punkt 1 und 2 lehnt App Review mit hoher Wahrscheinlichkeit ab (2.1, App nicht vollständig prüfbar).

## Stammdaten

- **Name (30 Zeichen):** PlanumPlants: Pflanzenpflege
- **Untertitel (30 Zeichen):** Gießplan, Verlauf und KI-Rat
- **Primäre Kategorie:** Lifestyle · **Sekundär:** Produktivität
- **Altersfreigabe:** 4+ (keine der abgefragten Inhalte)
- **Preis:** kostenlos, keine In-App-Käufe
- **Datenschutz-URL:** https://www.planumplants.de/datenschutz
- **Support-URL:** https://www.planumplants.de/impressum
- **Marketing-URL:** https://www.planumplants.de
- **Copyright:** 2026 Felix Ventures, Felix Georg Bredl
- **Verschlüsselung:** nur Standardverschlüsselung des Betriebssystems (HTTPS); `ITSAppUsesNonExemptEncryption = false` ist gesetzt

## Werbetext (170 Zeichen)

Jede Pflanze verdient einen Plan: Gießrhythmus nach Art und Jahreszeit, Pflegeverlauf für den ganzen Haushalt und ein Assistent, der deine Pflanze kennt.

## Beschreibung

PlanumPlants gibt jeder Pflanze einen Plan. Die App merkt sich, wann du zuletzt gegossen hast, rechnet den nächsten Termin aus und zeigt dir jeden Tag, was ansteht. Das funktioniert für Zimmerpflanzen genauso wie für Tomaten, Kräuter und Zitrusbäumchen im Topf.

DAS KANN DIE APP

• Gießplan, der mitdenkt: Der Abstand richtet sich nach Art, Jahreszeit, Heizperiode und Licht am Standort. Du kannst ihn jederzeit selbst anpassen.
• Heute-Übersicht: Du siehst auf einen Blick, welche Pflanze Wasser oder Dünger braucht. Ein Fingertipp trägt die Pflege ein. Zehn Sekunden lang lässt sich der Eintrag zurücknehmen.
• Verlauf für den ganzen Haushalt: Alle sehen sofort, wer wann gegossen, gedüngt oder umgetopft hat. Doppelt gegossen wird nicht mehr.
• Assistent zu jeder Pflanze: Stell deine Fragen im Chat. Der Assistent kennt Art, Standort und Pflegeverlauf.
• Foto-Diagnose: Fotografiere eine auffällige Stelle und erhalte eine Einschätzung zu Schädlingen, Krankheiten und Pflegefehlern, samt nächsten Schritten.
• Artbestimmung: Ein Foto der Pflanze oder des Etiketts genügt.
• Herkunftskarte: Die Weltkarte zeigt, wo deine Pflanze wild wächst und was daraus für Licht, Luftfeuchte und Winterruhe folgt.
• Bilderverlauf und Zeitraffer: Halte das Wachstum in Fotos fest und spiel es als Zeitraffer ab.

MIT NFC-STICKERN NOCH SCHNELLER

PlanumPlants arbeitet mit zwei NFC-Stickern je Pflanze. Der Profil-Sticker öffnet die Pflanze, der Gieß-Sticker trägt das Gießen mit einem Antippen ein. Für den Urlaub startest du eine Gießvertretung: Wer gießt, hält das Handy an den Sticker und braucht weder App noch Konto. Die Sticker sind bald erhältlich. Bis dahin pflegst du bis zu fünf Pflanzen direkt in der App.

GUT ZU WISSEN

• Kostenlos und ohne Abo.
• Die KI-Funktionen sind freiwillig. Erst nach deiner Einwilligung überträgt die App Daten an die KI-Dienste Anthropic und Kindwise. Im Profil schaltest du sie jederzeit wieder ab.
• Konto und Daten löschst du selbst in der App.
• KI-Antworten können irren und ersetzen keinen fachkundigen Rat.

## Schlüsselwörter (100 Zeichen)

pflanzen,gießen,gießplan,zimmerpflanzen,pflege,kräuter,tomaten,balkon,dünger,nfc,pflanzenerkennung

## Was ist neu (Version 1.0)

Erste Version von PlanumPlants.

## Datenschutzangaben in App Store Connect („App-Datenschutz“)

Tracking: nein. Erfasste Daten, jeweils mit der Identität verknüpft, Zweck „App-Funktionalität“:

| Datentyp | Was konkret |
|---|---|
| Kontaktinformationen › E-Mail-Adresse | Anmeldung |
| Benutzerinhalte › Fotos oder Videos | Pflanzenfotos |
| Benutzerinhalte › Andere Benutzerinhalte | Pflanzen, Pflegeeinträge, Notizen, Chat mit dem Assistenten |
| Kennungen › Benutzer-ID | interne Nutzerkennung |

Nicht erfasst: Standort, Kontakte, Gesundheitsdaten, Finanzdaten, Suchverlauf, Nutzungsdaten, Diagnosedaten.
Die Angaben decken sich mit `app/ios/App/App/PrivacyInfo.xcprivacy`.

## Anmeldedaten für App Review

In App Store Connect unter „App-Review-Informationen › Anmeldung erforderlich“ die Zugangsdaten des
Demo-Kontos eintragen. Die Zugangsdaten gehören nur dorthin und in den Passwortmanager, nicht ins Repo
und nicht nach Notion.

## Notiz für App Review (englisch, in das Feld „Notizen“ kopieren)

PlanumPlants is a plant care app. It works on its own and can optionally be used with NFC stickers that are attached to the plant pot. The stickers are not on sale yet, so the demo account contains a demo sticker set that lets you test every sticker flow without hardware.

HOW TO TEST WITHOUT NFC STICKERS
1. Sign in with the demo account provided above.
2. Open the "Sticker" tab and scroll to "Demo-Sticker".
3. "Profil-Sticker" runs exactly what happens when the round profile sticker is tapped: it opens the plant.
4. "Gieß-Sticker" runs exactly what happens when the drop-shaped watering sticker is tapped: watering is logged, with a 10 second undo.
5. "Freier Sticker" shows how an unused sticker is paired with a new or existing plant.
Each sticker only contains a plain HTTPS URL (https://www.planumplants.de/p/{id}). There is no payment, no license key and no in-app purchase. The pairing code printed inside the sticker package only assigns the physical stickers to a household.

FREE USE AND STICKERS
Without stickers the app manages up to five plants with all features. More plants require physical stickers (hardware). The app does not sell anything and does not link to a store for the stickers.

THIRD-PARTY AI (GUIDELINE 5.1.2(i))
AI features are off until the user gives explicit permission. The permission screen names the recipients (Anthropic and Kindwise) and the data that is sent. You can see it in two places:
- Open any plant, tap the "Assistent" tab: the permission card is shown in place of the chat until the user agrees.
- "Profil" tab, section "KI-Funktionen": switch to turn the permission on and off, with the same disclosure under "Welche Daten?".
No data is sent to an AI service before permission is given. Without permission the rest of the app remains fully usable. If the permission card does not appear because permission was already given in the demo account, switch it off under "Profil", "KI-Funktionen" to see it again.

ACCOUNT DELETION (GUIDELINE 5.1.1(v))
"Profil" tab, "Konto löschen". A confirmation code is sent by email, then the account and its data are deleted.

SIGN IN
The iOS app offers email and password only. No third-party or social login is offered.

OTHER
- Camera and photo access are used only to take or choose plant photos.
- NFC is used only to read the URL on a PlanumPlants sticker.
- If the optional "Zubehör" tab is visible, it lists physical gardening products with clearly labelled affiliate links to external retailers. Nothing is sold inside the app.
- The app is in German.

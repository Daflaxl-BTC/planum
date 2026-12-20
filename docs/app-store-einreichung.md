# App-Store-Einreichung PlanumPlants 1.0 (Build 10)

Stand 20.12.2026. Texte zum Einfügen in App Store Connect, In-App-Käufe, Antworten für die
Datenschutzangaben und die Notiz für App Review. Bundle-ID `de.planumplants.app`, Apple-ID 6790192019,
nur iPhone, Hochformat, iOS 15 oder neuer.

## Vor dem Klick auf „Zur Prüfung einreichen“

| Nr. | Punkt | Zuständig | Status |
|---|---|---|---|
| 1 | Anthropic-Guthaben aufgeladen und Auto-Reload eingeschaltet (console.anthropic.com › Settings › Billing) | Felix | offen |
| 2 | Demo-Konto angelegt (Supabase › Authentication › Add user, Auto Confirm), `supabase/seed/review_demo_account.sql` ausgeführt, Assistent und Fotoanalyse im Demo-Konto getestet | Felix | offen |
| 3 | Vereinbarung „Kostenpflichtige Apps“ aktiv (Geschäft › Vereinbarungen, Steuer- und Bankdaten) und Small Business Program beantragt | Felix | offen |
| 4 | Drei Verbrauchsartikel angelegt (Tabelle unten), je mit Prüf-Screenshot, Status „Bereit zur Einreichung“ | Felix | offen |
| 5 | Die drei In-App-Käufe auf der Versionsseite 1.0 unter „In-App-Käufe und Abonnements“ ausgewählt (erste Käufe müssen mit einer Version eingereicht werden) | Felix | offen |
| 6 | App Store Server Notifications, Version 2, Produktion und Sandbox: `https://snttiuvcpryobleinmxs.supabase.co/functions/v1/credits` (App-Informationen › App Store Server Notifications) | Felix | offen |
| 7 | Kauf in TestFlight mit einem Sandbox-Konto geprüft: Punkte erscheinen im Profil unter „KI-Guthaben“ | Felix | offen |
| 8 | Screenshots 6,9 Zoll (1320 × 2868) hochgeladen: `marketing/app-store/` | Felix | Dateien liegen bereit |
| 9 | Nebentätigkeit: App mit In-App-Käufen unter Felix Ventures ist von Anzeige bzw. Freigrenze gedeckt; Umsätze aus Apple-Abrechnungen fließen in die 10.000-€-Grenze ein | Felix | Prüfpunkt |

Ohne Punkt 1, 2 und 5 lehnt App Review mit hoher Wahrscheinlichkeit ab (2.1, App oder Kauf nicht prüfbar).

## In-App-Käufe (Verbrauchsartikel)

| Referenzname | Produkt-ID | Preis | Anzeigename | Beschreibung |
|---|---|---|---|---|
| KI-Guthaben 100 | `de.planumplants.guthaben.100` | 4,99 € | 100 KI-Punkte | Guthaben für den Planum-Assistenten und Fotoanalysen |
| KI-Guthaben 220 | `de.planumplants.guthaben.220` | 9,99 € | 220 KI-Punkte | Guthaben für den Planum-Assistenten und Fotoanalysen |
| KI-Guthaben 340 | `de.planumplants.guthaben.340` | 14,99 € | 340 KI-Punkte | Guthaben für den Planum-Assistenten und Fotoanalysen |

Familienfreigabe: aus (Verbrauchsartikel). Prüf-Screenshot: Profil › KI-Guthaben › Aufladen in TestFlight
mit sichtbaren Preisen. Prüfnotiz je Kauf: „Consumable credits for AI features. Used only after the free
monthly AI quota is exhausted. Profile tab, KI-Guthaben, Aufladen.“

Die Produkt-IDs stehen fest im Code (`app/src/lib/store.js`, `supabase/functions/credits/index.ts`);
andere IDs schreibt der Server nicht gut.

## Stammdaten

- **Name (30 Zeichen):** PlanumPlants: Pflanzenpflege
- **Untertitel (30 Zeichen):** Gießplan, Verlauf und KI-Rat
- **Primäre Kategorie:** Lifestyle · **Sekundär:** Produktivität
- **Altersfreigabe:** 4+ (keine der abgefragten Inhalte)
- **Preis:** kostenlos, mit In-App-Käufen (KI-Guthaben)
- **Datenschutz-URL:** https://www.planumplants.de/datenschutz
- **Support-URL:** https://www.planumplants.de/impressum
- **Marketing-URL:** https://www.planumplants.de
- **Copyright:** 2026 Felix Ventures, Felix Georg Bredl
- **Verschlüsselung:** nur Standardverschlüsselung des Betriebssystems (HTTPS); `ITSAppUsesNonExemptEncryption = false` ist gesetzt

## Werbetext (170 Zeichen)

Jede Pflanze verdient einen Plan: Gießrhythmus nach Art und Jahreszeit, Pflegeverlauf für den ganzen Haushalt und ein Assistent, der deine Pflanzen kennt.

## Beschreibung

PlanumPlants gibt jeder Pflanze einen Plan. Die App merkt sich, wann du zuletzt gegossen hast, rechnet den nächsten Termin aus und zeigt dir jeden Tag, was ansteht. Das funktioniert für Zimmerpflanzen genauso wie für Tomaten, Kräuter und Zitrusbäumchen im Topf.

DAS KANN DIE APP

• Gießplan, der mitdenkt: Der Abstand richtet sich nach Art, Jahreszeit, Heizperiode und Licht am Standort. Du kannst ihn jederzeit selbst anpassen.
• Heute-Übersicht: Du siehst auf einen Blick, welche Pflanze Wasser oder Dünger braucht. Ein Fingertipp trägt die Pflege ein. Zehn Sekunden lang lässt sich der Eintrag zurücknehmen.
• Verlauf für den ganzen Haushalt: Alle sehen sofort, wer wann gegossen, gedüngt oder umgetopft hat. Doppelt gegossen wird nicht mehr.
• Planum-Assistent: Frag ihn alles zu deinen Pflanzen oder sag einfach, was du erledigt hast. „Düngen am 23.11. nachtragen“ oder „Monstera gegossen und gedüngt“ trägt er direkt ein, und mit einem Tipp nimmst du es zurück.
• Fotoanalyse: Fotografiere eine auffällige Stelle und erhalte eine Einschätzung zu Schädlingen, Krankheiten und Pflegefehlern, samt nächsten Schritten.
• Artbestimmung: Ein Foto der Pflanze oder des Etiketts genügt, auch im Gemüsebeet.
• Herkunftskarte: Die Weltkarte zeigt, wo deine Pflanze wild wächst und was daraus für Licht, Luftfeuchte und Winterruhe folgt.
• Bilderverlauf und Zeitraffer: Halte das Wachstum in Fotos fest und spiel es als Zeitraffer ab.

MIT NFC-STICKERN NOCH SCHNELLER

PlanumPlants arbeitet mit zwei NFC-Stickern je Pflanze. Der Profil-Sticker öffnet die Pflanze, der Gieß-Sticker trägt das Gießen mit einem Antippen ein. Für den Urlaub startest du eine Gießvertretung: Wer gießt, hält das Handy an den Sticker und braucht weder App noch Konto. Die Sticker sind bald erhältlich. Bis dahin pflegst du bis zu fünf Pflanzen direkt in der App.

GUT ZU WISSEN

• Kostenlos und ohne Abo. Jeden Monat ist ein KI-Kontingent enthalten. Wer mehr braucht, lädt optional KI-Guthaben auf; es verfällt nicht.
• Die KI-Funktionen sind freiwillig. Erst nach deiner Einwilligung überträgt die App Daten an den KI-Dienst Anthropic. Im Profil schaltest du sie jederzeit wieder ab.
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
| Benutzerinhalte › Andere Benutzerinhalte | Pflanzen, Pflegeeinträge, Notizen, Gespräche mit dem Assistenten |
| Kennungen › Benutzer-ID | interne Nutzerkennung |
| Käufe › Kaufverlauf | gekaufte KI-Guthaben (Transaktionsnummer, Produkt, Zeitpunkt) |

Nicht erfasst: Standort, Kontakte, Gesundheitsdaten, Finanzdaten (Zahlung läuft über Apple), Suchverlauf,
Nutzungsdaten, Diagnosedaten. Die Angaben decken sich mit `app/ios/App/App/PrivacyInfo.xcprivacy`.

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
Each sticker only contains a plain HTTPS URL (https://www.planumplants.de/p/{id}). It is not a license key. The pairing code printed inside the sticker package only assigns the physical stickers to a household.

FREE USE AND STICKERS
Without stickers the app manages up to five plants with all features. More plants require physical stickers (hardware). The app does not sell the stickers and does not link to a store for them.

IN-APP PURCHASES (GUIDELINE 3.1.1)
The app offers three consumable in-app purchases ("100 / 220 / 340 KI-Punkte"). Every account includes a free monthly AI quota. Credits are used only after that quota is exhausted (1 point per assistant message, 3 points per photo analysis). Credits do not expire. To test: "Profil" tab, section "KI-Guthaben", "Aufladen". The purchase sheet also opens automatically when the monthly quota is used up. Purchases are verified on our server with the signed StoreKit 2 transaction before credits are added.

THE ASSISTANT
The "Assistent" (sparkle button on the main screen, or the "Assistent" tab of a plant) answers plant care questions and can operate the app on the user's request, for example "Bitte düngen am 23.11.26 nachtragen" or "1x gießen und 1x düngen vermerken". Every logged entry shows an undo button. Deleting a plant always requires an explicit confirmation button. Example prompts are shown when the conversation is empty.

THIRD-PARTY AI (GUIDELINE 5.1.2(i))
AI features are off until the user gives explicit permission. The permission screen names the recipient (Anthropic) and the data that is sent. You can see it in three places:
- The "Assistent" page and the "Assistent" tab of a plant show the permission card until the user agrees.
- "Profil" tab, section "KI-Funktionen": switch to turn the permission on and off, with the same disclosure under "Welche Daten?".
No data is sent to an AI service before permission is given. Without permission the rest of the app remains fully usable. If the permission card does not appear because permission was already given in the demo account, switch it off under "Profil", "KI-Funktionen" to see it again.

ACCOUNT DELETION (GUIDELINE 5.1.1(v))
"Profil" tab, "Konto löschen". A confirmation code is sent by email, then the account and its data are deleted.

SIGN IN
The iOS app offers email and password only. No third-party or social login is offered.

OTHER
- Camera and photo access are used only to take or choose plant photos.
- NFC is used to read the URL on a PlanumPlants sticker and, if the user chooses "Eigene Sticker beschreiben", to write that URL onto a blank NFC sticker.
- If the optional "Zubehör" tab is visible, it lists physical gardening products with clearly labelled affiliate links to external retailers.
- The app is in German.

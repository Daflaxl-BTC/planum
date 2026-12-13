# App Review — Einreichung PlanumPlants (iOS, später Google Play)

Stand 13.12.2026 · Code-Instanz. Texte zum Einfügen in App Store Connect. **Eingereicht wird erst
nach Felix' ausdrücklichem Ja.**

## 1. Checkliste vor dem Upload

| Punkt | Stand |
|---|---|
| `CODE_SIGN_ENTITLEMENTS = App/App.entitlements` (NFC NDEF, applinks www + Apex, Push) | ✅ im Projekt |
| `PrivacyInfo.xcprivacy` (kein Tracking; E-Mail, User-ID, Fotos, Nutzerinhalte; UserDefaults CA92.1) | ✅ im Projekt |
| AASA nur `/p/*`, `/app/p/*`, `/app/qr/*` (kein `/nfc/*`) | ✅ Datei, live erst nach Deploy |
| Kontolöschung in der App (Einstellungen → Konto löschen, E-Mail-Code) | ✅ Edge Function + Migration 14 |
| Datenschutz + Impressum aus der App erreichbar (Einstellungen → Rechtliches) | ✅ |
| Sign in with Apple nativ ausgeblendet (nur E-Mail-Login in der App → 4.8 greift nicht) | ✅ |
| Demo-Konto: `supabase/seed/review_demo_account.sql` | 🔲 Felix legt Nutzer an, führt Seed aus |
| Datenschutzerklärung nennt Anthropic (Claude API), Kindwise (bis Eval), Apple Push | 🔲 Legal-Text, Freigabe Felix |
| `ANTHROPIC_API_KEY` als Supabase-Secret, Migrationen 12–15 + Functions deployed | 🔲 vor TestFlight |
| `aps-environment`: Entitlements-Datei sagt `development`; Xcode setzt beim App-Store-Export `production` aus dem Distribution-Profil | ℹ️ im Export-IPA prüfen: `codesign -d --entitlements - App.app` |

## 2. App Review Information → Notes (Englisch)

```
PlanumPlants is a plant-care app. Each plant gets two NFC stickers (sold separately as a
physical product): tapping the profile sticker opens the plant, tapping the watering sticker
logs a watering. NFC is optional: every function is also available from the plant list.

Demo account (pre-filled household with 4 plants and care history):
  E-mail:   <from password manager>
  Password: <from password manager>

How to test without NFC stickers:
  1. Log in with the demo account. The dashboard shows 4 plants with status colours.
  2. Open "Balkontomate" → tap "Gießen" to log a watering (undo is possible for 10 seconds).
  3. On a plant page, open the plant assistant chat or "Foto-Diagnose" (AI, server-side).
  4. Settings → "Gießvertretung" starts a time window in which a plant sitter can log
     watering via the sticker without an account.

Physical stickers: the sticker pack is a physical good sold in retail. Plants linked to a
sticker get a larger AI allowance because the feature is tied to the hardware (guideline
3.1.4). The app does not sell digital content and contains no links to external purchases.

Account deletion: Settings → "Konto löschen". For security we confirm by a 6-digit code sent to
the account e-mail. For the demo account, please contact us and we send the code immediately,
or simply verify that the flow starts; deletion removes the account and all plants that are not
shared with other household members.

Contact: <Felix, Telefon aus Passwortmanager>
```

## 3. App Privacy (Nutrition Label)

| Datentyp | Erhoben | Mit Identität verknüpft | Tracking | Zweck |
|---|---|---|---|---|
| Kontaktinfo → E-Mail-Adresse | ja | ja | nein | App-Funktionalität |
| Kennungen → Benutzer-ID | ja | ja | nein | App-Funktionalität |
| Nutzerinhalte → Fotos | ja | ja | nein | App-Funktionalität |
| Nutzerinhalte → Andere (Pflanzennamen, Notizen, Chat mit KI) | ja | ja | nein | App-Funktionalität |
| Kennungen → Geräte-ID | nein (Push-Token gilt nicht als Geräte-ID) | – | – | – |
| Standort, Kontakte, Gesundheit, Finanzen, Browserverlauf, Nutzungsdaten | nein | – | – | – |

Fotos und Chat-Nachrichten gehen zur Verarbeitung an Anthropic (Claude API). Das ist eine
Auftragsverarbeitung, kein „Teilen mit Dritten“ im Sinne von Tracking. Die Datenschutzerklärung
muss das nennen.

## 4. Risiken

- **3.1.1 (IAP):** Base-Vorteile hängen an Sticker-Pflanzen (Hardware), nicht an einem in der App
  freigeschalteten Code. Der Aktivierungscode in den Einstellungen ordnet nur ein gekauftes
  Paket dem Haushalt zu. Wenn Apple trotzdem beanstandet: Codefeld nativ ausblenden, Aktivierung
  nur per Sticker-Scan.
- **2.1 (Vollständigkeit):** KI-Funktionen brauchen das Secret und deployte Functions, sonst sieht
  der Prüfer Fehlermeldungen. Vor Einreichung mit dem Demo-Konto auf TestFlight durchklicken.
- **5.1.1(v):** Löschung mit E-Mail-Code; Notiz oben erklärt den Weg für das Demo-Konto.

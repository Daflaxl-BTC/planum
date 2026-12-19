# PlanumPlants – Pflanzenpflege mit NFC-Sticker

> Stand 19.12.2026 (App 1.0 fertig für die Einreichung; Wiederbelebung am 13.12.2026). Auftrag: Notion › Felix Ventures › Cockpit & System ›
> Command Center › Planum › „Planum Wiederbelebungsprompt, Stand 2026-12-13“.

## Projektübersicht
Jede Pflanze bekommt **zwei NFC-Sticker**: Der **Profil-Sticker** öffnet Pflegeprofil und
KI-Pflegeassistenten, der **Gieß-Sticker** vermerkt mit einem Tap, dass gegossen wurde. Kein Suchen
in der App, kein doppeltes Gießen, keine vergessene Pflanze. Zielgruppe: Menschen, die sich selbst
um ihre Pflanzen kümmern und Unterstützung statt Vollautomatik suchen, ausdrücklich auch Obst und
Gemüse im Topf. Haushalte und WGs teilen eine gemeinsame Pflegehistorie.

- **Marke:** „PlanumPlants“. „Planum“ allein ist in Klasse 9/42 blockiert (DE 396251862,
  EM 018928587) → Logo, Handles, Auftritt auf PlanumPlants; DPMA-Anmeldung vorbereitet
  (`docs/markenrecherche-2026-09.md`).
- **Sticker:** NFC-only (NTAG213, NDEF-URI), **kein QR auf dem Sticker**, QR nur auf dem
  Trägerpapier. Zwei Formen: Kreis Ø 40 mm (Profil), Tropfen 32 × 40 mm (Gießen). Designrichtungen
  E6 Nachtwald / E1 Stille Linie (`docs/sticker-variants-e/`). Verpackung: Faltschachtel
  110 × 75 × 20 mm (`marketing/packaging/`). Alternative ohne Kleben: Pflanzenstecker aus Bambus
  bzw. beschichtetem Holz mit eingegossenem Chip (in Prüfung durch Claude-App).
- **Ist-Stand (19.12.2026):** App 1.0 vollständig gestaltet und gebaut (Nachtwald-Oberfläche, alle
  Kernfunktionen, KI-Einwilligung, Demo-Sticker für App Review). iOS Version 1.0, Build 9, nur iPhone,
  Hochformat. Einreichung: `docs/app-store-einreichung.md`. Android-Projekt vorhanden, Store offen.
- **Sticker noch nicht im Verkauf:** Die App nennt sie „bald erhältlich“ (Entscheidung Felix 19.12.2026)
  und verkauft oder verlinkt nichts dazu (App Review 3.1.1).

## Produkt & Monetarisierung — Planum Free + Planum Base
- **Planum Free:** Gratis-App (iOS, Android, Web), feste Zahl KI-Anfragen pro Monat, max. 5
  Pflanzen ohne PlanumPlants-Sticker je Haushalt (ohne Sticker oder mit selbst beschriebenem
  Sticker; `app/src/lib/plantLimit.js`, serverseitig Migration 16 und 24, `free_plant_usage()`).
  Bilderverlauf + Zeitraffer gratis.
- **Planum Base:** **29,99 € UVP** (Amazon + Pflanzenhandel). 10 Pflanzen = 20 NFC-Sticker
  (Profil + Gieß je Pflanze). Packungsclaim „10 Pflanzen.“, Unterzeile „20 NFC-Sticker — zwei für
  jede Pflanze“. Base-Vorteile hängen an den Sticker-Pflanzen (hardware-gebunden, App-Review 3.1.4),
  keine globale Code-Freischaltung.
- **Verworfen:** Sensor „Pro“, Topf „Max“, QR-Code-Starterpaket, Plant.id-Credits pro Pflanze.
- **Weitere Erlöse:** Nachkauf-Packs, Affiliate-Links (Erde, Dünger, Töpfe, Zubehör; bevorzugt ohne
  Abo), optional Abo nur für mehr KI-Kontingent, B2B-Stecker für Gärtnereien. Zahlen und Preise
  dafür liefert die Claude-App-Instanz (Lieferumfang 9) über Notion.
- **KI-Kontingente (Vorschlag, final mit Geldplan):** Free 20 Chat-Nachrichten + 2 Foto-Diagnosen
  pro Monat; Base 100 Chat + 10 Diagnosen. Artbestimmung bei Registrierung zählt nicht.
- **Durchsetzung:** Entitlements + Quotas serverseitig (Supabase RPC/Edge Functions), nie im Client.
- `docs/entitlements-stufenmodell.md` beschreibt noch Gratis/Basis/Pro → wird auf Free/Base
  umgeschrieben; bis dahin gilt dieser Abschnitt.

## Domain & URL-Schema (verbindlich)
- **Einzige Domain: `https://www.planumplants.de`** (Apex leitet per 307 auf www).
  Website an der Wurzel, Web-App unter `/app/`.
- **Chip-URL:** `https://www.planumplants.de/p/{slot_uuid}` (Profil) und
  `https://www.planumplants.de/p/{slot_uuid}?action=giessen` (Gießen). Beide Sticker eines Paars
  tragen dieselbe `slot_uuid`. Vercel leitet `/p/*` auf `/app/p/*` weiter (Query bleibt).
- **Universal Links / App Links:** AASA unter `/.well-known/apple-app-site-association` (Pfad
  `/p/*`), Android `assetlinks.json`. Ist die App installiert, öffnet sie direkt die Pflanze; sonst
  die Website mit gleicher Funktion.
- `/app/qr/{uuid}` bleibt als Alias für bereits gedruckte Mai-Seeds.
- **Tot:** `app.planum.de` (kein DNS), `planum-quick-alert.vercel.app`, `/nfc/{token}` (signierter
  Token verworfen, siehe `docs/nfc-architektur.md` §1). Nicht mehr verwenden.

## Tech-Stack
- **Frontend:** React (Vite) + Tailwind CSS, Capacitor-Schale für iOS (`app/ios/`) und Android
  (`app/android/`, im Aufbau). Vite-Base `/app/` (Web) bzw. `/` (Capacitor).
- **Backend:** Supabase (Auth, DB, Storage, Realtime, Edge Functions), Projekt-Ref per CLI gelinkt
  (`supabase/.temp/project-ref`).
- **KI:** Claude API über Edge Functions (Modellrouting unten). Plant.id (Kindwise) läuft noch in
  `identify-plant`/`assess-plant`, bis der Eval-Entscheid gefallen ist.
- **Hosting:** Vercel (Landing + App aus einem Build, Root-`vercel.json`). Deploys nur von `main`
  und nur nach Freigabe.
- **Zahlungen:** Verkauf über Amazon/Handel; Stripe nur optional.

## Kernfunktionen (umgesetzt in App 1.0)
1. **Gieß-Tap:** Gieß-Sticker antippen → Pflegelog serverseitig per RPC, Wassertropfen-Quittung,
   10-Sekunden-Undo.
2. **Profil-Tap:** öffnet Pflanze mit Pflegeprofil und KI-Assistent; freier Slot → Registrierung.
3. **Gießen ohne Anmeldung (Entscheidung Felix 19.12.2026):** Jeder, der den Gieß-Sticker antippt,
   trägt über die Website ein, ohne App und Registrierung; Name und Tätigkeit (gießen, düngen,
   besprühen, Notiz) optional. Standard an (`households.guest_logging`, Migration 23), Owner/Admin
   können abschalten. Rate-Limit. Gäste sehen kein Foto. **Gießvertretung** (Zeitfenster) zeigt
   zusätzlich Foto und das KI-Übergabe-Briefing und gilt auch bei abgeschaltetem Gastzugang.
4. **Live-Updates** für alle Haushaltsmitglieder (Supabase Realtime): wer wann gegossen, gedüngt,
   umgetopft hat.
5. **Herkunftskarte (Pflicht):** Etikett/EAN fotografieren → Art erkennen → geografische Herkunft
   auf eigener SVG-Karte → daraus Pflegeregeln (Licht, Luftfeuchte, Winterruhe).
6. **Adaptiver Gießplan** nach Jahreszeit, Heizperiode und Standort; Ampel 🟢 gut · 🟡 Bedarf ·
   🔴 hoher Bedarf.
7. **Bild-Pipeline & Wachstum:** Fotoverlauf, Zeitraffer, Gesundheitsbewertung.
8. **Haushalte & Slot-Pakete:** Beitritt per Sticker-Scan, Paketaktivierung per Code.
9. **Push-Erinnerungen** bei fälligen Aktionen (Opt-in im Profil; Versand braucht `APNS_*`-Secrets und
   einen Zeitplan für `push-dispatch`); Affiliate-Shop (Reiter „Zubehör“ erscheint nur mit Produkten).
   Amazon-Partner-ID zentral in `shop_settings` (Migration 17), Logik in `app/src/lib/partnerLinks.js`;
   in der nativen App erst nach Freigabe im Partnerkonto (`amazon_tag_in_app`). Keine Amazon-Preise und
   keine kopierten Amazon-Bilder: beides erlaubt das Partnerprogramm nur über die Creators API.
   Produktbilder sind eigene Illustrationen (`app/public/zubehoer/`, Quelle `marketing/shop-illustrationen/`, Migration 19).
10. **Verlauf** (Reiter): Pflege-Feed des Haushalts, live.
11. **Sticker nachträglich verbinden:** freier Sticker → vorhandene Pflanze ohne Sticker auswählen.
12. **Eigene Sticker (Entscheidung Felix 19.12.2026):** Profil › „Eigene Sticker beschreiben“: leere
   NFC-Sticker (NTAG213+) per iPhone selbst beschreiben, im Web die Adressen zum Kopieren.
   `create_custom_sticker()` legt je Pflanze eine neue UUID in einem Paket der Art `eigen` an
   (Migration 24, max. 30 je Haushalt). Eigene Sticker zählen zur Gratisgrenze und schalten kein
   Base frei (`is_planum_slot`, `ai_tier`). Nie schreibschützen. Ob die Funktion dauerhaft bleibt,
   entscheidet Felix nach den ersten Verkäufen (kannibalisiert Sticker- und Holzschild-Absatz).
13. **Pflege-Momente (Entscheidung Felix 19.12.2026, Muster Kaffeekumpel):** nach jedem Eintrag ein
   Vollbild-Moment unter zwei Sekunden (Gießen, Schneiden, Umtopfen, Besprühen, Düngen), frei auf Canvas
   gezeichnet (`app/src/lib/momentArt.js`, `components/CareMoment.jsx`), Haptik über `@capacitor/haptics`.
   Tipp überspringt; „Bewegung reduzieren“ zeigt nur die Textzeile. Zufallswerte als feste Tabelle je Index.

## KI-Einwilligung (Pflicht, App Review 5.1.2(i) und DSGVO)
Keine KI-Funktion sendet Daten ohne ausdrückliche Einwilligung. `useUi().ensureAiConsent()` vor jedem
Aufruf einer KI-Edge-Function; der Reiter „Assistent“ zeigt bis dahin `AiConsentCard`. Gespeichert in
`user_metadata.ai_consent` und lokal (`app/src/lib/aiConsent.js`), widerrufbar im Profil. Der Text nennt
Anthropic und Kindwise samt Datenarten; ändert sich ein Empfänger, `AI_CONSENT_VERSION` erhöhen und
`AiConsentBody`, die Datenschutzerklärung und `docs/app-store-einreichung.md` anpassen.

## KI-Funktionen (Claude API, so günstig wie möglich)
| Funktion | Modell | Hinweis |
|---|---|---|
| Pflanzen-Chat (Dialog zur konkreten Pflanze) | `claude-haiku-5-5`, effort `low` | Streaming, Prompt-Caching auf System + Artenprofil |
| Foto-Diagnose Schädlinge/Krankheiten | `claude-sonnet-5-5`, effort `medium` | nur auf Knopfdruck, Structured Output, Server-Fallback `"default"` |
| Adaptiver Gießplan | deterministische Formel | Faktoren je Art einmal per Haiku erzeugt und in `plant_species` gecacht |
| Übergabe-Briefing Gießvertretung | `claude-haiku-5-5` | beim Start der Vertretung |
| Artbestimmung, Etikett/EAN lesen, Herkunft | `claude-haiku-5-5` Vision | je Art einmal, gecacht |
| Wachstumsnotiz zum Zeitraffer | `claude-haiku-5-5` Vision | erstes + letztes Foto |

- Kosten-Ziel: ≈ 0,08–0,10 $ pro aktivem Nutzer und Monat (Rechnung im Plan der Code-Instanz).
- **Plant.id vs. Claude Vision:** Plant.id kostet 0,05 €/Anfrage (ab 1k), 0,03 € (ab 10k).
  Entscheid per Eval mit 30 eigenen Fotos: liegt Claude Top-1 ≥ Plant.id − 5 Prozentpunkte, fliegt
  Plant.id raus; sonst nur Fallback bei Claude-Konfidenz < 0,6.
- Modell-IDs exakt so verwenden, ohne Datumssuffix.

## Datenbankschema (Supabase)
Kanonisch: `supabase/migrations/`. Kurzüberblick:
- `profiles` – 1:1 zu `auth.users`
- `households`, `household_members` – geteilter Zugang (Owner/Admin/Member)
- `qr_packages` – Aktivierungscode je Paket (Name historisch, gilt für NFC-Pakete)
- `qr_slots` – je Slot eine UUID; **`qr_slots.uuid` steht auf dem Chip** (`/p/{uuid}`)
- `plants` – registrierte Pflanzen, `slot_uuid` → Slot, `household_id` autorisiert;
  Fälligkeiten direkt auf `plants` (`next_water_due_at`, `next_fertilize_due_at`, `next_repot_due_at`)
- `care_logs` – Pflege-Events (Enum `care_action`, inkl. `photo`)
- `plant_photos`, `plant_species`, `entitlements`, `ai_usage`, `push_tokens`

RLS gegen `household_members` auf jeder Tabelle. RPCs: `activate_qr_package`,
`lookup_plant_uuid` (für Fremde nur Existenz + Haushalt, nie Pflanzendaten),
`join_household_via_slot` (idempotent). Trigger `plants_claim_slot` bindet Slots exklusiv;
`handle_new_user` legt beim Signup einen Default-Haushalt an.

Erst-Charge-Seeds unter `supabase/seed/`; Encoding-CSV für Hersteller nach
`docs/nfc-produktionsplan.md` §3.1 (Master-CSV bleibt intern).

## Design-Leitlinie
Umsetzung: `app/tailwind.config.js` (Farben `forest`, `paper`, Akzent `clay`; Statusfarben `moss`,
`ochre`, `clay`), `app/src/index.css` (Klassen `btn-*`, `input`, `card`, `chip`, `h-display`),
`app/src/components/ui.jsx` (Hinweise, Bestätigungen, Sheets, Kopfzeilen; kein `alert`/`confirm`),
`PlantArt.jsx` (gezeichnete Pflanzen statt Emoji), `Brand.jsx` (Marke, Sticker). Schriften lokal
gebündelt (DM Serif Display, Inter), keine externen Schriftserver.

Modern, ruhig, botanisch, hochwertig: tiefes Waldgrün, Erdtöne, Naturpapier, viel Weißraum,
**eine** Akzentfarbe. Eigenständig, nicht die Holz-und-Beige-Welt von Kaffeekumpel. Dezente
Mikroanimationen (Wassertropfen sinkt beim Gieß-Tap in die Erde, Blatt entfaltet sich beim
Profil-Öffnen). Ausgangspunkt: Sticker-Richtungen E6 Nachtwald und E1 Stille Linie. Keine
generischen KI-Muster, keine dekorativen Striche oder Linien in Grafiken.

## Arbeitsteilung (seit 13.12.2026)
- **Claude Code (Code-Tab, dieses Repo):** System, KI-Funktionen, NFC-Blocker, Lieferumfang 1
  (iOS-Einreichung + Android-Build), 2 (Website inkl. Gießvertretung), 8 (Chip-Weiterleitung).
- **Claude-App (Projekt Planum):** Vorabprüfung, Marke, Reels, Logo, Instagram, Businessplan,
  Alibaba-Muster, Geldplan, Prüfpunkt Nebentätigkeit (Lieferumfang 3–7, 9, 10).
- **Übergabe** über Notion (Planum-Unterseiten) und diese Datei. Entscheidungen der Claude-App
  (Packs, Abo, Kontingente) hier nachtragen, sobald sie in Notion stehen.

## Ordnerstruktur
```
planum/
├── CLAUDE.md
├── app/                   # Web-App (Vite/React) + Capacitor (ios/, android/)
├── supabase/
│   ├── migrations/        # Schema + RLS + RPCs
│   ├── functions/         # Edge Functions (identify-plant, assess-plant, delete-account, push-*)
│   └── seed/              # Pakete, Testcharge, Export
├── landing-page/          # Website (Vite/React), baut nach landing-page/dist, App unter /app
├── native/                # AASA, Entitlements, Icons
├── marketing/             # u. a. packaging/ (Faltschachtel-Dielines)
├── marketing/app-store/   # Screenshots 1320 × 2868 für App Store Connect
├── scripts/               # Encoding-CSV-Generator, ios-testflight.sh
├── docs/                  # siehe Doku-Index
└── vercel.json            # Build + Redirects/Rewrites
```

## Nächste Schritte (Stand 19.12.2026)
1. ✅ NFC-Blocker, Pflege-RPC, Gießvertretung, Realtime, KI über Claude API (Code-Instanz, 13.12.)
2. ✅ App 1.0 gestaltet und gebaut, Review-Lücken geschlossen (19.12.)
3. 🔲 Felix: `ANTHROPIC_API_KEY` setzen, Demo-Konto anlegen, Seed ausführen, Migration 16 freigeben
4. 🔲 Felix: in App Store Connect Texte, Screenshots, Demo-Zugang eintragen und einreichen
5. 🔲 `APNS_*`-Secrets + Zeitplan für `push-dispatch`, dann Push-Erinnerungen bewerben
6. 🔲 Eval Plant.id vs. Claude Vision (30 Fotos), danach ggf. Kindwise entfernen
7. 🔲 Testcharge 50 Blanko-Sticker mit iPhone, dann Musterbestellung (Pre-mortem vorher)
8. 🔲 Android: FCM, Play-Store-Eintrag
9. 🔲 Amazon-Listing, Beta mit 50 Nutzern

---

## 📚 Doku-Index (docs/)
- `docs/nfc-architektur.md` — **NFC-Architektur, verbindlich** (ersetzt `nfc-token-spec.md`)
- `docs/nfc-produktionsplan.md` — Testcharge → Masse, Encoding-CSV, Abnahmeprotokoll
- `docs/fahrplan-2026-09.md` — Lagebild und offene Widersprüche (Stand 05.09.2026)
- `docs/markenrecherche-2026-09.md` — Marke PlanumPlants, Anmeldestrategie
- `docs/entitlements-stufenmodell.md` — alter Stand Gratis/Basis/Pro, wird umgeschrieben
- `docs/app-store-einreichung.md` — **Store-Texte, Datenschutzangaben, Notiz für App Review, Checkliste**
- `docs/app-store-compliance.md`, `docs/ios-migration-plan.md`, `docs/ios-testflight-build.md` — iOS
- `docs/DEPLOY-ANLEITUNG.md` — Deployment
- `docs/businessplan.md`, `docs/marktanalyse-wettbewerb.md` — Geschäftsmodell (Preise veraltet)
- `docs/print-specs-nfc-stickers.md` — Print-Specs (beschreibt noch 3 Kreisgrößen + QR, überholt)
- weitere: `docs/sticker-variants-e/`, `docs/prompts/`, `docs/manufacturer/`, `docs/superpowers/`

---

## 🔒 Sicherheit (Threat-Model für `security-guidance`-Plugin)
- **API-Keys (Anthropic, Plant.id, APNs):** nur als Supabase-Edge-Secrets
  (`ANTHROPIC_API_KEY`, `KINDWISE_API_KEY`, `APNS_*`). Niemals im Vite-Bundle — `VITE_`-Variablen
  sind öffentlich. KI-Aufrufe immer über Edge Functions, mit Kontingentprüfung vor dem Call.
- **Supabase RLS:** auf allen Tabellen, Zugriff über `household_members`. `service_role` nie
  clientseitig.
- **Slot-UUIDs:** 122 Bit Zufall, nicht erratbar, aber **kein Geheimnis** (wer den Sticker hält,
  kennt sie). Sie autorisieren nichts; jede Berechtigung prüft Supabase gegen den eingeloggten
  Nutzer.
- **Anonymer Schreibpfad (Gäste):** ausschließlich per SECURITY-DEFINER-RPC, nur wenn
  `households.guest_logging` an ist oder eine Vertretung läuft, mit Rate-Limit (je Pflanze/Aktion
  1× in 30 min, je Haushalt 60/h) und Längenbegrenzung für Name/Notiz. Gäste dürfen gießen, düngen,
  besprühen; sie sehen Pflanzenname, Art und Gießtermin, Foto und Übergabe nur während einer
  Vertretung, nie Haushalts- oder Mitgliederdaten. Missbrauch: Schalter im Profil, weil sich die
  Sticker-Adresse nicht ändern lässt.
- **Pflege-Logs:** serverseitig per RPC mit Eigentümerprüfung, keine Client-Inserts.
- **Lock-Bit ist irreversibel:** Domain, Route und Redirect müssen vor jeder Herstellerbestellung
  von einem fremden Telefon aus getestet sein.
- **Uploads:** Typ/Größe validieren, vor Weitergabe an KI verkleinern; Storage-Cleanup bei
  Pflanzen- und Kontolöschung.
- **Stripe (falls genutzt):** Webhook-Signaturen verifizieren, Beträge serverseitig prüfen.

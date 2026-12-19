# Design-Spec: Scan-Seite Redesign — NFC-first Foto-Update-Flow

- **Datum:** 2026-07-12 (NFC-first-Update: 2026-07-13)
- **Projekt:** Planum
- **Status:** Design abgestimmt (NFC-first), bereit für Implementierungsplan
- **Scope:** NFC-Tap-Entry (Primär) **und** Foto-Skip-Entry (Sekundär). Beide Flows in diesem Zyklus.

## 1. Ziel & Kontext

Der QR-Scanner der bisherigen Scan-Seite wird entfernt. An seine Stelle tritt ein
**NFC-first Foto-Update-Flow**: Der Nutzer hält das Handy an den NFC-Sticker einer
bereits registrierten Pflanze, macht ein Foto, und die App aktualisiert Bild +
Zustand + Pflegeplan in der Einzel-Pflanzenansicht.

Zwei Einstiege:
- **NFC-Tap (Primär):** NFC-Sticker liefert die Slot-UUID → Pflanze direkt aufgelöst,
  kein Bild-Matching nötig. Foto → Zustand + Pflegeplan aktualisiert.
- **Foto-Skip (Sekundär):** Kein NFC. Nutzer fotografiert, App findet die passende
  Pflanze per Art-Ranking und lässt den Nutzer **bestätigen**.

**Nicht-Ziele:** NFC-Claiming/Erstregistrierung via Signaturtoken (separater
`nfc-redeem`-Flow, siehe `docs/nfc-token-spec.md`), Sensor-Kit-Diagnose,
Background-Universal-Link-Tap (App geschlossen — späterer Zyklus).

### Eiserne Sicherheitsregeln (aus CLAUDE.md)
- Keine Secrets im Client (`VITE_` nur Supabase-URL + anon-key).
- Alle Berechtigungs-/Kontingent-/Zahlungsprüfungen serverseitig (RLS + Edge Functions).
- `service_role` nie clientseitig.
- Prinzip **Pro ⊇ Basis**.

## 2. NFC — Mechanismus & Sicherheit

### Lesung
- Nutzer ist **in der App** auf dem Scan-Tab → Foreground Core NFC (native Scan-Sheet).
  Background-Universal-Link-Tap (App geschlossen) ist NICHT Teil dieses Zyklus.
- Capacitor-Plugin `@capawesome-team/capacitor-nfc` (Core NFC NDEF-Read). Neue
  Dependency, freigegeben.
- Chip trägt NDEF-URL `https://planumplants.de/p/{plant_uuid}` bzw. `/s/{slot_uuid}`
  → Client extrahiert `slot_uuid` (gleiche Parse-Logik wie bisheriger QR-Pfad).

### Warum KEIN Signaturtoken im Update-Flow
Der HMAC-Signaturtoken aus `docs/nfc-token-spec.md` schützt das **Claiming**
(Erstregistrierung: Slot an Haushalt binden) gegen Photo-Replay. Im **Update-Flow**
ist Replay keine Bedrohung: Die Pflanze ist bereits einem Haushalt zugeordnet, und
die Auflösung ist über RLS/Haushaltsmitgliedschaft autorisiert. Schlimmster Fall
eines „geklauten" Tap: Ein Haushaltsmitglied aktualisiert ein Pflanzenfoto — kein
Sicherheits- oder Kostenschaden (Quota greift trotzdem). Der Signaturtoken bleibt
dem Claiming vorbehalten.

### Slot → Pflanze auflösen
- Bestehende RPC `lookup_plant_uuid(plant_uuid)` (Migration 06): gibt `plant_id`
  **nur** für Haushaltsmitglieder zurück, plus `package_activated`, `user_is_member`.
- Fehlerpfade wiederverwenden: nicht aktiviert / fremder Haushalt / kein Planum-Sticker.
- Kein neuer Angriffsvektor — identisch zur bisherigen QR-Auflösung.

## 3. Architektur & Datenfluss

### NFC-Tap (Primär)
1. Scan-Tab → Karte „Handy an Sticker halten" → NFC-Read.
2. NDEF-URL → `slot_uuid` → RPC `lookup_plant_uuid` → `plant_id` (Haushalts-autorisiert).
3. Kamera (native Capture) → Foto → Upload Storage-Bucket `plants`.
4. Client ruft `assess-plant` `{ mode:'assess', image_url, plant_id }` (NFC-Zweig):
   - **Kein** Identify/Ranking (Pflanze bekannt).
   - **Quota-Check** (shared helper) gegen `plant_id` — Überschreitung → `429`, Abbruch
     **vor** Health-Call (kein Kontingent-/Kostenverbrauch).
   - Plant.id **Health-Assessment** → Zustand.
   - Insert `ai_usage` (`kind='care_query'`), Insert `plant_photos`
     (`source='nfc'`, `status='confirmed'`, `plant_id` gesetzt).
   - `plants` Pflegefelder neu berechnen (`next_*_due_at`, `photo_url`).
   - Rückgabe `{ photo_id, assessment }`.
5. Redirect `PlantDetail` → neues Bild + Zustand + überarbeiteter Pflegeplan.

Kein Bestätigungs-Sheet im NFC-Flow — die Pflanze ist eindeutig.

### Foto-Skip (Sekundär)
1. Scan-Tab → Button „Ohne NFC — Foto machen (überspringen)".
2. Kamera → Foto → Upload Bucket `plants`.
3. Client ruft `assess-plant` `{ mode:'assess', image_url }` (kein `plant_id`).
4. Function (service_role):
   - Plant.id **Identify** → Art. (Zählt **nicht** als `care_query` — nötig, um im
     Skip-Mode die Pflanze zu bestimmen.)
   - Server rankt Haushalts-Pflanzen (Art → Standort → zuletzt gesehen)
     → `suggested` + `candidates[]`.
   - **Quota-Check** gegen `suggested.plant_id` — Überschreitung → `429`, Abbruch
     vor Health-Call.
   - Plant.id **Health-Assessment** → Zustand.
   - Insert `ai_usage` (`kind='care_query'`), Insert `plant_photos`
     (`source='skip'`, `status='pending'`, `plant_id=suggested` vorläufig).
   - Rückgabe `{ photo_id, suggested, candidates, assessment }`.
5. Client zeigt **Bestätigungs-Sheet**: „Ist das *[Nickname]*?" + Picker „Andere Pflanze".
6. Nutzer bestätigt → `assess-plant` `{ mode:'confirm', photo_id, plant_id }`
   → `plant_photos.plant_id` gesetzt, `status='confirmed'`, `plants` Pflegefelder aktualisiert.
7. Redirect `PlantDetail`.

### Matching-Strategie (nur Skip-Mode)
**Species-Match + Ranking + Pflicht-Bestätigung.**
- Plant.id Identify liefert Art; Server rankt Haushalts-Pflanzen: gleiche Art zuerst,
  dann Standort, dann zuletzt gesehen.
- Immer **genau ein** Vorschlag, den der Nutzer bestätigen muss; Picker für andere Wahl.
  Nie stille Auto-Zuordnung.
- Kein Vektor-Index (pgvector) — Haushalt hat selten viele Pflanzen, lineares Ranking
  reicht und skaliert. Verworfen: visuelle Embeddings (Overkill), rein manuelle Auswahl
  (verfehlt „App findet Pflanze").

## 4. Datenmodell — Migration `plant_photos`

Neue Datei: `supabase/migrations/<timestamp>_10_plant_photos.sql`
(Timestamp > letzte Migration; Nummer setzt Reihe fort — 07/08/09 bereits vergeben.)

```sql
-- plant_photos — Bilderverlauf + Zustands-Assessments (Foto-Update-Flow)
-- RLS: Haushaltsmitglieder lesen; Schreiben nur service-role (Edge Function).

create table public.plant_photos (
  id           uuid primary key default gen_random_uuid(),
  plant_id     uuid references public.plants(id) on delete cascade,  -- null = pending Skip-Match
  household_id uuid not null references public.households(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  image_url    text not null,
  source       text not null check (source in ('nfc','skip')),
  status       text not null default 'pending' check (status in ('pending','confirmed')),
  assessment   jsonb,                       -- Plant.id Health-Ergebnis
  taken_at     timestamptz not null default now(),
  created_at   timestamptz not null default now()
);
create index plant_photos_plant_taken_idx on public.plant_photos (plant_id, taken_at desc);
create index plant_photos_household_idx   on public.plant_photos (household_id);

alter table public.plant_photos enable row level security;

-- Lesen nur eigener Haushalt (Muster wie plants/care_logs)
create policy "plant_photos_select_household" on public.plant_photos
  for select using (
    household_id in (select household_id from public.household_members where user_id = auth.uid())
  );
-- Kein insert/update/delete-Policy -> nur service-role schreibt.
```

Begründungen:
- `plant_id` nullable → Skip-Foto existiert vor Bestätigung (pending), erhält `plant_id`
  bei Confirm. NFC-Foto ist sofort `confirmed` mit `plant_id`.
- `status pending→confirmed` verhindert Waisen-Fotos im Timelapse (Timelapse filtert
  `status='confirmed'`).
- RLS = Haushalts-Muster, konsistent mit `plants`/`care_logs`.
- Schreiben ausschließlich service-role (keine Schreib-Policy) → Regel erfüllt.

## 5. Edge Function `assess-plant` + Shared Quota-Helper

### Shared Helper `supabase/functions/_shared/quota.ts`
```ts
// Serverseitige Kontingent-Pruefung. Nie im Client. service-role liest/schreibt ai_usage.
export async function checkAndCountCareQuery(
  admin, userId: string, plantId: string
): Promise<{ ok: boolean; retryAt?: string }>
```
- Liest `entitlements.tier` → Limit: `free` 1×/Monat, `basis` 2×/Woche je Pflanze,
  `pro` unbegrenzt.
- Zählt `ai_usage` (`user_id, plant_id, kind='care_query'`) im Zeitfenster.
- Über Limit → `{ ok:false, retryAt }`; unter Limit → Insert `ai_usage` + `{ ok:true }`.
- **Atomarität:** `ai_usage`-Insert erst nach erfolgreichem Plant.id-Call, damit
  fehlgeschlagene Calls kein Kontingent verbrauchen.

### Function `assess-plant/index.ts`
Zwei Modi, `assess` mit zwei Zweigen:

`POST { mode:'assess', image_url, plant_id }` (**NFC-Zweig, Primär**):
1. Auth (JWT → user_id).
2. Serverseitige Prüfung: `plant_id` gehört Haushalt des Users (RLS-Gegencheck).
3. Quota-Check gegen `plant_id`; über Limit → `429 { retryAt }` (vor Health).
4. Plant.id **Health-Assessment** → `assessment`.
5. Insert `plant_photos` (`source='nfc'`, `status='confirmed'`, `plant_id`).
6. `plants` Pflegeplan neu berechnen (`next_*_due_at`, `photo_url`).
7. `200 { photo_id, assessment }`.

`POST { mode:'assess', image_url }` (**Skip-Zweig, Sekundär**):
1. Auth (JWT → user_id).
2. Plant.id **Identify** → Art.
3. Rank Haushalts-Pflanzen (Art + Standort + zuletzt) → `suggested`, `candidates[]`.
4. Quota-Check gegen `suggested.plant_id`; über Limit → `429 { retryAt }`.
5. Plant.id **Health-Assessment** → `assessment`.
6. Insert `plant_photos` (`source='skip'`, `status='pending'`, `plant_id=suggested` vorläufig).
7. `200 { photo_id, suggested, candidates, assessment }`.

`POST { mode:'confirm', photo_id, plant_id }` (**nur Skip-Nachgang**):
1. Auth + serverseitige Prüfung: `plant_id` gehört Haushalt des Users.
2. `plant_photos` → `plant_id` gesetzt, `status='confirmed'`.
3. `plants` Pflegeplan neu berechnen → `next_water_due_at`, `next_fertilize_due_at`,
   `next_repot_due_at`, `photo_url`.
4. `200 { ok }`.

### Edge-Case „kein Art-Match" (Skip, `suggested`=null)
Health-Assessment + Quota-Zählung auf den `confirm`-Schritt verschieben, sobald der
Nutzer die Pflanze manuell gewählt hat — so bleibt Quota per gewählter `plant_id`
durchsetzbar.

### Plant.id-Endpunkte
- Identify: bestehender Endpoint aus `identify-plant` (wiederverwendbare Client-Logik).
- Health-Assessment: separater Plant.id-Endpoint (`health_assessment`).

## 6. Frontend

### `Scan.jsx` (Rewrite, qr-scanner entfernt)
- Layout: **NFC-Karte oben** (Phone-+-Kontaktlos-Wellen-Glyph, „Handy an Sticker halten"),
  „ODER"-Trenner, Sekundär-Button „Ohne NFC — Foto machen (überspringen)",
  Ghost-Button „Wie funktioniert's?".
- NFC-Karte → `@capawesome-team/capacitor-nfc` NDEF-Read → `slot_uuid` →
  `lookup_plant_uuid` → Kamera → Upload → `assess-plant mode:assess` mit `plant_id`.
- Skip-Button → Kamera (`@capacitor/camera` / `<input type=file capture>`) → Upload →
  `assess-plant mode:assess` ohne `plant_id`.
- Loading-State während KI-Verarbeitung (Skeleton/Spinner).
- **Bestätigungs-Sheet (nur Skip):** großes Foto, „Ist das *[Nickname]*?",
  Bestätigen-Button, „Andere Pflanze" → Picker (Haushalts-Pflanzen).
- **Debug-Overlay entfällt automatisch:** Der Live-`<video>`-Stream des qr-scanners
  erzeugte das iOS-WKWebView-Kamera-Debug-Overlay („Requested frame rate…"). Mit dem
  Wegfall des Live-Scanners (Capture-basierte Fotos statt Live-Preview) verschwindet es
  ohne separaten CSS-Fix.
- **NFC nicht verfügbar** (Web/Simulator/Android-Gerät ohne NFC): NFC-Karte disabled
  mit Hinweis, Skip-Flow bleibt nutzbar.

### `PlantDetail.jsx` (Erweiterung)
- Neuer Bereich „Zustand" mit Assessment-Ergebnis (Gesundheit, erkannte Probleme).
- Bilderverlauf-Strip aus `plant_photos` (`status='confirmed'`, `order by taken_at desc`).
- Aktualisierter Pflegeplan sichtbar (`next_*_due_at`).

### Pflegeplan-Neuberechnung
- Findet **serverseitig** statt (NFC: im `assess`-Schritt; Skip: im `confirm`-Schritt).
- Basis: Art-Pflegeprofil (`plant_species`) + Assessment-Signale.
- Kernregeln aus `careLogic` als Deno-Modul gespiegelt (kein Client-Vertrauen bei
  Terminberechnung).

## 7. Fehlerbehandlung
- NFC-Read abgebrochen/fehlgeschlagen → Hinweis + Fallback auf Skip-Flow.
- NFC-Slot nicht aufgelöst (nicht aktiviert / fremder Haushalt / kein Planum-Sticker)
  → bestehende Fehlermeldungen wiederverwenden.
- `429` Quota → „Limit erreicht, nächste Analyse ab *[retryAt]*" + Upgrade-Hinweis.
- Plant.id-Fehler/Timeout → „Erkennung fehlgeschlagen, erneut versuchen"; **kein**
  `ai_usage`-Verbrauch (Insert erst nach Erfolg).
- Keine Art-Übereinstimmung (Skip) → Picker mit allen Haushalts-Pflanzen (manuelle Auswahl).
- Upload-Fehler → Retry, Foto lokal behalten.

## 8. Tests
- **NFC-Auflösung:** gültiger Slot → `plant_id`; fremder Haushalt → abgelehnt;
  nicht aktiviert → Fehlerpfad.
- **Quota-Helper:** unter/über Limit je Tier (`free`/`basis`/`pro`), Fenster-Grenzen
  (Monat/Woche), Atomarität bei Plant.id-Fehler.
- **Ranking (Skip):** gleiche Art mehrfach, keine Art, Standort-Tiebreak,
  zuletzt-gesehen-Tiebreak.
- **RLS:** Fremd-Haushalt-Pflanze bei `assess`(NFC)/`confirm`(Skip) → abgelehnt;
  Fremd-Haushalt `plant_photos` nicht lesbar.
- **NFC-assess-Effekt:** Insert `plant_photos` (`confirmed`), berechnet `next_*_due_at`,
  setzt `plants.photo_url`.
- **Confirm-Effekt (Skip):** setzt `plant_id` + `status='confirmed'`, berechnet
  `next_*_due_at`, setzt `plants.photo_url`.

## 9. Skalierung & Sicherheit
- NFC-Auflösung über bestehende Haushalts-RPC — kein neuer Angriffsvektor.
- Ranking (Skip) linear über Haushalts-Pflanzen (kleine N) → günstig, kein Vektor-Index.
- Alle KI-Kosten quotiert und serverseitig durchgesetzt (kein Client-Bypass möglich).
- `plant_photos` indiziert (`plant_id, taken_at`) → Timelapse-Query skaliert.
- Schreibzugriff ausschließlich service-role; Lesen über Haushalts-RLS.
- Fehlgeschlagene Plant.id-Calls verbrauchen kein Kontingent (Kosten-/Fairness-Schutz).

## 10. Offene Punkte für den Implementierungsplan
- Exakter Plant.id-Health-Endpoint + Response-Mapping (`identify-plant` als Vorlage).
- Genaue Pflegeplan-Formel aus Assessment-Signalen (Delta gegenüber Art-Default).
- Storage-Pfad-Konvention für `plants`-Bucket-Uploads.
- NDEF-URL-Format final (`/p/{plant_uuid}` vs. `/s/{slot_uuid}`) — an bestehende
  Parse-Logik + `nfc-token-spec` Zwei-URL-Architektur angleichen.
- `@capawesome-team/capacitor-nfc` Version + iOS-Setup (Entitlement `Near Field
  Communication Tag Reading` bereits via `NFCReaderUsageDescription` vorbereitet;
  Associated-Domains-Entitlement erst für Background-Tap-Zyklus nötig).
- UI-Feinschliff NFC-Karte, Bestätigungs-Sheet, Bilderverlauf-Strip.

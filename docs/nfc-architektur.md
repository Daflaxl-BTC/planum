# Planum — NFC-Architektur (verbindlich)

**Stand:** 05.09.2026 · **Status:** Architekturentscheid, ersetzt `docs/nfc-token-spec.md`
**Gilt für:** Chip-Encoding, App-Routing, Universal Links, Berechtigungsprüfung

---

## 0. Executive Summary

Der NFC-Chip trägt eine **statische, nicht erratbare URL** — keinen signierten Token. Der Chip ist ein
Zeiger, kein Ausweis. Sämtliche Autorisierung geschieht serverseitig in Supabase gegen den
eingeloggten Nutzer. Das ist nicht die schwächere, sondern die einzig mögliche Lösung: Ein Chip, der
nach dem Lock-Bit physikalisch unbeschreibbar ist, kann keinen ablaufenden Zeitstempel und keine
Einmal-Nonce tragen.

Vor dem ersten Encoding sind **drei Blocker** zu schließen: die Zielroute existiert in der App nicht,
die App liegt auf Vercel unter `/app/`, und der Gieß-Parameter wird nirgends verarbeitet. Ein heute
bespielter Chip führte den Käufer auf die Landingpage.

---

## 1. Der verworfene Ansatz und warum er nicht tragfähig ist

`docs/nfc-token-spec.md` sah vor, auf den Chip `https://planumplants.de/nfc/{signed_token}` mit dem
Payload `{ slot_id, exp, nonce }` zu schreiben, HMAC-signiert. Der Entwurf enthält einen inneren
Widerspruch, der ihn unrettbar macht:

Ein `exp`-Feld ist ein Ablaufdatum. Es wird zum Zeitpunkt der Fabrikation gesetzt und ist danach
eingefroren, weil dasselbe Dokument in Abschnitt 4 das Lock-Bit vorschreibt. Der Chip verlöre seine
Gültigkeit an einem festen Kalendertag — irgendwo zwischen Hafen Shenzhen und dem Wohnzimmer des
Käufers. Dieselbe Logik trifft die Nonce: Sie soll Einmaligkeit garantieren und wird serverseitig
nach der ersten Einlösung verbrannt. Ein Sticker, den der Kunde ein zweites Mal antippt — der
Normalfall, denn genau dafür ist er gedacht —, träfe auf eine verbrauchte Nonce.

Die Spezifikation beschreibt mithin einen Einmal-Login-Link, wie man ihn per E-Mail verschickt, und
klebt ihn auf ein Produkt, das jahrelang täglich benutzt werden soll. Kategorienfehler. Hinzu kommt,
dass die bereits erzeugte Encoding-CSV (`docs/sticker-variants-d/druckdaten/…-samples.csv`) schlichte
`…/p/{uuid}`-URLs enthält — die Praxis hatte die Theorie längst überholt, nur hat es niemand
protokolliert.

Rhetorisch nenne ich das eine **Reductio ad absurdum**: Man führt die Annahme konsequent zu Ende, bis
sie sich selbst widerlegt.

---

## 2. Der tragfähige Ansatz: unguessable pointer, server-side authority

| Ebene | Träger | Inhalt |
|---|---|---|
| Chip (NTAG213) | NDEF-URI-Record | `https://www.planumplants.de/p/{slot_uuid}` |
| Chip Gießen | NDEF-URI-Record | dieselbe URL + `?action=giessen` |
| Trägerpapier | QR (Druck) | dieselbe Profil-URL |

Die UUID ist ein Zufallswert aus 122 Bit Entropie. Sie ist nicht erratbar, aber sie ist **kein
Geheimnis** — wer den Sticker in der Hand hält, kennt sie. Genau deshalb darf sie nichts autorisieren.

**Die Sicherheitsgrenze liegt vollständig in Supabase:**

1. `lookup_plant_uuid(p_plant_uuid)` gibt für Fremde nur zurück, dass der Slot existiert und zu
   welchem Haushalt er gehört — niemals `plant_id`, niemals Pflegedaten.
2. RLS gegen `household_members` schützt jede Zeile in `plants` und `care_logs`.
3. Der Trigger `plants_claim_slot` bindet einen Slot exklusiv und blockt Cross-Household-Versuche.
4. `join_household_via_slot(slot_uuid)` ist idempotent und macht den Scanner zum `member` — das ist
   die gewollte Familienfunktion, kein Leck.

**Angriffsbild und Antwort:** Wer eine fremde Slot-UUID errät oder abfotografiert, kann dem fremden
Haushalt beitreten. Das ist der einzige reale Risikopfad. Er ist heute bewusst offen (Familien sollen
ohne Reibung beitreten), und er ist tolerabel, solange Slot-UUIDs nicht öffentlich gelistet werden.
Wer ihn schließen will, verlangt vor dem Beitritt zusätzlich den Paketcode aus `qr_packages` — eine
Zeile in der RPC, kein Architekturumbau. **Empfehlung: vor dem Beta-Test mit 50 Nutzern entscheiden,
nicht vorher.**

---

## 3. Die drei Blocker vor dem ersten Encoding

> **Stand 13.12.2026: alle drei im Code geschlossen** (Branch `claude/awesome-perlman-1a6af7`, noch
> nicht deployt). Route `/p/:slotUuid` öffentlich, `/qr/` Alias; Vercel **Redirect** (307)
> `/p/:path*` → `/app/p/:path*` statt Rewrite, weil der Router-Basename `/app/` sonst nicht matcht;
> Query bleibt erhalten. Gieß-Tap über RPC `log_care_via_slot` (Mitglied, Vertretungsfenster oder
> `needs_join`), Undo 10 s über `undo_care_log`. Live verifiziert erst nach Deploy + Testcharge.

### Blocker 1 — Die Route `/p/:uuid` existiert nicht

`app/src/App.jsx` kennt `qr/:slotUuid` (`ScanResolver`). Die Chips tragen `/p/{uuid}`. Ein Tap liefe
heute in `NotFound`.

**Fix:** `/p/:slotUuid` wird die kanonische Route, `/qr/:slotUuid` bleibt als Alias bestehen
(Mai-Seeds sind bereits gedruckt). In `App.jsx`:

```jsx
<Route path="p/:slotUuid" element={<ScanResolver />} />
<Route path="qr/:slotUuid" element={<ScanResolver />} />
```

In `ScanResolver.jsx` zusätzlich die Login-Rücksprungadresse auf den tatsächlichen Pfad setzen,
statt sie hart auf `/qr/` zu verdrahten (Zeile 58).

### Blocker 2 — Die App liegt unter `/app/`

`vercel.json` baut die App nach `landing-page/dist/app` und rewritet `/(.*)` auf die **Landingpage**.
Der Chip zeigt aber auf `/p/…` an der Wurzel. Zwei Wege:

*Weg A (empfohlen, keine Domain-Änderung):* Rewrite in `vercel.json` ergänzen, **vor** dem Catch-all:

```json
{ "source": "/p/:path*", "destination": "/app/index.html" }
```

Die URL bleibt kurz und kundenfreundlich, die App übernimmt. `/app/` bleibt als Einstieg bestehen.

*Weg B:* Chips auf `https://www.planumplants.de/app/p/{uuid}` encodieren. Funktioniert sofort, kostet
aber vier Zeichen NTAG213-Speicher und liest sich auf dem Sticker gedruckt schlechter.

### Blocker 3 — `?action=giessen` wird nirgends gelesen

Der Gieß-Sticker ist das Alleinstellungsmerkmal des Zwei-Sticker-Systems. Er tut derzeit dasselbe wie
der Profil-Sticker. Nötig ist ein Zweig in `ScanResolver`: Ist `action=giessen` gesetzt **und** der
Slot einer Pflanze im eigenen Haushalt zugeordnet, wird direkt ein `care_log` vom Typ `water`
geschrieben, quittiert mit Wassertropfen-Sound und einem **Undo-Fenster von 10 Sekunden** — der
Fehlgriff am Regal ist der wahrscheinlichste Bedienfehler überhaupt. Für Nicht-Mitglieder gilt der
normale `needs_join`-Pfad; geloggt wird nichts.

Wichtig: Das Schreiben des Logs gehört in eine RPC oder Edge Function mit Eigentümerprüfung, nicht in
einen Client-Insert. Client-Vertrauen ist im Threat-Model dieses Projekts ausdrücklich ausgeschlossen.

---

## 4. Zusammenspiel Chip → App → Datenbank

```
Tap
 └─ iOS/Android liest NDEF-URI
     ├─ App installiert  → Universal Link (AASA /p/*) öffnet die native Schale direkt
     └─ nicht installiert → Browser öffnet www.planumplants.de/p/{uuid}
         └─ ScanResolver ruft RPC lookup_plant_uuid(uuid)
             ├─ Slot unbekannt          → „Sticker nicht erkannt"
             ├─ Paket nicht aktiviert   → Code-Eingabe (activate_qr_package)
             ├─ Nutzer nicht im Haushalt→ Beitritt (join_household_via_slot)
             ├─ Slot frei, eigener HH   → /plant/new?slot=…  (plants_claim_slot bindet)
             └─ Slot belegt             → /plant/{id}  bzw. bei ?action=giessen: Log + Undo
```

Die AASA-Datei listet `/p/*` bereits korrekt. Der Eintrag `/nfc/*` ist mit diesem Dokument
gegenstandslos und kann bei der nächsten Änderung entfallen — er schadet nicht, aber er lügt.

**Zukunftssicherheit:** Weil die URL nur ein Zeiger ist, überlebt sie jeden Umbau. Die native App
fängt dieselbe URL später per Universal Link ab, ohne dass ein einziger Chip nachbespielt werden
müsste. Genau das ist der Grund, warum der Token-Ansatz nicht nur unmöglich, sondern auch unnötig war.

---

## 5. Reihenfolge — was wann geschlossen sein muss

| # | Schritt | Blockiert |
|---|---|---|
| 1 | Domain final: `www.planumplants.de` (Inhaberschaft + DNS verifiziert) | alles |
| 2 | Redirect `/p/:path*` → `/app/p/:path*` in `vercel.json` ✅ Code | Testcharge |
| 3 | Route `/p/:slotUuid` + Login-Rücksprung in der App ✅ Code | Testcharge |
| 4 | `?action=giessen` mit serverseitiger Prüfung und Undo ✅ Code | Testcharge |
| 4b | Deploy (Migrationen 12–15, Functions, Vercel) + AASA/assetlinks live | Testcharge |
| 5 | Testcharge selbst codieren, Abnahme nach `nfc-produktionsplan.md` §3 | Musterbestellung |
| 6 | Encoding-CSV an Hersteller, Lock-Bit | Pilot |

Das Lock-Bit ist irreversibel. Jeder Fehler in Schritt 1 bis 4 wird in Schritt 6 in Hartplastik
gegossen und mit 1.300 Stück multipliziert.

---

## 6. Offene Entscheidung (eine)

**Haushaltsbeitritt per Slot-Scan — offen oder codegeschützt?** Heute genügt die Slot-UUID. Bequem
für Familien, angreifbar durch Abfotografieren. Alternative: zusätzlich der Paketcode. Entscheidung
spätestens mit dem Beta-Test, nicht vor der Testcharge — sie berührt kein Encoding.

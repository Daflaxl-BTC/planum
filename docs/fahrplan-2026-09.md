# Planum — Fahrplan und Lagebild

**Stand:** 05.09.2026 · konsolidiert aus Markenrecherche, Designrunde E, Verpackungsrunde,
NFC-Architektur und -Produktionsplan.

---

## 0. Executive Summary

Planum steht besser da, als der Kalender vermuten lässt: Marke geklärt, sechs neue Sticker-Richtungen
mit fertigen Diecuts, vier Verpackungsformate mit Stanzkonturen, die NFC-Architektur bereinigt. Was
fehlt, ist keine Kreativarbeit mehr, sondern **vier Entscheidungen und drei Codezeilen**.

Der kritische Pfad läuft nicht über den Hersteller, sondern über dich: Solange `/p/{uuid}` in der App
nicht existiert und Vercel die Route nicht durchreicht, führt jeder bespielte Chip ins Leere. Das ist
ein Abend Arbeit und blockiert alles Nachgelagerte.

**Antithese, weil sie hier den Kern trifft:** Nicht die Produktion wartet auf dich — du wartest auf
dich.

---

## 1. Was fertig ist

| Ergebnis | Ort |
|---|---|
| Markenrecherche DE + EU, Anmeldestrategie | `docs/markenrecherche-2026-09.md` |
| Sticker Runde E — 6 Richtungen, 12 Diecut-SVGs, Generator | `docs/sticker-variants-e/` |
| Sticker-Vergleich E gegen D, drei Untergründe | `docs/sticker-variants-e/showcase-runde-e.html` |
| Verpackung — 4 Formate, Dielines + Artwork | `marketing/packaging/` |
| Verpackungsvergleich mit Faltskizzen und Kosten | `marketing/packaging/showcase-verpackung.html` |
| NFC-Architektur (ersetzt den Token-Ansatz) | `docs/nfc-architektur.md` |
| NFC-Produktionsplan Testcharge → Masse | `docs/nfc-produktionsplan.md` |

Die Stanzkonturen der Runde E sind **zeichengleich** aus Runde D übernommen. Du kannst zwischen D und
E frei wählen, ohne dass ein neues Stanzwerkzeug fällig wird.

## 2. Vier Entscheidungen, die nur du treffen kannst

| # | Entscheidung | Vorbereitet | Empfehlung |
|---|---|---|---|
| 1 | **Sticker-Richtung** aus D1, D2, E1–E6 | 16 Motive im Showcase, drei Untergründe | E6 Nachtwald als Zugpferd (einziges, das im Amazon-Thumbnail überlebt), E1 Stille Linie als drucktechnisch risikoärmste Alternative |
| 2 | **Verpackungsformat** A–D | 4 Dielines + Artwork + Kostenrechnung | A, Faltschachtel 110 × 75 × 20 mm — FBA-sicher ohne Polybag, ein Werkzeug, ~0,30 €/Stk. bei 5.000 |
| 3 | **Produktname auf der Packung** | Beide Varianten gesetzt | „10 Pflanzen." dominant, „20 NFC-Sticker — zwei für jede Pflanze" als Unterzeile. „20 Sticker" allein weckt die Erwartung von 20 Pflanzen und produziert Ein-Stern-Rezensionen |
| 4 | **Verkaufspreis** | — | Widerspruch auflösen: Positionierung v2 nennt 24,99 €, die Vermarktungsseite vom selben Tag 29,99 €. CLAUDE.md nennt 19,99 €. Drei Zahlen für ein Produkt |

## 3. Drei Blocker im Code — vor jedem Encoding

Aus `docs/nfc-architektur.md` §3, hier nur die Kurzfassung:

1. **Route fehlt.** `App.jsx` kennt `qr/:slotUuid`, die Chips tragen `/p/{uuid}`. Route ergänzen,
   `qr/` als Alias behalten.
2. **Vercel reicht `/p/` nicht durch.** Die App liegt unter `/app/`, der Catch-all schickt alles zur
   Landingpage. Rewrite `{ "source": "/p/:path*", "destination": "/app/index.html" }` **vor** dem
   Catch-all.
3. **`?action=giessen` wird nicht gelesen.** Der Gieß-Sticker ist das Alleinstellungsmerkmal und tut
   heute dasselbe wie der Profil-Sticker. Serverseitige Eigentümerprüfung, Log, Undo-Fenster.

## 4. Reihenfolge der nächsten sechs Wochen

| Woche | Schritt | Ergebnis |
|---|---|---|
| 1 | Entscheidungen 1–4 treffen; DPMA-Anmeldung „PlanumPlants" (290 €) | Design fixiert, Priorität gesichert |
| 1 | Blocker 1–3 schließen, Domain `www.planumplants.de` verifizieren | Chip-URL funktioniert |
| 1–2 | Testcharge: 50 Blanko-NTAG213 selbst codieren, Abnahmeprotokoll §2.4 | Kette von fremdem Telefon aus bestätigt |
| 2 | Druckdaten der gewählten Richtung als PDF/X-1a ausleiten, Verpackungs-Dieline finalisieren | Datenabgabe fertig |
| 2–3 | Anfrage an 4–5 Hersteller (Text in `nfc-produktionsplan.md` §3.4) | 2+ vergleichbare Angebote |
| 3–5 | Samples 15–30 Stück, beide Formen; Tests nach `print-specs-nfc-stickers.md` §8 | Materialfreigabe |
| 4–5 | Amazon: Produkt anlegen, GPSR-Angaben, LUCID-Mengen nachlizenzieren, ear-Anfrage stellen | listingfähig |
| 5–8 | Pilot 1.000–1.300 Stück, parallel Beta mit 50 Nutzern | verkaufsfähige Charge |

Gesamtkosten bis zur verkaufsfähigen Pilotcharge: **rund 800 bis 1.200 €** inklusive Markenanmeldung.

## 5. Offene Widersprüche im Repo

Diese vier sind heute noch im Bestand und gehören bereinigt, bevor sie jemand als Wahrheit liest:

1. **Preis:** 19,99 € (CLAUDE.md) gegen 24,99 € (Positionierung v2) gegen 29,99 € (Vermarktung) —
   alle drei aus 2026.
2. **Domain:** `app.planum.de` (Mai-Seeds), `www.planumplants.de` (Juni-Assets und Encoding-CSV),
   `/app/`-Pfad (Vercel), `planumplants.de/app` (iOS-Migration). Die CSV und die AASA sind sich
   einig; der Rest nicht.
3. **Sticker-Größen:** `print-specs-nfc-stickers.md` beschreibt noch drei Kreisgrößen (25/30/40 mm)
   und eine QR-Zone **auf** dem Sticker. Beschlossen ist seit Juli: zwei Formen, NFC-only, QR nur auf
   dem Trägerpapier. Die Spec ist überholt und muss nachgezogen werden.
4. **Trägerkarten:** Agent-Befund aus der Verpackungsrunde — das Innenleben muss auf 10 Trägerkarten
   à 95 × 45 mm umgestellt werden statt eines Trägerbogens, sonst passt es in kein kompaktes Format.
   Gehört ebenfalls in `print-specs-nfc-stickers.md`.

## 6. Aufräumen, was ich nicht durfte

Zwei Dateireste konnte die Sandbox nicht löschen (`Operation not permitted`):

```bash
cd /Users/daflaxl/Gewerbe/Developer/planum/marketing/packaging
rm dielines/planum-verpackung-b-hangtag-105x185-dieline.svg   # veraltet, 112x185 ist gültig
rm -rf .proof                                                  # 21 Render-PNGs, nur Prüfartefakte
```

## 7. Was ich dir nicht abnehmen kann

Punkt 12 des Testchargen-Protokolls: einem fremden Menschen mit einem fremden Telefon einen Sticker
in die Hand drücken, nichts erklären und zusehen. Jede Sekunde, die er zögert, kostet dich später
eine Rezension. Das ist der billigste Nutzertest, den es gibt, und der einzige, der nicht delegierbar
ist.

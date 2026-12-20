# Planum — NFC-Produktionsplan (Testcharge → Masse)

**Stand:** 20.12.2026 (Reichweitentest ergänzt; Generator und Abnahme 13.12.; Erstfassung 05.09.2026) · **Grundlage:** `docs/nfc-architektur.md`, `docs/print-specs-nfc-stickers.md`
**Entscheid Felix (05.09.2026):** Testcharge selbst codieren, Masse beim Hersteller.

---

## 0. Executive Summary

Zwei Wege, klar getrennt. Für die Testcharge kaufst du **blanko** NTAG213-Sticker und beschreibst sie
selbst — Hardwarebedarf: dein iPhone, sonst nichts. Für die Masse liefert der Hersteller bedruckt,
codiert und gesperrt; du lieferst ihm eine CSV und ein Abnahmeprotokoll. Die Gesamtkosten der
Selbstcodierung liegen unter 40 €.

Der Plan ist deshalb „wasserfest", weil er an genau zwei Stellen Kontrollpunkte setzt, an denen ein
Fehler noch reversibel ist: vor der Musterbestellung (Testcharge, umschreibbar) und vor dem Lock-Bit
(Stichprobenprotokoll des Herstellers). Danach ist nichts mehr korrigierbar.

**Merksatz:** *Was du nicht selbst gescannt hast, hast du nicht geprüft.*

---

## 1. Warum überhaupt eine Testcharge

Der Hersteller bedruckt, codiert und sperrt in einem Durchlauf. Fehlerklassen, die dabei entstehen,
sind nicht die des Druckers, sondern deine: eine Route, die es in der App nicht gibt; ein Rewrite,
der fehlt; ein Gieß-Parameter, den niemand liest. Diese drei sind heute offen
(`docs/nfc-architektur.md` §3) und würden sich in 1.300 gesperrten Chips manifestieren.

Die Testcharge kostet dich einen Nachmittag und beantwortet die einzig relevante Frage: *Was passiert,
wenn ein fremder Mensch mit einem fremden Telefon meinen Sticker antippt?*

---

## 2. Testcharge selbst codieren

### 2.1 Einkaufsliste

| Position | Spezifikation | Menge | Kosten |
|---|---|---|---|
| Blanko-NFC-Sticker | NTAG213, Ø 25–30 mm, PET oder Papier, **nicht gesperrt** | 20 | ca. 6–10 € |
| Blanko-NFC-Sticker | NTAG213, Ø 40 mm (Antenne möglichst ≥ 35 mm) | 15 | ca. 8–15 € |
| Blanko-NFC-Sticker | NTAG213, Ø 50 mm (Antenne ca. 40 mm) | 10 | ca. 8–15 € |
| On-Metal-Sticker | NTAG213 mit Ferritschicht, Ø 30–38 mm | 5 | ca. 4–8 € |
| App | NFC Tools (wakdev), iOS oder Android | 1 | kostenlos |
| App-Erweiterung | NFC Tools PRO (Serienschreiben, Auto-Modus) | 1 | ca. 3–5 € |
| **Summe** | | | **ca. 30–55 € (Schätzung, Preise vor Kauf prüfen)** |

Die drei Größen sind kein Luxus, sondern der Reichweitentest aus §2.5: Felix musste das iPhone bei
den ersten Stickern sehr nah heranhalten (20.12.2026). **Beim Kauf zählt die Antennengröße, nicht
die Stanzgröße:** Ein Sticker mit Ø 50 mm trägt oft nur eine Antenne von etwa 40 mm, einer mit Ø 22 mm
eine von 20 mm. Händler nennen beide Maße; ohne Angabe zur Antenne nicht kaufen.

Bezugsquellen für Blanko-Tags: `nfc21.de`, `nfc-tag-shop.de`, Amazon (Suchbegriff „NTAG213 Sticker
25mm blanko beschreibbar"). **Achte auf zwei Dinge:** ausdrücklich NTAG213 (nicht NTAG215/216 — die
sind teurer und irrelevant) und ausdrücklich *nicht vorprogrammiert / rewritable*.

**Bewusst nicht empfohlen:** ein USB-Reader (ACR122U, ca. 35–50 €). Er lohnt ab einigen hundert Tags,
weil er Serienschreiben ohne Handbewegung erlaubt. Für 50 Stück ist er verschwendetes Geld und ein
zusätzlicher Treiberkonflikt auf dem Mac. Wenn du später doch Kleinserien selbst machst, ist der
ACR122U mit „NFC Tools for Desktop" die Standardkombination.

**Optik der Testcharge ist egal.** Sie prüft die Kette, nicht das Design. Das Design prüfst du
getrennt an den Papierproofs.

### 2.2 UUIDs erzeugen

`scripts/generate-encoding-csv.mjs` erzeugt Paare (Profil + Gießen, gleiche `slot_uuid`), bündelt je
10 Paare zu einem Paket mit Aktivierungscode und prüft das NTAG213-Budget (Gieß-URL 76 von 144 Byte).

```bash
node scripts/generate-encoding-csv.mjs --test          # 25 Paare = 50 Sticker, Lock-Bit "no"
node scripts/generate-encoding-csv.mjs --packages 130  # Pilot 1.300 Paare = 2.600 Sticker
```

Ausgabe unter `scripts/output/<batch>/`:

| Datei | Inhalt | Wohin |
|---|---|---|
| `…-hersteller.csv` | Encoding-Spalten nach §3.1 | Hersteller bzw. NFC Tools |
| `…-master.csv` | Paket ↔ Paar ↔ UUID, ohne Codes | Repo + verschlüsseltes Backup |
| `…-intern-codes.csv` | Aktivierungscode je Paket | **nur** Passwortmanager (gitignored) |
| `…-intern-seed.sql` | legt `qr_packages` + `qr_slots` an | Supabase SQL Editor, **vor** dem Encoding (gitignored) |

Ohne Seed antwortet `lookup_plant_uuid` für die Chips mit „unbekannt“. Der Seed ist idempotent.
Die Testcharge vom 13.12.2026 liegt bereits unter `scripts/output/planum-testcharge-202612131359/`.

### 2.3 Schreiben

1. NFC Tools öffnen, Reiter *Schreiben*, *Datensatz hinzufügen* → *URL / URI*.
2. Erste Profil-URL einfügen, *Schreiben*, Sticker auflegen (iPhone: obere Kante rückseitig).
3. Reiter *Lesen* zur Kontrolle: NDEF-Typ muss **URI** sein, nicht *Text* — ein Text-Record öffnet
   keinen Browser und ist der häufigste Anfängerfehler.
4. Für die zweite Hälfte dasselbe mit der `?action=giessen`-URL.
5. **Lock-Bit bei der Testcharge NICHT setzen.** Du willst iterieren können.
6. Sticker mit Bleistift auf der Rückseite nummerieren (`test-01 P`, `test-01 G` …).

Zeitbedarf realistisch: 30–45 Minuten für 50 Stück.

### 2.4 Abnahmeprotokoll Testcharge

Erst wenn **alle** Punkte bestanden sind, geht eine Encoding-CSV an einen Hersteller. Protokoll je
Punkt: Datum, Gerät (Modell + OS), Sticker-Nr., Ergebnis, bei Fehler Screenshot.

| # | Prüfung | Bestanden, wenn |
|---|---|---|
| 1 | Tap mit iPhone, App **nicht** installiert | Safari öffnet `…/p/{uuid}` → 307 auf `/app/p/{uuid}`, App lädt, kein 404 |
| 2 | Tap mit Android, App nicht installiert | dito in Chrome |
| 3 | Tap ohne Login | Login-Seite, danach Rücksprung auf **denselben** Slot inkl. `?action=giessen` |
| 4 | Tap mit fremdem Konto | `needs_join`, **keine** Pflanzendaten sichtbar |
| 5 | Paket nicht aktiviert | Code-Eingabe erscheint |
| 6 | Profil-Tap, Slot frei | Registrierung mit vorbelegtem Slot |
| 7 | Profil-Tap, Slot belegt | Pflanzendetail |
| 8 | Gieß-Tap, eigener Haushalt | Log geschrieben, Wassertropfen-Quittung, **Undo funktioniert** |
| 9 | Gieß-Tap, fremdes Konto, keine Vertretung | **kein** Log geschrieben |
| 10 | Gieß-Tap ohne Konto **im** Vertretungsfenster | Gast-Seite, Name/Tätigkeit optional, Log mit Quelle „Vertretung“, Besitzer sieht es live |
| 11 | Gieß-Tap ohne Konto **außerhalb** des Fensters | kein Log, Hinweis statt Formular |
| 12 | Zwei Gast-Taps desselben Stickers innerhalb 30 min | zweiter wird abgewiesen (Rate-Limit) |
| 13 | iPhone **mit** installierter App (TestFlight) | Tap öffnet direkt die App auf der Pflanze (Universal Link) |
| 14 | Android mit installierter App | dito über App Link (`assetlinks.json` verifiziert) |
| 15 | Zweiter Tap desselben Stickers | funktioniert identisch (Regressionstest gegen die alte Token-Idee) |
| 16 | Tap durch Topfwand / auf Terracotta / am Bambus-Stecker | lesbar, Abstand nach §2.5 messen |
| 17 | Fremdes Telefon, fremder Mensch, keine Erklärung | versteht in unter 30 Sekunden, was zu tun ist |

Punkt 17 ist der wertvollste und der, den man am liebsten überspringt. Punkte 13/14 setzen voraus,
dass AASA und `assetlinks.json` live ausgeliefert werden.

**Bambus-/Holzstecker (Variante in Prüfung):** gleiches URL-Schema, gleiche CSV. Nur die Spalten
`die_cut_shape`/`size` ändern sich; Punkt 16 mit dem Stecker in feuchter Erde wiederholen.

### 2.5 Reichweitentest (Ziel: bequemes Antippen statt Andrücken)

Mit dem Handy bleibt NFC eine Sache weniger Zentimeter. Erreichbar und für Planum ausreichend sind
**2,5 cm verlässlich, gemessen durch eine normale Handyhülle**. Was darunter liegt, fühlt sich nach
„Andrücken“ an; mehr als etwa 5 cm sind mit Smartphones nicht realistisch.

**Hebel nach Wirkung:**
1. **Richtige Stelle am Handy.** iPhone: obere Kante der Rückseite, nahe der Kamera. Viele Android-Geräte:
   Mitte der Rückseite. Gehört als Bild auf das Trägerpapier und in die Packungsbeilage.
2. **Antennengröße.** Größte Antenne, die in die Stanzform passt. Wichtigster Hebel am Sticker selbst.
3. **Kein Metall dahinter.** Metalltöpfe, Übertöpfe mit Metallfolie, Fensterbänke aus Aluminium dämpfen
   stark; dort nur On-Metal-Sticker mit Ferritschicht.
4. **Echte NXP-Inlays, sauber abgestimmt.** Billige Inlays sind oft verstimmt und verlieren deutlich.
5. **Chip-Typ.** NTAG215/216 bringen keine Reichweite, nur Speicher. Type-5-Tags (ICODE SLIX, ST25TV)
   gelten als reichweitenstärker; ob iPhones sie ohne App genauso öffnen wie NTAG213, ist ungeprüft.
   Nur als Variante testen, nicht blind umstellen.

**Messung (je Sticker-Variante):**

| Variable | Ausprägungen |
|---|---|
| Größe | Ø 25–30 mm · Ø 40 mm · Ø 50 mm · On-Metal Ø 30–38 mm |
| Untergrund | Kunststofftopf · Terracotta (trocken) · Terracotta (nass gegossen) · Metallübertopf · Holzstecker |
| Gerät | Felix' iPhone · ein zweites iPhone · ein Samsung oder Pixel |
| Hülle | mit · ohne |

Vorgehen: Lineal senkrecht auf den Sticker, Handy mit der Antennenstelle langsam annähern, Abstand
notieren, bei dem der Sticker **fünfmal hintereinander** öffnet. Dazu eine Zeile „Gefühl“
(angenehm / geht / nervt). Ergebnis in eine Tabelle, Fotos der Aufbauten dazu.

**Entscheidungsregel:** Gewählt wird die **kleinste** Größe, die auf Kunststoff und Terracotta mit
Hülle auf allen drei Geräten ≥ 2,5 cm schafft. Schafft der Ø-40-Kreis das, der 32 × 40-Tropfen aber
nicht, wird der Tropfen auf etwa 40 × 50 mm vergrößert (Stanzform noch nicht gebaut, also kostenlos
änderbar). Scheitern alle Varianten am Metallübertopf, bekommt die Packung einen Hinweis und der
Holzstecker wird die empfohlene Lösung für Metalltöpfe.

---

## 3. Übergabe an den Hersteller

### 3.1 Die Encoding-CSV — verbindliches Format

Eine Zeile je physischem Sticker, UTF-8, Komma-getrennt, Kopfzeile Pflicht. Format wie in
`docs/sticker-variants-d/druckdaten/planum-2026-07-07-nfc-encoding-samples.csv` bereits erprobt:

```
position,pair_id,sticker_type,die_cut_shape,size,plant_uuid,nfc_url_ndef_uri,lock_bit_after_encoding
```

| Spalte | Bedeutung | Beispiel |
|---|---|---|
| `position` | fortlaufend, bestimmt die Reihenfolge auf der Rolle | `1` |
| `pair_id` | verbindet Profil- und Gießsticker einer Pflanze | `plant-01` |
| `sticker_type` | `profil` oder `giessen` | `profil` |
| `die_cut_shape` | `circle` oder `waterdrop` | `circle` |
| `size` | Endformat + Datenformat im Klartext | `40mm (Ø), Datenformat 46x46mm` |
| `plant_uuid` | identisch für beide Sticker eines Paars | `c29bd5c9-…` |
| `nfc_url_ndef_uri` | **exakt** der zu schreibende NDEF-URI-Record | `https://www.planumplants.de/p/…` |
| `lock_bit_after_encoding` | `yes` | `yes` |

**Drei Sätze, die in jeder Bestellung stehen müssen:**

1. Der NDEF-Record ist vom Typ **URI**, nicht Text. Die URL wird zeichengenau übernommen,
   einschließlich `?action=giessen`.
2. Nach dem Encoding wird das **Lock-Bit gesetzt** (Tag dauerhaft schreibgeschützt).
3. Profil- und Gießsticker eines Paars werden **physisch als Paar** auf denselben Trägerabschnitt
   gesetzt (`pair_id`), sonst ist die Konfektionierung im Haus nicht handhabbar.

### 3.2 Stichprobenprotokoll, das du verlangst

Kein Hersteller prüft 100 %. Verlangt wird:

- **Elektronische Vollprüfung** im Encoder (Read-after-Write) — Standard bei jedem seriösen Anbieter,
  kostet nichts extra, muss aber schriftlich zugesagt sein.
- **Manuelle Stichprobe 1 %, mindestens 20 Stück**, dokumentiert mit `position`, gelesener URL und
  Bestätigung, dass das Lock-Bit gesetzt ist. Als CSV oder Foto-Protokoll vor Versand.
- **Fehlerschwelle:** mehr als 0,5 % nicht lesbare Tags in der Stichprobe → Charge wird nicht
  versandt, Nacharbeit auf Herstellerkosten. Das gehört in die Bestellung, nicht in die Diskussion
  danach.

### 3.3 Deine eigene Wareneingangsprüfung

Bei Anlieferung: **30 zufällig gezogene Sticker** über die Charge verteilt, jeder einzeln getappt,
gelesene URL gegen die Master-CSV geprüft, Lock-Bit-Status kontrolliert. Zusätzlich die
physikalischen Tests aus `docs/print-specs-nfc-stickers.md` §8 (Wasser 24 h, UV 7 Tage, Klebkraft auf
Terracotta / glasierter Keramik / Kunststoff). Erst danach FBA-Anlieferung.

### 3.4 Anfragetext an die Hersteller

Getsmart (Velia Gao) ist der warme Kontakt, SPV Field hat eine v2-Anfrage liegen. Zwei bis drei
weitere über Alibaba (Verified Supplier, ≥ 5 Jahre, Trade Assurance) parallel anfragen — nicht aus
Misstrauen, sondern weil ein einziges Angebot kein Preis ist, sondern eine Behauptung.

> **Betreff:** Planum: NFC sticker order, two die-cut shapes, encoding and lock
>
> Dear sales team,
>
> we are preparing a production order for NFC plant-care stickers and would like to request a
> quotation.
>
> **Product:** PET sticker, ≥ 125 µm, waterproof and UV-resistant, soft-touch matte lamination plus
> scratch-resistant varnish, flexible for curved surfaces. Chip: NTAG213. No hot stamping; metallic
> accents are simulated in full-colour print.
>
> **Two die-cut shapes:**
> · circle, Ø 40 mm (artwork 46 × 46 mm incl. 3 mm bleed)
> · water-drop, 32 × 40 mm (artwork 38 × 46 mm incl. 3 mm bleed); we may enlarge it to 40 × 50 mm
>   after our read-range test
>
> **Antenna and read range:** genuine NXP NTAG213 inlays only. Please use the largest antenna that
> fits each die-cut and state the antenna size for each shape. We need a reliable read distance of at
> least 25 mm with current iPhone and Samsung phones through a phone case. Please also quote the
> circle as an on-metal version with a ferrite layer.
>
> **Artwork:** PDF/X-1a, CMYK, ISO Coated v2 (FOGRA39), CutContour as a genuine spot colour set to
> overprint. Please confirm preflight on receipt.
>
> **Encoding:** one NDEF **URI** record per sticker, taken verbatim from the CSV we supply, followed
> by setting the **lock bit**. Both stickers of a pair carry the same UUID and must be placed
> adjacently on the liner (column `pair_id`).
>
> **Please quote:**
> 1. unit price at 1,000 / 5,000 / 50,000 pieces, per shape
> 2. one-off die-cutting tool cost for the water-drop shape, itemised separately
> 3. surcharge for individual NFC encoding from CSV and for setting the lock bit
> 4. sample lead time and mass production lead time
> 5. confirmation of read-after-write verification on 100 % of units and a manual sampling report
>    (1 %, min. 20 pieces) before shipment
>
> **Documents required with the shipment:** RoHS declaration of conformity and test report for the
> inlay, REACH/SVHC declaration for film and adhesive.
>
> We would like to start with 15 to 30 samples covering both shapes, followed by a pilot run of
> 1,000 to 1,300 pieces.
>
> Kind regards,
> Felix Bredl · Felix Ventures

### 3.5 Was **nicht** an den Hersteller geht

Die Master-CSV mit dem internen Bezug (Batch-ID, Zeitstempel, Zuordnung zu `qr_packages`) bleibt bei
dir. Der Hersteller erhält ausschließlich die Encoding-Spalten. Er braucht keine Ahnung davon, wie
die UUIDs in deine Datenbank gehören — und je weniger er hat, desto geringer ist die Angriffsfläche,
wenn seine Systeme kompromittiert werden.

---

## 4. Kosten und Zeit

| Schritt | Kosten | Dauer |
|---|---|---|
| Testcharge (Tags + App) | 15–23 € | 1 Nachmittag |
| Blocker 1–3 in App/Vercel schließen | 0 € | 1–2 Abende |
| Samples 15–30 Stück, beide Formen | 60–150 € inkl. Versand | 10–18 Tage |
| Stanzwerkzeug Tropfenform (einmalig) | 60–150 € | im Sample-Lauf |
| Pilot 1.300 Stück | 350–600 € | 12–20 Tage |
| **Bis zur verkaufsfähigen Pilotcharge** | **ca. 500–900 €** | **6–9 Wochen** |

Die Spanne ist ehrlich breit, weil kein Angebot vorliegt. Sobald zwei Angebote da sind, wird sie eng.

---

## 5. Risiken, unaufgefordert

1. **Das Lock-Bit ist irreversibel.** Domain, Route und Rewrite müssen vor der Pilotbestellung
   produktiv stehen — nicht „geplant", sondern von einem fremden Telefon aus getappt.
2. **UUID-Verlust ist Totalverlust.** Master-CSV im Repo *und* verschlüsselt im Passwortmanager.
3. **Die Stanzform der Tropfenkontur ist ein einmaliger Werkzeugkosten-Posten.** Wechselst du nach
   dem Werkzeugbau das Design der Gießsticker in der Kontur, zahlst du erneut. Die Kontur ist in
   Runde E buchstabengetreu aus D übernommen — genau deshalb.
4. **Amazon prüft EPR-Nummern beim Listing.** LUCID läuft über Felix Ventures, die
   Verpackungsmengen des neuen Produkts müssen aber nachlizenziert werden.
5. **WEEE/ElektroG bleibt Graubereich.** Kurze schriftliche Anfrage an die stiftung ear stellen und
   die Antwort ablegen; ein Aktenvermerk schützt besser als eine Rechtsmeinung im Kopf.

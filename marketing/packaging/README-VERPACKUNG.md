# Planum Basis — Verpackung: vier Formate im Vergleich

**Stand:** 2026-09-05 · **Produkt:** NFC-Sticker-Set, 10 Trägerkarten mit je 2 Stickern
(Profil Ø 40 mm + Gießen 32 × 40 mm) · **Kanal:** Amazon FBA Deutschland, VK 24,99–29,99 €

Dieses Paket schließt den offenen Punkt „Verpackungsdesign für Endkundenversand (separate Spec)"
aus `docs/print-specs-nfc-stickers.md` §10.

```
marketing/packaging/
├── dielines/    4 Stanzkonturen, maßstabsgetreu (10 SVG-Einheiten = 1 mm)
├── artwork/     4 Drucklayouts, lagerichtig auf der jeweiligen Stanzkontur
├── showcase-verpackung.html   alle vier Formate nebeneinander (SVGs inline)
└── README-VERPACKUNG.md       diese Datei
```

---

## 1. Entscheidung: „10 Pflanzen." — nicht „20 Sticker"

Das ist Punkt 5 der offenen Entscheidungen im `docs/produktionsfahrplan-2026-07.md`.
**Entschieden: Die Schauseite kommuniziert die Pflanzenzahl, die Stückzahl steht direkt darunter.**

Auf allen vier Formaten identisch:

> **10 Pflanzen.**
> 20 NFC-Sticker – zwei für jede Pflanze: Profil und Gießen.

Begründung:

1. **„20 Sticker" ist eine Falschaussage über den Nutzen.** Das Zwei-Sticker-System bedeutet, dass
   20 Sticker genau 10 Pflanzen abdecken. Wer „20 Sticker" liest und 20 Pflanzen erwartet, schreibt
   die Ein-Stern-Rezension „nur die Hälfte drin". Das ist der teuerste vermeidbare Fehler im Listing.
2. **Der Käufer denkt in Pflanzen, nicht in Etiketten.** Die Kaufentscheidung lautet „reicht das für
   meine Wohnung?" — darauf antwortet „10 Pflanzen" direkt, „20 Sticker" erst nach einer Rechenaufgabe.
3. **Die Erweiterung ist bereits in Pflanzen gedacht.** Das Entitlement-Modell verkauft
   „9,99 € / 10 Slots" (`docs/entitlements-stufenmodell.md`) — Verpackung, Listing und App sprechen
   damit dieselbe Einheit.
4. **Die Stückzahl bleibt trotzdem vollständig sichtbar** (Unterzeile plus Inhaltsangabe auf der
   Rückseite: „Inhalt: 10 Trägerkarten mit je 2 Stickern (20 Sticker gesamt)"). Es wird nichts
   verschwiegen, es wird nur richtig gewichtet.

**Konsequenz für das Amazon-Listing:** Titel als
„Planum NFC-Pflanzenmarker — Set für 10 Pflanzen (20 Sticker)". Die Klammer fängt die Suchanfrage
„20 Sticker" ab, ohne die Erwartung zu verfälschen.

---

## 2. Formatvergleich

| | **A — Faltschachtel** | **B — Hangtag mit Fenster** | **C — Flachmailer** | **D — Premium-Box** |
|---|---|---|---|---|
| **Endmaß** | 110 × 75 × 20 mm | 112 × 185 mm (gefalzt) | 160 × 230 × 8 mm | 126 × 92 × 29 mm |
| **Stanzblatt** | 272 × 137 mm | 224 × 185 mm | 192 × 508 mm | 316 × 94 + 170 × 140 mm |
| **Bauart** | Reverse Tuck End, 1 Werkzeug | Falzkarte, Fenster, Europalochung | Umschlag mit Rückenfalz + Perforation | Schuber + Schublade, 2 Werkzeuge |
| **Material** | Chromokarton GC1/GC2 350 g/m² | Karton 300–350 g/m² (+ PET 0,2 mm) | Vollpappe 400 g/m² / E-Welle | Karton 350 g/m² kaschiert |
| **Stück bei 1.000** | **0,52–0,68 €** | **0,34–0,46 €** (+0,06 € Fensterfolie) | **0,58–0,78 €** | **1,60–2,60 €** |
| **Stück bei 5.000** | **0,28–0,36 €** | **0,17–0,24 €** | **0,32–0,44 €** | **0,95–1,50 €** |
| **Werkzeug einmalig** | 250–400 € | 200–350 € | 300–450 € | 500–800 € (2 Formen) |
| **Anteil am VK (5.000)** | ~1,3 % | ~0,8 % | ~1,5 % | ~5 % |
| **FBA ohne Polybag** | ja | **nein** (offene Kanten → Beutel + Warnhinweis) | ja | ja |
| **Auspack-Moment** | okay | keiner | schwach | stark |
| **Konfektionierung** | Karten einlegen, Deckel stecken | Karten einlegen **und 3-seitig kleben** | Karten einlegen, Streifen abziehen | Karten in Schublade, Schuber aufziehen |

Preisspannen sind Erfahrungswerte für deutsche/EU-Faltschachtelhersteller inkl. 4/0-Druck und
anteiligem Werkzeug; asiatische Fertigung liegt bei 1.000 Stück etwa 30–40 % darunter, dafür mit
4–6 Wochen Vorlauf. **Nicht verifiziert — vor der Bestellung mit realen Angeboten ersetzen.**

### Vorteile / Nachteile im Klartext

**A — Faltschachtel**
- **+** Einziges Format, das gleichzeitig günstig, FBA-sicher, ein-Werkzeug und markenkonform ist.
- **+** Fester Quader: stapelbar, FNSKU-Fläche frei, kein Zusatzschutz nötig.
- **+** Fünf bedruckbare Außenflächen — Pflichtangaben passen ohne Gedränge (GPSR auf die eine
  Schmalseite, Material + WEEE-Reserve auf die andere).
- **−** Der Kunde sieht das Produkt nicht.
- **−** 110 × 75 mm Schauseite ist im Regal klein (auf Amazon irrelevant).

**B — Hangtag mit Sichtfenster**
- **+** Größte Schauseite, Produkt sichtbar, Europalochung für Gartencenter/Baumarkt.
- **+** Billigstes Material.
- **−** **Widerspricht der Gestaltungslinie am stärksten** — genau die Blister-Anmutung, von der wir
  uns absetzen wollen.
- **−** FBA-Problem: offene Kartonkanten werden regelmäßig in eine Polybag mit Erstickungswarnung
  gezwungen. Zusatzkosten und Zusatzhandgriff.
- **−** Teuerste Konfektionierung: dreiseitiges Verkleben ist ohne Maschine Handarbeit.
- **−** Fensterfolie ist ein weiteres Material im VerpackG-Nachweis.

**C — Flachmailer**
- **+** Bleibt mit 160 × 230 × 8 mm unter der Großbrief-Grenze (353 × 250 × 20 mm) → deutlich
  günstigeres Porto beim Direktversand über die eigene Seite.
- **+** Schnellste Konfektionierung, größte Bildfläche für Listing-Fotos.
- **−** Kein Auspack-Moment. Bei 24,99 € fühlt sich das dünn an.
- **−** Steht nicht im Regal, wirkt wie Werbepost.
- **−** Größtes Stanzblatt (192 × 508 mm) → höchster Materialeinsatz von allen Papierformaten.

**D — Premium-Box (Schuber + Schublade)**
- **+** Stärkster Auspack-Moment, klare Geschenk-Eignung (Weihnachten, Einzug, Muttertag).
- **+** Stabilster Quader, beste FBA-Eignung, größte feste Schauseite (126 × 92 mm).
- **+** Schublade nimmt 2 × 5 Trägerkarten flach nebeneinander auf — sauberste Innenordnung.
- **−** 3–5× teurer als A; bei 24,99 € gehen ~5 % des VK für Karton drauf.
- **−** Zwei Werkzeuge, zwei Klebeprozesse, längere Sample-Runde → verschiebt KW 33–36.

---

## 3. Empfehlung

**Start mit Format A (Faltschachtel 110 × 75 × 20 mm).**

Es ist das einzige Format ohne echten Nachteil im geplanten Kanal: FBA-sicher ohne Polybag, ein
Werkzeug, ~0,30 € bei 5.000 Stück (≈ 1,3 % des Verkaufspreises), fünf bedruckbare Flächen für den
Pflichtangaben-Satz, und ruhig genug, um neben den bunten Wettbewerbern erwachsen zu wirken.
Format B wäre billiger, kauft diesen Vorsprung aber mit genau der Anmutung, die die Positionierung
aufgibt — und mit einem FBA-Sonderfall.

**Ausbaustufe: Format D zum Weihnachtsgeschäft.** Identisches Innenleben, anderer Außenkarton,
zweiter ASIN als „Geschenkedition" mit +8–10 € Aufpreis. Das trägt die 1,00–1,50 € Mehrkosten
mühelos und braucht keine Änderung an Stickern, Karten oder App.

**Format C als Zweitverpackung für den Direktversand** über planumplants.de, sobald der eigene Shop
läuft — dort schlägt das Großbrief-Porto den Kartonpreis um ein Vielfaches.

**Format B nur, wenn stationärer Handel tatsächlich kommt.** Dann als eigene Handels-SKU, nicht als
Ersatz für A.

---

## 4. Pflichtangaben — was auf jedem Format steht

Identischer Satz auf allen vier Formaten (Format A verteilt ihn auf Rückseite + beide Schmalseiten,
B/C auf das Rückpanel, D auf die Schuber-Unterseite):

| Angabe | Umsetzung |
|---|---|
| **GPSR, VO (EU) 2023/988** | „Verantwortlicher Wirtschaftsakteur (EU) 2023/988" · Felix Ventures, Inhaber Felix Bredl · `[STRASSE UND HAUSNUMMER EINTRAGEN]` · `[PLZ UND ORT EINTRAGEN], Deutschland` · `[KONTAKT-E-MAIL EINTRAGEN]` · `Hersteller: [HERSTELLERNAME UND ANSCHRIFT EINTRAGEN], China` |
| **Produktidentifikation** | `Modell PLANUM-NFC-20 · Charge [JJJJ-MM-NNN]` |
| **Material** | „Etiketten aus PET-Folie · Transponder NTAG213 (passiv, batterielos, kein eigener Funksender)" |
| **Kompatibilität** | „NFC-fähiges Smartphone (iPhone ab 7 / iOS 14, Android mit NFC) und die kostenlose Planum-App bzw. Web-App. **Ohne App keine Funktion.**" |
| **Verpackung** | „Karton – Altpapier (PAP 21)" |
| **Sicherheit** | „Kein Spielzeug. Kleinteile – nicht für Kinder unter 3 Jahren geeignet." |
| **Aktivierungscode** | Weißes Feld mit Rahmen, `PLNM – XXXX – XXXX`, Monospace — vom Konfektionierer bedruckt oder als Aufkleber |
| **Onboarding-QR** | 20 mm (A, D) bzw. 20–26 mm (B, C) Modulfläche + 3 mm Ruhezone, rein weißer Grund, Beschriftung „Onboarding starten / www.planumplants.de" |
| **EAN-13 / FNSKU** | Weißes Platzhalterfeld, mind. 32 × 17 mm |

### Kein CE-Zeichen — mit Absicht

Passive NFC-Tags ohne eigene Sendefunktion sind keine Funkanlagen im Sinne der RED 2014/53/EU
(vgl. `docs/produktionsfahrplan-2026-07.md` §2). Es gibt keine andere Richtlinie, die für dieses
Produkt eine CE-Kennzeichnung auslöst — RoHS und REACH sind Lieferantennachweise ohne
Kennzeichnungspflicht auf der Verpackung. Ein „vorsichtshalber" aufgedrucktes CE-Zeichen wäre eine
unzulässige Kennzeichnung. In jeder Artwork-Datei steht dazu ein XML-Kommentar direkt hinter dem
`<desc>`-Block.

**Achtung für das Pro-Produkt:** Sensor + Hub funken aktiv. Dort wird CE/RED voll fällig — die
Verpackungsspezifikation dafür ist eine eigene Datei, nicht eine Variante von dieser.

### WEEE-Fläche: reserviert, aber nicht bedruckt

Die Einstufung passiver RFID-Sticker als Elektro(alt)gerät nach ElektroG ist ungeklärt
(Produktionsfahrplan §2: „Klären" — Anfrage an stiftung ear steht aus). Deshalb:

- Das durchgestrichene Mülltonnen-Symbol **ist in jedem Artwork gezeichnet**, liegt aber in
  `<g id="optional-weee" display="none">`.
- An derselben Stelle steht ein **sichtbarer, gestrichelter Proof-Rahmen** („FLÄCHE FREIHALTEN /
  WEEE", Klasse `proof-hinweis`). Er hält die Fläche im Layout frei, damit ein späteres Nachrüsten
  keine Neusetzung auslöst.
- **Aktivierung nach Bescheid:** `display="none"` → `display="inline"` setzen **und** alle Elemente
  der Klasse `proof-hinweis` löschen. Sonst wandern die Proof-Rahmen mit in den Druck.
- **Vor der Druckfreigabe muss der ear-Bescheid vorliegen.** Ist er positiv, kommt zusätzlich die
  WEEE-Registrierungsnummer auf die Verpackung und in das Amazon-EPR-Dashboard; ist er negativ,
  bleibt die Fläche leer und die Proof-Rahmen werden ersatzlos gelöscht.

---

## 5. Wichtige Änderung am Innenleben: Trägerkarten statt Trägerbogen

`docs/print-specs-nfc-stickers.md` und das Lieferpaket Runde D gehen implizit von einem
Trägerbogen aus. Das geht in keinem der kompakten Formate auf:

- Ein Sticker-Paar (Profil Ø 40 mm + Gießen 32 × 40 mm + QR-Code auf dem Träger) braucht rund
  **95 × 45 mm** Trägerfläche.
- Zehn Paare auf einem Bogen ergeben mindestens **~224 × 224 mm** — das müsste für Format A dreifach
  gefaltet werden und wäre in Format D gar nicht unterzubringen.

**Empfehlung: 10 einzelne Trägerkarten à 95 × 45 mm, eine Karte pro Pflanze.**

- Format A: ein Stapel von 10 Karten (95 × 45 mm in 110 × 75 mm Innenmaß) — passt flach.
- Format D: 2 × 5 Karten nebeneinander im Schubladenboden (2 × 45 = 90 mm bei 120 × 90 mm).
- Format B: Stapel hinter dem Sichtfenster (92 × 62 mm zeigt die oberste Karte).
- Format C: Stapel flach im Umschlag.

Das ist auch die bessere Nutzerführung: eine Karte = eine Pflanze = ein Gang zum Topf, statt vom
Bogen abzupulen und die Zuordnung zu verlieren. **Diese Änderung muss zurück in
`docs/print-specs-nfc-stickers.md` und in die Herstelleranfrage** (Trägerkarten statt Bogen,
QR-Code pro Karte, Stanzung der Karten als dritte Position im Angebot).

---

## 6. Technische Konventionen der Dateien

- **Maßstab 1:1.** `width`/`height` in Millimetern, `viewBox` in Einheiten,
  **10 SVG-Einheiten = 1 mm** — identisch zu `docs/sticker-variants-d/svg/`.
- **Farbcodierung** (in Gruppen getrennt, für die Druckabgabe in Spot-Colors bzw. technische Ebenen
  zu überführen):

  | Farbe | Bedeutung | Gruppe |
  |---|---|---|
  | Magenta `#FF00FF`, durchgezogen | Stanzkontur → Volltonfarbe **CutContour**, überdruckend | `#stanzkontur` / `#stanzkontur-referenz` |
  | Blau `#0080FF`, gestrichelt | Falz-/Rilllinie | `#falzlinien` |
  | Türkis `#00A0A0`, gepunktet | Perforation (nur Format C) | `#perforation` |
  | Erdbraun, gestrichelt | Proof-Hinweis, **vor Druckabgabe löschen** | `.proof-hinweis` |
  | Erdbraun 16 % Fläche | Klebefläche (Hinweis für den Hersteller) | `#klebeflaechen` |

- **Farbwelt Artwork:** Papier cream-100 `#FDF8ED`, Grundfarbe moss-700 `#2E512E`,
  Lesetext sage-900 `#353C2E`, Sekundärtext sage-500 `#7A8963`, Haarlinien sage-200 `#D2D8C6`.
  **Eine Akzentfarbe:** earth-500 `#B07F45` — ausschließlich für Linien, Ziffern und Rahmen.
- **Typografie:** Lora (Serif, Marke/Headlines) + Lato (Sans, Fließtext), entsprechend
  `marketing/brand-assets/`. Für die Druckabgabe in Pfade wandeln.
- **Vor der Druckdatenabgabe noch zu tun:** 3 mm Beschnitt anlegen, CMYK/FOGRA39 konvertieren,
  Schriften outlinen, CutContour als echte Volltonfarbe mit Überdrucken definieren,
  `.proof-hinweis` löschen.

### Abweichung von der Ausschreibung

Format B war mit 100 × 180 mm skizziert. Eine Trägerkarte ist 95 mm breit; zusammen mit dem
12 mm Klebestreifen und 2 mm Rand ergibt das 109 mm. **Format B ist deshalb auf 112 × 185 mm
gewachsen.** Die anderen drei Formate liegen auf den vorgeschlagenen Maßen (A 110 × 75 × 20,
C 160 × 230 × 8, D 126 × 92 × 29 statt 120 × 90 × 25 — Endmaß außen inkl. Schuberwandstärke).

> **Aufräumen:** In `dielines/` liegt noch die überholte Zwischenfassung
> `planum-verpackung-b-hangtag-105x185-dieline.svg`. Sie ist durch
> `planum-verpackung-b-hangtag-112x185-dieline.svg` ersetzt und kann gelöscht werden.
> Ebenso der Ordner `.proof/` — reine PNG-Kontrollrenderings aus der Prüfung.

---

## 7. Was geprüft wurde

Programmatisch (Python, `xml.dom.minidom` + Geometrieprüfung):

- Alle 8 SVG wohlgeformt; `width`/`height` in mm; Verhältnis viewBox/mm exakt 10,0.
- Gruppen `stanzkontur` und `falzlinien` in jeder Datei vorhanden, Magenta- und Blau-Werte gezählt.
- **A:** Umfang 2 × (110 + 20) = 260 mm, Stanzblatt 272 × 137 mm; Einstecklasche 19 mm ≈ Tiefe
  20 mm; Staubklappen 17 mm < H/2 = 37,5 mm → Schachtel schließt.
- **B:** Stanzblatt 224 × 185 mm; Fenster 92 × 62 mm liegt im Panel; Karte 95 + Klebestreifen 12
  + Rand 2 = 109 ≤ 112 mm.
- **C:** Stanzblatt 192 × 508 mm; Seitenwand 8 mm = Rückenfalz 8 mm → bündig; 160 × 230 × 8 mm
  unter der Großbrief-Grenze.
- **D:** Schuberumfang 2 × (124 + 28) = 304 mm, Stanzblatt 316 × 94 mm; Schublade 170 × 140 mm mit
  Boden 120 × 90 mm; Spiel Schuber/Schublade 4 mm in der Breite, 3 mm in der Höhe.

Visuell (cairosvg → PNG bei 14–22 px/mm, jede Fläche einzeln angesehen): Deckflächen, Rückseiten,
beide Schmalseiten von A, Vorder-/Rückpanel von B und C, Schuber-Deck- und -Bodenfläche sowie
Schubladenboden von D. Korrigiert wurden dabei u. a. eine überlaufende Kickerzeile, kollidierende
Onboarding-Schritte, ein zu breiter GPSR-Kopf und eine falsch skalierte Zierranke.

**Nicht geprüft / bewusst offen:**

- **Kein CMYK-Preflight.** Die Dateien sind RGB-SVG als Layout-Vorlage, nicht abgabefertiges
  PDF/X-1a. Die Umsetzung nach FOGRA39 inkl. Beschnitt gehört in die Reinzeichnung.
- **Schriftrendering im Proof läuft auf DejaVu**, weil Lora/Lato im Prüfcontainer fehlen. DejaVu ist
  breiter als Lato — was im Proof passt, passt in der Produktion erst recht. Die Zeilenumbrüche
  sitzen also konservativ, das endgültige Satzbild kann luftiger ausfallen.
- **Preise sind Schätzwerte**, keine Angebote.
- **WEEE-Einstufung** steht aus (siehe §4) — Druckfreigabe erst danach.
- **`showcase-verpackung.html` wurde nicht in einem Browser gerendert**, nur die enthaltenen SVGs
  einzeln. Struktur und Inline-Einbettung sind geprüft, das Seitenlayout nicht.

---

## 8. Nächste Schritte

1. Formatentscheid (Empfehlung: A) und Freigabe des Namensentscheids „10 Pflanzen.".
2. Trägerkarten-Änderung in `docs/print-specs-nfc-stickers.md` nachziehen und in die
   Herstelleranfrage aufnehmen.
3. Anschrift und Kontakt-E-Mail für den GPSR-Block liefern → Platzhalter ersetzen.
4. ear-Anfrage zur WEEE-Einstufung stellen (blockiert die Druckfreigabe).
5. LUCID-Registrierung + Lizenzierung der Verpackungsmenge für das gewählte Format.
6. EAN/GTIN beschaffen, FNSKU aus Seller Central ziehen, Barcode-Platzhalter ersetzen.
7. Reinzeichnung: CMYK/FOGRA39, 3 mm Beschnitt, Schriften in Pfade, CutContour als Volltonfarbe,
   `.proof-hinweis` löschen → PDF/X-1a an den Hersteller.

# Planum Sticker — Runde E (6 neue Gestaltungsrichtungen)

Stand: 05.09.2026 · Entscheidungsrunde vor der ersten Produktionscharge.
D1 (Messing-Botanik) und D2 (Terracotta-Relief) laufen als **unveränderte Vergleichsanker** mit.

## Dateien

| Datei | Inhalt |
|---|---|
| `generate-runde-e.mjs` | Deterministischer Generator (Node ESM, keine Dependencies). `node docs/sticker-variants-e/generate-runde-e.mjs` erzeugt alle SVGs + Showcase und prüft sie. |
| `svg/e1…e6-*-profil.svg` | Profil-Sticker, 46,0 × 46,0 mm, viewBox `0 0 460 460`, Endformat Ø 40 mm |
| `svg/e1…e6-*-giessen.svg` | Gießen-Sticker, 38,0 × 46,0 mm, viewBox `0 0 380 460`, Tropfenstanzung 32 × 40 mm |
| `showcase-runde-e.html` | Alle 12 E-Varianten + D1/D2, Originalgröße und 3×, Untergrund umschaltbar (Terracotta / Keramikweiß / Kunststoffschwarz) |

Maßstab durchgängig **10 SVG-Einheiten = 1 mm**.

## Die sechs Richtungen

### E1 — Stille Linie · *monochrom-minimal*
Ein einzelner Zweig als reine Konturlinie, ein Haarring, sonst nichts. Bewusst reduzierter als D1.
Farben: Creme `#F7F2E6`, Salbei `#5F6C4D`, Haarlinie `#95A27E`. **Markenkorridor: ja** (sage).
Regal: zurückhaltend, im Thumbnail schwach. Topf: sehr gut auf allen drei Untergründen. Druckrisiko: **gering** (2 Farben, keine Fläche, keine Verläufe).

### E2 — Herbarium 1840 · *botanische Illustration*
Gefiedertes Blatt mit Adernzeichnung, doppelte Rahmenlinie, Wordmark im unteren Bogen, Kapitälchen-Zeile `HORTUS · DOMESTICUS` im oberen Bogen. Der Gießen-Sticker trägt einen Tropfen in Kupferstich-Schraffur.
Farben: Papier `#FBF5E7`, Moos `#2E512E`, Erde `#7E5131`. **Markenkorridor: ja** (moss/earth).
Regal: stark, erzählt sofort „Botanik". Topf: sehr gut auf Weiß/Terracotta, auf Schwarz etwas plakativ. Druckrisiko: **mittel** — Schraffur bei 0,14 mm Linienstärke ist die feinste Struktur der ganzen Runde.

### E3 — Bauhaus Botanik · *geometrisch-modern*
Das Blatt entsteht aus zwei Kreissegmenten, darunter ein Halbkreis als Topf/Erde. Flächige Ruhefarben, harte Kanten, Wordmark waagerecht in Versalien. Der Gießen-Sticker ist ein flächiger Tropfen mit Wasserstandslinie.
Farben: Sand `#EDE5D3`, Salbei `#7A8963`, Erde `#B07F45`, Tinte `#3E4634`. **Markenkorridor: ja** (sage/earth 1:1 aus `tailwind.config.js`).
Regal: **die stärkste Fernwirkung**, funktioniert schon als 60-px-Thumbnail. Topf: gut auf Weiß und Schwarz, auf Terracotta konkurriert der Erdton. Druckrisiko: gering–mittel, aber Passerkanten zwischen zwei Volltönen → 0,1 mm Überfüllung einplanen.

### E4 — Steinpapier · *Materialimitat, Ton-in-Ton*
Warmes Greige mit feiner Steinsprenkelung (deterministische Textur), geprägt wirkendes Blatt und Ringe: helle Lichtkante 0,26 mm über dunkler Schattenkante.
Farben: Stein `#D9D2C2`, Schatten `#B4A992`, Licht `#F0EBDF`, Tinte `#6A6353`. Markenkorridor: nein (bewusst neutral).
Regal: schwach — genau so gewollt. Topf: **beste Integration von allen sechs**. Druckrisiko: **mittel–hoch**, der Effekt lebt von 3–5 % Tonwertunterschied; ohne Proof kippt er weg (Tonwertzuwachs).

### E5 — Wortmarke Pur · *typografie-getrieben*
Typografie trägt alles: PLANUM waagerecht, darüber ein Blatt-Signet, darunter Haarlinie und Funktionszeile (`PFLANZENPROFIL` / `GIESSEN`). Kein Kranz, keine Fläche im Randbereich — die zweite bewusst reduzierte Richtung.
Farben: Creme `#FAF4E6`, Salbei `#4B553E`, Haarlinie `#B3BDA1`. **Markenkorridor: ja** (sage-700).
Regal: gut — der Name ist auf 2 m lesbar, das baut Marke auf statt nur Deko. Topf: gut, wirkt bewusst „Label". Druckrisiko: **am geringsten von allen sechs**.

### E6 — Nachtwald · *Kontrast-Dunkel*
Tiefes Waldgrün als Vollton, darauf ein gefülltes cremefarbenes Blatt mit dunklen Adern und einem kleinen Salbei-Nebenblatt.
Farben: Waldgrün `#22302A`, Creme `#F2EADA`, Salbei `#95A27E`. Markenkorridor: angrenzend (abgedunkeltes moss).
Regal: **stärkste Wirkung** — dunkle Punkte auf hellem Packshot ziehen den Blick. Topf: exzellent auf Weiß und Schwarz, gut auf Terracotta. Druckrisiko: **höchstes** — ~280 % Farbauftrag, Abrieb/Kratzer sichtbar, helle Konturen passerkritisch. Matt-Laminat einplanen.

## Technische Konformität

- **Stanzkontur zeichengleich mit Runde D.** Profil `<circle cx="230" cy="230" r="200" …>`, Gießen der Tropfenpfad mit R=150 — beide byteweise aus `d1-messing-botanik-*.svg` übernommen und im Generator gegen die Originaldateien gegengeprüft. **Es fallen keine neuen Werkzeugkosten an.**
- **Bleed** 3 mm rundum, Motiv randabfallend, Bleed folgt der Stanzform (Kreis Ø 46 mm bzw. Tropfen 38 × 46 mm).
- **Safe Area**: keine bedeutungstragenden Elemente näher als 20 Einheiten (2 mm) an der Stanzkontur. Die dekorativen Innenringe liegen exakt auf der Safe-Area-Linie (Profil r=176–178, Tropfen R=124 mit 6 Einheiten Versatz nach unten).
- **NFC-Antennenzone** (Profil r=150–200, Tropfen äußeres Fünftel): gemessene Farbdeckung im Ring per Pixelanalyse — E1 4,5 % · E2 11,5 % · E3 4,8 % · E4 7,9 % · E5 5,2 % · E6 5,0 % (Gießen-Sticker alle 4,1–5,8 %). Es liegen dort ausschließlich Haarlinien, Konturen und Schrift, keine geschlossenen Flächen.
- **Metallik**: Runde E verzichtet komplett auf Gold-/Messing-/Kupfer-Simulation. Damit entfällt die Metallik-Diskussion über der Antenne ersatzlos.
- **Farbraum**: alle Töne sind gedeckte CMYK-Farben (kein Neon, keine Leuchtfarbe). Verläufe kommen nicht vor — E4 arbeitet mit zwei getrennten Volltönen statt mit einem Verlauf.
- **Schriften**: in der SVG-Vorschau als `<text>` (Avenir Next/Futura bzw. Georgia als Fallback-Kette). **Für die Druckabgabe sind alle Schriften in Pfade zu wandeln** — sonst substituiert die Druckerei. Ebenso: CutContour als Spot-Color `CutContour` auf Überdrucken, Export als PDF/X-1a, CMYK/FOGRA39.

## Empfehlung zur Freigabe

**Erste Wahl: E6 — Nachtwald.**
Der Sticker muss zwei Jobs erledigen, und E6 ist der einzige Entwurf, der beide schafft: er verkauft auf dem Amazon-Foto (dunkle Scheibe auf hellem Packshot ist der einzige Kontrast, der im Thumbnail überlebt) und er sieht am Topf teuer aus statt nach Preisschild. Er ist außerdem die einzige Richtung, die auf schwarzen Kunststofftöpfen funktioniert — und die Hälfte aller Zimmerpflanzen steht im schwarzen Lieferant-Topf. Preis dafür: hoher Farbauftrag. Matt-Laminat und ein Andruck sind Pflicht, sonst sieht man jeden Fingerabdruck.

**Zweite Wahl: E1 — Stille Linie.**
Als leiser Gegenpol zu E6 und als technisch sicherste Variante: zwei Farben, keine Fläche, kein Passer, kein Tonwertrisiko. Wenn beim ersten Lauf irgendetwas schiefgehen kann, geht es hier am wenigsten schief. E1 ist außerdem der Entwurf, den man auf einem geschenkten Topf stehen lassen würde, ohne dass er nach Werbung aussieht.

Damit hat die Charge ein Zugpferd (E6) und ein Rückgrat (E1) — verschieden genug, um als zwei SKUs verkauft zu werden, gleich genug, um dieselbe Marke zu sein.

**Nicht empfohlen, mit Begründung:**
- **E3 (Bauhaus)** hat die beste Fernwirkung von allen, ist aber die lauteste Richtung und am stärksten modeanfällig; als drittes SKU später jederzeit nachziehbar.
- **E2 (Herbarium)** ist gut, liegt aber inhaltlich sehr nah an D1 — die Runde gewinnt dadurch wenig neue Information.
- **E4 (Steinpapier)** ist am Topf die schönste Lösung und im Listing praktisch unsichtbar. Für einen Erstlauf, der über Amazon verkauft werden muss, ist das das falsche Risiko.
- **E5 (Wortmarke)** ist die sicherste Datei überhaupt und die beste Wahl, falls Markenaufbau vor Motiv geht — dann E5 statt E1 nehmen.

## Nächster Schritt

Zwei Richtungen freigeben → Druckdaten analog `../sticker-variants-d/druckdaten/` (PDF/X-1a, CMYK/FOGRA39, Schriften in Pfaden, CutContour-Spot) + Andruck/Proof, **bevor** die Charge läuft. Bei E6 zusätzlich Abriebtest auf laminierter Musterfolie.

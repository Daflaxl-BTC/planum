# KI-Kosten und Entscheid Plant.id vs. Claude Vision

Stand 13.12.2026 · Code-Instanz · Grundlage für den Geldplan (Lieferumfang 9, Claude-App)

## 1. Modellrouting (umgesetzt)

| Funktion | Edge Function | Modell | Einstellungen | Kontingent-Topf |
|---|---|---|---|---|
| Pflanzen-Chat | `plant-chat` | `claude-haiku-5-5` | effort `low`, Streaming, Prompt-Caching (System + Pflanzenkontext + Verlauf) | `chat` |
| Foto-Diagnose | `plant-diagnose` | `claude-sonnet-5-5` | effort `medium`, Structured Output, `fallbacks: "default"` | `diagnose` |
| Artbestimmung / Etikett / EAN | `species-scan` | `claude-haiku-5-5` Vision | effort `low`, Structured Output, EAN-Cache `ean_species` | `identify` (zählt nicht ins Produktkontingent) |
| Herkunft + Gießfaktoren | `species-scan` (Profil) | `claude-haiku-5-5` | **einmal je Art**, gecacht in `plant_species` | `identify` |
| Adaptiver Gießplan | SQL `water_interval_days()` | keins | Basis × Jahreszeit × Heizperiode × Licht | – |
| Übergabe-Briefing | `care-briefing` | `claude-haiku-5-5` | effort `low`, einmal je Vertretung | `briefing` |
| Wachstumsnotiz | `growth-note` | `claude-haiku-5-5` Vision | erstes + neuestes Foto | `growth` |
| Gesundheitscheck alt | `assess-plant` | Plant.id | bis Eval-Entscheid | `diagnose` |

Jeder Call reserviert vorher atomar ein Kontingent (`consume_ai_quota`, Advisory-Lock je Nutzer)
und schreibt danach Tokens und Kosten in Mikro-Dollar nach `ai_usage` (`finish_ai_usage`).
Fehlgeschlagene Calls geben die Reservierung frei.

## 2. Preise (Claude API, Stand Skill-Cache 03.11.2026)

| Modell | Input | Output | Cache-Read | Cache-Write (5 min) |
|---|---|---|---|---|
| Haiku 5.5 (≤ 100K Prompt) | 0,10 $/MTok | 0,50 $/MTok | 0,01 $/MTok | 0,125 $/MTok |
| Sonnet 5.5 | 2 $/MTok | 10 $/MTok | 0,10 $/MTok | 2,50 $/MTok |

Bild-Tokens ≈ Breite × Höhe / 750. Die App verkleinert Fotos auf max. 1568 px (Diagnose) bzw.
1280 px (Artbestimmung) → ca. 2.400 bzw. 1.600 Tokens je Bild. Haiku 5.5 zählt deutschen Text mit
dem neuen Tokenizer etwa 30 % höher als Haiku 4.5; in den Annahmen eingerechnet. Denkphase
(adaptive thinking) wird als Output abgerechnet; bei effort `low` klein, bei `medium` merklich.

## 3. Kosten je Aufruf (Schätzung)

| Aufruf | Annahme Tokens | Kosten |
|---|---|---|
| Chat-Nachricht (Haiku) | 1.400 Cache-Read, 700 Input, Cache-Write 1.400 auf 3 Nachrichten verteilt, 350 Output inkl. Denken | ≈ 0,0003 $ |
| Foto-Diagnose (Sonnet) | 3.400 Input (Bild + Kontext), 1.300 Output inkl. Denken | ≈ 0,020 $ |
| Artbestimmung (Haiku Vision) | 2.000 Input, 200 Output | ≈ 0,0003 $ |
| Artenprofil (Haiku, je Art einmal) | 700 Input, 850 Output | ≈ 0,0005 $ je Art, nicht je Nutzer |
| Übergabe-Briefing (Haiku) | 800 Input, 500 Output | ≈ 0,0003 $ |
| Wachstumsnotiz (Haiku Vision) | 3.500 Input, 250 Output | ≈ 0,0005 $ |
| Gießplan | SQL-Formel | 0 $ |

Die Diagnose macht über 80 % der KI-Kosten aus. Alles andere liegt im Bereich von Hundertstel Cent.

## 4. Kosten je aktivem Nutzer und Monat

| Profil | Nutzung / Monat | Kosten |
|---|---|---|
| Typisch Free | 10 Chat, 1 Diagnose, 2 Artbestimmungen | ≈ 0,025 $ |
| Free am Limit | 20 Chat, 2 Diagnosen, 3 Artbestimmungen, 1 Briefing, 1 Wachstumsnotiz | ≈ 0,05 $ |
| Typisch Base | 30 Chat, 3 Diagnosen, 3 Artbestimmungen, 1 Briefing, 2 Wachstumsnotizen | ≈ 0,07 $ |
| Base am Limit | 100 Chat, 10 Diagnosen, 5 Artbestimmungen, 2 Briefings, 4 Wachstumsnotizen | ≈ 0,24 $ |

**Ergebnis:** Der Mix aus typischen Free- und Base-Nutzern liegt bei ≈ 0,03–0,07 $ je aktivem Nutzer
und Monat und damit unter dem Ziel von 0,08–0,10 $. Ein Base-Nutzer am Limit kostet ≈ 0,24 $ im
Monat; über zwölf Monate sind das ≈ 2,90 $ gegen 29,99 € Packungspreis.

Hebel, falls die echten Werte höher liegen:
1. Diagnose-Bilder auf 1092 px (≈ 1.200 statt 2.400 Bild-Tokens, ≈ −20 % je Diagnose).
2. Diagnose-Kontingent Free von 2 auf 1.
3. Chat-Verlauf von 10 auf 6 Nachrichten kürzen.

Kontingente stehen in SQL `ai_quota_limit()` und lassen sich ohne App-Update ändern.

### Echte Werte messen (nach Go-live)

```sql
select date_trunc('month', called_at at time zone 'Europe/Berlin') as monat,
       count(distinct user_id) as aktive_nutzer,
       round(sum(cost_usd_micros) / 1e6, 2) as usd_gesamt,
       round(sum(cost_usd_micros) / 1e6 / nullif(count(distinct user_id), 0), 4) as usd_je_nutzer
from ai_usage where status = 'done'
group by 1 order by 1 desc;
```

Prompt-Caching prüfen: `cache_read_tokens` muss bei `kind = 'chat'` ab der zweiten Nachricht eines
Gesprächs > 0 sein. Wenn nicht, ändert etwas den Prompt-Anfang (Zeitstempel, Reihenfolge).

## 5. Plant.id vs. Claude Vision

| | Plant.id (Kindwise) | Claude Haiku 5.5 Vision |
|---|---|---|
| Preis Artbestimmung | 0,05 € (ab 1k Credits), 0,03 € (ab 10k), 0,02 € (ab 50k) | ≈ 0,0003 $ |
| Preis Gesundheitscheck | 1 Credit wie oben | Sonnet-Diagnose ≈ 0,02 $, liefert Maßnahmen |
| Abrechnung | Credits vorab kaufen, **verfallen nach 3 Monaten** | nach Verbrauch |
| Etikett/EAN lesen | nein | ja (gleicher Call) |
| Herkunft, Pflegeprofil | nur über eigene Details-Felder | eigenes Profil je Art, gecacht |
| Lizenz | Sublizenzierung und längere Datenhaltung laut Recherche nur im Business-Plan [AGB vor Entscheid lesen] | Anthropic Commercial Terms [für Datenschutzerklärung prüfen: Aufbewahrung, Auftragsverarbeitung] |
| Stärke | spezialisiertes Modell, große Artenbasis | Etikett + Pflanze + Kontext in einem Schritt |

Claude ist pro Artbestimmung etwa 150-mal günstiger. Offen bleibt die Treffsicherheit bei reinen
Pflanzenfotos ohne Etikett.

### Entscheidungsverfahren

`scripts/eval-plant-id.ts` vergleicht Haiku 5.5, Sonnet 5.5 und Plant.id an 30 eigenen Fotos
bekannter Arten. Das Skript nutzt denselben Prompt wie `species-scan`.

- **Claude Top-1 ≥ Plant.id − 5 Prozentpunkte** → Plant.id fliegt raus (`identify-plant` und
  `assess-plant` abschalten, Secret `KINDWISE_API_KEY` löschen, Kindwise aus der Datenschutzerklärung).
- **sonst** → Claude zuerst. Plant.id nur noch als Fallback, wenn Claude-Konfidenz < 0,6
  (`species-scan` liefert dann `needs_confirmation`).

Kosten der Eval: ≈ 1,75 € (davon 1,50 € Plant.id). Felix führt sie mit eigenen Keys aus, weil die
Fotos und Schlüssel lokal bleiben.

```bash
deno run --allow-read --allow-write=scripts/output --allow-net --allow-env scripts/eval-plant-id.ts ./eval-fotos
```

## 6. Offene Punkte

- Kontingente final mit dem Geldplan abgleichen (Claude-App, Lieferumfang 9). Vorschlag: Free 20
  Chat + 2 Diagnosen, Base 100 + 10.
- Datenschutzerklärung: Anthropic als Empfänger (Claude API, USA) ergänzen. Rechtsgrundlage und
  Drittlandtransfer prüfen [Modellwissen – in Beck-Online/juris prüfen].
- `ANTHROPIC_API_KEY` als Supabase-Secret setzen (Felix; nie im Repo, nie `VITE_`).

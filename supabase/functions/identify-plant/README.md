# identify-plant

Artbestimmung beim Anlegen einer Pflanze mit Claude Sonnet 5.5 (`_shared/plantIdentify.ts`).
Ersetzt seit 20.12.2026 Plant.id (Kindwise); Eval mit 397 Fotos aus iNaturalist, Ergebnis in Notion
„Planum Artbestimmung: Eval Claude gegen Plant.id“.

Ablauf: Foto (bis 2048 px) → Sonnet mit Botaniker-Prompt und Structured Output → je erkannter Pflanze
Abgleich mit `plant_species` (botanischer Name, Synonyme, `find_species` mit Trigramm-Ähnlichkeit ≥ 0,75).
Unbekannte Arten mit Sicherheit ≥ 0,6 werden als schlanke Katalogzeile angelegt; das Artenprofil
ergänzt `species-scan`.

Antwort: `{ kind, suggestions[], best_match_species_id, foto_tipp, label_text, ean }`, je Vorschlag
`scientific_name, probability, common_name_de, species_id, merkmale, sicherheit, position, rank`.

Kontingent: Topf `identify`, danach KI-Guthaben (3 Punkte). Secret: nur `ANTHROPIC_API_KEY`.

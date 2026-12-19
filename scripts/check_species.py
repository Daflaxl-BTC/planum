#!/usr/bin/env python3
"""Prüft den Artenkatalog (supabase/seed/artenkatalog-2026-12.csv) und erzeugt daraus die Migration.

Aufruf aus dem Repo-Wurzelverzeichnis:
  python3 scripts/check_species.py                 # nur prüfen
  python3 scripts/check_species.py --write-sql     # prüfen und Migration 22 neu schreiben

Geprüft: Pflichtfelder, Namensformat, Dubletten (auch gegen den Bestand und bekannte Synonyme),
Wertebereiche, Lichtwerte, deutsche Namen und Hinweise (keine englischen Funktionswörter),
Hinweislänge und keine Gedankenstriche.
"""
import csv, re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
CSV = ROOT / "supabase/seed/artenkatalog-2026-12.csv"
SQL = ROOT / "supabase/migrations/20261219210000_22_artenkatalog.sql"

# Bestand in Produktion am 19.12.2026 (58 Arten). Neue Einträge dürfen diese nicht doppeln.
BESTAND = """Dracaena marginata, Aloe vera, Strelitzia nicolai, Alocasia amazonica, Schefflera arboricola,
Hoya carnosa, Monstera deliciosa, Peperomia obtusifolia, Crassula ovata, Anthurium andraeanum, Ficus lyrata,
Sansevieria trifasciata, Calathea orbifolia, Pilea peperomioides, Epipremnum aureum, Philodendron hederaceum,
Spathiphyllum wallisii, Chlorophytum comosum, Zamioculcas zamiifolia, Ficus elastica, Aglaonema commutatum,
Codiaeum variegatum, Cordyline fruticosa, Pachira aquatica, Ficus microcarpa, Asparagus setaceus, Cycas revoluta,
Aspidistra elatior, Cissus rhombifolia, Polyscias fruticosa, Senecio rowleyanus, Phalaenopsis amabilis,
Echeveria elegans, Haworthia fasciata, Ficus benjamina, Yucca elephantipes, Beaucarnea recurvata,
Howea forsteriana, Chamaedorea elegans, Nephrolepis exaltata, Adiantum raddianum, Maranta leuconeura,
Tradescantia zebrina, Begonia maculata, Coffea arabica, Citrus limon, Saintpaulia ionantha,
Kalanchoe blossfeldiana, Schlumbergera truncata, Dieffenbachia seguine, Cannabis sativa, Rheum rhabarbarum,
Paeonia lactiflora, Salvia rosmarinus, Ocimum basilicum, Solanum lycopersicum, Dahlia pinnata, Dracaena fragrans"""
BESTAND = {n.strip() for n in BESTAND.replace("\n", " ").split(",")}

# Deutsche Namen im Bestand: neue Arten brauchen einen eigenen Namen.
BESTAND_DE = """Drachenbaum, Echte Aloe, Baumstrelitzie, Pfeilblatt, Strahlenaralie, Wachsblume, Fensterblatt,
Zwergpfeffer, Geldbaum, Flamingoblume, Geigenfeige, Bogenhanf, Korbmarante, Ufopflanze, Efeutute,
Herzblatt-Philodendron, Einblatt, Grünlilie, Glücksfeder, Gummibaum, Kolbenfaden, Kroton, Keulenlilie,
Glückskastanie, Chinesische Feige, Zierspargel, Palmfarn, Schusterpalme, Klimmlilie, Federpolyscias,
Erbsenpflanze, Schmetterlingsorchidee, Mexikanische Felsenrose, Zebrahaworthie, Birkenfeige, Yucca-Palme,
Elefantenfuß, Kentia-Palme, Bergpalme, Schwertfarn, Frauenhaarfarn, Pfeilwurz, Zebrakraut, Forellenbegonie,
Kaffeestrauch, Zitronenbaum, Usambaraveilchen, Flammendes Käthchen, Weihnachtskaktus, Dieffenbachie, Hanf,
Krauser Rhabarber, Milchweiße Pfingstrose, Rosmarin, Basilikum, Tomate, Großfiedrige Dahlie, Duft-Drachenbaum"""
BESTAND_DE = {n.strip().lower() for n in BESTAND_DE.replace("\n", " ").split(",")}

# Synonyme zum Bestand: dürfen nicht als neue Art erscheinen.
SYNONYME = {
    "Dracaena trifasciata": "Sansevieria trifasciata",
    "Rosmarinus officinalis": "Salvia rosmarinus",
    "Goeppertia orbifolia": "Calathea orbifolia",
    "Curio rowleyanus": "Senecio rowleyanus",
    "Philodendron scandens": "Philodendron hederaceum",
    "Yucca gigantea": "Yucca elephantipes",
    "Haworthiopsis fasciata": "Haworthia fasciata",
    "Heptapleurum arboricola": "Schefflera arboricola",
    "Dracaena reflexa": "Dracaena marginata",
    "Begonia argenteoguttata": "Begonia maculata",
    "Spathiphyllum floribundum": "Spathiphyllum wallisii",
    "Lycopersicon esculentum": "Solanum lycopersicum",
    "Beaucarnea stricta": "Beaucarnea recurvata",
}

LICHT = {"low", "medium", "bright", "direct"}
EN_WOERTER = re.compile(r"\b(the|of|and|plant|tree|with|for|from|is|are|water|light|soil|leaves|keep)\b", re.I)
NAME = re.compile(r"^[A-Z][a-z]+ (× )?[a-z]+(-[a-z]+)?$")
STRICH = re.compile(r"[\u2012\u2013\u2014\u2015]| - ")

FELDER = ["gruppe", "scientific_name", "common_name_de", "common_name_en", "water_interval_days",
          "fertilize_interval_days", "repot_interval_months", "light_requirement", "care_notes", "emoji"]


def lesen():
    with CSV.open(encoding="utf-8", newline="") as f:
        r = csv.DictReader(f)
        if r.fieldnames != FELDER:
            sys.exit(f"Spalten stimmen nicht: {r.fieldnames}")
        return list(r)


def pruefen(zeilen):
    fehler, sci, de = [], {}, {}
    for i, z in enumerate(zeilen, start=2):
        n, d, h = z["scientific_name"], z["common_name_de"], z["care_notes"]
        ort = f"Zeile {i} ({n})"
        if not NAME.match(n): fehler.append(f"{ort}: Namensformat")
        if n in BESTAND: fehler.append(f"{ort}: schon im Bestand")
        if n in SYNONYME: fehler.append(f"{ort}: Synonym zu {SYNONYME[n]} im Bestand")
        if n in sci: fehler.append(f"{ort}: doppelt (Zeile {sci[n]})")
        sci[n] = i
        if not d or EN_WOERTER.search(d): fehler.append(f"{ort}: deutscher Name fehlt oder wirkt englisch: {d!r}")
        if d.lower() in de: fehler.append(f"{ort}: deutscher Name doppelt (Zeile {de[d.lower()]})")
        if d.lower() in BESTAND_DE: fehler.append(f"{ort}: deutscher Name schon im Bestand: {d!r}")
        de[d.lower()] = i
        if not z["common_name_en"]: fehler.append(f"{ort}: englischer Name fehlt")
        for feld, lo, hi in (("water_interval_days", 1, 30), ("fertilize_interval_days", 7, 180), ("repot_interval_months", 6, 60)):
            try:
                v = int(z[feld])
                if not lo <= v <= hi: fehler.append(f"{ort}: {feld}={v} außerhalb {lo}..{hi}")
            except ValueError:
                fehler.append(f"{ort}: {feld} keine Zahl")
        if z["light_requirement"] not in LICHT: fehler.append(f"{ort}: Lichtwert {z['light_requirement']!r}")
        if len(h) > 90: fehler.append(f"{ort}: Hinweis zu lang ({len(h)})")
        if STRICH.search(h) or STRICH.search(d): fehler.append(f"{ort}: Gedankenstrich")
        if EN_WOERTER.search(h): fehler.append(f"{ort}: Hinweis wirkt englisch")
        if not h.endswith("."): fehler.append(f"{ort}: Hinweis endet nicht mit Punkt")
        if not z["emoji"]: fehler.append(f"{ort}: Emoji fehlt")
        if not z["gruppe"]: fehler.append(f"{ort}: Gruppe fehlt")
    return fehler


def sql_wert(s):
    return "'" + s.replace("'", "''") + "'"


def schreibe_sql(zeilen):
    werte = ",\n".join(
        f"  ({sql_wert(z['scientific_name'])}, {sql_wert(z['common_name_de'])}, {sql_wert(z['common_name_en'])}, "
        f"{int(z['water_interval_days'])}, {int(z['fertilize_interval_days'])}, {int(z['repot_interval_months'])}, "
        f"{sql_wert(z['light_requirement'])}, {sql_wert(z['care_notes'])}, {sql_wert(z['emoji'])})"
        for z in zeilen)
    SQL.write_text(f"""-- Migration 22: Artenkatalog um {len(zeilen)} Arten erweitern (Stand 2026-12-19).
--
-- Quelle und Prüfung: supabase/seed/artenkatalog-2026-12.csv, scripts/check_species.py.
-- Schwerpunkte: Zimmerpflanzen, Sukkulenten und Kakteen, Orchideen, Balkon und Kübel, Kräuter,
-- Obst und Gemüse im Topf. Alle Namen und Hinweise auf Deutsch.
-- Idempotent: vorhandene Arten bleiben unverändert (on conflict do nothing). Das Artenprofil
-- (Herkunft, Klima, Pflegefaktoren) erzeugt die App bei Bedarf per KI.
-- Diese Datei wird von scripts/check_species.py --write-sql erzeugt; nicht von Hand ändern.

insert into public.plant_species
  (scientific_name, common_name_de, common_name_en, water_interval_days, fertilize_interval_days,
   repot_interval_months, light_requirement, care_notes, emoji)
values
{werte}
on conflict (scientific_name) do nothing;
""", encoding="utf-8")


def main():
    zeilen = lesen()
    fehler = pruefen(zeilen)
    gruppen = {}
    for z in zeilen:
        gruppen[z["gruppe"]] = gruppen.get(z["gruppe"], 0) + 1
    print(f"{len(zeilen)} neue Arten, Bestand {len(BESTAND)}, zusammen {len(zeilen) + len(BESTAND)}")
    for g, n in sorted(gruppen.items(), key=lambda x: -x[1]):
        print(f"  {g}: {n}")
    if fehler:
        print(f"{len(fehler)} Fehler:")
        for f in fehler: print("  " + f)
        sys.exit(1)
    print("Prüfung bestanden")
    if "--write-sql" in sys.argv:
        schreibe_sql(zeilen)
        print(f"geschrieben: {SQL.relative_to(ROOT)}")


if __name__ == "__main__":
    main()

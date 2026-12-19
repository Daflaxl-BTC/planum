-- Migration 21: Englische Pflegesätze aus „Gut zu wissen“ entfernen.
--
-- identify-plant hängte an die deutsche Beschreibung die Plant.id-Felder best_watering,
-- best_light_condition und best_soil_type an. Diese liefert Plant.id nur auf Englisch
-- (Befund 19.12.2026, sechs Arten). Die deutschen Pflegehinweise stehen im Artenprofil.
-- Entfernt wird nur der angehängte Teil ab „Gießen: “, „Licht: “ oder „Substrat: “.

update public.plant_species
   set care_notes = case
         when care_notes ~ '^(Gießen|Licht|Substrat): ' then null
         else nullif(btrim(regexp_replace(care_notes, E'\n\n(Gießen|Licht|Substrat): .*$', '')), '')
       end
 where care_notes ~ E'(^|\n\n)(Gießen|Licht|Substrat): ';

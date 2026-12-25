-- 28: Eigener Pflegerhythmus wirkt sofort und genau so, wie man ihn einstellt
--
-- * Gießen: Ein selbst gesetzter Rhythmus (plants.water_interval_days) gilt fest. "Ich gieße alle
--   4 Tage" bedeutet alle 4 Tage, ohne Faktor für Jahreszeit, Heizperiode und Licht. Ohne eigenen
--   Wert (null) bleibt der Gießplan adaptiv wie bisher (Migration 15).
-- * Düngen (Tage) und Umtopfen (Monate) lassen sich ebenso je Pflanze festlegen; null = nach Art.
-- * Ändern sich Rhythmus, Licht oder Art, rechnet ein Trigger die betroffenen Fälligkeiten sofort neu:
--   ab der letzten Pflege, beim Gießen ohne bisherigen Eintrag ab dem Anlegen der Pflanze.
-- * Grenzen: Gießen 1 bis 90 Tage, Düngen 1 bis 365 Tage, Umtopfen 1 bis 120 Monate.

begin;

-- ------------------------------------------------------------
-- Grenzen (nur für neue Werte prüfen, Bestand bleibt unangetastet)
-- ------------------------------------------------------------
alter table public.plants drop constraint if exists plants_water_interval_chk;
alter table public.plants add constraint plants_water_interval_chk
  check (water_interval_days is null or water_interval_days between 1 and 90) not valid;
alter table public.plants drop constraint if exists plants_fertilize_interval_chk;
alter table public.plants add constraint plants_fertilize_interval_chk
  check (fertilize_interval_days is null or fertilize_interval_days between 1 and 365) not valid;
alter table public.plants drop constraint if exists plants_repot_interval_chk;
alter table public.plants add constraint plants_repot_interval_chk
  check (repot_interval_months is null or repot_interval_months between 1 and 120) not valid;

-- ------------------------------------------------------------
-- Gießintervall: eigener Wert fest, sonst adaptiv
-- ------------------------------------------------------------
create or replace function public.water_interval_days(p_plant_id uuid, p_at timestamptz)
returns int
language sql
stable
security definer
set search_path = public
as $$
  with x as (
    select
      p.water_interval_days as manual,
      coalesce((s.care_profile->>'water_days_base')::numeric,
               s.water_interval_days::numeric,
               7) as base,
      s.care_profile as cp,
      p.light_condition,
      extract(month from p_at at time zone 'Europe/Berlin')::int as m,
      to_char(p_at at time zone 'Europe/Berlin', 'MMDD') as md
    from public.plants p
    left join public.plant_species s on s.id = p.species_id
    where p.id = p_plant_id
  )
  select case
    when manual is not null then greatest(1, least(90, manual))
    else greatest(1, least(60, round(
      base
      * case
          when m in (12, 1, 2) then coalesce((cp->'season_factor'->>'winter')::numeric, 1.5)
          when m in (3, 4, 5)  then coalesce((cp->'season_factor'->>'spring')::numeric, 1.0)
          when m in (6, 7, 8)  then coalesce((cp->'season_factor'->>'summer')::numeric, 0.8)
          else                      coalesce((cp->'season_factor'->>'autumn')::numeric, 1.15)
        end
      * case when md >= '1015' or md <= '0415'
             then coalesce((cp->>'heating_factor')::numeric, 0.9)
             else 1 end
      * case lower(coalesce(light_condition, ''))
          when 'direct' then 0.85
          when 'bright' then 0.95
          when 'low'    then 1.15
          else 1.0
        end
    )))::int
  end
  from x;
$$;

revoke all on function public.water_interval_days(uuid, timestamptz) from public;
grant execute on function public.water_interval_days(uuid, timestamptz) to authenticated;

-- Unverändert gegenüber Migration 15, hier erneut, damit die Funktion zum Intervall oben passt.
create or replace function public._next_due(
  p_plant_id  uuid,
  p_action    public.care_action,
  p_at        timestamptz
)
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select case p_action
    when 'water' then p_at + make_interval(days => public.water_interval_days(p_plant_id, p_at))
    when 'fertilize' then p_at + make_interval(days => coalesce(
      p.fertilize_interval_days, s.fertilize_interval_days, 30))
    when 'repot' then p_at + make_interval(months => coalesce(
      p.repot_interval_months, s.repot_interval_months, 24))
  end
  from public.plants p
  left join public.plant_species s on s.id = p.species_id
  where p.id = p_plant_id;
$$;

revoke all on function public._next_due(uuid, public.care_action, timestamptz) from public;

-- ------------------------------------------------------------
-- Fälligkeiten sofort neu, wenn sich Rhythmus, Licht oder Art ändern
-- ------------------------------------------------------------
-- Die innere Aktualisierung setzt nur next_*_due_at; der Trigger hört auf andere Spalten und
-- löst sich deshalb nicht selbst wieder aus.
create or replace function public._plants_rhythm_changed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_water boolean := old.water_interval_days is distinct from new.water_interval_days
                     or old.light_condition is distinct from new.light_condition
                     or old.species_id is distinct from new.species_id;
  v_fert  boolean := old.fertilize_interval_days is distinct from new.fertilize_interval_days
                     or old.species_id is distinct from new.species_id;
  v_repot boolean := old.repot_interval_months is distinct from new.repot_interval_months
                     or old.species_id is distinct from new.species_id;
begin
  update public.plants p
     set next_water_due_at = case
           when v_water then public._next_due(p.id, 'water', coalesce(p.last_watered_at, p.created_at, now()))
           else p.next_water_due_at end,
         next_fertilize_due_at = case
           when v_fert and (p.last_fertilized_at is not null or p.next_fertilize_due_at is not null)
             then public._next_due(p.id, 'fertilize', coalesce(p.last_fertilized_at, p.created_at, now()))
           else p.next_fertilize_due_at end,
         next_repot_due_at = case
           when v_repot and (p.last_repotted_at is not null or p.next_repot_due_at is not null
                             or new.repot_interval_months is not null)
             then public._next_due(p.id, 'repot', coalesce(p.last_repotted_at, p.created_at, now()))
           else p.next_repot_due_at end
   where p.id = new.id;
  return null;
end;
$$;

revoke all on function public._plants_rhythm_changed() from public, anon, authenticated;

drop trigger if exists plants_rhythm_changed on public.plants;
create trigger plants_rhythm_changed
  after update of water_interval_days, fertilize_interval_days, repot_interval_months, light_condition, species_id
  on public.plants
  for each row
  when (old.water_interval_days is distinct from new.water_interval_days
        or old.fertilize_interval_days is distinct from new.fertilize_interval_days
        or old.repot_interval_months is distinct from new.repot_interval_months
        or old.light_condition is distinct from new.light_condition
        or old.species_id is distinct from new.species_id)
  execute function public._plants_rhythm_changed();

commit;

-- Migration 16: Planum Free – höchstens fünf Pflanzen ohne Sticker je Haushalt.
--
-- Die App zeigt die Grenze an (app/src/lib/plantLimit.js); durchgesetzt wird sie hier,
-- damit sie sich nicht am Client vorbei umgehen lässt (CLAUDE.md: Entitlements serverseitig).
-- Pflanzen mit Sticker (slot_uuid gesetzt) und archivierte Pflanzen zählen nicht.
-- Bestehende Haushalte mit mehr als fünf Pflanzen ohne Sticker behalten ihre Pflanzen;
-- sie können nur keine weitere ohne Sticker anlegen.

create or replace function public.enforce_free_plant_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit constant int := 5;
  v_count int;
begin
  if new.slot_uuid is not null or new.archived_at is not null or new.household_id is null then
    return new;
  end if;

  -- Vom System ausgelöste Änderungen (Fremdschlüssel "on delete set null", wenn ein Slot oder Paket
  -- administrativ entfernt wird) dürfen nicht an der Grenze scheitern. Solche Updates laufen in einem
  -- verschachtelten Trigger; Aufrufe aus der App und aus RPCs haben Tiefe 1.
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 then
    return new;
  end if;

  -- Änderungen an einer Pflanze, die schon ohne Sticker im selben Haushalt war, bleiben erlaubt.
  if tg_op = 'UPDATE'
     and old.slot_uuid is null
     and old.archived_at is null
     and old.household_id is not distinct from new.household_id then
    return new;
  end if;

  -- Gleichzeitige Inserts desselben Haushalts nacheinander prüfen.
  perform pg_advisory_xact_lock(hashtext('free_plant_limit:' || new.household_id::text));

  select count(*) into v_count
    from public.plants p
   where p.household_id = new.household_id
     and p.slot_uuid is null
     and p.archived_at is null
     and p.id is distinct from new.id;

  if v_count >= v_limit then
    raise exception 'free_plant_limit: Fünf Pflanzen ohne Sticker sind belegt.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_free_plant_limit() from public;

-- "zz": läuft nach den übrigen BEFORE-Triggern, die household_id setzen.
drop trigger if exists plants_zz_free_plant_limit on public.plants;
create trigger plants_zz_free_plant_limit
  before insert or update of slot_uuid, archived_at, household_id on public.plants
  for each row execute function public.enforce_free_plant_limit();

-- Rückbau, falls nötig:
--   drop trigger if exists plants_zz_free_plant_limit on public.plants;
--   drop function if exists public.enforce_free_plant_limit();

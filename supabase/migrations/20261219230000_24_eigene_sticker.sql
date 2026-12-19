-- Migration 24: Eigene Sticker (Entscheidung Felix, 19.12.2026).
--
-- Nutzer können leere NFC-Sticker (NTAG213 oder größer) in der App selbst beschreiben. Dafür bekommt
-- jeder Haushalt bei Bedarf ein eigenes Paket der Art 'eigen'. Selbst beschriebene Sticker zählen zur
-- Gratisgrenze von fünf Pflanzen und schalten keine Base-Vorteile frei: Base bleibt an gekauften
-- Planum-Stickern (App Review 3.1.4, hardwaregebunden).

begin;

alter table public.qr_packages
  add column if not exists kind text not null default 'planum';

alter table public.qr_packages
  drop constraint if exists qr_packages_kind_chk;
alter table public.qr_packages
  add constraint qr_packages_kind_chk check (kind in ('planum', 'eigen'));

-- Gehört der Slot zu einem gekauften Planum-Paket?
create or replace function public.is_planum_slot(p_slot uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from public.qr_slots s
      join public.qr_packages p on p.id = s.package_id
     where s.uuid = p_slot and p.kind = 'planum');
$$;

revoke all on function public.is_planum_slot(uuid) from public, anon, authenticated;

-- Gratisgrenze: fünf Pflanzen ohne Planum-Sticker (ohne Sticker oder mit eigenem Sticker).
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
  if new.archived_at is not null or new.household_id is null
     or (new.slot_uuid is not null and public.is_planum_slot(new.slot_uuid)) then
    return new;
  end if;

  -- Vom System ausgelöste Änderungen (Fremdschlüssel "on delete set null") nicht blockieren.
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 then
    return new;
  end if;

  -- War die Pflanze schon ohne Planum-Sticker im selben Haushalt, bleibt die Änderung erlaubt
  -- (etwa: eigenen Sticker zuweisen).
  if tg_op = 'UPDATE'
     and (old.slot_uuid is null or not public.is_planum_slot(old.slot_uuid))
     and old.archived_at is null
     and old.household_id is not distinct from new.household_id then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('free_plant_limit:' || new.household_id::text));

  select count(*) into v_count
    from public.plants p
   where p.household_id = new.household_id
     and p.archived_at is null
     and (p.slot_uuid is null or not public.is_planum_slot(p.slot_uuid))
     and p.id is distinct from new.id;

  if v_count >= v_limit then
    raise exception 'free_plant_limit: Fünf Pflanzen ohne Planum-Sticker sind belegt.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_free_plant_limit() from public;

-- Base nur für gekaufte Planum-Sticker und Planum-Pakete.
create or replace function public.ai_tier(p_user_id uuid, p_plant_id uuid default null)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when exists(select 1 from public.entitlements e
                 where e.user_id = p_user_id and e.tier = 'base')
    then 'base'
    when p_plant_id is not null then
      case when exists(select 1 from public.plants p
                         join public.household_members hm on hm.household_id = p.household_id
                        where p.id = p_plant_id
                          and hm.user_id = p_user_id
                          and p.slot_uuid is not null
                          and public.is_planum_slot(p.slot_uuid))
           then 'base' else 'free' end
    when exists(select 1 from public.household_members hm
                  join public.qr_packages qp on qp.household_id = hm.household_id
                 where hm.user_id = p_user_id
                   and qp.kind = 'planum')
    then 'base'
    else 'free'
  end;
$$;

revoke all on function public.ai_tier(uuid, uuid) from public;

-- Gratis-Pflanzen des angemeldeten Nutzers (für die Anzeige in der App).
create or replace function public.free_plant_usage()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int
    from public.plants p
   where p.archived_at is null
     and (p.slot_uuid is null or not public.is_planum_slot(p.slot_uuid))
     and p.household_id = (
       select hm.household_id from public.household_members hm
        where hm.user_id = auth.uid()
        order by hm.joined_at asc limit 1);
$$;

revoke all on function public.free_plant_usage() from public, anon;
grant execute on function public.free_plant_usage() to authenticated;

-- Eigenes Sticker-Paar für eine Pflanze: neuen eigenen Slot anlegen, an die Pflanze binden, UUID
-- zurückgeben. Je Haushalt höchstens 30 eigene Slots.
create or replace function public.create_custom_sticker(p_plant_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_hh    uuid;
  v_slot  uuid;
  v_pkg   uuid;
  v_n     int;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select p.household_id, p.slot_uuid into v_hh, v_slot
    from public.plants p
   where p.id = p_plant_id and p.archived_at is null;
  if v_hh is null or not exists(
       select 1 from public.household_members hm where hm.household_id = v_hh and hm.user_id = v_uid) then
    raise exception 'plant not in household' using errcode = '42501';
  end if;

  -- Hat die Pflanze schon einen eigenen Sticker, dieselbe UUID erneut liefern (neu beschreiben).
  if v_slot is not null then
    if public.is_planum_slot(v_slot) then
      raise exception 'plant already has a planum sticker' using errcode = '23505';
    end if;
    return v_slot;
  end if;

  perform pg_advisory_xact_lock(hashtext('custom_sticker:' || v_hh::text));

  select id into v_pkg from public.qr_packages
   where household_id = v_hh and kind = 'eigen'
   order by created_at limit 1;
  if v_pkg is null then
    insert into public.qr_packages (code, slot_count, household_id, kind, redeemed_by, redeemed_at)
    values ('EIGEN-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)), 0, v_hh, 'eigen', v_uid, now())
    returning id into v_pkg;
  end if;

  -- Immer eine neue UUID: Ein frei gewordener eigener Slot steht womöglich noch auf einem alten
  -- Sticker. Der bleibt über den normalen Weg nutzbar (antippen, Pflanze anlegen oder verbinden).
  select count(*) into v_n from public.qr_slots where package_id = v_pkg;
  if v_n >= 30 then
    raise exception 'custom_sticker_limit: Höchstens 30 eigene Sticker-Paare je Haushalt.' using errcode = 'P0001';
  end if;
  insert into public.qr_slots (package_id) values (v_pkg) returning uuid into v_slot;
  update public.qr_packages set slot_count = v_n + 1 where id = v_pkg;

  update public.plants set slot_uuid = v_slot where id = p_plant_id;
  return v_slot;
end;
$$;

revoke all on function public.create_custom_sticker(uuid) from public, anon;
grant execute on function public.create_custom_sticker(uuid) to authenticated;

commit;

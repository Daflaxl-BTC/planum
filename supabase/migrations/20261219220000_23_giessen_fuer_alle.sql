-- Migration 23: Gieß-Sticker für alle offen (Entscheidung Felix, 19.12.2026).
--
-- Bisher durfte ein Gast nur während einer Gießvertretung (Zeitfenster) eintragen. Neu: Wer den
-- Gieß-Sticker antippt, kann jederzeit ohne Anmeldung und ohne App gießen, düngen oder besprühen.
-- Schutz:
--   * households.guest_logging (Standard an): Owner und Admins können das jederzeit abschalten,
--     etwa wenn ein Sticker in fremde Hände gerät. Die Sticker-Adresse ist kein Geheimnis und lässt
--     sich nicht neu schreiben (Lock-Bit).
--   * Rate-Limits aus Migration 12 bleiben (je Pflanze und Aktion 1x in 30 min, je Haushalt 60/h).
--   * Gastansicht ohne Foto, solange keine Vertretung läuft: Pflanzenfotos zeigen oft die Wohnung.
--     Mit Vertretung sieht der Gast wie bisher Foto und Übergabe.

begin;

alter table public.households
  add column if not exists guest_logging boolean not null default true;

comment on column public.households.guest_logging is
  'Gieß-Sticker ohne Anmeldung nutzbar (Gast-Einträge). Standard an; Owner/Admin können abschalten.';

create or replace function public.household_guest_allowed(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select h.guest_logging from public.households h where h.id = p_household_id), false)
      or public.household_cover_active(p_household_id);
$$;

revoke all on function public.household_guest_allowed(uuid) from public, anon, authenticated;

create or replace function public.log_care_via_slot(
  p_slot_uuid   uuid,
  p_action      public.care_action default 'water',
  p_guest_name  text default null,
  p_note        text default null,
  p_force       boolean default false
)
returns table (
  status          text,
  log_id          uuid,
  undo_token      uuid,
  plant_name      text,
  next_due_at     timestamptz,
  last_logged_at  timestamptz,
  is_guest        boolean,
  plant_id        uuid
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_uid        uuid := auth.uid();
  v_plant_id   uuid;
  v_nickname   text;
  v_household  uuid;
  v_member     boolean := false;
  v_last       timestamptz;
  v_res        record;
begin
  if p_action = 'photo' then
    raise exception 'Aktion photo ist per Sticker nicht erlaubt' using errcode = '22023';
  end if;

  if not exists(select 1 from public.qr_slots s where s.uuid = p_slot_uuid) then
    return query select 'unknown'::text, null::uuid, null::uuid, null::text,
                        null::timestamptz, null::timestamptz, false, null::uuid;
    return;
  end if;

  select pl.id, pl.nickname, pl.household_id
    into v_plant_id, v_nickname, v_household
    from public.plants pl
   where pl.slot_uuid = p_slot_uuid
     and pl.archived_at is null;

  if v_plant_id is null then
    return query select 'not_registered'::text, null::uuid, null::uuid, null::text,
                        null::timestamptz, null::timestamptz, false, null::uuid;
    return;
  end if;

  v_member := v_uid is not null and public.is_household_member(v_household);

  if not v_member then
    if not public.household_guest_allowed(v_household) then
      return query select 'needs_join'::text, null::uuid, null::uuid, null::text,
                          null::timestamptz, null::timestamptz, false, null::uuid;
      return;
    end if;
    -- Gäste dürfen gießen, düngen und besprühen, nicht umtopfen oder schneiden.
    if p_action not in ('water', 'fertilize', 'mist') then
      raise exception 'Aktion % ist für Vertretungen nicht erlaubt', p_action
        using errcode = '42501';
    end if;
  end if;

  select max(l.logged_at) into v_last
    from public.care_logs l
   where l.plant_id = v_plant_id
     and l.action = p_action;

  if not v_member and (
       -- je Pflanze und Aktion höchstens 1× in 30 min
       exists(
         select 1 from public.care_logs l
          where l.plant_id = v_plant_id
            and l.action = p_action
            and l.source = 'vertretung'
            and l.logged_at > now() - interval '30 minutes')
       -- je Haushalt höchstens 60 Gast-Einträge pro Stunde
       or (select count(*) from public.care_logs l
             join public.plants p on p.id = l.plant_id
            where p.household_id = v_household
              and l.source = 'vertretung'
              and l.logged_at > now() - interval '1 hour') >= 60)
  then
    return query select 'rate_limited'::text, null::uuid, null::uuid, v_nickname,
                        null::timestamptz, v_last, true, null::uuid;
    return;
  end if;

  if not p_force
     and v_last is not null
     and v_last > now() - public._care_dedupe_window(p_action)
  then
    return query select 'recently_logged'::text, null::uuid, null::uuid, v_nickname,
                        null::timestamptz, v_last, not v_member,
                        case when v_member then v_plant_id end;
    return;
  end if;

  select * into v_res
    from public._write_care_log(
      v_plant_id,
      p_action,
      case when v_member then v_uid end,
      case when v_member then 'nfc' else 'vertretung' end,
      p_guest_name,
      p_note);

  return query select 'logged'::text, v_res.out_log_id, v_res.out_undo_token, v_nickname,
                      v_res.out_next_due_at, v_last, not v_member,
                      case when v_member then v_plant_id end;
end;
$$;

revoke all on function public.log_care_via_slot(uuid, public.care_action, text, text, boolean) from public;
grant execute on function public.log_care_via_slot(uuid, public.care_action, text, text, boolean)
  to anon, authenticated;

-- Gastansicht: auch ohne Vertretung, dann ohne Foto, Übergabe und Enddatum.
create or replace function public.guest_plant_view(p_slot_uuid uuid)
returns table (
  plant_name        text,
  photo_url         text,
  species_name      text,
  next_water_due_at timestamptz,
  last_watered_at   timestamptz,
  cover_ends_at     timestamptz,
  briefing          text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    pl.nickname,
    case when c.ends_at is not null then pl.photo_url end,
    coalesce(s.common_name_de, pl.detected_species_name),
    pl.next_water_due_at,
    pl.last_watered_at,
    c.ends_at,
    c.briefing
  from public.plants pl
  join public.households h on h.id = pl.household_id
  left join lateral (
    select cc.ends_at, cc.briefing
      from public.care_covers cc
     where cc.household_id = pl.household_id
       and now() >= cc.starts_at
       and now() <  cc.ends_at
     order by cc.ends_at desc
     limit 1
  ) c on true
  left join public.plant_species s on s.id = pl.species_id
  where pl.slot_uuid = p_slot_uuid
    and pl.archived_at is null
    and (h.guest_logging or c.ends_at is not null)
  limit 1;
$$;

revoke all on function public.guest_plant_view(uuid) from public;
grant execute on function public.guest_plant_view(uuid) to anon, authenticated;

commit;

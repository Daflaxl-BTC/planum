-- Migration 12: Pflege-Logging serverseitig + Gießvertretung
--
-- Schließt NFC-Blocker 3 (?action=giessen) aus docs/nfc-architektur.md §3:
--   * Pflege-Logs entstehen nur noch per SECURITY-DEFINER-RPC mit Eigentümer-
--     prüfung; Fälligkeiten rechnet die Datenbank in derselben Transaktion.
--   * Gießvertretung: Der Haushalt startet ein Zeitfenster (care_covers). Im
--     Fenster darf ein Tap auf den Gieß-Sticker ohne Login eintragen – mit
--     optionalem Namen und Notiz, Rate-Limit je Pflanze/Aktion und Haushalt.
--   * Undo: Zu jedem Log liegt in care_log_undo ein Token, das nur der Aufrufer
--     kennt, plus die vorherigen Werte last_*/next_*_due_at.
--   * Doppel-Schutz: Wurde dieselbe Aktion kürzlich geloggt, meldet die RPC
--     'recently_logged' statt still ein zweites Mal zu gießen.

begin;

-- ============================================================
-- care_logs: Gast-Einträge und Quelle
-- ============================================================

alter table public.care_logs alter column user_id drop not null;

alter table public.care_logs
  add column if not exists source text not null default 'app',
  add column if not exists guest_name text;

alter table public.care_logs
  add constraint care_logs_source_chk
    check (source in ('app', 'nfc', 'vertretung')),
  add constraint care_logs_actor_chk
    check (user_id is not null or source = 'vertretung'),
  add constraint care_logs_guest_name_len_chk
    check (guest_name is null or char_length(guest_name) <= 40),
  add constraint care_logs_notes_len_chk
    check (notes is null or char_length(notes) <= 500) not valid;

create index if not exists care_logs_plant_action_logged_idx
  on public.care_logs (plant_id, action, logged_at desc);

-- care_logs_insert_members (Migration 04) bleibt vorerst: Die live Web-App und
-- TestFlight-Build 3 schreiben noch direkt. Sobald die App mit log_care live
-- ist, die Policy in einer Folgemigration droppen (keine Client-Inserts mehr).

-- Mitglieder dürfen falsche Vertretungs-Einträge entfernen.
create policy care_logs_delete_guest_by_members on public.care_logs for delete
  using (
    source = 'vertretung'
    and exists(
      select 1 from public.plants p
       where p.id = care_logs.plant_id
         and public.is_household_member(p.household_id)
    )
  );

-- ============================================================
-- care_log_undo: Undo-Token + Snapshot (nur per RPC erreichbar)
-- ============================================================
-- Eigene Tabelle statt Spalten auf care_logs, weil Supabase Tabellen-SELECT an
-- anon/authenticated vergibt und ein Spalten-Revoke dagegen nicht greift.

create table public.care_log_undo (
  log_id            uuid primary key references public.care_logs(id) on delete cascade,
  token             uuid not null,
  prev_last_at      timestamptz,
  prev_next_due_at  timestamptz,
  created_at        timestamptz not null default now()
);

alter table public.care_log_undo enable row level security;
-- Absichtlich keine Policies: Zugriff ausschließlich über SECURITY-DEFINER-RPCs.
revoke all on public.care_log_undo from anon, authenticated;

-- ============================================================
-- care_covers: Vertretungsfenster je Haushalt
-- ============================================================

create table public.care_covers (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  created_by    uuid references auth.users(id) on delete set null,
  briefing      text,
  created_at    timestamptz not null default now(),
  constraint care_covers_range_chk check (ends_at > starts_at),
  constraint care_covers_max_len_chk check (ends_at - starts_at <= interval '62 days'),
  constraint care_covers_briefing_len_chk check (briefing is null or char_length(briefing) <= 8000)
);

create index care_covers_household_window_idx
  on public.care_covers (household_id, ends_at desc);

alter table public.care_covers enable row level security;

create policy care_covers_select_members on public.care_covers for select
  using (public.is_household_member(household_id));

create policy care_covers_insert_members on public.care_covers for insert
  with check (created_by = auth.uid() and public.is_household_member(household_id));

create policy care_covers_update_members on public.care_covers for update
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

create policy care_covers_delete_members on public.care_covers for delete
  using (public.is_household_member(household_id));

create or replace function public.household_cover_active(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from public.care_covers c
     where c.household_id = p_household_id
       and now() >= c.starts_at
       and now() <  c.ends_at
  );
$$;

revoke all on function public.household_cover_active(uuid) from public;
grant execute on function public.household_cover_active(uuid) to authenticated;

-- ============================================================
-- Interne Helfer (nicht direkt aufrufbar)
-- ============================================================

-- Mindestabstand, unter dem ein zweiter Log derselben Aktion als Doppel gilt.
create or replace function public._care_dedupe_window(p_action public.care_action)
returns interval
language sql
immutable
as $$
  select case p_action
    when 'water'     then interval '12 hours'
    when 'fertilize' then interval '3 days'
    when 'repot'     then interval '30 days'
    when 'prune'     then interval '1 day'
    when 'mist'      then interval '1 hour'
    else interval '0'
  end;
$$;

-- Nächste Fälligkeit je Aktion. Migration 15 ersetzt das Gießen durch den
-- adaptiven Gießplan (Jahreszeit, Heizperiode, Licht); Aufrufer bleiben gleich.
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
    when 'water' then p_at + make_interval(days => coalesce(
      p.water_interval_days, s.water_interval_days, 7))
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

-- Schreibt den Log, aktualisiert last_*/next_*_due_at und legt den Undo-
-- Snapshot an. Prüft KEINE Berechtigung – das tun die aufrufenden RPCs.
create or replace function public._write_care_log(
  p_plant_id    uuid,
  p_action      public.care_action,
  p_user_id     uuid,
  p_source      text,
  p_guest_name  text,
  p_note        text
)
returns table (out_log_id uuid, out_undo_token uuid, out_next_due_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now        timestamptz := now();
  v_token      uuid := gen_random_uuid();
  v_prev_last  timestamptz;
  v_prev_next  timestamptz;
  v_next       timestamptz;
  v_log_id     uuid;
begin
  select
    case p_action
      when 'water'     then p.last_watered_at
      when 'fertilize' then p.last_fertilized_at
      when 'repot'     then p.last_repotted_at
    end,
    case p_action
      when 'water'     then p.next_water_due_at
      when 'fertilize' then p.next_fertilize_due_at
      when 'repot'     then p.next_repot_due_at
    end
    into v_prev_last, v_prev_next
    from public.plants p
   where p.id = p_plant_id
   for update;

  insert into public.care_logs (plant_id, user_id, action, notes, source, guest_name, logged_at)
  values (
    p_plant_id,
    p_user_id,
    p_action,
    nullif(left(btrim(coalesce(p_note, '')), 500), ''),
    p_source,
    case when p_source = 'vertretung'
         then nullif(left(btrim(coalesce(p_guest_name, '')), 40), '')
    end,
    v_now)
  returning id into v_log_id;

  insert into public.care_log_undo (log_id, token, prev_last_at, prev_next_due_at)
  values (v_log_id, v_token, v_prev_last, v_prev_next);

  v_next := public._next_due(p_plant_id, p_action, v_now);

  update public.plants p
     set last_watered_at       = case when p_action = 'water'     then v_now  else p.last_watered_at end,
         next_water_due_at     = case when p_action = 'water'     then v_next else p.next_water_due_at end,
         last_fertilized_at    = case when p_action = 'fertilize' then v_now  else p.last_fertilized_at end,
         next_fertilize_due_at = case when p_action = 'fertilize' then v_next else p.next_fertilize_due_at end,
         last_repotted_at      = case when p_action = 'repot'     then v_now  else p.last_repotted_at end,
         next_repot_due_at     = case when p_action = 'repot'     then v_next else p.next_repot_due_at end
   where p.id = p_plant_id;

  -- Alte Snapshots aufräumen; Undo gilt ohnehin nur 60 s.
  delete from public.care_log_undo u where u.created_at < v_now - interval '1 day';

  return query select v_log_id, v_token, v_next;
end;
$$;

revoke all on function public._care_dedupe_window(public.care_action) from public;
revoke all on function public._write_care_log(uuid, public.care_action, uuid, text, text, text) from public;

-- ============================================================
-- RPC: Tap auf einen Sticker mit Aktion (Gieß-Sticker, ?action=giessen)
-- ============================================================
--
-- status:
--   logged          – Log geschrieben (log_id + undo_token zurück)
--   recently_logged – dieselbe Aktion lief vor kurzem (last_logged_at), nichts
--                     geschrieben; mit p_force = true trotzdem loggen
--   rate_limited    – Vertretung hat gerade schon geloggt
--   needs_join      – weder Mitglied noch aktive Vertretung
--   not_registered  – Slot existiert, aber noch keine Pflanze
--   unknown         – Slot existiert nicht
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
    if not public.household_cover_active(v_household) then
      return query select 'needs_join'::text, null::uuid, null::uuid, null::text,
                          null::timestamptz, null::timestamptz, false, null::uuid;
      return;
    end if;
    -- Vertretung darf gießen, düngen, besprühen – nicht umtopfen/schneiden.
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

-- ============================================================
-- RPC: Pflege in der App loggen (Mitglieder)
-- ============================================================

create or replace function public.log_care(
  p_plant_id  uuid,
  p_action    public.care_action,
  p_note      text default null,
  p_force     boolean default false
)
returns table (
  status          text,
  log_id          uuid,
  undo_token      uuid,
  next_due_at     timestamptz,
  last_logged_at  timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_uid        uuid := auth.uid();
  v_household  uuid;
  v_last       timestamptz;
  v_res        record;
begin
  if v_uid is null then
    raise exception 'Nicht angemeldet' using errcode = '28000';
  end if;
  if p_action = 'photo' then
    raise exception 'Fotos laufen über plant_photos' using errcode = '22023';
  end if;

  select pl.household_id into v_household
    from public.plants pl
   where pl.id = p_plant_id and pl.archived_at is null;

  if v_household is null or not public.is_household_member(v_household) then
    raise exception 'Kein Zugriff auf diese Pflanze' using errcode = '42501';
  end if;

  select max(l.logged_at) into v_last
    from public.care_logs l
   where l.plant_id = p_plant_id and l.action = p_action;

  if not p_force and v_last is not null
     and v_last > now() - public._care_dedupe_window(p_action) then
    return query select 'recently_logged'::text, null::uuid, null::uuid,
                        null::timestamptz, v_last;
    return;
  end if;

  select * into v_res
    from public._write_care_log(p_plant_id, p_action, v_uid, 'app', null, p_note);

  return query select 'logged'::text, v_res.out_log_id, v_res.out_undo_token,
                      v_res.out_next_due_at, v_last;
end;
$$;

revoke all on function public.log_care(uuid, public.care_action, text, boolean) from public;
grant execute on function public.log_care(uuid, public.care_action, text, boolean) to authenticated;

-- ============================================================
-- RPC: Undo (10 s in der UI, 60 s Kulanz serverseitig)
-- ============================================================

create or replace function public.undo_care_log(p_log_id uuid, p_undo_token uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_plant_id   uuid;
  v_action     public.care_action;
  v_logged_at  timestamptz;
  v_prev_last  timestamptz;
  v_prev_next  timestamptz;
begin
  select l.plant_id, l.action, l.logged_at, u.prev_last_at, u.prev_next_due_at
    into v_plant_id, v_action, v_logged_at, v_prev_last, v_prev_next
    from public.care_logs l
    join public.care_log_undo u on u.log_id = l.id
   where l.id = p_log_id
     and u.token = p_undo_token
     and u.created_at > now() - interval '60 seconds'
   for update of l;

  if v_plant_id is null then
    return false;
  end if;

  -- Snapshot nur zurückspielen, wenn danach niemand dieselbe Aktion geloggt hat.
  if not exists(
    select 1 from public.care_logs l
     where l.plant_id = v_plant_id
       and l.action = v_action
       and l.logged_at > v_logged_at
       and l.id <> p_log_id)
  then
    update public.plants p
       set last_watered_at       = case when v_action = 'water'     then v_prev_last else p.last_watered_at end,
           next_water_due_at     = case when v_action = 'water'     then v_prev_next else p.next_water_due_at end,
           last_fertilized_at    = case when v_action = 'fertilize' then v_prev_last else p.last_fertilized_at end,
           next_fertilize_due_at = case when v_action = 'fertilize' then v_prev_next else p.next_fertilize_due_at end,
           last_repotted_at      = case when v_action = 'repot'     then v_prev_last else p.last_repotted_at end,
           next_repot_due_at     = case when v_action = 'repot'     then v_prev_next else p.next_repot_due_at end
     where p.id = v_plant_id;
  end if;

  delete from public.care_logs where id = p_log_id;
  return true;
end;
$$;

revoke all on function public.undo_care_log(uuid, uuid) from public;
grant execute on function public.undo_care_log(uuid, uuid) to anon, authenticated;

-- ============================================================
-- RPC: Name/Notiz nachtragen (15 min nach dem Tap, per Token)
-- ============================================================

create or replace function public.annotate_care_log(
  p_log_id      uuid,
  p_undo_token  uuid,
  p_guest_name  text default null,
  p_note        text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  update public.care_logs l
     set guest_name = case when l.source = 'vertretung'
                           then coalesce(nullif(left(btrim(coalesce(p_guest_name, '')), 40), ''), l.guest_name)
                           else l.guest_name end,
         notes = coalesce(nullif(left(btrim(coalesce(p_note, '')), 500), ''), l.notes)
    from public.care_log_undo u
   where l.id = p_log_id
     and u.log_id = l.id
     and u.token = p_undo_token
     and u.created_at > now() - interval '15 minutes';
  return found;
end;
$$;

revoke all on function public.annotate_care_log(uuid, uuid, text, text) from public;
grant execute on function public.annotate_care_log(uuid, uuid, text, text) to anon, authenticated;

-- ============================================================
-- RPC: Gastansicht einer Pflanze (nur bei aktiver Vertretung)
-- ============================================================
-- Gibt nie Haushalts-, Mitglieder- oder Log-Daten preis; nur das, was die
-- Vertretung zum Gießen braucht.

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
    pl.photo_url,
    coalesce(s.common_name_de, pl.detected_species_name),
    pl.next_water_due_at,
    pl.last_watered_at,
    c.ends_at,
    c.briefing
  from public.plants pl
  join public.care_covers c
    on c.household_id = pl.household_id
   and now() >= c.starts_at
   and now() <  c.ends_at
  left join public.plant_species s on s.id = pl.species_id
  where pl.slot_uuid = p_slot_uuid
    and pl.archived_at is null
  order by c.ends_at desc
  limit 1;
$$;

revoke all on function public.guest_plant_view(uuid) from public;
grant execute on function public.guest_plant_view(uuid) to anon, authenticated;

commit;

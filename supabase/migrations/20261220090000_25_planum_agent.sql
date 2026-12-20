-- 25: Planum-Agent
-- * Pflege nachtragen (log_care_at) und Einträge löschen (delete_care_log), Fälligkeiten werden
--   aus dem jüngsten verbliebenen Eintrag neu berechnet.
-- * Quelle "assistent" für Pflegeeinträge und Fotos (Verlauf zeigt, was über den Chat kam).
-- * Artensuche mit Tippfehler-Toleranz (pg_trgm) für Agent und Artbestimmung.
-- * Wissensbasis (RAG) mit deutscher Volltextsuche; Inhalte in Migration 26.
-- * Verlauf und offene Bestätigungen des Assistenten.

create extension if not exists pg_trgm with schema extensions;

-- ------------------------------------------------------------
-- Quellen
-- ------------------------------------------------------------
alter table public.care_logs drop constraint if exists care_logs_source_chk;
alter table public.care_logs
  add constraint care_logs_source_chk check (source in ('app', 'nfc', 'vertretung', 'assistent'));

alter table public.plant_photos drop constraint if exists plant_photos_source_check;
alter table public.plant_photos
  add constraint plant_photos_source_check check (source in ('nfc', 'skip', 'diagnose', 'assistent'));

-- ------------------------------------------------------------
-- Fälligkeit einer Aktion aus dem jüngsten Eintrag neu setzen
-- ------------------------------------------------------------
create or replace function public._recompute_care_state(p_plant_id uuid, p_action public.care_action)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_last timestamptz;
  v_next timestamptz;
begin
  if p_action not in ('water', 'fertilize', 'repot') then
    return null;
  end if;
  select max(l.logged_at) into v_last
    from public.care_logs l
   where l.plant_id = p_plant_id and l.action = p_action;
  v_next := case when v_last is null then null else public._next_due(p_plant_id, p_action, v_last) end;
  update public.plants p
     set last_watered_at       = case when p_action = 'water'     then v_last else p.last_watered_at end,
         next_water_due_at     = case when p_action = 'water'     then v_next else p.next_water_due_at end,
         last_fertilized_at    = case when p_action = 'fertilize' then v_last else p.last_fertilized_at end,
         next_fertilize_due_at = case when p_action = 'fertilize' then v_next else p.next_fertilize_due_at end,
         last_repotted_at      = case when p_action = 'repot'     then v_last else p.last_repotted_at end,
         next_repot_due_at     = case when p_action = 'repot'     then v_next else p.next_repot_due_at end
   where p.id = p_plant_id;
  return v_next;
end;
$$;

revoke all on function public._recompute_care_state(uuid, public.care_action) from public, anon, authenticated;

-- ------------------------------------------------------------
-- RPC: Pflege mit Zeitpunkt eintragen (nachtragen)
-- ------------------------------------------------------------
-- status:
--   logged     – geschrieben
--   duplicate  – dieselbe Aktion liegt schon innerhalb von 2 Stunden um diesen Zeitpunkt;
--                mit p_force = true trotzdem schreiben
create or replace function public.log_care_at(
  p_plant_id   uuid,
  p_action     public.care_action,
  p_logged_at  timestamptz,
  p_note       text default null,
  p_force      boolean default false,
  p_source     text default 'assistent'
)
returns table (status text, log_id uuid, logged_at timestamptz, next_due_at timestamptz, existing_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_uid       uuid := auth.uid();
  v_household uuid;
  v_existing  timestamptz;
  v_id        uuid;
  v_next      timestamptz;
begin
  if v_uid is null then
    raise exception 'Nicht angemeldet' using errcode = '28000';
  end if;
  if p_action = 'photo' then
    raise exception 'Fotos laufen über plant_photos' using errcode = '22023';
  end if;
  if p_source not in ('app', 'assistent') then
    raise exception 'Unbekannte Quelle' using errcode = '22023';
  end if;
  if p_logged_at is null or p_logged_at > now() + interval '5 minutes' then
    raise exception 'Pflege kann nicht in der Zukunft eingetragen werden' using errcode = '22023';
  end if;
  if p_logged_at < now() - interval '2 years' then
    raise exception 'Zeitpunkt liegt mehr als zwei Jahre zurück' using errcode = '22023';
  end if;

  select pl.household_id into v_household
    from public.plants pl
   where pl.id = p_plant_id and pl.archived_at is null;
  if v_household is null or not public.is_household_member(v_household) then
    raise exception 'Kein Zugriff auf diese Pflanze' using errcode = '42501';
  end if;

  perform 1 from public.plants p where p.id = p_plant_id for update;

  select l.logged_at into v_existing
    from public.care_logs l
   where l.plant_id = p_plant_id and l.action = p_action
     and l.logged_at between p_logged_at - interval '2 hours' and p_logged_at + interval '2 hours'
   order by abs(extract(epoch from (l.logged_at - p_logged_at)))
   limit 1;
  if v_existing is not null and not p_force then
    return query select 'duplicate'::text, null::uuid, p_logged_at, null::timestamptz, v_existing;
    return;
  end if;

  insert into public.care_logs (plant_id, user_id, action, notes, source, logged_at)
  values (p_plant_id, v_uid, p_action, nullif(left(btrim(coalesce(p_note, '')), 500), ''), p_source, p_logged_at)
  returning id into v_id;

  v_next := public._recompute_care_state(p_plant_id, p_action);
  return query select 'logged'::text, v_id, p_logged_at, v_next, v_existing;
end;
$$;

revoke all on function public.log_care_at(uuid, public.care_action, timestamptz, text, boolean, text) from public, anon;
grant execute on function public.log_care_at(uuid, public.care_action, timestamptz, text, boolean, text) to authenticated;

-- ------------------------------------------------------------
-- RPC: Pflegeeintrag löschen (Haushaltsmitglieder)
-- ------------------------------------------------------------
create or replace function public.delete_care_log(p_log_id uuid)
returns table (deleted boolean, plant_id uuid, action public.care_action, logged_at timestamptz, next_due_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_uid   uuid := auth.uid();
  v_log   record;
  v_next  timestamptz;
begin
  if v_uid is null then
    raise exception 'Nicht angemeldet' using errcode = '28000';
  end if;
  select l.id, l.plant_id, l.action, l.logged_at, p.household_id
    into v_log
    from public.care_logs l
    join public.plants p on p.id = l.plant_id
   where l.id = p_log_id;
  if v_log.id is null or not public.is_household_member(v_log.household_id) then
    raise exception 'Kein Zugriff auf diesen Eintrag' using errcode = '42501';
  end if;
  perform 1 from public.plants p where p.id = v_log.plant_id for update;
  delete from public.care_log_undo u where u.log_id = v_log.id;
  delete from public.care_logs l where l.id = v_log.id;
  v_next := public._recompute_care_state(v_log.plant_id, v_log.action);
  return query select true, v_log.plant_id, v_log.action, v_log.logged_at, v_next;
end;
$$;

revoke all on function public.delete_care_log(uuid) from public, anon;
grant execute on function public.delete_care_log(uuid) to authenticated;

-- ------------------------------------------------------------
-- Artensuche (Name, deutscher Name, Tippfehler)
-- ------------------------------------------------------------
create index if not exists plant_species_sci_trgm on public.plant_species
  using gin (lower(scientific_name) extensions.gin_trgm_ops);
create index if not exists plant_species_de_trgm on public.plant_species
  using gin (lower(coalesce(common_name_de, '')) extensions.gin_trgm_ops);

create or replace function public.find_species(p_query text, p_limit int default 5)
returns table (
  id uuid, scientific_name text, common_name_de text, light_requirement text,
  water_interval_days int, fertilize_interval_days int, repot_interval_months int,
  care_notes text, origin_summary text, score real
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  with q as (select lower(btrim(left(coalesce(p_query, ''), 120))) as t)
  select s.id, s.scientific_name, s.common_name_de, s.light_requirement,
         s.water_interval_days, s.fertilize_interval_days, s.repot_interval_months,
         left(s.care_notes, 600), s.origin_summary,
         greatest(
           case when lower(s.scientific_name) = q.t or lower(coalesce(s.common_name_de, '')) = q.t then 2 else 0 end,
           case when lower(s.scientific_name) like q.t || '%' or lower(coalesce(s.common_name_de, '')) like q.t || '%' then 1 else 0 end,
           similarity(lower(s.scientific_name), q.t),
           similarity(lower(coalesce(s.common_name_de, '')), q.t)
         )::real as score
    from public.plant_species s, q
   where q.t <> ''
     and (lower(s.scientific_name) % q.t
          or lower(coalesce(s.common_name_de, '')) % q.t
          or lower(s.scientific_name) like '%' || q.t || '%'
          or lower(coalesce(s.common_name_de, '')) like '%' || q.t || '%')
   order by score desc, s.common_name_de nulls last
   limit least(greatest(coalesce(p_limit, 5), 1), 10);
$$;

revoke all on function public.find_species(text, int) from public, anon;
grant execute on function public.find_species(text, int) to authenticated, service_role;

-- ------------------------------------------------------------
-- Wissensbasis
-- ------------------------------------------------------------
create table if not exists public.plant_knowledge (
  id          uuid primary key default gen_random_uuid(),
  slug        text unique not null,
  title       text not null,
  topic       text not null check (topic in (
                'pflege', 'standort', 'schaedlinge', 'krankheiten', 'naehrstoffe', 'obst_gemuese',
                'kraeuter', 'gruppen', 'vermehrung', 'sicherheit', 'app')),
  keywords    text not null default '',
  body        text not null check (char_length(body) between 40 and 6000),
  fts         tsvector generated always as (
                setweight(to_tsvector('german', title), 'A') ||
                setweight(to_tsvector('german', keywords), 'A') ||
                setweight(to_tsvector('german', body), 'B')) stored,
  updated_at  timestamptz not null default now()
);

create index if not exists plant_knowledge_fts on public.plant_knowledge using gin (fts);
alter table public.plant_knowledge enable row level security;
drop policy if exists plant_knowledge_read on public.plant_knowledge;
create policy plant_knowledge_read on public.plant_knowledge for select to authenticated using (true);
grant select on public.plant_knowledge to authenticated;

-- Oder-Suche über alle Begriffe, gewichtet nach Titel/Stichworten vor Text.
create or replace function public.search_plant_knowledge(p_query text, p_limit int default 4)
returns table (slug text, title text, topic text, body text, rank real)
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_tsq tsquery;
begin
  v_tsq := nullif(replace(plainto_tsquery('german', left(coalesce(p_query, ''), 300))::text, '&', '|'), '')::tsquery;
  if v_tsq is null then
    return;
  end if;
  return query
    select k.slug, k.title, k.topic, k.body, ts_rank('{0.02, 0.05, 0.15, 1.0}'::float4[], k.fts, v_tsq, 0)::real as rank
      from public.plant_knowledge k
     where k.fts @@ v_tsq
     order by rank desc
     limit least(greatest(coalesce(p_limit, 4), 1), 8);
end;
$$;

revoke all on function public.search_plant_knowledge(text, int) from public, anon;
grant execute on function public.search_plant_knowledge(text, int) to authenticated, service_role;

-- ------------------------------------------------------------
-- Assistent: Verlauf und offene Bestätigungen
-- ------------------------------------------------------------
create table if not exists public.assistant_messages (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  household_id uuid references public.households(id) on delete cascade,
  plant_id    uuid references public.plants(id) on delete set null,
  role        text not null check (role in ('user', 'assistant')),
  content     text not null check (char_length(content) <= 8000),
  events      jsonb not null default '[]'::jsonb,
  has_image   boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists assistant_messages_user_idx on public.assistant_messages (user_id, created_at desc);
alter table public.assistant_messages enable row level security;
drop policy if exists assistant_messages_own_select on public.assistant_messages;
create policy assistant_messages_own_select on public.assistant_messages
  for select to authenticated using (user_id = auth.uid());
drop policy if exists assistant_messages_own_delete on public.assistant_messages;
create policy assistant_messages_own_delete on public.assistant_messages
  for delete to authenticated using (user_id = auth.uid());
grant select, delete on public.assistant_messages to authenticated;
-- Schreiben nur über die Edge Function (service_role).

create table if not exists public.assistant_pending (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('delete_plant')),
  target_id   uuid not null,
  label       text not null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '15 minutes',
  done_at     timestamptz
);

alter table public.assistant_pending enable row level security;
-- Keine Policies: nur service_role.

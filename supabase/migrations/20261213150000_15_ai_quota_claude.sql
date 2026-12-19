-- Migration 15: KI über Claude API – atomare Kontingente, Free/Base, KI-Cache
--
-- * Stufen Free/Base (CLAUDE.md). Base hängt an der Hardware: Anfragen zu
--   Sticker-Pflanzen laufen mit Base-Kontingent (App-Review 3.1.4), sonst Free.
--   entitlements.tier = 'base' bleibt als manueller Override (z. B. Support).
-- * consume_ai_quota(): Prüfen + Reservieren in EINER Transaktion mit
--   Advisory-Lock je Nutzer. Ersetzt das nicht-atomare Zählen in quota.ts.
--   Nach dem KI-Call: finish_ai_usage() (Tokens + Kosten) oder release_ai_usage().
-- * Kosten als Integer in Mikro-Dollar (1 $ = 1.000.000).
-- * plant_species bekommt den KI-Cache je Art (Herkunft, Klima, Gießfaktoren),
--   ean_species den EAN-Cache, plant_chat_messages den Pflanzen-Dialog.
-- * Adaptiver Gießplan: _next_due() rechnet Gießen jetzt mit Jahreszeit,
--   Heizperiode und Licht (deterministisch, Faktoren je Art aus care_profile).

begin;

-- ============================================================
-- Stufen Free/Base
-- ============================================================

update public.entitlements set tier = 'base' where tier in ('basis', 'pro');
alter table public.entitlements drop constraint if exists entitlements_tier_check;
alter table public.entitlements
  add constraint entitlements_tier_check check (tier in ('free', 'base'));

-- Base gilt für Anfragen zu Sticker-Pflanzen (plants.slot_uuid gesetzt). Ohne
-- Pflanzenbezug (Briefing, Artbestimmung) zählt, ob der Haushalt ein
-- aktiviertes Paket hat. Keine globale Freischaltung per Code.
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
                          and p.slot_uuid is not null)
           then 'base' else 'free' end
    when exists(select 1 from public.household_members hm
                  join public.qr_packages qp on qp.household_id = hm.household_id
                 where hm.user_id = p_user_id)
    then 'base'
    else 'free'
  end;
$$;

revoke all on function public.ai_tier(uuid, uuid) from public;

-- ============================================================
-- ai_usage: neue Arten, Tokens, Kosten
-- ============================================================

alter table public.ai_usage drop constraint if exists ai_usage_kind_check;
alter table public.ai_usage
  add constraint ai_usage_kind_check check (kind in (
    'identify',    -- Artbestimmung / Etikett / EAN (Missbrauchsgrenze)
    'origin',      -- Artenprofil inkl. Herkunft (je Art einmal, gecacht)
    'care_query',  -- Alt: Plant.id-Gesundheitscheck, zählt wie diagnose
    'diagnose',    -- Foto-Diagnose (Sonnet)
    'chat',        -- Pflanzen-Dialog (Haiku)
    'briefing',    -- Übergabe-Briefing Gießvertretung
    'growth'       -- Wachstumsnotiz zum Zeitraffer
  ));

alter table public.ai_usage
  add column if not exists status             text not null default 'done'
    check (status in ('reserved', 'done')),
  add column if not exists model              text,
  add column if not exists input_tokens       int,
  add column if not exists output_tokens      int,
  add column if not exists cache_read_tokens  int,
  add column if not exists cache_write_tokens int,
  add column if not exists cost_usd_micros    bigint;

create index if not exists ai_usage_user_kind_called_idx
  on public.ai_usage (user_id, kind, called_at);

-- Kontingent-Topf je Art (care_query und diagnose teilen sich einen).
create or replace function public.ai_quota_bucket(p_kind text)
returns text
language sql
immutable
as $$
  select case p_kind
    when 'care_query' then 'diagnose'
    when 'origin'     then 'identify'
    else p_kind
  end;
$$;

-- Monatskontingente (Vorschlag CLAUDE.md, final mit Geldplan der Claude-App).
create or replace function public.ai_quota_limit(p_tier text, p_bucket text)
returns int
language sql
immutable
as $$
  select case p_bucket
    when 'chat'     then case p_tier when 'base' then 100 else 20 end
    when 'diagnose' then case p_tier when 'base' then 10  else 2  end
    when 'briefing' then case p_tier when 'base' then 20  else 4  end
    when 'growth'   then case p_tier when 'base' then 20  else 4  end
    -- Artbestimmung zählt laut Produktentscheid nicht; das ist nur Missbrauchsschutz.
    when 'identify' then case p_tier when 'base' then 200 else 50 end
    else 0
  end;
$$;

-- Monatsbeginn in deutscher Zeit
create or replace function public.ai_month_start(p_at timestamptz default now())
returns timestamptz
language sql
stable
as $$
  select date_trunc('month', p_at at time zone 'Europe/Berlin') at time zone 'Europe/Berlin';
$$;

-- Prüfen + reservieren, atomar. Nur service_role (Edge Functions).
create or replace function public.consume_ai_quota(
  p_user_id   uuid,
  p_kind      text,
  p_plant_id  uuid default null
)
returns table (
  allowed    boolean,
  usage_id   bigint,
  used       int,
  quota      int,
  resets_at  timestamptz,
  tier       text
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_bucket  text := public.ai_quota_bucket(p_kind);
  v_tier    text := public.ai_tier(p_user_id, p_plant_id);
  v_quota   int;
  v_used    int;
  v_since   timestamptz := public.ai_month_start(now());
  v_resets  timestamptz := public.ai_month_start(now() + interval '32 days');
  v_id      bigint;
begin
  v_quota := public.ai_quota_limit(v_tier, v_bucket);

  -- Parallele Anfragen desselben Nutzers serialisieren (Race-Condition).
  perform pg_advisory_xact_lock(hashtextextended('ai_quota:' || p_user_id::text, 0));

  select count(*) into v_used
    from public.ai_usage u
   where u.user_id = p_user_id
     and public.ai_quota_bucket(u.kind) = v_bucket
     and u.called_at >= v_since;

  if v_used >= v_quota then
    return query select false, null::bigint, v_used, v_quota, v_resets, v_tier;
    return;
  end if;

  insert into public.ai_usage (user_id, plant_id, kind, status)
  values (p_user_id, p_plant_id, p_kind, 'reserved')
  returning id into v_id;

  return query select true, v_id, v_used + 1, v_quota, v_resets, v_tier;
end;
$$;

create or replace function public.finish_ai_usage(
  p_usage_id           bigint,
  p_model              text,
  p_input_tokens       int,
  p_output_tokens      int,
  p_cache_read_tokens  int,
  p_cache_write_tokens int,
  p_cost_usd_micros    bigint
)
returns void
language sql
security definer
set search_path = public
as $$
  update public.ai_usage
     set status = 'done',
         model = p_model,
         input_tokens = p_input_tokens,
         output_tokens = p_output_tokens,
         cache_read_tokens = p_cache_read_tokens,
         cache_write_tokens = p_cache_write_tokens,
         cost_usd_micros = p_cost_usd_micros
   where id = p_usage_id;
$$;

-- KI-Call fehlgeschlagen -> Reservierung freigeben (zählt nicht).
create or replace function public.release_ai_usage(p_usage_id bigint)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.ai_usage where id = p_usage_id and status = 'reserved';
$$;

revoke all on function public.consume_ai_quota(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.finish_ai_usage(bigint, text, int, int, int, int, bigint) from public, anon, authenticated;
revoke all on function public.release_ai_usage(bigint) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, text, uuid) to service_role;
grant execute on function public.finish_ai_usage(bigint, text, int, int, int, int, bigint) to service_role;
grant execute on function public.release_ai_usage(bigint) to service_role;

-- Anzeige in der App: "noch 14 von 20 Fragen diesen Monat".
create or replace function public.ai_quota_status()
returns table (bucket text, used int, quota int, resets_at timestamptz, tier text)
language sql
stable
security definer
set search_path = public
as $$
  with t as (select public.ai_tier(auth.uid()) as tier),
       b(bucket) as (values ('chat'), ('diagnose'), ('briefing'), ('growth'))
  select b.bucket,
         (select count(*)::int from public.ai_usage u
           where u.user_id = auth.uid()
             and public.ai_quota_bucket(u.kind) = b.bucket
             and u.called_at >= public.ai_month_start(now())),
         public.ai_quota_limit(t.tier, b.bucket),
         public.ai_month_start(now() + interval '32 days'),
         t.tier
    from b cross join t
   where auth.uid() is not null;
$$;

revoke all on function public.ai_quota_status() from public, anon;
grant execute on function public.ai_quota_status() to authenticated;

-- ============================================================
-- KI-Cache je Art: Herkunft, Klima, Gießfaktoren
-- ============================================================

alter table public.plant_species
  add column if not exists native_regions   text[],   -- WGSRPD Level 2, z. B. {'82','83'}
  add column if not exists origin_summary   text,
  add column if not exists climate          jsonb,
  add column if not exists care_profile     jsonb,
  add column if not exists ai_model         text,
  add column if not exists ai_confidence    numeric,
  add column if not exists ai_generated_at  timestamptz;

create table if not exists public.ean_species (
  ean         text primary key check (ean ~ '^[0-9]{8,14}$'),
  species_id  uuid not null references public.plant_species(id) on delete cascade,
  label_text  text check (label_text is null or char_length(label_text) <= 500),
  created_at  timestamptz not null default now()
);

alter table public.ean_species enable row level security;
create policy ean_species_read_authenticated on public.ean_species
  for select to authenticated using (true);
-- Schreiben nur service_role (Edge Function label-scan).

-- ============================================================
-- Pflanzen-Dialog
-- ============================================================

create table if not exists public.plant_chat_messages (
  id            uuid primary key default gen_random_uuid(),
  plant_id      uuid not null references public.plants(id) on delete cascade,
  household_id  uuid not null references public.households(id) on delete cascade,
  user_id       uuid references auth.users(id) on delete set null,
  role          text not null check (role in ('user', 'assistant')),
  content       text not null check (char_length(content) <= 6000),
  created_at    timestamptz not null default now()
);

create index if not exists plant_chat_messages_plant_idx
  on public.plant_chat_messages (plant_id, created_at desc);

alter table public.plant_chat_messages enable row level security;
create policy plant_chat_messages_select_members on public.plant_chat_messages
  for select using (public.is_household_member(household_id));
-- Schreiben nur service_role (Edge Function plant-chat).

-- Foto-Diagnose legt Bilder im Verlauf ab.
alter table public.plant_photos drop constraint if exists plant_photos_source_check;
alter table public.plant_photos
  add constraint plant_photos_source_check check (source in ('nfc', 'skip', 'diagnose'));

-- ============================================================
-- Adaptiver Gießplan (deterministisch)
-- ============================================================
--
-- Intervall = Basis × Jahreszeit × Heizperiode × Licht, gerundet, 1..60 Tage.
--   Basis:       plants.water_interval_days (Nutzer) > care_profile.water_days_base
--                (KI je Art) > plant_species.water_interval_days > 7
--   Jahreszeit:  care_profile.season_factor.{winter,spring,summer,autumn}
--                Standard 1.5 / 1.0 / 0.8 / 1.15 (Winterruhe = seltener)
--   Heizperiode: 15.10.–15.4., care_profile.heating_factor, Standard 0.9
--                (trockene Heizungsluft = etwas öfter)
--   Licht:       plants.light_condition direct 0.85 · bright 0.95 · medium 1.0 · low 1.15
-- Ampel 🟢/🟡/🔴 bleibt die Anzeige von next_water_due_at im Client.

create or replace function public.water_interval_days(p_plant_id uuid, p_at timestamptz)
returns int
language sql
stable
security definer
set search_path = public
as $$
  with x as (
    select
      coalesce(p.water_interval_days::numeric,
               (s.care_profile->>'water_days_base')::numeric,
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
  select greatest(1, least(60, round(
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
  from x;
$$;

revoke all on function public.water_interval_days(uuid, timestamptz) from public;
grant execute on function public.water_interval_days(uuid, timestamptz) to authenticated;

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

commit;

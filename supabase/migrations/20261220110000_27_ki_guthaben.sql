-- 27: KI-Guthaben (In-App-Kauf, Verbrauchsartikel)
-- Pakete 100 / 220 / 340 Punkte, Guthaben verfällt nicht (Entscheidung Felix 20.12.2026).
-- Ist das Monatskontingent eines Topfes aufgebraucht, zahlt consume_ai_quota mit Punkten:
-- Assistent, Übergabe, Wachstumsnotiz 1 Punkt; Fotoanalyse und Artbestimmung 3 Punkte.
-- Schlägt der KI-Aufruf fehl, erstattet release_ai_usage die Punkte. Käufe schreibt nur die
-- Edge Function "credits" nach Prüfung der signierten StoreKit-Transaktion (idempotent je
-- transaction_id); Erstattungen durch Apple buchen die Punkte zurück.

create table if not exists public.ai_credits (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  balance     int not null default 0 check (balance >= 0),
  updated_at  timestamptz not null default now()
);

create table if not exists public.ai_credit_ledger (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  delta       int not null,
  reason      text not null check (reason in ('kauf', 'nutzung', 'erstattung', 'rueckbuchung', 'gutschrift')),
  ref         text,
  created_at  timestamptz not null default now()
);
create index if not exists ai_credit_ledger_user_idx on public.ai_credit_ledger (user_id, created_at desc);

create table if not exists public.credit_purchases (
  transaction_id           text primary key,
  original_transaction_id  text,
  user_id                  uuid not null references auth.users(id) on delete cascade,
  product_id               text not null,
  points                   int not null check (points > 0),
  environment              text not null check (environment in ('Production', 'Sandbox', 'Xcode', 'LocalTesting')),
  purchased_at             timestamptz not null,
  price_micros             bigint,
  currency                 text,
  storefront               text,
  revoked_at               timestamptz,
  created_at               timestamptz not null default now()
);
create index if not exists credit_purchases_user_idx on public.credit_purchases (user_id, created_at desc);

alter table public.ai_credits enable row level security;
alter table public.ai_credit_ledger enable row level security;
alter table public.credit_purchases enable row level security;
drop policy if exists ai_credits_own on public.ai_credits;
create policy ai_credits_own on public.ai_credits for select to authenticated using (user_id = auth.uid());
drop policy if exists ai_credit_ledger_own on public.ai_credit_ledger;
create policy ai_credit_ledger_own on public.ai_credit_ledger for select to authenticated using (user_id = auth.uid());
drop policy if exists credit_purchases_own on public.credit_purchases;
create policy credit_purchases_own on public.credit_purchases for select to authenticated using (user_id = auth.uid());

grant select on public.ai_credits, public.ai_credit_ledger, public.credit_purchases to authenticated;

alter table public.ai_usage add column if not exists paid_points int not null default 0;

create or replace function public.ai_point_cost(p_bucket text)
returns int
language sql
immutable
as $$
  select case p_bucket when 'diagnose' then 3 when 'identify' then 3 else 1 end;
$$;

-- ------------------------------------------------------------
-- Kontingent prüfen, sonst mit Punkten zahlen
-- ------------------------------------------------------------
drop function if exists public.consume_ai_quota(uuid, text, uuid);
create function public.consume_ai_quota(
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
  tier       text,
  paid       boolean,
  credits    int,
  cost       int
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_bucket   text := public.ai_quota_bucket(p_kind);
  v_tier     text := public.ai_tier(p_user_id, p_plant_id);
  v_quota    int;
  v_used     int;
  v_since    timestamptz := public.ai_month_start(now());
  v_resets   timestamptz := public.ai_month_start(now() + interval '32 days');
  v_id       bigint;
  v_cost     int := public.ai_point_cost(v_bucket);
  v_balance  int;
begin
  v_quota := public.ai_quota_limit(v_tier, v_bucket);

  perform pg_advisory_xact_lock(hashtextextended('ai_quota:' || p_user_id::text, 0));

  select count(*) into v_used
    from public.ai_usage u
   where u.user_id = p_user_id
     and public.ai_quota_bucket(u.kind) = v_bucket
     and u.called_at >= v_since
     and u.paid_points = 0;

  select c.balance into v_balance from public.ai_credits c where c.user_id = p_user_id for update;
  v_balance := coalesce(v_balance, 0);

  if v_used < v_quota then
    insert into public.ai_usage (user_id, plant_id, kind, status)
    values (p_user_id, p_plant_id, p_kind, 'reserved')
    returning id into v_id;
    return query select true, v_id, v_used + 1, v_quota, v_resets, v_tier, false, v_balance, 0;
    return;
  end if;

  if v_balance >= v_cost then
    update public.ai_credits c set balance = c.balance - v_cost, updated_at = now() where c.user_id = p_user_id;
    insert into public.ai_usage (user_id, plant_id, kind, status, paid_points)
    values (p_user_id, p_plant_id, p_kind, 'reserved', v_cost)
    returning id into v_id;
    insert into public.ai_credit_ledger (user_id, delta, reason, ref)
    values (p_user_id, -v_cost, 'nutzung', v_bucket || ':' || v_id);
    return query select true, v_id, v_used, v_quota, v_resets, v_tier, true, v_balance - v_cost, v_cost;
    return;
  end if;

  return query select false, null::bigint, v_used, v_quota, v_resets, v_tier, false, v_balance, v_cost;
end;
$$;

-- Fehlgeschlagener KI-Aufruf: Reservierung löschen und bezahlte Punkte erstatten.
create or replace function public.release_ai_usage(p_usage_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row record;
begin
  delete from public.ai_usage u
   where u.id = p_usage_id and u.status = 'reserved'
  returning u.user_id, u.paid_points, u.kind into v_row;
  if v_row.user_id is not null and v_row.paid_points > 0 then
    insert into public.ai_credits as c (user_id, balance) values (v_row.user_id, v_row.paid_points)
      on conflict (user_id) do update set balance = c.balance + excluded.balance, updated_at = now();
    insert into public.ai_credit_ledger (user_id, delta, reason, ref)
    values (v_row.user_id, v_row.paid_points, 'erstattung', public.ai_quota_bucket(v_row.kind) || ':' || p_usage_id);
  end if;
end;
$$;

revoke all on function public.consume_ai_quota(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.release_ai_usage(bigint) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, text, uuid) to service_role;
grant execute on function public.release_ai_usage(bigint) to service_role;

-- ------------------------------------------------------------
-- Käufe gutschreiben und zurückbuchen (nur service_role)
-- ------------------------------------------------------------
create or replace function public.grant_credit_purchase(
  p_user_id        uuid,
  p_transaction_id text,
  p_original_id    text,
  p_product_id     text,
  p_points         int,
  p_environment    text,
  p_purchased_at   timestamptz,
  p_price_micros   bigint,
  p_currency       text,
  p_storefront     text
)
returns table (granted boolean, balance int)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_inserted boolean;
  v_balance  int;
begin
  insert into public.credit_purchases (
    transaction_id, original_transaction_id, user_id, product_id, points, environment,
    purchased_at, price_micros, currency, storefront)
  values (
    p_transaction_id, p_original_id, p_user_id, p_product_id, p_points, p_environment,
    p_purchased_at, p_price_micros, p_currency, p_storefront)
  on conflict (transaction_id) do nothing
  returning true into v_inserted;

  if coalesce(v_inserted, false) then
    insert into public.ai_credits as c (user_id, balance) values (p_user_id, p_points)
      on conflict (user_id) do update set balance = c.balance + excluded.balance, updated_at = now();
    insert into public.ai_credit_ledger (user_id, delta, reason, ref)
    values (p_user_id, p_points, 'kauf', p_transaction_id);
  end if;

  select c.balance into v_balance from public.ai_credits c where c.user_id = p_user_id;
  return query select coalesce(v_inserted, false), coalesce(v_balance, 0);
end;
$$;

create or replace function public.revoke_credit_purchase(p_transaction_id text, p_revoked_at timestamptz)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row record;
begin
  update public.credit_purchases p
     set revoked_at = coalesce(p_revoked_at, now())
   where p.transaction_id = p_transaction_id and p.revoked_at is null
  returning p.user_id, p.points into v_row;
  if v_row.user_id is null then
    return false;
  end if;
  update public.ai_credits c
     set balance = greatest(0, c.balance - v_row.points), updated_at = now()
   where c.user_id = v_row.user_id;
  insert into public.ai_credit_ledger (user_id, delta, reason, ref)
  values (v_row.user_id, -v_row.points, 'rueckbuchung', p_transaction_id);
  return true;
end;
$$;

revoke all on function public.grant_credit_purchase(uuid, text, text, text, int, text, timestamptz, bigint, text, text) from public, anon, authenticated;
revoke all on function public.revoke_credit_purchase(text, timestamptz) from public, anon, authenticated;
grant execute on function public.grant_credit_purchase(uuid, text, text, text, int, text, timestamptz, bigint, text, text) to service_role;
grant execute on function public.revoke_credit_purchase(text, timestamptz) to service_role;

-- Anzeige in der App
create or replace function public.ai_credit_balance()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select c.balance from public.ai_credits c where c.user_id = auth.uid()), 0);
$$;

revoke all on function public.ai_credit_balance() from public, anon;
grant execute on function public.ai_credit_balance() to authenticated;

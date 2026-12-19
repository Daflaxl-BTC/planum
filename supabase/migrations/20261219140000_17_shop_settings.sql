-- Migration 17: Einstellungen des Shops (Amazon-Partner-ID).
--
-- Die Partner-ID ist kein Geheimnis (sie steht in jedem Partnerlink), gehört aber nicht in den Code:
-- So lässt sie sich ohne neuen Build setzen. Für die native App wird sie getrennt freigeschaltet,
-- weil Amazon Käufe aus einer mobilen App erst vergütet, wenn die App im Partnerkonto freigegeben ist.
--
-- Setzen (durch Felix, per SQL):
--   update public.shop_settings set amazon_partner_tag = 'deine-id-21', updated_at = now();
-- Nach Freigabe der App im Partnerkonto:
--   update public.shop_settings set amazon_tag_in_app = true, updated_at = now();

create table if not exists public.shop_settings (
  id                 boolean primary key default true check (id),
  amazon_partner_tag text check (amazon_partner_tag is null or amazon_partner_tag ~ '^[a-z0-9][a-z0-9-]{0,60}-21$'),
  amazon_tag_in_app  boolean not null default false,
  updated_at         timestamptz not null default now()
);

insert into public.shop_settings (id) values (true) on conflict (id) do nothing;

alter table public.shop_settings enable row level security;

-- Nur lesen, und nur für angemeldete Nutzer; geschrieben wird ausschließlich per SQL/Service-Role.
drop policy if exists shop_settings_select_authenticated on public.shop_settings;
create policy shop_settings_select_authenticated
  on public.shop_settings for select
  using (auth.role() = 'authenticated');

revoke all on public.shop_settings from anon, authenticated;
grant select on public.shop_settings to authenticated;

-- Rückbau, falls nötig:
--   drop table if exists public.shop_settings;

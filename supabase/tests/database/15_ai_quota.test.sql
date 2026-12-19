-- pgTAP: atomare KI-Kontingente + adaptiver Gießplan (Migration 15)
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c3', 'free@t15.example.test'),
  ('00000000-0000-0000-0000-0000000000d4', 'base@t15.example.test');

create temp table fx as
select
  (select household_id from public.household_members
    where user_id = '00000000-0000-0000-0000-0000000000c3') as hh_free,
  (select household_id from public.household_members
    where user_id = '00000000-0000-0000-0000-0000000000d4') as hh_base;

-- Base-Haushalt hat ein aktiviertes Paket mit einer Sticker-Pflanze
insert into public.qr_packages (id, code, slot_count, household_id)
select '66666666-6666-4666-8666-666666666666'::uuid, 'PLNM-PGTAP-0015', 1, hh_base from fx;
insert into public.qr_slots (uuid, package_id)
values ('77777777-7777-4777-8777-777777777777', '66666666-6666-4666-8666-666666666666');

insert into public.plant_species (id, scientific_name, water_interval_days, care_profile)
values ('88888888-8888-4888-8888-888888888888', 'Testus plantus', 10,
        '{"water_days_base": 8, "season_factor": {"winter": 2.0, "summer": 0.5}, "heating_factor": 1.0}');

insert into public.plants (id, user_id, household_id, slot_uuid, species_id, nickname)
select '99999999-9999-4999-8999-999999999999', '00000000-0000-0000-0000-0000000000d4', hh_base,
       '77777777-7777-4777-8777-777777777777', '88888888-8888-4888-8888-888888888888', 'Sticker-Pflanze'
from fx;
insert into public.plants (id, user_id, household_id, nickname)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-0000000000c3', hh_free, 'Ohne Sticker'
from fx;

-- ---------------------------------------------------------------
-- Stufen
-- ---------------------------------------------------------------
select is(public.ai_tier('00000000-0000-0000-0000-0000000000c3'), 'free', 'ohne Paket -> free');
select is(public.ai_tier('00000000-0000-0000-0000-0000000000d4'), 'base', 'Haushalt mit Paket -> base');
select is(public.ai_tier('00000000-0000-0000-0000-0000000000d4', '99999999-9999-4999-8999-999999999999'),
          'base', 'Sticker-Pflanze -> base');
select is(public.ai_tier('00000000-0000-0000-0000-0000000000c3', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
          'free', 'Pflanze ohne Sticker -> free');

-- ---------------------------------------------------------------
-- Kontingent Free: 2 Diagnosen, dritte abgelehnt; care_query zählt mit
-- ---------------------------------------------------------------
select is((select allowed from public.consume_ai_quota('00000000-0000-0000-0000-0000000000c3', 'diagnose')),
          true, 'Diagnose 1 erlaubt');
select is((select allowed from public.consume_ai_quota('00000000-0000-0000-0000-0000000000c3', 'care_query')),
          true, 'care_query (alt) zählt in denselben Topf');
create temp table q3 as select * from public.consume_ai_quota('00000000-0000-0000-0000-0000000000c3', 'diagnose');
select is((select allowed from q3), false, 'Diagnose 3 abgelehnt (Free = 2)');
select is((select quota from q3), 2, 'Free-Quote Diagnose = 2');
select ok((select resets_at from q3) > now(), 'resets_at in der Zukunft');

-- Freigabe nach Fehler zählt nicht
create temp table c1 as select * from public.consume_ai_quota('00000000-0000-0000-0000-0000000000c3', 'chat');
select is((select used from c1), 1, 'Chat 1 reserviert');
select public.release_ai_usage((select usage_id from c1));
select is((select used from public.consume_ai_quota('00000000-0000-0000-0000-0000000000c3', 'chat')),
          1, 'nach release wieder bei 1');

-- finish schreibt Kosten
create temp table c2 as select * from public.consume_ai_quota('00000000-0000-0000-0000-0000000000c3', 'chat');
select public.finish_ai_usage((select usage_id from c2), 'claude-haiku-5-5', 900, 120, 800, 0, 228);
select is((select cost_usd_micros from public.ai_usage where id = (select usage_id from c2)), 228::bigint,
          'Kosten in Mikro-Dollar gespeichert');
select is((select status from public.ai_usage where id = (select usage_id from c2)), 'done', 'Status done');

-- Base-Quote für Sticker-Pflanze
select is((select quota from public.consume_ai_quota('00000000-0000-0000-0000-0000000000d4', 'diagnose',
                                                     '99999999-9999-4999-8999-999999999999')),
          10, 'Base-Quote Diagnose = 10');

-- Clients dürfen nicht direkt reservieren
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}', true);
select throws_ok($$ select * from public.consume_ai_quota('00000000-0000-0000-0000-0000000000c3', 'chat') $$,
                 '42501', null, 'consume_ai_quota für Clients gesperrt');
select is((select used from public.ai_quota_status() where bucket = 'chat'), 2, 'Status zeigt 2 Chats');
select set_config('role', 'postgres', true);

-- ---------------------------------------------------------------
-- Adaptiver Gießplan
-- ---------------------------------------------------------------
-- Basis 8 (care_profile) × Winter 2.0 × Heizung 1.0 = 16
select is(public.water_interval_days('99999999-9999-4999-8999-999999999999', '2027-01-15 12:00+01'),
          16, 'Winter: 8 × 2.0 = 16 Tage');
-- Sommer: 8 × 0.5 = 4
select is(public.water_interval_days('99999999-9999-4999-8999-999999999999', '2027-07-15 12:00+02'),
          4, 'Sommer: 8 × 0.5 = 4 Tage');
-- Ohne Art: 7 × Frühling 1.0 × Heizung 0.9 (1.4.) = 6.3 -> 6
select is(public.water_interval_days('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2027-04-01 12:00+02'),
          6, 'Standard im April mit Heizperiode: 6 Tage');
-- Nutzer-Intervall hat Vorrang vor KI-Basis
update public.plants set water_interval_days = 3 where id = '99999999-9999-4999-8999-999999999999';
select is(public.water_interval_days('99999999-9999-4999-8999-999999999999', '2027-05-20 12:00+02'),
          3, 'Nutzer-Intervall 3 × Frühling 1.0 = 3');

select * from finish();
rollback;

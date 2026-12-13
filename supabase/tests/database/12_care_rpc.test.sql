-- pgTAP: Pflege-RPCs + Gießvertretung (Migration 12)
-- Ausführen: supabase start && supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

-- ---------------------------------------------------------------
-- Fixtures: Besitzerin (owner), Fremder (stranger), ein Paket mit Slots
-- ---------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@t12.example.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'stranger@t12.example.test');

create temp table fx as
select
  (select household_id from public.household_members
    where user_id = '00000000-0000-0000-0000-0000000000a1') as hh,
  '11111111-1111-4111-8111-000000000012'::uuid as slot_plant,
  '22222222-2222-4222-8222-000000000012'::uuid as slot_free,
  '33333333-3333-4333-8333-333333333333'::uuid as slot_unknown;
grant select on fx to anon, authenticated;

insert into public.qr_packages (id, code, slot_count, household_id)
select '44444444-4444-4444-8444-000000000012', 'PLNM-PGTAP-0012', 2, hh from fx;
insert into public.qr_slots (uuid, package_id)
select slot_plant, '44444444-4444-4444-8444-000000000012'::uuid from fx
union all
select slot_free,  '44444444-4444-4444-8444-000000000012'::uuid from fx;

insert into public.plants (id, user_id, household_id, slot_uuid, nickname, water_interval_days)
select '55555555-5555-4555-8555-000000000012', '00000000-0000-0000-0000-0000000000a1', hh, slot_plant, 'Monstera', 5
from fx;

-- Helfer zum Rollenwechsel
create or replace function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create or replace function pg_temp.as_anon() returns void language sql as $$
  select set_config('role', 'anon', true),
         set_config('request.jwt.claims', '{"role":"anon"}', true);
$$;
create or replace function pg_temp.as_admin() returns void language sql as $$
  select set_config('role', 'postgres', true),
         set_config('request.jwt.claims', '', true);
$$;

-- ---------------------------------------------------------------
-- 1. Slot-Status
-- ---------------------------------------------------------------
select pg_temp.as_anon();
select is((select status from public.log_care_via_slot((select slot_unknown from fx))),
          'unknown', 'unbekannter Slot -> unknown');
select is((select status from public.log_care_via_slot((select slot_free from fx))),
          'not_registered', 'freier Slot -> not_registered');

-- ---------------------------------------------------------------
-- 2. Fremde ohne Vertretung
-- ---------------------------------------------------------------
select is((select status from public.log_care_via_slot((select slot_plant from fx))),
          'needs_join', 'anon ohne Vertretung -> needs_join');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
select is((select status from public.log_care_via_slot((select slot_plant from fx))),
          'needs_join', 'fremder Nutzer ohne Vertretung -> needs_join');
select is((select count(*)::int from public.guest_plant_view((select slot_plant from fx))),
          0, 'Gastansicht ohne Vertretung leer');
select throws_ok(
  $$ select * from public.log_care('55555555-5555-4555-8555-000000000012', 'water') $$,
  '42501', null, 'log_care für Fremde verboten');

-- ---------------------------------------------------------------
-- 3. Mitglied gießt per Sticker
-- ---------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
create temp table r1 as select * from public.log_care_via_slot((select slot_plant from fx));
select is((select status from r1), 'logged', 'Mitglied -> logged');
select is((select is_guest from r1), false, 'Mitglied ist kein Gast');
select is((select plant_id from r1), '55555555-5555-4555-8555-000000000012'::uuid, 'Mitglied bekommt plant_id');
select ok((select next_due_at from r1) = now() + make_interval(days => public.water_interval_days(
            '55555555-5555-4555-8555-000000000012', now())),
          'next_water_due_at = jetzt + adaptives Intervall (Basis 5)');
select is((select source from public.care_logs where id = (select log_id from r1)), 'nfc', 'Quelle nfc');

-- Undo-Tabelle ist für Clients unsichtbar
select throws_ok($$ select * from public.care_log_undo $$, '42501', null,
                 'care_log_undo nicht direkt lesbar');

-- Doppel-Gießen wird abgefangen
select is((select status from public.log_care_via_slot((select slot_plant from fx))),
          'recently_logged', 'zweiter Tap -> recently_logged');

-- Undo mit falschem Token scheitert, mit richtigem klappt und stellt Werte zurück
select is(public.undo_care_log((select log_id from r1), gen_random_uuid()), false, 'Undo mit falschem Token -> false');
select is(public.undo_care_log((select log_id from r1), (select undo_token from r1)), true, 'Undo mit Token -> true');
select pg_temp.as_admin();
select is((select count(*)::int from public.care_logs where plant_id = '55555555-5555-4555-8555-000000000012'), 0, 'Log nach Undo gelöscht');
select is((select next_water_due_at from public.plants where id = '55555555-5555-4555-8555-000000000012'),
          null, 'Fälligkeit nach Undo zurückgesetzt');

-- In-App-Loggen
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select status from public.log_care('55555555-5555-4555-8555-000000000012', 'fertilize')),
          'logged', 'log_care in der App -> logged');

-- ---------------------------------------------------------------
-- 4. Gießvertretung
-- ---------------------------------------------------------------
insert into public.care_covers (household_id, starts_at, ends_at, created_by, briefing)
select hh, now() - interval '1 hour', now() + interval '7 days',
       '00000000-0000-0000-0000-0000000000a1', 'Monstera nur gießen, wenn Erde trocken.'
from fx;

select pg_temp.as_anon();
select is((select briefing from public.guest_plant_view((select slot_plant from fx))),
          'Monstera nur gießen, wenn Erde trocken.', 'Gastansicht zeigt Briefing');
create temp table r2 as
  select * from public.log_care_via_slot((select slot_plant from fx), 'water', '  Anna  ', 'Erde war trocken');
select is((select status from r2), 'logged', 'Gast im Fenster -> logged');
select is((select is_guest from r2), true, 'Gast markiert');
select is((select plant_id from r2), null, 'Gast bekommt keine plant_id');
select is(public.annotate_care_log((select log_id from r2), (select undo_token from r2), 'Anna B.', null),
          true, 'Gast kann Namen nachtragen');
select throws_ok(
  $$ select * from public.log_care_via_slot('11111111-1111-4111-8111-000000000012', 'repot') $$,
  '42501', null, 'Gast darf nicht umtopfen');
select is((select status from public.log_care_via_slot((select slot_plant from fx), 'water', null, null, true)),
          'rate_limited', 'zweiter Gast-Tap in 30 min -> rate_limited (auch mit force)');

select pg_temp.as_admin();
select is((select guest_name from public.care_logs where id = (select log_id from r2)), 'Anna B.', 'Name nachgetragen');
select is((select user_id from public.care_logs where id = (select log_id from r2)), null, 'Gast-Log ohne user_id');

-- Gäste sehen keine Logs direkt
select pg_temp.as_anon();
select is((select count(*)::int from public.care_logs), 0, 'anon sieht keine care_logs');

-- Vertretung beendet -> wieder needs_join
select pg_temp.as_admin();
update public.care_covers set ends_at = now() - interval '1 second', starts_at = now() - interval '2 hours';
select pg_temp.as_anon();
select is((select status from public.log_care_via_slot((select slot_plant from fx), 'mist')),
          'needs_join', 'nach Ende der Vertretung -> needs_join');

select * from finish();
rollback;

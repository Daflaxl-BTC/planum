-- pgTAP: Kontolöschung (Migration 14)
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a@t14.example.test'),  -- Owner, teilt Haushalt mit B
  ('00000000-0000-0000-0000-0000000000b2', 'b@t14.example.test'),
  ('00000000-0000-0000-0000-0000000000c3', 'c@t14.example.test');  -- allein

create temp table fx as select
  (select household_id from household_members where user_id = '00000000-0000-0000-0000-0000000000a1') as hh_a,
  (select household_id from household_members where user_id = '00000000-0000-0000-0000-0000000000c3') as hh_c;

insert into household_members (household_id, user_id, role)
select hh_a, '00000000-0000-0000-0000-0000000000b2', 'member' from fx;

insert into plants (id, user_id, household_id, nickname)
select 'a1a1a1a1-0000-4000-8000-000000000001', '00000000-0000-0000-0000-0000000000a1', hh_a, 'Geteilte Pflanze' from fx;
insert into care_logs (plant_id, user_id, action)
values ('a1a1a1a1-0000-4000-8000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'water');
insert into plant_photos (plant_id, household_id, user_id, image_url, source, status)
select 'a1a1a1a1-0000-4000-8000-000000000001', hh_a, '00000000-0000-0000-0000-0000000000a1', 'x', 'nfc', 'confirmed' from fx;

insert into qr_packages (id, code, slot_count, household_id)
select 'c3c3c3c3-0000-4000-8000-000000000001'::uuid, 'PLNM-PGTAP-0014', 1, hh_c from fx;
insert into qr_slots (uuid, package_id, claimed_by, claimed_at)
values ('c3c3c3c3-0000-4000-8000-0000000000aa', 'c3c3c3c3-0000-4000-8000-000000000001',
        '00000000-0000-0000-0000-0000000000c3', now());
insert into plants (id, user_id, household_id, slot_uuid, nickname)
select 'c3c3c3c3-0000-4000-8000-000000000002', '00000000-0000-0000-0000-0000000000c3', hh_c,
       'c3c3c3c3-0000-4000-8000-0000000000aa', 'Solo-Pflanze' from fx;

-- A: geteilter Haushalt -> Übertrag an B
select public.reassign_before_account_deletion('00000000-0000-0000-0000-0000000000a1');
select is((select user_id from plants where id = 'a1a1a1a1-0000-4000-8000-000000000001'),
          '00000000-0000-0000-0000-0000000000b2'::uuid, 'Pflanze an Erbe übertragen');
select is((select user_id from care_logs where plant_id = 'a1a1a1a1-0000-4000-8000-000000000001'),
          '00000000-0000-0000-0000-0000000000b2'::uuid, 'Log an Erbe übertragen');
select is((select user_id from plant_photos where plant_id = 'a1a1a1a1-0000-4000-8000-000000000001'),
          '00000000-0000-0000-0000-0000000000b2'::uuid, 'Foto an Erbe übertragen');
select is((select role from household_members where user_id = '00000000-0000-0000-0000-0000000000b2'
             and household_id = (select hh_a from fx)), 'owner', 'Erbe wird Owner');
select is((select count(*)::int from public.purge_solo_households('00000000-0000-0000-0000-0000000000a1')),
          0, 'geteilter Haushalt wird nicht gelöscht');
select lives_ok($$ delete from auth.users where id = '00000000-0000-0000-0000-0000000000a1' $$,
                'Auth-User löschbar (created_by nullable)');
select ok(exists(select 1 from plants where id = 'a1a1a1a1-0000-4000-8000-000000000001'), 'geteilte Pflanze bleibt');

-- C: allein -> Haushalt weg, Paket wieder frei
select is((select array_agg(x) from public.purge_solo_households('00000000-0000-0000-0000-0000000000c3') x),
          array[(select hh_c from fx)], 'Solo-Haushalt geliefert');
select ok(not exists(select 1 from plants where id = 'c3c3c3c3-0000-4000-8000-000000000002'), 'Solo-Pflanze gelöscht');
select is((select household_id from qr_packages where id = 'c3c3c3c3-0000-4000-8000-000000000001'), null,
          'Paket wieder aktivierbar');
select is((select claimed_by from qr_slots where uuid = 'c3c3c3c3-0000-4000-8000-0000000000aa'), null, 'Slot frei');

select * from finish();
rollback;

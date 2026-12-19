-- Demo-Zugang für App Review (Apple) und Google Play.
--
-- Vorher (Felix, nicht im Repo):
--   1. Supabase Dashboard → Authentication → Add user: E-Mail + Passwort aus dem Passwortmanager,
--      "Auto Confirm User" an. Zugangsdaten nur in App Store Connect / Play Console + Passwortmanager.
--   2. Unten v_email ersetzen, dann im SQL Editor ausführen. Idempotent: ein zweiter Lauf legt
--      nichts doppelt an.
--
-- Ergebnis: Haushalt mit aktiviertem Base-Paket (10 Slots), 3 Sticker-Pflanzen mit Pflegeverlauf,
-- 1 Pflanze ohne Sticker. Prüfer sehen Dashboard, Ampel, Pflanzenseite, KI-Chat und Vertretung,
-- ohne einen NFC-Sticker zu besitzen. Der Paketcode beginnt mit PLNM-REVIEW: Daran erkennt die App
-- den Vorführmodus und zeigt unter „Sticker“ den Abschnitt „Demo-Sticker“, der Profil- und Gieß-Tap
-- für jede Sticker-Pflanze sowie einen freien Sticker auslöst (app/src/lib/household.js, demoSlots).

do $$
declare
  v_email   text := 'REVIEW_EMAIL_HIER';
  v_user    uuid;
  v_hh      uuid;
  v_pkg     uuid;
  v_slots   uuid[];
  v_plant   uuid;
  v_species uuid;
  r         record;
  i         int := 0;
begin
  select id into v_user from auth.users where lower(email) = lower(v_email);
  if v_user is null then
    raise exception 'Auth-User % fehlt – erst im Dashboard anlegen', v_email;
  end if;

  select household_id into v_hh
    from public.household_members
   where user_id = v_user and role = 'owner'
   order by joined_at limit 1;
  if v_hh is null then
    raise exception 'Kein Owner-Haushalt für % (handle_new_user gelaufen?)', v_email;
  end if;
  update public.households set name = 'Demo-Haushalt' where id = v_hh;

  if exists (select 1 from public.plants where household_id = v_hh and nickname = 'Monstera im Wohnzimmer') then
    raise notice 'Demo-Daten existieren schon – nichts zu tun.';
    return;
  end if;

  insert into public.qr_packages (code, slot_count, household_id, redeemed_by, redeemed_at)
  values ('PLNM-REVIEW-' || upper(substr(encode(gen_random_bytes(3), 'hex'), 1, 6)), 10, v_hh, v_user, now())
  returning id into v_pkg;
  insert into public.qr_slots (package_id) select v_pkg from generate_series(1, 10);
  select array_agg(uuid order by created_at, uuid) into v_slots from public.qr_slots where package_id = v_pkg;

  insert into public.plant_species (scientific_name, common_name_de, common_name_en, water_interval_days,
                                    fertilize_interval_days, repot_interval_months, light_requirement, emoji)
  values ('Monstera deliciosa', 'Fensterblatt', 'Swiss cheese plant', 7, 14, 24, 'bright', '🌿'),
         ('Ocimum basilicum', 'Basilikum', 'Basil', 2, 14, 12, 'direct', '🌿'),
         ('Solanum lycopersicum', 'Tomate', 'Tomato', 2, 7, 12, 'direct', '🍅')
  on conflict (scientific_name) do nothing;

  for r in
    select * from (values
      ('Monstera deliciosa',   'Monstera im Wohnzimmer', 'Wohnzimmer, Ostfenster', 'bright', 6, true),
      ('Ocimum basilicum',     'Küchenbasilikum',        'Küche, Fensterbank',     'direct', 1, true),
      ('Solanum lycopersicum', 'Balkontomate',           'Wintergarten',           'direct', 3, true),
      ('Monstera deliciosa',   'Ableger ohne Sticker',   'Büro',                   'low',    4, false)
    ) as t(sci, nick, loc, light, last_water_days, with_sticker)
  loop
    i := i + 1;
    select id into v_species from public.plant_species where scientific_name = r.sci;
    insert into public.plants (user_id, household_id, species_id, nickname, location, light_condition,
                               slot_uuid, last_watered_at)
    values (v_user, v_hh, v_species, r.nick, r.loc, r.light,
            case when r.with_sticker then v_slots[i] end, now() - make_interval(days => r.last_water_days))
    returning id into v_plant;

    -- Verlauf der letzten drei Wochen
    insert into public.care_logs (plant_id, user_id, action, logged_at, source)
    select v_plant, v_user, 'water', now() - make_interval(days => d), 'app'
      from generate_series(r.last_water_days, 21, greatest(r.last_water_days, 3)) d;
    insert into public.care_logs (plant_id, user_id, action, logged_at, source)
    values (v_plant, v_user, 'fertilize', now() - interval '12 days', 'app');

    update public.plants
       set next_water_due_at = public._next_due(v_plant, 'water', last_watered_at),
           last_fertilized_at = now() - interval '12 days',
           next_fertilize_due_at = public._next_due(v_plant, 'fertilize', now() - interval '12 days')
     where id = v_plant;
  end loop;

  raise notice 'Demo-Haushalt % mit 4 Pflanzen angelegt (3 mit Sticker-Slot).', v_hh;
  raise notice 'Freie Demo-Slot-URL zum Testen der Registrierung: https://www.planumplants.de/p/%', v_slots[5];
end $$;

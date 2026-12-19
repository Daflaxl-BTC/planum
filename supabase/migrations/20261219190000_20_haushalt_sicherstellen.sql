-- Migration 20: Jedes Konto hat ein Profil und einen Haushalt.
--
-- Befund 19.12.2026: Ein Konto vom 24.04.2026 entstand, bevor handle_new_user Profil und
-- Haushalt anlegte. Es hatte beides nicht, und jedes Anlegen einer Pflanze scheiterte am
-- Trigger plants_default_household ("is not a member of any household").
--
-- 1. ensure_household_for(uid): legt Profil und Haushalt an, falls sie fehlen (idempotent).
-- 2. ensure_my_household(): dasselbe für den angemeldeten Nutzer, aufrufbar aus der App.
-- 3. Nachtrag für alle bestehenden Konten ohne Profil oder Haushalt.
--
-- Der Trigger plants_default_household bleibt unverändert: Ein dort angelegter Haushalt wäre für
-- die RLS-Prüfung desselben Inserts noch unsichtbar (geprüft mit PGlite). Die App holt den
-- Haushalt deshalb vorab über ensure_my_household (lib/household.js).

create or replace function public.ensure_household_for(p_uid uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hid uuid;
  v_email text;
begin
  select u.email into v_email from auth.users u where u.id = p_uid;
  if not found then
    raise exception 'unknown user %', p_uid using errcode = '23503';
  end if;

  insert into public.profiles (id, email) values (p_uid, v_email)
  on conflict (id) do nothing;

  select hm.household_id into v_hid
    from public.household_members hm
   where hm.user_id = p_uid
   order by hm.joined_at asc
   limit 1;
  if v_hid is not null then
    return v_hid;
  end if;

  insert into public.households (name, created_by)
  values (coalesce(nullif(split_part(v_email, '@', 1), ''), 'Mein') || 's Haushalt', p_uid)
  returning id into v_hid;
  -- add_creator_as_owner trägt den Nutzer als Owner ein.
  return v_hid;
end;
$$;

revoke all on function public.ensure_household_for(uuid) from public, anon, authenticated;

create or replace function public.ensure_my_household()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  return public.ensure_household_for(auth.uid());
end;
$$;

revoke all on function public.ensure_my_household() from public, anon;
grant execute on function public.ensure_my_household() to authenticated;

-- Nachtrag für Altkonten
select public.ensure_household_for(u.id)
  from auth.users u
 where not exists (select 1 from public.household_members hm where hm.user_id = u.id)
    or not exists (select 1 from public.profiles p where p.id = u.id);

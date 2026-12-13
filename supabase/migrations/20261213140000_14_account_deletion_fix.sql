-- Migration 14: Kontolöschung reparieren (App-Review 5.1.1(v))
--
-- Befund: households.created_by ist "not null" UND "on delete set null". Jeder Nutzer
-- hat seit handle_new_user einen eigenen Haushalt -> admin.deleteUser scheiterte immer
-- an der Not-null-Verletzung. Außerdem:
--   * plant_photos.user_id kaskadiert: Fotos in geteilten Haushalten gingen verloren.
--   * Haushalte, in denen der Nutzer allein war, blieben leer zurück (samt Storage).
--
-- Neu:
--   * created_by nullable.
--   * reassign_before_account_deletion überträgt zusätzlich Fotos an das Erbe.
--   * purge_solo_households() löscht Haushalte ohne weitere Mitglieder und liefert
--     deren IDs, damit die Edge Function den Storage-Ordner {household_id}/ leert.
--     Sticker-Pakete werden dabei frei (qr_packages.household_id -> null) und lassen
--     sich mit dem Code erneut aktivieren.

alter table public.households alter column created_by drop not null;

create or replace function public.reassign_before_account_deletion(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  m    record;
  heir uuid;
begin
  for m in
    select hm.household_id, hm.role
    from household_members hm
    where hm.user_id = p_uid
  loop
    -- Erbe = verbleibendes Mitglied, Priorität owner > admin > member, dann ältestes.
    select hm2.user_id
      into heir
    from household_members hm2
    where hm2.household_id = m.household_id
      and hm2.user_id <> p_uid
    order by case hm2.role when 'owner' then 0 when 'admin' then 1 else 2 end,
             hm2.joined_at
    limit 1;

    if heir is not null then
      update public.plants
         set user_id = heir
       where household_id = m.household_id
         and user_id = p_uid;

      update public.care_logs cl
         set user_id = heir
        from public.plants p
       where cl.plant_id = p.id
         and p.household_id = m.household_id
         and cl.user_id = p_uid;

      update public.plant_photos
         set user_id = heir
       where household_id = m.household_id
         and user_id = p_uid;

      if m.role = 'owner' then
        update public.household_members
           set role = 'owner'
         where household_id = m.household_id
           and user_id = heir
           and role <> 'owner';
      end if;
    end if;
  end loop;
end;
$$;

revoke all on function public.reassign_before_account_deletion(uuid) from public, anon, authenticated;

create or replace function public.purge_solo_households(p_uid uuid)
returns setof uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  hid uuid;
begin
  for hid in
    select hm.household_id
      from household_members hm
     where hm.user_id = p_uid
       and not exists (select 1 from household_members o
                        where o.household_id = hm.household_id and o.user_id <> p_uid)
  loop
    -- Kaskaden: Mitgliedschaften, Pflanzen (-> Logs, Fotos, Chats), Vertretungen.
    -- qr_packages.household_id -> null, qr_slots.plant_id -> null.
    update public.qr_slots s
       set claimed_by = null, claimed_at = null
      from public.qr_packages qp
     where s.package_id = qp.id and qp.household_id = hid;
    delete from public.households where id = hid;
    return next hid;
  end loop;
end;
$$;

revoke all on function public.purge_solo_households(uuid) from public, anon, authenticated;
grant execute on function public.purge_solo_households(uuid) to service_role;
grant execute on function public.reassign_before_account_deletion(uuid) to service_role;

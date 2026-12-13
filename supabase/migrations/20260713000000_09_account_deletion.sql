-- 09: Selbst-Kontoloeschung (App-Store-Pflicht Guideline 5.1.1(v))
--
-- Der Nutzer loescht NUR sein eigenes Profil. Geteilte Haushalte und die darin
-- registrierten Pflanzen bleiben fuer die uebrigen Mitglieder erhalten.
--
-- Problem: plants.user_id und care_logs.user_id haben "on delete cascade" auf
-- auth.users. Ein direktes Loeschen des Users wuerde daher AUCH die von ihm
-- angelegten Pflanzen/Logs in geteilten Haushalten mitreissen. Diese Funktion
-- haengt solche Zeilen vorher auf ein verbleibendes Haushaltsmitglied (Erbe) um,
-- bevor der Edge-Function-Aufruf admin.deleteUser() ausfuehrt.
--
-- Nur in Haushalten, in denen der Nutzer das EINZIGE Mitglied ist, gibt es kein
-- Erbe -> dessen Pflanzen werden mit dem Konto geloescht (unvermeidbar, da
-- niemand sonst Zugriff hat). Der Haushalt selbst bleibt (households.created_by
-- ist "on delete set null").
--
-- SECURITY DEFINER + revoke: nur die service-role (Edge Function) ruft dies auf.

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
    -- Erbe = verbleibendes Mitglied, Prioritaet owner > admin > member, dann aeltestes.
    select hm2.user_id
      into heir
    from household_members hm2
    where hm2.household_id = m.household_id
      and hm2.user_id <> p_uid
    order by case hm2.role when 'owner' then 0 when 'admin' then 1 else 2 end,
             hm2.joined_at
    limit 1;

    if heir is not null then
      -- geteilte Pflanzen des scheidenden Nutzers an das Erbe uebertragen
      update public.plants
        set user_id = heir
        where household_id = m.household_id
          and user_id = p_uid;

      -- zugehoerige Pflege-Logs ebenfalls, damit die Historie erhalten bleibt
      update public.care_logs cl
        set user_id = heir
        from public.plants p
        where cl.plant_id = p.id
          and p.household_id = m.household_id
          and cl.user_id = p_uid;

      -- verwaister Haushalt? Wenn der scheidende Nutzer Owner war, Erbe befoerdern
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

revoke all on function public.reassign_before_account_deletion(uuid) from public;
revoke all on function public.reassign_before_account_deletion(uuid) from anon;
revoke all on function public.reassign_before_account_deletion(uuid) from authenticated;

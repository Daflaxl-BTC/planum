-- 30: Fotos beim Löschen einer Pflanze oder eines Kontos wirklich aus dem Dateispeicher entfernen.
--
-- Bisher blieben die Bilddateien im öffentlichen Bucket "plants" liegen, wenn eine Pflanze oder ein
-- Haushalt gelöscht wurde; nur der Datenbankeintrag verschwand. Die Datenschutzerklärung verspricht
-- aber die Löschung aus Datenbank und Dateispeicher (Art. 17 DSGVO).
--
-- Ablauf: Ein Trigger merkt sich beim Löschen einer Pflanze oder eines Fotoeintrags die Dateipfade in
-- storage_trash. Die Edge Function storage-cleanup (aufgerufen nach dem Löschen in der App, vom
-- Assistenten und von delete-account) entfernt die Dateien über die Storage-API, aber nur, wenn keine
-- andere Pflanze und kein anderer Fotoeintrag mehr auf dieselbe Datei zeigt.

create table if not exists public.storage_trash (
  id            bigserial primary key,
  path          text not null,
  household_id  uuid,
  created_at    timestamptz not null default now()
);
create index if not exists storage_trash_household_idx on public.storage_trash (household_id);
alter table public.storage_trash enable row level security;
-- Keine Policies: nur der Server (service_role) liest und löscht.
revoke all on public.storage_trash from anon, authenticated;
grant select, insert, delete on public.storage_trash to service_role;
grant usage, select on sequence public.storage_trash_id_seq to service_role;

-- Pfad im Bucket aus der öffentlichen Adresse lesen: .../storage/v1/object/public/plants/<pfad>
create or replace function public._plants_bucket_path(p_url text)
returns text
language sql
immutable
as $$
  select nullif(substring(p_url from '/storage/v1/object/public/plants/([^?#]+)'), '')
$$;
revoke execute on function public._plants_bucket_path(text) from public, anon, authenticated;

create or replace function public._trash_plant_photos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'plants' then
    insert into public.storage_trash (path, household_id)
    select distinct x.p, old.household_id
      from (
        select public._plants_bucket_path(old.photo_url) as p
        union
        select public._plants_bucket_path(pp.image_url) from public.plant_photos pp where pp.plant_id = old.id
      ) x
     where x.p is not null;
  else
    insert into public.storage_trash (path, household_id)
    select public._plants_bucket_path(old.image_url), old.household_id
     where public._plants_bucket_path(old.image_url) is not null;
  end if;
  return old;
end;
$$;
revoke execute on function public._trash_plant_photos() from public, anon, authenticated;

-- BEFORE DELETE: Die Fotoeinträge der Pflanze existieren dann noch (sie verschwinden per Kaskade).
drop trigger if exists plants_trash_photos on public.plants;
create trigger plants_trash_photos
  before delete on public.plants
  for each row execute function public._trash_plant_photos();

drop trigger if exists plant_photos_trash_file on public.plant_photos;
create trigger plant_photos_trash_file
  before delete on public.plant_photos
  for each row execute function public._trash_plant_photos();

-- Liefert vorgemerkte Dateien, auf die nichts mehr zeigt (zum Löschen), und solche, die noch
-- gebraucht werden (nur aus der Liste streichen). Ohne Haushaltsliste: alle Einträge.
create or replace function public.storage_trash_batch(p_household_ids uuid[] default null, p_limit int default 200)
returns table (id bigint, path text, still_used boolean)
language sql
stable
security definer
set search_path = public
as $$
  select t.id, t.path,
         exists (select 1 from public.plants p where public._plants_bucket_path(p.photo_url) = t.path)
      or exists (select 1 from public.plant_photos pp where public._plants_bucket_path(pp.image_url) = t.path) as still_used
    from public.storage_trash t
   where p_household_ids is null or t.household_id = any (p_household_ids)
   order by t.id
   limit greatest(1, least(p_limit, 1000));
$$;
revoke execute on function public.storage_trash_batch(uuid[], int) from public, anon, authenticated;
grant execute on function public.storage_trash_batch(uuid[], int) to service_role;

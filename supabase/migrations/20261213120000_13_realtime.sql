-- Migration 13: Live-Updates für Haushaltsmitglieder (Supabase Realtime)
-- postgres_changes prüft für jeden Abonnenten die SELECT-Policies: Mitglieder sehen
-- nur Ereignisse ihres Haushalts. Gäste (anon) haben keine SELECT-Policy -> nichts.

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'care_logs') then
    alter publication supabase_realtime add table public.care_logs;
  end if;
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'plants') then
    alter publication supabase_realtime add table public.plants;
  end if;
end $$;

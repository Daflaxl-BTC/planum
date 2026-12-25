-- 29: Interne Funktionen für anon und angemeldete Personen sperren.
--
-- Supabase vergibt für neue Funktionen im Schema public per Standardrecht EXECUTE an anon,
-- authenticated und service_role. Ein "revoke ... from public" nimmt diese ausdrücklichen Rechte
-- nicht weg. Dadurch waren einige SECURITY-DEFINER-Helfer über /rest/v1/rpc direkt aufrufbar,
-- vor allem _write_care_log: Wer eine Pflanzen-ID kannte, konnte ohne Anmeldung Pflegeeinträge
-- schreiben, an Gastzugang und Rate-Limit vorbei und mit beliebiger Personenkennung.
-- Gefunden mit den Integrationstests (tests/db/security.test.mjs), 25.12.2026.
--
-- Die öffentlichen RPCs (log_care, log_care_via_slot, guest_plant_view, lookup_plant_uuid, ...)
-- rufen diese Helfer weiter als Eigentümer auf; an ihrem Verhalten ändert sich nichts.

revoke execute on function public._write_care_log(uuid, public.care_action, uuid, text, text, text)
  from public, anon, authenticated;
revoke execute on function public._next_due(uuid, public.care_action, timestamptz)
  from public, anon, authenticated;
revoke execute on function public._recompute_care_state(uuid, public.care_action)
  from public, anon, authenticated;
revoke execute on function public.ai_tier(uuid, uuid)
  from public, anon, authenticated;
revoke execute on function public.household_cover_active(uuid)
  from public, anon, authenticated;

-- Die App fragt den Gießrhythmus angemeldet ab; ohne Anmeldung gibt es keinen Grund dafür.
revoke execute on function public.water_interval_days(uuid, timestamptz) from public, anon;
grant execute on function public.water_interval_days(uuid, timestamptz) to authenticated;

-- Die Edge Functions arbeiten mit dem Service-Schlüssel und behalten ihre Rechte.
grant execute on function public._write_care_log(uuid, public.care_action, uuid, text, text, text) to service_role;
grant execute on function public._next_due(uuid, public.care_action, timestamptz) to service_role;
grant execute on function public._recompute_care_state(uuid, public.care_action) to service_role;
grant execute on function public.ai_tier(uuid, uuid) to service_role;
grant execute on function public.household_cover_active(uuid) to service_role;
grant execute on function public.water_interval_days(uuid, timestamptz) to service_role;

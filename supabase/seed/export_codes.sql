-- Druck-Export fuer die initiale 251er-Charge.
--
-- Liefert pro Paket:
--   * package_id           interne UUID (fuer Logistik)
--   * code                 Aktivierungscode fuer die Verpackung
--   * slot_index           1..n
--   * slot_uuid            UUID auf beiden Chips eines Paars
--   * url_profil/giessen   exakte NDEF-URI-Records
--
-- URL-Schema (verbindlich, docs/nfc-architektur.md): beide Sticker eines Paars tragen dieselbe
-- slot_uuid; Profil = /p/{uuid}, Gießen = /p/{uuid}?action=giessen. Neue Chargen erzeugt
-- scripts/generate-encoding-csv.mjs; dieser Export dient zum Nachdrucken bestehender Slots.
--
-- Im Supabase SQL Editor: dieses Skript ausfuehren -> Resultset
-- ueber den "Download CSV"-Button exportieren.
--
-- Variante via psql / supabase CLI:
--   psql "$SUPABASE_DB_URL" -A -F',' -c "$(cat supabase/seed/export_codes.sql)" \
--     > planum-codes-charge1.csv
--
-- Filter (z.B. nur unaktivierte Pakete fuer den Druck): Where-Klausel anpassen.

with
  base as (
    select 'https://www.planumplants.de/p/'::text as base_url
  ),
  ordered_slots as (
    select
      s.uuid                                                  as slot_uuid,
      s.package_id,
      row_number() over (partition by s.package_id order by s.created_at, s.uuid) as slot_index
    from public.qr_slots s
  )
select
  p.id                                                        as package_id,
  p.code,
  os.slot_index,
  os.slot_uuid,
  (select base_url from base) || os.slot_uuid::text           as url_profil,
  (select base_url from base) || os.slot_uuid::text || '?action=giessen' as url_giessen,
  case when p.household_id is null then 'unredeemed' else 'redeemed' end
                                                              as status,
  p.created_at
from public.qr_packages p
join ordered_slots os on os.package_id = p.id
-- where p.household_id is null  -- nur unredeemed exportieren
order by p.created_at, p.code, os.slot_index;

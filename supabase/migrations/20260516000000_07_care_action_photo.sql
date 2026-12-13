-- Wachstumsverlauf via Fotos: Kunden laden Fotos als eigenen care_log-Eintrag
-- hoch (action='photo'). Die Spalte care_logs.photo_url existiert bereits
-- (init_schema), es fehlte nur der enum-Wert.

alter type public.care_action add value if not exists 'photo';

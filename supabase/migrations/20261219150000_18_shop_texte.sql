-- Migration 18: Texte der Zubehör-Empfehlungen mit echten Umlauten.
--
-- Die Erstbefüllung schrieb "ae/ue/oe" statt Umlauten. Das liest sich unsauber und führt bei der
-- Silbentrennung zu falschen Umbrüchen ("Du-enger"). Zugeordnet wird über sort_order und den alten
-- Titel; wer einen Eintrag inzwischen selbst geändert hat, bleibt unberührt.
-- Das Kennzeichen "Bestseller" entfällt: Für eine solche Aussage fehlt ein Beleg.

update public.shop_products set
  title = 'Compo Grünpflanzen-Dünger 500 ml', subtitle = 'Universal-Flüssigdünger',
  description = 'Bewährter Mineraldünger für alle Zimmer- und Grünpflanzen. Sparsame Dosierung, lange haltbar.'
  where sort_order = 10 and title = 'Compo Gruenpflanzen-Duenger 500 ml';

update public.shop_products set
  title = 'Substral Naturen Bio Zimmerpflanzen-Dünger',
  description = 'Organischer Flüssigdünger auf pflanzlicher Basis, für alle Zimmerpflanzen geeignet.'
  where sort_order = 20 and title = 'Substral Naturen Bio Zimmerpflanzen-Duenger';

update public.shop_products set
  badge = null,
  description = 'Torffreie Bio-Erde mit Kompost und Holzfasern. Geeignet für alle Grünpflanzen.'
  where sort_order = 30 and title = 'Floragard Bio-Zimmerpflanzenerde 5 L';

update public.shop_products set
  description = 'Spezialerde mit hohem Sand- und Lavaanteil für Kakteen, Sukkulenten und mediterrane Pflanzen.'
  where sort_order = 40 and title = 'Compo Sana Kakteen- und Sukkulentenerde 5 L';

update public.shop_products set
  title = 'LECHUZA Classico LS 28 Selbstbewässerungstopf',
  description = 'Hochwertiger Pflanztopf mit integriertem Bewässerungssystem und Wasserstandsanzeige.'
  where sort_order = 50 and title = 'LECHUZA Classico LS 28 Selbstbewaesserungstopf';

update public.shop_products set
  title = 'Übertopf Keramik 14 cm (3er-Set)',
  description = 'Mattes Keramik-Set in neutralen Farben, passt zu jedem Einrichtungsstil.'
  where sort_order = 60 and title = 'Uebertopf Keramik 14 cm (3er-Set)';

update public.shop_products set
  title = 'Gardena Bewässerungssystem für Zimmerpflanzen', subtitle = 'Urlaubsbewässerung',
  description = 'Automatisches Tropf-Set für bis zu 36 Pflanzen, gedacht für die Urlaubszeit.'
  where sort_order = 70 and title = 'Gardena Bewaesserungssystem fuer Zimmerpflanzen';

update public.shop_products set
  title = 'Sprühflasche 500 ml mit feinem Nebel', subtitle = 'Für Blattpflege',
  description = 'Feiner Sprühnebel zur Blattbefeuchtung, besonders wichtig für tropische Pflanzen.'
  where sort_order = 80 and title = 'Spruehflasche 500 ml mit feinem Nebel';

update public.shop_products set
  description = 'Kompaktes Werkzeug-Set für Umtopf- und Pflegearbeiten an Zimmerpflanzen.'
  where sort_order = 90 and title = 'Mini-Gartenwerkzeug-Set 3-teilig';

update public.shop_products set
  subtitle = 'Für dunkle Standorte',
  description = 'Vollspektrum-LED zur Förderung des Wachstums lichtbedürftiger Pflanzen.'
  where sort_order = 100 and title = 'Pflanzenleuchte LED-Vollspektrum';

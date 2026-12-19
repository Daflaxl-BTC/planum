-- Migration 19: Eigene Produktbilder für die Zubehör-Empfehlungen.
--
-- Bisher zeigten alle Einträge dasselbe Platzhalterbild mit der alten Wortmarke. Die neuen
-- Illustrationen liegen in der Web-App (app/public/zubehoer, Quelle marketing/shop-illustrationen)
-- und werden über sort_order zugeordnet. Einträge mit einem eigenen, später gesetzten Bild
-- bleiben unberührt.

update public.shop_products
   set image_url = 'https://www.planumplants.de/app/zubehoer/produkt-' || sort_order || '.webp'
 where sort_order in (10, 20, 30, 40, 50, 60, 70, 80, 90, 100)
   and (image_url is null or image_url like '%/storage/v1/object/public/shop/brand.jpg');

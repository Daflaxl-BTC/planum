# Produktbilder für den Zubehör-Reiter

Eigene Illustrationen im Nachtwald-Stil, eine je Empfehlung (Schlüssel = `shop_products.sort_order`).
Keine Herstellerfotos und keine Amazon-Bilder: Das Partnerprogramm erlaubt Amazon-Bilder nur über
die Creators API, und fremde Produktfotos sind urheberrechtlich geschützt. Die Zeichnungen zeigen
die Produktart, keine Marke.

Freie Zonen: Die Karte legt „Anzeige“ oben links (x 5 bis 48 %, y 6 bis 25 %) und ein Kennzeichen
unten links (x 5 bis 64 %, y 74 bis 93 %) über das Bild. `fit.py` setzt jede Komposition so, dass
nichts Wesentliches darunter liegt.

```
cd marketing/shop-illustrationen
python3 gen.py && python3 fit.py
for f in svg/*.svg; do rsvg-convert -w 1200 -h 900 "$f" -o "/tmp/$(basename "${f%.svg}").png"; done
python3 -c "from PIL import Image; import glob, os; [Image.open(f).convert('RGB').save('../../app/public/zubehoer/' + os.path.basename(f)[:-4] + '.webp', 'WEBP', quality=86, method=6) for f in glob.glob('/tmp/produkt-*.png')]"
```

Ausgeliefert unter `https://www.planumplants.de/app/zubehoer/produkt-{sort_order}.webp`
(Migration 19 trägt die Adressen ein).

# Passt jede Komposition in die freie Zone der Shop-Karte ein.
# Gemessen live (19.12.2026): "Anzeige" deckt x 5-48 %, y 6-25 %; das Kennzeichen unten x 5-64 %, y 74-93 %.
import pathlib, re, subprocess, io
from PIL import Image, ImageChops
BADGE = {10, 70}
for f in sorted(pathlib.Path('svg').glob('produkt-*.svg')):
    k_id = int(f.stem.split('-')[1])
    s = f.read_text()
    s = re.sub(r'<g transform="[^"]*">', '<g transform="translate(0 0)">', s, count=1)
    png = subprocess.run(['rsvg-convert', '-w', '400', '-h', '300'], input=s.encode(), capture_output=True).stdout
    im = Image.open(io.BytesIO(png)).convert('RGB')
    bg = im.getpixel((2, 2))
    diff = ImageChops.difference(im, Image.new('RGB', im.size, bg)).convert('L').point(lambda v: 255 if v > 6 else 0)
    x0, y0, x1, y1 = diff.getbbox()
    top, bottom = 76, (222 if k_id in BADGE else 246)
    left, right = 70, 378
    k = min(1.0, (right - left) / (x1 - x0), (bottom - top) / (y1 - y0))
    cx = (left + right) / 2 + 8
    tx = cx - k * (x0 + x1) / 2
    ty = bottom - k * y1
    if k_id == 10:
        # Flasche rechts der Anzeige-Zone: darf höher reichen
        k = (bottom - 44) / (y1 - y0)
        tx = 196 - k * x0
        ty = bottom - k * y1
    # Wenn oben links etwas in die Anzeige-Zone ragt, weiter nach rechts schieben.
    s2 = re.sub(r'<g transform="[^"]*">', f'<g transform="translate({tx:.1f} {ty:.1f}) scale({k:.3f})">', s, count=1)
    if k_id == 100:
        # Aufhängung: zwei Seile von der Oberkante bis zur Leuchte (Leuchte oben bei y 66, Seile bei x 140 und 260)
        yb = ty + k * 70
        ropes = ''.join(f'<rect x="{tx + k*x - 1.5:.1f}" y="0" width="3" height="{yb:.1f}" fill="#3A5146"/>' for x in (140, 260))
        s2 = s2.replace('<g transform=', ropes + '<g transform=', 1)
    f.write_text(s2)
    print(f.stem, 'bbox', (x0, y0, x1, y1), 'k', round(k, 3), 'neu', (round(tx + k*x0), round(ty + k*y0), round(tx + k*x1), round(ty + k*y1)))

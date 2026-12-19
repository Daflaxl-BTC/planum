# Erzeugt die zehn Produkt-Illustrationen (SVG, 4:3) im Nachtwald-Stil.
import pathlib
P = dict(p50='#FFFDF8', p200='#F6F1E6', p300='#EEE6D5', p400='#E2D7C0',
         f100='#DCE4DD', f200='#B9C8BC', f300='#8FA595', f400='#65806E', f500='#4A6455',
         f600='#3A5146', f700='#2C3D35', f800='#22302A', f900='#18221D',
         c100='#F5E0D3', c200='#EBC2A8', c300='#DD9C76', c400='#CB7748', c500='#B9562F', c600='#A0461F',
         o100='#F3E7C4', o400='#C9A446', o500='#AF8A2C',
         w100='#DCE9EF', w400='#7DAFC6', w500='#5B8FA8', w700='#3D6A80',
         e300='#CDAC7B', e500='#B07F45', e700='#7E5131', e800='#69432E', e900='#5A3A29')
LEAF = 'M0 0C9 -7 11 -24 0 -34C-11 -24 -9 -7 0 0Z'
WIDE = 'M0 0C17 -5 21 -27 0 -40C-21 -27 -17 -5 0 0Z'
CHUB = 'M0 0C9 -4 9 -17 0 -24C-9 -17 -9 -4 0 0Z'
DROP = 'M0 -14C5 -6 8 -2 8 3A8 8 0 0 1 -8 3C-8 -2 -5 -6 0 -14Z'

def svg(bg, body, dy=0):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300"><rect width="400" height="300" fill="{bg}"/><g transform="translate(0 {dy})">{body}</g></svg>'

def shadow(cx, cy, rx, ry=9, op=.14, col='#18221D'):
    return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{col}" opacity="{op}"/>'

def leaf(d, x, y, a, s, col):
    return f'<path d="{d}" fill="{col}" transform="translate({x} {y}) rotate({a}) scale({s})"/>'

def sprig(x, y, s, c1, c2):
    return (f'<path d="M{x} {y}V{y-16*s}" stroke="{c2}" stroke-width="{2.4*s}" stroke-linecap="round"/>'
            + leaf(LEAF, x, y-10*s, -38, .55*s, c1) + leaf(LEAF, x, y-12*s, 36, .62*s, c2) + leaf(LEAF, x, y-14*s, 0, .5*s, c1))

def pot(x, y, w, h, col, rim, inner=None):
    # x,y = Mitte der Oberkante
    t = w*.42; b = w*.32; r = 5
    s = f'<path d="M{x-t} {y}H{x+t}L{x+b} {y+h-r}Q{x+b-1} {y+h} {x+b-r} {y+h}H{x-b+r}Q{x-b+1} {y+h} {x-b} {y+h-r}Z" fill="{col}"/>'
    s += f'<rect x="{x-w/2}" y="{y-h*.16}" width="{w}" height="{h*.2}" rx="{h*.07}" fill="{rim}"/>'
    if inner: s += f'<ellipse cx="{x}" cy="{y-h*.16+1}" rx="{w/2-4}" ry="{h*.05}" fill="{inner}"/>'
    return s

out = {}

# 10 Flüssigdünger 500 ml
b = shadow(250, 250, 92)
b += sprig(318, 246, 2.3, P['f500'], P['f400']) + pot(318, 214, 64, 40, P['c400'], P['c300'])
b += '<path d="M160 128Q160 104 182 98V86H208V98Q230 104 230 128V236Q230 248 218 248H172Q160 248 160 236Z" fill="#FFFDF8"/>'
b += f'<rect x="177" y="58" width="36" height="32" rx="6" fill="{P["f800"]}"/>'
b += f'<rect x="177" y="80" width="36" height="8" fill="{P["f700"]}"/>'
b += f'<rect x="168" y="146" width="54" height="74" rx="9" fill="{P["f700"]}"/>'
b += leaf(WIDE, 195, 204, 0, .9, P['f200'])
b += f'<path d="M195 202V176" stroke="{P["f700"]}" stroke-width="2.4" stroke-linecap="round"/>'
b += f'<path d="{DROP}" fill="{P["c400"]}" transform="translate(318 112) scale(1.5)"/>'
b += f'<path d="{DROP}" fill="{P["c300"]}" transform="translate(318 152) scale(1)"/>'
out[10] = svg(P["f100"], b)

# 20 Bio-Dünger
b = shadow(200, 252, 70)
b += '<path d="M200 96C232 96 246 118 246 150V232Q246 248 230 248H170Q154 248 154 232V150C154 118 168 96 200 96Z" fill="#7E5131"/>'
b += f'<rect x="184" y="70" width="32" height="34" rx="6" fill="{P["f700"]}"/>'
b += f'<rect x="168" y="152" width="64" height="70" rx="10" fill="{P["p200"]}"/>'
b += leaf(LEAF, 192, 208, -24, 1.05, P['f500']) + leaf(LEAF, 208, 208, 26, .95, P['f400'])
b += leaf(WIDE, 300, 238, 74, 1.25, P['f500']) + leaf(LEAF, 290, 246, 52, 1.2, P['f400'])
b += leaf(LEAF, 96, 250, -84, 1.1, P['f600']) + leaf(LEAF, 104, 252, -64, .9, P['f400'])
out[20] = svg(P['p300'], b)

# 30 Bio-Erde 5 L
b = shadow(200, 254, 96, 10, .35, '#000')
b += f'<path d="M136 94Q200 84 264 94L276 236Q278 252 262 252H138Q122 252 124 236Z" fill="{P["p300"]}"/>'
b += f'<path d="M136 94Q200 84 264 94L262 112Q200 102 138 112Z" fill="{P["p400"]}"/>'
b += f'<rect x="156" y="140" width="88" height="70" rx="12" fill="{P["f600"]}"/>'
b += sprig(200, 196, 2.1, P['f100'], P['f200'])
b += f'<path d="M232 256Q262 214 300 214Q338 214 352 256Z" fill="{P["e800"]}"/>'
b += ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{P["e700"]}"/>' for x, y, r in [(262, 240, 4), (300, 230, 3.5), (322, 244, 4.5), (284, 248, 3), (338, 250, 3)])
b += sprig(304, 218, 1.7, P['f200'], P['f300'])
out[30] = svg(P['f800'], b)

# 40 Kakteenerde
b = shadow(176, 254, 82, 10, .16)
b += f'<path d="M116 98Q176 88 236 98L246 236Q248 252 232 252H120Q104 252 106 236Z" fill="{P["f700"]}"/>'
b += f'<path d="M116 98Q176 88 236 98L234 116Q176 106 118 116Z" fill="{P["f800"]}"/>'
b += f'<rect x="136" y="146" width="80" height="64" rx="12" fill="{P["o100"]}"/>'
b += f'<rect x="168" y="160" width="16" height="40" rx="8" fill="{P["f500"]}"/><rect x="156" y="172" width="12" height="20" rx="6" fill="{P["f500"]}"/><rect x="156" y="186" width="16" height="9" rx="4.5" fill="{P["f500"]}"/>'
b += shadow(296, 256, 44, 8, .16)
b += f'<rect x="284" y="150" width="24" height="70" rx="12" fill="{P["f500"]}"/>'
b += f'<rect x="264" y="172" width="18" height="34" rx="9" fill="{P["f400"]}"/><rect x="268" y="198" width="24" height="12" rx="6" fill="{P["f400"]}"/>'
b += f'<rect x="310" y="164" width="16" height="28" rx="8" fill="{P["f400"]}"/><rect x="302" y="184" width="22" height="11" rx="5.5" fill="{P["f400"]}"/>'
b += f'<circle cx="296" cy="148" r="7" fill="{P["c400"]}"/><circle cx="296" cy="148" r="3" fill="{P["c200"]}"/>'
b += pot(296, 218, 76, 40, P['c400'], P['c300'])
b += ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}"/>' for x, y, r, c in [(240, 254, 4, P['e300']), (252, 257, 3, P['p400']), (346, 255, 3.5, P['e300']), (356, 251, 2.5, P['p400'])])
out[40] = svg(P['o100'], b)

# 50 Selbstbewässerungstopf
b = shadow(200, 258, 74)
for d, x, y, a, s_, c in [(WIDE, 200, 156, -52, 1.9, P['f400']), (WIDE, 200, 156, 48, 2.0, P['f500']), (WIDE, 200, 154, -8, 2.35, P['f600']), (LEAF, 200, 156, 76, 1.7, P['f400']), (LEAF, 200, 156, -80, 1.6, P['f500'])]:
    b += leaf(d, x, y, a, s_, c)
b += f'<path d="M146 152H254L244 244Q243 254 232 254H168Q157 254 156 244Z" fill="{P["f800"]}"/>'
b += f'<rect x="140" y="144" width="120" height="16" rx="6" fill="{P["f700"]}"/>'
b += f'<rect x="222" y="172" width="14" height="62" rx="7" fill="{P["f900"]}"/>'
b += f'<rect x="225" y="202" width="8" height="29" rx="4" fill="{P["w400"]}"/>'
b += f'<circle cx="229" cy="202" r="5" fill="{P["c400"]}"/>'
out[50] = svg(P['f100'], b)

# 60 Übertopf Keramik 3er-Set
b = shadow(200, 254, 150, 10, .13)
b += pot(122, 150, 96, 104, P['p50'], P['p200'], P['p400'])
b += sprig(212, 186, 2.6, P['f500'], P['f400']) + pot(212, 188, 82, 66, P['c400'], P['c300'], P['c600'])
b += pot(292, 210, 66, 44, P['f300'], P['f200'], P['f500'])
out[60] = svg(P['p300'], b)

# 70 Bewässerungssystem
b = shadow(118, 256, 58, 9, .4, '#000')
b += f'<rect x="72" y="118" width="92" height="136" rx="16" fill="{P["w100"]}"/>'
b += f'<path d="M72 176H164V238Q164 254 148 254H88Q72 254 72 238Z" fill="{P["w400"]}"/>'
b += f'<rect x="94" y="96" width="48" height="26" rx="7" fill="{P["f300"]}"/>'
b += f'<circle cx="118" cy="109" r="6" fill="{P["c400"]}"/>'
b += f'<g fill="none" stroke="{P["p400"]}" stroke-width="4" stroke-linecap="round"><path d="M142 104C200 70 236 92 250 150"/><path d="M142 110C230 98 306 104 318 170"/></g>'
b += f'<rect x="244" y="146" width="12" height="16" rx="3" fill="{P["c300"]}"/><rect x="312" y="166" width="12" height="16" rx="3" fill="{P["c300"]}"/>'
b += f'<path d="{DROP}" fill="{P["w400"]}" transform="translate(250 176) scale(.6)"/><path d="{DROP}" fill="{P["w400"]}" transform="translate(318 194) scale(.6)"/>'
b += shadow(256, 258, 40, 7, .4, '#000') + shadow(326, 258, 34, 6, .4, '#000')
b += sprig(234, 206, 2, P['f200'], P['f300']) + pot(250, 210, 62, 46, P['c400'], P['c300'], P['e800'])
b += sprig(338, 222, 1.6, P['f200'], P['f300']) + pot(326, 224, 54, 32, P['c500'], P['c400'], P['e800'])
out[70] = svg(P["f700"], b)

# 80 Sprühflasche
b = shadow(176, 256, 52, 9, .4, '#000')
b += f'<rect x="136" y="128" width="80" height="128" rx="18" fill="{P["w100"]}"/>'
b += f'<path d="M136 184H216V238Q216 256 198 256H154Q136 256 136 238Z" fill="{P["w400"]}"/>'
b += f'<rect x="160" y="110" width="32" height="22" rx="4" fill="{P["f300"]}"/>'
b += f'<path d="M199 104Q214 110 213 128Q212 142 202 148L196 142Q204 134 204 124Q204 114 194 110Z" fill="{P["c500"]}"/>'
b += f'<rect x="150" y="76" width="66" height="34" rx="9" fill="{P["c400"]}"/>'
b += f'<rect x="212" y="86" width="22" height="13" rx="3" fill="{P["c300"]}"/>'
import math, random
random.seed(7)
pts = []
for i in range(46):
    a = random.uniform(-.1, .62); r = random.uniform(16, 104)
    pts.append((242 + r*math.cos(a), 98 + r*math.sin(a), max(1.2, 3.6 - r/40), max(.25, 1 - r/125)))
b += ''.join(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{P["w100"]}" opacity="{o:.2f}"/>' for x, y, r, o in pts)
b += shadow(330, 258, 44, 8, .4, '#000')
for d, x, y, a, s_, c in [(WIDE, 330, 212, -50, 1.25, P['f400']), (WIDE, 330, 212, 46, 1.3, P['f300']), (WIDE, 330, 210, -10, 1.55, P['f500']), (LEAF, 330, 212, 74, 1.1, P['f400'])]:
    b += leaf(d, x, y, a, s_, c)
b += pot(330, 222, 70, 36, P['c400'], P['c300'])
out[80] = svg(P['f800'], b)

# 90 Werkzeug-Set 3-teilig
b = ''
def tool(x, ang, head):
    g = f'<g transform="translate({x} 150) rotate({ang})">'
    g += f'<rect x="-9" y="22" width="18" height="78" rx="9" fill="{P["e500"]}"/>'
    g += f'<rect x="-6" y="12" width="12" height="14" rx="3" fill="{P["f400"]}"/>'
    g += head + '</g>'
    return g
steel, steel2 = P['f200'], P['f300']
trowel = f'<path d="M0 14C-22 0 -24 -46 0 -86C24 -46 22 0 0 14Z" fill="{steel}"/><path d="M0 10C-8 -10 -8 -46 0 -78C8 -46 8 -10 0 10Z" fill="{steel2}"/>'
fork = (f'<path d="M-20 -20H20V0Q20 14 6 14H-6Q-20 14 -20 0Z" fill="{steel}"/>'
        + ''.join(f'<rect x="{x}" y="-74" width="8" height="58" rx="4" fill="{steel}"/>' for x in (-20, -4, 12)))
narrow = f'<path d="M0 14C-12 4 -12 -40 0 -92C12 -40 12 4 0 14Z" fill="{steel}"/><path d="M0 8C-4 -10 -4 -48 0 -80C4 -48 4 -10 0 8Z" fill="{steel2}"/>'
b += tool(130, -14, trowel) + tool(200, 0, fork) + tool(270, 14, narrow)
out[90] = svg(P['p300'], b)

# 100 LED-Pflanzenleuchte
b = f'<path d="M126 86H274L318 256H82Z" fill="#E8D49A" opacity=".17"/>'
b += f'<rect x="116" y="66" width="168" height="22" rx="11" fill="{P["f300"]}"/>'
b += f'<rect x="128" y="82" width="144" height="8" rx="4" fill="#FFF4DE"/>'
b += shadow(200, 258, 60, 9, .5, '#000')
for d, x, y, a, s, c in [(WIDE, 200, 206, -48, 1.25, P['f400']), (WIDE, 200, 206, 44, 1.3, P['f300']), (WIDE, 200, 204, -6, 1.5, P['f200']), (LEAF, 200, 206, 74, 1.1, P['f400']), (LEAF, 200, 206, -76, 1.05, P['f300'])]:
    b += leaf(d, x, y, a, s, c)
b += pot(200, 214, 84, 44, P['c400'], P['c300'])
out[100] = svg(P['f900'], b)

for k, v in out.items():
    pathlib.Path(f'svg/produkt-{k}.svg').parent.mkdir(exist_ok=True)
    pathlib.Path(f'svg/produkt-{k}.svg').write_text(v)
print(sorted(out))

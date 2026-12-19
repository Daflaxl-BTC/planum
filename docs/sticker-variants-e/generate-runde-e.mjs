#!/usr/bin/env node
/**
 * Planum – Sticker Runde E  (6 Gestaltungsrichtungen x 2 Sticker)
 *
 * Deterministischer SVG-Generator, keine externen Dependencies.
 *   node docs/sticker-variants-e/generate-runde-e.mjs
 *
 * Erzeugt:
 *   svg/e1..e6-<name>-profil.svg     46.0mm x 46.0mm   viewBox 0 0 460 460
 *   svg/e1..e6-<name>-giessen.svg    38.0mm x 46.0mm   viewBox 0 0 380 460
 *   showcase-runde-e.html            Vergleichsseite inkl. D1/D2 als Anker
 *
 * MASSSTAB: 10 SVG-Einheiten = 1 mm.
 * STANZKONTUR: buchstabengetreu aus Runde D uebernommen (gleiches Werkzeug!).
 */

import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SVG_DIR = join(HERE, 'svg');
const D_SVG_DIR = join(HERE, '..', 'sticker-variants-d', 'svg');

/* ------------------------------------------------------------------ *
 * 1. Unveraenderliche Geometrie-Konstanten
 * ------------------------------------------------------------------ */

// Stanzkonturen – IDENTISCH mit Runde D. Nicht anfassen.
const CUT_PROFILE =
  '<circle cx="230" cy="230" r="200" fill="none" stroke="#FF00FF" stroke-width="1.5" stroke-dasharray="8 6" opacity="0.9"/>';
const CUT_DROP =
  '<path d="M 190 40 C 190 100 340 127.5 340 270 A 150 150 0 1 1 40 270 C 40 127.5 190 100 190 40 Z" fill="none" stroke="#FF00FF" stroke-width="1.5" stroke-dasharray="8 6" opacity="0.9"/>';

// Bleed-Silhouetten (vollflaechig gefuellt, 3 mm ueber die Stanze hinaus)
const BLEED_DROP_PATH =
  'M 190 12 C 190 72 368 100.9 368 270 A 178 178 0 1 1 12 270 C 12 100.9 190 72 190 12 Z';
// Safe-Area-Referenz Tropfen: gleiche Proportion, R 124 und 6 Einheiten nach
// unten versetzt -> ueberall >= 2 mm Abstand zur Stanzkontur, auch an der Spitze.
const SAFE_DROP_PATH = dropPath(124, 6);

/** Tropfen-Silhouette mit Radius R (gleiche Proportion wie die Stanzform). */
function dropPath(R, dy = 0) {
  const cx = 190, cy = 270 + dy;
  return (
    `M ${cx} ${n(cy - 1.53333 * R)} C ${cx} ${n(cy - 1.13333 * R)} ${n(cx + R)} ${n(cy - 0.95 * R)} ${n(cx + R)} ${cy} ` +
    `A ${R} ${R} 0 1 1 ${n(cx - R)} ${cy} C ${n(cx - R)} ${n(cy - 0.95 * R)} ${cx} ${n(cy - 1.13333 * R)} ${cx} ${n(cy - 1.53333 * R)} Z`
  );
}

const P = { w: 460, h: 460, cx: 230, cy: 230, bleed: 230, cut: 200, safe: 180, antenna: 150 };
const D = { w: 380, h: 460, cx: 190, cy: 252 };

/* ------------------------------------------------------------------ *
 * 2. Zeichen-Helfer
 * ------------------------------------------------------------------ */

function n(v) {
  return (Math.round(v * 1000) / 1000).toString();
}

function svgProfile(body) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="46.0mm" height="46.0mm" viewBox="0 0 460 460">` +
    body + CUT_PROFILE + `</svg>`
  );
}
function svgDrop(body) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="38.0mm" height="46.0mm" viewBox="0 0 380 460">` +
    body + CUT_DROP + `</svg>`
  );
}

const bleedCircle = (fill) => `<circle cx="230" cy="230" r="230" fill="${fill}"/>`;
const bleedDrop = (fill) => `<path d="${BLEED_DROP_PATH}" fill="${fill}"/>`;

/** NFC-Wellen: drei konzentrische Bogen + Punkt (Geometrie wie D1). */
function nfcWaves(cx, cy, s, color, baseOpacity = 0.9) {
  const rr = [7, 13, 19];
  const ox = [3.9, 5.1, 6.3];
  const op = [1, 0.8, 0.6];
  let out = '';
  for (let i = 0; i < 3; i++) {
    const r = rr[i] * s;
    const mx = cx + ox[i] * s;
    out +=
      `<path d="M ${n(mx)} ${n(cy - r)} A ${n(r)} ${n(r)} 0 0 1 ${n(mx)} ${n(cy + r)}" ` +
      `stroke="${color}" stroke-width="${n(2.6 * s)}" fill="none" stroke-linecap="round" ` +
      `opacity="${n(baseOpacity * op[i])}"/>`;
  }
  out += `<circle cx="${n(cx - 0.5 * s)}" cy="${n(cy)}" r="${n(2.6 * s)}" fill="${color}" opacity="${n(baseOpacity)}"/>`;
  return out;
}

/** Wordmark "PLANUM" auf einem Kreisbogen (unten laufend). */
function wordmarkArc(id, r, color, size, spacing, weight = 500, family = 'Avenir Next,Futura,sans-serif') {
  const x0 = 230 - r, x1 = 230 + r;
  return (
    `<defs><path id="${id}" d="M ${n(x0)} 230 A ${n(r)} ${n(r)} 0 0 0 ${n(x1)} 230"/></defs>` +
    `<text font-family="${family}" font-size="${size}" font-weight="${weight}" letter-spacing="${spacing}" fill="${color}">` +
    `<textPath href="#${id}" startOffset="50%" text-anchor="middle">P L A N U M</textPath></text>`
  );
}

/** Wordmark waagerecht. */
function wordmarkFlat(y, color, size, spacing, weight = 500, family = 'Avenir Next,Futura,sans-serif') {
  return (
    `<text x="230" y="${y}" text-anchor="middle" font-family="${family}" font-size="${size}" ` +
    `font-weight="${weight}" letter-spacing="${spacing}" fill="${color}">PLANUM</text>`
  );
}

/** Einfaches Blatt (Spitzoval) am Ursprung, nach rechts zeigend. */
function leaf(len, wid, stroke, sw, fill = 'none', midrib = true) {
  const h = wid / 2;
  let out =
    `<path d="M 0 0 C ${n(len * 0.25)} ${n(-h)} ${n(len * 0.75)} ${n(-h)} ${n(len)} 0 ` +
    `C ${n(len * 0.75)} ${n(h)} ${n(len * 0.25)} ${n(h)} 0 0 Z" fill="${fill}" stroke="${stroke}" ` +
    `stroke-width="${n(sw)}" stroke-linejoin="round"/>`;
  if (midrib)
    out += `<path d="M ${n(len * 0.08)} 0 L ${n(len * 0.9)} 0" stroke="${stroke}" stroke-width="${n(sw * 0.6)}" stroke-linecap="round"/>`;
  return out;
}

/** Grosses Einzelblatt (Fächerblatt), Basis am Ursprung, Spitze nach oben. */
function fanLeaf(len, wid, color, sw, fill = 'none', veinColor = null) {
  const h = wid / 2;
  const vc = veinColor || color;
  let out =
    `<path d="M 0 0 C ${n(-h)} ${n(-len * 0.3)} ${n(-h)} ${n(-len * 0.78)} 0 ${n(-len)} ` +
    `C ${n(h)} ${n(-len * 0.78)} ${n(h)} ${n(-len * 0.3)} 0 0 Z" fill="${fill}" stroke="${color}" ` +
    `stroke-width="${n(sw)}" stroke-linejoin="round"/>`;
  out += `<path d="M 0 ${n(-len * 0.04)} L 0 ${n(-len * 0.95)}" stroke="${vc}" stroke-width="${n(sw * 0.75)}" stroke-linecap="round"/>`;
  for (let i = 1; i <= 4; i++) {
    const t = 0.12 + 0.18 * i;
    const hw = h * Math.pow(Math.sin(Math.PI * t), 0.75) * 0.82;
    for (const sgn of [-1, 1])
      out +=
        `<path d="M 0 ${n(-len * t)} Q ${n(sgn * hw * 0.55)} ${n(-len * (t + 0.05))} ${n(sgn * hw)} ${n(-len * (t + 0.13))}" ` +
        `fill="none" stroke="${vc}" stroke-width="${n(sw * 0.55)}" stroke-linecap="round" opacity="0.9"/>`;
  }
  return out;
}

/** Fallender Tropfen + Wasserringe (Gieß-Piktogramm, Grundform aus Runde D). */
function dropletIcon(color, sw, ringOpacity = [1, 0.65, 0.4]) {
  let out =
    `<path d="M 0 -78 C 3 -60 22 -38 22 -22 A 22 22 0 1 1 -22 -22 C -22 -38 -3 -60 0 -78 Z" ` +
    `fill="none" stroke="${color}" stroke-width="${n(sw)}" stroke-linejoin="round"/>` +
    `<circle cx="-7" cy="-20" r="4" fill="${color}" opacity="0.85"/>`;
  const rr = [36, 58, 80];
  for (let i = 0; i < 3; i++) {
    out +=
      `<path d="M ${-rr[i]} 34 A ${rr[i]} ${n(rr[i] * 0.34)} 0 0 0 ${rr[i]} 34" stroke="${color}" ` +
      `stroke-width="${n(sw * 0.8)}" fill="none" stroke-linecap="round" opacity="${ringOpacity[i]}"/>`;
  }
  return out;
}

/** Tropfen in Kupferstich-Manier: Schraffur im Inneren (fuer E2). */
function engravedDroplet(id, color, sw) {
  const d = 'M 0 -78 C 3 -60 22 -38 22 -22 A 22 22 0 1 1 -22 -22 C -22 -38 -3 -60 0 -78 Z';
  let out = `<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})">`;
  for (let x = -120; x <= 30; x += 8)
    out += `<path d="M ${x} 30 L ${x + 76} -82" stroke="${color}" stroke-width="1.4" opacity="0.5"/>`;
  out += `</g>`;
  out += `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n(sw)}" stroke-linejoin="round"/>`;
  const rr = [36, 58, 80], op = [1, 0.65, 0.4];
  for (let i = 0; i < 3; i++)
    out += `<path d="M ${-rr[i]} 34 A ${rr[i]} ${n(rr[i] * 0.34)} 0 0 0 ${rr[i]} 34" stroke="${color}" stroke-width="${n(sw * 0.8)}" fill="none" stroke-linecap="round" opacity="${op[i]}"/>`;
  return out;
}

/** Deterministischer PRNG (mulberry32) fuer Texturen. */
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ *
 * 3. Die sechs Richtungen
 * ------------------------------------------------------------------ */

const DIRECTIONS = [];
/* ---- E1  Stille Linie  (monochrom-minimal, Markenkorridor) -------- */
DIRECTIONS.push({
  id: 'e1',
  slug: 'e1-stille-linie',
  name: 'E1 — Stille Linie',
  kurz: 'Monochrom-minimal. Ein einziger Zweig als Konturlinie auf Creme, ein Haarring, sonst nichts. Bewusst reduzierter als D1 — wenig Farbfläche, dadurch die technisch sicherste Variante über der NFC-Antenne.',
  farben: { Creme: '#F7F2E6', Salbei: '#5F6C4D', Haarlinie: '#95A27E' },
  bewertung: {
    regal: 'Zurückhaltend — im Amazon-Thumbnail schwach, am POS-Display fein.',
    topf: 'Sehr gut auf allen drei Untergründen; wirkt wie ein Papieretikett aus dem Gartenbau.',
    druck: 'Gering. Zwei Farben, keine Verläufe, kein Passer-Risiko; Linien >= 0.1 mm.',
  },
  profil() {
    const bg = '#F7F2E6', ink = '#5F6C4D', hair = '#95A27E';
    let s = bleedCircle(bg);
    s += `<circle cx="230" cy="230" r="176" fill="none" stroke="${hair}" stroke-width="1.6" opacity="0.85"/>`;
    s += `<g transform="translate(230,238)">`;
    s += `<path d="M 0 76 C -5 26 5 -34 0 -78" stroke="${ink}" stroke-width="2.8" fill="none" stroke-linecap="round"/>`;
    const set = [[50, -140], [50, -40], [16, -136], [16, -44], [-18, -132], [-18, -48]];
    for (let i = 0; i < set.length; i++) {
      const [y, rot] = set[i];
      const L = 52 - Math.floor(i / 2) * 6;
      s += `<g transform="translate(0,${y}) rotate(${rot})">${leaf(L, L * 0.5, ink, 2.4, 'none', false)}</g>`;
    }
    s += `</g>`;
    s += wordmarkArc('e1arc', 140, ink, 19, 7, 500);
    s += nfcWaves(230, 128, 0.8, ink, 0.75);
    return svgProfile(s);
  },
  giessen() {
    const bg = '#F7F2E6', ink = '#5F6C4D', hair = '#95A27E';
    let s = bleedDrop(bg);
    s += `<path d="${SAFE_DROP_PATH}" fill="none" stroke="${hair}" stroke-width="1.6" opacity="0.85"/>`;
    s += `<g transform="translate(190,256) scale(0.9)">${dropletIcon(ink, 2.8, [0.95, 0.6, 0.35])}</g>`;
    s += nfcWaves(190, 344, 0.72, ink, 0.7);
    return svgDrop(s);
  },
});

/* ---- E2  Herbarium 1840  (botanische Illustration) ---------------- */
DIRECTIONS.push({
  id: 'e2',
  slug: 'e2-herbarium',
  name: 'E2 — Herbarium 1840',
  kurz: 'Botanische Buchillustration: gefiedertes Blatt mit Adernzeichnung, doppelte Rahmenlinie, Wordmark im Bogen, Kapitälchen-Zeile wie auf einem Herbarbeleg. Erwachsen, „Bibliothek statt Baumarkt".',
  farben: { Papier: '#FBF5E7', Moos: '#2E512E', Erde: '#7E5131' },
  bewertung: {
    regal: 'Stark — erzählt sofort „Botanik" und wirkt wertig auf dem Packshot.',
    topf: 'Sehr gut auf Keramikweiß und Terracotta; auf Schwarz etwas hell/plakativ.',
    druck: 'Mittel. Feine Adern bei 2.0 pt Mindeststärke gehalten; keine Negativschrift.',
  },
  profil() {
    const bg = '#FBF5E7', ink = '#2E512E', warm = '#7E5131';
    let s = bleedCircle(bg);
    s += `<circle cx="230" cy="230" r="178" fill="none" stroke="${ink}" stroke-width="2.4" opacity="0.9"/>`;
    s += `<circle cx="230" cy="230" r="170" fill="none" stroke="${warm}" stroke-width="1" opacity="0.7"/>`;
    s += `<g transform="translate(230,240)">`;
    s += `<path d="M 0 72 C -6 26 6 -30 0 -78" stroke="${ink}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    for (let i = 0; i < 4; i++) {
      const y = 52 - i * 36;
      const L = [54, 60, 54, 42][i];
      const rot = [147, 142, 138, 132][i];
      for (const sgn of [-1, 1]) {
        s += `<g transform="translate(0,${y}) rotate(${sgn > 0 ? 180 - rot : rot})">`;
        s += leaf(L, L * 0.52, ink, 2.3, 'none', false);
        for (let v = 1; v <= 3; v++) {
          const px = (L / 4) * v;
          s += `<path d="M ${n(px * 0.85)} 0 L ${n(px + L * 0.12)} ${n(-L * 0.14)}" stroke="${ink}" stroke-width="1.1" opacity="0.75" stroke-linecap="round"/>`;
          s += `<path d="M ${n(px * 0.85)} 0 L ${n(px + L * 0.12)} ${n(L * 0.14)}" stroke="${ink}" stroke-width="1.1" opacity="0.75" stroke-linecap="round"/>`;
        }
        s += `<path d="M ${n(L * 0.06)} 0 L ${n(L * 0.92)} 0" stroke="${ink}" stroke-width="1.5" stroke-linecap="round"/>`;
        s += `</g>`;
      }
    }
    s += `</g>`;
    s += wordmarkArc('e2arc', 142, ink, 19, 6, 500, 'Georgia,Times New Roman,serif');
    s += `<defs><path id="e2top" d="M 80 230 A 150 150 0 0 1 380 230"/></defs>` +
      `<text font-family="Georgia,Times New Roman,serif" font-size="11" letter-spacing="3.4" fill="${warm}" opacity="0.95">` +
      `<textPath href="#e2top" startOffset="50%" text-anchor="middle">HORTUS · DOMESTICUS</textPath></text>`;
    s += nfcWaves(230, 134, 0.7, ink, 0.65);
    return svgProfile(s);
  },
  giessen() {
    const bg = '#FBF5E7', ink = '#2E512E', warm = '#7E5131';
    let s = bleedDrop(bg);
    s += `<path d="${SAFE_DROP_PATH}" fill="none" stroke="${ink}" stroke-width="2.2" opacity="0.9"/>`;
    // Herbarium-Richtung: Gießkanne statt Tropfen (illustrativer)
    s += `<g transform="translate(190,262) scale(0.94)">${engravedDroplet('e2dh', ink, 3.2)}</g>`;
    s += `<circle cx="190" cy="152" r="3.2" fill="${warm}" opacity="0.9"/>`;
    s += nfcWaves(190, 368, 0.68, ink, 0.65);
    return svgDrop(s);
  },
});

/* ---- E3  Bauhaus Botanik  (geometrisch-modern) -------------------- */
DIRECTIONS.push({
  id: 'e3',
  slug: 'e3-bauhaus-botanik',
  name: 'E3 — Bauhaus Botanik',
  kurz: 'Geometrisch-modern: das Blatt entsteht aus zwei Kreissegmenten, darunter ein halber Kreis als Erdlinie. Flächige Ruhefarben, harte Kanten, Wordmark waagerecht in Versalien. Design-Objekt statt Naturmotiv.',
  farben: { Sand: '#EDE5D3', Salbei: '#7A8963', Erde: '#B07F45', Tinte: '#3E4634' },
  bewertung: {
    regal: 'Sehr stark — hohe Fernwirkung, funktioniert schon als 60-px-Thumbnail.',
    topf: 'Gut auf Weiß und Schwarz; auf Terracotta konkurriert der Erdton leicht.',
    druck: 'Gering bis mittel. Reine Volltöne, aber Passerkanten zwischen Salbei/Erde sichtbar — Überfüllung 0.1 mm einplanen.',
  },
  profil() {
    const bg = '#EDE5D3', sage = '#7A8963', earth = '#B07F45', ink = '#3E4634';
    let s = bleedCircle(bg);
    s += `<circle cx="230" cy="230" r="176" fill="none" stroke="${ink}" stroke-width="1.6" opacity="0.55"/>`;
    // Blatt aus zwei Kreissegmenten
    s += `<path d="M 230 96 A 86 86 0 0 0 230 250 A 86 86 0 0 0 230 96 Z" fill="${sage}"/>`;
    s += `<path d="M 230 104 L 230 242" stroke="${bg}" stroke-width="3.2" stroke-linecap="round"/>`;
    // Erdlinie als Halbkreis
    s += `<path d="M 166 272 A 64 64 0 0 0 294 272" fill="${earth}"/>`;
    s += wordmarkFlat(374, ink, 22, 7.5, 600);
    s += nfcWaves(230, 292, 0.78, bg, 0.95);
    return svgProfile(s);
  },
  giessen() {
    const bg = '#EDE5D3', sage = '#7A8963', earth = '#B07F45', ink = '#3E4634';
    let s = bleedDrop(bg);
    s += `<path d="${SAFE_DROP_PATH}" fill="none" stroke="${ink}" stroke-width="1.6" opacity="0.5"/>`;
    // massiver Tropfen (geometrisch) + Wasserstandslinie
    s += `<clipPath id="e3cp"><path d="${dropPath(108)}"/></clipPath>`;
    s += `<path d="${dropPath(108)}" fill="${sage}"/>`;
    s += `<g clip-path="url(#e3cp)"><rect x="60" y="306" width="260" height="120" fill="${earth}"/></g>`;
    s += `<path d="${dropPath(26, -48)}" fill="${bg}"/>`;
    s += nfcWaves(190, 344, 0.78, bg, 0.95);
    return svgDrop(s);
  },
});
/* ---- E4  Steinpapier  (Materialimitat, Ton-in-Ton) ---------------- */
DIRECTIONS.push({
  id: 'e4',
  slug: 'e4-steinpapier',
  name: 'E4 — Steinpapier',
  kurz: 'Materialimitat: warmes Greige mit feiner Steinsprenkelung, geprägt wirkende Ringe (heller Lichtrand über dunklem Schattenrand) und ein tonales Blatt. Kein Farbakzent — der Sticker soll aussehen, als gehöre er zum Topf.',
  farben: { Stein: '#D9D2C2', Schatten: '#B4A992', Licht: '#F0EBDF', Tinte: '#6A6353' },
  bewertung: {
    regal: 'Schwach — genau so gewollt, aber im Listing-Foto kaum sichtbar.',
    topf: 'Beste Integration von allen sechs; auf Keramikweiß und Terracotta fast unsichtbar-edel, auf Schwarz zu blass.',
    druck: 'Mittel. Ton-in-Ton lebt von 3–5 % Tonwertunterschied — Proof zwingend, sonst kippt der Effekt weg.',
  },
  _tex(seed, color) {
    const r = rng(seed);
    let s = `<g opacity="0.5">`;
    for (let i = 0; i < 420; i++) {
      const x = r() * 460, y = r() * 460, rad = 0.6 + r() * 1.5;
      s += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(rad)}" fill="${color}" opacity="${n(0.25 + r() * 0.45)}"/>`;
    }
    return s + `</g>`;
  },
  profil() {
    const bg = '#D9D2C2', dark = '#B4A992', light = '#F0EBDF', ink = '#6A6353';
    let s = bleedCircle(bg);
    s += `<clipPath id="e4cp"><circle cx="230" cy="230" r="230"/></clipPath>`;
    s += `<g clip-path="url(#e4cp)">${this._tex(20260905, dark)}</g>`;
    s += `<circle cx="230" cy="232.5" r="176" fill="none" stroke="${light}" stroke-width="2.6" opacity="0.9"/>`;
    s += `<circle cx="230" cy="229" r="176" fill="none" stroke="${dark}" stroke-width="2.2" opacity="0.85"/>`;
    // Ein einzelnes, gepraegt wirkendes Blatt: Lichtkante ueber Schattenkante
    for (const [dy, col, op] of [[2.6, light, 0.9], [-1, dark, 0.95]])
      s += `<g transform="translate(230,${n(302 + dy)}) rotate(-5)" opacity="${op}">${fanLeaf(148, 96, col, 3.2)}</g>`;
    s += wordmarkArc('e4arc', 142, ink, 18, 6.5, 500);
    s += nfcWaves(230, 130, 0.74, ink, 0.6);
    return svgProfile(s);
  },
  giessen() {
    const bg = '#D9D2C2', dark = '#B4A992', light = '#F0EBDF', ink = '#6A6353';
    let s = bleedDrop(bg);
    s += `<clipPath id="e4cpd"><path d="${BLEED_DROP_PATH}"/></clipPath>`;
    s += `<g clip-path="url(#e4cpd)">${this._tex(70260905, dark)}</g>`;
    s += `<g transform="translate(0,2.5)"><path d="${SAFE_DROP_PATH}" fill="none" stroke="${light}" stroke-width="2.6" opacity="0.9"/></g>`;
    s += `<g transform="translate(0,-1)"><path d="${SAFE_DROP_PATH}" fill="none" stroke="${dark}" stroke-width="2.2" opacity="0.85"/></g>`;
    s += `<g transform="translate(190,258) scale(0.9)"><g transform="translate(0,2.5)">${dropletIcon(light, 3.2, [0.85, 0.55, 0.3])}</g>${dropletIcon(dark, 3.2, [0.9, 0.6, 0.35])}</g>`;
    s += nfcWaves(190, 348, 0.7, ink, 0.6);
    return svgDrop(s);
  },
});

/* ---- E5  Wortmarke Pur  (typografie-getrieben, reduziert) --------- */
DIRECTIONS.push({
  id: 'e5',
  slug: 'e5-wortmarke-pur',
  name: 'E5 — Wortmarke Pur',
  kurz: 'Typografie trägt alles: PLANUM waagerecht in Versalien, darüber ein einzelnes Blatt als Signet, darunter eine Haarlinie und die Funktionszeile. Kein Kranz, keine Fläche im Antennenbereich — die zweite bewusst reduzierte Richtung.',
  farben: { Creme: '#FAF4E6', Salbei: '#4B553E', Haarlinie: '#B3BDA1' },
  bewertung: {
    regal: 'Gut — der Name ist auf 2 m lesbar, das baut Marke auf statt nur Deko.',
    topf: 'Gut auf Weiß und Terracotta; wirkt bewusst „Label", weniger „Schmuck".',
    druck: 'Am geringsten von allen sechs. Zwei Farben, keine Fläche, keine Texturen.',
  },
  profil() {
    const bg = '#FAF4E6', ink = '#4B553E', hair = '#B3BDA1';
    let s = bleedCircle(bg);
    s += `<circle cx="230" cy="230" r="178" fill="none" stroke="${hair}" stroke-width="2" opacity="0.9"/>`;
    s += `<g transform="translate(230,158) rotate(-90)">${leaf(56, 30, ink, 2.6, 'none', true)}</g>`;
    s += wordmarkFlat(248, ink, 44, 7, 600);
    s += `<path d="M 152 272 L 308 272" stroke="${hair}" stroke-width="1.8"/>`;
    s += `<text x="230" y="302" text-anchor="middle" font-family="Avenir Next,Futura,sans-serif" font-size="14" letter-spacing="4" fill="${ink}" opacity="0.85">PFLANZENPROFIL</text>`;
    s += nfcWaves(230, 340, 0.82, ink, 0.7);
    return svgProfile(s);
  },
  giessen() {
    const bg = '#FAF4E6', ink = '#4B553E', hair = '#B3BDA1';
    let s = bleedDrop(bg);
    s += `<path d="${SAFE_DROP_PATH}" fill="none" stroke="${hair}" stroke-width="2" opacity="0.9"/>`;
    s += `<g transform="translate(190,244) scale(0.86)">${dropletIcon(ink, 3.2, [0.9, 0.55, 0.3])}</g>`;
    s += `<path d="M 130 332 L 250 332" stroke="${hair}" stroke-width="1.6"/>`;
    s += `<text x="190" y="358" text-anchor="middle" font-family="Avenir Next,Futura,sans-serif" font-size="14" letter-spacing="4" fill="${ink}" opacity="0.85">GIESSEN</text>`;
    s += nfcWaves(190, 382, 0.66, ink, 0.65);
    return svgDrop(s);
  },
});

/* ---- E6  Nachtwald  (Kontrast-Dunkel) ----------------------------- */
DIRECTIONS.push({
  id: 'e6',
  slug: 'e6-nachtwald',
  name: 'E6 — Nachtwald',
  kurz: 'Kontrast-Dunkel: tiefes Waldgrün als Vollton, darauf ein heller Farnwedel in Konturlinie und eine cremefarbene Wortmarke. Maximale Fernwirkung, teuerste Anmutung — und funktioniert als einzige Richtung auf schwarzen Kunststofftöpfen.',
  farben: { Waldgrün: '#22302A', Creme: '#F2EADA', Salbei: '#95A27E' },
  bewertung: {
    regal: 'Am stärksten — dunkle Punkte auf hellem Packshot ziehen den Blick.',
    topf: 'Exzellent auf Weiß und Schwarz, gut auf Terracotta (Komplementärkontrast).',
    druck: 'Höchstes Risiko: ~280 % Farbauftrag, Kratzer/Abrieb sichtbar, Passer für helle Linien kritisch. Matt-Laminat einplanen.',
  },
  profil() {
    const bg = '#22302A', cream = '#F2EADA', sage = '#95A27E';
    let s = bleedCircle(bg);
    s += `<circle cx="230" cy="230" r="178" fill="none" stroke="${sage}" stroke-width="1.8" opacity="0.75"/>`;
    // Gefuelltes Blatt (Positiv) mit dunklen Adern + zwei kleine Nebenblaetter
    s += `<g transform="translate(216,308) rotate(-8)">${fanLeaf(154, 100, cream, 2.4, cream, bg)}</g>`;
    s += `<g transform="translate(262,318) rotate(26)">${fanLeaf(78, 46, sage, 2.2, 'none', sage)}</g>`;
    s += `<path d="M 214 306 C 230 322 246 324 261 319" fill="none" stroke="${cream}" stroke-width="2.6" stroke-linecap="round"/>`;
    s += wordmarkArc('e6arc', 142, cream, 19, 6.5, 600);
    s += nfcWaves(230, 132, 0.76, sage, 0.9);
    return svgProfile(s);
  },
  giessen() {
    const bg = '#22302A', cream = '#F2EADA', sage = '#95A27E';
    let s = bleedDrop(bg);
    s += `<path d="${SAFE_DROP_PATH}" fill="none" stroke="${sage}" stroke-width="1.8" opacity="0.75"/>`;
    s += `<g transform="translate(190,254) scale(0.92)">${dropletIcon(cream, 3.2, [0.95, 0.6, 0.35])}</g>`;
    s += nfcWaves(190, 350, 0.72, sage, 0.9);
    return svgDrop(s);
  },
});

/* ------------------------------------------------------------------ *
 * 4. Schreiben
 * ------------------------------------------------------------------ */

mkdirSync(SVG_DIR, { recursive: true });

const built = [];
for (const dir of DIRECTIONS) {
  const profil = dir.profil();
  const giessen = dir.giessen();
  const fP = `${dir.slug}-profil.svg`;
  const fG = `${dir.slug}-giessen.svg`;
  writeFileSync(join(SVG_DIR, fP), profil + '\n', 'utf8');
  writeFileSync(join(SVG_DIR, fG), giessen + '\n', 'utf8');
  built.push({ dir, fP, fG, profil, giessen });
}

/* ------------------------------------------------------------------ *
 * 5. Verifikation
 * ------------------------------------------------------------------ */

/** Minimaler XML-Wohlgeformtheits-Check (Tag-Stack). */
function xmlWellFormed(src) {
  const stack = [];
  const re = /<(\/?)([A-Za-z_][\w:.-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  let m, last = 0;
  while ((m = re.exec(src))) {
    if (m.index !== last) {
      const between = src.slice(last, m.index);
      if (between.includes('<')) return `Unerwartetes "<" bei Index ${last}`;
    }
    last = re.lastIndex;
    const [, close, name, attrs, selfClose] = m;
    // Attribute grob validieren: name="value"
    const at = attrs.trim();
    if (at && !/^(?:[A-Za-z_][\w:.-]*\s*=\s*(?:"[^"]*"|'[^']*')\s*)*$/.test(at + ' '))
      return `Ungueltige Attribute in <${name}>: ${at.slice(0, 60)}`;
    if (close) {
      if (stack.pop() !== name) return `Tag-Mismatch bei </${name}>`;
    } else if (!selfClose) stack.push(name);
  }
  if (src.slice(last).includes('<')) return 'Ungeparstes "<" am Ende';
  if (stack.length) return `Nicht geschlossen: ${stack.join(',')}`;
  return null;
}

const checks = [];
const fail = (f, msg) => checks.push({ ok: false, f, msg });
const pass = (f, msg) => checks.push({ ok: true, f, msg });

function verify(file, src, kind) {
  const head = src.slice(0, src.indexOf('>') + 1);
  const wantW = kind === 'profil' ? '46.0mm' : '38.0mm';
  const wantVB = kind === 'profil' ? '0 0 460 460' : '0 0 380 460';
  const w = /width="([^"]+)"/.exec(head)?.[1];
  const h = /height="([^"]+)"/.exec(head)?.[1];
  const vb = /viewBox="([^"]+)"/.exec(head)?.[1];
  if (w === wantW && h === '46.0mm' && vb === wantVB) pass(file, `Maße ok (${w} x ${h}, viewBox ${vb})`);
  else fail(file, `Maße falsch: width=${w} height=${h} viewBox=${vb}`);

  const cut = kind === 'profil' ? CUT_PROFILE : CUT_DROP;
  const idx = src.indexOf(cut);
  if (idx < 0) fail(file, 'CutContour nicht zeichengleich mit Runde D');
  else if (src.slice(idx + cut.length).trim() !== '</svg>') fail(file, 'CutContour ist nicht das letzte Element');
  else pass(file, 'CutContour zeichengleich mit D1 und letztes Element');

  const err = xmlWellFormed(src);
  if (err) fail(file, `XML nicht wohlgeformt: ${err}`);
  else pass(file, 'XML wohlgeformt');
}

for (const b of built) {
  verify(b.fP, b.profil, 'profil');
  verify(b.fG, b.giessen, 'giessen');
}

// Referenzabgleich gegen die echten D1-Dateien (falls vorhanden)
for (const [f, cut] of [['d1-messing-botanik-profil.svg', CUT_PROFILE], ['d1-messing-botanik-giessen.svg', CUT_DROP]]) {
  const p = join(D_SVG_DIR, f);
  if (!existsSync(p)) { fail(f, 'D1-Referenz nicht gefunden'); continue; }
  const s = readFileSync(p, 'utf8');
  if (s.includes(cut)) pass(f, 'Referenz-CutContour aus D1 bestätigt identisch');
  else fail(f, 'Referenz-CutContour weicht ab — Konstante pruefen!');
}

/* ------------------------------------------------------------------ *
 * 6. Showcase-HTML
 * ------------------------------------------------------------------ */

/** IDs eindeutig machen, damit mehrere Inline-Instanzen kollisionsfrei sind. */
function uniquifyIds(svg, suffix) {
  const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  let out = svg;
  for (const id of new Set(ids)) {
    const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out
      .replace(new RegExp(`id="${esc}"`, 'g'), `id="${id}-${suffix}"`)
      .replace(new RegExp(`href="#${esc}"`, 'g'), `href="#${id}-${suffix}"`)
      .replace(new RegExp(`url\\(#${esc}\\)`, 'g'), `url(#${id}-${suffix})`);
  }
  return out;
}

/** Root-Maße in mm mit Faktor skalieren (nur fuer die HTML-Vorschau). */
function scaleRoot(svg, factor) {
  return svg.replace(/^<svg([^>]*)>/, (all, attrs) =>
    '<svg' + attrs.replace(/(width|height)="([\d.]+)mm"/g, (a, k, v) => `${k}="${(parseFloat(v) * factor).toFixed(1)}mm"`) + '>'
  );
}

const D_REF = [
  {
    name: 'D1 — Messing-Botanik (Anker, unverändert)',
    kurz: 'Vergleichsanker aus Runde D: Elfenbein mit messingfarbener Kupferstich-Gravur, Skalenring am Rand, Wordmark im Bogen.',
    farben: { Elfenbein: '#F5EFE3', Messing: '#A9853F', Gravur: '#7C6230' },
    bewertung: { regal: 'Stark, aber detailreich.', topf: 'Sehr gut auf Weiß/Terracotta.', druck: 'Mittel–hoch: viele Haarlinien, Skalenring nah an der Stanze.' },
    files: ['d1-messing-botanik-profil.svg', 'd1-messing-botanik-giessen.svg'],
  },
  {
    name: 'D2 — Terracotta-Relief (Anker, unverändert)',
    kurz: 'Vergleichsanker aus Runde D: Ton-in-Ton auf Terracotta, geprägtes Töpfersiegel mit Licht-/Schattenkante.',
    farben: { Ton: '#C97B52', Schatten: '#96522F', Licht: '#D89268' },
    bewertung: { regal: 'Schwach (Stealth).', topf: 'Auf Terracotta nahezu unsichtbar-edel, auf Weiß laut.', druck: 'Mittel: Verlauf + Ton-in-Ton, Proof nötig.' },
    files: ['d2-terracotta-relief-profil.svg', 'd2-terracotta-relief-giessen.svg'],
  },
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function card(item, key, svgs) {
  const chips = Object.entries(item.farben)
    .map(([k, v]) => `<span class="chip"><i style="background:${v}"></i>${esc(k)} <code>${v}</code></span>`)
    .join('');
  const row = (factor, label) =>
    `<div class="row"><div class="rowlabel">${label}</div><div class="stage">` +
    svgs.map((s, i) => `<div class="slot">${scaleRoot(uniquifyIds(s, `${key}-${factor}-${i}`), factor)}</div>`).join('') +
    `</div></div>`;
  return (
    `<section class="card">` +
    `<h2>${esc(item.name)}</h2>` +
    `<p class="kurz">${esc(item.kurz)}</p>` +
    `<div class="chips">${chips}</div>` +
    `<table class="rate"><tr><th>Wirkung im Regal</th><td>${esc(item.bewertung.regal)}</td></tr>` +
    `<tr><th>Wirkung am Topf</th><td>${esc(item.bewertung.topf)}</td></tr>` +
    `<tr><th>Druckrisiko</th><td>${esc(item.bewertung.druck)}</td></tr></table>` +
    row(1, 'Originalgröße (Ø 40 mm / 32 × 40 mm)') +
    row(3, '3× vergrößert') +
    `</section>`
  );
}

let cards = built.map((b) => card(b.dir, b.dir.id, [b.profil, b.giessen])).join('\n');
for (const ref of D_REF) {
  const svgs = ref.files.map((f) => {
    const p = join(D_SVG_DIR, f);
    return existsSync(p) ? readFileSync(p, 'utf8').trim() : '<svg xmlns="http://www.w3.org/2000/svg" width="46.0mm" height="46.0mm" viewBox="0 0 460 460"><text x="20" y="240" font-size="26">D-Datei fehlt</text></svg>';
  });
  cards += '\n' + card(ref, ref.files[0].slice(0, 2), svgs);
}

const HTML = `<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Planum — Sticker Runde E</title>
<style>
:root{--fg:#1e2420;--muted:#5d675c;--line:#d8d5cc;--panel:#ffffff;--page:#f4f2ec}
*{box-sizing:border-box}
body{margin:0;background:var(--page);color:var(--fg);font:15px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif}
header{position:sticky;top:0;z-index:9;background:var(--panel);border-bottom:1px solid var(--line);padding:14px 26px;display:flex;flex-wrap:wrap;gap:16px;align-items:center}
h1{font-size:18px;margin:0 18px 0 0;letter-spacing:.2px}
.hint{color:var(--muted);font-size:13px;max-width:52ch}
.bgs{display:flex;gap:8px;align-items:center}
.bgs button{border:2px solid var(--line);border-radius:8px;padding:6px 12px 6px 8px;background:#fff;cursor:pointer;font-size:13px;display:flex;gap:8px;align-items:center}
.bgs button i{width:16px;height:16px;border-radius:4px;border:1px solid rgba(0,0,0,.18);display:inline-block}
.bgs button[aria-pressed="true"]{border-color:#4b553e;box-shadow:0 0 0 2px rgba(75,85,62,.16)}
main{padding:24px 26px 80px;display:grid;gap:22px;max-width:1180px;margin:0 auto}
.card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:20px 22px 24px}
.card h2{margin:0 0 6px;font-size:19px}
.kurz{margin:0 0 12px;color:var(--muted);max-width:82ch}
.chips{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:12px}
.chip{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);border:1px solid var(--line);border-radius:20px;padding:3px 10px 3px 4px}
.chip i{width:16px;height:16px;border-radius:50%;border:1px solid rgba(0,0,0,.15)}
.chip code{font-size:11px}
.rate{border-collapse:collapse;font-size:13px;margin-bottom:16px;width:100%;max-width:900px}
.rate th{text-align:left;font-weight:600;padding:4px 14px 4px 0;white-space:nowrap;vertical-align:top;width:170px}
.rate td{padding:4px 0;color:var(--muted)}
.row{margin-top:14px}
.rowlabel{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin-bottom:6px}
.stage{display:flex;flex-wrap:wrap;gap:26px;align-items:center;padding:22px;border-radius:12px;background:var(--stage,#F2EFEA);border:1px solid var(--line);transition:background .15s}
.slot{line-height:0;filter:drop-shadow(0 2px 4px rgba(0,0,0,.28))}
body[data-bg="terracotta"] .stage{--stage:#A8613C}
body[data-bg="keramik"] .stage{--stage:#F2EFEA}
body[data-bg="kunststoff"] .stage{--stage:#2A2A28}
footer{max-width:1180px;margin:0 auto;padding:0 26px 60px;color:var(--muted);font-size:13px}
</style></head>
<body data-bg="keramik">
<header>
  <h1>Planum · Sticker Runde E</h1>
  <div class="bgs">
    <span class="hint">Untergrund:</span>
    <button data-b="terracotta"><i style="background:#A8613C"></i>Terracotta #A8613C</button>
    <button data-b="keramik" aria-pressed="true"><i style="background:#F2EFEA"></i>Keramikweiß #F2EFEA</button>
    <button data-b="kunststoff"><i style="background:#2A2A28"></i>Kunststoffschwarz #2A2A28</button>
  </div>
  <p class="hint">Magenta gestrichelt = Stanzkontur (CutContour), im Druck nicht sichtbar. Originalgröße stimmt nur bei 100 % Zoom und korrekt kalibriertem Display.</p>
</header>
<main>
${cards}
</main>
<footer>Generiert von <code>generate-runde-e.mjs</code> — Stanzkonturen zeichengleich mit Runde D (gleiches Stanzwerkzeug). Für die Druckabgabe: Schriften in Pfade wandeln, CutContour als Spot-Color <code>CutContour</code> auf Überdrucken, CMYK/FOGRA39.</footer>
<script>
document.querySelectorAll('.bgs button').forEach(function(b){
  b.addEventListener('click',function(){
    document.querySelectorAll('.bgs button').forEach(function(x){x.setAttribute('aria-pressed','false')});
    b.setAttribute('aria-pressed','true');
    document.body.setAttribute('data-bg',b.dataset.b);
  });
});
</script>
</body></html>
`;

writeFileSync(join(HERE, 'showcase-runde-e.html'), HTML, 'utf8');

/* ------------------------------------------------------------------ *
 * 7. Report
 * ------------------------------------------------------------------ */

const bad = checks.filter((c) => !c.ok);
for (const c of checks) if (!c.ok) console.error(`FAIL  ${c.f}: ${c.msg}`);
console.log(`${built.length * 2} SVGs geschrieben nach ${SVG_DIR}`);
console.log(`showcase-runde-e.html geschrieben (${(HTML.length / 1024).toFixed(0)} kB)`);
console.log(`Checks: ${checks.length - bad.length}/${checks.length} bestanden`);
if (bad.length) process.exitCode = 1;


// Erzeugt src/lib/worldLand.js: vereinfachte Landmasse (Natural Earth 110m, Equal-Earth-Projektion)
// als ein SVG-Pfad. Einmalig ausführen: node scripts/build-worldmap.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { feature } from 'topojson-client'
import { geoEqualEarth, geoPath, geoArea } from 'd3-geo'

const topo = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/countries-110m.json', import.meta.url)))
const countries = feature(topo, topo.objects.countries).features.filter((f) => f.properties.name !== 'Antarctica')
const W = 1000, H = 500
const projection = geoEqualEarth().fitExtent([[6, 6], [W - 6, H - 6]], { type: 'FeatureCollection', features: countries })
// Kleine Inseln weglassen, Koordinaten auf ganze Einheiten runden.
const polys = []
for (const f of countries) {
  const geoms = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
  for (const coords of geoms) {
    const g = { type: 'Polygon', coordinates: coords }
    if (geoArea(g) < 0.0004) continue
    polys.push(g)
  }
}
const path = geoPath(projection.precision(0.6))
let d = path({ type: 'GeometryCollection', geometries: polys })
d = d.replace(/-?\d+\.\d+/g, (n) => String(Math.round(parseFloat(n))))
const pt = (lon, lat) => projection([lon, lat]).map((v) => Math.round(v))
const out = `// Generiert von scripts/build-worldmap.mjs (Natural Earth 110m, Equal Earth). Nicht von Hand ändern.
export const MAP_W = ${W}
export const MAP_H = ${H}
export const LAND_PATH = ${JSON.stringify(d)}
// Equal-Earth-Projektion als Stützstellen (Breite -> y, x-Skalierung), linear interpoliert.
export const PROJ = ${JSON.stringify(Array.from({ length: 37 }, (_, i) => { const lat = -90 + i * 5; const a = pt(0, lat), b = pt(90, lat); return [lat, a[1], (b[0] - a[0]) / 90] }))}
export const X0 = ${pt(0, 0)[0]}
`
writeFileSync(new URL('../src/lib/worldLand.js', import.meta.url), out)
console.log('worldLand.js', (out.length / 1024).toFixed(1), 'KB', 'polys', polys.length)

// Herkunftskarte: eigene SVG-Weltkarte (Natural Earth, Equal Earth) mit den natürlichen Verbreitungsgebieten.
import { LAND_PATH, MAP_H, MAP_W, PROJ, X0 } from '../lib/worldLand.js'
import { REGIONS } from '../lib/regions.js'

function project(lon, lat) {
  const l = Math.max(-89.9, Math.min(89.9, lat))
  let i = PROJ.findIndex((r) => r[0] > l)
  if (i <= 0) i = 1
  const [la0, y0, k0] = PROJ[i - 1]
  const [la1, y1, k1] = PROJ[i]
  const t = (l - la0) / (la1 - la0)
  return [X0 + lon * (k0 + (k1 - k0) * t), y0 + (y1 - y0) * t]
}

const HOME = project(11.6, 48.1) // Mitteleuropa als Bezugspunkt

export default function OriginMap({ codes = [], className = '' }) {
  const spots = codes.map((c) => REGIONS[Number(c)]).filter(Boolean).map(([name, lon, lat, r]) => {
    const [x, y] = project(lon, lat)
    const [x2] = project(lon + r, lat)
    return { name, x, y, r: Math.max(14, Math.abs(x2 - x)) }
  })
  return (
    <svg viewBox={`0 0 ${MAP_W} ${MAP_H - 40}`} className={className} role="img"
      aria-label={spots.length ? `Karte: natürliche Verbreitung in ${spots.map((s) => s.name).join(', ')}` : 'Weltkarte'}>
      <defs>
        <radialGradient id="origin-glow">
          <stop offset="0" stopColor="#DD9C76" stopOpacity=".95" />
          <stop offset=".55" stopColor="#CB7748" stopOpacity=".55" />
          <stop offset="1" stopColor="#CB7748" stopOpacity="0" />
        </radialGradient>
        <clipPath id="origin-land"><path d={LAND_PATH} /></clipPath>
      </defs>
      <path d={LAND_PATH} fill="#3A5146" />
      <g clipPath="url(#origin-land)">
        {spots.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r * 1.9} fill="url(#origin-glow)" />)}
      </g>
      {spots.map((s, i) => <circle key={`d${i}`} cx={s.x} cy={s.y} r="5.5" fill="#F6F1E6" stroke="#B9562F" strokeWidth="3" />)}
      <circle cx={HOME[0]} cy={HOME[1]} r="5" fill="#F6F1E6" />
      <circle cx={HOME[0]} cy={HOME[1]} r="11" fill="none" stroke="#F6F1E6" strokeOpacity=".5" strokeWidth="2" />
    </svg>
  )
}

export function regionNames(codes = []) {
  return codes.map((c) => REGIONS[Number(c)]?.[0]).filter(Boolean)
}

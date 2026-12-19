// Pflege-Momente: frei gezeichnete Motive in den Farben der Marke, eine Szene je Pflegeaktion.
// Jede Szene zeichnet für die Zeit t (Sekunden seit Beginn) in einen 2D-Kontext der Größe w × h.
// Alle "Zufallswerte" sind feste Werte je Index (seed), damit keine Bahn springt.

const C = {
  forest600: '#3A5146', forest700: '#2C3D35', forest800: '#22302A',
  moss300: '#93B596', moss400: '#66926B', moss500: '#467550', moss600: '#2F5B3D', moss700: '#274A33',
  sage200: '#B9C8BC', olive: '#95A27E',
  water100: '#DCE9EF', water400: '#7DAFC6', water500: '#5B8FA8', water700: '#3D6A80',
  clay300: '#DD9C76', clay400: '#CB7748', clay500: '#B9562F', clay600: '#A0461F',
  earth500: '#B07F45', earth700: '#7E5131', earth800: '#69432E', earth900: '#5A3A29',
  ochre100: '#F3E7C4', ochre400: '#C9A446', ochre500: '#AF8A2C',
  paper: '#FBF7EE', paper50: '#FFFDF8',
  steel: '#D5DCD8', steelDark: '#97A39C',
}

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const mix = (a, b, k) => a + (b - a) * k
const easeOut = (v) => 1 - Math.pow(1 - clamp(v), 3)
const easeIn = (v) => Math.pow(clamp(v), 2)
const easeInOut = (v) => { const x = clamp(v); return x * x * (3 - 2 * x) }
const easeOutBack = (v) => {
  const x = clamp(v)
  if (x >= 1) return 1
  const c1 = 1.70158, c3 = c1 + 1
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2)
}
const seed = (i, salt = 0) => { const v = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453; return v - Math.floor(v) }
const unit = (w, h) => Math.min(w / 390, h / 760, 1.35)
const TAU = Math.PI * 2

function circle(ctx, x, y, r, color, alpha = 1) {
  if (r <= 0 || alpha <= 0) return
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.fill()
  ctx.globalAlpha = 1
}

// Blatt entlang der negativen y-Achse, Stiel am Ursprung; die rechte Hälfte etwas dunkler.
function leaf(ctx, len, wid, light, dark) {
  ctx.fillStyle = light
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.bezierCurveTo(wid, -len * 0.22, wid * 0.85, -len * 0.78, 0, -len)
  ctx.bezierCurveTo(-wid * 0.85, -len * 0.78, -wid, -len * 0.22, 0, 0)
  ctx.fill()
  ctx.fillStyle = dark
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.bezierCurveTo(wid, -len * 0.22, wid * 0.85, -len * 0.78, 0, -len)
  ctx.closePath()
  ctx.fill()
}

// Tropfen mit Spitze entgegen der Flugrichtung.
function drop(ctx, x, y, r, angle, color, dark) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(-r * 2.4, 0)
  ctx.quadraticCurveTo(-r * 0.9, -r, 0, -r)
  ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2)
  ctx.quadraticCurveTo(-r * 0.9, r, -r * 2.4, 0)
  ctx.fill()
  if (dark) {
    ctx.fillStyle = dark
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI / 2)
    ctx.quadraticCurveTo(-r * 0.9, r, -r * 2.4, 0)
    ctx.quadraticCurveTo(-r, r * 0.2, 0, 0)
    ctx.fill()
  }
  circle(ctx, r * 0.15, -r * 0.4, r * 0.28, C.paper50, 0.85)
  ctx.restore()
}

// Vierzackiger Stern mit eingezogenen Flanken.
function sparkle(ctx, x, y, r, color, alpha = 1) {
  if (r <= 0) return
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x, y - r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.quadraticCurveTo(x, y, x, y + r)
  ctx.quadraticCurveTo(x, y, x - r, y)
  ctx.quadraticCurveTo(x, y, x, y - r)
  ctx.fill()
  ctx.globalAlpha = 1
}

// Terrakottatopf, Ursprung unten mittig. Höhe 96, Breite oben 112 (× s). squash < 1 staucht.
function pot(ctx, x, y, s, { squash = 1, tilt = 0, soil = true } = {}) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(tilt)
  ctx.scale(s * (1 + (1 - squash) * 0.7), s * squash)
  ctx.fillStyle = C.clay400
  ctx.beginPath()
  ctx.moveTo(-48, -82)
  ctx.lineTo(48, -82)
  ctx.lineTo(37, -6)
  ctx.quadraticCurveTo(36, 0, 30, 0)
  ctx.lineTo(-30, 0)
  ctx.quadraticCurveTo(-36, 0, -37, -6)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = C.clay500
  ctx.beginPath()
  ctx.moveTo(18, -82)
  ctx.lineTo(48, -82)
  ctx.lineTo(37, -6)
  ctx.quadraticCurveTo(36, 0, 30, 0)
  ctx.lineTo(12, 0)
  ctx.closePath()
  ctx.fill()
  // Rand
  ctx.fillStyle = C.clay300
  roundRect(ctx, -56, -98, 112, 20, 7)
  ctx.fill()
  ctx.fillStyle = C.clay400
  roundRect(ctx, 22, -98, 34, 20, 7)
  ctx.fill()
  if (soil) {
    ctx.fillStyle = C.earth900
    ctx.beginPath()
    ctx.ellipse(0, -96, 49, 7, 0, 0, TAU)
    ctx.fill()
  }
  ctx.restore()
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

const PLANT_LEAVES = [
  [-66, 70, 26, C.moss600, C.moss700],
  [66, 66, 25, C.moss600, C.moss700],
  [-34, 92, 31, C.moss500, C.moss600],
  [36, 88, 30, C.moss500, C.moss600],
  [2, 104, 33, C.moss400, C.moss500],
]

// Kleine Zimmerpflanze, Ursprung auf der Erdoberfläche. perk hebt die Blätter, sway lässt sie schwingen.
function plant(ctx, x, y, s, { perk = 0, sway = 0, rot = 0, rootBall = false } = {}) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.scale(s, s)
  if (rootBall) {
    ctx.fillStyle = C.earth800
    ctx.beginPath()
    ctx.ellipse(0, 26, 42, 30, 0, 0, TAU)
    ctx.fill()
    ctx.fillStyle = C.earth900
    ctx.beginPath()
    ctx.ellipse(10, 34, 26, 18, 0.3, 0, TAU)
    ctx.fill()
    for (let i = 0; i < 7; i++) circle(ctx, -30 + seed(i, 31) * 60, 6 + seed(i, 32) * 42, 2.5 + seed(i, 33) * 2.5, C.earth500, 0.8)
  }
  ctx.fillStyle = C.moss700
  ctx.beginPath()
  ctx.ellipse(0, -4, 17, 11, 0, 0, TAU)
  ctx.fill()
  PLANT_LEAVES.forEach(([deg, len, wid, light, dark], i) => {
    ctx.save()
    const lift = perk * (deg === 0 ? 0 : -Math.sign(deg) * 10)
    ctx.rotate(((deg + lift) * Math.PI) / 180 + sway * (0.05 + i * 0.012))
    ctx.fillStyle = C.moss700
    ctx.fillRect(-2.5, -16, 5, 17)
    ctx.translate(0, -14)
    const grow = 1 + perk * 0.07
    leaf(ctx, len * grow, wid, light, dark)
    ctx.restore()
  })
  ctx.restore()
}

// ── Gießen: Kanne links oben, ein Bogen aus Tropfen fliegt quer über den Bildschirm auf die Pflanze.
function canPose(w, h, t, u) {
  const enter = easeOutBack(t / 0.34)
  const leave = easeIn((t - 1.32) / 0.42)
  const x = mix(-0.4 * w, w * 0.2, enter) - leave * 0.75 * w
  const y = h * 0.44 - leave * h * 0.08
  const tilt = (easeInOut((t - 0.2) / 0.24) - easeInOut((t - 1.12) / 0.26)) * 0.62
  return { x, y, tilt, s: 1.05 * u }
}

function spoutTip(pose) {
  const lx = 104, ly = -38
  const c = Math.cos(pose.tilt), sn = Math.sin(pose.tilt)
  return { x: pose.x + (lx * c - ly * sn) * pose.s, y: pose.y + (lx * sn + ly * c) * pose.s }
}

function wateringCan(ctx, pose) {
  ctx.save()
  ctx.translate(pose.x, pose.y)
  ctx.rotate(pose.tilt)
  ctx.scale(pose.s, pose.s)
  // Bügel
  ctx.strokeStyle = C.water700
  ctx.lineWidth = 11
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(-14, -34, 32, Math.PI * 1.05, Math.PI * 1.95)
  ctx.stroke()
  // Ausguss
  ctx.fillStyle = C.water700
  ctx.beginPath()
  ctx.moveTo(26, 6)
  ctx.lineTo(96, -40)
  ctx.lineTo(104, -30)
  ctx.lineTo(32, 26)
  ctx.closePath()
  ctx.fill()
  ctx.save()
  ctx.translate(102, -38)
  ctx.rotate(-0.6)
  ctx.fillStyle = C.water500
  ctx.beginPath()
  ctx.ellipse(0, 0, 8, 13, 0, 0, TAU)
  ctx.fill()
  ctx.restore()
  // Körper
  ctx.fillStyle = C.water500
  roundRect(ctx, -50, -36, 84, 76, 16)
  ctx.fill()
  ctx.fillStyle = C.water400
  roundRect(ctx, -42, -28, 16, 60, 8)
  ctx.fill()
  ctx.fillStyle = C.water700
  ctx.beginPath()
  ctx.ellipse(-8, -36, 34, 6, 0, 0, TAU)
  ctx.fill()
  ctx.restore()
}

const WATER_DROPS = 34
function water(ctx, w, h, t) {
  const u = unit(w, h)
  const potX = w * 0.74, potY = h * 0.9, potS = 1.12 * u
  const soilY = potY - 96 * potS
  const g = h * 3.1
  const pop = easeOutBack(t / 0.3)

  // Wie stark die Pflanze gerade aufblüht: Summe der zuletzt gelandeten Tropfen.
  let perk = 0
  const drops = []
  for (let i = 0; i < WATER_DROPS; i++) {
    const te = 0.38 + i * 0.022
    const T = 0.62 + seed(i, 3) * 0.14
    if (t < te) continue
    const o = spoutTip(canPose(w, h, te, u))
    const tx = potX + (seed(i, 1) - 0.5) * 120 * u
    const ty = soilY - seed(i, 2) * 70 * u
    const vx = (tx - o.x) / T
    const vy = (ty - o.y - 0.5 * g * T * T) / T
    const dt = t - te
    if (dt < T) {
      drops.push({ x: o.x + vx * dt, y: o.y + vy * dt + 0.5 * g * dt * dt, a: Math.atan2(vy + g * dt, vx), r: (5.5 + seed(i, 4) * 4) * u })
    } else {
      const since = dt - T
      perk += Math.exp(-since * 5) * 0.16
      if (since < 0.34) {
        for (let k = 0; k < 3; k++) {
          const ang = -Math.PI / 2 + (k - 1) * 0.85 + (seed(i, 5 + k) - 0.5) * 0.4
          const sp = (90 + seed(i, 8 + k) * 90) * u
          const sx = tx + Math.cos(ang) * sp * since
          const sy = ty + Math.sin(ang) * sp * since + 0.5 * g * 0.35 * since * since
          circle(ctx, sx, sy, (2 + seed(i, 11 + k) * 1.8) * u, C.water400, 1 - since / 0.34)
        }
      }
    }
  }
  perk = clamp(perk, 0, 1)

  // Feuchte Erde und Pflanze
  pot(ctx, potX, potY, potS * pop)
  const wet = clamp((t - 0.9) / 0.6)
  ctx.globalAlpha = wet * 0.55
  ctx.fillStyle = C.earth900
  ctx.beginPath()
  ctx.ellipse(potX, soilY, 46 * potS, 6 * potS, 0, 0, TAU)
  ctx.fill()
  ctx.globalAlpha = 1
  plant(ctx, potX, soilY, 1.12 * u * pop, { perk, sway: Math.sin(t * 7) * perk })

  wateringCan(ctx, canPose(w, h, t, u))
  for (const d of drops) drop(ctx, d.x, d.y, d.r, d.a, C.water400, C.water500)

  // Zum Schluss funkelt die Pflanze kurz.
  ;[[-0.55, -1.25, 1.25], [0.6, -1.05, 1.38], [0.05, -1.6, 1.48]].forEach(([dx, dy, at], i) => {
    const k = (t - at) / 0.42
    if (k > 0 && k < 1) sparkle(ctx, potX + dx * 100 * u, soilY + dy * 100 * u, Math.sin(k * Math.PI) * (12 + i * 3) * u, C.water400)
  })
}

// ── Schneiden: drei Scheren schnippeln quer durchs Bild, lose Blätter wirbeln heraus.
const SCISSORS = [
  { y: 0.24, dir: 1, t0: 0.0, t1: 1.0 },
  { y: 0.52, dir: -1, t0: 0.2, t1: 1.2 },
  { y: 0.78, dir: 1, t0: 0.42, t1: 1.42 },
]
function scissorPos(k, w, h, t, u) {
  const s = SCISSORS[k]
  const p = (t - s.t0) / (s.t1 - s.t0)
  const xFrac = s.dir > 0 ? mix(-0.22, 1.22, p) : mix(1.22, -0.22, p)
  return { x: xFrac * w, y: s.y * h + Math.sin(p * TAU * 1.2 + k) * 26 * u, p }
}

function scissors(ctx, x, y, s, angle, open) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(s, s)
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.rotate(side * open / 2)
    // Griffring
    ctx.strokeStyle = side < 0 ? C.clay500 : C.clay400
    ctx.lineWidth = 8
    ctx.beginPath()
    ctx.ellipse(-46, side * 9, 15, 11, 0, 0, TAU)
    ctx.stroke()
    ctx.fillStyle = side < 0 ? C.clay500 : C.clay400
    roundRect(ctx, -34, side * 4 - 4, 30, 8, 4)
    ctx.fill()
    // Klinge
    ctx.fillStyle = side < 0 ? C.steelDark : C.steel
    ctx.beginPath()
    ctx.moveTo(-8, -5 * side)
    ctx.bezierCurveTo(22, -9 * side, 58, -6 * side, 86, 0)
    ctx.bezierCurveTo(58, 2 * side, 22, 4 * side, -8, 5 * side)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  circle(ctx, 0, 0, 5, C.forest700)
  ctx.restore()
}

const PRUNE_LEAVES = 33
const AMBIENT_LEAVES = 12
const LEAF_COLORS = [[C.moss400, C.moss500], [C.moss500, C.moss600], [C.olive, C.moss500], [C.moss300, C.moss400]]
function prune(ctx, w, h, t) {
  const u = unit(w, h)
  const fall = h * 0.55

  const drawLeaf = (x, y, i, dt) => {
    const [light, dark] = LEAF_COLORS[i % LEAF_COLORS.length]
    const flutter = Math.max(0.25, Math.abs(Math.cos(dt * (4.5 + seed(i, 5) * 3) + seed(i, 6) * TAU)))
    const sc = (0.6 + seed(i, 7) * 0.55) * u
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(seed(i, 8) * TAU + dt * (1.6 + seed(i, 9) * 2.4) * (i % 2 ? 1 : -1))
    ctx.scale(sc, sc * flutter)
    ctx.translate(0, 22)
    leaf(ctx, 44, 17, light, dark)
    ctx.restore()
  }

  // Blätter, die schon vom ersten Bild an fallen
  for (let i = 0; i < AMBIENT_LEAVES; i++) {
    const dt = t + seed(i, 21) * 0.5
    const x = (0.05 + seed(i, 22) * 0.9) * w + Math.sin(dt * 2.4 + i) * 30 * u - dt * 40 * u
    const y = -40 * u + dt * (0.45 + seed(i, 23) * 0.35) * h
    drawLeaf(x, y, i + 100, dt)
  }

  // Abgeschnittene Blätter entlang der Scherenbahnen
  for (let i = 0; i < PRUNE_LEAVES; i++) {
    const k = i % 3
    const s = SCISSORS[k]
    const ts = s.t0 + (0.08 + seed(i, 1) * 0.84) * (s.t1 - s.t0)
    if (t < ts) continue
    const o = scissorPos(k, w, h, ts, u)
    const dt = t - ts
    const vx = (-70 + seed(i, 2) * 140) * u + s.dir * 60 * u
    const vy = (-150 - seed(i, 3) * 120) * u
    const x = o.x + vx * dt + Math.sin(dt * 3.5 + seed(i, 4) * TAU) * 22 * u
    const y = o.y + vy * dt + 0.5 * fall * dt * dt
    if (y > h + 60) continue
    drawLeaf(x, y, i, dt)
  }

  SCISSORS.forEach((s, k) => {
    const pos = scissorPos(k, w, h, t, u)
    if (pos.p <= 0 || pos.p >= 1) return
    const open = 0.08 + 0.5 * Math.abs(Math.sin(t * 12 + k * 1.3))
    const angle = (s.dir > 0 ? 0 : Math.PI) + Math.sin(t * 5 + k) * 0.12
    scissors(ctx, pos.x, pos.y, 1.15 * u, angle, open)
  })
}

// ── Umtopfen: die Pflanze hebt aus dem kleinen Topf, ein großer rollt herein, sie landet, Erde spritzt.
function repot(ctx, w, h, t) {
  const u = unit(w, h)
  const cx = w / 2, base = h * 0.8
  const smallS = 0.8 * u, bigS = 1.25 * u
  const pop = easeOutBack(t / 0.3)
  const lift = easeInOut((t - 0.3) / 0.38)
  const out = easeIn((t - 0.52) / 0.34)
  const inn = easeOutBack((t - 0.58) / 0.42)
  const land = 1.16
  const dropK = easeIn((t - 0.96) / (land - 0.96))

  const smallSoil = base - 96 * smallS
  const bigSoil = base - 96 * bigS
  const liftedY = smallSoil - h * 0.24
  let plantY = mix(smallSoil, liftedY, lift)
  if (t > 0.96) plantY = mix(liftedY, bigSoil, dropK)
  const inBig = t >= land
  const plantS = (inBig ? mix(0.82, 1.02, easeOutBack((t - land) / 0.4)) : 0.82) * u * pop
  const wiggle = Math.sin(t * 16) * 0.07 * lift * (1 - dropK)

  const bigX = mix(1.4 * w, cx, inn)
  const since = t - land
  const squash = since > 0 ? 1 - 0.13 * Math.exp(-since * 7) * Math.cos(since * 22) : 1
  plant(ctx, cx, plantY, plantS, {
    rot: wiggle,
    rootBall: lift > 0.02 && !inBig,
    perk: inBig ? clamp(since * 2) : 0,
    sway: inBig ? Math.sin(t * 9) * Math.exp(-since * 3) : 0,
  })
  // Kleiner Topf geht nach links, der große rollt von rechts herein.
  if (out < 1) pot(ctx, cx - out * 0.9 * w, base, smallS * pop, { tilt: -out * 0.6 })
  if (t > 0.58) pot(ctx, bigX, base, bigS, { squash })

  // Erdkrumen beim Aufsetzen
  if (since > 0) {
    const rimY = base - 96 * bigS
    for (let i = 0; i < 28; i++) {
      const ang = -Math.PI * (0.08 + seed(i, 1) * 0.84)
      const sp = (220 + seed(i, 2) * 300) * u
      const x = cx + (seed(i, 3) - 0.5) * 90 * u + Math.cos(ang) * sp * since
      const y = rimY + Math.sin(ang) * sp * since + 0.5 * 1500 * u * since * since
      const color = [C.earth700, C.earth900, C.earth500, C.earth800][i % 4]
      circle(ctx, x, y, (3 + seed(i, 4) * 4.5) * u, color, clamp(1 - (since - 0.35) / 0.35))
    }
    ;[[-0.8, -1.9, 0.25], [0.85, -1.7, 0.36], [0.1, -2.4, 0.48]].forEach(([dx, dy, at], i) => {
      const k = (since - at) / 0.4
      if (k > 0 && k < 1) sparkle(ctx, cx + dx * 100 * u, rimY + dy * 100 * u, Math.sin(k * Math.PI) * (13 + i * 3) * u, C.ochre400)
    })
  }
}

// ── Besprühen: Sprühflasche links, drei Stöße feiner Nebel ziehen über den Bildschirm, Tau auf einem Blatt.
const MIST_SHOTS = [0.3, 0.66, 1.02]
function bottlePose(w, h, t, u) {
  const enter = easeOutBack(t / 0.3)
  const leave = easeIn((t - 1.45) / 0.35)
  let squeeze = 0
  for (const s of MIST_SHOTS) if (t >= s) squeeze = Math.max(squeeze, Math.exp(-(t - s) * 11))
  return { x: mix(-0.3 * w, w * 0.16, enter) - leave * 0.5 * w - squeeze * 5 * u, y: h * 0.84, s: 1.08 * u, squeeze }
}

function sprayBottle(ctx, p) {
  ctx.save()
  ctx.translate(p.x, p.y)
  ctx.scale(p.s, p.s)
  // Körper aus klarem Kunststoff mit Wasser
  ctx.fillStyle = C.water100
  roundRect(ctx, -36, -150, 72, 150, 20)
  ctx.fill()
  ctx.save()
  roundRect(ctx, -36, -150, 72, 150, 20)
  ctx.clip()
  ctx.fillStyle = C.water400
  ctx.fillRect(-40, -92, 80, 96)
  ctx.fillStyle = C.water500
  ctx.fillRect(14, -92, 26, 96)
  ctx.restore()
  ctx.fillStyle = C.paper50
  ctx.globalAlpha = 0.7
  roundRect(ctx, -26, -138, 10, 110, 5)
  ctx.fill()
  ctx.globalAlpha = 1
  // Hals und Kopf
  ctx.fillStyle = C.forest600
  roundRect(ctx, -16, -170, 32, 24, 6)
  ctx.fill()
  ctx.fillStyle = C.forest700
  roundRect(ctx, -24, -208, 58, 40, 12)
  ctx.fill()
  ctx.fillStyle = C.forest800
  roundRect(ctx, 30, -200, 18, 14, 4)
  ctx.fill()
  // Abzug
  ctx.save()
  ctx.translate(20, -170)
  ctx.rotate(-0.45 * p.squeeze)
  ctx.fillStyle = C.forest600
  ctx.beginPath()
  ctx.moveTo(-4, 0)
  ctx.lineTo(10, 0)
  ctx.quadraticCurveTo(14, 22, 8, 42)
  ctx.lineTo(1, 42)
  ctx.quadraticCurveTo(4, 20, -4, 0)
  ctx.fill()
  ctx.restore()
  ctx.restore()
}

const DEW = [[0.0, 0.25, 7], [-0.18, 0.4, 5], [0.2, 0.46, 8], [-0.08, 0.6, 6], [0.14, 0.7, 5], [-0.22, 0.72, 7],
  [0.05, 0.84, 6], [0.24, 0.3, 4], [-0.12, 0.18, 4], [0.1, 0.56, 4], [-0.02, 0.44, 4], [0.2, 0.62, 3]]
function mist(ctx, w, h, t) {
  const u = unit(w, h)
  const p = bottlePose(w, h, t, u)
  const nx = p.x + 48 * p.s, ny = p.y - 193 * p.s

  // Großes Blatt rechts, schwingt im Sprühnebel
  const lx = w * 0.86, ly = h * 0.86
  const leafLen = 270 * u, leafWid = 104 * u
  const leafAng = -0.62 + Math.sin(t * 3) * 0.03 + (t > 0.5 ? Math.sin((t - 0.5) * 9) * Math.exp(-(t - 0.5) * 2) * 0.05 : 0)
  const grow = easeOutBack(t / 0.35)
  ctx.save()
  ctx.translate(lx, ly)
  ctx.rotate(leafAng)
  ctx.scale(grow, grow)
  ctx.fillStyle = C.moss700
  ctx.fillRect(-4 * u, -10 * u, 8 * u, 60 * u)
  leaf(ctx, leafLen, leafWid, C.moss400, C.moss500)
  // Tautropfen
  DEW.forEach(([fx, fy, r], i) => {
    const appear = easeOutBack((t - (0.62 + seed(i, 1) * 0.75)) / 0.25)
    if (appear <= 0) return
    const x = fx * leafWid * 1.6, y = -fy * leafLen, rr = r * u * 1.3 * appear
    circle(ctx, x, y, rr, C.water100, 0.92)
    circle(ctx, x + rr * 0.25, y + rr * 0.25, rr * 0.7, C.water400, 0.55)
    circle(ctx, x - rr * 0.35, y - rr * 0.35, rr * 0.3, C.paper50, 0.95)
  })
  ctx.restore()

  // Nebel: Schleier und feine Tröpfchen je Stoß
  MIST_SHOTS.forEach((shot, k) => {
    const dt = t - shot
    if (dt <= 0) return
    const reach = (1 - Math.exp(-2.4 * dt)) * w * 0.78
    const haze = clamp(1 - dt / 1.0) * 0.5
    if (haze > 0) {
      const hx = nx + reach * 0.55, hy = ny + reach * 0.05
      const rad = (50 + reach * 0.42)
      const grad = ctx.createRadialGradient(hx, hy, 0, hx, hy, rad)
      grad.addColorStop(0, `rgba(220,233,239,${haze})`)
      grad.addColorStop(1, 'rgba(220,233,239,0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(hx, hy, rad, 0, TAU)
      ctx.fill()
    }
    for (let i = 0; i < 64; i++) {
      const born = shot + seed(i + k * 70, 1) * 0.07
      const d = t - born
      if (d <= 0 || d > 1.15) continue
      const ang = (seed(i + k * 70, 2) - 0.5) * 0.8 + 0.06
      const v0 = (480 + seed(i + k * 70, 3) * 760) * u
      const dist = (v0 / 2.6) * (1 - Math.exp(-2.6 * d))
      const x = nx + Math.cos(ang) * dist
      const y = ny + Math.sin(ang) * dist + 50 * u * d * d
      const r = (1.4 + seed(i + k * 70, 4) * 3) * u * (1 + d * 1.6)
      const color = i % 3 === 0 ? C.water500 : i % 3 === 1 ? C.water400 : C.water100
      circle(ctx, x, y, r, color, 0.8 * (1 - d / 1.15))
    }
  })

  sprayBottle(ctx, p)

  ;[[0.1, 0.45, 1.15], [-0.15, 0.7, 1.3], [0.2, 0.25, 1.45]].forEach(([fx, fy, at], i) => {
    const k = (t - at) / 0.4
    if (k <= 0 || k >= 1) return
    const x = lx + Math.cos(leafAng - Math.PI / 2) * fy * leafLen - Math.sin(leafAng - Math.PI / 2) * fx * leafWid * 1.6
    const y = ly + Math.sin(leafAng - Math.PI / 2) * fy * leafLen + Math.cos(leafAng - Math.PI / 2) * fx * leafWid * 1.6
    sparkle(ctx, x, y, Math.sin(k * Math.PI) * (14 + i * 3) * u, C.paper50)
  })
}

// ── Düngen: Nährperlen rieseln in die Erde, kleine Keimlinge schießen hoch und entfalten ihre Blätter.
const PEARL_COLORS = [C.ochre400, C.clay300, C.moss300, C.ochre500]
function fertilize(ctx, w, h, t) {
  const u = unit(w, h)
  const rise = easeOut(t / 0.35)
  const groundY = h * 0.86 + (1 - rise) * h * 0.2
  const surface = (x) => groundY + Math.sin(x / w * 7 + 0.8) * 7 * u

  // Perlen
  const g = h * 1.9
  for (let i = 0; i < 46; i++) {
    const t0 = seed(i, 1) * 0.6
    const dt = t - t0
    if (dt <= 0) continue
    const x = (0.04 + seed(i, 2) * 0.92) * w + Math.sin(dt * 3 + i) * 8 * u
    const y0 = -20 * u - seed(i, 3) * h * 0.12
    const v0 = 90 * u
    const sy = surface(x) - 4 * u
    const tHit = (-v0 + Math.sqrt(v0 * v0 + 2 * g * (sy - y0))) / g
    const r = (5 + seed(i, 4) * 4) * u
    const color = PEARL_COLORS[i % PEARL_COLORS.length]
    if (dt < tHit) {
      const y = y0 + v0 * dt + 0.5 * g * dt * dt
      circle(ctx, x, y, r, color)
      circle(ctx, x - r * 0.35, y - r * 0.35, r * 0.32, C.paper50, 0.85)
    } else {
      const since = dt - tHit
      const hop = Math.max(0, Math.sin(since * 14)) * Math.exp(-since * 9) * 14 * u
      const sink = clamp(since / 0.45)
      circle(ctx, x, sy - hop + sink * r, r * (1 - sink * 0.6), color, 1 - sink)
    }
  }

  // Erde
  const grad = ctx.createLinearGradient(0, groundY - 10 * u, 0, h)
  grad.addColorStop(0, C.earth700)
  grad.addColorStop(1, C.earth900)
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.moveTo(0, h + 2)
  for (let x = 0; x <= w + 8; x += 8) ctx.lineTo(x, surface(x))
  ctx.lineTo(w, h + 2)
  ctx.closePath()
  ctx.fill()
  for (let i = 0; i < 26; i++) {
    const x = seed(i, 41) * w
    circle(ctx, x, surface(x) + (8 + seed(i, 42) * (h - groundY)) , (2 + seed(i, 43) * 3) * u, i % 2 ? C.earth500 : C.earth800, 0.7)
  }

  // Keimlinge
  const n = 7
  for (let i = 0; i < n; i++) {
    const x = w * (0.08 + (i / (n - 1)) * 0.84) + (seed(i, 51) - 0.5) * 24 * u
    const tg = 0.55 + seed(i, 52) * 0.38
    if (t <= tg + 0.01) continue
    const growK = easeOutBack((t - tg) / 0.45)
    const height = (64 + seed(i, 53) * 70) * u * growK
    const bend = Math.sin(t * 3 + i) * 6 * u
    const base = surface(x)
    const topX = x + bend, topY = base - height
    ctx.strokeStyle = C.moss500
    ctx.lineWidth = 6 * u
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x, base + 4 * u)
    ctx.quadraticCurveTo(x - bend * 0.5, base - height * 0.5, topX, topY)
    ctx.stroke()
    const unfold = easeOutBack((t - tg - 0.18) / 0.4)
    if (unfold > 0) {
      for (const side of [-1, 1]) {
        ctx.save()
        ctx.translate(topX, topY + 2 * u)
        ctx.rotate(side * (0.3 + 0.95 * unfold))
        ctx.scale(u * unfold, u * unfold)
        leaf(ctx, 38, 17, side < 0 ? C.moss400 : C.moss300, side < 0 ? C.moss500 : C.moss400)
        ctx.restore()
      }
    }
    const spark = (t - tg - 0.55) / 0.42
    if (spark > 0 && spark < 1) sparkle(ctx, topX + (i % 2 ? 22 : -22) * u, topY - 26 * u, Math.sin(spark * Math.PI) * 12 * u, C.ochre400)
  }
}

export const MOMENTS = {
  water: { draw: water, duration: 1.9, caption: 0.7, top: 0.14, title: 'Gegossen.', sub: (n) => `${n} hat wieder Wasser.` },
  prune: { draw: prune, duration: 1.8, caption: 0.5, top: 0.38, title: 'Geschnitten.', sub: (n) => `${n} ist wieder in Form.` },
  repot: { draw: repot, duration: 2.0, caption: 0.95, top: 0.14, title: 'Umgetopft.', sub: (n) => `${n} hat jetzt mehr Platz.` },
  mist: { draw: mist, duration: 1.85, caption: 0.6, top: 0.14, title: 'Besprüht.', sub: (n) => `${n} ist erfrischt.` },
  fertilize: { draw: fertilize, duration: 1.9, caption: 0.75, top: 0.3, title: 'Gedüngt.', sub: (n) => `${n} hat neue Kraft.` },
}

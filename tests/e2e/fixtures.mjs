// Testdaten für die Browsertests: ein Haushalt "WG Lindenstraße" mit sechs Pflanzen, Verlauf und Arten.
const NOW = Date.now()
const DAY = 86_400_000
export const iso = (days = 0, hours = 0) => new Date(NOW + days * DAY + hours * 3_600_000).toISOString()
export const UID = '11111111-1111-4111-8111-111111111111'
export const HH = '22222222-2222-4222-8222-222222222222'
const pad = (n) => String(n).padStart(7, '0')
export const sid = (n) => `5${pad(n)}-0000-4000-8000-000000000000`
export const pid = (n) => `a${pad(n)}-0000-4000-8000-000000000000`
export const slot = (n) => `c${pad(n)}-0000-4000-8000-000000000000`

function profile(base, regions, summary, tmin, tmax, hum, light, winter, fert, mistakes) {
  return {
    native_regions: regions, origin_summary: summary,
    climate: { temp_min_c: tmin, temp_max_c: tmax, humidity: hum, rain: '', winter_rest: false },
    care_profile: {
      water_days_base: base, season_factor: { winter: 1.5, spring: 1, summer: 0.8, autumn: 1.15 }, heating_factor: 0.9,
      light, humidity_need: hum, winter_rest_note: winter, fertilize_note: fert, common_mistakes: mistakes,
    },
  }
}
const bare = { care_notes: null, native_regions: null, origin_summary: null, climate: null, care_profile: null }

export const SPECIES = [
  { id: sid(1), common_name_de: 'Fensterblatt', scientific_name: 'Monstera deliciosa', water_interval_days: 7, fertilize_interval_days: 14, repot_interval_months: 24, light_requirement: 'bright',
    care_notes: 'Lass die obersten zwei Zentimeter Erde antrocknen, bevor du wieder gießt.',
    ...profile(7, ['79', '80'], 'Das Fensterblatt klettert in den Regenwäldern Südmexikos und Mittelamerikas an Baumstämmen dem Licht entgegen.', 18, 30, 'hoch', 'bright',
      'Von November bis Februar seltener gießen und nicht düngen.', 'Von April bis September alle zwei Wochen flüssig düngen.', ['Staunässe im Übertopf', 'Zu dunkler Standort']) },
  { id: sid(2), common_name_de: 'Basilikum', scientific_name: 'Ocimum basilicum', water_interval_days: 2, fertilize_interval_days: 14, repot_interval_months: 12, light_requirement: 'direct', care_notes: null,
    ...profile(2, ['40', '41'], 'Basilikum stammt aus den warmen Tiefländern Indiens und Südostasiens.', 20, 32, 'mittel', 'direct', 'Einjährig.', 'Alle zwei Wochen organisch düngen.', ['Von oben gießen']) },
  { id: sid(3), common_name_de: 'Tomate', scientific_name: 'Solanum lycopersicum', water_interval_days: 2, fertilize_interval_days: 7, repot_interval_months: 12, light_requirement: 'direct', ...bare },
  { id: sid(4), common_name_de: 'Bogenhanf', scientific_name: 'Sansevieria trifasciata', water_interval_days: 14, fertilize_interval_days: 30, repot_interval_months: 36, light_requirement: 'medium', ...bare },
  { id: sid(5), common_name_de: 'Efeutute', scientific_name: 'Epipremnum aureum', water_interval_days: 7, fertilize_interval_days: 21, repot_interval_months: 24, light_requirement: 'medium', ...bare },
  { id: sid(6), common_name_de: 'Echeverie', scientific_name: 'Echeveria elegans', water_interval_days: 14, fertilize_interval_days: 30, repot_interval_months: 24, light_requirement: 'direct', ...bare },
  { id: sid(7), common_name_de: 'Geigenfeige', scientific_name: 'Ficus lyrata', water_interval_days: 7, fertilize_interval_days: 21, repot_interval_months: 24, light_requirement: 'bright', ...bare },
]
const SP = Object.fromEntries(SPECIES.map((s) => [s.id, s]))

function plant(n, nickname, sp, location, light, waterDue, fertDue, lastW, sticker) {
  return {
    id: pid(n), user_id: UID, household_id: HH, nickname, species_id: sid(sp), species: SP[sid(sp)], detected_species_name: null,
    location, light_condition: light, photo_url: null, slot_uuid: sticker ? slot(n) : null, archived_at: null,
    next_water_due_at: iso(waterDue), next_fertilize_due_at: iso(fertDue), next_repot_due_at: iso(200),
    last_watered_at: iso(-lastW), last_fertilized_at: iso(-12), last_repotted_at: null,
    water_interval_days: null, fertilize_interval_days: null, repot_interval_months: null, created_at: iso(-90),
  }
}
export const PLANTS = [
  plant(1, 'Monstera im Wohnzimmer', 1, 'Wohnzimmer', 'bright', 3, 2, 4, true),
  plant(2, 'Küchenbasilikum', 2, 'Küche', 'direct', -0.2, 9, 2, true),
  plant(3, 'Balkontomate', 3, 'Balkon', 'direct', -1.3, 0.1, 3, true),
  plant(4, 'Bogenhanf', 4, 'Schlafzimmer', 'medium', 9, 20, 5, false),
  plant(5, 'Efeutute am Regal', 5, 'Büro', 'medium', 1.2, 14, 6, false),
  plant(6, 'Echeverie', 6, 'Küche', 'direct', 11, 25, 3, false),
]
const PL = Object.fromEntries(PLANTS.map((p) => [p.id, p]))

function log(n, p, action, days, hours = 0, source = 'app', guest = null, notes = null, me = true) {
  return {
    id: `e${pad(n)}-0000-4000-8000-000000000000`, plant_id: pid(p),
    user_id: me ? UID : (source !== 'vertretung' ? '33333333-3333-4333-8333-333333333333' : null),
    action, logged_at: iso(-days, -hours), source, guest_name: guest, notes, plant: PL[pid(p)],
  }
}
export const LOGS = [
  log(1, 1, 'water', 0, 2, 'nfc'), log(2, 6, 'mist', 0, 5), log(3, 2, 'water', 1, 1, 'nfc', null, null, false),
  log(4, 3, 'fertilize', 1, 6), log(5, 5, 'water', 2, 3, 'vertretung', 'Anna von nebenan', 'Gelbes Blatt entfernt'),
  log(6, 1, 'water', 4, 2, 'vertretung', 'Anna von nebenan'), log(7, 4, 'water', 5, 0), log(8, 1, 'repot', 9, 0),
  log(9, 1, 'fertilize', 12, 0), log(10, 1, 'water', 11, 3, 'nfc'),
]
export const QUOTA = [
  { bucket: 'chat', used: 6, quota: 100, resets_at: iso(12), tier: 'base' },
  { bucket: 'diagnose', used: 1, quota: 10, resets_at: iso(12), tier: 'base' },
  { bucket: 'briefing', used: 0, quota: 20, resets_at: iso(12), tier: 'base' },
  { bucket: 'growth', used: 1, quota: 20, resets_at: iso(12), tier: 'base' },
]
export const USER = { id: UID, aud: 'authenticated', role: 'authenticated', email: 'lena@beispiel.de', email_confirmed_at: iso(-90), app_metadata: {}, user_metadata: {}, created_at: iso(-90) }

export function session(consent = true) {
  const user = { ...USER, user_metadata: consent ? { ai_consent: { granted: true, version: '2026-12b', at: iso(-3) } } : {} }
  return {
    access_token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMTExMTExMS0xMTExLTQxMTEtODExMS0xMTExMTExMTExMTEiLCJleHAiOjQxMDI0NDQ4MDAsInJvbGUiOiJhdXRoZW50aWNhdGVkIn0.x',
    token_type: 'bearer', expires_in: 3600 * 24 * 365, expires_at: Math.floor(NOW / 1000) + 3600 * 24 * 365, refresh_token: 'r', user,
  }
}

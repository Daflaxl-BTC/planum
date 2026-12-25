// Nachgebaute Supabase für die Browsertests: REST, RPC, Auth und Edge Functions, alles im Browser
// abgefangen. Die App wird für die Tests mit VITE_SUPABASE_URL=https://planum-test.supabase.co gebaut.
import { HH, LOGS, pid, PLANTS, QUOTA, session, sid, slot, SPECIES, UID, iso } from './fixtures.mjs'

export const SUPABASE_HOST = 'planum-test.supabase.co'
export const AUTH_KEY = 'sb-planum-test-auth-token'

export function newState(overrides = {}) {
  return {
    consent: true, demo: true, empty: false, limit: false, credits: 0, cover: null,
    assistant429: false, assistant403: false, guest: false, persist: true, thread: [], patches: [], posts: [], shop: [],
    ...overrides,
  }
}

const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' }

function plants(state) {
  if (state.empty) return []
  if (!state.limit) return PLANTS
  return [...PLANTS,
    { ...PLANTS[3], id: pid(7), nickname: 'Geigenfeige', species_id: sid(7), species: SPECIES[6], location: 'Flur' },
    { ...PLANTS[3], id: pid(8), nickname: 'Ableger', location: 'Bad' }]
}

const sse = (o) => `data: ${JSON.stringify(o)}\n\n`

export async function installMock(context, state) {
  await context.route(`**://${SUPABASE_HOST}/**`, (route) => handle(route, state))
}

function handle(route, state) {
  const request = route.request()
  const url = new URL(request.url())
  const path = url.pathname
  const q = url.searchParams
  const headers = request.headers()
  const method = request.method()
  const body = () => { try { return request.postDataJSON() ?? {} } catch { return {} } }
  const send = (data, status = 200, extra = {}) =>
    route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json', ...extra }, body: typeof data === 'string' ? data : JSON.stringify(data) })

  if (method === 'OPTIONS') {
    return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
  }
  const single = (headers.accept ?? '').includes('vnd.pgrst.object')
  const rows = (data) => {
    if (method === 'HEAD' || (headers.prefer ?? '').includes('count=exact')) {
      const n = data.length
      const range = n ? `0-${n - 1}/${n}` : '*/0'
      if (method === 'HEAD') return route.fulfill({ status: 200, headers: { ...cors, 'content-range': range } })
      return send(data, 200, { 'content-range': range })
    }
    if (single) return send(data[0] ?? null)
    return send(data)
  }
  const eq = (k) => (q.has(k) ? q.get(k).split('.').slice(1).join('.') : null)

  if (path.startsWith('/auth/v1/user')) {
    if (method === 'PUT') {
      const u = { ...session(true).user, user_metadata: body().data ?? {} }
      state.consent = !!u.user_metadata.ai_consent?.granted
      return send(u)
    }
    return send(session(state.consent).user)
  }
  if (path.startsWith('/auth/v1/')) return send(session(state.consent))
  if (path.startsWith('/realtime')) return route.abort()

  let m = path.match(/^\/rest\/v1\/rpc\/(\w+)/)
  if (m) {
    const fn = m[1]
    state.posts.push({ fn, body: body() })
    switch (fn) {
      case 'water_interval_days': return send(9)
      case 'ai_quota_status': return send(QUOTA)
      case 'ai_credit_balance': return send(state.credits)
      case 'delete_care_log': case 'undo_care_log': return send(true)
      case 'log_care': return send([{ status: 'logged', log_id: 'e9', undo_token: 'u9', next_due_at: iso(9), last_logged_at: iso(-4) }])
      case 'free_plant_usage': return send(plants(state).filter((p) => !p.slot_uuid).length)
      case 'create_custom_sticker': return send('"20000000-0000-4000-8000-000000000099"')
      case 'log_care_via_slot':
        return send([{ status: 'logged', log_id: 'e9', undo_token: 'u9', plant_name: 'Monstera im Wohnzimmer', next_due_at: iso(9), last_logged_at: iso(-4), is_guest: state.guest, plant_id: state.guest ? null : pid(1) }])
      case 'guest_plant_view':
        return send([{ plant_name: 'Monstera im Wohnzimmer', photo_url: null, species_name: 'Monstera deliciosa', next_water_due_at: iso(1), last_watered_at: iso(-4), cover_ends_at: state.cover ? iso(6) : null, briefing: state.cover ? 'Alle neun Tage ein großes Glas Wasser.' : null }])
      case 'lookup_plant_uuid':
        return send([{ package_activated: true, user_is_member: !state.guest, plant_registered: true, plant_id: state.guest ? null : pid(1), household_id: HH, household_name: 'WG Lindenstraße' }])
      default: return send(null)
    }
  }

  m = path.match(/^\/rest\/v1\/(\w+)/)
  if (m) {
    const t = m[1]
    if (['POST', 'PATCH', 'DELETE'].includes(method)) {
      state.patches.push({ table: t, method, query: url.search, body: body() })
      if (t === 'care_covers' && method === 'POST') {
        state.cover = { id: 'cv1', starts_at: iso(0), ends_at: iso(7), briefing: null }
        return send(state.cover, 201)
      }
      return send(single ? {} : [])
    }
    switch (t) {
      case 'plants': {
        let data = plants(state)
        if (eq('id')) data = data.filter((p) => p.id === eq('id'))
        if (q.has('slot_uuid')) data = data.filter((p) => (p.slot_uuid === null) === (q.get('slot_uuid') === 'is.null'))
        return rows(data)
      }
      case 'care_covers': return rows(state.cover ? [state.cover] : [])
      case 'care_logs': {
        let data = state.empty ? [] : LOGS
        if (eq('plant_id')) data = data.filter((l) => l.plant_id === eq('plant_id'))
        return rows(data)
      }
      case 'plant_species': return rows(eq('id') ? SPECIES.filter((s) => s.id === eq('id')) : SPECIES)
      case 'household_members':
        if (method === 'HEAD') return rows([1, 2])
        return rows([{ household_id: HH, user_id: UID, role: 'owner', joined_at: iso(-90), household: { id: HH, name: 'WG Lindenstraße' } }])
      case 'households': return rows([{ id: HH, name: 'WG Lindenstraße', guest_logging: true }])
      case 'qr_packages': return rows(state.demo ? [{ id: 'pk1', code: 'PLNM-REVIEW-A1B2C3' }] : [])
      case 'qr_slots':
        if (eq('package.kind') === 'eigen') return rows([])
        return rows(state.demo ? Array.from({ length: 10 }, (_, i) => ({ uuid: slot(i + 1), package_id: 'pk1', plant_id: null, created_at: iso(-90) })) : [])
      case 'shop_products': return rows(state.shop)
      case 'shop_settings': return rows([])
      case 'profiles': return rows([{ id: UID, notification_email: true, display_name: 'Lena' }])
      case 'assistant_messages': {
        let data = state.thread
        const v = q.get('plant_id')
        if (v === 'is.null') data = data.filter((x) => !x.plant_id)
        else if (v) data = data.filter((x) => x.plant_id === v.split('.').slice(1).join('.'))
        return rows([...data].reverse())
      }
      default: return rows([])
    }
  }

  if (path.startsWith('/functions/v1/assistant')) {
    const b = body()
    state.posts.push({ fn: 'assistant', body: b })
    if (state.assistant403) return send({ error: 'consent_required' }, 403)
    if (b.confirm_id) return send({ text: 'Ableger ist gelöscht.', events: [{ type: 'plant_deleted', plant_id: pid(8), plant_name: 'Ableger' }], changed: true })
    if (state.assistant429) return send({ error: 'quota exceeded', kind: 'chat', used: 100, quota: 100, credits: 0, cost: 1 }, 429)
    const msg = b.message ?? ''
    let out = ''
    let text
    if (/alle 4 tage/i.test(msg)) {
      out += sse({ type: 'tool', label: 'Ändere die Pflanze' })
      out += sse({ type: 'events', events: [{ type: 'plant', plant_id: pid(1), plant_name: 'Monstera im Wohnzimmer', text: 'gießen fest alle 4 Tage' }] })
      text = 'Monstera im Wohnzimmer: gießen jetzt **fest alle 4 Tage**.'
    } else if (/gelb/i.test(msg)) {
      text = 'Gelbe Blätter haben bei der Monstera im Winter fast immer **eine von drei Ursachen**.\n\n' +
        '- **Staunässe:** Die Erde bleibt tagelang nass.\n- **Lichtmangel:** Untere Blätter vergilben langsam.\n- **Natürlicher Wechsel:** Einzelne alte Blätter ganz unten.\n\n' +
        'So findest du es heraus:\n\n1. Steck einen Finger **3 cm tief** in die Erde.\n2. Ist sie noch feucht, gieß **zwei Wochen nicht**.\n3. Steht sie weiter als 2 m vom Fenster, rück sie näher ans Licht.\n\n' +
        '| Zeichen | Ursache |\n|---|---|\n| Gelb und weich | Staunässe |\n| Nur ganz unten | Natürlicher Wechsel |\n\n> Die Monstera ist für Katzen und Hunde giftig.'
    } else {
      text = 'Heute ist das **Basilikum** fällig. Die anderen Pflanzen haben noch Zeit.'
    }
    for (let i = 0; i < text.length; i += 24) out += sse({ type: 'delta', text: text.slice(i, i + 24) })
    out += sse({ type: 'done', quota: { used: 8, quota: 100 }, changed: /alle 4 tage/i.test(msg) })
    if (state.persist) {
      const n = state.thread.length
      state.thread.push(
        { id: `m${n}`, role: 'user', content: msg, events: [], has_image: false, created_at: iso(0), plant_id: b.plant_id ?? null },
        { id: `m${n + 1}`, role: 'assistant', content: text, events: [], has_image: false, created_at: iso(0), plant_id: b.plant_id ?? null },
      )
    }
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: out })
  }
  if (path.startsWith('/functions/v1/plant-diagnose')) {
    if (state.assistant403) return send({ error: 'consent_required' }, 403)
    return send({ diagnosis: { health: 'beobachten', summary: 'Auf der Blattunterseite sitzen einzelne Spinnmilben.', findings: [{ issue: 'Spinnmilben', kind: 'schaedling', likelihood: 'hoch', evidence: 'Feine Gespinste.' }], actions: [{ when: 'sofort', step: 'Pflanze abduschen.' }], see_expert: false }, quota: { used: 2, quota: 10 } })
  }
  if (path.startsWith('/functions/v1/identify-plant')) {
    return send({ suggestions: [{ scientific_name: 'Monstera deliciosa', common_name_de: 'Fensterblatt', probability: 0.91, species_id: sid(1) }], best_match_species_id: sid(1) })
  }
  if (path.startsWith('/storage/v1/object/')) return send({ Key: 'plants/x.jpg', Id: '1' })
  if (path.startsWith('/functions/v1/')) return send({ error: 'unavailable' }, 500)
  return route.abort()
}

// Meldet die Person im Browser an, ohne Anmeldemaske.
export async function login(page, base, { consent = true } = {}) {
  await page.goto(`${base}/login`, { waitUntil: 'commit' })
  await page.evaluate(([key, s]) => {
    localStorage.clear()
    localStorage.setItem('planum.welcomed', '1')
    localStorage.setItem(key, JSON.stringify(s))
  }, [AUTH_KEY, session(consent)])
}

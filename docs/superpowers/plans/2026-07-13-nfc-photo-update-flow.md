# NFC-first Foto-Update-Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scan-Seite von QR-Scanner auf NFC-first Foto-Update umbauen: NFC-Tap (Primär) oder Foto-Skip (Sekundär) → KI-Zustand + Pflegeplan-Update in der Pflanzenansicht.

**Architecture:** Client liest NFC (Foreground Core NFC) → Slot→Pflanze via bestehende RPC; oder Skip-Foto → Server-Art-Ranking + Bestätigung. Eine Edge Function `assess-plant` (Deno, service-role) macht Quota-Check → Plant.id Health → schreibt `plant_photos` + rechnet `plants`-Pflegeplan neu. Alle KI-/Kontingent-/Storage-Schreibvorgänge serverseitig; RLS erzwingt Haushaltsisolation.

**Tech Stack:** Supabase (Postgres + RLS + Deno Edge Functions), Plant.id v3, React/Vite, Capacitor iOS, `@capawesome-team/capacitor-nfc` (neue Dependency, freigegeben).

**Spec-Refinement ggü. Design-Doc:** Bild-Upload passiert **serverseitig** in der Function (service-role, Bucket `plants`), nicht clientseitig. Client sendet `image_base64` (wie bestehende `identify-plant`). Kein Client-Storage-Write → keine client-seitige Storage-Policy nötig.

**Test-Setup:** Server-Kernmodule (`_shared/*.ts`, Function) via `deno test` (kein neuer npm-Dep). Frontend hat keinen Test-Runner → Verifikation über `npm run build` + manuellen Browser/Sim-Test (Runner-Ergänzung wäre separate Freigabe).

---

## Dateistruktur

**Neu:**
- `supabase/migrations/20260713100000_10_plant_photos.sql` — Tabelle `plant_photos` + RLS.
- `supabase/functions/_shared/quota.ts` — serverseitige Kontingent-Prüfung.
- `supabase/functions/_shared/quota.test.ts`
- `supabase/functions/_shared/ranking.ts` — Skip-Mode Pflanzen-Ranking.
- `supabase/functions/_shared/ranking.test.ts`
- `supabase/functions/_shared/careSchedule.ts` — Deno-Spiegel der Pflegeplan-Berechnung.
- `supabase/functions/_shared/careSchedule.test.ts`
- `supabase/functions/_shared/plantid.ts` — Plant.id Identify + Health Clients.
- `supabase/functions/assess-plant/index.ts` — Haupt-Function (assess NFC / assess skip / confirm).
- `app/src/lib/nfc.js` — NFC-Read-Wrapper (Plugin + Verfügbarkeitscheck).
- `app/src/lib/assessApi.js` — Client-Aufrufe an `assess-plant`.

**Geändert:**
- `app/src/pages/Scan.jsx` — Rewrite (qr-scanner raus, NFC-first UI).
- `app/src/pages/PlantDetail.jsx` — Bereich „Zustand" + Bilderverlauf-Strip.
- `app/package.json` — NFC-Plugin-Dependency.

**Verifiziert (kein Code):** Storage-Bucket `plants` existiert + service-role darf schreiben.

---

## Task 1: Migration `plant_photos`

**Files:**
- Create: `supabase/migrations/20260713100000_10_plant_photos.sql`

- [ ] **Step 1: Migrationsdatei schreiben**

```sql
-- 10: plant_photos — Bilderverlauf + Zustands-Assessments (NFC/Skip Foto-Update-Flow)
-- RLS: Haushaltsmitglieder lesen; Schreiben ausschliesslich service-role (Edge Function).

create table public.plant_photos (
  id           uuid primary key default gen_random_uuid(),
  plant_id     uuid references public.plants(id) on delete cascade,   -- null = pending Skip-Match
  household_id uuid not null references public.households(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  image_url    text not null,
  source       text not null check (source in ('nfc','skip')),
  status       text not null default 'pending' check (status in ('pending','confirmed')),
  assessment   jsonb,
  taken_at     timestamptz not null default now(),
  created_at   timestamptz not null default now()
);
create index plant_photos_plant_taken_idx on public.plant_photos (plant_id, taken_at desc);
create index plant_photos_household_idx   on public.plant_photos (household_id);

alter table public.plant_photos enable row level security;

create policy "plant_photos_select_household" on public.plant_photos
  for select using (
    household_id in (select household_id from public.household_members where user_id = auth.uid())
  );
-- Kein insert/update/delete-Policy -> nur service-role schreibt.
```

- [ ] **Step 2: Lokal syntaktisch prüfen / anwenden**

Run: `cd /Users/daflaxl/Gewerbe/Developer/planum && supabase db push`
Expected: „Applying migration 20260713100000_10_plant_photos.sql..." ohne Fehler. Bei Divergenz STOP + fragen (kein `migration repair`).

- [ ] **Step 3: RLS-Gegenprobe (SQL-Editor)**

Als `authenticated` fremder User: `select * from plant_photos where household_id = '<fremd>'` → 0 Zeilen. `insert into plant_photos (...)` als authenticated → Fehler (keine Policy).

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20260713100000_10_plant_photos.sql
git commit -m "feat(db): plant_photos-Tabelle fuer Foto-Update-Flow (RLS Haushalt-select, service-role-write)"
```

---

## Task 2: Shared Quota-Helper

Serverseitige Kontingent-Prüfung. `free` 1×/Kalendermonat je Pflanze, `basis` 2× rollierende 7 Tage je Pflanze, `pro` unbegrenzt. Insert `ai_usage` erst nach erfolgreichem Zähl-Entscheid (Atomarität ggü. Plant.id-Fehler stellt der Aufrufer sicher, indem Quota NACH erfolgreichem Health-Call zählt — siehe Task 6).

**Files:**
- Create: `supabase/functions/_shared/quota.ts`
- Test: `supabase/functions/_shared/quota.test.ts`

- [ ] **Step 1: Failing Test schreiben**

```ts
// supabase/functions/_shared/quota.test.ts
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { limitForTier, windowStart, isOverLimit, retryAtFor } from "./quota.ts";

Deno.test("limitForTier maps tiers", () => {
  assertEquals(limitForTier("free"), { count: 1, unit: "month" });
  assertEquals(limitForTier("basis"), { count: 2, unit: "week" });
  assertEquals(limitForTier("pro"), { count: Infinity, unit: "none" });
  assertEquals(limitForTier("unknown"), { count: 1, unit: "month" });
});

Deno.test("windowStart month = first of month UTC", () => {
  const now = new Date("2026-07-13T10:00:00Z");
  assertEquals(windowStart("month", now).toISOString(), "2026-07-01T00:00:00.000Z");
});

Deno.test("windowStart week = 7 days back", () => {
  const now = new Date("2026-07-13T10:00:00Z");
  assertEquals(windowStart("week", now).toISOString(), "2026-07-06T10:00:00.000Z");
});

Deno.test("isOverLimit compares used vs limit", () => {
  assertEquals(isOverLimit(1, { count: 1, unit: "month" }), true);
  assertEquals(isOverLimit(0, { count: 1, unit: "month" }), false);
  assertEquals(isOverLimit(5, { count: Infinity, unit: "none" }), false);
});

Deno.test("retryAtFor month = next month first", () => {
  const now = new Date("2026-07-13T10:00:00Z");
  assertEquals(retryAtFor("month", now).toISOString(), "2026-08-01T00:00:00.000Z");
});
```

- [ ] **Step 2: Test laufen lassen — muss fehlschlagen**

Run: `cd supabase/functions && deno test _shared/quota.test.ts`
Expected: FAIL („Module not found ./quota.ts" bzw. undefinierte Exporte).

- [ ] **Step 3: Implementierung schreiben**

```ts
// supabase/functions/_shared/quota.ts
// Serverseitige Kontingent-Pruefung. Nie im Client. service-role liest/schreibt ai_usage.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

export type Unit = "month" | "week" | "none";
export type Limit = { count: number; unit: Unit };

export function limitForTier(tier: string): Limit {
  if (tier === "pro") return { count: Infinity, unit: "none" };
  if (tier === "basis") return { count: 2, unit: "week" };
  return { count: 1, unit: "month" }; // free + fallback
}

export function windowStart(unit: Unit, now = new Date()): Date {
  if (unit === "month") {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
  }
  if (unit === "week") {
    return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  }
  return new Date(0);
}

export function isOverLimit(used: number, limit: Limit): boolean {
  if (limit.count === Infinity) return false;
  return used >= limit.count;
}

export function retryAtFor(unit: Unit, now = new Date()): Date {
  if (unit === "month") {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0));
  }
  if (unit === "week") {
    return new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  }
  return now;
}

// Prueft Kontingent OHNE zu zaehlen (Zaehlung = separater Insert nach Erfolg).
export async function checkCareQuery(
  admin: SupabaseClient, userId: string, plantId: string, now = new Date(),
): Promise<{ ok: boolean; retryAt?: string; unit: Unit }> {
  const { data: ent } = await admin
    .from("entitlements").select("tier").eq("user_id", userId).maybeSingle();
  const limit = limitForTier(ent?.tier ?? "free");
  if (limit.unit === "none") return { ok: true, unit: "none" };

  const since = windowStart(limit.unit, now).toISOString();
  const { count } = await admin
    .from("ai_usage")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId).eq("plant_id", plantId).eq("kind", "care_query")
    .gte("called_at", since);

  if (isOverLimit(count ?? 0, limit)) {
    return { ok: false, retryAt: retryAtFor(limit.unit, now).toISOString(), unit: limit.unit };
  }
  return { ok: true, unit: limit.unit };
}

// Zaehlt einen care_query (nach erfolgreichem Plant.id-Health-Call aufrufen).
export async function countCareQuery(
  admin: SupabaseClient, userId: string, plantId: string,
): Promise<void> {
  await admin.from("ai_usage").insert({ user_id: userId, plant_id: plantId, kind: "care_query" });
}
```

- [ ] **Step 4: Test laufen lassen — muss bestehen**

Run: `cd supabase/functions && deno test _shared/quota.test.ts`
Expected: PASS (5 Tests). Die reinen Funktionen sind getestet; `checkCareQuery`/`countCareQuery` (DB) über Function-Integration in Task 6.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/quota.ts supabase/functions/_shared/quota.test.ts
git commit -m "feat(functions): serverseitiger Quota-Helper (free/basis/pro care_query-Limits)"
```

---

## Task 3: Shared Ranking-Helper (Skip-Mode)

Reines Ranking der Haushalts-Pflanzen gegen eine erkannte Art. Signale: gleiche Art (species_id) zuerst, dann Standort-Match (nicht relevant ohne Foto-Standort → hier nur Art + zuletzt aktualisiert), dann `updated_at` desc als „zuletzt gesehen".

**Files:**
- Create: `supabase/functions/_shared/ranking.ts`
- Test: `supabase/functions/_shared/ranking.test.ts`

- [ ] **Step 1: Failing Test schreiben**

```ts
// supabase/functions/_shared/ranking.test.ts
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { rankPlants } from "./ranking.ts";

const plants = [
  { id: "a", species_id: "monstera", updated_at: "2026-07-01T00:00:00Z" },
  { id: "b", species_id: "ficus",    updated_at: "2026-07-10T00:00:00Z" },
  { id: "c", species_id: "monstera", updated_at: "2026-07-12T00:00:00Z" },
];

Deno.test("same species ranks first, newest updated wins tiebreak", () => {
  const r = rankPlants(plants, { species_id: "monstera" });
  assertEquals(r.suggested.id, "c");
  assertEquals(r.candidates.map((p) => p.id), ["c", "a", "b"]);
});

Deno.test("no species match falls back to newest updated", () => {
  const r = rankPlants(plants, { species_id: "unknown" });
  assertEquals(r.suggested.id, "c"); // c newest updated overall
});

Deno.test("empty plant list returns null suggested", () => {
  const r = rankPlants([], { species_id: "monstera" });
  assertEquals(r.suggested, null);
  assertEquals(r.candidates, []);
});
```

- [ ] **Step 2: Test laufen lassen — muss fehlschlagen**

Run: `cd supabase/functions && deno test _shared/ranking.test.ts`
Expected: FAIL („Module not found ./ranking.ts").

- [ ] **Step 3: Implementierung schreiben**

```ts
// supabase/functions/_shared/ranking.ts
// Reines Ranking: gleiche Art zuerst, dann zuletzt aktualisiert. Keine stille Auto-Zuordnung.
export type RankPlant = { id: string; species_id: string | null; updated_at: string };
export type Identified = { species_id: string | null };

export function rankPlants(
  plants: RankPlant[], identified: Identified,
): { suggested: RankPlant | null; candidates: RankPlant[] } {
  const scored = [...plants].sort((p, q) => {
    const ps = identified.species_id && p.species_id === identified.species_id ? 1 : 0;
    const qs = identified.species_id && q.species_id === identified.species_id ? 1 : 0;
    if (ps !== qs) return qs - ps;                 // Art-Match zuerst
    return new Date(q.updated_at).getTime() - new Date(p.updated_at).getTime(); // neueste zuerst
  });
  return { suggested: scored[0] ?? null, candidates: scored };
}
```

- [ ] **Step 4: Test laufen lassen — muss bestehen**

Run: `cd supabase/functions && deno test _shared/ranking.test.ts`
Expected: PASS (3 Tests).

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/ranking.ts supabase/functions/_shared/ranking.test.ts
git commit -m "feat(functions): Skip-Mode Pflanzen-Ranking (Art-Match + zuletzt aktualisiert)"
```

---

## Task 4: Shared Care-Schedule-Spiegel (Deno)

Serverseitige Neuberechnung der Pflegetermine (kein Client-Vertrauen). Spiegelt `app/src/lib/careLogic.js` `computeNextDue`.

**Files:**
- Create: `supabase/functions/_shared/careSchedule.ts`
- Test: `supabase/functions/_shared/careSchedule.test.ts`

- [ ] **Step 1: Failing Test schreiben**

```ts
// supabase/functions/_shared/careSchedule.test.ts
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { computeSchedule } from "./careSchedule.ts";

Deno.test("uses plant interval over species, computes due dates", () => {
  const from = new Date("2026-07-13T00:00:00Z");
  const s = computeSchedule(
    { water_interval_days: 7, fertilize_interval_days: 30, repot_interval_months: 24 },
    { water_interval_days: 14, fertilize_interval_days: 60, repot_interval_months: 12 },
    from,
  );
  assertEquals(s.next_water_due_at, "2026-07-20T00:00:00.000Z");
  assertEquals(s.next_fertilize_due_at, "2026-08-12T00:00:00.000Z");
  assertEquals(s.next_repot_due_at, "2028-07-13T00:00:00.000Z");
});

Deno.test("falls back to species then defaults", () => {
  const from = new Date("2026-07-13T00:00:00Z");
  const s = computeSchedule({}, { water_interval_days: 10 }, from);
  assertEquals(s.next_water_due_at, "2026-07-23T00:00:00.000Z");
  assertEquals(s.next_fertilize_due_at, "2026-08-12T00:00:00.000Z"); // default 30
});
```

- [ ] **Step 2: Test laufen lassen — muss fehlschlagen**

Run: `cd supabase/functions && deno test _shared/careSchedule.test.ts`
Expected: FAIL („Module not found ./careSchedule.ts").

- [ ] **Step 3: Implementierung schreiben**

```ts
// supabase/functions/_shared/careSchedule.ts
// Deno-Spiegel von app/src/lib/careLogic.js computeNextDue. Serverseitige Termin-Autoritaet.
const DAY_MS = 24 * 60 * 60 * 1000;

type Intervals = {
  water_interval_days?: number | null;
  fertilize_interval_days?: number | null;
  repot_interval_months?: number | null;
};

function addDays(from: Date, days: number): Date {
  return new Date(from.getTime() + days * DAY_MS);
}
function addMonths(from: Date, months: number): Date {
  const d = new Date(from);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}

export function computeSchedule(plant: Intervals, species: Intervals, from = new Date()) {
  const waterDays = plant.water_interval_days ?? species.water_interval_days ?? 7;
  const fertDays  = plant.fertilize_interval_days ?? species.fertilize_interval_days ?? 30;
  const repotMon  = plant.repot_interval_months ?? species.repot_interval_months ?? 24;
  return {
    next_water_due_at: addDays(from, waterDays).toISOString(),
    next_fertilize_due_at: addDays(from, fertDays).toISOString(),
    next_repot_due_at: addMonths(from, repotMon).toISOString(),
  };
}
```

- [ ] **Step 4: Test laufen lassen — muss bestehen**

Run: `cd supabase/functions && deno test _shared/careSchedule.test.ts`
Expected: PASS (2 Tests).

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/careSchedule.ts supabase/functions/_shared/careSchedule.test.ts
git commit -m "feat(functions): serverseitiger Pflegeplan-Spiegel (computeSchedule)"
```

---

## Task 5: Plant.id-Client (Identify + Health)

Kapselt beide Plant.id-Calls. Identify-Logik gespiegelt aus `identify-plant/index.ts` (Zeilen 158–208); Health = separater Endpoint `health_assessment`.

**Files:**
- Create: `supabase/functions/_shared/plantid.ts`

- [ ] **Step 1: Implementierung schreiben**

```ts
// supabase/functions/_shared/plantid.ts
// Plant.id v3 Clients. API-Key nur serverseitig (Deno.env), nie im Client.
const IDENTIFY_URL = "https://plant.id/api/v3/identification";
const HEALTH_URL = "https://plant.id/api/v3/health_assessment";

export type IdentifyResult = { scientific_name: string | null; probability: number };

export async function identifySpecies(apiKey: string, imageBase64: string): Promise<IdentifyResult> {
  const url = new URL(IDENTIFY_URL);
  url.searchParams.set("language", "de");
  const res = await fetch(url.toString(), {
    method: "POST",
    headers: { "Api-Key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ images: [imageBase64], classification_level: "species", similar_images: false }),
  });
  if (!res.ok) throw new Error(`plant.id identify ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = await res.json();
  const top = json?.result?.classification?.suggestions?.[0];
  return { scientific_name: top?.name ?? null, probability: top?.probability ?? 0 };
}

export type HealthResult = {
  is_healthy: boolean | null;
  is_healthy_probability: number | null;
  diseases: Array<{ name: string; probability: number }>;
};

export async function assessHealth(apiKey: string, imageBase64: string): Promise<HealthResult> {
  const url = new URL(HEALTH_URL);
  url.searchParams.set("language", "de");
  url.searchParams.set("details", "description,treatment");
  const res = await fetch(url.toString(), {
    method: "POST",
    headers: { "Api-Key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ images: [imageBase64], similar_images: false }),
  });
  if (!res.ok) throw new Error(`plant.id health ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = await res.json();
  const h = json?.result?.is_healthy;
  const diseaseSug = json?.result?.disease?.suggestions ?? [];
  return {
    is_healthy: h?.binary ?? null,
    is_healthy_probability: h?.probability ?? null,
    diseases: diseaseSug.slice(0, 3).map((d: any) => ({ name: d.name, probability: d.probability })),
  };
}
```

- [ ] **Step 2: Typecheck**

Run: `cd supabase/functions && deno check _shared/plantid.ts`
Expected: keine Fehler.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/_shared/plantid.ts
git commit -m "feat(functions): Plant.id Identify+Health Client (_shared/plantid)"
```

---

## Task 6: Edge Function `assess-plant`

Drei Wege: `assess`+`plant_id` (NFC), `assess` ohne (Skip), `confirm` (Skip-Nachgang). Bild-Upload serverseitig (Bucket `plants`), Quota-Zählung nur nach erfolgreichem Health-Call.

**Files:**
- Create: `supabase/functions/assess-plant/index.ts`

- [ ] **Step 1: Implementierung schreiben**

```ts
// supabase/functions/assess-plant/index.ts
// NFC/Skip Foto-Update. service-role: Storage-Upload, plant_photos-Insert, plants-Update.
// Kontingent + Haushaltszugehoerigkeit serverseitig geprueft; Client nie vertraut.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { checkCareQuery, countCareQuery } from "../_shared/quota.ts";
import { rankPlants } from "../_shared/ranking.ts";
import { computeSchedule } from "../_shared/careSchedule.ts";
import { identifySpecies, assessHealth } from "../_shared/plantid.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnon = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const apiKey = Deno.env.get("KINDWISE_API_KEY");
  if (!supabaseUrl || !supabaseAnon || !serviceKey || !apiKey) return json({ error: "env missing" }, 500);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "missing authorization header" }, 401);

  let body: any = {};
  try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }
  const mode = body.mode;

  const userClient = createClient(supabaseUrl, supabaseAnon, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) return json({ error: "not authenticated" }, 401);
  const userId = userData.user.id;

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // Haushalte des Users (fuer Autorisierung + Ranking-Scope)
  const { data: memberships } = await admin
    .from("household_members").select("household_id").eq("user_id", userId);
  const householdIds = (memberships ?? []).map((m: any) => m.household_id);
  if (householdIds.length === 0) return json({ error: "no household" }, 403);

  // ---- mode: confirm (Skip-Nachgang) ----
  if (mode === "confirm") {
    const { photo_id, plant_id } = body;
    if (!photo_id || !plant_id) return json({ error: "photo_id + plant_id required" }, 400);
    const plant = await loadOwnedPlant(admin, plant_id, householdIds);
    if (!plant) return json({ error: "plant not in household" }, 403);

    const species = await loadSpecies(admin, plant.species_id);
    const sched = computeSchedule(plant, species ?? {}, new Date());
    await admin.from("plant_photos").update({ plant_id, status: "confirmed" }).eq("id", photo_id);
    const { data: photo } = await admin.from("plant_photos").select("image_url").eq("id", photo_id).maybeSingle();
    await admin.from("plants").update({ ...sched, photo_url: photo?.image_url ?? undefined }).eq("id", plant_id);
    return json({ ok: true });
  }

  // ---- mode: assess (NFC + Skip) ----
  if (mode !== "assess") return json({ error: "unknown mode" }, 400);
  const imageBase64 = body.image_base64;
  if (!imageBase64 || typeof imageBase64 !== "string" || imageBase64.length < 100) {
    return json({ error: "image_base64 required" }, 400);
  }

  // Bild serverseitig hochladen (Bucket plants)
  const bytes = Uint8Array.from(atob(imageBase64), (c) => c.charCodeAt(0));
  const path = `${householdIds[0]}/${crypto.randomUUID()}.jpg`;
  const { error: upErr } = await admin.storage.from("plants").upload(path, bytes, { contentType: "image/jpeg" });
  if (upErr) { console.error("upload failed", upErr); return json({ error: "upload failed" }, 500); }
  const { data: pub } = admin.storage.from("plants").getPublicUrl(path);
  const imageUrl = pub.publicUrl;

  if (body.plant_id) {
    // NFC-Zweig: Pflanze bekannt
    const plant = await loadOwnedPlant(admin, body.plant_id, householdIds);
    if (!plant) return json({ error: "plant not in household" }, 403);

    const quota = await checkCareQuery(admin, userId, plant.id);
    if (!quota.ok) return json({ error: "quota exceeded", retryAt: quota.retryAt }, 429);

    let assessment;
    try { assessment = await assessHealth(apiKey, imageBase64); }
    catch (e) { console.error(e); return json({ error: "assessment failed" }, 502); }

    await countCareQuery(admin, userId, plant.id);
    const { data: photo } = await admin.from("plant_photos").insert({
      plant_id: plant.id, household_id: plant.household_id, user_id: userId,
      image_url: imageUrl, source: "nfc", status: "confirmed", assessment,
    }).select("id").single();

    const species = await loadSpecies(admin, plant.species_id);
    const sched = computeSchedule(plant, species ?? {}, new Date());
    await admin.from("plants").update({ ...sched, photo_url: imageUrl }).eq("id", plant.id);
    return json({ photo_id: photo?.id, assessment, plant_id: plant.id });
  }

  // Skip-Zweig: Pflanze unbekannt → Identify + Ranking + Bestaetigung
  let species_id: string | null = null;
  try {
    const ident = await identifySpecies(apiKey, imageBase64);
    if (ident.scientific_name) {
      const { data: sp } = await admin.from("plant_species")
        .select("id").ilike("scientific_name", ident.scientific_name).limit(1).maybeSingle();
      species_id = sp?.id ?? null;
    }
  } catch (e) { console.error("identify failed", e); /* Ranking faellt auf zuletzt zurueck */ }

  const { data: plants } = await admin.from("plants")
    .select("id, species_id, updated_at, household_id, nickname, photo_url")
    .in("household_id", householdIds).is("archived_at", null);
  const ranked = rankPlants((plants ?? []) as any, { species_id });
  const suggested = ranked.suggested;

  let assessment;
  try { assessment = await assessHealth(apiKey, imageBase64); }
  catch (e) { console.error(e); return json({ error: "assessment failed" }, 502); }

  // Quota gegen suggested (falls vorhanden); ohne suggested wird bei confirm gezaehlt.
  if (suggested) {
    const quota = await checkCareQuery(admin, userId, suggested.id);
    if (!quota.ok) return json({ error: "quota exceeded", retryAt: quota.retryAt }, 429);
    await countCareQuery(admin, userId, suggested.id);
  }

  const { data: photo } = await admin.from("plant_photos").insert({
    plant_id: suggested?.id ?? null, household_id: householdIds[0], user_id: userId,
    image_url: imageUrl, source: "skip", status: "pending", assessment,
  }).select("id").single();

  return json({
    photo_id: photo?.id, assessment,
    suggested: suggested ? { plant_id: suggested.id, nickname: (suggested as any).nickname } : null,
    candidates: ranked.candidates.map((p: any) => ({ plant_id: p.id, nickname: p.nickname, photo_url: p.photo_url })),
  });
});

async function loadOwnedPlant(admin: any, plantId: string, householdIds: string[]) {
  const { data } = await admin.from("plants")
    .select("id, species_id, household_id, water_interval_days, fertilize_interval_days, repot_interval_months")
    .eq("id", plantId).maybeSingle();
  if (!data || !householdIds.includes(data.household_id)) return null;
  return data;
}
async function loadSpecies(admin: any, speciesId: string | null) {
  if (!speciesId) return null;
  const { data } = await admin.from("plant_species")
    .select("water_interval_days, fertilize_interval_days, repot_interval_months").eq("id", speciesId).maybeSingle();
  return data;
}
```

- [ ] **Step 2: Typecheck**

Run: `cd supabase/functions && deno check assess-plant/index.ts`
Expected: keine Fehler.

- [ ] **Step 3: Lokaler Integrationstest (optional, falls `supabase functions serve` läuft)**

Run: `supabase functions serve assess-plant --no-verify-jwt` in einem Terminal; in einem zweiten curl mit `mode:assess` + `plant_id` + kleinem `image_base64`. Erwartung: `200` mit `assessment`, neue `plant_photos`-Zeile `status=confirmed`, `plants.next_water_due_at` aktualisiert. Ohne lokalen Supabase-Stack: Schritt überspringen, Verifikation nach Deploy (Task 11).

- [ ] **Step 4: Commit**

```bash
git add supabase/functions/assess-plant/index.ts
git commit -m "feat(functions): assess-plant (NFC/Skip Foto-Update, serverseitige Quota+Autorisierung)"
```

---

## Task 7: Storage-Bucket `plants` prüfen

**Files:** keine (Verifikation + ggf. SQL).

- [ ] **Step 1: Bucket-Existenz prüfen**

SQL-Editor: `select id, public from storage.buckets where id = 'plants';`
Expected: eine Zeile. Fehlt sie → Bucket anlegen:

```sql
insert into storage.buckets (id, name, public) values ('plants', 'plants', true)
on conflict (id) do nothing;
```

- [ ] **Step 2: Lese-Policy (public read) sicherstellen**

Bei `public = true` sind Objekte über `getPublicUrl` lesbar — kein weiterer Schritt. Schreiben erfolgt ausschließlich via service-role (bypassed RLS) in der Function; **keine** client-seitige Storage-Insert-Policy anlegen.

- [ ] **Step 3: Commit (nur falls Bucket-SQL als Migration abgelegt)**

Falls neu angelegt, als Migration `20260713110000_11_plants_bucket.sql` sichern:
```bash
git add supabase/migrations/20260713110000_11_plants_bucket.sql
git commit -m "chore(storage): plants-Bucket sicherstellen (public read, service-role write)"
```

---

## Task 8: NFC-Plugin installieren

**Files:**
- Modify: `app/package.json` (via npm)

- [ ] **Step 1: Plugin installieren**

Run: `cd app && npm install @capawesome-team/capacitor-nfc`
Expected: Eintrag in `package.json` dependencies, `package-lock.json` aktualisiert.

- [ ] **Step 2: iOS synchronisieren**

Run: `cd app && npm run cap:sync`
Expected: „✔ Copying web assets", „✔ Updating iOS native dependencies", Plugin in Pods/SPM gelistet.

- [ ] **Step 3: iOS-Capability verifizieren**

`app/ios/App/App/Info.plist` enthält bereits `NFCReaderUsageDescription` (Zeile 56–57). Zusätzlich Entitlement „Near Field Communication Tag Reading" muss in Xcode gesetzt sein — prüfen: `app/ios/App/App/App.entitlements` enthält `com.apple.developer.nfc.readersession.formats` mit `NDEF`. Fehlt die Datei/der Key → in Xcode „Signing & Capabilities" → „+ Capability" → „Near Field Communication Tag Reading" hinzufügen (erzeugt Entitlement). Kein Code-Commit ohne diese Capability, sonst crasht der NFC-Read auf dem Gerät.

- [ ] **Step 4: Commit**

```bash
git add app/package.json app/package-lock.json app/ios
git commit -m "chore(ios): NFC-Plugin @capawesome-team/capacitor-nfc + Tag-Reading-Capability"
```

---

## Task 9: Client-Libs `nfc.js` + `assessApi.js`

**Files:**
- Create: `app/src/lib/nfc.js`
- Create: `app/src/lib/assessApi.js`

- [ ] **Step 1: `nfc.js` schreiben**

```js
// app/src/lib/nfc.js
// Foreground Core NFC NDEF-Read via @capawesome-team/capacitor-nfc.
// Extrahiert slot_uuid aus der NDEF-URL; gleiche Parse-Logik wie bisheriger QR-Pfad.
import { Nfc } from '@capawesome-team/capacitor-nfc'
import { Capacitor } from '@capacitor/core'

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

export function parseSlotUuid(text) {
  if (!text) return null
  try {
    const url = new URL(text)
    const m = url.pathname.match(/\/(?:plant|scan|qr|s|p)\/([0-9a-f-]{36})/i)
    if (m) return m[1].toLowerCase()
    const fb = url.pathname.match(UUID_RE) || url.search.match(UUID_RE)
    if (fb) return fb[0].toLowerCase()
  } catch {
    const m = text.trim().match(UUID_RE)
    if (m) return m[0].toLowerCase()
  }
  return null
}

export async function isNfcAvailable() {
  if (Capacitor.getPlatform() !== 'ios') return false
  try { return (await Nfc.isAvailable()).nfc } catch { return false }
}

// Startet eine NFC-Scan-Session, liest die erste NDEF-URL, gibt slot_uuid zurueck.
export async function readSlotUuid() {
  return new Promise(async (resolve, reject) => {
    let done = false
    const finish = async (fn, arg) => {
      if (done) return; done = true
      try { await Nfc.stopScanSession() } catch { /* egal */ }
      await Nfc.removeAllListeners()
      fn(arg)
    }
    await Nfc.addListener('nfcTagScanned', async (event) => {
      const records = event?.nfcTag?.message?.records ?? []
      for (const r of records) {
        const payload = r?.payload ? decodeUri(r.payload) : (r?.uri ?? null)
        const uuid = parseSlotUuid(payload)
        if (uuid) return finish(resolve, uuid)
      }
      finish(reject, new Error('Kein Planum-Sticker erkannt.'))
    })
    try { await Nfc.startScanSession() } catch (e) { finish(reject, e) }
  })
}

// NDEF-URI-Record: erstes Byte = URI-Prefix-Code, Rest = Bytes.
function decodeUri(payloadBytes) {
  const PREFIXES = ['', 'http://www.', 'https://www.', 'http://', 'https://']
  const arr = Array.isArray(payloadBytes) ? payloadBytes : Array.from(payloadBytes ?? [])
  if (arr.length === 0) return null
  const prefix = PREFIXES[arr[0]] ?? ''
  const rest = String.fromCharCode(...arr.slice(1))
  return prefix + rest
}
```

- [ ] **Step 2: `assessApi.js` schreiben**

```js
// app/src/lib/assessApi.js
// Client-Aufrufe an Edge Function assess-plant. Kein Secret, nur JWT via supabase-js.
import { supabase } from './supabase.js'

// image: File/Blob -> base64 ohne data:-prefix
export async function fileToBase64(file) {
  const buf = await file.arrayBuffer()
  let binary = ''
  const bytes = new Uint8Array(buf)
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}

export async function assessNfc(imageBase64, plantId) {
  const { data, error } = await supabase.functions.invoke('assess-plant', {
    body: { mode: 'assess', image_base64: imageBase64, plant_id: plantId },
  })
  if (error) throw error
  return data
}

export async function assessSkip(imageBase64) {
  const { data, error } = await supabase.functions.invoke('assess-plant', {
    body: { mode: 'assess', image_base64: imageBase64 },
  })
  if (error) throw error
  return data
}

export async function confirmMatch(photoId, plantId) {
  const { data, error } = await supabase.functions.invoke('assess-plant', {
    body: { mode: 'confirm', photo_id: photoId, plant_id: plantId },
  })
  if (error) throw error
  return data
}
```

- [ ] **Step 3: Build-Verifikation**

Run: `cd app && npm run build`
Expected: Build ok, keine Import-Fehler (Plugin aus Task 8 vorhanden).

- [ ] **Step 4: Commit**

```bash
git add app/src/lib/nfc.js app/src/lib/assessApi.js
git commit -m "feat(app): nfc-read + assess-plant Client-Libs"
```

---

## Task 10: `Scan.jsx` Rewrite (NFC-first)

qr-scanner + Live-`<video>` komplett entfernen. NFC-Karte (Primär), Skip-Foto (Sekundär), Bestätigungs-Sheet (nur Skip). Debug-Overlay verschwindet mit dem Live-Stream.

**Files:**
- Modify: `app/src/pages/Scan.jsx` (Rewrite)

- [ ] **Step 1: Scan.jsx neu schreiben**

```jsx
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { isNfcAvailable, readSlotUuid } from '../lib/nfc.js'
import { fileToBase64, assessNfc, assessSkip, confirmMatch } from '../lib/assessApi.js'
import { CameraIcon, ChevronLeftIcon, SparklesIcon } from '../components/Icons.jsx'

export default function Scan() {
  const navigate = useNavigate()
  const fileRef = useRef(null)
  const [nfcOk, setNfcOk] = useState(false)
  const [phase, setPhase] = useState('idle') // idle | nfc | uploading | assessing | confirm | error
  const [error, setError] = useState(null)
  const [sheet, setSheet] = useState(null) // { photo_id, suggested, candidates, assessment }

  useEffect(() => { isNfcAvailable().then(setNfcOk) }, [])

  async function resolvePlantId(slotUuid) {
    const { data: plant } = await supabase.from('plants')
      .select('id').eq('slot_uuid', slotUuid).is('archived_at', null).maybeSingle()
    if (plant) return plant.id
    const { data: lookup } = await supabase.rpc('lookup_plant_uuid', { p_plant_uuid: slotUuid })
    const info = Array.isArray(lookup) ? lookup[0] : lookup
    if (!info) throw new Error('Dieser NFC-Sticker gehört nicht zu Planum.')
    if (!info.package_activated) throw new Error('Paket noch nicht aktiviert. Zuerst im Profil aktivieren.')
    if (!info.user_is_member) throw new Error('Dieser Sticker gehört zu einem anderen Haushalt.')
    if (!info.plant_id) throw new Error('Für diesen Sticker ist noch keine Pflanze registriert.')
    return info.plant_id
  }

  async function startNfc() {
    setError(null); setPhase('nfc')
    try {
      const slotUuid = await readSlotUuid()
      const plantId = await resolvePlantId(slotUuid)
      openCameraFor({ mode: 'nfc', plantId })
    } catch (e) { setError(e.message || 'NFC-Lesung fehlgeschlagen.'); setPhase('error') }
  }

  const pending = useRef(null)
  function openCameraFor(ctx) { pending.current = ctx; fileRef.current?.click() }

  async function onFile(e) {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) { setPhase('idle'); return }
    const ctx = pending.current || { mode: 'skip' }
    setError(null); setPhase('uploading')
    try {
      const b64 = await fileToBase64(file)
      setPhase('assessing')
      if (ctx.mode === 'nfc') {
        const res = await assessNfc(b64, ctx.plantId)
        navigate(`/plant/${res.plant_id}`)
      } else {
        const res = await assessSkip(b64)
        if (!res.suggested) throw new Error('Keine passende Pflanze gefunden. Bitte manuell wählen.')
        setSheet(res); setPhase('confirm')
      }
    } catch (e) { setError(mapErr(e)); setPhase('error') }
  }

  async function confirmSuggested(plantId) {
    setPhase('assessing')
    try { await confirmMatch(sheet.photo_id, plantId); navigate(`/plant/${plantId}`) }
    catch (e) { setError(mapErr(e)); setPhase('error') }
  }

  function mapErr(e) {
    if (e?.context?.status === 429 || /quota/i.test(e?.message || ''))
      return 'KI-Limit erreicht. Nächste Analyse später oder Upgrade.'
    return e?.message || 'Etwas ist schiefgelaufen.'
  }

  const busy = phase === 'uploading' || phase === 'assessing' || phase === 'nfc'

  return (
    <div className="pb-8">
      <div className="px-6 pt-10 pb-4 flex items-center gap-3">
        <button onClick={() => navigate(-1)} aria-label="Zurück"
          className="w-10 h-10 rounded-full bg-white border border-sage-100 flex items-center justify-center hover:bg-sage-50">
          <ChevronLeftIcon className="w-5 h-5 text-sage-800" />
        </button>
        <h1 className="font-display text-2xl text-sage-900">Pflanze aktualisieren</h1>
      </div>

      <div className="px-6 space-y-4">
        {/* NFC-Karte (Primär) */}
        <button disabled={!nfcOk || busy} onClick={startNfc}
          className="w-full card p-6 text-left disabled:opacity-50">
          <div className="flex items-center gap-4">
            <NfcGlyph className="w-10 h-10 text-moss-600 flex-shrink-0" />
            <div>
              <p className="font-medium text-sage-900">Handy an Sticker halten</p>
              <p className="text-xs text-sage-500 mt-0.5">
                {nfcOk ? 'NFC-Tap startet das Update' : 'NFC auf diesem Gerät nicht verfügbar'}
              </p>
            </div>
          </div>
        </button>

        <div className="flex items-center gap-3 text-xs text-sage-400">
          <span className="flex-1 h-px bg-sage-200" /> ODER <span className="flex-1 h-px bg-sage-200" />
        </div>

        {/* Skip-Foto (Sekundär) */}
        <button disabled={busy} onClick={() => openCameraFor({ mode: 'skip' })}
          className="btn-primary w-full">
          <CameraIcon className="w-4 h-4 mr-2" /> Ohne NFC — Foto machen
        </button>

        <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onFile} className="hidden" />

        <div className="flex items-start gap-3 text-xs text-sage-500 leading-relaxed pt-2">
          <SparklesIcon className="w-4 h-4 text-moss-500 flex-shrink-0 mt-0.5" />
          <p>Foto der Pflanze machen — die KI erkennt den Zustand und aktualisiert Bild und Pflegeplan.
             Ohne NFC schlägt sie dir die passende registrierte Pflanze vor.</p>
        </div>

        {busy && (
          <div className="flex items-center justify-center gap-3 py-6 text-sage-600">
            <span className="w-6 h-6 rounded-full border-2 border-sage-200 border-t-moss-500 animate-spin" />
            <span className="text-sm">{phase === 'nfc' ? 'Sticker lesen…' : phase === 'uploading' ? 'Foto wird geladen…' : 'KI analysiert…'}</span>
          </div>
        )}

        {error && (
          <div className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-3">
            {error}
            <button onClick={() => { setError(null); setPhase('idle') }} className="block mt-2 underline">Erneut versuchen</button>
          </div>
        )}
      </div>

      {/* Bestätigungs-Sheet (nur Skip) */}
      {phase === 'confirm' && sheet && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end" onClick={() => setPhase('idle')}>
          <div className="w-full bg-white rounded-t-3xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <p className="font-display text-xl text-sage-900">Ist das {sheet.suggested.nickname}?</p>
            <button onClick={() => confirmSuggested(sheet.suggested.plant_id)} className="btn-primary w-full">
              Ja, aktualisieren
            </button>
            <details>
              <summary className="text-sm text-sage-500 cursor-pointer">Andere Pflanze</summary>
              <div className="mt-3 space-y-2 max-h-60 overflow-y-auto">
                {sheet.candidates.map((c) => (
                  <button key={c.plant_id} onClick={() => confirmSuggested(c.plant_id)}
                    className="w-full text-left px-4 py-3 rounded-xl border border-sage-100 hover:bg-sage-50 text-sage-800">
                    {c.nickname}
                  </button>
                ))}
              </div>
            </details>
          </div>
        </div>
      )}
    </div>
  )
}

function NfcGlyph({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" aria-hidden="true">
      <path d="M5 8a13 13 0 0 1 0 8M9 6a17 17 0 0 1 0 12M13 4v16" />
      <rect x="16" y="3" width="6" height="18" rx="2" />
    </svg>
  )
}
```

- [ ] **Step 2: Build-Verifikation**

Run: `cd app && npm run build`
Expected: Build ok. `qr-scanner`-Import ist raus; keine ungenutzten Imports (`QrIcon` entfernt).

- [ ] **Step 3: Manueller Golden-Path-Test**

`npm run dev` → Scan-Tab öffnen (Web): NFC-Karte disabled (kein iOS), Skip-Button aktiv. Skip → Datei wählen → Loading → Bestätigungs-Sheet mit Vorschlag + „Andere Pflanze"-Liste. Bestätigen → Redirect PlantDetail. NFC-Pfad nur am iOS-Gerät testbar (Task 11). Kein Debug-Overlay mehr (kein Live-`<video>`).

- [ ] **Step 4: Commit**

```bash
git add app/src/pages/Scan.jsx
git commit -m "feat(app): Scan-Seite NFC-first Foto-Update (qr-scanner + Debug-Overlay entfernt)"
```

---

## Task 11: `PlantDetail.jsx` — Zustand + Bilderverlauf

**Files:**
- Modify: `app/src/pages/PlantDetail.jsx`

- [ ] **Step 1: Bilderverlauf + Zustand laden + rendern**

Im bestehenden Daten-Load der Seite ergänzen (nach dem Laden der Pflanze), plus Render-Block. Query:

```jsx
// State
const [photos, setPhotos] = useState([])
// Load (im vorhandenen useEffect nach plant-Load):
supabase.from('plant_photos')
  .select('id, image_url, assessment, taken_at')
  .eq('plant_id', id).eq('status', 'confirmed')
  .order('taken_at', { ascending: false })
  .then(({ data }) => setPhotos(data ?? []))
```

Render (neuer Abschnitt in der Detail-Ansicht, z. B. vor dem Pflege-Log):

```jsx
{photos[0]?.assessment && (
  <section className="card p-5">
    <p className="text-xs text-sage-400 uppercase tracking-wide">Zustand</p>
    <p className="font-medium text-sage-900 mt-1">
      {photos[0].assessment.is_healthy === false ? 'Auffälligkeiten erkannt' : 'Sieht gesund aus'}
    </p>
    {Array.isArray(photos[0].assessment.diseases) && photos[0].assessment.diseases.length > 0 && (
      <ul className="mt-2 space-y-1 text-sm text-sage-600">
        {photos[0].assessment.diseases.map((d, i) => (
          <li key={i}>• {d.name} ({Math.round((d.probability ?? 0) * 100)}%)</li>
        ))}
      </ul>
    )}
  </section>
)}

{photos.length > 0 && (
  <section className="mt-4">
    <p className="text-xs text-sage-400 uppercase tracking-wide px-1 mb-2">Bilderverlauf</p>
    <div className="flex gap-3 overflow-x-auto pb-2">
      {photos.map((p) => (
        <img key={p.id} src={p.image_url} alt=""
          className="w-24 h-24 rounded-2xl object-cover flex-shrink-0 border border-sage-100" />
      ))}
    </div>
  </section>
)}
```

- [ ] **Step 2: Build-Verifikation**

Run: `cd app && npm run build`
Expected: Build ok.

- [ ] **Step 3: Manueller Test**

`npm run dev` → Pflanze mit bestätigtem Foto öffnen → „Zustand"-Karte + Bilderverlauf-Strip sichtbar; aktualisierte `next_*_due_at` erscheinen im bestehenden Pflege-Bereich.

- [ ] **Step 4: Commit**

```bash
git add app/src/pages/PlantDetail.jsx
git commit -m "feat(app): PlantDetail Zustand-Assessment + Bilderverlauf-Strip"
```

---

## Task 12: Deploy + End-to-End-Verifikation (nach Freigabe)

**STOP:** Deploy erst nach expliziter Freigabe (CLAUDE.md-Regel). Kein `supabase functions deploy` / `db push` gegen Prod ohne „OK".

- [ ] **Step 1: Migration + Function deployen**

Run:
```bash
cd /Users/daflaxl/Gewerbe/Developer/planum
supabase db push
supabase functions deploy assess-plant
```
Expected: Migration 10 applied; Function deployed. `KINDWISE_API_KEY` als Secret gesetzt (`supabase secrets list` prüfen).

- [ ] **Step 2: iOS-Gerätetest NFC**

`npm run cap:sync` → Xcode → auf physischem iPhone (NFC nötig, kein Simulator): Scan-Tab → „Handy an Sticker halten" → NFC-Sheet → Foto → Redirect PlantDetail mit neuem Bild + Zustand + aktualisiertem Plan.

- [ ] **Step 3: Skip-Pfad + Quota**

Skip-Foto einer registrierten Art → Vorschlag bestätigen → Update. Quota testen: `free`-Account 2× dieselbe Pflanze → zweiter Call `429` mit Hinweis.

- [ ] **Step 4: Vault-Session-Log**

Nach `Vault/1_Projects/Planum/sessions/` schreiben (Format `session-log`).

---

## Self-Review (Autor)

- **Spec-Abdeckung:** NFC-Entry (T8–T10) ✓, Skip-Entry (T6 Skip-Zweig, T10 Sheet) ✓, Migration plant_photos (T1) ✓, Quota serverseitig (T2, T6) ✓, Ranking (T3) ✓, Pflegeplan serverseitig (T4, T6) ✓, PlantDetail Zustand+Verlauf (T11) ✓, Debug-Overlay-Wegfall (T10) ✓, Fehlerbehandlung 429/Plant.id/kein-Match (T6, T10) ✓.
- **Typ-Konsistenz:** `checkCareQuery`/`countCareQuery` (T2) exakt so in T6 genutzt; `rankPlants`→`{suggested,candidates}` (T3) in T6; `computeSchedule`→`{next_*_due_at}` (T4) in T6; `identifySpecies`/`assessHealth` (T5) in T6; `assessNfc`/`assessSkip`/`confirmMatch` (T9) in T10.
- **Offen (in Spec §10 dokumentiert):** exaktes Plant.id-Health-Response-Mapping (T5 Annahme `result.is_healthy` / `result.disease.suggestions` — bei erstem echten Call gegen reale Response verifizieren), NDEF-URL-Format final.
- **Platzhalter:** keine „TODO/TBD" in Code-Schritten.

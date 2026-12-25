// supabase/functions/_shared/agent/tools.ts
// Werkzeuge des Planum-Agenten. Definitionen (für Claude) und Ausführung (gegen Supabase).
// Schreibzugriffe laufen mit dem Nutzer-JWT (RLS und auth.uid() in den RPCs); nur Fotos und
// Bestätigungen schreibt die Funktion mit service_role, nach eigener Haushaltsprüfung.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { processStorageTrash } from "../storageTrash.ts";
import { identifyPlants } from "../plantIdentify.ts";

export const ACTIONS = ["water", "fertilize", "mist", "repot", "prune"] as const;
export type CareAction = typeof ACTIONS[number];
export const ACTION_DONE: Record<CareAction, string> = {
  water: "gegossen", fertilize: "gedüngt", mist: "besprüht", repot: "umgetopft", prune: "geschnitten",
};
const LIGHTS = ["low", "medium", "bright", "direct"] as const;
const LIGHT_DE: Record<string, string> = { low: "Schatten", medium: "Halbschatten", bright: "hell", direct: "volle Sonne" };
export const NAV_TARGETS = [
  "pflanze", "neue_pflanze", "pflanzen", "verlauf", "sticker", "profil", "zubehoer", "sticker_koppeln",
  "eigene_sticker", "foto_aufnehmen", "vertretung", "konto_loeschen", "guthaben",
] as const;

export const TOOLS = [
  {
    name: "pflege_eintragen",
    description:
      "Trägt Pflege für eine oder mehrere Pflanzen ein, jetzt oder rückwirkend. Ein Eintrag je Pflanze und Tätigkeit; " +
      "„1x gießen und 1x düngen“ sind zwei Einträge. Aktionen: water (gießen), fertilize (düngen), mist (besprühen), " +
      "repot (umtopfen), prune (schneiden, zurückschneiden, ausgeizen).",
    input_schema: {
      type: "object",
      properties: {
        eintraege: {
          type: "array",
          minItems: 1,
          maxItems: 40,
          items: {
            type: "object",
            properties: {
              plant_id: { type: "string", description: "ID aus der Pflanzenliste im Kontext" },
              aktion: { type: "string", enum: [...ACTIONS] },
              zeitpunkt: {
                type: "string",
                description: "Nur beim Nachtragen: ISO 8601 mit Zeitzone, z. B. 2026-11-23T12:00:00+01:00. Weglassen bedeutet jetzt.",
              },
              notiz: { type: "string", description: "Optional, höchstens 300 Zeichen, z. B. Düngerart" },
              trotzdem: { type: "boolean", description: "Nur true, wenn die Person einen Doppeleintrag ausdrücklich bestätigt hat" },
            },
            required: ["plant_id", "aktion"],
          },
        },
      },
      required: ["eintraege"],
    },
  },
  {
    name: "pflanze_lesen",
    description:
      "Liest eine Pflanze vollständig: Art und Artprofil, Standort, Licht, Pflegeplan (Rhythmus fest oder automatisch, " +
      "letzte und nächste Termine für Gießen, Düngen, Umtopfen), letzter Gesundheitscheck und die letzten 25 Pflegeeinträge " +
      "(mit Eintrags-ID, Datum, Quelle). Nutze das vor dem Löschen eines Eintrags und für genaue Fragen.",
    input_schema: {
      type: "object",
      properties: { plant_id: { type: "string" } },
      required: ["plant_id"],
    },
  },
  {
    name: "pflegeeintrag_loeschen",
    description: "Löscht einzelne Pflegeeinträge, nur auf ausdrücklichen Wunsch. Fälligkeiten werden neu berechnet.",
    input_schema: {
      type: "object",
      properties: { log_ids: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 20 } },
      required: ["log_ids"],
    },
  },
  {
    name: "pflanze_aendern",
    description:
      "Ändert eine Pflanze: Name, Standort, Licht, Art, Pflegerhythmus (Gießen, Düngen, Umtopfen) und die nächsten Termine. " +
      "Nur Felder angeben, die sich ändern sollen. Ein Rhythmus gilt fest und genau so (ohne Jahreszeitfaktor); " +
      "0 bedeutet automatisch nach Art. Fälligkeiten rechnet die App sofort neu. Die Antwort enthält den neuen Pflegeplan.",
    input_schema: {
      type: "object",
      properties: {
        plant_id: { type: "string" },
        name: { type: "string" },
        standort: { type: "string", description: "z. B. Wohnzimmer, Küche, Balkon; leerer Text entfernt den Standort" },
        licht: { type: "string", enum: [...LIGHTS], description: "low Schatten, medium Halbschatten, bright hell, direct volle Sonne" },
        art: { type: "string", description: "Botanischer oder deutscher Artname" },
        giessrhythmus_tage: {
          type: "integer", minimum: 0, maximum: 90,
          description: "Gießen alle n Tage, fest. 0 = automatisch nach Art, Jahreszeit, Heizperiode und Licht.",
        },
        duengerhythmus_tage: { type: "integer", minimum: 0, maximum: 365, description: "Düngen alle n Tage. 0 = nach Art." },
        umtopfrhythmus_monate: { type: "integer", minimum: 0, maximum: 120, description: "Umtopfen alle n Monate. 0 = nach Art." },
        naechstes_giessen: {
          type: "string",
          description: "Nur den nächsten Gießtermin verschieben, ohne Rhythmus zu ändern: Datum YYYY-MM-DD, heute oder später.",
        },
        naechstes_duengen: { type: "string", description: "Nächsten Düngetermin verschieben: YYYY-MM-DD, heute oder später." },
        naechstes_umtopfen: { type: "string", description: "Nächsten Umtopftermin verschieben: YYYY-MM-DD, heute oder später." },
      },
      required: ["plant_id"],
    },
  },
  {
    name: "pflanze_anlegen",
    description: "Legt eine neue Pflanze im Haushalt an (ohne Sticker). Die Gratisgrenze prüft der Server.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        art: { type: "string", description: "Botanischer oder deutscher Artname, falls bekannt" },
        standort: { type: "string" },
        licht: { type: "string", enum: [...LIGHTS] },
        giessrhythmus_tage: { type: "integer", minimum: 1, maximum: 90, description: "Nur wenn die Person einen festen Rhythmus nennt" },
      },
      required: ["name"],
    },
  },
  {
    name: "pflanze_loeschen",
    description:
      "Löscht eine Pflanze samt Verlauf und Fotos. Ohne bestaetigt fordert das eine Bestätigung an (Knopf in der App). " +
      "bestaetigt=true nur, wenn die Person in ihrer letzten Nachricht ausdrücklich zugestimmt hat.",
    input_schema: {
      type: "object",
      properties: { plant_id: { type: "string" }, bestaetigt: { type: "boolean" } },
      required: ["plant_id"],
    },
  },
  {
    name: "wissen_suchen",
    description:
      "Durchsucht die Planum-Wissensbasis (Pflege, Schädlinge, Krankheiten, Nährstoffe, Obst und Gemüse, Kräuter, " +
      "Überwinterung, Vermehrung, Giftigkeit, App-Hilfe). Gib eine präzise Suchfrage auf Deutsch mit Fachbegriffen.",
    input_schema: {
      type: "object",
      properties: { frage: { type: "string" } },
      required: ["frage"],
    },
  },
  {
    name: "art_info",
    description: "Sucht eine Art im Planum-Artenkatalog (botanischer oder deutscher Name, Tippfehler erlaubt) und liefert das Profil.",
    input_schema: {
      type: "object",
      properties: { name: { type: "string" } },
      required: ["name"],
    },
  },
  {
    name: "foto_art_bestimmen",
    description:
      "Bestimmt die Art(en) auf dem angehängten Foto sorgfältig, auch mehrere Pflanzen in einem Beet, samt Alternativen, " +
      "Sicherheitshinweisen und Treffern im Artenkatalog. Nur nutzbar, wenn die letzte Nachricht ein Foto enthält.",
    input_schema: {
      type: "object",
      properties: { hinweis: { type: "string", description: "Optional, was die Person zum Foto gesagt hat" } },
    },
  },
  {
    name: "foto_speichern",
    description: "Speichert das angehängte Foto im Fotoverlauf einer Pflanze.",
    input_schema: {
      type: "object",
      properties: { plant_id: { type: "string" } },
      required: ["plant_id"],
    },
  },
  {
    name: "vertretung",
    description:
      "Gießvertretung: status zeigt die laufende, starten legt einen Zeitraum an (von/bis als ISO 8601), beenden beendet sie.",
    input_schema: {
      type: "object",
      properties: {
        aktion: { type: "string", enum: ["status", "starten", "beenden"] },
        von: { type: "string" },
        bis: { type: "string" },
      },
      required: ["aktion"],
    },
  },
  {
    name: "gastzugang",
    description: "Schaltet „Gießen ohne Anmeldung“ für den Haushalt an oder aus (nur Eigentümer oder Admin).",
    input_schema: {
      type: "object",
      properties: { an: { type: "boolean" } },
      required: ["an"],
    },
  },
  {
    name: "app_oeffnen",
    description:
      "Zeigt einen Knopf, der einen Bereich der App öffnet. Für Dinge, die nur dort gehen: Foto aufnehmen, Sticker koppeln " +
      "oder beschreiben, Konto löschen, Zubehör, KI-Guthaben aufladen. ziel pflanze braucht plant_id.",
    input_schema: {
      type: "object",
      properties: {
        ziel: { type: "string", enum: [...NAV_TARGETS] },
        plant_id: { type: "string" },
      },
      required: ["ziel"],
    },
  },
  {
    name: "haushalt",
    description:
      "Zeigt den Haushalt: Name, Mitglieder mit Rolle, ob „Gießen ohne Anmeldung“ an ist, laufende Gießvertretung und " +
      "wie viele der fünf Gratis-Plätze (Pflanzen ohne PlanumPlants-Sticker) belegt sind.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "kontingent",
    description: "Zeigt, wie viele KI-Anfragen in diesem Monat noch frei sind.",
    input_schema: { type: "object", properties: {} },
  },
] as const;

export type ToolName = typeof TOOLS[number]["name"];

export type PlantLite = {
  id: string;
  nickname: string;
  household_id: string;
  species_id: string | null;
  location: string | null;
  slot_uuid: string | null;
  photo_url: string | null;
  next_water_due_at: string | null;
  art: string | null;
};

export type AgentEvent =
  | { type: "care"; log_id: string; plant_id: string; plant_name: string; action: CareAction; at: string }
  | { type: "care_deleted"; plant_id: string; plant_name: string; action: string; at: string }
  | { type: "plant"; plant_id: string; plant_name: string; text: string }
  | { type: "plant_created"; plant_id: string; plant_name: string }
  | { type: "plant_deleted"; plant_name: string }
  | { type: "confirm"; id: string; label: string; text: string }
  | { type: "navigate"; to: string; label: string }
  | { type: "photo"; plant_id: string; plant_name: string }
  | { type: "info"; text: string };

export type AgentImage = { base64: string; mediaType: "image/jpeg" | "image/png" | "image/webp" };

export type AgentCtx = {
  userId: string;
  admin: SupabaseClient;
  user: SupabaseClient;
  authHeader: string;
  householdId: string | null;
  householdIds: string[];
  isAdmin: boolean;
  plants: Map<string, PlantLite>;
  image: AgentImage | null;
  userMessage: string;
  events: AgentEvent[];
  changed: boolean;
  onIdentifyUsage?: (usage: unknown) => void;
};

const fmtDay = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", day: "numeric", month: "long", year: "numeric" })
    : null;
const fmtDayTime = (iso: string) =>
  new Date(iso).toLocaleString("de-DE", {
    timeZone: "Europe/Berlin", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
  });

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.trim().slice(0, n) : "");
const err = (msg: string) => JSON.stringify({ ok: false, fehler: msg });
const ok = (data: Record<string, unknown>) => JSON.stringify({ ok: true, ...data });

const AFFIRMATIVE = /\b(ja|jap|jo|klar|ok(ay)?|genau|bestätig\w*|lösch\w*|mach( das)?|einverstanden|passt|sicher)\b/i;

function plantOf(ctx: AgentCtx, id: unknown): PlantLite | null {
  return typeof id === "string" ? ctx.plants.get(id) ?? null : null;
}

async function resolveSpecies(ctx: AgentCtx, name: string) {
  const { data } = await ctx.user.rpc("find_species", { p_query: name, p_limit: 5 });
  return (data ?? []) as {
    id: string; scientific_name: string; common_name_de: string | null; light_requirement: string | null;
    water_interval_days: number | null; fertilize_interval_days: number | null; repot_interval_months: number | null;
    care_notes: string | null; origin_summary: string | null; score: number;
  }[];
}

function parseWhen(raw: unknown): { at: Date; isNow: boolean } | { error: string } {
  if (raw == null || raw === "") return { at: new Date(), isNow: true };
  if (typeof raw !== "string") return { error: "zeitpunkt ungültig" };
  const s = raw.trim();
  // Reines Datum: 12:00 Uhr Berliner Zeit annehmen
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(s);
  const d = new Date(dateOnly ? `${s}T12:00:00+01:00` : s);
  if (Number.isNaN(d.getTime())) return { error: `Zeitpunkt nicht lesbar: ${s.slice(0, 40)}` };
  if (d.getTime() > Date.now() + 5 * 60_000) return { error: "Zeitpunkt liegt in der Zukunft" };
  const isNow = Math.abs(Date.now() - d.getTime()) < 15 * 60_000;
  return { at: isNow ? new Date() : d, isNow };
}

// ---------------------------------------------------------------------------
// Pflanzendetails und Pflegeplan (für pflanze_lesen, pflanze_aendern und den Kontext der Pflanzenseite)
// ---------------------------------------------------------------------------
type PlanRow = {
  nickname: string; location: string | null; light_condition: string | null; created_at: string; slot_uuid: string | null;
  detected_species_name: string | null;
  water_interval_days: number | null; fertilize_interval_days: number | null; repot_interval_months: number | null;
  last_watered_at: string | null; next_water_due_at: string | null;
  last_fertilized_at: string | null; next_fertilize_due_at: string | null;
  last_repotted_at: string | null; next_repot_due_at: string | null;
  plant_species: {
    scientific_name: string; common_name_de: string | null; light_requirement: string | null;
    water_interval_days: number | null; fertilize_interval_days: number | null; repot_interval_months: number | null;
    care_notes: string | null; origin_summary: string | null; care_profile: Record<string, unknown> | null;
  } | null;
};

const PLAN_COLUMNS =
  "nickname, location, light_condition, created_at, slot_uuid, detected_species_name, " +
  "water_interval_days, fertilize_interval_days, repot_interval_months, " +
  "last_watered_at, next_water_due_at, last_fertilized_at, next_fertilize_due_at, last_repotted_at, next_repot_due_at, " +
  "plant_species(scientific_name, common_name_de, light_requirement, water_interval_days, fertilize_interval_days, " +
  "repot_interval_months, care_notes, origin_summary, care_profile)";

export type CarePlan = {
  giessen: { alle_tage: number; festgelegt: boolean; erklaerung: string; zuletzt: string | null; naechstes: string | null };
  duengen: { alle_tage: number; festgelegt: boolean; zuletzt: string | null; naechstes: string | null };
  umtopfen: { alle_monate: number; festgelegt: boolean; zuletzt: string | null; naechstes: string | null };
};

function planOf(row: PlanRow, waterDays: number | null): CarePlan {
  const s = row.plant_species;
  const manualWater = row.water_interval_days != null;
  return {
    giessen: {
      alle_tage: waterDays ?? row.water_interval_days ?? s?.water_interval_days ?? 7,
      festgelegt: manualWater,
      erklaerung: manualWater
        ? "fest, selbst eingestellt"
        : "automatisch nach Art, Jahreszeit, Heizperiode und Licht",
      zuletzt: fmtDay(row.last_watered_at), naechstes: fmtDay(row.next_water_due_at),
    },
    duengen: {
      alle_tage: row.fertilize_interval_days ?? s?.fertilize_interval_days ?? 30,
      festgelegt: row.fertilize_interval_days != null,
      zuletzt: fmtDay(row.last_fertilized_at), naechstes: fmtDay(row.next_fertilize_due_at),
    },
    umtopfen: {
      alle_monate: row.repot_interval_months ?? s?.repot_interval_months ?? 24,
      festgelegt: row.repot_interval_months != null,
      zuletzt: fmtDay(row.last_repotted_at), naechstes: fmtDay(row.next_repot_due_at),
    },
  };
}

export async function loadPlan(ctx: AgentCtx, plantId: string): Promise<{ row: PlanRow; plan: CarePlan } | null> {
  const [{ data }, { data: days }] = await Promise.all([
    ctx.user.from("plants").select(PLAN_COLUMNS).eq("id", plantId).maybeSingle(),
    ctx.user.rpc("water_interval_days", { p_plant_id: plantId, p_at: new Date().toISOString() }),
  ]);
  if (!data) return null;
  const row = data as unknown as PlanRow;
  return { row, plan: planOf(row, typeof days === "number" ? days : null) };
}

export async function plantDetail(ctx: AgentCtx, plantId: string, logLimit = 25) {
  const [loaded, { data: logs }, { count: photos }, { data: lastPhoto }] = await Promise.all([
    loadPlan(ctx, plantId),
    ctx.user.from("care_logs").select("id, action, logged_at, source, guest_name, notes")
      .eq("plant_id", plantId).order("logged_at", { ascending: false }).limit(logLimit),
    ctx.user.from("plant_photos").select("id", { count: "exact", head: true }).eq("plant_id", plantId).eq("status", "confirmed"),
    ctx.user.from("plant_photos").select("taken_at, assessment").eq("plant_id", plantId).eq("status", "confirmed")
      .not("assessment", "is", null).order("taken_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!loaded) return null;
  const { row, plan } = loaded;
  const s = row.plant_species;
  const lastBy = (a: string) =>
    fmtDay(((logs ?? []) as { action: string; logged_at: string }[]).find((l) => l.action === a)?.logged_at ?? null);
  const health = lastPhoto as { taken_at: string; assessment: { is_healthy?: boolean | null; summary?: string } | null } | null;
  return {
    pflanze: {
      name: row.nickname,
      art: s ? `${s.common_name_de ?? s.scientific_name} (${s.scientific_name})` : row.detected_species_name ?? "unbekannt",
      standort: row.location, licht: row.light_condition ? LIGHT_DE[row.light_condition] ?? row.light_condition : null,
      seit: fmtDay(row.created_at), sticker: !!row.slot_uuid, fotos: photos ?? 0,
      zuletzt_besprueht: lastBy("mist"), zuletzt_geschnitten: lastBy("prune"),
      letzter_gesundheitscheck: health?.assessment
        ? {
          am: fmtDay(health.taken_at),
          gesund: health.assessment.is_healthy ?? null,
          kurz: typeof health.assessment.summary === "string" ? health.assessment.summary.slice(0, 300) : null,
        }
        : null,
    },
    pflegeplan: plan,
    artprofil: s
      ? {
        licht: s.light_requirement ? LIGHT_DE[s.light_requirement] ?? s.light_requirement : null,
        hinweise: s.care_notes?.slice(0, 600) ?? null, herkunft: s.origin_summary?.slice(0, 300) ?? null,
        winterruhe: (s.care_profile as { winter_rest?: unknown } | null)?.winter_rest ?? null,
      }
      : null,
    eintraege: ((logs ?? []) as Record<string, string | null>[]).map((l) => ({
      eintrag_id: l.id, aktion: ACTION_DONE[l.action as CareAction] ?? l.action, zeitpunkt: fmtDayTime(l.logged_at!),
      quelle: l.source === "vertretung" ? `Gast${l.guest_name ? ` ${l.guest_name}` : ""}` : l.source, notiz: l.notes,
    })),
  };
}

function parseDay(raw: unknown): { iso: string } | { error: string } {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return { error: "Datum als YYYY-MM-DD angeben" };
  const d = new Date(`${raw.trim()}T12:00:00+01:00`);
  if (Number.isNaN(d.getTime())) return { error: "Datum nicht lesbar" };
  const today = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Berlin" }) + "T00:00:00+01:00");
  if (d < today) return { error: "Termin liegt in der Vergangenheit" };
  if (d.getTime() - Date.now() > 400 * 86_400_000) return { error: "Termin liegt zu weit in der Zukunft" };
  return { iso: d.toISOString() };
}

export async function runTool(ctx: AgentCtx, name: string, input: Record<string, unknown>): Promise<string> {
  switch (name) {
    case "pflege_eintragen": {
      const items = Array.isArray(input.eintraege) ? input.eintraege.slice(0, 40) : [];
      if (!items.length) return err("keine Einträge");
      const results: Record<string, unknown>[] = [];
      for (const raw of items as Record<string, unknown>[]) {
        const plant = plantOf(ctx, raw.plant_id);
        const action = raw.aktion as CareAction;
        if (!plant) { results.push({ ok: false, fehler: "Pflanze nicht im Haushalt", plant_id: raw.plant_id }); continue; }
        if (!ACTIONS.includes(action)) { results.push({ ok: false, pflanze: plant.nickname, fehler: "unbekannte Aktion" }); continue; }
        const when = parseWhen(raw.zeitpunkt);
        if ("error" in when) { results.push({ ok: false, pflanze: plant.nickname, fehler: when.error }); continue; }
        const { data, error } = await ctx.user.rpc("log_care_at", {
          p_plant_id: plant.id, p_action: action, p_logged_at: when.at.toISOString(),
          p_note: clip(raw.notiz, 300) || null, p_force: raw.trotzdem === true, p_source: "assistent",
        });
        if (error) { results.push({ ok: false, pflanze: plant.nickname, fehler: error.message.slice(0, 160) }); continue; }
        const row = (Array.isArray(data) ? data[0] : data) as {
          status: string; log_id: string | null; logged_at: string; next_due_at: string | null; existing_at: string | null;
        };
        if (row.status === "duplicate") {
          results.push({
            ok: false, status: "schon_eingetragen", pflanze: plant.nickname, aktion: ACTION_DONE[action],
            vorhandener_eintrag: row.existing_at ? fmtDayTime(row.existing_at) : null,
          });
          continue;
        }
        ctx.changed = true;
        ctx.events.push({
          type: "care", log_id: row.log_id!, plant_id: plant.id, plant_name: plant.nickname, action, at: row.logged_at,
        });
        results.push({
          ok: true, pflanze: plant.nickname, aktion: ACTION_DONE[action],
          zeitpunkt: when.isNow ? "jetzt" : fmtDay(row.logged_at),
          naechste_faelligkeit: fmtDay(row.next_due_at),
        });
      }
      return JSON.stringify({ ergebnisse: results });
    }

    case "pflanze_lesen": {
      const plant = plantOf(ctx, input.plant_id);
      if (!plant) return err("Pflanze nicht im Haushalt");
      const detail = await plantDetail(ctx, plant.id);
      if (!detail) return err("Pflanze nicht gefunden");
      return ok(detail);
    }

    case "pflegeeintrag_loeschen": {
      const ids = (Array.isArray(input.log_ids) ? input.log_ids : []).filter((x) => typeof x === "string").slice(0, 20) as string[];
      if (!ids.length) return err("keine Einträge");
      const out: Record<string, unknown>[] = [];
      for (const id of ids) {
        const { data, error } = await ctx.user.rpc("delete_care_log", { p_log_id: id });
        if (error) { out.push({ ok: false, fehler: error.message.slice(0, 120) }); continue; }
        const row = (Array.isArray(data) ? data[0] : data) as { plant_id: string; action: CareAction; logged_at: string };
        const plant = ctx.plants.get(row.plant_id);
        ctx.changed = true;
        ctx.events.push({
          type: "care_deleted", plant_id: row.plant_id, plant_name: plant?.nickname ?? "Pflanze",
          action: ACTION_DONE[row.action] ?? row.action, at: row.logged_at,
        });
        out.push({ ok: true, pflanze: plant?.nickname, aktion: ACTION_DONE[row.action], zeitpunkt: fmtDay(row.logged_at) });
      }
      return JSON.stringify({ ergebnisse: out });
    }

    case "pflanze_aendern": {
      const plant = plantOf(ctx, input.plant_id);
      if (!plant) return err("Pflanze nicht im Haushalt");
      const patch: Record<string, unknown> = {};
      const dues: Record<string, unknown> = {};
      const said: string[] = [];
      if (typeof input.name === "string" && input.name.trim()) {
        patch.nickname = clip(input.name, 60);
        said.push(`heißt jetzt ${patch.nickname}`);
      }
      if (typeof input.standort === "string") {
        patch.location = clip(input.standort, 60) || null;
        said.push(patch.location ? `Standort ${patch.location}` : "ohne Standort");
      }
      if (typeof input.licht === "string" && (LIGHTS as readonly string[]).includes(input.licht)) {
        patch.light_condition = input.licht;
        said.push(`Licht ${LIGHT_DE[input.licht]}`);
      }
      const rhythm = (key: string, max: number) => {
        const v = input[key];
        if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
        const n = Math.round(v);
        return n >= 1 && n <= max ? n : n === 0 ? null : undefined;
      };
      const water = rhythm("giessrhythmus_tage", 90);
      if (water !== undefined) {
        patch.water_interval_days = water;
        said.push(water === 1 ? "gießen jeden Tag" : water ? `gießen fest alle ${water} Tage` : "Gießrhythmus automatisch");
      } else if (input.giessrhythmus_tage != null) return err("Gießrhythmus: 1 bis 90 Tage oder 0 für automatisch");
      const fert = rhythm("duengerhythmus_tage", 365);
      if (fert !== undefined) {
        patch.fertilize_interval_days = fert;
        said.push(fert ? `düngen alle ${fert} Tage` : "Düngen nach Art");
      } else if (input.duengerhythmus_tage != null) return err("Düngerhythmus: 1 bis 365 Tage oder 0 für nach Art");
      const repot = rhythm("umtopfrhythmus_monate", 120);
      if (repot !== undefined) {
        patch.repot_interval_months = repot;
        said.push(repot ? `umtopfen alle ${repot} Monate` : "Umtopfen nach Art");
      } else if (input.umtopfrhythmus_monate != null) return err("Umtopfrhythmus: 1 bis 120 Monate oder 0 für nach Art");
      if (typeof input.art === "string" && input.art.trim()) {
        const found = await resolveSpecies(ctx, input.art);
        const best = found[0];
        if (!best || best.score < 0.45) {
          return err(`Art nicht im Katalog gefunden. Ähnlich: ${found.map((f) => f.common_name_de ?? f.scientific_name).join(", ") || "keine"}`);
        }
        patch.species_id = best.id;
        patch.detected_species_name = null;
        said.push(`Art ${best.common_name_de ?? best.scientific_name}`);
      }
      for (const [key, col, label] of [
        ["naechstes_giessen", "next_water_due_at", "nächstes Gießen"],
        ["naechstes_duengen", "next_fertilize_due_at", "nächstes Düngen"],
        ["naechstes_umtopfen", "next_repot_due_at", "nächstes Umtopfen"],
      ] as const) {
        if (input[key] == null || input[key] === "") continue;
        const d = parseDay(input[key]);
        if ("error" in d) return err(`${label}: ${d.error}`);
        dues[col] = d.iso;
        said.push(`${label} am ${fmtDay(d.iso)}`);
      }
      if (!Object.keys(patch).length && !Object.keys(dues).length) return err("nichts zu ändern");
      // Erst Stammdaten und Rhythmus (der Trigger rechnet die Fälligkeiten neu), danach ausdrücklich
      // genannte Termine, damit sie die Neuberechnung nicht überschreibt.
      if (Object.keys(patch).length) {
        const { error } = await ctx.user.from("plants").update(patch).eq("id", plant.id);
        if (error) return err(/_interval_chk/.test(error.message) ? "Rhythmus außerhalb der Grenzen" : error.message.slice(0, 160));
      }
      if (Object.keys(dues).length) {
        const { error } = await ctx.user.from("plants").update(dues).eq("id", plant.id);
        if (error) return err(error.message.slice(0, 160));
      }
      if (patch.nickname) plant.nickname = patch.nickname as string;
      if (patch.location !== undefined) plant.location = patch.location as string | null;
      const loaded = await loadPlan(ctx, plant.id);
      if (loaded) plant.next_water_due_at = loaded.row.next_water_due_at;
      ctx.changed = true;
      ctx.events.push({ type: "plant", plant_id: plant.id, plant_name: plant.nickname, text: said.join(", ") });
      return ok({ pflanze: plant.nickname, geaendert: said, pflegeplan: loaded?.plan ?? null });
    }

    case "pflanze_anlegen": {
      const name = clip(input.name, 60);
      if (!name) return err("Name fehlt");
      if (!ctx.householdId) return err("kein Haushalt");
      let species: Awaited<ReturnType<typeof resolveSpecies>>[number] | null = null;
      if (typeof input.art === "string" && input.art.trim()) {
        const found = await resolveSpecies(ctx, input.art);
        if (found[0] && found[0].score >= 0.45) species = found[0];
      }
      const now = Date.now();
      const water = species?.water_interval_days ?? 7;
      const ownRaw = typeof input.giessrhythmus_tage === "number" ? Math.round(input.giessrhythmus_tage) : null;
      const ownWater = ownRaw != null && ownRaw >= 1 && ownRaw <= 90 ? ownRaw : null;
      const fert = species?.fertilize_interval_days ?? 30;
      const payload: Record<string, unknown> = {
        user_id: ctx.userId,
        household_id: ctx.householdId,
        nickname: name,
        species_id: species?.id ?? null,
        detected_species_name: species ? null : clip(input.art, 120) || null,
        location: clip(input.standort, 60) || null,
        light_condition: (LIGHTS as readonly string[]).includes(input.licht as string) ? input.licht : null,
        water_interval_days: ownWater,
        next_water_due_at: new Date(now + (ownWater ?? water) * 86_400_000).toISOString(),
        next_fertilize_due_at: new Date(now + fert * 86_400_000).toISOString(),
      };
      const { data, error } = await ctx.user.from("plants").insert(payload).select("id").single();
      if (error) {
        if (/free_plant_limit/i.test(error.message)) {
          return err("Die fünf Gratis-Plätze sind belegt. Weitere Pflanzen brauchen PlanumPlants-Sticker.");
        }
        return err(error.message.slice(0, 160));
      }
      const id = (data as { id: string }).id;
      ctx.plants.set(id, {
        id, nickname: name, household_id: ctx.householdId, species_id: species?.id ?? null, location: payload.location as string | null,
        slot_uuid: null, photo_url: null, next_water_due_at: payload.next_water_due_at as string,
        art: species ? (species.common_name_de ?? species.scientific_name) : null,
      });
      ctx.changed = true;
      ctx.events.push({ type: "plant_created", plant_id: id, plant_name: name });
      return ok({
        plant_id: id, pflanze: name,
        art: species ? `${species.common_name_de ?? species.scientific_name} (${species.scientific_name})` : (input.art ? "nicht im Katalog, als Freitext gespeichert" : null),
      });
    }

    case "pflanze_loeschen": {
      const plant = plantOf(ctx, input.plant_id);
      if (!plant) return err("Pflanze nicht im Haushalt");
      if (input.bestaetigt === true) {
        const { data: pending } = await ctx.admin.from("assistant_pending")
          .select("id").eq("user_id", ctx.userId).eq("kind", "delete_plant").eq("target_id", plant.id)
          .is("done_at", null).gt("expires_at", new Date().toISOString()).limit(1).maybeSingle();
        if (pending && AFFIRMATIVE.test(ctx.userMessage)) {
          return await deletePlant(ctx, plant, (pending as { id: string }).id);
        }
      }
      const { data: created, error } = await ctx.admin.from("assistant_pending")
        .insert({ user_id: ctx.userId, kind: "delete_plant", target_id: plant.id, label: plant.nickname })
        .select("id").single();
      if (error) return err("Bestätigung ließ sich nicht anlegen");
      ctx.events.push({
        type: "confirm", id: (created as { id: string }).id, label: `${plant.nickname} löschen`,
        text: "Verlauf und Fotos werden mitgelöscht. Das lässt sich nicht rückgängig machen.",
      });
      return ok({ status: "bestaetigung_angefordert", hinweis: "Die App zeigt jetzt einen Bestätigungsknopf. Frag die Person, ob sie wirklich löschen will." });
    }

    case "wissen_suchen": {
      const q = clip(input.frage, 300);
      if (!q) return err("Frage fehlt");
      const { data, error } = await ctx.user.rpc("search_plant_knowledge", { p_query: q, p_limit: 4 });
      if (error) return err("Wissensbasis gerade nicht erreichbar");
      const rows = (data ?? []) as { title: string; topic: string; body: string }[];
      if (!rows.length) return ok({ treffer: [], hinweis: "Nichts gefunden. Antworte aus eigenem Fachwissen und sag, wenn du unsicher bist." });
      return ok({ treffer: rows.map((r) => ({ titel: r.title, thema: r.topic, text: r.body.slice(0, 2200) })) });
    }

    case "art_info": {
      const q = clip(input.name, 120);
      if (!q) return err("Name fehlt");
      const found = await resolveSpecies(ctx, q);
      if (!found.length) return ok({ treffer: [], hinweis: "Nicht im Katalog." });
      return ok({
        treffer: found.slice(0, 3).map((s) => ({
          art: s.scientific_name, deutsch: s.common_name_de, licht: s.light_requirement ? LIGHT_DE[s.light_requirement] : null,
          giessen_basis_tage: s.water_interval_days, duengen_tage: s.fertilize_interval_days,
          umtopfen_monate: s.repot_interval_months, hinweise: s.care_notes, herkunft: s.origin_summary,
        })),
      });
    }

    case "foto_art_bestimmen": {
      if (!ctx.image) return err("Kein Foto in der letzten Nachricht. Bitte die Person, ein Foto anzuhängen.");
      const r = await identifyPlants(ctx.image, { effort: "medium", hint: clip(input.hinweis, 200) || null });
      ctx.onIdentifyUsage?.(r.usage);
      if (r.refused || !r.result) return err("Bestimmung nicht möglich");
      const plants = await Promise.all(r.result.plants.slice(0, 8).map(async (p) => {
        const names = [p.scientific_name, ...(p.synonyme ?? []), p.common_name_de].filter(Boolean) as string[];
        let match: { scientific_name: string; common_name_de: string | null } | null = null;
        for (const n of names) {
          const f = await resolveSpecies(ctx, n);
          if (f[0] && f[0].score >= 0.6) { match = f[0]; break; }
        }
        return { ...p, im_katalog: match ? (match.common_name_de ?? match.scientific_name) : null };
      }));
      return ok({ ergebnis: { ...r.result, plants } });
    }

    case "foto_speichern": {
      const plant = plantOf(ctx, input.plant_id);
      if (!plant) return err("Pflanze nicht im Haushalt");
      if (!ctx.image || ctx.image.mediaType !== "image/jpeg") return err("Kein Foto in der letzten Nachricht");
      const bytes = Uint8Array.from(atob(ctx.image.base64), (c) => c.charCodeAt(0));
      const path = `${ctx.userId}/${crypto.randomUUID()}.jpg`;
      const { error: upErr } = await ctx.admin.storage.from("plants")
        .upload(path, bytes, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
      if (upErr) return err("Foto ließ sich nicht speichern");
      const url = ctx.admin.storage.from("plants").getPublicUrl(path).data.publicUrl;
      const { error } = await ctx.admin.from("plant_photos").insert({
        plant_id: plant.id, household_id: plant.household_id, user_id: ctx.userId, image_url: url,
        source: "assistent", status: "confirmed",
      });
      if (error) return err("Foto ließ sich nicht speichern");
      if (!plant.photo_url) await ctx.admin.from("plants").update({ photo_url: url }).eq("id", plant.id);
      ctx.changed = true;
      ctx.events.push({ type: "photo", plant_id: plant.id, plant_name: plant.nickname });
      return ok({ pflanze: plant.nickname, gespeichert: true });
    }

    case "vertretung": {
      if (!ctx.householdId) return err("kein Haushalt");
      const nowIso = new Date().toISOString();
      const { data: active } = await ctx.user.from("care_covers").select("id, starts_at, ends_at")
        .eq("household_id", ctx.householdId).gt("ends_at", nowIso).order("starts_at").limit(1).maybeSingle();
      const cover = active as { id: string; starts_at: string; ends_at: string } | null;
      if (input.aktion === "status") {
        return ok({ vertretung: cover ? { von: fmtDayTime(cover.starts_at), bis: fmtDayTime(cover.ends_at) } : null });
      }
      if (input.aktion === "beenden") {
        if (!cover) return ok({ hinweis: "Es läuft keine Vertretung." });
        const started = new Date(cover.starts_at) <= new Date();
        const { error } = started
          ? await ctx.user.from("care_covers").update({ ends_at: nowIso }).eq("id", cover.id)
          : await ctx.user.from("care_covers").delete().eq("id", cover.id);
        if (error) return err(error.message.slice(0, 160));
        ctx.changed = true;
        ctx.events.push({ type: "info", text: "Gießvertretung beendet" });
        return ok({ beendet: true });
      }
      if (input.aktion === "starten") {
        const from = new Date(String(input.von ?? nowIso));
        const until = new Date(String(input.bis ?? ""));
        if (Number.isNaN(from.getTime()) || Number.isNaN(until.getTime())) return err("von und bis als Datum angeben");
        if (until <= from || until <= new Date()) return err("bis muss nach von und in der Zukunft liegen");
        if (until.getTime() - from.getTime() > 60 * 86_400_000) return err("höchstens 60 Tage");
        if (cover) return err("Es läuft schon eine Vertretung; erst beenden oder Zeitraum nennen");
        const { data, error } = await ctx.user.from("care_covers")
          .insert({ household_id: ctx.householdId, created_by: ctx.userId, starts_at: from.toISOString(), ends_at: until.toISOString() })
          .select("id").single();
        if (error) return err(error.message.slice(0, 160));
        ctx.changed = true;
        // Übergabe-Briefing wie in der App erzeugen; scheitert es, bleibt die Vertretung bestehen.
        let briefing = false;
        try {
          const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/care-briefing`, {
            method: "POST",
            headers: { Authorization: ctx.authHeader, "Content-Type": "application/json" },
            body: JSON.stringify({ cover_id: (data as { id: string }).id }),
          });
          briefing = res.ok;
        } catch { /* ohne Briefing weiter */ }
        ctx.events.push({ type: "info", text: `Gießvertretung ${fmtDay(from.toISOString())} bis ${fmtDay(until.toISOString())}` });
        return ok({ gestartet: true, von: fmtDayTime(from.toISOString()), bis: fmtDayTime(until.toISOString()), uebergabe_erstellt: briefing });
      }
      return err("aktion unbekannt");
    }

    case "gastzugang": {
      if (!ctx.householdId) return err("kein Haushalt");
      if (!ctx.isAdmin) return err("Nur Eigentümer oder Admins können das ändern.");
      const on = input.an === true;
      const { error } = await ctx.user.from("households").update({ guest_logging: on }).eq("id", ctx.householdId);
      if (error) return err(error.message.slice(0, 160));
      ctx.changed = true;
      ctx.events.push({ type: "info", text: on ? "Gießen ohne Anmeldung ist an" : "Gießen ohne Anmeldung ist aus" });
      return ok({ gastzugang: on });
    }

    case "app_oeffnen": {
      const target = String(input.ziel ?? "");
      if (!(NAV_TARGETS as readonly string[]).includes(target)) return err("unbekanntes Ziel");
      const plant = plantOf(ctx, input.plant_id);
      const nav = navFor(target, plant);
      if (!nav) return err("Für dieses Ziel fehlt die Pflanze");
      ctx.events.push({ type: "navigate", ...nav });
      return ok({ knopf: nav.label });
    }

    case "haushalt": {
      if (!ctx.householdId) return err("kein Haushalt");
      const nowIso = new Date().toISOString();
      const [{ data: hh }, { data: members }, { data: free }, { data: cover }] = await Promise.all([
        ctx.user.from("households").select("name, guest_logging").eq("id", ctx.householdId).maybeSingle(),
        ctx.admin.from("household_members").select("user_id, role").eq("household_id", ctx.householdId),
        ctx.user.rpc("free_plant_usage"),
        ctx.user.from("care_covers").select("starts_at, ends_at").eq("household_id", ctx.householdId)
          .gt("ends_at", nowIso).order("starts_at").limit(1).maybeSingle(),
      ]);
      const list = (members ?? []) as { user_id: string; role: string }[];
      const { data: profs } = list.length
        ? await ctx.admin.from("profiles").select("id, display_name").in("id", list.map((m) => m.user_id))
        : { data: [] };
      const names = new Map(((profs ?? []) as { id: string; display_name: string | null }[]).map((p) => [p.id, p.display_name]));
      const roleDe: Record<string, string> = { owner: "Eigentümer", admin: "Admin", member: "Mitglied" };
      const h = hh as { name: string | null; guest_logging: boolean | null } | null;
      const c = cover as { starts_at: string; ends_at: string } | null;
      return ok({
        name: h?.name ?? null,
        mitglieder: list.map((m) => ({
          name: names.get(m.user_id) || (m.user_id === ctx.userId ? "du" : "ohne Namen"),
          rolle: roleDe[m.role] ?? m.role, ich: m.user_id === ctx.userId,
        })),
        giessen_ohne_anmeldung: h?.guest_logging ?? null,
        vertretung: c ? { von: fmtDayTime(c.starts_at), bis: fmtDayTime(c.ends_at) } : null,
        pflanzen: ctx.plants.size,
        gratis_plaetze: { belegt: typeof free === "number" ? free : null, von: 5 },
      });
    }

    case "kontingent": {
      const { data, error } = await ctx.user.rpc("ai_quota_status");
      if (error) return err("Kontingent nicht lesbar");
      const names: Record<string, string> = { chat: "Assistent", diagnose: "Fotoanalysen", briefing: "Übergaben", growth: "Wachstumsnotizen" };
      const { data: credits } = await ctx.user.rpc("ai_credit_balance");
      return ok({
        guthaben_punkte: typeof credits === "number" ? credits : 0,
        kontingente: ((data ?? []) as { bucket: string; used: number; quota: number; resets_at: string }[]).map((b) => ({
          art: names[b.bucket] ?? b.bucket, genutzt: b.used, frei: Math.max(0, b.quota - b.used), neu_ab: fmtDay(b.resets_at),
        })),
      });
    }
  }
  return err("unbekanntes Werkzeug");
}

function navFor(target: string, plant: PlantLite | null): { to: string; label: string } | null {
  switch (target) {
    case "pflanze": return plant ? { to: `/plant/${plant.id}`, label: `${plant.nickname} öffnen` } : null;
    case "foto_aufnehmen": return plant ? { to: `/plant/${plant.id}?tab=photos`, label: "Foto aufnehmen" } : { to: "/", label: "Zu deinen Pflanzen" };
    case "neue_pflanze": return { to: "/plant/new", label: "Neue Pflanze anlegen" };
    case "pflanzen": return { to: "/", label: "Zu deinen Pflanzen" };
    case "verlauf": return { to: "/activity", label: "Verlauf öffnen" };
    case "sticker": return { to: "/scan", label: "Sticker öffnen" };
    case "sticker_koppeln": return { to: "/settings?open=koppeln", label: "Sticker-Set koppeln" };
    case "eigene_sticker": return { to: "/settings?open=eigene-sticker", label: "Eigene Sticker beschreiben" };
    case "vertretung": return { to: "/settings?open=vertretung", label: "Gießvertretung öffnen" };
    case "konto_loeschen": return { to: "/settings?open=konto", label: "Konto im Profil löschen" };
    case "guthaben": return { to: "/settings?open=guthaben", label: "KI-Guthaben aufladen" };
    case "profil": return { to: "/settings", label: "Profil öffnen" };
    case "zubehoer": return { to: "/shop", label: "Zubehör öffnen" };
  }
  return null;
}

export async function deletePlant(ctx: AgentCtx, plant: PlantLite, pendingId: string): Promise<string> {
  const { data: gone, error } = await ctx.user.from("plants").delete().eq("id", plant.id).select("id");
  if (error) return err(error.message.slice(0, 160));
  // RLS verweigert still: ohne gelöschte Zeile kein Erfolg melden.
  if (!gone?.length) return err("Pflanze nicht gefunden oder keine Berechtigung");
  await ctx.admin.from("assistant_pending").update({ done_at: new Date().toISOString() }).eq("id", pendingId);
  // Fotodateien der Pflanze aus dem Dateispeicher entfernen (Migration 30).
  try {
    await processStorageTrash(ctx.admin, [plant.household_id]);
  } catch (e) {
    console.error("storage cleanup", e instanceof Error ? e.message : String(e));
  }
  ctx.plants.delete(plant.id);
  ctx.changed = true;
  ctx.events.push({ type: "plant_deleted", plant_name: plant.nickname });
  return ok({ geloescht: plant.nickname });
}

// Kurzbeschreibung für den Statusindikator in der App
export function toolLabel(name: string): string {
  const labels: Record<string, string> = {
    pflege_eintragen: "Trage ein", pflanze_lesen: "Sehe nach", pflegeeintrag_loeschen: "Lösche Eintrag",
    pflanze_aendern: "Ändere die Pflanze", pflanze_anlegen: "Lege die Pflanze an", pflanze_loeschen: "Bereite das Löschen vor",
    wissen_suchen: "Schlage nach", art_info: "Schlage die Art nach", foto_art_bestimmen: "Bestimme die Art",
    foto_speichern: "Speichere das Foto", vertretung: "Gießvertretung", gastzugang: "Gastzugang", app_oeffnen: "Bereite vor",
    kontingent: "Sehe nach", haushalt: "Sehe nach",
  };
  return labels[name] ?? "Arbeite";
}

// supabase/functions/_shared/plantContext.ts
// Lädt eine Pflanze nur, wenn sie zu einem Haushalt des Nutzers gehört, und
// baut daraus den Kontextblock für die KI (ohne Personen- oder Haushaltsdaten).
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

export type SpeciesRow = {
  id: string;
  scientific_name: string;
  common_name_de: string | null;
  light_requirement: string | null;
  care_notes: string | null;
  water_interval_days: number | null;
  fertilize_interval_days: number | null;
  native_regions: string[] | null;
  origin_summary: string | null;
  climate: Record<string, unknown> | null;
  care_profile: Record<string, unknown> | null;
  ai_generated_at: string | null;
};

export type PlantRow = {
  id: string;
  household_id: string;
  slot_uuid: string | null;
  species_id: string | null;
  nickname: string;
  detected_species_name: string | null;
  location: string | null;
  light_condition: string | null;
  water_interval_days: number | null;
  last_watered_at: string | null;
  last_fertilized_at: string | null;
  last_repotted_at: string | null;
  next_water_due_at: string | null;
  next_fertilize_due_at: string | null;
  created_at: string;
  plant_species: SpeciesRow | null;
};

const SPECIES_COLS =
  "id, scientific_name, common_name_de, light_requirement, care_notes, water_interval_days, " +
  "fertilize_interval_days, native_regions, origin_summary, climate, care_profile, ai_generated_at";

export async function loadMemberPlant(
  admin: SupabaseClient, plantId: string, householdIds: string[],
): Promise<PlantRow | null> {
  const { data } = await admin.from("plants")
    .select(
      "id, household_id, slot_uuid, species_id, nickname, detected_species_name, location, light_condition, " +
        "water_interval_days, last_watered_at, last_fertilized_at, last_repotted_at, next_water_due_at, " +
        `next_fertilize_due_at, created_at, plant_species(${SPECIES_COLS})`,
    )
    .eq("id", plantId).is("archived_at", null).maybeSingle();
  const plant = data as unknown as PlantRow | null;
  if (!plant || !householdIds.includes(plant.household_id)) return null;
  return plant;
}

const fmt = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", day: "numeric", month: "long" })
    : "unbekannt";

export function speciesBlock(s: SpeciesRow | null, fallbackName: string | null): string {
  if (!s) return `Art: ${fallbackName ?? "nicht bestimmt"} (kein Artenprofil)`;
  const lines = [
    `Art: ${s.common_name_de ?? s.scientific_name} (${s.scientific_name})`,
    s.light_requirement ? `Lichtbedarf: ${s.light_requirement}` : null,
    s.water_interval_days ? `Basis-Gießintervall: ${s.water_interval_days} Tage` : null,
    s.origin_summary ? `Herkunft: ${s.origin_summary}` : null,
    s.climate ? `Klima am Naturstandort: ${JSON.stringify(s.climate)}` : null,
    s.care_profile ? `Pflegeprofil: ${JSON.stringify(s.care_profile)}` : null,
    s.care_notes ? `Pflegehinweise: ${s.care_notes.slice(0, 1200)}` : null,
  ];
  return lines.filter(Boolean).join("\n");
}

type LogRow = { action: string; logged_at: string; source: string | null; notes: string | null };

export async function plantBlock(admin: SupabaseClient, p: PlantRow, today: string): Promise<string> {
  const { data: logs } = await admin.from("care_logs")
    .select("action, logged_at, source, notes")
    .eq("plant_id", p.id).order("logged_at", { ascending: false }).limit(12);
  const history = ((logs ?? []) as LogRow[])
    .map((l) => `- ${fmt(l.logged_at)}: ${l.action}${l.notes ? ` („${l.notes.slice(0, 120)}“)` : ""}`)
    .join("\n");
  return [
    `Heute: ${today}`,
    `Pflanze: ${p.nickname}`,
    p.location ? `Standort: ${p.location}` : null,
    p.light_condition ? `Licht am Standort: ${p.light_condition}` : null,
    `Zuletzt gegossen: ${fmt(p.last_watered_at)} · nächstes Gießen: ${fmt(p.next_water_due_at)}`,
    `Zuletzt gedüngt: ${fmt(p.last_fertilized_at)} · Umgetopft: ${fmt(p.last_repotted_at)}`,
    `In Planum seit: ${fmt(p.created_at)}`,
    history ? `Pflegeverlauf (neueste zuerst):\n${history}` : "Pflegeverlauf: noch keine Einträge",
  ].filter(Boolean).join("\n");
}

export async function downloadPhotoBase64(
  admin: SupabaseClient, imageUrl: string,
): Promise<{ base64: string; mediaType: "image/jpeg" | "image/png" | "image/webp" } | null> {
  const marker = "/storage/v1/object/public/plants/";
  const i = imageUrl.indexOf(marker);
  if (i < 0) return null;
  const path = decodeURIComponent(imageUrl.slice(i + marker.length));
  const { data, error } = await admin.storage.from("plants").download(path);
  if (error || !data) return null;
  const bytes = new Uint8Array(await data.arrayBuffer());
  let bin = "";
  for (let j = 0; j < bytes.length; j += 0x8000) bin += String.fromCharCode(...bytes.subarray(j, j + 0x8000));
  const type = data.type === "image/png" || data.type === "image/webp" ? data.type : "image/jpeg";
  return { base64: btoa(bin), mediaType: type };
}

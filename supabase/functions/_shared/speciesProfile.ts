// supabase/functions/_shared/speciesProfile.ts
// Artenprofil je Art EINMAL per Haiku erzeugen und in plant_species cachen:
// Herkunft (WGSRPD-Level-2-Regionen für die SVG-Karte), Klima am Naturstandort,
// Faktoren für den deterministischen Gießplan (SQL water_interval_days).
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { assertUsable, clamp, claude, MODEL_HAIKU, textOf, type Usage } from "./claude.ts";

const SYSTEM = `Du bist Botaniker:in und erstellst kompakte, sachliche Artenprofile für eine
Pflanzenpflege-App in Deutschland (Zimmer, Balkon, Topfgarten inkl. Obst und Gemüse im Topf).

Regeln:
- Herkunft als Regionen nach WGSRPD Level 2 (TDWG), zweistellige Codes als Text, z. B. "82" für
  Nördliches Südamerika, "83" Westliches Südamerika, "84" Brasilien, "79" Mexiko, "80" Zentralamerika,
  "25" Ostafrika (Tropisch), "27" Südliches Afrika, "36" China, "40" Indischer Subkontinent,
  "41" Indochina, "42" Malesien, "43" Papuasien, "13" Südosteuropa, "34" Westasien.
  Nur das natürliche Verbreitungsgebiet, keine Kulturgebiete. Bei Hybriden/Sorten die Elternarten.
- Gießfaktoren beziehen sich auf Topfkultur in Mitteleuropa:
  water_days_base = typisches Intervall im Frühling bei hellem Standort (1–30 Tage),
  season_factor = Multiplikator je Jahreszeit (Winterruhe > 1, Hauptwachstum < 1; 0,4–3),
  heating_factor = Multiplikator in der Heizperiode (trockene Luft → meist 0,8–1,0).
- Kurz, konkret, ohne Marketing. Wenn unsicher: confidence niedrig ansetzen.
Antworte ausschließlich im vorgegebenen JSON-Schema.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["common_name_de", "native_regions", "origin_summary", "climate", "care_profile", "confidence"],
  properties: {
    common_name_de: { type: "string" },
    native_regions: { type: "array", items: { type: "string" } },
    origin_summary: { type: "string", description: "1–2 Sätze, wo und wie die Art wild wächst" },
    climate: {
      type: "object",
      additionalProperties: false,
      required: ["temp_min_c", "temp_max_c", "humidity", "rain", "winter_rest"],
      properties: {
        temp_min_c: { type: "number" },
        temp_max_c: { type: "number" },
        humidity: { type: "string", enum: ["niedrig", "mittel", "hoch"] },
        rain: { type: "string", description: "Niederschlagsmuster, kurz" },
        winter_rest: { type: "boolean" },
      },
    },
    care_profile: {
      type: "object",
      additionalProperties: false,
      required: [
        "water_days_base", "season_factor", "heating_factor", "light", "humidity_need",
        "winter_rest_note", "fertilize_note", "common_mistakes",
      ],
      properties: {
        water_days_base: { type: "number" },
        season_factor: {
          type: "object",
          additionalProperties: false,
          required: ["winter", "spring", "summer", "autumn"],
          properties: {
            winter: { type: "number" }, spring: { type: "number" },
            summer: { type: "number" }, autumn: { type: "number" },
          },
        },
        heating_factor: { type: "number" },
        light: { type: "string", enum: ["low", "medium", "bright", "direct"] },
        humidity_need: { type: "string", enum: ["niedrig", "mittel", "hoch"] },
        winter_rest_note: { type: "string" },
        fertilize_note: { type: "string" },
        common_mistakes: { type: "array", items: { type: "string" } },
      },
    },
    confidence: { type: "number", description: "0 bis 1" },
  },
} as const;

type Raw = {
  common_name_de: string;
  native_regions: string[];
  origin_summary: string;
  climate: Record<string, unknown>;
  care_profile: {
    water_days_base: number;
    season_factor: Record<"winter" | "spring" | "summer" | "autumn", number>;
    heating_factor: number;
    light: string;
    humidity_need: string;
    winter_rest_note: string;
    fertilize_note: string;
    common_mistakes: string[];
  };
  confidence: number;
};

export async function generateSpeciesProfile(scientificName: string): Promise<{ data: Raw; usage: Usage }> {
  const msg = await claude().messages.create({
    model: MODEL_HAIKU,
    max_tokens: 1500,
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: "user", content: `Artenprofil für: ${scientificName.slice(0, 120)}` }],
  });
  assertUsable(msg);
  const data = JSON.parse(textOf(msg.content)) as Raw;
  return { data, usage: msg.usage };
}

// Werte begrenzen, bevor sie in die Gießformel gehen.
export function sanitizeProfile(r: Raw) {
  const sf = r.care_profile.season_factor;
  const regions = (r.native_regions ?? [])
    .map((c) => String(c).trim())
    .filter((c) => /^[0-9]{2}$/.test(c))
    .slice(0, 20);
  return {
    common_name_de: r.common_name_de?.slice(0, 80) || null,
    native_regions: regions,
    origin_summary: r.origin_summary?.slice(0, 400) ?? null,
    climate: r.climate,
    care_profile: {
      ...r.care_profile,
      water_days_base: Math.round(clamp(r.care_profile.water_days_base, 1, 30, 7)),
      season_factor: {
        winter: clamp(sf?.winter, 0.4, 3, 1.5),
        spring: clamp(sf?.spring, 0.4, 3, 1),
        summer: clamp(sf?.summer, 0.4, 3, 0.8),
        autumn: clamp(sf?.autumn, 0.4, 3, 1.15),
      },
      heating_factor: clamp(r.care_profile.heating_factor, 0.6, 1.4, 0.9),
      common_mistakes: (r.care_profile.common_mistakes ?? []).slice(0, 5).map((m) => m.slice(0, 160)),
    },
    ai_confidence: clamp(r.confidence, 0, 1, 0.5),
  };
}

export async function saveSpeciesProfile(
  admin: SupabaseClient, speciesId: string, p: ReturnType<typeof sanitizeProfile>, hadCommonName: boolean,
) {
  const update: Record<string, unknown> = {
    native_regions: p.native_regions,
    origin_summary: p.origin_summary,
    climate: p.climate,
    care_profile: p.care_profile,
    ai_confidence: p.ai_confidence,
    ai_model: MODEL_HAIKU,
    ai_generated_at: new Date().toISOString(),
  };
  if (!hadCommonName && p.common_name_de) update.common_name_de = p.common_name_de;
  const { error } = await admin.from("plant_species").update(update).eq("id", speciesId);
  if (error) console.error("species update", error.message);
}

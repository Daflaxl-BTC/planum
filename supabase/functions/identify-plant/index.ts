// supabase/functions/identify-plant/index.ts
// Artbestimmung beim Anlegen einer Pflanze: Claude Sonnet 5.5 mit dem Prompt aus
// _shared/plantIdentify.ts (ersetzt Plant.id seit 20.12.2026, Eval im Repo-Verlauf).
//
//   POST { image_base64, hint? }  mit Nutzer-JWT
//   → { suggestions: [{ scientific_name, probability, common_name, species_id, common_name_de, emoji,
//        auto_created, merkmale, sicherheit, position }], best_match_species_id, plants, foto_tipp, kind }
//
// suggestions: erkannte Pflanze(n) zuerst, danach Alternativen; je Eintrag Abgleich mit dem Katalog
// (botanischer Name, Synonyme, Tippfehler-Suche). Unbekannte Arten mit Sicherheit ≥ 0,6 werden als
// schlanke Katalogzeile angelegt; das Artenprofil erzeugt species-scan später.
// Kontingent: Topf "identify" (Missbrauchsschutz), danach KI-Guthaben.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { finish, release, reserve } from "../_shared/aiQuota.ts";
import { checkImage, clamp, MODEL_SONNET } from "../_shared/claude.ts";
import { json, preflight, readJson, requireUser } from "../_shared/http.ts";
import { type IdentifiedPlant, identifyPlants } from "../_shared/plantIdentify.ts";

const AUTO_POPULATE_THRESHOLD = 0.6;

type CatalogHit = { id: string; scientific_name: string; common_name_de: string | null; emoji: string | null } | null;

const clean = (s: string) => s.replace(/[^A-Za-zÀ-ÿ×\-\s.']/g, "").replace(/\s+/g, " ").trim().slice(0, 120);

async function matchCatalog(admin: SupabaseClient, names: string[]): Promise<CatalogHit> {
  for (const n of names.map(clean).filter(Boolean)) {
    const { data } = await admin.from("plant_species").select("id, scientific_name, common_name_de, emoji")
      .ilike("scientific_name", n).limit(1).maybeSingle();
    if (data) return data as CatalogHit;
  }
  for (const n of names.map(clean).filter((x) => x.includes(" "))) {
    const { data } = await admin.rpc("find_species", { p_query: n, p_limit: 1 });
    const hit = (data ?? [])[0] as { id: string; scientific_name: string; common_name_de: string | null; score: number } | undefined;
    if (hit && hit.score >= 0.75) return { id: hit.id, scientific_name: hit.scientific_name, common_name_de: hit.common_name_de, emoji: null };
  }
  return null;
}

async function createSpecies(admin: SupabaseClient, p: { scientific_name: string; common_name_de: string | null }): Promise<CatalogHit> {
  const sci = clean(p.scientific_name);
  if (!/^[A-Z][a-z]+ (× )?[a-z\-]+/.test(sci)) return null;
  const { data, error } = await admin.from("plant_species")
    .insert({ scientific_name: sci, common_name_de: p.common_name_de?.slice(0, 80) ?? null })
    .select("id, scientific_name, common_name_de, emoji").single();
  if (error?.code === "23505") return await matchCatalog(admin, [sci]);
  if (error) {
    console.error("species insert", error.message);
    return null;
  }
  return data as CatalogHit;
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  const ctx = await requireUser(req, { aiConsent: true });
  if (ctx instanceof Response) return ctx;
  const body = await readJson(req);
  if (!body) return json({ error: "invalid json" }, 400);
  const img = checkImage(body.image_base64);
  if ("error" in img) return json({ error: img.error }, 400);

  const r = await reserve(ctx.admin, ctx.userId, "identify", null);
  if (r instanceof Response) return r;

  let result;
  try {
    const out = await identifyPlants(img, { effort: "medium", hint: typeof body.hint === "string" ? body.hint : null });
    await finish(ctx.admin, r, MODEL_SONNET, out.usage);
    if (out.refused || !out.result) {
      return json({ suggestions: [], best_match_species_id: null, diag_error: "refused" });
    }
    result = out.result;
  } catch (e) {
    console.error("identify", e instanceof Error ? e.message : String(e));
    await release(ctx.admin, r);
    return json({ suggestions: [], best_match_species_id: null, diag_error: "unavailable" });
  }

  type Sug = {
    scientific_name: string; probability: number; common_name: string | null; species_id: string | null;
    common_name_de: string | null; emoji: string | null; auto_created: boolean;
    merkmale?: string; sicherheit?: string | null; position?: string | null; rank?: string;
  };
  const suggestions: Sug[] = [];
  const seen = new Set<string>();

  const add = async (p: Pick<IdentifiedPlant, "scientific_name" | "common_name_de" | "confidence"> & Partial<IdentifiedPlant>, primary: boolean) => {
    const key = p.scientific_name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    let hit = await matchCatalog(ctx.admin, [p.scientific_name, ...(p.synonyme ?? [])]);
    let auto = false;
    const probability = clamp(p.confidence, 0, 1, 0);
    if (!hit && primary && p.rank === "art" && probability >= AUTO_POPULATE_THRESHOLD) {
      hit = await createSpecies(ctx.admin, p);
      auto = !!hit;
    }
    suggestions.push({
      scientific_name: hit?.scientific_name ?? p.scientific_name,
      probability,
      common_name: p.common_name_de ?? null,
      species_id: hit?.id ?? null,
      common_name_de: hit?.common_name_de ?? p.common_name_de ?? null,
      emoji: hit?.emoji ?? null,
      auto_created: auto,
      merkmale: p.merkmale,
      sicherheit: p.sicherheit ?? null,
      position: p.position ?? null,
      rank: p.rank,
    });
  };

  for (const p of result.plants.slice(0, 8)) await add(p, true);
  for (const p of result.plants.slice(0, 3)) {
    for (const a of (p.alternativen ?? []).slice(0, 3)) {
      await add({ scientific_name: a.scientific_name, common_name_de: a.common_name_de, confidence: a.confidence }, false);
    }
  }

  const best = suggestions.find((s) => s.species_id && s.probability >= 0.5) ?? null;
  return json({
    kind: result.kind,
    suggestions: suggestions.slice(0, 10),
    best_match_species_id: best?.species_id ?? null,
    foto_tipp: result.foto_tipp,
    label_text: result.label_text,
    ean: result.ean,
  });
});
